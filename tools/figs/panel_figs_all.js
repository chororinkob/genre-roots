// 説明パネルの図（pnl1_top〜pnl5_correction、pc_fold、pnl_meishu_kiso、pnl_meishu_story、pnl_source、pnl_style）を、1回でまとめて撮る。
//
// 【2026-12-29 今の画面に合わせて直した】パネルの欄（代表曲・音楽性・特徴・成り立ち・名手と楽器・影響3つ・出典）は
// 最初は閉じていて、見出しを押すと開く。図ごとに、要る欄だけを開いてから撮る。
// 切り出す位置と高さは固定の数字ではなく、その場で要素を測って決める（文章の長さが変わっても切れないように）。
// 書き出しは _out_panel/ に置き、panel_figs_all.py が横幅320pxの JPG にして docs/img を差し替える。
//
//   node -r ./tools/figs/検査.js tools/figs/panel_figs_all.js && py tools/figs/画像の検査.py tools/figs/_out_panel && py tools/figs/panel_figs_all.py
//
// pnl7_amazon（Amazonの商品ページ）は外のサイトの画面なので、ここでは撮らない。
// 図の名前を渡すと、その図だけを撮る（例：node ... panel_figs_all.js pnl_meishu_kiso）。
const 設定 = require('./設定');
const { 広告を飛ばす } = require('./広告');
const { 仕込む } = require('./chuu.js');
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const 出力 = path.join(__dirname, '_out_panel');
fs.mkdirSync(出力, { recursive: true });
const 指定 = process.argv.slice(2);
const 要る = (...名) => !指定.length || 名.some(n => 指定.includes(n));

async function 開く(b, ジャンル, 高 = 1000) {
  const p = await b.newPage({ viewport: { width: 1400, height: 高 }, deviceScaleFactor: 2 });
  for (const pat of ['**://*.doubleclick.net/**', '**://*.googlesyndication.com/**', '**://*.googleadservices.com/**',
                     '**://*.google.com/pagead/**', '**://*.youtube.com/api/stats/ads**', '**://*.youtube.com/pagead/**',
                     '**://*.youtube.com/ptracking**']) await p.route(pat, r => r.abort());
  await p.goto(設定.地図 + '?genre=' + ジャンル, { waitUntil: 'load', timeout: 120000 });
  await p.waitForTimeout(16000);
  return p;
}

// 欄を開く。渡した欄だけを開き、ほかは閉じる
const 欄を開く = async (p, ...ids) => {
  await p.evaluate(ids => {
    for (const s of document.querySelectorAll('#side-panel .sp-section.fold')) {
      if (s.offsetParent === null) continue;
      if (s.classList.contains('fold-open') !== ids.includes(s.id)) s.querySelector('.fold-h').click();
    }
  }, ids);
  await p.waitForTimeout(1200);
};

const 枠を測る = p => p.evaluate(() => {
  const r = document.getElementById('side-panel').getBoundingClientRect();
  const h = document.getElementById('sp-header').getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height, 下: r.bottom, 帯の下: h.bottom };
});

const 要素 = (p, sel) => p.evaluate(s => {
  const r = document.querySelector(s).getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height, 下: r.bottom };
}, sel);

// 固定の帯（ジャンル名）のすぐ下に、指定の要素が来るように送る
const 見出しへ = async (p, sel) => {
  const 枠 = await 枠を測る(p);
  for (let i = 0; i < 5; i++) {
    const ズレ = (await 要素(p, sel)).y - (枠.帯の下 + 12);
    if (Math.abs(ズレ) < 2) break;
    await p.evaluate(d => { document.getElementById('side-panel').scrollTop += d; }, ズレ);
    await p.waitForTimeout(300);
  }
  await p.waitForTimeout(800);
};

// パネルの上端（または上y）から下yまでを撮る
const 撮る = async (p, 名前, 下y, 上y) => {
  const 枠 = await 枠を測る(p);
  const y = 上y == null ? 枠.y : 上y;
  const 下 = Math.min(下y == null ? 枠.下 : 下y, 枠.下);
  await p.screenshot({ path: path.join(出力, 名前 + '.png'), clip: { x: 枠.x, y, width: 枠.w, height: 下 - y } });
  console.log('撮った:', 名前);
};

(async () => {
  const b = await chromium.launch();

  // ── Jazz：上の部分 ──
  if (要る('pc_fold', 'pnl1_top')) {
    const p = await 開く(b, 'jazz');
    await 広告を飛ばす(p);
    if (要る('pc_fold')) {
      await 欄を開く(p);
      await 撮る(p, 'pc_fold', (await 要素(p, '#sp-correction-btn')).下 + 14);
    }
    if (要る('pnl1_top')) {
      await 欄を開く(p, 'sp-tracks-sec');
      await p.evaluate(() => { document.getElementById('side-panel').scrollTop = 0; });
      await p.waitForTimeout(800);
      // 代表曲の最初の数曲まで（曲の行の区切りで切る）
      const 下 = await p.evaluate(() => {
        const t = document.getElementById('sp-tracks');
        const rows = [...t.querySelectorAll('*')].filter(e => e.offsetHeight > 10 && e.offsetHeight < 40 && /▶/.test(e.textContent));
        const r = rows.map(e => e.getBoundingClientRect().bottom).filter(v => v < 640);
        return r.length ? Math.max(...r) + 5 : 620;
      });
      await 撮る(p, 'pnl1_top', 下);
    }
    await p.close();
  }

  // ── Jazz：音楽性・特徴、用語のふきだし ──
  if (要る('pnl2a_desc', 'pnl2b_gloss')) {
    const p = await 開く(b, 'jazz');
    await 欄を開く(p, 'sp-desc-sec');
    await 見出しへ(p, '#sp-desc-sec h4');
    if (要る('pnl2a_desc')) await 撮る(p, 'pnl2a_desc', (await 枠を測る(p)).帯の下 + 320);
    if (要る('pnl2b_gloss')) {
      // 最初の用語を帯の下140pxに置いて、マウスを重ねて押す（ふきだしが帯に隠れないように）
      const 帯 = (await 枠を測る(p)).帯の下;
      const 用語 = await p.evaluate((下限) => {
        // 2行に折り返した言葉は、まん中が文字の無い場所になるので、1行に収まる言葉を選ぶ
        const t = [...document.querySelectorAll('#sp-desc .gloss-term')].find(e => e.getClientRects().length === 1);
        document.getElementById('side-panel').scrollTop += t.getBoundingClientRect().top - (下限 + 170);
        const r = t.getBoundingClientRect();
        return { 字: t.firstChild.textContent, x: r.left + 4, y: r.top + r.height / 2 };
      }, 帯);
      await p.mouse.move(用語.x, 用語.y); await p.mouse.click(用語.x, 用語.y);
      console.log('ふきだしを開いた用語:', 用語.字);
      await p.waitForTimeout(800);
      await 撮る(p, 'pnl2b_gloss', 帯 + 320);
    }
    await p.close();
  }

  // ── Jazz：成り立ち、関連する書籍 ──
  if (要る('pnl3a_roots', 'pnl3b_books')) {
    const p = await 開く(b, 'jazz');
    await 欄を開く(p, 'sp-roots-story-sec');
    if (要る('pnl3a_roots')) {
      await 見出しへ(p, '#sp-roots-story-sec h4');
      await 撮る(p, 'pnl3a_roots', (await 枠を測る(p)).帯の下 + 420);
    }
    if (要る('pnl3b_books')) {
      await 見出しへ(p, '#sp-books-wrap .sp-books-title');
      await p.waitForFunction(() => [...document.querySelectorAll('#sp-books-row img')].every(i => i.complete && i.naturalWidth > 0), null, { timeout: 30000 }).catch(() => console.log('★本の表紙が読み込めていません'));
      // 成り立ちの欄の下端まで（本の下の余白ごと）
      await 撮る(p, 'pnl3b_books', (await 要素(p, '#sp-roots-story-sec')).下 + 6);
    }
    await p.close();
  }

  // ── Jazz：影響を受けた（カード全部）と、影響を与えた（最初の1枚） ──
  if (要る('pnl4_influence')) {
    const p = await 開く(b, 'jazz', 1700);
    await 欄を開く(p, 'sp-in-sec', 'sp-out-sec');
    await 見出しへ(p, '#sp-in-sec h4');
    await 撮る(p, 'pnl4_influence', (await 要素(p, '#sp-out .sp-card')).下 + 8);
    await p.close();
  }

  // ── Jazz：相互（Blues。札の色が紫・緑・青に分かれる） ──
  if (要る('pnl4b_mutual')) {
    const p = await 開く(b, 'jazz', 1300);
    await 欄を開く(p, 'sp-mutual-sec');
    await 見出しへ(p, '#sp-mutual-sec h4');
    // 1枚目のカードの、最初の3つの札の説明まで
    await 撮る(p, 'pnl4b_mutual', (await 要素(p, '#sp-mutual .sp-card .sp-card-pts > li:nth-child(3)')).下 + 8);
    await p.close();
  }

  // ── Jazz：いちばん下の「修正更新」のボタン ──
  if (要る('pnl5_correction')) {
    const p = await 開く(b, 'jazz');
    await 欄を開く(p);
    const r = await 要素(p, '#sp-correction-btn');
    await 撮る(p, 'pnl5_correction', r.下 + 6, r.y - 6);
    await p.close();
  }

  // ── 名手と楽器：基礎知識と名手の実話は、1枚にすると長すぎるので2枚に分ける ──
  const 写真を待つ = async p => {
    await p.evaluate(() => document.querySelectorAll('#sp-inst-body img').forEach(i => { i.loading = 'eager'; }));
    await p.waitForFunction(() => [...document.querySelectorAll('#sp-inst-body img')].filter(i => i.offsetParent).every(i => i.complete && i.naturalWidth > 0), null, { timeout: 30000 }).catch(() => console.log('★商品の写真が読み込めていません'));
    await p.waitForTimeout(800);
  };

  // 基礎知識：「名手と楽器」の見出しから、ソプラノサックスの項目の終わりまで
  if (要る('pnl_meishu_kiso')) {
    const p = await 開く(b, 'jazz', 3000);
    await 欄を開く(p, 'sp-inst-sec');
    await p.evaluate(() => {
      const 開 = el => el.querySelector(':scope > summary').click();
      const 基 = document.querySelector('#sp-inst-body .sp-inst-basics'); 開(基);
      const g = 基.querySelector('.sp-inst-g'); 開(g);
      const 一 = [...g.querySelectorAll('.sp-inst-one')].find(e => /ソプラノサックス/.test(e.querySelector('summary').textContent));
      開(一); 一.id = 'zu-kiso';
    });
    await 写真を待つ(p);
    const 上 = (await 要素(p, '#sp-inst-sec')).y - 6;
    await 撮る(p, 'pnl_meishu_kiso', (await 要素(p, '#zu-kiso')).下 + 8, 上);
    await p.close();
  }

  // 名手の実話：「名手が使った楽器」の見出しから、1人の話の終わりまで
  if (要る('pnl_meishu_story')) {
    const p = await 開く(b, 'jazz', 3000);
    await 欄を開く(p, 'sp-inst-sec');
    await p.evaluate(() => {
      const 開 = el => el.querySelector(':scope > summary').click();
      const 話 = document.querySelector('#sp-inst-body .sp-inst-stories'); 開(話); 話.id = 'zu-stories';
      const t = [...話.querySelectorAll('.sp-inst-g')].find(e => /トランペット/.test(e.querySelector('summary').textContent)); 開(t);
      const 一 = [...t.querySelectorAll('.sp-inst-card')].find(e => /少年院/.test(e.textContent));
      開(一); 一.id = 'zu-story';
    });
    await 写真を待つ(p);
    const 上 = (await 要素(p, '#zu-stories')).y - 6;
    await 撮る(p, 'pnl_meishu_story', (await 要素(p, '#zu-story')).下 + 8, 上);
    await p.close();
  }

  // ── 出典：本文の［番号］を押すと、出典の欄が開いて光る ──
  if (要る('pnl_source')) {
    const p = await 開く(b, 'mood_kayo', 2400);
    await 欄を開く(p, 'sp-desc-sec');
    const 番号 = await p.evaluate(() => {
      const a = [...document.querySelectorAll('#sp-desc .src-ref a')].pop();
      a.click();
      return a.dataset.srcN;
    });
    await p.waitForTimeout(5000);   // 光る色が消えるのを待たず、下で枠を付けて示す
    await p.evaluate(() => { document.getElementById('side-panel').scrollTop = 0; window.scrollTo(0, 0); });
    await p.waitForTimeout(800);
    await 仕込む(p);
    const 上 = await p.evaluate(n => {
      const a = document.querySelector('#sp-desc .src-ref a[data-src-n="' + n + '"]');
      const s = document.querySelector('#sp-src-body .src-sub[data-src-cite="' + n + '"]');
      const g = s.closest('details');
      let 末 = s; while (末.nextElementSibling && 末.nextElementSibling.tagName === 'UL') 末 = 末.nextElementSibling;
      const 注 = window.__注, r = a.getBoundingClientRect();
      注.枠({ x: r.left, y: r.top, w: r.width, h: r.height }, 3);
      const t = s.getBoundingClientRect(), u = 末.getBoundingClientRect();
      注.枠({ x: t.left, y: t.top, w: t.width, h: u.bottom - t.top }, 3);
      // ［番号］のある文の少し上（行の区切り）から撮る
      const lh = parseFloat(getComputedStyle(document.getElementById('sp-desc')).lineHeight) || 24;
      return { y: r.top, lh, 下: Math.max(u.bottom + 16, g.getBoundingClientRect().bottom + 8) };
    }, 番号);
    // 本文は、［番号］の行から数行上の行の頭で切る
    const 上y = await p.evaluate(({ y }) => {
      const 行 = [];
      const w = document.createTreeWalker(document.getElementById('sp-desc'), NodeFilter.SHOW_TEXT);
      let n; while ((n = w.nextNode())) {
        if (n.parentElement.closest('.gloss-tip')) continue;
        const rg = document.createRange(); rg.selectNodeContents(n);
        for (const r of rg.getClientRects()) if (r.height) 行.push(r.top);
      }
      const 上 = 行.filter(v => v < y - 90 && v > y - 130);
      return (上.length ? Math.min(...上) : y - 100) - 4;
    }, 上);
    await 撮る(p, 'pnl_source', (await 要素(p, '#sp-src-sec')).下 + 6, 上y);
    await p.close();
  }

  // ── スタイルのジャンル（名前の横に「（スタイル）」） ──
  if (要る('pnl_style')) {
    const p = await 開く(b, 'city_pop');
    await 広告を飛ばす(p);
    await 欄を開く(p, 'sp-tracks-sec');
    await p.evaluate(() => { document.getElementById('side-panel').scrollTop = 0; });
    await p.waitForTimeout(800);
    const 下 = await p.evaluate(() => {
      const rows = [...document.querySelectorAll('#sp-tracks *')].filter(e => e.offsetHeight > 10 && e.offsetHeight < 40 && /▶/.test(e.textContent));
      return rows[4].getBoundingClientRect().bottom + 5;
    });
    await 撮る(p, 'pnl_style', 下);
    await p.close();
  }

  await b.close();
})();
