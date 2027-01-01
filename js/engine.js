/* 搜尋引擎：不依賴畫面，瀏覽器與測試共用。 */
(function (root) {
'use strict';
const ZY = /^[˙ㄅ-ㄩˉˊˇˋ]+$/, PUNCT = /[，。、；：！？「」『』（）．·,.;:!?()\s—─…]/g;
const TONES = ['', 'ˉ', 'ˊ', 'ˇ', 'ˋ', '˙'];
const INITIAL = /^[ㄅ-ㄙ]/;
const toneOf = s => s.includes('˙') ? 5 : s.includes('ˊ') ? 2 : s.includes('ˇ') ? 3 : s.includes('ˋ') ? 4 : 1;
const bare = s => s.replace(/[˙ˉˊˇˋ]/g, '');
/* 拼音轉無聲調字母（ü→v），另回傳聲調 */
function plain(p) {
  let tone = 5;
  const s = p.toLowerCase().normalize('NFD').replace(/[\u0304\u0301\u030c\u0300]/g, c => { tone = { '\u0304': 1, '\u0301': 2, '\u030c': 3, '\u0300': 4 }[c]; return ''; })
    .replace(/u\u0308/g, 'v').replace(/[\u0300-\u036f]/g, '');
  return [s, tone];
}
/* 現代國語韻：去聲母與介音後的韻母；ㄨㄥ、ㄩㄥ 自成一韻 */
function rhymeOf(z) {
  let s = bare(z);
  if (s.length > 1 && s.endsWith('ㄦ')) return 'ㄦ';
  s = s.replace(INITIAL, '');
  if (!s) return '帀';
  if (s === 'ㄨㄥ' || s === 'ㄩㄥ') return 'ㄨㄥ';
  return s.length > 1 ? s.replace(/^[ㄧㄨㄩ]/, '') : s;
}
const esc = s => s.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');

class Engine {
  constructor(wordsText) {
    const cut = wordsText.indexOf('\n\n');
    this.words = wordsText.slice(0, cut).split('\n');
    this.mask = wordsText.slice(cut + 2);
    this.map = new Map(this.words.map((w, i) => [w, i]));
    this.maxLen = 18;
    this.reads = null; this.chars = null;
  }
  loadReads(text) {
    const nl = text.indexOf('\n');
    this.syl = JSON.parse(text.slice(0, nl)).map(([z, p]) => { const [s, t] = plain(p); return { z, p, b: bare(z), t: toneOf(z), py: s, pt: p ? t : 0, rh: rhymeOf(z) }; });
    this.reads = text.slice(nl + 1).split('\n').map(l => l ? l.split('|').map(r => r ? r.split(' ').map(x => parseInt(x, 36)) : []) : []);
  }
  loadChars(o) {
    this.rads = o.rads; this.chars = new Map(o.chars.map(c => [c[0], { rad: o.rads[c[1]][0], strokes: c[2], outer: c[3] }]));
  }
  has(w) { return this.map.has(w); }
  dicts(i) { const m = parseInt(this.mask[i], 16); return ['r', 'c', 'm', 'i'].filter((_, k) => m >> k & 1); }
  len(i) { const w = this.words[i]; return (PUNCT.lastIndex = 0, [...w.replace(PUNCT, '')].length); }

  /* 一個音節查詢值 → 符合的音節編號集合。注音未標聲調時寬鬆比對 */
  sylSet(q) {
    const out = new Set();
    if (ZY.test(q)) {
      const b = bare(q), strict = /[˙ˉˊˇˋ]/.test(q), t = toneOf(q);
      this.syl.forEach((s, i) => { if (s.b === b && (!strict || s.t === t)) out.add(i); });
    } else {
      const d = q.match(/^(.*?)([1-5])$/), [p, pt] = plain(d ? d[1] : q), marked = d ? +d[2] : pt < 5 ? pt : 0;
      const base = p.replace(/u:/g, 'v');
      this.syl.forEach((s, i) => { if (s.py === base && (!marked || s.pt === marked)) out.add(i); });
    }
    return out;
  }
  /* 連寫的拼音或注音切成音節，例如 xuexi、ㄒㄩㄝˊㄒㄧˊ；傳回所有切法 */
  splitSyl(q) {
    const zy = ZY.test(q), known = new Set();
    for (const s of this.syl) known.add(zy ? s.b : s.py);
    const chars = [...(zy ? q : q.toLowerCase().normalize('NFC'))], res = [];
    const walk = (at, acc) => {
      if (res.length > 12) return;
      if (at === chars.length) { res.push(acc); return; }
      for (let n = Math.min(8, chars.length - at); n > 0; n--) {
        const part = chars.slice(at, at + n).join('');
        const base = zy ? bare(part) : plain(part.replace(/[1-5]$/, ''))[0];
        if (!known.has(base)) continue;
        if (zy && !/^˙?[ㄅ-ㄩ]+[ˉˊˇˋ]?$/.test(part)) continue;
        if (/^[1-5ˉˊˇˋ']/.test(chars[at + n] || '')) { if (chars[at + n] !== "'") continue; }
        walk(at + n + (chars[at + n] === "'" ? 1 : 0), acc.concat(part));
      }
    };
    walk(0, []);
    return res;
  }

  /* 讀音查詢。kind：whole 整詞、seq 相連、start、end */
  readPred(q, kind) {
    const ways = (q.includes(',') ? [q.split(',').filter(Boolean)] : this.splitSyl(q)).map(w => w.map(s => this.sylSet(s)));
    return i => this.reads[i].some(r => ways.some(w => {
      const at = k => k >= 0 && k + w.length <= r.length && w.every((s, j) => s.has(r[k + j]));
      if (kind === 'whole') return r.length === w.length && at(0);
      if (kind === 'start') return at(0);
      if (kind === 'end') return at(r.length - w.length);
      for (let k = 0; k + w.length <= r.length; k++) if (at(k)) return true;
      return false;
    }));
  }
  tonePred(q) {
    const p = [...q].map(c => c === '平' ? [1, 2] : c === '仄' ? [3, 4] : /[1-5]/.test(c) ? [+c] : [1, 2, 3, 4, 5]);
    return i => this.reads[i].some(r => r.length === p.length && p.every((t, k) => t.includes(this.syl[r[k]].t)));
  }
  rhymePred(key) { return i => this.reads[i].some(r => r.length && this.syl[r[r.length - 1]].rh === key); }
  rhymesFor(w) { // 一個詞可能有多種讀音與韻
    const i = this.map.get(w); if (i == null) return [];
    return [...new Set(this.reads[i].filter(r => r.length).map(r => this.syl[r[r.length - 1]].rh))];
  }

  /* 詞目樣式。邊緣的 * 或含 ？ 時比對整詞；其餘 . * 依官方規則夾在中間、不限前後 */
  wordPred(tok) {
    const W = this.words;
    if (tok[0] === '=') { const v = tok.slice(1); return i => W[i] === v; }
    if (tok[0] === '$') { const v = tok.slice(1); return i => W[i].endsWith(v); }
    if (tok[0] === '^') {
      const m = tok.match(/^\^(\d+)(.+)$/);
      if (m) { const at = +m[1] - 1, v = [...m[2]]; return i => { const c = [...W[i].replace(PUNCT, '')]; return v.every((x, k) => c[at + k] === x); }; }
      const v = tok.slice(1); return i => W[i].startsWith(v);
    }
    if (tok.includes('|')) { const v = tok.split('|').filter(Boolean); return i => v.some(x => W[i].includes(x)); }
    if (/[?？*＊.]/.test(tok)) {
      const anchored = /[?？]/.test(tok) || /^[*＊]|[*＊]$/.test(tok);
      const src = [...tok].map(c => /[?？.]/.test(c) ? '.' : /[*＊]/.test(c) ? '.*' : esc(c)).join('');
      const re = new RegExp(anchored ? `^${src}$` : src, 'u'); return i => re.test(W[i]);
    }
    return i => W[i].includes(tok);
  }

  needsReads(q, mode, f = {}) {
    return mode === 'zhuyin' || mode === 'pinyin' || !!f.tone || !!f.rhyme || (mode === 'smart' && (/[˙ㄅ-ㄩ]/.test(q) || /[a-z]/i.test(q.normalize('NFD')) || /(^|\s)[1-5]{2,}(\s|$)/.test(q)));
  }
  /* 傳回 { ids, exact, note }；exact 為完整命中的詞目編號 */
  search(q, mode = 'smart', f = {}) {
    q = q.trim().replace(/，/g, ',').replace(/｜/g, '|').replace(/[\s\u3000]+/g, ' ').replace(/＝/g, '=').replace(/＾/g, '^').replace(/＄/g, '$').replace(/～/g, '~');
    const preds = [], W = this.words; let exact = -1, whole = null;
    if (q) {
      if (mode === 'exact') { const e = this.map.get(q) ?? -1; preds.push(i => i === e); exact = e; }
      else if (mode === 'contains') q.split(' ').forEach(t => preds.push(i => W[i].includes(t)));
      else if (mode === 'starts') preds.push(i => W[i].startsWith(q));
      else if (mode === 'ends') preds.push(i => W[i].endsWith(q));
      else if (mode === 'zhuyin' || mode === 'pinyin') { const p = q.replace(/ /g, ','); preds.push(this.readPred(p, 'whole')); }
      else { // 智慧搜尋，含官方快速檢索符號
        exact = this.map.get(q) ?? -1;
        const toks = q.split(' '), isRead = t => { const b = t.replace(/^[\^$]/, ''); return /^[˙ㄅ-ㄩˉˊˇˋ,]+$/.test(b) || /^[a-z:,'1-5\u0300-\u036f]*[a-z][a-z:,'1-5\u0300-\u036f]*$/i.test(b.normalize('NFD')); };
        const plainReads = toks.filter(isRead);
        for (const t of toks) {
          if (isRead(t)) {
            if (t[0] === '^') preds.push(this.readPred(t.slice(1), 'start'));
            else if (t[0] === '$') preds.push(this.readPred(t.slice(1), 'end'));
            else if (toks.length === 1 && !t.includes(',')) preds.push(this.readPred(t, 'whole'));
            else preds.push(this.readPred(t, 'seq'));
          }
          else if (/^[1-5]{2,}$/.test(t)) preds.push(this.tonePred(t));
          else if (/^~\d+$/.test(t)) { const n = +t.slice(1); preds.push(i => this.len(i) === n); }
          else if (/^-./.test(t) && toks.length > 1) { const v = t.slice(1); preds.push(i => !W[i].includes(v)); }
          else preds.push(this.wordPred(t));
        }
        if (plainReads.length === toks.length && !/[\^$]/.test(q)) whole = this.readPred(toks.join(','), 'whole');
      }
    }
    if (f.min) preds.push(i => this.len(i) >= f.min);
    if (f.max) preds.push(i => this.len(i) <= f.max);
    if (f.dict) { const b = { r: 1, c: 2, m: 4, i: 8 }[f.dict]; preds.push(i => parseInt(this.mask[i], 16) & b); }
    if (f.rad) preds.push(i => this.chars.get(i)?.rad === f.rad);
    if (f.strokes) preds.push(i => this.chars.get(i)?.strokes === f.strokes);
    if (f.tone) preds.push(this.tonePred(f.tone));
    if (f.rhyme) preds.push(this.rhymePred(f.rhyme));
    if (!preds.length) return { ids: [], exact: -1 };
    const ids = [];
    for (let i = 0; i < W.length; i++) { let ok = true; for (const p of preds) if (!p(i)) { ok = false; break; } if (ok) ids.push(i); }
    const key = new Map(ids.map(i => [i, (i === exact ? 0 : whole && whole(i) ? 1 : 2) * 1e3 + W[i].length]));
    ids.sort((a, b) => key.get(a) - key.get(b) || a - b);
    return { ids, exact };
  }
  suggest(q, n = 7) {
    q = q.trim(); if (!q || !/[\u3400-\u9fff\u{20000}-\u{3ffff}]/u.test(q) || /[*?？.|^$=~ ]/.test(q)) return [];
    const a = [], b = [];
    for (let i = 0; i < this.words.length; i++) { const w = this.words[i]; if (w.startsWith(q)) a.push(i); else if (b.length < n && w.includes(q)) b.push(i); }
    a.sort((x, y) => this.words[x].length - this.words[y].length || x - y);
    return a.concat(b).slice(0, n).map(i => this.words[i]);
  }
  /* 文章分詞：整段最佳切法。長詞加權，成語典、簡編本收錄者再加分 */
  segment(text) {
    const c = [...text], n = c.length, best = new Float64Array(n + 1), prev = new Int32Array(n + 1);
    for (let i = 1; i <= n; i++) {
      best[i] = best[i - 1] + (/\p{Script=Han}/u.test(c[i - 1]) ? 0 : .5); prev[i] = i - 1;
      let s = '';
      for (let k = i - 1; k >= 0 && i - k <= this.maxLen; k--) {
        s = c[k] + s; const id = this.map.get(s); if (id == null) continue;
        const L = i - k, m = parseInt(this.mask[id], 16);
        const v = best[k] + (L === 1 ? .9 : L * L * (m & 8 ? 1.5 : m & 2 ? 1.3 : L > 2 ? 1 : .6));
        if (v > best[i]) { best[i] = v; prev[i] = k; }
      }
    }
    const out = []; for (let i = n; i > 0; i = prev[i]) { const w = c.slice(prev[i], i).join(''); out.unshift({ w, hit: this.map.has(w) }); }
    return out;
  }
  static unpack(s) { let a = 0; return s.split(' ').map(x => a += parseInt(x, 36)); }
  static shard(w, n) { let s = 0; for (const c of w) s += c.codePointAt(0); return s % n; }
}
Object.assign(Engine, { TONES, toneOf, bare, plain, rhymeOf, PUNCT });
if (typeof module !== 'undefined') module.exports = Engine; else root.Engine = Engine;
})(this);
