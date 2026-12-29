const 設定 = require('./設定');
const { 広告を飛ばす } = require('./広告');
// 図4を作り直す。拡大せず、放射状に並んだ状態のまま
// 「いちばん太い道」を1本だけ選び、その1本に沿って説明を並べる。
//
// 【2026-09-05 に2度目の作り直し】
// 1度目の直し（実際にクリックして本物のパネルを開く）は良かったが、
// 「影響が強い」「音符の向き」「ト音記号・強弱記号」の3つの矢印を、
// それぞれ別々の道の途中（何もラベルの無い、線が密集した場所）に
// 適当に置いていたため、どの矢印がどの道を指しているのか分からず
// 「めちゃくちゃ」になっていた、とチョロさんに指摘された。
// 今回は、名前がラベルとして見えている「いちばん太い道」1本だけを選び、
// その道の3か所（ジャズ側の起点付近／中間／相手ジャンルの玉）を
// 順になぞる形にした。同じ1本の道を指しているとひと目で分かるように、
// 矢印はすべてこの道の上（またはすぐそば）に置く。
const { chromium } = require('playwright');
const path = require('path');
const URL = 設定.地図;
const 出力 = 設定.出力先;

const CSS = [
  '#annot{position:fixed;inset:0;z-index:99999;pointer-events:none;',
  '  font-family:"Zen Kaku Gothic New","Yu Gothic",sans-serif;}',
  '#annot .tag{position:absolute;background:#ffcc33;color:#1a1206;font-weight:800;',
  '  font-size:15px;line-height:1.5;padding:6px 12px;border-radius:9px;',
  '  box-shadow:0 3px 14px rgba(0,0,0,.75);white-space:pre;max-width:270px;}',
  '#annot .tag.b{background:#2f6fd0;color:#fff;}',
  '#annot svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;}',
].join('\n');

async function 注釈(p, items) {
  await p.evaluate(function (arg) {
    var old = document.getElementById('annot'); if (old) old.remove();
    var st = document.getElementById('annot-css');
    if (!st) { st = document.createElement('style'); st.id = 'annot-css'; document.head.appendChild(st); }
    st.textContent = arg.css;
    var L = document.createElement('div'); L.id = 'annot';
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    var defs = document.createElementNS(NS, 'defs');
    defs.innerHTML = '<marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#ffcc33"/></marker>';
    svg.appendChild(defs); L.appendChild(svg);
    arg.items.forEach(function (it) {
      if (!it) return;
      if (it.type === 'tag') {
        var t = document.createElement('div'); t.className = 'tag' + (it.blue ? ' b' : '');
        t.textContent = it.text; if (it.w) t.style.width = it.w + 'px'; t.style.left = it.x + 'px'; t.style.top = it.y + 'px';
        L.appendChild(t);
      } else if (it.type === 'arrow') {
        var ln = document.createElementNS(NS, 'path');
        ln.setAttribute('d', 'M' + it.pts[0] + ',' + it.pts[1] + ' L' + it.pts[2] + ',' + it.pts[3]);
        ln.setAttribute('fill', 'none'); ln.setAttribute('stroke', '#ffcc33');
        ln.setAttribute('stroke-width', '5'); ln.setAttribute('stroke-linecap', 'round');
        ln.setAttribute('marker-end', 'url(#ah)'); svg.appendChild(ln);
      } else if (it.type === 'line') {
        // 「これが1本の同じ道です」を示す、細い目印の線（矢印なし）
        var ln2 = document.createElementNS(NS, 'path');
        ln2.setAttribute('d', 'M' + it.pts[0] + ',' + it.pts[1] + ' L' + it.pts[2] + ',' + it.pts[3]);
        ln2.setAttribute('fill', 'none'); ln2.setAttribute('stroke', '#ffcc33');
        ln2.setAttribute('stroke-width', '2'); ln2.setAttribute('stroke-dasharray', '2 6');
        ln2.setAttribute('stroke-linecap', 'round'); ln2.setAttribute('opacity', '0.85');
        svg.appendChild(ln2);
      }
    });
    document.body.appendChild(L);
  }, { css: CSS, items: items });
  await p.waitForTimeout(300);
}

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 });
  await p.route('**://*.doubleclick.net/**', r => r.abort());
  await p.route('**://*.googlesyndication.com/**', r => r.abort());
  await p.route('**://*.googleadservices.com/**', r => r.abort());
  await p.route('**://*.google.com/pagead/**', r => r.abort());
  await p.route('**://*.youtube.com/api/stats/ads**', r => r.abort());
  await p.route('**://*.youtube.com/pagead/**', r => r.abort());
  await p.route('**://*.youtube.com/ptracking**', r => r.abort());
  await p.goto(URL, { waitUntil: 'load', timeout: 120000 });
  await p.waitForTimeout(6000);
  await p.evaluate(function () {
    var n = Array.prototype.slice.call(document.querySelectorAll('.node'))
      .filter(function (e) { return (e.__data__ || {}).id === 'jazz'; })[0];
    n.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await p.waitForTimeout(12000);
  await 広告を飛ばす(p);

  // 【2026-12-29】指す先は、道の上に実際に描かれている「強弱記号」「音符」の位置を測って決める。
  // 前は道の割合（起点・中間）で決めていて、丸の上や、何も無い所を指すことがあった。
  // 測っている間に音符が動かないよう、先に動きを止める。
  await p.evaluate(function () {
    document.getAnimations().forEach(function (a) { a.pause(); });
    document.querySelectorAll('svg').forEach(function (s) { if (s.pauseAnimations) s.pauseAnimations(); });
  });
  const 測 = await p.evaluate(function () {
    function 中(e) { var r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; }
    var 玉 = Array.prototype.slice.call(document.querySelectorAll('.node')).map(function (e) {
      var c = e.querySelector('circle'); var o = 中(c); o.id = (e.__data__ || {}).id; return o;
    });
    var jazz = 玉.filter(function (o) { return o.id === 'jazz'; })[0];
    // 丸に重ならず、地図の見える範囲（左の札を置く列とパネルの裏を除く）にある字だけを候補にする
    var 字 = Array.prototype.slice.call(document.querySelectorAll('svg text')).filter(function (t) { return !t.closest('.node'); })
      .map(function (t) { var o = 中(t); o.t = t.textContent.trim(); return o; })
      .filter(function (o) {
        return o.x > 495 && o.x < 1040 && o.y > 110 && o.y < 860
          && 玉.every(function (n) { return Math.hypot(n.x - o.x, n.y - o.y) > n.r + 12; });
      });
    // 近くに他の道の字が少ない（まわりが混んでいない）ものほど、指し先が分かりやすい
    function 混み(o) { return 字.filter(function (q) { return Math.hypot(q.x - o.x, q.y - o.y) < 30; }).length; }
    function 選ぶ(名, 条件, 点) {
      var c = 字.filter(条件).sort(function (a, b) { return 点(a) - 点(b); })[0];
      return c ? { x: c.x, y: c.y, 字: c.t, 名: 名 } : null;
    }
    var 左 = function (o) { return o.x < jazz.x - 40; };
    var 強 = 選ぶ('記号', function (o) { return 左(o) && /^(ff|f|mf)$/.test(o.t); },
      function (o) { return 混み(o) * 40 + Math.abs(o.y - (jazz.y - 70)); });
    // 音符は道の上を流れている（絵はキャンバスに描かれていて部品が無い）ので、道の上の点を指す。
    // 丸に重ならず、ほかの道からなるべく離れた点（どの道を指すか分かる点）を選ぶ。
    var 道 = Array.prototype.slice.call(document.querySelectorAll('#graph line.link.focus-highlight')).map(function (l, i) {
      var d = l.__data__ || {}, sc = d.score || {};
      function 端(n) { return 玉.filter(function (o) { return o.id === (n || {}).id; })[0]; }
      return { i: i, a: 端(d.source), b: 端(d.target), lv: (sc.r || 0) + (sc.h || 0) + (sc.i || 0) + (sc.v || 0) + (sc.c || 0) };
    }).filter(function (r) { return r.a && r.b; });
    function 線まで(pt, r) {
      var dx = r.b.x - r.a.x, dy = r.b.y - r.a.y;
      var t = Math.max(0, Math.min(1, ((pt.x - r.a.x) * dx + (pt.y - r.a.y) * dy) / (dx * dx + dy * dy)));
      return Math.hypot(pt.x - r.a.x - dx * t, pt.y - r.a.y - dy * t);
    }
    function 道の点(条件, 範囲, 狙いy) {
      var best = null;
      道.filter(条件).forEach(function (r) {
        for (var t = 0.15; t <= 0.85; t += 0.02) {
          var q = { x: r.a.x + (r.b.x - r.a.x) * t, y: r.a.y + (r.b.y - r.a.y) * t };
          if (!範囲(q) || !玉.every(function (n) { return Math.hypot(n.x - q.x, n.y - q.y) > n.r + 14; })) continue;
          var 離れ = Math.min.apply(null, 道.filter(function (o) { return o.i !== r.i; }).map(function (o) { return 線まで(q, o); }));
          var 点 = Math.min(離れ, 22) * 6 - Math.abs(q.y - 狙いy) * 0.4;
          if (!best || 点 > best.点) best = { x: q.x, y: q.y, 点: 点, 離れ: 離れ, lv: r.lv, 相手: r.a.id === 'jazz' ? r.b.id : r.a.id };
        }
      });
      return best;
    }
    var 左下 = function (q) { return q.x > 500 && q.x < jazz.x - 30 && q.y > jazz.y + 40 && q.y < 800; };
    var 音 = 道の点(function (r) { return r.lv >= 2; }, 左下, jazz.y + 110);
    var 太 = 道の点(function (r) { return r.lv >= 4; }, function (q) { return 左下(q) && (!音 || q.y > 音.y + 90); }, jazz.y + 260);
    var 細 = 道の点(function (r) { return r.lv <= 2; }, function (q) { return q.x > jazz.x + 50 && q.x < 1040 && q.y > jazz.y + 60; }, jazz.y + 190);
    return { jazz: jazz, 強: 強, 音: 音, 太: 太, 細: 細, 字数: 字.length };
  });
  console.log('指す先:', JSON.stringify(測));
  if (!測.強 || !測.音 || !測.太 || !測.細) throw new Error('指す先の字が見つからない');

  const it = [{ type: 'tag', text: 'ジャンルをつなぐ線は「五線譜の道」', x: 420, y: 52, blue: true }];
  // 左の列に、指す先の高い順に並べる（矢印が交差しないように）
  const 左の札 = [
    [測.強, '強弱記号（pp〜ff）は\n5段階の影響の強さ\n（ト音記号は「五線譜」の意味）'],
    [測.音, '道の上を流れる音符の\n向き＝影響の向き\n（ルーツ→生まれたジャンル）'],
    [測.太, '線の本数が多いほど\n影響が強い（2〜5本）'],
  ].sort((a, b) => a[0].y - b[0].y);
  // 札は指す先とほぼ同じ高さに置く（矢印が短く、どれを指すか分かるように）。重ならないよう130px以上離す
  let 前 = 220;
  左の札.forEach(([的, 文]) => {
    const y = Math.min(790, Math.max(前 + 130, 的.y - 40));
    前 = y;
    it.push({ type: 'tag', text: 文, x: 120, y, w: 250 });
    it.push({ type: 'arrow', pts: [120 + 253, y + 40, 的.x - 9, 的.y] });
  });
  const 細x = 850, 細y = 800;
  it.push({ type: 'tag', text: '影響が弱い道は\n線が少なく、道が細い', x: 細x, y: 細y });
  it.push({ type: 'arrow', pts: [細x + 60, 細y - 4, 測.細.x + 3, 測.細.y + 8] });

  await 注釈(p, it);
  await p.screenshot({ path: path.join(出力, 'fig04_gosenfu.png') });
  console.log('→ fig04_gosenfu.png');
  await b.close();
})();
