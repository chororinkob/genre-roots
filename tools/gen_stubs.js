// genre_roots.html の NODES/LINKS データから、ジャンル別の薄いページ(スタブ)589個と
// 新しい sitemap.xml、tools/README.md を生成する。
// 使い方: リポジトリのどこからでも `node tools/gen_stubs.js`（またはtools/の中から`node gen_stubs.js`）。
//   出力先はこのファイル自身の場所から辿るので、Genspark・チョロさん・クローディア、
//   誰のPCでも同じ結果になる（以前は Genspark の作業環境だけにある道 /tmp/opencode/... が
//   固定で書き込まれていて、ほかの人のPCでは動かなかった。2026-09-23、クローディアが修正）。
//   出力：<リポジトリ直下>/genre/*.html・sitemap.xml、tools/README.md（使い方の記録。
//   リポジトリのトップページ扱いになる README.md を上書きしないよう、道具の隣に置く）。
// アプリ本体 (genre_roots.html) は一切変更しない。
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');           // このファイルは <リポジトリ>/tools/ にある
// 環境変数 GENRE_ROOTS_SRC があればその地図を読む（まだ公開していない作業中の地図を混ぜず、公開済みの版から作りたいとき用。2026-12-08）
const SRC = process.env.GENRE_ROOTS_SRC || path.join(ROOT, 'genre_roots.html');
const OUT = ROOT;                                   // 直接リポジトリ直下に書く（unzipして置き直す手間を無くす）
const SITE = 'https://genre-roots.com';
// 【2026-09-23、クローディアが修正】以前は日付が'2026-09-21'に固定されていて、
// いつ実行しても同じ日付がsitemap.xmlに書かれてしまっていた（次に実行する人が気づきにくい）。
// 実行した日をそのまま使う。
const TODAY = (() => {
  const d = new Date();
  const z = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
})();
const src = fs.readFileSync(SRC, 'utf8');

function extractArray(name) {
  const startTok = 'const ' + name + ' = [';
  const s = src.indexOf(startTok);
  if (s < 0) throw new Error(name + ' start not found');
  const from = s + startTok.length;
  let end = src.indexOf('\nconst ', from);
  if (end < 0) end = src.length;
  const seg = src.slice(from, end);
  const close = seg.lastIndexOf('];');
  if (close < 0) throw new Error(name + ' close not found');
  return new Function('return [' + seg.slice(0, close + 1) + ';')();
}

const NODES = extractArray('NODES');
const LINKS = extractArray('LINKS');
if (NODES.length < 500) throw new Error('NODES extraction failed: ' + NODES.length);
const byId = new Map(NODES.map(n => [n.id, n]));
const label = gid => { const g = byId.get(gid); return g ? String(g.label || '').replace(/\n/g, ' ') : null; };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// 【2026-12-08】「名手と楽器」(node.instruments)から、Googleが読める文字を作る。地図に載っている文をそのまま使い、足さない。
const instNames = n => Array.isArray(n.instruments) ? n.instruments.map(g => String(g.inst || '').trim()).filter(Boolean) : [];
const hasInst = n => instNames(n).length > 0;
// 【2026-12-10】名手の実話が1話も無いジャンルで、説明文に「名手の実話も読め」と書いていた誤りを直す。実話がある時だけ書く。
const storyCount = n => Array.isArray(n.instruments) ? n.instruments.reduce((s, g) => s + (g.stories || []).filter(st => st && st.story).length, 0) : 0;
function instHtml(n, R) {
  if (!hasInst(n)) return '';
  let h = '<h2>使われる楽器</h2>';
  for (const g of n.instruments) {
    if (!g.inst) continue;
    h += '<h3>' + esc(g.inst) + (g.hint ? '：' + esc(g.hint) : '') + '</h3>';
    if (g.lead) h += '<p>' + esc(g.lead) + '</p>';
    const kinds = (g.basics || []).filter(b => b.sec === '代表的な種類');
    if (kinds.length) {
      h += '<ul>';
      for (const b of kinds) {
        const pick = k => { const f = (b.facts || []).find(x => x[0] === k); return f && f[1] ? k + '：' + esc(f[1]) : ''; };
        const rest = ['代表的な使い手', '音', '使われる音楽'].map(pick).filter(Boolean).join('。 ');
        h += '<li><strong>' + esc(b.name || '') + '</strong>' + (b.text ? '：' + esc(b.text) : '') + (rest ? ' ' + rest : '') + '</li>';
      }
      h += '</ul>';
    }
  }
  const stories = [];
  for (const g of n.instruments) for (const st of (g.stories || [])) if (st && st.story) stories.push({ inst: g.inst, st });
  if (stories.length) {
    h += '<h2>名手の実話</h2>';
    for (const { inst, st } of stories) {
      h += '<h3>' + esc(st.name || '') + (st.who ? '／' + esc(st.who) : '') + (inst ? '／' + esc(inst) : '') + '</h3><p>' + esc(st.story) + (R ? R.story(st.name) : '') + '</p>';
    }
  }
  return h;
}

function metaFor(n) {
  const id = n.id;
  const 名 = String(n.label || '').replace(/\n/g, ' ');
  const 読み = (n.aliases || []).find(a => /^[ァ-ヴー・\s]+$/.test(a)) || '';
  const roots = LINKS.filter(l => l.t === id).map(l => ({ id: l.s, label: label(l.s) })).filter(x => x.label);
  const infl = LINKS.filter(l => l.s === id).map(l => ({ id: l.t, label: label(l.t) })).filter(x => x.label);
  const 名読み = 名 + (読み ? '（' + 読み + '）' : '');
  // 【2026-11-01】題名・説明文を「開くと何が分かるか」が伝わる形に変更（検索で1ページ目に出てもクリックされないため）。
  // 以前は題名に「(つながりの線の元)から生まれた」を自動で入れていたが、線には影響関係も含まれるため
  // 「Pop Rock…Alternative Rockから生まれた」のような誤りになっていた。題名には事実を自動で組み立てない。
  const N = (n.rep_tracks || []).length;
  // 【2026-12-08】「名手と楽器」があるジャンルは、題名に「楽器」、説明文に楽器の名前を足す。
  // Search Console（2026-11-02〜12-06）で「カッワーリー 楽器」「ポルカ 楽器」「ドリームコア 種類」のように
  // 「ジャンル名＋楽器・種類」で検索されていたが、ページに楽器の文字が1つも無かったため。形（〇〇とは？特徴・歴史…）は変えない。
  const insts = instNames(n);
  // 【2026-12-16】検索結果のいちばん上に Google のAIの要約が出るようになり、定義だけ知りたい人はそこで読み終えてしまう。
  // 要約では済まない「動画で聴ける」「名手の実話」を、題名・説明文の頭に出す（スマホでは説明文の頭60字前後しか見えないため）。
  // 「〇〇とは？」と「特徴・歴史・楽器」の言葉は、これまで検索されていた語なので残す。
  const SC = storyCount(n);
  const T = 名読み + 'とは？' + (N ? '代表曲' + N + '選を動画で／' : '') + '特徴・歴史' + (insts.length ? '・楽器' : '') + (SC ? 'と名手の実話' : '') + ' | 音楽ジャンルルーツ辞典';
  // 説明文：①動画 ②名手の実話（そのページの実話の人の名前を2人まで。ページごとに中身が違う）③本文の最初の1文 ④地図
  const first = String(n.desc || '').replace(/\s+/g, ' ').trim().split('。')[0];
  const whos = [];
  for (const g of (n.instruments || [])) for (const st of (g.stories || [])) {
    if (!st || !st.story || !st.who) continue;
    const w = String(st.who).split('（')[0].trim();
    if (w && !whos.includes(w)) whos.push(w);
  }
  const D = (N ? '代表曲' + N + '曲をその場で動画で聴ける。' : '') +
    (SC ? (whos.length ? whos.slice(0, 2).join('・') + 'など、' : '') + '名手が使った楽器・機材の実話' + SC + '話も。' :
      (insts.length ? '使われる楽器（' + insts.slice(0, 4).join('・') + (insts.length > 4 ? 'など' : '') + '）も分かる。' : '')) +
    (first ? first + '。' : '') +
    'ルーツと影響のつながりを地図でたどれる。';
  return { id, 名, 名読み, T, D, roots, infl, node: n };
}

// 【2026-12-24】出典の欄。地図と同じ sources/<id>.json（tools/build_sources.py が作る）を読み、
// Google が読める文字（音楽性・特徴／成り立ち／名手が使った楽器ごとの資料の一覧）と、構造化データの citation にする。
// 出典のファイルが無いジャンルでは何も足さない。
function srcData(id) {
  const p = path.join(ROOT, 'sources', id + '.json');
  if (!fs.existsSync(p)) return null;
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return null; }
}
function srcLists(S) {
  const sec = k => { const X = S[k]; if (!X) return []; const m = new Map(); for (const [u, l] of [...X.all, ...X.p.flatMap(x => x[2])]) if (u && !m.has(u)) m.set(u, l); return [...m]; };
  return { d: sec('d'), r: sec('r'), s: Object.entries(S.s || {}).filter(([, v]) => v[1].length) };
}
// 【2026-12-24】地図と同じく、段落ごと・話ごとに［番号］を付け、その番号の資料を出典の欄に並べる（文章と出典を対応させる）。
// 番号の振り方も地図と同じ：音楽性・特徴の段落 → 成り立ちの段落 → 名手の話（ページに出る順）。
function srcRefs(id, node) {
  const S = srcData(id);
  const R = { desc: null, roots: null, story: () => '', list: '' };
  if (!S) return R;
  let n = 0; const parts = [];
  const mark = k => '<sup><a href="#src-' + k + '">[' + k + ']</a></sup>';
  const li = ([u, l]) => '<li>' + (u ? '<a href="' + esc(u) + '" rel="noopener">' + esc(l) + '</a>' : esc(l)) + '</li>';
  const sec = (key, title, text) => {
    const X = S[key]; const paras = String(text || '').split('\n\n');
    const at = new Map();
    let h = '';
    if (X && X.all.length) h += '<p>この項目全体</p><ul>' + X.all.map(li).join('') + '</ul>';
    // 段落は書き出し（最初の24字）で探す。修正更新で段落がずれても正しい段落に付け、書き直された段落には付けない（地図と同じ・2026-12-24）
    const 探す = (pi, head) => (paras[pi] || '').startsWith(head) ? pi : paras.findIndex(t => t.startsWith(head));
    if (X) for (const [pi0, head, list] of X.p) { const pi = 探す(pi0, head); const k = ++n; if (pi >= 0) at.set(pi, k); h += '<p id="src-' + k + '">[' + k + '] ' + (pi >= 0 ? '第' + (pi + 1) + '段落' : '') + '「' + esc(head) + '…」</p><ul>' + list.map(li).join('') + '</ul>'; }
    if (h) parts.push('<h3>' + title + '</h3>' + h);
    return paras.map((t, i) => '<p>' + esc(t) + (at.has(i) ? mark(at.get(i)) : '') + '</p>').join('\n');
  };
  R.desc = sec('d', '音楽性・特徴', node.desc);
  R.roots = node.roots_story ? sec('r', '成り立ち', node.roots_story) : null;
  const order = [];
  for (const g of (node.instruments || [])) for (const st of (g.stories || [])) if (st && st.story) order.push(st.name);
  const sk = new Map(); let sh = '';
  for (const name of order) {
    const v = (S.s || {})[name]; if (!v || !v[1].length || sk.has(name)) continue;
    const k = ++n; sk.set(name, k);
    sh += '<p id="src-' + k + '">[' + k + '] 「' + esc(name) + '」（' + esc(v[0]) + '）</p><ul>' + v[1].map(li).join('') + '</ul>';
  }
  if (sh) parts.push('<h3>名手が使った楽器</h3>' + sh);
  R.story = name => sk.has(name) ? mark(sk.get(name)) : '';
  if (parts.length) R.list = '<h2>出典</h2><p>文章は公開前に事実確認をしています。本文の［番号］が、その部分の確認に使った資料です。</p>' + parts.join('');
  return R;
}
function srcCite(id) {
  const S = srcData(id); if (!S) return [];
  const L = srcLists(S), m = new Map();
  for (const [u, l] of [...L.d, ...L.r, ...L.s.flatMap(([, [, it]]) => it)]) if (u && !m.has(u)) m.set(u, l);
  return [...m].slice(0, 60).map(([u, l]) => ({ '@type': 'CreativeWork', name: l, url: u }));
}

function page(m) {
  const { id, 名, 名読み, T, D, roots, infl, node } = m;
  const R = srcRefs(id, node);   // 【2026-12-24】段落ごとの出典の番号
  const era = esc(String(node.era || ''));
  const tracks = (node.rep_tracks || []).map(t => '<li>' + esc(t) + '</li>').join('');
  const rlinks = roots.slice(0, 8).map(x => '<a href="/genre/' + encodeURIComponent(x.id) + '.html">' + esc(x.label) + '</a>').join('、 ');
  const ilinks = infl.slice(0, 8).map(x => '<a href="/genre/' + encodeURIComponent(x.id) + '.html">' + esc(x.label) + '</a>').join('、 ');
  const ldObj = { '@context': 'https://schema.org', '@type': 'WebPage', name: T, description: D, url: SITE + '/genre/' + id + '.html' };
  if (instNames(node).length) ldObj.keywords = instNames(node).join('、');
  const cite = srcCite(id); if (cite.length) ldObj.citation = cite;   // 【2026-12-24】出典（Google が読む構造化データ）
  // 【2026-12-08】<script>の中に「</script>」や「<」が入って壊れないよう、「<」は < にする（JSONとしては同じ意味）
  const ld = JSON.stringify(ldObj).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(T)}</title>
<meta name="description" content="${esc(D)}">
<link rel="canonical" href="${SITE}/genre/${encodeURIComponent(id)}.html">
<meta property="og:type" content="website">
<meta property="og:site_name" content="音楽ジャンルルーツ辞典">
<meta property="og:locale" content="ja_JP">
<meta property="og:title" content="${esc(T)}">
<meta property="og:description" content="${esc(D)}">
<meta property="og:url" content="${SITE}/genre/${encodeURIComponent(id)}.html">
<meta property="og:image" content="${SITE}/ogp.jpg">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(T)}">
<meta name="twitter:description" content="${esc(D)}">
<meta name="theme-color" content="#1a1a2e">
<style>
html,body{margin:0;padding:0;height:100%;background:#1a1a2e;overflow:hidden}
#app{position:fixed;inset:0;width:100%;height:100vh;height:100dvh;border:0}
.ns{color:#e8e8f0;font-family:"Segoe UI","Hiragino Kaku Gothic ProN",sans-serif;line-height:1.9;max-width:720px;margin:0 auto;padding:24px}
.ns a{color:#7eb8f7}
</style>
<script type="application/ld+json">${ld}</script>
</head>
<body>
<iframe id="app" src="/genre_roots.html?genre=${encodeURIComponent(id)}" title="${esc(T)}" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen></iframe>
<noscript><div class="ns">
<h1>${esc(名読み)}とは</h1>
<p>${esc(D)}</p>
${R.desc !== null ? R.desc : '<p>' + esc(String(node.desc || '')) + '</p>'}
${node.roots_story ? '<h2>成り立ち</h2>' + (R.roots !== null ? R.roots : '<p>' + esc(String(node.roots_story)) + '</p>') : ''}
${tracks ? '<h2>代表曲</h2><ul>' + tracks + '</ul>' : ''}
${instHtml(node, R) ? instHtml(node, R) + '\n' : ''}${rlinks ? '<h2>ルーツ（影響を受けたジャンル）</h2><p>' + rlinks + '</p>' : ''}
${ilinks ? '<h2>影響を与えたジャンル</h2><p>' + ilinks + '</p>' : ''}
${R.list ? R.list + '\n' : ''}<p><a href="/song.html">曲を聴かせてジャンルを調べる（この曲なんてジャンル？）</a> — 流れている曲を聴かせるだけで、曲名・歌手を当てて、ジャンルを答えます。</p>
<p><a href="/song_file.html">音楽ファイルからジャンルを調べる</a> — 手元の音楽ファイル（mp3・m4a など）を選ぶだけ。</p>
<p><a href="/song_name.html">曲名で曲のジャンルを調べる</a> — 曲名か歌手名を入れるだけ。日本の曲は、曲ごとに判定している場合もあります。</p>
<p>地図で${esc(名読み)}のルーツをたどるには、JavaScriptを有効にして <a href="/genre_roots.html?genre=${encodeURIComponent(id)}">音楽ジャンルルーツ辞典</a> を開いてください。</p>
</div></noscript>
</body>
</html>
`;
}

fs.mkdirSync(path.join(OUT, 'genre'), { recursive: true });
const titles = new Set();
let total = 0;
for (const n of NODES) {
  const m = metaFor(n);
  if (titles.has(m.T)) console.error('WARN duplicate title:', m.T);
  titles.add(m.T);
  fs.writeFileSync(path.join(OUT, 'genre', m.id + '.html'), page(m), 'utf8');
  total++;
}

// 【2026-11-04】song.html の「○○ジャンル」の数を、地図のジャンル数に合わせる（手で直すと古いまま残るため。
// 2026-11-03に「589ジャンル」のまま6ジャンル古くなっていたのが見つかった）。
// 【2026-11-08】入り口ページは3つ（聴かせる・ファイル・曲名）になったので、3つとも合わせる（ひな形は tools/gen_song_pages.py）
for (const f of ['song.html', 'song_file.html', 'song_name.html']) {
  const sp = path.join(OUT, f);
  if (!fs.existsSync(sp)) continue;
  const s0 = fs.readFileSync(sp, 'utf8');
  const s1 = s0.replace(/\d+ジャンル/g, NODES.length + 'ジャンル');
  if (s1 !== s0) fs.writeFileSync(sp, s1, 'utf8');
}

// ---- sitemap.xml ----
const url = (loc, lastmod, pri, freq) =>
  ' <url>\n  <loc>' + loc + '</loc>\n  <lastmod>' + lastmod + '</lastmod>\n  <changefreq>' + freq + '</changefreq>\n  <priority>' + pri + '</priority>\n </url>';
let sm = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
sm += url(SITE + '/', TODAY, '1.0', 'daily');
sm += '\n' + url(SITE + '/genre_roots.html', TODAY, '1.0', 'daily');
sm += '\n' + url(SITE + '/docs/manual.html', TODAY, '0.5', 'monthly');
sm += '\n' + url(SITE + '/docs/about.html', TODAY, '0.3', 'monthly');
// 【2026-09-23、クローディアが追加】旧版の tools/sitemap/build.py にはあった
// docs/changes.html（更新の記録）が、この書き直しで漏れていた。noindexの無い
// 検索に出すページなので、docs/logic.md「検索に出す／出さないの意思表示」の
// 決まりどおり sitemap.xml にも載せる。
sm += '\n' + url(SITE + '/docs/changes.html', TODAY, '0.3', 'weekly');
sm += '\n' + url(SITE + '/song.html', TODAY, '0.8', 'monthly');
// 【2026-11-06】曲名で調べるページ（song_name.html）も検索に出すページなので載せる（チョロさんの指示で公開）
sm += '\n' + url(SITE + '/song_name.html', TODAY, '0.8', 'monthly');
// 【2026-11-08】音楽ファイルで調べるページ（song_file.html）も、検索に出す3つ目の入り口として載せる（チョロさんの提案）
sm += '\n' + url(SITE + '/song_file.html', TODAY, '0.8', 'monthly');
for (const n of NODES) sm += '\n' + url(SITE + '/genre/' + encodeURIComponent(n.id) + '.html', TODAY, '0.8', 'weekly');
sm += '\n</urlset>\n';
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), sm, 'utf8');

// ---- tools/README.md（道具の使い方の記録。リポジトリ直下のREADME.mdは上書きしない） ----
fs.writeFileSync(path.join(__dirname, 'README.md'), `# ジャンル別ページ 589個の追加・再生成ツール（初版 2026-09-22、最終更新 ${TODAY}）

## これは何？
- \`genre/\` フォルダ：ジャンルごとの独立ページ（例: \`genre/jazz.html\`）
  - 各ページは Google 用の固有タイトル・説明文・canonical を持つ
  - 画面は今までの地図アプリそのもの（全画面表示・操作感も同一）
  - JavaScript無効環境向けに、ジャンル解説の全文がページ内テキストとして入っている
- \`sitemap.xml\`：\`?genre=\` URL から \`/genre/xxx.html\` URL への差し替え版（docs/changes.html は noindex のため除外）
- \`tools/gen_stubs.js\`：再生成スクリプト。ジャンルを追加・修正したら genre_roots.html を更新してから、
  リポジトリのどこからでも \`node tools/gen_stubs.js\` を実行すれば、genre/・sitemap.xml が
  **リポジトリ直下に直接**書き直される（2026-09-23〜。それより前の版は Genspark の作業環境の
  道が固定で書かれていて、ほかのPCでは動かなかった）

## 反映手順
1. \`node tools/gen_stubs.js\` を実行する（リポジトリ直下・tools/の中、どちらから実行してもよい）
2. \`git status\` で genre/・sitemap.xml の差分を確かめてから、いつも通りコミット＆push → Render が自動デプロイ
3. https://genre-roots.com/genre/jazz.html を開いて確認（タブ名が Jazz 専用になり、地図が開けばOK）
4. Search Console の「サイトマップ」で sitemap.xml を再送信（任意だが推奨）

## ロールバック
- \`git revert <コミット番号>\` で genre/ 追加前の状態に完全に戻る
- アプリ本体（genre_roots.html / index.html / docs/）はこのツールでは一切変更しない

## 今回やっていないこと（フェーズ2候補）
- 古い \`genre_roots.html?genre=xxx\` URL の canonical を新 URL に向ける1行修正（アプリ内JS）。
  やらないままでも Google は徐々に統合するが、やると統合が早くなる。様子を見てからでOK
`, 'utf8');

console.log('pages:', total, '| unique titles:', titles.size);
let bytes = 0;
for (const f of fs.readdirSync(path.join(OUT, 'genre'))) bytes += fs.statSync(path.join(OUT, 'genre', f)).size;
console.log('genre/ total bytes:', bytes);
console.log('sitemap urls:', (sm.match(/<url>/g) || []).length);
console.log('書き込み先:', ROOT);
