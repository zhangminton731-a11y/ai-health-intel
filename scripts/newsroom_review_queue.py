"""Build a newsroom review artifact from a single collection run."""
from argparse import ArgumentParser
from collections import Counter
from datetime import date
from html import escape
import json
from pathlib import Path
import re
import sys
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'engine/src'))
from sih_ref.core import freshness_gate, text, write_json_atomic
from sih_ref.editorial import VERSION, material

LANES = {'consumer': '消费健康科技', 'medical': '医药研发与临床'}
STATES = {
    'prioritized': '达排序门槛，待读原文核验',
    'below_threshold': '模型未达产业推荐门槛，供编辑复查',
    'model_disagreement': '双评分歧，待核',
    'model_unavailable': '模型不可用，未赋分',
    'material_insufficient': '材料不足，待补原文',
    'collected_unscored': '已采集，未赋分',
}
WINDOW_DAYS = 2
RESEARCH_HOSTS = {'arxiv.org', 'biorxiv.org', 'medrxiv.org', 'doi.org', 'europepmc.org',
                  'clinicaltrials.gov', 'thelancet.com', 'nejm.org', 'jamanetwork.com',
                  'bmj.com', 'nature.com', 'jmir.org'}
RESEARCH_TITLE = re.compile(
    r'\b(?:preprint|systematic review|meta-analysis|trial results?|results from .{0,35} trial|'
    r'randomi[sz]ed controlled trial|phase [1-4iv]+ .{0,22}(?:trial )?(?:results|data)|publishes .{0,50} study)\b|'
    r'预印本|论文发表|随机对照试验|系统综述|荟萃分析|试验结果|主要终点|发布.{0,10}研究结果', re.I)
CONSUMER = re.compile(
    r'\b(?:wearables?|smart\s*(?:rings?|watch(?:es)?|scales?)|fitness trackers?|CPAP|sleep apnea|sleep '
    r'(?:monitor\w*|track\w*|earbuds?)|continuous glucose|(?:glucose|blood pressure) monitor\w*|CGM|'
    r'insulin pumps?|hearing aids?|at.home (?:monitor\w*|test\w*|health)|home health devices?|'
    r'fertility track\w*|health apps?|telehealth|virtual care|employee (?:health|wellness))\b|'
    r'可穿戴|手环|智能(?:手表|戒指|健康)|血压计|血氧仪|血糖|胰岛素泵|助听器|呼吸机|制氧机|睡眠(?:监测|呼吸)|居家(?:健康|监测)|家庭健康|互联网诊疗', re.I)
MEDICAL = re.compile(
    r'\b(?:FDA|CMS|Medicare|Medicaid|NMPA|NICE|EMA|drug discover\w*|drug design|drug develop\w*|'
    r'pharma\w*|biotech|hospitals?|medical centers?|health systems?|clinical workflows?|reimburse\w*)\b|'
    r'医保|药监|支付|集采|医疗机构|医院|药械|制药|药企|新药|药物(?:设计|研发)|生物医药|创新药', re.I)
ACTION = re.compile(
    r'\b(?:launche[sd]|launching|unveil\w*|pre.orders?|available|rolls? out|expands? access|'
    r'approval|approve[sd]|clearance|clears?|cleared|authorized|'
    r'acquir\w*|acquisition|merger|raises?\b.{0,32}(?:[$€£]|\b(?:million|billion|series)\b)|'
    r'series [A-F]|funding round|licens\w*|partners? with|partnership|deploy\w*|adopt\w*|'
    r'pilot|proposed rule|final rule|award\w*|contract|coverage expansion|negotiated prices|'
    r'presale|commercial shipments?|on sale)\b|'
    r'预售|开卖|在售|开售|上市|正式发布|推出|上线|发布.{0,8}新品|获批|批准|准入|'
    r'试点|中标|采购|纳入医保|医保目录|征求意见|实施|融资|领投|并购|收购|授权|许可协议|'
    r'签约|战略合作|渠道合作|直供|入驻|接入|达成合作', re.I)
SPECULATIVE_TITLE = re.compile(
    r'^(?:gearing up for|what to know about|how to choose|top \d+|best \w+)|'
    r'如何选择|选购指南|榜单盘点', re.I)
MEDICAL_PRIORITY = re.compile(
    r'\b(?:FDA|CMS|Medicare|Medicaid|NMPA|NICE|EMA|hospital|health system|reimburse\w*)\b|'
    r'医保|药监|医院|医疗机构|集采|中标', re.I)


def parse_url(value):
    try:
        url = urlsplit(text(value))
        if url.scheme in {'http', 'https'} and url.hostname and not (url.username or url.password):
            return url
    except ValueError:
        pass
    return None


def canonical(url):
    if not url:
        return ''
    query = sorted((k, v) for k, v in parse_qsl(url.query, keep_blank_values=True)
                   if not k.lower().startswith('utm_') and k.lower() not in {'fbclid', 'gclid', 'mc_cid', 'mc_eid'})
    return urlunsplit(('https', url.netloc.lower().removeprefix('www.'), url.path.rstrip('/') or '/', urlencode(query), ''))


def route(item, source, url, title, summary):
    host = url.hostname.removeprefix('www.')
    if (source.get('kind') in {'europe_pmc', 'hacker_news'} or
            item.get('source_kind') in {'europe_pmc', 'hacker_news'} or
            (item.get('provenance') or {}).get('retrieved_via') == 'europe_pmc' or
            text(item.get('item_id')).startswith(('pmid:', 'doi:')) or
            any(host == d or host.endswith('.' + d) for d in RESEARCH_HOSTS) or
            RESEARCH_TITLE.search(title)):
        return None, 'research_or_community'
    if SPECULATIVE_TITLE.search(title) or not ACTION.search(title):
        return None, 'no_concrete_action'
    if MEDICAL_PRIORITY.search(title):
        return 'medical', None
    subject = title + ' ' + summary[:800]
    if CONSUMER.search(subject):
        return 'consumer', None
    if MEDICAL.search(subject):
        return 'medical', None
    return None, 'out_of_scope'


def queue_state(judgment):
    status = judgment.get('status')
    if status == 'scored' and judgment.get('policy_version') == VERSION:
        return ('prioritized' if judgment.get('selected') and judgment.get('audiences') == ['industry']
                else 'below_threshold')
    return {'needs_review': 'model_disagreement', 'failed': 'model_unavailable',
            'unconfigured': 'model_unavailable', 'insufficient_material': 'material_insufficient'}.get(
                status, 'collected_unscored')


def verified_events(config_dir, as_of):
    verified = {}
    for folder in ('editions', 'newsroom'):
        for path in sorted((config_dir / folder).glob('????-??-??.json')):
            if path.stem > as_of.isoformat():
                continue
            for event in json.loads(path.read_text(encoding='utf-8')).get('events', []):
                if event.get('verification') != 'passed' or freshness_gate(event, as_of, WINDOW_DAYS) != 'fresh':
                    continue
                entry = {k: event[k] for k in ('lane', 'title', 'source', 'url', 'published_at', 'event_date')}
                entry.update(state='verified', event_id=event['id'], in_daily=folder == 'editions')
                for url in [event['url'], *(event.get('evidence') or [])]:
                    if key := canonical(parse_url(url)):
                        verified.setdefault(key, entry)
    return verified


def priority(row):
    return (tuple(STATES).index(row['state']), -(row['score'] or 0),
            -date.fromisoformat(row['published_at']).toordinal(), row['title'])


def build_queue(items, health, sources, config_dir, collect_outcome):
    as_of = date.fromisoformat(health['as_of'])
    verified = verified_events(config_dir, as_of)
    stats, rows = Counter(), {}
    for item in items:
        if freshness_gate(item, as_of, WINDOW_DAYS) != 'fresh':
            stats['outside_window_or_undated'] += 1
            continue
        link, source_id = text(item.get('url')), text(item.get('source_id'))
        url, content = parse_url(link), material(item)
        if not url or not content['title']:
            stats['missing_link_or_title'] += 1
            continue
        key = canonical(url)
        if key in verified:
            stats['already_verified_matches'] += 1
            continue
        source = sources.get(source_id, {})
        lane, reject = route(item, source, url, **content)
        if reject:
            stats[reject] += 1
            continue
        judgment = item.get('editorial') or {}
        entry = {
            'state': queue_state(judgment), 'lane': lane, 'candidate_id': item.get('item_id'),
            'title': content['title'], 'summary': content['summary'][:400], 'source_id': source_id,
            'source': source.get('name') or url.hostname, 'published_at': item['published_at'], 'url': link,
            'editorial_status': judgment.get('status', 'pending'),
            'score': judgment.get('score') if judgment.get('policy_version') == VERSION else None,
            'threshold': judgment.get('threshold'), 'score_reason': judgment.get('reason'),
            'reviews': [{k: r[k] for k in ('kind', 'axes', 'total') if k in r}
                        for r in judgment.get('reviews', [])],
            'retained_during_source_outage': bool((item.get('provenance') or {}).get('retained_during_source_outage')),
            'eligibility': 'not_for_publication_without_editorial_verification',
        }
        if key in rows:
            stats['duplicate_urls'] += 1
        if key not in rows or priority(entry) < priority(rows[key]):
            rows[key] = entry
    model = health.get('extensions', {}).get('llm_triage', {})
    return {
        'schema_version': 1, 'as_of': health['as_of'], 'generated_at': health['generated_at'],
        'collection': {'step_outcome': collect_outcome, 'batch_status': health['daily_status'],
                       'model': {k: model[k] for k in ('status', 'model', 'counts') if k in model},
                       'sources': [{k: s[k] for k in ('source_id', 'status', 'item_count', 'last_success_at') if k in s}
                                   for s in health.get('sources', [])]},
        'input_records': len(items), 'screened_out': dict(stats),
        'verified_events': list({x['event_id']: x for x in verified.values()}.values()),
        'queue': sorted(rows.values(), key=priority),
    }


def markdown(report):
    collection = report['collection']
    model = collection.get('model') or {}
    counts = model.get('counts') or {}
    lines = [f'# 奇点医研待审清单 · {report["as_of"] or "批次未取得"}', '',
             f'批次 {report["generated_at"] or "未取得"} · 采集步骤 {collection["step_outcome"]} · 采集状态 {collection["batch_status"]}',
             f'模型 {escape(model.get("status", "无回执"))} · 失败 {counts.get("failed", 0)} · 未配置 {counts.get("unconfigured", 0)} · 分歧 {counts.get("needs_review", 0)}',
             '候选均未自动发布。阅读原文，核对事件日期、阶段与独立证据后再编辑。', '']
    for lane, label in LANES.items():
        lines += [f'## {label}', '']
        group = [r for r in report['queue'] if r['lane'] == lane]
        lines += [('，'.join(f'{STATES[k]} {n} 条' for k, n in Counter(r['state'] for r in group).items())
                   if group else '本批没有通过初筛的候选。'), '']
        for row in group:
            score = f'{row["score"]} / 门槛 {row["threshold"]}' if row['score'] is not None else '无分数'
            lines += [f'- **{escape(row["title"])}** · {row["published_at"]} · {escape(row["source"])}',
                      f'  {STATES[row["state"]]} · {score} · <{escape(row["url"])}>']
            if row['score_reason']:
                lines.append(f'  模型阅读理由 · {escape(row["score_reason"])}')
        lines.append('')
    lines += ['## 已核验状态', '']
    for event in report['verified_events']:
        destination = '日报' if event['in_daily'] else '栏目'
        lines.append(f'- {escape(event["title"])} · {event["published_at"]} · {escape(event["source"])} · 已收录{destination} · <{escape(event["url"])}>')
    if not report['verified_events']:
        lines.append('当前窗口没有人工核验记录。')
    lines += ['', '## 采集与排除', '', f'输入 {report["input_records"]} 条。JSON 包含每源状态、排除原因计数及双评。']
    for source in collection.get('sources', []):
        lines.append(f'- {escape(source["source_id"])} · {escape(source["status"])} · {source.get("item_count", 0)} 条')
    return '\n'.join(lines) + '\n'


def generate(input_dir, config_dir, artifact_dir, collect_outcome):
    input_dir, config_dir, artifact_dir = (p.resolve() for p in (input_dir, config_dir, artifact_dir))
    if any(artifact_dir.is_relative_to(p) for p in (input_dir, config_dir)):
        raise ValueError('待审工件必须放在采集及发布目录之外')
    health_path = input_dir / 'source_health.json'
    if health_path.is_file():
        health = json.loads(health_path.read_text(encoding='utf-8'))
        config = json.loads((config_dir / 'sources.json').read_text(encoding='utf-8'))
        items = [json.loads(line) for line in (input_dir / 'daily_items.jsonl').read_text(encoding='utf-8').splitlines() if line.strip()]
        report = build_queue(items, health, {s['id']: s for s in config['sources']}, config_dir, collect_outcome)
    else:
        if collect_outcome == 'success':
            raise FileNotFoundError('采集成功却缺少本批健康回执')
        # The workflow removes old health before collection. An old items file
        # cannot be treated as the current batch when that receipt is absent.
        report = {'schema_version': 1, 'as_of': None, 'generated_at': None,
                  'collection': {'step_outcome': collect_outcome, 'batch_status': 'unavailable'},
                  'input_records': 0, 'screened_out': {}, 'verified_events': [], 'queue': []}
    artifact_dir.mkdir(parents=True, exist_ok=True)
    (artifact_dir / '待审清单.md').write_text(markdown(report), encoding='utf-8')
    write_json_atomic(artifact_dir / 'review-queue.json', report)
    return report


if __name__ == '__main__':
    args = ArgumentParser(description=__doc__)
    args.add_argument('--input-dir', type=Path, default=ROOT / 'output')
    args.add_argument('--config-dir', type=Path, default=ROOT / 'config')
    args.add_argument('--artifact-dir', type=Path, required=True)
    args.add_argument('--collect-outcome', choices=('success', 'failure'), required=True)
    options = args.parse_args()
    report = generate(options.input_dir, options.config_dir, options.artifact_dir, options.collect_outcome)
    print(f'Newsroom queue: {len(report["queue"])} candidates, {len(report["verified_events"])} verified; batch {report["as_of"]}')
