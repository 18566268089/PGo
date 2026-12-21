"""Exercise the bundled extractors and HTTP downloader with an in-memory HTTPS adapter."""
import contextlib
from email.message import Message
import io
import json
import os
from pathlib import Path
import ssl
import struct
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.response import addinfourl


ROOT = Path(__file__).resolve().parents[3]
ARCHIVE = Path(os.environ.get('PGO_YTDLP_ZIP', ROOT / 'build/generated/ytRuntime/assets/yt/ytdlp')).resolve()
if not ARCHIVE.is_file():
    raise RuntimeError('Pass PGO_YTDLP_ZIP=<path to packaged ytdlp>')
sys.dont_write_bytecode = True
sys.path[:0] = [str(ROOT / 'android'), str(ARCHIVE)]
import ytdlp_runner as runner


# Use only the repository fixture. Padding makes the partial-transfer test deterministic.
PAD = 1 << 18
CLIP = (ROOT / 'windows/test-clip.mp4').read_bytes() + struct.pack('>I4s', PAD, b'free') + bytes(PAD - 8)
EP = 'https://static.eporner.com/movie'
XV = 'https://edge.xvideos-cdn.com/movie.mp4?private=signed'


def response(url, data=b'', status=200, mime='text/html', **headers):
    h = Message()
    h['Content-Type'] = mime
    h['Content-Length'] = str(len(data))
    for name, value in headers.items():
        h[name.replace('_', '-')] = value
    r = addinfourl(io.BytesIO(data), h, url, status)
    r.msg = 'mock'
    return r


class TestRunner(unittest.TestCase):
    def setUp(self):
        self.enterContext(contextlib.chdir(self.enterContext(tempfile.TemporaryDirectory())))
        self.enterContext(patch('socket.socket.connect', side_effect=AssertionError('Networking forbidden')))
        self.enterContext(patch('subprocess.Popen', side_effect=AssertionError('External process forbidden')))
        self.enterContext(patch('urllib.request.HTTPSHandler.https_open', lambda _, req: self.serve(req)))
        self.requests = []
        self.media = CLIP
        self.redirect = None
        self.etag = '"v1"'
        self.status = 200
        self.formats = {'mp4': {f'{h}p': {'src': f'{EP}-{h}.mp4'} for h in (360, 1080, 720)}}
        self.ep_options = {}
        self.xv_sources = f'setVideoUrlHigh("{XV}");'

    def serve(self, req):
        self.requests.append(req)
        url = req.full_url
        self.assertNotIn('Cookie', req.headers)
        self.assertNotIn('Authorization', req.headers)
        if self.status != 200:
            return response(url, b'private', self.status)
        if url.startswith('https://www.xvideos.com/video'):
            page = f'<title>Fixture - XVIDEOS</title><script>{self.xv_sources}</script>'
            return response(url, page.encode(), Set_Cookie='private=secret')
        if url.startswith('https://www.eporner.com/video-'):
            page = '<title>Fixture - EPORNER</title><script>hash="' + '1' * 32 + '"</script>'
            return response(url, page.encode())
        if url.startswith('https://www.eporner.com/xhr/video/'):
            info = {'available': True, 'sources': self.formats, **self.ep_options}
            return response(url, json.dumps(info).encode(), mime='application/json')
        if not (url.startswith(EP) or url == XV):
            raise AssertionError('unexpected request')
        if self.redirect:
            return response(url, status=302, Location=self.redirect)
        start = int(req.headers.get('Range', 'bytes=0-')[6:-1])
        if start and req.headers.get('If-range') == self.etag:
            return response(url, self.media[start:], 206, 'video/mp4', ETag=self.etag,
                            Content_Range=f'bytes {start}-{len(self.media)-1}/{len(self.media)}')
        return response(url, self.media, mime='video/mp4', ETag=self.etag)

    def run_job(self, *args):
        output, errors = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(output), contextlib.redirect_stderr(errors):
            result = runner.main(args)
        self.assertFalse(errors.getvalue())
        self.assertNotRegex(output.getvalue(), 'https?://|private|signed|Fixture|cookie')
        rows = [json.loads(line) for line in output.getvalue().splitlines()]
        self.assertEqual(rows[-1]['state'], 'done' if result == 0 else 'error')
        return rows

    def worker(self, *messages):
        payload = ''.join((msg if isinstance(msg, str) else json.dumps(msg)) + '\n' for msg in messages)
        output, errors = io.StringIO(), io.StringIO()
        with patch.object(sys, 'stdin', io.StringIO(payload)), contextlib.redirect_stdout(output), \
                contextlib.redirect_stderr(errors):
            result = runner.main(['serve'])
        self.assertEqual(result, 0)
        self.assertFalse(errors.getvalue())
        lines = output.getvalue().splitlines()
        self.assertEqual(len(lines), 1 + len(messages))
        self.assertTrue(all(len(line.encode()) <= 65536 for line in lines))
        rows = [json.loads(line) for line in lines]
        self.assertEqual(rows.pop(0), {'state': 'ready'})
        self.assertFalse(any(p.exists() for p in (runner.PART, runner.RESULT, runner.RESUME)))
        return rows

    def test_worker_reuse_across_sites_without_media_fetch(self):
        low = XV.replace('movie', 'low')
        self.xv_sources = f'setVideoUrlLow("{low}");' + self.xv_sources * 2
        ep = dict(site='eporner', id='a123')
        xv = dict(site='xv', id='a123')
        rows = self.worker(ep, xv, ep)
        self.assertEqual(rows[0], rows[2])
        self.assertEqual(rows[0], dict(state='done', userAgent=runner.PLAYER_UA,
                                       formats=[dict(url=f'{EP}-{h}.mp4', height=h) for h in (1080, 720, 360)]))
        self.assertEqual(rows[1], dict(state='done', userAgent=runner.PLAYER_UA,
                                       formats=[dict(url=XV, height=0), dict(url=low, height=0)]))
        self.assertEqual(len(self.requests), 5)
        self.assertTrue(all(r.get_header('User-agent') == runner.PLAYER_UA for r in self.requests))

    def test_worker_tls_context_keeps_validation_and_reuses_only_trust_store(self):
        runner.playback_tls.cache_clear()
        self.addCleanup(runner.playback_tls.cache_clear)
        with patch('ssl.create_default_context', wraps=ssl.create_default_context) as create:
            self.worker(dict(site='eporner', id='abc'), dict(site='xv', id='abc'))
            tls = runner.playback_tls()
            create.assert_called_once_with(cafile=os.environ.get('SSL_CERT_FILE'))
            self.assertTrue(tls.check_hostname)
            self.assertEqual(tls.verify_mode, ssl.CERT_REQUIRED)

    def test_worker_rejects_bad_commands_and_recovers(self):
        ep = dict(site='eporner', id='abc')
        bad = ['x' * 3000, '', '{', [], None, dict(site='ph', id='abc'), dict(site='xv', id='../x'),
               dict(site='eporner', id=123), dict(**ep, mode='download'), dict(**ep, url=XV)]
        rows = self.worker(*bad, ep)
        for result in rows[:-1]:
            self.assertIn(result, [dict(state='error', code=c) for c in ('invalid', 'unsupported')])
        self.assertEqual(rows[-1]['state'], 'done')
        self.assertEqual(len(self.requests), 2)
        self.assertEqual(self.run_job('xv', '123', 'best', 'resolve'), [dict(state='error', code='invalid')])

    def test_worker_mixed_and_hls_only_without_playlist_fetch(self):
        ep = dict(site='eporner', id='abc')
        xv = dict(site='xv', id='abc')
        ep_hls = EP + '/master.m3u8'
        xv_hls = XV.replace('movie.mp4', 'master.m3u8')
        self.formats['hls'] = {'auto': {'src': ep_hls}}
        self.xv_sources = f'setVideoHLS("{xv_hls}");'
        mixed, only = self.worker(ep, xv)
        self.assertEqual(len(mixed['formats']), 4)
        self.assertEqual(mixed['formats'][-1], dict(url=ep_hls, height=0, hls=True))
        self.assertEqual(only['formats'], [dict(url=xv_hls, height=0, hls=True)])
        del self.formats['mp4']
        self.assertEqual(self.worker(ep)[0]['formats'], [dict(url=ep_hls, height=0, hls=True)])
        for site, mode in [('eporner', 'download'), ('xv', 'probe')]:
            self.assertEqual(self.run_job(site, 'abc', 'best', mode)[-1]['code'], 'format')
        self.assertEqual(len(self.requests), 8)
        self.assertTrue(all('.m3u8' not in r.full_url for r in self.requests))

    def test_worker_rejects_protected_or_untrusted_urls(self):
        ep = dict(site='eporner', id='abc')
        xv = dict(site='xv', id='abc')
        self.ep_options = {'has_drm': True}
        self.assertEqual(self.worker(ep), [dict(state='error', code='blocked')])
        self.ep_options = {}
        self.formats = {'hls': {'cross': {'src': XV}, 'private': {'src': EP + '/a.m3u8', 'is_private': True},
                                'protected': {'src': EP + '/b.m3u8', 'has_drm': True}},
                        'mp4': {'720p': {'src': EP + '.mp4', 'drm': True}}}
        self.xv_sources = f'setVideoHLS("{EP}/master.m3u8");setVideoUrlHigh("https://other.invalid/movie.mp4");'
        self.assertEqual(self.worker(ep, xv), [dict(state='error', code='format')] * 2)
        self.status = 403
        self.assertEqual(self.worker(ep, xv), [dict(state='error', code='blocked')] * 2)

    def test_worker_limits_and_deduplicates_candidate_urls(self):
        self.formats = {'mp4': {f'{h}p': {'src': f'{EP}-{h}.mp4'} for h in range(1, 24)},
                        'hls': {str(i): {'src': f'{EP}/{i}.m3u8'} for i in range(5)}}
        self.formats['mp4']['720p'] = {'src': EP + '.mp4?' + 'x' * 4096}
        self.formats['mp4']['840p'] = {'src': EP + '.mp4#blocked'}
        row, = self.worker(dict(site='eporner', id='abc'))
        self.assertEqual(len(row['formats']), 12)
        self.assertEqual(row['formats'][0]['height'], 23)
        self.assertEqual(sum(f.get('hls', False) for f in row['formats']), 2)

    def test_validation(self):
        for args in [('xv', 'abcd_X', 'best', 'download'), ('eporner', '../path', 'best', 'probe'),
                     ('ph', 'abc1', 'best', 'probe'), ('xv', '123', '9999', 'probe'),
                     ('xv', '123', 'best', 'bad')]:
            self.assertEqual(self.run_job(*args)[-1]['state'], 'error')
        self.assertEqual(self.requests, [])
        for url in ('https://xvideos.com.invalid/foo', 'file:///foo', 'http://www.xvideos.com/',
                    'https://example.net@xvideos.com/', 'https://xvideos.com:8443/', EP):
            self.assertFalse(runner.trusted('xv', url))

    def test_ep_probe_and_quality(self):
        rows = self.run_job('eporner', 'Ab12', 'best', 'probe')
        self.assertEqual(rows, [dict(state='done', heights=[1080, 720, 360])])
        self.assertEqual(len(self.requests), 2)
        self.assertFalse(runner.RESULT.exists())
        self.assertTrue(all(r.full_url.startswith('https://') for r in self.requests))
        rows = self.run_job('eporner', 'Ab12', '720', 'download')
        self.assertEqual(self.requests[-1].full_url, EP + '-720.mp4')
        self.assertEqual(rows[-2]['downloaded'], len(CLIP))
        self.assertEqual(runner.RESULT.read_bytes(), CLIP)
        self.assertEqual(self.run_job('eporner', 'Ab12', '240', 'download')[-1].get('code'), 'format')

    def test_xv_no_unverified_resolution(self):
        self.assertEqual(self.run_job('xv', 'a1b2', '720', 'download')[-1]['code'], 'format')
        self.assertEqual(self.run_job('xv', 'a1b2', 'best', 'download')[-1], dict(state='done', heights=[]))
        self.assertEqual(runner.RESULT.read_bytes(), CLIP)
        self.assertFalse(runner.PART.exists())

    def interrupt(self):
        class Pause(Exception):
            pass

        def progress(**row):
            if row['state'] == 'progress' and row['downloaded'] < len(CLIP):
                raise Pause
        with self.assertRaises(Pause), contextlib.redirect_stderr(io.StringIO()):
            runner.run('xv', 'a123', 'best', 'download', progress)
        self.assertGreater(runner.PART.stat().st_size, 0)
        return runner.PART.stat().st_size

    def test_resume(self):
        count = self.interrupt()
        self.assertEqual(self.run_job('xv', 'a123', 'best', 'download')[-1]['state'], 'done')
        self.assertEqual(self.requests[-1].headers['Range'], f'bytes={count}-')
        self.assertEqual(runner.RESULT.read_bytes(), CLIP)

    def test_changed_validator_restarts(self):
        self.interrupt()
        self.etag = '"v2"'
        self.media = CLIP[:8] + b'new!' + CLIP[12:]
        self.assertEqual(self.run_job('xv', 'a123', 'best', 'download')[-1]['state'], 'done')
        self.assertEqual(runner.RESULT.read_bytes(), self.media)

    def test_weak_validator_restarts_without_range(self):
        self.etag = 'W/"v1"'
        self.interrupt()
        self.assertEqual(self.run_job('xv', 'a123', 'best', 'download')[-1]['state'], 'done')
        self.assertNotIn('Range', self.requests[-1].headers)
        self.assertEqual(runner.RESULT.read_bytes(), CLIP)

    def test_inconsistent_range_does_not_publish(self):
        count = self.interrupt()
        original = self.serve

        def wrong_start(req):
            result = original(req)
            if result.status == 206:
                result.headers.replace_header('Content-Range', f'bytes {count+1}-{len(CLIP)-1}/{len(CLIP)}')
            return result

        self.serve = wrong_start
        self.assertEqual(self.run_job('xv', 'a123', 'best', 'download')[-1]['code'], 'network')
        self.assertFalse(runner.RESULT.exists())
        self.assertFalse(runner.PART.exists())

    def test_rejection(self):
        self.redirect = 'https://unrelated.invalid/movie.mp4'
        self.assertEqual(self.run_job('xv', '123', 'best', 'download')[-1]['code'], 'blocked')
        self.assertEqual(len(self.requests), 2)
        self.redirect = None
        self.media = b'not a media file'
        self.assertEqual(self.run_job('xv', '123', 'best', 'download')[-1]['code'], 'format')
        self.assertFalse(runner.RESULT.exists())
        for self.status in (401, 403, 429, 451):
            self.assertEqual(self.run_job('xv', '123', 'best', 'probe')[-1]['code'], 'blocked')

    def test_exclude_protected_or_separate_tracks(self):
        session = runner.Session('xv', 'abc')
        info = dict(id='abc', formats=[dict(url=XV)])
        for extra in (dict(id='other'), dict(is_live=True), dict(has_drm=True), dict(availability='private')):
            with self.assertRaises(runner.Failure):
                runner.select_formats(session, {**info, **extra})
        for extra in (dict(acodec='none'), dict(vcodec='none'), dict(has_drm=True), dict(protocol='m3u8_native')):
            with self.assertRaises(runner.Failure):
                runner.select_formats(session, dict(id='abc', formats=[dict(url=XV, **extra)]))


if __name__ == '__main__':
    unittest.main(verbosity=2)
