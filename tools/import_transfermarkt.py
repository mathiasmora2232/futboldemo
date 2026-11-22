#!/usr/bin/env python3
"""
Importa plantillas reales desde transfermarkt-datasets (CC0, github.com/dcaribou/transfermarkt-datasets).

Descarga (sin cuenta):
  https://pub-e682421888d945d684bcae8890b0ec20.r2.dev/data/players.csv.gz
  https://pub-e682421888d945d684bcae8890b0ec20.r2.dev/data/clubs.csv.gz
Uso:
  python3 tools/import_transfermarkt.py CARPETA_CON_players.csv_Y_clubs.csv [--dry-run]

Transfermarkt no da medias: se calculan dentro de cada liga a partir del valor de mercado
(el más valioso de la liga queda arriba según el nivel de esa liga) y el potencial según la edad.
"""
import csv, json, math, os, sys, datetime, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import import_players as IP  # noqa: E402

ROOT = IP.ROOT
# competición de Transfermarkt -> id de liga del juego
TM_LEAGUE = {'GB1': 'PL', 'GB2': 'CH', 'ES1': 'LL', 'IT1': 'SA', 'L1': 'BL', 'FR1': 'L1', 'PO1': 'PPL', 'NL1': 'ERE', 'BE1': 'BEL', 'TR1': 'TUR',
             'SC1': 'SCO', 'MEX1': 'LMX', 'ARG1': 'LPF', 'BRA1': 'BRA', 'COL1': 'COL', 'SA1': 'SPL', 'CLPD': 'CHI', 'URU1': 'URU', 'TDeA': 'PER',
             'PR1A': 'PAR', 'BO1A': 'BOL', 'VZ1L': 'VEN', 'EL1A': 'LP'}
SQUAD_MAX = 28
# código de club de Transfermarkt -> nombre del equipo en el juego (cuando no casan solos)
TM_ALIAS = {
    'as-rom': 'Roma', 'lazio-rom': 'Lazio', 'genua-cfc': 'Genoa', 'como-1907': 'Como', 'parma-calcio-1913': 'Parma',
    'espanyol-barcelona': 'Espanyol', 'real-betis-sevilla': 'Real Betis', 'losc-lille': 'Lille', 'stade-brest-29': 'Brest',
    'gd-estoril-praia': 'Estoril', 'vitoria-guimaraes-sc': 'Vitória SC', 'ajax-amsterdam': 'Ajax', 'feyenoord-rotterdam': 'Feyenoord',
    'fc-twente-enschede': 'Twente', 'sbv-excelsior-rotterdam': 'Excelsior', 'krc-genk': 'Genk', 'royal-antwerpen-fc': 'Antwerp',
    'oud-heverlee-leuven': 'OH Leuven', 'fcv-dender-eh': 'Dender', 'besiktas-istanbul': 'Beşiktaş', 'caykur-rizespor': 'Rizespor',
    'heart-of-midlothian-fc': 'Hearts', 'unam-pumas': 'Pumas UNAM', 'al-ahli-dschidda': 'Al-Ahli', 'rionegro-aguilas': 'Águilas Doradas',
    'flamengo-rio-de-janeiro': 'Flamengo', 'se-palmeiras-sao-paulo': 'Palmeiras', 'gremio-porto-alegre': 'Grêmio', 'mirassol-futebol-clube-sp-': 'Mirassol',
    'corinthians-sao-paulo': 'Corinthians', 'club-athletico-paranaense': 'Athletico Paranaense',
    'club-atletico-river-plate': 'River Plate', 'club-atletico-san-lorenzo-de-almagro': 'San Lorenzo', 'club-estudiantes-de-la-plata': 'Estudiantes',
    'club-atletico-talleres': 'Talleres', 'club-atletico-tigre': 'Tigre', 'club-atletico-platense': 'Platense', 'club-atletico-banfield': 'Banfield',
    'club-atletico-aldosivi': 'Aldosivi', 'club-atletico-sarmiento-junin-': 'Sarmiento', 'instituto-ac-cordoba': 'Instituto',
    'ca-huracan': 'Huracán', 'club-atletico-lanus': 'Lanús', 'ca-union-santa-fe': 'Unión de Santa Fe', 'club-atletico-union-santa-fe': 'Unión de Santa Fe',
    'cd-godoy-cruz-antonio-tomba': 'Godoy Cruz', 'club-deportivo-godoy-cruz-antonio-tomba': 'Godoy Cruz', 'club-atletico-huracan': 'Huracán', 'club-atletico-union': 'Unión de Santa Fe', 'club-atletico-san-martin-sj-': 'San Martín de San Juan', 'club-atletico-san-martin-san-juan-': 'San Martín de San Juan', 'atletico-huila': 'Atlético Huila',
}


def main():
    folder = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith('--') else None
    if not folder:
        print(__doc__); sys.exit(1)
    dry = '--dry-run' in sys.argv
    leagues = json.load(open(os.path.join(ROOT, 'src/data/leagues.json'), encoding='utf-8'))
    lg_of_team, lg_info, lg_teams = {}, {}, {}
    for c in leagues['continents']:
        for co in c['countries']:
            for lg in co['leagues']:
                lg_info[lg['id']] = lg
                lg_teams[lg['id']] = {}
                for t in lg['teams']:
                    lg_of_team[t['id']] = lg['id']
                    lg_teams[lg['id']][t['id']] = t
    clubs = {r['club_id']: r for r in csv.DictReader(open(os.path.join(folder, 'clubs.csv'), encoding='utf-8'))}
    newest = max(int(r['last_season'] or 0) for r in csv.DictReader(open(os.path.join(folder, 'players.csv'), encoding='utf-8')))
    idx = IP.team_index()
    country_of = {lid: lg['country'] for lid, lg in lg_info.items()}

    # 1) agrupar jugadores actuales por club de Transfermarkt
    by_club = {}
    for r in csv.DictReader(open(os.path.join(folder, 'players.csv'), encoding='utf-8')):
        if str(r['last_season']) != str(newest) or not r['current_club_id']:
            continue
        by_club.setdefault(r['current_club_id'], []).append(r)

    # 2) emparejar cada club con un equipo del juego (solo dentro de su liga)
    matched, unmatched = {}, []
    for cid, players in by_club.items():
        comp = players[0]['current_club_domestic_competition_id']
        lid = TM_LEAGUE.get(comp)
        if not lid or lid not in lg_info:
            continue
        cl = clubs.get(cid, {})
        code = cl.get('club_code') or ''
        names = ([TM_ALIAS[code]] if code in TM_ALIAS else []) + [players[0]['current_club_name'], cl.get('name', ''), code.replace('-', ' ')]
        tid = None
        for n in names:
            if not n:
                continue
            cands = idx['exact'].get(IP.raw(n)) or idx['loose'].get(IP.norm(n)) or []
            cands = [t for t in cands if lg_of_team.get(t) == lid]
            if not cands:
                import difflib
                pool = {IP.norm(t['name']): t['id'] for t in lg_teams[lid].values()}
                for t in lg_teams[lid].values():
                    pool.setdefault(IP.norm(t.get('shortName') or ''), t['id'])
                close = difflib.get_close_matches(IP.norm(n), [k for k in pool if k], n=1, cutoff=0.72)
                cands = [pool[close[0]]] if close else []
            if cands:
                tid = cands[0]; break
        if tid and tid not in matched:
            matched[tid] = (cid, players, lid)
        elif not tid and len(players) >= 15:
            unmatched.append((lid, cl.get('club_code') or players[0]['current_club_name'], len(players)))

    # 3) medias por liga a partir del valor de mercado
    out = {}
    for lid in {m[2] for m in matched.values()}:
        lg = lg_info[lid]
        avg = lg.get('avgOverall', 72)
        vals = [math.log10(max(1e4, float(p['market_value_in_eur'] or 0) or 1e4)) for tid, (cid, ps, l) in matched.items() if l == lid for p in ps]
        mu, sd = statistics.mean(vals), statistics.pstdev(vals) or 1
        for tid, (cid, ps, l) in matched.items():
            if l != lid:
                continue
            rep = lg_teams[lid][tid].get('reputation', 3)
            rows = []
            for p in ps:
                v = float(p['market_value_in_eur'] or 0) or 1e4
                age = IP.age_from_dob(p['date_of_birth']) or 25
                z = (math.log10(max(1e4, v)) - mu) / sd
                ovr = avg - 3 + z * 5.2 + (rep - 3) * 0.8
                if age <= 20: ovr -= 3          # los jóvenes valen por su potencial, no por su nivel actual
                elif age <= 22: ovr -= 1.5
                elif age >= 31: ovr += 1.5      # los veteranos valen poco pero siguen rindiendo
                ovr = int(round(max(48, min(93, ovr))))
                pot = ovr + (11 if age <= 19 else 8 if age <= 21 else 5 if age <= 23 else 2 if age <= 26 else 0)
                rows.append({'name': p['name'].strip(), 'position': IP.pos_of(p['sub_position'] or p['position']), 'age': age,
                             'overall': ovr, 'potential': min(95, pot), 'nat': IP.nat_of(p['country_of_citizenship']), '_v': v})
            # plantilla: los más valiosos, asegurando 3 porteros
            rows.sort(key=lambda x: -x['_v'])
            gks = [x for x in rows if x['position'] == 'GK'][:3]
            rest = [x for x in rows if x not in gks][:SQUAD_MAX - len(gks)]
            squad = sorted(gks + rest, key=lambda x: -x['overall'])
            if len(squad) < 16:
                continue
            out[tid] = [{'id': i + 1, **{k: v for k, v in x.items() if k != '_v' and (k != 'nat' or v)}} for i, x in enumerate(squad)]

    # informe
    per_lg = {}
    for tid in out:
        per_lg.setdefault(lg_of_team[tid], []).append(tid)
    print(f'Datos de Transfermarkt: temporada {newest}')
    for lid in sorted(per_lg, key=lambda l: list(lg_info).index(l)):
        n = len(lg_teams[lid]); got = len(per_lg[lid])
        missing = [lg_teams[lid][t]['name'] for t in lg_teams[lid] if t not in out]
        print(f'  {lid:4} {lg_info[lid]["name"][:26]:26} {got:2}/{n} equipos' + (f'  · sin datos: {", ".join(missing)}' if missing else ''))
    if unmatched:
        print('  Clubes de Transfermarkt sin pareja en el juego (ascendidos/descendidos o nombre distinto):')
        for lid, name, n in sorted(unmatched):
            print(f'     {lid}: {name} ({n})')
    sample = out.get('RMA') or next(iter(out.values()))
    print('  Ejemplo:', ', '.join(f"{p['name']} {p['position']} {p['overall']}" for p in sample[:8]))
    if dry:
        print('(simulación: no se ha guardado nada)'); return
    path = os.path.join(ROOT, 'src/data/players.json')
    data = json.load(open(path, encoding='utf-8'))
    data['players'].update(out)
    data['source'] = f'transfermarkt-datasets (CC0), temporada {newest}'
    json.dump(data, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'💾 {len(out)} plantillas reales guardadas en src/data/players.json ({len(data["players"])} equipos en total)')


if __name__ == '__main__':
    main()
