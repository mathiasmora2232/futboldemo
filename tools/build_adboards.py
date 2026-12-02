#!/usr/bin/env python3
"""Genera src/data/adboards.json: carpeta del datapack -> lista de vallas publicitarias (webp)."""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.path.join(ROOT, 'datapack all competitions logos', 'adboards')
out = {}
for d in sorted(os.listdir(BASE)):
    p = os.path.join(BASE, d)
    if os.path.isdir(p):
        files = sorted(f for f in os.listdir(p) if f.lower().endswith('.webp'))
        if files:
            out[d] = files
json.dump(out, open(os.path.join(ROOT, 'src/data/adboards.json'), 'w', encoding='utf-8'), ensure_ascii=False)
print(f'{len(out)} carpetas, {sum(len(v) for v in out.values())} vallas')
