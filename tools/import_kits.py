#!/usr/bin/env python3
"""
Camisetas y colores de los equipos.

1) Camisetas (PNG estilo FM: <club>_1.png local, _2 visitante, _3 alternativa) de una carpeta:
     python3 tools/import_kits.py "RUTA/Ecuador - Liga Pro A" [más carpetas…]
   Se copian a assets/kits/<idEquipo>/{home,away,third}.png y se sacan sus colores principales.
2) Siempre: colores de cada equipo a partir de su escudo del datapack (para el campo 2D).

Resultado: src/data/kits.json  { idEquipo: { kits: {home: url, …}, colors: {home: [c1, c2], …}, crest: [c1, c2] } }
"""
import json, os, re, shutil, sys
from collections import Counter
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import import_players as IP  # noqa: E402

ROOT = IP.ROOT
LOGOS = os.path.join(ROOT, 'datapack all competitions logos', 'club_logos')
OUT_DIR = os.path.join(ROOT, 'assets', 'kits')
OUT = os.path.join(ROOT, 'src', 'data', 'kits.json')
SLOT = {'1': 'home', '2': 'away', '3': 'third'}
# colores de camiseta conocidos (local, visitante) para equipos sin PNG: el escudo no siempre coincide con la camiseta
KNOWN = {
    'Real Madrid': (['#f5f5f5', '#c9a227'], ['#1c2a5c', '#f5f5f5']), 'FC Barcelona': (['#a50044', '#004d98'], ['#f0c419', '#a50044']),
    'Atlético Madrid': (['#cb3524', '#f5f5f5'], ['#1b2b5b', '#cb3524']), 'Manchester City': (['#6cabdd', '#f5f5f5'], ['#1c2c5b', '#6cabdd']),
    'Liverpool': (['#c8102e', '#f5f5f5'], ['#f5f5f5', '#c8102e']), 'Arsenal': (['#ef0107', '#f5f5f5'], ['#063672', '#f0c419']),
    'Chelsea': (['#034694', '#f5f5f5'], ['#f5f5f5', '#034694']), 'Manchester United': (['#da291c', '#111111'], ['#f5f5f5', '#da291c']),
    'Tottenham': (['#f5f5f5', '#132257'], ['#132257', '#f5f5f5']), 'Newcastle United': (['#f5f5f5', '#111111'], ['#2b3a6b', '#f5f5f5']),
    'Juventus': (['#f5f5f5', '#111111'], ['#111111', '#f5f5f5']), 'AC Milan': (['#c8102e', '#111111'], ['#f5f5f5', '#c8102e']),
    'Inter': (['#0068a8', '#111111'], ['#f5f5f5', '#0068a8']), 'Napoli': (['#12a0d7', '#f5f5f5'], ['#f5f5f5', '#12a0d7']),
    'Roma': (['#8e1f2f', '#f0bc42'], ['#f5f5f5', '#8e1f2f']), 'Lazio': (['#87d8f7', '#f5f5f5'], ['#111111', '#87d8f7']),
    'Bayern Munich': (['#dc052d', '#f5f5f5'], ['#f5f5f5', '#dc052d']), 'Borussia Dortmund': (['#fde100', '#111111'], ['#111111', '#fde100']),
    'PSG': (['#004170', '#da291c'], ['#f5f5f5', '#004170']), 'Marseille': (['#f5f5f5', '#2faee0'], ['#2faee0', '#f5f5f5']),
    'Benfica': (['#e30613', '#f5f5f5'], ['#111111', '#e30613']), 'FC Porto': (['#0050a0', '#f5f5f5'], ['#f5a623', '#0050a0']),
    'Sporting CP': (['#008057', '#f5f5f5'], ['#111111', '#008057']), 'Ajax': (['#f5f5f5', '#d2122e'], ['#111111', '#d2122e']),
    'Boca Juniors': (['#103f79', '#f3b229'], ['#f3b229', '#103f79']), 'River Plate': (['#f5f5f5', '#e30613'], ['#111111', '#e30613']),
    'Flamengo': (['#c3281e', '#111111'], ['#f5f5f5', '#c3281e']), 'Palmeiras': (['#006437', '#f5f5f5'], ['#f5f5f5', '#006437']),
    'Corinthians': (['#f5f5f5', '#111111'], ['#111111', '#f5f5f5']), 'Atlético Nacional': (['#0a7a3e', '#f5f5f5'], ['#f5f5f5', '#0a7a3e']),
    'Millonarios': (['#0b3f91', '#f5f5f5'], ['#f5f5f5', '#0b3f91']), 'América de Cali': (['#d21f26', '#f5f5f5'], ['#f5f5f5', '#d21f26']),
    'Club América': (['#fcd116', '#0b2a5b'], ['#0b2a5b', '#fcd116']), 'Chivas': (['#d2232a', '#f5f5f5'], ['#0b2a5b', '#d2232a']),
    'Colo-Colo': (['#f5f5f5', '#111111'], ['#111111', '#f5f5f5']), 'Peñarol': (['#fdd200', '#111111'], ['#f5f5f5', '#111111']),
    'Nacional': (['#f5f5f5', '#0b2a5b'], ['#0b2a5b', '#f5f5f5']), 'Celtic': (['#018749', '#f5f5f5'], ['#f5f5f5', '#018749']),
    'Rangers': (['#1b458f', '#f5f5f5'], ['#f5f5f5', '#1b458f']), 'Galatasaray': (['#a90432', '#fdb912'], ['#f5f5f5', '#a90432']),
    'Fenerbahçe': (['#163962', '#ffed00'], ['#f5f5f5', '#163962']), 'Al-Hilal': (['#005ba5', '#f5f5f5'], ['#f5f5f5', '#005ba5']),
    'Al-Nassr': (['#fff200', '#0b2a5b'], ['#0b2a5b', '#fff200']), 'Liga de Quito': (['#f5f5f5', '#c8102e'], ['#c8102e', '#f5f5f5']),
}


def hexc(rgb):
    return '#%02x%02x%02x' % rgb


def dominant(path, n=2, region=None):
    """Colores dominantes (ignora transparencia, y blancos/grises muy claros si hay otro color fuerte)."""
    im = Image.open(path).convert('RGBA')
    if region:
        w, h = im.size
        im = im.crop((int(w * region[0]), int(h * region[1]), int(w * region[2]), int(h * region[3])))
    im.thumbnail((80, 80))
    px = [p[:3] for p in (im.get_flattened_data() if hasattr(im, 'get_flattened_data') else im.getdata()) if p[3] > 200]
    if not px:
        return ['#888888', '#ffffff']
    q = Counter(tuple((c // 24) * 24 + 12 for c in p) for p in px)
    cols = []
    for c, _ in q.most_common(30):
        if all(sum((a - b) ** 2 for a, b in zip(c, o)) > 70 ** 2 for o in cols):
            cols.append(c)
        if len(cols) >= n + 2:
            break
    # el blanco puro suele ser fondo/ribete: si hay un color saturado, que vaya primero
    sat = lambda c: max(c) - min(c)
    cols.sort(key=lambda c: -(sat(c) > 60))
    cols = cols[:n] if cols else [(136, 136, 136)]
    while len(cols) < n:
        cols.append((255, 255, 255))
    return [hexc(c) for c in cols]


def main():
    leagues = json.load(open(os.path.join(ROOT, 'src/data/leagues.json'), encoding='utf-8'))
    teams = [(t, lg) for c in leagues['continents'] for co in c['countries'] for lg in co['leagues'] for t in lg['teams']]
    data = json.load(open(OUT, encoding='utf-8')) if os.path.exists(OUT) else {}
    # colores del escudo para todos
    for t, lg in teams:
        cid = t.get('clubId')
        p = os.path.join(LOGOS, f'{cid}.webp') if cid else None
        if p and os.path.exists(p):
            try:
                data.setdefault(t['id'], {})['crest'] = dominant(p)
            except Exception:  # noqa: BLE001
                pass
    for t, lg in teams:
        if t['name'] in KNOWN and not data.get(t['id'], {}).get('kits'):
            h, a = KNOWN[t['name']]
            data.setdefault(t['id'], {})['colors'] = {'home': h, 'away': a}
    # camisetas de las carpetas indicadas
    idx = IP.team_index()
    for folder in [a for a in sys.argv[1:] if os.path.isdir(a)]:
        done, miss = [], set()
        for f in sorted(os.listdir(folder)):
            m = re.match(r'(.+)_([123])\.png$', f, re.I)
            if not m:
                continue
            base, slot = m.group(1).replace('_', ' '), SLOT[m.group(2)]
            cands = idx['exact'].get(IP.raw(base)) or idx['loose'].get(IP.norm(base)) or []
            if not cands:  # nombres tipo "cd universidad catolica", "libertad fc", "ldu quito"
                alt = re.sub(r'\b(cd|sc|fc|ldu)\b', '', base, flags=re.I).strip()
                cands = idx['exact'].get(IP.raw(alt)) or idx['loose'].get(IP.norm(alt)) or []
                if base.lower().startswith('ldu'):
                    cands = idx['exact'].get(IP.raw('Liga de Quito')) or cands
            # preferir equipos de la liga/país de la carpeta (p. ej. Ecuador)
            eq = [c for c in cands if any(t['id'] == c and lg['country'] == 'Ecuador' for t, lg in teams)] if 'cuador' in folder else []
            tid = (eq or cands or [None])[0]
            if not tid:
                miss.add(base); continue
            dst = os.path.join(OUT_DIR, tid)
            os.makedirs(dst, exist_ok=True)
            shutil.copyfile(os.path.join(folder, f), os.path.join(dst, f'{slot}.png'))
            e = data.setdefault(tid, {})
            e.setdefault('kits', {})[slot] = f'assets/kits/{tid}/{slot}.png'
            e.setdefault('colors', {})[slot] = dominant(os.path.join(folder, f), region=(0.18, 0.25, 0.82, 0.85))
            done.append(f'{tid}:{slot}')
        print(f'{folder}: {len(done)} camisetas' + (f' · sin equipo: {", ".join(sorted(miss))}' if miss else ''))
    json.dump(data, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'{OUT}: {len(data)} equipos con colores, {sum(1 for v in data.values() if v.get("kits"))} con camisetas')


if __name__ == '__main__':
    main()
