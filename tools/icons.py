"""由 Edge／Chrome 將圖示轉成 PWA 需要的 PNG。用法：python tools/icons.py"""
import subprocess, tempfile, os
from pathlib import Path
from PIL import Image
R = Path(__file__).resolve().parent.parent; I = R / 'icons'
B = next(p for p in [r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe', r'C:\Program Files\Google\Chrome\Application\chrome.exe', '/usr/bin/google-chrome'] if os.path.exists(p))
svg = (I / 'icon.svg').read_text('utf8'); inner = svg[svg.index('<g '):svg.index('</svg>')]
full = lambda s: f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#B8392B"/><g transform="translate({256*(1-s)} {256*(1-s)}) scale({s})">{inner}</g></svg>'
def shot(s):
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
        d = Path(d); (d / 'a.html').write_text(f'<body style="margin:0">{s.replace("<svg ", "<svg width=1024 height=1024 style=display:block ", 1)}', 'utf8')
        subprocess.run([B, '--headless=new', '--disable-gpu', '--no-first-run', '--default-background-color=00000000', '--hide-scrollbars', '--window-size=1024,1024', f'--user-data-dir={d/"p"}', f'--screenshot={d/"a.png"}', (d / 'a.html').as_uri()], check=True, capture_output=True, timeout=60)
        return Image.open(d / 'a.png').convert('RGBA').copy()
a, m, t = shot(svg), shot(full(.78)), shot(full(.92))   # 一般、maskable（主體留在安全區內）、iOS
for im, n, px in [(a, 'icon-192', 192), (a, 'icon-512', 512), (m, 'maskable-192', 192), (m, 'maskable-512', 512), (t, 'apple-touch-icon', 180)]:
    im = im.resize((px, px), Image.LANCZOS); (im if n.startswith('icon') else im.convert('RGB')).save(I / f'{n}.png', optimize=True)
print(*[p.name for p in sorted(I.glob('*.png'))])
