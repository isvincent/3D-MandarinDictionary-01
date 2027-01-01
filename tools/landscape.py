"""產生首頁水墨山水（向量圖，固定亂數種子，可重現）。"""
import random, math
from pathlib import Path
R = random.Random(41); W, H = 1600, 560
def ridge(base, amp, rough, edge, seed):
    r = random.Random(seed); n = 256; h = [0.0] * (n + 1); h[0] = r.random(); h[n] = r.random(); step = n; a = 1.0
    while step > 1:
        for i in range(step // 2, n, step): h[i] = (h[i - step // 2] + h[i + step // 2]) / 2 + r.uniform(-a, a) * .5
        a *= rough; step //= 2
    lo, hi = min(h), max(h); pts = []
    for i, v in enumerate(h):
        x = i / n; env = 1 - edge * math.exp(-((x - .5) / .24) ** 2)   # 中央壓低，留給標題
        pts.append((x * W, base - (v - lo) / (hi - lo) * amp * env))
    return pts
def path(p, floor): return 'M0 %d' % floor + ''.join('L%.0f %.1f' % q for q in p) + 'L%d %dZ' % (W, floor)
o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMax slice"><defs>']
layers = [(395, 300, .56, .93, 3, '#8FAFA6', .55), (415, 235, .54, .92, 12, '#5E8A7D', .62), (432, 165, .55, .95, 27, '#2F6354', .78), (446, 88, .58, .97, 8, '#173F34', .9)]
for k, (b, a, *_, c, op) in enumerate(layers):
    o.append(f'<linearGradient id="g{k}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="{b-a}" y2="{b+6}"><stop offset="0" stop-color="{c}" stop-opacity="{op}"/><stop offset=".45" stop-color="{c}" stop-opacity="{op*.62:.2f}"/><stop offset="1" stop-color="{c}" stop-opacity="0"/></linearGradient>')
o.append('<linearGradient id="sky" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#DDE8E3"/><stop offset=".7" stop-color="#F1F5F2"/><stop offset="1" stop-color="#E3ECE8"/></linearGradient><filter id="ink" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="3" seed="4"/><feDisplacementMap in="SourceGraphic" scale="9"/></filter></defs>')
o.append(f'<rect width="{W}" height="{H}" fill="url(#sky)"/><circle cx="1236" cy="112" r="39" fill="#B8392B"/>')
o.append('<g filter="url(#ink)">')
for k, (b, a, r, e, s, c, op) in enumerate(layers): o.append(f'<path d="{path(ridge(b, a, r, e, s), b + 8)}" fill="url(#g{k})"/>')
o.append('</g><g stroke="#4E7C70" fill="none" stroke-linecap="round">')
for _ in range(46):
    y = R.uniform(455, 552); x = R.uniform(0, W); l = R.uniform(40, 200) * (y - 420) / 90
    o.append(f'<path d="M{x:.0f} {y:.0f}q{l/2:.0f} {R.uniform(-3,3):.1f} {l:.0f} 0" stroke-opacity="{R.uniform(.1,.34):.2f}" stroke-width="{R.uniform(.7,1.8):.1f}"/>')
o.append('</g>')
# 岸與亭
o.append('<path d="M70 470q60-22 130-20t150 22q-140 10-280-2Z" fill="#173F34" fill-opacity=".82"/>')
o.append('<g fill="#16342C"><path d="M176 404q34-8 48-34q14 26 48 34q-4 3-10 2q-38-7-76 0q-6 1-10-2Z"/><path d="M192 408h64v3h-64zM196 410h3v42h-3zM214 410h2.4v42H214zM232 410h2.4v42H232zM249 410h3v42h-3zM188 450h72v5h-72zM222.600 358h3v14h-3z"/><path d="M196 438h56v1.800h-56z"/></g>')
# 漁舟
o.append('<g fill="#16342C"><path d="M1040 486q50 15 112-3q-12 17-54 18q-42 0-58-15Z"/><path d="M1086 489q3-18 20-18t19 15z" fill-opacity=".8"/><path d="M1064 489q1-13 6-15q6 3 6 16z"/><path d="M1060 473q10-9 20 1q-10-3-20-1Z"/></g><path d="M1068 480L1022 448" stroke="#16342C" stroke-width="1.300"/><path d="M1040 506q60 6 120-2" stroke="#16342C" stroke-opacity=".3" fill="none" stroke-width="2"/></svg>')
p = Path(__file__).resolve().parent.parent / 'images' / 'landscape.svg'; p.write_text(''.join(o), 'utf8'); print(p.stat().st_size)
