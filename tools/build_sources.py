"""出典の欄のデータを作る（2026-12-24 初版。見本＝テクノ歌謡の第2版 build_src2.py を全ジャンル用にしたもの）。

使い方（genre-roots-repo の中で）：
  py -X utf8 tools/build_sources.py all            … 全ジャンルの sources/<id>.json を作り直す
  py -X utf8 tools/build_sources.py <id> [<id>…]   … 指定したジャンルだけ作り直す（新規登録・修正のあと）
  py -X utf8 tools/build_sources.py titles         … ウィキペディア以外の資料の「ページの題名」を取りに行き、tools/sources_titles.json に貯める
                                                   （取れたものは二度と取りに行かない。取れないページはサイト名で表示する）

材料：
  音楽性・特徴／成り立ち … factcheck-bot/out/fresh_<id>_r<N>_answer.txt（Genspark がファクトチェックで読んだ資料の URL）
  名手が使った楽器       … rep_track_tools/instruments/specs/<id>.recipe.json の各話の src（出どころ）
振り分け方：
  1. ウィキペディアは、記事の題名の語が本文のどの段落に出てくるかで振り分ける（見本と同じ）。
  2. それで決まらない資料・ウィキペディア以外の資料は、Genspark の答えの中でその URL の直前に書かれた文
     （何を確かめた資料か）に出てくる固有の語（人名・曲名・年など）が、どの段落に多く出てくるかで振り分ける。
  3. 4段落以上に当たる資料は「この項目全体」に回す。どの段落にも当たらない資料（用語の説明の確認だけに使ったもの）は載せない。
  4. ファンが書くウィキ・掲示板・SNS（fandom・reddit・facebook など）は出典に載せない。
"""
import io, json, os, re, sys, glob, html, concurrent.futures, urllib.request
from urllib.parse import unquote

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DESK = os.path.dirname(os.path.dirname(REPO))                      # …/Desktop
ANS = os.path.join(DESK, 'factcheck-bot', 'out')
SPECS = os.path.join(os.path.dirname(REPO), 'rep_track_tools', 'instruments', 'specs')
OUT = os.path.join(REPO, 'sources')
TITLES = os.path.join(REPO, 'tools', 'sources_titles.json')
MAP = os.path.join(REPO, 'genre_roots.html')

SKIP = ('fandom.com', 'reddit.com', 'facebook.com', 'quora.com', 'twitter.com', 'x.com', 'instagram.com',
        'tiktok.com', 'pinterest.', 'rateyourmusic.com', 'melodigging.com', 'tunebat.com', 'chosic.com',
        # 個人のブログは、出典として見せると信頼の材料にならないので載せない（2026-12-24 クローディアの判断）
        'blogspot.', 'blog.livedoor.jp', 'ameblo.jp', 'fc2.com', 'hatenablog.', 'hatena.ne.jp', 'seesaa.net', 'wordpress.com', 'jugem.jp', 'exblog.jp', 'goo.ne.jp', 'medium.com', 'tumblr.com',
        # 曲のテンポ（BPM）や踊り方を引くだけのサイトは、音楽の事実の出典としては弱いので載せない
        'songbpm.com', 'getsongbpm.com', 'getsongkey.com', 'music4dance.net', 'bpmdatabase', 'musicstax.com', 'songdata.io', 'tunefind.com')
SITE = {'britannica.com': 'ブリタニカ百科事典', 'discogs.com': 'Discogs', 'theguardian.com': 'ガーディアン紙', 'allmusic.com': 'AllMusic',
        'kotobank.jp': 'コトバンク', 'billboard.com': 'Billboard', 'www2.ntj.jac.go.jp': '文化デジタルライブラリー（日本芸術文化振興会）',
        'nytimes.com': 'ニューヨーク・タイムズ紙', 'pitchfork.com': 'Pitchfork', 'daily.redbullmusicacademy.com': 'Red Bull Music Academy Daily',
        'redbullmusicacademy.com': 'Red Bull Music Academy', 'note.com': 'note', 'npr.org': 'NPR', 'ra.co': 'Resident Advisor', 'youtube.com': 'YouTube',
        'vice.com': 'VICE', 'rollingstone.com': 'ローリング・ストーン誌', 'djmag.com': 'DJ Mag', 'bbc.com': 'BBC', 'bbc.co.uk': 'BBC',
        'ich.unesco.org': 'ユネスコ無形文化遺産', 'daily.bandcamp.com': 'Bandcamp Daily', 'metal-archives.com': 'Encyclopaedia Metallum',
        'loc.gov': 'アメリカ議会図書館', 'afropop.org': 'Afropop Worldwide', 'tshaonline.org': 'テキサス州歴史協会', 'researchgate.net': 'ResearchGate',
        'udiscovermusic.com': 'uDiscover Music', 'encyclopedia.com': 'Encyclopedia.com', 'loudersound.com': 'Louder', 'web.archive.org': 'インターネット・アーカイブ',
        'academia.edu': 'Academia.edu', 'jstor.org': 'JSTOR', 'latimes.com': 'ロサンゼルス・タイムズ紙', 'thefader.com': 'The FADER',
        'natalie.mu': '音楽ナタリー', 'cambridge.org': 'ケンブリッジ大学出版局', 'popmatters.com': 'PopMatters', 'masterclass.com': 'MasterClass'}
STOP = set('https http www wiki html with from that this have were their there which about after before into also more most other such than then them they been being over only when where while what your will would music musical genre style styles song songs album albums band bands record records first early late years year style article page index news'.split())


def dom(u):
    return re.sub(r'^https?://(www\.)?', '', u).split('/')[0].lower()


def nodes():
    src = io.open(MAP, encoding='utf-8').read()
    t = 'const NODES = ['
    s = src.index(t) + len(t)
    e = src.find('\nconst ', s)
    seg = src[s:e]
    seg = seg[:seg.rindex('];') + 1]
    # 地図の NODES は JS のオブジェクト。node に読ませて JSON にする
    import subprocess, tempfile
    js = 'const N=[' + seg + ';process.stdout.write(JSON.stringify(N.map(n=>({id:n.id,label:n.label,desc:n.desc||"",roots_story:n.roots_story||"",stories:(n.instruments||[]).flatMap(g=>(g.stories||[]).map(s=>s.name))}))))'
    with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False, encoding='utf-8') as f:
        f.write(js); p = f.name
    try:
        r = subprocess.run(['node', p], capture_output=True, encoding='utf-8')
    finally:
        os.remove(p)
    if r.returncode: raise SystemExit('地図のジャンルを読めませんでした：' + r.stderr[:300])
    return {n['id']: n for n in json.loads(r.stdout)}


def answers(gid):
    fs = [f for f in glob.glob(os.path.join(ANS, 'fresh_%s_r*_answer.txt' % gid))
          if re.fullmatch(r'fresh_%s_r\d+_answer\.txt' % re.escape(gid), os.path.basename(f))]
    return [io.open(f, encoding='utf-8', errors='replace').read() for f in sorted(fs)]


URL_RE = re.compile(r'https?://[^\s）」\]"<>、。，]+')


def clean_url(u):
    u = u.rstrip('.,;:')
    while u.endswith(')') and u.count(')') > u.count('('): u = u[:-1]
    return u.rstrip('.,;:')


def urls_with_context(texts):
    """答えの中の URL と、その直前に書かれた文（その資料で何を確かめたか）"""
    out = {}
    for t in texts:
        # Genspark の答えの前にある「頼んだ文（記事の本文そのもの）」は、資料の説明ではないので除く
        for m in URL_RE.finditer(t):
            u = clean_url(m.group(0))
            ctx = t[max(0, m.start() - 350):m.start()]
            ctx = URL_RE.sub(' ', ctx)
            out.setdefault(u, []).append(ctx)
    return out


def tokens(s):
    s = html.unescape(s)
    t = set()
    for w in re.findall(r"[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9'’.\-]{3,}", s):
        w = w.strip('.-').lower()
        if len(w) >= 4 and w not in STOP: t.add(w)
    t |= set(re.findall(r'[ァ-ヴー・]{3,}', s)) - {'ジャンル', 'ミュージック', 'アーティスト', 'グループ', 'バンド', 'アルバム', 'シングル', 'リズム', 'メロディー', 'サウンド', 'スタイル'}
    t |= set(re.findall(r'(?<!\d)(1[6-9]\d\d|20[0-2]\d)(?!\d)', s))
    t |= set(re.findall(r'[一-龥々]{3,}', s))
    return t


def wiki_keys(u):
    """ウィキペディアの記事なら（表示名, 本文で探す語）。探す語は記事の題名そのものと、人名の名字など
    （「Cold wave」の「wave」のような普通の単語で当てると、関係のない段落に入るため・2026-12-24）"""
    m = re.match(r'https?://(ja|en)\.(?:m\.)?wikipedia\.org/wiki/(.+)', u)
    if not m: return None
    t = unquote(m.group(2)).split('#')[0].replace('_', ' ')
    k = re.sub(r'\s*\(.*\)?$', '', t).strip()
    keys = [k]
    w = k.split()
    if 2 <= len(w) <= 3 and all(x[:1].isupper() for x in w) and len(w[-1]) >= 4 and w[-1].lower() not in STOP:
        keys.append(w[-1])                                   # Tony Iommi → Iommi、Black Sabbath → Sabbath
    if m.group(1) == 'ja':
        keys += [x for x in re.split(r'[・ ]', k) if len(x) >= 3]
    return ('ウィキペディア（%s）「%s」' % ('日本語' if m.group(1) == 'ja' else '英語', t), keys)


def has(p, k):
    """段落 p に語 k があるか。英字の語は単語の切れ目で探す（「Rock」が「Rockabilly」に当たらないように）"""
    if re.fullmatch(r"[\x00-\x7fÀ-ÿ'’.\- ]+", k):
        return re.search(r'(?<![A-Za-z])' + re.escape(k.lower()) + r'(?![A-Za-z])', p) is not None
    return k.lower() in p


def label(u, titles):
    w = wiki_keys(u)
    if w: return w[0]
    d = dom(u); site = SITE.get(d) or next((v for k, v in SITE.items() if d.endswith('.' + k)), None)
    t = (titles.get(u) or '').strip()
    if t:
        return ('%s「%s」' % (site, t)) if site and site.lower() not in t.lower() else t
    return '%s の記事（%s）' % (site, d) if site else '%s のページ' % d


def paragraphs(text):
    return [re.sub(r'<[^>]+>', '', x) for x in str(text).split('\n\n')]


def assign(u, titles, P):
    """この資料が当たる段落の番号（0から）。ウィキペディアは記事の題名、それ以外はページの題名で探す"""
    low = [p.lower() for p in P]
    w = wiki_keys(u)
    if w:
        return [n for n, p in enumerate(low) if any(has(p, k) for k in w[1])]
    t = titles.get(u) or ''
    if not t: return []                                     # 題名の取れないページは、どこの資料か分からないので載せない
    tk = [k for k in tokens(t) if k.lower() not in STOP]
    df = {k: sum(1 for p in low if has(p, k)) for k in tk}
    rare = [k for k in tk if 1 <= df[k] <= 2]               # その資料ならではの語（人名・曲名など）が当たった段落だけ
    if not rare: return []
    return sorted({n for n, p in enumerate(low) if any(has(p, k) for k in rare)})


def stories_src(gid, names):
    p = os.path.join(SPECS, gid + '.recipe.json')
    if not os.path.exists(p): return {}
    rec = json.load(io.open(p, encoding='utf-8'))
    st = {}
    def walk(o):
        if isinstance(o, dict):
            if 'story' in o and o.get('name') in names:
                s = o.get('src') or ''
                if isinstance(s, list): s = '／'.join(map(str, s))
                items = []
                for x in re.split(r'／|\n', s):
                    x = x.strip()
                    m = re.match(r'(https?://\S+?)(（(.+)）)?$', x)
                    if m: items.append([m.group(1), m.group(3) or dom(m.group(1))])
                    elif x: items.append(['', x])
                if items: st[o['name']] = [o.get('who', ''), items]
            for v in o.values(): walk(v)
        elif isinstance(o, list):
            for v in o: walk(v)
    walk(rec)
    return st


def build(gid, n, titles):
    U = {u: c for u, c in urls_with_context(answers(gid)).items() if not any(s in dom(u) for s in SKIP)}
    out = {}
    for sec, text in (('d', n['desc']), ('r', n['roots_story'])):
        P = paragraphs(text)
        paras, whole = {}, []
        for u, c in U.items():
            hit = assign(u, titles, P)
            if not hit: continue
            item = [u, label(u, titles)]
            if len(hit) > 3: whole.append(item); continue
            for k in hit: paras.setdefault(k, []).append(item)
        key = lambda x: 'wikipedia.org' in x[0]
        out[sec] = {'all': sorted(whole, key=key), 'p': [[k, P[k][:24], sorted(v, key=key)] for k, v in sorted(paras.items())]}
    out['s'] = stories_src(gid, set(n['stories']))
    return out


def used_nonwiki(N):
    s = set()
    for gid in N:
        for u in urls_with_context(answers(gid)):
            if 'wikipedia.org' not in u and not any(x in dom(u) for x in SKIP): s.add(u)
    return s


BAD_TITLE = re.compile(r'just a moment|attention required|access denied|forbidden|not found|404|403|error|captcha|cloudflare|robot|ページが見つかりません|お探しのページ', re.I)


def fetch_title(u):
    try:
        req = urllib.request.Request(u, headers={'User-Agent': 'genre-roots-source-title/1.0 (+https://genre-roots.com)'})
        with urllib.request.urlopen(req, timeout=12) as r:
            if 'html' not in (r.headers.get('Content-Type') or ''): return u, ''
            b = r.read(200000)
        cs = re.search(rb'charset=["\']?([\w-]+)', b[:3000])
        t = b.decode((cs.group(1).decode() if cs else 'utf-8'), errors='replace')
        m = re.search(r'<title[^>]*>(.*?)</title>', t, re.S | re.I)
        tt = re.sub(r'\s+', ' ', html.unescape(m.group(1))).strip() if m else ''
        if not tt or BAD_TITLE.search(tt) or len(tt) > 160: return u, ''
        return u, tt
    except Exception:
        return u, ''


def main():
    a = sys.argv[1:]
    if not a: raise SystemExit(__doc__)
    titles = json.load(io.open(TITLES, encoding='utf-8')) if os.path.exists(TITLES) else {}
    N = nodes()
    if a == ['titles']:
        todo = sorted(u for u in used_nonwiki(N) if u not in titles)
        print('題名を取りに行く資料：%d件（取れたものは貯めて、次からは取りに行かない）' % len(todo))
        done = 0
        with concurrent.futures.ThreadPoolExecutor(16) as ex:
            for u, t in ex.map(fetch_title, todo):
                titles[u] = t; done += 1
                if done % 200 == 0:
                    json.dump(titles, io.open(TITLES, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
                    print('  %d件目まで（題名が取れたのは %d件）' % (done, sum(1 for v in titles.values() if v)))
        json.dump(titles, io.open(TITLES, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
        print('終わり：題名が取れた %d件／取れなかった %d件（取れない資料はサイト名で表示）' % (sum(1 for v in titles.values() if v), sum(1 for v in titles.values() if not v)))
        return
    ids = list(N) if a == ['all'] else a
    if a != ['all']:
        # 新規登録・修正のときは、そのジャンルの資料でまだ題名を取っていないものを、先に取りに行く
        todo = sorted(u for g in ids if g in N for u in urls_with_context(answers(g))
                      if 'wikipedia.org' not in u and not any(x in dom(u) for x in SKIP) and u not in titles)
        if todo:
            with concurrent.futures.ThreadPoolExecutor(16) as ex:
                for u, t in ex.map(fetch_title, todo): titles[u] = t
            json.dump(titles, io.open(TITLES, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
            print('資料の題名を %d件取りに行きました（取れたのは %d件）' % (len(todo), sum(1 for u in todo if titles[u])))
    os.makedirs(OUT, exist_ok=True)
    made = empty = 0
    for gid in ids:
        if gid not in N: print('地図に無いジャンル：', gid); continue
        d = build(gid, N[gid], titles)
        has = any(d[k]['all'] or d[k]['p'] for k in ('d', 'r')) or d['s']
        p = os.path.join(OUT, gid + '.json')
        if not has:
            if os.path.exists(p): os.remove(p)
            empty += 1; continue
        io.open(p, 'w', encoding='utf-8').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
        made += 1
    print('出典のデータを作りました：%d ジャンル（資料が1つも当たらなかったジャンル %d）→ %s' % (made, empty, OUT))


if __name__ == '__main__':
    main()
