#!/usr/bin/env python3
"""
Genera tools/leagues_extra.py con ligas nuevas sacadas de EA FC 27 (equipos reales, escudos del datapack,
reputación y nivel calculados a partir de las medias reales de cada plantilla).

Uso: python3 tools/gen_fc27_leagues.py RUTA/fc27/players.csv
Después: python3 tools/build_leagues.py  y  python3 tools/import_fc27.py …
"""
import csv, collections, difflib, os, re, statistics, sys, unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# liga de FC 27 -> (id, nombre, país, nivel, id de competición del datapack)
NEW = [
    ('LALIGA HYPERMOTION', 'LL2', 'LaLiga Hypermotion', 'Spain', 2, 6800),
    ('Serie BKT', 'SB2', 'Serie B', 'Italy', 2, 3900),
    ('Bundesliga 2', 'BL2', '2. Bundesliga', 'Germany', 2, 3160),
    ('3. Liga', 'BL3', '3. Liga', 'Germany', 3, 3170),
    ('Ligue 2 BKT', 'L2', 'Ligue 2', 'France', 2, 2990),
    ('EFL League One', 'EL1', 'League One', 'England', 3, 2290),
    ('EFL League Two', 'EL2', 'League Two', 'England', 4, 2300),
    ('MLS', 'MLS', 'Major League Soccer', 'USA', 1, 7500),
    ('Ö. Bundesliga', 'AUT', 'Bundesliga de Austria', 'Austria', 1, 950),
    ('Brack Super League', 'SUI', 'Super League suiza', 'Switzerland', 1, 7110),
    ('Metropolitan Division', 'DEN', 'Superliga danesa', 'Denmark', 1, 2060),
    ('Eliteserien', 'NOR', 'Eliteserien', 'Norway', 1, 5320),
    ('Allsvenskan', 'SWE', 'Allsvenskan', 'Sweden', 1, 6970),
    ('Ekstraklasa', 'POL', 'Ekstraklasa', 'Poland', 1, 5460),
    ('SUPERLIGA', 'ROU', 'Superliga de Rumanía', 'Romania', 1, 5850),
    ('K League 1', 'KOR', 'K League 1', 'South Korea', 1, 4260),
    ('CSL', 'CHN', 'Superliga china', 'China', 1, 1690),
    ('Isuzu UTE A League', 'AUS', 'A-League', 'Australia', 1, 940),
    ('ISL', 'IND', 'Indian Super League', 'India', 1, 3750),
    ("SSE Airtricity Men's Premier Division", 'IRL', 'Premier Division de Irlanda', 'Ireland', 1, 5770),
]
COUNTRY = {  # país -> (código, nombre es, continente, confederación)
    'USA': ('US', 'Estados Unidos', 'americas', 'CONCACAF'), 'Austria': ('AT', 'Austria', 'europe', 'UEFA'), 'Switzerland': ('CH', 'Suiza', 'europe', 'UEFA'),
    'Denmark': ('DK', 'Dinamarca', 'europe', 'UEFA'), 'Norway': ('NO', 'Noruega', 'europe', 'UEFA'), 'Sweden': ('SE', 'Suecia', 'europe', 'UEFA'),
    'Poland': ('PL', 'Polonia', 'europe', 'UEFA'), 'Romania': ('RO', 'Rumanía', 'europe', 'UEFA'), 'South Korea': ('KR', 'Corea del Sur', 'asia', 'AFC'),
    'China': ('CN', 'China', 'asia', 'AFC'), 'Australia': ('AU', 'Australia', 'asia', 'AFC'), 'India': ('IN', 'India', 'asia', 'AFC'), 'Ireland': ('IE', 'Irlanda', 'europe', 'UEFA'),
}


# escudos corregidos a mano cuando el parecido de nombres falla
CREST_FIX = {'R. Sporting': 2928, 'Entella': 3643, 'Fürth': 1271, 'Sheffield Wed': 955, 'Peterborough': 939, 'Sporting KC': 3313, 'SK Rapid': 203,
             'SC Austria': 7055, 'GC Zürich': 3090, 'Odense BK': 746, 'FK Austria Wien': 193, 'Jeju United': 1730, 'Henan FC': 7001}


def norm(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    s = re.sub(r'[^a-z0-9 ]', ' ', s)
    s = re.sub(r'\b(fc|cf|ac|sc|afc|cd|club|fk|if|bk|sk|kv|sv|1|ud|rcd|ssc|us|as|calcio|sd|ff|ik|cfr|ks|gks)\b', ' ', s)
    return ' '.join(s.split())


def short(name, used):
    base = re.sub(r'[^A-Z]', '', unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode().upper())
    words = [w for w in re.split(r'\W+', unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode()) if w and w.lower() not in ('fc', 'cf', 'sc', 'ac', 'fk', 'if', 'bk', 'club', 'de', 'the')]
    cand = (words[0][:3] if words else base[:3]).upper()
    if len(words) >= 2 and len(words[0]) <= 3:
        cand = (words[0][:1] + words[1][:2]).upper()
    k, out = 0, cand
    while out in used:
        k += 1; out = (cand[:2] + str(k)) if k < 10 else cand + str(k)
    used.add(out)
    return out


def main():
    rows = [r for r in csv.DictReader(open(sys.argv[1], encoding='utf-8')) if r['gender'] == "Men's Football"]
    dp = {int(r[0]): r[1] for r in csv.reader(open(os.path.join(ROOT, 'datapack all competitions logos', 'clubs.csv'), encoding='utf-8')) if r and r[0].isdigit()}
    logos = {int(f.split('.')[0]) for f in os.listdir(os.path.join(ROOT, 'datapack all competitions logos', 'club_logos')) if f.split('.')[0].isdigit()}
    bynorm = collections.defaultdict(list)
    for k, v in dp.items():
        bynorm[norm(v)].append(k)
    leagues_out, countries_used = [], set()
    for fcname, lid, lname, country, tier, comp in NEW:
        clubs = collections.defaultdict(list)
        for r in rows:
            if r['league'] == fcname:
                clubs[r['club']].append(int(r['overall_rating']))
        if not clubs:
            continue
        avgs = {c: statistics.mean(sorted(v, reverse=True)[:16]) for c, v in clubs.items()}
        lavg = statistics.mean(avgs.values())
        exact = {c: bynorm[norm(c)][0] for c in clubs if len(bynorm.get(norm(c), [])) == 1}
        ids = sorted(exact.values())
        lo, hi = (ids[len(ids) // 5], ids[-1 - len(ids) // 5]) if ids else (0, 0)
        lo, hi = lo - 120, hi + 120
        used, teams = set(), []
        for c in sorted(clubs, key=lambda c: -avgs[c]):
            cid = CREST_FIX.get(c) or exact.get(c)
            if not cid:
                pool = {norm(v): k for k, v in dp.items() if (lo <= k <= hi) or k > 4100}
                m = difflib.get_close_matches(norm(c), list(pool), n=1, cutoff=0.72)
                cid = pool[m[0]] if m else None
            if cid and cid not in logos:
                cid = None
            rep = max(1, min(5, 3 + round((avgs[c] - lavg) / 2.6)))
            al = [cid] if cid else [-1]
            teams.append((c, short(c, used), rep, al + [c]))
        countries_used.add(country)
        leagues_out.append((lid, lname, country, tier, comp, round(lavg), teams))
        print(f'{lid:4} {lname:30} {len(teams):2} equipos · media {lavg:.1f} · sin escudo: {sum(1 for t in teams if t[3][0] == -1)}')
    with open(os.path.join(ROOT, 'tools', 'leagues_extra.py'), 'w', encoding='utf-8') as f:
        f.write('"""Ligas generadas desde EA FC 27 por tools/gen_fc27_leagues.py (no editar a mano)."""\n\n')
        f.write('COUNTRIES_EXTRA = {\n')
        for k, (code, es, cont, conf) in COUNTRY.items():
            if k in countries_used:
                ids = []
                f.write(f'    {k!r}: ({code!r}, {es!r}, {k!r}, {cont!r}, (0, 99999)),\n')
        f.write('}\n\nCONFED_EXTRA = {\n')
        for k, (code, es, cont, conf) in COUNTRY.items():
            if k in countries_used:
                f.write(f'    {k!r}: {conf!r},\n')
        f.write('}\n\nLEAGUES_EXTRA = [\n')
        for lid, lname, country, tier, comp, avg, teams in leagues_out:
            f.write(f'    ({lid!r}, {lname!r}, {country!r}, {tier}, {comp}, {avg}, [\n')
            for t in teams:
                f.write(f'        {t!r},\n')
            f.write('    ]),\n')
        f.write(']\n')
    print('Escrito tools/leagues_extra.py')


if __name__ == '__main__':
    main()
