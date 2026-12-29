// 曲名検索の一覧（proto/rep_index.json）の各曲に、地図の代表曲の動画の番号（YouTubeのID）を4つ目の欄として付ける。
// 【2026-12-29 チョロさん】「この曲何？」の候補で、辞典の曲にもサムネイルを出す。動画がある曲は出す・無い曲は無地のまま。
// 地図の rep_tracks[i]「曲名 (歌手)」と yt_tracks[i][0] が同じ並びで対応している（logic.md の決まり）。
// 使い方：node tools/rep_thumbs.js        … 書き換える
//         node tools/rep_thumbs.js --dry  … 数だけ出す
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'genre_roots.html'), 'utf8');
function extractArray(name) {
  const startTok = 'const ' + name + ' = [';
  const s = src.indexOf(startTok); if (s < 0) throw new Error(name + ' start not found');
  const from = s + startTok.length;
  let end = src.indexOf('\nconst ', from); if (end < 0) end = src.length;
  const seg = src.slice(from, end); const close = seg.lastIndexOf('];');
  return new Function('return [' + seg.slice(0, close + 1) + ';')();
}
const NODES = extractArray('NODES');
const nz = s => String(s || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
// 「曲名 (歌手)」を、最後のかっこで分ける
function split(rt) { rt = String(rt).normalize('NFKC'); const m = /^(.*?)\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\)\s*$/.exec(rt); return m ? [m[1], m[2]] : [rt, '']; }
const byKey = {}, byTitle = {}; let pairs = 0, noId = 0, lenBad = [];
for (const n of NODES) {
  const rt = n.rep_tracks || [], yt = n.yt_tracks || [];
  if (rt.length !== yt.length) { lenBad.push(n.id + ' ' + rt.length + '/' + yt.length); continue; }
  rt.forEach((r, i) => {
    const id = (yt[i] || [])[0]; if (!id || !/^[\w-]{11}$/.test(id)) { noId++; return; }
    const [t, a] = split(r); byKey[n.id + '|' + nz(t) + '|' + nz(a)] = id; pairs++;
    // 予備：歌手の書き方が違う曲のため、ジャンル＋曲名だけでも引けるようにする（同じ曲名が2つあるときは使わない）
    const k2 = n.id + '|' + nz(t), k3 = n.id + '|' + nz(r); for (const k of [k2, k3]) byTitle[k] = (k in byTitle && byTitle[k] !== id) ? null : id;
  });
}
const P = path.join(ROOT, 'proto', 'rep_index.json');
const REP = JSON.parse(fs.readFileSync(P, 'utf8'));
let hit = 0, miss = [];
for (const x of REP) {
  const id = byKey[x[2] + '|' + nz(x[0]) + '|' + nz(x[1])] || byTitle[x[2] + '|' + nz(x[0])] || byTitle[x[2] + '|' + nz(x[0] + ' (' + x[1] + ')')];
  x.length = 3; if (id) { x[3] = id; hit++; } else miss.push(x.slice(0, 3).join(' / '));
}
console.log('地図の代表曲で動画の番号がある曲', pairs, '・番号なし', noId, '・件数が合わないジャンル', lenBad.length, lenBad.slice(0, 5));
console.log('一覧', REP.length, '曲中、番号を付けた', hit, '・付かなかった', miss.length);
console.log('付かなかった例', miss.slice(0, 10));
if (!process.argv.includes('--dry')) {
  fs.writeFileSync(P, '[' + REP.map(x => JSON.stringify(x)).join(',\n') + ']\n');
  console.log('書き換えました', P);
}
