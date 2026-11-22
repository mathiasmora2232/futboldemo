#!/usr/bin/env python3
"""
Importa plantillas reales a src/data/players.json desde un CSV.

Formatos que reconoce automáticamente (por las columnas):
  · EA FC / FIFA (Kaggle, sofifa): short_name|long_name, club_name, league_name, player_positions, overall, potential, age, nationality_name
  · Transfermarkt (dcaribou/transfermarkt-datasets, players.csv): name, current_club_name, sub_position|position, date_of_birth, country_of_citizenship, market_value_in_eur
  · Simple (para rellenar a mano, p. ej. LigaPro): club, nombre, posicion, edad, media, potencial, nacionalidad
    (también acepta las cabeceras en inglés: club, name, position, age, overall, potential, nationality)

Uso:
  python3 tools/import_players.py ARCHIVO.csv [--replace] [--min-players 14] [--dry-run]

Los clubes se emparejan con los equipos de src/data/leagues.json por nombre y alias
(tools/leagues_source.py). Al final muestra qué clubes se importaron y cuáles no casaron.
"""
import csv, json, re, sys, unicodedata, difflib, datetime, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
from leagues_source import LEAGUES  # noqa: E402

POS_MAP = {
    'GK': 'GK', 'POR': 'GK', 'Goalkeeper': 'GK', 'PO': 'GK', 'ARQ': 'GK',
    'RB': 'RB', 'RWB': 'RB', 'LD': 'RB', 'Right-Back': 'RB',
    'CB': 'CB', 'DFC': 'CB', 'DC': None, 'Centre-Back': 'CB', 'Defender': 'CB',
    'LB': 'LB', 'LWB': 'LB', 'LI': 'LB', 'Left-Back': 'LB',
    'CDM': 'CDM', 'MCD': 'CDM', 'Defensive Midfield': 'CDM',
    'CM': 'CM', 'MC': 'CM', 'Central Midfield': 'CM', 'Midfield': 'CM', 'RM': 'RW', 'LM': 'LW', 'MD': 'RW', 'MI': 'LW', 'Right Midfield': 'RW', 'Left Midfield': 'LW',
    'CAM': 'CAM', 'MCO': 'CAM', 'Attacking Midfield': 'CAM', 'CF': 'ST', 'SS': 'ST', 'Second Striker': 'ST',
    'RW': 'RW', 'ED': 'RW', 'Right Winger': 'RW', 'LW': 'LW', 'EI': 'LW', 'Left Winger': 'LW',
    'ST': 'ST', 'DEL': 'ST', 'Centre-Forward': 'ST', 'Attack': 'ST', 'Forward': 'ST',
}
NAT = {  # nombre de país (en/es) -> código ISO2 (Inglaterra = EN en el juego)
    'england': 'EN', 'inglaterra': 'EN', 'spain': 'ES', 'espana': 'ES', 'italy': 'IT', 'italia': 'IT', 'germany': 'DE', 'alemania': 'DE',
    'france': 'FR', 'francia': 'FR', 'portugal': 'PT', 'netherlands': 'NL', 'paises bajos': 'NL', 'holland': 'NL', 'argentina': 'AR',
    'brazil': 'BR', 'brasil': 'BR', 'mexico': 'MX', 'ecuador': 'EC', 'colombia': 'CO', 'uruguay': 'UY', 'chile': 'CL', 'peru': 'PE',
    'paraguay': 'PY', 'bolivia': 'BO', 'venezuela': 'VE', 'united states': 'US', 'usa': 'US', 'estados unidos': 'US', 'canada': 'CA',
    'belgium': 'BE', 'belgica': 'BE', 'croatia': 'HR', 'croacia': 'HR', 'serbia': 'RS', 'switzerland': 'CH', 'suiza': 'CH', 'austria': 'AT',
    'denmark': 'DK', 'dinamarca': 'DK', 'sweden': 'SE', 'suecia': 'SE', 'norway': 'NO', 'noruega': 'NO', 'poland': 'PL', 'polonia': 'PL',
    'scotland': 'GB', 'escocia': 'GB', 'wales': 'GB', 'gales': 'GB', 'northern ireland': 'GB', 'ireland': 'IE', 'republic of ireland': 'IE', 'irlanda': 'IE',
    'turkey': 'TR', 'turkiye': 'TR', 'turquia': 'TR', 'greece': 'GR', 'grecia': 'GR', 'czech republic': 'CZ', 'czechia': 'CZ', 'slovakia': 'SK',
    'slovenia': 'SI', 'hungary': 'HU', 'ukraine': 'UA', 'russia': 'RU', 'georgia': 'GE', 'japan': 'JP', 'japon': 'JP', 'korea republic': 'KR', 'south korea': 'KR',
    'morocco': 'MA', 'marruecos': 'MA', 'senegal': 'SN', 'nigeria': 'NG', 'ghana': 'GH', "cote d'ivoire": 'CI', 'ivory coast': 'CI', 'costa de marfil': 'CI',
    'cameroon': 'CM', 'algeria': 'DZ', 'egypt': 'EG', 'mali': 'ML', 'guinea': 'GN', 'dr congo': 'CD', 'congo dr': 'CD', 'australia': 'AU',
    'jamaica': 'JM', 'costa rica': 'CR', 'honduras': 'HN', 'panama': 'PA', 'saudi arabia': 'SA', 'albania': 'AL', 'bosnia and herzegovina': 'BA',
    'north macedonia': 'MK', 'iceland': 'IS', 'finland': 'FI', 'romania': 'RO', 'bulgaria': 'BG', 'cape verde': 'CV', 'cabo verde': 'CV', 'tunisia': 'TN',
    'gabon': 'GA', 'burkina faso': 'BF', 'angola': 'AO', 'mozambique': 'MZ', 'kosovo': 'XK', 'montenegro': 'ME', 'israel': 'IL', 'iran': 'IR', 'china pr': 'CN',
}
STOP = {'fc', 'cf', 'sc', 'ac', 'afc', 'club', 'de', 'cd', 'ca', 'ud', 'sd', 'rc', 'cr', 'se', 'ec', 'fk', 'sk', 'sv', 'bv', 'vfl', 'vfb', 'tsg', 'the', 'and', 'calcio', 'deportivo', 'football', 'futbol', 'clube', 'esporte', 'sporting'}


def norm(s):
    s = unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower()
    s = re.sub(r'[^a-z0-9 ]', ' ', s)
    return ' '.join(w for w in s.split() if w not in STOP) or s.strip()


def raw(s):
    s = unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower()
    return ' '.join(re.sub(r'[^a-z0-9 ]', ' ', s).split())


LEAGUE_HINT = {  # palabras del nombre de liga/competición del CSV -> país
    'premier': 'England', 'championship': 'England', 'gb1': 'England', 'gb2': 'England', 'laliga': 'Spain', 'la liga': 'Spain', 'es1': 'Spain',
    'serie a': None, 'it1': 'Italy', 'bundesliga': 'Germany', 'l1': 'Germany', 'ligue 1': 'France', 'fr1': 'France', 'portugal': 'Portugal', 'po1': 'Portugal',
    'eredivisie': 'Netherlands', 'nl1': 'Netherlands', 'liga mx': 'Mexico', 'argentina': 'Argentina', 'liga profesional': 'Argentina',
    'brasileir': 'Brazil', 'brazil': 'Brazil', 'ecuador': 'Ecuador', 'ligapro': 'Ecuador',
}


def team_index():
    """Índices: nombre exacto -> [equipos] y nombre normalizado -> [equipos] (con alias)."""
    leagues = json.load(open(os.path.join(ROOT, 'src/data/leagues.json'), encoding='utf-8'))
    exact, loose, info = {}, {}, {}
    def add(name, tid):
        for idx, key in ((exact, raw(name)), (loose, norm(name))):
            lst = idx.setdefault(key, [])
            if tid not in lst:
                lst.append(tid)
    for c in leagues['continents']:
        for co in c['countries']:
            for lg in co['leagues']:
                for t in lg['teams']:
                    info[t['id']] = (lg['country'], t.get('reputation', 3), lg.get('tier', 1))
                    add(t['name'], t['id'])
    by_name = {raw(n): tid for n, lst in exact.items() for tid in lst}
    for lid, lname, country, tier, logo, avg, teams in LEAGUES:
        for name, short, rep, aliases in teams:
            tids = [t for t in exact.get(raw(name), []) if info[t][0] == country]
            if not tids:
                continue
            for a in aliases:
                if isinstance(a, str):
                    add(a, tids[0])
    return {'exact': exact, 'loose': loose, 'info': info}


def match_club(name, idx, cache, hint=''):
    key = (name, hint)
    if key in cache:
        return cache[key]
    country = None
    h = raw(hint)
    for k, v in LEAGUE_HINT.items():
        if k in h:
            country = v
            break
    if 'serie a' in h:
        country = 'Brazil' if 'bras' in h or 'brazil' in h else 'Italy'
    cands = idx['exact'].get(raw(name)) or idx['loose'].get(norm(name))
    if not cands:
        close = difflib.get_close_matches(norm(name), idx['loose'].keys(), n=1, cutoff=0.88)
        cands = idx['loose'][close[0]] if close else []
    if country:
        cands = [t for t in cands if idx['info'][t][0] == country] or ([] if len(cands) > 1 else cands)
    tid = None
    if len(cands) == 1:
        tid = cands[0]
    elif cands:  # sin pista: el de más reputación (p. ej. "Barcelona" a secas = FC Barcelona)
        tid = sorted(cands, key=lambda t: (-idx['info'][t][1], idx['info'][t][2]))[0]
    cache[key] = tid
    return tid


def to_int(v, default=None):
    try:
        return int(float(str(v).strip()))
    except (ValueError, TypeError):
        return default


def age_from_dob(dob):
    try:
        d = datetime.date.fromisoformat(str(dob)[:10])
        t = datetime.date.today()
        return t.year - d.year - ((t.month, t.day) < (d.month, d.day))
    except ValueError:
        return None


def ovr_from_value(v):
    """Transfermarkt no tiene medias: se estiman a partir del valor de mercado."""
    v = to_int(v, 0) or 0
    if v <= 0:
        return 60
    import math
    return max(52, min(91, round(46 + 6.2 * math.log10(max(v, 1e4) / 1e4) * 1.55)))


def pos_of(raw):
    for part in re.split(r'[,/ ]+', str(raw or '')):
        p = POS_MAP.get(part.strip()) or POS_MAP.get(part.strip().upper())
        if p:
            return p
    raw = str(raw or '').strip()
    if raw.upper() == 'DC':  # en español DC = delantero centro
        return 'ST'
    return POS_MAP.get(raw, 'CM')


def nat_of(raw):
    return NAT.get(norm(raw).replace('  ', ' '), NAT.get(unicodedata.normalize('NFKD', str(raw or '')).encode('ascii', 'ignore').decode().lower().strip()))


def read_rows(path):
    with open(path, encoding='utf-8-sig', newline='') as f:
        sample = f.read(4096); f.seek(0)
        dialect = csv.Sniffer().sniff(sample, delimiters=',;\t') if sample else csv.excel
        for row in csv.DictReader(f, dialect=dialect):
            yield {k.strip().lower(): (v or '').strip() for k, v in row.items() if k}


def convert(row):
    """Devuelve (club, jugador) o None."""
    g = row.get
    if 'club_name' in row:  # EA FC / FIFA
        row['_hint'] = g('league_name', '')
        name = g('long_name') if len(g('short_name', '')) <= 3 else g('short_name') or g('long_name')
        return g('club_name'), {'name': name, 'position': pos_of(g('player_positions') or g('club_position')), 'age': to_int(g('age'), 25),
                                'overall': to_int(g('overall'), 65), 'potential': to_int(g('potential'), None), 'nat': nat_of(g('nationality_name') or g('nationality'))}
    if 'current_club_name' in row:  # Transfermarkt
        row['_hint'] = g('current_club_domestic_competition_id', '')
        if g('last_season') and to_int(g('last_season'), 0) < datetime.date.today().year - 1:
            return None
        ovr = ovr_from_value(g('market_value_in_eur'))
        age = age_from_dob(g('date_of_birth')) or 25
        return g('current_club_name'), {'name': g('name'), 'position': pos_of(g('sub_position') or g('position')), 'age': age,
                                        'overall': ovr, 'potential': min(94, ovr + max(0, 24 - age) * 2), 'nat': nat_of(g('country_of_citizenship'))}
    row['_hint'] = g('liga') or g('league') or g('pais') or g('country') or ''
    club = g('club') or g('equipo')
    name = g('nombre') or g('name') or g('jugador')
    if not club or not name:
        return None
    ovr = to_int(g('media') or g('overall'), 65)
    return club, {'name': name, 'position': pos_of(g('posicion') or g('position') or g('pos')), 'age': to_int(g('edad') or g('age'), 25),
                  'overall': ovr, 'potential': to_int(g('potencial') or g('potential'), None), 'nat': nat_of(g('nacionalidad') or g('nationality'))}


def main():
    argv = sys.argv[1:]
    args = [a for i, a in enumerate(argv) if not a.startswith('--') and not (i and argv[i - 1] == '--min-players')]
    if not args:
        print(__doc__); sys.exit(1)
    replace = '--replace' in sys.argv
    dry = '--dry-run' in sys.argv
    min_players = 14
    if '--min-players' in sys.argv:
        min_players = int(sys.argv[sys.argv.index('--min-players') + 1])
    idx = team_index()
    cache, squads, unmatched = {}, {}, {}
    for path in args:
        for row in read_rows(path):
            r = convert(row)
            if not r:
                continue
            club, p = r
            tid = match_club(club, idx, cache, row.get('_hint', ''))
            if not tid:
                unmatched[club] = unmatched.get(club, 0) + 1
                continue
            if p['potential'] is None or p['potential'] < p['overall']:
                p['potential'] = p['overall'] + max(0, 23 - p['age'])
            if not p['nat']:
                p.pop('nat')
            squads.setdefault(tid, []).append(p)
    out_path = os.path.join(ROOT, 'src/data/players.json')
    data = {'players': {}} if replace else json.load(open(out_path, encoding='utf-8'))
    # arreglo de códigos antiguos que chocaban con equipos nuevos (MIL era el AC Milan; ahora MIL = Millwall)
    if 'MIL' in data['players'] and any(p['name'] in ('Rafael Leão', 'Mike Maignan', 'Theo Hernández') for p in data['players']['MIL']):
        data['players'].setdefault('MIL-SA', data['players'].pop('MIL'))
    done = []
    for tid, ps in squads.items():
        if len(ps) < min_players:
            continue
        ps.sort(key=lambda p: -p['overall'])
        seen, clean = set(), []
        for p in ps:
            if p['name'] in seen:
                continue
            seen.add(p['name']); clean.append(p)
        data['players'][tid] = [{'id': i + 1, **p} for i, p in enumerate(clean[:30])]
        done.append((tid, len(clean[:30])))
    print(f'✅ Equipos importados: {len(done)}')
    for tid, n in sorted(done):
        print(f'   {tid:8} {n} jugadores')
    small = {t: len(p) for t, p in squads.items() if len(p) < min_players}
    if small:
        print(f'⚠️  Con menos de {min_players} jugadores (no importados): ' + ', '.join(f'{t}({n})' for t, n in small.items()))
    if unmatched:
        top = sorted(unmatched.items(), key=lambda x: -x[1])[:25]
        print(f'ℹ️  Clubes del CSV que no están en el juego ({len(unmatched)}), los más numerosos: ' + ', '.join(c for c, _ in top))
    if dry:
        print('(simulación: no se ha guardado nada)'); return
    json.dump(data, open(out_path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'💾 Guardado en {out_path} · {len(data["players"])} equipos con plantilla real en total')


if __name__ == '__main__':
    main()
