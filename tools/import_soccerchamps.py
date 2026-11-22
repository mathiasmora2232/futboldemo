#!/usr/bin/env python3
"""
Importa plantillas exportadas de Soccer Champs (pro datapack): club ID -> jugadores (ID, bandera, posición, nombre).
El club se empareja por su ID del datapack (clubId de leagues.json) y el nombre real del jugador sale de
"datapack all competitions logos/players.csv" (los nombres del juego base son inventados).
Los 11 primeros de cada club son el once titular.

Uso:
  python3 tools/import_soccerchamps.py data/players/soccerchamps/*.txt --fc27 … --fc26 … --tm … [--dry-run] [--all]
"""
import csv, glob, json, os, re, sys, random, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import import_players as IP  # noqa: E402
import import_wiki as W  # noqa: E402

ROOT = IP.ROOT
POS = {'GK': 'GK', 'LB': 'LB', 'RB': 'RB', 'CB': 'CB', 'LWB': 'LB', 'RWB': 'RB', 'DM': 'CDM', 'CM': 'CM', 'AM': 'CAM', 'LM': 'LW', 'RM': 'RW',
       'LW': 'LW', 'RW': 'RW', 'CF': 'ST', 'ST': 'ST', 'SS': 'ST'}
NAT2 = {'en': 'EN', 'gb-eng': 'EN', 'gb-sct': 'GB', 'gb-wls': 'GB'}


def parse_html(text):
    """Página HTML de la web del datapack ("<País> Clubs"): bloques de club con su tabla de jugadores."""
    import html as H
    clubs = []
    parts = re.split(r'<strong>([^<]+)</strong>\s*\|\s*Club ID:\s*(\d+)', text)
    for k in range(1, len(parts) - 2, 3):
        name, cid, body = H.unescape(parts[k]).strip(), int(parts[k + 1]), parts[k + 2]
        players = []
        for m in re.finditer(r'<td class="id-column">\s*(\d+)\s*</td>\s*<td class="nationality-column">.*?alt="([a-z-]+) Flag".*?</td>\s*<td class="position-column">\s*([A-Z]+)\s*</td>\s*<td class="name-column">\s*(.*?)\s*</td>', body, re.S):
            players.append({'id': int(m.group(1)), 'nat': m.group(2), 'pos': m.group(3), 'fake': H.unescape(re.sub('<[^>]+>', '', m.group(4))).strip()})
        clubs.append({'fake': name, 'id': cid, 'players': players})
    return clubs


def parse(path):
    text = open(path, encoding='utf-8').read()
    if '<html' in text[:2000].lower() or '<table' in text:
        return parse_html(text)
    clubs, cur = [], None
    for line in text.splitlines():
        line = line.rstrip()
        m = re.match(r'\s*(.+?)\s*\|\s*Club ID:\s*(\d+)', line)
        if m:
            cur = {'fake': m.group(1), 'id': int(m.group(2)), 'players': []}; clubs.append(cur); continue
        m = re.match(r'\s*(\d+)\s+([a-z-]{2,6})\s+Flag\s+([A-Z]{2,3})\s+(.+)$', line)
        if m and cur:
            cur['players'].append({'id': int(m.group(1)), 'nat': m.group(2), 'pos': m.group(3), 'fake': m.group(4).strip()})
    return clubs


def main():
    files = [a for a in sys.argv[1:] if a.endswith(('.txt', '.md', '.html', '.htm'))]
    files = files or sorted(glob.glob(os.path.join(ROOT, 'data', 'players', 'soccerchamps', '*.*')))
    dry, all_ = '--dry-run' in sys.argv, '--all' in sys.argv
    names = {int(r[0]): r[1].strip() for r in csv.reader(open(os.path.join(ROOT, 'datapack all competitions logos', 'players.csv'), encoding='utf-8')) if r and r[0].isdigit()}
    ix = W.build_index()
    leagues = json.load(open(os.path.join(ROOT, 'src/data/leagues.json'), encoding='utf-8'))
    by_club = {}
    for c in leagues['continents']:
        for co in c['countries']:
            for lg in co['leagues']:
                for t in lg['teams']:
                    if t.get('clubId'):
                        by_club[t['clubId']] = (t, lg)
    path = os.path.join(ROOT, 'src/data/players.json')
    data = json.load(open(path, encoding='utf-8'))
    P = data['players']
    stats, report = collections.Counter(), []
    for f in files:
        for club in parse(f):
            if club['id'] not in by_club or len(club['players']) < 11:
                if club['players']:
                    report.append(f"   (no está en el juego o incompleto: {club['fake']} #{club['id']} · {len(club['players'])} jugadores)")
                continue
            t, lg = by_club[club['id']]
            if not all_ and P.get(t['id']) and P[t['id']][0].get('fc27'):
                report.append(f"   {t['name']}: se mantiene EA FC 27"); continue
            rng = random.Random('sc:' + t['id'])
            team_avg = lg.get('avgOverall', 66) + (t.get('reputation', 3) - 3) * 2.6
            squad, seen = [], set()
            prev = {IP.raw(q['name']): q for q in (P.get(t['id']) or [])}  # datos que ya tenía el equipo (p. ej. Transfermarkt)
            for k, p in enumerate(club['players']):
                name = names.get(p['id']) or p['fake']
                if name in seen:
                    continue
                seen.add(name)
                pos = POS.get(p['pos'], 'CM')
                nat = NAT2.get(p['nat'], p['nat'].upper()[:2])
                real_id = p['id'] in names  # IDs fuera del datapack (p. ej. 859000001) son jugadores inventados del juego
                cands = ([c for c in ix.get(IP.raw(name), []) if c['nat'] in (nat, None)] or ix.get(IP.raw(name), [])) if real_id else []
                best = None
                for src in ('fc27', 'fc26', 'tm'):
                    cs = [c for c in cands if c['src'] == src and (c['ovr'] is None or abs(c['ovr'] - team_avg) <= 9)]
                    if len(cs) == 1 or (cs and src != 'tm'):
                        best = max(cs, key=lambda c: c['ovr'] or 0); break
                if not best and IP.raw(name) in prev and not prev[IP.raw(name)].get('sc'):
                    o = prev[IP.raw(name)]
                    best = {'ovr': o['overall'], 'pot': o.get('potential'), 'age': o.get('age'), 'pos': o.get('position'), 'attrs': o.get('attrs'), 'nat': o.get('nat'), 'src': 'previa'}
                starter = k < 11
                age = (best or {}).get('age') or (rng.randint(18, 22) if p['id'] > 1300000 else rng.randint(21, 33))
                if best and best['ovr']:
                    ovr = best['ovr']; pot = best['pot'] or ovr + (8 if age <= 21 else 4 if age <= 23 else 1 if age <= 26 else 0)
                    stats[best['src']] += 1
                else:
                    role = 2.0 if starter else -2.0
                    if pos == 'GK' and not starter:
                        role -= 2
                    if age <= 20:
                        role -= 3
                    ovr = int(round(max(48, min(84, rng.gauss(team_avg + role, 2.0)))))
                    pot = ovr + (rng.randint(8, 15) if age <= 19 else rng.randint(4, 9) if age <= 22 else rng.randint(0, 4) if age <= 25 else 0)
                    stats['estimada'] += 1
                q = {'name': name, 'position': pos, 'age': age, 'overall': ovr, 'potential': min(94, max(ovr, pot)), 'nat': nat, 'sc': True}
                if best and best.get('attrs'):
                    q['attrs'] = best['attrs']
                squad.append(q)
            squad.sort(key=lambda p: -p['overall'])
            P[t['id']] = [{'id': i + 1, **q} for i, q in enumerate(squad)]
            report.append(f"   {t['name']} ({lg['id']}): {len(squad)} jugadores · " + ', '.join(f"{q['name']} {q['position']} {q['overall']}" for q in squad[:4]))
    print('\n'.join(report))
    tot = sum(stats.values()) or 1
    print('Medias: ' + ', '.join(f'{k} {v} ({round(v / tot * 100)}%)' for k, v in stats.most_common()))
    if dry:
        print('(simulación: no se ha guardado nada)'); return
    json.dump(data, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'💾 Guardado: {len(P)} equipos con plantilla real')


if __name__ == '__main__':
    main()
