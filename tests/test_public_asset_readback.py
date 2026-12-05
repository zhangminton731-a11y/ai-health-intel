from contextlib import redirect_stderr, redirect_stdout
from io import BytesIO, StringIO
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import readback_deployment as readback


class PublicAssetReadback(unittest.TestCase):
    def test_hash_and_status_of_public_styles_and_scripts(self):
        with TemporaryDirectory() as directory:
            site = Path(directory)
            files = {
                'index.html': '<script src="assets/site.js"></script>',
                'reports/2026-12-05/index.html': '<link href="../../assets/report.css" rel="stylesheet">',
                'assets/site.js': 'approved script',
                'assets/report.css': 'approved stylesheet',
                'api/v1/briefing.json': '{}',
                'api/v1/health.json': '{}',
                'api/v1/items.json': '{}',
                'api/v1/history.json': '{}',
                'feed.xml': '<rss/>',
            }
            for name, body in files.items():
                path = site / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(body, encoding='utf-8')

            class Reply(BytesIO):
                status = 200

            for failure in (None, 'missing', 'corrupt'):
                assets = set()

                def anonymous_get(request, timeout):
                    route = urlsplit(request.full_url).path.removeprefix('/ai-health-intel/')
                    if route.startswith('assets/'):
                        assets.add(route)
                        if failure == 'missing':
                            raise HTTPError(request.full_url, 404, 'Not found', {}, None)
                        if failure == 'corrupt':
                            return Reply(b'different bytes')
                    if not route or route.endswith('/'):
                        route += 'index.html'
                    return Reply((site / route).read_bytes())

                with (self.subTest(failure=failure), patch.object(readback, 'urlopen', anonymous_get),
                      patch.object(readback.time, 'sleep'), patch.object(sys, 'argv', ['readback', 'test']),
                      redirect_stdout(StringIO()), redirect_stderr(StringIO())):
                    self.assertEqual(readback.main(site), 0 if failure is None else 1)
                    self.assertEqual(assets, {'assets/site.js', 'assets/report.css'})
