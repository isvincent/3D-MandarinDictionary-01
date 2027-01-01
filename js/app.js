'use strict';
/* 字裡行間：畫面與操作。搜尋規則在 engine.js。 */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const H = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const main = $('#main'), ORDER = ['c', 'r', 'm', 'i'], SHORT = { r: '重編本', c: '簡編本', m: '小字典', i: '成語典' };
const wurl = w => '#/w/' + encodeURIComponent(w), surl = o => '#/s?' + new URLSearchParams(o);
const HAN = /\p{Script=Han}/u, norm = s => s.replace(/[（(]變[）)]/g, '').trim();
let E, META, token = 0, lastSearch = '';

/* ───── 本機紀錄 ───── */
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('zlhj.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('zlhj.' + k, JSON.stringify(v)); return true; } catch { toast('瀏覽器不允許儲存，這次的變更不會保留'); return false; } },
};
let fav = store.get('fav', {}), notes = store.get('notes', {}), hist = store.get('hist', []), set = { fs: 18, rate: 1, ...store.get('set', {}) };
document.documentElement.style.setProperty('--fs', set.fs + 'px');

/* ───── 資料讀取（網站版抓檔案，單檔版讀內嵌資料） ───── */
const mem = new Map();
async function bytes(name) {
  const el = document.getElementById('d:' + name);
  if (el) { const b = atob(el.textContent), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  for (let n = 0; ; n++) { // 網路不穩時最多重試兩次
    try {
      const r = await fetch(`data/${name}.bin?v=${META.build}`);
      if (!r.ok) throw new Error(`讀不到資料檔 ${name}（${r.status}）`);
      return new Uint8Array(await r.arrayBuffer());
    } catch (e) { if (n === 2 || navigator.onLine === false) throw e; await new Promise(ok => setTimeout(ok, 300 * (n + 1))); }
  }
}
async function text(name) {
  const u = await bytes(name);
  if (u[0] !== 0x1f || u[1] !== 0x8b) return new TextDecoder().decode(u); // 伺服器已先解壓
  return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
}
function once(name, fn) { if (!mem.has(name)) mem.set(name, text(name).then(fn).catch(e => { mem.delete(name); throw e; })); return mem.get(name); }
const reads = () => once('reads', t => (E.loadReads(t), true));
const chars = () => once('chars', t => (E.loadChars(JSON.parse(t)), true));
const books = () => once('books', t => { const o = JSON.parse(t); return { books: new Map(o.books), authors: new Map(o.authors) }; });
const shards = new Map();
function shard(n) {
  if (shards.has(n)) { const p = shards.get(n); shards.delete(n); shards.set(n, p); return p; }
  const p = text('s/' + n).then(JSON.parse); p.catch(() => shards.delete(n));
  shards.set(n, p); if (shards.size > 48) shards.delete(shards.keys().next().value);
  return p;
}
const entry = async w => E.has(w) ? (await shard(Engine.shard(w, META.shards)))[w] : null;
const col = (d, name) => META.dicts[d].cols.indexOf(name);
const val = (d, r, name) => String(r[col(d, name)] ?? '').trim();

/* ───── 注音與田字格 ───── */
function zy(s) {
  const t = Engine.toneOf(s), mark = t === 1 ? '' : Engine.TONES[t];
  const sym = [...Engine.bare(s)].map(c => c === 'ㄧ' ? '一' : c).join('</span><span>'); // 直排時ㄧ寫作橫畫
  return `<span class="zy" aria-hidden="true"><i>${t === 5 ? '<s class="q">˙</s>' : ''}<span>${sym}</span>${mark && t !== 5 ? `<s>${mark}</s>` : ''}</i></span>`;
}
function align(w, z) { // 音節對應到字；兒化音拆回「兒」
  const syl = norm(z.split('（變）')[0]).split(/\s+/).filter(s => /[ㄅ-ㄩ]/.test(s)), cs = [...w].filter(c => !isPunct(c));
  const out = []; let k = 0;
  for (const c of cs) {
    const prev = out[out.length - 1];
    if (c === '兒' && prev && prev.length > 1 && prev.endsWith('ㄦ')) { out[out.length - 1] = prev.slice(0, -1); out.push('ㄦ'); } else out.push(syl[k++] || '');
  }
  return k === syl.length && out.every(Boolean) ? out : null;
}
const isPunct = c => { Engine.PUNCT.lastIndex = 0; return Engine.PUNCT.test(c); };
function grid(w, z) {
  const a = align(w, z || ''); let k = 0; const cs = [...w];
  return `<h2 class="grid${cs.length > 5 ? ' long' : cs.length > 2 ? ' mid' : ''}" aria-label="${H(w)}">${cs.map(c => isPunct(c) ? `<span class="p">${H(c)}</span>` : `<span class="c"><span class="box"><b>${rare(c)}</b></span>${a ? zy(a[k++]) : ''}</span>`).join('')}</h2>${z && !a ? `<p class="py">${H(z)}</p>` : ''}`;
}
const PUA = /[\ue000-\uf8ff]|[\u{f0000}-\u{10ffff}]/gu;
const rare = s => H(s).replace(PUA, c => `<span class="rare" title="教育部造字，這部裝置可能無法顯示，請至官方辭典查看">${c}</span>`);

/* ───── 釋義排版：只加連結與樣式，不增刪文字 ───── */
const hl = (h, w) => w ? h.split(H(w)).join(`<mark>${H(w)}</mark>`) : h;
function rich(s, w, links = true) {
  let out = '', buf = ''; const flush = () => { out += rare(buf).replace(/\[(例|似|反)\]/g, '<span class="eg">[$1]</span>'); buf = ''; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '《' && links) {
      const j = s.indexOf('》', i); if (j < 0) { buf += c; continue; }
      const t = s.slice(i + 1, j), b = t.split('．')[0]; flush();
      out += `《<a href="#/book/${encodeURIComponent(b)}" title="看《${H(b)}》還有哪些書證">${rare(t)}</a>》`; i = j; continue;
    }
    if (c === '「') {
      let d = 1, j = i + 1; for (; j < s.length && d; j++) d += s[j] === '「' ? 1 : s[j] === '」' ? -1 : 0;
      if (d) { buf += c; continue; }
      const t = s.slice(i + 1, j - 1), before = s.slice(Math.max(0, i - 24), i);
      flush();
      if (/[》〉詩詞文回折齣書賦曲卷傳]\S{0,12}：$/.test(before) && /[《〈]/.test(s.slice(0, i))) out += `<span class="q">「${hl(rich(t, null, false), w)}」</span>`;
      else if (t !== w && t.length <= 12 && E.has(t)) out += `「<a href="${wurl(t)}">${rare(t)}</a>」`;
      else out += `「${hl(rich(t, null, links), w)}」`;
      i = j - 1; continue;
    }
    buf += c;
  }
  flush(); return out;
}
function lines(s, w) {
  return s.split('\n').filter(l => l.trim()).map(l => {
    l = l.trim();
    if (/^\[[^\]\d]{1,5}\]$/.test(l)) return `<p class="pos">${H(l)}</p>`;
    const m = l.match(/^(\(?\d+[.)]|（[一二三四五六七八九十]+）(?:\d+\.)?)\s*(.*)$/s);
    return m ? `<p class="n"><span class="num">${H(m[1])}</span>${rich(m[2], w)}</p>` : `<p>${rich(l, w)}</p>`;
  }).join('');
}
const miniPlain = s => String(s).split('&&').map(p => p.replace(/^(.)[˙]?[ㄅ-ㄩ]+[ˊˇˋ]?$/u, '$1')).join('');
function mini(s) {
  return String(s).split('\n').map(l => `<p class="zs">${l.split('&&').map(p => { const m = p.match(/^(.)(˙?[ㄅ-ㄩ]+[ˊˇˋ]?)$/u); return m ? `<span class="c">${rare(m[1])}${zy(m[2])}</span>` : rare(p); }).reduce((a, x) => { const t = x.match(/^[」』，。、；：！？）]+/); if (t && a.length) { a.push(`<span class="nb">${a.pop()}${t[0]}</span>`, x.slice(t[0].length)); } else a.push(x); return a; }, []).join('')}</p>`).join('');
}
const wordLinks = s => [...new Set(s.replace(/\[[似反]\]/g, '').split(/[、，,。\s]+/).filter(Boolean))].map(x => E.has(x) ? `<a href="${wurl(x)}">${rare(x)}</a>` : `<span class="off">${rare(x)}</span>`).join('');
const ZCOL = { r: '注音一式', c: '注音一式', m: '注音', i: '注音' };

function rowHtml(d, r, w, many, k) {
  const g = n => val(d, r, n), z = g(ZCOL[d]), p = d === 'm' ? '' : g('漢語拼音');
  const kind = d === 'r' || d === 'c' ? String(r[META.dicts[d].cols.findIndex(c => c.startsWith('變體類型'))] ?? '').trim() : '';
  let h = many && z ? `<p class="sound"><b>${H(z)}</b>${H(p)}</p>` : '';
  if (kind) { const vz = g('變體注音'), vp = g('變體漢語拼音'); h += `<p class="sound">${kind === '變' ? '變讀' : H(kind)}${vz ? `：<b>${H(vz)}</b>${H(vp)}` : ''}</p>`; }
  if (d === 'm') return h + `<div class="def">${mini(g('解釋'))}</div>`;
  if (d !== 'i') {
    if (d === 'r' && g('辭條別名')) h += `<p class="sound">原文：${H(g('辭條別名'))}</p>`;
    return h + `<div class="def">${lines(g('釋義').replace(/\u3000?◎\s*(?=\n|$)/g, ''), w)}</div>`;
  }
  const notes = g('典源注解').split(/\n?＋\n?/).map(x => x.split('\n'));
  let sec = 0;
  const src = g('典源文獻內容').split(/\n?＋\n?/).map(t => `<div class="q">${t.replace(/\n\*(\d+)\*([^\n]*)\n/g, '$2\u0001$1\u0002').split('\n').map(l => `<p>${rare(l.replace(/^#/, '')).replace(/\u0001(\d+)\u0002/g, '<sup>$1</sup>')}</p>`).join('')}</div>${(notes[sec++] || []).filter(Boolean).map((n, i) => `<p class="sound">${i + 1}. ${rare(n)}</p>`).join('')}`).join('');
  const sub = (t, n) => g(n) ? `<h3>${t}</h3>${lines(g(n).replace(/^＋$/gm, ''), w)}` : '';
  const box = (t, body, open) => body ? `<details${open ? ' open' : ''}><summary>${t}</summary>${body}</details>` : '';
  return h + `<div class="def">${lines(g('釋義').replace(/＃/g, ''), w)}
    ${box('用法與例句', sub('語義', '用法說明-語義說明') + sub('使用類別', '用法說明-使用類別') + sub('例句', '用法說明-例句'), true)}
    ${box('典源', g('典源文獻內容') ? (g('典源文獻名稱') ? `<p>${rich(g('典源文獻名稱').replace(/＃/g, ''), w)}</p>` : '') + src + sub('參考資料', '典源參考資料') : '')}
    ${box('典故說明', g('典故說明') ? lines(g('典故說明').replace(/^＋$/gm, ''), w) : '')}
    ${box('書證', g('書證') ? lines(g('書證'), w) : '')}
    ${box('辨識', sub('形音辨誤', '辨識-形音辨誤') + sub('相同處', '辨識-同') + sub('相異處', '辨識-異') + sub('例句', '辨識-例句'))}</div>`;
}
function panel(d, e, w) {
  const m = META.dicts[d];
  if (!e[d]) return `<p>《${m.name}》未收錄「${H(w)}」。</p><div class="btns" style="margin-top:12px">${ORDER.filter(x => e[x]).map(x => `<button class="btn" data-act="tab" data-d="${x}">看${SHORT[x]}</button>`).join('')}</div>`;
  const rows = e[d];
  return rows.map((r, k) => `<div class="row">${rowHtml(d, r, w, rows.length > 1, k)}</div>`).join('') +
    `<details><summary>完整欄位</summary><div class="scroll">${rows.map(r => `<table class="raw">${m.cols.map((c, i) => String(r[i] ?? '').trim() === '' ? '' : `<tr><th scope="row">${H(c)}</th><td>${rare(r[i])}</td></tr>`).join('')}</table>`).join('')}</div></details>
    <p class="src">出處：<a href="${m.url}" target="_blank" rel="noopener">《${m.name}》</a>，版本 ${m.version}。<button class="link" data-act="cite" data-d="${d}">複製引用出處</button></p>`;
}

/* ───── 詞條 ───── */
let cur = null; // { w, e, d, cmp, box, compact }
async function openEntry(w, box, opt = {}) {
  const e = await entry(w), my = ++openEntry.n; if (!e) return false;
  await reads().catch(() => { });
  if (my !== openEntry.n || !box.isConnected) return true;
  cur = { w, e, box, cmp: false, compact: !!opt.compact, d: ORDER.find(d => e[d]) };
  drawEntry();
  if (opt.log !== false) { hist = [w, ...hist.filter(x => x !== w)].slice(0, 100); store.set('hist', hist); }
  return true;
}
openEntry.n = 0;
function drawEntry() {
  const { w, e, d, box, cmp } = cur, n = [...w].length, src = e[d] ? d : ORDER.find(x => e[x]), r0 = e[src][0];
  const z = val(src, r0, ZCOL[src]), p = src === 'm' ? '' : val(src, r0, '漢語拼音');
  box.innerHTML = `<div class="head"><div>${grid(w, z)}${p ? `<p class="py">${H(p)}</p>` : ''}</div>
    <div class="btns no-print"><button class="btn" data-act="say">朗讀</button><button class="btn" data-act="copy">複製</button><button class="btn" data-act="note" aria-expanded="${!!notes[w]}">筆記</button><button class="btn" data-act="fav" aria-pressed="${!!fav[w]}">${fav[w] ? '已收藏' : '收藏'}</button></div></div>
    <div class="tabs" role="tablist" aria-label="選擇辭典">${ORDER.map(x => `<button role="tab" id="t-${x}" aria-selected="${!cmp && x === d}" tabindex="${x === d ? 0 : -1}" class="${e[x] ? '' : 'none'}" data-act="tab" data-d="${x}">${SHORT[x]}${e[x] ? '' : '<small>未收錄</small>'}</button>`).join('')}${ORDER.filter(x => e[x]).length > 1 && !cur.compact ? `<button class="link cmp" style="border:0;background:none;color:inherit" data-act="cmp" aria-pressed="${cmp}">${cmp ? '單典閱讀' : '並列對照'}</button>` : ''}</div>
    ${cmp ? `<div class="sides">${ORDER.filter(x => e[x]).map(x => `<section><h3>《${META.dicts[x].name}》</h3><div class="panel">${panel(x, e, w)}</div></section>`).join('')}</div>` : `<div class="panel" role="tabpanel" aria-labelledby="t-${d}">${panel(d, e, w)}</div>`}
    <div class="note" ${notes[w] || cur.noting ? '' : 'hidden'}><h3><label for="note-t">我的筆記</label></h3><textarea id="note-t" rows="3" placeholder="例如：我用這個詞形容作者的文筆，因為……">${H(notes[w] || '')}</textarea><button class="btn main" data-act="savenote">儲存筆記</button></div>
    ${cur.compact ? `<p style="margin-top:18px"><a href="${wurl(w)}">開啟完整詞條頁</a></p>` : extend(w, e, n)}`;
}
function extend(w, e, n) {
  const names = { r: ['相似詞', '相反詞'], c: ['相似詞', '相反詞'], i: ['近義成語', '反義成語'] }, pick = k => Object.keys(names).flatMap(d => (e[d] || []).map(r => val(d, r, names[d][k]))).filter(Boolean).join('、');
  const syn = pick(0), ant = pick(1), id = E.map.get(w), cs = [...w].filter(c => !isPunct(c)), last = cs[cs.length - 1], rd = E.reads ? E.reads[id].filter(r => r.length) : [];
  const a = (o, t) => `<a href="${H(surl(o))}">${t}</a>`, sound = [...new Set(rd.map(r => r.map(s => E.syl[s].z + (E.syl[s].t === 1 ? 'ˉ' : '')).join(',')))];
  const go = [a({ q: w, m: 'contains' }, `含「${H(w)}」`), a({ q: w, m: 'starts' }, `「${H(w)}」開頭`), a({ q: w, m: 'ends' }, `「${H(w)}」結尾`), n > 1 ? a({ q: last, m: 'starts' }, `接龍：「${H(last)}」開頭`) : ''];
  const snd = [...sound.map(s => a({ q: s, m: 'zhuyin' }, `同音 ${H(s.replace(/,/g, ' ').replace(/ˉ/g, ''))}`)), `<a href="#/rhyme?w=${encodeURIComponent(w)}">押韻的詞</a>`];
  return `<div class="more no-print">${syn ? `<div><h3>相似詞</h3><p class="words">${wordLinks(syn)}</p></div>` : ''}${ant ? `<div><h3>相反詞</h3><p class="words">${wordLinks(ant)}</p></div>` : ''}
    <div><h3>找更多詞</h3><p class="words">${go.join('')}</p></div><div><h3>從聲音找</h3><p class="words">${snd.join('')}</p></div>
    <div><h3>從內文找</h3><p class="words">${a({ q: w, m: 'def' }, `釋義裡提到「${H(w)}」`)}</p></div>${n > 1 ? `<div><h3>拆成單字</h3><p class="words">${[...new Set(cs)].filter(c => E.has(c)).map(c => `<a href="${wurl(c)}">${rare(c)}</a>`).join('')}</p></div>` : ''}</div>`;
}

/* ───── 結果清單 ───── */
const SIZES = [['', '全部'], ['1', '單字'], ['2', '二字'], ['3', '三字'], ['4', '四字'], ['5', '五字以上']];
function list(box, ids, opt = {}) {
  let size = '', shown = 0, pool = ids;
  box.innerHTML = `${ids.length > 12 ? `<div class="seg" role="group" aria-label="依字數篩選">${SIZES.map(([v, t]) => `<button type="button" data-n="${v}" aria-pressed="${v === ''}">${t}</button>`).join('')}</div>` : ''}<p class="sr" role="status"></p><ul class="hits"></ul><button class="btn" type="button" hidden>再看 30 個</button>`;
  const ul = $('ul', box), btn = $('.hits + .btn', box);
  const more = async () => {
    const part = pool.slice(shown, shown + 30); shown += part.length;
    const els = part.map(i => {
      const w = E.words[i], li = document.createElement('li');
      li.innerHTML = `<div><a href="${wurl(w)}">${rare(w)}</a><span class="z"></span></div><div class="${opt.cls || 'snip'}"></div><div class="in">${E.dicts(i).map(d => `<span title="《${META.dicts[d].name}》">${SHORT[d][0]}</span>`).join('')}</div>`;
      ul.append(li); return [i, w, li];
    });
    btn.hidden = shown >= pool.length; if (!pool.length) ul.innerHTML = '<li><p>這個字數沒有詞目。</p></li>';
    await Promise.all(els.map(async ([i, w, li]) => {
      try {
        const e = await entry(w), d = ORDER.find(x => e[x]);
        $('.z', li).textContent = val(d, e[d][0], ZCOL[d]); $('.' + (opt.cls || 'snip'), li).innerHTML = (opt.snip || brief)(w, e, i);
      } catch { $('.' + (opt.cls || 'snip'), li).textContent = '釋義未能載入，請檢查網路。'; }
    }));
  };
  btn.onclick = more;
  $$('.seg button', box).forEach(b => b.onclick = () => {
    size = b.dataset.n; $$('.seg button', box).forEach(x => x.setAttribute('aria-pressed', x === b));
    pool = size ? ids.filter(i => size === '5' ? E.len(i) >= 5 : E.len(i) === +size) : ids; shown = 0; ul.innerHTML = ''; more(); $('[role=status]', box).textContent = `${pool.length} 個詞目`;
  });
  more();
}
const defOf = (d, r) => d === 'm' ? miniPlain(val('m', r, '解釋')) : val(d, r, '釋義');
const brief = (w, e) => { const d = ORDER.find(x => e[x]); return rare(defOf(d, e[d][0]).replace(/\s+/g, ' ').slice(0, 110)); };
function around(s, q) { // 取關鍵字前後文
  const at = s.indexOf(q[0]), a = Math.max(0, at - 28); let h = (a ? '…' : '') + rare(s.slice(a, at + 90).replace(/\s+/g, ' ')); for (const x of q) h = hl(h, x); return h;
}

/* ───── 搜尋頁 ───── */
const FORM = { min: '#f-min', max: '#f-max', dict: '#f-dict', rad: '#f-rad', strokes: '#f-strokes', tone: '#f-tone' };
const MODE = { smart: '智慧搜尋', exact: '完整詞目', contains: '包含', starts: '開頭符合', ends: '結尾符合', zhuyin: '注音', pinyin: '漢語拼音', def: '釋義全文', syn: '相似詞', ant: '相反詞' };
function submit(q) {
  const o = { q: (q ?? $('#q').value).trim(), m: $('#mode').value };
  for (const k in FORM) { const v = $(FORM[k]).value.trim(); if (v) o[k] = v; }
  hideSug();
  if (!o.q && Object.keys(o).length === 2) { $('#q').focus(); return toast('請先輸入字詞，或在進階條件填一項'); }
  const pure = Object.keys(o).length === 2 && o.m === 'smart' && E && E.has(o.q);
  const to = pure ? wurl(o.q) : surl(o); if (location.hash === to) route(); else location.hash = to;
}
async function pageSearch(p) {
  const my = token, q = p.get('q') || '', m = MODE[p.get('m')] ? p.get('m') : 'smart', f = {};
  $('#q').value = q; $('#mode').value = m;
  for (const k in FORM) { const v = p.get(k) || ''; $(FORM[k]).value = v; if (v) f[k] = /min|max|strokes/.test(k) ? +v : v; }
  if (Object.keys(f).length) toggle('adv', true);
  lastSearch = location.hash;
  const cond = [q && `${MODE[m]}「${H(q)}」`, f.min && `至少 ${f.min} 字`, f.max && `至多 ${f.max} 字`, f.dict && SHORT[f.dict], f.rad && `${H(f.rad)}部`, f.strokes && `${f.strokes} 畫`, f.tone && `聲調 ${H(f.tone)}`].filter(Boolean).join('，');
  if (['def', 'syn', 'ant'].includes(m)) return fullText(q, m, f, cond, my);
  if (E.needsReads(q, m, f)) await reads(); if (f.rad || f.strokes) await chars();
  if (my !== token) return;
  const r = E.search(q, m, f);
  main.innerHTML = `<div class="count"><h2>${r.ids.length ? `${r.ids.length.toLocaleString()} 個詞目` : '沒有符合的詞目'}</h2><p>${cond}</p></div><div id="res"></div>`;
  if (r.ids.length) return list($('#res'), r.ids);
  const cs = [...new Set([...q])].filter(c => HAN.test(c) && E.has(c));
  $('#res').innerHTML = `${cs.length ? `<p>可以改查其中的單字：</p><p class="chars">${cs.map(c => `<a href="${wurl(c)}">${rare(c)}</a>`).join('')}</p>` : ''}<p class="lead">試試較短的詞、減少條件，或到<a href="${H(surl({ q, m: 'def' }))}">釋義全文</a>裡找。「？」代表一個字，「*」代表任意字數。</p>`;
}
async function fullText(q, m, f, cond, my) {
  const keys = q.split(/[\s\u3000]+/).filter(Boolean);
  if (!keys.length) { main.innerHTML = `<h2>${MODE[m]}需要關鍵字</h2><p class="lead">請在搜尋列輸入要在內文尋找的字詞，多個關鍵字以空白分開。</p>`; return; }
  const cols = { def: { r: ['釋義'], c: ['釋義'], m: ['解釋'], i: ['釋義', '典源文獻內容', '典故說明', '書證', '用法說明-語義說明', '用法說明-例句', '辨識-例句'] }, syn: { r: ['相似詞'], c: ['相似詞'], i: ['近義成語'] }, ant: { r: ['相反詞'], c: ['相反詞'], i: ['反義成語'] } }[m];
  const idx = Object.fromEntries(Object.entries(cols).filter(([d]) => !f.dict || d === f.dict).map(([d, c]) => [d, c.map(n => col(d, n))]));
  main.innerHTML = `<h2>正在翻閱 ${META.rows.toLocaleString()} 筆資料</h2><p class="lead">${cond}。第一次全文搜尋需讀取約 ${Math.round(META.bytes / 1e6)} MB 資料，之後會使用瀏覽器暫存。</p><div class="bar2"><i></i></div>`;
  const found = new Map(), filt = Object.keys(f).length > (f.dict ? 1 : 0); let done = 0, next = 0, allow = null;
  if (filt) { await Promise.all([reads(), chars()]); allow = new Set(E.search('', 'smart', { ...f, dict: '' }).ids); }
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < META.shards && my === token) {
      const o = JSON.parse(await text('s/' + next++));
      for (const w in o) { const i = E.map.get(w); if (allow && !allow.has(i)) continue;
        hit: for (const d of ORDER) if (idx[d] && o[w][d]) for (const r of o[w][d]) { let s = idx[d].map(c => r[c] || '').join('\n'); if (d === 'm') s = miniPlain(s);
          if (m === 'def' ? keys.every(k => s.includes(k)) : keys.every(k => s.replace(/\[[似反]\]/g, '').split(/[、，\s]+/).includes(k))) { found.set(i, [d, m === 'def' ? around(s, keys) : hl(rare(s), keys[0])]); break hit; } } }
      done++; const b = $('.bar2 i'); if (b && my === token) b.style.width = done / META.shards * 100 + '%';
    }
  }));
  if (my !== token) return;
  const ids = [...found.keys()].sort((a, b) => a - b);
  main.innerHTML = `<div class="count"><h2>${ids.length ? `${ids.length.toLocaleString()} 個詞目` : '內文裡找不到'}</h2><p>${cond}</p></div><div id="res"></div>`;
  if (ids.length) list($('#res'), ids, { snip: (w, e, i) => `（${SHORT[found.get(i)[0]]}）${found.get(i)[1]}` });
  else $('#res').innerHTML = '<p class="lead">試試較短的關鍵字，或改用「包含字詞」搜尋詞目。</p>';
}

/* ───── 各頁 ───── */
function explore(n = 6) { const day = Math.floor(Date.now() / 864e5), L = META.picks.length; explore.k = explore.k ?? day * n; return Array.from({ length: n }, (_, i) => E.words[META.picks[(explore.k + i) % L]]); }
const ASKS = [[surl({ q: '^山 ~4', m: 'smart' }), '「山」開頭的四字詞'], [surl({ q: '一？一？', m: 'smart' }), '「一○一○」的詞'], ['#/book/' + encodeURIComponent('紅樓夢'), '《紅樓夢》用過哪些詞'], [surl({ q: '月光', m: 'def' }), '哪些詞的釋義提到「月光」'], [surl({ q: '', m: 'smart', tone: '平平仄仄' }), '平平仄仄的四字詞'], ['#/rhyme?w=' + encodeURIComponent('秋'), '與「秋」押韻的詞']];
function shell(w) { return `<div class="cols"><article class="sheet" id="entry"><p class="wait">正在查「${H(w)}」…</p></article><aside class="side"><section><div class="hd"><h3>今天讀幾個成語</h3><button class="link" data-act="shuffle">換一組</button></div><ul class="plain" id="picks"></ul></section><section><div class="hd"><h3>這樣也能查</h3></div><ul class="plain ask">${ASKS.map(([u, t]) => `<li><a href="${H(u)}">${t}</a></li>`).join('')}</ul></section></aside></div>`; }
const drawPicks = () => $('#picks').innerHTML = explore().map(w => `<li><a href="${wurl(w)}">${H(w)}</a></li>`).join('');
async function pageHome() { main.innerHTML = shell('行雲流水'); drawPicks(); $('#q').value = ''; await openEntry('行雲流水', $('#entry'), { log: false }); }
async function pageWord(w) {
  $('#q').value = w; $('#mode').value = 'smart';
  if (!E.has(w)) return pageSearch(new URLSearchParams({ q: w, m: 'smart' }));
  main.innerHTML = (lastSearch ? `<a class="back" href="${H(lastSearch)}">回到剛才的清單</a>` : '') + shell(w); drawPicks(); await openEntry(w, $('#entry'));
}

const SAMPLE = '晨曦穿過山嵐，湖面浮起一層薄霧。小徑在竹林裡轉了幾個彎，眼前豁然開朗，遠方的亭臺與漁舟都靜靜地停在水邊。\n老師說，作者的文章寫得行雲流水，讀來不見雕琢，卻處處可見用心。';
const rd = { text: '', how: 'word', from: -1, on: '' };
function pageRead() {
  const edit = !rd.text || rd.edit;
  main.innerHTML = `<h2>文章查詞</h2><p class="lead">貼入一段文章，點任一個詞就能查，原文會一直留在旁邊。文章只放在這個分頁，不會傳送或儲存。</p>
  <div class="reader"><div>${edit ? `<label class="sr" for="art">文章內容</label><textarea id="art" class="area" rows="11" maxlength="5000" placeholder="在這裡貼上文章，最多 5,000 字">${H(rd.text)}</textarea><div class="btns"><button class="btn main" data-act="mark">標記字詞</button><button class="btn" data-act="sample">載入範例</button></div>`
    : `<div class="btns" role="group" aria-label="查詢方式"><button class="btn" data-act="how" data-h="word" aria-pressed="${rd.how === 'word'}">依詞查詢</button><button class="btn" data-act="how" data-h="char" aria-pressed="${rd.how === 'char'}">逐字查詢</button><button class="btn" data-act="how" data-h="range" aria-pressed="${rd.how === 'range'}">自選範圍</button><button class="btn" data-act="edit">編輯文章</button><button class="btn" data-act="tolist">做成詞表</button></div>${rd.how === 'range' ? '<p class="lead" id="rhint" style="margin:10px 0 0">依序點詞的第一個字和最後一個字。查單字就點同一字兩次。</p>' : ''}<div class="text">${artHtml()}</div>`}</div>
  <section class="sheet" id="entry" aria-label="查詢結果"><p class="lead" style="margin:0">${edit ? '標記字詞後，點選的詞會在這裡顯示解釋。' : '點左側的詞查看解釋。'}</p></section></div>`;
}
function artHtml() {
  if (rd.how === 'word') return E.segment(rd.text).map(x => x.hit && HAN.test(x.w) ? `<button data-act="look" data-w="${H(x.w)}">${rare(x.w)}</button>` : H(x.w)).join('');
  return [...rd.text].map((c, i) => HAN.test(c) ? `<button data-act="${rd.how === 'char' ? 'look' : 'span'}" data-i="${i}" data-w="${H(c)}" style="border-color:transparent">${rare(c)}</button>` : H(c)).join('');
}
async function look(w) {
  const box = $('#entry'), ok = await openEntry(w, box, { compact: true });
  if (!ok) { const cs = [...new Set([...w])].filter(c => E.has(c)); cur = null; box.innerHTML = `<h3>四部辭典都沒有收錄「${H(w)}」</h3><p class="lead">可以改查單字：</p><p class="chars">${cs.map(c => `<a href="${wurl(c)}">${rare(c)}</a>`).join('')}</p>`; }
  if (innerWidth <= 860) box.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

const SHELF = [['章回小說', '紅樓夢 三國演義 水滸傳 西遊記 儒林外史 老殘遊記 鏡花緣 兒女英雄傳'], ['經書', '詩經 書經 易經 禮記 周禮 左傳 論語 孟子'], ['史書', '史記 漢書 後漢書 三國志 晉書 戰國策 國語 資治通鑑'], ['諸子與筆記', '莊子 荀子 韓非子 墨子 列子 淮南子 世說新語 聊齋志異'], ['詩文戲曲', '楚辭 文選 文心雕龍 樂府詩集 西廂記 桃花扇']];
const POETS = '唐．李白 唐．杜甫 唐．白居易 唐．韓愈 唐．柳宗元 唐．王維 唐．李商隱 唐．杜牧 晉．陶淵明 三國魏．曹植 宋．蘇軾 宋．歐陽修 宋．陸游 宋．辛棄疾 宋．王安石 元．關漢卿 元．馬致遠 明．湯顯祖'.split(' ');
const packed = s => s ? s.split(' ').length : 0;
async function pageBooks() {
  const B = await books(), my = token, li = (k, n, t = 'book') => `<li><a href="#/${t}/${encodeURIComponent(n)}">${H(t === 'book' ? n : n.split('．').pop())}</a><small>${packed(B[k].get(n)).toLocaleString()}</small></li>`;
  if (my !== token) return;
  main.innerHTML = `<h2>書證索引</h2><p class="lead">重編本的釋義大量引用古籍。這裡把它倒過來：選一本書或一位作者，看辭典用它來說明哪些詞。數字是詞目數。</p>
  <p><label for="bf">找書名或作者</label><br><input class="find" id="bf" type="search" placeholder="例如：桃花源、蘇軾、水經注"></p><div id="bhit" style="margin:16px 0 28px"></div>
  ${SHELF.map(([t, s]) => `<section class="shelf"><h3>${t}</h3><ul>${s.split(' ').filter(n => B.books.has(n)).map(n => li('books', n)).join('')}</ul></section>`).join('')}
  <section class="shelf"><h3>作者</h3><ul>${POETS.filter(n => B.authors.has(n)).map(n => li('authors', n, 'author')).join('')}</ul></section>`;
  $('#bf').oninput = ev => { const q = ev.target.value.trim(), b = [...B.books.keys()].filter(n => q && n.includes(q)).slice(0, 24), a = [...B.authors.keys()].filter(n => q && n.includes(q)).slice(0, 24); $('#bhit').innerHTML = !q ? '' : b.length + a.length ? `<ul class="tags">${b.map(n => li('books', n)).join('')}${a.map(n => li('authors', n, 'author').replace('</a>', `</a><small>${H(n.split('．')[0])}</small>`)).join('')}</ul>` : `<p>沒有名稱含「${H(q)}」的書或作者。單篇篇名可用<a href="${H(surl({ q, m: 'def' }))}">釋義全文</a>查詢。</p>`; };
}
async function pageBook(name, author) {
  const B = await books(), my = token, s = (author ? B.authors : B.books).get(name); if (my !== token) return;
  const t = author ? H(name) : `《${H(name)}》`;
  if (!s) { main.innerHTML = `<h2>${t}</h2><p class="lead">書證索引沒有收錄這個名稱，可能只被引用一次。</p><p><a href="${H(surl({ q: name, m: 'def' }))}">到釋義全文裡找</a>，或回到<a href="#/books">書證索引</a>。</p>`; return; }
  const ids = Engine.unpack(s); lastSearch = location.hash;
  main.innerHTML = `<a class="back" href="#/books">回到書證索引</a><div class="count"><h2>${t}</h2><p>重編本用它說明 ${ids.length.toLocaleString()} 個詞目</p><button class="link" data-act="rand">隨機讀一則</button></div><div id="one"></div><div id="res"></div>`;
  const key = author ? name : '《' + name, snip = (w, e) => {
    for (const r of e.r || []) { const d = val('r', r, '釋義'); let at = d.indexOf(key); if (!author) while (at >= 0 && !'》．'.includes(d[at + key.length])) at = d.indexOf(key, at + 1); if (at < 0) continue;
      const o = d.indexOf('「', at); let k = 1, j = o + 1; for (; j < d.length && k; j++) k += d[j] === '「' ? 1 : d[j] === '」' ? -1 : 0; return hl(rare(d.slice(at, o < 0 || o - at > 60 ? at + 90 : j)), w); } return ''; };
  list($('#res'), ids, { cls: 'ev', snip });
  pageBook.rand = async () => { const i = ids[Math.floor(Math.random() * ids.length)], w = E.words[i], e = await entry(w); $('#one').innerHTML = `<div class="card" style="margin:0 0 24px"><p class="ev" style="font-size:22px">${snip(w, e)}</p><p style="margin-top:12px"><a href="${wurl(w)}">查「${rare(w)}」</a></p></div>`; };
}
async function pageRadicals(r) {
  const my = token; await chars(); if (my !== token) return;
  const group = (xs, key) => { const g = new Map(); for (const x of xs) { const k = key(x); if (!g.has(k)) g.set(k, []); g.get(k).push(x); } return [...g].sort((a, b) => a[0] - b[0]); };
  if (!r) { main.innerHTML = `<h2>部首索引</h2><p class="lead">${E.rads.length} 個部首，依筆畫排列。不知道讀音的字，從部首找起。</p><div class="rads">${group(E.rads, x => x[1]).map(([n, v]) => `<b>${n ? n + ' 畫' : '其他'}</b><p class="chars">${v.map(x => `<a href="#/radical/${encodeURIComponent(x[0])}">${rare(x[0])}</a>`).join('')}</p>`).join('')}</div>`; return; }
  const cs = [...E.chars].filter(([, c]) => c.rad === r); lastSearch = location.hash;
  main.innerHTML = `<a class="back" href="#/radicals">回到部首索引</a><div class="count"><h2>${H(r)}部</h2><p>${cs.length} 字，依部首外筆畫排列</p></div><div class="rads">${group(cs, x => x[1].outer).map(([n, v]) => `<b>${n} 畫</b><p class="chars">${v.map(([i]) => `<a href="${wurl(E.words[i])}">${rare(E.words[i])}</a>`).join('')}</p>`).join('')}</div>`;
}
async function pageRhyme(p) {
  const my = token; await reads(); if (my !== token) return; const w = (p.get('w') || '').trim(), rh = w ? E.rhymesFor(w) : [], t = p.get('t') || '', k = p.get('k') || rh[0];
  main.innerHTML = `<h2>押韻找詞</h2><p class="lead">輸入一個字或詞，找出現代國語韻母相同的詞。寫現代詩、歌詞可直接用。近體詩的平水韻與入聲字需另查韻書。</p>
  <form id="rf" class="form"><label>字或詞 <input class="find" id="rw" value="${H(w)}" style="width:9em"></label><label>末字聲調 <select id="rt"><option value="">不限</option><option value="平">平聲（一、二聲）</option><option value="仄">仄聲（三、四聲）</option></select></label><button class="btn main">找押韻的詞</button></form><div id="res"></div>`;
  $('#rt').value = t; $('#rf').onsubmit = ev => { ev.preventDefault(); location.hash = '#/rhyme?' + new URLSearchParams({ w: $('#rw').value.trim(), t: $('#rt').value }); };
  if (!w) return; if (!rh.length) { $('#res').innerHTML = `<p>辭典裡查不到「${H(w)}」的讀音，請改輸入最後一個字。</p>`; return; }
  lastSearch = location.hash;
  const ids = E.search('', 'smart', { rhyme: k }).ids.filter(i => !t || E.reads[i].some(r => r.length && E.syl[r[r.length - 1]].rh === k && (t === '平' ? [1, 2] : [3, 4]).includes(E.syl[r[r.length - 1]].t))).filter(i => E.words[i] !== w);
  $('#res').innerHTML = `<div class="count"><h3>「${H(w)}」押「${k === '帀' ? '空韻（ㄓㄔㄕㄖㄗㄘㄙ）' : k}」韻，${ids.length.toLocaleString()} 個詞目</h3>${rh.length > 1 ? rh.filter(x => x !== k).map(x => `<a href="#/rhyme?${H(new URLSearchParams({ w, t, k: x }))}">改用另一讀音的「${x}」韻</a>`).join('') : ''}</div><div id="rl"></div>`;
  list($('#rl'), ids);
}
let wl = { text: '', d: 'c' };
function pageList() {
  main.innerHTML = `<h2>詞表製作</h2><p class="lead">一次查一串詞，做成可列印、可貼進 Word 或試算表的詞語表。釋義照錄辭典原文，並附出處。</p>
  <label for="wl">詞單，每行一個，或用頓號、空白分開</label><textarea id="wl" class="area" rows="5" placeholder="山嵐、豁然開朗、行雲流水">${H(wl.text)}</textarea>
  <div class="form"><label>釋義優先採用 <select id="wd">${ORDER.map(d => `<option value="${d}"${wl.d === d ? ' selected' : ''}>${META.dicts[d].name}</option>`).join('')}</select></label><button class="btn main" data-act="make">製作詞表</button><button class="btn" data-act="fromfav">帶入我的收藏</button></div><div id="wt"></div>`;
}
async function makeList() {
  wl = { text: $('#wl').value, d: $('#wd').value }; const ws = [...new Set(wl.text.split(/[\s、，,；;。]+/).filter(Boolean))].slice(0, 300), used = new Set();
  if (!ws.length) return toast('請先輸入詞單'); const pref = [wl.d, ...ORDER.filter(d => d !== wl.d)];
  const rows = await Promise.all(ws.map(async w => { const e = await entry(w); if (!e) return [w, '', '四部辭典皆未收錄', '']; const d = pref.find(x => e[x]); used.add(d); const multi = e[d].length > 1; return [w, e[d].map(r => val(d, r, ZCOL[d])).join('\n'), e[d].map(r => (multi ? val(d, r, ZCOL[d]) + '\n' : '') + defOf(d, r)).join('\n'), SHORT[d]]; }));
  const src = [...used].map(d => `《${META.dicts[d].name}》（版本編號：${META.dicts[d].version}）網址：${META.dicts[d].url}`).join('；');
  makeList.rows = [['詞目', '注音', '釋義', '辭典'], ...rows, ...(src ? [[`資料來源：中華民國教育部（Ministry of Education, R.O.C.）。${src}`]] : [])];
  $('#wt').innerHTML = `<div class="btns"><button class="btn" data-act="tsv">複製表格</button><button class="btn" data-act="csv">下載 CSV</button><button class="btn" data-act="print">列印</button></div><div class="scroll"><table class="out"><thead><tr>${makeList.rows[0].map(c => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td${i ? ' style="white-space:pre-wrap"' : ''}>${i === 0 && E.has(c) ? `<a href="${wurl(c)}">${rare(c)}</a>` : rare(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${src ? `<p class="src">${H(makeList.rows.at(-1)[0])}，依創用 CC 姓名標示－禁止改作 3.0 臺灣授權使用。</p>` : ''}`;
}
let tab = 'fav', deck = null;
function pageMy() {
  const fs = Object.entries(fav).sort((a, b) => b[1] - a[1]).map(x => x[0]), only = Object.keys(notes).filter(w => !fav[w]);
  const li = (w, x = '') => `<li><a href="${wurl(w)}">${rare(w)}</a><p>${H(x)}</p>`;
  main.innerHTML = `<h2>我的詞本</h2><p class="lead">收藏、筆記與查詢紀錄只存在這個瀏覽器。共用電腦請在離開前匯出並清除。</p>
  <div class="seg" role="group" aria-label="切換內容"><button data-act="my" data-t="fav" aria-pressed="${tab === 'fav'}">收藏與筆記（${fs.length + only.length}）</button><button data-act="my" data-t="hist" aria-pressed="${tab === 'hist'}">查詢紀錄（${hist.length}）</button><button data-act="my" data-t="card" aria-pressed="${tab === 'card'}">翻卡複習</button></div>
  ${tab === 'fav' ? (fs.length + only.length ? `<div class="btns" style="margin:14px 0"><button class="btn" data-act="export">匯出文字檔</button><button class="btn" data-act="favlist">做成詞表</button></div><ul class="mine">${fs.map(w => li(w, notes[w]) + `<button class="link" data-act="unfav" data-w="${H(w)}">取消收藏</button></li>`).join('')}${only.map(w => li(w, notes[w]) + '<span>只有筆記</span></li>').join('')}</ul>` : '<p class="lead" style="margin-top:20px">還沒有收藏。在詞條右上角按「收藏」，詞就會出現在這裡。</p>')
    : tab === 'hist' ? (hist.length ? `<div class="btns" style="margin:14px 0"><button class="btn" data-act="clearhist">清除紀錄</button></div><ul class="mine">${hist.map(w => li(w, notes[w]) + '</li>').join('')}</ul>` : '<p class="lead" style="margin-top:20px">還沒有查詢紀錄。</p>') : '<div id="deck"></div>'}`;
  if (tab === 'card') { deck = fs.sort(() => Math.random() - .5); drawCard(); }
}
async function drawCard(open) {
  const box = $('#deck'); if (!deck.length) { box.innerHTML = `<p class="lead" style="margin-top:20px">${Object.keys(fav).length ? '這一輪複習完了。再按一次「翻卡複習」可以重新開始。' : '先收藏幾個詞，就能用它們複習。'}</p>`; return; }
  const w = deck[0], e = await entry(w); if (!box.isConnected) return; if (!e) { deck.shift(); return drawCard(); }
  const d = ORDER.find(x => e[x]);
  box.innerHTML = `<div class="card"><p class="lead" style="margin:0 0 12px">還有 ${deck.length} 個。先自己說出意思，再翻面對照。</p>${grid(w, open ? val(d, e[d][0], ZCOL[d]) : '')}${open ? `<div style="margin-top:20px">${rowHtml(d, e[d][0], w)}</div><div class="btns" style="margin-top:20px"><button class="btn main" data-act="know">記得</button><button class="btn" data-act="again">稍後再看</button></div>` : '<div class="btns" style="margin-top:24px"><button class="btn main" data-act="flip">翻面看釋義</button></div>'}</div>`;
}
const WEB = location.protocol.startsWith('http') && !document.getElementById('d:words');
async function pageSettings() {
  const opt = (k, xs) => `<div class="seg" role="group">${xs.map(([v, t]) => `<button data-act="set" data-k="${k}" data-v="${v}" aria-pressed="${set[k] === v}">${t}</button>`).join('')}</div>`;
  const lic = n => document.getElementById('d:lic/' + n) ? `<button class="link" data-act="pdf" data-n="${n}">開啟使用說明</button>` : `<a href="license/${n}" target="_blank">開啟使用說明</a>`;
  main.innerHTML = `<h2 style="margin-bottom:20px">設定</h2><div class="set"><section><h3>釋義字級</h3>${opt('fs', [[16, '16'], [18, '18'], [21, '21'], [24, '24']])}<p class="def">山中的霧氣。</p></section>
  <section><h3>朗讀速度</h3>${opt('rate', [[.6, '很慢'], [.8, '慢'], [1, '一般'], [1.2, '快']])}<p class="lead" style="margin:8px 0">朗讀使用裝置的合成語音，多音字可能讀錯，請以辭典標音為準。</p><button class="btn" data-act="testsay">試聽</button></section>
  <section><h3>安裝與離線使用</h3>${WEB ? installHtml() + `<p class="lead" style="margin:4px 0">下載四部辭典（約 ${Math.round(META.bytes / 1e6)} MB）後，沒有網路也能查。清除瀏覽器資料後需重新下載。</p><div class="bar2" hidden><i></i></div><div class="btns"><button class="btn main" data-act="offline">下載離線資料</button><span id="off" role="status"></span></div>` : '<p class="lead" style="margin:4px 0">這是單檔版，四部辭典都已經在檔案裡，不需要網路。</p>'}</section>
  <section><h3>資料版本與授權</h3><p class="lead" style="margin:4px 0 12px">資料出自中華民國教育部（Ministry of Education, R.O.C.）<a href="https://language.moe.gov.tw/001/Upload/Files/site_content/M0001/respub/index.html" target="_blank" rel="noopener">國語辭典公眾授權網</a>，依創用 CC 姓名標示－禁止改作 3.0 臺灣授權。本站保留原文，只加上排版與連結。共 ${META.words.toLocaleString()} 個詞目。</p>
  <div class="scroll"><table class="out" style="margin:0"><thead><tr><th scope="col">辭典</th><th scope="col">版本編號</th><th scope="col">資料列</th><th scope="col">使用說明</th></tr></thead><tbody>${Object.values(META.dicts).map(m => `<tr><td style="font:inherit"><a href="${m.url}" target="_blank" rel="noopener">《${m.name}》</a></td><td>${m.version}</td><td>${m.rows.toLocaleString()}</td><td>${lic(m.license)}</td></tr>`).join('')}</tbody></table></div><p class="lead" style="margin:12px 0 0">本站只含文字資料，沒有官方錄音、字圖與筆順。虛線框內的字是教育部造字，請至官方辭典查看字形。</p></section>
  <section><h3>個人資料</h3><p class="lead" style="margin:4px 0">清除這個瀏覽器裡的收藏、筆記、查詢紀錄與設定。清除後無法復原。</p><button class="btn" data-act="wipe">清除個人資料</button></section></div>`;
  if (WEB && 'caches' in window) { const n = (await (await caches.open('zlhj-data-' + META.build)).keys()).filter(r => r.url.includes('/data/')).length, el = $('#off'); if (el && n >= META.shards + 4) el.textContent = '四典離線資料已備妥'; }
}
/* 安裝成 App：Chrome、Edge、Android 由瀏覽器提供安裝視窗，iOS 需手動加入主畫面 */
let installEvt = null; const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; drawInstall(); });
addEventListener('appinstalled', () => { installEvt = null; drawInstall(); toast('已安裝「字裡行間」'); });
const installText = () => installed() ? '<p class="lead" style="margin:4px 0">你正在使用已安裝的 App。</p>'
  : installEvt ? '<div class="btns"><button class="btn main" data-act="install">安裝到這部裝置</button></div>'
  : /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? '<p class="lead" style="margin:4px 0">在 Safari 按「分享」，再選「加入主畫面」，就能像 App 一樣開啟。</p>'
  : '<p class="lead" style="margin:4px 0">可從瀏覽器選單選「安裝」或「加到主畫面」。若已安裝，請從桌面或應用程式清單開啟。</p>';
const installHtml = () => `<div id="install">${installText()}</div>`;
function drawInstall() { const el = $('#install'); if (el) el.innerHTML = installText(); }
addEventListener('offline', () => toast('目前沒有網路，已下載的資料仍可查詢'));
addEventListener('online', () => toast('網路已恢復'));
async function offline(btn) {
  if (!navigator.serviceWorker || !('caches' in window)) return toast('這個瀏覽器或網址不支援離線，請改用單檔版');
  btn.disabled = true; const bar = $('.bar2', main), st = $('#off'); bar.hidden = false; st.textContent = '下載中，請保持網頁開啟';
  try {
    await navigator.serviceWorker.ready; const c = await caches.open('zlhj-data-' + META.build), all = ['words', 'reads', 'chars', 'books', ...Array.from({ length: META.shards }, (_, i) => 's/' + i)]; let n = 0, k = 0;
    await Promise.all(Array.from({ length: 6 }, async () => { while (k < all.length) { const u = `data/${all[k++]}.bin?v=${META.build}`; if (!await c.match(u)) await c.add(u); $('i', bar).style.width = ++n / all.length * 100 + '%'; } }));
    await Promise.all(Object.values(META.dicts).map(m => fetch('license/' + m.license)));
    await navigator.storage?.persist?.(); st.textContent = '四典離線資料已備妥';
  } catch { st.textContent = '下載中斷，請確認網路後再按一次，會從中斷處繼續'; }
  btn.disabled = false;
}

/* ───── 路由 ───── */
async function route() {
  if (!E) return; const my = ++token, h = decodeURI(location.hash.replace(/^#\/?/, '')) === '' ? '' : location.hash.slice(2), [path, qs] = h.split('?'), [a, ...rest] = path.split('/'), p = new URLSearchParams(qs);
  let arg = rest.join('/'); try { arg = decodeURIComponent(arg); } catch { }
  const nav = { '': 'home', w: 'home', s: 'home', book: 'books', author: 'books', radical: 'radicals' }[a] ?? a;
  document.body.classList.toggle('home', a === ''); $$('nav a').forEach(x => x.dataset.nav === nav ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current'));
  $('#nav').classList.remove('open'); $('.menu-btn').setAttribute('aria-expanded', false); $('#pick').hidden = true; hideSug(); toggle('tips', false); toggle('keys', false); if (a !== 's') { toggle('adv', false); clearAdv(); }
  if (a !== 's' && a !== 'w') { qEl.value = ''; lastSearch = ''; }
  document.title = (a === 'w' || a === 'book' || a === 'author' ? arg + '｜' : a === 'radical' ? arg + '部｜' : a === 's' ? '搜尋結果｜' : a ? ($(`nav a[data-nav="${nav}"]`)?.textContent || '') + '｜' : '') + '字裡行間';
  if (route.ran) { scrollTo(0, 0); if (a !== 's') main.focus({ preventScroll: true }); } route.ran = true; cur = null;
  const pages = { '': pageHome, w: () => pageWord(arg), s: () => pageSearch(p), read: pageRead, books: pageBooks, book: () => pageBook(arg), author: () => pageBook(arg, true), radicals: () => pageRadicals(), radical: () => pageRadicals(arg), rhyme: () => pageRhyme(p), list: pageList, my: pageMy, settings: pageSettings };
  if (!['', 'w', 'read', 'list', 'my'].includes(a)) main.innerHTML = '<p class="wait">讀取中…</p>';
  try { await (pages[a] || pageHome)(); } catch (e) { console.error(e); if (my === token) main.innerHTML = `<h2>資料沒有載入</h2><p class="lead">${H(e.message)}。請確認網路後重試。若完全離線，可改用單檔版。</p><button class="btn main" onclick="route()">重試</button>`; }
}

/* ───── 搜尋列 ───── */
let sug = -1; const qEl = $('#q'), sEl = $('#sug');
function hideSug() { sEl.hidden = true; sug = -1; qEl.setAttribute('aria-expanded', false); qEl.removeAttribute('aria-activedescendant'); }
let timer; qEl.addEventListener('input', ev => { if (ev.isComposing) return; clearTimeout(timer); timer = setTimeout(showSug, 90); });
qEl.addEventListener('compositionend', () => { clearTimeout(timer); timer = setTimeout(showSug, 90); });
function showSug() {
  if (!E || $('#mode').value !== 'smart' || document.activeElement !== qEl) return hideSug();
  const xs = E.suggest(qEl.value); if (!xs.length) return hideSug(); sug = -1;
  sEl.innerHTML = xs.map((w, i) => `<li role="option" id="sg${i}" data-act="sug" data-w="${H(w)}">${rare(w)}</li>`).join(''); sEl.hidden = false; qEl.setAttribute('aria-expanded', true);
}
qEl.addEventListener('keydown', ev => {
  if (ev.isComposing) return; const li = $$('li', sEl);
  if (ev.key === 'Escape') hideSug();
  else if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && !sEl.hidden) { ev.preventDefault(); sug = (sug + (ev.key === 'ArrowDown' ? 1 : -1) + li.length) % li.length; li.forEach((x, i) => x.setAttribute('aria-selected', i === sug)); qEl.setAttribute('aria-activedescendant', 'sg' + sug); }
  else if (ev.key === 'Enter' && sug >= 0 && !sEl.hidden) { ev.preventDefault(); submit(li[sug].dataset.w); }
});
$('#search').addEventListener('submit', ev => { ev.preventDefault(); clearTimeout(timer); submit(); });
function toggle(id, on) { const el = $('#' + id), v = on ?? el.hidden; el.hidden = !v; const b = $(`[aria-controls="${id}"]`); if (b) b.setAttribute('aria-expanded', v); return v; }
function clearAdv() { for (const k in FORM) $(FORM[k]).value = ''; }
const TIPS = [['學*', '「學」開頭的詞'], ['*學', '「學」結尾的詞'], ['一？一？', '？代表一個字'], ['^一 $二', '「一」開頭，且「二」結尾'], ['^八 ~3', '「八」開頭的三字詞'], ['^2八 ~4', '第二字是「八」的四字詞'], ['七*八', '「七」在前、「八」在後，中間不限字數'], ['七 八', '同時有「七」和「八」，順序不限'], ['三|五|七', '有其中任何一個字'], ['三 -七', '有「三」但沒有「七」'], ['ㄒㄩㄝˊ', '讀音是 ㄒㄩㄝˊ 的字。不標聲調就不限聲調'], ['ㄒㄧㄤ,ㄐㄧㄠ', '詞裡有這兩個相連的音'], ['xuexi', '漢語拼音，可連寫，可加數字標聲調，ü 可打成 v'], ['1234', '四個字的聲調依序是一、二、三、四聲']];
$('#tips').innerHTML = `<dl>${TIPS.map(([a, b]) => `<dt><button type="button" class="link" data-act="tip" data-q="${a}">${a}</button></dt><dd>${b}</dd>`).join('')}</dl>`;
$('#keys').innerHTML = ['ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏ', 'ㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙ', 'ㄧㄨㄩㄚㄛㄜㄝㄞㄟㄠㄡ', 'ㄢㄣㄤㄥㄦˉˊˇˋ˙'].map(r => [...r].map(c => `<button type="button" data-act="key" data-c="${c}">${c}</button>`).join('')).join('<span class="gap"></span>') + '<button type="button" class="wide" data-act="key" data-c=",">下一字</button><button type="button" class="wide" data-act="key" data-c="⌫">刪除</button>';

/* ───── 操作 ───── */
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2600); }
async function copy(t, ok) { try { await navigator.clipboard.writeText(t); } catch { const a = document.createElement('textarea'); a.value = t; document.body.append(a); a.select(); const done = document.execCommand('copy'); a.remove(); if (!done) return toast('無法複製，請手動選取文字'); } toast(ok); }
function save(name, t, type = 'text/plain') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + t], { type: type + ';charset=utf-8' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5e3); }
function say(t) {
  if (!window.speechSynthesis) return toast('這個瀏覽器不支援朗讀'); speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(t), v = speechSynthesis.getVoices(); u.lang = 'zh-TW'; u.rate = set.rate; u.voice = v.find(x => /zh[-_]TW|cmn[-_]Hant[-_]TW/i.test(x.lang)) || null;
  if (v.length && !u.voice) toast('裝置沒有臺灣華語語音，改用預設語音'); speechSynthesis.speak(u);
}
const setFav = (w, on) => { if (on) fav[w] = Date.now(); else delete fav[w]; return store.set('fav', fav); };
const ACT = {
  tab: b => { cur.d = b.dataset.d; cur.cmp = false; drawEntry(); $('#t-' + cur.d)?.focus(); },
  cmp: () => { cur.cmp = !cur.cmp; drawEntry(); $('[data-act=cmp]')?.focus(); },
  say: () => say(cur.w), copy: () => copy(cur.w, `已複製「${cur.w}」`),
  cite: b => { const m = META.dicts[b.dataset.d]; copy(`「${cur.w}」。中華民國教育部（Ministry of Education, R.O.C.）。《${m.name}》（版本編號：${m.version}）網址：${m.url}`, '已複製引用出處'); },
  note: b => { const n = $('.note', cur.box); n.hidden = !n.hidden; cur.noting = !n.hidden; b.setAttribute('aria-expanded', !n.hidden); if (!n.hidden) $('textarea', n).focus(); },
  savenote: () => { const t = $('#note-t').value.trim(), w = cur.w; if (t) { notes[w] = t; if (store.set('notes', notes) && setFav(w, true)) toast('筆記已儲存，並加入收藏'); } else { delete notes[w]; cur.noting = false; if (store.set('notes', notes)) toast('已刪除這則筆記'); } drawEntry(); },
  fav: () => { const on = !fav[cur.w]; if (setFav(cur.w, on)) toast(on ? '已加入收藏' : notes[cur.w] ? '已取消收藏，筆記仍保留' : '已取消收藏'); const b = $('[data-act=fav]', cur.box); b.setAttribute('aria-pressed', on); b.textContent = on ? '已收藏' : '收藏'; },
  unfav: b => { setFav(b.dataset.w, false); pageMy(); }, shuffle: () => { explore.k += 6; drawPicks(); },
  adv: () => toggle('adv'), tips: () => toggle('tips'), kbd: () => toggle('keys'), clearadv: clearAdv,
  tip: b => { $('#mode').value = 'smart'; clearAdv(); qEl.value = b.dataset.q; submit(); }, sug: b => submit(b.dataset.w),
  key: b => { const c = b.dataset.c; if (!['zhuyin', 'smart'].includes($('#mode').value)) $('#mode').value = 'zhuyin'; qEl.value = c === '⌫' ? qEl.value.slice(0, -1) : qEl.value + c; },
  mark: () => { rd.text = $('#art').value; if (!rd.text.trim()) return toast('請先貼上文章'); rd.edit = false; pageRead(); }, sample: () => { $('#art').value = SAMPLE; },
  edit: () => { rd.edit = true; pageRead(); $('#art').focus(); }, how: b => { rd.how = b.dataset.h; rd.from = -1; pageRead(); $(`[data-h=${rd.how}]`).focus(); },
  look: b => { $$('.text .on').forEach(x => x.classList.remove('on')); b.classList.add('on'); look(b.dataset.w); },
  span: b => { const i = +b.dataset.i, all = $$('.text button'); if (rd.from < 0) { rd.from = i; all.forEach(x => x.classList.toggle('on', x === b)); $('#rhint').textContent = `從「${b.dataset.w}」開始，再點最後一個字。`; return; }
    const [x, y] = [Math.min(rd.from, i), Math.max(rd.from, i)]; rd.from = -1; $('#rhint').textContent = '依序點詞的第一個字和最後一個字。查單字就點同一字兩次。'; if (y - x > 17) { all.forEach(o => o.classList.remove('on')); return toast('一次最多選 18 個字'); }
    all.forEach(o => o.classList.toggle('on', +o.dataset.i >= x && +o.dataset.i <= y)); look([...rd.text].slice(x, y + 1).join('').replace(/\s/g, '')); },
  tolist: () => { wl.text = [...new Set(E.segment(rd.text).filter(x => x.hit && [...x.w].length > 1).map(x => x.w))].join('、'); location.hash = '#/list'; },
  rand: () => pageBook.rand(), make: makeList, fromfav: () => { const f = Object.keys(fav); if (!f.length) return toast('目前沒有收藏'); $('#wl').value = f.join('、'); }, favlist: () => { wl.text = Object.keys(fav).join('、'); location.hash = '#/list'; },
  tsv: () => copy(makeList.rows.map(r => r.map(c => `"${c.replace(/"/g, '""')}"`).join('\t')).join('\n'), '已複製，可貼進試算表'), csv: () => save('詞語表.csv', makeList.rows.map(r => r.map(c => `"${c.replace(/"/g, '""')}"`).join(',')).join('\r\n'), 'text/csv'), print: () => print(),
  my: b => { tab = b.dataset.t; pageMy(); $(`[data-t=${tab}]`).focus(); }, flip: () => drawCard(true), know: () => { deck.shift(); drawCard(); }, again: () => { deck.push(deck.shift()); drawCard(); },
  clearhist: () => { if (confirm('清除全部查詢紀錄？收藏與筆記不受影響。')) { hist = []; store.set('hist', hist); pageMy(); } },
  export: () => { const ws = [...new Set([...Object.keys(fav), ...Object.keys(notes)])]; save('我的詞本.txt', '我的詞本（字裡行間）\r\n匯出日期：' + new Date().toLocaleDateString('zh-TW') + '\r\n\r\n' + ws.map(w => `${w}\r\n${notes[w] ? '筆記：' + notes[w].replace(/\n/g, '\r\n') : '（沒有筆記）'}\r\n`).join('\r\n')); },
  set: b => { const k = b.dataset.k; set[k] = +b.dataset.v; store.set('set', set); document.documentElement.style.setProperty('--fs', set.fs + 'px'); $$('button', b.parentNode).forEach(x => x.setAttribute('aria-pressed', x === b)); },
  install: async () => { const e = installEvt; if (!e) return; installEvt = null; e.prompt(); await e.userChoice; drawInstall(); },
  testsay: () => say('山嵐，山中的霧氣。'), offline, pdf: async b => { const w = open('', '_blank'), u = URL.createObjectURL(new Blob([await bytes('lic/' + b.dataset.n)], { type: 'application/pdf' })); if (w) w.location = u; else location.href = u; },
  wipe: () => { if (confirm('清除收藏、筆記、查詢紀錄與設定？清除後無法復原。')) { ['fav', 'notes', 'hist', 'set'].forEach(k => localStorage.removeItem('zlhj.' + k)); fav = {}; notes = {}; hist = []; set = { fs: 18, rate: 1 }; document.documentElement.style.setProperty('--fs', '18px'); pageSettings(); toast('個人資料已清除'); } },
};
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-act]'); if (b) { Promise.resolve(ACT[b.dataset.act](b)).catch(e => { console.error(e); toast('資料沒有載入，請確認網路後再試'); }); return; }
  if (!ev.target.closest('.bar')) hideSug();
});
document.addEventListener('keydown', ev => {
  if (ev.target.getAttribute?.('role') === 'tab' && /^Arrow(Left|Right)$/.test(ev.key)) { const k = (ORDER.indexOf(cur.d) + (ev.key === 'ArrowRight' ? 1 : 3)) % 4; ACT.tab({ dataset: { d: ORDER[k] } }); }
  if (ev.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) { ev.preventDefault(); qEl.focus(); qEl.select(); }
});
$('.menu-btn').onclick = ev => { const on = $('#nav').classList.toggle('open'); ev.target.setAttribute('aria-expanded', on); };
/* 在釋義中選字即可查 */
document.addEventListener('selectionchange', () => { clearTimeout(selectionchange.t); selectionchange.t = setTimeout(selectionchange, 180); });
function selectionchange() {
  const s = getSelection(), t = String(s).replace(/\s/g, ''), p = $('#pick'); if (!s.rangeCount || s.isCollapsed || !HAN.test(t) || [...t].length > 18 || !s.anchorNode?.parentElement?.closest('.def,.ev,.snip,.out')) { p.hidden = true; return; }
  const r = s.getRangeAt(0).getBoundingClientRect(); p.hidden = false; p.textContent = `查「${t}」`; p.style.left = Math.max(8, Math.min(innerWidth - p.offsetWidth - 8, r.left)) + scrollX + 'px'; p.style.top = r.bottom + scrollY + 8 + 'px'; p.onpointerdown = e => e.preventDefault(); p.onclick = () => { s.removeAllRanges(); p.hidden = true; location.hash = E.has(t) ? wurl(t) : surl({ q: t, m: 'smart' }); };
}

/* ───── 啟動 ───── */
window.addEventListener('hashchange', route);
(async () => {
  try {
    const m = document.getElementById('d:meta'); META = m ? JSON.parse(m.textContent) : await (await fetch('data/meta.json')).json();
    E = new Engine(await text('words')); await route();
    if (WEB && 'serviceWorker' in navigator) { navigator.serviceWorker.register('sw.js').catch(() => { }); for (const k of await caches.keys()) if (k.startsWith('zlhj-data-') && k !== 'zlhj-data-' + META.build) caches.delete(k); }
  } catch (e) { console.error(e); main.innerHTML = `<h2>辭典打不開</h2><p class="lead">${typeof DecompressionStream === 'undefined' ? '這個瀏覽器版本太舊，請更新 Chrome、Edge、Safari 或 Firefox。' : location.protocol === 'file:' ? '網站版需要透過網站伺服器開啟。請改開 dist 資料夾的「字裡行間_單檔版.html」。' : '資料沒有載入，請確認網路後重新整理。'}</p>`; }
})();
