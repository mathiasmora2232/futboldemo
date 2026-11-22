#!/usr/bin/env python3
"""
Importa las plantillas descargadas de Wikipedia (data/players/wiki_<LIGA>.csv, ver fetch_wiki_squads.py).

Uso:
  python3 tools/import_wiki.py LIGA [LIGA…] --fc27 RUTA/players.csv --fc26 RUTA/FC26.csv --tm CARPETA_TM [--dry-run] [--all]

- Cada jugador se busca por nombre en EA FC 27, EA FC 26 y Transfermarkt (en cualquier club): si aparece,
  se usan su media, potencial, edad, posición exacta y atributos.
- Si no aparece, la media se estima con el nivel de la liga, la reputación del club y el dorsal
  (1-11 suelen ser titulares; 30+ juveniles) y la posición genérica de Wikipedia (GK/DF/MF/FW) se reparte.
- No toca los clubes que ya tienen plantilla de EA FC 27 (salvo --all).
"""
import csv, json, os, sys, collections, datetime, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import import_players as IP  # noqa: E402

ROOT = IP.ROOT
SEASON = datetime.date(2026, 7, 1)
SPREAD = {'DF': ['CB', 'RB', 'CB', 'LB', 'CB', 'RB', 'LB', 'CB'], 'MF': ['CM', 'CDM', 'CAM', 'CM', 'RW', 'LW', 'CDM', 'CM', 'CAM'], 'FW': ['ST', 'LW', 'RW', 'ST', 'ST']}


def opt(name):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else None


def age_at(dob):
    try:
        d = datetime.date.fromisoformat(dob[:10])
        return SEASON.year - d.year - ((SEASON.month, SEASON.day) < (d.month, d.day))
    except (ValueError, TypeError):
        return None


def build_index():
    """nombre normalizado -> lista de {ovr, pot, age, pos, attrs, nat, src}"""
    ix = collections.defaultdict(list)
    def add(names, rec):
        for n in names:
            if n:
                k = IP.raw(n)
                if k and rec not in ix[k]:
                    ix[k].append(rec)
    p27 = opt('--fc27')
    if p27:
        for r in csv.DictReader(open(p27, encoding='utf-8')):
            if r['gender'] != "Men's Football":
                continue
            pos = IP.pos_of(r['position'])
            keys = ['goalkeeping_diving', 'goalkeeping_handling', 'goalkeeping_kicking', 'goalkeeping_reflexes', 'movement_sprint_speed', 'goalkeeping_positioning'] if pos == 'GK' \
                else ['pace', 'shooting', 'passing', 'dribbling', 'defending', 'physicality']
            try:
                attrs = [int(r[k]) for k in keys]
            except (ValueError, KeyError):
                attrs = None
            ovr, age = int(r['overall_rating']), age_at(r['birthdate']) or 25
            rec = {'ovr': ovr, 'pot': None, 'age': age, 'pos': pos, 'attrs': attrs, 'nat': IP.nat_of(r['nationality']), 'src': 'fc27'}
            first = r['first_name'].split()[0] if r['first_name'] else ''
            add([r['common_name'], f"{first} {r['last_name']}", f"{r['first_name']} {r['last_name']}", r['last_name'] if len(r['last_name']) > 7 else ''], rec)
    p26 = opt('--fc26')
    if p26:
        for r in csv.DictReader(open(p26, encoding='utf-8')):
            pos = IP.pos_of((r['player_positions'] or 'CM').split(',')[0].strip())
            keys = ['goalkeeping_diving', 'goalkeeping_handling', 'goalkeeping_kicking', 'goalkeeping_reflexes', 'goalkeeping_speed', 'goalkeeping_positioning'] if pos == 'GK' \
                else ['pace', 'shooting', 'passing', 'dribbling', 'defending', 'physic']
            try:
                attrs = [int(float(r[k])) for k in keys]
            except (ValueError, KeyError):
                attrs = None
            rec = {'ovr': int(r['overall']), 'pot': int(r['potential']), 'age': int(r['age']) + 1, 'pos': pos, 'attrs': attrs, 'nat': IP.nat_of(r['nationality_name']), 'src': 'fc26'}
            parts = r['long_name'].split()
            names = [r['long_name'], r['short_name']]
            if len(parts) >= 2:
                names.append(parts[0] + ' ' + parts[-1])
            if '. ' in r['short_name'] and parts:
                names.append(parts[0] + ' ' + r['short_name'].split('. ', 1)[1])
            add(names, rec)
    tm = opt('--tm')
    if tm:
        for r in csv.DictReader(open(os.path.join(tm, 'players.csv'), encoding='utf-8')):
            if int(r['last_season'] or 0) < 2024:
                continue
            add([r['name']], {'ovr': None, 'pot': None, 'age': age_at(r['date_of_birth']), 'pos': IP.pos_of(r['sub_position'] or r['position']),
                              'attrs': None, 'nat': IP.nat_of(r['country_of_citizenship']), 'src': 'tm'})
    return ix


def main():
    lids = [a for a in sys.argv[1:] if not a.startswith('--') and a not in (opt('--fc27'), opt('--fc26'), opt('--tm'))]
    dry, all_ = '--dry-run' in sys.argv, '--all' in sys.argv
    ix = build_index()
    leagues = json.load(open(os.path.join(ROOT, 'src/data/leagues.json'), encoding='utf-8'))
    info = {lg['id']: lg for c in leagues['continents'] for co in c['countries'] for lg in co['leagues']}
    path = os.path.join(ROOT, 'src/data/players.json')
    data = json.load(open(path, encoding='utf-8'))
    P = data['players']
    for lid in lids:
        f = os.path.join(ROOT, 'data', 'players', f'wiki_{lid}.csv')
        if not os.path.exists(f) or lid not in info:
            print(f'{lid}: sin archivo {os.path.relpath(f, ROOT)}'); continue
        lg = info[lid]
        teams = {t['name']: t for t in lg['teams']}
        by_club = collections.defaultdict(list)
        for r in csv.DictReader(open(f, encoding='utf-8')):
            by_club[r['club']].append(r)
        done, stats = 0, collections.Counter()
        for club, rows in by_club.items():
            t = teams.get(club)
            if not t or len(rows) < 15:
                continue
            if not all_ and P.get(t['id']) and P[t['id']][0].get('fc27'):
                continue
            rng = random.Random('wiki:' + t['id'])
            team_avg = lg.get('avgOverall', 66) + (t.get('reputation', 3) - 3) * 2.6
            cycle = collections.Counter()
            squad, seen = [], set()
            nat_country = lg['country']
            for r in rows:
                name = r['nombre'].strip()
                if name in seen:
                    continue
                seen.add(name)
                gen = (r['posicion'] or 'MF').upper()[:2]
                nat = IP.nat_of(r['nacionalidad']) or None
                cands = ix.get(IP.raw(name), [])
                if len(cands) > 1 and nat:
                    cands = [c for c in cands if c['nat'] == nat] or cands
                # coherencia: la posición de la fuente debe ser compatible con la de Wikipedia
                grp = {'GK': 'GK', 'DF': 'DEF', 'MF': 'MID', 'FW': 'ATT'}.get(gen)
                POSG = {'GK': 'GK', 'RB': 'DEF', 'CB': 'DEF', 'LB': 'DEF', 'CDM': 'MID', 'CM': 'MID', 'CAM': 'MID', 'RW': 'ATT', 'LW': 'ATT', 'ST': 'ATT'}
                cands = [c for c in cands if not grp or c['pos'] is None or POSG.get(c['pos']) == grp or (grp != 'GK' and POSG.get(c['pos']) != 'GK')]
                best = None
                for src in ('fc27', 'fc26', 'tm'):
                    cs = [c for c in cands if c['src'] == src and (c['ovr'] is None or abs(c['ovr'] - team_avg) <= 9)]
                    if len(cs) == 1 or (cs and src != 'tm'):
                        best = max(cs, key=lambda c: c['ovr'] or 0); break
                num = int(r['dorsal']) if (r.get('dorsal') or '').isdigit() else None
                if gen == 'GK':
                    pos = 'GK'
                elif best and best['pos']:
                    pos = best['pos']
                else:
                    lst = SPREAD.get(gen, SPREAD['MF']); pos = lst[cycle[gen] % len(lst)]; cycle[gen] += 1
                age = (best or {}).get('age')
                if not age:
                    age = rng.randint(17, 20) if num and num >= 30 else rng.randint(20, 33)
                if best and best['ovr']:
                    ovr = best['ovr']; pot = best['pot'] or (ovr + (11 if age <= 19 else 8 if age <= 21 else 5 if age <= 23 else 2 if age <= 26 else 0))
                    stats[best['src']] += 1
                else:
                    role = 1.5 if num and num <= 11 else -5.5 if num and num >= 30 else -1.5
                    if gen == 'GK' and num not in (1, 12, 13) and num and num != 1:
                        role -= 2
                    if age <= 20:
                        role -= 3
                    elif age >= 33:
                        role -= 1
                    ovr = int(round(max(48, min(84, rng.gauss(team_avg + role, 2.2)))))
                    pot = ovr + (rng.randint(8, 16) if age <= 19 else rng.randint(4, 10) if age <= 22 else rng.randint(0, 5) if age <= 25 else 0)
                    stats['estimada'] += 1
                p = {'name': name, 'position': pos, 'age': age, 'overall': ovr, 'potential': min(94, max(ovr, pot))}
                if nat or (best and best['nat']):
                    p['nat'] = nat or best['nat']
                if num:
                    p['num'] = num
                if best and best.get('attrs'):
                    p['attrs'] = best['attrs']
                p['wiki'] = True
                squad.append(p)
            gks = [p for p in squad if p['position'] == 'GK'][:3]
            rest = [p for p in squad if p not in gks][:28 - len(gks)]
            squad = sorted(gks + rest, key=lambda p: -p['overall'])
            P[t['id']] = [{'id': k + 1, **p} for k, p in enumerate(squad)]
            done += 1
        tot = sum(stats.values()) or 1
        print(f"{lid} {lg['name']}: {done} plantillas · medias: " + ', '.join(f'{k} {v} ({round(v / tot * 100)}%)' for k, v in stats.most_common()))
    for tid in ('EME', 'BSC', 'CCO', 'PEN', 'ALI', 'OLI', 'STR', 'CAR'):
        if tid in P and P[tid] and P[tid][0].get('wiki'):
            print(f'  {tid}:', ', '.join(f"{p['name']} {p['position']} {p['overall']}" for p in P[tid][:6]))
    if dry:
        print('(simulación: no se ha guardado nada)'); return
    json.dump(data, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'💾 Guardado: {len(P)} equipos con plantilla real')


if __name__ == '__main__':
    main()
