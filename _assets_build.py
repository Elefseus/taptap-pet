import http.server, socketserver, threading, subprocess, os, shutil, functools
from PIL import Image

ROOT = os.path.dirname(os.path.abspath(__file__))
CHROME = os.environ.get("CHROME_PATH") or os.path.join(os.environ.get("PROGRAMFILES", ""), "Google", "Chrome", "Application", "chrome.exe")
PORT = 8893

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

handler = functools.partial(Quiet, directory=ROOT)
httpd = socketserver.ThreadingTCPServer(('127.0.0.1', PORT), handler)
threading.Thread(target=httpd.serve_forever, daemon=True).start()
os.makedirs(os.path.join(ROOT, 'art'), exist_ok=True)

def shot(page, out, w, h, dsf, budget=3200):
    outpath = os.path.join(ROOT, out)
    prof = os.path.join(ROOT, '.chrometmp_a_' + os.path.basename(out).replace('.', '_'))
    shutil.rmtree(prof, ignore_errors=True)
    cmd = [CHROME, '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
           '--user-data-dir=' + prof, '--window-size=%d,%d' % (w, h),
           '--force-device-scale-factor=%d' % dsf, '--virtual-time-budget=%d' % budget,
           '--screenshot=' + outpath, 'http://127.0.0.1:%d/%s' % (PORT, page)]
    p = subprocess.run(cmd, capture_output=True, timeout=120)
    if not os.path.exists(outpath):
        print('FAILED', out, p.stderr.decode('utf-8', 'ignore')[-300:])
        return
    im = Image.open(outpath)
    tw, th = w * dsf, h * dsf
    print(out, im.size)
    if im.size != (tw, th):
        im = im.crop((0, 0, min(im.size[0], tw), min(im.size[1], th)))
        im = im.resize((tw, th), Image.LANCZOS)
        im.save(outpath)
        print('  resized ->', im.size)
    shutil.rmtree(prof, ignore_errors=True)

shot('_assets_banner.html', 'art/banner-title-only.png', 1280, 720, 1, 1500)
shot('_assets_banner.html', 'art/banner.png', 1280, 720, 1, 1500)
for i in range(1, 11):
    shot('_assets_shot%d.html' % i, 'art/screenshot-%d.png' % i, 360, 640, 3, 3200)
httpd.shutdown()
print('DONE')
