# -*- coding: utf-8 -*-
"""panel_figs_all.js が _out_panel/ に撮った説明パネルの図を、横幅320pxの JPG にして docs/img を差し替える
（2026-11-03 新設）。320px は manual.html の .fig-panel の最大幅と同じ。
書き出したら _out_panel/ の PNG は消す（古い PNG が残って、次に別の図を上書きする事故を避けるため）。"""
from PIL import Image
from pathlib import Path

ここ = Path(__file__).resolve().parent
出た = ここ / '_out_panel'
置き場 = ここ.parent.parent / 'docs' / 'img'
# 【2026-12-29】検査（検査.js・画像の検査.py）で不合格の図は書き出さない
import json, subprocess, sys
subprocess.run([sys.executable, str(ここ / '画像の検査.py'), str(出た)])
検査 = json.loads((出た / '検査結果.json').read_text(encoding='utf-8'))
不合格 = 0
for f in sorted(出た.glob('*.png')):
    問題 = 検査.get(f.name, {}).get('問題', ['検査の記録が無い'])
    if 問題:
        print('  ★ %s … 検査で不合格なので書き出しません：%s' % (f.name, ' ／ '.join(問題))); 不合格 += 1
        continue
    im = Image.open(f).convert('RGB')
    im = im.resize((320, round(im.height * 320 / im.width)), Image.LANCZOS)
    im.save(置き場 / (f.stem + '.jpg'), quality=88)
    print('  %-18s → %s.jpg  %d×%d' % (f.name, f.stem, im.width, im.height))
    f.unlink()
    (出た / (f.stem + '.check.json')).unlink(missing_ok=True)
sys.exit(1 if 不合格 else 0)
