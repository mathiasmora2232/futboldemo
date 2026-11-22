#!/usr/bin/env python3
"""
Camisetas del "Megapack 2026 por falsobohemio" (carpeta 'Kits 2D y 3D fantasy').

Estructura que entiende:
  <Confederación>/<País>/<Liga>/<nombre del club> home|away|third/<id>_home_kit.png   (render 3D de la camiseta)
  <Confederación>/<País>/<Liga>/<nombre del club> home.png | home 2d.png              (imagen suelta)
Cruza cada club con los equipos del juego del mismo país (por nombre), reduce la imagen a 256px en WebP
y la guarda en assets/kits/<idEquipo>/{home,away,third}.webp. Actualiza src/data/kits.json (colores incluidos).

Uso: python3 tools/import_megapack_kits.py "RUTA/Kits 2D y 3D fantasy por falsobohemio" [--dry]
"""
import json, os, re, sys, unicodedata
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import import_kits as IK  # noqa: E402

ROOT = IK.ROOT
OUT_DIR = os.path.join(ROOT, 'assets', 'kits')
OUT = os.path.join(ROOT, 'src', 'data', 'kits.json')
PAIS = {'España': 'Spain', 'Mexico': 'Mexico', 'México': 'Mexico', 'Brasil': 'Brazil', 'Peru': 'Peru', 'Perú': 'Peru', 'Panama': 'Panama', 'Panamá': 'Panama',
        'Inglaterra': 'England', 'Italia': 'Italy', 'Alemania': 'Germany', 'Francia': 'France', 'Paises Bajos': 'Netherlands', 'Estados Unidos': 'USA'}
STOP = {'club', 'deportivo', 'deportiva', 'social', 'y', 'de', 'del', 'la', 'el', 'los', 'las', 'fc', 'sc', 'cd', 'ca', 'cs', 'sd', 'csd', 'cf', 'ac', 'futbol', 'football',
        'sporting', 'asociacion', 'atletico', 'atlético', 'sociedad', 'deportes', 'corporacion', 'fútbol', 'clube', 'esporte', 'sport', 'ec', 'sad', 'unido', 'sa', 'fbpa', 'cultural', 'profesional', 'popular', 'ams', 'd'}
LOW_TIER = re.compile(r'regional|primera c|metropolitana|federal', re.I)
MID_TIER = re.compile(r'nacional|segunda|serie b|serie c', re.I)
SLOTS = ('home', 'away', 'third')


def toks(s):
    s = unicodedata.normalize('NFKD', s.lower()).encode('ascii', 'ignore').decode()
    return [t for t in re.split(r'[^a-z0-9]+', s) if t]


def key_toks(s):
    t = [x for x in toks(s) if x not in STOP]
    return set(t) or set(toks(s))


def match(name, teams):
    """Mejor equipo del país por solapamiento de palabras significativas. Devuelve (equipo, puntuación)."""
    k = key_toks(name)
    best, bs = None, 0
    for t in teams:
        tk = key_toks(t['name'])
        inter = len(k & tk)
        if not inter and not (len(name) == 3 and (t.get('shortName') or '').lower() == name.lower()):
            continue
        score = inter / len(k | tk) if inter else 0.6  # códigos de 3 letras (Brasil): 'cha' = Chapecoense
        if score > bs:
            best, bs = t, score
    return (best, bs) if bs >= 0.5 else (None, 0)


def main():
    base = sys.argv[1]
    dry = '--dry' in sys.argv
    leagues = json.load(open(os.path.join(ROOT, 'src/data/leagues.json'), encoding='utf-8'))
    by_country = {}
    for c in leagues['continents']:
        for co in c['countries']:
            for lg in co['leagues']:
                by_country.setdefault(lg['country'], []).extend(lg['teams'])
    data = json.load(open(OUT, encoding='utf-8')) if os.path.exists(OUT) else {}
    found = {}  # (tid, slot) -> ruta de la imagen
    unmatched = set()
    for dirpath, dirs, files in os.walk(base):
        parts = os.path.relpath(dirpath, base).split(os.sep)
        if 'Selecciones Nacionales' in parts:
            continue
        country = next((PAIS.get(p, p) for p in parts if PAIS.get(p, p) in by_country), None)
        if not country:
            continue
        cands = []
        m = re.match(r'(.+?)\s+(home|away|third)$', os.path.basename(dirpath), re.I)
        if m:
            kit = next((f for f in files if f.endswith('_kit.png')), None) or next((f for f in files if f.lower().endswith('.png') and 'texture' not in f), None)
            if kit:
                cands.append((m.group(1), m.group(2).lower(), os.path.join(dirpath, kit), 2))
        for f in files:
            mm = re.match(r'(.+?)\s+(home|away|third)( 2d)?\.png$', f, re.I)
            if mm:
                cands.append((mm.group(1), mm.group(2).lower(), os.path.join(dirpath, f), 0 if mm.group(3) else 1))
        low = any(LOW_TIER.search(p) for p in parts)
        mid = any(MID_TIER.search(p) for p in parts[1:])
        for name, slot, path, prio in cands:
            t, sc = match(name, by_country[country])
            if not t or (low and sc < 0.99) or (mid and sc < 0.6):
                unmatched.add(f'{country}: {name}')
                continue
            k = (t['id'], slot)
            if k not in found or (found[k][5], found[k][1]) < (sc, prio):
                found[k] = (path, prio, name, country, t['name'], sc)
    teams = {}
    for (tid, slot), (path, prio, name, country, tname, sc) in found.items():
        teams.setdefault(tid, (country, tname, name))
        if dry:
            continue
        dst = os.path.join(OUT_DIR, tid)
        os.makedirs(dst, exist_ok=True)
        im = Image.open(path).convert('RGBA')
        bbox = im.getbbox()
        if bbox:
            im = im.crop(bbox)
        im.thumbnail((256, 256))
        out = os.path.join(dst, f'{slot}.webp')
        im.save(out, 'WEBP', quality=86, method=5)
        e = data.setdefault(tid, {})
        e.setdefault('kits', {})[slot] = f'assets/kits/{tid}/{slot}.webp'
        e.setdefault('colors', {})[slot] = IK.dominant(out, region=(0.2, 0.25, 0.8, 0.85))
    by = {}
    for tid, (country, tname, name) in teams.items():
        by.setdefault(country, []).append(f'{tname} ← «{name}»')
    for c in sorted(by):
        print(f'{c}: {len(by[c])} equipos')
    print(f'Total: {len(teams)} equipos, {len(found)} camisetas. Sin equipo en el juego: {len(unmatched)}')
    if '--verbose' in sys.argv:
        for c in sorted(by):
            print(c, '\n  ' + '\n  '.join(sorted(by[c])))
        print('Sin cruzar:', ', '.join(sorted(unmatched)[:200]))
    if not dry:
        json.dump(data, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main()
