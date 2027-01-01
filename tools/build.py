"""由教育部公眾授權資料（source/*.zip）產生網站資料檔。
用法：python tools/build.py
只清除試算表匯出的控制字元，不更動詞目、音讀、釋義等內容。"""
import openpyxl, zipfile, io, json, re, gzip, unicodedata, hashlib, random, shutil
from pathlib import Path
from collections import defaultdict, Counter
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'data'
SHARDS = 256
DICTS = [  # 代號, 檔名樣式, 詞目欄, 注音欄, 拼音欄, 名稱, 網址, 說明檔
    ('r', 'dict_revised_2015_*.zip', 0, 8, 11, '重編國語辭典修訂本', 'https://dict.revised.moe.edu.tw/', 'reviseddict_10312.pdf'),
    ('c', 'dict_concised_2014_*.zip', 0, 6, 9, '國語辭典簡編本', 'https://dict.concised.moe.edu.tw/', 'conciseddict_10312.pdf'),
    ('m', 'dict_mini_2019_*.zip', 0, 4, None, '國語小字典', 'https://dict.mini.moe.edu.tw/', 'minidict_10312.pdf'),
    ('i', 'dict_idioms_2020_*.zip', 1, 2, 3, '成語典', 'https://dict.idioms.moe.edu.tw/', 'idiomsdict_10409.pdf'),
]
EXPECT = {  # 欄名變動時立即停止，避免欄位錯置
    'r': ['字詞名', '注音一式', '漢語拼音', '釋義'], 'c': ['字詞名', '注音一式', '漢語拼音', '釋義'],
    'm': ['單字', '注音', '解釋'], 'i': ['成語', '注音', '漢語拼音', '釋義']}

def clean(v):
    if v is None: return ''
    if isinstance(v, float) and v.is_integer(): v = int(v)
    if not isinstance(v, str): return v
    v = v.replace('_x000D_', '').replace('\r', '').replace('\u200b', '').replace('\ufeff', '')
    m = re.fullmatch(r'="(.*)"', v)
    return (m.group(1) if m else v).strip(' \t\n\u3000')

def read(job):
    key, pat = job
    path = sorted((ROOT / 'source').glob(pat))[-1]
    cache = ROOT / 'tools' / '.cache' / (path.stem + '.json')   # 解析結果快取，來源檔更新後自動失效
    if cache.exists() and cache.stat().st_mtime > path.stat().st_mtime:
        return tuple(json.loads(cache.read_text('utf8')))
    with zipfile.ZipFile(path) as z:
        name = [n for n in z.namelist() if n.endswith('.xlsx') and re.search(r'\d{8}\.xlsx$', n)][0]
        ws = openpyxl.load_workbook(io.BytesIO(z.read(name)), read_only=True).worksheets[0]
        ws.reset_dimensions()
        rows = [[clean(v) for v in r] for r in ws.iter_rows(values_only=True)]
    head = rows[0]
    for need in EXPECT[key]:
        if need not in head: raise SystemExit(f'{path.name} 缺少欄位：{need}')
    data = [r + [''] * (len(head) - len(r)) for r in rows[1:] if any(v != '' for v in r)]
    res = (key, re.search(r'(\d{4}_\d{8})', path.name).group(1), head, data)
    cache.parent.mkdir(exist_ok=True); cache.write_text(json.dumps(res, ensure_ascii=False), 'utf8')
    return res

def write(name, text):
    p = OUT / (name + '.bin'); p.parent.mkdir(parents=True, exist_ok=True)
    b = gzip.compress(text.encode('utf8'), 9, mtime=0); p.write_bytes(b); return len(b)

dump = lambda o: json.dumps(o, ensure_ascii=False, separators=(',', ':'))
ZY = re.compile(r'^˙?[ㄅ-ㄩ]+[ˊˇˋ]?ㄦ?$')
def b36(n):
    s = ''
    while True:
        n, r = divmod(n, 36); s = '0123456789abcdefghijklmnopqrstuvwxyz'[r] + s
        if not n: return s
def delta(ids):
    last = 0; o = []
    for i in sorted(ids): o.append(b36(i - last)); last = i
    return ' '.join(o)

def main():
    with ProcessPoolExecutor(4) as ex: loaded = {r[0]: r for r in ex.map(read, [(d[0], d[1]) for d in DICTS])}
    if OUT.exists(): shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    entries = defaultdict(dict); reads = defaultdict(list); order = {}; chars = {}; books = defaultdict(set); authors = defaultdict(set)
    pairs = defaultdict(Counter); main_idiom = set()
    bits = {'r': 1, 'c': 2, 'm': 4, 'i': 8}; mask = Counter()
    dyn = '漢魏晉宋齊梁陳隋唐元明清金遼周'
    au = re.compile(r'(?:^|[。」！？\n）])((?:[%s]|[^。「」\n．]{1,3}[漢魏晉宋齊梁陳唐周蜀])．[^．〈《。「」，\n]{2,4})(?=[〈《])' % dyn)
    for key, _, t, z, p, *_ in DICTS:
        _, ver, head, data = loaded[key]
        for n, r in enumerate(data):
            w = str(r[t]).strip()
            if not w: raise SystemExit(f'{key} 第 {n+2} 列沒有詞目')
            entries[w].setdefault(key, []).append(r); mask[w] |= bits[key]
            order.setdefault(w, (len(DICTS) - 0, len(order)))
            for k, part in enumerate(re.split(r'（變）', str(r[z]))):
                syl = [s for s in part.split() if ZY.match(s)]
                if syl and syl not in reads[w]: reads[w].append(syl)
                if p is not None:
                    pp = re.split(r'（變）', str(r[p]))
                    if k < len(pp):
                        ps = [x for x in pp[k].split() if re.search(r'[a-z]', unicodedata.normalize('NFD', x.lower()))]
                        if len(ps) == len(syl):
                            for a, b in zip(syl, ps): pairs[a][unicodedata.normalize('NFC', b.lower().strip(',.，'))] += 1
            if len(w) == 1:
                ri = {'r': (4, 5, 6), 'c': (2, 3, 4), 'm': (1, 2, 3)}.get(key)
                if ri and w not in chars and r[ri[0]] and str(r[ri[1]]).strip().isdigit():
                    chars[w] = (str(r[ri[0]]).strip(), int(r[ri[1]]), int(str(r[ri[2]]).strip() or 0))
            if key == 'r':
                for b in re.findall(r'《([^》．]+)', str(r[15])): books[b.strip()].add(w)
                for a in au.findall(str(r[15])): authors[a].add(w)
            if key == 'i' and r[21] == '主條成語': main_idiom.add(w)
    # 排序：簡編本／小字典／成語典收錄者在前（較常用），其餘依重編本原序
    words = sorted(entries, key=lambda w: (0 if mask[w] & 14 else 1, order[w][1]))
    idx = {w: i for i, w in enumerate(words)}
    sizes = {'words': write('words', '\n'.join(words) + '\n\n' + ''.join('%x' % mask[w] for w in words))}
    syl = [s for s, _ in Counter(s for w in words for rd in reads[w] for s in rd).most_common()]
    sid = {s: b36(i) for i, s in enumerate(syl)}
    no_py = [s for s in syl if s not in pairs]
    sizes['reads'] = write('reads', dump([[s, pairs[s].most_common(1)[0][0] if s in pairs else ''] for s in syl]) + '\n' +
                           '\n'.join('|'.join(' '.join(sid[s] for s in rd) for rd in reads[w]) for w in words))
    rads = sorted({c[0] for c in chars.values()}, key=lambda r: (chars.get(r, ('', 99, 0))[1], r))
    sizes['chars'] = write('chars', dump({'rads': [[r, chars[r][1] if r in chars else 0] for r in rads],
                           'chars': [[idx[w], rads.index(v[0]), v[1], v[2]] for w, v in chars.items()]}))
    pack = lambda d, m: [[k, delta(idx[w] for w in v)] for k, v in sorted(d.items(), key=lambda kv: -len(kv[1])) if len(v) >= m]
    sizes['books'] = write('books', dump({'books': pack(books, 2), 'authors': pack(authors, 2)}))
    sh = defaultdict(dict)
    for w in words: sh[sum(map(ord, w)) % SHARDS][w] = {k: [trim(r) for r in v] for k, v in entries[w].items()}
    with ThreadPoolExecutor(6) as ex: total = sum(ex.map(lambda i: write(f's/{i}', dump(sh[i])), range(SHARDS)))
    picks = [idx[w] for w in words if w in main_idiom and mask[w] & 3 == 3 and len(w) == 4]
    random.Random(7).shuffle(picks)
    h = hashlib.sha256()
    for p in sorted(OUT.rglob('*.bin')): h.update(p.read_bytes())
    meta = {'build': h.hexdigest()[:10], 'shards': SHARDS, 'words': len(words), 'rows': sum(len(loaded[d[0]][3]) for d in DICTS),
            'bytes': total + sum(sizes.values()), 'picks': picks[:900],
            'dicts': {d[0]: {'name': d[5], 'url': d[6], 'license': d[7], 'version': loaded[d[0]][1], 'rows': len(loaded[d[0]][3]), 'cols': loaded[d[0]][2]} for d in DICTS}}
    (OUT / 'meta.json').write_text(dump(meta), encoding='utf8')
    print('詞目', len(words), '列', meta['rows'], '索引', sizes, '分片合計', total)
    print('無對應拼音的音節', no_py[:30], len(no_py)); print('部首', len(rads), '典籍', len(books), '作者', len(authors), '探索', len(picks))

def trim(r):
    r = list(r)
    while r and r[-1] == '': r.pop()
    return r

if __name__ == '__main__': main()
