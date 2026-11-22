#!/usr/bin/env python3
"""
Descarga las páginas de países de la web de instrucciones del datapack de World Soccer Champs
(monkeyibrowstudios.com/worldsoccerchamps-dp-instructions/<versión>/default/) a data/players/soccerchamps/countries/.

Uso: python3 tools/fetch_soccerchamps.py [v86]
"""
import os, re, sys, time, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VER = sys.argv[1] if len(sys.argv) > 1 else 'v86'
BASE = f'https://www.monkeyibrowstudios.com/worldsoccerchamps-dp-instructions/{VER}/default'
OUT = os.path.join(ROOT, 'data', 'players', 'soccerchamps', 'countries')
UA = 'futboldemo-importer/1.0 (hobby football manager game)'


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode('utf-8', 'replace')


def main():
    os.makedirs(OUT, exist_ok=True)
    idx = get(f'{BASE}/clubs/index.html')
    ids = sorted(set(int(x) for x in re.findall(r'countries/(\d+)\.html', idx)))
    print(f'{len(ids)} países', flush=True)
    for cid in ids:
        path = os.path.join(OUT, f'{cid}.html')
        if os.path.exists(path) and os.path.getsize(path) > 2000:
            continue
        try:
            html = get(f'{BASE}/countries/{cid}.html')
            open(path, 'w', encoding='utf-8').write(html)
            title = re.search(r'<title>([^<]+)', html)
            print(f'  {cid}: {title.group(1) if title else "?"}', flush=True)
        except Exception as e:  # noqa: BLE001
            print(f'  {cid}: error {e}', flush=True)
        time.sleep(1.0)


if __name__ == '__main__':
    main()
