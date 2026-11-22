#!/usr/bin/env python3
"""
Descarga las plantillas actuales de clubes desde Wikipedia (sección "Current squad", plantillas {{Fs player}})
y las guarda como CSV en data/players/wiki_<LIGA>.csv (formato simple de tools/import_players.py, con dorsal).

Uso:
  python3 tools/fetch_wiki_squads.py LP SB CHI URU ... [--all] [--refresh]
    --all      también clubes que ya tienen plantilla de EA FC 27
    --refresh  ignora la caché local (data/sources/wiki_cache)

Contenido de Wikipedia: CC BY-SA 4.0. Se respeta la API (User-Agent propio y pausa entre peticiones).
"""
import json, os, re, sys, time, urllib.parse, urllib.request, urllib.error, csv

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, 'data', 'sources', 'wiki_cache')
UA = 'futboldemo-squad-importer/1.0 (hobby football manager game)'
API = 'https://en.wikipedia.org/w/api.php'
COUNTRY_EN = {'Ecuador': 'Ecuador', 'Chile': 'Chile', 'Uruguay': 'Uruguay', 'Peru': 'Peru', 'Paraguay': 'Paraguay', 'Bolivia': 'Bolivia',
              'Venezuela': 'Venezuela', 'Colombia': 'Colombia', 'Brazil': 'Brazil', 'Argentina': 'Argentina', 'Mexico': 'Mexico'}
FIFA = {'ECU': 'Ecuador', 'ARG': 'Argentina', 'URU': 'Uruguay', 'PAR': 'Paraguay', 'CHI': 'Chile', 'PER': 'Peru', 'BOL': 'Bolivia', 'VEN': 'Venezuela',
        'COL': 'Colombia', 'BRA': 'Brazil', 'MEX': 'Mexico', 'USA': 'United States', 'PAN': 'Panama', 'CRC': 'Costa Rica', 'HON': 'Honduras', 'HAI': 'Haiti',
        'CUB': 'Cuba', 'DOM': 'Dominican Republic', 'JAM': 'Jamaica', 'CAN': 'Canada', 'GUA': 'Guatemala', 'SLV': 'El Salvador', 'NCA': 'Nicaragua',
        'TRI': 'Trinidad and Tobago', 'ESP': 'Spain', 'ITA': 'Italy', 'FRA': 'France', 'POR': 'Portugal', 'GER': 'Germany', 'ENG': 'England', 'NED': 'Netherlands',
        'BEL': 'Belgium', 'SUI': 'Switzerland', 'CRO': 'Croatia', 'SRB': 'Serbia', 'JPN': 'Japan', 'KOR': 'South Korea', 'NGA': 'Nigeria', 'GHA': 'Ghana',
        'CMR': 'Cameroon', 'CIV': 'Ivory Coast', 'SEN': 'Senegal', 'ANG': 'Angola', 'RSA': 'South Africa', 'EQG': 'Equatorial Guinea', 'CPV': 'Cape Verde',
        'MAR': 'Morocco', 'TUN': 'Tunisia', 'ALG': 'Algeria', 'EGY': 'Egypt', 'AUS': 'Australia', 'GRE': 'Greece', 'TUR': 'Turkey', 'POL': 'Poland',
        'UKR': 'Ukraine', 'RUS': 'Russia', 'SWE': 'Sweden', 'NOR': 'Norway', 'DEN': 'Denmark', 'AUT': 'Austria', 'ISR': 'Israel', 'CUW': 'Curaçao',
        'SUR': 'Suriname', 'GUY': 'Guyana', 'ARU': 'Aruba', 'PUR': 'Puerto Rico', 'ROU': 'Romania', 'BUL': 'Bulgaria', 'GEO': 'Georgia', 'ARM': 'Armenia'}
_last = [0.0]


def get(params):
    params = {**params, 'format': 'json', 'formatversion': '2'}
    url = API + '?' + urllib.parse.urlencode(params)
    for attempt in range(6):
        wait = 1.2 - (time.time() - _last[0])
        if wait > 0:
            time.sleep(wait)
        req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Encoding': 'identity'})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                _last[0] = time.time()
                return json.load(r)
        except urllib.error.HTTPError as e:
            _last[0] = time.time()
            if e.code in (429, 503):
                pause = int(e.headers.get('Retry-After') or 0) or 10 * (attempt + 1)
                print(f'   (Wikipedia pide esperar {pause}s)', flush=True)
                time.sleep(pause)
                continue
            raise
    raise RuntimeError('Wikipedia no responde (demasiadas peticiones)')


def wikitext(title):
    d = get({'action': 'parse', 'page': title, 'prop': 'wikitext', 'redirects': 1})
    if 'error' in d:
        return None, None
    return d['parse']['title'], d['parse']['wikitext']


def clean(name):
    name = re.sub(r'<[^>]+>.*?</[^>]+>|<[^>]+/?>', '', name)
    name = re.sub(r'\[\[(?:[^|\]]*\|)?([^\]]+)\]\]', r'\1', name)
    name = re.sub(r'\{\{[^}]*\}\}', '', name)
    name = re.sub(r'\s*\((?:footballer|futbolista|soccer)[^)]*\)', '', name)
    return ' '.join(name.replace("'''", '').split()).strip(' ,')


def squad_from(wt):
    """Jugadores del primer bloque de plantilla (Fs start … Fs end)."""
    m = re.search(r'\{\{\s*Fs start', wt, re.I)
    if not m:
        return []
    end = re.search(r'\{\{\s*Fs end', wt[m.end():], re.I)
    block = wt[m.start(): m.end() + (end.start() if end else len(wt))]
    out = []
    for t in re.findall(r'\{\{\s*(?:Fs player|football squad player)\s*\|(.*?)\}\}(?=\s*(?:\{\{|\n|$))', block, re.I | re.S):
        f = {}
        for part in re.split(r'\|(?![^\[]*\]\])', t):
            if '=' in part:
                k, v = part.split('=', 1)
                f[k.strip().lower()] = v.strip()
        name = clean(f.get('name', ''))
        if not name:
            continue
        other = f.get('other', '').lower()
        out.append({'num': re.sub(r'\D', '', f.get('no', '')), 'nat': f.get('nat', '').upper(), 'pos': f.get('pos', '').upper(), 'name': name,
                    'loan_out': 'on loan to' in other})
    return [p for p in out if not p['loan_out']]


def find_article(team, country):
    cands = []
    for q in (f'{team} football club {country}', f'{team} {country} football'):
        d = get({'action': 'query', 'list': 'search', 'srsearch': q, 'srlimit': 5})
        cands += [x['title'] for x in d.get('query', {}).get('search', [])]
    seen = []
    for t in cands:
        if t in seen or re.search(r'\b(season|women|femenino|reserves|B team|U-?2\d|youth|stadium|estadio|list of|seasons)\b', t, re.I):
            continue
        seen.append(t)
    return seen[:4]


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    refresh = '--refresh' in sys.argv
    all_ = '--all' in sys.argv
    os.makedirs(CACHE, exist_ok=True)
    leagues = json.load(open(os.path.join(ROOT, 'src/data/leagues.json'), encoding='utf-8'))
    players = json.load(open(os.path.join(ROOT, 'src/data/players.json'), encoding='utf-8'))['players']
    for c in leagues['continents']:
        for co in c['countries']:
            for lg in co['leagues']:
                if lg['id'] not in args:
                    continue
                country = COUNTRY_EN.get(lg['country'], lg['country'])
                rows, report = [], []
                for t in lg['teams']:
                    cur = players.get(t['id'])
                    if cur and not all_ and cur[0].get('fc27'):
                        continue  # ya tiene plantilla de EA FC 27 (temporada actual)
                    cache = os.path.join(CACHE, re.sub(r'[^\w-]+', '_', t['id']) + '.json')
                    data = None
                    if os.path.exists(cache) and not refresh:
                        data = json.load(open(cache, encoding='utf-8'))
                    else:
                        best = None
                        for title in find_article(t['name'], country):
                            real, wt = wikitext(title)
                            if not wt:
                                continue
                            sq = squad_from(wt)
                            # el artículo debe ser del club (mención del país y plantilla razonable)
                            if len(sq) >= 15 and country.lower() in wt[:6000].lower():
                                best = {'title': real, 'squad': sq}
                                break
                        data = best or {'title': None, 'squad': []}
                        json.dump(data, open(cache, 'w', encoding='utf-8'), ensure_ascii=False)
                    n = len(data['squad'])
                    report.append(f"{t['name']}: {n}" + (f" ({data['title']})" if data['title'] and n else ' ✗'))
                    for p in data['squad']:
                        rows.append({'club': t['name'], 'nombre': p['name'], 'posicion': p['pos'], 'dorsal': p['num'], 'nacionalidad': FIFA.get(p['nat'], p['nat'])})
                out = os.path.join(ROOT, 'data', 'players', f"wiki_{lg['id']}.csv")
                with open(out, 'w', encoding='utf-8', newline='') as f:
                    w = csv.DictWriter(f, fieldnames=['club', 'nombre', 'posicion', 'dorsal', 'nacionalidad'])
                    w.writeheader(); w.writerows(rows)
                ok = sum(1 for r in report if not r.endswith('✗'))
                print(f"{lg['id']} {lg['name']}: {ok}/{len(lg['teams'])} clubes · {len(rows)} jugadores → {os.path.relpath(out, ROOT)}")
                for r in report:
                    if r.endswith('✗'):
                        print('   sin plantilla:', r)


if __name__ == '__main__':
    main()
