#!/usr/bin/env python3
"""
Importa la base de datos oficial de EA FC 27 (players.csv del dataset "EA SPORTS FC 27 Player Ratings").

Uso:
  python3 tools/import_fc27.py RUTA/fc27/players.csv [RUTA/FC26_*.csv] [--dry-run]

- Para cada club del juego que aparece en FC 27: plantilla completa con media, posición y atributos de EA.
- EA agrupa a muchos clubes sudamericanos en "CONMEBOL Libertadores/Sudamericana": se emparejan con los
  equipos de las ligas sudamericanas del juego.
- FC 27 no trae potencial ni dorsales: se toman del FC 26 (si se pasa) cuando el jugador aparece; si no,
  el potencial se calcula por edad y el dorsal lo asigna el juego.
- Los clubes que no aparecen en FC 27 conservan la plantilla que ya tenían.
"""
import csv, json, os, sys, collections, datetime, difflib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import import_players as IP  # noqa: E402

ROOT = IP.ROOT
LEAGUE = {'Premier League': 'PL', 'EFL Championship': 'CH', 'LALIGA EA SPORTS': 'LL', 'Serie A Enilive': 'SA', 'Bundesliga': 'BL', "Ligue 1 McDonald's": 'L1',
          'Liga Portugal': 'PPL', 'Eredivisie': 'ERE', '1A Pro League': 'BEL', 'Trendyol Süper Lig': 'TUR', 'Scottish Premiership': 'SCO',
          'Liga BBVA MX': 'LMX', 'LPF': 'LPF', 'ROSHN Saudi League': 'SPL', 'Liga Colombia': 'COL', 'Liga do Brasil': 'BRA',
          'LALIGA HYPERMOTION': 'LL2', 'Serie BKT': 'SB2', 'Bundesliga 2': 'BL2', '3. Liga': 'BL3', 'Ligue 2 BKT': 'L2', 'EFL League One': 'EL1',
          'EFL League Two': 'EL2', 'MLS': 'MLS', 'Ö. Bundesliga': 'AUT', 'Brack Super League': 'SUI', 'Metropolitan Division': 'DEN', 'Eliteserien': 'NOR',
          'Allsvenskan': 'SWE', 'Ekstraklasa': 'POL', 'SUPERLIGA': 'ROU', 'K League 1': 'KOR', 'CSL': 'CHN', 'Isuzu UTE A League': 'AUS', 'ISL': 'IND',
          "SSE Airtricity Men's Premier Division": 'IRL'}
CONMEBOL = {'CONMEBOL Libertadores', 'CONMEBOL Sudamericana'}
SA_LEAGUES = ['LP', 'SB', 'COL', 'CHI', 'URU', 'PER', 'PAR', 'BOL', 'VEN', 'BRA', 'LPF']
ALIAS = {'Atl. Nacional': 'Atlético Nacional', 'Argentinos Jrs.': 'Argentinos Juniors', 'Bergamo Calcio': 'Atalanta', 'Atlético de Madrid': 'Atlético Madrid',
         'KRC Genk': 'Genk', 'R. Union St.-G.': 'Union Saint-Gilloise', 'Royal Antwerp FC': 'Antwerp', 'STVV': 'Sint-Truiden', 'IDV': 'Independiente del Valle',
         'UCV FC': 'Universidad Central', 'City Torque': 'Montevideo City Torque', 'Dep. Cuenca': 'Deportivo Cuenca', 'Puerto Cabello': 'Academia Puerto Cabello',
         'R. Racing Club': 'Racing de Santander', 'RC Deportivo': 'Deportivo de La Coruña', 'Defensa': 'Defensa y Justicia', "Newell's": "Newell's Old Boys",
         'Club Atlético Gimnasia y Esgrima': 'Gimnasia de Mendoza', 'Gimnasia': 'Gimnasia La Plata', 'Asociación Atlética Estudiantes': 'Estudiantes de Río Cuarto', 'Pumas': 'Pumas UNAM', 'ESTAC Troyes': 'Troyes', 'LOSC Lille': 'Lille', 'OL': 'Lyon', 'OM': 'Marseille',
         'Stade Brestois 29': 'Brest', 'Man Utd': 'Manchester United', 'Spurs': 'Tottenham', 'Latium': 'Lazio', 'Lombardia FC': 'Inter', 'Çaykur Rizespor': 'Rizespor',
         'N.E.C. Nijmegen': 'NEC', 'Uni. Católica': 'Universidad Católica'}
NAT_COUNTRY = {'EC': 'Ecuador', 'CL': 'Chile', 'CO': 'Colombia', 'UY': 'Uruguay', 'PE': 'Peru', 'PY': 'Paraguay', 'BO': 'Bolivia', 'VE': 'Venezuela', 'BR': 'Brazil', 'AR': 'Argentina'}
SQUAD_MAX = 28
SEASON_START = datetime.date(2026, 7, 1)


def i(v, d=None):
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return d


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if not args:
        print(__doc__); sys.exit(1)
    dry = '--dry-run' in sys.argv
    rows = [r for r in csv.DictReader(open(args[0], encoding='utf-8')) if r['gender'] == "Men's Football"]
    fc26 = collections.defaultdict(list)
    if len(args) > 1:
        for r in csv.DictReader(open(args[1], encoding='utf-8')):
            fc26[(IP.raw(r['long_name'].split()[0] if r['long_name'] else ''), r['dob'][:10])].append(r)
            fc26[('*', r['dob'][:10] + IP.raw(r['short_name'].split('. ')[-1]))].append(r)

    leagues = json.load(open(os.path.join(ROOT, 'src/data/leagues.json'), encoding='utf-8'))
    lg_teams, lg_of = {}, {}
    for c in leagues['continents']:
        for co in c['countries']:
            for lg in co['leagues']:
                lg_teams[lg['id']] = {t['id']: t for t in lg['teams']}
                for t in lg['teams']:
                    lg_of[t['id']] = lg['id']
    idx = IP.team_index()
    leagues_country = {lg['id']: lg['country'] for c in leagues['continents'] for co in c['countries'] for lg in co['leagues']}

    def team_for(name, lids, cutoff=0.72):
        name = ALIAS.get(name, name)
        c = idx['exact'].get(IP.raw(name)) or idx['loose'].get(IP.norm(name)) or []
        c = [t for t in c if lg_of.get(t) in lids]
        if c:
            return c[0]
        pool = {}
        for lid in lids:
            for t in lg_teams.get(lid, {}).values():
                pool[IP.norm(t['name'])] = t['id']
                if t.get('shortName') and len(t['shortName']) > 3:
                    pool.setdefault(IP.norm(t['shortName']), t['id'])
        close = difflib.get_close_matches(IP.norm(name), [k for k in pool if k], n=1, cutoff=cutoff)
        return pool[close[0]] if close else None

    def age_of(bd):
        try:
            d = datetime.date.fromisoformat(bd[:10])
            return SEASON_START.year - d.year - ((SEASON_START.month, SEASON_START.day) < (d.month, d.day))
        except ValueError:
            return 25

    def to_player(r):
        pos = IP.pos_of(r['position'])
        ovr = i(r['overall_rating'], 60)
        age = age_of(r['birthdate'])
        name = r['common_name'].strip() or f"{r['first_name'].split()[0] if r['first_name'] else ''} {r['last_name']}".strip()
        # potencial y dorsal del FC 26 si el jugador está
        old = fc26.get((IP.raw(r['first_name'].split()[0] if r['first_name'] else ''), r['birthdate'][:10])) or fc26.get(('*', r['birthdate'][:10] + IP.raw(r['last_name'].split()[-1] if r['last_name'] else '')))
        pot = None; num = None
        if old:
            o = old[0]
            pot = max(ovr, i(o['potential'], ovr) + (1 if age <= 21 else 0))
            if IP.norm(o['club_name']) == IP.norm(r['club']) or IP.raw(o['club_name']) == IP.raw(r['club']):
                num = i(o['club_jersey_number'])
        if pot is None:
            pot = ovr + (11 if age <= 19 else 8 if age <= 21 else 5 if age <= 23 else 2 if age <= 26 else 0)
        keys = ['goalkeeping_diving', 'goalkeeping_handling', 'goalkeeping_kicking', 'goalkeeping_reflexes', 'movement_sprint_speed', 'goalkeeping_positioning'] if pos == 'GK' \
            else ['pace', 'shooting', 'passing', 'dribbling', 'defending', 'physicality']
        attrs = [i(r.get(k)) for k in keys]
        p = {'name': name, 'position': pos, 'age': age, 'overall': ovr, 'potential': min(95, pot), 'nat': IP.nat_of(r['nationality']), 'fc': True, 'fc27': True}
        if all(a is not None for a in attrs):
            p['attrs'] = attrs
        if num:
            p['num'] = num
        return {k: v for k, v in p.items() if v is not None}

    clubs = collections.defaultdict(list)
    for r in rows:
        if r['league'] in LEAGUE or r['league'] in CONMEBOL:
            clubs[(r['league'], r['club'])].append(r)
    path = os.path.join(ROOT, 'src/data/players.json')
    data = json.load(open(path, encoding='utf-8'))
    P = data['players']
    done = collections.defaultdict(list); unmatched = []
    assigned = set()
    def exactness(item):
        (league, club), _ = item
        n = ALIAS.get(club, club)
        return 0 if (idx['exact'].get(IP.raw(n)) or idx['loose'].get(IP.norm(n))) else 1
    for (league, club), rs in sorted(clubs.items(), key=exactness):
        lids = SA_LEAGUES if league in CONMEBOL else [LEAGUE[league]]
        if league in CONMEBOL:  # el país del club se deduce de la nacionalidad mayoritaria de la plantilla
            top = collections.Counter(IP.nat_of(r['nationality']) for r in rs).most_common(1)
            country = NAT_COUNTRY.get(top[0][0]) if top else None
            by_country = [l for l in SA_LEAGUES if lg_teams.get(l) and next(iter(lg_teams[l].values()), {}) and leagues_country.get(l) == country]
            if by_country:
                lids = by_country
        tid = team_for(club, lids, 0.8 if league in CONMEBOL else 0.72)
        if not tid or tid in assigned:
            unmatched.append(f'{league}: {club}'); continue
        assigned.add(tid)
        ps = sorted((to_player(r) for r in rs), key=lambda p: -p['overall'])
        gks = [p for p in ps if p['position'] == 'GK'][:3]
        rest = [p for p in ps if p not in gks][:SQUAD_MAX - len(gks)]
        squad = sorted(gks + rest, key=lambda p: -p['overall'])
        if len(squad) < 15:
            continue
        P[tid] = [{'id': k + 1, **p} for k, p in enumerate(squad)]
        done[lg_of[tid]].append(lg_teams[lg_of[tid]][tid]['name'])

    print('Plantillas EA FC 27 (temporada 2026/27):')
    for lid in sorted(done, key=lambda l: list(lg_teams).index(l)):
        n = len(lg_teams[lid])
        names = done[lid]
        missing = [t['name'] for tid, t in lg_teams[lid].items() if t['name'] not in names]
        print(f'  {lid:4} {len(names):2}/{n}' + (f'  · siguen con datos anteriores: {", ".join(missing)}' if missing and len(missing) <= 6 else f'  · ({len(missing)} con datos anteriores)' if missing else ''))
    if unmatched:
        print('  Clubes de FC 27 sin pareja en el juego:', '; '.join(sorted(unmatched)))
    for tid in ('RMA', 'MCY', 'BSC', 'EME', 'LDU', 'BOC'):
        if tid in P and P[tid] and P[tid][0].get('fc'):
            print(f'  {tid}:', ', '.join(f"{p['name']} {p['position']} {p['overall']}" + (f"#{p['num']}" if p.get('num') else '') for p in P[tid][:7]))
    if dry:
        print('(simulación: no se ha guardado nada)'); return
    data['source'] = 'EA FC 27 (sept. 2026) + EA FC 26 + estadísticas 2026/27 + transfermarkt-datasets (CC0)'
    json.dump(data, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'💾 Guardado: {len(P)} equipos con plantilla real')


if __name__ == '__main__':
    main()
