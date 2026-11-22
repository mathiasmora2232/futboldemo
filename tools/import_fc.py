#!/usr/bin/env python3
"""
Importa medias, potenciales, posiciones, dorsales y atributos reales de EA FC (CSV de sofifa/Kaggle, p. ej. FC26_*.csv).

Uso:
  python3 tools/import_fc.py FC26_20250921.csv [--dry-run]

- Ligas que no son las 5 grandes: plantillas completas sacadas del CSV (club, media, potencial, dorsal, atributos).
- 5 grandes (ya importadas con datos 2026/27): se mantienen los clubes actuales y a cada jugador que aparece en
  el CSV se le ponen su media/potencial/posición/atributos reales de EA; a los que no aparecen se les reajusta la media
  estimada a la escala de EA (regresión con los que sí aparecen).
"""
import csv, json, os, sys, collections, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import import_players as IP  # noqa: E402

ROOT = IP.ROOT
FC_LEAGUE = {'13': 'PL', '14': 'CH', '53': 'LL', '31': 'SA', '19': 'BL', '16': 'L1', '308': 'PPL', '10': 'ERE', '4': 'BEL', '68': 'TUR', '50': 'SCO',
             '353': 'LPF', '7': 'BRA', '336': 'COL', '335': 'CHI', '338': 'URU', '2020': 'PER', '337': 'PAR', '2017': 'BOL', '2019': 'VEN', '2018': 'LP', '350': 'SPL'}
TOP5 = {'PL', 'LL', 'SA', 'BL', 'L1'}
SQUAD_MAX = 28
YEARS = 1  # el CSV es de sept. 2025; la carrera empieza en 2026/27
FC_ALIAS = {'Barcelona de Guayaquil': 'Barcelona SC', 'KRC Genk': 'Genk', 'Çaykur Rizespor': 'Rizespor', 'Oud-Heverlee Leuven': 'OH Leuven',
            'FCV Dender EH': 'Dender', 'GD Estoril Praia': 'Estoril', 'Al Akhdoud Saudi Club': 'Al-Okhdood', 'Instituto Atlético Central Córdoba': 'Instituto',
            'Club Atlético Sarmiento': 'Sarmiento', 'Club Atlético San Martín': 'San Martín de San Juan', 'Gualberto Villarroel SJ': 'GV San José'}


def display_name(r):
    """Nombre de camiseta: el corto si es un apodo; si lleva inicial, nombre de pila + apellido."""
    short, long_ = r['short_name'].strip(), r['long_name'].strip()
    parts = long_.split()
    if '. ' in short:
        surname = short.split('. ', 1)[1]
        first = parts[0] if parts else ''
        return f'{first} {surname}'.strip() if first and first.lower() not in surname.lower() else surname
    if len(parts) >= 3 and short and len(short.split()) >= 2:
        return short
    return short or long_


def i(v, d=None):
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return d


def attrs(r, pos):
    if pos == 'GK':
        keys = ['goalkeeping_diving', 'goalkeeping_handling', 'goalkeeping_kicking', 'goalkeeping_reflexes', 'goalkeeping_speed', 'goalkeeping_positioning']
    else:
        keys = ['pace', 'shooting', 'passing', 'dribbling', 'defending', 'physic']
    a = [i(r.get(k)) for k in keys]
    return a if all(x is not None for x in a) else None


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if not args:
        print(__doc__); sys.exit(1)
    dry = '--dry-run' in sys.argv
    fc = list(csv.DictReader(open(args[0], encoding='utf-8')))
    leagues = json.load(open(os.path.join(ROOT, 'src/data/leagues.json'), encoding='utf-8'))
    lg_teams, lg_of = {}, {}
    for c in leagues['continents']:
        for co in c['countries']:
            for lg in co['leagues']:
                lg_teams[lg['id']] = {t['id']: t for t in lg['teams']}
                for t in lg['teams']:
                    lg_of[t['id']] = lg['id']
    idx = IP.team_index()
    import difflib

    def team_for(name, lid):
        name = FC_ALIAS.get(name, name)
        c = idx['exact'].get(IP.raw(name)) or idx['loose'].get(IP.norm(name)) or []
        c = [t for t in c if lg_of.get(t) == lid]
        if c:
            return c[0]
        pool = {}
        for t in lg_teams.get(lid, {}).values():
            pool[IP.norm(t['name'])] = t['id']
            if t.get('shortName'):
                pool.setdefault(IP.norm(t['shortName']), t['id'])
        close = difflib.get_close_matches(IP.norm(name), [k for k in pool if k], n=1, cutoff=0.7)
        return pool[close[0]] if close else None

    def to_player(r):
        pos = IP.pos_of((r['player_positions'] or 'CM').split(',')[0].strip())
        p = {'name': display_name(r), 'position': pos, 'age': (i(r['age'], 25) or 25) + YEARS,
             'overall': i(r['overall'], 60), 'potential': max(i(r['overall'], 60), i(r['potential'], 60)), 'nat': IP.nat_of(r['nationality_name']),
             'num': i(r['club_jersey_number']), 'attrs': attrs(r, pos), 'fc': True}
        return {k: v for k, v in p.items() if v is not None}

    # índice por nombre para el cruce con las 5 grandes
    by_name = collections.defaultdict(list)
    by_club_surname = collections.defaultdict(list)
    for r in fc:
        keys = {r['long_name'], r['short_name'], display_name(r)}
        parts = r['long_name'].split()
        if len(parts) >= 2:
            keys.add(parts[0] + ' ' + parts[-1])
        if '. ' in r['short_name'] and parts:
            keys.add(parts[0] + ' ' + r['short_name'].split('. ', 1)[1])
        for n in keys:
            if r not in by_name[IP.raw(n)]:
                by_name[IP.raw(n)].append(r)
        by_club_surname[(r['club_name'], IP.raw(r['short_name'].split('. ')[-1].split()[-1]))].append(r)

    path = os.path.join(ROOT, 'src/data/players.json')
    data = json.load(open(path, encoding='utf-8'))
    P = data['players']

    # A) ligas fuera de las 5 grandes: plantillas completas del CSV
    clubs = collections.defaultdict(list)
    for r in fc:
        lid = FC_LEAGUE.get(r['league_id'])
        if lid and lid not in TOP5 and lid in lg_teams:
            clubs[(lid, r['club_name'])].append(r)
    report = collections.defaultdict(list); unmatched = []
    for (lid, club), rows in clubs.items():
        tid = team_for(club, lid)
        if not tid:
            unmatched.append(f'{lid}:{club}'); continue
        ps = [to_player(r) for r in rows]
        ps.sort(key=lambda p: -p['overall'])
        gks = [p for p in ps if p['position'] == 'GK'][:3]
        rest = [p for p in ps if p not in gks][:SQUAD_MAX - len(gks)]
        squad = sorted(gks + rest, key=lambda p: -p['overall'])
        if len(squad) < 16:
            continue
        P[tid] = [{'id': k + 1, **p} for k, p in enumerate(squad)]
        report[lid].append(lg_teams[lid][tid]['name'])

    # B) 5 grandes: medias reales de EA para los jugadores de las plantillas actuales
    stats = {}
    fc_clubs_of = collections.defaultdict(list)
    for r in fc:
        lid = FC_LEAGUE.get(r['league_id'])
        if lid in TOP5:
            tid = team_for(r['club_name'], lid)
            if tid and r['club_name'] not in fc_clubs_of[tid]:
                fc_clubs_of[tid].append(r['club_name'])
    for lid in TOP5:
        pairs, upd, total = [], 0, 0
        for tid in lg_teams[lid]:
            if tid not in P:
                continue
            for p in P[tid]:
                total += 1
                cands = by_name.get(IP.raw(p['name']), [])
                cands = [r for r in cands if abs((i(r['age'], 0) + YEARS) - p.get('age', 0)) <= 1] or ([] if len(cands) != 1 else cands)
                if not cands:
                    sur = IP.raw(p['name'].split()[-1])
                    for club in fc_clubs_of.get(tid, []):
                        cc = [r for r in by_club_surname.get((club, sur), []) if abs((i(r['age'], 0) + YEARS) - p.get('age', 0)) <= 1]
                        if len(cc) == 1:
                            cands = cc; break
                if not cands:
                    continue
                r = max(cands, key=lambda r: i(r['overall'], 0))
                fcp = to_player(r)
                pairs.append((p['overall'], fcp['overall']))
                p['overall'], p['potential'] = fcp['overall'], fcp['potential']
                if fcp.get('attrs'):
                    p['attrs'] = fcp['attrs']
                if p.get('position') in ('CB', 'CM', 'ST') or not p.get('position'):
                    p['position'] = fcp['position']  # la posición fina de EA es mejor que la genérica
                if FC_LEAGUE.get(r['league_id']) == lid and team_for(r['club_name'], lid) == tid and fcp.get('num'):
                    p['num'] = fcp['num']
                p['name'] = fcp['name']
                p['fc'] = True
                upd += 1
        # reescalar los no encontrados con una recta ajustada a los encontrados
        if len(pairs) > 30:
            xs, ys = zip(*pairs)
            mx, my = statistics.mean(xs), statistics.mean(ys)
            b = sum((x - mx) * (y - my) for x, y in pairs) / (sum((x - mx) ** 2 for x in xs) or 1)
            a = my - b * mx
            for tid in lg_teams[lid]:
                for p in P.get(tid, []):
                    if not p.get('fc'):
                        gap = p['potential'] - p['overall']
                        p['overall'] = int(round(max(45, min(92, a + b * p['overall']))))
                        p['potential'] = min(95, p['overall'] + gap)
            stats[lid] = (upd, total, round(a, 1), round(b, 2))
        for tid in lg_teams[lid]:
            if tid in P:
                P[tid].sort(key=lambda p: -p['overall'])

    print('Plantillas completas desde EA FC:')
    for lid, names in sorted(report.items()):
        n = len(lg_teams[lid])
        print(f'  {lid:4} {len(names):2}/{n} equipos' + (f'  ({", ".join(names)})' if len(names) < n and len(names) <= 8 else ''))
    if unmatched:
        print('  Clubes del CSV sin pareja:', ', '.join(unmatched))
    print('5 grandes (clubes 2026/27 con medias de EA):')
    for lid, (u, t, a, b) in stats.items():
        print(f'  {lid:3} {u}/{t} jugadores con media real de EA · resto reescalado (media_EA ≈ {a} + {b}·estimada)')
    for tid in ('RMA', 'MCY', 'BSC', 'IDV', 'CCO'):
        if tid in P:
            print(f'  {tid}:', ', '.join(f"{p['name']} {p['position']} {p['overall']}" for p in P[tid][:7]))
    if dry:
        print('(simulación: no se ha guardado nada)'); return
    data['source'] = 'EA FC 26 (sept. 2025) + estadísticas 2026/27 + transfermarkt-datasets (CC0)'
    json.dump(data, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'💾 Guardado: {len(P)} equipos con plantilla real')


if __name__ == '__main__':
    main()
