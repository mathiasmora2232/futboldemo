#!/usr/bin/env python3
"""
Ligas de ascenso de Argentina desde la "Base de datos de 5000 clubes por falsobohemio" (Megapack 2026).

Entrada: data/sources/megapack_arg_5000.json (la hoja del Excel convertida a JSON)
Salida:  tools/leagues_extra_mp.py  → Primera B Metropolitana, Torneo Federal A y Primera C
         data/sources/megapack_arg_info.json → ciudad, provincia, estadio y fundación de cada club (para la historia)
Después: python3 tools/build_leagues.py
"""
import json, os, re, unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'data', 'sources', 'megapack_arg_5000.json')
OUT = os.path.join(ROOT, 'tools', 'leagues_extra_mp.py')
INFO = os.path.join(ROOT, 'data', 'sources', 'megapack_arg_info.json')
DIVS = [  # (id, nombre, división en el Excel, tier, media)
    ('ARG3', 'Primera B Metropolitana', 'Primera B Metropolitana', 3, 59),
    ('ARGF', 'Torneo Federal A', 'Federal A', 3, 58),
    ('ARG4', 'Primera C', 'Primera C', 4, 55),
]


def short(name, used):
    base = re.sub(r'[^A-Z]', '', unicodedata.normalize('NFKD', name.upper()).encode('ascii', 'ignore').decode())
    words = [w for w in re.split(r'\s+', unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode().upper()) if w and w not in ('CLUB', 'ATLETICO', 'DE', 'DEL', 'LA', 'EL', 'SOCIAL', 'Y', 'DEPORTIVO')]
    cand = (words[0][:3] if words else base[:3]) or 'CLB'
    k = 1
    out = cand
    while out in used:
        out = cand[:2] + str(k); k += 1
    used.add(out)
    return out


def main():
    rows = json.load(open(SRC, encoding='utf-8'))['Hoja General']
    head, data = rows[0], rows[1:]
    ix = {h: i for i, h in enumerate(head) if h}
    g = lambda r, k: (r[ix[k]] if ix.get(k) is not None and ix[k] < len(r) else None)
    leagues, info = [], {}
    # nombres que ya usan clubes de 1ª/2ª (Huracán, Independiente, Talleres…): el homónimo de ascenso lleva su ciudad
    def nrm(x): return re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFKD', x.lower()).encode('ascii', 'ignore').decode())
    try:
        L = json.load(open(os.path.join(ROOT, 'src', 'data', 'leagues.json'), encoding='utf-8'))
        taken = {nrm(t['name']) for c in L['continents'] for co in c['countries'] for lg in co['leagues'] if lg['country'] == 'Argentina' and lg['tier'] <= 2 for t in lg['teams']}
    except Exception:  # noqa: BLE001
        taken = set()
    for lid, lname, div, tier, avg in DIVS:
        teams, used = [], set()
        for r in data:
            if g(r, 'División') != div or (g(r, 'Activo o inactivo') or 'Activo') == 'Inactivo':
                continue
            name = (g(r, 'Nombre completo') or '').strip()
            if not name:
                continue
            city = g(r, 'Ciudad') or ''
            # nombres repetidos (San Martín, Central Córdoba…): se distinguen por ciudad
            clash = nrm(name) in taken
            disp = name if not clash and sum(1 for x in data if g(x, 'División') == div and (g(x, 'Nombre completo') or '').strip() == name) == 1 else f'{name} ({city})'
            rep = 2 if tier == 3 else 1
            teams.append((disp, short(disp, used), rep, [f'{name} {city}'] if clash else [name]))
            try: founded = int(float(g(r, 'Año de fundación')))
            except (TypeError, ValueError): founded = None
            info[f'{lid}:{disp}'] = {'name': disp, 'city': city, 'province': g(r, 'Provincia'), 'stadium': g(r, 'Estadio'), 'founded': founded,
                                     'kits': [g(r, 'Camiseta titular'), g(r, 'Camiseta suplente'), g(r, 'Tercera camiseta')]}
        if teams:
            leagues.append((lid, lname, 'Argentina', tier, None, avg, teams))
            print(f'{lid} {lname}: {len(teams)} clubes')
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write('"""Ligas de ascenso de Argentina (Megapack 2026 por falsobohemio) — generado por tools/gen_megapack_leagues.py."""\n\n')
        f.write('LEAGUES_MP = ' + repr(leagues) + '\n')
    json.dump(info, open(INFO, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)


if __name__ == '__main__':
    main()
