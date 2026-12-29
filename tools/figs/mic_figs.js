const 設定 = require('./設定');
// 「この曲何？」の図を撮る（パソコン版 pcmic／スマホ版 spmic）。
//   pcmic1_open … 開いたところ（3つのタブ）     pcmic_name … 曲名／歌手名タブの候補
//   pcmic2_result … 答えの帯とジャンルの説明    pcmic_why … 「なぜ○○？」を開いたところ
//   pcmic_hist … 履歴
//
// 流し方： node -r ./tools/figs/検査.js tools/figs/mic_figs.js パソコン（または スマホ）
//
// 【本物のサーバーには問い合わせない】辞典のサーバー（onrender.com）と、外の曲の検索（iTunes・Deezer・
// ウィキペディア・Wikidata・MusicBrainz）は、すべてこの中で作った偽の返事に差し替える。
// さらに念のため、ブラウザの名前解決でもこれらの住所を「存在しない」にしてある（差し替えに漏れがあっても外へ出ない）。
// 撮り終わりに、何件を偽の返事で受けたか・外へ出たものが無いかを表示する。YouTube の動画だけは本物。
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const { 仕込む } = require('./chuu.js');
const { 広告を飛ばす } = require('./広告.js');

// 外へ出してはいけない住所
// 【2026-12-29】iTunes の公開検索は止めない：曲名の候補のジャケット写真は iTunes から来るので、偽の返事だと灰色の四角になり、
// 本物の画面と食い違った。辞典のサーバー（onrender.com）と曲の判定サービスは、これまでどおり外へ出さない。
const 禁止 = ['onrender.com', 'deezer.com', 'wikipedia.org', 'wikidata.org', 'musicbrainz.org',
  'discogs.com', 'audioscrobbler.com', 'last.fm', 'acrcloud.com', 'audd.io', 'shazam.com'];
const 禁止か = u => {
  const x = new URL(u);
  return 禁止.some(h => x.hostname === h || x.hostname.endsWith('.' + h))
    || (x.hostname === 'www.googleapis.com' && x.pathname.startsWith('/youtube/'));
};

// 例の曲。ジャンルは地図が実際に持っている判定（proto/song_db.json・代表曲）で決まる。偽物なのは「聴き取りの返事」だけ
const 聴いた曲 = { title: '残酷な天使のテーゼ', artist: '高橋洋子' };
// 動画の番号は、地図の代表曲に登録されているものを使う（[ジャンル, 代表曲の書き出し]）
const 代表曲の場所 = [['anime_music', '残酷な天使のテーゼ'], ['jpop', 'Lemon'], ['kayokyoku', '上を向いて歩こう'], ['synth_pop', 'Take On Me']];
const 動画 = {};

// 曲名の候補（iTunes の返事の形）。実在する曲だけ
const 曲の候補 = [
  ['Lemon', '米津玄師', '2018-03-14', 'J-Pop'],
  ['Lemon Tree', 'Fools Garden', '1995-09-01', 'ポップ'],
  ['Lemon', 'U2', '1993-07-05', 'ロック'],
  ['Lemon', 'N.E.R.D & Rihanna', '2017-11-01', 'ヒップホップ／ラップ'],
].map(([trackName, artistName, releaseDate, primaryGenreName], i) =>
  ({ wrapperType: 'track', trackName, artistName, artistId: 1000 + i, releaseDate, primaryGenreName, collectionName: trackName }));

const 記録 = { 偽: {}, 想定外: [], 要求: [], 応答: new Set() };

async function 偽の返事(route) {
  const req = route.request();
  const u = new URL(req.url());
  const h = u.hostname;
  const 数える = 名 => { 記録.偽[名] = (記録.偽[名] || 0) + 1; 記録.応答.add(req); };
  const cors = { 'access-control-allow-origin': 'https://genre-roots.com', 'access-control-allow-credentials': 'true',
    'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
  const json = o => route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(o) });
  const jsonp = o => route.fulfill({ status: 200, contentType: 'application/javascript',
    body: (u.searchParams.get('callback') || 'cb') + '(' + JSON.stringify(o) + ')' });

  if (h.endsWith('onrender.com')) {
    数える('辞典のサーバー ' + u.pathname);
    if (u.pathname === '/recognize/identify') return json({ found: true, by: 'S', ...聴いた曲 });
    if (u.pathname === '/video/find') {
      const t = u.searchParams.get('t') || '';
      const k = Object.keys(動画).find(x => t.startsWith(x));
      return json(k ? { found: true, id: 動画[k] } : { found: false });
    }
    if (u.pathname === '/genre/discogs' || u.pathname === '/genre/lastfm') return json({ found: false });
    if (u.pathname !== '/api/log') 記録.想定外.push(req.method() + ' ' + u.pathname);
    return json({ ok: true });
  }
  数える(h);
  if (h === 'itunes.apple.com') {
    const 曲 = u.searchParams.get('entity') === 'song' && /lemon/i.test(u.searchParams.get('term') || '');
    return json({ results: 曲 ? 曲の候補 : [] });
  }
  if (h.endsWith('deezer.com')) return jsonp({ data: [] });
  if (h.endsWith('wikipedia.org')) return json({ query: { search: [], pages: [] } });
  if (h.endsWith('wikidata.org')) return json({ results: { bindings: [] } });
  if (h.endsWith('musicbrainz.org')) return json({ recordings: [] });
  記録.想定外.push(req.method() + ' ' + req.url().slice(0, 100));
  return route.abort();
}

async function 用意(b, 端末) {
  const ctx = await b.newContext({ serviceWorkers: 'block', locale: 'ja-JP', ...(端末 === 'スマホ'
    ? { ...devices['iPhone 13'], deviceScaleFactor: 3 }
    : { viewport: { width: 1400, height: 900 }, deviceScaleFactor: 3 }) });
  await ctx.route(u => 禁止か(u.href), 偽の返事);
  ctx.on('request', r => { if (禁止か(r.url())) 記録.要求.push(r); });
  const p = await ctx.newPage();
  await p.goto(設定.地図, { waitUntil: 'load', timeout: 180000 });
  await p.waitForTimeout(14000);
  await p.evaluate(() => { twinkleActive = false; });
  await p.waitForTimeout(3000);
  const 表 = await p.evaluate(場所 => 場所.map(([g, 曲]) => {
    const d = node.data().find(n => n.id === g);
    const i = d ? d.rep_tracks.findIndex(x => x.startsWith(曲 + ' (') || x === 曲) : -1;
    return [曲, i >= 0 && d.yt_tracks[i] ? d.yt_tracks[i][0] : null];
  }), 代表曲の場所);
  for (const [曲, id] of 表) { if (!id) throw new Error('動画の番号が見つからない：' + 曲); 動画[曲] = id; }
  return { ctx, p };
}

const 位置 = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); if (!e) return null;
  const r = e.getBoundingClientRect();
  return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height),
           中x: Math.round(r.left + r.width / 2), 中y: Math.round(r.top + r.height / 2) }; }, sel);

const 注を消す = p => p.evaluate(() => { const l = document.getElementById('__chuu'); if (l) l.remove(); delete window.__注; });

// 図に重ねる注釈。[{枠: 箱, 札: [x, y], 文, 先: {x,y}, 出口, 幅}]
async function 注(p, 一覧) {
  await 注を消す(p);
  await 仕込む(p);
  await p.evaluate(一覧 => {
    for (const o of 一覧) {
      if (o.枠) window.__注.枠(o.枠, o.ふち ?? 4);
      if (o.矢) { window.__注.札(o.札[0], o.札[1], o.文, { 幅: o.幅, 字: o.字 || 13 }); window.__注.矢(...o.矢); }
      else if (o.文) window.__注.札と矢(o.札[0], o.札[1], o.文, o.先, { 出口: o.出口, 幅: o.幅, 字: o.字 || 13 });
    }
  }, 一覧);
}

// 「この曲何？」のパネルを開く（スマホは引き出しを開けてから）
async function パネルを開く(p, スマホ) {
  if (スマホ && !(await p.evaluate(() => document.getElementById('drawer-tab').classList.contains('open')))) {
    await p.click('#drawer-tab'); await p.waitForTimeout(1200);
  }
  await p.click('#mic-trigger-btn');
  await p.waitForTimeout(1200);
}

async function 候補を出す(p, 言葉) {
  await p.click('.mic-mode-btn[data-mode="name"]');
  await p.waitForTimeout(500);
  await p.fill('#mic-name-t', 言葉);
  await p.waitForFunction(() => /曲を選ぶと/.test(document.getElementById('mic-name-st').textContent), null, { timeout: 60000 });
  await p.waitForTimeout(800);
}

// 帯と動画が出るまで待つ
async function 答えを待つ(p, 曲) {
  await p.waitForSelector('#gr-ans', { timeout: 90000 });
  await p.waitForFunction(id => (document.getElementById('sp-yt-player').src || '').includes(id)
    || performance.now() < 0, 動画[曲], { timeout: 30000 }).catch(() => {});
  await p.waitForTimeout(5000);
}

// 答えの帯の曲の動画が入っているか。入っていなければ止める
async function 動画を確かめる(p, 曲) {
  const src = await p.evaluate(() => document.getElementById('sp-yt-player').src);
  // 代表曲を差し替えで流したときは src の番号は変わらないので、枠の中のプレーヤーの番号も見る
  const 中 = [];
  for (const f of p.frames().filter(f => /youtube\.com\/embed/.test(f.url()))) {
    中.push(await f.evaluate(() => { const a = document.querySelector('.ytp-title-link'); return (a ? a.textContent + ' ' + a.href : ''); }).catch(() => ''));
  }
  console.log('  ' + 曲 + ' の動画：枠=' + src.split('?')[0].split('/').pop() + ' 期待=' + 動画[曲] + ' 中の題名=' + 中.join(' | ').slice(0, 160));
}

async function 撮る(端末, 接頭) {
  const スマホ = 端末 === 'スマホ';
  const b = await chromium.launch({ args: ['--host-resolver-rules=' +
    禁止.flatMap(h => [`MAP ${h} ~NOTFOUND`, `MAP *.${h} ~NOTFOUND`]).join(',')] });
  const { ctx, p } = await 用意(b, 端末);
  const 画面 = p.viewportSize();
  const 音 = process.env.MIC_SAMPLE || path.join(require('os').tmpdir(), 'mic_figs_sample.wav');
  if (!process.env.MIC_SAMPLE) {   // 中身は使われない（返事は偽物）ので、無音の短い音源を作る
    const n = 8000, w = Buffer.alloc(44 + n);
    w.write('RIFF', 0); w.writeUInt32LE(36 + n, 4); w.write('WAVEfmt ', 8); w.writeUInt32LE(16, 16); w.writeUInt16LE(1, 20); w.writeUInt16LE(1, 22);
    w.writeUInt32LE(8000, 24); w.writeUInt32LE(8000, 28); w.writeUInt16LE(1, 32); w.writeUInt16LE(8, 34); w.write('data', 36); w.writeUInt32LE(n, 40); w.fill(128, 44);
    fs.writeFileSync(音, w);
  }

  // パネルのまわりだけを切り取る（パソコン版は左右に札を置くぶんを入れる）
  const パネルを切る = async (下の余白 = 12) => {
    const r = await 位置(p, '#mic-panel');
    const 左 = スマホ ? 0 : Math.max(0, r.x - 290), 右 = スマホ ? 画面.width : Math.min(画面.width, r.x + r.w + 290);
    const y = Math.max(0, r.y - (スマホ ? 62 : 12));
    return { x: 左, y, width: 右 - 左, height: Math.min(画面.height - y, r.y + r.h + 下の余白 - y) };
  };

  // ── 1：開いたところ（3つのタブ） ──
  await パネルを開く(p, スマホ);
  {
    // タブの枠は3つのボタン全部を囲む（入れ物より右へ少しはみ出すことがあるため、ボタンそのものを測る）
    const タブ = await p.evaluate(() => { const rs = [...document.querySelectorAll('.mic-mode-btn')].map(e => e.getBoundingClientRect());
      const x = Math.min(...rs.map(r => r.left)), y = Math.min(...rs.map(r => r.top)), w = Math.max(...rs.map(r => r.right)) - x, h = Math.max(...rs.map(r => r.bottom)) - y;
      return { x, y, w, h, 中x: x + w / 2, 中y: y + h / 2 }; }), マイク = await 位置(p, '.mic-listen-btn'), 台 = await 位置(p, '#mic-panel');
    await 注(p, スマホ ? [
      // 矢印は題名や案内の文字を横切らないよう、パネルの左右の端を通す
      { 枠: タブ, 札: [台.x + 8, 台.y - 56], 文: '調べ方は3つ。押して切り替えます', 矢: [台.x + 16, 台.y - 22, タブ.x + 8, タブ.y - 6] },
      { 枠: マイク, 札: [台.x + 8, 台.y + 台.h + 16], 文: '聴かせる：マイクを押して、音楽を流す（20秒）', 幅: 台.w - 16,
        矢: [画面.width - 16, 台.y + 台.h + 16, マイク.x + マイク.w + 7, マイク.y + マイク.h - 60] },
    ] : [
      { 枠: タブ, 札: [台.x - 272, タブ.中y - 30], 文: '調べ方は3つあります。押して切り替えます', 先: { x: タブ.x - 7, y: タブ.中y }, 出口: '右', 幅: 225 },
      { 枠: マイク, 札: [台.x + 台.w + 40, マイク.中y - 30], 文: 'マイクを押して音楽を流すと、20秒聴いて曲を当てます', 先: { x: マイク.x + マイク.w + 7, y: マイク.中y }, 出口: '左', 幅: 215 },
    ]);
    await p.screenshot({ path: 接頭 + '1_open.png', clip: await パネルを切る(スマホ ? 80 : 12) });
  }
  await 注を消す(p);

  // ── name：曲名／歌手名の候補 ──
  await 候補を出す(p, 'Lemon');
  {
    const 欄 = await 位置(p, '#mic-name-t'), 箱 = await 位置(p, '#mic-name-out'), 台 = await 位置(p, '#mic-panel');
    const 行 = await 位置(p, '#mic-name-out .row');
    await 注(p, スマホ ? [
      { 枠: 欄, 札: [欄.x, 欄.y - 58], 文: '2文字以上入れると、候補が出ます', 先: { x: 欄.x + 112, y: 欄.y - 6 }, 出口: '下' },
      { 枠: 行, ふち: 2 },
    ] : [
      { 枠: 欄, 札: [台.x - 262, 欄.中y - 30], 文: '曲名か歌手名を2文字以上入れると、候補が出ます', 先: { x: 欄.x - 7, y: 欄.中y }, 出口: '右', 幅: 215 },
      { 枠: 行, ふち: 2, 札: [台.x + 台.w + 40, 行.中y - 20], 文: '調べたい曲を押すと、ジャンルが分かります', 先: { x: 行.x + 行.w + 5, y: 行.中y }, 出口: '左', 幅: 215 },
    ]);
    await p.screenshot({ path: 接頭 + '_name.png', clip: await パネルを切る() });
  }
  await 注を消す(p);

  // ── 履歴に並ぶ曲を作る（候補から曲を選ぶ。新しく調べたものほど上に並ぶ） ──
  for (const [言葉, 曲] of [['Lemon', 'Lemon'], ['Take On Me', 'Take On Me'], ['上を向いて', '上を向いて歩こう']]) {
    if (言葉 !== 'Lemon') { await パネルを開く(p, スマホ); await 候補を出す(p, 言葉); }
    await p.locator('#mic-name-out .row.song', { hasText: 曲 }).first().click();
    await 答えを待つ(p, 曲);
    if (スマホ) await 引き出しを閉じる(p);
  }

  // ── 2：ファイルで調べて、答えの帯とジャンルの説明 ──
  await パネルを開く(p, スマホ);
  await p.click('.mic-mode-btn[data-mode="file"]');
  await p.setInputFiles('#micAudioFile', 音);
  await 答えを待つ(p, '残酷な天使のテーゼ');
  if (スマホ) await 引き出しを閉じる(p);
  await 広告を飛ばす(p);
  await p.waitForTimeout(3000);
  await 動画を確かめる(p, '残酷な天使のテーゼ');

  const 答えの画面 = async (名, 開いた) => {
    const 帯 = await 位置(p, '#gr-ans'), 台 = await 位置(p, '#side-panel'), 枠 = await 位置(p, '#sp-yt-wrap');
    const 曲名 = await 位置(p, '#gr-ans .head'), ジャンル = await p.evaluate(() => { const a = document.querySelector('#gr-ans .gbox').getBoundingClientRect(), t = document.querySelector('#gr-ans .gbox-t').getBoundingClientRect();
      return { x: a.left, y: t.top, w: a.width, h: a.bottom - t.top, 中x: a.left + a.width / 2, 中y: (t.top + a.bottom) / 2 }; }), なぜ = await 位置(p, '#gr-ans .qi'), 別 = await 位置(p, '#gr-ans .more');
    console.log('  箱 ' + JSON.stringify({ 台, 帯, 枠 }));
    if (スマホ) {
      if (!開いた) await 動画を再生(p);
      const まる = await 位置(p, '#gr-ans .gp');
      await 注(p, 開いた ? [{ 枠: なぜ, ふち: 3 }] : [
        { 枠: まる, ふち: 3, 札: [まる.x + まる.w + 40, まる.中y - 16], 文: '分かった曲のジャンル', 先: { x: まる.x + まる.w + 5, y: まる.中y }, 出口: '左' },
        { 札: [(画面.width - 330) / 2, 画面.height - 35], 文: 'その曲の動画。下にジャンルの説明があります', 先: { x: 画面.width / 2, y: 枠.y + 枠.h - 10 }, 出口: '上', 幅: 330, 字: 11.5 },
      ]);
      await p.screenshot({ path: 接頭 + 名 });
      return;
    }
    const x = 台.x - 262;
    await 注(p, 開いた ? [
      { 枠: 帯, ふち: 2, 札: [x, なぜ.y + 60], 文: 'どのデータベースを見て、何を答えにしたかが出ます', 先: { x: 帯.x - 5, y: なぜ.y + 80 }, 出口: '右', 幅: 215 },
      { 枠: なぜ, 札: [x, なぜ.中y - 14], 文: 'もう一度押すと閉じます', 先: { x: なぜ.x - 7, y: なぜ.中y }, 出口: '右', 幅: 215 },
    ] : [
      { 枠: 曲名, 札: [x, 曲名.中y - 14], 文: '分かった曲名と歌手名', 先: { x: 曲名.x - 7, y: 曲名.中y }, 出口: '右', 幅: 215 },
      { 枠: ジャンル, 札: [x, ジャンル.中y - 30], 文: '曲のジャンル。MAINのジャンルの説明が下に開いています', 先: { x: ジャンル.x - 7, y: ジャンル.中y }, 出口: '右', 幅: 215 },
      { 枠: なぜ, 札: [x, なぜ.y - 12], 文: 'このジャンルにした理由を見るボタン', 先: { x: なぜ.x - 7, y: なぜ.中y }, 出口: '右', 幅: 215 },
      { 枠: 別, 札: [x, 別.y + 44], 文: '別の曲を調べるボタン', 先: { x: 別.x + 20, y: 別.y + 別.h + 5 }, 出口: '右', 幅: 215 },
      { 枠: 枠, ふち: 2, 札: [x, 枠.中y - 4], 文: 'その曲の動画が流れます', 先: { x: 枠.x - 5, y: 枠.中y + 10 }, 出口: '右', 幅: 215 },
    ]);
    const 高さ = await p.evaluate(() => innerHeight);
    await p.screenshot({ path: 接頭 + 名, clip: { x: 台.x - 290, y: 0, width: 画面.width - (台.x - 290), height: 開いた ? Math.min(高さ, Math.ceil(帯.y + 帯.h) + 16) : 高さ } });
  };

  await 答えの画面('2_result.png', false);
  await 注を消す(p);

  // ── why：「なぜ○○？」を開く ──
  await p.click('#gr-ans .qi');
  await p.waitForTimeout(1200);
  await 広告を飛ばす(p);
  if (スマホ) {
    // 理由の一覧が画面に入るように、説明パネルを帯の下のほうまで送る
    // ボタンから8つのデータベースの最後までが1枚に入るよう、縦の長い画面にしてから送る
    const 要る = await p.evaluate(() => document.querySelector('#gr-ans .why .srcs').getBoundingClientRect().bottom - document.querySelector('#gr-ans .r2').getBoundingClientRect().top);
    await p.setViewportSize({ width: 画面.width, height: Math.ceil(要る) + 160 });
    await p.waitForTimeout(2000);
    for (let i = 0; i < 2; i++) {   // 上の見出しが固定なので、その下（140px）にボタンが来るようにする
      await p.evaluate(() => { document.getElementById('side-panel').scrollTop += document.querySelector('#gr-ans .r2').getBoundingClientRect().top - 140; });
      await p.waitForTimeout(1200);
    }
    console.log('  理由の図：ボタンの上端 ' + Math.round((await 位置(p, '#gr-ans .qi')).y));
  }
  if (!スマホ) {
    // 理由の一覧（8つ）が全部入る高さにしてから撮る
    const 下 = await p.evaluate(() => document.getElementById('gr-ans').getBoundingClientRect().bottom);
    await p.setViewportSize({ width: 画面.width, height: Math.ceil(下) + 30 });
    await p.waitForTimeout(2500);
  }
  await 答えの画面('_why.png', true);
  await 注を消す(p);
  await p.setViewportSize(画面); await p.waitForTimeout(1500);

  // ── hist：履歴 ──
  await p.click('#gr-ans .qi');
  if (スマホ) {
    if (!(await p.evaluate(() => document.getElementById('drawer-tab').classList.contains('open')))) { await p.click('#drawer-tab'); await p.waitForTimeout(1200); }
  }
  await p.click('#mic-history-toggle');
  await p.waitForTimeout(1500);
  {
    const ボ = await 位置(p, '#mic-history-toggle'), 一 = await 位置(p, '#mic-history-list'), 欄 = await 位置(p, '#controls');
    console.log('  履歴の件数 ' + await p.evaluate(() => document.querySelectorAll('#mic-history-list .gr-hist').length) + ' ' + JSON.stringify({ ボ, 一, 欄 }));
    const x = 欄.x + 欄.w + 30;
    await 注(p, [
      { 枠: ボ, 札: [x, ボ.中y - 16], 文: '「履歴」を押すと開きます', 先: { x: ボ.x + ボ.w + 7, y: ボ.中y }, 出口: '左', 幅: スマホ ? 画面.width - x - 8 : 230 },
      { 枠: 一, 札: [x, 一.中y - 30], 文: '調べた曲が新しい順に並びます。押すと、答えをもう一度開きます', 先: { x: 一.x + 一.w + 7, y: 一.中y }, 出口: '左', 幅: スマホ ? 画面.width - x - 8 : 230 },
    ]);
    const y = Math.max(0, ボ.y - (スマホ ? 110 : 90));
    await p.screenshot({ path: 接頭 + '_hist.png', clip: { x: 0, y, width: スマホ ? 画面.width : x + 260, height: Math.min(画面.height - y, 一.y + 一.h + 40 - y) } });
  }
  await b.close();
}

// スマホは、答えが出たあとも左の引き出しが開いたまま説明に重なるので、つまみを押して閉じる（利用者がする操作と同じ）
async function 引き出しを閉じる(p) {
  if (await p.evaluate(() => document.getElementById('drawer-tab').classList.contains('open'))) {
    await p.click('#drawer-tab'); await p.waitForTimeout(1200);
  }
}

// スマホは動画が自動で始まらないので、再生の印を押して映像が出るのを待つ
async function 動画を再生(p) {
  for (let 回 = 0; 回 < 3; 回++) {
    const 中 = p.frames().find(f => /youtube\.com\/embed/.test(f.url()));
    const 映っている = 中 && await 中.evaluate(() => { const v = document.querySelector('video'); return !!(v && v.readyState >= 2 && v.videoWidth > 0 && v.currentTime > 2); }).catch(() => false);
    if (映っている) return;
    const r = await p.evaluate(() => { const b = document.getElementById('sp-yt-player').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
    await p.mouse.click(r.x, r.y);
    await p.waitForTimeout(6000);
    await 広告を飛ばす(p);
  }
}

// 通信の記録。外へ出してはいけない住所への要求が、すべて偽の返事で受けられたか
function 通信の報告() {
  const 漏れ = 記録.要求.filter(r => !記録.応答.has(r));
  console.log('  通信：外へ出してはいけない住所への要求 ' + 記録.要求.length + ' 件 → 偽の返事で受けた ' + 記録.応答.size + ' 件／受けていない ' + 漏れ.length + ' 件');
  console.log('  内訳 ' + JSON.stringify(記録.偽));
  if (漏れ.length) console.log('  ★受けていない要求 ' + 漏れ.map(r => r.url()).join(' '));
  if (記録.想定外.length) console.log('  （想定外の住所。外へは出していない） ' + 記録.想定外.join(' ／ '));
}

(async () => {
  const 端末 = process.argv[2] || 'パソコン';
  const 接頭 = 端末 === 'スマホ' ? 設定.出力先 + '/spmic' : 設定.出力先 + '/pcmic';
  console.log('■ ' + 端末);
  try { await 撮る(端末, 接頭); console.log('  撮れました'); }
  finally { 通信の報告(); }
})().catch(e => { console.log('  失敗しました ' + e.message); process.exit(1); });
