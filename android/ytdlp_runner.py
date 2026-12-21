"""Isolated download jobs or a reusable, metadata-only playback worker."""
import contextlib
import errno
from functools import cache
import json
import os
from pathlib import Path
import re
import shutil
import sys
import time
from urllib import error, parse, request


HOSTS = {
    'eporner': ('eporner.com',),
    'xv': ('xvideos.com', 'xvideos2.com', 'xvideos-cdn.com'),
}
RESULT = Path('result.mp4')
PART = Path('result.mp4.part')
RESUME = Path('resume.json')
# Keep the playback request identity consistent with CheckedMediaDataSource.
PLAYER_UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36'
REQUEST_LIMIT = 512
FORMAT_LIMIT = 12
URL_LIMIT = 4096


class Failure(Exception):
    """The only errors that can travel across the process boundary."""


def require(condition, code='blocked'):
    if not condition:
        raise Failure(code)


def target(site, video_id):
    if site == 'eporner':
        require(re.fullmatch(r'[A-Za-z0-9]{1,80}', video_id), 'invalid')
        return f'https://www.eporner.com/video-{video_id}/'
    if site == 'xv':
        require(re.fullmatch(r'[a-z0-9]{1,80}', video_id), 'unsupported')
        dot = '' if video_id.isdigit() else '.'
        return f'https://www.xvideos.com/video{dot}{video_id}/_'
    raise Failure('unsupported')


def trusted(site, url):
    if not isinstance(url, str) or not url.startswith('https://') or re.search(r'[\s\\\x00-\x1f]', url):
        return False
    try:
        address = parse.urlsplit(url)
        host = address.hostname or ''
        return (address.username is None and address.port in (None, 443)
                and re.fullmatch(r'[a-z0-9-]+(?:\.[a-z0-9-]+)*', host) is not None
                and any(host == d or host.endswith('.' + d) for d in HOSTS.get(site, ())))
    except ValueError:
        return False


class RestrictedRedirect(request.HTTPRedirectHandler):
    max_redirections = 4

    def __init__(self, check):
        self.check = check

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        self.check(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


@cache
def playback_tls():
    # Loading the trust store for each swipe costs more than hot extraction.
    # Only the verified TLS context is shared, never cookies or request state.
    import ssl
    context = ssl.create_default_context(cafile=os.environ.get('SSL_CERT_FILE'))
    if ssl.HAS_ALPN:
        context.set_alpn_protocols(['http/1.1'])
    return context


class Session:
    """Use a single HTTPS transport for the fixed extractor and the MP4 transfer."""

    def __init__(self, site, video_id, *, playback=False):
        self.site = site
        self.video_id = video_id
        self.page = target(site, video_id)
        self.media = False
        self.validator = None
        self.length = None
        handlers = [request.ProxyHandler({}), RestrictedRedirect(self.check)]
        if playback:
            handlers.append(request.HTTPSHandler(context=playback_tls()))
        self.opener = request.build_opener(*handlers)

    def check(self, url):
        require(trusted(self.site, url))
        if self.media:
            return
        u = parse.urlsplit(url)
        if self.site == 'xv':
            require(u.hostname in ('www.xvideos.com', 'xvideos.com', 'www.xvideos2.com', 'xvideos2.com'))
            require(re.fullmatch(r'/video\.?' + self.video_id + r'(?:/[^/]*)?/?', u.path))
        else:
            require(u.hostname in ('www.eporner.com', 'eporner.com'))
            require(re.fullmatch(r'/(?:video-|hd-porn/|embed/|xhr/video/)' + self.video_id + r'(?:/[^/]*)?/?', u.path))

    def open(self, req, user_agent):
        # The bundled EP extractor spells its metadata endpoint with a legacy
        # scheme. Upgrade only that exact endpoint before making any request.
        url = req.url
        if (self.site == 'eporner' and not self.media and
                url.partition('?')[0] == 'http://www.eporner.com/xhr/video/' + self.video_id):
            url = 'https:' + url[5:]
        self.check(url)
        require(req.method == 'GET' and req.data is None)
        headers = {'User-Agent': user_agent, 'Accept-Encoding': 'identity'}
        if self.media:
            headers['Referer'] = self.page
            if req.headers.get('Range'):
                headers['Range'] = req.headers['Range']
                if self.validator:
                    headers['If-Range'] = self.validator
        try:
            response = self.opener.open(request.Request(url, headers=headers), timeout=18)
        except error.HTTPError as exc:
            exc.close()
            if exc.code == 416 and self.media:
                PART.unlink(missing_ok=True)
                raise Failure('network')
            if exc.code in (401, 403, 407, 429, 451):
                raise Failure('blocked')
            raise Failure('network' if exc.code >= 500 else 'unavailable')
        if self.media:
            try:
                self.track(response, headers.get('Range'))
            except Exception:
                response.close()
                raise
        return response

    def prepare(self, fmt):
        self.media = True
        self.identity = [self.site, self.video_id, fmt.get('format_id'), height(fmt), fmt.get('vcodec')]
        require(not any(p.is_symlink() for p in (RESULT, PART, RESUME)), 'invalid')
        try:
            last = json.loads(RESUME.read_text('utf-8'))
        except (OSError, ValueError):
            last = {}
        if not isinstance(last, dict) or last.get('identity') != self.identity:
            RESULT.unlink(missing_ok=True)
            PART.unlink(missing_ok=True)
            return
        self.length = last.get('length')
        self.validator = last.get('validator')
        if not self.validator or (self.length and PART.exists() and PART.stat().st_size >= self.length):
            PART.unlink(missing_ok=True)

    def track(self, response, requested):
        h = response.headers
        require(response.status in (200, 206), 'network')
        require(h.get_content_type() not in ('text/html', 'application/json', 'application/vnd.apple.mpegurl'), 'format')
        tag = h.get('ETag', '')
        validator = tag if tag.startswith('"') else h.get('Last-Modified')
        if response.status == 206:
            interval = re.fullmatch(r'bytes (\d+)-(\d+)/(\d+)', h.get('Content-Range', ''))
            if not (interval and requested == f'bytes={interval[1]}-' and self.validator and
                    self.validator == validator and int(interval[2]) + 1 == int(interval[3]) and
                    self.length in (None, int(interval[3]))):
                PART.unlink(missing_ok=True)
                raise Failure('network')
            self.length = int(interval[3])
        else:
            self.length = int(h['Content-Length']) if h.get('Content-Length', '').isdigit() else None
            if requested:
                PART.unlink(missing_ok=True)
        self.validator = validator
        remaining = (self.length or 0) - (PART.stat().st_size if PART.exists() else 0)
        require(remaining <= shutil.disk_usage('.').free, 'space')
        RESUME.write_text(json.dumps({'identity': self.identity, 'length': self.length, 'validator': validator}), 'utf-8')


def height(fmt):
    value = fmt.get('height')
    return value if type(value) is int and 0 < value <= 8640 else 0


def select_formats(session, info, *, has_manifest=False):
    require(info.get('id') == session.video_id and info.get('_type', 'video') == 'video')
    require(not info.get('is_live') and info.get('live_status') in (None, 'not_live', 'was_live'))
    require(not info.get('has_drm') and info.get('availability') in (None, 'public', 'unlisted'))
    results = []
    for f in info.get('formats') or []:
        if not trusted(session.site, f.get('url')) or f.get('has_drm') or f.get('fragments'):
            continue
        if f.get('protocol') not in (None, 'https') or f.get('ext') not in (None, 'mp4'):
            continue
        if f.get('acodec') == 'none' or f.get('vcodec') == 'none':
            continue
        if not (parse.urlsplit(f['url']).path.lower().endswith('.mp4') or
                f.get('format_id') in ('mp4-low', 'mp4-high') or f.get('ext') == 'mp4'):
            continue
        results.append(f)
    require(results or has_manifest, 'format')
    return results


def format_priority(fmt):
    return (height(fmt), fmt.get('quality') or 0, fmt.get('vcodec') != 'av1', fmt.get('fps') or 0)


def playback_public(item):
    return (item.get('availability') in (None, 'public') and not item.get('is_live')
            and item.get('live_status') in (None, 'not_live', 'was_live')
            and not any(item.get(k) for k in ('has_drm', 'drm', 'is_encrypted', 'is_private')))


def playback_url(url):
    return (len(url) <= URL_LIMIT and url.isascii() and url.isprintable()
            and '"' not in url and '#' not in url)


def playback_formats(formats, manifests):
    # The Android side consumes this through a private pipe. Never send titles,
    # cookies, arbitrary headers or extractor diagnostics across that boundary.
    results, seen = [], set(manifests)
    for fmt in sorted(formats, key=format_priority, reverse=True):
        url = fmt['url']
        if url in seen or not playback_url(url) or not playback_public(fmt):
            continue
        seen.add(url)
        results.append({'url': url, 'height': height(fmt)})
        if len(results) >= FORMAT_LIMIT - len(manifests):
            break
    results.extend({'url': url, 'height': 0, 'hls': True} for url in manifests)
    require(results, 'format')
    return results


def engine():
    # Python caches these imports across requests. Keep the extractor and
    # transport instances per-request so no site state is reused.
    os.environ['YTDLP_NO_PLUGINS'] = '1'
    from yt_dlp import YoutubeDL
    from yt_dlp.extractor.eporner import EpornerIE
    from yt_dlp.extractor.xvideos import XVideosIE
    return YoutubeDL, {'eporner': EpornerIE, 'xv': XVideosIE}


def run(site, video_id, quality, mode, emit):
    require(mode in ('probe', 'download', 'resolve') and (quality == 'best' or
            re.fullmatch(r'[1-9][0-9]{0,3}', quality) and int(quality) <= 8640), 'invalid')
    session = Session(site, video_id, playback=mode == 'resolve')
    YoutubeDL, extractors = engine()
    from yt_dlp.networking._urllib import UrllibResponseAdapter
    from yt_dlp.networking.exceptions import TransportError
    from yt_dlp.utils import ExtractorError

    class PublicYDL(YoutubeDL):
        def urlopen(self, req):
            return UrllibResponseAdapter(session.open(req, self.params['http_headers']['User-Agent']))

    manifests = []

    class MetadataIE(extractors[site]):
        def _download_json(self, *args, **kwargs):
            data = super()._download_json(*args, **kwargs)
            # EP's extractor drops per-source protection flags when building
            # its format list. Exclude flagged sources before that conversion.
            if mode == 'resolve' and site == 'eporner' and isinstance(data, dict):
                require(playback_public(data))
                for variants in (data.get('sources') or {}).values():
                    if isinstance(variants, dict):
                        for key, variant in list(variants.items()):
                            if isinstance(variant, dict) and not playback_public(variant):
                                del variants[key]
            return data

        def _extract_m3u8_formats(self, url, *args, **kwargs):
            # Leave playlist validation (including encryption checks) to Android.
            # Returning no formats also prevents XV probing media URLs itself.
            if (mode == 'resolve' and len(manifests) < 2 and url not in manifests
                    and trusted(site, url) and playback_url(url) and playback_public(kwargs)):
                manifests.append(url)
            return []

    last_report = 0

    def progress(event):
        nonlocal last_report
        now = time.monotonic()
        if event['status'] != 'finished' and now - last_report < 0.3:
            return
        last_report = now
        emit(state='progress', downloaded=int(event.get('downloaded_bytes') or 0),
             total=int(event.get('total_bytes') or 0), speed=int(event.get('speed') or 0))

    options = dict(quiet=True, no_warnings=True, noprogress=True, noplaylist=True, cachedir=False,
                   geo_bypass=False, proxy='', continuedl=True, retries=0, updatetime=False,
                   progress_hooks=[progress])
    if mode == 'resolve':
        options['http_headers'] = {'User-Agent': PLAYER_UA}
    try:
        with PublicYDL(options, auto_init=False) as ydl:
            ie = MetadataIE(ydl)
            require(ie._match_id(session.page) == video_id, 'unsupported')
            info = ie.extract(session.page)
            formats = select_formats(session, info, has_manifest=bool(manifests))
            if mode == 'resolve':
                require(playback_public(info))
                emit(state='done', formats=playback_formats(formats, manifests),
                     userAgent=ydl.params['http_headers']['User-Agent'])
                return
            heights = sorted({height(f) for f in formats if height(f)}, reverse=True)
            if mode == 'download':
                choices = [f for f in formats if quality == 'best' or 0 < height(f) <= int(quality)]
                require(choices, 'format')
                fmt = max(choices, key=format_priority)
                session.prepare(fmt)
                ok, _ = ydl.dl(str(RESULT), {'url': fmt['url'], 'protocol': 'https', 'ext': 'mp4',
                                             'id': video_id, 'title': 'video'})
                require(ok and RESULT.is_file(), 'network')
                if session.length and RESULT.stat().st_size != session.length:
                    RESULT.unlink()
                    raise Failure('network')
                with RESULT.open('rb') as stream:
                    valid = stream.read(12)[4:8] == b'ftyp'
                if not valid:
                    RESULT.unlink()
                    raise Failure('format')
            emit(state='done', heights=heights)
    except ExtractorError:
        raise Failure('unavailable')
    except OSError as exc:
        raise Failure('space' if exc.errno == errno.ENOSPC else 'network')
    except TransportError:
        raise Failure('network')


def serve(stream, report):
    """One bounded request per line, one reply in order. EOF ends the worker."""
    engine()
    playback_tls()
    report(state='ready')
    while line := stream.readline(REQUEST_LIMIT + 1):
        if len(line) > REQUEST_LIMIT:
            while line and not line.endswith('\n'):
                line = stream.readline(REQUEST_LIMIT + 1)
            report(state='error', code='invalid')
            continue
        try:
            require(line.isascii(), 'invalid')
            try:
                msg = json.loads(line)
            except ValueError:
                raise Failure('invalid')
            require(isinstance(msg, dict) and msg.keys() == {'site', 'id'}
                    and all(isinstance(value, str) for value in msg.values()), 'invalid')
            run(msg['site'], msg['id'], 'best', 'resolve', report)
        except Failure as failure:
            report(state='error', code=failure.args[0])
        except Exception:
            report(state='error', code='runtime')


def main(args):
    out = sys.stdout

    def report(**fields):
        print(json.dumps(fields, separators=(',', ':')), file=out, flush=True)

    with open(os.devnull, 'w') as sink, contextlib.redirect_stdout(sink), contextlib.redirect_stderr(sink):
        try:
            if args == ['serve']:
                serve(sys.stdin, report)
                return 0
            require(len(args) == 4 and args[-1] in ('probe', 'download'), 'invalid')
            run(*args, report)
            return 0
        except Failure as failure:
            report(state='error', code=failure.args[0])
        except Exception:
            report(state='error', code='runtime')
        return 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
