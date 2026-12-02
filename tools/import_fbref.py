#!/usr/bin/env python3
"""
Plantillas actuales de las 5 grandes ligas a partir de un CSV de estadísticas de temporada (formato FBref:
Player, Nation, Pos, Squad, Comp, Age, Born, MP, Starts, Min, Gls, Ast…), cruzado con transfermarkt-datasets
para la posición exacta, la nacionalidad, la edad y el valor de mercado.

Uso:
  python3 tools/import_fbref.py players_data_light-2026_2027.csv CARPETA_TRANSFERMARKT [--dry-run]

- Plantilla = jugadores que han jugado esta temporada en el club (fichajes de verano incluidos)
  + los que Transfermarkt sitúa en el club y no han jugado en ningún otro (suplentes, lesionados).
- Media: valor de mercado relativo a la liga (como import_transfermarkt.py) ajustado por cuánto juega
  esta temporada (titulares indiscutibles suben, los que no cuentan bajan) y su producción (goles+asist.).
"""
import csv, json, math, os, sys, statistics, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import import_players as IP  # noqa: E402

ROOT = IP.ROOT
COMP = {'eng Premier League': 'PL', 'es La Liga': 'LL', 'it Serie A': 'SA', 'fr Ligue 1': 'L1', 'de Bundesliga': 'BL'}
TM_COMP = {'PL': 'GB1', 'LL': 'ES1', 'SA': 'IT1', 'L1': 'FR1', 'BL': 'L1'}
FB_POS = {'GK': 'GK', 'DF': 'CB', 'MF': 'CM', 'FW': 'ST'}
NAT2 = {'eng': 'EN', 'sct': 'GB', 'wls': 'GB', 'nir': 'GB'}
SQUAD_MAX = 28


def num(v, d=0.0):
    try:
        return float(str(v).replace(',', ''))
    except ValueError:
        return d


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if len(args) < 2:
        print(__doc__); sys.exit(1)
    fb_path, tm_dir = args
    dry = '--dry-run' in sys.argv
    leagues = json.load(open(os.path.join(ROOT, 'src/data/leagues.json'), encoding='utf-8'))
    lg_info, lg_teams, lg_of = {}, {}, {}
    for c in leagues['continents']:
        for co in c['countries']:
            for lg in co['leagues']:
                lg_info[lg['id']] = lg; lg_teams[lg['id']] = {t['id']: t for t in lg['teams']}
                for t in lg['teams']:
                    lg_of[t['id']] = lg['id']
    idx = IP.team_index()

    def team_for(name, lid):
        c = idx['exact'].get(IP.raw(name)) or idx['loose'].get(IP.norm(name)) or []
        c = [t for t in c if lg_of.get(t) == lid]
        return c[0] if c else None

    # Transfermarkt: índice por nombre
    tm = list(csv.DictReader(open(os.path.join(tm_dir, 'players.csv'), encoding='utf-8')))
    newest = max(int(r['last_season'] or 0) for r in tm)
    tm_by_name = collections.defaultdict(list)
    for r in tm:
        tm_by_name[IP.raw(r['name'])].append(r)
    tm_clubs = {r['club_id']: r for r in csv.DictReader(open(os.path.join(tm_dir, 'clubs.csv'), encoding='utf-8'))}

    def tm_match(name, born):
        cands = tm_by_name.get(IP.raw(name), [])
        if len(cands) > 1 and born:
            same = [r for r in cands if (r['date_of_birth'] or '')[:4] == str(int(born))]
            cands = same or cands
        cands.sort(key=lambda r: -int(r['last_season'] or 0))
        return cands[0] if cands else None

    fb = [r for r in csv.DictReader(open(fb_path, encoding='utf-8')) if r['Comp'] in COMP]
    squads = collections.defaultdict(dict)      # team -> nombre -> jugador
    team_mp = collections.Counter()
    played_tm_ids = set()
    unmatched = collections.Counter()
    for r in fb:
        lid = COMP[r['Comp']]
        tid = team_for(r['Squad'], lid)
        if not tid:
            unmatched[(lid, r['Squad'])] += 1; continue
        t = tm_match(r['Player'], num(r['Born'], 0))
        if t:
            played_tm_ids.add(t['player_id'])
        code = (r['Nation'] or '').split(' ')[0]
        nat = NAT2.get(code, code.upper() if len(code) == 2 else None) or (IP.nat_of(t['country_of_citizenship']) if t else None)
        pos = IP.pos_of(t['sub_position']) if t and t['sub_position'] else FB_POS.get((r['Pos'] or 'MF').split(',')[0], 'CM')
        p = squads[tid].get(r['Player'])
        mp, st, mins = num(r['MP']), num(r['Starts']), num(r['Min'])
        if p:  # jugador con varias filas (cambio de club en la misma liga): se suma
            p['mp'] += mp; p['st'] += st; p['min'] += mins; p['ga'] += num(r['G+A']); continue
        squads[tid][r['Player']] = {'name': r['Player'], 'position': pos, 'age': int(num(r['Age'], 25)), 'nat': nat,
                                    'value': num(t['market_value_in_eur']) if t else 0, 'mp': mp, 'st': st, 'min': mins, 'ga': num(r['G+A']), 'played': True}
        team_mp[tid] = max(team_mp[tid], mp)

    # completar con los que Transfermarkt sitúa en el club y no han jugado en ninguna de estas ligas
    tm_team = {}
    for cid, cl in tm_clubs.items():
        lid = next((l for l, c in TM_COMP.items() if c == cl['domestic_competition_id']), None)
        if lid:
            tid = team_for((cl.get('club_code') or '').replace('-', ' '), lid) or team_for(cl['name'], lid)
            if tid:
                tm_team[cid] = tid
    for r in tm:
        if str(r['last_season']) != str(newest) or r['player_id'] in played_tm_ids:
            continue
        tid = tm_team.get(r['current_club_id'])
        if not tid or tid not in squads or r['name'] in squads[tid]:
            continue
        squads[tid][r['name']] = {'name': r['name'], 'position': IP.pos_of(r['sub_position'] or r['position']), 'age': IP.age_from_dob(r['date_of_birth']) or 25,
                                  'nat': IP.nat_of(r['country_of_citizenship']), 'value': num(r['market_value_in_eur']), 'mp': 0, 'st': 0, 'min': 0, 'ga': 0, 'played': False}

    # medias por liga
    out = {}
    for lid in set(lg_of[t] for t in squads):
        avg = lg_info[lid].get('avgOverall', 72)
        vals = [math.log10(p['value']) for t in squads if lg_of[t] == lid for p in squads[t].values() if p['value'] > 0]
        mu, sd = statistics.mean(vals), statistics.pstdev(vals) or 1
        for tid, ps in squads.items():
            if lg_of[tid] != lid:
                continue
            rep = lg_teams[lid][tid].get('reputation', 3)
            games = max(1, team_mp[tid])
            rows = []
            for p in ps.values():
                share = p['min'] / (games * 90)
                if p['value'] > 0:
                    z = (math.log10(p['value']) - mu) / sd
                else:  # sin valor: se estima por lo que juega
                    z = -1.2 + 2.2 * min(1, share)
                ovr = avg - 4 + z * 4.6 + (rep - 3) * 0.6
                ovr += 1.2 if share >= 0.75 else 0.5 if share >= 0.5 else -0.5 if p['played'] and share < 0.15 else -1.0 if not p['played'] else 0
                ovr += min(1.2, p['ga'] / max(1, p['min'] / 90) * 1.5) if p['min'] >= 270 and p['position'] not in ('GK', 'CB') else 0
                age = p['age']
                if age <= 20: ovr -= 2.5
                elif age <= 22: ovr -= 1
                elif age >= 31: ovr += 1.5
                ovr = int(round(max(48, min(93, ovr))))
                pot = ovr + (11 if age <= 19 else 8 if age <= 21 else 5 if age <= 23 else 2 if age <= 26 else 0)
                rows.append({**p, 'overall': ovr, 'potential': min(95, pot), '_k': share * 3 + (math.log10(p['value']) if p['value'] else 4)})
            rows.sort(key=lambda x: -x['_k'])
            gks = [x for x in rows if x['position'] == 'GK'][:3]
            rest = [x for x in rows if x not in gks][:SQUAD_MAX - len(gks)]
            squad = sorted(gks + rest, key=lambda x: -x['overall'])
            out[tid] = [{'id': i + 1, 'name': x['name'], 'position': x['position'], 'age': x['age'], 'overall': x['overall'], 'potential': x['potential'], **({'nat': x['nat']} if x['nat'] else {})}
                        for i, x in enumerate(squad)]

    print('Plantillas 2026/27:')
    for lid in ('PL', 'LL', 'SA', 'BL', 'L1'):
        got = [t for t in out if lg_of[t] == lid]
        miss = [lg_teams[lid][t]['name'] for t in lg_teams[lid] if t not in out]
        print(f'  {lid:3} {len(got):2}/{len(lg_teams[lid])} equipos' + (f' · sin datos: {", ".join(miss)}' if miss else ''))
    if unmatched:
        print('  Clubes del CSV sin pareja:', ', '.join(f'{l}:{n}' for (l, n) in unmatched))
    for tid in ('RMA', 'MCY', 'MUN', 'DEP'):
        if tid in out:
            print(f'  {tid}:', ', '.join(f"{p['name']} {p['position']} {p['overall']}" for p in out[tid][:9]))
    if dry:
        print('(simulación: no se ha guardado nada)'); return
    path = os.path.join(ROOT, 'src/data/players.json')
    data = json.load(open(path, encoding='utf-8'))
    data['players'].update(out)
    data['source'] = 'top 5: estadísticas 2026/27 + transfermarkt-datasets (CC0); resto: transfermarkt-datasets'
    json.dump(data, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'💾 {len(out)} plantillas actualizadas ({len(data["players"])} equipos con plantilla real en total)')


if __name__ == '__main__':
    main()
