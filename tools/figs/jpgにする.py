# -*- coding: utf-8 -*-
"""_out/ に撮れた PNG を、docs/img/ の JPG に書き出す。

【大きさの決め方】いま docs/img にある同じ名前の JPG の横幅に合わせる。
表を持って管理すると、必ずどこかで食い違う。すでにある図の横幅を
そのまま使えば、図ごとの大きさが勝手に変わることがない。

【同じ名前の JPG が無い場合】新しい図なので、横幅の決めようがない。
そのまま書き出さずに知らせる（気づかないまま変な大きさで入るより良い）。
"""
import io, os, sys
from PIL import Image

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

ここ = os.path.dirname(os.path.abspath(__file__))
出た = os.path.join(ここ, '_out')
図の置き場 = os.path.abspath(os.path.join(ここ, '..', '..', 'docs', 'img'))
品質 = 88

if not os.path.isdir(出た):
    print('_out/ がありません。先に撮影を流してください。')
    sys.exit(1)

# 【2026-12-29】検査（検査.js・画像の検査.py）で不合格の図は書き出さない（動画が映っていない図などを載せないため）
import json, subprocess
subprocess.run([sys.executable, os.path.join(ここ, '画像の検査.py')])
検査 = json.load(open(os.path.join(出た, '検査結果.json'), encoding='utf-8'))
不合格 = []

書いた = 見送り = 0
for 名 in sorted(os.listdir(出た)):
    if not 名.lower().endswith('.png'):
        continue
    # 「_raw」で終わるものは、注釈を入れる前の下書き。図そのものではないので飛ばす。
    if 名.lower().endswith('_raw.png'):
        continue
    if 検査.get(名, {}).get('問題', ['検査の記録が無い']):
        print('  ★ %s … 検査で不合格なので書き出しません：%s' % (名, ' ／ '.join(検査.get(名, {}).get('問題', ['検査の記録が無い']))))
        不合格.append(名); 見送り += 1
        continue
    元 = os.path.join(出た, 名)
    先 = os.path.join(図の置き場, 名[:-4] + '.jpg')
    im = Image.open(元).convert('RGB')
    # 【2026-12-29】新しい名前の図は、同じ種類の図の横幅に合わせる（名前の頭で決める）
    新しい図の幅 = [('pcmic', 1600), ('spmic', 780), ('pc_', 1600), ('sp', 640), ('fig', 1600)]
    if os.path.exists(先):
        幅 = Image.open(先).size[0]
    elif any(名.startswith(k) for k, _ in 新しい図の幅):
        幅 = next(w for k, w in 新しい図の幅 if 名.startswith(k))
        print('  （新しい図 %s は、同じ種類の図に合わせて横幅 %dpx にします）' % (名, 幅))
    else:
        print('  ★ %s … 同じ名前の図が docs/img にありません。'
              '横幅が決められないので書き出しません' % 名)
        見送り += 1
        continue
    if im.size[0] != 幅:
        im = im.resize((幅, round(im.size[1] * 幅 / im.size[0])), Image.LANCZOS)
    im.save(先, quality=品質, optimize=True)
    print('  %-26s → %s  %d×%d  %dKB'
          % (名, os.path.basename(先), im.size[0], im.size[1],
             os.path.getsize(先) // 1024))
    書いた += 1

print('\n書き出した %d枚 ／ 見送り %d枚（うち検査で不合格 %d枚）' % (書いた, 見送り, len(不合格)))
sys.exit(1 if 不合格 else 0)
if 見送り:
    sys.exit(1)
