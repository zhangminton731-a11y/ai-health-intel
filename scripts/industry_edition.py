"""Verified event editions projected onto the existing publication pipeline."""
from datetime import date, datetime, timedelta, timezone
from html import escape
import json
from pathlib import Path
from urllib.parse import urlsplit

from sih_ref.core import publication_url_key
from sih_ref.editorial import combine, material, project, validate_review


DIRECTORY = Path(__file__).resolve().parents[1] / 'config/editions'
NEWSROOM = DIRECTORY.parent / 'newsroom'
SOURCE_REGISTRY = DIRECTORY.parent / 'newsroom_sources.json'
REVIEWED_SOURCES_FROM = date(2026, 12, 5)
NEWS_DAYS = 10
START = date(2026, 11, 25)
CST = timezone(timedelta(hours=8))
LANES = {'consumer': '消费健康科技', 'medical': '医药研发与临床'}
TOPICS = {
    'consumer': {'wearables': '可穿戴', 'sleep': '睡眠呼吸', 'home': '居家监测',
                 'services': '健康服务', 'business': '融资与交易'},
    'medical': {'business': '融资与交易', 'policy': '政策与支付', 'approval': '获批与上市',
                'research': '研发商业化', 'adoption': '机构采用', 'opinion': '行业观点'},
}
SOURCE_TYPES = {'官方机构', '企业披露', '原始访谈', '原始市场数据'}
STAGES = {
    'product': {'concept': '概念展示', 'announced': '正式发布', 'presale': '预售',
                'on_sale': '实售', 'available': '已开放', 'paid_pilot': '付费试点',
                'cleared': '获准上市', 'fda_approved': 'FDA 已批准',
                'fda_accelerated': 'FDA 加速批准', 'roadmap': '上市安排'},
    'policy': {'consultation': '征求意见', 'filing': '信息申报', 'list_announced': '公布名单',
               'announced': '政策公布', 'notices_issued': '各省发文', 'pilot': '试点启动',
               'award': '中标公告', 'scheduled': '实施日期已公布',
               'effective': '正式实施', 'expanded': '推广'},
    'industry': {'signed': '已签约', 'closed': '已完成', 'announced': '已宣布',
                 'launched': '合作已启动', 'waiting_period_ended': '监管等待期结束',
                 'market_update': '市场数据'},
    'opinion': {'published': '行业观点'},
}


def records(edition, *, max_items=5, max_age=2):
    day = date.fromisoformat(edition['date'])
    updated = datetime.fromisoformat(edition['updated_at'])
    if updated.tzinfo is None or (max_items is not None and len(edition['events']) > max_items):
        raise ValueError('日报更新时间或条数异常')
    update_day = updated.astimezone(CST).date()
    revisions = edition.get('revisions', [])
    revision_days = [date.fromisoformat(revision['date']) for revision in revisions]
    has_later_update = update_day > day
    if (update_day < day or (has_later_update and (not revision_days or revision_days[-1] != update_day)) or
            any(not day <= revision_day <= update_day for revision_day in revision_days) or
            revision_days != sorted(revision_days) or any(not revision['note'].strip() for revision in revisions)):
        raise ValueError('日报更新时间与修订记录不一致')
    source_registry = (json.loads(SOURCE_REGISTRY.read_text(encoding='utf-8'))
                       if day >= REVIEWED_SOURCES_FROM and edition['events'] else {})
    rows = []
    for event in edition['events']:
        kind, stage = event['kind'], event['stage']
        source_day, event_day = map(date.fromisoformat, (event['published_at'], event['event_date']))
        if (event['verification'] != 'passed' or event['lane'] not in LANES or
                event['source_type'] not in SOURCE_TYPES or
                stage not in STAGES.get(kind, {}) or not 0 <= (day-source_day).days <= max_age or
                ('topic' in event and event['topic'] not in TOPICS.get(event['lane'], {})) or
                event_day > day or not event['why'].strip() or not event['summary'].strip() or
                not event['evidence'] or event['url'] not in event['evidence'] or
                any(urlsplit(url).scheme != 'https' or not urlsplit(url).hostname for url in event['evidence'])):
            raise ValueError(f'事件证据、日期或阶段不合格: {event["id"]}')
        if day >= REVIEWED_SOURCES_FROM:
            primary_url = urlsplit(event['url'])
            source = source_registry.get(primary_url.hostname, {})
            if (primary_url.username or primary_url.password or primary_url.port is not None
                    or not any(primary_url.path.startswith(prefix) for prefix in source.get('paths', []))
                    or not source.get('verified')):
                raise ValueError(f'原文尚未经信源审定: {event["id"]}')
        row = dict(item_id='event:'+event['id'], title=event['original_title'], summary=event['source_excerpt'],
                   url=event['url'], published_at=event['published_at'], source_id=event['source'],
                   event_type=event['stage'], provenance={'evidence_urls': event['evidence']}, reader_event=event)
        reviews = [validate_review(review, material(row)) for review in event['reviews']]
        judgment = combine(reviews, event['source_tier'])
        if not judgment['selected'] or judgment['audiences'] != ['industry'] or reviews[0]['kind'] != kind:
            raise ValueError(f'事件双评未通过: {event["id"]}')
        row['editorial'] = judgment
        rows.append(project(row, {}, day))
    if len({row['item_id'] for row in rows}) != len(rows) or len({publication_url_key(urlsplit(row['url'])) for row in rows}) != len(rows):
        raise ValueError('同一期存在重复事件或原文')
    return sorted(rows, key=lambda row: -row['editorial']['score'])


def load(as_of, generated_at):
    if as_of < START or not DIRECTORY.is_dir():
        return None
    batches = {}
    published_ids = set()
    published_urls = set()
    for path in sorted(DIRECTORY.glob('????-??-??.json')):
        if path.stem > as_of.isoformat():
            continue
        edition = json.loads(path.read_text(encoding='utf-8'))
        if edition['date'] != path.stem:
            raise ValueError('日报文件日期与期号不一致')
        rows = records(edition)
        if datetime.fromisoformat(edition['updated_at']).astimezone(CST).date() > as_of:
            raise ValueError('日报修订时间晚于当前批次')
        ids = {row['item_id'] for row in rows}
        urls = {publication_url_key(urlsplit(row['url'])) for row in rows}
        if published_ids & ids or published_urls & urls:
            raise ValueError('已出刊事件应在原期号更正')
        published_ids.update(ids)
        published_urls.update(urls)
        batches[path.stem] = (edition, rows)
    day = as_of.isoformat()
    if day not in batches:
        last_published = max((key for key, (_, rows) in batches.items() if rows), default=None)
        batches[day] = ({'date': day, 'updated_at': generated_at, 'events': [],
                         'review_status': 'awaiting_review', 'last_published_date': last_published}, [])
    return batches


def newsroom_rows(batches, as_of):
    """Reusable feed records, with daily editions taking precedence for a shared event."""
    rows = {row['item_id']: row for _, items in batches.values() for row in items}
    urls = {publication_url_key(urlsplit(row['url'])): row['item_id'] for row in rows.values()}
    for path in sorted(NEWSROOM.glob('????-??-??.json')):
        if path.stem > as_of.isoformat():
            continue
        batch = json.loads(path.read_text(encoding='utf-8'))
        if batch['date'] != path.stem or datetime.fromisoformat(batch['updated_at']).astimezone(CST).date() > as_of:
            raise ValueError('栏目稿批次日期不一致')
        for row in records(batch, max_items=None, max_age=NEWS_DAYS):
            item_id = row['item_id']
            if item_id in rows:
                if (row['url'], row['published_at']) != (rows[item_id]['url'], rows[item_id]['published_at']):
                    raise ValueError(f'同一事件的原文记录不一致: {item_id}')
                continue
            key = publication_url_key(urlsplit(row['url']))
            if key in urls:
                raise ValueError(f'同一原文被重复收录: {item_id}')
            urls[key] = item_id
            rows[item_id] = row
    return list(rows.values())


def active_news(rows, as_of):
    return [row for row in rows if 0 <= (as_of-date.fromisoformat(row['published_at'])).days <= NEWS_DAYS]


def edition_status(edition, rows):
    if rows:
        return 'published'
    return edition.get('review_status', 'verified_empty')


def empty_message(edition, rows):
    if edition_status(edition, rows) == 'awaiting_review':
        return '本期稿件待核验，核验完成后更新。'
    return '本期暂无通过核验和评分的产业事件。'


def public_issue(edition, rows):
    lines = [f'奇点日报 · {edition["date"]}', '']
    for n, row in enumerate(rows):
        event = row['reader_event']
        prefix = '头条 · ' if n == 0 else ''
        lines += [prefix+LANES[event['lane']]+' · '+STAGES[event['kind']][event['stage']], event['title'],
                  event['summary'], event['why'], f'{event["source"]} · {row["published_at"]}', row['url'], '']
    if not rows:
        lines.append(empty_message(edition, rows))
        if edition.get('last_published_date'):
            lines.append(f'最近一期有稿日报：{edition["last_published_date"]}')
    return {'date': edition['date'], 'date_basis': 'publication', 'kind': 'industry_edition',
            'review_status': edition_status(edition, rows),
            'last_published_date': edition.get('last_published_date'),
            'updated_at': edition['updated_at'], 'item_ids': [row['item_id'] for row in rows],
            'headline_id': rows[0]['item_id'] if rows else None, 'minutes': 2 if len(rows) > 2 else 1,
            'revisions': edition.get('revisions', []),
            'source_dates': sorted({row['published_at'] for row in rows}), 'text': '\n'.join(lines)+'\n'}


def overlay(items, rows):
    """Keep collector facts and old IDs while replacing the current recommendation set."""
    ids = {row['item_id'] for row in rows}
    return [dict(item, reading_tier='archive', selection_reasons=['awaiting_industry_verification'])
            for item in items if item['item_id'] not in ids] + rows


def report_html(edition, rows, stylesheet):
    def story(row, lead=False):
        event = row['reader_event']
        label = STAGES[event['kind']][event['stage']]
        tag = 'h2' if lead else 'h3'
        if lead:
            label = '头条 · '+LANES[event['lane']]+' · '+label
        return (f'<article class="edition-story"><p class="digest-category">{escape(label)}</p>'
                f'<{tag}>{escape(event["title"])}</{tag}><p>{escape(event["summary"])}</p>'
                f'<p><strong>为什么看</strong> {escape(event["why"])}</p><div class="digest-source">'
                f'<span>{escape(event["source"])}</span><time>{escape(event["published_at"])}</time>'
                f'<a href="{escape(event["url"])}" rel="noopener noreferrer">原文 ↗</a></div></article>')

    day = edition['date']
    updated = datetime.fromisoformat(edition['updated_at']).astimezone(CST).strftime('%Y-%m-%d %H:%M:%S')
    body = f'<p>{escape(empty_message(edition, rows))}</p>'
    previous = edition.get('last_published_date')
    if previous:
        body += f'<p><a href="../{previous}/">读 {previous} 日报 →</a></p>'
    if rows:
        body = story(rows[0], lead=True) + '<div class="edition-lanes">'
        for lane, label in LANES.items():
            stories = ''.join(story(row) for row in rows[1:] if row['reader_event']['lane'] == lane)
            body += f'<section><h2>{label}</h2>{stories or "<p>暂无其他达标事件</p>"}</section>'
        body += '</div>'
    revisions = ''.join(f'<li>{escape(row["date"])} · {escape(row["note"])}</li>' for row in edition.get('revisions', []))
    return (
        '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        f'<title>奇点日报 · {day}</title><link rel="stylesheet" href="../../{stylesheet}"></head>'
        f'<body><main><header class="digest-header"><h1>奇点日报 · {day}</h1>'
        f'<p>更新于 {updated}（北京时间）</p>'
        f'<a class="text-link" href="../../#daily?date={day}">切换日期、复制与分享 →</a></header>{body}'
        + ('<h2>修订记录</h2><ul>'+revisions+'</ul>' if revisions else '') +
        '</main></body></html>\n')


def write_report(site, edition, rows, stylesheet):
    path = site / 'reports' / edition['date'] / 'index.html'
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(report_html(edition, rows, stylesheet), encoding='utf-8')
