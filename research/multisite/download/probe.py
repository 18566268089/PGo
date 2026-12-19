"""Only the bundled synthetic clip and a loopback HTTP server are used."""
import hashlib, http.server, pathlib, resource, struct, sys, threading, time

Path = pathlib.Path
clip = Path("clip.mp4").read_bytes()
pad = 2**20
media = clip + struct.pack(">I4s", pad, b"free") + bytes(pad - 8)
ranges = []
playlist = b"""#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=400000,RESOLUTION=640x360
low.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=1600000,RESOLUTION=1280x720
high.m3u8
"""

class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path not in ("/clip.mp4", "/test.m3u8"):
            return self.send_error(404)
        video = self.path == "/clip.mp4"
        data = media if video else playlist
        offset = int(self.headers.get("Range", "bytes=0-")[6:].split("-")[0])
        print("GET", self.path, offset, flush=True)
        if video:
            ranges.append(offset)
        self.send_response(206 if offset else 200)
        if offset:
            self.send_header("Content-Range", f"bytes {offset}-{len(data)-1}/{len(data)}")
        self.send_header("Content-Type", "video/mp4" if video else "application/vnd.apple.mpegurl")
        self.send_header("Content-Length", str(len(data)-offset))
        self.send_header("Accept-Ranges", "bytes")
        self.end_headers()
        try:
            for pos in range(offset, len(data), 8192):
                self.wfile.write(data[pos:pos+8192])
                time.sleep(.035)
        except (BrokenPipeError, ConnectionResetError):
            pass

server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_port}"
import faulthandler
faulthandler.dump_traceback_later(30, exit=True)
sys.path.insert(0, str(Path("ytdlp").resolve()))
from yt_dlp import YoutubeDL
from yt_dlp.version import __version__
from yt_dlp.extractor import gen_extractor_classes
from yt_dlp.utils import DownloadCancelled
print("python", sys.version.split()[0], "yt-dlp", __version__)
names = {cls.ie_key().lower() for cls in gen_extractor_classes()}
print("registry PH", "pornhub" in names, "EP", "eporner" in names)
progress = []
def onprogress(event):
    if event["status"] != "downloading":
        return
    n = event["downloaded_bytes"]
    progress.append(n)
    if interrupt and n >= 196608:
        raise DownloadCancelled()
params = dict(proxy="",cachedir=False,socket_timeout=5,retries=0,quiet=True,
              noprogress=True,continuedl=True,outtmpl="result.mp4",progress_hooks=[onprogress])
print("starting transfer")
partial = Path("result.mp4.part")
interrupt = True
try:
    with YoutubeDL(params) as y:
        y.download([base+"/clip.mp4"])
except DownloadCancelled:
    pass
import gc
del y
gc.collect()
size = partial.stat().st_size
print("interrupted_bytes", size)
assert 0 < size < len(media)
time.sleep(.75)
interrupt = False
begin = time.monotonic()
with YoutubeDL(params) as y:
    assert y.download([base+"/clip.mp4"]) == 0
actual = Path("result.mp4").read_bytes()
print("range_offsets",ranges,"progress_events",len(progress),"resume_ms",round((time.monotonic()-begin)*1000))
print("python_maxrss_kib",resource.getrusage(resource.RUSAGE_SELF).ru_maxrss)
print("size",len(actual),"sha256",hashlib.sha256(actual).hexdigest(),"equal",actual==media)
assert size in ranges and actual == media
try:
    with YoutubeDL(dict(params, format="best[height<=720]",simulate=True)) as y:
        info=y.extract_info(base+"/test.m3u8",download=False)
        print("synthetic_height",info.get("height"))
except Exception as e:
    print("format_test_error", str(e)[-200:])
print("foreground_verified")
time.sleep(2)
faulthandler.cancel_dump_traceback_later()
faulthandler.dump_traceback_later(55, exit=True)
print("background_trial")
time.sleep(.5)
start = time.monotonic()
with YoutubeDL(dict(params, outtmpl="background.mp4")) as y:
    assert y.download([base+"/clip.mp4"]) == 0
assert Path("background.mp4").read_bytes() == media
print("second_transfer_ms",round((time.monotonic()-start)*1000))
server.shutdown()
faulthandler.cancel_dump_traceback_later()
