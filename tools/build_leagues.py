#!/usr/bin/env python3
"""
Genera src/data/leagues.json a partir de tools/leagues_source.py y el datapack.

- Busca el escudo (clubId) de cada equipo en "datapack all competitions logos/clubs.csv".
- Toma el nombre del estadio de stadiums.csv.
- Conserva los IDs de equipo ya existentes (las plantillas reales de players.json y las
  partidas guardadas dependen de ellos).

Uso: python3 tools/build_leagues.py [--check]
"""
import csv, json, re, sys, unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from leagues_source import COUNTRIES, LEAGUES, STADIUM_CAPACITY, DARK_LOGOS, GUESTS, CONFED  # noqa: E402
try:
    from leagues_source import DOMESTIC_SC  # noqa: E402
except ImportError:
    DOMESTIC_SC = {}

DATAPACK = ROOT / "datapack all competitions logos"
OUT = ROOT / "src/data/leagues.json"


def norm(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z0-9 ]", " ", s)
    s = re.sub(r"\b(fc|cf|ac|sc|afc|cd|club)\b", " ", s)
    return " ".join(s.split())


def read_csv(name):
    with open(DATAPACK / name, encoding="utf-8") as f:
        return {int(r[0]): r[1].strip() for r in csv.reader(f) if r and r[0].strip().isdigit()}


clubs = read_csv("clubs.csv")
stadiums = read_csv("stadiums.csv")
logo_dir = DATAPACK / "club_logos"
by_norm = {}
for cid, cname in clubs.items():
    by_norm.setdefault(norm(cname), []).append(cid)

# IDs y datos existentes
old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {"continents": [], "competitions": []}
old_by_club, old_by_name = {}, {}
for cont in old.get("continents", []):
    for country in cont["countries"]:
        for lg in country["leagues"]:
            for t in lg["teams"]:
                if t.get("clubId"):
                    old_by_club[t["clubId"]] = t
                old_by_name[norm(t["name"])] = t


def find_club(name, aliases, rng):
    lo, hi = rng
    forced = [a for a in aliases if isinstance(a, int)]
    if forced:
        return (None, "none") if forced[0] < 0 else (forced[0], None)
    cands = []
    for n in [name, *aliases]:
        cands += by_norm.get(norm(n), [])
    cands = list(dict.fromkeys(cands))
    in_range = [c for c in cands if lo <= c <= hi]
    if len(in_range) >= 1:
        return in_range[0], None
    outside = [c for c in cands if c > 4100]  # IDs añadidos al final, sin orden por país
    if len(outside) == 1:
        return outside[0], None
    return None, cands


try:
    MP_INFO = json.load(open(ROOT / "data" / "sources" / "megapack_arg_info.json", encoding="utf-8"))
except Exception:  # noqa: BLE001
    MP_INFO = {}
used_ids = set()
report = []
continents = {}
for lg_id, lg_name, country, tier, comp_id, avg, teams in LEAGUES:
    code, name_es, name_en, cont, rng = COUNTRIES[country]
    out_teams = []
    for name, short, rep, aliases in teams:
        club_id, cands = find_club(name, aliases, rng)
        prev = (old_by_club.get(club_id) if club_id else None) or old_by_name.get(norm(name))
        if not club_id and cands != "none" and prev and prev.get("clubId") and rng[0] <= prev["clubId"] <= rng[1]:
            club_id = prev["clubId"]
        if club_id and not (logo_dir / f"{club_id}.webp").exists():
            report.append(f"  sin archivo de escudo: {name} ({club_id})")
        if not club_id and cands != "none":
            report.append(f"  SIN ESCUDO: {lg_id} {name}  candidatos={cands}")

        tid = prev["id"] if prev and prev["id"] not in used_ids else short
        if tid in used_ids:
            tid = f"{short}-{lg_id}"
        used_ids.add(tid)

        stadium_name = stadiums.get(club_id) if club_id else None
        if not stadium_name and MP_INFO.get(f"{lg_id}:{name}", {}).get("stadium"):
            st = MP_INFO[f"{lg_id}:{name}"]["stadium"]
            stadium_name = st if re.match(r"(?i)estadio", st) else f"Estadio {st}"
        if not stadium_name and prev:
            stadium_name = prev.get("stadium", {}).get("name")
        capacity = STADIUM_CAPACITY.get(name) or (prev or {}).get("stadium", {}).get("capacity") \
            or {5: 55000, 4: 42000, 3: 30000, 2: 20000, 1: 12000}[rep] // (1 if tier == 1 else 2)

        team = {"id": tid, "name": name, "shortName": short, "reputation": rep}
        if club_id:
            team["clubId"] = club_id
        team["stadium"] = {"name": stadium_name or f"Estadio {name}", "capacity": capacity}
        out_teams.append(team)

    league = {
        "id": lg_id, "name": lg_name, "tier": tier, "country": country, "season": 2025,
        "avgOverall": avg, "enabled": False,
    }
    if comp_id and (DATAPACK / "competition_logos" / f"{comp_id}.webp").exists():
        league["logo"] = f"/datapack/competition_logos/{comp_id}.webp"
        if comp_id in DARK_LOGOS:
            league["logoDark"] = True
    league["teams"] = out_teams

    c = continents.setdefault(cont, {})
    entry = c.setdefault(code, {"code": code, "name": {"es": name_es, "en": name_en}, "leagues": []})
    entry["leagues"].append(league)

data = {
    "meta": {"source": "tools/build_leagues.py", "season": "2025/26"},
    "continents": [
        {"id": cid, "name": {"europe": {"es": "Europa", "en": "Europe"},
                             "americas": {"es": "América", "en": "Americas"}, "asia": {"es": "Asia", "en": "Asia"}, "africa": {"es": "África", "en": "Africa"}}[cid],
         "countries": list(countries.values())}
        for cid, countries in continents.items()
    ],
    "confederations": CONFED,
    "domesticCups": {k: {kk: vv for kk, vv in v.items() if vv} for k, v in DOMESTIC_SC.items()},
    "guests": [
        {"id": f"G-{short}-{cid}", "name": name, "shortName": short, "reputation": rep, "clubId": cid,
         "country": country, "confed": confed, "avgOverall": avg,
         "stadium": {"name": stadiums.get(cid, f"Estadio {name}"), "capacity": {1: 8000, 2: 18000, 3: 30000, 4: 45000}[rep]}}
        for name, short, rep, cid, country, confed, avg in GUESTS
    ],
}
missing = [g[0] for g in GUESTS if not (logo_dir / f"{g[3]}.webp").exists()]
print("Invitados:", len(GUESTS), "· sin escudo:", missing or "ninguno")

total = sum(len(l[6]) for l in LEAGUES)
print(f"{len(LEAGUES)} ligas, {total} equipos")
print("\n".join(report) if report else "Todos los equipos tienen escudo ✓")
if "--check" not in sys.argv:
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("Escrito:", OUT.relative_to(ROOT))
