/**
 * cups.js — Copas nacionales, supercopas, torneos continentales y mundiales.
 *
 * Cada copa es una máquina de fases (stages). Las fechas se expresan como fracción de la
 * temporada y se convierten a semanas de la liga del usuario.
 * El módulo recibe de career.js un contexto `ctx` con las funciones que necesita
 * (crear equipos invitados, jugar un partido, noticias, dinero…).
 */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const Core = isNode ? require('./core.js') : root.CareerCore;
  const { makeRng } = Core;

  // ───────── definiciones ─────────
  const DOMESTIC = {
    England: { cup: ['FA Cup', 2370], sup: ['Community Shield', 91980] },
    Spain: { cup: ['Copa del Rey', 6900], sup: ['Supercopa de España', 92380] },
    Italy: { cup: ['Coppa Italia', 3960], sup: ['Supercoppa Italiana', 92130] },
    Germany: { cup: ['DFB-Pokal', 3200], sup: ['Supercopa de Alemania', 92030] },
    France: { cup: ['Coupe de France', 6590], sup: ['Trophée des Champions', 92010] },
    Portugal: { cup: ['Taça de Portugal', 5640], sup: ['Supertaça', 92280] },
    Netherlands: { cup: ['KNVB Beker', 5060], sup: ['Johan Cruijff Schaal', 92230] },
    Argentina: { cup: ['Copa Argentina', 862], sup: ['Supercopa Argentina', 91800] },
    Brazil: { cup: ['Copa do Brasil', 1440], sup: ['Supercopa do Brasil', 91860] },
    Mexico: { cup: ['Copa MX', 10510], sup: null },
    Ecuador: { cup: ['Copa Ecuador', 13280], sup: ['Supercopa Ecuador', 91950] },
    Colombia: { cup: ['Copa BetPlay', 1781] }, Chile: { cup: ['Copa Chile', 91480], sup: ['Supercopa de Chile', 91880] },
    Uruguay: { cup: ['Copa AUF Uruguay', 13290], sup: ['Supercopa Uruguaya', 92460] }, Paraguay: { cup: ['Copa Paraguay', 13270], sup: ['Supercopa Paraguay', 92260] },
    Venezuela: { cup: ['Copa Venezuela', 92950] }, Belgium: { cup: ['Copa de Bélgica', 1230], sup: ['Supercopa de Bélgica', 91840] },
    Turkey: { cup: ['Copa de Turquía', 7310], sup: ['Supercopa de Turquía', 92430] }, Scotland: { cup: ['Scottish Cup', 6270] },
    'Saudi Arabia': { cup: ["King's Cup", 6140], sup: ['Supercopa Saudí', 92310] },
    USA: { cup: ['US Open Cup', 7510] }, Austria: { cup: ['Copa de Austria', 980] }, Switzerland: { cup: ['Copa de Suiza', 7135] },
    Denmark: { cup: ['Copa de Dinamarca', 2120] }, Norway: { cup: ['Copa de Noruega', 5350], sup: ['Supercopa de Noruega', 92240] },
    Sweden: { cup: ['Copa de Suecia', 7050] }, Poland: { cup: ['Copa de Polonia', 5550], sup: ['Supercopa de Polonia', 92270] },
    Romania: { cup: ['Copa de Rumanía', 5900], sup: ['Supercopa de Rumanía', 92300] }, 'South Korea': { cup: ['Copa de Corea', 4280], sup: ['Supercopa de Corea', 93300] },
    China: { cup: ['Copa de China', 92500] }, India: { cup: ['Copa de India', 92920] }, Ireland: { cup: ['FAI Cup', 5800] },
  };

  // logos de las competiciones internacionales en el datapack (no figuran en competitions.csv)
  const INTL_LOGOS = { LIB: 7800, SUD: 9500, UCL: 370, UEL: 380, CCC: 7910, USC: 20, REC: 8100, INT: 2, CWC: 1 };
  const intlLogo = k => INTL_LOGOS[k] ? `/datapack/competition_logos/${INTL_LOGOS[k]}.webp` : null;
  const CONT = {
    LIB: { name: 'Copa Libertadores', short: 'Libertadores', confed: 'CONMEBOL', color: '#d4a017', icon: '🏆', tier: 1,
      size: 32, format: 'groups8', quotas: { Brazil: [1, 6], Argentina: [1, 5], Ecuador: [1, 3], Colombia: [1, 3], Uruguay: [1, 3], Chile: [1, 3], Paraguay: [1, 3], Peru: [1, 2], Bolivia: [1, 2], Venezuela: [1, 2] }, prize: [3e6, 1.5e6, 2e6, 3e6, 7e6] },
    SUD: { name: 'Copa Sudamericana', short: 'Sudamericana', confed: 'CONMEBOL', color: '#2f6fd6', icon: '🏆', tier: 2,
      size: 32, format: 'groups8', quotas: { Brazil: [7, 12], Argentina: [6, 11], Ecuador: [4, 6], Colombia: [4, 6], Uruguay: [4, 6], Chile: [4, 6], Paraguay: [4, 6], Peru: [3, 5], Bolivia: [3, 5], Venezuela: [3, 5] }, prize: [1e6, 0.6e6, 0.8e6, 1.2e6, 3e6] },
    UCL: { name: 'UEFA Champions League', short: 'Champions', confed: 'UEFA', color: '#1e3a8a', icon: '⭐', tier: 1,
      size: 36, format: 'league36', quotas: { England: [1, 5], Spain: [1, 4], Italy: [1, 4], Germany: [1, 4], France: [1, 3], Portugal: [1, 2], Netherlands: [1, 2], Belgium: [1, 2], Turkey: [1, 2], Scotland: [1, 1], Austria: [1, 1], Switzerland: [1, 1], Denmark: [1, 1], Norway: [1, 1], Poland: [1, 1], Sweden: [1, 1] }, prize: [15e6, 10e6, 12e6, 15e6, 20e6] },
    UEL: { name: 'UEFA Europa League', short: 'Europa League', confed: 'UEFA', color: '#f97316', icon: '🏆', tier: 2,
      size: 36, format: 'league36', quotas: { England: [6, 7], Spain: [5, 6], Italy: [5, 6], Germany: [5, 6], France: [4, 5], Portugal: [3, 4], Netherlands: [3, 4], Belgium: [3, 4], Turkey: [3, 4], Scotland: [2, 3], Austria: [2, 3], Switzerland: [2, 3], Denmark: [2, 3], Norway: [2, 2], Sweden: [2, 2], Poland: [2, 2], Greece: [1, 2], Czechia: [1, 2] }, prize: [4e6, 2e6, 3e6, 4e6, 8e6] },
    CCC: { name: 'Copa de Campeones Concacaf', short: 'Concacaf', confed: 'CONCACAF', color: '#0ea5e9', icon: '🏆', tier: 1,
      quotas: { Mexico: [1, 4], USA: [1, 3] }, prize: [1e6, 1e6, 1.5e6, 2e6, 5e6] },
  };
  const SUPER_CONT = {
    REC: { name: 'Recopa Sudamericana', short: 'Recopa', confed: 'CONMEBOL', from: ['LIB', 'SUD'], color: '#16a34a', icon: '🏆', prize: 2e6 },
    USC: { name: 'Supercopa de Europa', short: 'Supercopa UEFA', confed: 'UEFA', from: ['UCL', 'UEL'], color: '#6366f1', icon: '🏆', prize: 5e6 },
  };

  const GROUP_DATES = [0.10, 0.17, 0.24, 0.31, 0.38, 0.45];
  const LEAGUE36_DATES = [0.07, 0.11, 0.16, 0.21, 0.26, 0.31, 0.37, 0.42];
  const KO_PLAN = {
    groups8: [{ name: 'Octavos de final', dates: [0.52, 0.55], legs: 2 }, { name: 'Cuartos de final', dates: [0.61, 0.64], legs: 2 }, { name: 'Semifinales', dates: [0.70, 0.73], legs: 2 }, { name: 'Final', dates: [0.86], legs: 1 }],
    league36: [{ name: 'Octavos de final', dates: [0.55, 0.58], legs: 2 }, { name: 'Cuartos de final', dates: [0.63, 0.66], legs: 2 }, { name: 'Semifinales', dates: [0.71, 0.74], legs: 2 }, { name: 'Final', dates: [0.86], legs: 1 }],
  };
  const PLAYOFF_DATES = [0.47, 0.50];
  // calendario propio de cada país: cuándo se juega la supercopa (fracción de temporada) y entre qué fechas va la copa
  const SUP_DATE = { England: 0, Germany: 0.01, France: 0.005, Portugal: 0.015, Netherlands: 0.01, Spain: 0.45, Italy: 0.43, Turkey: 0.47, 'Saudi Arabia': 0.4,
    Ecuador: 0.02, Brazil: 0.03, Argentina: 0.5, Colombia: 0.06, Chile: 0.04, Uruguay: 0.03, Peru: 0.05, Paraguay: 0.07, Mexico: 0.035, USA: 0.025, Belgium: 0.012, Scotland: 0.3 };
  const CUP_SPAN = { England: [0.22, 0.92], Spain: [0.2, 0.86], Italy: [0.1, 0.88], Germany: [0.03, 0.9], France: [0.3, 0.9], Portugal: [0.18, 0.9], Netherlands: [0.25, 0.85],
    Ecuador: [0.25, 0.8], Brazil: [0.08, 0.84], Argentina: [0.12, 0.88], Colombia: [0.2, 0.86], Chile: [0.15, 0.82], Mexico: [0.3, 0.85] };
  function countryHash(c) { let h = 0; for (const ch of String(c)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; }
  const supDate = c => SUP_DATE[c] ?? [0, 0.02, 0.04, 0.42, 0.46][countryHash(c) % 5];
  const cupSpan = c => CUP_SPAN[c] || [0.1 + (countryHash(c) % 6) * 0.025, 0.84 + (countryHash(c) % 4) * 0.02];
  const KO_DATES = { qf: [0.55, 0.60], sf: [0.68, 0.73], f: [0.84] };

  // ───────── utilidades ─────────
  const weekOf = (state, f) => Math.min(state.cupsMeta.len - 1, Math.max(0, Math.round(f * (state.cupsMeta.len - 1))));
  /** Semana de la fecha i de una fase: fija (playoffs de liga) o como fracción de la temporada. */
  const wk = (state, st, i) => st.weeks ? st.weeks[i] : weekOf(state, st.dates[i]);

  // ───────── formatos de liga reales: fase final tras la temporada regular ─────────
  const PLAYOFFS = {
    Mexico: { kind: 'ko', n: 8, legs: 2, finalLegs: 2, name: 'Liguilla' },
    Colombia: { kind: 'quad', n: 8, name: 'Cuadrangulares' },
    Argentina: { kind: 'ko', n: 8, legs: 1, finalLegs: 1, name: 'Playoffs' },
    USA: { kind: 'ko', n: 8, legs: 1, finalLegs: 1, name: 'MLS Cup Playoffs' },
    Ecuador: { kind: 'hex', n: 6, name: 'Hexagonal final' },
  };
  /** Liga todos contra todos (método del círculo) en semanas fijas. */
  function rrStage(name, teams, startWeek, double) {
    const n = teams.length % 2 ? teams.length + 1 : teams.length;
    const arr = teams.slice(); if (arr.length < n) arr.push(null);
    const m = [];
    for (let r = 0; r < n - 1; r++) {
      for (let i = 0; i < n / 2; i++) { const a = arr[i], b = arr[n - 1 - i]; if (a && b) m.push(r % 2 ? { h: b, a, d: r } : { h: a, a: b, d: r }); }
      arr.splice(1, 0, arr.pop());
    }
    if (double) m.slice().forEach(x => m.push({ h: x.a, a: x.h, d: x.d + n - 1 }));
    const rounds = double ? (n - 1) * 2 : n - 1;
    return { kind: 'group', name, groups: [{ name: name.slice(0, 1), teams: teams.slice(), m }], weeks: Array.from({ length: rounds }, (_, i) => startWeek + i), dates: [] };
  }
  /** Crea la fase final de una liga con formato real cuando termina la temporada regular. */
  function startLeaguePlayoff(state, ctx, lg, table) {
    const fmt = PLAYOFFS[lg.country];
    if (!fmt || lg.tier !== 1) return null;
    const key = `PO-${lg.id}`;
    if (state.cups[key]) return null;
    const top = table.slice(0, fmt.n).map(r => r.id);
    const w0 = state.week + 1;
    const cup = newCup(key, { name: `${lg.name} · ${fmt.name}`, short: fmt.name, logo: lg.logo, color: '#e11d48', icon: '🏁' }, { type: 'playoff', league: lg.id, country: lg.country, teams: top, fmt: lg.country });
    if (fmt.kind === 'ko') {
      const pairs = [[top[7], top[0]], [top[4], top[3]], [top[5], top[2]], [top[6], top[1]]].map(([lo, hi]) => fmt.legs === 1 ? [hi, lo] : [lo, hi]);
      const st = koStage('Cuartos de final', pairs, [], fmt.legs); st.weeks = Array.from({ length: fmt.legs }, (_, i) => w0 + i);
      cup.stages.push(st);
    } else if (fmt.kind === 'quad') {
      const A = rrStage('A', [top[0], top[3], top[4], top[7]], w0, true), B = rrStage('B', [top[1], top[2], top[5], top[6]], w0, true);
      cup.stages.push({ kind: 'group', name: 'Cuadrangulares', groups: [{ ...A.groups[0], name: 'A' }, { ...B.groups[0], name: 'B' }], weeks: A.weeks, dates: [] });
    } else {
      cup.stages.push(rrStage('Hexagonal final', top, w0, false));
    }
    state.cups[key] = cup;
    const me = state.userTeamId;
    if (top.includes(me)) ctx.news(state, 'board', `🏁 ¡Clasificados a la ${fmt.name}!`, `Terminamos ${top.indexOf(me) + 1}º la fase regular de ${lg.name} y jugaremos la ${fmt.name}: el campeón de liga sale de esta fase final.`);
    else if (lg.id === state.userLeagueId) ctx.news(state, 'board', `Fuera de la ${fmt.name}`, `Solo los ${fmt.n} primeros de ${lg.name} juegan la ${fmt.name}. Este año nos quedamos fuera.`);
    else ctx.news(state, 'world', `${lg.name}: arranca la ${fmt.name}`, `Clasificados: ${top.map(id => state.teams[id]?.name).join(', ')}.`, { league: lg.id });
    return cup;
  }
  function advancePlayoff(state, ctx, cup, st) {
    const fmt = PLAYOFFS[cup.fmt];
    const w0 = state.week + 1;
    if (st.kind === 'group') {
      const tables = st.groups.map(g => groupTable(state, g));
      if (fmt.kind === 'hex') { cup.champion = tables[0][0].id; cup.runnerUp = tables[0][1].id; return finishCup(state, ctx, cup); }
      const f = koStage('Final', [[tables[1][0].id, tables[0][0].id]], [], 2); f.weeks = [w0, w0 + 1];
      cup.stages.push(f); cup.stage++; return;
    }
    const winners = st.ties.map(t => t.winner);
    if (winners.length === 1) { cup.champion = winners[0]; return finishCup(state, ctx, cup); }
    const pairs = [];
    for (let i = 0; i < winners.length; i += 2) pairs.push([winners[i + 1], winners[i]]);
    const final = winners.length === 2;
    const legs = final ? fmt.finalLegs : fmt.legs;
    const nx = koStage(final ? 'Final' : 'Semifinales', pairs, [], legs); nx.weeks = Array.from({ length: legs }, (_, i) => w0 + i);
    cup.stages.push(nx); cup.stage++;
  }
  /** ¿El usuario tiene aún partidos de la fase final de su liga? */
  function userPlayoffPending(state) {
    const c = state.cups?.[`PO-${state.userLeagueId}`];
    if (!c || c.done) return false;
    const me = state.userTeamId, st = c.stages[c.stage];
    if (!st) return false;
    if (st.kind === 'group') return st.groups.some(g => g.teams.includes(me)) && !stageDone(st);
    return st.ties.some(t => (t.a === me || t.b === me) && !t.winner);
  }

  function shuffle(arr, rng) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  /** Orden de clasificación de una liga cargada (temporada anterior, o por fuerza en la primera). */
  function leagueOrder(state, ctx, lid) {
    if (state.lastTables?.[lid]) return state.lastTables[lid].filter(id => state.teams[id]);
    return state.leagues[lid].teamIds.slice().sort((a, b) => ctx.teamStrength(state.teams[b]) + state.teams[b].rep - ctx.teamStrength(state.teams[a]) - state.teams[a].rep);
  }

  /** Candidatos extra de una confederación: equipos de ligas no cargadas + invitados, por reputación. */
  function poolFor(state, confed, exclude) {
    return (state.world.pool[confed] || []).filter(d => !exclude.has(d.id))
      .sort((a, b) => (b.reputation * 10 + b.avgOverall) - (a.reputation * 10 + a.avgOverall));
  }

  const loadedCountries = state => new Set(Object.values(state.leagues).filter(l => l.tier === 1).map(l => l.country));
  const confedActive = (state, confed) => Object.values(state.leagues).some(l => state.world.confed[l.country] === confed);

  // ───────── construcción de copas ─────────
  function newCup(key, def, extra) {
    return { key, name: def.name, short: def.short || def.name, logo: def.logo || intlLogo(key), color: def.color || '#64748b', icon: def.icon || '🏆',
      teams: [], stages: [], stage: 0, champion: null, runnerUp: null, done: false, ...extra };
  }

  function koStage(name, pairs, dates, legs, opts = {}) {
    return { kind: 'ko', name, legs, dates, neutralFinal: !!opts.neutral, ties: pairs.map(([a, b]) => ({ a, b, m: [], winner: b == null ? a : null })) };
  }

  /** Fase liga (formato Champions desde 2024): 36 equipos, 8 partidos cada uno contra rivales distintos, tabla única. */
  function leagueStage(teams, dates, rng) {
    const n = teams.length % 2 ? teams.length + 1 : teams.length;
    const arr = teams.slice(); if (arr.length < n) arr.push(null);
    const rounds = [];
    for (let r = 0; r < n - 1; r++) {
      const round = [];
      for (let i = 0; i < n / 2; i++) {
        const a = arr[i], b = arr[n - 1 - i];
        if (a && b) round.push(r % 2 ? [b, a] : [a, b]);
      }
      rounds.push(round);
      arr.splice(1, 0, arr.pop()); // método del círculo
    }
    // 8 jornadas repartidas entre las rondas posibles (rivales de distinto nivel)
    const pickR = [];
    const step = (n - 1) / dates.length;
    for (let d = 0; d < dates.length; d++) pickR.push(rounds[Math.floor(d * step + rng() * step * 0.6) % rounds.length]);
    const m = [];
    pickR.forEach((round, d) => round.forEach(([h, a], k) => m.push({ h: (d + k) % 2 ? a : h, a: (d + k) % 2 ? h : a, d })));
    return { kind: 'league', name: 'Fase liga', dates, teams: teams.slice(), m };
  }
  function leagueTableCup(state, st) {
    const rows = Object.fromEntries(st.teams.map(id => [id, { id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }]));
    for (const m of st.m) {
      if (!m.r || !rows[m.h] || !rows[m.a]) continue;
      const h = rows[m.h], a = rows[m.a];
      h.p++; a.p++; h.gf += m.r.hg; h.ga += m.r.ag; a.gf += m.r.ag; a.ga += m.r.hg;
      if (m.r.hg > m.r.ag) { h.w++; a.l++; h.pts += 3; } else if (m.r.hg < m.r.ag) { a.w++; h.l++; a.pts += 3; } else { h.d++; a.d++; h.pts++; a.pts++; }
    }
    return Object.values(rows).map(r => ({ ...r, gd: r.gf - r.ga })).sort((x, y) => y.pts - x.pts || y.gd - x.gd || y.gf - x.gf);
  }

  function groupStage(groups, dates, double) {
    const st = { kind: 'group', name: 'Fase de grupos', dates, groups: groups.map((teams, gi) => ({ name: String.fromCharCode(65 + gi), teams, m: [] })) };
    for (const g of st.groups) {
      const [t1, t2, t3, t4] = g.teams;
      const rounds = [[[t1, t2], [t3, t4]], [[t1, t3], [t2, t4]], [[t4, t1], [t3, t2]]];
      const all = double ? rounds.concat(rounds.map(r => r.map(([h, a]) => [a, h]))) : rounds;
      all.forEach((r, ri) => r.forEach(([h, a]) => g.m.push({ h, a, d: ri })));
    }
    return st;
  }

  /** Prepara todas las copas de la temporada. */
  function setupSeason(state, ctx) {
    state.cupsMeta = { len: ctx.seasonLength(state) };
    state.cups = {};
    const rng = makeRng(`${state.seed}:cups:${state.season}`);
    const used = { CONMEBOL: new Set(), UEFA: new Set(), CONCACAF: new Set() };

    // copas y supercopas nacionales
    for (const country of loadedCountries(state)) {
      const d = DOMESTIC[country] || state.world?.domestic?.[country];
      if (!d || !d.cup) continue;
      const leagues = Object.values(state.leagues).filter(l => l.country === country).sort((a, b) => a.tier - b.tier);
      const teams = leagues.flatMap(l => leagueOrder(state, ctx, l.id));
      const key = `CUP-${country}`;
      const cup = newCup(key, { name: d.cup[0], logo: `/datapack/competition_logos/${d.cup[1]}.webp`, color: '#10b981' }, { type: 'domestic', country, teams });
      buildKnockout(state, cup, teams, rng, cupSpan(country), false);
      state.cups[key] = cup;
      if (d.sup) {
        const lid = leagues[0].id;
        const champ = state.lastLeagueChamp?.[lid] || leagueOrder(state, ctx, lid)[0];
        let cw = state.lastCupWinners?.[key] || leagueOrder(state, ctx, lid)[1];
        if (cw === champ) cw = leagueOrder(state, ctx, lid).find(id => id !== champ);
        const sk = `SUP-${country}`;
        const sc = newCup(sk, { name: d.sup[0], logo: `/datapack/competition_logos/${d.sup[1]}.webp`, color: '#a855f7' }, { type: 'super', country, teams: [champ, cw] });
        sc.stages.push(koStage('Final', [[champ, cw]], [supDate(country)], 1, { neutral: true }));
        state.cups[sk] = sc;
      }
    }

    // continentales
    const qualified = {};
    for (const [key, def] of Object.entries(CONT)) {
      if (!confedActive(state, def.confed)) continue;
      const list = [];
      for (const [country, [from, to]] of Object.entries(def.quotas)) {
        const lg = Object.values(state.leagues).find(l => l.country === country && l.tier === 1);
        if (!lg) continue;
        const order = leagueOrder(state, ctx, lg.id).filter(id => !used[def.confed].has(id));
        // en la 2ª competición se salta a los ya clasificados a la 1ª
        const slice = def.tier === 1 ? order.slice(from - 1, to) : order.slice(0, to - from + 1);
        list.push(...slice);
      }
      list.forEach(id => used[def.confed].add(id));
      const size = def.size || (key === 'CCC' ? 8 : 16);
      // países no cargados: sus mejores clubes según el cupo real
      for (const [country, [from, to]] of Object.entries(def.quotas)) {
        if (Object.values(state.leagues).some(l => l.country === country && l.tier === 1)) continue;
        const cands = poolFor(state, def.confed, used[def.confed]).filter(g => g.country === country);
        const n = def.tier === 1 ? to - from + 1 : to - from + 1;
        for (const g of cands.slice(def.tier === 1 ? 0 : 0, n)) { if (list.length >= size) break; list.push(ctx.ensureGuest(state, g).id); used[def.confed].add(g.id); }
      }
      for (const g of poolFor(state, def.confed, used[def.confed])) {
        if (list.length >= size) break;
        list.push(ctx.ensureGuest(state, g).id);
        used[def.confed].add(g.id);
      }
      qualified[key] = list.slice(0, size);
      const cup = newCup(key, def, { type: 'continental', confed: def.confed, teams: qualified[key] });
      if (key === 'CCC') {
        const seeded = qualified[key];
        buildKnockout(state, cup, seeded, rng, [0.2, 0.6], true);
      } else if (def.format === 'league36') {
        const seeded = qualified[key].slice().sort((a, b) => ctx.teamStrength(state.teams[b]) - ctx.teamStrength(state.teams[a]));
        cup.stages.push(leagueStage(seeded, LEAGUE36_DATES, rng));
        cup.next = 'league36'; cup.koPlan = KO_PLAN.league36;
      } else {
        const ng = def.format === 'groups8' ? 8 : 4;
        const seeded = qualified[key].slice().sort((a, b) => ctx.teamStrength(state.teams[b]) - ctx.teamStrength(state.teams[a]));
        const pots = [0, 1, 2, 3].map(p => shuffle(seeded.slice(p * ng, p * ng + ng), rng));
        const groups = Array.from({ length: ng }, (_, g) => pots.map(pot => pot[g]).filter(Boolean));
        cup.stages.push(groupStage(groups, GROUP_DATES, true));
        cup.next = 'groupsKO';
        if (def.format === 'groups8') cup.koPlan = KO_PLAN.groups8;
      }
      state.cups[key] = cup;
      // noticias para el usuario
      if (qualified[key].includes(state.userTeamId)) ctx.news(state, 'board', `¡Jugamos la ${def.name}!`, `El club disputará la ${def.name} esta temporada. Premio por participar: <b>${ctx.money(def.prize[0])}</b>.`);
    }

    // supercopas continentales
    for (const [key, def] of Object.entries(SUPER_CONT)) {
      if (!confedActive(state, def.confed)) continue;
      let [a, b] = def.from.map(k => state.lastCupWinners?.[k]);
      if (!a || !b || !state.teams[a] || !state.teams[b]) {
        const p = poolFor(state, def.confed, new Set());
        a = a && state.teams[a] ? a : (qualified[def.from[0]] || [])[0] || ctx.ensureGuest(state, p[0]).id;
        b = b && state.teams[b] && b !== a ? b : (qualified[def.from[1]] || [])[0] || ctx.ensureGuest(state, p[1]).id;
      }
      const cup = newCup(key, def, { type: 'super', confed: def.confed, teams: [a, b] });
      cup.stages.push(koStage('Final', [[a, b]], [key === 'REC' ? 0.05 : 0.02], 1, { neutral: true }));
      state.cups[key] = cup;
    }

    // Copa Intercontinental (formato FIFA): se rellena al decidirse los campeones continentales
    const intl = newCup('INT', { name: 'Copa Intercontinental', short: 'Intercontinental', color: '#b91c1c', icon: '🌎' }, { type: 'world', teams: [] });
    intl.next = 'intercontinental';
    intl.pendingDates = [0.90, 0.93, 0.96, 0.99];
    state.cups.INT = intl;

    // Mundial de Clubes: cada 4 años (2025, 2029…), al inicio de la temporada
    if (state.season % 4 === 1) {
      const teams = mundialTeams(state, ctx);
      const cwc = newCup('CWC', { name: 'Mundial de Clubes FIFA', short: 'Mundial', color: '#facc15', icon: '🌍' }, { type: 'world', teams });
      const pots = [0, 1, 2, 3].map(p => shuffle(teams.slice(p * 4, p * 4 + 4), rng));
      cwc.stages.push(groupStage([0, 1, 2, 3].map(g => pots.map(pot => pot[g])), [0.03, 0.07, 0.11], false));
      cwc.next = 'groupsKO1';
      state.cups.CWC = cwc;
      if (teams.includes(state.userTeamId)) ctx.news(state, 'board', '¡Clasificados al Mundial de Clubes!', 'El club representará a su confederación en el Mundial de Clubes FIFA.');
    }
  }

  function mundialTeams(state, ctx) {
    const quota = { UEFA: 6, CONMEBOL: 4, CONCACAF: 2, AFC: 2, CAF: 1, OFC: 1 };
    const out = [];
    const champs = state.trophies || [];
    for (const [confed, n] of Object.entries(quota)) {
      const picks = [];
      // campeones continentales recientes primero
      const contKeys = Object.entries(CONT).filter(([, d]) => d.confed === confed && d.tier === 1).map(([k]) => k);
      for (const t of champs.filter(x => contKeys.includes(x.key)).slice().reverse()) if (!picks.includes(t.teamId) && state.teams[t.teamId]) picks.push(t.teamId);
      // candidatos: equipos cargados + clubes de ligas no cargadas e invitados, ordenados por nivel
      const loaded = Object.values(state.teams).filter(t => t.leagueId && state.world.confed[state.leagues[t.leagueId]?.country] === confed && state.leagues[t.leagueId].tier === 1)
        .map(t => ({ score: ctx.teamStrength(t) + t.rep * 1.5, id: t.id }));
      const guests = poolFor(state, confed, new Set()).map(g => ({ score: g.avgOverall + (g.reputation - 3) * 2.6 + 2 + g.reputation * 1.5, g }));
      const cands = [...loaded, ...guests].sort((a, b) => b.score - a.score);
      for (const c of cands) {
        if (picks.length >= n) break;
        const id = c.id || c.g.id;
        if (picks.includes(id)) continue;
        picks.push(c.id || ctx.ensureGuest(state, c.g).id);
      }
      out.push(...picks.slice(0, n));
    }
    return out.sort((a, b) => ctx.teamStrength(state.teams[b]) - ctx.teamStrength(state.teams[a]));
  }

  /** Eliminatoria directa con exenciones para los mejores si no es potencia de 2. */
  function buildKnockout(state, cup, teams, rng, span, twoLegsSemis) {
    let size = 1;
    while (size < teams.length) size *= 2;
    const byes = size - teams.length;
    const seeded = teams.slice(0, byes);
    const rest = shuffle(teams.slice(byes), rng);
    const pairs = seeded.map(t => [t, null]);
    for (let i = 0; i < rest.length; i += 2) pairs.push([rest[i], rest[i + 1]]);
    const rounds = Math.log2(size);
    const dates = [];
    for (let r = 0; r < rounds; r++) dates.push(span[0] + (span[1] - span[0]) * (rounds === 1 ? 1 : r / (rounds - 1)));
    cup.koDates = dates;
    cup.stages.push(koStage(roundName(size), shuffle(pairs, rng), [dates[0]], 1, { neutral: size === 2 }));
    cup.next = 'ko';
  }

  function roundName(n) {
    return { 2: 'Final', 4: 'Semifinales', 8: 'Cuartos de final', 16: 'Octavos de final', 32: 'Dieciseisavos', 64: 'Treintaidosavos' }[n] || `Ronda de ${n}`;
  }

  // ───────── jugar ─────────
  /** Partidos de copa programados para esta semana. */
  function weekMatches(state) {
    const out = [];
    for (const cup of Object.values(state.cups || {})) {
      if (cup.done) continue;
      const st = cup.stages[cup.stage];
      if (!st) continue;
      if (st.kind === 'group') {
        for (const g of st.groups) for (const m of g.m) if (!m.r && wk(state, st, m.d) <= state.week) out.push({ cup, st, m, label: `${st.name} · Grupo ${g.name}`, group: g });
      } else if (st.kind === 'league') {
        for (const m of st.m) if (!m.r && wk(state, st, m.d) <= state.week) out.push({ cup, st, m, label: `${st.name} · Jornada ${m.d + 1}` });
      } else {
        for (const tie of st.ties) {
          if (tie.winner) continue;
          for (let leg = 0; leg < st.legs; leg++) {
            if (tie.m[leg]?.r) continue;
            if (wk(state, st, leg) > state.week) break;
            const [h, a] = leg === 0 ? [tie.a, tie.b] : [tie.b, tie.a];
            tie.m[leg] = tie.m[leg] || { h, a };
            out.push({ cup, st, m: tie.m[leg], tie, leg, label: `${st.name}${st.legs > 1 ? (leg === 0 ? ' · Ida' : ' · Vuelta') : ''}` });
            break;
          }
        }
      }
    }
    return out;
  }

  /** Partidos de copa de la semana con sus opciones de simulación. */
  function prepareWeek(state) {
    return weekMatches(state).map((x, i) => {
      const { cup, st, m, tie, leg } = x;
      let knockout = false, agg = null;
      if (tie) {
        if (st.legs === 1) knockout = true;
        else if (leg === st.legs - 1) {
          const first = tie.m[0].r;
          agg = { home: first.ag, away: first.hg }; // en la vuelta, el local es tie.b
        }
      }
      const neutral = (st.kind === 'ko' && st.neutralFinal) || cup.type === 'super' || cup.key === 'CWC' || cup.key === 'INT';
      return { ...x, opts: { seed: `${state.seed}:${state.season}:${cup.key}:${cup.stage}:${state.week}:${i}`, neutral, knockout, competition: cup.name, compKey: cup.key, agg } };
    });
  }

  /** Registra el resultado de un partido de copa y resuelve la eliminatoria si toca. */
  function recordResult(state, ctx, item, res) {
    const { cup, st, m, tie, leg } = item;
    m.r = { hg: res.hg, ag: res.ag, pens: res.pens || null };
    if (tie) resolveTie(state, ctx, cup, st, tie, leg);
  }

  function advanceAll(state, ctx) {
    for (const cup of Object.values(state.cups || {})) advance(state, ctx, cup);
  }

  function resolveTie(state, ctx, cup, st, tie, leg) {
    if (leg < st.legs - 1) return;
    let aG, bG;
    if (st.legs === 1) { const r = tie.m[0].r; aG = r.hg; bG = r.ag; if (aG === bG && r.pens) { aG += r.pens[0] > r.pens[1] ? 1 : 0; bG += r.pens[1] > r.pens[0] ? 1 : 0; } }
    else {
      const r1 = tie.m[0].r, r2 = tie.m[1].r;
      aG = r1.hg + r2.ag; bG = r1.ag + r2.hg;
      if (aG === bG && r2.pens) { aG += r2.pens[1] > r2.pens[0] ? 1 : 0; bG += r2.pens[0] > r2.pens[1] ? 1 : 0; }
    }
    tie.winner = aG > bG ? tie.a : tie.b;
    const loser = tie.winner === tie.a ? tie.b : tie.a;
    if (st.name === 'Final') { cup.champion = tie.winner; cup.runnerUp = loser; }
    if (tie.winner === state.userTeamId || loser === state.userTeamId) ctx.userTieResult(state, cup, st, tie.winner === state.userTeamId, loser === state.userTeamId ? tie.winner : loser);
  }

  function groupTable(state, g) {
    const rows = Object.fromEntries(g.teams.map(id => [id, { id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }]));
    for (const m of g.m) {
      if (!m.r) continue;
      const h = rows[m.h], a = rows[m.a];
      h.p++; a.p++; h.gf += m.r.hg; h.ga += m.r.ag; a.gf += m.r.ag; a.ga += m.r.hg;
      if (m.r.hg > m.r.ag) { h.w++; a.l++; h.pts += 3; } else if (m.r.hg < m.r.ag) { a.w++; h.l++; a.pts += 3; } else { h.d++; a.d++; h.pts++; a.pts++; }
    }
    return Object.values(rows).map(r => ({ ...r, gd: r.gf - r.ga })).sort((x, y) => y.pts - x.pts || y.gd - x.gd || y.gf - x.gf);
  }

  function stageDone(st) {
    if (st.kind === 'group') return st.groups.every(g => g.m.every(m => m.r));
    if (st.kind === 'league') return st.m.every(m => m.r);
    return st.ties.every(t => t.winner);
  }

  function advance(state, ctx, cup) {
    if (cup.done) return;
    const st = cup.stages[cup.stage];
    if (cup.next === 'intercontinental') return advanceIntercontinental(state, ctx, cup);
    if (!st || !stageDone(st)) return;
    if (cup.champion) return finishCup(state, ctx, cup);
    if (cup.type === 'playoff') return advancePlayoff(state, ctx, cup, st);

    if (st.kind === 'league') {
      const t = leagueTableCup(state, st);
      const me = state.userTeamId, pos = t.findIndex(r => r.id === me) + 1;
      if (pos) ctx.news(state, 'match', pos <= 8 ? `🔝 ${pos}º en la fase liga de la ${cup.name}` : pos <= 24 ? `${cup.name}: al play-off (${pos}º)` : `Eliminados de la ${cup.name}`,
        pos <= 8 ? `Terminamos ${pos}º de 36 y vamos directos a octavos de final.` : pos <= 24 ? `Terminamos ${pos}º de 36: jugaremos el play-off de eliminación (ida y vuelta) para entrar en octavos.` : `Terminamos ${pos}º de 36: fuera de la competición (solo pasan los 24 primeros).`);
      cup.top8 = t.slice(0, 8).map(r => r.id);
      const po = [];
      for (let i = 0; i < 8; i++) po.push([t[8 + i].id, t[23 - i].id]); // 9º-24º, 10º-23º…
      cup.stages.push(koStage('Play-off', po, PLAYOFF_DATES, 2));
      cup.stage++;
      return;
    }
    if (st.name === 'Play-off' && cup.top8) {
      const winners = st.ties.map(t => t.winner); // ordenados: ganador 9/24 primero
      const pairs = cup.top8.map((id, i) => [winners[7 - i], id]); // el mejor contra el ganador del play-off más flojo; vuelta en casa del cabeza de serie
      const k = cup.koPlan[0];
      cup.stages.push(koStage(k.name, pairs, k.dates, k.legs));
      cup.stage++; cup.koStep = 1;
      return;
    }
    if (st.kind === 'group') {
      const tables = st.groups.map(g => groupTable(state, g));
      for (let gi = 0; gi < st.groups.length; gi++) {
        const t = tables[gi];
        if (t.slice(2).some(r => r.id === state.userTeamId)) ctx.news(state, 'match', `Eliminados de la ${cup.name}`, `El equipo no supera la fase de grupos (${t.findIndex(r => r.id === state.userTeamId) + 1}º del grupo ${st.groups[gi].name}).`);
      }
      const pairs = [];
      for (let i = 0; i + 1 < tables.length; i += 2) pairs.push([tables[i + 1][1].id, tables[i][0].id], [tables[i][1].id, tables[i + 1][0].id]); // el primero de grupo cierra en casa
      if (cup.koPlan) {
        const k = cup.koPlan[0];
        cup.stages.push(koStage(k.name, pairs, k.dates, k.legs));
        cup.stage++; cup.koStep = 1;
        return;
      }
      const single = cup.next === 'groupsKO1';
      const qf = koStage('Cuartos de final', pairs, single ? [0.13] : KO_DATES.qf, single ? 1 : 2);
      if (single) { // Mundial: se juega en semanas consecutivas
        qf.dates = [0.13]; cup.koDates = [0.13, 0.16, 0.19];
      }
      cup.stages.push(qf);
      cup.stage++;
      return;
    }
    // siguiente ronda KO
    const winners = st.ties.map(t => t.winner);
    if (winners.length === 1) { cup.champion = winners[0]; return finishCup(state, ctx, cup); }
    const pairs = [];
    for (let i = 0; i < winners.length; i += 2) pairs.push([winners[i], winners[i + 1]]);
    const n = winners.length;
    let dates, legs;
    if (cup.koPlan) {
      const k = cup.koPlan[Math.min(cup.koStep || 1, cup.koPlan.length - 1)];
      cup.koStep = (cup.koStep || 1) + 1;
      cup.stages.push(koStage(k.name, pairs, k.dates, k.legs, { neutral: n === 2 }));
      cup.stage++;
      return;
    }
    if (cup.next === 'groupsKO') { dates = n === 2 ? KO_DATES.f : KO_DATES.sf; legs = n === 2 ? 1 : 2; }
    else { const idx = cup.stages.length - (cup.stages[0].kind === 'group' ? 1 : 0); dates = [cup.koDates[Math.min(idx, cup.koDates.length - 1)]]; legs = 1; }
    cup.stages.push(koStage(roundName(n), pairs, dates, legs, { neutral: n === 2 }));
    cup.stage++;
  }

  function advanceIntercontinental(state, ctx, cup) {
    const champ = k => state.cups[k]?.champion || null;
    const pick = (confed, exclude = []) => {
      const p = poolFor(state, confed, new Set(exclude));
      return p.length ? ctx.ensureGuest(state, p[0]).id : null;
    };
    const st = cup.stages[cup.stage];
    const d = cup.pendingDates;
    if (cup.stages.length === 0) {
      const ucl = champ('UCL'), lib = champ('LIB'), ccc = champ('CCC');
      const needUCL = state.cups.UCL && !ucl, needLIB = state.cups.LIB && !lib, needCCC = state.cups.CCC && !ccc;
      if (needUCL || needLIB || needCCC) return; // esperando campeones
      
      cup.slots = { UEFA: ucl || pick('UEFA'), CONMEBOL: lib || pick('CONMEBOL'), CONCACAF: ccc || pick('CONCACAF'), AFC: pick('AFC'), CAF: pick('CAF') };
      cup.teams = Object.values(cup.slots).filter(Boolean);
      cup.stages.push(koStage('Copa África-Asia-Pacífico', [[cup.slots.AFC, cup.slots.CAF]], [d[0]], 1, { neutral: true }));
      return;
    }
    if (!stageDone(st)) return;
    if (cup.stage === 0) { cup.stages.push(koStage('Derbi de las Américas', [[cup.slots.CONMEBOL, cup.slots.CONCACAF]], [d[1]], 1, { neutral: true })); cup.stage++; return; }
    if (cup.stage === 1) { cup.stages.push(koStage('Challenger Cup', [[cup.stages[1].ties[0].winner, cup.stages[0].ties[0].winner]], [d[2]], 1, { neutral: true })); cup.stage++; return; }
    if (cup.stage === 2) { cup.stages.push(koStage('Final', [[cup.slots.UEFA, cup.stages[2].ties[0].winner]], [d[3]], 1, { neutral: true })); cup.stage++; return; }
    if (cup.stage === 3) { cup.champion = st.ties[0].winner; cup.runnerUp = st.ties[0].a === cup.champion ? st.ties[0].b : st.ties[0].a; finishCup(state, ctx, cup); }
  }

  function finishCup(state, ctx, cup) {
    if (cup.done) return;
    cup.done = true;
    state.trophies = state.trophies || [];
    if (cup.type === 'playoff') { (state.playoffChamp ||= {})[cup.league] = cup.champion; } // el título de liga se apunta al cerrar la temporada
    else state.trophies.push({ season: state.season, key: cup.key, name: cup.name, teamId: cup.champion, teamName: state.teams[cup.champion]?.name, runnerUp: cup.runnerUp });
    state.lastCupWinners = state.lastCupWinners || {};
    state.lastCupWinners[cup.key] = cup.champion;
    ctx.cupFinished(state, cup);
  }

  function allDone(state) {
    return Object.values(state.cups || {}).every(c => c.done);
  }

  /** Fixtures del usuario en copas (para calendario). */
  function userFixtures(state) {
    const out = [];
    const me = state.userTeamId;
    for (const cup of Object.values(state.cups || {})) {
      cup.stages.forEach((st, si) => {
        if (st.kind === 'group') {
          for (const g of st.groups) for (const m of g.m) if (m.h === me || m.a === me) out.push({ cup, label: `Grupo ${g.name}`, week: wk(state, st, m.d), m });
        } else if (st.kind === 'league') {
          for (const m of st.m) if (m.h === me || m.a === me) out.push({ cup, label: `Fase liga · J${m.d + 1}`, week: wk(state, st, m.d), m });
        } else {
          for (const tie of st.ties) {
            if (tie.a !== me && tie.b !== me) continue;
            if (tie.b == null || tie.a == null) continue;
            for (let leg = 0; leg < st.legs; leg++) {
              const m = tie.m[leg] || { h: leg === 0 ? tie.a : tie.b, a: leg === 0 ? tie.b : tie.a };
              out.push({ cup, label: `${st.name}${st.legs > 1 ? (leg === 0 ? ' (ida)' : ' (vuelta)') : ''}`, week: wk(state, st, leg), m });
            }
          }
        }
      });
    }
    return out;
  }

  const api = { intlLogo, PLAYOFFS, startLeaguePlayoff, userPlayoffPending, DOMESTIC, CONT, setupSeason, prepareWeek, recordResult, advanceAll, weekMatches, groupTable, leagueTableCup, allDone, userFixtures, weekOf, roundName };
  if (isNode) module.exports = api;
  else root.CareerCups = api;
})(typeof window !== 'undefined' ? window : globalThis);
