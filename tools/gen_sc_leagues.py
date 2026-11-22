#!/usr/bin/env python3
"""
Genera tools/leagues_extra_sc.py con ligas nuevas a partir de las páginas de países de World Soccer Champs
(data/players/soccerchamps/countries/*.html) y de su lista de competiciones (competitions.html).

- En cada página de país los clubes vienen ordenados: primero los de primera división y luego los de segunda.
- Primeras divisiones de países que el juego aún no tiene + segundas divisiones de países que ya tienen primera.
- Solo clubes con plantilla completa (15+ jugadores). La reputación sale del orden (los primeros son los grandes).
- También genera las copas y supercopas nacionales de esos países.

Uso: python3 tools/gen_sc_leagues.py   →   después build_leagues.py e import_soccerchamps.py
"""
import csv, glob, json, os, re, sys, unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import import_soccerchamps as SC  # noqa: E402

# país -> (nombre es, continente, confederación, nivel medio de la liga, tamaño de primera)
INFO = {
    'Japan': ('Japón', 'asia', 'AFC', 66, 20), 'Greece': ('Grecia', 'europe', 'UEFA', 66, 14), 'Czechia': ('Chequia', 'europe', 'UEFA', 65, 16),
    'Croatia': ('Croacia', 'europe', 'UEFA', 65, 10), 'Serbia': ('Serbia', 'europe', 'UEFA', 63, 16), 'Ukraine': ('Ucrania', 'europe', 'UEFA', 64, 16),
    'Hungary': ('Hungría', 'europe', 'UEFA', 62, 12), 'Israel': ('Israel', 'europe', 'UEFA', 62, 14), 'Cyprus': ('Chipre', 'europe', 'UEFA', 62, 14),
    'Bulgaria': ('Bulgaria', 'europe', 'UEFA', 60, 16), 'Slovakia': ('Eslovaquia', 'europe', 'UEFA', 60, 12), 'Slovenia': ('Eslovenia', 'europe', 'UEFA', 59, 10),
    'Finland': ('Finlandia', 'europe', 'UEFA', 57, 12), 'Iceland': ('Islandia', 'europe', 'UEFA', 56, 12), 'Wales': ('Gales', 'europe', 'UEFA', 54, 12),
    'Kazakhstan': ('Kazajistán', 'asia', 'UEFA', 58, 14), 'Azerbaijan': ('Azerbaiyán', 'europe', 'UEFA', 59, 10), 'Georgia': ('Georgia', 'europe', 'UEFA', 57, 10),
    'Armenia': ('Armenia', 'europe', 'UEFA', 55, 10), 'Albania': ('Albania', 'europe', 'UEFA', 55, 10), 'Bosnia': ('Bosnia', 'europe', 'UEFA', 57, 12),
    'Macedonia': ('Macedonia del Norte', 'europe', 'UEFA', 54, 12), 'Moldova': ('Moldavia', 'europe', 'UEFA', 53, 8), 'Belarus': ('Bielorrusia', 'europe', 'UEFA', 56, 16),
    'Latvia': ('Letonia', 'europe', 'UEFA', 53, 10), 'Lithuania': ('Lituania', 'europe', 'UEFA', 53, 10), 'Estonia': ('Estonia', 'europe', 'UEFA', 52, 10),
    'Morocco': ('Marruecos', 'africa', 'CAF', 62, 16), 'Egypt': ('Egipto', 'africa', 'CAF', 62, 18), 'South Africa': ('Sudáfrica', 'africa', 'CAF', 61, 16),
    'Algeria': ('Argelia', 'africa', 'CAF', 59, 16), 'Tunisia': ('Túnez', 'africa', 'CAF', 60, 16), 'Nigeria': ('Nigeria', 'africa', 'CAF', 56, 20),
    'Ghana': ('Ghana', 'africa', 'CAF', 56, 18), 'Angola': ('Angola', 'africa', 'CAF', 54, 16), 'DR Congo': ('RD Congo', 'africa', 'CAF', 55, 16),
    'Tanzania': ('Tanzania', 'africa', 'CAF', 53, 16), 'Costa Rica': ('Costa Rica', 'americas', 'CONCACAF', 60, 12), 'Honduras': ('Honduras', 'americas', 'CONCACAF', 57, 10),
    'Guatemala': ('Guatemala', 'americas', 'CONCACAF', 56, 12), 'Panama': ('Panamá', 'americas', 'CONCACAF', 56, 10), 'El Salvador': ('El Salvador', 'americas', 'CONCACAF', 55, 12),
    'Canada': ('Canadá', 'americas', 'CONCACAF', 59, 8), 'Qatar': ('Catar', 'asia', 'AFC', 63, 12), 'UAE': ('Emiratos Árabes', 'asia', 'AFC', 63, 14),
    'Iran': ('Irán', 'asia', 'AFC', 61, 16), 'Iraq': ('Irak', 'asia', 'AFC', 57, 20), 'Uzbekistan': ('Uzbekistán', 'asia', 'AFC', 58, 16),
    'Thailand': ('Tailandia', 'asia', 'AFC', 57, 16), 'Malaysia': ('Malasia', 'asia', 'AFC', 55, 13), 'Vietnam': ('Vietnam', 'asia', 'AFC', 55, 14),
    'Indonesia': ('Indonesia', 'asia', 'AFC', 55, 18), 'New Zealand': ('Nueva Zelanda', 'asia', 'OFC', 52, 10), 'Fiji': ('Fiyi', 'asia', 'OFC', 48, 8),
    'Tahiti': ('Tahití', 'asia', 'OFC', 47, 8), 'San Marino': ('San Marino', 'europe', 'UEFA', 45, 16),
}
NICE = {('Japan', 'D1'): 'J1 League', ('Japan', 'D2'): 'J2 League', ('Greece', 'D1'): 'Super League de Grecia', ('Czechia', 'D1'): 'Chance Liga',
        ('Croatia', 'D1'): 'SuperSport HNL', ('Serbia', 'D1'): 'SuperLiga de Serbia', ('Ukraine', 'D1'): 'Premier Liha', ('Morocco', 'D1'): 'Botola Pro',
        ('Egypt', 'D1'): 'Premier League de Egipto', ('South Africa', 'D1'): 'Betway Premiership', ('Qatar', 'D1'): 'Qatar Stars League',
        ('Argentina', 'D2'): 'Primera Nacional', ('Brazil', 'D2'): 'Brasileirão Série B', ('Chile', 'D2'): 'Primera B de Chile', ('Peru', 'D2'): 'Liga 2 de Perú',
        ('Uruguay', 'D2'): 'Segunda División de Uruguay', ('Paraguay', 'D2'): 'División Intermedia', ('Venezuela', 'D2'): 'Liga FUTVE 2',
        ('Mexico', 'D2 OPENING'): 'Liga de Expansión MX', ('Turkey', 'D2'): '1. Lig de Turquía', ('Portugal', 'D2'): 'Liga Portugal 2',
        ('Netherlands', 'D2'): 'Eerste Divisie', ('Belgium', 'D2'): 'Challenger Pro League', ('Scotland', 'D2'): 'Scottish Championship',
        ('USA', 'D2'): 'USL Championship', ('Saudi Arabia', 'D2'): 'Saudi First Division'}
# segundas divisiones de países que ya tienen primera en el juego: país -> (código de liga, tamaño, nivel)
D2 = {'Argentina': ('ARG2', 20, 64), 'Brazil': ('BRA2', 20, 67), 'Chile': ('CHI2', 16, 61), 'Peru': ('PER2', 14, 59), 'Uruguay': ('URU2', 14, 60),
      'Paraguay': ('PAR2', 14, 59), 'Venezuela': ('VEN2', 12, 57), 'Mexico': ('MX2', 16, 64), 'Turkey': ('TUR2', 18, 66), 'Portugal': ('PPL2', 16, 64),
      'Netherlands': ('ERE2', 18, 63), 'Belgium': ('BEL2', 16, 63), 'Scotland': ('SCO2', 10, 60), 'USA': ('USL', 20, 61), 'Saudi Arabia': ('SPL2', 16, 60)}
MIN_PLAYERS = 15


def ascii_upper(s):
    return re.sub(r'[^A-Z]', '', unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().upper())


def short(name, used):
    words = [w for w in re.split(r'[\s\-\.]+', name) if w and w.lower() not in ('fc', 'cf', 'sc', 'ac', 'fk', 'club', 'de', 'cd', 'ca', 'the', 'sk', 'nk', 'if', 'bk')]
    cand = ascii_upper(words[0])[:3] if words else ascii_upper(name)[:3]
    if len(words) >= 2 and len(ascii_upper(words[0])) <= 3:
        cand = (ascii_upper(words[0])[:1] + ascii_upper(words[1])[:2])
    cand = (cand or 'XXX').ljust(3, 'X')
    out, k = cand, 0
    while out in used:
        k += 1; out = cand[:2] + str(k)
    used.add(out)
    return out


def main():
    leagues = json.load(open(os.path.join(ROOT, 'src/data/leagues.json'), encoding='utf-8'))
    have_country, used_club = set(), set()
    for c in leagues['continents']:
        for co in c['countries']:
            for lg in co['leagues']:
                if lg['tier'] == 1:
                    have_country.add(lg['country'])
                for t in lg['teams']:
                    if t.get('clubId'):
                        used_club.add(t['clubId'])
    names = {int(r[0]): r[1].strip() for r in csv.reader(open(os.path.join(ROOT, 'datapack all competitions logos', 'clubs.csv'), encoding='utf-8')) if r and r[0].isdigit()}
    logos = {int(f.split('.')[0]) for f in os.listdir(os.path.join(ROOT, 'datapack all competitions logos', 'club_logos')) if f.split('.')[0].isdigit()}
    comp_html = open(os.path.join(ROOT, 'data', 'players', 'soccerchamps', 'competitions.html'), encoding='utf-8').read()
    comps = re.findall(r'<tr class="searchable-item">\s*<td>(\d+)</td>\s*<td>([^<]+)</td>\s*<td>.*?alt="([^"]+) Flag".*?</td>', comp_html, re.S)
    comp_of = {}
    cups = {}
    for cid, kind, country in comps:
        comp_of.setdefault((country, kind.strip()), int(cid))
        if kind.strip() in ('CUP', 'FA CUP', 'KUPA'):
            cups.setdefault(country, {})['cup'] = int(cid)
        if kind.strip() == 'SUPERCUP':
            cups.setdefault(country, {})['sup'] = int(cid)

    countries_out, leagues_out, domestic = {}, [], {}
    for f in sorted(glob.glob(os.path.join(ROOT, 'data', 'players', 'soccerchamps', 'countries', '*.html'))):
        html = open(f, encoding='utf-8').read()
        country = re.search(r'<title>(.+?) Clubs', html).group(1).strip()
        flag = re.search(r'flagcdn\.com/32x24/([a-z-]+)\.png', html)
        code = (flag.group(1).split('-')[0] if flag else 'xx').upper()
        clubs = [c for c in SC.parse(f) if len(c['players']) >= MIN_PLAYERS and c['id'] not in used_club and c['id'] in logos]
        plan = []
        if country not in have_country and country in INFO and (country, 'D1') in comp_of:
            es, cont, conf, avg, size = INFO[country]
            d1 = clubs[:size]
            if len(d1) >= 8:
                plan.append((f'{code}1', NICE.get((country, 'D1'), f'Primera de {es}'), 1, comp_of[(country, 'D1')], avg, d1))
                rest = clubs[size:]
                if (country, 'D2') in comp_of and len(rest) >= 10:
                    plan.append((f'{code}2', NICE.get((country, 'D2'), f'Segunda de {es}'), 2, comp_of[(country, 'D2')], avg - 5, rest[:16]))
                countries_out[country] = (code, es, country, cont, (0, 99999))
                domestic[country] = conf
        elif country in D2:
            lid, size, avg = D2[country]
            key = (country, 'D2') if (country, 'D2') in comp_of else (country, 'D2 OPENING')
            if key in comp_of and len(clubs) >= 10:
                plan.append((lid, NICE.get(key, f'Segunda de {country}'), 2, comp_of[key], avg, clubs[:size]))
        for lid, lname, tier, comp, avg, cl in plan:
            used, teams = set(), []
            n = len(cl)
            for i, c in enumerate(cl):
                frac = i / max(1, n - 1)
                rep = 4 if frac < 0.15 else 3 if frac < 0.45 else 2 if frac < 0.8 else 1
                if tier > 1:
                    rep = max(1, rep - 1)
                nm = names.get(c['id'], c['fake'])
                teams.append((nm, short(nm, used), rep, [c['id'], c['fake']]))
                used_club.add(c['id'])
            leagues_out.append((lid, lname, country, tier, comp, avg, teams))
            print(f'{lid:5} {lname:32} {country:14} {len(teams):2} equipos · nivel {avg}')
    cup_out = {}
    for country in list(countries_out) + [c for c in D2 if c not in have_country]:
        cc = cups.get(country)
        if cc and country in countries_out:
            es = countries_out[country][1]
            cup_out[country] = {'cup': [f'Copa de {es}', cc['cup']] if 'cup' in cc else None, 'sup': [f'Supercopa de {es}', cc['sup']] if 'sup' in cc else None}
    with open(os.path.join(ROOT, 'tools', 'leagues_extra_sc.py'), 'w', encoding='utf-8') as fo:
        fo.write('"""Ligas generadas desde las páginas del datapack de World Soccer Champs por tools/gen_sc_leagues.py (no editar a mano)."""\n\n')
        fo.write(f'COUNTRIES_SC = {countries_out!r}\n\nCONFED_SC = {domestic!r}\n\nDOMESTIC_SC = {cup_out!r}\n\nLEAGUES_SC = [\n')
        for lg in leagues_out:
            fo.write(f'    {lg!r},\n')
        fo.write(']\n')
    print(f'Escrito tools/leagues_extra_sc.py: {len(leagues_out)} ligas, {len(countries_out)} países nuevos')


if __name__ == '__main__':
    main()
