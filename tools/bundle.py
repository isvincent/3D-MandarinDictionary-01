"""把網站打包成可直接點兩下開啟的單一 HTML。用法：python tools/bundle.py"""
import base64, re
from pathlib import Path
R = Path(__file__).resolve().parent.parent; S = R; b64 = lambda p: base64.b64encode(p.read_bytes()).decode()
t = (S / 'index.html').read_text('utf8'); js = lambda n: '<script>\n' + (S / n).read_text('utf8').replace('</script', '<\\/script') + '\n</script>'
t = t.replace('<link rel="stylesheet" href="css/app.css">', '<style>\n' + (S / 'css/app.css').read_text('utf8') + '</style>').replace('<link rel="manifest" href="manifest.webmanifest">\n', '')
t = re.sub(r'<link rel="(icon|apple-touch-icon)" href="icons/[\w-]+\.png"[^>]*>\n', '', t)
t = t.replace('href="icons/icon.svg"', f'href="data:image/svg+xml;base64,{b64(S/"icons/icon.svg")}"').replace('src="images/landscape.svg"', f'src="data:image/svg+xml;base64,{b64(S/"images/landscape.svg")}"')
D = S / 'data'; tags = ['<script type="application/json" id="d:meta">' + (D / 'meta.json').read_text('utf8').replace('</', '<\\/') + '</script>']
tags += [f'<script type="text/plain" id="d:{p.relative_to(D).with_suffix("").as_posix()}">{b64(p)}</script>' for p in sorted(D.rglob('*.bin'))]
tags += [f'<script type="text/plain" id="d:lic/{p.name}">{b64(p)}</script>' for p in sorted((S / 'license').glob('*.pdf'))]
t = t.replace('<script src="js/engine.js"></script>', '\n'.join(tags) + '\n' + js('js/engine.js')).replace('<script src="js/app.js"></script>', js('js/app.js'))
assert not re.search(r'(src|href)="(?!data:|https?:|#|\$|\')[\w./-]+\.(js|css|svg|png)"', t)
o = R / 'dist' / '字裡行間_單檔版.html'; o.parent.mkdir(exist_ok=True); o.write_text(t, 'utf8'); print(o.stat().st_size // 1_000_000, 'MB')
