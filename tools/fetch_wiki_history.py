#!/usr/bin/env python3
"""
Historia de los clubes desde Wikipedia en español: descripción, nombre completo, apodos, fundación, estadio,
palmarés (títulos por competición) y máximos goleadores históricos.

Uso: python3 tools/fetch_wiki_history.py [LIGA …] [--all] [--refresh]
     (sin ligas: las principales; --all: todas las del juego)
Salida: src/data/club_history.json · caché en data/sources/wiki_history_cache/
Contenido de Wikipedia bajo licencia CC BY-SA 4.0.
"""
import json, os, re, sys, time, urllib.error, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, 'data', 'sources', 'wiki_history_cache')
OUT = os.path.join(ROOT, 'src', 'data', 'club_history.json')
API = 'https://es.wikipedia.org/w/api.php'
UA = 'futboldemo-importer/1.0 (hobby football manager game)'
DEFAULT = ['LP', 'SB', 'COL', 'COL2', 'LPF', 'BRA', 'CHI', 'URU', 'PER', 'PAR', 'BOL', 'VEN', 'LMX', 'PL', 'LL', 'SA', 'BL', 'L1', 'PPL', 'ERE', 'BEL', 'TUR', 'SCO', 'SPL', 'MLS']
COUNTRY_ES = {'England': 'Inglaterra', 'Spain': 'España', 'Italy': 'Italia', 'Germany': 'Alemania', 'France': 'Francia', 'Netherlands': 'Países Bajos',
              'Brazil': 'Brasil', 'Mexico': 'México', 'Peru': 'Perú', 'Belgium': 'Bélgica', 'Turkey': 'Turquía', 'Scotland': 'Escocia', 'Saudi Arabia': 'Arabia Saudita', 'USA': 'Estados Unidos'}
_last = [0.0]


def get(params):
    params = {**params, 'format': 'json', 'formatversion': '2'}
    url = API + '?' + urllib.parse.urlencode(params)
    for attempt in range(6):
        wait = 1.1 - (time.time() - _last[0])
        if wait > 0:
            time.sleep(wait)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=30) as r:
                _last[0] = time.time()
                return json.load(r)
        except urllib.error.HTTPError as e:
            _last[0] = time.time()
            if e.code in (429, 503):
                time.sleep(int(e.headers.get('Retry-After') or 0) or 10 * (attempt + 1)); continue
            raise
    raise RuntimeError('Wikipedia no responde')


def clean(t):
    t = re.sub(r'<ref[^>]*/>|<ref[^>]*>.*?</ref>', '', t or '', flags=re.S)
    t = re.sub(r'\{\{fecha\|(\d+)\|(\d+)\|(\d{4})[^}]*\}\}', r'\1/\2/\3', t, flags=re.I)
    t = re.sub(r'\{\{(?:bandera|bandera2|flagicon)[^}]*\}\}', '', t, flags=re.I)
    t = re.sub(r'\{\{[^{}]*\}\}', '', t)
    t = re.sub(r'\[\[(?:[^|\]]*\|)?([^\]]+)\]\]', r'\1', t)
    t = re.sub(r"'{2,}", '', t)
    t = re.sub(r'<br\s*/?>', ', ', t)
    t = re.sub(r'<[^>]+>', '', t)
    return re.sub(r'\s+', ' ', t).strip(' ,;')


def infobox(wt):
    m = re.search(r'\{\{\s*Ficha de (?:equipo|club) de f[úu]tbol(.*?)\n\}\}', wt, re.S | re.I)
    if not m:
        return {}
    out = {}
    for line in re.split(r'\n\s*\|', m.group(1)):
        if '=' in line:
            k, v = line.split('=', 1)
            out[k.strip().lower()] = v.strip()
    return out


def section(wt, names):
    for n in names:
        m = re.search(r'\n(=+)\s*' + n + r'[^=\n]*\1\s*\n', wt, re.I)
        if m:
            lvl = len(m.group(1))
            rest = wt[m.end():]
            e = re.search(r'\n={2,%d}[^=\n]+={2,%d}\s*\n' % (lvl, lvl), rest)
            return rest[:e.start()] if e else rest[:20000]
    return ''


def cells(block):
    """Celdas de una fila de tabla wiki (quita los atributos tipo align="center" |)."""
    out = []
    for raw in re.split(r'\n\s*(?:\|\||\||!)', '\n' + block):
        c = raw.strip()
        if not c or c.startswith('-') or c.startswith('}'):
            continue
        depth, cut = 0, None
        for i, ch in enumerate(c):
            if c[i:i + 2] in ('[[', '{{'):
                depth += 1
            elif c[i:i + 2] in (']]', '}}'):
                depth -= 1
            elif ch == '|' and depth == 0 and '=' in c[:i]:
                cut = i; break
        out.append(c[cut + 1:].strip() if cut is not None else c)
    return out


def honours(wt):
    """Títulos por competición: se cuentan los años de la columna de títulos de cada fila del palmarés."""
    sec = section(wt, ['Palmarés', 'Títulos'])
    # las subsecciones de estadísticas (participaciones, trayectoria…) no son títulos
    cut = re.search(r'\n=+\s*(Trayectoria|Participaciones|Estad[íi]sticas|R[ée]cords|Historial|Rendimiento)[^\n]*', sec, re.I)
    if cut:
        sec = sec[:cut.start()]
    titles, seen = [], set()
    for block in re.split(r'\n\|-[^\n]*', sec)[1:]:
        cs = cells(block)
        if len(cs) < 2:
            continue
        m = re.search(r'\[\[(?:[^|\]]*\|)?([^\]]{3,80})\]\]', cs[0])
        if not m or re.search(r'\d{4}', m.group(1)):
            continue
        name = clean(m.group(1))
        # si la fila trae "(títulos/subcampeonatos)" o "(títulos)", esa cifra manda (la celda de títulos puede venir vacía)
        pm = re.search(r'\((\d{1,3})(?:/\d+)?\)', re.sub(r'\[\[[^\]]*\]\]', lambda x: x.group(0).split('|')[-1], cs[0]))
        if pm:
            n = int(pm.group(1))
        else:
            years = re.findall(r'(?<!\d)(1[89]\d{2}|20[0-2]\d)(?!\d)', re.sub(r'\[\[[^|\]]*\|', '', cs[1]))
            n = len(set(years))
        if n and name.lower() not in seen:
            seen.add(name.lower()); titles.append({'name': name, 'count': n})
    return titles[:25]


def scorers(wt):
    sec = section(wt, ['Máximos goleadores', 'Máximos anotadores', 'Goleadores históricos', 'Máximos goleadores históricos'])
    out = []
    for block in re.split(r'\n\|-[^\n]*', sec)[1:]:
        cs = cells(block)
        idx = next((i for i, c in enumerate(cs) if re.search(r'\[\[(?:[^|\]]*\|)?[^\]]*[A-Za-zÁÉÍÓÚáéíóúñ][^\]]*\]\]', c) and not re.search(r'\[\[[^\]]*\d{4}', c)), None)
        if idx is None:
            continue
        name = clean(re.search(r'\[\[(?:[^|\]]*\|)?([^\]]+)\]\]', cs[idx]).group(1))
        rest = cs[idx + 1:idx + 4]
        seasons = next((clean(c) for c in rest if re.search(r'\d{4}', c)), '')
        after = rest[rest.index(next(c for c in rest if re.search(r'\d{4}', c))) + 1:] if seasons else rest
        goals = next((int(re.sub(r'\D', '', clean(c))) for c in after if re.fullmatch(r'\d{1,4}', re.sub(r"[^\d]", '', clean(c)) or 'x')), None)
        if goals and goals < 2000:
            out.append({'name': name, 'goals': goals, 'seasons': seasons})
        if len(out) >= 10:
            break
    return out


def honours_fallback(title, wt):
    """Palmarés en un anexo aparte o solo en el texto: se intenta el anexo y, si no, los totales del texto."""
    total = 0
    sec = section(wt, ['Palmarés', 'Títulos'])
    m = re.search(r'con (\d{1,3}) t[íi]tulos', sec + wt[:8000])
    if m:
        total = int(m.group(1))
    for annex in [f'Anexo:Palmarés del {title}', f'Anexo:Palmarés de {title}']:
        try:
            r = fetch(annex)
        except Exception:  # noqa: BLE001
            r = None
        if r:
            t = honours(r[2].replace('\n== ', '\n== Palmarés ', 1)) or honours('\n== Palmarés ==\n' + r[2])
            if t:
                return t, total
    titles = []
    for n, what in re.findall(r'(\d{1,3}) (campeonatos de primera divisi[óo]n|copas nacionales|t[íi]tulos internacionales|copas internacionales)', sec):
        titles.append({'name': what[0].upper() + what[1:], 'count': int(n)})
    return titles, total


def find(team, country):
    q = f'{team} club de fútbol {COUNTRY_ES.get(country, country)}'
    d = get({'action': 'query', 'list': 'search', 'srsearch': q, 'srlimit': 4})
    return [x['title'] for x in d.get('query', {}).get('search', []) if not re.search(r'temporada|femenino|plantilla|anexo|estadio|lista', x['title'], re.I)]


def fetch(title):
    d = get({'action': 'query', 'titles': title, 'prop': 'extracts|revisions', 'exintro': 1, 'explaintext': 1, 'rvprop': 'content', 'rvslots': 'main', 'redirects': 1})
    pages = d.get('query', {}).get('pages', [])
    if not pages or 'missing' in pages[0]:
        return None
    p = pages[0]
    wt = p.get('revisions', [{}])[0].get('slots', {}).get('main', {}).get('content', '')
    return p['title'], p.get('extract', ''), wt


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    refresh, all_, reparse = '--refresh' in sys.argv, '--all' in sys.argv, '--reparse' in sys.argv
    os.makedirs(CACHE, exist_ok=True)
    leagues = json.load(open(os.path.join(ROOT, 'src/data/leagues.json'), encoding='utf-8'))
    lgs = {lg['id']: lg for c in leagues['continents'] for co in c['countries'] for lg in co['leagues']}
    order = list(lgs) if all_ else (args or DEFAULT)
    out = json.load(open(OUT, encoding='utf-8')) if os.path.exists(OUT) else {}
    for lid in order:
        lg = lgs.get(lid)
        if not lg:
            continue
        ok = 0
        for t in lg['teams']:
            cache = os.path.join(CACHE, re.sub(r'[^\w-]+', '_', t['id']) + '.json')
            if os.path.exists(cache) and not refresh:
                rec = json.load(open(cache, encoding='utf-8'))
            else:
                rec = None
                try:
                    for title in find(t['name'], lg['country']):
                        r = fetch(title)
                        if not r:
                            continue
                        real, extract, wt = r
                        ib = infobox(wt)
                        if not ib:
                            continue
                        founded = re.search(r'(1[89]\d{2}|20[0-2]\d)', clean(ib.get('fundación', '')))
                        rec = {'wiki': real, 'fullName': clean(ib.get('nombre completo', '')) or None, 'nicknames': clean(ib.get('apodo(s)', ib.get('apodos', ''))) or None,
                               'founded': int(founded.group(1)) if founded else None, 'stadium': clean(ib.get('estadio', '')) or None,
                               'capacity': clean(ib.get('capacidad', '')) or None, 'president': clean(ib.get('presidente', '')) or None,
                               'coach': clean(ib.get('entrenador', '')) or None,
                               'summary': ' '.join(re.split(r'(?<=[.!?])\s+', extract.strip())[:4])[:900],
                               'titles': honours(wt), 'scorers': scorers(wt)}
                        prose_total = 0
                        if not rec['titles']:
                            rec['titles'], prose_total = honours_fallback(real, wt)
                        rec['totalTitles'] = sum(x['count'] for x in rec['titles']) or prose_total
                        rec['_honours'] = section(wt, ['Palmarés', 'Títulos'])[:40000]
                        break
                except Exception as e:  # noqa: BLE001
                    print(f'   {t["name"]}: error {e}', flush=True)
                json.dump(rec, open(cache, 'w', encoding='utf-8'), ensure_ascii=False)
            if rec and reparse and rec.get('_honours'):
                t2 = honours('\n== Palmarés ==\n' + rec['_honours'])
                if t2:
                    rec['titles'] = t2; rec['totalTitles'] = sum(x['count'] for x in t2)
            if rec:
                out[t['id']] = {k: v for k, v in rec.items() if not k.startswith('_')}; ok += 1
        json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        print(f'{lid} {lg["name"]}: {ok}/{len(lg["teams"])} clubes con historia', flush=True)


if __name__ == '__main__':
    main()
