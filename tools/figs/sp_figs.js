const 設定 = require('./設定');
// スマホ用ヘルプの図をまとめて撮る。
// 使い方: node sp_figs.js <図の番号...>   （何も付けなければ全部）
const { chromium, devices } = require('playwright');
const { 仕込む } = require('./chuu.js');
const { 広告を飛ばす } = require('./広告.js');
const 元 = 設定.地図;
const 出先 = 設定.出力先 + '/';

// きらめきを止める。色は自分で戻さない——無理に戻すと、ふだんは暗いはずの
// 玉まで色つきになって、実際の画面と違う絵になってしまう。
// 止めたあと数秒待てば、光っていた玉は自然に元の色へ戻る。
const きらめきを止める = `(() => { twinkleActive = false; })`;
// 小さな動き（つまみの矢印・△・「？」）は、いちばん見えるところで止める
const 動きを止める = `(() => {
  document.querySelectorAll('.dt-arrow, .sp-grip-mark, .sp-fame-i').forEach(a => {
    const an = a.getAnimations()[0];
    if (an) { an.pause(); an.currentTime = an.effect.getTiming().duration / 2; } });
})`;
const 落ち着かせる = 動きを止める;

// サーバーへの送信（POST など）は全部止める。アクセスの記録も、申請・修正依頼も送らない。
// YouTube の枠は本物を読み込む（止めると動画が「読み込まれていない」絵になる）。
const 送信を止める = p => p.route('**/*', r => {
  const q = r.request();
  return (q.method() !== 'GET' && !/youtube|google/.test(q.url())) ? r.abort() : r.continue();
});

async function 開く(b) {
  const ctx = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  await 送信を止める(p);
  await p.goto(元, { waitUntil: 'load', timeout: 120000 });
  await p.waitForTimeout(13000);
  await p.evaluate(きらめきを止める + '()');
  await p.waitForTimeout(7000);          // 光っていた玉が自然に元の色へ戻るのを待つ
  await 仕込む(p);
  await p.evaluate(動きを止める + '()');
  return { ctx, p };
}
const ジャンルを開く = async (p, id = 'jazz') => {
  await p.evaluate(i => { [...document.querySelectorAll('.node')]
    .find(e => (e.__data__||{}).id === i)
    .dispatchEvent(new MouseEvent('click', { bubbles: true })); }, id);
  await p.waitForTimeout(5200);
  await p.evaluate(きらめきを止める + '()');
  await p.waitForTimeout(7000);
  await p.evaluate(動きを止める + '()');
};
const 位置 = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); if (!e) return null;
  const r = e.getBoundingClientRect();
  return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height),
           中x: Math.round(r.left + r.width/2), 中y: Math.round(r.top + r.height/2) }; }, sel);

// つまみは押しても動かない。指でつかんで引くのと同じように、押したまま少しずつ動かす。
const つまみを引く = async (p, 量) => {
  const g = await 位置(p, '#sp-grip');
  await p.mouse.move(g.中x, g.中y); await p.mouse.down();
  const 回 = 20;
  for (let i = 1; i <= 回; i++) { await p.mouse.move(g.中x, g.中y + 量 * i / 回); await p.waitForTimeout(40); }
  await p.waitForTimeout(400);          // 止めてから離す（勢いで滑らないように）
  await p.mouse.move(g.中x, g.中y + 量); await p.mouse.up();
  await p.waitForTimeout(1200);
};
const めくる = async (p, top) => {
  await p.evaluate(t => { document.getElementById('side-panel').scrollTop = t; }, top);
  await p.waitForTimeout(900);
};
const 上げきる = async p => {
  // 本文をいちばん下の手前までめくって、▲が見えたら指で上へ引く
  await めくる(p, 200);
  await つまみを引く(p, -560);
  const ok = await p.evaluate(() => document.getElementById('side-panel').classList.contains('sp-peek'));
  if (!ok) throw new Error('つまみを引いても上げきれなかった');
  await p.evaluate(動きを止める + '()');
};

const 図 = {};

// ── 1. 画面の見取り図 ──
図['01_gamen'] = async b => {
  const { ctx, p } = await 開く(b);
  const m = { タブ: await 位置(p, '#drawer-tab'), 全体: await 位置(p, '#fit-view'),
              ヘルプ: await 位置(p, '#help-link') };
  await p.evaluate(m => {
    const 注 = window.__注;
    注.枠({ x: m.全体.x, y: m.全体.y, w: (m.ヘルプ.x + m.ヘルプ.w) - m.全体.x, h: m.全体.h }, 4);
    注.札と矢(140, 58, '地図をもとに戻す ／ 使い方',
      { x: m.全体.x + 6, y: m.全体.y + m.全体.h + 6 }, { 出口: '右', 字: 12 });
    注.札(104, 110, 'ここが地図。丸ひとつが1ジャンル', { 色: '青', 字: 12.5 });
    注.枠(m.タブ, 4);
    注.札と矢(56, 244, 'ここを押すと、ジャンルの一覧・検索・\n「この曲何？」が出てくる',
      { x: m.タブ.x + m.タブ.w + 8, y: m.タブ.中y },
      { 出口: '左', 字: 12, 幅: 218 });
    注.札(52, 566, '指1本でなぞると地図が動く。\n2本の指でつまむと大きく／小さくなる。',
      { 字: 12, 幅: 250 });
  }, m);
  await p.screenshot({ path: 出先 + 'sp01_gamen.png' });
  await ctx.close();
};

// ── 2. タブを押す前 ──
図['02_tab_before'] = async b => {
  const { ctx, p } = await 開く(b);
  const t = await 位置(p, '#drawer-tab');
  await p.evaluate(t => {
    const 注 = window.__注;
    注.枠(t, 5);
    注.札と矢(56, 120, '画面の左はしにある\n「ジャンル検索」のつまみ',
      { x: t.x + t.w + 8, y: t.中y - 10 }, { 出口: '左', 字: 12.5, 幅: 180 });
    注.札と矢(56, 300, 'ここを押す。\n右へ指ではらってもいい',
      { x: t.x + t.w + 8, y: t.中y + 24 }, { 出口: '左', 字: 12.5, 幅: 180 });
  }, t);
  await p.screenshot({ path: 出先 + 'sp02_tab_before.png' });
  await ctx.close();
};

// ── 3. タブを押したあと（引き出しが開く） ──
図['03_tab_after'] = async b => {
  const { ctx, p } = await 開く(b);
  await p.click('#drawer-tab');
  await p.waitForTimeout(1200);
  await p.evaluate(動きを止める + '()');
  const m = { タブ: await 位置(p, '#drawer-tab'), マイク: await 位置(p, '#mic-trigger-btn'),
              検索: await 位置(p, '#search'), 分類: await 位置(p, '#legend h3.fold-h'),
              履歴: await p.evaluate(() => {
                const e = [...document.querySelectorAll('#left-sidebar button')]
                  .find(x => /履歴/.test(x.textContent));
                if (!e) return null;
                const r = e.getBoundingClientRect();
                return { x: r.left, y: r.top, w: r.width, h: r.height, 中y: r.top + r.height / 2 };
              }) };
  await p.evaluate(m => {
    const 注 = window.__注;
    // 札はぜんぶ引き出しの右（地図の上）に置き、矢印は短くまっすぐ左へ引く
    注.枠(m.マイク, 2);
    注.札と矢(196, 70, '流れている曲を聞かせて調べる',
      { x: m.マイク.x + m.マイク.w + 4, y: m.マイク.中y }, { 出口: '左', 字: 12, 幅: 172 });
    注.枠(m.履歴, 2);
    注.札と矢(196, 128, '前に調べた曲を見る',
      { x: m.履歴.x + m.履歴.w + 4, y: m.履歴.中y }, { 出口: '左', 字: 12 });
    注.枠(m.検索, 4);
    注.札と矢(196, 178, 'ジャンル名で探す',
      { x: m.検索.x + m.検索.w + 4, y: m.検索.中y }, { 出口: '左', 字: 12 });
    注.枠(m.タブ, 4);
    注.札と矢(196, 320, 'つまみは右へ動く。もう一度押すと閉じる',
      { x: m.タブ.x + m.タブ.w + 5, y: m.タブ.中y }, { 出口: '左', 字: 12, 幅: 176 });
    注.枠(m.分類, 3);
    注.札と矢(196, 474, '「カテゴリ」を押すと、\n音楽の種類と生まれた地域の一覧が開く',
      { x: m.分類.x + m.分類.w + 4, y: m.分類.中y }, { 出口: '左', 字: 12, 幅: 176 });
  }, m);
  await p.screenshot({ path: 出先 + 'sp03_tab_after.png' });
  await ctx.close();
};

// ── 4. ジャンルの玉を押す ──
図['04_tap_node'] = async b => {
  const { ctx, p } = await 開く(b);
  const j = await p.evaluate(() => {
    const n = [...document.querySelectorAll('.node')].find(e => (e.__data__||{}).id === 'jazz');
    const r = n.querySelector('circle').getBoundingClientRect();
    return { 中x: Math.round(r.left + r.width/2), 中y: Math.round(r.top + r.height/2),
             半: Math.round(r.width/2) };
  });
  await p.evaluate(j => {
    const 注 = window.__注;
    注.枠({ x: j.中x - j.半 - 4, y: j.中y - j.半 - 4, w: j.半*2 + 8, h: j.半*2 + 8 }, 5);
    注.札と矢(38, 150, '知りたいジャンルの丸を、指で1回押す',
      { x: j.中x - j.半 * .7, y: j.中y - j.半 * .7 }, { 出口: '下', 字: 12.5, 幅: 240 });
    注.札(60, 566, '小さくて押しにくいときは、2本の指で\nつまんで広げると大きくなる', { 色: '青', 字: 12, 幅: 260 });
  }, j);
  await p.screenshot({ path: 出先 + 'sp04_tap_node.png' });
  await ctx.close();
};

// ── 5. 説明パネル（全面） ──
図['05_panel'] = async b => {
  const { ctx, p } = await 開く(b);
  await ジャンルを開く(p);
  await 広告を飛ばす(p);
  const m = { 閉: await 位置(p, '#sp-close'), 星: await 位置(p, '.sp-fame'),
              はてな: await 位置(p, '.sp-fame-i'), 動画: await 位置(p, '#sp-yt-player'),
              曲: await 位置(p, '#sp-tracks-h'), 末: await 位置(p, '#sp-src-sec h4') };
  await p.evaluate(m => {
    const 注 = window.__注;
    注.枠(m.閉, 4); 注.枠(m.星, 3);
    注.札と矢(150, 40, '閉じる', { x: m.閉.x - 5, y: m.閉.中y }, { 出口: '右', 字: 12 });
    注.札と矢(96, 80, '「？」で★の根拠が出る',
      { x: m.はてな.x - 5, y: m.はてな.中y }, { 出口: '右', 字: 11.5 });
    注.札(60, 214, '動画は、押すと再生される', { 字: 11.5 });
    注.枠({ x: m.曲.x, y: m.曲.y, w: m.曲.w, h: (m.末.y + m.末.h) - m.曲.y }, 4);
    注.札(150, m.末.y - 1, '見出しを押すと開く', { 字: 11.5 });
  }, m);
  await p.screenshot({ path: 出先 + 'sp05_panel.png' });
  await ctx.close();
};

// ── 欄が閉じた状態の一覧 ──
図['fold'] = async b => {
  const { ctx, p } = await 開く(b);
  await ジャンルを開く(p);
  await 広告を飛ばす(p);
  const 曲 = await 位置(p, '#sp-tracks-h');
  const 帯下 = await p.evaluate(() => document.getElementById('sp-header').getBoundingClientRect().bottom);
  await めくる(p, Math.round(曲.y - 帯下 - 6));
  await p.evaluate(動きを止める + '()');
  const m = { 曲: await 位置(p, '#sp-tracks-h'), 末: await 位置(p, '#sp-src-sec h4'),
              直: await 位置(p, '#sp-correction-btn') };
  await p.evaluate(m => {
    const 注 = window.__注;
    注.枠({ x: m.曲.x, y: m.曲.y, w: m.曲.w, h: (m.末.y + m.末.h) - m.曲.y }, 4);
    注.枠(m.直, 3);
    const y = Math.round(m.直.y + m.直.h + 30);
    注.札と矢(30, y, '読みたい見出しを押すと開く。もう一度押すと閉じる。\nかっこの中は、曲の数・文字の数など',
      { x: 46, y: m.末.y + m.末.h + 6 }, { 出口: '上', 字: 12, 幅: 300 });
  }, m);
  await p.screenshot({ path: 出先 + 'sp_fold.png' });
  await ctx.close();
};

// ── 説明のいちばん下の▲ ──
図['grip'] = async b => {
  const { ctx, p } = await 開く(b);
  await ジャンルを開く(p);
  await めくる(p, 330);
  await p.evaluate(動きを止める + '()');
  const g = await 位置(p, '#sp-grip');
  await p.evaluate(g => {
    const 注 = window.__注;
    注.枠(g, 5);
    注.矢(g.中x, g.y + g.h + 100, g.中x, g.y + g.h + 8);
    注.札(45, g.y + g.h + 100, '▲を指でつかんで上へ引くと、地図が出る。\n本文をいちばん下から、さらに上へめくってもよい。\n（押しただけでは動かない）',
      { 字: 12, 幅: 300 });
  }, g);
  await p.screenshot({ path: 出先 + 'sp_grip.png' });
  await ctx.close();
};

// ── 6. つまみを引き上げた状態（ルーツマップ） ──
図['06_peek'] = async b => {
  const { ctx, p } = await 開く(b);
  await ジャンルを開く(p);
  await 上げきる(p);
  await p.waitForTimeout(1500);
  await p.evaluate(落ち着かせる + '()');
  const m = { つまみ: await 位置(p, '#sp-grip') };
  await p.evaluate(m => {
    const 注 = window.__注;
    注.枠(m.つまみ, 4);
    注.札と矢(34, 205, '▼を指でつかんで下へ引くと、説明にもどる',
      { x: m.つまみ.x + 20, y: m.つまみ.y + m.つまみ.h + 5 }, { 出口: '上', 字: 12, 幅: 180 });
    注.札(38, 604, '説明が上がりきると、選んだジャンルを中心にしたつながりの地図（ルーツマップ）が出る',
      { 色: '青', 字: 12, 幅: 300 });
  }, m);
  await p.screenshot({ path: 出先 + 'sp06_peek.png' });
  await ctx.close();
};

// ── 7. 畳んだときの細いつまみ ──
図['07_slim'] = async b => {
  const { ctx, p } = await 開く(b);
  await ジャンルを開く(p);
  const t = await 位置(p, '#drawer-tab');
  await p.evaluate(t => {
    const 注 = window.__注;
    注.枠(t, 6);
    注.札と矢(66, 300, '説明を読んでいる間、\n「ジャンル検索」は\n矢印だけの細いつまみになる。\n押せば同じように開く',
      { x: t.x + t.w + 7, y: t.中y }, { 出口: '左', 字: 12, 幅: 200 });
  }, t);
  await p.screenshot({ path: 出先 + 'sp07_slim.png' });
  await ctx.close();
};

(async () => {
  const b = await chromium.launch();
  const 指定 = process.argv.slice(2);
  // 【2026-12-29】細いつまみの不具合を直したので、sp07_slim もふだんから撮る
  const 名前 = 指定.length ? Object.keys(図).filter(k => 指定.some(x => k.startsWith(x)))
    : Object.keys(図);
  for (const k of 名前) { await 図[k](b); console.log('  撮った: ' + k); }
  await b.close();
})();
