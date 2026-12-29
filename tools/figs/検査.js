// 【2026-12-29 チョロさん「YouTubeが映ってないとか、そういうことがないような客観的なチェックをちゃんとして画像を載せて」】
// 撮る直前に、画面の中身をプログラムで確かめる。目で見落としても、ここで止まるようにするため。
//
//   node -r ./tools/figs/検査.js tools/figs/make_figs.js     （all.js は自動でこれを付けて流す）
//
// どの撮影の道具でも、page.screenshot() を呼んだ瞬間に次を確かめ、撮った PNG の横に
// 「<名前>.check.json」（見つかった問題と、動画の枠の位置）を書く。
// 画像そのものの検査（動画の枠が真っ黒・真っ白でないか等）は 画像の検査.py が行い、
// 問題が1つでもある図は jpgにする.py が docs/img に書き出さない。
//
// 確かめること（撮る範囲に写るものだけ）：
//   1. YouTube の動画の枠：プレーヤーが読み込まれているか／エラー（153 など・「再生できません」）が出ていないか／
//      広告が流れていないか／サムネイル（または映像）が出ているか
//   2. 動画が出るはずの場所（説明パネルの動画の欄）に、動画の枠が無い・高さ0になっていないか
//   3. 読み込みに失敗した画像（壊れた画像のマーク）が無いか
//   4. 「読み込み中」「エラー」「失敗しました」などの文字が画面に出ていないか
//   5. 撮っている間に、ページの JavaScript のエラーが出ていないか

const fs = require('fs');
const path = require('path');
const pw = require('playwright');

const 文字の問題 = [/読み込み中/, /読込中/, /エラー\s*\d+/, /失敗しました/, /取得できません/, /再生できません/, /Loading\.\.\./, /Video unavailable/i, /This video is unavailable/i, /An error occurred/i];

async function 動画の検査(p, 範囲) {
  const 問題 = [], 枠 = [];
  const 枠一覧 = await p.evaluate((r) => {
    const out = [];
    for (const f of document.querySelectorAll('iframe')) {
      if (!/youtube(-nocookie)?\.com\/embed/.test(f.src || '')) continue;
      const b = f.getBoundingClientRect();
      const cs = getComputedStyle(f);
      const 見える = b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity !== 0;
      const 重なる = b.right > r.x && b.left < r.x + r.w && b.bottom > r.y && b.top < r.y + r.h;
      if (見える && 重なる) out.push({ src: f.src, x: b.left - r.x, y: b.top - r.y, w: b.width, h: b.height });
    }
    return out;
  }, 範囲);
  for (const e of 枠一覧) {
    const id = (e.src.match(/embed\/([\w-]{6,})/) || [])[1] || '?';
    const f = p.frames().find(x => x.url().includes('/embed/' + id));
    if (!f) { 問題.push('動画 ' + id + '：プレーヤーが読み込まれていない'); 枠.push(e); continue; }
    const s = await f.evaluate(() => {
      const pl = document.querySelector('.html5-video-player');
      const err = document.querySelector('.ytp-error, .ytp-embed-error');
      const 文 = (document.body && document.body.innerText || '').slice(0, 400);
      // サムネイル：パソコン版の印（.ytp-cued-thumbnail-overlay-image）に限らず、枠の半分以上を覆う背景画像・画像があればよい
      // （スマホ版の YouTube は作りが違い、前の見方では映っているのに「出ていない」と誤判定した・2026-12-29）
      const W = innerWidth, H = innerHeight;
      let bg = '';
      for (const el of document.querySelectorAll('*')) {
        const r = el.getBoundingClientRect();
        if (r.width * r.height < W * H * 0.5) continue;
        const b = getComputedStyle(el).backgroundImage;
        if (b && b !== 'none' && /url\(/.test(b)) { bg = b; break; }
        if (el.tagName === 'IMG' && el.complete && el.naturalWidth > 0) { bg = el.src; break; }
      }
      const v = document.querySelector('video');
      return {
        player: !!pl,
        error: !!(err && err.offsetParent !== null) || /エラー\s*\d+|再生できません|unavailable|An error occurred/i.test(文),
        ad: !!document.querySelector('.ad-showing, .ytp-ad-player-overlay, .ytp-ad-player-overlay-layout'),
        thumb: !!(bg && bg !== 'none'),
        playing: !!(v && v.readyState >= 2 && v.videoWidth > 0),
        文,
      };
    }).catch(e => ({ fail: String(e) }));
    if (s.fail) 問題.push('動画 ' + id + '：中を確かめられない（' + s.fail.slice(0, 80) + '）');
    else {
      if (!s.player) 問題.push('動画 ' + id + '：プレーヤーが無い');
      if (s.error) 問題.push('動画 ' + id + '：エラーが出ている（' + s.文.replace(/\s+/g, ' ').slice(0, 60) + '）');
      if (s.ad) 問題.push('動画 ' + id + '：広告が流れている');
      if (!s.thumb && !s.playing) 問題.push('動画 ' + id + '：サムネイルも映像も出ていない');
    }
    枠.push(e);
  }
  return { 問題, 枠 };
}

async function 画面の検査(p, 範囲) {
  return p.evaluate(({ r, 文字 }) => {
    const 問題 = [];
    const 中 = (b) => b.width > 0 && b.height > 0 && b.right > r.x && b.left < r.x + r.w && b.bottom > r.y && b.top < r.y + r.h;
    for (const im of document.images) {
      const b = im.getBoundingClientRect();
      if (中(b) && getComputedStyle(im).visibility !== 'hidden' && im.complete && im.naturalWidth === 0 && im.src)
        問題.push('壊れた画像：' + im.src.slice(-60));
    }
    // 【2026-12-29】画像が入るはずの欄が空（ジャケット写真などの「画像なし」の印）。偽の返事で撮って灰色の四角が並んだことがある
    let 空 = 0;
    for (const el of document.querySelectorAll('.noimg, [class*="noimg" i], [class*="no-img" i], [class*="placeholder" i]')) {
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') continue;
      // 【2026-12-29 チョロさん】「辞典で判定済みの曲」の段は、辞典にジャケット写真が無いので本番でも無地の四角。作りどおりなので数えない。
      // 歌手の行の🎤も作りどおり。外のサービスの段（iTunes）で空になったときだけ問題にする
      const sec = el.closest('.sec');
      const h3 = sec && sec.querySelector('h3');
      if (h3 && /判定済み/.test(h3.textContent)) continue;
      if (el.closest('.row.artist')) continue;
      const b = el.getBoundingClientRect();
      if (中(b) && el.offsetParent !== null) 空++;
    }
    if (空) 問題.push('画像が入るはずの欄が空：' + 空 + ' か所');
    // 動画の欄（説明パネルの動画の場所）があるのに、動画の枠が無い・つぶれている
    for (const box of document.querySelectorAll('[id*="video" i], [class*="video" i], [id*="yt" i]')) {
      const b = box.getBoundingClientRect();
      if (!中(b) || box.offsetParent === null) continue;
      if (box.tagName === 'IFRAME' || box.closest('iframe')) continue;
      const 動画らしい = /video|yt/i.test(box.id + ' ' + box.className) && /embed|動画|再生/.test(box.innerHTML.slice(0, 2000));
      if (動画らしい) {
        const f = box.querySelector('iframe[src*="youtube"]');
        if (!f && !box.querySelector('img')) 問題.push('動画の欄に動画が無い：' + (box.id || box.className).toString().slice(0, 40));
        else if (f && f.getBoundingClientRect().height < 40) 問題.push('動画の枠がつぶれている（高さ ' + Math.round(f.getBoundingClientRect().height) + 'px）');
      }
    }
    // 画面に出ている文字（撮る範囲の中だけ）
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      const t = n.textContent.trim();
      if (!t || t.length > 300) continue;
      const el = n.parentElement;
      if (!el || el.closest('script,style,noscript,[hidden]')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue;
      const b = el.getBoundingClientRect();
      if (!中(b)) continue;
      for (const re of 文字) if (new RegExp(re).test(t)) { 問題.push('画面の文字：「' + t.slice(0, 40) + '」'); break; }
    }
    return 問題;
  }, { r: 範囲, 文字: 文字の問題.map(x => x.source) });
}

function 包む(page) {
  if (page.__検査) return page;
  page.__検査 = true;
  const jsエラー = [];
  page.on('pageerror', e => jsエラー.push(String(e.message || e).slice(0, 120)));
  const 元 = page.screenshot.bind(page);
  page.screenshot = async (opts = {}) => {
    let 範囲;
    if (opts.clip) 範囲 = { x: opts.clip.x, y: opts.clip.y, w: opts.clip.width, h: opts.clip.height };
    else {
      const v = page.viewportSize() || await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
      範囲 = { x: 0, y: 0, w: v.width, h: v.height };
    }
    let 問題 = [], 枠 = [];
    try {
      const a = await 動画の検査(page, 範囲); 問題 = 問題.concat(a.問題); 枠 = a.枠;
      問題 = 問題.concat(await 画面の検査(page, 範囲));
    } catch (e) { 問題.push('検査そのものが失敗：' + String(e).slice(0, 100)); }
    問題 = 問題.concat(jsエラー.map(x => 'ページのJSエラー：' + x));
    const r = await 元(opts);
    if (opts.path) {
      const dpr = await page.evaluate(() => devicePixelRatio).catch(() => 1);
      fs.writeFileSync(opts.path.replace(/\.png$/i, '') + '.check.json',
        JSON.stringify({ 図: path.basename(opts.path), 撮った時刻: new Date().toISOString(), 範囲, 倍率: dpr, 動画の枠: 枠, 問題 }, null, 1));
      console.log('  検査 ' + path.basename(opts.path) + '：' + (問題.length ? '★問題 ' + 問題.length + ' 件 ' + 問題.join(' ／ ') : '問題なし') + (枠.length ? '（動画 ' + 枠.length + ' 本を確認）' : ''));
    }
    return r;
  };
  return page;
}

function 包むContext(ctx) {
  if (ctx.__検査) return ctx;
  ctx.__検査 = true;
  const np = ctx.newPage.bind(ctx);
  ctx.newPage = async (...a) => 包む(await np(...a));
  ctx.on('page', 包む);
  for (const p of ctx.pages()) 包む(p);
  return ctx;
}

for (const 種類 of ['chromium', 'firefox', 'webkit']) {
  const t = pw[種類]; if (!t) continue;
  const launch = t.launch.bind(t);
  t.launch = async (...a) => {
    const b = await launch(...a);
    const nc = b.newContext.bind(b), np = b.newPage.bind(b);
    b.newContext = async (...x) => 包むContext(await nc(...x));
    b.newPage = async (...x) => 包む(await np(...x));
    return b;
  };
  if (t.launchPersistentContext) {
    const lp = t.launchPersistentContext.bind(t);
    t.launchPersistentContext = async (...a) => 包むContext(await lp(...a));
  }
}

module.exports = { 包む };
