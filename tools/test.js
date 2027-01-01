// node tools/test.js ：資料完整性與搜尋規則測試
const fs = require('fs'), zlib = require('zlib'), path = require('path'), E = require('../js/engine.js');
const D = path.join(__dirname, '../data/'), rd = n => zlib.gunzipSync(fs.readFileSync(D + n + '.bin')).toString('utf8');
const meta = JSON.parse(fs.readFileSync(D + 'meta.json', 'utf8')), e = new E(rd('words')); e.loadReads(rd('reads')); e.loadChars(JSON.parse(rd('chars')));
let bad = 0; const eq = (n, a, b) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) bad++; console.log(ok ? '通過' : '失敗', n, ok ? '' : `得到 ${JSON.stringify(a)}，應為 ${JSON.stringify(b)}`); };
const S = (q, m, f) => e.search(q, m, f).ids.map(i => e.words[i]), has = (q, ...w) => { const r = S(q); eq(`${q} 含 ${w}（共 ${r.length}）`, w.filter(x => !r.includes(x)), []); }, no = (q, ...w) => { const r = new Set(S(q)); eq(`${q} 不含 ${w}`, w.filter(x => r.has(x)), []); };
const sh = n => JSON.parse(rd('s/' + n));
eq('詞目總數', e.words.length, 164104); eq('資料列', meta.rows, 219295);
{ const c = { r: 0, c: 0, m: 0, i: 0 }; let w = 0, wrong = 0;
  for (let n = 0; n < meta.shards; n++) { const o = sh(n); for (const k in o) { w++; if (E.shard(k, meta.shards) !== n || e.dicts(e.map.get(k)).join() !== ['r', 'c', 'm', 'i'].filter(d => o[k][d]).join()) wrong++; for (const d in o[k]) c[d] += o[k][d].length; } }
  eq('分片詞目', w, 164104); eq('分片錯置', wrong, 0); eq('各典列數', c, { r: 163909, c: 45178, m: 4719, i: 5489 }); }
const get = w => sh(E.shard(w, meta.shards))[w];
eq('學習（重編本）兩筆', get('學習').r.length, 2); eq('行雲流水 小字典未收', get('行雲流水').m, undefined);
eq('一？一？', S('一？一？').length, 77); eq('ㄒㄩㄝˊ', S('ㄒㄩㄝˊ').length, 7); eq('xue', S('xue').length, 18);
eq('學習 首筆', S('學習')[0], '學習'); eq('開頭 *', S('學*').every(w => w.startsWith('學')), true); eq('結尾 *', S('*學').every(w => w.endsWith('學')), true);
eq('水部12畫', S('', 'smart', { rad: '水', strokes: 12 }).includes('湖'), true);
// 官方「字詞快速鍵檢索符號說明」所列範例
eq('=七', S('=七'), ['七']); has('^七', '七', '七寶', '七八成'); /* 官方另舉「七世夫妻」，公開下載檔未收 */ has('^ㄑㄧ', '七', '七寶'); has('$七', '打七', '打禪七'); has('$ㄑㄧ', '悲悽', '噴漆', '打禪七');
has('ㄒㄧㄤ,ㄐㄧㄠ', '香蕉', '相交'); has('^一 $二', '一般無二', '一是一，二是二'); has('七 八', '八子七婿', '亂七八糟', '七上八下'); has('ㄒㄧㄣ ㄑㄧˊ', '心期', '新奇', '好奇心');
has('七|八', '八寶', '打禪七', '七上八下'); has('三|五|七', '九五', '七發', '三合院'); has('八.子', '八輩子', '八斗子'); has('^八 ~3', '八拜交', '八寶飯'); has('^2八 ~4', '第八藝術', '十八羅漢', '二八年華');
has('^七 ^3八 ~4', '七零八散', '七拼八湊'); has('七*八', '七八', '七八成', '七通八達'); has('^一 ^3一', '一百一', '一板一眼', '一步一回頭', '一是一，二是二'); has('1234', '賓朋滿座', '兵強馬壯', '飛禽走獸'); has('15', '杯子', '包子', '媽媽');
has('三 -七', '大三元', '半夜三更'); no('三 -七', '三七'); has('^一 $二 -不', '一二', '一心無二'); has('xiang1,jiao1', '香蕉', '相交');
has('xuexi', '學習'); has('xué xí', '學習'); has('ㄒㄩㄝˊㄒㄧˊ', '學習'); has('lv', '綠', '呂'); has('lǜ', '綠'); no('lǜ', '呂'); has("xi'an", '錫安'); has('女 ~2', '女兒');
eq('注音首筆為整詞', S('ㄒㄩㄝˊ ㄒㄧˊ')[0].length, 2); eq('平仄', S('', 'smart', { tone: '平平仄仄' }).includes('光明正大'), true); eq('押韻', e.rhymesFor('山'), ['ㄢ']); eq('山 押 天', S('', 'smart', { rhyme: 'ㄢ' }).includes('藍天'), true);
const seg = e.segment('晨曦穿過山嵐，眼前豁然開朗，文章行雲流水。').map(x => x.w); eq('分詞', ['晨曦', '山嵐', '豁然開朗', '行雲流水'].filter(w => !seg.includes(w)), []);
const B = JSON.parse(rd('books')); eq('紅樓夢書證詞目皆有效', E.unpack(B.books.find(b => b[0] === '紅樓夢')[1]).every(i => i < 164104), true); console.log('紅樓夢詞目', E.unpack(B.books.find(b => b[0] === '紅樓夢')[1]).length);
let t = Date.now(); for (const q of ['學', '一？一？', 'xuexi', '1234', '學*']) S(q); console.log('五次查詢', Date.now() - t, 'ms'); console.log(bad ? `${bad} 項失敗` : '全部通過'); process.exit(bad ? 1 : 0);
