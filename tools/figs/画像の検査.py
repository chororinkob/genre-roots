# -*- coding: utf-8 -*-
"""【2026-12-29】撮った図（_out/*.png）を、画像そのものでも確かめる。検査.js が撮る直前に書いた <名前>.check.json と合わせて判定する。

確かめること：
  1. 検査.js の記録があるか（無ければ「検査なしで撮られた」＝不合格）。記録に問題が書いてあれば不合格
  2. 動画の枠の部分：真っ黒・真っ白・ほぼ1色（読み込まれていない）でないか
  3. 図全体：ほぼ1色（真っ白の画面などを撮ってしまった）でないか
結果は _out/検査結果.json と、全部の図を並べた _out/検査結果.html（目で見る用）に書く。
jpgにする.py は、ここで不合格になった図を docs/img に書き出さない。
使い方: py tools/figs/画像の検査.py   … 1枚でも不合格があれば終了コード1"""
import html, io, json, os, sys
from PIL import Image, ImageStat

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
ここ = os.path.dirname(os.path.abspath(__file__))
出た = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ここ, '_out')   # テストのときは置き場を渡せる


def 一色の割合(im):
    """いちばん多い色（16段階に丸めた色）が、画素の何割を占めるか"""
    small = im.convert('RGB').resize((min(200, im.size[0]), min(200, im.size[1])))
    q = small.quantize(colors=16)
    counts = sorted(q.getcolors() or [(1, 0)], reverse=True)
    return counts[0][0] / sum(c for c, _ in counts)


def 調べる(名):
    png = os.path.join(出た, 名)
    cj = png[:-4] + '.check.json'
    問題 = []
    if not os.path.exists(cj):
        return ['検査なしで撮られた（検査.js を通っていない）'], {}
    c = json.load(open(cj, encoding='utf-8'))
    問題 += c.get('問題', [])
    im = Image.open(png).convert('RGB')
    if 一色の割合(im) > 0.97:
        問題.append('図全体がほぼ1色（何も写っていない）')
    r = c.get('倍率') or 1
    for e in c.get('動画の枠', []):
        box = (max(0, int(e['x'] * r)), max(0, int(e['y'] * r)), min(im.size[0], int((e['x'] + e['w']) * r)), min(im.size[1], int((e['y'] + e['h']) * r)))
        if box[2] - box[0] < 20 or box[3] - box[1] < 20:
            continue
        part = im.crop(box)
        st = ImageStat.Stat(part.convert('L'))
        mean, sd = st.mean[0], st.stddev[0]
        if sd < 12 or 一色の割合(part) > 0.85:
            問題.append('動画の枠がほぼ1色（明るさ %.0f・ばらつき %.0f）＝映っていない' % (mean, sd))
    return 問題, c


def main():
    if not os.path.isdir(出た):
        print('_out/ がありません'); return 1
    結果 = {}
    for 名 in sorted(os.listdir(出た)):
        if not 名.lower().endswith('.png') or 名.lower().endswith('_raw.png'):
            continue
        問題, c = 調べる(名)
        結果[名] = {'問題': 問題, '動画': len(c.get('動画の枠', []))}
        print('  %-28s %s' % (名, '★不合格：' + ' ／ '.join(問題) if 問題 else '合格' + ('（動画 %d 本）' % 結果[名]['動画'] if 結果[名]['動画'] else '')))
    json.dump(結果, open(os.path.join(出た, '検査結果.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    rows = ''.join('<div class="c %s"><h3>%s　%s</h3><p>%s</p><img src="%s"></div>' % (
        'ng' if v['問題'] else 'ok', html.escape(k), '★不合格' if v['問題'] else '合格',
        html.escape(' ／ '.join(v['問題'])) or ('動画 %d 本を確認' % v['動画'] if v['動画'] else ''), html.escape(k)) for k, v in 結果.items())
    ng = sum(1 for v in 結果.values() if v['問題'])
    open(os.path.join(出た, '検査結果.html'), 'w', encoding='utf-8').write(
        '<!DOCTYPE html><meta charset="utf-8"><title>ヘルプの図の検査</title><style>body{font-family:sans-serif;background:#f4f4f4}'
        '.c{background:#fff;margin:12px;padding:10px;border-left:6px solid #3a3}.ng{border-color:#d33}img{max-width:900px;border:1px solid #ccc}</style>'
        '<h1>ヘルプの図の検査：%d 枚中 合格 %d 枚・不合格 %d 枚</h1>%s' % (len(結果), len(結果) - ng, ng, rows))
    print('\n%d 枚中 合格 %d 枚・不合格 %d 枚' % (len(結果), len(結果) - ng, ng))
    return 1 if ng else 0


if __name__ == '__main__':
    sys.exit(main())
