import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from newsroom_review_queue import VERSION, build_queue, generate


HEALTH = {
    'as_of': '2026-12-05', 'generated_at': '2026-12-05T02:55:06+00:00', 'daily_status': 'degraded',
    'sources': [{'source_id': 'wearable', 'status': 'ok_no_updates', 'item_count': 0},
                {'source_id': 'pharma', 'status': 'failed', 'item_count': 0}],
    'extensions': {'llm_triage': {'status': 'warning', 'counts': {'failed': 1, 'unconfigured': 1}}},
}


def row(title, link, status='scored', *, source_id='wearable', score=83, day='2026-12-04'):
    return {'item_id': 'url:' + link, 'title': title, 'url': link, 'source_id': source_id,
            'published_at': day, 'summary': '',
            'editorial': {'status': status, 'score': score, 'threshold': 76,
                          'selected': status == 'scored' and score >= 76, 'audiences': ['industry'],
                          'policy_version': VERSION} if status == 'scored' else {'status': status}}


class NewsroomReviewQueueTests(unittest.TestCase):
    def test_lanes_threshold_and_research_exclusion(self):
        items = [
            row('A smart ring launches', 'https://brand.example/a?utm_source=home'),
            row('A smart ring launches', 'https://www.brand.example/a', score=62),
            row('FDA approves a new medicine', 'https://fda.example/b', 'unconfigured', source_id='pharma'),
            row('A smart ring goes on sale', 'https://brand.example/low', score=61),
            row('A smart ring goes on sale', 'https://medrxiv.org/article'),
            row('Hospital publishes a clinical study', 'https://company.example/research'),
            row('Latest AI tool launches', 'https://company.example/ai'),
            row('Gearing up for the first FDA-approved psychedelics', 'https://company.example/speculation'),
            row('Company history and uses of smart rings', 'https://brand.example/history'),
            row('A smart ring launches', 'https://brand.example/old', day='2026-12-02'),
        ]
        with tempfile.TemporaryDirectory() as tmp:
            result = build_queue(items, HEALTH, {}, Path(tmp), 'failure')
        self.assertEqual([(r['lane'], r['state'], r['score']) for r in result['queue']], [
            ('consumer', 'prioritized', 83), ('consumer', 'below_threshold', 61),
            ('medical', 'model_unavailable', None),
        ])
        self.assertEqual(result['screened_out'], {
            'duplicate_urls': 1, 'research_or_community': 2, 'out_of_scope': 1,
            'no_concrete_action': 2, 'outside_window_or_undated': 1,
        })
        self.assertEqual(result['collection']['sources'][0]['status'], 'ok_no_updates')
        self.assertEqual(result['collection']['model']['counts']['unconfigured'], 1)
        self.assertTrue(all('without_editorial_verification' in x['eligibility'] for x in result['queue']))

    def test_same_source_url_already_audited(self):
        with tempfile.TemporaryDirectory() as tmp:
            config = Path(tmp)
            for name in ('editions', 'newsroom'):
                folder = config / name
                folder.mkdir()
                (folder / '2026-12-05.json').write_text(json.dumps({'events': [
                    {'id': 'e1', 'lane': 'consumer', 'title': 'Event', 'source': 'Brand',
                     'url': 'https://brand.example/a', 'evidence': ['https://alternate.example/a'],
                     'event_date': '2026-12-04', 'published_at': '2026-12-04',
                     'verification': 'passed'},
                ]}), encoding='utf-8')
            item = row('A smart ring launches', 'https://alternate.example/a?utm_campaign=new')
            result = build_queue([item], HEALTH, {}, config, 'success')
        self.assertEqual(result['queue'], [])
        self.assertEqual(result['screened_out'], {'already_verified_matches': 1})
        self.assertEqual(len(result['verified_events']), 1)
        self.assertTrue(result['verified_events'][0]['in_daily'])

    def test_failure_does_not_read_previous_items_or_touch_public_site(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            output, config, artifact = (root / part for part in ('output', 'config', 'review'))
            output.mkdir()
            stale = output / 'daily_items.jsonl'
            stale.write_text('invalid JSON from an older batch', encoding='utf-8')
            result = generate(output, config, artifact, 'failure')
            self.assertIsNone(result['as_of'])
            self.assertEqual(result['queue'], [])
            self.assertEqual(result['collection']['batch_status'], 'unavailable')
            self.assertIn('采集状态 unavailable', (artifact / '待审清单.md').read_text(encoding='utf-8'))
            self.assertEqual(json.loads((artifact / 'review-queue.json').read_text(encoding='utf-8')), result)
            self.assertEqual(stale.read_text(encoding='utf-8'), 'invalid JSON from an older batch')
            with self.assertRaises(ValueError):
                generate(output, config, output / 'site', 'failure')

    def test_existing_score_policy_and_divergence(self):
        items = [
            row('A smart watch launches', 'https://brand.example/3', 'needs_review'),
            row('A smart watch launches', 'https://brand.example/4', 'insufficient_material'),
            row('A smart watch launches', 'https://brand.example/5'),
        ]
        items[-1]['editorial']['policy_version'] = 'old'
        with tempfile.TemporaryDirectory() as tmp:
            result = build_queue(items, HEALTH, {}, Path(tmp), 'success')
        self.assertEqual([x['state'] for x in result['queue']],
                         ['model_disagreement', 'material_insufficient', 'collected_unscored'])
        self.assertTrue(all(x['score'] is None for x in result['queue']))
