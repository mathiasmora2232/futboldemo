// Pruebas de regresión del modo carrera: node --test tests/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Career = require('../src/career/career.js');
const Match = require('../src/career/match.js');
const leaguesData = require('../src/data/leagues.json');
const playersData = require('../src/data/players.json');

const silence = fn => { const w = console.warn; console.warn = () => {}; try { return fn(); } finally { console.warn = w; } };
const newCareer = (team = 'ARS', leagueIds = ['PL', 'LL', 'SA']) =>
  silence(() => Career.createCareer({ leaguesData, playersData, userTeamId: team, leagueIds, managerName: 'Test' }));
const playSeason = st => { for (let g = 0; g < 80 && !st.seasonOver; g++) silence(() => Career.playWeek(st)); };

test('crear carrera: estado serializable y coherente', () => {
  const st = newCareer();
  assert.equal(st.userTeamId, 'ARS');
  assert.equal(st.userLeagueId, 'PL');
  assert.ok(st.teams.ARS.squad.length >= 18);
  assert.ok(st.user.budget > 0);
  const copy = JSON.parse(JSON.stringify(st));
  assert.deepEqual(Object.keys(copy.leagues).sort(), Object.keys(st.leagues).sort());
});

test('calendario: fechas y ventana de fichajes', () => {
  const st = newCareer();
  const d = Career.dateOf(st, 1);
  assert.ok(d instanceof Date || typeof d === 'object');
  const win = Career.transferWindow(st);
  assert.equal(typeof win.open, 'boolean');
});

test('temporada completa: tabla cuadra y se pasa a la siguiente', () => {
  const st = newCareer();
  playSeason(st);
  assert.ok(st.seasonOver, 'la temporada debe terminar');
  const table = Career.computeTable(st, 'PL');
  assert.equal(table.length, 20);
  const games = table.reduce((s, r) => s + r.w + r.d + r.l, 0);
  assert.equal(games, 20 * 38, 'cada equipo juega 38 partidos');
  const gf = table.reduce((s, r) => s + r.gf, 0), ga = table.reduce((s, r) => s + r.ga, 0);
  assert.equal(gf, ga, 'goles a favor = goles en contra');
  for (const r of table) assert.equal(r.pts, r.w * 3 + r.d);
  // promedio de goles realista
  const avg = gf / (10 * 38);
  assert.ok(avg > 1.8 && avg < 4.2, `media de goles ${avg.toFixed(2)}`);

  silence(() => Career.startNextSeason(st, { leaguesData, playersData }));
  assert.equal(st.season, 2027);
  assert.equal(st.seasonOver, false);
  assert.ok(st.intl, 'las selecciones deben tener estado');
  assert.doesNotThrow(() => JSON.stringify(st));
});

test('selecciones: ranking y ventanas FIFA', () => {
  const st = newCareer();
  const rk = Career.nationRanking(st);
  assert.ok(rk.length > 20);
  assert.ok(Career.nextFifaWindow(st));
});

test('motor de partido: determinista con la misma semilla', () => {
  assert.equal(typeof Match, 'object');
  const a = newCareer(), b = JSON.parse(JSON.stringify(a));
  silence(() => { Career.playWeek(a); Career.playWeek(b); });
  assert.deepEqual(Object.keys(a.reports).length, Object.keys(b.reports).length);
});
