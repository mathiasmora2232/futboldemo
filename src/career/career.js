/**
 * career.js — Lógica del modo carrera. Todo el estado vive en un objeto serializable (state)
 * que se guarda tal cual en el SaveSystem.
 */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const Core = isNode ? require('./core.js') : root.CareerCore;
  const Match = isNode ? require('./match.js') : root.CareerMatch;
  const Cups = isNode ? require('./cups.js') : root.CareerCups;
  const Depth = isNode ? require('./depth.js') : root.CareerDepth;
  const WEEK = new WeakMap(); // datos no serializables de la semana en curso (partidos en directo)
  const { makeRng, FORMATIONS, POS_GROUP, playerValue, playerWage, roundMoney, buildSquad, generateYouth } = Core;

  const VERSION = 2;
  const MAX_SQUAD = 32;
  const TRAINING = {
    focus: { balanced: 'Equilibrado', attack: 'Ataque', defense: 'Defensa', fitness: 'Físico', youth: 'Jóvenes' },
    intensity: { low: { label: 'Suave', rec: 1.3, grow: 0.7, inj: 0.7 }, normal: { label: 'Normal', rec: 1, grow: 1, inj: 1 }, high: { label: 'Intensa', rec: 0.75, grow: 1.4, inj: 1.5 } },
  };

  // ═════════════════════ Creación ═════════════════════
  /** Crea una liga (con sus equipos y plantillas) dentro de la partida. */
  function buildLeagueInto(state, l, playersData) {
    state.leagues[l.id] = {
      id: l.id, name: l.name, country: l.country, logo: l.logo || null, logoDark: !!l.logoDark, tier: l.tier,
      avgOverall: l.avgOverall || 72, teamIds: l.teams.map(t => t.id), fixtures: [], round: 0,
    };
    for (const t of l.teams) {
      const real = playersData?.players?.[t.id];
      const squad = buildSquad({ id: t.id, reputation: t.reputation }, { id: l.id, avgOverall: l.avgOverall, country: l.country }, real);
      state.teams[t.id] = {
        id: t.id, name: t.name, short: t.shortName, clubId: t.clubId || null, rep: t.reputation || 3,
        leagueId: l.id, stadium: t.stadium || { name: 'Estadio', capacity: 25000 },
        formation: pickFormation(t.id), mentality: 0, squad,
        budget: teamBudget(t.reputation || 3, l.avgOverall || 72),
      };
    }
  }
  const allLeaguesOf = leaguesData => { const out = []; for (const c of leaguesData.continents) for (const co of c.countries) for (const l of co.leagues) out.push(l); return out; };
  /** Actualiza nombres, logos y estadios de ligas y equipos con los datos actuales (partidas antiguas). */
  function refreshMeta(state, leaguesData) {
    for (const l of allLeaguesOf(leaguesData)) {
      const sl = state.leagues[l.id];
      if (sl) Object.assign(sl, { name: l.name, country: l.country, logo: l.logo || null, logoDark: !!l.logoDark, tier: l.tier });
      for (const t of l.teams) {
        const st = state.teams[t.id];
        if (!st) continue;
        st.name = t.name; st.short = t.shortName; st.clubId = t.clubId || st.clubId || null;
        if (t.stadium) st.stadium = { ...st.stadium, name: t.stadium.name, capacity: st.stadium.capacity || t.stadium.capacity };
      }
    }
  }
  /**
   * Añade ligas a una carrera en marcha. Si aún no se ha jugado nada, entran ya; si no,
   * quedan apuntadas y entran al comenzar la temporada siguiente.
   */
  function addLeagues(state, ids, leaguesData, playersData) {
    const all = allLeaguesOf(leaguesData);
    const fresh = ids.filter(id => !state.leagues[id] && all.some(l => l.id === id));
    if (!fresh.length) return { status: 'none' };
    const started = Object.values(state.leagues).some(l => l.round > 0 || l.fixtures.some(r => r.some(m => m.r)));
    if (started) { state.pendingLeagues = [...new Set([...(state.pendingLeagues || []), ...fresh])]; return { status: 'queued', ids: fresh }; }
    for (const id of fresh) {
      const l = all.find(x => x.id === id);
      for (const t of l.teams) if (state.teams[t.id]?.guest) delete state.teams[t.id];
      buildLeagueInto(state, l, playersData);
      const nl = state.leagues[id];
      nl.fixtures = makeFixtures(nl.teamIds, makeRng(state.seed + ':fx:' + state.season + ':' + id));
      for (const t of nl.teamIds) for (const p of state.teams[t].squad) resetSeasonStats(p);
    }
    buildWorld(state, leaguesData, all, new Set(Object.keys(state.leagues)));
    return { status: 'added', ids: fresh };
  }
  function buildPendingLeagues(state, leaguesData, playersData) {
    if (!state.pendingLeagues?.length || !leaguesData) return [];
    const all = allLeaguesOf(leaguesData), out = [];
    for (const id of state.pendingLeagues) {
      const l = all.find(x => x.id === id);
      if (!l || state.leagues[id]) continue;
      for (const t of l.teams) if (state.teams[t.id]?.guest) delete state.teams[t.id];
      buildLeagueInto(state, l, playersData); out.push(l.name);
    }
    state.pendingLeagues = [];
    buildWorld(state, leaguesData, all, new Set(Object.keys(state.leagues)));
    return out;
  }

  /** Mundo: equipos que pueden aparecer en copas aunque su liga no esté cargada. */
  function buildWorld(state, leaguesData, allLeagues, ids) {
    state.world = { confed: leaguesData.confederations || {}, pool: {}, domestic: leaguesData.domesticCups || {} };
    const addPool = (confed, d) => (state.world.pool[confed] ||= []).push(d);
    for (const l of allLeagues.filter(x => !ids.has(x.id) && x.tier === 1)) {
      const confed = state.world.confed[l.country];
      if (!confed) continue;
      for (const t of l.teams) addPool(confed, { id: t.id, name: t.name, shortName: t.shortName, reputation: t.reputation || 3, clubId: t.clubId, country: l.country, avgOverall: l.avgOverall, stadium: t.stadium });
    }
    for (const g of leaguesData.guests || []) addPool(g.confed, g);
    // sin duplicados: un club que ya juega en una liga cargada o que aparece dos veces (liga no cargada + invitado) solo cuenta una vez
    const loadedClubs = new Set(Object.values(state.teams || {}).filter(t => !t.guest).map(t => t.clubId).filter(Boolean));
    const loadedNames = new Set(Object.values(state.teams || {}).filter(t => !t.guest).map(t => t.name));
    for (const confed of Object.keys(state.world.pool)) {
      const seen = new Set();
      state.world.pool[confed] = state.world.pool[confed].filter(d => {
        const k = d.clubId || d.name;
        if (seen.has(k) || (d.clubId && loadedClubs.has(d.clubId)) || loadedNames.has(d.name)) return false;
        seen.add(k); return true;
      });
    }
  }
  /**
   * Partidas creadas antes de las copas: reconstruye el mundo al cargar. Si la temporada acaba
   * de empezar, monta ya las copas; si no, se montan al comenzar la siguiente.
   * Devuelve 'now' | 'next' | null (no hacía falta).
   */
  function ensureWorld(state, leaguesData) {
    if (!leaguesData) return null;
    try { refreshMeta(state, leaguesData); } catch (e) { /* datos parciales */ }
    const hasWorld = state.world && state.world.pool && Object.keys(state.world.pool).length;
    const hasCups = state.cups && Object.keys(state.cups).length;
    if (hasWorld && hasCups) return null;
    if (!hasWorld) {
      const allLeagues = [];
      for (const c of leaguesData.continents) for (const co of c.countries) for (const l of co.leagues) allLeagues.push(l);
      buildWorld(state, leaguesData, allLeagues, new Set(Object.keys(state.leagues)));
    }
    if (hasCups) return null;
    if (!state.seasonOver && state.week <= 2) {
      Cups.setupSeason(state, cupCtx);
      return 'now';
    }
    if (!state._cupsNotice) {
      state._cupsNotice = true;
      news(state, 'board', 'Copas nacionales e internacionales', 'A partir de la próxima temporada el club disputará también las copas (copa nacional, supercopa y torneos continentales si se clasifica).');
    }
    return 'next';
  }

  function createCareer({ leaguesData, playersData, userTeamId, leagueIds, managerName }) {
    const allLeagues = [];
    for (const c of leaguesData.continents) for (const co of c.countries) for (const l of co.leagues) allLeagues.push(l);
    const userLeague = allLeagues.find(l => l.teams.some(t => t.id === userTeamId));
    const ids = new Set(leagueIds || []);
    ids.add(userLeague.id);

    const state = {
      version: VERSION, seed: Math.floor(Math.random() * 1e9), season: 2026, week: 0, seasonOver: false,
      userTeamId, userLeagueId: userLeague.id,
      leagues: {}, teams: {}, freeAgents: [], inbox: [], reports: {}, transfers: [], history: [], nextMsg: 1,
      user: null, metadata: null,
    };

    for (const l of allLeagues.filter(x => ids.has(x.id))) buildLeagueInto(state, l, playersData);

    buildWorld(state, leaguesData, allLeagues, ids);

    const team = state.teams[userTeamId];
    state.user = {
      budget: team.budget, formation: team.formation, mentality: 0, xi: [], bench: [],
      training: { focus: 'balanced', intensity: 'normal' }, boardConf: 65, objective: null,
      finances: { history: [], season: { income: {}, expense: {} } }, listed: [], offers: [],
    };
    ensureDefaults(state);
    state.metadata = {
      managerName, selectedTeamId: userTeamId, teamName: team.name, enabledLeagues: Object.keys(state.leagues),
      season: state.season, gameweek: 1, createdDate: new Date().toISOString(), lastPlayedDate: new Date().toISOString(),
    };
    startSeason(state, true);
    const lg0 = state.leagues[state.userLeagueId];
    const star = team.squad.slice().sort((a, b) => b.ovr - a.ovr)[0];
    news(state, 'board', `Bienvenido a ${team.name}`,
      `La directiva te da la bienvenida, ${managerName}. Es un honor contar contigo para dirigir a ${team.name} en la ${lg0.name}.<br><br>`
      + `<b>🎯 Objetivos de la temporada</b><br>${state.user.goals.map(g => `• ${g.text}`).join('<br>')}<br><br>`
      + `<b>💶 Presupuesto</b>: ${money(state.user.budget)} para fichajes · masa salarial de ${money(state.user.wageBudget)}/sem.<br>`
      + `<b>⭐ Figura del equipo</b>: ${star ? `${star.name} (${star.ovr})` : '—'}.<br><br>`
      + `Puedes elegir también <b>objetivos personales</b> en Club → Objetivos: si los cumples ganarás prestigio y el cariño de la afición. ¡Mucha suerte, míster!`);
    return state;
  }

  /** Rellena los campos añadidos en versiones posteriores (partidas antiguas). */
  function ensureDefaults(state) {
    const u = state.user;
    const team = state.teams[state.userTeamId];
    const lg = state.leagues[state.userLeagueId];
    const wages = team.squad.reduce((s, p) => s + p.wage, 0);
    u.pressing ??= 0;
    u.captain ??= team.squad.slice().sort((a, b) => (b.ovr + b.age * 0.5) - (a.ovr + a.age * 0.5))[0]?.id;
    u.ticket ??= 1;
    u.revBase ??= roundMoney(wages);
    u.wageBudget ??= roundMoney(wages * 1.12);
    u.fans ??= 60 + team.rep * 4;
    u.facilities ??= { stadium: 1, training: Math.min(5, Math.max(1, team.rep - 1)), academy: Math.min(5, Math.max(1, team.rep - 1)), medical: Math.min(5, Math.max(1, team.rep - 1)) };
    u.upgrades ??= [];
    u.facilities.commercial ??= Math.min(3, Math.max(1, team.rep - 2));
    u.prices ??= { general: refPrice(state, 'general'), tribuna: refPrice(state, 'tribuna'), palco: refPrice(state, 'palco') };
    u.priceMult ??= { league: 1, cup: 0.7, continental: 1.15 };
    u.dynamic ??= false;
    u.members ??= { discount: 0.15, tiers: Object.fromEntries(Object.keys(TIERS).map(k => [k, { price: tierRef(state, k), count: 0 }])) };
    if (!u.sponsors) {
      u.sponsors = Object.fromEntries(Object.keys(SLOTS).map(k => [k, null]));
      if (u.sponsor) u.sponsors.main = { ...u.sponsor, title: 0, objective: u.sponsor.goal || 0, continental: 0, until: state.season };
      u.sponsorOffers = makeSponsorOffers(state);
      for (const k of Object.keys(u.sponsors)) if (u.sponsors[k]) delete u.sponsorOffers[k];
    }
    delete u.sponsor;
    if (u.members.tiers.basic.count === 0) for (const k of Object.keys(TIERS)) u.members.tiers[k].count = memberTarget(state, k);
    u.academy ??= makeAcademy(state);
    u.confHistory ??= [];
    u.records ??= { bigWin: null, bigLoss: null, unbeaten: 0, bestUnbeaten: 0 };
    state.negs ??= {};
    state.day ??= 0;
    u.plan ??= ['recovery', 'technical', 'tactical', 'physical', 'tactical', 'rest', 'tactical'];
    u.tacPrep ??= 0;
    try { ensureStaff(state); } catch (e) { /* opcional */ }
    for (const c of Object.values(state.cups || {})) if (!c.logo && Cups.intlLogo(c.key)) c.logo = Cups.intlLogo(c.key); // partidas viejas
    state.dailyMode ??= true;
    u.followers ??= Math.round((20000 + Math.pow(team.rep, 2.6) * 60000) * Math.pow(1.12, (state.leagues[state.userLeagueId].avgOverall - 72)));
    u.followerHistory ??= [];
    u.lastPostWeek ??= -1;
    state.newsFilter ??= 'all';
    for (const m of state.inbox) m.cat ??= catOf(m.type);
    void lg;
  }

  function catOf(type) {
    return { board: 'club', match: 'club', medical: 'medical', training: 'club', youth: 'club', transfer: 'transfers', offer: 'transfers', world: 'world', rumor: 'transfers', award: 'world', finance: 'club', event: 'decisions', scout: 'transfers' }[type] || 'club';
  }

  function pickFormation(id) {
    const keys = Object.keys(FORMATIONS);
    return makeRng('form:' + id).pick(['4-3-3', '4-3-3', '4-2-3-1', '4-2-3-1', '4-4-2', ...keys]);
  }
  function teamBudget(rep, avg) {
    return roundMoney((2e6 + Math.pow(rep, 2.2) * 2.2e6) * Math.pow(1.2, avg - 80));
  }

  // ═════════════════════ Temporadas ═════════════════════
  function startSeason(state, first) {
    for (const l of Object.values(state.leagues)) {
      l.fixtures = makeFixtures(l.teamIds, makeRng(state.seed + ':fx:' + state.season + ':' + l.id));
      l.round = 0;
    }
    state.week = 0;
    state.seasonOver = false;
    for (const t of Object.values(state.teams)) for (const p of t.squad) resetSeasonStats(p);
    state.freeAgents = makeFreeAgents(state);
    state.user.objective = computeObjective(state);
    if (state.user.records) state.user.records.seasonWinRun = 0;
    state.user.offers = [];
    if (state.user.facilities) {
      if (!first) seasonEconomy(state);
      const w = state.teams[state.userTeamId].squad.reduce((s, p) => s + p.wage, 0);
      state.user.wageBudget = Math.max(state.user.wageBudget || 0, roundMoney(w * 1.1));
      state.negs = {};
    }
    autoLineup(state);
    state.metadata.season = state.season;
    state.metadata.gameweek = 1;
    if (state.world) Cups.setupSeason(state, cupCtx);
    state.user.goals = makeGoals(state);
    if (!first) {
      news(state, 'board', `Temporada ${state.season}/${String(state.season + 1).slice(2)}`,
        `Arranca una nueva temporada. La directiva espera: <b>${state.user.objective.text}</b>. El mercado de verano está abierto.`);
    }
  }

  function resetSeasonStats(p) {
    p.s = { apps: 0, g: 0, a: 0, cs: 0, yc: 0, rc: 0, rt: 0, motm: 0 };
    delete p.sc;
    p.yc = 0; p.sus = 0; p.form = [];
  }

  // calendario: método del círculo; ida y vuelta (solo ida si hay más de 24 equipos)
  function makeFixtures(teamIds, rng) {
    const ids = teamIds.slice();
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    if (ids.length % 2) ids.push(null);
    const n = ids.length, rounds = [];
    for (let r = 0; r < n - 1; r++) {
      const round = [];
      for (let i = 0; i < n / 2; i++) {
        const a = ids[i], b = ids[n - 1 - i];
        if (a && b) round.push(r % 2 === 0 ? { h: a, a: b } : { h: b, a: a });
      }
      rounds.push(round);
      ids.splice(1, 0, ids.pop());
    }
    if (teamIds.length <= 24) rounds.push(...rounds.map(r => r.map(m => ({ h: m.a, a: m.h }))));
    return rounds;
  }

  function computeObjective(state) {
    const lg = state.leagues[state.userLeagueId];
    const ranked = lg.teamIds.map(id => ({ id, s: teamStrength(state.teams[id]) })).sort((a, b) => b.s - a.s);
    const exp = ranked.findIndex(x => x.id === state.userTeamId) + 1;
    const n = lg.teamIds.length;
    let target, text;
    if (exp === 1) { target = 2; text = 'Pelear por el título (top 2)'; }
    else if (exp <= 4) { target = 4; text = 'Terminar entre los 4 primeros'; }
    else if (exp <= Math.ceil(n * 0.35)) { target = Math.ceil(n * 0.35); text = `Clasificar a torneo continental (top ${Math.ceil(n * 0.35)})`; }
    else if (exp <= Math.ceil(n * 0.6)) { target = Math.ceil(n * 0.6); text = `Terminar en mitad de tabla (top ${Math.ceil(n * 0.6)})`; }
    else { target = n - 3; text = 'Evitar el descenso'; }
    return { target, text, expected: exp };
  }

  // ═════════════════════ Objetivos (directiva y personales) ═════════════════════
  const CUP_RANK = n => /campe/i.test(n) ? 6 : /play-off/i.test(n) ? 1.5 : /fase liga/i.test(n) ? 0 : /semi/i.test(n) ? 4 : /cuartos/i.test(n) ? 3 : /octavos/i.test(n) ? 2 : /dieciseis|1\/16|primera ronda|ronda previa/i.test(n) ? 1 : /^final$/i.test(n.trim()) ? 5 : /grupo/i.test(n) ? 0 : 1;
  const CUP_RANK_NAME = ['Fase de grupos', 'Primera ronda', 'Octavos de final', 'Cuartos de final', 'Semifinales', 'Final', 'Campeón'];
  /** Hasta dónde ha llegado el usuario en una copa: { rank, alive, done } */
  function userCupProgress(state, key) {
    const c = state.cups?.[key], me = state.userTeamId;
    if (!c || !c.teams.includes(me)) return null;
    let rank = -1, alive = !c.done;
    for (const st of c.stages) {
      const inSt = st.kind === 'group' ? st.groups.some(g => g.teams.includes(me)) : st.kind === 'league' ? st.teams.includes(me) : st.ties.some(t => t.a === me || t.b === me);
      if (inSt) {
        rank = Math.max(rank, CUP_RANK(st.name));
        if (st.kind === 'ko') { const t = st.ties.find(x => x.a === me || x.b === me); if (t.winner && t.winner !== me) alive = false; }
      }
    }
    if (c.champion === me) rank = 6;
    return { rank, alive: alive && c.champion !== me && !(c.done), done: !!c.done || !alive };
  }
  function mainCup(state, type) {
    return Object.values(state.cups || {}).filter(c => c.type === type && c.teams.includes(state.userTeamId)).sort((a, b) => (b.prize?.[4] || 0) - (a.prize?.[4] || 0))[0];
  }
  const YOUTH_APPS = p => p.s.apps + Object.values(p.sc || {}).reduce((a, c) => a + c.apps, 0);
  /** Comprueba un objetivo: devuelve { ok, fail, progress } (progress = texto). */
  function goalCheck(state, g, final) {
    const u = state.user, lg = state.leagues[state.userLeagueId], me = state.teams[state.userTeamId];
    const table = computeTable(state, lg.id), row = table.find(r => r.id === me.id), pos = table.indexOf(row) + 1;
    const seasonEnd = final || state.seasonOver;
    switch (g.kind) {
      case 'league': return { ok: seasonEnd && pos <= g.target, fail: seasonEnd && pos > g.target, progress: `Ahora ${pos}º (objetivo: ${g.target}º o mejor)` };
      case 'cup': case 'cont': {
        const pr = userCupProgress(state, g.cup);
        if (!pr) return { fail: seasonEnd, progress: 'No participa' };
        return { ok: pr.rank >= g.target, fail: !(pr.rank >= g.target) && (pr.done || seasonEnd), progress: `Llegado a: ${CUP_RANK_NAME[Math.max(0, pr.rank)]}${pr.alive ? ' (sigue en juego)' : ''}` };
      }
      case 'youth': { const n = me.squad.filter(p => p.age <= 21 && YOUTH_APPS(p) >= 3).length; return { ok: n >= g.target, fail: seasonEnd && n < g.target, progress: `${n}/${g.target} jóvenes (≤21) con 3+ partidos` }; }
      case 'finance': { const f = u.finances.season, bal = Object.values(f.income).reduce((a, v) => a + v, 0) - Object.values(f.expense).reduce((a, v) => a + v, 0); return { ok: seasonEnd && bal >= 0, fail: seasonEnd && bal < 0, progress: `Balance: ${money(bal)}` }; }
      case 'fans': return { ok: seasonEnd && u.fans >= g.target, fail: seasonEnd && u.fans < g.target, progress: `Afición ${Math.round(u.fans)}/${g.target}` };
      case 'goals': return { ok: row && row.gf >= g.target, fail: seasonEnd && (!row || row.gf < g.target), progress: `${row?.gf || 0}/${g.target} goles en liga` };
      case 'defense': { const best = table.slice().sort((a, b) => a.ga - b.ga)[0]; return { ok: seasonEnd && best?.id === me.id, fail: seasonEnd && best?.id !== me.id, progress: `${row?.ga || 0} goles encajados (${best?.id === me.id ? 'mejor defensa' : `mejor: ${state.teams[best?.id]?.name} con ${best?.ga}`})` }; }
      case 'streak': { const n = u.records?.seasonWinRun || 0; return { ok: n >= g.target, fail: seasonEnd && n < g.target, progress: `Mejor racha: ${n}/${g.target} victorias seguidas` }; }
      case 'derby': {
        const wins = Object.values(state.reports).filter(r => (r.h === me.id && r.a === g.rival && r.hg > r.ag) || (r.a === me.id && r.h === g.rival && r.ag > r.hg)).length + (u.derbyWins?.[`${state.season}:${g.rival}`] || 0);
        return { ok: wins >= 1, fail: seasonEnd && wins < 1, progress: wins ? `¡Ganado!` : `Pendiente` };
      }
      case 'sell': { const v = state.transfers.filter(t => t.s === state.season && t.from === me.name).reduce((a, t) => a + (t.fee || 0), 0); return { ok: v >= g.target, fail: seasonEnd && v < g.target, progress: `${money(v)}/${money(g.target)} en ventas` }; }
      case 'topscorer': { const top = leagueLeaders(state, lg.id, 'g', 1)[0]; return { ok: seasonEnd && top?.team.id === me.id, fail: seasonEnd && top?.team.id !== me.id, progress: top ? `Pichichi: ${top.p.name} (${top.team.name}, ${top.value})` : '—' }; }
    }
    return { progress: '' };
  }
  function goalRival(state) {
    const lg = state.leagues[state.userLeagueId], me = state.teams[state.userTeamId];
    return lg.teamIds.filter(id => id !== me.id).map(id => state.teams[id]).sort((a, b) => Math.abs(teamStrength(a) + a.rep * 2 - teamStrength(me) - me.rep * 2) - Math.abs(teamStrength(b) + b.rep * 2 - teamStrength(me) - me.rep * 2))[0];
  }
  /** Objetivos de la directiva para la temporada (con premio y castigo). */
  function makeGoals(state) {
    const u = state.user, rb = u.revBase || 1e5, me = state.teams[state.userTeamId];
    const out = [];
    const obj = u.objective || computeObjective(state);
    out.push({ id: 'league', kind: 'league', board: true, text: obj.text, target: obj.target, reward: { budget: roundMoney(rb * 6), conf: 12 }, penalty: { conf: -15 } });
    const dc = mainCup(state, 'domestic');
    if (dc) { const t = me.rep >= 4 ? 4 : me.rep >= 3 ? 3 : 2; out.push({ id: 'cup', kind: 'cup', board: true, cup: dc.key, target: t, text: `${dc.name}: llegar a ${CUP_RANK_NAME[t].toLowerCase()}`, reward: { budget: roundMoney(rb * 3), conf: 6 }, penalty: { conf: -5 } }); }
    const cc = mainCup(state, 'continental');
    if (cc) { const t = me.rep >= 5 ? 3 : 2; out.push({ id: 'cont', kind: 'cont', board: true, cup: cc.key, target: t, text: `${cc.name}: llegar a ${CUP_RANK_NAME[t].toLowerCase()}`, reward: { budget: roundMoney(rb * 5), conf: 8 }, penalty: { conf: -6 } }); }
    out.push({ id: 'youth', kind: 'youth', board: true, target: me.rep >= 4 ? 1 : 2, text: `Dar minutos a la cantera: ${me.rep >= 4 ? 1 : 2} jugador(es) de 21 años o menos con 3+ partidos`, reward: { budget: roundMoney(rb * 1.5), conf: 4, fans: 3 }, penalty: { conf: -3 } });
    out.push({ id: 'finance', kind: 'finance', board: true, text: 'Terminar la temporada con balance económico positivo', reward: { conf: 5 }, penalty: { conf: -6 } });
    return out;
  }
  /** Catálogo de objetivos personales que puede elegir el mánager (máx. 3). */
  function personalGoalOptions(state) {
    const me = state.teams[state.userTeamId], lg = state.leagues[state.userLeagueId], rb = state.user.revBase || 1e5;
    const rival = goalRival(state);
    const n = lg.fixtures.length;
    const opts = [
      { id: 'p-goals', kind: 'goals', target: Math.round(n * (1.1 + (me.rep - 3) * 0.25)), text: `Marcar ${Math.round(n * (1.1 + (me.rep - 3) * 0.25))} goles en liga` },
      { id: 'p-defense', kind: 'defense', text: 'Ser la defensa menos goleada de la liga' },
      { id: 'p-streak', kind: 'streak', target: me.rep >= 4 ? 6 : 4, text: `Encadenar ${me.rep >= 4 ? 6 : 4} victorias seguidas` },
      { id: 'p-derby', kind: 'derby', rival: rival?.id, text: `Ganar a ${rival?.name} (el rival directo)` },
      { id: 'p-youth', kind: 'youth', target: 4, text: 'Dar minutos a 4 canteranos (≤21 años, 3+ partidos)' },
      { id: 'p-sell', kind: 'sell', target: roundMoney(rb * 25), text: `Ingresar ${money(roundMoney(rb * 25))} en ventas` },
      { id: 'p-top', kind: 'topscorer', text: 'Que el pichichi de la liga sea de tu equipo' },
      { id: 'p-fans', kind: 'fans', target: 80, text: 'Terminar con la afición por encima de 80' },
    ];
    return opts.map(o => ({ ...o, personal: true, reward: { prestige: 10, fans: 4, budget: roundMoney(rb * 1.2) } }));
  }
  function choosePersonalGoal(state, id) {
    const u = state.user; u.goals ||= [];
    if (u.goals.some(g => g.id === id)) { u.goals = u.goals.filter(g => g.id !== id || g.status); return { ok: true, removed: true }; }
    if (u.goals.filter(g => g.personal && !g.status).length >= 3) return { error: 'Puedes tener como máximo 3 objetivos personales a la vez.' };
    const g = personalGoalOptions(state).find(o => o.id === id);
    if (!g) return { error: 'Objetivo no disponible.' };
    u.goals.push({ ...g, set: state.week });
    return { ok: true };
  }
  /** Revisa los objetivos (cada semana y al final de temporada) y entrega premios o castigos. */
  function reviewGoals(state, final) {
    const u = state.user;
    for (const g of u.goals || []) {
      if (g.status) continue;
      const r = goalCheck(state, g, final);
      g.progress = r.progress;
      if (r.ok || r.fail) {
        g.status = r.ok ? 'done' : 'failed';
        const x = r.ok ? g.reward : g.penalty;
        const parts = [];
        if (x?.budget) { u.budget += x.budget; addIncome(state, 'Premios por objetivos', x.budget); parts.push(`+${money(x.budget)} de presupuesto`); }
        if (x?.conf) { u.boardConf = clamp(u.boardConf + x.conf, 0, 100); parts.push(`${x.conf > 0 ? '+' : ''}${x.conf} confianza de la directiva`); }
        if (x?.fans) { u.fans = clamp(u.fans + x.fans, 5, 100); parts.push(`+${x.fans} afición`); }
        if (x?.prestige) { u.prestige = (u.prestige || 0) + x.prestige; parts.push(`+${x.prestige} de prestigio`); }
        news(state, 'board', r.ok ? `🎯 Objetivo cumplido: ${g.text}` : `❌ Objetivo fallado: ${g.text}`,
          `${r.ok ? '¡Enhorabuena! ' : ''}${g.personal ? 'Objetivo personal.' : 'Objetivo de la directiva.'} ${g.progress || ''}${parts.length ? `<br><br><b>${parts.join(' · ')}</b>` : ''}`);
      }
    }
  }

  /** Vista previa de un club para la pantalla de selección (sin crear la carrera). */
  function previewTeam(teamDef, league, playersData) {
    const squad = buildSquad({ id: teamDef.id, reputation: teamDef.reputation }, { id: league.id, avgOverall: league.avgOverall, country: league.country }, playersData?.players?.[teamDef.id]);
    const team = { squad };
    return {
      strength: Math.round(teamStrength(team)),
      budget: teamBudget(teamDef.reputation || 3, league.avgOverall || 72),
      stars: squad.slice().sort((a, b) => b.ovr - a.ovr).slice(0, 5),
      avgAge: Math.round(squad.reduce((s, p) => s + p.age, 0) / squad.length * 10) / 10,
    };
  }

  function teamStrength(team) {
    const top = team.squad.slice().sort((a, b) => b.ovr - a.ovr).slice(0, 14);
    return top.reduce((s, p) => s + p.ovr, 0) / (top.length || 1);
  }

  function seasonLength(state) {
    return state.leagues[state.userLeagueId].fixtures.length;
  }

  function transferWindow(state) {
    const total = seasonLength(state), r = state.leagues[state.userLeagueId].round;
    if (r < 3) return { open: true, name: 'Mercado de verano', closesIn: 3 - r };
    const mid = Math.floor(total / 2);
    if (r >= mid && r < mid + 2) return { open: true, name: 'Mercado de invierno', closesIn: mid + 2 - r };
    return { open: false, name: 'Mercado cerrado', opensIn: r < mid ? mid - r : null };
  }

  // ═════════════════════ Alineaciones ═════════════════════
  const available = p => !p.inj && !p.sus;

  function bestXI(squad, formation) {
    const slots = Array.isArray(formation) ? formation : FORMATIONS[formation].slots;
    const order = slots.map((s, i) => i).sort((a, b) => (slots[a] === 'GK' ? -1 : 0) - (slots[b] === 'GK' ? -1 : 0));
    const used = new Set(), xi = Array(slots.length).fill(null);
    const avail = squad.filter(available);
    const pool = avail.length >= 11 ? avail : squad;
    const score = (p, slot) => Match.effective(p, slot) - (p.fit < 70 ? (70 - p.fit) * 0.4 : 0);
    // primero los de su puesto natural, luego compatibles
    for (const i of order) {
      const slot = slots[i];
      const c = pool.filter(p => !used.has(p.id)).sort((a, b) => score(b, slot) - score(a, slot))[0];
      if (c) { xi[i] = c; used.add(c.id); }
    }
    const bench = pool.filter(p => !used.has(p.id)).sort((a, b) => b.ovr - a.ovr);
    const gkBench = bench.find(p => p.pos === 'GK');
    const benchSel = (gkBench ? [gkBench] : []).concat(bench.filter(p => p !== gkBench)).slice(0, 9);
    return { xi, bench: benchSel };
  }

  function autoLineup(state) {
    const team = state.teams[state.userTeamId];
    const { xi, bench } = bestXI(team.squad, userShape(state).slots);
    state.user.xi = xi.map(p => p?.id || null);
    state.user.bench = bench.map(p => p.id);
  }

  /** Valida el once del usuario antes de jugar: reemplaza lesionados/sancionados. */
  function userLineup(state) {
    const team = state.teams[state.userTeamId];
    const byId = id => team.squad.find(p => p.id === id);
    const slots = userShape(state).slots;
    const xi = state.user.xi.map(byId);
    const used = new Set(xi.filter(p => p && available(p)).map(p => p.id));
    const replaced = [];
    xi.forEach((p, i) => {
      if (p && available(p)) return;
      const c = team.squad.filter(x => available(x) && !used.has(x.id))
        .sort((a, b) => Match.effective(b, slots[i]) - Match.effective(a, slots[i]))[0];
      if (c) { if (p) replaced.push([p, c]); xi[i] = c; used.add(c.id); }
    });
    state.user.xi = xi.map(p => p?.id || null);
    const bench = state.user.bench.map(byId).filter(p => p && available(p) && !used.has(p.id));
    for (const p of team.squad.filter(x => available(x) && !used.has(x.id) && !bench.includes(x)).sort((a, b) => b.ovr - a.ovr)) {
      if (bench.length >= 9) break; bench.push(p);
    }
    state.user.bench = bench.map(p => p.id);
    const roles = state.user.roles || [];
    return { xi: xi.map((p, i) => ({ p, slot: slots[i], role: p && roles[i] && Depth.ROLES[slots[i]]?.[roles[i]] ? roles[i] : (p ? Depth.bestRole(p, slots[i]) : null) })).filter(e => e.p), bench, replaced };
  }

  /** Dibujo del usuario: puestos y posiciones en el campo (la formación base o la que haya movido). */
  function userShape(state) {
    const u = state.user, f = FORMATIONS[u.formation];
    if (u.shape && u.shape.formation === u.formation) return u.shape;
    return { formation: u.formation, slots: f.slots, coords: f.coords, custom: false };
  }
  /** Puesto que corresponde a un punto del campo (x: 0 izquierda → 100 derecha; y: 0 portería rival → 100 la propia). */
  function zonePos(x, y) {
    const side = x < 33 ? 'L' : x > 67 ? 'R' : 'C';
    const pick = (c, l, r) => side === 'C' ? c : side === 'L' ? l : r;
    if (y >= 64) return pick('CB', 'LB', 'RB');
    if (y >= 50) return pick('CDM', 'LB', 'RB');
    if (y >= 34) return pick('CM', 'LW', 'RW');
    if (y >= 24) return pick('CAM', 'LW', 'RW');
    return pick('ST', 'LW', 'RW');
  }
  /** Mueve un hueco del once a otro punto del campo; su puesto cambia según la zona. */
  function setSlotPosition(state, i, x, y) {
    const sh = userShape(state);
    if (sh.slots[i] === 'GK') return { error: 'El portero no se mueve de la portería.' };
    x = clamp(Math.round(x), 6, 94); y = clamp(Math.round(y), 10, 84);
    const slots = sh.slots.slice(), coords = sh.coords.map(c => c.slice());
    slots[i] = zonePos(x, y); coords[i] = [x, y];
    state.user.shape = { formation: state.user.formation, slots, coords, custom: true };
    return { ok: true, pos: slots[i] };
  }
  function resetShape(state) { delete state.user.shape; }
  /** Da dorsal a quien no tenga (fichajes, canteranos) y nombra capitán si el actual ya no está. */
  function fixSquad(state) {
    const team = state.teams[state.userTeamId], u = state.user;
    const used = new Set(team.squad.map(p => p.num).filter(n => n >= 1 && n <= 99));
    const pref = { GK: [1, 13, 25], RB: [2, 22], CB: [4, 5, 3, 15], LB: [3, 6], CDM: [6, 5, 16], CM: [8, 14, 18], CAM: [10, 20], RW: [7, 17], LW: [11, 19], ST: [9, 19, 21] };
    for (const p of team.squad) {
      if (p.num >= 1 && p.num <= 99 && team.squad.filter(x => x.num === p.num).length === 1) continue;
      const n = (pref[p.pos] || []).find(x => !used.has(x) && (p.pos === 'GK' || x !== 1)) || [...Array(99).keys()].map(x => x + 1).find(x => !used.has(x) && x > 11);
      p.num = n; used.add(n);
    }
    if (!team.squad.some(p => p.id === u.captain)) {
      const c = team.squad.slice().sort((a, b) => (persOf(b) === 'Líder') - (persOf(a) === 'Líder') || b.ovr + b.age * 0.3 - (a.ovr + a.age * 0.3))[0];
      if (c) u.captain = c.id;
    }
  }
  /** Cambia el dorsal de un jugador del usuario (1-99, sin repetir). */
  function setNumber(state, pid, num) {
    const team = state.teams[state.userTeamId];
    const p = team.squad.find(x => x.id === pid);
    num = Math.round(+num);
    if (!p || !(num >= 1 && num <= 99)) return { error: 'Dorsal no válido.' };
    const other = team.squad.find(x => x.num === num && x.id !== pid);
    if (other) other.num = p.num; // intercambio de dorsales
    p.num = num;
    return { ok: true, swapped: other ? other.name : null };
  }

  // ── el asistente sugiere cambios antes de cada partido
  function matchSuggestions(state, oppId) {
    const u = state.user, team = state.teams[state.userTeamId];
    const slots = userShape(state).slots;
    const byId = id => team.squad.find(p => p.id === id);
    const xi = u.xi.map(byId);
    const used = new Set(u.xi.filter(Boolean));
    const swaps = [];
    xi.forEach((p, i) => {
      if (!p) return;
      const slot = slots[i];
      const effNow = Match.effective(p, slot);
      const tired = p.fit < 72, outPos = p.ovr - effNow >= 7;
      if (!tired && !outPos) return;
      const cand = team.squad.filter(x => !used.has(x.id) && available(x) && x.fit >= 82)
        .map(x => ({ x, e: Match.effective(x, slot) })).sort((a, b) => b.e - a.e)[0];
      if (cand && cand.e >= effNow - (tired ? 3 : 0) + (outPos ? 1 : 0)) {
        swaps.push({ i, slot, out: p.id, outName: p.name, in: cand.x.id, inName: cand.x.name, why: tired ? `está cansado (${Math.round(p.fit)}%)` : `juega fuera de su puesto (${p.pos} en ${slot})`, gain: Math.round(cand.e - effNow) });
        used.add(cand.x.id);
      }
    });
    let tactic = null;
    const opp = state.teams[oppId];
    if (opp) {
      const diff = teamStrength(opp) - teamStrength(team);
      if (diff > 3.5 && (u.mentality ?? 0) >= 0) tactic = { mentality: -1, pressing: 0, line: -1, why: `${opp.name} es superior (${teamStrength(opp).toFixed(1)} vs ${teamStrength(team).toFixed(1)}): bloque bajo y salir a la contra.` };
      else if (diff < -3.5 && (u.mentality ?? 0) <= 0) tactic = { mentality: 1, pressing: 1, line: 1, why: `Somos claros favoritos: presión alta y a por el partido.` };
      const tired = team.squad.filter(p => u.xi.includes(p.id) && p.fit < 80).length;
      if (!tactic && tired >= 4 && (u.pressing ?? 0) > 0) tactic = { mentality: u.mentality || 0, pressing: 0, line: u.line || 0, why: `${tired} titulares llegan justos: mejor bajar la presión.` };
    }
    const fam = familiarity(state);
    const famTip = fam < 55 ? `El equipo aún no domina el ${u.formation} (${fam}%). Entrena táctica o vuelve a una formación conocida.` : null;
    return { swaps, tactic, famTip };
  }
  function applySuggestions(state, oppId, which = 'all') {
    const s = matchSuggestions(state, oppId), u = state.user;
    if (which !== 'tactic') for (const sw of s.swaps) {
      const bi = u.bench.indexOf(sw.in);
      u.xi[sw.i] = sw.in;
      if (bi >= 0) u.bench[bi] = sw.out; else if (u.bench.length < MAX_BENCH) u.bench.push(sw.out);
    }
    if (which !== 'swaps' && s.tactic) { u.mentality = s.tactic.mentality; u.pressing = s.tactic.pressing; u.line = s.tactic.line; }
    return { status: 'accepted', msg: `${which !== 'tactic' ? `${s.swaps.length} cambio(s) en el once` : ''}${which === 'all' && s.tactic ? ' y ' : ''}${which !== 'swaps' && s.tactic ? 'táctica ajustada' : ''}.`, applied: s };
  }

  // ── compenetración con la formación (sube jugando y entrenando táctica con ella)
  function familiarity(state, f) {
    const u = state.user; f = f || u.formation;
    u.formStart ||= u.formation;
    return clamp(Math.round((u.familiar ||= {})[f] ?? (f === u.formStart ? 72 : 50)), 0, 100);
  }
  function familiarWeek(state) {
    const u = state.user, fam = (u.familiar ||= {});
    const tactic = (u.plan || []).filter(x => x === 'tactical').length;
    for (const k of Object.keys(FORMATIONS)) {
      const cur = familiarity(state, k);
      fam[k] = k === u.formation ? Math.min(100, cur + 3 + tactic * 1.5 + staffStars(state, 'analyst') * 0.5) : Math.max(35, cur - 2);
    }
  }
  const TAC_FOCUS = { possession: 'Posesión', attack: 'Ataque posicional', counter: 'Contragolpe', setpieces: 'Balón parado', defense: 'Bloque defensivo' };
  // ── alineaciones guardadas (equipo A, B, C…): formación, posiciones, once, banquillo y mentalidad
  const MAX_PRESETS = 4;
  function savePreset(state, idx, name) {
    const u = state.user;
    if (!(idx >= 0 && idx < MAX_PRESETS)) return { status: 'error', msg: 'Ranura no válida.' };
    u.presets ||= [];
    u.presets[idx] = { name: (name || u.presets[idx]?.name || `Equipo ${'ABCD'[idx]}`).slice(0, 24), formation: u.formation, shape: u.shape ? JSON.parse(JSON.stringify(u.shape)) : null,
      xi: u.xi.slice(), bench: u.bench.slice(), mentality: u.mentality || 0, pressing: u.pressing || 0, tempo: u.tempo || 0, width: u.width || 0, line: u.line || 0, saved: { s: state.season, w: state.week } };
    return { status: 'accepted', msg: `Alineación «${u.presets[idx].name}» guardada.` };
  }
  function loadPreset(state, idx) {
    const u = state.user, pr = u.presets?.[idx];
    if (!pr) return { status: 'error', msg: 'Esa alineación está vacía.' };
    const team = state.teams[state.userTeamId], ids = new Set(team.squad.map(p => p.id));
    u.formation = pr.formation; team.formation = pr.formation;
    if (pr.shape) u.shape = JSON.parse(JSON.stringify(pr.shape)); else delete u.shape;
    u.xi = pr.xi.map(id => ids.has(id) ? id : null);
    u.bench = pr.bench.filter(id => ids.has(id) && !u.xi.includes(id));
    u.mentality = pr.mentality || 0; u.pressing = pr.pressing || 0; u.tempo = pr.tempo || 0; u.width = pr.width || 0; u.line = pr.line || 0;
    const missing = pr.xi.filter(id => id && !ids.has(id)).length;
    const lu = userLineup(state); // rellena huecos (lesionados, vendidos…)
    u.activePreset = idx;
    return { status: 'accepted', msg: `Alineación «${pr.name}» cargada${missing || lu.replaced?.length ? ` (se ajustaron ${missing + (lu.replaced?.length || 0)} puesto(s) por bajas)` : ''}.` };
  }
  function deletePreset(state, idx) { if (state.user.presets?.[idx]) state.user.presets[idx] = null; return { status: 'accepted', msg: 'Alineación borrada.' }; }

  /** Rol de un puesto del once (índice del hueco en la formación). */
  function setRole(state, idx, role) {
    const slots = userShape(state).slots;
    if (!Depth.ROLES[slots[idx]]?.[role]) return { status: 'error', msg: 'Rol no válido para ese puesto.' };
    (state.user.roles ||= [])[idx] = role;
    return { status: 'accepted', msg: `Rol: ${Depth.ROLES[slots[idx]][role].label}.` };
  }
  function setFormation(state, f) {
    if (!FORMATIONS[f]) return;
    delete state.user.shape;
    state.user.formation = f;
    state.teams[state.userTeamId].formation = f;
    autoLineup(state);
  }

  /** Coloca un jugador en un hueco del once (intercambia si ya estaba en el once/banquillo). */
  function assignSlot(state, slotIdx, pid) {
    const u = state.user;
    const inXi = u.xi.indexOf(pid), inBench = u.bench.indexOf(pid);
    const current = u.xi[slotIdx];
    if (inXi >= 0) { u.xi[inXi] = current; u.xi[slotIdx] = pid; return; }
    if (inBench >= 0) { if (current) u.bench[inBench] = current; else u.bench.splice(inBench, 1); }
    else if (current && u.bench.length < 9) u.bench.push(current);
    u.xi[slotIdx] = pid;
  }

  /** Dónde está un jugador: { kind: 'xi'|'bench'|'res', i }. */
  function squadSpot(state, pid) {
    const u = state.user;
    const xi = u.xi.indexOf(pid); if (xi >= 0) return { kind: 'xi', i: xi };
    const b = u.bench.indexOf(pid); if (b >= 0) return { kind: 'bench', i: b };
    return { kind: 'res', i: -1 };
  }
  const MAX_BENCH = 9;
  /**
   * Mueve un jugador a un hueco (once, banquillo o reservas). Quien ocupaba ese hueco
   * pasa al sitio de donde venía el jugador (intercambio).
   */
  function movePlayer(state, pid, target) {
    const u = state.user;
    const team = state.teams[state.userTeamId];
    if (!team.squad.some(p => p.id === pid)) return { error: 'Ese jugador no es de tu plantilla.' };
    const from = squadSpot(state, pid);
    if (from.kind === target.kind && from.i === target.i) return { ok: true };
    let occ = null;
    if (target.kind === 'xi') occ = u.xi[target.i] ?? null;
    else if (target.kind === 'bench') occ = target.i != null && target.i < u.bench.length ? u.bench[target.i] : null;
    if (from.kind === 'xi' && !occ) return { error: 'Un titular solo puede intercambiarse: elige quién entra en su lugar.' };
    if (target.kind === 'bench' && !occ && from.kind !== 'bench' && u.bench.length >= MAX_BENCH) return { error: 'El banquillo está lleno (9). Elige a quién sustituir.' };
    // sacar al jugador de su sitio, dejando al ocupante en su lugar
    if (from.kind === 'xi') u.xi[from.i] = occ;
    else if (from.kind === 'bench') { if (occ) u.bench[from.i] = occ; else u.bench.splice(from.i, 1); }
    // colocarlo en el destino
    if (target.kind === 'xi') u.xi[target.i] = pid;
    else if (target.kind === 'bench') {
      const idx = from.kind === 'bench' && !occ && from.i < target.i ? target.i - 1 : target.i;
      if (idx != null && idx < u.bench.length && occ) u.bench[idx] = pid;
      else u.bench.push(pid);
    }
    // si el jugador estaba en reservas y desplaza a alguien del once, el desplazado va al banquillo si hay hueco
    if (from.kind === 'res' && occ && target.kind === 'xi' && u.bench.length < MAX_BENCH && !u.bench.includes(occ)) u.bench.push(occ);
    u.xi = u.xi.map(x => x || null);
    u.bench = [...new Set(u.bench.filter(x => x && !u.xi.includes(x)))];
    return { ok: true };
  }
  /** Rellena el banquillo con los mejores disponibles, con un portero suplente. */
  function autoBench(state) {
    const u = state.user, team = state.teams[state.userTeamId];
    const free = team.squad.filter(p => available(p) && !u.xi.includes(p.id)).sort((a, b) => b.ovr - a.ovr);
    const gk = free.find(p => p.pos === 'GK');
    const pick = (gk ? [gk] : []).concat(free.filter(p => p !== gk));
    // uno de cada línea primero, luego los mejores
    const out = gk ? [gk] : [];
    for (const g of ['DEF', 'MID', 'ATT']) { const c = pick.find(p => POS_GROUP[p.pos] === g && !out.includes(p)); if (c) out.push(c); }
    for (const p of pick) { if (out.length >= MAX_BENCH) break; if (!out.includes(p)) out.push(p); }
    u.bench = out.slice(0, MAX_BENCH).map(p => p.id);
  }

  // ═════════════════════ Jornadas ═════════════════════
  /** Prepara (sin jugar) el partido del usuario de la próxima jornada. */
  function nextUserFixture(state) {
    const lg = state.leagues[state.userLeagueId];
    if (lg.round >= lg.fixtures.length) return null;
    const m = lg.fixtures[lg.round].find(x => x.h === state.userTeamId || x.a === state.userTeamId);
    return m ? { ...m, round: lg.round } : { bye: true, round: lg.round };
  }

  /** Partidos del usuario esta semana (liga y copas), sin jugarlos. */
  function userWeekFixtures(state) {
    const out = [];
    const lg = state.leagues[state.userLeagueId];
    const me = state.userTeamId;
    if (lg.round < lg.fixtures.length) {
      const m = lg.fixtures[lg.round].find(x => x.h === me || x.a === me);
      if (m) out.push({ comp: lg.id, compName: lg.name, label: `Jornada ${lg.round + 1}`, h: m.h, a: m.a, logo: lg.logo, logoDark: lg.logoDark, played: !!m.r, r: m.r });
    }
    for (const x of Cups.weekMatches(state)) if (x.m.h === me || x.m.a === me) out.push({ comp: x.cup.key, compName: x.cup.name, label: x.label, h: x.m.h, a: x.m.a, logo: x.cup.logo, cup: x.cup, played: !!x.m.r, r: x.m.r });
    return out;
  }
  /** Calendario completo del usuario: liga + copas, ordenado por semana. */
  function userCalendar(state) {
    const lgFx = teamFixtures(state, state.userTeamId).map(m => ({ ...m, week: m.round, comp: state.userLeagueId, compName: state.leagues[state.userLeagueId].name, label: `J${m.round + 1}` }));
    const cupFx = Cups.userFixtures(state).map(f => ({ h: f.m.h, a: f.m.a, r: f.m.r, rep: f.m.rep, week: f.week, comp: f.cup.key, compName: f.cup.name, label: f.label, cup: true, logo: f.cup.logo }));
    const all = [...lgFx, ...cupFx];
    const byWeek = {};
    all.forEach(f => (byWeek[f.week] ||= []).push(f));
    const out = [];
    for (const w of Object.keys(byWeek)) {
      // mismo orden que userWeekFixtures (liga primero) para que el día coincida con el de la semana real
      const list = byWeek[w].sort((a, b) => (a.cup ? 1 : 0) - (b.cup ? 1 : 0));
      const days = assignDays(state, list.filter(f => !f.bye).map(f => ({ ...f, cup: f.cup ? (state.cups?.[f.comp] || true) : null })), +w);
      let k = 0;
      list.forEach(f => { out.push(f.bye ? { ...f, day: 5 } : { ...f, day: days[k++].day }); });
    }
    return out.sort((a, b) => a.week - b.week || a.day - b.day);
  }

  function sideFor(state, teamId) {
    const team = state.teams[teamId];
    if (teamId !== state.userTeamId && state.user.rivalAngry && userWeekFixtures(state).some(f => f.h === teamId || f.a === teamId)) {
      team.squad.forEach(p => { p._talk = 1; }); state.user.rivalAngry = false; // el rival sale picado por tu publicación
    }
    if (teamId === state.userTeamId) {
      const lu = userLineup(state);
      const u = state.user;
      const capOn = lu.xi.some(e => e.p.id === u.captain), viceOn = !capOn && lu.xi.some(e => e.p.id === u.vice);
      const famB = (familiarity(state) - 60) / 40; // compenetración con la formación: -1.5 … +1
      const hb = harmonyBoost(state);
      lu.xi.forEach(e => { e.p._capBoost = (capOn ? 0.8 : viceOn ? 0.5 : 0) + (u.tacPrep || 0) + famB + hb; });
      const drilled = (u.plan || []).includes('tactical');
      return { name: team.name, xi: lu.xi, bench: lu.bench, mentality: u.mentality, pressing: u.pressing, tempo: u.tempo || 0, width: u.width || 0, line: u.line || 0, focus: drilled ? u.trainFocus || null : null,
        penTaker: u.penTaker || null, fkTaker: u.fkTaker || null, cornerTaker: u.cornerTaker || null };
    }
    const { xi, bench } = bestXI(team.squad, team.formation);
    const slots = FORMATIONS[team.formation].slots;
    return { name: team.name, xi: xi.map((p, i) => ({ p, slot: slots[i] })).filter(e => e.p), bench, mentality: team.mentality };
  }

  /**
   * Juega la semana: todas las ligas activas avanzan una jornada.
   * Devuelve el informe del partido del usuario (o null si descansó).
   */
  // ═════════════════════ Semana: inicio → partidos del usuario → cierre ═════════════════════
  /** Opciones de partido (estadio, asistencia) para un local. */
  function venueOpts(state, homeId, comp) {
    const t = state.teams[homeId];
    const o = { stadium: t.stadium?.name };
    const country = state.leagues[t.leagueId]?.country || t.country;
    o.weather = Depth.weatherFor(country, dateOf(state, state.week, 5).getUTCMonth(), `${state.seed}:w:${state.season}:${state.week}:${homeId}`);
    if (homeId === state.userTeamId) o.attendance = matchdayEstimate(state, comp).att;
    else o.attendance = Math.round((t.stadium?.capacity || 20000) * (0.55 + (t.rep || 3) * 0.07));
    return o;
  }

  /**
   * Juega todos los partidos de la IA de la semana y prepara los del usuario como partidos
   * paso a paso (Match.createMatch) para jugarlos en directo. Devuelve { pending }.
   */
  function beginWeek(state) {
    if (state.seasonOver) return { pending: [] };
    const old = WEEK.get(state);
    if (old && old.week === state.week && old.season === state.season) {
      // si el usuario cambió el once antes de empezar, rehacer sus partidos no iniciados
      for (const p of old.pending) if (!p.done && p.runner.tickIndex === 0) prepareUserMatch(state, p);
      return old;
    }
    const wk = { week: state.week, season: state.season, pending: [], reports: [], leadersBefore: {} };
    for (const lg of Object.values(state.leagues)) if (lg.round) wk.leadersBefore[lg.id] = computeTable(state, lg.id)[0].id;
    const me = state.userTeamId;

    for (const lg of Object.values(state.leagues)) {
      if (lg.round >= lg.fixtures.length) continue;
      lg.fixtures[lg.round].forEach((m, mi) => {
        const seed = `${state.seed}:${state.season}:${lg.id}:${lg.round}:${mi}`;
        if (m.r) return;
        if (m.h === me || m.a === me) {
          wk.pending.push({ kind: 'league', lg: lg.id, m, round: lg.round, comp: lg.id, compName: lg.name, label: `Jornada ${lg.round + 1}`, h: m.h, a: m.a, opts: { seed, competition: lg.name, heated: isDerby(state, m.h, m.a), ...venueOpts(state, m.h, 'league') } });
          return;
        }
        const home = sideFor(state, m.h), away = sideFor(state, m.a);
        const res = Match.simulateMatch(home, away, seed, venueOpts(state, m.h, 'league'));
        m.r = { hg: res.hg, ag: res.ag };
        applyMatch(state, m, res, home, away, null);
      });
    }
    for (const item of Cups.prepareWeek(state)) {
      if (item.m.h === me || item.m.a === me) {
        const comp = item.cup.type === 'domestic' || item.cup.type === 'super' ? 'cup' : 'continental';
        wk.pending.push({ kind: 'cup', item, comp: item.cup.key, compName: item.cup.name, label: item.label, h: item.m.h, a: item.m.a,
          opts: { ...item.opts, ...(item.opts.neutral ? { stadium: 'campo neutral' } : venueOpts(state, item.m.h, comp)) } });
        continue;
      }
      const home = sideFor(state, item.m.h), away = sideFor(state, item.m.a);
      const res = Match.simulateMatch(home, away, item.opts.seed, item.opts);
      applyMatch(state, item.m, res, home, away, item.cup.key);
      Cups.recordResult(state, cupCtx, item, res);
    }
    // preparar los partidos del usuario (orden: copas entre semana primero si hay varios)
    for (const p of wk.pending) prepareUserMatch(state, p);
    WEEK.set(state, wk);
    return wk;
  }

  // ── partidos calientes: clásicos, rivales directos y eliminatorias decisivas
  const DERBIES = [['Barcelona SC', 'Emelec'], ['Liga de Quito', 'Barcelona SC'], ['Liga de Quito', 'Independiente del Valle'], ['Liga de Quito', 'Emelec'], ['Aucas', 'Liga de Quito'], ['El Nacional', 'Liga de Quito'],
    ['Boca Juniors', 'River Plate'], ['Racing Club', 'Independiente'], ['Rosario Central', "Newell's Old Boys"], ['Real Madrid', 'FC Barcelona'], ['Real Madrid', 'Atlético Madrid'], ['Sevilla', 'Real Betis'],
    ['Atlético Nacional', 'Millonarios'], ['América de Cali', 'Deportivo Cali'], ['Millonarios', 'Santa Fe'], ['Atlético Nacional', 'Independiente Medellín'], ['Club América', 'Guadalajara'], ['Club América', 'Cruz Azul'], ['Club América', 'Pumas UNAM'], ['Monterrey', 'Tigres UANL'],
    ['Peñarol', 'Nacional'], ['Colo-Colo', 'Universidad de Chile'], ['Universitario', 'Alianza Lima'], ['Olimpia', 'Cerro Porteño'], ['Bolívar', 'The Strongest'], ['Caracas', 'Deportivo Táchira'],
    ['Flamengo', 'Fluminense'], ['Flamengo', 'Vasco da Gama'], ['Corinthians', 'Palmeiras'], ['São Paulo', 'Corinthians'], ['Grêmio', 'Internacional'], ['Atlético Mineiro', 'Cruzeiro'],
    ['Liverpool', 'Everton'], ['Manchester United', 'Manchester City'], ['Manchester United', 'Liverpool'], ['Arsenal', 'Tottenham'], ['Chelsea', 'Tottenham'], ['Inter', 'AC Milan'], ['Roma', 'Lazio'], ['Juventus', 'Torino'], ['Juventus', 'Inter'],
    ['Celtic', 'Rangers'], ['Galatasaray', 'Fenerbahçe'], ['Beşiktaş', 'Galatasaray'], ['Benfica', 'Sporting CP'], ['FC Porto', 'Benfica'], ['Ajax', 'Feyenoord'], ['PSV', 'Ajax'], ['Borussia Dortmund', 'Schalke 04'], ['Bayern Munich', 'Borussia Dortmund'], ['PSG', 'Marseille'], ['Al-Hilal', 'Al-Nassr']];
  const DERBY_SET = new Set(DERBIES.flatMap(([a, b]) => [`${a}|${b}`, `${b}|${a}`]));
  function isDerby(state, h, a) { const A = state.teams[h], B = state.teams[a]; return !!(A && B && DERBY_SET.has(`${A.name}|${B.name}`)); }
  function isHeated(state, h, a, comp, label) {
    if (isDerby(state, h, a)) return true;
    const A = state.teams[h], B = state.teams[a];
    if (!A || !B) return false;
    if (/final|vuelta|semifinal/i.test(label || '')) return true;
    if (A.leagueId && A.leagueId === B.leagueId && state.leagues[A.leagueId]?.round > 8) {
      const t = computeTable(state, A.leagueId), i = t.findIndex(r => r.id === h), j = t.findIndex(r => r.id === a);
      if (Math.abs(i - j) <= 2 && Math.min(i, j) <= 3) return true;
    }
    return false;
  }
  function prepareUserMatch(state, p) {
    p.opts.heated = isHeated(state, p.h, p.a, p.comp, p.label);
    p.opts.derby = isDerby(state, p.h, p.a);
    p.opts.protestSide = p.h === state.userTeamId ? 0 : 1;
    p.mgrBanned = (state.user.mgrBan || 0) > 0;
    p.lineupNotes = (userLineup(state).replaced || []).map(([o, i]) => `${o.name} no está disponible; entra ${i.name}.`);
    if (state.user.autoRotate && !p.autoRotated) {
      p.autoRotated = true;
      const r = applySuggestions(state, p.h === state.userTeamId ? p.a : p.h, 'swaps');
      p.lineupNotes.push(...r.applied.swaps.map(sw => `🔄 Rotación automática: ${sw.inName} por ${sw.outName} (${sw.why}).`));
    }
    p.home = sideFor(state, p.h);
    p.away = sideFor(state, p.a);
    p.userSide = p.h === state.userTeamId ? 0 : 1;
    p.runner = Match.createMatch(p.home, p.away, p.opts.seed, p.opts);
    p.id = `${state.season}-${state.week}-${p.comp}`;
  }

  /** Cierra un partido del usuario (ya jugado en directo o no) y lo registra. */
  function completeUserMatch(state, p) {
    const res = p.runner.result();
    if (p.done) return p.report;
    p.done = true;
    p.playedDay = state.day;
    if (p.kind === 'league') {
      p.m.r = { hg: res.hg, ag: res.ag };
      applyMatch(state, p.m, res, p.home, p.away, null);
    } else {
      applyMatch(state, p.item.m, res, p.home, p.away, p.comp);
      Cups.recordResult(state, cupCtx, p.item, res);
    }
    for (const pl of state.teams[state.userTeamId].squad) { delete pl._capBoost; delete pl._talk; delete pl._hot; delete pl._knock; pl.lastMatchDay = state.day; pl.lastMatchWeek = state.week; }
    state.user.tacPrep = 0;
    // disciplina del entrenador
    {
      const u = state.user, side = p.userSide ?? (p.h === state.userTeamId ? 0 : 1), mc = res.mgr?.[side];
      if (p.mgrBanned) u.mgrBan = Math.max(0, (u.mgrBan || 0) - 1);
      const opp = state.teams[side === 0 ? p.a : p.h];
      if (mc?.r) {
        const fine = roundMoney(u.revBase * 0.05);
        u.mgrBan = (u.mgrBan || 0) + (Math.random() < 0.3 ? 2 : 1); u.budget -= fine; addExpense(state, 'Multas y sanciones', fine);
        u.boardConf = clamp(u.boardConf - 3, 0, 100);
        news(state, 'board', '🟥 Sanción al entrenador', `El comité de disciplina te castiga con <b>${u.mgrBan} partido(s)</b> sin sentarte en el banquillo y una multa de ${money(fine)} por la expulsión ante ${opp?.name}. Verás el partido desde la grada: dirigirá tu segundo entrenador${u.staff?.assistant ? `, ${u.staff.assistant.name}` : ''} y no podrás hacer cambios.`);
      } else if (mc?.y) {
        u.mgrYellows = (u.mgrYellows || 0) + 1;
        if (u.mgrYellows >= 3) { u.mgrYellows = 0; u.mgrBan = (u.mgrBan || 0) + 1; news(state, 'board', '🟨 Ciclo de amarillas', 'Acumulas 3 amarillas como entrenador: cumplirás 1 partido de sanción en la grada.'); }
      }
      const oc = res.mgr?.[1 - side];
      if (oc?.r) news(state, 'world', `${opp?.name}: su entrenador, expulsado`, `El técnico de ${opp?.name} vio la roja en el partido ante nosotros y se perderá su próximo encuentro.`);
    }
    const key = p.id;
    const report = { key, week: state.week, round: p.round ?? null, comp: p.comp, compName: p.compName, label: p.label, h: p.h, a: p.a, ...res, lineupNotes: p.lineupNotes };
    if (p.kind === 'league') p.m.rep = key; else p.item.m.rep = key;
    state.reports[key] = compactReport(report);
    recordClubMatch(state, report);
    const keys = Object.keys(state.reports);
    if (keys.length > 10) delete state.reports[keys[0]];
    p.report = report;
    WEEK.get(state)?.reports.push(report);
    return report;
  }

  /** Termina la semana: finanzas, noticias, avance de copas y de jornada. */
  function endWeek(state) {
    try { reviewGoals(state, false); } catch (e) { /* objetivos opcionales */ }
    const wk = WEEK.get(state) || beginWeek(state);
    for (const p of wk.pending) if (!p.done) { p.runner.toEnd(); completeUserMatch(state, p); }
    { const ul = state.leagues[state.userLeagueId]; try { recordAttendance(state, ul, ul.round, wk.reports); } catch (e) { /* opcional */ } }
    for (const lg of Object.values(state.leagues)) if (lg.round < lg.fixtures.length && lg.fixtures[lg.round].every(m => m.r)) lg.round++;
    startPlayoffs(state);
    Cups.advanceAll(state, cupCtx);
    try { processAwards(state); } catch (e) { console.warn('premios', e); }
    weeklyUpdate(state, wk.reports);
    worldNews(state, makeRng(`${state.seed}:wn:${state.season}:${state.week}`), wk.leadersBefore);
    buildIssue(state, wk.reports);
    socialFeed(state, wk.reports);
    followersWeekly(state, wk.reports);
    personasWeekly(state, wk.reports);
    state.week++;
    state.day = 0;
    WEEK.delete(state);
    try { if (state.leagues[state.userLeagueId].round < seasonLength(state)) weeklyReports(state); } catch (e) { console.warn('informes', e); }
    state.metadata.gameweek = Math.min(state.leagues[state.userLeagueId].round + 1, seasonLength(state));
    state.metadata.lastPlayedDate = new Date().toISOString();

    const leaguesDone = () => Object.values(state.leagues).every(l => l.round >= l.fixtures.length);
    if (state.leagues[state.userLeagueId].round >= seasonLength(state) && !Cups.userPlayoffPending(state)) {
      // terminar lo pendiente (otras ligas más largas y copas) automáticamente
      let guard = 0;
      while ((!leaguesDone() || !Cups.allDone(state)) && guard++ < 80) {
        const w = beginWeek(state);
        for (const p of w.pending) { p.runner.toEnd(); completeUserMatch(state, p); }
        for (const lg of Object.values(state.leagues)) if (lg.round < lg.fixtures.length && lg.fixtures[lg.round].every(m => m.r)) lg.round++;
        startPlayoffs(state);
        Cups.advanceAll(state, cupCtx);
        try { processAwards(state); } catch (e) { /* opcional */ }
        WEEK.delete(state);
        state.week++;
      }
      state.seasonOver = true;
      seasonEndNews(state);
    }
    return wk.reports;
  }

  /** Ligas con formato real (liguilla, cuadrangulares, hexagonal…): arranca su fase final al acabar la regular. */
  function startPlayoffs(state) {
    for (const lg of Object.values(state.leagues)) {
      if (lg.round >= lg.fixtures.length && lg.tier === 1 && Cups.PLAYOFFS[lg.country] && !state.cups[`PO-${lg.id}`]) {
        try { Cups.startLeaguePlayoff(state, cupCtx, lg, computeTable(state, lg.id)); } catch (e) { console.warn('playoff', e); }
      }
    }
  }
  /** Juega la semana entera sin interacción (pruebas / simulación rápida). */
  function playWeek(state) {
    if (!state.dailyMode) {
      const wk = beginWeek(state);
      for (const p of wk.pending) { p.runner.toEnd(); completeUserMatch(state, p); }
      return endWeek(state)[0] || null;
    }
    const reports = [];
    for (let guard = 0; guard < 20 && !state.seasonOver; guard++) {
      const r = advanceDay(state);
      if (r.match) { r.match.runner.toEnd(); reports.push(completeUserMatch(state, r.match)); continue; }
      // decisiones pendientes: en simulación automática se elige la opción prudente
      for (const m of state.inbox.filter(x => x.decision && !x.done && x.auto !== false)) resolveDecision(state, m.id, Math.min(1, m.decision.options.length - 1));
      if (r.endOfWeek || r.seasonOver) break;
    }
    return reports[0] || null;
  }

  // contexto que usa cups.js
  const cupCtx = {
    teamStrength: t => teamStrength(t),
    seasonLength: s => seasonLength(s),
    news: (...a) => news(...a),
    money: v => money(v),
    ensureGuest: (state, d) => ensureGuest(state, d),
    userTieResult: (state, cup, st, won, rivalId) => {
      const rival = state.teams[rivalId]?.name || 'el rival';
      const def = Cups.CONT[cup.key];
      if (won && st.name !== 'Final') {
        const prize = def ? def.prize[st.name.startsWith('Cuartos') ? 1 : st.name.startsWith('Semi') ? 2 : 1] : roundMoney(state.user.revBase * 1.2);
        state.user.budget += prize; addIncome(state, 'Premios de copas', prize);
        news(state, 'match', `¡Pasamos de ronda en la ${cup.name}!`, `Eliminamos a ${rival} en ${st.name.toLowerCase()}. Premio: <b>${money(prize)}</b>.`);
      } else if (!won) {
        news(state, 'match', `Eliminados de la ${cup.name}`, `${rival} nos elimina en ${st.name.toLowerCase()}.`);
        if (st.name === 'Final' && def) { state.user.budget += def.prize[3]; addIncome(state, 'Premios de copas', def.prize[3]); }
      }
    },
    cupFinished: (state, cup) => {
      const champ = state.teams[cup.champion];
      const mine = cup.champion === state.userTeamId;
      if (mine) {
        const def = Cups.CONT[cup.key];
        const prize = def ? def.prize[4] : cup.type === 'super' ? roundMoney(state.user.revBase * 3) : cup.type === 'world' ? 25e6 : roundMoney(state.user.revBase * 6);
        state.user.budget += prize; addIncome(state, 'Premios de copas', prize);
        state.user.fans = clamp(state.user.fans + 12, 5, 100);
        state.user.boardConf = clamp(state.user.boardConf + 10, 0, 100);
        for (const p of state.teams[state.userTeamId].squad) p.mor = clamp(p.mor + 10, 10, 100);
        const titleBonus = sponsorBonus(state, 'title');
        const cs = cupStory(state, cup);
        const cap = state.teams[state.userTeamId].squad.find(p => p.id === state.user.captain);
        news(state, 'board', `🏆 ¡CAMPEONES de la ${cup.name}!`, `<b>${cs.date}</b> · ¡${champ.name} levanta la ${cup.name}${cs.ru ? ` tras vencer a ${cs.ru.name}` : ''}!${cap ? ` ${cap.name}, el capitán, alza el trofeo.` : ''}<br><br>`
          + (cs.finalTxt ? `<b>🏟️ La final</b><br>${cs.finalTxt}<br><br>` : '')
          + (cs.path.length ? `<b>🛣️ Camino al título</b><br>${cs.path.join('<br>')}<br><br>` : '')
          + `<b>📚 Palmarés</b>: ${cs.times === 1 ? 'primer título de esta competición en tu etapa' : `${cs.times}ª ${cup.name} en tu etapa`}${cs.streak ? ' · ¡Bicampeones!' : ''}.<br>`
          + `<b>💰 Premios</b>: ${money(prize)}${titleBonus ? ` · bonus de patrocinadores ${money(titleBonus)}` : ''}.<br>`
          + `<b>🎉 Efecto</b>: afición +12, confianza de la directiva +10 y la moral del vestuario por las nubes. Habrá caravana por la ciudad.`);
        try {
          post(state, { author: champ.name, handle: '@' + (champ.short || champ.name).replace(/\s+/g, ''), avatar: '🏆', kind: 'club', mood: 'W', situation: 'titulo', text: `🏆 ¡¡CAMPEONES DE LA ${cup.name.toUpperCase()}!! ${cs.finalTxt ? cs.finalTxt.split('<br>')[0].replace(/<[^>]+>/g, '') : ''} Gracias a todos los que creyeron. ¡Esto es para vosotros! 💛` });
        } catch (e) { /* redes opcionales */ }
      } else if (cup.type !== 'domestic' || cup.country === state.leagues[state.userLeagueId].country) {
        const cs = cupStory(state, cup);
        news(state, 'world', `🏆 ${champ?.name} gana la ${cup.name}`, `<b>${cs.date}</b> · ${champ?.name} se proclama campeón de la ${cup.name}${cs.ru ? ` ante ${cs.ru.name}` : ''}.<br><br>`
          + (cs.finalTxt ? `<b>La final</b>: ${cs.finalTxt}<br>` : '') + (cs.path.length ? `<b>Camino</b>: ${cs.path.join(' · ')}<br>` : '')
          + (cs.times > 1 ? `Es su ${cs.times}º título de esta copa desde que empezó tu carrera${cs.streak ? ' (y repite)' : ''}.` : ''), { league: champ?.leagueId });
      }
    },
  };

  /** Crónica de una copa ganada: final, camino al título, goleadores y palmarés. */
  function cupStory(state, cup) {
    const champ = state.teams[cup.champion], ru = state.teams[cup.runnerUp];
    const fin = cup.stages.at(-1), tie = fin?.ties?.find(t => t.a === cup.champion || t.b === cup.champion) || fin?.ties?.[0];
    const legs = (tie?.m || []).filter(m => m?.r);
    const pname = id => { const f = id && findPlayer(state, id); return f ? f.p.name : null; };
    let finalTxt = '';
    if (legs.length) {
      finalTxt = legs.map(m => `${state.teams[m.h]?.name} <b>${m.r.hg}-${m.r.ag}</b> ${state.teams[m.a]?.name}${m.r.pens ? ` (penaltis ${m.r.pens[0]}-${m.r.pens[1]})` : ''}`).join(' · ');
      const rep = legs.map(m => m.rep && state.reports?.[m.rep]).filter(Boolean).at(-1);
      if (rep) {
        const goals = rep.events.filter(e => e.type === 'goal').map(e => `${e.og ? `${pname(e.og) || '—'} (p.p.)` : pname(e.pid) || '—'} ${e.label || e.min + "'"}`);
        if (goals.length) finalTxt += `<br>⚽ ${goals.join(', ')}`;
        if (rep.motm) finalTxt += `<br>⭐ Figura de la final: <b>${pname(rep.motm) || '—'}</b>`;
      }
    }
    // camino al título
    const path = [];
    for (const st of cup.stages) {
      if (st.kind === 'league') {
        const tb = Cups.leagueTableCup(state, st), i = tb.findIndex(r => r.id === cup.champion);
        if (i >= 0) path.push(`Fase liga: ${i + 1}º de ${tb.length} (${tb[i].pts} pts)`);
      } else if (st.kind === 'group') {
        const g = st.groups.find(x => x.teams.includes(cup.champion));
        if (g) { const tb = Cups.groupTable(state, g); path.push(`Grupo ${g.name}: ${tb.findIndex(r => r.id === cup.champion) + 1}º (${tb.find(r => r.id === cup.champion)?.pts ?? 0} pts)`); }
      } else {
        const t = st.ties.find(x => x.a === cup.champion || x.b === cup.champion);
        if (!t || t.b == null) continue;
        const opp = state.teams[t.a === cup.champion ? t.b : t.a];
        const res = (t.m || []).filter(m => m?.r).map(m => `${m.h === cup.champion ? m.r.hg : m.r.ag}-${m.h === cup.champion ? m.r.ag : m.r.hg}${m.r.pens ? ' p.' : ''}`).join(', ');
        if (st !== fin) path.push(`${st.name}: ${opp?.name || '—'} (${res || '—'})`);
      }
    }
    const times = (state.trophies || []).filter(x => x.key === cup.key && x.teamId === cup.champion).length;
    const seasons = (state.trophies || []).filter(x => x.key === cup.key && x.teamId === cup.champion).map(x => x.season);
    const streak = seasons.length >= 2 && seasons.at(-2) === state.season - 1;
    const date = fmtDate(state, state.week, 3, true);
    return { finalTxt, path, times, streak, date, champ, ru };
  }

  /** Crea (si no existe) un equipo invitado de otra liga/país para las copas. */
  function ensureGuest(state, d) {
    if (state.teams[d.id]) return state.teams[d.id];
    const squad = buildSquad({ id: d.id, reputation: d.reputation }, { id: 'G', avgOverall: d.avgOverall, country: d.country }, null);
    const t = { id: d.id, name: d.name, short: d.shortName, clubId: d.clubId || null, rep: d.reputation || 3, leagueId: null, guest: true, country: d.country,
      stadium: d.stadium || { name: `Estadio ${d.name}`, capacity: 30000 }, formation: pickFormation(d.id), mentality: 0, squad, budget: 0 };
    state.teams[d.id] = t;
    return t;
  }

  function compactReport(r) {
    return { key: r.key, week: r.week, comp: r.comp, compName: r.compName, label: r.label, pens: r.pens, round: r.round, h: r.h, a: r.a, hg: r.hg, ag: r.ag, stats: r.stats, motm: r.motm, ratings: r.ratings, shots: r.shots,
      events: r.events.filter(e => !e.quiet && ['goal', 'red', 'injury', 'yellow', 'sub', 'half', 'end', 'kickoff', 'save', 'miss', 'brawl', 'mgr-red', 'mgr-yellow'].includes(e.type)) };
  }

  function applyMatch(state, m, res, home, away, compKey) {
    const sides = [home, away];
    const teams = [state.teams[m.h], state.teams[m.a]];
    const goalsAgainst = [res.ag, res.hg];
    sides.forEach((side, si) => {
      const played = new Set([...side.xi.map(e => e.p.id)]);
      for (const id of Object.keys(res.minutes)) if (res.players[id]?.side === si) played.add(id);
      const result = si === 0 ? Math.sign(res.hg - res.ag) : Math.sign(res.ag - res.hg);
      for (const p of teams[si].squad) {
        if (p.sus > 0 && !played.has(p.id)) p.sus--;
        if (!played.has(p.id)) continue;
        const mins = res.minutes[p.id] || 0;
        if (!mins) continue;
        const st = res.players[p.id] || { g: 0, a: 0, yc: 0, rc: 0 };
        const rt = res.ratings[p.id] || 6;
        if (compKey) {
          p.sc ||= {};
          const c = (p.sc[compKey] ||= { apps: 0, g: 0, a: 0 });
          c.apps++; c.g += st.g; c.a += st.a;
        } else {
          p.s.apps++; p.s.g += st.g; p.s.a += st.a; p.s.yc += st.yc; p.s.rc += st.rc;
          p.s.rt += rt;
          p.wk = { w: state.week, rt, g: st.g, a: st.a };
          if (res.motm === p.id) p.s.motm++;
          if (goalsAgainst[si] === 0 && (p.pos === 'GK' || POS_GROUP[p.pos] === 'DEF') && mins >= 60) p.s.cs++;
        }
        p.form = (p.form || []).concat(rt).slice(-5);
        if (teams[si].id === state.userTeamId && p.bonuses && (p.bonuses.goal || p.bonuses.app)) {
          state.user.pendingBonuses = (state.user.pendingBonuses || 0) + (p.bonuses.app || 0) + (p.bonuses.goal || 0) * st.g;
        }
        const slot = side.xi.find(e => e.p.id === p.id)?.slot || p.pos;
        p.fit = Math.max(30, p.fit - mins * 0.2 * Core.drainFactor(p, slot) - mins * Math.max(0, p.age - 30) * 0.008);
        p.mor = clamp(p.mor + result * 3 + (rt >= 7.5 ? 2 : rt < 6 ? -2 : 0), 10, 100);
        if (st.rc) p.sus = st.yc >= 2 ? 1 : 2;
        else if (st.yc) { p.yc++; if (p.yc >= 5) { p.sus = 1; p.yc = 0; } }
      }
    });
    try { awardTrack(state, compKey, teams, res, sides); } catch (e) { /* premios opcionales */ }
    try { eloUpdate(state, m.h, m.a, res.hg, res.ag, compKey); } catch (e) { /* ranking opcional */ }
    for (const inj of res.injuries) {
      const t = teams[inj.side];
      const p = t.squad.find(x => x.id === inj.pid);
      if (p) p.inj = t.id === state.userTeamId ? Math.max(1, Math.round(inj.weeks * (1.1 - 0.1 * state.user.facilities.medical) * (hasX(state, 'hybrid') ? 0.88 : 1) * (hasX(state, 'science') ? 0.9 : 1) * (1 - 0.05 * staffStars(state, 'doctor'))) - (hasX(state, 'cryo') && inj.weeks >= 3 ? 1 : 0)) : inj.weeks;
    }
  }

  function weeklyUpdate(state, reports) {
    reports = reports || [];
    const report = reports[0] || null;
    const u = state.user;
    const team = state.teams[state.userTeamId];
    const tr = TRAINING.intensity[u.training.intensity];
    const focus = u.training.focus;
    const rng = makeRng(`${state.seed}:wk:${state.season}:${state.week}`);
    const playedIds = new Set(reports.flatMap(r => Object.keys(r.minutes).filter(id => r.players[id] && r.players[id].side === (r.h === state.userTeamId ? 0 : 1))));

    // ── todos los equipos: recuperación y lesiones ──
    for (const t of Object.values(state.teams)) {
      const isUser = t.id === state.userTeamId;
      for (const p of t.squad) {
        const wasInjured = p.inj > 0;
        if (p.inj > 0) p.inj--;
        if (wasInjured && !p.inj && isUser) news(state, 'medical', `✅ ${p.name} recibe el alta`, `${p.name} ya está disponible tras su lesión. Llega con un físico del ${Math.round(p.fit)}%${p.fit < 80 ? ': conviene darle minutos poco a poco' : ' y listo para competir'}. ${state.user.xi.includes(p.id) ? 'Sigue en tu once.' : 'Puedes volver a meterlo en el once desde Tácticas.'}`, { pid: p.id, actions: [{ label: '📋 Tácticas', act: 'nav', id: 'tactics' }] });
        if (isUser && state.dailyMode) { /* la recuperación del usuario va por sesiones diarias */ } else {
        const staRec = (0.75 + Core.staOf(p) / 300) * (p.age >= 33 ? 0.8 : p.age >= 30 ? 0.9 : p.age <= 23 ? 1.08 : 1);
        const rec = 13 * staRec * (isUser ? tr.rec * (0.9 + 0.05 * u.facilities.medical) : 1) * (focus === 'fitness' && isUser ? 1.25 : 1);
        p.fit = Math.min(100, p.fit + rec);
        }
        p.mor += (66 - p.mor) * 0.06; // la moral vuelve poco a poco a un estado normal
        if (isUser) {
          // entrenamiento: progresión semanal
          const group = POS_GROUP[p.pos];
          const focusMatch = (focus === 'attack' && group === 'ATT') || (focus === 'defense' && (group === 'DEF' || group === 'GK')) ||
            (focus === 'youth' && p.age <= 21) || focus === 'balanced';
          const minutesF = playedIds.has(p.id) ? 1.3 : 0.8;
          if (!state.dailyMode && p.ovr < p.pot && p.age <= 29) {
            const base = p.age <= 21 ? 0.09 : p.age <= 24 ? 0.06 : 0.025;
            const facF = 0.76 + 0.12 * u.facilities.training;
            if (rng.chance(base * tr.grow * facF * minutesF * (focusMatch ? (focus === 'balanced' ? 1 : 1.6) : 0.7))) {
              grow(state, p);
              if (p.ovr >= 75 && rng.chance(0.4)) news(state, 'training', `${p.name} sigue creciendo`, `El cuerpo técnico destaca la evolución de ${p.name}: ahora tiene <b>${p.ovr}</b> de media.`);
            }
          }
          if (u.training.intensity === 'high' && p.fit < 75 && rng.chance(0.012 * tr.inj) && !p.inj) {
            p.inj = rng.int(1, 3);
            news(state, 'medical', `Lesión en el entrenamiento`, `${p.name} se ha lesionado entrenando. Baja de ${p.inj} semana(s). Considera bajar la intensidad.`);
          }
          if (report) {
            p.benchRun = playedIds.has(p.id) ? 0 : (p.benchRun || 0) + 1;
            const promised = p.role ? ROLE_ORDER.indexOf(p.role) : (p.ovr >= teamStrength(team) ? 2 : 0);
            if (!playedIds.has(p.id) && !p.inj && promised >= 2 && p.benchRun >= 2) p.mor = clamp(p.mor - (promised === 3 ? 5 : 3), 10, 100);
            else if (!playedIds.has(p.id) && promised === 1 && p.benchRun >= 4) p.mor = clamp(p.mor - 1, 10, 100);
          }
        }
      }
    }

    // ── finanzas ──
    const lg = state.leagues[state.userLeagueId];
    autoSponsors(state);
    const wages = wagesTotal(state);
    const income = {};
    const lc = loanCost(state);
    const expense = { 'Salarios de la plantilla': wages - lc, 'Mantenimiento de instalaciones': facilityUpkeep(state), 'Cuerpo técnico y empleados': roundMoney(staffWages(state) + (wages - lc) * 0.03) };
    if (lc) expense['Sueldo de mis cedidos'] = lc;
    if ((u.bteam || []).length) expense['Filial (equipo B)'] = roundMoney(bTeamWages(state) + u.revBase * 0.01);
    expense['Cantera y ojeo juvenil'] = roundMoney(u.revBase * (0.006 + (u.facilities?.academy || 2) * 0.002 + ACAD_SCOUT[u.acadScout || 'local'].cost));
    const sps = Object.values(u.sponsors).filter(Boolean);
    income['Patrocinio'] = roundMoney(sps.reduce((a, x) => a + x.weekly, 0) * (1 - (u.investorCut || 0)));
    if (inContinental(state)) { const b = sps.reduce((a, x) => a + (x.continental || 0), 0); if (b) income['Bonus continental (patrocinio)'] = b; }
    income['Derechos de TV'] = u.tvAdvance === state.season ? 0 : roundMoney(u.revBase * 0.26);
    income['Tienda online y licencias'] = roundMoney(u.revBase * 0.02 * kitBoost(state) * commercialBoost(state));
    if (hasX(state, 'museum')) income['Museo y tour del estadio'] = roundMoney(u.revBase * (0.025 + 0.004 * (state.trophies || []).filter(x => x.teamId === state.userTeamId).length));
    if (hasX(state, 'esports')) income['eSports y contenido digital'] = roundMoney(u.revBase * 0.008);
    try { extrasWeek(state); sponsorWeek(state, reports); } catch (e) { /* opcional */ }
    debtWeek(state, expense, wages);
    for (const r of reports) {
      if (r.h !== state.userTeamId || r.neutral) expense['Viajes y concentraciones'] = (expense['Viajes y concentraciones'] || 0) + roundMoney(u.revBase * (Cups.CONT[r.comp] ? 0.03 : 0.012));
      const isHome = r.h === state.userTeamId;
      const won = isHome ? (r.hg > r.ag || (r.pens && r.pens[0] > r.pens[1])) : (r.ag > r.hg || (r.pens && r.pens[1] > r.pens[0]));
      const winB = won ? sps.reduce((a, x) => a + (x.win || 0), 0) : 0;
      if (winB) income['Bonus de patrocinio'] = (income['Bonus de patrocinio'] || 0) + winB;
      if (isHome && !r.neutral) {
        const comp = r.comp === state.userLeagueId || state.leagues[r.comp] ? 'league' : Cups.CONT[r.comp] || state.cups?.[r.comp]?.type === 'world' ? 'continental' : 'cup';
        const est = matchdayEstimate(state, comp, isHome ? r.a : r.h);
        income['Taquilla'] = (income['Taquilla'] || 0) + roundMoney(est.revenue * (hasX(state, 'vip') ? 1.08 : 1));
        income['Merchandising y bares'] = (income['Merchandising y bares'] || 0) + roundMoney(est.att * est.avgPrice * 0.12 * kitBoost(state) * commercialBoost(state));
        expense['Gastos de estadio'] = (expense['Gastos de estadio'] || 0) + roundMoney(u.revBase * 0.08);
        r.attendance = est.att; r.priceRatio = est.priceRatio;
      }
    }
    // socios: cuotas mensuales cada 4 semanas
    updateMembers(state);
    if (state.week % 4 === 3) { const m = membersMonthly(state); if (m) income['Socios (cuotas mensuales)'] = m; }
    if (u.pendingBonuses) { expense['Primas por partido y gol'] = roundMoney(u.pendingBonuses); u.pendingBonuses = 0; }
    for (const ins of (u.installments || [])) {
      if (ins.next <= state.week && ins.left > 0) {
        const amt = roundMoney(ins.amount / ins.left);
        expense['Plazos de fichajes'] = (expense['Plazos de fichajes'] || 0) + amt;
        ins.amount -= amt; ins.left--; ins.next = state.week + ins.every;
      }
    }
    u.installments = (u.installments || []).filter(i => i.left > 0);
    const inc = sum(income), exp = sum(expense);
    u.budget += inc - exp;
    try { wagesCheck(state, wages); } catch (e) { console.warn('deudas', e); }
    u.finances.history.push({ w: state.week, s: state.season, inc, exp, bal: u.budget, income, expense, cv: clubValue(state).total });
    for (const h of u.finances.history.slice(0, -8)) { delete h.income; delete h.expense; } // el detalle solo de las últimas semanas
    if (u.finances.history.length > 60) u.finances.history.shift();
    for (const [k, v] of Object.entries(income)) u.finances.season.income[k] = (u.finances.season.income[k] || 0) + v;
    for (const [k, v] of Object.entries(expense)) u.finances.season.expense[k] = (u.finances.season.expense[k] || 0) + v;
    if (u.budget < 0 && !u._redWarned) { u._redWarned = true; news(state, 'board', 'Preocupación financiera', `El club está en números rojos (${money(u.budget)}). La directiva te pide vender, subir entradas o reducir salarios.`); }
    if (u.budget >= 0) u._redWarned = false;

    // ── obras ──
    for (const up of u.upgrades) {
      up.weeks--;
      if (up.weeks <= 0) {
        u.facilities[up.type]++;
        news(state, 'finance', `Obras terminadas: ${FACILITIES[up.type].label}`, `La instalación sube a nivel ${u.facilities[up.type]}. ${FACILITIES[up.type].desc}`);
      }
    }
    u.upgrades = u.upgrades.filter(x => x.weeks > 0);

    // ── informe del partido, junta y moral ──
    for (const r of reports) matchNews(state, r);

    // ── mercado ──
    const win = transferWindow(state);
    expireOffers(state);
    if (win.open) {
      incomingOffers(state, rng);
      aiTransfers(state, rng);
      if (win.closesIn === 1) {
        // ⏰ día de cierre: los clubes se lanzan a por los últimos fichajes
        for (let k = 0; k < 4; k++) aiTransfers(state, rng);
        incomingOffers(state, rng);
        try { deadlineNews(state, win); } catch (e) { console.warn('cierre de mercado', e); }
      }
    }
  }
  /** Resumen del día de cierre de mercado: los traspasos más caros de la semana en el mundo. */
  function deadlineNews(state, win) {
    const list = state.transfers.filter(t => t.s === state.season && t.w === state.week).sort((a, b) => (b.fee || 0) - (a.fee || 0));
    const mine = list.filter(t => t.from === state.teams[state.userTeamId].name || t.to === state.teams[state.userTeamId].name);
    news(state, 'transfer', `⏰ Cierre del ${win.name.toLowerCase()}: ${list.length} traspaso(s) en el último día`,
      (list.length ? `<b>Los movimientos más sonados</b><br>${list.slice(0, 10).map(t => `• ${t.name}: ${t.from} → <b>${t.to}</b>${t.fee ? ` (${money(t.fee)})` : ' (libre)'}`).join('<br>')}` : 'Un cierre tranquilo: ningún club se movió en el último momento.')
      + (mine.length ? `<br><br><b>Tu club</b>: ${mine.map(t => t.name).join(', ')}.` : '')
      + `<br><br>El mercado queda cerrado: desde ahora solo puedes fichar agentes libres.`);
  }

  function matchNews(state, r) {
    const u = state.user;
    const isHome = r.h === state.userTeamId;
    const my = isHome ? r.hg : r.ag, opp = isHome ? r.ag : r.hg;
    const oppTeam = state.teams[isHome ? r.a : r.h];
    const myTeam = state.teams[state.userTeamId];
    const result = Math.sign(my - opp);
    // expectativa según fuerza relativa
    const diff = teamStrength(myTeam) - teamStrength(oppTeam) + (isHome ? 1.5 : -1.5);
    const expPts = 1.35 + 0.9 * Math.tanh(diff / 4);
    const pts = result > 0 ? 3 : result === 0 ? 1 : 0;
    const before = u.boardConf;
    u.boardConf = clamp(u.boardConf + Math.round((pts - expPts) * 2.5), 0, 100);
    const motm = myTeam.squad.find(p => p.id === r.motm) || oppTeam.squad.find(p => p.id === r.motm);
    const word = result > 0 ? 'Victoria' : result < 0 ? 'Derrota' : 'Empate';
    {
      const pn = id => myTeam.squad.find(x => x.id === id)?.name || oppTeam.squad.find(x => x.id === id)?.name || '—';
      const goals = (r.events || []).filter(e => e.type === 'goal');
      const gl = side => goals.filter(e => e.side === side).map(e => `${e.og ? `${pn(e.og)} (p.p.)` : pn(e.pid)} ${e.label || e.min + "'"}${e.aid ? ` <small>(asist. ${pn(e.aid).split(' ').slice(-1)[0]})</small>` : ''}`).join(', ');
      const mySide = isHome ? 0 : 1, st = r.stats || [{}, {}];
      const poss = st[0].poss + st[1].poss ? Math.round(st[mySide].poss / (st[0].poss + st[1].poss) * 100) : 50;
      const rated = myTeam.squad.filter(x => r.ratings?.[x.id] != null).sort((a, b) => r.ratings[b.id] - r.ratings[a.id]);
      const best = rated.slice(0, 3), worst = rated.at(-1);
      const surprise = pts - expPts;
      const tone = result > 0 ? (surprise > 1.2 ? '¡Golpe sobre la mesa! Nadie esperaba esta victoria.' : my - opp >= 3 ? 'Exhibición del equipo, goleada incluida.' : 'Tres puntos trabajados.')
        : result < 0 ? (surprise < -1.2 ? 'Tropiezo inesperado: había que ganar este partido.' : opp - my >= 3 ? 'Noche para olvidar. Duro correctivo.' : 'Derrota ajustada; toca levantarse.')
          : surprise > 0.3 ? 'Punto valioso ante un rival superior.' : 'Empate con sabor a poco.';
      let tbl = '';
      if (r.comp === state.userLeagueId) {
        const t = computeTable(state, state.userLeagueId), i = t.findIndex(x => x.id === myTeam.id);
        if (i >= 0) tbl = `<br><b>📊 Clasificación</b>: ${i + 1}º con ${t[i].pts} puntos${i > 0 ? ` · a ${t[0].pts - t[i].pts} del líder (${state.teams[t[0].id].name})` : ' · ¡LÍDERES!'}${t[i + 1] ? ` · ${t[i].pts - t[i + 1].pts} de ventaja sobre el ${i + 2}º` : ''}.`;
      }
      const boardTxt = u.boardConf !== before ? ` La directiva ${u.boardConf > before ? 'aplaude' : 'toma nota'} (confianza ${before} → ${u.boardConf}).` : '';
      news(state, 'match', `${word}: ${state.teams[r.h].name} ${r.hg}-${r.ag} ${state.teams[r.a].name}`,
        `<b>${r.compName || ''}${r.label ? ` · ${r.label}` : ''}</b> · ${fmtDate(state, state.week, Math.min(6, state.day))}${r.attendance ? ` · 👥 ${r.attendance.toLocaleString('es')}` : ''}${r.pens ? ` · penaltis ${r.pens[0]}-${r.pens[1]}` : ''}<br><br>`
        + `<i>${tone}</i>${boardTxt}<br><br>`
        + (goals.length ? `<b>⚽ Goles</b><br>${state.teams[r.h].name}: ${gl(0) || '—'}<br>${state.teams[r.a].name}: ${gl(1) || '—'}<br><br>` : '')
        + `<b>📈 Estadísticas</b>: posesión ${poss}% · tiros ${st[mySide].shots ?? '–'}-${st[1 - mySide].shots ?? '–'} · a puerta ${st[mySide].onT ?? '–'}-${st[1 - mySide].onT ?? '–'} · xG ${(st[mySide].xg ?? 0).toFixed(1)}-${(st[1 - mySide].xg ?? 0).toFixed(1)}<br>`
        + (motm ? `<b>⭐ Jugador del partido</b>: ${motm.name} (${r.ratings[motm.id]})<br>` : '')
        + (best.length ? `<b>👍 Mejores</b>: ${best.map(x => `${x.name.split(' ').slice(-1)[0]} ${r.ratings[x.id]}`).join(' · ')}${worst && r.ratings[worst.id] < 6 ? ` · <b>👎</b> ${worst.name.split(' ').slice(-1)[0]} ${r.ratings[worst.id]}` : ''}` : '')
        + tbl, { report: r.key });
    }
    for (const inj of r.injuries.filter(i => (i.side === 0) === isHome)) {
      const p = myTeam.squad.find(x => x.id === inj.pid);
      if (p) {
        const kinds = inj.weeks >= 6 ? ['rotura muscular', 'esguince de rodilla', 'lesión de ligamentos'] : inj.weeks >= 3 ? ['distensión en el isquiotibial', 'esguince de tobillo', 'contusión muscular'] : ['sobrecarga', 'golpe en el tobillo', 'molestias musculares'];
        const kind = kinds[Core.hashString(p.id + state.week) % kinds.length];
        const sub = myTeam.squad.filter(x => x.id !== p.id && !x.inj && POS_GROUP[x.pos] === POS_GROUP[p.pos]).sort((a, b) => b.ovr - a.ovr)[0];
        news(state, 'medical', `🚑 Lesión: ${p.name} (${kind})`, `${p.name} sufre una <b>${kind}</b> y estará de baja <b>${p.inj || inj.weeks} semana(s)</b>: volvería hacia el <b>${fmtDate(state, state.week + (p.inj || inj.weeks), 0)}</b>.${sub ? ` Su sustituto natural es ${sub.name} (${sub.ovr}).` : ''}${state.user.facilities.medical >= 4 ? ' Los servicios médicos del club aceleran la recuperación.' : ''}`, { pid: p.id, actions: [{ label: '📋 Ajustar el once', act: 'nav', id: 'tactics' }] });
      }
    }
    for (const p of myTeam.squad.filter(p => p.sus > 0 && r.players[p.id] && (r.players[p.id].rc || r.players[p.id].yc))) {
      const nx = nextUserFixture(state); const nopp = nx && !nx.bye ? state.teams[nx.h === state.userTeamId ? nx.a : nx.h] : null;
      news(state, 'medical', `🟥 Sanción: ${p.name}`, `${p.name} cumplirá <b>${p.sus} partido(s)</b> de sanción${r.players[p.id]?.rc ? ' por la expulsión' : ' por acumulación de amarillas'}.${nopp ? ` Se pierde el próximo partido ante ${nopp.name}.` : ''}`, { pid: p.id });
    }
    // afición
    const ticketPenalty = Math.max(0, (r.priceRatio || 1) - 1) * 4;
    u.fans = clamp(u.fans + result * 2.5 + (60 - u.fans) * 0.04 - ticketPenalty * (isHome ? 1 : 0) + (u.members ? memberCount(state) / Math.max(1, capacity(state)) * 0.5 : 0), 5, 100);
    u.confHistory = (u.confHistory || []).concat(u.boardConf).slice(-40);
    // récords
    const rec = u.records;
    const margin = my - opp;
    const label = `${state.teams[r.h].name} ${r.hg}-${r.ag} ${state.teams[r.a].name} (${state.season}/${String(state.season + 1).slice(2)})`;
    if (margin > 0 && (!rec.bigWin || margin > rec.bigWin.m)) rec.bigWin = { m: margin, label };
    if (margin < 0 && (!rec.bigLoss || -margin > rec.bigLoss.m)) rec.bigLoss = { m: -margin, label };
    rec.unbeaten = result >= 0 ? rec.unbeaten + 1 : 0;
    rec.bestUnbeaten = Math.max(rec.bestUnbeaten, rec.unbeaten);
    rec.winRun = result > 0 ? (rec.winRun || 0) + 1 : 0;
    rec.bestWinRun = Math.max(rec.bestWinRun || 0, rec.winRun);
    rec.seasonWinRun = Math.max(rec.seasonWinRun || 0, rec.winRun);
    if (u.boardConf <= 20 && before > 20) news(state, 'board', 'Ultimátum de la directiva', 'La confianza de la directiva está bajo mínimos. Necesitamos resultados ya.');
    else if (u.boardConf >= 85 && before < 85) news(state, 'board', 'La directiva está encantada', 'Tu trabajo está superando todas las expectativas. ¡Sigue así!');
  }

  // ═════════════════════ Final de temporada ═════════════════════
  function seasonEndNews(state) {
    const table = computeTable(state, state.userLeagueId);
    const pos = table.findIndex(r => r.id === state.userTeamId) + 1;
    const obj = state.user.objective;
    const met = pos <= obj.target;
    const po = state.cups?.[`PO-${state.userLeagueId}`];
    const champ = po?.champion ? state.teams[po.champion] : state.teams[table[0].id];
    news(state, 'board', '¡Fin de temporada!', `Terminamos la fase regular en la posición <b>${pos}</b>.${po ? ` ${po.short}: campeón <b>${champ?.name}</b>${po.champion === state.userTeamId ? ' — ¡SOMOS CAMPEONES DE LIGA! 🏆' : ''}.` : ''} Objetivo: ${obj.text} → ${met ? '✅ cumplido' : '❌ no cumplido'}. Revisa el resumen y comienza la próxima temporada.`);
  }

  function seasonSummary(state) {
    const table = computeTable(state, state.userLeagueId);
    const pos = table.findIndex(r => r.id === state.userTeamId) + 1;
    const lg = state.leagues[state.userLeagueId];
    const prize = roundMoney(Math.pow(1.1, lg.avgOverall - 72) * (lg.tier === 1 ? 4e6 : 1e6) * (table.length - pos + 1) / table.length * 3);
    const scorers = leagueLeaders(state, state.userLeagueId, 'g', 1);
    const myBest = state.teams[state.userTeamId].squad.filter(p => p.s.apps >= 5).sort((a, b) => b.s.rt / b.s.apps - a.s.rt / a.s.apps)[0];
    const champs = Object.values(state.leagues).map(l => ({ league: l.name, team: state.teams[state.cups?.[`PO-${l.id}`]?.champion || computeTable(state, l.id)[0].id] }));
    return { pos, row: table[pos - 1], prize, objective: state.user.objective, met: pos <= state.user.objective.target, topScorer: scorers[0], myBest, champs, boardConf: state.user.boardConf };
  }

  /** Guarda las estadísticas de la temporada de un jugador del usuario en el histórico del club. */
  function archivePlayer(state, team, p, left) {
    if (!team || team.id !== state.userTeamId || !p) return;
    const L = (state.user.legends ||= {});
    const r = (L[p.id] ||= { id: p.id, name: p.name, pos: p.pos, nat: p.nat, seasons: {}, peak: p.ovr, titles: 0 });
    const cup = Object.values(p.sc || {}).reduce((a, c) => ({ apps: a.apps + c.apps, g: a.g + c.g, a: a.a + c.a }), { apps: 0, g: 0, a: 0 });
    r.seasons[state.season] = { apps: p.s.apps + cup.apps, g: p.s.g + cup.g, a: p.s.a + cup.a, motm: p.s.motm, cs: p.s.cs, rt: p.s.rt, lApps: p.s.apps };
    r.name = p.name; r.pos = p.pos; r.peak = Math.max(r.peak || 0, p.ovr); r.num = p.num;
    if (left) { r.left = state.season; r.leftTo = left; } else delete r.left;
  }
  /** Totales históricos de un jugador en el club (temporadas cerradas + la actual si sigue). */
  function legendTotals(state, pid) {
    const r = (state.user.legends || {})[pid];
    const team = state.teams[state.userTeamId];
    const live = team.squad.find(x => x.id === pid);
    const t = { apps: 0, g: 0, a: 0, motm: 0, cs: 0, rt: 0, lApps: 0, seasons: 0 };
    const seasons = { ...(r?.seasons || {}) };
    if (live) {
      const cup = Object.values(live.sc || {}).reduce((a, c) => ({ apps: a.apps + c.apps, g: a.g + c.g, a: a.a + c.a }), { apps: 0, g: 0, a: 0 });
      seasons[state.season] = { apps: live.s.apps + cup.apps, g: live.s.g + cup.g, a: live.s.a + cup.a, motm: live.s.motm, cs: live.s.cs, rt: live.s.rt, lApps: live.s.apps };
    }
    for (const x of Object.values(seasons)) { if (!x.apps) continue; t.seasons++; for (const k of ['apps', 'g', 'a', 'motm', 'cs', 'rt', 'lApps']) t[k] += x[k] || 0; }
    const ss = Object.keys(seasons).filter(k => seasons[k].apps).map(Number);
    return { ...t, from: ss.length ? Math.min(...ss) : state.season, to: ss.length ? Math.max(...ss) : state.season, avg: t.lApps ? t.rt / t.lApps : 0 };
  }
  /** Todos los jugadores que han pasado por el club desde que llegaste, con sus totales. */
  function clubAllTime(state) {
    const team = state.teams[state.userTeamId];
    const ids = new Set([...Object.keys(state.user.legends || {}), ...team.squad.map(p => p.id)]);
    return [...ids].map(id => {
      const r = (state.user.legends || {})[id];
      const live = team.squad.find(x => x.id === id);
      const t = legendTotals(state, id);
      const titles = r?.titles || 0;
      return { id, name: live?.name || r.name, pos: live?.pos || r.pos, nat: live?.nat || r.nat, num: live?.num ?? r?.num, active: !!live, leftTo: r?.leftTo, peak: Math.max(r?.peak || 0, live?.ovr || 0), titles, ...t,
        score: t.apps + t.g * 3 + t.a * 2 + t.motm * 2 + titles * 12 + (t.cs || 0) };
    }).filter(x => x.apps > 0);
  }
  /** Registro de partidos del club desde que llegaste (todas las competiciones). */
  function recordClubMatch(state, report) {
    const u = state.user, me = state.userTeamId;
    const home = report.h === me, gf = home ? report.hg : report.ag, ga = home ? report.ag : report.hg;
    const pw = report.pens ? (home ? report.pens[0] > report.pens[1] : report.pens[1] > report.pens[0]) : null;
    const res = gf > ga ? 'w' : gf < ga ? 'l' : 'd';
    const add = o => { o.p++; o[res]++; o.gf += gf; o.ga += ga; if (pw === true) o.pw = (o.pw || 0) + 1; };
    const at = (u.allTime ||= { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, comp: {}, home: { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 }, away: { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 } });
    add(at); add(at[home ? 'home' : 'away']);
    add(at.comp[report.compName] ||= { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 });
    const ss = ((u.seasonRec ||= {})[state.season] ||= { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 });
    add(ss);
  }

  // ═════════════════════ Situación del club, préstamos, asistencia y premios ═════════════════════
  /** Ánimo de las redes en las últimas semanas (-1 enfadadas … 1 ilusionadas). */
  function socialMood(state) {
    const posts = (state.social || []).filter(p => p.s === state.season && p.w >= state.week - 4);
    let s = 0, n = 0;
    for (const p of posts) {
      const v = p.reaction ? p.reaction.sentiment : p.mood === 'W' ? 0.5 : p.mood === 'L' ? -0.55 : p.mood === 'D' ? -0.05 : null;
      if (v == null) continue; s += v; n++;
    }
    return n ? clamp(s / n, -1, 1) : 0;
  }
  /** Situación del club (0-100) y los factores que la explican: tabla, racha, reputación, continental, afición, redes, directiva. */
  function clubSituation(state) {
    const me = state.teams[state.userTeamId], lg = state.leagues[state.userLeagueId];
    const table = computeTable(state, lg.id);
    const pos = table.findIndex(r => r.id === me.id) + 1, n = table.length, played = table.find(r => r.id === me.id)?.p || 0;
    const form = (table.find(r => r.id === me.id) || { form: [] }).form;
    const fp = form.length ? form.reduce((a, r) => a + (r === 'W' ? 3 : r === 'D' ? 1 : 0), 0) / (form.length * 3) : 0.5;
    const posF = played >= 3 ? 1 - (pos - 1) / Math.max(1, n - 1) : 0.5;
    const sm = socialMood(state);
    const f = [];
    f.push({ k: 'pos', label: played >= 3 ? `${pos}º en ${lg.name}` : 'Arranque de temporada', v: Math.round((posF - 0.5) * 30) });
    f.push({ k: 'form', label: `Racha ${form.join('') || '—'}`, v: Math.round((fp - 0.5) * 20) });
    f.push({ k: 'rep', label: `Reputación ${'★'.repeat(me.rep || 1)}`, v: ((me.rep || 3) - 3) * 6 });
    if (inContinental(state)) f.push({ k: 'cont', label: 'Juega torneo continental', v: 8 });
    f.push({ k: 'fans', label: `Afición ${Math.round(state.user.fans)}%`, v: Math.round((state.user.fans - 55) / 5) });
    f.push({ k: 'social', label: sm > 0.15 ? 'Redes ilusionadas' : sm < -0.15 ? 'Redes enfadadas' : 'Redes tranquilas', v: Math.round(sm * 12) });
    if (state.user.boardConf < 35) f.push({ k: 'board', label: 'Directiva inestable', v: -6 });
    if (state.user.budget < 0) f.push({ k: 'money', label: 'Números rojos', v: -5 });
    const score = clamp(Math.round(50 + f.reduce((a, x) => a + x.v, 0)), 0, 100);
    return { score, factors: f, pos, n, form, sm, fp, posF, played };
  }
  const sitTxt = sit => sit.factors.filter(x => x.v).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 4).map(x => `${x.v > 0 ? '👍' : '👎'} ${x.label}`).join(' · ');

  // ── plazos de pago de traspasos
  const PLAZOS = { 1: 1, 2: 0.97, 3: 0.93, 4: 0.9, 6: 0.85 };   // cuánto "vale" para el club vendedor cobrar en N plazos
  const nPlazos = v => v === true ? 3 : Math.max(1, +v || 1);
  const plazoEvery = n => n >= 6 ? 5 : n >= 4 ? 6 : 8;

  // ── préstamos
  function loanCost(state) {
    let s = 0;
    for (const pid of state.user.loansOut || []) { const f = findPlayer(state, pid); if (f?.p.loan) s += roundMoney(f.p.loan.wage * (100 - f.p.loan.pct) / 100); }
    return s;
  }
  function rankInTeam(team, p) { return team.squad.slice().sort((a, b) => b.ovr - a.ovr).indexOf(p); }
  /** Lo que pide un club para cedernos a un jugador (o null si no lo cede). */
  function loanTerms(state, p, team) {
    const rank = rankInTeam(team, p);
    const me = state.teams[state.userTeamId];
    if (p.loan) return { no: `${p.name} ya está cedido.` };
    if (rank < 11 && !(p.age <= 21 && rank >= 7)) return { no: `${team.name} no cede a un titular (${p.name} es de sus 11 mejores).` };
    if (p.contract <= 1) return { no: `A ${p.name} le queda poco contrato: ${team.name} prefiere venderlo.` };
    const young = p.age <= 21;
    let pct = 70 + (rank < 16 ? 20 : 0) - (young ? 20 : 0) - (me.rep < team.rep ? 0 : 5);
    pct = clamp(Math.round(pct / 5) * 5, 30, 100);
    const fee = rank < 16 ? roundMoney(p.value * 0.06) : 0;
    const option = roundMoney(p.value * (young ? 1.35 : 1.15));
    return { pct, fee, option, rank, young };
  }
  /** Pedir un jugador cedido. offer: { pct (% del salario que pagamos), fee (pago por la cesión), option (true = con opción de compra) } */
  function requestLoan(state, pid, offer = {}) {
    const f = findPlayer(state, pid);
    if (!f || !f.team) return { status: 'error', msg: 'Solo se puede pedir cedido a jugadores con club.' };
    const { p, team } = f, me = state.teams[state.userTeamId];
    if (team.id === me.id) return { status: 'error', msg: 'Ya es jugador tuyo.' };
    if (!transferWindow(state).open) return { status: 'error', msg: 'El mercado está cerrado.' };
    if (me.squad.length >= MAX_SQUAD) return { status: 'error', msg: `Tu plantilla está llena (máx. ${MAX_SQUAD}).` };
    const t = loanTerms(state, p, team);
    if (t.no) return { status: 'rejected', msg: t.no };
    const pct = clamp(+offer.pct || 50, 0, 100), fee = Math.max(0, +offer.fee || 0);
    const wage = roundMoney(p.wage * pct / 100);
    if (fee > state.user.budget) return { status: 'error', msg: 'No tienes presupuesto para el pago de la cesión.' };
    if (wagesTotal(state) + wage > state.user.wageBudget) return { status: 'error', msg: `Superas la masa salarial (${money(state.user.wageBudget)}/sem).` };
    // el jugador: quiere minutos y un club atractivo
    const sit = clubSituation(state);
    const myRank = me.squad.filter(x => POS_GROUP[x.pos] === POS_GROUP[p.pos] && x.ovr > p.ovr).length;
    const minutes = myRank === 0 ? 'titular' : myRank <= 1 ? 'rotación' : 'suplente';
    if (minutes === 'suplente' && sit.score < 70 && !t.young) return { status: 'rejected', msg: `${p.name} no quiere ir cedido para ser suplente (tienes ${myRank} jugadores mejores en su posición).` };
    // compensación: más salario pagado compensa el pago y viceversa
    const shortPct = Math.max(0, t.pct - pct), shortFee = Math.max(0, t.fee - fee);
    const gap = shortPct / 100 * p.wage * 40 + shortFee - Math.max(0, pct - t.pct) / 100 * p.wage * 30 - Math.max(0, fee - t.fee);
    if (gap > p.wage * 4) {
      return { status: 'counter', msg: `${team.name} pide que pagues el ${t.pct}% del salario (${money(roundMoney(p.wage * t.pct / 100))}/sem)${t.fee ? ` y ${money(t.fee)} por la cesión` : ''}.`, terms: t };
    }
    team.squad.splice(team.squad.indexOf(p), 1);
    fillSquad(state, team);
    state.user.budget -= fee;
    if (fee) { team.budget += fee; addExpense(state, 'Cesiones', fee); }
    p.loan = { from: team.id, fromName: team.name, to: me.id, until: state.season, wage: p.wage, pct, option: offer.option ? t.option : 0, fee };
    p.wage = wage;
    p.num = freeNumber(me, p.pos); p.mor = clamp(p.mor + (minutes === 'titular' ? 10 : 3), 10, 100);
    me.squad.push(p);
    if (state.user.bench.length < MAX_BENCH) state.user.bench.push(p.id);
    state.transfers.push({ s: state.season, w: state.week, pid: p.id, name: p.name, from: team.name, to: me.name, fee, loan: true });
    try { insiderTransfer(state, { name: p.name, from: team.name, to: me.name, fee: 0, loan: true }, { user: true }); } catch (e) { /* opcional */ }
    news(state, 'transfer', `Cedido: ${p.name} llega a préstamo`, `<b>${p.name}</b> (${p.pos}, ${p.age} años, media ${p.ovr}) llega cedido desde ${team.name} hasta final de temporada.<br><br>`
      + `<b>Condiciones</b>: pagamos el ${pct}% de su salario (${money(wage)}/sem)${fee ? ` · pago por la cesión ${money(fee)}` : ''}${p.loan.option ? ` · <b>opción de compra</b> de ${money(p.loan.option)}` : ' · sin opción de compra'}.<br>`
      + `<b>Rol previsto</b>: ${minutes}.`, { pid: p.id });
    return { status: 'accepted', msg: `${p.name} llega cedido desde ${team.name}.` };
  }
  /** Ejecutar la opción de compra de un cedido. installments: número de plazos */
  function exerciseLoanOption(state, pid, installments = 1) {
    const me = state.teams[state.userTeamId];
    const p = me.squad.find(x => x.id === pid);
    if (!p?.loan || p.loan.to !== me.id) return { status: 'error', msg: 'No es un jugador cedido.' };
    if (!p.loan.option) return { status: 'error', msg: 'La cesión no tiene opción de compra.' };
    const n = nPlazos(installments), fee = p.loan.option, up = roundMoney(fee / n);
    if (up > state.user.budget) return { status: 'error', msg: `Necesitas ${money(up)} para el primer pago.` };
    const owner = state.teams[p.loan.from];
    state.user.budget -= up;
    if (n > 1) state.user.installments = (state.user.installments || []).concat([{ name: p.name, amount: fee - up, left: n - 1, every: plazoEvery(n), next: state.week + plazoEvery(n) }]);
    if (owner) owner.budget += fee;
    p.wage = p.loan.wage; p.contract = Math.max(p.contract, 3);
    state.transfers.push({ s: state.season, w: state.week, pid: p.id, name: p.name, from: p.loan.fromName, to: me.name, fee });
    news(state, 'transfer', `${p.name} se queda en propiedad`, `Ejecutamos la opción de compra: ${money(fee)}${n > 1 ? ` en ${n} plazos` : ''}. Su salario completo (${money(p.wage)}/sem) pasa a nuestra cuenta.`);
    delete p.loan;
    return { status: 'accepted', msg: `${p.name} ya es jugador del club en propiedad.` };
  }
  /** Clubes interesados en llevarse cedido a un jugador mío (3 opciones). */
  function loanOutOffers(state, pid) {
    const me = state.teams[state.userTeamId];
    const p = me.squad.find(x => x.id === pid);
    if (!p || p.loan) return [];
    const rng = makeRng(`${state.seed}:loanout:${pid}:${state.season}:${state.week}`);
    const pool = Object.values(state.teams).filter(t => t.leagueId && t.id !== me.id && !t.guest).map(t => ({ t, s: teamStrength(t) }))
      .filter(x => p.ovr >= x.s - 3 && p.ovr <= x.s + 9);
    return pool.sort(() => rng() - 0.5).slice(0, 3).map(({ t, s }) => {
      const better = t.squad.filter(x => POS_GROUP[x.pos] === POS_GROUP[p.pos] && x.ovr > p.ovr).length;
      const pct = clamp(Math.round((45 + (p.ovr - s) * 5 + rng.int(-10, 10)) / 5) * 5, 25, 100);
      return { teamId: t.id, name: t.name, league: state.leagues[t.leagueId]?.name, pct, minutes: better === 0 ? 'titular' : better <= 1 ? 'rotación' : 'suplente', fee: p.age >= 24 ? roundMoney(p.value * 0.03) : 0 };
    });
  }
  function loanOut(state, pid, teamId) {
    const me = state.teams[state.userTeamId];
    const p = me.squad.find(x => x.id === pid);
    if (!p) return { status: 'error', msg: 'Jugador no encontrado.' };
    if (p.loan) return { status: 'error', msg: 'No puedes ceder a un jugador que está cedido en tu club.' };
    if (!transferWindow(state).open) return { status: 'error', msg: 'El mercado está cerrado.' };
    if (me.squad.length <= 18) return { status: 'error', msg: 'Necesitas al menos 18 jugadores en la plantilla.' };
    const o = loanOutOffers(state, pid).find(x => x.teamId === teamId);
    if (!o) return { status: 'error', msg: 'Esa oferta ya no está disponible.' };
    const t = state.teams[teamId];
    archivePlayer(state, me, p, 'cedido'); me.squad.splice(me.squad.indexOf(p), 1);
    state.user.xi = state.user.xi.map(id => id === pid ? null : id);
    state.user.bench = state.user.bench.filter(id => id !== pid);
    state.user.listed = state.user.listed.filter(id => id !== pid);
    p.loan = { from: me.id, fromName: me.name, to: t.id, toName: t.name, until: state.season, wage: p.wage, pct: o.pct, minutes: o.minutes };
    p.num = freeNumber(t, p.pos);
    t.squad.push(p);
    (state.user.loansOut ||= []).push(pid);
    if (o.fee) { state.user.budget += o.fee; addIncome(state, 'Cesiones', o.fee); }
    userLineup(state); fillSquad(state, me);
    state.transfers.push({ s: state.season, w: state.week, pid: p.id, name: p.name, from: me.name, to: t.name, fee: o.fee, loan: true });
    news(state, 'transfer', `${p.name}, cedido a ${t.name}`, `${p.name} jugará cedido en ${t.name} (${o.league}) hasta final de temporada. Ellos pagan el ${o.pct}% de su salario; nosotros, ${money(roundMoney(p.wage * (100 - o.pct) / 100))}/sem. Rol previsto: ${o.minutes}.${o.fee ? ` Ingresamos ${money(o.fee)} por la cesión.` : ''}`);
    return { status: 'accepted', msg: `${p.name} cedido a ${t.name}.` };
  }
  /** Cedidos: los míos fuera y los que tengo prestados. */
  function loansInfo(state) {
    const me = state.teams[state.userTeamId];
    const out = (state.user.loansOut || []).map(pid => findPlayer(state, pid)).filter(f => f?.p.loan).map(({ p, team }) => ({ p, team, apps: p.s.apps, g: p.s.g, rt: p.s.apps ? p.s.rt / p.s.apps : 0 }));
    const inn = me.squad.filter(p => p.loan && p.loan.to === me.id).map(p => ({ p, owner: state.teams[p.loan.from] }));
    return { out, in: inn };
  }
  /** Fin de temporada: cada cedido vuelve a su club. */
  function returnLoans(state) {
    const me = state.teams[state.userTeamId];
    const back = [], gone = [];
    for (const t of Object.values(state.teams)) {
      for (const p of t.squad.slice()) {
        if (!p.loan || p.loan.until > state.season) continue;
        const owner = state.teams[p.loan.from];
        t.squad.splice(t.squad.indexOf(p), 1);
        if (t.id === me.id) { archivePlayer(state, me, p, 'fin de cesión'); state.user.xi = state.user.xi.map(id => id === p.id ? null : id); state.user.bench = state.user.bench.filter(id => id !== p.id); gone.push(p.name); }
        p.wage = p.loan.wage;
        const stats = `${p.s.apps} PJ, ${p.s.g} goles`;
        if (owner?.id === me.id) back.push(`${p.name} (${stats} en ${t.name})`);
        delete p.loan;
        if (owner) { p.num = freeNumber(owner, p.pos); owner.squad.push(p); }
      }
    }
    state.user.loansOut = [];
    if (back.length) news(state, 'transfer', 'Vuelven los cedidos', `Regresan al club: ${back.join(', ')}.`);
    if (gone.length) news(state, 'transfer', 'Terminan las cesiones', `Vuelven a sus clubes: ${gone.join(', ')}.`);
  }

  // ── asistencia
  function demandParts(state, comp, rivalId) {
    const r = state.teams[rivalId];
    const sit = clubSituation(state);
    const parts = [];
    if (r) parts.push({ label: r.rep >= 4 ? `Rival grande (${r.name})` : r.rep <= 1 ? 'Rival poco atractivo' : 'Rival normal', v: r.rep >= 4 ? 0.2 : r.rep <= 1 ? -0.1 : 0 });
    if (comp !== 'league') parts.push({ label: comp === 'continental' ? 'Noche continental' : 'Partido de copa', v: comp === 'continental' ? 0.3 : 0.05 });
    if (r && r.leagueId === state.userLeagueId && sit.played >= 3) {
      const tbl = computeTable(state, state.userLeagueId), rp = tbl.findIndex(x => x.id === r.id) + 1;
      if (rp <= 3 && sit.pos <= 4) parts.push({ label: 'Duelo en la parte alta', v: 0.1 });
    }
    parts.push({ label: `Racha ${sit.form.join('') || '—'}`, v: +((sit.fp - 0.5) * 0.2).toFixed(3) });
    parts.push({ label: sit.played >= 3 ? `${sit.pos}º en la tabla` : 'Ilusión de inicio', v: +((sit.posF - 0.5) * 0.16).toFixed(3) });
    if (hasX(state, 'screen')) parts.push({ label: 'Videomarcador gigante', v: 0.03 });
    if (hasX(state, 'roof')) parts.push({ label: 'Estadio cubierto', v: 0.05 });
    parts.push({ label: sit.sm > 0.15 ? 'Redes ilusionadas' : sit.sm < -0.15 ? 'Redes enfadadas' : 'Redes tranquilas', v: +(sit.sm * 0.08).toFixed(3) });
    return { total: 1 + parts.reduce((a, x) => a + x.v, 0), parts };
  }
  /** Asistencia simulada de un partido de liga de otros clubes. */
  function otherAttendance(state, m, table, rng) {
    const h = state.teams[m.h], a = state.teams[m.a];
    const cap = h?.stadium?.capacity || 15000;
    const n = table.length, row = id => table.findIndex(x => x.id === id);
    const played = table[0]?.p || 0;
    const posF = played >= 3 ? 1 - row(h.id) / Math.max(1, n - 1) : 0.5;
    const form = (table[row(h.id)]?.form || []);
    const fp = form.length ? form.reduce((s, r) => s + (r === 'W' ? 3 : r === 'D' ? 1 : 0), 0) / (form.length * 3) : 0.5;
    const occ = clamp(0.4 + (h.rep || 3) * 0.075 + (posF - 0.5) * 0.22 + (fp - 0.5) * 0.16 + ((a?.rep || 3) >= 4 ? 0.12 : 0) + rng.normal(0, 0.05), 0.12, 1);
    return Math.round(cap * occ);
  }
  function recordAttendance(state, lg, round, reports) {
    if (!lg.fixtures[round]) return;
    const table = computeTable(state, lg.id);
    const rng = makeRng(`${state.seed}:att:${state.season}:${lg.id}:${round}`);
    for (const m of lg.fixtures[round]) {
      if (!m.r || m.r.att != null) continue;
      const mine = reports.find(r => r.h === m.h && r.a === m.a && r.attendance);
      m.r.att = mine ? mine.attendance : otherAttendance(state, m, table, rng);
    }
  }
  /** Asistencia media por club en una liga. */
  function leagueAttendance(state, leagueId) {
    const lg = state.leagues[leagueId];
    const rows = {};
    for (const id of lg.teamIds) rows[id] = { id, n: 0, sum: 0, max: 0, cap: state.teams[id]?.stadium?.capacity || 0 };
    for (const round of lg.fixtures) for (const m of round) {
      if (m.r?.att == null || !rows[m.h]) continue;
      const r = rows[m.h]; r.n++; r.sum += m.r.att; r.max = Math.max(r.max, m.r.att);
    }
    return Object.values(rows).map(r => ({ ...r, avg: r.n ? Math.round(r.sum / r.n) : 0, occ: r.n && r.cap ? r.sum / r.n / r.cap : 0 })).sort((a, b) => b.avg - a.avg);
  }

  // ── premios: jugador y equipo de la semana, del mes y de la temporada
  const MONTHS_LONG = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  function compLabel(state, comp) { return state.leagues[comp]?.name || state.cups?.[comp]?.name || comp; }
  function awardTrack(state, compKey, teams, res, sides) {
    const comp = compKey || teams[0].leagueId;
    if (!comp) return;
    const cup = compKey && state.cups?.[compKey];
    const tracked = comp === state.userLeagueId || (cup && cup.type !== 'super' && (cup.teams?.length || 0) >= 8 && cup.teams.includes(state.userTeamId));
    if (!tracked) return;
    const b = ((state.awBuf ||= {})[comp] ||= { players: [], teams: [] });
    const gf = [res.hg, res.ag];
    teams.forEach((t, si) => {
      let rs = 0, k = 0;
      for (const p of t.squad) {
        if (!res.minutes[p.id] || res.players[p.id]?.side !== undefined && res.players[p.id].side !== si) continue;
        const rt = res.ratings[p.id] || 6, st = res.players[p.id] || {};
        rs += rt; k++;
        b.players.push({ pid: p.id, n: p.name, pos: p.pos, tid: t.id, age: p.age, rt, g: st.g || 0, a: st.a || 0, cs: gf[1 - si] === 0 && (p.pos === 'GK' || POS_GROUP[p.pos] === 'DEF') ? 1 : 0 });
      }
      b.teams.push({ tid: t.id, gf: gf[si], ga: gf[1 - si], rt: k ? rs / k : 6 });
    });
  }
  function pickXI(list) {
    const need = { GK: 1, DEF: 4, MID: 3, ATT: 3 }, seen = new Set(), xi = [];
    for (const x of list) { const g = POS_GROUP[x.pos]; if (seen.has(x.pid) || !(need[g] > 0)) continue; need[g]--; seen.add(x.pid); xi.push(x); if (xi.length === 11) break; }
    const order = { GK: 0, DEF: 1, MID: 2, ATT: 3 };
    return xi.sort((a, b) => order[POS_GROUP[a.pos]] - order[POS_GROUP[b.pos]]);
  }
  const slimAw = x => x && ({ pid: x.pid, n: x.n, pos: x.pos, tid: x.tid, age: x.age, rt: +(+x.rt).toFixed(2), g: x.g, a: x.a, apps: x.apps });
  function aggScore(x) { return (x.pos === 'GK' ? -0.3 : 0) + x.rt / x.apps + x.g * 0.12 / Math.max(1, x.apps) * 3 + x.a * 0.06 / Math.max(1, x.apps) * 3; }
  function processAwards(state) {
    const buf = state.awBuf || {};
    const A = (state.awards ||= {});
    const me = state.userTeamId;
    for (const [comp, b] of Object.entries(buf)) {
      if (!b.players.length) continue;
      let a = A[comp];
      if (!a || a.season !== state.season) a = A[comp] = { name: compLabel(state, comp), season: state.season, weeks: [], months: [], agg: {}, magg: {}, mteams: {}, steams: {}, powCount: {} };
      const ps = b.players.slice().sort((x, y) => y.rt - x.rt || y.g - x.g);
      const xi = pickXI(ps);
      const tw = b.teams.map(t => ({ ...t, sc: (t.gf > t.ga ? 30 : t.gf === t.ga ? 10 : 0) + (t.gf - t.ga) * 4 + t.gf + t.rt })).sort((x, y) => y.sc - x.sc)[0];
      a.weeks.push({ w: state.week, pow: slimAw(ps[0]), xi: xi.map(slimAw), team: tw ? { tid: tw.tid, gf: tw.gf, ga: tw.ga } : null });
      if (a.weeks.length > 60) a.weeks.shift();
      a.powCount[ps[0].pid] = (a.powCount[ps[0].pid] || 0) + 1;
      for (const p of b.players) for (const bag of [a.magg, a.agg]) {
        const g = (bag[p.pid] ||= { pid: p.pid, n: p.n, pos: p.pos, tid: p.tid, age: p.age, apps: 0, rt: 0, g: 0, a: 0, cs: 0 });
        g.apps++; g.rt += p.rt; g.g += p.g; g.a += p.a; g.cs += p.cs; g.tid = p.tid;
      }
      for (const t of b.teams) for (const bag of [a.mteams, a.steams]) {
        const o = (bag[t.tid] ||= { tid: t.tid, p: 0, pts: 0, gf: 0, ga: 0 });
        o.p++; o.gf += t.gf; o.ga += t.ga; o.pts += t.gf > t.ga ? 3 : t.gf === t.ga ? 1 : 0;
      }
      const when = fmtDate(state, state.week, 6);
      if (comp !== state.userLeagueId) continue; // los avisos semanales, solo de la liga
      if (ps[0].tid === me) news(state, 'award', `⭐ ${ps[0].n}, jugador de la semana`, `${ps[0].n} es elegido <b>jugador de la semana</b> en ${a.name} (${when}) con un ${ps[0].rt.toFixed(1)}${ps[0].g ? `, ${ps[0].g} gol(es)` : ''}${ps[0].a ? `, ${ps[0].a} asistencia(s)` : ''}.`, { pid: ps[0].pid });
      const mine = xi.filter(x => x.tid === me);
      if (mine.length >= 2 || (mine.length && ps[0].tid !== me)) news(state, 'award', `Equipo de la semana: ${mine.length} de los nuestros`, `En el once ideal de la semana de ${a.name}: ${mine.map(x => `<b>${x.n}</b> (${x.rt.toFixed(1)})`).join(', ')}.`);
      if (tw?.tid === me) news(state, 'award', '🏅 Equipo de la semana', `Somos el <b>equipo de la semana</b> en ${a.name} tras el ${tw.gf}-${tw.ga}.`);
    }
    state.awBuf = {};
    // fin de mes (el mes de una semana es el de su jueves)
    const m0 = dateOf(state, state.week, 3).getUTCMonth(), m1 = dateOf(state, state.week + 1, 3).getUTCMonth();
    if (m0 !== m1) { closeMonth(state, MONTHS_LONG[m0]); state.eloPrev = Object.fromEntries(clubRanking(state, 200).map(r => [r.id, r.rank])); }
  }
  function closeMonth(state, label) {
    const me = state.userTeamId;
    for (const [ck, a] of Object.entries(state.awards || {})) {
      if (a.season !== state.season) continue;
      if (!state.leagues[ck]) { a.magg = {}; a.mteams = {}; continue; } // premios mensuales solo en liga
      const list = Object.values(a.magg);
      if (!list.length) continue;
      const maxApps = Math.max(...list.map(x => x.apps));
      const ok = list.filter(x => x.apps >= Math.max(1, Math.ceil(maxApps * 0.5))).sort((x, y) => aggScore(y) - aggScore(x));
      const pom = ok[0];
      const xi = pickXI(ok).map(x => slimAw({ ...x, rt: x.rt / x.apps }));
      const tm = Object.values(a.mteams).sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf)[0];
      a.months.push({ label, pom: pom && slimAw({ ...pom, rt: pom.rt / pom.apps }), xi, team: tm || null });
      if (pom) { const pl = state.teams[pom.tid]?.squad.find(x => x.id === pom.pid); if (pl) pl.mor = clamp(pl.mor + 8, 10, 100); }
      if (pom && pom.tid !== me && a.name === state.leagues[state.userLeagueId]?.name) news(state, 'award', `Jugador del mes de ${label} en ${a.name}: ${pom.n}`, `${pom.n} (${state.teams[pom.tid]?.name}) gana el premio: ${pom.apps} partidos, media ${(pom.rt / pom.apps).toFixed(2)}, ${pom.g} goles. Equipo del mes: ${state.teams[tm?.tid]?.name || '—'}.`, { league: state.userLeagueId });
      if (pom?.tid === me) news(state, 'award', `🌟 ${pom.n}, jugador del mes`, `${pom.n} gana el premio al <b>jugador del mes de ${label}</b> en ${a.name}: ${pom.apps} partidos, media ${(pom.rt / pom.apps).toFixed(2)}, ${pom.g} goles y ${pom.a} asistencias.`, { pid: pom.pid });
      if (tm?.tid === me) news(state, 'award', `🏆 Equipo del mes de ${label}`, `Somos el <b>equipo del mes</b> en ${a.name}: ${tm.pts} puntos de ${tm.p * 3} (${tm.gf}-${tm.ga}).`);
      a.magg = {}; a.mteams = {};
    }
  }
  /** Premios de la temporada (se llama al cerrarla). */
  function closeSeasonAwards(state) {
    const me = state.userTeamId;
    const last = dateOf(state, state.week, 3);
    if (Object.values(state.awards || {}).some(a => Object.keys(a.magg || {}).length)) closeMonth(state, MONTHS_LONG[last.getUTCMonth()]);
    const H = (state.awardsHistory ||= []);
    for (const [comp, a] of Object.entries(state.awards || {})) {
      if (a.season !== state.season) continue;
      const list = Object.values(a.agg);
      if (!list.length) continue;
      const maxApps = Math.max(...list.map(x => x.apps));
      const reg = list.filter(x => x.apps >= Math.max(1, Math.ceil(maxApps * 0.4)));
      const by = f => reg.slice().sort((x, y) => f(y) - f(x))[0];
      const avg = x => x.rt / x.apps;
      const poy = by(aggScore), young = reg.filter(x => x.age <= 21).sort((x, y) => aggScore(y) - aggScore(x))[0];
      const scorer = list.slice().sort((x, y) => y.g - x.g || x.apps - y.apps)[0];
      const assist = list.slice().sort((x, y) => y.a - x.a || x.apps - y.apps)[0];
      const gk = reg.filter(x => x.pos === 'GK').sort((x, y) => y.cs - x.cs || avg(y) - avg(x))[0];
      const xi = pickXI(reg.slice().sort((x, y) => aggScore(y) - aggScore(x))).map(x => slimAw({ ...x, rt: avg(x) }));
      const topPow = Object.entries(a.powCount).sort((x, y) => y[1] - x[1])[0];
      const s = x => x && slimAw({ ...x, rt: avg(x) });
      const entry = { season: state.season, comp, name: a.name, poy: s(poy), young: s(young), scorer: s(scorer), assist: s(assist), gk: s(gk), xi,
        pow: topPow ? { ...s(a.agg[topPow[0]]), times: topPow[1] } : null, months: a.months.map(m => ({ label: m.label, pom: m.pom, team: m.team })) };
      H.push(entry);
      const mine = [];
      if (poy?.tid === me) mine.push(`⭐ Jugador del año: <b>${poy.n}</b>`);
      if (young?.tid === me) mine.push(`🌱 Joven del año: <b>${young.n}</b>`);
      if (scorer?.tid === me && scorer.g) mine.push(`⚽ Máximo goleador: <b>${scorer.n}</b> (${scorer.g})`);
      if (assist?.tid === me && assist.a) mine.push(`🎯 Máximo asistente: <b>${assist.n}</b> (${assist.a})`);
      if (gk?.tid === me) mine.push(`🧤 Mejor portero: <b>${gk.n}</b>`);
      const inXI = xi.filter(x => x.tid === me);
      if (inXI.length) mine.push(`📋 En el once de la temporada: ${inXI.map(x => x.n).join(', ')}`);
      news(state, 'award', `🏅 Premios de la temporada · ${a.name}`, `Jugador del año: <b>${poy?.n || '—'}</b> (${state.teams[poy?.tid]?.name || ''}) · Joven: ${young?.n || '—'} · Goleador: ${scorer?.n || '—'} (${scorer?.g || 0})${mine.length ? `<br><br><b>Para nuestro club</b>:<br>${mine.join('<br>')}` : ''}`);
    }
    if (H.length > 80) H.splice(0, H.length - 80);
    state.awards = {};
  }

  function startNextSeason(state, data) {
    try { closeSeasonAwards(state); } catch (e) { console.warn('premios', e); }
    try { globalAwards(state); } catch (e) { console.warn('premios globales', e); }
    try { summerInternational(state); } catch (e) { console.warn('torneos de selecciones', e); }
    try { reviewChallenges(state); checkAchievements(state); } catch (e) { console.warn('desafíos', e); }
    reviewGoals(state, true);
    (state.user.goalHistory ||= []).push(...(state.user.goals || []).map(g => ({ season: state.season, text: g.text, status: g.status || 'failed', personal: !!g.personal })));
    const sum = seasonSummary(state);
    const u = state.user;
    u.budget += sum.prize;
    if (sum.met) { const b = sponsorBonus(state, 'objective'); if (b) news(state, 'finance', 'Bonus de patrocinio', `Los patrocinadores pagan ${money(b)} por cumplir el objetivo.`); }
    u.boardConf = clamp(u.boardConf + (sum.met ? 12 : -15), 0, 100);
    {
      const sq = state.teams[state.userTeamId].squad;
      const all = p => p.s.g + Object.values(p.sc || {}).reduce((a, c) => a + c.g, 0);
      const ts = sq.slice().sort((a, b) => all(b) - all(a))[0];
      const best = sq.filter(p => p.s.apps >= 5).sort((a, b) => b.s.rt / b.s.apps - a.s.rt / a.s.apps)[0];
      state.history.push({ season: state.season, league: state.leagues[state.userLeagueId].name, pos: sum.pos, pts: sum.row.pts, objective: sum.objective.text, met: sum.met,
        w: sum.row.w, d: sum.row.d, l: sum.row.l, gf: sum.row.gf, ga: sum.row.ga, rec: (state.user.seasonRec || {})[state.season] || null,
        top: ts && all(ts) ? { name: ts.name, g: all(ts) } : null, best: best ? { name: best.name, rt: +(best.s.rt / best.s.apps).toFixed(2) } : null });
    }

    state.lastTables = {}; state.lastLeagueChamp = {};
    for (const l of Object.values(state.leagues)) { const t = computeTable(state, l.id).map(r => r.id); state.lastTables[l.id] = t; state.lastLeagueChamp[l.id] = state.playoffChamp?.[l.id] || t[0]; }
    state.playoffChamp = {};
    state.trophies = state.trophies || [];
    for (const l of Object.values(state.leagues)) state.trophies.push({ season: state.season, key: `LG-${l.id}`, name: l.name, teamId: state.lastLeagueChamp[l.id], teamName: state.teams[state.lastLeagueChamp[l.id]].name, league: true });
    {
      // histórico: temporada cerrada de cada jugador y títulos ganados
      const ut = state.teams[state.userTeamId];
      const won = state.trophies.filter(x => x.season === state.season && x.teamId === state.userTeamId);
      const h = state.history.at(-1); if (h) h.trophies = won.map(x => x.name);
      for (const p of ut.squad) { archivePlayer(state, ut, p); if (won.length && p.s.apps + Object.values(p.sc || {}).reduce((a, c) => a + c.apps, 0) >= 3) state.user.legends[p.id].titles += won.length; }
      for (const p of ut.squad) p.ovr0 = null;
    }
    try { const tb = computeTable(state, state.userLeagueId); contractsSeasonEnd(state, tb.findIndex(r => r.id === state.userTeamId) + 1, tb.length); } catch (e) { /* opcional */ }
    returnLoans(state);
    // los invitados no se arrastran: se recrean si vuelven a clasificar
    for (const [id, t] of Object.entries(state.teams)) if (t.guest) delete state.teams[id];
    const rng = makeRng(`${state.seed}:season:${state.season}`);
    const leaving = [];
    for (const t of Object.values(state.teams)) {
      const lg = state.leagues[t.leagueId];
      const isUser = t.id === state.userTeamId;
      t.squad = t.squad.filter(p => {
        p.age++;
        // evolución de fin de temporada
        if (p.age <= 23 && p.ovr < p.pot) p.ovr = Math.min(p.pot, p.ovr + rng.int(1, isUser ? 3 : 4));
        else if (p.age <= 27 && p.ovr < p.pot) p.ovr = Math.min(p.pot, p.ovr + rng.int(0, 2));
        else if (p.age >= 31) { p.ovr = Math.max(45, p.ovr - rng.int(1, p.age >= 34 ? 4 : 2)); p.pot = Math.min(p.pot, p.ovr); }
        p.value = playerValue(p.ovr, p.age, p.pot);
        p.contract--;
        p.fit = 100; p.inj = 0; p.mor = clamp(p.mor + 5, 10, 90);
        if (p.age >= 35 && rng.chance(0.55)) { if (isUser) leaving.push(`${p.name} (retirada)`); return false; }
        if (p.contract <= 0) {
          if (isUser) { leaving.push(`${p.name} (fin de contrato)`); return false; }
          p.contract = rng.int(1, 4);
          p.wage = playerWage(p.ovr, t.rep);
        }
        return true;
      });
      // completar plantilla con canteranos
      let k = 0;
      while (t.squad.length < 22) {
        const y = generateYouth(t, lg, `${state.seed}:${t.id}:${state.season}:${k++}`);
        y.id = `${t.id}-Y${state.season}-${k}`;
        t.squad.push(y);
        if (isUser) y.homegrown = true;
        if (isUser) news(state, 'youth', `Sube un canterano: ${y.name}`, `${y.name} (${y.pos}, ${y.age} años, media ${y.ovr}, potencial ${y.pot}) sube al primer equipo.`);
      }
      t.budget = Math.max(t.budget, teamBudget(t.rep, lg.avgOverall));
    }
    if (leaving.length) news(state, 'board', 'Salidas de fin de temporada', `Han dejado el club: ${leaving.join(', ')}.`);
    u.finances.season = { income: {}, expense: {} };
    u.revBase = roundMoney(u.revBase * (1 + (u.fans - 60) / 500 + (sum.met ? 0.06 : -0.03) + (sum.pos === 1 ? 0.08 : 0)));
    state.season++;
    academyNewSeason(state);
    const added = buildPendingLeagues(state, data?.leaguesData, data?.playersData);
    if (added.length) news(state, 'world', 'Nuevas ligas en seguimiento', `Desde esta temporada se simulan también: ${added.join(', ')}.`);
    startSeason(state, false);
  }

  // ═════════════════════ Tablas y estadísticas ═════════════════════
  function computeTable(state, leagueId) {
    const lg = state.leagues[leagueId];
    const rows = {};
    for (const id of lg.teamIds) rows[id] = { id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] };
    for (const round of lg.fixtures) for (const m of round) {
      if (!m.r) continue;
      const h = rows[m.h], a = rows[m.a];
      h.p++; a.p++; h.gf += m.r.hg; h.ga += m.r.ag; a.gf += m.r.ag; a.ga += m.r.hg;
      if (m.r.hg > m.r.ag) { h.w++; a.l++; h.pts += 3; h.form.push('W'); a.form.push('L'); }
      else if (m.r.hg < m.r.ag) { a.w++; h.l++; a.pts += 3; a.form.push('W'); h.form.push('L'); }
      else { h.d++; a.d++; h.pts++; a.pts++; h.form.push('D'); a.form.push('D'); }
    }
    return Object.values(rows).map(r => ({ ...r, gd: r.gf - r.ga, form: r.form.slice(-5) }))
      .sort((x, y) => y.pts - x.pts || y.gd - x.gd || y.gf - x.gf || state.teams[x.id].name.localeCompare(state.teams[y.id].name));
  }

  function recentForm(state, teamId) {
    const t = state.teams[teamId];
    return (computeTable(state, t.leagueId).find(r => r.id === teamId) || { form: [] }).form;
  }

  function teamFixtures(state, teamId) {
    const lg = state.leagues[state.teams[teamId].leagueId];
    return lg.fixtures.map((round, i) => {
      const m = round.find(x => x.h === teamId || x.a === teamId);
      return m ? { ...m, round: i } : { bye: true, round: i };
    });
  }

  function leagueLeaders(state, leagueId, field, limit = 20) {
    const lg = state.leagues[leagueId];
    const all = [];
    for (const tid of lg.teamIds) for (const p of state.teams[tid].squad) if (p.s.apps) all.push({ p, team: state.teams[tid] });
    const val = x => field === 'rt' ? x.p.s.rt / x.p.s.apps : x.p.s[field];
    let list = all;
    if (field === 'rt') list = all.filter(x => x.p.s.apps >= Math.max(3, lg.round * 0.4));
    if (field === 'cs') list = all.filter(x => x.p.pos === 'GK');
    return list.filter(x => val(x) > 0).sort((a, b) => val(b) - val(a) || a.p.s.apps - b.p.s.apps).slice(0, limit)
      .map(x => ({ ...x, value: field === 'rt' ? Math.round(val(x) * 100) / 100 : val(x) }));
  }

  // ═════════════════════ Mercado ═════════════════════
  function findPlayer(state, pid) {
    for (const t of Object.values(state.teams)) {
      const p = t.squad.find(x => x.id === pid);
      if (p) return { p, team: t };
    }
    const fa = state.freeAgents.find(x => x.id === pid);
    return fa ? { p: fa, team: null } : null;
  }

  function askingPrice(state, p, team) {
    if (!team) return 0;
    const rank = team.squad.slice().sort((a, b) => b.ovr - a.ovr).findIndex(x => x.id === p.id);
    const imp = rank < 3 ? 1.55 : rank < 11 ? 1.25 : 1.05;
    const contractF = p.contract <= 1 ? 0.65 : p.contract === 2 ? 0.9 : 1;
    return roundMoney(p.value * imp * contractF);
  }

  // ── agentes: cada jugador tiene un representante con su forma de negociar
  const AGENTS = { loyal: { label: 'Leal', icon: '🤝', desc: 'Prioriza el proyecto: pide algo menos y tiene más paciencia.', wage: 0.95, patience: 1, fee: 0.03 },
    greedy: { label: 'Codicioso', icon: '💰', desc: 'Exprime cada euro: pide más sueldo y una comisión alta.', wage: 1.15, patience: 0, fee: 0.1 },
    tough: { label: 'Conflictivo', icon: '😤', desc: 'Poca paciencia y filtra todo a la prensa.', wage: 1.05, patience: -1, fee: 0.06 },
    pro: { label: 'Profesional', icon: '💼', desc: 'Negociación estándar.', wage: 1, patience: 0, fee: 0.05 } };
  function agentOf(p) { return p.agent || ['pro', 'pro', 'loyal', 'greedy', 'tough'][Core.hashString('agent:' + p.id) % 5]; }
  /** Semanas que lleva un agente libre sin equipo. */
  function weeksFree(state, p) { return p.faS == null ? 0 : Math.max(0, (state.season - p.faS) * 40 + state.week - (p.faW || 0)); }
  /** Rebaja que acepta un jugador por edad y por tiempo sin equipo (1 = ninguna). */
  function veteranFactor(state, p, free) {
    const ageF = p.age >= 35 ? 0.55 : p.age >= 33 ? 0.66 : p.age >= 31 ? 0.8 : p.age >= 29 ? 0.92 : 1;
    if (!free) return p.age >= 33 ? 0.9 : 1;
    return ageF * (1 - Math.min(0.3, weeksFree(state, p) * 0.015));
  }
  function wageDemand(state, p) {
    const myRep = state.teams[state.userTeamId].rep;
    const free = !!state.freeAgents?.includes(p);
    if (free) return roundMoney(Math.max(playerWage(Math.max(40, p.ovr - 3), myRep) * 0.35, playerWage(p.ovr, myRep) * veteranFactor(state, p, true)));
    return roundMoney(Math.max(p.wage * 1.12 * veteranFactor(state, p, false), playerWage(p.ovr, myRep) * veteranFactor(state, p, false)));
  }

  /** Qué papel tendría un jugador en mi plantilla y cuánto le interesa venir (0-100). */
  function signFit(state, p, team, sit) {
    const me = state.teams[state.userTeamId];
    const better = me.squad.filter(x => x.id !== p.id && POS_GROUP[x.pos] === POS_GROUP[p.pos] && x.ovr > p.ovr).length;
    const need = { GK: 1, DEF: 4, MID: 3, ATT: 3 }[POS_GROUP[p.pos]] || 2;
    const role = better < need ? 'titular' : better < need * 2 ? 'rotación' : 'suplente';
    sit = sit || clubSituation(state);
    const repDiff = (me.rep || 3) - (team?.rep || 2);
    let interest = 50 + repDiff * 12 + (sit.score - 50) * 0.4 + (role === 'titular' ? 15 : role === 'suplente' ? -18 : 0) + (team ? 0 : 12) + (p.mor < 45 ? 10 : 0) + (p.age >= 31 ? 6 : 0);
    if (p.ovr > teamStrength(me) + 8) interest -= (p.ovr - teamStrength(me) - 8) * 3;
    return { role, interest: clamp(Math.round(interest), 3, 98), bargain: !!team && (p.contract <= 1 || askingPrice(state, p, team) < p.value * 0.9) };
  }
  function toggleShortlist(state, pid) {
    const l = (state.user.shortlist ||= []);
    const i = l.indexOf(pid);
    if (i >= 0) l.splice(i, 1); else l.push(pid);
    return i < 0;
  }
  function searchMarket(state, f = {}) {
    const out = [];
    const q = (f.q || '').toLowerCase();
    const consider = (p, team) => {
      if (f.pos && f.pos !== 'ALL' && (f.pos.length === 3 && ['DEF', 'MID', 'ATT'].includes(f.pos) ? POS_GROUP[p.pos] !== f.pos : p.pos !== f.pos)) return;
      if (f.minOvr && p.ovr < f.minOvr) return;
      if (f.maxAge && p.age > f.maxAge) return;
      if (f.league && f.league !== 'ALL' && (!team || team.leagueId !== f.league)) return;
      if (q && !p.name.toLowerCase().includes(q) && !(team && team.name.toLowerCase().includes(q))) return;
      const price = askingPrice(state, p, team);
      if (f.maxPrice && price > f.maxPrice) return;
      if (f.freeOnly && team) return;
      out.push({ p, team, price });
    };
    for (const t of Object.values(state.teams)) if (t.id !== state.userTeamId && t.leagueId) for (const p of t.squad) consider(p, t);
    for (const p of state.freeAgents) consider(p, null);
    const sorters = { ovr: (a, b) => b.p.ovr - a.p.ovr, pot: (a, b) => b.p.pot - a.p.pot, price: (a, b) => a.price - b.price, age: (a, b) => a.p.age - b.p.age, value: (a, b) => (b.p.pot - b.price / 1e7) - (a.p.pot - a.price / 1e7) };
    out.sort(sorters[f.sort || 'ovr']);
    return out.slice(0, f.limit || 150);
  }

  // ═════════════════════ Negociaciones ═════════════════════
  const ROLES = {
    star: { label: 'Estrella', wage: 1.25, mins: 0.85 },
    starter: { label: 'Titular', wage: 1, mins: 0.6 },
    rotation: { label: 'Rotación', wage: 0.85, mins: 0.3 },
    sub: { label: 'Suplente', wage: 0.72, mins: 0.1 },
  };

  /** Rol que el jugador espera según su nivel respecto a tu plantilla. */
  function expectedRole(state, p) {
    const me = state.teams[state.userTeamId];
    const better = me.squad.filter(x => x.id !== p.id && x.ovr > p.ovr && POS_GROUP[x.pos] === POS_GROUP[p.pos]).length;
    const slots = { GK: 1, DEF: 4, MID: 3, ATT: 3 }[POS_GROUP[p.pos]];
    if (better === 0 && p.ovr >= teamStrength(me) + 3) return 'star';
    if (better < slots) return 'starter';
    if (better < slots * 2) return 'rotation';
    return 'sub';
  }
  const ROLE_ORDER = ['sub', 'rotation', 'starter', 'star'];

  function wagesTotal(state) {
    return state.teams[state.userTeamId].squad.reduce((s, p) => s + p.wage, 0) + loanCost(state);
  }

  /**
   * Abre (o recupera) una negociación. Fases: 'club' (traspaso) → 'player' (contrato) → 'done'.
   * kind: 'buy' (fichar) o 'renew' (renovar a un jugador propio).
   */
  function startNegotiation(state, pid, kind = 'buy') {
    const found = findPlayer(state, pid);
    if (!found) return { error: 'Jugador no encontrado' };
    const { p, team } = found;
    const me = state.teams[state.userTeamId];
    const mine = team && team.id === me.id;
    if (kind === 'buy' && mine) return { error: p.loan ? 'Está cedido en tu club: usa la opción de compra.' : 'Ya es jugador tuyo' };
    if (kind === 'buy' && p.loan) return { error: `${p.name} está cedido en ${team.name} hasta final de temporada.` };
    if (kind === 'renew' && p.loan) return { error: 'No puedes renovar a un jugador cedido.' };
    let neg = state.negs[pid];
    if (neg && neg.stage === 'broken' && neg.until > state.week) return { error: `${team ? team.name : p.name} no quiere negociar hasta dentro de ${neg.until - state.week} semana(s).` };
    if (neg && neg.stage !== 'broken' && neg.stage !== 'done') return { neg };
    if (kind === 'buy' && state.user.transferBan === state.season) return { error: 'El club tiene prohibido fichar esta temporada por impagos.' };
    if (kind === 'buy') {
      if (team && !transferWindow(state).open) return { error: 'El mercado está cerrado. Solo puedes negociar con agentes libres.' };
      if (me.squad.length >= MAX_SQUAD) return { error: `Tu plantilla está llena (máx. ${MAX_SQUAD}).` };
    }
    const rng = makeRng(`${state.seed}:neg:${pid}:${state.season}:${state.week}`);
    const role = expectedRole(state, p);
    neg = {
      pid, kind, teamId: team && !mine ? team.id : null, week: state.week,
      stage: kind === 'renew' || !team ? 'player' : 'club',
      log: [], clubPatience: 0, playerPatience: rng.int(3, 4), role,
    };
    if (neg.stage === 'club') {
      const ask = askingPrice(state, p, team);
      let mood = Math.max(0.82, Math.min(1.32, rng.normal(1.05, 0.11)));   // cuánto lo valora este club ahora
      const why = [];
      if (p.contract <= 1) { mood *= 0.8; why.push('le queda un año de contrato'); }
      if (p.mor < 40) { mood *= 0.92; why.push('el jugador está descontento'); }
      if (team.budget < (askingPrice(state, p, team) * 0.5)) { mood *= 0.94; why.push('necesitan liquidez'); }
      if (team.leagueId === state.userLeagueId) {
        const tb = computeTable(state, team.leagueId), a = tb.findIndex(r => r.id === team.id), b = tb.findIndex(r => r.id === me.id);
        if (Math.abs(a - b) <= 3) { mood *= 1.1; why.push('no quieren reforzar a un rival directo'); }
      }
      if (rankInTeam(team, p) < 5) { mood *= 1.06; why.push('es una pieza clave'); }
      neg.valuation = roundMoney(ask * mood);
      neg.sellerWhy = why;
      neg.minAccept = roundMoney(neg.valuation * rng.normal(0.9, 0.03));     // límite real (oculto)
      neg.clubPatience = rng.int(3, 5) + (team.rep < me.rep ? 1 : 0);
      neg.log.push({ who: 'club', text: `${team.name} está dispuesto a escuchar ofertas por ${p.name}. Valor de mercado: ${money(p.value)}.${neg.sellerWhy.length ? ` (Influye: ${neg.sellerWhy.join(', ')}.)` : ''}` });
    } else {
      startPlayerStage(state, neg, rng);
    }
    state.negs[pid] = neg;
    return { neg };
  }

  function startPlayerStage(state, neg, rng) {
    const { p } = findPlayer(state, neg.pid);
    rng = rng || makeRng(`${state.seed}:negp:${neg.pid}:${state.week}`);
    let base;
    if (neg.kind === 'renew') {
      // mezcla de su sueldo actual y su valor de mercado; veteranos y jugadores felices aceptan rebajas
      const market = wageDemand(state, p) / 1.12;
      base = market * 0.6 + p.wage * 0.4;
      base *= p.age >= 33 ? 0.72 : p.age >= 31 ? 0.82 : p.age >= 29 ? 0.92 : 1;
      base *= p.mor >= 80 ? 0.92 : p.mor <= 35 ? 1.12 : 1;
      if (p.contract <= 1) base *= 1.05; // con el contrato acabando tiene más poder
    } else base = wageDemand(state, p);
    // atractivo del club: tabla, racha, reputación, continental, afición y redes
    const sit = clubSituation(state);
    const from = neg.teamId ? state.teams[neg.teamId] : null;
    const repDiff = from ? (state.teams[state.userTeamId].rep || 3) - (from.rep || 3) : 0;
    const k = neg.kind === 'renew' ? 0.5 : 1;
    const appealF = clamp(1 - k * ((sit.score - 50) / 260 + repDiff * 0.03), 0.84, 1.2);
    base *= appealF;
    neg.appeal = sit.score;
    if (neg.kind !== 'renew') { if (sit.score >= 72) neg.playerPatience++; else if (sit.score < 30) neg.playerPatience = Math.max(2, neg.playerPatience - 1); }
    const ag = AGENTS[agentOf(p)];
    base *= ag.wage; neg.playerPatience = Math.max(1, neg.playerPatience + ag.patience); neg.agent = agentOf(p);
    neg.wageBase = roundMoney(base * Math.max(0.88, Math.min(1.2, rng.normal(1.02, 0.07))));
    neg.log.push({ who: 'player', text: `${ag.icon} Agente ${ag.label.toLowerCase()}: ${ag.desc}${neg.kind !== 'renew' ? ` Comisión: ${Math.round(ag.fee * 100)}% del traspaso.` : ''}` });
    if (neg.kind !== 'renew' && state.freeAgents?.includes(p)) {
      const wf = weeksFree(state, p);
      if (p.age >= 31 || wf >= 4) { neg.playerPatience++; neg.log.push({ who: 'player', text: `🕒 ${p.name} lleva ${wf} semana(s) sin equipo${p.age >= 31 ? ` y tiene ${p.age} años` : ''}: está dispuesto a rebajar bastante sus pretensiones y valora un contrato largo.` }); }
    }
    neg.log.push({ who: 'player', text: `📊 Atractivo del club para ${p.name}: ${sit.score}/100${repDiff ? ` · ${repDiff > 0 ? 'da un salto de categoría' : 'baja de categoría'}` : ''}. ${sitTxt(sit)}` });
    neg.prefYears = p.age >= 32 ? 3 : p.age >= 29 ? 4 : p.age <= 22 ? 4 : 3;
    neg.value = p.value;
    const g = POS_GROUP[p.pos];
    neg.expGoals = Math.max(0, (p.ovr - 58) * ({ ATT: 0.75, MID: 0.3, DEF: 0.08, GK: 0 }[g]));
    neg.expApps = Math.min(36, 14 + Math.max(0, p.ovr - 60) * 0.9);
    neg.attacker = g === 'ATT' || p.pos === 'CAM';
    neg.stage = 'player';
    neg.log.push({ who: 'player', text: `El agente de ${p.name} espera un rol de ${ROLES[neg.role].label.toLowerCase()}, ${neg.prefYears} años y un salario de ${moneyExact(playerThreshold(neg, neg.role, neg.prefYears, 0))}/sem${neg.kind === 'renew' && p.age >= 30 ? '. Por su edad, valoraría mucho un contrato largo' : ''}.` });
  }

  /**
   * Salario que pide según las condiciones:
   *  role, years, bonus (prima de fichaje), goalBonus (por gol), appBonus (por partido), clause (múltiplo del valor o 0 = sin cláusula)
   */
  function demandFor(neg, role, years, bonus, ex = {}) {
    if (typeof role === 'object') { ex = role; ({ role, years, bonus } = role); }
    bonus = bonus || 0;
    const roleF = ROLES[role].wage;
    // menos años de los que quiere molesta más que más años
    const dy = years - neg.prefYears;
    const yearsF = 1 + (dy < 0 ? -dy * 0.06 : dy * 0.03);
    const c = ex.clause || 0;
    const clauseF = (!c ? 1 : c <= 1.5 ? 0.93 : c <= 2.5 ? 0.97 : c <= 4 ? 1 : 1.06) * (ex.minutesRaise ? 0.94 : 1) * (ex.loyalty ? 0.95 : 1) * (ex.relegation ? 0.96 : 1);
    const gross = neg.wageBase * roleF * yearsF * clauseF;
    const bonusEq = bonus / Math.max(1, years * 52) * 1.25;
    const goalEq = (ex.goalBonus || 0) * (neg.expGoals || 0) / 38 * 0.85;
    const appEq = (ex.appBonus || 0) * (neg.expApps || 20) / 38 * 0.9;
    return roundMoney(Math.max(gross * 0.35, gross - bonusEq - goalEq - appEq));
  }

  /** Oferta al club. opts: { installments } */
  function clubOffer(state, pid, fee, opts = {}) {
    const neg = state.negs[pid];
    if (!neg || neg.stage !== 'club') return { error: 'No hay negociación abierta con el club.' };
    const { p, team } = findPlayer(state, pid);
    if (!team || team.id !== neg.teamId) { neg.stage = 'broken'; neg.until = state.week; return { error: `${p.name} ya no pertenece a ese club.` }; }
    if (!(fee > 0)) return { error: 'Introduce una cantidad válida.' };
    if (fee / nPlazos(opts.installments) > state.user.budget) return { error: `No tienes presupuesto suficiente (${money(state.user.budget)}).` };
    const nPl = nPlazos(opts.installments);
    const eff = fee * (PLAZOS[nPl] || 0.85);
    neg.log.push({ who: 'me', text: `Ofrecemos ${money(fee)}${nPl > 1 ? ` (en ${nPl} plazos: ${money(roundMoney(fee / nPl))} ahora)` : ''}.` });
    neg.installments = nPl > 1 ? nPl : 0;
    if (eff >= neg.minAccept || (neg.counter && fee >= neg.counter)) {
      neg.fee = fee;
      neg.log.push({ who: 'club', text: `✅ ${team.name} acepta ${money(fee)}. Ahora toca negociar el contrato con el jugador.` });
      startPlayerStage(state, neg);
      return { neg, status: 'club-accepted' };
    }
    const ratio = eff / neg.valuation;
    neg.clubPatience -= ratio < 0.6 ? 2 : 1;
    if (neg.clubPatience <= 0) {
      neg.stage = 'broken'; neg.until = state.week + 4;
      neg.log.push({ who: 'club', text: `❌ ${team.name} da por cerradas las negociaciones. No volverán a escucharte en 4 semanas.` });
      return { neg, status: 'broken' };
    }
    const step = 0.3 + (neg.log.filter(x => x.who === 'me').length - 1) * 0.08;
    const prev = neg.counter || neg.valuation * 1.08;
    neg.counter = roundMoney(Math.max(neg.minAccept, Math.min(prev, neg.valuation - (neg.valuation - eff) * Math.min(0.7, step))));
    const tone = ratio < 0.6 ? 'Consideran la oferta una falta de respeto.' : ratio < 0.85 ? 'La oferta está lejos de lo que esperan.' : 'Estáis cerca de un acuerdo.';
    neg.log.push({ who: 'club', text: `${tone} Contraoferta: ${money(neg.counter)}. (Paciencia: ${'●'.repeat(neg.clubPatience)})` });
    return { neg, status: 'counter' };
  }

  /** Oferta de contrato al jugador. */
  /** Paso del deslizador de salario (la cifra que pide el agente siempre es múltiplo de él). */
  function negStep(neg) { return neg.wageBase > 1e5 ? 2500 : neg.wageBase > 2e4 ? 500 : 100; }
  /** Salario mínimo que acepta el jugador con esas condiciones, según lo que ya ha cedido. */
  function playerThreshold(neg, role, years, bonus, ex = {}) {
    if (typeof role === 'object') { ex = role; ({ role, years, bonus } = role); }
    const want = ROLE_ORDER.indexOf(neg.role), offered = ROLE_ORDER.indexOf(role);
    const raw = demandFor(neg, role, years, bonus || 0, ex) * (offered < want ? 1.12 : 1) * (1 - (neg.concession || 0));
    const step = negStep(neg);
    return Math.ceil(raw / step) * step;
  }
  const NUM = new Intl.NumberFormat('es', { useGrouping: 'always', maximumFractionDigits: 0 });
  function moneyExact(v) { return v >= 1e6 ? money(v) : `€${NUM.format(Math.round(v))}`; }

  /** Oferta de contrato al jugador. */
  function playerOffer(state, pid, { wage, years, role, bonus = 0, goalBonus = 0, appBonus = 0, clause = 0, minutesRaise = false, loyalty = false, relegation = false }) {
    const ex = { goalBonus, appBonus, clause, minutesRaise, loyalty, relegation };
    const termsTxt = `${years} años, rol ${ROLES[role].label.toLowerCase()}${bonus ? `, prima ${moneyExact(bonus)}` : ''}${goalBonus ? `, ${moneyExact(goalBonus)}/gol` : ''}${appBonus ? `, ${moneyExact(appBonus)}/partido` : ''}${clause ? `, cláusula ${clause}× su valor` : ''}${minutesRaise ? ', subida por partidos' : ''}${loyalty ? ', prima de fidelidad' : ''}${relegation ? ', salida si desciende' : ''}`;
    const neg = state.negs[pid];
    if (!neg || neg.stage !== 'player') return { error: 'No hay negociación de contrato abierta.' };
    const { p } = findPlayer(state, pid);
    const isRenew = neg.kind === 'renew';
    const extraWages = wage - (isRenew ? p.wage : 0);
    if (wagesTotal(state) + extraWages > state.user.wageBudget) return { error: `Superas la masa salarial disponible (${money(state.user.wageBudget)}/sem). Amplía la masa salarial con el botón de arriba o baja la oferta.` };
    if ((neg.fee || 0) / nPlazos(neg.installments || 1) + bonus > state.user.budget) return { error: 'No tienes presupuesto para el traspaso y la prima.' };
    neg.log.push({ who: 'me', text: `Contrato: ${moneyExact(wage)}/sem, ${termsTxt}.` });

    const want = ROLE_ORDER.indexOf(neg.role), offered = ROLE_ORDER.indexOf(role);
    if (offered < want - 1) {
      neg.playerPatience--;
      neg.log.push({ who: 'player', text: `${p.name} no acepta ser ${ROLES[role].label.toLowerCase()}: quiere al menos un rol de ${ROLES[ROLE_ORDER[want - 1]].label.toLowerCase()}.` });
    } else {
      const threshold = playerThreshold(neg, role, years, bonus, ex);
      if (wage >= threshold) return finishNegotiation(state, neg, { wage, years, role, bonus, ...ex });
      const gap = 1 - wage / threshold;
      let tone;
      if (gap <= 0.07) {
        // muy cerca: no pierde paciencia y cede un poco
        neg.concession = Math.min(0.12, (neg.concession || 0) + 0.015);
        tone = 'Estamos muy cerca.';
      } else {
        neg.playerPatience -= gap > 0.2 ? 2 : 1;
        neg.concession = Math.min(0.12, (neg.concession || 0) + 0.03);
        tone = gap > 0.2 ? 'El agente se ríe de la propuesta.' : 'Todavía estamos lejos.';
      }
      if (neg.playerPatience > 0) {
        const ask = playerThreshold(neg, role, years, bonus, ex);
        neg.lastAsk = ask; neg.lastTerms = { role, years, bonus, ...ex };
        neg.log.push({ who: 'player', text: `${tone} Con estas condiciones (${termsTxt}) firma por ${moneyExact(ask)}/sem.${neg.playerPatience === 1 ? ' ⚠️ Última oportunidad.' : ''} (Paciencia: ${'●'.repeat(neg.playerPatience)})` });
      }
    }
    if (neg.playerPatience <= 0) {
      neg.stage = 'broken'; neg.until = state.week + 3;
      neg.log.push({ who: 'player', text: `❌ ${p.name} rompe las negociaciones.${isRenew ? ' Su moral baja.' : ''}` });
      if (isRenew) p.mor = clamp(p.mor - 15, 10, 100);
      return { neg, status: 'broken' };
    }
    return { neg, status: 'counter' };
  }

  /** Mensaje completo de bienvenida de un fichaje: ficha, declaraciones, informe del cuerpo técnico y reacción. */
  function signingMessage(state, p, team, fee, terms, neg) {
    const me = state.teams[state.userTeamId];
    const rng = makeRng(`${state.seed}:sign:${p.id}`);
    const POS = { GK: 'portero', RB: 'lateral derecho', CB: 'central', LB: 'lateral izquierdo', CDM: 'mediocentro defensivo', CM: 'centrocampista', CAM: 'mediapunta', RW: 'extremo derecho', LW: 'extremo izquierdo', ST: 'delantero centro' };
    const same = me.squad.filter(x => x.id !== p.id && POS_GROUP[x.pos] === POS_GROUP[p.pos]).sort((a, b) => b.ovr - a.ovr);
    const better = same.filter(x => x.ovr > p.ovr).length;
    const avg = teamStrength(me);
    const quote = rng.pick([
      `"Es un sueño vestir la camiseta de ${me.name}. Vengo a darlo todo y a ganar títulos."`,
      `"Desde el primer momento sentí la confianza del míster. Estoy listo para ayudar."`,
      `"Conozco la historia de ${me.name}. Quiero que la afición se sienta orgullosa de mí."`,
      `"Vengo con muchas ganas. ${team ? `Agradezco todo a ${team.name}, pero este es un paso importante en mi carrera.` : 'Tenía otras ofertas, pero elegí este proyecto.'}"`,
    ]);
    const staff = better === 0 ? `Llega para ser <b>titular indiscutible</b>: es el mejor ${POS[p.pos] || 'jugador'} de la plantilla.`
      : better === 1 ? `Competirá por el puesto con <b>${same[0].name}</b> (${same[0].ovr}). Puede ganarse la titularidad.`
        : `De entrada será <b>rotación</b>: por delante tiene a ${same.slice(0, 2).map(x => `${x.name} (${x.ovr})`).join(' y ')}.`;
    const value = fee ? fee / Math.max(1, p.value) : 0;
    const approval = clamp(Math.round(55 + (p.ovr - avg) * 4 + (p.pot - p.ovr) * 1.2 - (value > 1.3 ? (value - 1.3) * 40 : 0) + rng.int(-6, 6)), 5, 98);
    const fansTxt = approval >= 75 ? '¡La afición está ilusionada! 🔥' : approval >= 55 ? 'La afición lo recibe con buenos ojos.' : approval >= 35 ? 'La afición tiene dudas.' : 'La afición no entiende el fichaje.';
    const presentation = Math.round(me.stadium.capacity * clamp(0.04 + (p.ovr - avg) * 0.012 + state.user.fans / 900, 0.01, 0.4));
    state.user.fans = clamp(state.user.fans + (approval - 55) / 25, 5, 100);
    return `<b>${p.name}</b> es nuevo jugador de ${me.name}. Llega desde ${team ? team.name : 'la agencia libre'} por <b>${money(fee)}</b>${neg.installments ? ` (en ${nPlazos(neg.installments)} plazos)` : ''}.<br><br>`
      + `<b>📋 Ficha</b>: ${POS[p.pos] || p.pos} · ${p.age} años · media <b>${p.ovr}</b> · potencial ${p.pot}<br>`
      + `<b>✍️ Contrato</b>: ${terms.years} años · ${money(terms.wage)}/sem · rol de ${ROLES[terms.role].label.toLowerCase()}${terms.bonus ? ` · prima de fichaje ${money(terms.bonus)}` : ''}${terms.clause ? ` · cláusula ${money(neg.value * terms.clause)}` : ''}<br><br>`
      + `<b>🎤 Sus primeras palabras</b>: <i>${quote}</i><br><br>`
      + `<b>🧑‍🏫 Informe del cuerpo técnico</b>: ${staff}<br><br>`
      + `<b>👥 Presentación</b>: ${presentation.toLocaleString('es')} aficionados en el estadio. Aprobación de la afición: <b>${approval}%</b>. ${fansTxt}`;
  }

  function finishNegotiation(state, neg, terms) {
    const { p, team } = findPlayer(state, neg.pid);
    const me = state.teams[state.userTeamId];
    if (neg.kind === 'renew') {
      p.wage = terms.wage; p.contract = terms.years; p.role = terms.role; p.mor = clamp(p.mor + 10, 10, 100);
      p.bonuses = { goal: terms.goalBonus || 0, app: terms.appBonus || 0 }; p.clause = terms.clause ? roundMoney(p.value * terms.clause) : null;
      state.user.budget -= terms.bonus;
      neg.stage = 'done';
      neg.log.push({ who: 'player', text: `✅ ¡${p.name} renueva hasta ${state.season + terms.years}!` });
      news(state, 'transfer', `${p.name} renueva`, `${p.name} amplía su contrato hasta ${state.season + terms.years}. Salario: ${money(terms.wage)}/sem, rol de ${ROLES[terms.role].label.toLowerCase()}.`);
      return { neg, status: 'done' };
    }
    const fee = neg.fee || 0;
    const nPl = neg.installments ? nPlazos(neg.installments) : 1;
    const upfront = roundMoney(fee / nPl);
    if (team) {
      archivePlayer(state, team, p, 'traspaso'); team.squad.splice(team.squad.indexOf(p), 1);
      team.budget += fee;
      fillSquad(state, team);
    } else state.freeAgents.splice(state.freeAgents.indexOf(p), 1);
    state.user.budget -= upfront + terms.bonus;
    if (nPl > 1) state.user.installments = (state.user.installments || []).concat([{ name: p.name, amount: fee - upfront, left: nPl - 1, every: plazoEvery(nPl), next: state.week + plazoEvery(nPl) }]);
    p.wage = terms.wage; p.contract = terms.years; p.role = terms.role; p.mor = 82;
    p.bonuses = { goal: terms.goalBonus || 0, app: terms.appBonus || 0 }; p.clause = terms.clause ? roundMoney(p.value * terms.clause) : null;
    p.clauses = { minutesRaise: !!terms.minutesRaise, loyalty: !!terms.loyalty, relegation: !!terms.relegation };
    const agFee = roundMoney((fee || terms.wage * 20) * AGENTS[agentOf(p)].fee);
    if (agFee) { state.user.budget -= agFee; addExpense(state, 'Comisiones de agentes', agFee); }
    p.num = freeNumber(me, p.pos);
    me.squad.push(p);
    if (state.user.bench.length < 9) state.user.bench.push(p.id);
    neg.stage = 'done';
    state.transfers.push({ s: state.season, w: state.week, pid: p.id, name: p.name, from: team ? team.name : 'Libre', to: me.name, fee });
    try { insiderTransfer(state, { name: p.name, from: team ? team.name : 'agente libre', to: me.name, fee, years: terms?.years }, { user: true }); } catch (e) { /* redes opcionales */ }
    neg.log.push({ who: 'player', text: `✅ ¡${p.name} firma por ${me.name}!` });
    news(state, 'transfer', `¡Fichaje cerrado: ${p.name}!`, signingMessage(state, p, team, fee, terms, neg), { league: state.userLeagueId, pid: p.id });
    return { neg, status: 'done' };
  }

  function cancelNegotiation(state, pid) {
    const neg = state.negs[pid];
    if (neg && neg.stage !== 'done') delete state.negs[pid];
  }

  function freeNumber(team, pos) {
    const taken = new Set(team.squad.map(p => p.num));
    for (let i = 2; i < 99; i++) if (!taken.has(i)) return i;
    return 99;
  }

  function fillSquad(state, team) {
    let k = team.squad.length;
    while (team.squad.length < 20) {
      const y = generateYouth(team, state.leagues[team.leagueId], `${state.seed}:${team.id}:fill:${state.season}:${state.week}:${k++}`);
      y.id = `${team.id}-F${state.season}-${state.week}-${k}`;
      team.squad.push(y);
    }
  }

  function toggleListed(state, pid) {
    const l = state.user.listed;
    const i = l.indexOf(pid);
    if (i >= 0) l.splice(i, 1); else l.push(pid);
    return i < 0;
  }

  function incomingOffers(state, rng) {
    const me = state.teams[state.userTeamId];
    for (const p of me.squad.filter(x => !x.loan && x.clause && x.clause <= x.value * 2.2)) {
      const buyer = Object.values(state.teams).filter(t => t.leagueId && t.id !== me.id && t.budget >= p.clause && teamStrength(t) >= p.ovr - 4).sort(() => rng() - 0.5)[0];
      if (buyer && rng.chance(0.07)) {
        archivePlayer(state, me, p, 'traspaso'); me.squad.splice(me.squad.indexOf(p), 1);
        buyer.squad.push(p); buyer.budget -= p.clause; state.user.budget += p.clause;
        addIncome(state, 'Cláusulas de rescisión', p.clause);
        state.user.xi = state.user.xi.map(id => id === p.id ? null : id);
        state.user.bench = state.user.bench.filter(id => id !== p.id);
        state.transfers.push({ s: state.season, w: state.week, pid: p.id, name: p.name, from: me.name, to: buyer.name, fee: p.clause });
        try { insiderTransfer(state, { name: p.name, from: me.name, to: buyer.name, fee: p.clause }); } catch (e) { /* redes opcionales */ }
        news(state, 'transfer', `¡${buyer.name} paga la cláusula de ${p.name}!`, `${buyer.name} deposita los ${money(p.clause)} de la cláusula de rescisión y se lleva a ${p.name}. No hay nada que hacer.`, { league: buyer.leagueId });
        p.clause = null;
        userLineup(state); fillSquad(state, me);
      }
    }
    const candidates = me.squad.filter(p => !p.loan).filter(p => state.user.listed.includes(p.id) ? rng.chance(0.55) : (p.ovr >= teamStrength(me) + 2 && rng.chance(0.06)));
    for (const p of candidates.slice(0, 3)) {
      if (state.user.offers.some(o => o.pid === p.id)) continue;
      const buyers = Object.values(state.teams).filter(t => t.leagueId && t.id !== me.id && t.budget > p.value * 0.8 && Math.abs(teamStrength(t) - p.ovr) < 8);
      if (!buyers.length) continue;
      const buyer = rng.pick(buyers);
      const listedF = state.user.listed.includes(p.id) ? rng.normal(0.95, 0.1) : rng.normal(1.25, 0.12);
      const fee = roundMoney(p.value * Math.max(0.6, listedF));
      const offer = { id: state.nextMsg, pid: p.id, teamId: buyer.id, fee, expires: state.week + 2 };
      state.user.offers.push(offer);
      news(state, 'offer', `Oferta de ${buyer.name} por ${p.name}`,
        `${buyer.name} (${state.leagues[buyer.leagueId].name}) ofrece <b>${money(fee)}</b> por ${p.name} (valor de mercado ${money(p.value)}). Puedes aceptar, rechazar o pedir más. Caduca en 2 semanas.`, { offer: offer.id, league: buyer.leagueId });
    }
  }

  function respondOffer(state, offerId, accept) {
    const o = state.user.offers.find(x => x.id === offerId);
    if (!o) return { status: 'error', msg: 'La oferta ya no está disponible.' };
    state.user.offers.splice(state.user.offers.indexOf(o), 1);
    const me = state.teams[state.userTeamId];
    const p = me.squad.find(x => x.id === o.pid);
    const buyer = state.teams[o.teamId];
    markOfferMessage(state, offerId, accept ? 'Aceptada' : 'Rechazada');
    if (!accept || !p) return { status: 'rejected', msg: 'Oferta rechazada.' };
    if (!transferWindow(state).open) return { status: 'error', msg: 'El mercado se ha cerrado.' };
    archivePlayer(state, me, p, 'traspaso'); me.squad.splice(me.squad.indexOf(p), 1);
    buyer.squad.push(p); buyer.budget -= o.fee;
    state.user.budget += o.fee;
    p.num = freeNumber(buyer, p.pos);
    state.user.xi = state.user.xi.map(id => id === p.id ? null : id);
    state.user.bench = state.user.bench.filter(id => id !== p.id);
    state.user.listed = state.user.listed.filter(id => id !== p.id);
    userLineup(state);
    state.transfers.push({ s: state.season, w: state.week, pid: p.id, name: p.name, from: me.name, to: buyer.name, fee: o.fee });
    try { insiderTransfer(state, { name: p.name, from: me.name, to: buyer.name, fee: o.fee }); } catch (e) { /* redes opcionales */ }
    news(state, 'transfer', `${p.name} vendido a ${buyer.name}`, `Ingresamos <b>${money(o.fee)}</b> por el traspaso de ${p.name}.`);
    fillSquad(state, me);
    return { status: 'accepted', msg: `${p.name} vendido por ${money(o.fee)}.` };
  }

  /** Cláusulas: subida por partidos (25 en la temporada), fidelidad y salida por mala temporada. */
  function contractsWeek(state) {
    for (const p of state.teams[state.userTeamId].squad) {
      const apps = p.s.apps + Object.values(p.sc || {}).reduce((a, c) => a + c.apps, 0);
      if (p.clauses?.minutesRaise && p._raised !== state.season && apps >= 25) {
        p._raised = state.season; const old = p.wage; p.wage = roundMoney(p.wage * 1.15);
        news(state, 'finance', `📝 Se activa una cláusula: ${p.name}`, `${p.name} llega a 25 partidos y su salario sube automáticamente de ${money(old)} a ${money(p.wage)}/sem, como dice su contrato.`, { pid: p.id });
      }
    }
  }
  function contractsSeasonEnd(state, pos, n) {
    const me = state.teams[state.userTeamId];
    for (const p of me.squad.slice()) {
      if (p.clauses?.loyalty) { const b = roundMoney(p.wage * 8); state.user.budget -= b; addExpense(state, 'Primas de fidelidad', b); p.mor = clamp(p.mor + 5, 10, 100); }
      if (p.clauses?.relegation && pos > n - 3 && !p.loan) {
        archivePlayer(state, me, p, 'cláusula de salida'); me.squad.splice(me.squad.indexOf(p), 1);
        state.user.xi = state.user.xi.map(id => id === p.id ? null : id); state.user.bench = state.user.bench.filter(id => id !== p.id);
        p.faS = state.season; p.faW = state.week; state.freeAgents.push(p);
        news(state, 'transfer', `🚪 ${p.name} se marcha por su cláusula`, `Tras quedar en zona baja, ${p.name} ejecuta la cláusula de salida de su contrato y se va libre.`);
      }
    }
  }
  /** Aceptar una oferta quedándote un % de la futura venta (el comprador baja algo la oferta). */
  function acceptWithSellOn(state, offerId, pct) {
    const o = state.user.offers.find(x => x.id === offerId);
    if (!o) return { status: 'error', msg: 'La oferta ya no está disponible.' };
    const p = state.teams[state.userTeamId].squad.find(x => x.id === o.pid);
    o.fee = roundMoney(o.fee * (1 - pct * 0.6));
    const r = respondOffer(state, offerId, true);
    if (r.status === 'accepted' && p) { p.sellOn = { club: state.userTeamId, pct }; r.msg += ` Te quedas el ${Math.round(pct * 100)}% de su próxima venta.`; }
    return r;
  }
  /** Pedir más dinero por una oferta recibida. */
  function counterIncoming(state, offerId, amount) {
    const o = state.user.offers.find(x => x.id === offerId);
    if (!o) return { status: 'error', msg: 'La oferta ya no está disponible.' };
    const buyer = state.teams[o.teamId];
    const p = state.teams[state.userTeamId].squad.find(x => x.id === o.pid);
    o.max ??= roundMoney(o.fee * makeRng(`${state.seed}:inc:${o.id}`).normal(1.2, 0.07));
    o.rounds = (o.rounds || 0) + 1;
    if (amount <= o.max && amount <= buyer.budget) {
      o.fee = amount;
      return respondOffer(state, offerId, true);
    }
    if (amount <= o.max * 1.2 && o.rounds < 3) {
      o.fee = roundMoney((o.fee + Math.min(o.max, buyer.budget)) / 2);
      o.max = Math.max(o.max, o.fee);
      o.expires = Math.max(o.expires, state.week + 1);
      return { status: 'counter', msg: `${buyer.name} sube su oferta por ${p.name} a ${money(o.fee)}. No irán mucho más allá.` };
    }
    state.user.offers.splice(state.user.offers.indexOf(o), 1);
    markOfferMessage(state, offerId, 'Retirada');
    return { status: 'rejected', msg: `${buyer.name} considera tu petición excesiva y retira la oferta.` };
  }

  function markOfferMessage(state, offerId, label) {
    const m = state.inbox.find(x => x.offer === offerId);
    if (m) { m.done = label; m.read = true; }
  }

  function expireOffers(state) {
    for (const o of state.user.offers.filter(x => x.expires <= state.week)) markOfferMessage(state, o.id, 'Caducada');
    state.user.offers = state.user.offers.filter(x => x.expires > state.week);
  }

  function releasePlayer(state, pid) {
    const me = state.teams[state.userTeamId];
    const p = me.squad.find(x => x.id === pid);
    if (!p) return { status: 'error' };
    if (p.loan) return { status: 'error', msg: 'Es un jugador cedido: volverá a su club a final de temporada.' };
    if (me.squad.length <= 18) return { status: 'error', msg: 'Necesitas al menos 18 jugadores en la plantilla.' };
    const cost = roundMoney(p.wage * 52 * p.contract * 0.5);
    archivePlayer(state, me, p, 'rescisión'); me.squad.splice(me.squad.indexOf(p), 1);
    state.user.budget -= cost;
    state.user.xi = state.user.xi.map(id => id === pid ? null : id);
    state.user.bench = state.user.bench.filter(id => id !== pid);
    userLineup(state);
    p.wage = Math.round(p.wage * 0.8);
    p.faS = state.season; p.faW = state.week;
    state.freeAgents.push(p);
    news(state, 'transfer', `${p.name} rescinde su contrato`, `Indemnización pagada: ${money(cost)}.`);
    return { status: 'accepted', msg: `${p.name} ya no es jugador del club (indemnización ${money(cost)}).` };
  }

  function aiTransfers(state, rng) {
    const teams = Object.values(state.teams).filter(t => t.id !== state.userTeamId && t.leagueId);
    const n = rng.int(0, 3);
    for (let i = 0; i < n; i++) {
      const buyer = rng.pick(teams);
      const sellers = teams.filter(t => t !== buyer && teamStrength(t) < teamStrength(buyer));
      if (!sellers.length) continue;
      const seller = rng.pick(sellers);
      const p = seller.squad.filter(x => !x.loan).sort((a, b) => b.ovr - a.ovr)[rng.int(0, 2)];
      if (!p) continue;
      const fee = roundMoney(askingPrice(state, p, seller) * rng.normal(1, 0.08));
      if (buyer.budget < fee) continue;
      archivePlayer(state, seller, p, 'traspaso'); seller.squad.splice(seller.squad.indexOf(p), 1);
      buyer.squad.push(p); buyer.budget -= fee; seller.budget += fee;
      if (p.sellOn?.club === state.userTeamId) {
        const cut = roundMoney(fee * p.sellOn.pct);
        state.user.budget += cut; addIncome(state, 'Porcentajes de futuras ventas', cut);
        news(state, 'transfer', `💰 Cobramos por la venta de ${p.name}`, `${seller.name} vende a ${p.name} al ${buyer.name} por ${money(fee)}. Gracias a la cláusula, ingresamos el ${Math.round(p.sellOn.pct * 100)}%: <b>${money(cut)}</b>.`);
        delete p.sellOn;
      }
      p.wage = playerWage(p.ovr, buyer.rep); p.contract = rng.int(3, 5);
      fillSquad(state, seller);
      state.transfers.push({ s: state.season, w: state.week, pid: p.id, name: p.name, from: seller.name, to: buyer.name, fee });
      if (p.ovr >= 78 || buyer.leagueId === state.userLeagueId) {
        news(state, 'world', `Fichaje: ${p.name} al ${buyer.name}`, `${buyer.name} cierra el fichaje de ${p.name} (${p.ovr}) procedente de ${seller.name} (${state.leagues[seller.leagueId].name}) por ${money(fee)}.`, { league: buyer.leagueId });
      }
    }
  }

  function makeFreeAgents(state) {
    const rng = makeRng(`${state.seed}:fa:${state.season}`);
    const lgs = Object.values(state.leagues);
    const out = [];
    for (let i = 0; i < 14; i++) {
      const lg = rng.pick(lgs);
      const p = generateYouth({ id: 'FA', reputation: 2 }, lg, `${state.seed}:fa:${state.season}:${i}`);
      p.id = `FA-${state.season}-${i}`;
      p.age = rng.int(24, 34); p.ovr = Math.round(rng.normal(lg.avgOverall - 4, 4)); p.pot = p.ovr + (p.age < 27 ? rng.int(0, 3) : 0);
      p.value = playerValue(p.ovr, p.age, p.pot); p.wage = playerWage(p.ovr, 2);
      p.faS = state.season; p.faW = 0;
      out.push(p);
    }
    return out;
  }

  // ═════════════════════ Economía ═════════════════════
  const FACILITIES = {
    stadium: { label: 'Estadio', icon: '🏟️', desc: 'Cada nivel amplía el aforo un 12%.' },
    training: { label: 'Centro de entrenamiento', icon: '🏋️', desc: 'Los jugadores progresan más rápido (+12% por nivel).' },
    academy: { label: 'Cantera', icon: '🌱', desc: 'Juveniles de más calidad y potencial, y más canteranos por temporada.' },
    medical: { label: 'Servicios médicos', icon: '🩺', desc: 'Lesiones más cortas (−10% por nivel) y mejor recuperación física.' },
    commercial: { label: 'Tienda y zona comercial', icon: '🛍️', desc: 'Más ventas de camisetas, bares y comida en el estadio (+10% por nivel).' },
  };
  const FAC_COST = { stadium: 12, training: 5, academy: 4, medical: 3, commercial: 3.5 };
  const FAC_UPKEEP = { stadium: 0.02, training: 0.012, academy: 0.01, medical: 0.008, commercial: 0.006 };
  /** Qué hace cada instalación a un nivel dado (para comparar el nivel actual con el siguiente). */
  function facilityEffect(state, type, lvl) {
    const t = state.teams[state.userTeamId];
    switch (type) {
      case 'stadium': return `${Math.round(t.stadium.capacity * Math.pow(1.12, lvl - 1)).toLocaleString('es')} plazas`;
      case 'training': return `Progresión ×${(0.76 + 0.12 * lvl).toFixed(2)}`;
      case 'academy': return `${3 + lvl} juveniles/temporada · calidad ${'★'.repeat(lvl)}`;
      case 'medical': return `Lesiones −${Math.round((0.1 * lvl - 0.1) * 100)}% · recuperación ×${(0.9 + 0.05 * lvl).toFixed(2)}`;
      case 'commercial': return `Tienda y bares +${(lvl - 1) * 10}%`;
    }
    return '';
  }
  function commercialBoost(state) { return (1 + 0.1 * ((state.user.facilities.commercial || 1) - 1)) * (hasX(state, 'store') ? 1.12 : 1) * (1 - (state.user.investorCut || 0)); }
  // ── proyectos concretos dentro de cada instalación (se construyen y dan efectos específicos)
  const EXTRAS = {
    screen: { fac: 'stadium', req: 1, label: 'Videomarcador gigante', icon: '📺', cost: 1.2, weeks: 3, desc: '+3% de demanda de entradas y la afición lo celebra (+2).' },
    vip: { fac: 'stadium', req: 2, label: 'Palcos VIP', icon: '🥂', cost: 2.5, weeks: 5, desc: '+8% de recaudación en taquilla.' },
    hybrid: { fac: 'stadium', req: 2, label: 'Césped híbrido', icon: '🌱', cost: 1.6, weeks: 3, desc: 'Lesiones en partido −12% y mejor juego en casa.' },
    roof: { fac: 'stadium', req: 4, label: 'Cubierta del estadio', icon: '⛱️', cost: 6, weeks: 10, desc: '+5% de demanda de entradas todo el año.' },
    gym: { fac: 'training', req: 1, label: 'Gimnasio de alto rendimiento', icon: '🏋️', cost: 1.4, weeks: 3, desc: 'Progresión de los jugadores +8%.' },
    video: { fac: 'training', req: 2, label: 'Sala de análisis de vídeo', icon: '🎥', cost: 1.2, weeks: 3, desc: 'Las sesiones tácticas preparan mejor los partidos (+25%).' },
    science: { fac: 'training', req: 3, label: 'Departamento de ciencia del deporte', icon: '🧪', cost: 2.4, weeks: 5, desc: 'Lesiones en entrenamiento y partido −10% y +5% de progresión.' },
    pitches: { fac: 'training', req: 2, label: 'Campos de entrenamiento extra', icon: '🏟️', cost: 1.8, weeks: 4, desc: 'Recuperación física +10% en todas las sesiones.' },
    cryo: { fac: 'medical', req: 2, label: 'Cámara de crioterapia', icon: '🧊', cost: 1.3, weeks: 3, desc: 'Las lesiones largas duran una semana menos.' },
    nutri: { fac: 'medical', req: 1, label: 'Nutricionista y cocina propia', icon: '🥗', cost: 0.8, weeks: 2, desc: 'Recuperación física +6% y +1 de moral semanal al grupo.' },
    residence: { fac: 'academy', req: 2, label: 'Residencia de la cantera', icon: '🏠', cost: 1.5, weeks: 4, desc: 'Los juveniles progresan un 20% más rápido.' },
    yscouts: { fac: 'academy', req: 1, label: 'Ojeadores juveniles', icon: '🔭', cost: 0.9, weeks: 2, desc: 'Cada generación llega con +2 de potencial.' },
    store: { fac: 'commercial', req: 2, label: 'Megatienda oficial', icon: '🛍️', cost: 1.6, weeks: 4, desc: 'Ventas de camisetas y merchandising +12%.' },
    museum: { fac: 'commercial', req: 3, label: 'Museo y tour del estadio', icon: '🏛️', cost: 2.2, weeks: 5, desc: 'Ingreso semanal extra por visitas (más si ganas títulos).' },
    esports: { fac: 'commercial', req: 1, label: 'Equipo de eSports', icon: '🎮', cost: 0.7, weeks: 2, desc: '+0,3% de seguidores cada semana e ingreso digital.' },
  };
  const hasX = (state, id) => !!state.user.extras?.[id];
  function extraCost(state, id) { return roundMoney(revBase(state) * EXTRAS[id].cost * 3); }
  function buildExtra(state, id) {
    const x = EXTRAS[id], u = state.user;
    if (!x) return { status: 'error', msg: 'Proyecto desconocido.' };
    if (hasX(state, id)) return { status: 'error', msg: 'Ya está construido.' };
    if ((u.extraWork || []).some(w => w.id === id)) return { status: 'error', msg: 'Ya está en obras.' };
    if (u.facilities[x.fac] < x.req) return { status: 'error', msg: `Necesitas ${FACILITIES[x.fac].label} de nivel ${x.req}.` };
    const cost = extraCost(state, id);
    if (u.budget < cost) return { status: 'error', msg: `Necesitas ${money(cost)}.` };
    u.budget -= cost; addExpense(state, 'Obras e instalaciones', cost);
    (u.extraWork ||= []).push({ id, weeks: x.weeks, total: x.weeks });
    news(state, 'finance', `🏗️ Proyecto en marcha: ${x.label}`, `${x.desc}<br>Coste: ${money(cost)} · listo en ${x.weeks} semanas (hacia el ${fmtDate(state, state.week + x.weeks, 0)}).`);
    return { status: 'accepted', msg: `${x.label}: obras iniciadas (${x.weeks} semanas).` };
  }
  function extrasWeek(state) {
    const u = state.user;
    for (const w of u.extraWork || []) {
      w.weeks--;
      if (w.weeks <= 0) {
        (u.extras ||= {})[w.id] = { s: state.season, w: state.week };
        if (w.id === 'screen') u.fans = clamp(u.fans + 2, 5, 100);
        news(state, 'finance', `✅ Inaugurado: ${EXTRAS[w.id].label}`, `${EXTRAS[w.id].icon} ${EXTRAS[w.id].desc}`);
      }
    }
    u.extraWork = (u.extraWork || []).filter(w => w.weeks > 0);
    if (hasX(state, 'nutri')) state.teams[state.userTeamId].squad.forEach(p => { p.mor = clamp(p.mor + 1, 10, 100); });
    if (hasX(state, 'esports')) u.followers = Math.round((u.followers || 0) * 1.003);
  }

  // ═════════════════════ Cuerpo técnico ═════════════════════
  const STAFF_ROLES = {
    assistant: { label: 'Segundo entrenador', icon: '🧑‍💼', eff: s => `Preparación táctica +${s * 6}% · dirige si te expulsan · mejores sugerencias` },
    fitness: { label: 'Preparador físico', icon: '🏃', eff: s => `Recuperación física +${s * 3}%` },
    attack: { label: 'Entrenador de ataque', icon: '⚔️', eff: s => `Progresión de medios y delanteros +${s * 5}%` },
    defense: { label: 'Entrenador de defensa', icon: '🛡️', eff: s => `Progresión de defensas +${s * 5}%` },
    gk: { label: 'Entrenador de porteros', icon: '🧤', eff: s => `Progresión de porteros +${s * 8}%` },
    doctor: { label: 'Médico jefe', icon: '🩺', eff: s => `Lesiones −${s * 5}% de duración` },
    analyst: { label: 'Analista de rendimiento', icon: '📊', eff: s => `Compenetración +${s * 0.5}/sem y previas más precisas` },
    youth: { label: 'Director de cantera', icon: '🌱', eff: s => `Progresión juvenil +${s * 6}%` },
    scout: { label: 'Jefe de ojeadores', icon: '🔭', eff: s => `Potencial juvenil más preciso y más informes` },
  };
  const STAFF_FIRST = ['Carlos', 'Javier', 'Marcelo', 'Andrés', 'Luis', 'Ricardo', 'Hugo', 'Sergio', 'Pablo', 'Diego', 'Raúl', 'Fernando', 'Gustavo', 'Miguel', 'Óscar', 'Iván'];
  const STAFF_LAST = ['Romero', 'Aguirre', 'Benítez', 'Castro', 'Delgado', 'Escobar', 'Fuentes', 'Guzmán', 'Herrera', 'Ibarra', 'Lozano', 'Molina', 'Navarro', 'Ortiz', 'Peña', 'Quiroga', 'Ríos', 'Salas', 'Toro', 'Vera'];
  function staffWage(state, stars) { return roundMoney(state.user.revBase * 0.0045 * Math.pow(stars, 1.7)); }
  function makeStaff(state, role, stars, seed) {
    const r = makeRng(seed);
    return { role, name: `${r.pick(STAFF_FIRST)} ${r.pick(STAFF_LAST)}`, stars, age: r.int(32, 64), wage: staffWage(state, stars), until: state.season + r.int(1, 3), nat: state.teams[state.userTeamId].squad[0]?.nat };
  }
  function ensureStaff(state) {
    const u = state.user, rep = state.teams[state.userTeamId].rep || 3;
    u.staff ||= {};
    for (const k of Object.keys(STAFF_ROLES)) if (!(k in u.staff)) u.staff[k] = makeStaff(state, k, clamp(Math.round(rep / 2 + (k === 'assistant' ? 0.5 : 0)), 1, 4), `${state.seed}:staff0:${k}`);
  }
  const staffStars = (state, k) => state.user.staff?.[k]?.stars || 0;
  function staffCandidates(state, role) {
    const month = Math.floor(state.week / 4);
    const rep = state.teams[state.userTeamId].rep || 3;
    return [0, 1, 2].map(i => {
      const r = makeRng(`${state.seed}:cand:${role}:${state.season}:${month}:${i}`);
      const stars = clamp(Math.round(rep / 2 + r.normal(0.6, 1.1) + i * 0.4), 1, 5);
      const c = makeStaff(state, role, stars, `${state.seed}:cand:${role}:${state.season}:${month}:${i}:n`);
      c.cid = `${role}-${state.season}-${month}-${i}`;
      c.wantsRep = stars >= 5 ? 4 : stars >= 4 ? 3 : 0;
      return c;
    });
  }
  function hireStaff(state, role, cid) {
    const u = state.user;
    const c = staffCandidates(state, role).find(x => x.cid === cid);
    if (!c) return { status: 'error', msg: 'Ese candidato ya no está disponible.' };
    if ((state.teams[state.userTeamId].rep || 3) < c.wantsRep) return { status: 'error', msg: `${c.name} solo aceptaría un club de reputación ${c.wantsRep}★ o más.` };
    const old = u.staff?.[role];
    const comp = old ? roundMoney(old.wage * 8) : 0;
    const signing = roundMoney(c.wage * 4);
    if (u.budget < comp + signing) return { status: 'error', msg: `Necesitas ${money(comp + signing)} (prima de fichaje${comp ? ' e indemnización al actual' : ''}).` };
    u.budget -= comp + signing; addExpense(state, 'Cuerpo técnico y empleados', comp + signing);
    (u.staff ||= {})[role] = { ...c, until: state.season + 2 };
    news(state, 'club', `👔 Nuevo ${STAFF_ROLES[role].label.toLowerCase()}: ${c.name}`, `${c.name} (${'★'.repeat(c.stars)}) se incorpora al cuerpo técnico. ${STAFF_ROLES[role].eff(c.stars)}. Salario ${money(c.wage)}/sem.${old ? ` ${old.name} se marcha con una indemnización de ${money(comp)}.` : ''}`);
    return { status: 'accepted', msg: `${c.name} contratado.` };
  }
  function fireStaff(state, role) {
    const u = state.user, old = u.staff?.[role];
    if (!old) return { status: 'error', msg: 'Ese puesto está vacío.' };
    const comp = roundMoney(old.wage * 8);
    u.budget -= comp; addExpense(state, 'Cuerpo técnico y empleados', comp);
    u.staff[role] = null;
    return { status: 'accepted', msg: `${old.name} despedido (indemnización ${money(comp)}).` };
  }
  function staffWages(state) { return Object.values(state.user.staff || {}).filter(Boolean).reduce((a, s) => a + s.wage, 0); }

  // ═════════════════════ Banca, deudas y palancas financieras ═════════════════════
  const BANKS = ['Banco Andino', 'Crédito Continental', 'Fondo Atlas Capital', 'Banca del Pacífico'];
  /** Calificación crediticia del club (AAA … C) según caja, deudas, ingresos y estabilidad. */
  function creditRating(state) {
    const u = state.user;
    const debt = (u.loans || []).reduce((a, l) => a + l.left, 0) + (u.owed || 0) + (u.installments || []).reduce((a, i) => a + i.amount, 0);
    const rev = u.revBase * 40;
    const ratio = debt / Math.max(1, rev);
    let score = 70 - ratio * 60 + Math.min(20, u.budget / Math.max(1, u.revBase) * 1.5) + (u.boardConf - 50) * 0.2 - (u.owed ? 25 : 0) - (u.budget < 0 ? 15 : 0);
    score = clamp(Math.round(score), 0, 100);
    const grade = score >= 85 ? 'AAA' : score >= 72 ? 'AA' : score >= 60 ? 'A' : score >= 48 ? 'BBB' : score >= 36 ? 'BB' : score >= 24 ? 'B' : 'C';
    return { score, grade, debt, ratio };
  }
  /** Ofertas de préstamo disponibles (importe × plazo), con interés según la calificación. */
  function loanOffers(state) {
    const u = state.user, cr = creditRating(state);
    if (cr.grade === 'C') return [];
    const base = 0.045 + (100 - cr.score) / 100 * 0.14; // interés anual
    const sizes = [12, 25, 45].map(k => roundMoney(u.revBase * k * (cr.score >= 60 ? 1 : cr.score >= 40 ? 0.7 : 0.45)));
    const out = [];
    sizes.forEach((amount, i) => [20, 40, 80].forEach((weeks, j) => {
      const rate = +(base + i * 0.006 + j * 0.008).toFixed(3);
      const total = roundMoney(amount * (1 + rate * weeks / 40));
      out.push({ bank: BANKS[(i + j) % BANKS.length], amount, weeks, rate, total, weekly: roundMoney(total / weeks) });
    }));
    return out;
  }
  function takeLoan(state, amount, weeks) {
    const u = state.user;
    const o = loanOffers(state).find(x => x.amount === amount && x.weeks === weeks);
    if (!o) return { status: 'error', msg: 'Ningún banco te ofrece eso ahora mismo.' };
    if ((u.loans || []).length >= 3) return { status: 'error', msg: 'Ya tienes 3 préstamos: ningún banco te da más.' };
    u.loans ||= [];
    u.loans.push({ id: `L${state.season}-${state.week}-${u.loans.length}`, bank: o.bank, amount: o.amount, rate: o.rate, weeks: o.weeks, leftWeeks: o.weeks, weekly: o.weekly, left: o.total, s: state.season, w: state.week });
    u.budget += o.amount; addIncome(state, 'Préstamos bancarios', o.amount);
    news(state, 'finance', `🏦 Préstamo concedido: ${money(o.amount)}`, `${o.bank} nos presta <b>${money(o.amount)}</b> al ${(o.rate * 100).toFixed(1)}% anual. Devolveremos ${money(o.total)} en ${o.weeks} cuotas semanales de ${money(o.weekly)} (hasta el ${fmtDate(state, state.week + o.weeks, 0, true)}).`);
    return { status: 'accepted', msg: `Préstamo de ${money(o.amount)} recibido.` };
  }
  function repayLoan(state, id) {
    const u = state.user, l = (u.loans || []).find(x => x.id === id);
    if (!l) return { status: 'error', msg: 'Préstamo no encontrado.' };
    const fee = roundMoney(l.left * 0.02), pay = roundMoney(l.left * (1 - 0.25 * l.rate * l.leftWeeks / 40)) + fee; // ahorras parte de los intereses
    if (u.budget < pay) return { status: 'error', msg: `Necesitas ${money(pay)} para cancelarlo.` };
    u.budget -= pay; addExpense(state, 'Devolución de préstamos', pay);
    u.loans = u.loans.filter(x => x !== l);
    news(state, 'finance', `🏦 Préstamo cancelado`, `Pagamos ${money(pay)} (comisión de ${money(fee)} incluida) y quedamos libres de la deuda con ${l.bank}.`);
    return { status: 'accepted', msg: `Préstamo de ${l.bank} cancelado.` };
  }
  /** Cada semana: cuotas de préstamos y, si no hay caja, deudas con plantilla y empleados. */
  function debtWeek(state, expense, wages) {
    const u = state.user;
    for (const l of u.loans || []) {
      const pay = Math.min(l.left, l.weekly);
      expense['Cuotas de préstamos'] = (expense['Cuotas de préstamos'] || 0) + pay;
      l.left -= pay; l.leftWeeks--;
    }
    const done = (u.loans || []).filter(l => l.left <= 0 || l.leftWeeks <= 0);
    for (const l of done) news(state, 'finance', `✅ Préstamo devuelto`, `Terminamos de pagar el préstamo de ${l.bank}.`);
    u.loans = (u.loans || []).filter(l => !done.includes(l));
  }
  /** Tras cerrar las cuentas de la semana: si la caja queda en negativo, no se pagan salarios completos. */
  function wagesCheck(state, wages) {
    const u = state.user, me = state.teams[state.userTeamId];
    if (u.budget < 0) {
      const unpaid = Math.min(wages, -u.budget);
      u.owed = (u.owed || 0) + unpaid; u.budget += unpaid;
      u.owedWeeks = (u.owedWeeks || 0) + 1;
      me.squad.forEach(p => { p.mor = clamp(p.mor - 4 - u.owedWeeks, 10, 100); });
      u.boardConf = clamp(u.boardConf - 2, 0, 100);
      if (u.owedWeeks === 1) news(state, 'finance', '⚠️ No hay dinero para pagar los salarios', `La caja está vacía: este mes se deben <b>${money(unpaid)}</b> a jugadores y empleados. La moral del vestuario cae. Consigue liquidez (préstamo, ventas, socio inversor) cuanto antes.`, { actions: [{ label: '💵 Finanzas', act: 'nav', id: 'finances' }] });
      if (u.owedWeeks === 3) news(state, 'finance', '😡 La plantilla amenaza con una huelga', `Llevamos ${u.owedWeeks} semanas sin pagar (${money(u.owed)} adeudados). El sindicato de futbolistas avisa: si no se paga, los jugadores no entrenarán.`);
      if (u.owedWeeks >= 4) { me.squad.forEach(p => { p.fit = Math.max(50, p.fit - 4); }); u.plan = (u.plan || []).map(() => 'rest'); }
      if (u.owedWeeks === 6) { u.transferBan = state.season; news(state, 'board', '⛔ Sanción: prohibición de fichar', `La federación sanciona al club por impagos (${money(u.owed)}): no podrá inscribir fichajes hasta que pague y durante el resto de la temporada.`); }
    } else if (u.owed > 0) {
      const pay = Math.min(u.owed, u.budget);
      u.owed -= pay; u.budget -= pay; addExpense(state, 'Pago de deudas salariales', pay);
      if (u.owed <= 0) { u.owed = 0; u.owedWeeks = 0; news(state, 'finance', '✅ Deudas salariales saldadas', 'El club paga todo lo que debía a plantilla y empleados. El vestuario respira.'); me.squad.forEach(p => { p.mor = clamp(p.mor + 6, 10, 100); }); }
    }
  }
  // ── palancas: dinero rápido a cambio de algo
  const LEVERS = {
    investor: { label: 'Socio inversor (cesión de derechos comerciales)', icon: '🤝', desc: 'Un fondo compra el 15% de los ingresos comerciales futuros: mucho dinero ahora, menos patrocinio para siempre.' },
    tv: { label: 'Adelanto de derechos de TV', icon: '📺', desc: 'La televisión adelanta lo que pagará la próxima temporada, con un descuento del 15%.' },
    capital: { label: 'Ampliación de capital con los socios', icon: '🎫', desc: 'Pides a los socios una aportación extraordinaria. A la afición no le gusta.' },
    fed: { label: 'Préstamo de la federación', icon: '🏛️', desc: 'Préstamo pequeño sin intereses, a devolver en 30 semanas. Solo una vez por temporada.' },
  };
  function leverQuote(state, k) {
    const u = state.user;
    switch (k) {
      case 'investor': return { amount: roundMoney(u.revBase * 30 * (0.8 + state.teams[state.userTeamId].rep * 0.1)), cost: '−15% de patrocinio y tienda para siempre', ok: !u.investorCut };
      case 'tv': return { amount: roundMoney(u.revBase * 0.26 * 40 * 0.85), cost: 'La próxima temporada no cobras TV', ok: !u.tvAdvance };
      case 'capital': return { amount: roundMoney(memberCount(state) * 60), cost: 'Afición −8 y algunos socios se dan de baja', ok: u.capitalCall !== state.season };
      case 'fed': return { amount: roundMoney(u.revBase * 6), cost: 'Devolver en 30 semanas, 0% interés', ok: u.fedLoan !== state.season };
    }
    return null;
  }
  function useLever(state, k) {
    const u = state.user, q = leverQuote(state, k);
    if (!q || !q.ok) return { status: 'error', msg: 'No disponible ahora.' };
    u.budget += q.amount; addIncome(state, LEVERS[k].label.split(' (')[0], q.amount);
    if (k === 'investor') u.investorCut = 0.15;
    if (k === 'tv') u.tvAdvance = state.season + 1;
    if (k === 'capital') { u.capitalCall = state.season; u.fans = clamp(u.fans - 8, 5, 100); if (u.members?.tiers) for (const t of Object.values(u.members.tiers)) t.count = Math.round(t.count * 0.95); }
    if (k === 'fed') { u.fedLoan = state.season; (u.loans ||= []).push({ id: `FED${state.season}`, bank: 'Federación', amount: q.amount, rate: 0, weeks: 30, leftWeeks: 30, weekly: roundMoney(q.amount / 30), left: q.amount, s: state.season, w: state.week }); }
    news(state, 'finance', `${LEVERS[k].icon} ${LEVERS[k].label}`, `Entran <b>${money(q.amount)}</b> en caja. A cambio: ${q.cost}.`);
    return { status: 'accepted', msg: `+${money(q.amount)}` };
  }

  // ── valor del club (plantilla + estadio + marca + instalaciones)
  function clubValue(state) {
    const u = state.user, t = state.teams[state.userTeamId];
    const squad = t.squad.reduce((a, p) => a + p.value, 0);
    const stadium = roundMoney(capacity(state) * 350 * (1 + 0.15 * Object.keys(u.extras || {}).filter(k => EXTRAS[k]?.fac === 'stadium').length));
    const brand = roundMoney(u.revBase * 40 * (0.6 + (t.rep || 3) * 0.15) * (0.7 + u.fans / 200) * (1 + Math.log10(Math.max(1e4, u.followers || 1e4)) / 20));
    const facilities = roundMoney(Object.keys(FACILITIES).reduce((a, k) => a + revBase(state) * FAC_COST[k] * Math.pow(u.facilities[k], 1.4) * 0.8, 0) + Object.keys(u.extras || {}).reduce((a, k) => a + extraCost(state, k) * 0.7, 0));
    const cash = Math.max(0, u.budget);
    const debt = (u.installments || []).reduce((a, i) => a + i.amount, 0) + (u.loans || []).reduce((a, l) => a + l.left, 0) + (u.owed || 0);
    return { squad, stadium, brand, facilities, cash, debt, total: squad + stadium + brand + facilities + cash - debt };
  }

  /** Paga un extra para terminar antes una obra (reduce a la mitad lo que queda; una vez por obra). */
  function rushUpgrade(state, type) {
    const up = state.user.upgrades.find(x => x.type === type);
    if (!up) return { status: 'error', msg: 'No hay obras en esa instalación.' };
    if (up.rushed) return { status: 'error', msg: 'Ya se aceleraron estas obras.' };
    if (up.weeks <= 1) return { status: 'error', msg: 'Las obras terminan esta semana.' };
    const cost = rushCost(state, type);
    if (state.user.budget < cost) return { status: 'error', msg: `Necesitas ${money(cost)}.` };
    state.user.budget -= cost;
    addExpense(state, 'Obras e instalaciones', cost);
    up.weeks = Math.ceil(up.weeks / 2); up.rushed = true;
    return { status: 'accepted', msg: `Turnos extra en las obras: terminan en ${up.weeks} semana(s).` };
  }
  function rushCost(state, type) {
    const up = state.user.upgrades.find(x => x.type === type);
    if (!up) return 0;
    return roundMoney((up.cost || revBase(state) * FAC_COST[type]) * 0.08 * up.weeks);
  }
  /** Base de ingresos del club (≈ masa salarial "sana" semanal). Todo lo económico escala con ella. */
  function revBase(state) { return state.user.revBase; }
  function facilityCost(state, type) {
    const lvl = state.user.facilities[type];
    if (lvl >= 5) return null;
    return { cost: roundMoney(revBase(state) * FAC_COST[type] * Math.pow(lvl, 1.2)), weeks: 4 + lvl * 2, upkeep: roundMoney(revBase(state) * FAC_UPKEEP[type]) };
  }
  function facilityUpkeep(state) {
    const f = state.user.facilities;
    return roundMoney(Object.keys(FAC_UPKEEP).reduce((s, k) => s + revBase(state) * FAC_UPKEEP[k] * f[k], 0));
  }
  function upgradeFacility(state, type) {
    const c = facilityCost(state, type);
    if (!c) return { status: 'error', msg: 'Ya está al nivel máximo.' };
    if (state.user.upgrades.some(u => u.type === type)) return { status: 'error', msg: 'Ya hay una obra en marcha en esa instalación.' };
    if (state.user.budget < c.cost) return { status: 'error', msg: `Necesitas ${money(c.cost)}.` };
    state.user.budget -= c.cost;
    state.user.upgrades.push({ type, weeks: c.weeks, total: c.weeks, cost: c.cost });
    addExpense(state, 'Obras e instalaciones', c.cost);
    news(state, 'finance', `Obras: ${FACILITIES[type].label}`, `Comienzan las obras de mejora (${money(c.cost)}). Estarán listas en ${c.weeks} semanas.`);
    return { status: 'accepted', msg: `Obras iniciadas: ${FACILITIES[type].label} (${c.weeks} semanas).` };
  }
  function capacity(state) {
    const t = state.teams[state.userTeamId];
    return Math.round(t.stadium.capacity * Math.pow(1.12, state.user.facilities.stadium - 1));
  }
  function ticketBase(state) {
    const t = state.teams[state.userTeamId];
    return Math.max(5, Math.round(revBase(state) * 0.65 / (t.stadium.capacity * 0.9)));
  }

  // ─── Estadio por sectores y precios por partido ───
  const SECTORS = {
    general: { label: 'General', share: 0.62, ref: 0.75, occ: 0.92 },
    tribuna: { label: 'Tribuna', share: 0.33, ref: 1.6, occ: 0.85 },
    palco: { label: 'Palco VIP', share: 0.05, ref: 6, occ: 0.7 },
  };
  const COMP_LABEL = { league: 'Liga', cup: 'Copa nacional', continental: 'Internacional' };
  function refPrice(state, sector) { return Math.max(3, Math.round(ticketBase(state) * SECTORS[sector].ref)); }
  /** Importancia del partido según el rival y la competición (para precio dinámico y demanda). */
  function matchDemand(state, comp, rivalId) {
    return demandParts(state, comp, rivalId).total;
  }
  /** Asistencia e ingresos de un partido en casa. comp: league | cup | continental */
  function matchdayEstimate(state, comp = 'league', rivalId = null) {
    const u = state.user;
    const t = state.teams[state.userTeamId];
    const cap = capacity(state);
    const demand = matchDemand(state, comp, rivalId);
    const fansF = 0.75 + u.fans / 200 + (u.hype || 0);
    const seats = memberSeats(state);
    let att = 0, revenue = 0, ratioSum = 0;
    const sectors = Object.entries(SECTORS).map(([k, sec]) => {
      const secCap = Math.round(cap * sec.share);
      const reserved = Math.min(secCap, Math.round((seats[k] || 0) * 0.9));
      const dyn = u.dynamic ? 0.9 + (demand - 1) * 0.6 : 1;
      const price = Math.round(u.prices[k] * (u.priceMult[comp] ?? 1) * dyn);
      const ratio = price / refPrice(state, k);
      const occ = clamp(sec.occ * demand * fansF * (0.75 + t.rep * 0.06) - (ratio - 1) * 0.55, 0.08, 1);
      const sold = Math.round((secCap - reserved) * occ);
      att += sold + reserved; revenue += sold * price; ratioSum += ratio * sec.share;
      return { key: k, label: sec.label, cap: secCap, reserved, sold, price, occ: (sold + reserved) / secCap };
    });
    return { att, cap, occ: att / cap, revenue: roundMoney(revenue), sectors, avgPrice: Math.round(revenue / Math.max(1, att - Object.values(seats).reduce((a, b) => a + b, 0) * 0.9)), priceRatio: ratioSum, demand };
  }
  function setPrice(state, sector, v) { state.user.prices[sector] = Math.max(1, Math.round(v)); }
  function setPriceMult(state, comp, v) { state.user.priceMult[comp] = clamp(Math.round(v * 20) / 20, 0.5, 2.5); }
  function setTicket(state, v) { for (const k of Object.keys(SECTORS)) state.user.prices[k] = Math.round(refPrice(state, k) * v); }

  // ─── Socios ───
  const TIERS = {
    basic: { label: 'Socio Básico', ref: 0.55, share: 0.09, seat: null, perks: 'Descuento en entradas y tienda, voto en asambleas.' },
    silver: { label: 'Socio Plata', ref: 2.2, share: 0.045, seat: 'general', perks: 'Abono de temporada en General.' },
    gold: { label: 'Socio Oro', ref: 4.2, share: 0.018, seat: 'tribuna', perks: 'Abono en Tribuna y prioridad en finales.' },
    vip: { label: 'Socio Platino', ref: 15, share: 0.0025, seat: 'palco', perks: 'Palco VIP, catering y acceso a eventos del club.' },
  };
  function tierRef(state, k) { return Math.max(2, Math.round(ticketBase(state) * TIERS[k].ref)); }
  function memberTarget(state, k) {
    const u = state.user, t = state.teams[state.userTeamId];
    const pool = t.stadium.capacity * (0.6 + t.rep * 0.25) * (0.5 + u.fans / 100);
    const ratio = u.members.tiers[k].price / tierRef(state, k);
    const n = pool * TIERS[k].share * clamp(1.7 - 0.7 * ratio, 0.05, 1.8);
    const seat = TIERS[k].seat;
    return Math.round(seat ? Math.min(n, capacity(state) * SECTORS[seat].share * 0.85) : n);
  }
  function updateMembers(state) {
    const u = state.user;
    for (const k of Object.keys(TIERS)) {
      const tr = u.members.tiers[k];
      tr.count = Math.max(0, Math.round(tr.count + (memberTarget(state, k) - tr.count) * 0.12));
    }
  }
  const annualShare = state => clamp(0.2 + state.user.members.discount * 2.2, 0, 0.85);
  function membersMonthly(state) {
    const u = state.user;
    return roundMoney(Object.values(u.members.tiers).reduce((a, tr) => a + tr.price * tr.count * (1 - annualShare(state)), 0));
  }
  function membersAnnual(state) {
    const u = state.user;
    return roundMoney(Object.values(u.members.tiers).reduce((a, tr) => a + tr.price * 12 * (1 - u.members.discount) * tr.count * annualShare(state), 0));
  }
  function memberCount(state) { return Object.values(state.user.members?.tiers || {}).reduce((a, t) => a + t.count, 0); }
  function memberSeats(state) {
    const out = {};
    for (const [k, def] of Object.entries(TIERS)) if (def.seat) out[def.seat] = (out[def.seat] || 0) + (state.user.members?.tiers[k]?.count || 0);
    return out;
  }
  function setMemberPrice(state, k, v) { state.user.members.tiers[k].price = Math.max(1, Math.round(v)); }
  function setMemberDiscount(state, v) { state.user.members.discount = clamp(Math.round(v * 100) / 100, 0, 0.4); }

  // ─── Patrocinio por espacios ───
  const SLOTS = {
    main: { label: 'Camiseta (principal)', share: 0.12, icon: '👕' },
    kit: { label: 'Marca deportiva', share: 0.07, icon: '👟' },
    sleeve: { label: 'Manga', share: 0.03, icon: '💪' },
    stadium: { label: 'Nombre del estadio', share: 0.04, icon: '🏟️' },
    secondary: { label: 'Patrocinadores secundarios', share: 0.025, icon: '📢' },
    training: { label: 'Ropa de entrenamiento', share: 0.018, icon: '🎽' },
    partner: { label: 'Socio oficial (bebida / coche)', share: 0.02, icon: '🤝' },
    digital: { label: 'Patrocinador digital (redes)', share: 0.012, icon: '📱' },
  };
  const BRANDS = {
    main: ['Nova Bank', 'Andes Airlines', 'Pulse Telecom', 'Kairo Motors', 'Altis Tech', 'Orbit Bet', 'Brava Cerveza', 'Vértice Energía', 'Ríos Seguros', 'Monte Verde'],
    kit: ['Strada', 'Vento Sport', 'Kinetik', 'Apex Wear', 'Rumbo'],
    sleeve: ['Lumo App', 'FreshMart', 'Cielo Viajes', 'Ondas FM', 'Pixel Pay'],
    stadium: ['Nova Bank', 'Pulse Telecom', 'Altis Tech', 'Kairo Motors', 'Vértice Energía'],
    secondary: ['Agua Pura', 'Pizza Rápida', 'Gym Total', 'AutoMax', 'Casa Fértil'],
    training: ['Kinetik Training', 'FlexPro', 'Sudor Wear', 'Atlas Fit', 'Movi'],
    partner: ['Cola Andina', 'Kairo Motors', 'Bebida Rayo', 'Volta Autos', 'Café Montaña'],
    digital: ['Streamy', 'ClipGo', 'Fútbol+ App', 'Pixel Pay', 'Notix'],
  };
  function sponsorAppeal(state) {
    const u = state.user, t = state.teams[state.userTeamId];
    return (0.8 + u.fans / 250) * (0.85 + t.rep * 0.06) * (inContinental(state) ? 1.15 : 1) * (1 + (state.history.slice(-1)[0]?.pos === 1 ? 0.1 : 0));
  }
  function makeSponsorOffers(state, slot) {
    const slots = slot ? [slot] : Object.keys(SLOTS);
    const out = {};
    for (const k of slots) {
      const rng = makeRng(`${state.seed}:sp:${state.season}:${k}:${state.week}`);
      const base = (state.user.revBase || 0) * SLOTS[k].share * sponsorAppeal(state) * (k === 'digital' ? Math.max(0.5, Math.pow((state.user.followers || 1e5) / 1e6, 0.35)) : 1);
      const names = [...BRANDS[k]].sort(() => rng() - 0.5);
      out[k] = [
        { name: names[0], type: 'Fijo', years: 3, weekly: roundMoney(base * 1.05), win: 0, title: 0, objective: 0, continental: 0, desc: 'Contrato largo con ingreso fijo alto.' },
        { name: names[1], type: 'Por resultados', years: 1, weekly: roundMoney(base * 0.65), win: roundMoney(base * 0.9), title: roundMoney(base * 30), objective: roundMoney(base * 10), continental: roundMoney(base * 0.25), desc: 'Menos fijo y mucho bonus por victorias, títulos y torneos internacionales.' },
        { name: names[2], type: 'Equilibrado', years: 2, weekly: roundMoney(base * 0.88), win: roundMoney(base * 0.35), title: roundMoney(base * 12), objective: roundMoney(base * 4), continental: roundMoney(base * 0.1), desc: 'Un poco de todo, a dos temporadas.' },
      ];
      // patrocinador local (menos dinero, la afición lo agradece) y casa de apuestas (mucho dinero, a la afición no le gusta)
      if (k === 'main' || k === 'sleeve') out[k].push({ name: rng.pick(['Panadería del Barrio', 'Cooperativa Local', 'Radio Comunitaria', 'Mercado Central']), type: 'Local', years: 2, weekly: roundMoney(base * 0.7), win: roundMoney(base * 0.15), title: 0, objective: roundMoney(base * 3), continental: 0, fansEffect: 3, desc: 'Empresa de la ciudad: paga menos, pero la afición lo valora mucho (+afición).' });
      if (k === 'main' || k === 'secondary') out[k].push({ name: rng.pick(['BetMax', 'ApuestaYa', 'Casino Royal']), type: 'Apuestas', years: 2, weekly: roundMoney(base * 1.35), win: 0, title: 0, objective: 0, continental: 0, fansEffect: -5, desc: 'Casa de apuestas: el contrato más alto, pero parte de la afición lo rechaza (−afición).' });
      // cada patrocinador puede pedir un objetivo deportivo con bonus extra
      const lgN = state.leagues[state.userLeagueId]?.teamIds.length || 16;
      const goals = [{ kind: 'league', target: Math.max(1, Math.round((state.user.objective?.target || 6) * 0.8)), label: p => `terminar ${p}º o mejor en liga` },
        { kind: 'wins', target: Math.round(lgN * 0.9), label: p => `ganar ${p} partidos en la temporada` }, { kind: 'goalsFor', target: Math.round(lgN * 1.6), label: p => `marcar ${p} goles en la temporada` }];
      out[k].forEach(o => { if (o.type !== 'Fijo' && rng.chance(0.7)) { const g = rng.pick(goals); o.goal = { kind: g.kind, target: g.target, text: g.label(g.target), bonus: roundMoney(base * rng.int(6, 14)) }; } });
      if (k === 'kit') out[k].forEach((o, i) => { o.merch = [0.15, 0.4, 0.25, 0.1, 0.2][i] ?? 0.15; o.desc += ` Aumenta la venta de camisetas un ${Math.round(o.merch * 100)}%.`; });
      if (k === 'stadium') out[k].forEach(o => { o.weekly = roundMoney(o.weekly * 1.2); o.desc += ' El estadio pasará a llamarse con la marca (a la afición no le gusta).'; });
    }
    return out;
  }
  /** Pedir mejores condiciones a un patrocinador (una vez por oferta): +5/10/20 % del fijo. */
  function negotiateSponsor(state, slot, idx, pct) {
    const u = state.user;
    const o = u.sponsorOffers?.[slot]?.[idx];
    if (!o) return { status: 'error', msg: 'Esa oferta ya no existe.' };
    if (o.negotiated) return { status: 'error', msg: `${o.name} ya respondió a tu contrapropuesta.` };
    o.negotiated = true;
    const rng = makeRng(`${state.seed}:spn:${state.season}:${slot}:${idx}:${state.week}`);
    const appeal = sponsorAppeal(state);
    const pAccept = clamp(0.95 - pct * 2.6 + (appeal - 1) * 0.8, 0.05, 0.95);
    const pWithdraw = clamp(pct * 1.6 - (appeal - 1), 0, 0.6);
    if (rng() < pAccept) { o.weekly = roundMoney(o.weekly * (1 + pct)); o.desc += ` (Mejorado un ${Math.round(pct * 100)}% tras negociar.)`; return { status: 'accepted', msg: `${o.name} acepta: ahora paga ${money(o.weekly)}/sem.` }; }
    if (rng() < pWithdraw) { u.sponsorOffers[slot].splice(idx, 1); return { status: 'withdrawn', msg: `${o.name} se ofende y retira su oferta.` }; }
    return { status: 'rejected', msg: `${o.name} mantiene su oferta original.` };
  }
  /** Progreso del objetivo de un patrocinador. */
  function sponsorGoalProgress(state, sp) {
    if (!sp?.goal) return null;
    const table = computeTable(state, state.userLeagueId), row = table.find(r => r.id === state.userTeamId);
    const at = state.user.allTime?.comp || {};
    const seasonRec = (state.user.seasonRec || {})[state.season] || { w: 0, gf: 0 };
    const v = sp.goal.kind === 'league' ? table.indexOf(row) + 1 : sp.goal.kind === 'wins' ? seasonRec.w : seasonRec.gf;
    const ok = sp.goal.kind === 'league' ? v <= sp.goal.target : v >= sp.goal.target;
    return { value: v, ok, text: sp.goal.kind === 'league' ? `Ahora ${v}º (objetivo ${sp.goal.target}º)` : `${v}/${sp.goal.target}` };
  }
  function chooseSponsor(state, slot, idx) {
    const u = state.user;
    const o = u.sponsorOffers?.[slot]?.[idx];
    if (!o || u.sponsors[slot]) return { status: 'error', msg: 'Ese espacio ya tiene patrocinador.' };
    u.sponsors[slot] = { ...o, until: state.season + o.years - 1, since: state.season, sat: 70 };
    if (o.fansEffect) u.fans = clamp(u.fans + o.fansEffect, 5, 100);
    delete u.sponsorOffers[slot];
    if (slot === 'stadium') {
      const t = state.teams[state.userTeamId];
      u.stadiumOriginal ??= t.stadium.name;
      t.stadium.name = `${o.name} Arena`;
      u.fans = clamp(u.fans - 4, 5, 100);
    }
    news(state, 'finance', `Nuevo patrocinador: ${o.name}`, `${SLOTS[slot].label}: contrato ${o.type.toLowerCase()} hasta ${state.season + o.years - 1}/${String(state.season + o.years).slice(2)}. ${money(o.weekly)}/sem${o.win ? `, ${money(o.win)} por victoria` : ''}${o.title ? `, ${money(o.title)} por título` : ''}.`);
    return { status: 'accepted', msg: `${o.name} firmado.` };
  }
  /** Si a mitad de temporada quedan espacios vacíos, el club firma la oferta equilibrada. */
  function autoSponsors(state) {
    const u = state.user;
    for (const k of Object.keys(SLOTS)) if (!u.sponsors[k] && !u.sponsorOffers?.[k]) (u.sponsorOffers ||= {})[k] = makeSponsorOffers(state, k)[k];
    if (state.week < 2) return;
    for (const k of Object.keys(SLOTS)) if (!u.sponsors[k] && u.sponsorOffers?.[k]) chooseSponsor(state, k, 2);
  }
  /** Satisfacción de cada patrocinador: resultados, afición, redes y polémicas. */
  function sponsorWeek(state, reports) {
    const u = state.user;
    const res = reports.map(r => { const home = r.h === state.userTeamId; return Math.sign(home ? r.hg - r.ag : r.ag - r.hg); });
    const sm = socialMood(state);
    for (const [k, sp] of Object.entries(u.sponsors)) {
      if (!sp) continue;
      sp.sat ??= 70;
      const perf = sp.type === 'Por resultados' ? 2.4 : 1.4;
      sp.sat = clamp(sp.sat + res.reduce((a, r) => a + r * perf, 0) + (u.fans - 60) / 60 + sm * 1.5 + (u.boardConf < 30 ? -1 : 0) - (sp.sat - 65) * 0.03, 0, 100);
      if (sp.sat >= 88 && state.week % 10 === 5) {
        const b = roundMoney(sp.weekly * 2);
        u.budget += b; addIncome(state, 'Bonus de patrocinio', b);
        news(state, 'finance', `🤝 ${sp.name} está encantado`, `${sp.name} (${SLOTS[k].label.toLowerCase()}) paga un bonus de fidelidad de ${money(b)} por la imagen del club. Satisfacción: ${Math.round(sp.sat)}%.`);
      } else if (sp.sat < 18 && sp.type !== 'Local') {
        u.sponsors[k] = null;
        const comp = roundMoney(sp.weekly * 4);
        u.budget += comp; addIncome(state, 'Indemnizaciones de patrocinio', comp);
        if (k === 'stadium' && u.stadiumOriginal) state.teams[state.userTeamId].stadium.name = u.stadiumOriginal;
        news(state, 'finance', `💔 ${sp.name} rompe el contrato`, `${sp.name} rescinde el patrocinio de ${SLOTS[k].label.toLowerCase()} por la mala imagen del club (resultados, afición y redes). Paga ${money(comp)} de indemnización. El espacio queda libre: elige nuevo patrocinador en Finanzas.`,
          { actions: [{ label: '💵 Ir a Finanzas', act: 'nav', id: 'finances' }] });
      } else if (sp.sat < 32 && !sp._warned) {
        sp._warned = true;
        news(state, 'finance', `⚠️ ${sp.name} no está contento`, `El patrocinador de ${SLOTS[k].label.toLowerCase()} se queja de la imagen del club (satisfacción ${Math.round(sp.sat)}%). Si no mejora, podría romper el contrato.`);
      }
      if (sp.sat > 45) sp._warned = false;
    }
  }
  function sponsorBonus(state, kind) {
    const v = Object.values(state.user.sponsors).filter(Boolean).reduce((a, x) => a + (x[kind] || 0), 0);
    if (v) { state.user.budget += v; addIncome(state, 'Bonus de patrocinio', v); }
    return v;
  }
  function kitBoost(state) { return 1 + (state.user.sponsors.kit?.merch || 0); }
  function inContinental(state) {
    return Object.values(state.cups || {}).some(c => (c.type === 'continental' || c.type === 'world') && c.teams.includes(state.userTeamId));
  }
  /** Al empezar temporada: caducan contratos, nuevas ofertas, cuotas anuales de socios. */
  function seasonEconomy(state) {
    const u = state.user;
    for (const [k, sp] of Object.entries(u.sponsors)) {
      if (sp?.goal && !sp.goal.paidSeason) {
        // se evalúa la temporada que acaba (state.season ya avanzó: usamos el historial)
        const h = state.history.at(-1), rec = h?.rec || {};
        const v = sp.goal.kind === 'league' ? h?.pos : sp.goal.kind === 'wins' ? rec.w : rec.gf;
        const ok = v != null && (sp.goal.kind === 'league' ? v <= sp.goal.target : v >= sp.goal.target);
        if (ok) { u.budget += sp.goal.bonus; addIncome(state, 'Bonus de patrocinio', sp.goal.bonus); news(state, 'finance', `🎯 ${sp.name} paga su bonus`, `Objetivo del patrocinador cumplido (${sp.goal.text}): <b>+${money(sp.goal.bonus)}</b>.`); }
        else if (v != null) news(state, 'finance', `${sp.name}: objetivo no cumplido`, `No se consiguió ${sp.goal.text}. El patrocinador no paga el bonus.`);
      }
      if (sp && sp.until < state.season) {
        // renovación: el patrocinador ofrece seguir con mejores condiciones si la temporada fue buena
        const h = state.history.at(-1);
        if (h && (h.met || (h.trophies || []).length)) {
          const renewal = { ...sp, years: 2, weekly: roundMoney(sp.weekly * 1.12), type: sp.type, desc: `Renovación: ${sp.name} quiere seguir con un 12% más.`, renewal: true, negotiated: false };
          delete renewal.until; delete renewal.since;
          u.renewalOffers = { ...(u.renewalOffers || {}), [k]: renewal };
        }
        news(state, 'finance', `Termina el contrato con ${sp.name}`, `El espacio "${SLOTS[k].label}" queda libre. Revisa las nuevas ofertas en Finanzas.`);
        if (k === 'stadium' && u.stadiumOriginal) state.teams[state.userTeamId].stadium.name = u.stadiumOriginal;
        u.sponsors[k] = null;
      }
    }
    const free = Object.keys(SLOTS).filter(k => !u.sponsors[k]);
    u.sponsorOffers = free.length ? Object.fromEntries(free.map(k => [k, makeSponsorOffers(state, k)[k]])) : {};
    for (const [k, r] of Object.entries(u.renewalOffers || {})) if (u.sponsorOffers[k]) u.sponsorOffers[k].unshift(r);
    u.renewalOffers = {};
    for (const k of Object.keys(TIERS)) u.members.tiers[k].count = memberTarget(state, k);
    const annual = membersAnnual(state);
    if (annual) { u.budget += annual; addIncome(state, 'Socios (cuotas anuales)', annual); }
  }
  /** Pasa dinero del presupuesto de fichajes a la masa salarial semanal (o al revés). 1€/sem = 30€ de fichajes. */
  function shiftBudget(state, weekly) {
    const u = state.user;
    const cost = weekly * 30;
    if (weekly > 0 && u.budget < cost) return { status: 'error', msg: 'No hay suficiente presupuesto de fichajes.' };
    if (weekly < 0 && u.wageBudget + weekly < wagesTotal(state)) return { status: 'error', msg: 'La masa salarial no puede quedar por debajo de los salarios actuales.' };
    u.budget -= cost; u.wageBudget += weekly;
    return { status: 'accepted' };
  }
  function addIncome(state, k, v) { const e = state.user.finances.season.income; e[k] = (e[k] || 0) + v; }

  function addExpense(state, k, v) { const e = state.user.finances.season.expense; e[k] = (e[k] || 0) + v; }

  // ═════════════════════ Cantera ═════════════════════
  // ── cantera: progresión semanal, sub-19, enfoque, ojeo y pruebas
  const ACAD_FOCUS = { balanced: 'Equilibrado', attack: 'Talento ofensivo', defense: 'Solidez defensiva', physical: 'Físico y potencia' };
  const ACAD_SCOUT = { local: { label: 'Local', cost: 0.004, pot: 0, desc: 'Chicos de la ciudad: barato y con arraigo.' }, national: { label: 'Nacional', cost: 0.01, pot: 1.5, desc: 'Ojeadores por todo el país.' }, international: { label: 'Internacional', cost: 0.022, pot: 3, desc: 'Red mundial: más caro, más talento y más variedad.' } };
  const MAX_ACAD_FIRST = 2;
  function newYouth(state, k, scout) {
    const t = state.teams[state.userTeamId], u = state.user;
    const lvl = u.facilities?.academy || 2;
    const sc = ACAD_SCOUT[scout || u.acadScout || 'local'];
    const rng = makeRng(`${state.seed}:yth:${state.season}:${k}`);
    let lg = state.leagues[state.userLeagueId];
    if ((scout || u.acadScout) === 'international' && rng.chance(0.55)) lg = rng.pick(Object.values(state.leagues));
    const y = generateYouth({ ...t, reputation: t.rep + (lvl - 3) * 0.6 }, lg, `${state.seed}:acad:${state.season}:${k}`);
    y.id = `${t.id}-A${state.season}-${k}`;
    y.age = rng.int(15, 17);
    y.pot = Math.min(95, Math.round(y.pot + (lvl - 2) * 2 + sc.pot + (hasX(state, 'yscouts') ? 2 : 0) + rng.normal(0, 2)));
    y.ovr = Math.min(y.ovr, y.pot - 4);
    y.ys = { apps: 0, g: 0, a: 0, rt: 0 }; y.ovrIn = y.ovr; y.joined = { s: state.season, w: state.week };
    return y;
  }
  function makeAcademy(state) {
    const lvl = state.user.facilities?.academy || 2;
    return Array.from({ length: 3 + lvl }, (_, i) => newYouth(state, i));
  }
  /** Rango de potencial que ven tus técnicos (se afina con el nivel de la cantera y el tiempo). */
  function potRange(state, y) {
    const lvl = state.user.facilities?.academy || 2;
    const weeks = ((state.season - (y.joined?.s ?? state.season)) * 40) + state.week - (y.joined?.w ?? 0);
    const half = Math.max(0, Math.round(7 - lvl - weeks / 8 - staffStars(state, 'scout') / 2));
    if (!half) return [y.pot, y.pot];
    const off = (Core.hashString(y.id) % (half + 1)) - Math.floor(half / 2);
    return [Math.max(y.ovr, y.pot - half + off), Math.min(99, y.pot + half + off)];
  }
  function academyWeek(state) {
    const u = state.user, lvl = u.facilities?.academy || 2;
    const rng = makeRng(`${state.seed}:acw:${state.season}:${state.week}`);
    const focus = u.acadFocus || 'balanced';
    for (const y of u.academy || []) {
      const g = POS_GROUP[y.pos];
      const focusF = focus === 'balanced' ? 1 : (focus === 'attack' && (g === 'ATT' || g === 'MID')) || (focus === 'defense' && (g === 'DEF' || g === 'GK')) ? 1.35 : focus === 'physical' ? 1.12 : 0.85;
      const firstF = ((u.acadFirst || []).includes(y.id) ? 1.6 : 1) * (hasX(state, 'residence') ? 1.2 : 1) * (1 + 0.06 * staffStars(state, 'youth'));
      const room = y.pot - y.ovr;
      if (room > 0 && rng.chance(Math.min(0.6, (0.07 + lvl * 0.025) * focusF * firstF * (room > 8 ? 1.2 : 0.8)))) { y.ovr++; y._grew = state.week - 1; }
      // partido del sub-19
      if (rng.chance(0.85)) {
        y.ys ||= { apps: 0, g: 0, a: 0, rt: 0 };
        y.ys.apps++;
        const rt = Math.max(5, Math.min(9.5, rng.normal(6.3 + (y.ovr - 55) / 25, 0.7)));
        y.ys.rt += rt;
        const gp = { ATT: 0.42, MID: 0.16, DEF: 0.04, GK: 0 }[g] * (1 + (y.ovr - 55) / 40);
        if (rng.chance(gp)) y.ys.g += rng.chance(0.2) ? 2 : 1;
        if (rng.chance(g === 'MID' ? 0.2 : g === 'ATT' ? 0.15 : 0.04)) y.ys.a++;
      }
    }
    // destacado del mes en el sub-19
    if (state.week % 4 === 0 && (u.academy || []).length) {
      const best = u.academy.filter(y => y.ys?.apps).sort((a, b) => (b.ys.rt / b.ys.apps + b.ys.g * 0.1) - (a.ys.rt / a.ys.apps + a.ys.g * 0.1))[0];
      if (best) news(state, 'youth', `🌱 Sub-19: ${best.name} brilla`, `${best.name} (${best.pos}, ${best.age} años) lleva ${best.ys.g} goles y ${best.ys.a} asistencias en ${best.ys.apps} partidos con una nota de ${(best.ys.rt / best.ys.apps).toFixed(2)}. Media actual ${best.ovr}, potencial estimado ${potRange(state, best).join('–')}.`,
        { actions: [{ label: '🌱 Ver cantera', act: 'nav', id: 'academy' }] });
    }
  }
  function setAcademy(state, key, v) {
    const u = state.user;
    if (key === 'focus' && ACAD_FOCUS[v]) u.acadFocus = v;
    if (key === 'scout' && ACAD_SCOUT[v]) u.acadScout = v;
    return { status: 'accepted' };
  }
  function toggleAcadFirst(state, id) {
    const l = (state.user.acadFirst ||= []);
    const i = l.indexOf(id);
    if (i >= 0) { l.splice(i, 1); return { status: 'accepted', msg: 'Vuelve a entrenar con el sub-19.' }; }
    if (l.length >= MAX_ACAD_FIRST) return { status: 'error', msg: `Solo ${MAX_ACAD_FIRST} juveniles pueden entrenar con el primer equipo.` };
    l.push(id); return { status: 'accepted', msg: 'Entrenará con el primer equipo: progresa más rápido.' };
  }
  function signYouthPro(state, id) {
    const y = (state.user.academy || []).find(x => x.id === id);
    if (!y) return { status: 'error', msg: 'No encontrado.' };
    if (y.pro) return { status: 'error', msg: 'Ya tiene contrato profesional.' };
    const cost = roundMoney(Math.max(5000, playerWage(y.ovr, 1) * 10));
    if (state.user.budget < cost) return { status: 'error', msg: `Necesitas ${money(cost)}.` };
    state.user.budget -= cost; addExpense(state, 'Cantera y ojeo juvenil', cost);
    y.pro = true;
    return { status: 'accepted', msg: `${y.name} firma su primer contrato profesional (${money(cost)}). Ya no se irá a final de temporada.` };
  }
  function youthTryouts(state) {
    const u = state.user;
    if (u.tryouts === state.season) return { status: 'error', msg: 'Ya hiciste las pruebas de captación esta temporada.' };
    const cost = roundMoney(u.revBase * 0.12);
    if (u.budget < cost) return { status: 'error', msg: `Las pruebas cuestan ${money(cost)}.` };
    u.budget -= cost; addExpense(state, 'Cantera y ojeo juvenil', cost); u.tryouts = state.season;
    const add = [newYouth(state, 90 + state.week), newYouth(state, 95 + state.week)];
    u.academy.push(...add);
    news(state, 'youth', '🔍 Pruebas de captación', `Tras dos días de pruebas con más de 300 chicos, los técnicos se quedan con ${add.map(y => `<b>${y.name}</b> (${y.pos}, ${y.age} años, potencial estimado ${potRange(state, y).join('–')})`).join(' y ')}.`);
    return { status: 'accepted', msg: `Pruebas hechas: llegan ${add.map(y => y.name).join(' y ')}.` };
  }
  /** Fin de temporada: los juveniles crecen; los que tienen 19 sin contrato profesional se van. */
  function academyNewSeason(state) {
    const u = state.user;
    const gone = [];
    u.academy = (u.academy || []).filter(y => {
      y.age++;
      y.ys = { apps: 0, g: 0, a: 0, rt: 0 }; y.ovrIn = y.ovr;
      if (y.age >= 19 && !y.pro) { gone.push(y.name); return false; }
      return true;
    });
    u.acadFirst = (u.acadFirst || []).filter(id => u.academy.some(y => y.id === id));
    // la filial también cumple años: los de 24 deben subir o marcharse
    const leftB = [];
    u.bteam = (u.bteam || []).filter(p => { p.age++; p.contract = (p.contract || 2) - 1; p.bs = { apps: 0, g: 0, a: 0, rt: 0 }; if (p.age > 23 || p.contract <= 0) { leftB.push(p.name); return false; } return true; });
    if (leftB.length) news(state, 'youth', 'Bajas en la filial', `Dejan la filial por edad o fin de contrato: ${leftB.join(', ')}.`);
    const lvl = u.facilities?.academy || 2;
    const intake = Array.from({ length: 3 + lvl }, (_, i) => newYouth(state, i));
    u.academy.push(...intake);
    news(state, 'youth', 'Nueva generación en la cantera', `Llegan ${intake.length} juveniles (ojeo ${ACAD_SCOUT[u.acadScout || 'local'].label.toLowerCase()}).${gone.length ? ` Se marchan por edad, sin contrato profesional: ${gone.join(', ')}.` : ''} Revisa la Cantera.`, { actions: [{ label: '🌱 Ver cantera', act: 'nav', id: 'academy' }] });
  }
  function promoteYouth(state, id) {
    const me = state.teams[state.userTeamId];
    const y = state.user.academy.find(x => x.id === id);
    if (!y) return { status: 'error' };
    if (me.squad.length >= MAX_SQUAD) return { status: 'error', msg: 'Plantilla llena.' };
    if (y.age < 16) return { status: 'error', msg: `${y.name} tiene ${y.age} años: debe tener al menos 16 para subir.` };
    state.user.academy.splice(state.user.academy.indexOf(y), 1);
    state.user.acadFirst = (state.user.acadFirst || []).filter(id => id !== y.id);
    y.contract = 3; y.num = freeNumber(me, y.pos); y.homegrown = true; y.wage = Math.max(y.wage || 0, playerWage(y.ovr, 1));
    me.squad.push(y);
    news(state, 'youth', `${y.name} debuta en el primer equipo`, `${y.name} (${y.pos}, ${y.age} años, potencial ${y.pot}) sube desde la cantera.`);
    return { status: 'accepted', msg: `${y.name} sube al primer equipo.` };
  }
  function releaseYouth(state, id) {
    state.user.academy = state.user.academy.filter(x => x.id !== id);
  }

  // ═════════════════════ Noticias del mundo ═════════════════════
  function worldNews(state, rng, leadersBefore) {
    for (const lg of Object.values(state.leagues)) {
      if (!lg.round) continue;
      const table = computeTable(state, lg.id);
      const leader = table[0].id;
      if (leadersBefore[lg.id] && leadersBefore[lg.id] !== leader && lg.round > 3) {
        news(state, 'world', `Nuevo líder en ${lg.name}`, `${state.teams[leader].name} se coloca primero con ${table[0].pts} puntos tras la jornada ${lg.round}.`, { league: lg.id });
      }
      const round = lg.fixtures[lg.round - 1] || [];
      for (const m of round) {
        if (!m.r || Math.abs(m.r.hg - m.r.ag) < (lg.id === state.userLeagueId ? 4 : 5)) continue;
        if (m.h === state.userTeamId || m.a === state.userTeamId) continue;
        news(state, 'world', `Goleada en ${lg.name}`, `${state.teams[m.h].name} ${m.r.hg}-${m.r.ag} ${state.teams[m.a].name} en la jornada ${lg.round}.`, { league: lg.id });
      }
      // hitos goleadores
      for (const tid of lg.teamIds) for (const p of state.teams[tid].squad) {
        if (p.s.g >= 15 && p.s.g % 5 === 0 && p._lastMilestone !== p.s.g) {
          p._lastMilestone = p.s.g;
          news(state, 'world', `${p.name} llega a ${p.s.g} goles`, `El jugador de ${state.teams[tid].name} suma ${p.s.g} goles en ${p.s.apps} partidos de ${lg.name}.`, { league: lg.id });
        }
      }
      // jugador del mes (cada 4 jornadas)
      if (lg.round % 4 === 0 && lg.id !== state.userLeagueId) { // la liga del usuario tiene sus premios propios (processAwards)
        let best = null;
        for (const tid of lg.teamIds) for (const p of state.teams[tid].squad) {
          if ((p.form || []).length < 3) continue;
          const v = p.form.reduce((a, b) => a + b, 0) / p.form.length;
          if (!best || v > best.v) best = { p, v, t: state.teams[tid] };
        }
        if (best) {
          best.p.mor = clamp(best.p.mor + 8, 10, 100);
          news(state, 'award', `Jugador del mes en ${lg.name}: ${best.p.name}`, `${best.p.name} (${best.t.name}) gana el premio con una nota media de ${best.v.toFixed(2)} en las últimas jornadas.`, { league: lg.id });
        }
      }
    }
    // rumores sobre tus jugadores
    const me = state.teams[state.userTeamId];
    if (rng.chance(0.18)) {
      const star = me.squad.slice().sort((a, b) => b.ovr - a.ovr)[rng.int(0, 3)];
      const suitor = Object.values(state.teams).filter(t => t.leagueId && t.id !== me.id && teamStrength(t) >= star.ovr - 3).sort(() => rng() - 0.5)[0];
      if (star && suitor) news(state, 'rumor', `Rumor: ${suitor.name} sigue a ${star.name}`, `Según la prensa, ${suitor.name} (${state.leagues[suitor.leagueId].name}) habría enviado ojeadores para ver a ${star.name}.`, { league: suitor.leagueId });
    }
    // jugadores descontentos
    for (const p of me.squad) {
      if (p.mor < 30 && !p._unhappy) {
        p._unhappy = true;
        news(state, 'board', `${p.name} está descontento`, `${p.name} se queja de su situación (moral ${Math.round(p.mor)}). ${p.role && ROLE_ORDER.indexOf(p.role) >= 2 ? `Se le prometió un rol de ${ROLES[p.role].label.toLowerCase()}.` : 'Quiere más minutos.'} Si no mejora, podría pedir salir.`);
      } else if (p.mor >= 45) p._unhappy = false;
    }
  }

  // ═════════════════════ La semana, día a día ═════════════════════
  const DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  const SESSIONS = {
    rest: { label: 'Descanso', icon: '😴', desc: 'Recuperación máxima (+12 de físico) y algo de moral.' },
    recovery: { label: 'Recuperación', icon: '🧊', desc: 'Sesión suave: +9 de físico (+13 si jugó hace poco).' },
    physical: { label: 'Físico', icon: '🏃', desc: 'Cansa, pero hace progresar. Riesgo de lesión si están cansados.' },
    tactical: { label: 'Táctica', icon: '📋', desc: 'Prepara el próximo partido: el equipo rinde mejor (se acumula hasta el partido).' },
    technical: { label: 'Técnica', icon: '⚽', desc: 'Apenas cansa y hace progresar sobre todo a los jóvenes.' },
    group: { label: 'Actividad de grupo', icon: '🍖', desc: 'Comida o actividad en equipo: +3 de moral y algo de descanso. Cuesta dinero.' },
  };
  /** Día de la semana en que se juega cada partido del usuario. */
  /** Día de la semana (0 = lunes) de un partido: liga viernes/sábado/domingo; copas entre semana (martes/miércoles/jueves). */
  function fixtureDay(state, f, week) {
    const h = Core.hashString(`${state.seed}:day:${state.season}:${week ?? state.week}:${f.comp}:${f.h}:${f.a}`);
    if (f.cup) {
      const cont = typeof f.cup === 'object' ? f.cup.type !== 'domestic' && f.cup.type !== 'super' : /LIB|SUD|UCL|UEL|CCC|REC|USC|INT|CWC/.test(String(f.comp));
      return cont ? [1, 2, 2, 3][h % 4] : [1, 2, 3, 3][h % 4];
    }
    return h % 13 === 0 ? 0 : [4, 5, 5, 5, 6, 6, 6, 6][h % 8]; // a veces lunes (cierre de jornada)
  }
  /** Días de la semana de una lista de partidos de la misma semana (sin choques; el lunes solo si no hay copa). */
  function assignDays(state, fx, week) {
    const used = new Set(), hasCup = fx.some(f => f.cup);
    return fx.map(f => {
      let day = fixtureDay(state, f, week);
      if (day === 0 && hasCup) day = 6;
      while (used.has(day) && day < 6) day++;
      used.add(day);
      return { ...f, day };
    });
  }
  function matchDays(state) {
    return assignDays(state, userWeekFixtures(state), state.week);
  }
  /** Fecha real de una semana/día de la temporada (la temporada arranca el segundo lunes de agosto). */
  function dateOf(state, week, day = 0) {
    const y = state.season;
    const d = new Date(Date.UTC(y, 7, 8));
    while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
    d.setUTCDate(d.getUTCDate() + week * 7 + day);
    return d;
  }
  const MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const DAYS_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  function fmtDate(state, week, day = 0, withYear = false) {
    const d = dateOf(state, week, day);
    return `${DAYS_SHORT[(d.getUTCDay() + 6) % 7]} ${d.getUTCDate()} ${MONTHS_ES[d.getUTCMonth()]}${withYear ? ` ${d.getUTCFullYear()}` : ''}`;
  }
  function setSession(state, day, type) { if (SESSIONS[type] && day >= state.day) state.user.plan[day] = type; }

  /** Sube un punto la media de un jugador del usuario y lo apunta en el registro de progreso. */
  function grow(state, p) {
    if (p.ovr0 == null) p.ovr0 = p.ovr;
    p.ovr++; p.value = playerValue(p.ovr, p.age, p.pot);
    const u = state.user;
    (u.growLog ||= []).unshift({ s: state.season, w: state.week, d: state.day, pid: p.id, name: p.name, ovr: p.ovr });
    if (u.growLog.length > 40) u.growLog.length = 40;
  }
  // ═════════════ Selecciones nacionales: fechas FIFA, convocatorias y torneos de verano ═════════════
  // [nombre, confederación, nivel base (escala de media)]
  const NATIONS = {
    AR: ['Argentina', 'CONMEBOL', 86], BR: ['Brasil', 'CONMEBOL', 85], UY: ['Uruguay', 'CONMEBOL', 81], CO: ['Colombia', 'CONMEBOL', 80], EC: ['Ecuador', 'CONMEBOL', 78],
    PY: ['Paraguay', 'CONMEBOL', 75], CL: ['Chile', 'CONMEBOL', 74], PE: ['Perú', 'CONMEBOL', 73], VE: ['Venezuela', 'CONMEBOL', 72], BO: ['Bolivia', 'CONMEBOL', 68],
    ES: ['España', 'UEFA', 86], FR: ['Francia', 'UEFA', 86], EN: ['Inglaterra', 'UEFA', 85], PT: ['Portugal', 'UEFA', 84], DE: ['Alemania', 'UEFA', 83], NL: ['Países Bajos', 'UEFA', 83],
    IT: ['Italia', 'UEFA', 82], BE: ['Bélgica', 'UEFA', 82], HR: ['Croacia', 'UEFA', 81], DK: ['Dinamarca', 'UEFA', 79], CH: ['Suiza', 'UEFA', 79], TR: ['Turquía', 'UEFA', 78],
    AT: ['Austria', 'UEFA', 78], RS: ['Serbia', 'UEFA', 77], NO: ['Noruega', 'UEFA', 77], SE: ['Suecia', 'UEFA', 76], PL: ['Polonia', 'UEFA', 76], UA: ['Ucrania', 'UEFA', 76],
    CZ: ['Chequia', 'UEFA', 75], GB: ['Escocia', 'UEFA', 74], HU: ['Hungría', 'UEFA', 74], GR: ['Grecia', 'UEFA', 74], SK: ['Eslovaquia', 'UEFA', 73], IE: ['Irlanda', 'UEFA', 72],
    MA: ['Marruecos', 'CAF', 81], SN: ['Senegal', 'CAF', 79], NG: ['Nigeria', 'CAF', 77], CI: ['Costa de Marfil', 'CAF', 77], EG: ['Egipto', 'CAF', 76], DZ: ['Argelia', 'CAF', 75],
    CM: ['Camerún', 'CAF', 75], GH: ['Ghana', 'CAF', 74], TN: ['Túnez', 'CAF', 73], ML: ['Malí', 'CAF', 74], ZA: ['Sudáfrica', 'CAF', 71], CD: ['RD Congo', 'CAF', 72],
    JP: ['Japón', 'AFC', 79], KR: ['Corea del Sur', 'AFC', 77], IR: ['Irán', 'AFC', 76], AU: ['Australia', 'AFC', 75], SA: ['Arabia Saudí', 'AFC', 73], QA: ['Catar', 'AFC', 71],
    UZ: ['Uzbekistán', 'AFC', 71], IQ: ['Irak', 'AFC', 70],
    MX: ['México', 'CONCACAF', 78], US: ['Estados Unidos', 'CONCACAF', 78], CA: ['Canadá', 'CONCACAF', 75], PA: ['Panamá', 'CONCACAF', 72], CR: ['Costa Rica', 'CONCACAF', 71], JM: ['Jamaica', 'CONCACAF', 70], HN: ['Honduras', 'CONCACAF', 68],
  };
  const CONF_ES = { CONMEBOL: 'Eliminatorias Sudamericanas', UEFA: 'Clasificación UEFA', CAF: 'Clasificación africana', AFC: 'Clasificación asiática', CONCACAF: 'Clasificación de la CONCACAF' };
  // fechas FIFA: [mes (0-11), día]
  const FIFA_DATES = [[8, 8], [9, 13], [10, 17], [2, 26], [5, 8]];
  /** Nombre de la fecha FIFA de esa semana, o null. */
  function fifaWindow(state, week = state.week) {
    const a = dateOf(state, week), b = dateOf(state, week + 1);
    for (const [m, d] of FIFA_DATES) {
      for (const y of [state.season, state.season + 1]) {
        const t = new Date(Date.UTC(y, m, d));
        if (t >= a && t < b) return { month: m, label: `Fecha FIFA de ${['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][m]}` };
      }
    }
    return null;
  }
  function nextFifaWindow(state) {
    for (let w = state.week; w < state.week + 60; w++) { const f = fifaWindow(state, w); if (f) return { ...f, week: w, date: fmtDate(state, w, 1, true) }; }
    return null;
  }
  function intlState(state) {
    const I = (state.intl ||= { form: {}, history: [], results: [] });
    I.form ||= {}; I.history ||= []; I.results ||= [];
    return I;
  }
  /** Jugadores del mundo por nacionalidad (los que están en las ligas simuladas). */
  function natPools(state) {
    const pools = {};
    for (const t of Object.values(state.teams)) for (const p of t.squad) if (NATIONS[p.nat] && !p.retired) (pools[p.nat] ||= []).push({ p, t });
    return pools;
  }
  /** Convocatoria de 23: tres porteros y los mejores del resto (solo quien llega al nivel mínimo). */
  function nationSquad(state, code, pools = natPools(state)) {
    const base = NATIONS[code][2], min = base - 15;
    const pool = (pools[code] || []).filter(x => !x.p.inj && x.p.ovr >= min && x.p.age >= 17).sort((a, b) => b.p.ovr - a.p.ovr);
    const gks = pool.filter(x => x.p.pos === 'GK').slice(0, 3);
    return gks.concat(pool.filter(x => x.p.pos !== 'GK').slice(0, 23 - gks.length));
  }
  /** Nivel de una selección: su base, matizado por los convocados reales y la forma reciente. */
  function nationRating(state, code, pools) {
    const base = NATIONS[code][2], I = intlState(state);
    const sq = nationSquad(state, code, pools).slice(0, 11);
    const real = sq.length >= 8 ? sq.reduce((a, x) => a + x.p.ovr, 0) / sq.length : base;
    return base + clamp((real - base) * 0.35, -3, 3) + (I.form[code] || 0);
  }
  function nationRanking(state) {
    const pools = natPools(state);
    return Object.keys(NATIONS).map(c => ({ code: c, name: NATIONS[c][0], conf: NATIONS[c][1], r: Math.round(nationRating(state, c, pools) * 10) / 10, pool: (pools[c] || []).length }))
      .sort((a, b) => b.r - a.r).map((x, i) => ({ ...x, rank: i + 1 }));
  }
  /** Partido entre selecciones (Poisson según la diferencia de nivel). ko = sin empate (penaltis). */
  function intlMatch(rng, ra, rb, ko = false) {
    const lam = d => 1.25 * Math.exp(d / 13);
    const pois = l => { let k = 0, p = Math.exp(-l), s = p, u = rng(); while (u > s && k < 9) { k++; p *= l / k; s += p; } return k; };
    const a = pois(lam(ra - rb)), b = pois(lam(rb - ra));
    let pen = null;
    if (ko && a === b) pen = rng() < 0.5 + (ra - rb) / 60 ? 'a' : 'b';
    return { a, b, pen, winA: a > b || pen === 'a' };
  }
  /** Reparte los goles de una selección entre sus convocados. */
  function intlScorers(rng, squad, goals) {
    const W = { ST: 6, LW: 3.5, RW: 3.5, CAM: 3.2, CM: 1.6, CDM: 0.8, LB: 0.6, RB: 0.6, CB: 0.7, GK: 0 };
    const xi = squad.slice(0, 16);
    const out = [];
    // el resto de la selección (jugadores fuera de tus ligas) también marca
    const ghost = { ghost: true }, opts = xi.concat([ghost]);
    const tot = xi.reduce((a, x) => a + (W[x.p.pos] || 1) * Math.pow(x.p.ovr / 70, 4), 0);
    const gw = Math.max(tot * 0.35, (16 - xi.length) * 2.2);
    for (let i = 0; i < goals && xi.length; i++) { const x = rng.weighted(opts, o => o.ghost ? gw : (W[o.p.pos] || 1) * Math.pow(o.p.ovr / 70, 4)); if (!x.ghost) out.push(x); }
    return out;
  }
  function addCaps(squad, scorers, n = 1) {
    squad.forEach((x, i) => { const p = x.p; p.intl ||= { caps: 0, g: 0 }; if (i < 15) p.intl.caps += n; });
    for (const x of scorers) { x.p.intl ||= { caps: 0, g: 0 }; x.p.intl.g++; }
  }
  /** Ciclo de la fecha FIFA: las selecciones juegan dos partidos (clasificación o amistosos) y los convocados vuelven cansados. */
  function intlWeek(state) {
    const fw = fifaWindow(state);
    if (!fw) return;
    const I = intlState(state);
    const key = `${state.season}:${state.week}`;
    if (I.lastWindow === key) return;
    I.lastWindow = key;
    const rng = makeRng(`${state.seed}:fifa:${key}`), pools = natPools(state);
    const year = dateOf(state, state.week).getUTCFullYear();
    const wcCycle = ((year % 4) + 4) % 4 !== 2; // en año de Mundial solo amistosos en junio
    const me = state.userTeamId, mine = [];
    const results = [];
    const byConf = {};
    for (const c of Object.keys(NATIONS)) (byConf[NATIONS[c][1]] ||= []).push(c);
    const ratings = Object.fromEntries(Object.keys(NATIONS).map(c => [c, nationRating(state, c, pools)]));
    const squads = Object.fromEntries(Object.keys(NATIONS).map(c => [c, nationSquad(state, c, pools)]));
    for (const [conf, list] of Object.entries(byConf)) {
      const order = list.slice().sort(() => rng() - 0.5);
      for (let leg = 0; leg < 2; leg++) {
        for (let i = 0; i + 1 < order.length; i += 2) {
          const A = order[(i + leg) % order.length], B = order[(i + 1 + leg * 3) % order.length];
          if (A === B) continue;
          const friendly = !wcCycle || rng.chance(0.25);
          const r = intlMatch(rng, ratings[A] + 1.5, ratings[B]);
          const sa = intlScorers(rng, squads[A], r.a), sb = intlScorers(rng, squads[B], r.b);
          addCaps(squads[A], sa); addCaps(squads[B], sb);
          const d = r.a - r.b;
          I.form[A] = clamp((I.form[A] || 0) * 0.85 + Math.sign(d) * 0.5, -4, 4);
          I.form[B] = clamp((I.form[B] || 0) * 0.85 - Math.sign(d) * 0.5, -4, 4);
          results.push({ a: A, b: B, ga: r.a, gb: r.b, comp: friendly ? 'Amistoso' : CONF_ES[conf], sc: [...sa, ...sb].map(x => ({ pid: x.p.id, name: x.p.name, tid: x.t.id })) });
        }
      }
    }
    I.results = results.slice(0, 80);
    I.lastLabel = fw.label;
    // efectos en los convocados del usuario
    for (const c of Object.keys(NATIONS)) for (const [i, x] of squads[c].entries()) {
      if (x.t.id !== me) continue;
      const p = x.p, goals = results.reduce((a, r) => a + r.sc.filter(s => s.pid === p.id).length, 0);
      const debut = (p.intl?.caps || 0) <= 2 && i < 15;
      p.fit = Math.max(50, p.fit - rng.int(6, 14));
      p.mor = clamp(p.mor + 4 + goals * 2, 10, 100);
      if (goals) p.value = roundMoney(p.value * (1 + 0.02 * goals));
      let hurt = false;
      if (rng.chance(0.035)) { p.inj = Math.max(p.inj || 0, rng.int(1, 3)); hurt = true; }
      mine.push({ p, c, goals, hurt, starter: i < 11 });
      if (debut && rng.chance(0.7)) chatPush(state, p.id, rng.pick([`¡Míster! Me llamaron de la selección. No me lo creo, gracias por la confianza de estas semanas 🙏`, `Debuté con ${NATIONS[c][0]} 🥹 Mi familia estaba en la grada. Vuelvo con más ganas que nunca.`]));
      else if (goals >= 1 && rng.chance(0.5)) chatPush(state, p.id, `Gol con ${NATIONS[c][0]} ⚽ Ya estoy de vuelta, listo para el próximo partido.`);
      else if (hurt) chatPush(state, p.id, `Míster, me lesioné con la selección 😞 Los médicos ya lo saben. Lo siento.`);
    }
    const resLine = r => `${Core.flag(r.a)} ${NATIONS[r.a][0]} <b>${r.ga}-${r.gb}</b> ${NATIONS[r.b][0]} ${Core.flag(r.b)} <small>(${r.comp})</small>`;
    const myNats = [...new Set(mine.map(m => m.c))];
    const keyRes = results.filter(r => myNats.includes(r.a) || myNats.includes(r.b)).slice(0, 8);
    const team = state.teams[me];
    const local = COUNTRY_NAT_OF(state.leagues[team.leagueId]?.country);
    const extra = results.filter(r => (r.a === local || r.b === local) && !keyRes.includes(r));
    news(state, 'world', `🌍 ${fw.label}: ${mine.length ? `${mine.length} convocado(s) de tu equipo` : 'parón de selecciones'}`,
      (mine.length ? `<b>Tus internacionales</b><br>${mine.map(m => `• ${Core.flag(m.c)} ${m.p.name} (${NATIONS[m.c][0]})${m.starter ? ' titular' : ''}${m.goals ? ` · ⚽×${m.goals}` : ''}${m.hurt ? ` · 🚑 vuelve lesionado (${m.p.inj} sem.)` : ''}`).join('<br>')}<br>Vuelven con menos físico: valora rotar en la próxima jornada.<br><br>` : `Ningún jugador tuyo fue convocado esta vez.<br><br>`)
      + `<b>Resultados</b><br>${keyRes.concat(extra).slice(0, 10).map(resLine).join('<br>') || results.slice(0, 6).map(resLine).join('<br>')}`,
      { actions: [{ label: '🌍 Selecciones', act: 'nav-awards', id: 'intl' }] });
  }
  function COUNTRY_NAT_OF(country) {
    const M = { England: 'EN', Spain: 'ES', Italy: 'IT', Germany: 'DE', France: 'FR', Portugal: 'PT', Netherlands: 'NL', Argentina: 'AR', Brazil: 'BR', Mexico: 'MX', Ecuador: 'EC', Colombia: 'CO', Chile: 'CL', Uruguay: 'UY', Peru: 'PE', Paraguay: 'PY', Bolivia: 'BO', Venezuela: 'VE', Belgium: 'BE', Turkey: 'TR', Scotland: 'GB', 'Saudi Arabia': 'SA', USA: 'US', 'United States': 'US', Japan: 'JP', Denmark: 'DK', Austria: 'AT', Switzerland: 'CH', Croatia: 'HR', Greece: 'GR', Poland: 'PL', Norway: 'NO', Sweden: 'SE', 'Czech Republic': 'CZ', Serbia: 'RS', Ukraine: 'UA', 'Korea Republic': 'KR', 'South Korea': 'KR', Australia: 'AU', Egypt: 'EG', Morocco: 'MA', Qatar: 'QA', Canada: 'CA' };
    return M[country] || null;
  }
  /** Torneos del verano según el año: Mundial (2030, 2034…), Eurocopa y Copa América (2028…), Copa África y Copa Asia (años impares). */
  function summerTournaments(year) {
    if (((year % 4) + 4) % 4 === 2) return [{ id: 'WC', name: `Copa del Mundo ${year}`, icon: '🏆', n: 32, quota: { UEFA: 13, CONMEBOL: 6, CAF: 5, AFC: 4, CONCACAF: 4 } }];
    if (year % 4 === 0) return [{ id: 'EURO', name: `Eurocopa ${year}`, icon: '🇪🇺', n: 16, quota: { UEFA: 16 } }, { id: 'CA', name: `Copa América ${year}`, icon: '🌎', n: 16, quota: { CONMEBOL: 10, CONCACAF: 6 } }];
    return [{ id: 'AFCON', name: `Copa Africana de Naciones ${year}`, icon: '🌍', n: 8, quota: { CAF: 8 } }, { id: 'ASIA', name: `Copa Asiática ${year}`, icon: '🌏', n: 8, quota: { AFC: 8 } }, { id: 'GOLD', name: `Copa Oro ${year}`, icon: '🥇', n: 4, quota: { CONCACAF: 4 } }];
  }
  /** Simula un torneo de selecciones: fase de grupos (4 por grupo, pasan 2) y eliminatorias. */
  function playTournament(state, T, rng, pools) {
    const I = intlState(state);
    const ratings = {}, squads = {};
    let teams = [];
    for (const [conf, q] of Object.entries(T.quota)) {
      const list = Object.keys(NATIONS).filter(c => NATIONS[c][1] === conf).map(c => [c, nationRating(state, c, pools) + rng.normal(0, 2)]).sort((a, b) => b[1] - a[1]).slice(0, q);
      teams.push(...list.map(x => x[0]));
    }
    teams = teams.slice(0, T.n);
    for (const c of teams) { ratings[c] = nationRating(state, c, pools); squads[c] = nationSquad(state, c, pools); }
    const goals = {}, log = [];
    const play = (A, B, ko, stage) => {
      const r = intlMatch(rng, ratings[A] + rng.normal(0, 1.5), ratings[B] + rng.normal(0, 1.5), ko);
      const sa = intlScorers(rng, squads[A], r.a), sb = intlScorers(rng, squads[B], r.b);
      addCaps(squads[A], sa); addCaps(squads[B], sb);
      for (const x of [...sa, ...sb]) (goals[x.p.id] ||= { pid: x.p.id, name: x.p.name, tid: x.t.id, nat: x.p.nat, g: 0 }).g++;
      log.push({ stage, a: A, b: B, ga: r.a, gb: r.b, pen: r.pen });
      return r;
    };
    let alive = teams.slice().sort((a, b) => ratings[b] - ratings[a]);
    const groups = [];
    if (T.n >= 8) {
      const ng = T.n / 4;
      for (let g = 0; g < ng; g++) groups.push([]);
      alive.forEach((c, i) => { const pot = Math.floor(i / ng); const gi = pot % 2 ? ng - 1 - (i % ng) : i % ng; groups[gi].push(c); });
      const next = [];
      groups.forEach((G, gi) => {
        const tb = Object.fromEntries(G.map(c => [c, { c, pts: 0, gd: 0, gf: 0 }]));
        for (let i = 0; i < G.length; i++) for (let j = i + 1; j < G.length; j++) {
          const r = play(G[i], G[j], false, `Grupo ${'ABCDEFGH'[gi]}`);
          tb[G[i]].gf += r.a; tb[G[j]].gf += r.b; tb[G[i]].gd += r.a - r.b; tb[G[j]].gd += r.b - r.a;
          if (r.a > r.b) tb[G[i]].pts += 3; else if (r.b > r.a) tb[G[j]].pts += 3; else { tb[G[i]].pts++; tb[G[j]].pts++; }
        }
        const ord = Object.values(tb).sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf);
        groups[gi] = ord;
        next.push([ord[0].c, ord[1].c]);
      });
      // cruces: 1º A vs 2º B, 1º B vs 2º A…
      alive = [];
      for (let g = 0; g < next.length; g += 2) alive.push(next[g][0], next[g + 1][1], next[g + 1][0], next[g][1]);
    }
    const stageName = n => ({ 2: 'Final', 4: 'Semifinales', 8: 'Cuartos de final', 16: 'Octavos de final' }[n] || 'Eliminatoria');
    let third = null;
    while (alive.length > 1) {
      const nx = [], losers = [];
      for (let i = 0; i < alive.length; i += 2) { const r = play(alive[i], alive[i + 1], true, stageName(alive.length)); nx.push(r.winA ? alive[i] : alive[i + 1]); losers.push(r.winA ? alive[i + 1] : alive[i]); }
      if (alive.length === 4) third = losers;
      alive = nx;
    }
    const champ = alive[0];
    const final = log.at(-1);
    const runner = final.a === champ ? final.b : final.a;
    const top = Object.values(goals).sort((a, b) => b.g - a.g)[0] || null;
    const cs = squads[champ];
    const mvp = cs.length ? rng.weighted(cs.slice(0, 11), x => Math.pow(x.p.ovr, 3) * (1 + (goals[x.p.id]?.g || 0))) : null;
    const res = { id: T.id, name: T.name, icon: T.icon, year: T.year, champ, runner, semis: third, top, mvp: mvp && { pid: mvp.p.id, name: mvp.p.name, tid: mvp.t.id, nat: mvp.p.nat },
      final: { a: final.a, b: final.b, ga: final.ga, gb: final.gb, pen: final.pen }, groups: groups.map(g => g.map(r => ({ c: r.c, pts: r.pts, gd: r.gd }))), ko: log.filter(m => !m.stage.startsWith('Grupo')) };
    I.history.unshift(res);
    if (I.history.length > 24) I.history.length = 24;
    I.form[champ] = clamp((I.form[champ] || 0) + 1.5, -4, 4);
    // honores y efectos en los campeones
    for (const x of cs) { (x.p.honours ||= []).push(`${T.name} (${NATIONS[champ][0]})`); x.p.value = roundMoney(x.p.value * 1.06); x.p.mor = clamp(x.p.mor + 10, 10, 100); }
    return { res, squads };
  }
  /** Al terminar la temporada: torneos de selecciones del verano, con noticia propia para el usuario. */
  function summerInternational(state) {
    const year = state.season + 1, rng = makeRng(`${state.seed}:summer:${year}`), pools = natPools(state);
    const me = state.userTeamId;
    for (const T of summerTournaments(year)) {
      T.year = year;
      let out;
      try { out = playTournament(state, T, rng, pools); } catch (e) { console.warn('torneo', T.id, e); continue; }
      const { res, squads } = out;
      const mine = Object.entries(squads).flatMap(([c, sq]) => sq.filter(x => x.t.id === me).map(x => ({ c, p: x.p })));
      const won = mine.filter(m => m.c === res.champ);
      const fin = res.final, fs = `${Core.flag(fin.a)} ${NATIONS[fin.a][0]} ${fin.ga}-${fin.gb} ${NATIONS[fin.b][0]} ${Core.flag(fin.b)}${fin.pen ? ' (penaltis)' : ''}`;
      news(state, 'world', `${T.icon} ¡${NATIONS[res.champ][0]} campeona de la ${T.name}!${won.length ? ` ${won.map(m => m.p.name).join(', ')} levanta${won.length > 1 ? 'n' : ''} el trofeo` : ''}`,
        `<b>Final:</b> ${fs}.<br>${res.top ? `👟 Máximo goleador: ${res.top.name} (${res.top.g} goles).<br>` : ''}${res.mvp ? `⭐ Mejor jugador: ${res.mvp.name}.<br>` : ''}`
        + (mine.length ? `<br><b>Tus jugadores en el torneo</b><br>${mine.map(m => `• ${Core.flag(m.c)} ${m.p.name} — ${m.c === res.champ ? '🏆 campeón' : m.c === res.runner ? '🥈 finalista' : NATIONS[m.c][0]}`).join('<br>')}${won.length ? '<br>Vuelven con la moral por las nubes y más valorados.' : ''}` : ''),
        { actions: [{ label: '🌍 Selecciones', act: 'nav-awards', id: 'intl' }] });
      for (const m of won) chatPush(state, m.p.id, `🏆 ¡CAMPEONES! No tengo palabras, míster. Vuelvo a casa con la copa y con hambre de más.`);
    }
  }
  /** Datos para la pantalla de Selecciones. */
  function intlInfo(state) {
    const I = intlState(state), pools = natPools(state), me = state.teams[state.userTeamId];
    const mine = me.squad.filter(p => NATIONS[p.nat]).map(p => {
      const sq = nationSquad(state, p.nat, pools), i = sq.findIndex(x => x.p.id === p.id);
      return { p, nation: NATIONS[p.nat][0], called: i >= 0, starter: i >= 0 && i < 11, caps: p.intl?.caps || 0, g: p.intl?.g || 0 };
    }).sort((a, b) => b.called - a.called || b.caps - a.caps || b.p.ovr - a.p.ovr);
    return { ranking: nationRanking(state), next: nextFifaWindow(state), mine, history: I.history, results: I.results, lastLabel: I.lastLabel, upcoming: summerTournaments(state.season + 1).map(t => t.name) };
  }
  // ═════════════ Ranking mundial (Elo de clubes) y premios globales ═════════════
  function eloOf(state, tid) {
    const E = (state.elo ||= {});
    if (E[tid] == null) { const t = state.teams[tid]; E[tid] = t ? Math.round(1200 + (teamStrength(t) - 60) * 22 + (t.rep || 3) * 25) : 1400; }
    return E[tid];
  }
  function eloUpdate(state, h, a, hg, ag, compKey) {
    const ra = eloOf(state, h), rb = eloOf(state, a);
    const exp = 1 / (1 + Math.pow(10, (rb - ra - 60) / 400));
    const res = hg > ag ? 1 : hg < ag ? 0 : 0.5;
    const k = (compKey && Cups.CONT[compKey] ? 30 : compKey ? 22 : 20) * (1 + Math.min(2, Math.abs(hg - ag)) * 0.25);
    state.elo[h] = Math.round(ra + k * (res - exp));
    state.elo[a] = Math.round(rb - k * (res - exp));
  }
  function clubRanking(state, n = 50) {
    const ids = Object.keys(state.teams).filter(id => state.teams[id].leagueId || state.teams[id].guest);
    const prev = state.eloPrev || {};
    return ids.map(id => ({ id, elo: eloOf(state, id), prev: prev[id] })).sort((x, y) => y.elo - x.elo).slice(0, n).map((r, i, arr) => ({ ...r, rank: i + 1 }));
  }
  /** Puntuación de un jugador para rankings y premios (rendimiento + goles + títulos). */
  function playerScore(state, p, t, season = state.season) {
    const cup = Object.values(p.sc || {}).reduce((a, c) => ({ apps: a.apps + c.apps, g: a.g + c.g, a: a.a + c.a }), { apps: 0, g: 0, a: 0 });
    const apps = p.s.apps + cup.apps;
    if (apps < 5) return 0;
    const rt = p.s.apps ? p.s.rt / p.s.apps : 6.5;
    const tr = (state.trophies || []).filter(x => x.season === season && x.teamId === t.id);
    const trW = tr.reduce((a, x) => a + (x.league ? 12 : Cups.CONT[x.key] ? (Cups.CONT[x.key].tier === 1 ? 22 : 10) : x.key === 'INT' || x.key === 'CWC' ? 10 : 5), 0);
    const lgF = Math.pow(1.045, (state.leagues[t.leagueId]?.avgOverall || 65) - 72);
    return Math.round(((rt - 6) * 22 + (p.s.g + cup.g) * (p.pos === 'GK' ? 0 : 1.3) + (p.s.a + cup.a) * 0.7 + (p.pos === 'GK' ? p.s.cs * 0.7 - 12 : 0) + trW + (p.ovr - 70) * 1.2) * lgF * Math.min(1, apps / 20));
  }
  function playerRanking(state, n = 50) {
    const out = [];
    for (const t of Object.values(state.teams)) {
      if (!t.leagueId) continue;
      for (const p of t.squad) { const sc = playerScore(state, p, t); if (sc > 0) out.push({ p, t, sc }); }
    }
    return out.sort((a, b) => b.sc - a.sc).slice(0, n);
  }
  /** Al cerrar la temporada: Balón de Oro, Bota de Oro, Golden Boy, Yashin y mejor entrenador. */
  function globalAwards(state) {
    const all = [];
    for (const t of Object.values(state.teams)) if (t.leagueId) for (const p of t.squad) all.push({ p, t, sc: playerScore(state, p, t) });
    if (!all.length) return;
    const slim = x => x && { pid: x.p.id, name: x.p.name, pos: x.p.pos, age: x.p.age, nat: x.p.nat, tid: x.t.id, team: x.t.name, sc: x.sc, g: x.p.s.g + Object.values(x.p.sc || {}).reduce((a, c) => a + c.g, 0), apps: x.p.s.apps };
    const ballon = all.filter(x => x.sc > 0).sort((a, b) => b.sc - a.sc).slice(0, 30).map(slim);
    const coef = t => { const avg = state.leagues[t.leagueId]?.avgOverall || 65; return avg >= 76 ? 2 : avg >= 70 ? 1.5 : 1; };
    const boot = all.filter(x => x.p.s.g > 0).map(x => ({ ...slim(x), lg: x.p.s.g, pts: x.p.s.g * coef(x.t) })).sort((a, b) => b.pts - a.pts).slice(0, 10);
    const golden = all.filter(x => x.p.age <= 21 && x.sc > 0).sort((a, b) => b.sc - a.sc).slice(0, 10).map(slim);
    const yashin = all.filter(x => x.p.pos === 'GK' && x.p.s.apps >= 15).sort((a, b) => (b.p.s.cs * 2 + b.p.s.rt / b.p.s.apps * 10 + b.p.ovr / 3) - (a.p.s.cs * 2 + a.p.s.rt / a.p.s.apps * 10 + a.p.ovr / 3)).slice(0, 5).map(slim);
    // mejor entrenador: club que más supera lo esperado (posición vs. nivel) o gana títulos grandes
    const coaches = Object.values(state.leagues).flatMap(l => computeTable(state, l.id).map((r, i) => {
      const t = state.teams[r.id];
      const exp = l.teamIds.map(id => teamStrength(state.teams[id])).sort((a, b) => b - a).indexOf(teamStrength(t));
      const big = (state.trophies || []).filter(x => x.season === state.season && x.teamId === t.id).length;
      return { tid: t.id, team: t.name, coach: t.id === state.userTeamId ? state.metadata.managerName : coachName(t), score: (exp - i) * 3 + big * 10 + (i === 0 ? 8 : 0) + Math.pow(1.04, (l.avgOverall || 65) - 72) * 5, user: t.id === state.userTeamId };
    })).sort((a, b) => b.score - a.score).slice(0, 5);
    const entry = { season: state.season, ballon, boot, golden, yashin, coaches };
    (state.globalAwards ||= []).push(entry);
    if (state.globalAwards.length > 30) state.globalAwards.shift();
    const me = state.userTeamId;
    const mine = [];
    const bump = (pid, mor, val) => { const p = state.teams[me].squad.find(x => x.id === pid); if (p) { p.mor = clamp(p.mor + mor, 10, 100); p.value = roundMoney(p.value * val); } };
    if (ballon[0]?.tid === me) { mine.push(`🏆 <b>${ballon[0].name}</b> gana el BALÓN DE ORO`); bump(ballon[0].pid, 15, 1.25); }
    ballon.slice(1, 10).filter(x => x.tid === me).forEach(x => mine.push(`${x.name}, ${ballon.indexOf(x) + 1}º en el Balón de Oro`));
    if (boot[0]?.tid === me) { mine.push(`👟 <b>${boot[0].name}</b> gana la Bota de Oro (${boot[0].lg} goles)`); bump(boot[0].pid, 10, 1.12); }
    if (golden[0]?.tid === me) { mine.push(`🌟 <b>${golden[0].name}</b> gana el Golden Boy`); bump(golden[0].pid, 10, 1.2); }
    if (yashin[0]?.tid === me) { mine.push(`🧤 <b>${yashin[0].name}</b> gana el Trofeo Yashin`); bump(yashin[0].pid, 8, 1.1); }
    if (coaches[0]?.user) { mine.push('🧠 ¡Eres el MEJOR ENTRENADOR DEL AÑO!'); state.user.boardConf = clamp(state.user.boardConf + 10, 0, 100); }
    news(state, 'award', `🏆 Gala de premios ${state.season}/${String(state.season + 1).slice(2)}`,
      `<b>Balón de Oro</b>: ${ballon[0]?.name || '—'} (${ballon[0]?.team || ''}) · 2º ${ballon[1]?.name || '—'} · 3º ${ballon[2]?.name || '—'}<br>`
      + `<b>Bota de Oro</b>: ${boot[0]?.name || '—'} (${boot[0]?.lg || 0} goles en liga, ${boot[0]?.team || ''})<br>`
      + `<b>Golden Boy</b>: ${golden[0]?.name || '—'} · <b>Trofeo Yashin</b>: ${yashin[0]?.name || '—'} · <b>Mejor entrenador</b>: ${coaches[0]?.coach || '—'} (${coaches[0]?.team || ''})`
      + (mine.length ? `<br><br><b>Para nuestro club</b>:<br>${mine.join('<br>')}` : ''), { actions: [{ label: '🏅 Ver premios', act: 'nav', id: 'awards' }] });
    try { post(state, { author: 'Gala del Fútbol', handle: '@GalaFutbol', avatar: '🏆', kind: 'press', situation: 'titulo', text: `🏆 ¡${ballon[0]?.name} gana el Balón de Oro ${state.season}! Completan el podio ${ballon[1]?.name} y ${ballon[2]?.name}. 👟 Bota de Oro para ${boot[0]?.name}.` }); } catch (e) { /* opcional */ }
  }

  // ═════════════ Logros y desafíos ═════════════
  const myTrophies = state => (state.trophies || []).filter(x => x.teamId === state.userTeamId);
  const ACHIEVEMENTS = [
    ['first_win', '🥳', 'Primera victoria', 'Gana tu primer partido.', 5, s => (s.user.allTime?.w || 0) >= 1],
    ['ten_wins', '🔟', 'Diez victorias', 'Gana 10 partidos oficiales.', 5, s => (s.user.allTime?.w || 0) >= 10],
    ['hundred', '💯', 'Centenario', 'Dirige 100 partidos.', 15, s => (s.user.allTime?.p || 0) >= 100],
    ['goleada', '🔥', 'Manita', 'Gana por 5 goles de diferencia.', 8, s => (s.user.records?.bigWin?.m || 0) >= 5],
    ['unbeaten10', '🛡️', 'Invencibles', '10 partidos seguidos sin perder.', 12, s => (s.user.records?.bestUnbeaten || 0) >= 10],
    ['unbeaten25', '🏰', 'Muralla', '25 partidos seguidos sin perder.', 25, s => (s.user.records?.bestUnbeaten || 0) >= 25],
    ['first_title', '🏆', 'Primer título', 'Gana tu primer trofeo.', 15, s => myTrophies(s).length >= 1],
    ['league', '👑', 'Campeón de liga', 'Gana una liga.', 25, s => myTrophies(s).some(x => x.league)],
    ['cup', '🥤', 'Rey de copas', 'Gana una copa nacional.', 12, s => myTrophies(s).some(x => /^CUP-/.test(x.key))],
    ['continental', '🌎', 'Gloria continental', 'Gana Libertadores, Sudamericana, Champions o Europa League.', 40, s => myTrophies(s).some(x => Cups.CONT[x.key])],
    ['world', '🌍', 'Campeón del mundo', 'Gana la Intercontinental o el Mundial de Clubes.', 50, s => myTrophies(s).some(x => x.key === 'INT' || x.key === 'CWC')],
    ['double', '✌️', 'Doblete', 'Gana dos títulos en la misma temporada.', 25, s => { const by = {}; myTrophies(s).forEach(x => { by[x.season] = (by[x.season] || 0) + 1; }); return Object.values(by).some(n => n >= 2); }],
    ['treble', '🔱', 'Triplete', 'Gana tres títulos en la misma temporada.', 50, s => { const by = {}; myTrophies(s).forEach(x => { by[x.season] = (by[x.season] || 0) + 1; }); return Object.values(by).some(n => n >= 3); }],
    ['star_sign', '✍️', 'Fichaje estrella', 'Ficha a un jugador de media 80 o más.', 10, s => s.transfers.some(t => t.to === s.teams[s.userTeamId].name && (findPlayer(s, t.pid)?.p.ovr || 0) >= 80)],
    ['big_sale', '💰', 'Gran venta', 'Vende a un jugador por 20 millones o más.', 12, s => s.transfers.some(t => t.from === s.teams[s.userTeamId].name && !t.loan && (t.fee || 0) >= 20e6)],
    ['youth_debut', '🌱', 'Hecho en casa', 'Sube un canterano al primer equipo.', 6, s => s.teams[s.userTeamId].squad.some(p => p.homegrown)],
    ['youth_star', '💎', 'Joya de la cantera', 'Un canterano llega a media 75.', 20, s => s.teams[s.userTeamId].squad.some(p => p.homegrown && p.ovr >= 75)],
    ['full_house', '🏟️', 'Lleno total', 'Llena el estadio (98% o más).', 6, s => Object.values(s.reports || {}).some(r => r.h === s.userTeamId && r.attendance && r.attendance >= capacity(s) * 0.98)],
    ['fans90', '❤️', 'Ídolo de la afición', 'Afición al 90 o más.', 10, s => s.user.fans >= 90],
    ['followers1m', '📱', 'Fenómeno viral', 'Llega a 1 millón de seguidores.', 10, s => (s.user.followers || 0) >= 1e6],
    ['ballon', '🏆', 'Balón de Oro', 'Un jugador tuyo gana el Balón de Oro.', 40, s => (s.globalAwards || []).some(g => g.ballon[0]?.tid === s.userTeamId)],
    ['boot', '👟', 'Bota de Oro', 'Un jugador tuyo gana la Bota de Oro.', 25, s => (s.globalAwards || []).some(g => g.boot[0]?.tid === s.userTeamId)],
    ['coach_year', '🧠', 'Entrenador del año', 'Gana el premio a mejor entrenador.', 30, s => (s.globalAwards || []).some(g => g.coaches[0]?.user)],
    ['facility5', '🏗️', 'Instalaciones de élite', 'Una instalación al nivel 5.', 10, s => Object.values(s.user.facilities || {}).some(v => v >= 5)],
    ['rich', '🤑', 'Club millonario', 'Presupuesto de fichajes de 50 millones.', 15, s => s.user.budget >= 50e6],
    ['top10', '🌐', 'Top 10 mundial', 'Tu club entra en el top 10 del ranking mundial.', 30, s => clubRanking(s, 10).some(r => r.id === s.userTeamId)],
    ['five_seasons', '🎂', 'Leyenda del banquillo', 'Cumple 5 temporadas en el club.', 20, s => (s.history || []).length >= 5],
    ['derby', '⚔️', 'Dueño de la ciudad', 'Gana un clásico.', 8, s => Object.values(s.reports || {}).some(r => (r.h === s.userTeamId || r.a === s.userTeamId) && isDerby(s, r.h, r.a) && (r.h === s.userTeamId ? r.hg > r.ag : r.ag > r.hg))],
    ['red_card', '🟥', 'Con carácter', 'Te expulsan de un partido.', 2, s => (s.user.mgrBan || 0) > 0 || !!s.user._wasSentOff],
  ].map(([id, icon, label, desc, pts, check]) => ({ id, icon, label, desc, pts, check }));
  const CHALLENGES = {
    youth_title: { label: 'La Masía', icon: '🌱', desc: 'Gana un título con al menos 5 canteranos en la plantilla.', pts: 40, end: s => myTrophies(s).some(x => x.season === s.season) && s.teams[s.userTeamId].squad.filter(p => p.homegrown).length >= 5 },
    no_signings: { label: 'Con lo puesto', icon: '🚫', desc: 'Termina entre los 4 primeros sin fichar a nadie en la temporada.', pts: 35, end: s => !s.transfers.some(t => t.s === s.season && t.to === s.teams[s.userTeamId].name) && computeTable(s, s.userLeagueId).findIndex(r => r.id === s.userTeamId) < 4 },
    underdog: { label: 'David contra Goliat', icon: '🪨', desc: 'Gana la liga sin ser uno de los 3 mejores planteles.', pts: 60, end: s => { const lg = s.leagues[s.userLeagueId]; const rank = lg.teamIds.map(id => teamStrength(s.teams[id])).sort((a, b) => b - a).indexOf(teamStrength(s.teams[s.userTeamId])); return rank >= 3 && myTrophies(s).some(x => x.season === s.season && x.key === `LG-${s.userLeagueId}`); } },
    fortress: { label: 'Fortaleza', icon: '🏰', desc: 'No pierdas ningún partido de liga en casa en toda la temporada.', pts: 30, end: s => { const lg = s.leagues[s.userLeagueId]; return lg.fixtures.flat().filter(m => m.h === s.userTeamId && m.r).every(m => m.r.hg >= m.r.ag); } },
    goals80: { label: 'Máquina de goles', icon: '⚽', desc: 'Marca 2,2 goles por partido de liga o más.', pts: 30, end: s => { const r = computeTable(s, s.userLeagueId).find(x => x.id === s.userTeamId); return r && r.p && r.gf / r.p >= 2.2; } },
    profit: { label: 'Gestión de autor', icon: '📈', desc: 'Termina la temporada con más ingresos por ventas que gastos en fichajes.', pts: 25, end: s => { const me = s.teams[s.userTeamId].name; const sp = s.transfers.filter(t => t.s === s.season && t.to === me).reduce((a, t) => a + (t.fee || 0), 0); const so = s.transfers.filter(t => t.s === s.season && t.from === me).reduce((a, t) => a + (t.fee || 0), 0); return so > sp && so > 0; } },
  };
  function checkAchievements(state) {
    const u = state.user;
    u.ach ||= {};
    const got = [];
    for (const a of ACHIEVEMENTS) {
      if (u.ach[a.id]) continue;
      let ok = false; try { ok = a.check(state); } catch (e) { ok = false; }
      if (ok) { u.ach[a.id] = { s: state.season, w: state.week }; u.prestige = (u.prestige || 0) + a.pts; got.push(a); }
    }
    for (const a of got) news(state, 'award', `🎖️ Logro desbloqueado: ${a.icon} ${a.label}`, `${a.desc}<br>+${a.pts} de prestigio como mánager (total ${u.prestige}).`, { actions: [{ label: '🎖️ Ver logros', act: 'nav', id: 'awards' }] });
    return got;
  }
  function setChallenge(state, id, on) {
    const u = state.user;
    u.challenges ||= {};
    if (!CHALLENGES[id]) return { status: 'error', msg: 'Desafío desconocido.' };
    if (on) {
      if (Object.values(u.challenges).filter(c => c.season === state.season && !c.done).length >= 2) return { status: 'error', msg: 'Puedes tener como mucho 2 desafíos activos por temporada.' };
      u.challenges[id] = { season: state.season, done: null };
      return { status: 'accepted', msg: `Desafío aceptado: ${CHALLENGES[id].label}. Se evalúa al final de la temporada.` };
    }
    delete u.challenges[id];
    return { status: 'accepted', msg: 'Desafío retirado.' };
  }
  function reviewChallenges(state) {
    const u = state.user;
    for (const [id, c] of Object.entries(u.challenges || {})) {
      if (c.season !== state.season || c.done) continue;
      let ok = false; try { ok = CHALLENGES[id].end(state); } catch (e) { ok = false; }
      c.done = ok ? 'ok' : 'fail';
      if (ok) u.prestige = (u.prestige || 0) + CHALLENGES[id].pts;
      news(state, 'award', ok ? `✅ Desafío superado: ${CHALLENGES[id].icon} ${CHALLENGES[id].label}` : `❌ Desafío fallado: ${CHALLENGES[id].label}`, `${CHALLENGES[id].desc}${ok ? `<br>+${CHALLENGES[id].pts} de prestigio.` : ''}`);
    }
  }

  // ═════════════ Vestuario: jerarquía, grupos y armonía ═════════════
  const LANG_OF = n => ({ BR: 'pt', PT: 'pt', AO: 'pt', MZ: 'pt', CV: 'pt', GB: 'en', EN: 'en', US: 'en', CA: 'en', AU: 'en', IE: 'en', NG: 'en', GH: 'en', JM: 'en', ZA: 'en', NZ: 'en', SC: 'en', WA: 'en', FR: 'fr', SN: 'fr', CI: 'fr', CM: 'fr', ML: 'fr', MA: 'fr', DZ: 'fr', TN: 'fr', BE: 'fr', HT: 'fr', DE: 'de', AT: 'de', CH: 'de', IT: 'it', NL: 'nl' }[n] || (['ES', 'AR', 'MX', 'CO', 'EC', 'UY', 'PY', 'CL', 'PE', 'VE', 'BO', 'CR', 'PA', 'HN', 'GT', 'SV', 'NI', 'DO', 'CU', 'PR'].includes(n) ? 'es' : 'otros'));
  const LANG_LABEL = { es: '🗣️ Hispanohablantes', pt: '🇧🇷 Lusófonos', en: '🇬🇧 Angloparlantes', fr: '🇫🇷 Francófonos', de: '🇩🇪 Germanoparlantes', it: '🇮🇹 Italianos', nl: '🇳🇱 Neerlandeses', otros: '🌍 Otros idiomas' };
  function seasonsAtClub(state, p) { const r = state.user.legends?.[p.id]; return r ? Object.keys(r.seasons || {}).length : 0; }
  /** Influencia de cada jugador en el vestuario y su nivel en la jerarquía. */
  function dressingRoom(state) {
    const me = state.teams[state.userTeamId], u = state.user;
    const signedAt = Object.fromEntries(state.transfers.filter(t => t.to === me.name).map(t => [t.pid, (t.s - state.season) * 40 + t.w]));
    const rows = me.squad.map(p => {
      const a = Depth.attributes(p);
      const weeksIn = signedAt[p.id] != null ? state.week - signedAt[p.id] : 99;
      const inf = Math.round(p.age * 1.3 + p.ovr * 0.55 + a.ldr * 0.35 + seasonsAtClub(state, p) * 6 + (u.captain === p.id ? 25 : 0) + (u.vice === p.id ? 12 : 0) + (p.homegrown ? 6 : 0) - (weeksIn < 8 ? 15 : 0));
      return { p, inf, lang: LANG_OF(p.nat), weeksIn, newcomer: weeksIn < 8 };
    }).sort((a, b) => b.inf - a.inf);
    rows.forEach((r, i) => { r.level = r.newcomer ? 'Recién llegado' : i < 3 ? 'Líder del vestuario' : i < 7 ? 'Muy influyente' : i < 14 ? 'Influyente' : 'Integrado'; });
    const groups = {};
    for (const r of rows) (groups[r.lang] ||= []).push(r);
    const young = rows.filter(r => r.p.age <= 21), vets = rows.filter(r => r.p.age >= 31);
    const totInf = rows.reduce((s, r) => s + r.inf, 0) || 1;
    const wMor = rows.reduce((s, r) => s + r.p.mor * r.inf, 0) / totInf;
    const leaders = rows.filter(r => r.level === 'Líder del vestuario');
    const unhappyLeaders = leaders.filter(r => r.p.mor < 45).length;
    const isolated = rows.filter(r => (groups[r.lang] || []).length === 1);
    const harmony = clamp(Math.round(wMor - unhappyLeaders * 9 - isolated.length * 2 + (u.captain ? 3 : -5)), 0, 100);
    return { rows, groups, young, vets, harmony, leaders, unhappyLeaders, isolated };
  }
  /** Cada semana el ánimo se contagia: los líderes arrastran a su grupo y los nuevos se integran. */
  function dressingWeek(state) {
    const dr = dressingRoom(state);
    for (const L of dr.leaders) {
      const delta = L.p.mor < 40 ? -1.5 : L.p.mor > 80 ? 0.8 : 0;
      if (delta) for (const r of dr.groups[L.lang] || []) if (r !== L) r.p.mor = clamp(r.p.mor + delta, 10, 100);
    }
    for (const r of dr.isolated) if (r.p.mor > 40) r.p.mor = clamp(r.p.mor - 0.8, 10, 100);
    for (const r of dr.rows.filter(x => x.newcomer)) if ((dr.groups[r.lang] || []).some(x => x.level === 'Líder del vestuario')) r.p.mor = clamp(r.p.mor + 1, 10, 100);
    state.user.harmony = dr.harmony;
    const rng = makeRng(`${state.seed}:dr:${state.season}:${state.week}`);
    if (dr.unhappyLeaders >= 2 && rng.chance(0.4)) {
      const [a, b] = dr.leaders.filter(r => r.p.mor < 45);
      news(state, 'club', '⚠️ Tensión en el vestuario', `${a.p.name} y ${b.p.name}, dos de los líderes del grupo, están descontentos y se nota en los entrenamientos. La armonía del vestuario baja (${dr.harmony}/100). Habla con ellos o dales minutos.`, { actions: [{ label: '👥 Ver vestuario', act: 'nav', id: 'squad' }] });
    } else if (dr.isolated.length && rng.chance(0.15)) {
      const r = rng.pick(dr.isolated);
      chatPush(state, r.p.id, `Míster, me está costando adaptarme… casi nadie habla mi idioma en el vestuario 😕`, { kind: 'mood', options: true });
    }
  }
  /** Bonus de rendimiento en el partido según la armonía (-0,6 … +0,6). */
  const harmonyBoost = state => ((state.user.harmony ?? 60) - 60) / 40 * 0.6;

  // ═════════════ Directiva, presidente, despido y ofertas de trabajo ═════════════
  const PRES_TRAITS = {
    ambitious: { label: 'Ambicioso', icon: '🚀', desc: 'Quiere títulos ya: da dinero, pero exige mucho.', give: 1.2, patience: 0.8 },
    stingy: { label: 'Tacaño', icon: '🪙', desc: 'Mira cada euro: difícil sacarle presupuesto.', give: 0.6, patience: 1.1 },
    patient: { label: 'Paciente', icon: '🧘', desc: 'Confía en los proyectos a largo plazo.', give: 0.9, patience: 1.4 },
    populist: { label: 'Populista', icon: '📣', desc: 'Hace lo que pide la afición y las redes.', give: 1, patience: 1 },
    impulsive: { label: 'Impulsivo', icon: '🌋', desc: 'Cambia de opinión con cada resultado.', give: 1.1, patience: 0.6 },
  };
  const PRES_FIRST = ['Antonio', 'Ricardo', 'José Luis', 'Fernando', 'Carlos', 'Álvaro', 'Eduardo', 'Rafael', 'Jorge', 'Manuel'];
  const PRES_LAST = ['Montalvo', 'Arrieta', 'Benavides', 'Cordero', 'Echeverría', 'Larrea', 'Noboa', 'Salvatierra', 'Villacís', 'Zambrano'];
  function president(state) {
    const u = state.user;
    if (!u.president || u.president.team !== state.userTeamId) {
      const r = makeRng(`${state.seed}:pres:${state.userTeamId}`);
      u.president = { team: state.userTeamId, name: `${r.pick(PRES_FIRST)} ${r.pick(PRES_LAST)}`, trait: r.pick(Object.keys(PRES_TRAITS)) };
    }
    return u.president;
  }
  const BOARD_REQS = {
    budget: { label: 'Más presupuesto de fichajes', icon: '💶' },
    wages: { label: 'Ampliar la masa salarial', icon: '📈' },
    facility: { label: 'Que el club pague una obra', icon: '🏗️' },
    youth: { label: 'Invertir en la cantera', icon: '🌱' },
    patience: { label: 'Más paciencia con los objetivos', icon: '⏳' },
  };
  /** Reunión con la directiva: una petición al mes. */
  function boardRequest(state, kind) {
    const u = state.user, pr = president(state), tr = PRES_TRAITS[pr.trait];
    if (u.lastBoardReq != null && state.week - u.lastBoardReq < 4 && u.lastBoardSeason === state.season) return { status: 'error', msg: `${pr.name} no te recibirá hasta dentro de ${4 - (state.week - u.lastBoardReq)} semana(s).` };
    if (!BOARD_REQS[kind]) return { status: 'error', msg: 'Petición no válida.' };
    u.lastBoardReq = state.week; u.lastBoardSeason = state.season;
    const sit = clubSituation(state), rng = makeRng(`${state.seed}:board:${state.season}:${state.week}:${kind}`);
    const cr = creditRating(state);
    let p = (u.boardConf / 100) * 0.7 + (sit.score - 50) / 200 + (cr.score - 50) / 300;
    p *= kind === 'patience' ? tr.patience : tr.give;
    if (pr.trait === 'populist') p += (u.fans - 60) / 150;
    const ok = rng() < clamp(p, 0.05, 0.92);
    let msg;
    if (ok) {
      const amt = roundMoney(u.revBase * (kind === 'budget' ? 6 : kind === 'facility' ? 5 : 2.5) * tr.give);
      if (kind === 'budget') { u.budget += amt; addIncome(state, 'Aportación de la directiva', amt); msg = `${pr.name} aprueba ${money(amt)} más para fichajes.`; }
      if (kind === 'wages') { const w = roundMoney(u.revBase * 0.06 * tr.give); u.wageBudget += w; msg = `La masa salarial sube ${money(w)}/sem.`; }
      if (kind === 'facility') { u.budget += amt; addIncome(state, 'Aportación de la directiva', amt); msg = `La directiva aporta ${money(amt)} para obras de instalaciones.`; }
      if (kind === 'youth') { u.facilities.academy = Math.min(5, u.facilities.academy + (u.facilities.academy < 5 && rng.chance(0.5) ? 1 : 0)); u.budget += roundMoney(amt / 2); msg = `La directiva invierte en la cantera (${money(roundMoney(amt / 2))}${u.facilities.academy ? `, nivel ${u.facilities.academy}` : ''}).`; }
      if (kind === 'patience') { u.boardConf = clamp(u.boardConf + 8, 0, 100); msg = `${pr.name} te da más margen: la confianza sube.`; }
      // a cambio, una exigencia
      if (kind !== 'patience') { u.boardDemand = { text: rng.pick(['ganar los próximos 3 partidos en casa', 'quedar entre los 4 primeros a final de temporada', 'no perder el próximo clásico', 'llegar a semifinales de copa']), until: state.week + 6 }; msg += ` A cambio, el presidente espera ${u.boardDemand.text}.`; u.boardConf = clamp(u.boardConf - 2, 0, 100); }
    } else {
      u.boardConf = clamp(u.boardConf - (pr.trait === 'impulsive' ? 4 : 2), 0, 100);
      msg = `${pr.name} rechaza tu petición: ${rng.pick(['"no es el momento"', '"primero, resultados"', '"las cuentas no lo permiten"', '"ya hablamos de esto"'])}.`;
    }
    news(state, 'board', `${BOARD_REQS[kind].icon} Reunión con la directiva`, `${pr.name} (presidente ${tr.label.toLowerCase()}) te recibe. Petición: <b>${BOARD_REQS[kind].label}</b>.<br>${ok ? '✅' : '❌'} ${msg}`);
    return { status: ok ? 'accepted' : 'rejected', msg };
  }
  /** Revisión semanal: ultimátum y despido. */
  function boardWeek(state) {
    const u = state.user, pr = president(state), tr = PRES_TRAITS[pr.trait];
    const limit = 14 / tr.patience;
    if (u.boardConf <= limit && !u.ultimatum) {
      u.ultimatum = { week: state.week, season: state.season };
      news(state, 'board', '🚨 Ultimátum de la directiva', `${pr.name} te avisa: la confianza está por los suelos (${u.boardConf}%). Si no mejora en las próximas semanas, serás destituido.`);
    } else if (u.ultimatum && u.boardConf > limit + 12) {
      delete u.ultimatum;
      news(state, 'board', '😮‍💨 Se levanta el ultimátum', 'Los resultados han devuelto algo de confianza a la directiva.');
    } else if (u.ultimatum && u.ultimatum.season === state.season && state.week - u.ultimatum.week >= 4 && u.boardConf <= limit + 3) {
      u.sacked = { season: state.season, week: state.week, team: state.userTeamId };
      news(state, 'board', '❌ Has sido destituido', `La directiva de ${state.teams[state.userTeamId].name} prescinde de tus servicios. Revisa las ofertas de otros clubes para seguir tu carrera.`);
    }
  }
  /** Clubes interesados en el mánager (según prestigio, reputación y si le acaban de despedir). */
  function jobOffers(state) {
    const u = state.user, me = state.teams[state.userTeamId];
    const prestige = u.prestige || 0;
    const myRep = me.rep || 3;
    const rng = makeRng(`${state.seed}:jobs:${state.season}:${Math.floor(state.week / 4)}:${u.sacked ? 's' : ''}`);
    const maxRep = clamp(Math.floor(myRep + prestige / 120 - (u.sacked ? 1 : 0)), 1, 5);
    const cands = Object.values(state.teams).filter(t => t.leagueId && t.id !== me.id && (t.rep || 3) <= maxRep && (t.rep || 3) >= Math.max(1, maxRep - 2));
    return cands.sort(() => rng() - 0.5).slice(0, 5).map(t => ({ teamId: t.id, name: t.name, league: state.leagues[t.leagueId].name, rep: t.rep || 3, strength: Math.round(teamStrength(t)), budget: t.budget }));
  }
  /** Cambiar de club (tras un despido o aceptando una oferta). Se conservan prestigio, logros y trayectoria. */
  function switchClub(state, teamId) {
    const t = state.teams[teamId];
    if (!t || !t.leagueId) return { status: 'error', msg: 'Ese club no está disponible.' };
    const old = state.teams[state.userTeamId], ou = state.user;
    const career = (ou.career || []).concat([{ team: old.name, tid: old.id, from: ou.joined || { s: state.metadata?.createdDate ? 2026 : state.season }, to: { s: state.season, w: state.week }, trophies: (state.trophies || []).filter(x => x.teamId === old.id).length, sacked: !!ou.sacked }]);
    const keep = { prestige: ou.prestige, ach: ou.ach, challenges: ou.challenges, career, autoRotate: ou.autoRotate };
    state.userTeamId = teamId; state.userLeagueId = t.leagueId;
    state.user = { budget: t.budget, formation: t.formation, mentality: 0, xi: [], bench: [], training: { focus: 'balanced', intensity: 'normal' }, boardConf: 60, objective: null,
      finances: { history: [], season: { income: {}, expense: {} } }, listed: [], offers: [], joined: { s: state.season, w: state.week }, ...keep };
    delete state.personas; state.negs = {};
    ensureDefaults(state);
    state.user.objective = computeObjective(state);
    state.user.goals = makeGoals(state);
    autoLineup(state);
    state.metadata.selectedTeamId = teamId; state.metadata.teamName = t.name;
    news(state, 'board', `🤝 Nuevo club: ${t.name}`, `${state.metadata.managerName} es presentado como nuevo entrenador de ${t.name} (${state.leagues[t.leagueId].name}). Objetivo: <b>${state.user.objective.text}</b>. Presupuesto: ${money(state.user.budget)}.`);
    return { status: 'accepted', msg: `¡Bienvenido a ${t.name}!` };
  }

  // ═════════════ Filial (equipo B) ═════════════
  const B_MAX = 22;
  function bTeam(state) { const u = state.user; u.bteam ||= []; u.bres ||= { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, s: state.season, form: [] }; if (u.bres.s !== state.season) u.bres = { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, s: state.season, form: [] }; return u.bteam; }
  function sendToB(state, pid) {
    const me = state.teams[state.userTeamId], b = bTeam(state);
    const p = me.squad.find(x => x.id === pid);
    if (!p) return { status: 'error', msg: 'Jugador no encontrado.' };
    if (p.age > 23) return { status: 'error', msg: 'A la filial solo pueden ir jugadores de 23 años o menos.' };
    if (p.loan) return { status: 'error', msg: 'Es un cedido.' };
    if (me.squad.length <= 18) return { status: 'error', msg: 'El primer equipo necesita al menos 18 jugadores.' };
    if (b.length >= B_MAX) return { status: 'error', msg: `La filial está llena (${B_MAX}).` };
    me.squad.splice(me.squad.indexOf(p), 1);
    state.user.xi = state.user.xi.map(id => id === pid ? null : id); state.user.bench = state.user.bench.filter(id => id !== pid);
    p.bs = p.bs || { apps: 0, g: 0, a: 0, rt: 0 };
    b.push(p); userLineup(state);
    return { status: 'accepted', msg: `${p.name} baja a la filial para sumar minutos.` };
  }
  function recallFromB(state, pid) {
    const me = state.teams[state.userTeamId], b = bTeam(state);
    const p = b.find(x => x.id === pid);
    if (!p) return { status: 'error', msg: 'No está en la filial.' };
    if (me.squad.length >= MAX_SQUAD) return { status: 'error', msg: 'Primer equipo lleno.' };
    b.splice(b.indexOf(p), 1); p.num = freeNumber(me, p.pos); me.squad.push(p);
    return { status: 'accepted', msg: `${p.name} sube al primer equipo.` };
  }
  function youthToB(state, id) {
    const y = (state.user.academy || []).find(x => x.id === id), b = bTeam(state);
    if (!y) return { status: 'error', msg: 'No encontrado.' };
    if (b.length >= B_MAX) return { status: 'error', msg: 'La filial está llena.' };
    state.user.academy.splice(state.user.academy.indexOf(y), 1);
    y.contract = 3; y.wage = Math.max(y.wage || 0, playerWage(y.ovr, 1) * 0.5); y.homegrown = true; y.bs = { apps: 0, g: 0, a: 0, rt: 0 };
    b.push(y);
    return { status: 'accepted', msg: `${y.name} sube del juvenil a la filial.` };
  }
  /** Partido semanal de la filial en la liga de reservas: minutos, goles y progresión. */
  function bTeamWeek(state) {
    const b = bTeam(state), u = state.user;
    if (!b.length) return;
    const rng = makeRng(`${state.seed}:b:${state.season}:${state.week}`);
    // si faltan jugadores, completan los mejores juveniles (de 16 años en adelante)
    const fill = (u.academy || []).filter(y => y.age >= 15).sort((x, y) => y.ovr - x.ovr);
    const xi = b.slice().sort((x, y) => y.ovr - x.ovr).concat(fill).slice(0, 11);
    // y si aún faltan, chicos de las categorías inferiores (no se guardan como jugadores)
    const kids = 11 - xi.length, kidOvr = Math.max(40, state.leagues[state.userLeagueId].avgOverall - 16);
    const str = (xi.reduce((s, p) => s + p.ovr, 0) + kids * kidOvr) / 11;
    const opp = rng.normal(state.leagues[state.userLeagueId].avgOverall - 9, 4);
    const lam = d => Math.max(0.2, 1.3 + d / 12);
    const pois = l => { let k = 0, p = Math.exp(-l), s = p, r = rng(); while (r > s && k < 8) { k++; p *= l / k; s += p; } return k; };
    const gf = pois(lam(str - opp)), ga = pois(lam(opp - str));
    const R = u.bres; R.p++; R.gf += gf; R.ga += ga;
    const res = gf > ga ? 'W' : gf < ga ? 'L' : 'D'; R[res === 'W' ? 'w' : res === 'L' ? 'l' : 'd']++; R.form = (R.form || []).concat(res).slice(-5);
    for (const p of xi) {
      p.bs ||= { apps: 0, g: 0, a: 0, rt: 0 };
      p.bs.apps++; p.bs.rt += clamp(rng.normal(6.5 + (res === 'W' ? 0.3 : res === 'L' ? -0.3 : 0), 0.7), 4.5, 9.5);
      if (p.ovr < p.pot && rng.chance(0.09 * (0.8 + 0.1 * (u.facilities?.academy || 2)) * (p.age <= 20 ? 1.3 : 1))) { p.ovr++; p.value = playerValue(p.ovr, p.age, p.pot); }
    }
    for (let i = 0; i < gf; i++) { const sc = rng.weighted(xi, p => ({ ST: 5, RW: 3, LW: 3, CAM: 2.5, CM: 1.2 }[p.pos] || 0.4)); sc.bs.g++; const as = rng.pick(xi.filter(p => p !== sc)); if (as) as.bs.a++; }
    u.bLast = { w: state.week, gf, ga };
  }
  const bTeamWages = state => (state.user.bteam || []).reduce((s, p) => s + (p.wage || 0), 0);

  // ═════════════ Desarrollo individual: reconversión de posición, rasgos y atributos ═════════════
  const DEV_KINDS = { retrain: 'Reconvertir a otra posición', trait: 'Aprender un rasgo', attr: 'Mejorar atributos' };
  const ATTR_FOCUS = { finishing: ['Definición', ['fin', 'lon', 'com']], passing: ['Pase y visión', ['pas', 'vis', 'fir']], dribbling: ['Regate', ['dri', 'agi', 'tec']], defending: ['Defensa', ['tck', 'mar', 'posi']],
    aerial: ['Juego aéreo', ['hea', 'jum', 'str']], physical: ['Físico', ['pac', 'acc', 'sta']], mental: ['Mentalidad', ['dec', 'ant', 'cnc']], setpieces: ['Balón parado', ['fk', 'pen', 'cro']], goalkeeping: ['Portería', ['ref', 'ovo', 'han']] };
  function setDevPlan(state, pid, plan) {
    const p = state.teams[state.userTeamId].squad.find(x => x.id === pid);
    if (!p) return { status: 'error', msg: 'Jugador no encontrado.' };
    if (!plan || !plan.kind) { delete p.dev; return { status: 'accepted', msg: `${p.name} vuelve al entrenamiento normal.` }; }
    if (plan.kind === 'retrain') {
      if (!Core.POS_COMPAT[plan.to] || plan.to === p.pos || (p.alt || []).includes(plan.to)) return { status: 'error', msg: 'Elige una posición nueva.' };
      if ((plan.to === 'GK') !== (p.pos === 'GK')) return { status: 'error', msg: 'No se puede reconvertir entre portero y jugador de campo.' };
      p.dev = { kind: 'retrain', to: plan.to, prog: 0, since: state.week };
      p.retrain = { to: plan.to, prog: 0 };
      const weeks = Math.ceil(100 / devRate(state, p, 'retrain'));
      return { status: 'accepted', msg: `${p.name} empieza a reconvertirse a ${plan.to}: unas ${weeks} semanas. Mientras tanto ya rinde algo mejor ahí.` };
    }
    if (plan.kind === 'trait') {
      const t = Depth.TRAITS[plan.key];
      if (!t) return { status: 'error', msg: 'Rasgo desconocido.' };
      if (Depth.traitsOf(p).includes(plan.key)) return { status: 'error', msg: `${p.name} ya tiene ese rasgo.` };
      p.dev = { kind: 'trait', key: plan.key, prog: 0, since: state.week };
      return { status: 'accepted', msg: `${p.name} trabaja el rasgo «${t.label}».` };
    }
    if (plan.kind === 'attr') {
      if (!ATTR_FOCUS[plan.focus]) return { status: 'error', msg: 'Elige qué mejorar.' };
      p.dev = { kind: 'attr', focus: plan.focus, prog: 0, since: state.week };
      return { status: 'accepted', msg: `${p.name} se centra en ${ATTR_FOCUS[plan.focus][0].toLowerCase()}.` };
    }
    return { status: 'error', msg: 'Plan no válido.' };
  }
  function devRate(state, p, kind) {
    const u = state.user;
    const base = kind === 'retrain' ? 7 : kind === 'trait' ? 5 : 10;
    const ageF = p.age <= 21 ? 1.35 : p.age <= 25 ? 1.15 : p.age <= 29 ? 1 : p.age <= 32 ? 0.8 : 0.6;
    const coach = staffStars(state, POS_GROUP[p.pos] === 'GK' ? 'gk' : POS_GROUP[p.pos] === 'DEF' ? 'defense' : 'attack');
    return base * ageF * (0.8 + 0.08 * (u.facilities?.training || 2)) * (1 + 0.05 * coach) * (hasX(state, 'gym') ? 1.05 : 1);
  }
  /** Cada semana avanzan los planes de desarrollo. */
  function devWeek(state) {
    const me = state.teams[state.userTeamId];
    const rng = makeRng(`${state.seed}:dev:${state.season}:${state.week}`);
    for (const p of me.squad) {
      const d = p.dev;
      if (!d || p.inj) continue;
      d.prog = Math.min(100, d.prog + devRate(state, p, d.kind) * (0.8 + rng() * 0.4));
      if (d.kind === 'retrain') {
        p.retrain = { to: d.to, prog: d.prog };
        if (d.prog >= 100) { (p.alt ||= []).push(d.to); delete p.retrain; delete p.dev; news(state, 'training', `🔄 ${p.name} ya domina el puesto de ${d.to}`, `Tras ${state.week - d.since} semanas de trabajo, ${p.name} juega como ${d.to} sin penalización. Posiciones: ${[p.pos, ...p.alt].join(', ')}.`, { pid: p.id }); }
      } else if (d.kind === 'trait' && d.prog >= 100) {
        (p.learned ||= []).push(d.key); delete p.dev;
        news(state, 'training', `✨ Nuevo rasgo: ${p.name}`, `${p.name} aprende «${Depth.TRAITS[d.key].icon} ${Depth.TRAITS[d.key].label}». Se notará en los partidos.`, { pid: p.id });
      } else if (d.kind === 'attr' && d.prog >= 100) {
        const keys = ATTR_FOCUS[d.focus][1];
        p.atb ||= {};
        const gained = [];
        for (const k of keys) if ((p.atb[k] || 0) < 12 && rng.chance(0.75)) { const g = rng.int(1, 3); p.atb[k] = (p.atb[k] || 0) + g; gained.push(`${Depth.ATTR_LABEL[k]} +${g}`); }
        d.prog = 0;
        if (gained.length) news(state, 'training', `📈 ${p.name} mejora: ${gained.join(', ')}`, `El trabajo específico de ${ATTR_FOCUS[d.focus][0].toLowerCase()} da resultado. Sigue con el plan o cámbialo desde su ficha.`, { pid: p.id });
      }
    }
  }
  const MAX_INDIV = 3;
  /** Entrenamiento individual: hasta 3 jugadores progresan más rápido (y se cansan algo más). */
  function toggleIndiv(state, pid) {
    const u = state.user; u.indiv ||= [];
    if (u.indiv.includes(pid)) { u.indiv = u.indiv.filter(x => x !== pid); return { ok: true, on: false }; }
    if (u.indiv.length >= MAX_INDIV) return { error: `Máximo ${MAX_INDIV} jugadores con plan individual.` };
    u.indiv.push(pid); return { ok: true, on: true };
  }

  function applySession(state, type) {
    const u = state.user, team = state.teams[state.userTeamId];
    const rng = makeRng(`${state.seed}:sess:${state.season}:${state.week}:${state.day}`);
    const tr = TRAINING.intensity[u.training.intensity];
    const facF = (0.76 + 0.12 * u.facilities.training) * (hasX(state, 'gym') ? 1.08 : 1) * (hasX(state, 'science') ? 1.05 : 1);
    const medF = (0.9 + 0.05 * u.facilities.medical) * (hasX(state, 'pitches') ? 1.1 : 1) * (hasX(state, 'nutri') ? 1.06 : 1) * (1 + 0.03 * staffStars(state, 'fitness'));
    const coachF = p => { const g = POS_GROUP[p.pos]; return 1 + (g === 'GK' ? 0.08 * staffStars(state, 'gk') : g === 'DEF' ? 0.05 * staffStars(state, 'defense') : 0.05 * staffStars(state, 'attack')); };
    let note = '';
    for (const p of team.squad) {
      const playedRecently = p.lastMatchWeek === state.week && state.day - p.lastMatchDay <= 2;
      const staF = 0.75 + Core.staOf(p) / 300;
      const ageF = p.age >= 33 ? 0.8 : p.age >= 30 ? 0.9 : p.age <= 23 ? 1.08 : 1;
      let df = 2; // recuperación natural de cada día
      if (type === 'rest') { df += 10; p.mor = clamp(p.mor + 0.5, 10, 100); }
      else if (type === 'recovery') df += playedRecently ? 11 : 7;
      else if (type === 'physical') df -= 3 / tr.rec;
      else if (type === 'tactical') df -= 0.5;
      else if (type === 'technical') df -= 1.5;
      else if (type === 'group') { df += 3; p.mor = clamp(p.mor + 3, 10, 100); }
      if (df > 0) df *= staF * ageF * medF * tr.rec;
      const indiv = (u.indiv || []).includes(p.id);
      const work = type === 'physical' || type === 'technical' || type === 'tactical';
      if (indiv && work) df -= 1;
      if (!p.inj) p.fit = clamp(p.fit + df, 30, 100);
      // progresión (equivalente a la semanal, repartida en sesiones de trabajo)
      if (!p.inj && p.ovr < p.pot && p.age <= (indiv ? 31 : 29) && work) {
        const base = (p.age <= 21 ? 0.09 : p.age <= 24 ? 0.06 : 0.025) / 3;
        const youthF = type === 'technical' && p.age <= 23 ? 1.6 : 1;
        const focus = u.training.focus, g = POS_GROUP[p.pos];
        const focusF = focus === 'balanced' ? 1 : ((focus === 'attack' && g === 'ATT') || (focus === 'defense' && (g === 'DEF' || g === 'GK')) || (focus === 'youth' && p.age <= 21)) ? 1.6 : 0.7;
        if (rng.chance(base * tr.grow * facF * coachF(p) * youthF * focusF * (indiv ? 1.6 : 1) * (type === 'physical' ? 1.2 : 1))) {
          grow(state, p);
          if (p.ovr >= 75 && rng.chance(0.3)) news(state, 'training', `${p.name} sigue creciendo`, `El cuerpo técnico destaca la evolución de ${p.name} en el entrenamiento: ahora tiene <b>${p.ovr}</b> de media.`);
        }
      }
      if (type === 'physical' && !p.inj && p.fit < 70 && rng.chance(0.006 * tr.inj)) {
        p.inj = rng.int(1, 3);
        news(state, 'medical', 'Lesión en el entrenamiento', `${p.name} se lesiona en la sesión física. Baja de ${p.inj} semana(s).`);
      }
    }
    if (type === 'tactical') { u.tacPrep = Math.min(1.2, (u.tacPrep || 0) + 0.3 * (hasX(state, 'video') ? 1.25 : 1) * (1 + 0.06 * staffStars(state, 'assistant'))); note = 'El equipo trabaja el plan del próximo partido.'; }
    if (type === 'group') { const c = roundMoney(u.revBase * 0.04); u.budget -= c; addExpense(state, 'Actividades de grupo', c); note = `Buen ambiente en el vestuario (coste ${money(c)}).`; }
    return note;
  }

  /**
   * Avanza un día. Devuelve { match } si hoy juega el usuario (la interfaz debe jugarlo) o
   * { endOfWeek: true } cuando se cierra la semana.
   */
  function advanceDay(state) {
    if (state.seasonOver) return { seasonOver: true };
    const wk = beginWeek(state);
    const md = matchDays(state);
    const today = md.find(f => f.day === state.day && wk.pending.some(p => !p.done && p.comp === f.comp));
    if (today) return { match: wk.pending.find(p => !p.done && p.comp === today.comp) };
    const playedToday = wk.pending.some(p => p.done && p.playedDay === state.day);
    // día normal: sesión + vida del club (el día de partido no hay entrenamiento)
    const type = playedToday ? 'match' : (state.user.plan[state.day] || 'rest');
    const note = playedToday ? '' : applySession(state, type);
    const evs = dailyLife(state);
    state.day++;
    if (state.day > 6) { endWeek(state); return { endOfWeek: true, note, events: evs }; }
    return { note, events: evs, session: type };
  }

  /** Lo que pasa entre partidos: eventos con decisión, noticias pequeñas y redes. */
  // ═════════════════════ Mensajes de los jugadores (chat tipo WhatsApp) ═════════════════════
  /** Fecha exacta en que termina el contrato (30 de junio del último año). */
  function contractEnd(state, p) { return `30 jun ${state.season + Math.max(0, p.contract)}`; }
  function chatPush(state, pid, text, opts = {}) {
    const u = state.user;
    const c = ((u.chats ||= {})[pid] ||= { pid, msgs: [], unread: 0 });
    c.msgs.push({ from: 'p', text, s: state.season, w: state.week, d: state.day, options: opts.options || null, kind: opts.kind || 'chat' });
    if (c.msgs.length > 40) c.msgs.splice(0, c.msgs.length - 40);
    c.unread++; c.last = { s: state.season, w: state.week, d: state.day };
  }
  // respuestas posibles por tipo de mensaje: [texto, efecto en la moral, nota]
  const CHAT_REPLIES = {
    minutes: [['Tendrás tu oportunidad pronto, sigue así 💪', 6, ''], ['Tienes que ganártelo en los entrenamientos', -2, 'Respeta la exigencia, pero no le gusta.'], ['Si no estás contento, podemos buscarte una cesión', -6, 'Se lo toma como una invitación a salir.']],
    contract: [['Quiero que sigas, hablemos de renovar ✍️', 8, 'Abre la renovación desde su ficha.'], ['Lo veremos a final de temporada', -3, ''], ['De momento no entra en los planes', -14, 'Empezará a escuchar ofertas.']],
    thanks: [['¡Partidazo! Sigue así 🔥', 4, ''], ['Bien, pero aún puedes dar más', 1, ''], ['👍', 2, '']],
    injury: [['Tranquilo, tómate el tiempo que haga falta 🙏', 5, ''], ['Te necesitamos cuanto antes', -2, 'Intentará volver antes (más riesgo).'], ['Ánimo, crack 💪', 3, '']],
    welcome: [['¡Bienvenido! Aquí vas a ser importante', 6, ''], ['Bienvenido. Trabaja y jugarás', 2, ''], ['👋', 1, '']],
    mood: [['Gracias por avisar, hablaré con el grupo', 4, 'El vestuario se calma un poco.'], ['Que se concentren en jugar', -1, ''], ['Organiza una cena del equipo, yo invito 🍽️', 6, 'Cena de equipo: moral del grupo +2.']],
    bench: [['Fue una decisión táctica, cuento contigo', 4, ''], ['Los que están mejor juegan', -3, ''], ['El próximo partido empiezas tú', 7, 'Se lo ha prometido: espera ser titular.']],
  };
  function chatReply(state, pid, idx) {
    const c = state.user.chats?.[pid];
    const m = c && [...c.msgs].reverse().find(x => x.from === 'p' && x.options && !x.answered);
    if (!m) return { status: 'error', msg: 'No hay nada que responder.' };
    const opt = (CHAT_REPLIES[m.kind] || [])[idx];
    if (!opt) return { status: 'error', msg: 'Respuesta no válida.' };
    const p = state.teams[state.userTeamId].squad.find(x => x.id === pid);
    m.answered = idx;
    c.msgs.push({ from: 'me', text: opt[0], s: state.season, w: state.week, d: state.day });
    if (p) {
      p.mor = clamp(p.mor + opt[1], 10, 100);
      if (m.kind === 'mood' && idx === 2) { state.teams[state.userTeamId].squad.forEach(x => { x.mor = clamp(x.mor + 2, 10, 100); }); state.user.budget -= 3000; }
      if (m.kind === 'contract' && idx === 2 && !state.user.listed.includes(pid)) state.user.listed.push(pid);
      if (m.kind === 'bench' && idx === 2) p._promised = state.week + 1;
      if (m.kind === 'injury' && idx === 1 && p.inj > 1) { p.inj--; p.fit = Math.max(50, p.fit - 10); }
      const back = opt[1] >= 5 ? ['🙏🙏', 'Gracias míster, no le fallaré 💪', '¡Vamos! 🔥', 'Eso quería oír ❤️'] : opt[1] <= -5 ? ['Ok.', 'Entendido…', '😐', 'Vale, míster.'] : ['👍', 'Ok, míster', 'Entendido 👌'];
      c.msgs.push({ from: 'p', text: back[Core.hashString(pid + state.week) % back.length], s: state.season, w: state.week, d: state.day });
    }
    return { status: 'accepted', msg: opt[2] || 'Mensaje enviado.' };
  }
  function chatRead(state, pid) { const c = state.user.chats?.[pid]; if (c) c.unread = 0; }
  function chatList(state) {
    const sq = state.teams[state.userTeamId].squad;
    return Object.values(state.user.chats || {}).map(c => ({ ...c, p: sq.find(x => x.id === c.pid) })).filter(c => c.p)
      .sort((a, b) => ((b.last?.s || 0) * 400 + (b.last?.w || 0) * 7 + (b.last?.d || 0)) - ((a.last?.s || 0) * 400 + (a.last?.w || 0) * 7 + (a.last?.d || 0)));
  }
  /** Mensajes que mandan los jugadores durante la semana. */
  function weeklyChats(state) {
    const me = state.teams[state.userTeamId], u = state.user;
    const rng = makeRng(`${state.seed}:chat:${state.season}:${state.week}`);
    const avg = teamStrength(me);
    const recent = pid => { const c = u.chats?.[pid]; return c?.last && c.last.s === state.season && state.week - c.last.w < 3; };
    const first = p => p.name.split(' ')[0];
    let sent = 0;
    const send = (p, text, kind) => { if (sent >= 3 || recent(p.id)) return; chatPush(state, p.id, text, { kind, options: !!CHAT_REPLIES[kind] }); sent++; };
    // contrato que acaba (importantes)
    for (const p of me.squad.filter(x => x.contract <= 1 && x.ovr >= avg - 2 && !x.loan && x._askedContract !== state.season)) {
      p._askedContract = state.season;
      send(p, `Míster, ¿tiene un minuto? Mi contrato termina el ${contractEnd(state, p)} y mi agente me pregunta qué planes tiene el club conmigo. A mí me gustaría seguir 🙏`, 'contract');
    }
    // pocos minutos
    const playing = new Set(u.xi);
    for (const p of me.squad.filter(x => !playing.has(x.id) && !x.inj && x.ovr >= avg - 3 && x.mor < 60 && x.age >= 20)) {
      if (rng.chance(0.35)) send(p, rng.pick([`Hola míster. Llevo semanas sin jugar y siento que puedo aportar. ¿Qué tengo que hacer para tener minutos?`, `Míster, perdone que le escriba. Estoy entrenando a tope y no entro ni en la convocatoria… ¿cuenta conmigo?`]), 'minutes');
    }
    // figura del último partido
    const lastRep = Object.values(state.reports || {}).filter(r => r.week === state.week - 1 && (r.h === me.id || r.a === me.id)).at(-1);
    const motm = lastRep && me.squad.find(x => x.id === lastRep.motm);
    if (motm && rng.chance(0.6)) send(motm, rng.pick([`¡Qué partido, míster! Gracias por la confianza 🙌`, `Feliz por el equipo 💪 Seguimos.`, `Ese partido va para mi familia ❤️ ¡Gracias por creer en mí!`]), 'thanks');
    // lesionados
    for (const p of me.squad.filter(x => x.inj >= 3 && !x._injMsg)) { p._injMsg = state.week; send(p, `Míster, ya hablé con los médicos: ${p.inj} semanas fuera 😞 Voy a trabajar para volver cuanto antes.`, 'injury'); }
    for (const p of me.squad.filter(x => !x.inj && x._injMsg)) delete p._injMsg;
    // capitán: ambiente del vestuario
    const cap = me.squad.find(x => x.id === u.captain);
    const mor = me.squad.reduce((a, x) => a + x.mor, 0) / me.squad.length;
    if (cap && mor < 50 && rng.chance(0.5)) send(cap, `Míster, le escribo como capitán: el vestuario está tocado después de los últimos resultados. Habría que hacer algo para levantar al grupo.`, 'mood');
    // fichajes recientes
    for (const t of state.transfers.filter(x => x.to === me.name && x.s === state.season && x.w === state.week - 1)) {
      const p = me.squad.find(x => x.id === t.pid);
      if (p) send(p, `¡Hola míster! Ya instalado en la ciudad 😄 Con muchas ganas de empezar. Lo que necesite, aquí estoy.`, 'welcome');
    }
    // promesas incumplidas
    for (const p of me.squad.filter(x => x._promised && state.week > x._promised)) {
      const played = Object.values(state.reports || {}).some(r => r.week === p._promised && r.ratings?.[p.id] != null);
      delete p._promised;
      if (!played) { p.mor = clamp(p.mor - 12, 10, 100); chatPush(state, p.id, 'Míster, me dijo que iba a ser titular y ni jugué. Así es difícil confiar… 😤', { kind: 'chat' }); }
      else chatPush(state, p.id, '¡Gracias por cumplir, míster! 🙌', { kind: 'chat' });
    }
    // suplente en un partido grande
    if (lastRep) {
      const benched = me.squad.filter(x => !playing.has(x.id) && x.ovr >= avg + 2 && !x.inj && !x.sus);
      if (benched[0] && rng.chance(0.5)) send(benched[0], `Míster, con todo respeto: no entiendo por qué no jugué el último partido. Me siento al 100%.`, 'bench');
    }
    // charla informal
    if (sent === 0 && rng.chance(0.35)) {
      const p = rng.pick(me.squad);
      chatPush(state, p.id, rng.pick([`Míster, ¿mañana entrenamos a la misma hora? ⏰`, `Le paso el vídeo del rival que estuve mirando 📹 Creo que por la banda izquierda sufren.`, `¡Buenos días! Hoy me siento genial ⚡`, `Míster, ¿podría salir antes el jueves? Es el cumpleaños de mi hija 🎂`]), { kind: 'chat' });
    }
  }
  /** Informe semanal del preparador: sesiones, mejoras, físico, compenetración y cantera. */
  function trainingReport(state) {
    const u = state.user, me = state.teams[state.userTeamId];
    const wk = state.week - 1;
    const plan = u.plan || [];
    const cnt = k => plan.filter(x => x === k).length;
    const ups = (u.growLog || []).filter(x => x.s === state.season && x.w === wk);
    const avgFit = Math.round(me.squad.reduce((a, p) => a + p.fit, 0) / me.squad.length);
    const fam = familiarity(state);
    const ac = (u.academy || []).filter(y => y._grew === wk);
    if (!ups.length && wk % 2) return; // una semana sin novedades no merece correo
    news(state, 'training', `📋 Informe de entrenamiento · semana del ${fmtDate(state, wk, 0)}`,
      `<b>Sesiones</b>: ${cnt('tactical')} táctica · ${cnt('technical')} técnica · ${cnt('physical')} física · ${cnt('recovery')} recuperación · ${cnt('rest')} descanso${u.trainFocus ? ` · trabajo táctico: <b>${TAC_FOCUS[u.trainFocus]}</b>${cnt('tactical') ? '' : ' (sin sesión táctica no tiene efecto)'}` : ''}<br>`
      + `<b>Intensidad</b>: ${TRAINING.intensity[u.training.intensity].label} · <b>Físico medio</b>: ${avgFit}% · <b>Compenetración con el ${u.formation}</b>: ${fam}%${fam < 60 ? ' (todavía cuesta: los jugadores rinden algo menos)' : fam >= 85 ? ' (automatismos perfectos)' : ''}<br><br>`
      + (ups.length ? `<b>🆙 Han mejorado</b>: ${ups.map(x => `${x.name} → ${x.ovr}`).join(', ')}<br>` : '<b>Sin mejoras de media esta semana.</b><br>')
      + (ac.length ? `<b>🌱 Cantera</b>: progresan ${ac.map(y => `${y.name} (${y.ovr})`).join(', ')}<br>` : '')
      + (avgFit < 78 ? '<br>⚠️ El equipo llega cansado: programa recuperación o baja la intensidad.' : ''),
      { actions: [{ label: '🏋️ Ir a Entrenamiento', act: 'nav', id: 'training' }] });
  }
  /** Recordatorio de contratos que vencen (correo con acciones). */
  function contractReminder(state) {
    const me = state.teams[state.userTeamId];
    const exp = me.squad.filter(p => p.contract <= 1 && !p.loan).sort((a, b) => b.ovr - a.ovr);
    if (!exp.length) return;
    news(state, 'board', `⏳ Contratos que vencen el 30 jun ${state.season + 1}`,
      `Estos jugadores terminan contrato al final de la temporada y podrán irse gratis si no renuevan:<br><br>${exp.map(p => `• <b>${p.name}</b> (${p.pos}, ${p.age} años, media ${p.ovr}) · cobra ${money(p.wage)}/sem · vence el <b>${contractEnd(state, p)}</b>`).join('<br>')}<br><br>Consejo: renueva pronto a los importantes; cuanto más se acerque la fecha, más pedirán.`,
      { actions: exp.slice(0, 5).map(p => ({ label: `✍️ Renovar a ${p.name.split(' ').slice(-1)[0]}`, act: 'renew', id: p.id })) });
  }

  /** Informes de la semana en la bandeja: parte médico, previa del rival, taquilla, ojeadores, cumpleaños y directiva. */
  function weeklyReports(state) {
    if (state.seasonOver) return;
    const me = state.teams[state.userTeamId], u = state.user;
    const rng = makeRng(`${state.seed}:wrep:${state.season}:${state.week}`);
    const POS = { GK: 'POR', RB: 'LD', CB: 'DFC', LB: 'LI', CDM: 'MCD', CM: 'MC', CAM: 'MCO', RW: 'ED', LW: 'EI', ST: 'DC' };
    try { academyWeek(state); devWeek(state); bTeamWeek(state); } catch (e) { console.warn('cantera/desarrollo/filial', e); }
    try { checkAchievements(state); } catch (e) { console.warn('logros', e); }
    try { dressingWeek(state); contractsWeek(state); boardWeek(state); } catch (e) { console.warn('vestuario/contratos/directiva', e); }
    try { familiarWeek(state); trainingReport(state); } catch (e) { console.warn('entreno', e); }
    try { weeklyChats(state); } catch (e) { console.warn('chats', e); }
    try { intlWeek(state); } catch (e) { console.warn('selecciones', e); }
    if (state.week === 2 || state.week % 8 === 0) contractReminder(state);
    { const tw = transferWindow(state); if (tw.open && tw.closesIn === 1) news(state, 'transfer', `⏰ Última semana del ${tw.name.toLowerCase()}`, `El mercado cierra al terminar esta jornada. Si te falta un refuerzo o quieres vender a alguien, es ahora: los clubes se mueven mucho en las últimas horas y llegan ofertas de última hora.`, { actions: [{ label: '🔁 Ir al mercado', act: 'nav', id: 'market' }] }); }
    { const fw = fifaWindow(state, state.week + 1); if (fw) news(state, 'world', `🌍 La semana que viene: ${fw.label.toLowerCase()}`, `Tras la próxima jornada llega el parón de selecciones. Tus internacionales viajarán a sus países y volverán con menos físico. Puedes ver quién tiene opciones de ser convocado en Premios → Selecciones.`, { actions: [{ label: '🌍 Selecciones', act: 'nav-awards', id: 'intl' }] }); }
    // 🏥 parte médico
    const inj = me.squad.filter(p => p.inj > 0), tired = me.squad.filter(p => !p.inj && p.fit < 72).sort((a, b) => a.fit - b.fit);
    if (inj.length || tired.length >= 3) {
      news(state, 'medical', `🏥 Parte médico · ${fmtDate(state, state.week, 0)}`,
        (inj.length ? `<b>Lesionados (${inj.length})</b><br>${inj.map(p => `• ${p.name} (${POS[p.pos]}) — baja ${p.inj} semana(s), vuelve hacia el ${fmtDate(state, state.week + p.inj, 0)}`).join('<br>')}<br><br>` : '<b>Sin lesionados.</b><br><br>')
        + (tired.length ? `<b>Cansados</b> (riesgo de lesión si juegan): ${tired.slice(0, 6).map(p => `${p.name} ${Math.round(p.fit)}%`).join(', ')}.<br>Recomendación: rotar o programar descanso en Entrenamiento.` : ''),
        { actions: [{ label: '🏋️ Ir a Entrenamiento', act: 'nav', id: 'training' }, { label: '📋 Revisar el once', act: 'nav', id: 'tactics' }] });
    }
    // 🔎 previa del próximo rival y 🎟️ taquilla
    const fx = userWeekFixtures(state)[0];
    if (fx) {
      const home = fx.h === me.id, opp = state.teams[home ? fx.a : fx.h];
      if (opp) {
        const day = (matchDays(state).find(m => m.comp === fx.comp) || {}).day ?? 5;
        const top = opp.squad.slice().sort((a, b) => (b.s.g - a.s.g) || (b.ovr - a.ovr))[0];
        const key = opp.squad.slice().sort((a, b) => b.ovr - a.ovr).slice(0, 3);
        const oppLg = opp.leagueId && state.leagues[opp.leagueId];
        const row = oppLg ? computeTable(state, opp.leagueId).findIndex(r => r.id === opp.id) + 1 : 0;
        const form = opp.leagueId ? recentForm(state, opp.id).join('') : '';
        let txt = `<b>${fx.compName} · ${fx.label}</b> — ${fmtDate(state, state.week, day, true)}, ${home ? 'en casa' : `en ${opp.stadium?.name || 'su estadio'}`}.<br><br>`
          + `<b>📋 Informe del rival: ${opp.name}</b><br>Media del equipo: <b>${teamStrength(opp).toFixed(1)}</b> (nosotros ${teamStrength(me).toFixed(1)}) · Formación habitual: ${opp.formation || '4-4-2'}`
          + `${row ? ` · ${row}º en ${oppLg.name}` : ''}${form ? ` · Racha: ${form}` : ''}<br>`
          + `Peligro: ${key.map(p => `<b>${p.name}</b> (${POS[p.pos]}, ${p.ovr})`).join(', ')}${top?.s.g ? ` · Goleador: ${top.name} (${top.s.g} goles)` : ''}.<br>`;
        const diff = teamStrength(opp) - teamStrength(me);
        txt += `<i>Cuerpo técnico:</i> ${diff > 3 ? 'rival superior; conviene una mentalidad prudente y salir a la contra.' : diff < -3 ? 'somos favoritos: presión alta y dominar la posesión.' : 'partido igualado; el medio campo decidirá.'}`;
        if (home && !fx.cup) {
          const comp = 'league', est = matchdayEstimate(state, comp, opp.id);
          txt += `<br><br><b>🎟️ Taquilla</b>: se esperan <b>${est.att.toLocaleString('es')}</b> espectadores (${Math.round(est.occ * 100)}%)${est.occ >= 0.97 ? ' — <b>¡entradas agotadas!</b>' : ''} · recaudación estimada ${money(est.revenue)}.`;
        }
        news(state, 'match', `🔎 Previa: ${home ? `${me.name} - ${opp.name}` : `${opp.name} - ${me.name}`}`, txt, { league: state.userLeagueId });
      }
    }
    // 🕵️ ojeadores cada 3 semanas: refuerzo para el puesto más flojo
    if (state.week % 3 === 1) {
      const groups = ['GK', 'DEF', 'MID', 'ATT'].map(g => { const l = me.squad.filter(p => POS_GROUP[p.pos] === g).sort((a, b) => b.ovr - a.ovr); return { g, v: l.length ? l.slice(0, g === 'GK' ? 1 : g === 'DEF' ? 4 : 3).reduce((a, p) => a + p.ovr, 0) / Math.min(l.length, g === 'GK' ? 1 : g === 'DEF' ? 4 : 3) : 0 }; }).sort((a, b) => a.v - b.v);
      const weak = groups[0];
      const res = searchMarket(state, { pos: weak.g === 'GK' ? 'GK' : weak.g, minOvr: Math.round(weak.v + 2), maxPrice: Math.max(2e5, u.budget), limit: 40 })
        .filter(x => x.team?.id !== me.id).slice(0, 25);
      const picks = res.sort(() => rng() - 0.5).slice(0, 3);
      if (picks.length) news(state, 'scout', `🕵️ Informe de ojeadores: refuerzos para ${{ GK: 'la portería', DEF: 'la defensa', MID: 'el medio campo', ATT: 'el ataque' }[weak.g]}`,
        `Nuestra línea más floja es ${{ GK: 'la portería', DEF: 'la defensa', MID: 'el medio campo', ATT: 'el ataque' }[weak.g]} (media ${weak.v.toFixed(1)}). Opciones dentro del presupuesto:<br><br>`
        + picks.map(x => `• <b>${x.p.name}</b> (${POS[x.p.pos]}, ${x.p.age} años) · media ${x.p.ovr}, potencial ${x.p.pot} · ${x.team ? x.team.name : 'agente libre'} · precio aprox. ${money(x.price)} · pediría ${money(wageDemand(state, x.p))}/sem`).join('<br>'),
        { pid: picks[0].p.id, actions: picks.map(x => ({ label: `🔎 Ver a ${x.p.name.split(' ').slice(-1)[0]}`, act: 'player', id: x.p.id })) });
    }
    // 🎂 cumpleaños
    for (const p of me.squad) {
      if (Core.hashString(`bday:${p.id}`) % 40 !== state.week) continue;
      p.mor = clamp(p.mor + 3, 10, 100);
      news(state, 'club', `🎂 ${p.name} cumple ${p.age + 1} años`, `El vestuario le canta el cumpleaños feliz a ${p.name} tras el entrenamiento. Moral +3.`);
      try { post(state, { author: me.name, handle: '@' + (me.short || me.name).replace(/\s+/g, ''), avatar: '🎂', kind: 'club', situation: 'club', text: `🎂 ¡Feliz cumpleaños, ${p.name}! ${p.age + 1} años. ¡Que lo celebre con goles! 🎉` }); } catch (e) { /* opcional */ }
    }
    // 👔 directiva: valoración a fin de mes
    const m0 = dateOf(state, state.week - 1, 3).getUTCMonth(), m1 = dateOf(state, state.week, 3).getUTCMonth();
    if (m0 !== m1 && state.week > 2) {
      const sit = clubSituation(state);
      const goals = (u.goals || []).map(g => `• ${g.text}${g.progress ? ` — ${g.progress}` : ''}`).join('<br>');
      const hist = u.finances.history.slice(-4), net = hist.reduce((a, h) => a + h.inc - h.exp, 0);
      news(state, 'board', `👔 Valoración mensual de la directiva`, `Confianza: <b>${Math.round(u.boardConf)}%</b> · Situación del club: <b>${sit.score}/100</b><br>${sitTxt(sit)}<br><br>`
        + `<b>Objetivo</b>: ${u.objective?.text || '—'}<br>${goals ? `${goals}<br>` : ''}<br><b>Economía del mes</b>: ${net >= 0 ? 'superávit' : 'déficit'} de ${money(Math.abs(net))} · presupuesto ${money(u.budget)}.<br><br>`
        + `<i>${u.boardConf >= 70 ? 'La directiva está encantada con tu trabajo.' : u.boardConf >= 45 ? 'La directiva confía en ti, pero espera mejoras.' : 'La directiva empieza a impacientarse. Necesitamos resultados.'}</i>`);
    }
  }

  function dailyLife(state) {
    const rng = makeRng(`${state.seed}:day:${state.season}:${state.week}:${state.day}`);
    const out = [];
    // las decisiones llegan sobre todo entre semana (martes a jueves)
    const midweek = state.day >= 1 && state.day <= 3;
    if (rng.chance(midweek ? 0.24 : 0.08)) { const e = randomEvent(state, rng); if (e) out.push(e); }
    else if (rng.chance(0.2)) { const f = flavorEvent(state, rng); if (f) out.push(f); }
    if (rng.chance(0.5)) chatter(state, rng);
    return out;
  }

  // ═════════════════════ El diario: portada, premios y actualidad ═════════════════════
  const COACH_FIRST = ['Carlos', 'Luis', 'Jorge', 'Martín', 'Diego', 'Andrés', 'Pablo', 'Sergio', 'Ricardo', 'Fabián', 'Hernán', 'Gustavo'];
  const COACH_LAST = ['Ramírez', 'Ortega', 'Benítez', 'Salazar', 'Quintero', 'Paredes', 'Villalba', 'Arias', 'Montoya', 'Ferrer', 'Cabrera', 'Rossi'];

  function coachName(t) {
    if (!t.coach) { const r = makeRng('coach:' + t.id); t.coach = `${r.pick(COACH_FIRST)} ${r.pick(COACH_LAST)}`; }
    return t.coach;
  }
  /** Jugadores que jugaron esta semana en una liga, con su nota. */
  function weekPerformers(state, leagueId) {
    const out = [];
    for (const tid of state.leagues[leagueId].teamIds) for (const p of state.teams[tid].squad) if (p.wk && p.wk.w === state.week) out.push({ p, team: state.teams[tid], rt: p.wk.rt, g: p.wk.g, a: p.wk.a });
    return out.sort((a, b) => b.rt - a.rt || b.g - a.g);
  }
  function teamOfWeek(state, leagueId) {
    const perf = weekPerformers(state, leagueId);
    const need = { GK: 1, DEF: 4, MID: 3, ATT: 3 };
    const xi = [];
    for (const x of perf) { const g = POS_GROUP[x.p.pos]; if (need[g] > 0) { need[g]--; xi.push(x); } if (xi.length === 11) break; }
    const order = { GK: 0, DEF: 1, MID: 2, ATT: 3 };
    return xi.sort((a, b) => order[POS_GROUP[a.p.pos]] - order[POS_GROUP[b.p.pos]]);
  }

  function buildIssue(state, reports) {
    const rng = makeRng(`${state.seed}:issue:${state.season}:${state.week}`);
    const me = state.teams[state.userTeamId];
    const items = [];
    const add = (o) => items.push({ prio: 1, ...o });
    const ulg = state.leagues[state.userLeagueId];

    // 1) tu partido
    for (const r of reports) {
      const home = r.h === me.id, my = home ? r.hg : r.ag, op = home ? r.ag : r.hg;
      const opp = state.teams[home ? r.a : r.h];
      const pw = r.pens ? (home ? r.pens[0] > r.pens[1] : r.pens[1] > r.pens[0]) : null;
      const res = pw === true ? 'PW' : pw === false ? 'PL' : my > op ? 'W' : my < op ? 'L' : 'D';
      const pens = r.pens ? `${home ? r.pens[0] : r.pens[1]}-${home ? r.pens[1] : r.pens[0]}` : '';
      const motm = me.squad.find(p => p.id === r.motm);
      const T = {
        W: [`${me.name} vence a ${opp.name} y sigue soñando`, `Noche feliz para ${me.name}: ${my}-${op} ante ${opp.name}`, `${motm ? motm.name.split(' ').pop() + ' guía' : 'Triunfo'} de ${me.name} ante ${opp.name}`],
        L: [`Golpe para ${me.name}: cae ${op}-${my} ante ${opp.name}`, `${opp.name} castiga a ${me.name}`, `Noche para olvidar: ${me.name} pierde con ${opp.name}`],
        D: [`Reparto de puntos entre ${me.name} y ${opp.name}`, `${me.name} no pasa del empate ante ${opp.name}`],
        PW: [`¡Desde los once metros! ${me.name} elimina a ${opp.name} en los penaltis`, `${me.name} sobrevive a la tanda ante ${opp.name} (${pens})`],
        PL: [`Cruel adiós: ${me.name} cae en los penaltis ante ${opp.name}`, `La lotería castiga a ${me.name}: ${opp.name} gana la tanda ${pens}`],
      };
      add({ type: 'mine', prio: 5, title: rng.pick(T[res]), body: `${r.compName} · ${r.label}. ${my}-${op}${pens ? ` (pen. ${pens})` : ''}. ${motm ? `Figura: ${motm.name} (${r.ratings[motm.id]}).` : ''}`, teamId: me.id, report: r.key });
    }

    // 2) cada liga: líder, goleada, sorpresa, jugador de la jornada
    for (const lg of Object.values(state.leagues)) {
      const rIdx = lg.round - 1; if (rIdx < 0) continue;
      const round = lg.fixtures[rIdx] || [];
      const intl = lg.id !== state.userLeagueId;
      const table = computeTable(state, lg.id);
      for (const m of round) {
        if (!m.r) continue;
        const H = state.teams[m.h], A = state.teams[m.a];
        const diff = m.r.hg - m.r.ag;
        const winner = diff > 0 ? H : diff < 0 ? A : null, loser = diff > 0 ? A : diff < 0 ? H : null;
        if (winner && loser && loser.rep - winner.rep >= 2 && winner.id !== state.userTeamId && loser.id !== state.userTeamId) add({ type: 'upset', prio: intl ? 2 : 3, league: lg.id, title: `¡Sorpresa en ${lg.name}! ${winner.name} tumba a ${loser.name}`, body: `${H.name} ${m.r.hg}-${m.r.ag} ${A.name}. Nadie lo esperaba.`, teamId: winner.id });
        else if (Math.abs(diff) >= 4) add({ type: 'rout', prio: intl ? 1 : 2, league: lg.id, title: `Exhibición: ${winner.name} golea ${Math.max(m.r.hg, m.r.ag)}-${Math.min(m.r.hg, m.r.ag)} a ${loser.name}`, body: `Jornada ${lg.round} de ${lg.name}.`, teamId: winner.id });
      }
      if (table[0]?.p) add({ type: 'leader', prio: intl ? 1 : 2, league: lg.id, title: `${state.teams[table[0].id].name} lidera ${lg.name}`, body: `${table[0].pts} puntos tras ${table[0].p} jornadas. Le sigue ${state.teams[table[1].id].name} con ${table[1].pts}.`, teamId: table[0].id });
      const best = weekPerformers(state, lg.id)[0];
      if (best && !intl) add({ type: 'potw', prio: 3, league: lg.id, title: `${best.p.name}, jugador de la jornada`, body: `${best.team.name} · nota ${best.rt}${best.g ? ` · ${best.g} gol(es)` : ''}${best.a ? ` · ${best.a} asist.` : ''}.`, teamId: best.team.id, pid: best.p.id });

      // destituciones en equipos de la IA en crisis
      for (const row of table) {
        const t = state.teams[row.id];
        if (t.id === me.id || row.form.length < 5 || t.sacked === state.season) continue;
        const losses = row.form.slice(-5).filter(x => x === 'L').length;
        if (losses >= 4 && table.indexOf(row) >= table.length * 0.6 && rng.chance(0.5)) {
          t.sacked = state.season;
          const coach = `${rng.pick(COACH_FIRST)} ${rng.pick(COACH_LAST)}`;
          t.squad.forEach(p => { p.mor = clamp(p.mor + 12, 10, 100); });
          const old = coachName(t); t.coach = coach;
          add({ type: 'sacked', prio: intl ? 2 : 4, league: lg.id, title: `${t.name} destituye a ${old}`, body: `Tras ${losses} derrotas en las últimas 5 jornadas, el club confía el banquillo a ${coach}. El vestuario recibe al nuevo técnico con ilusión.`, teamId: t.id });
          news(state, 'world', `${t.name} cambia de entrenador`, `${coach} es el nuevo técnico de ${t.name} tras una racha de ${losses} derrotas.`, { league: lg.id });
        }
      }
    }

    // 3) Pichichi de tu liga
    const sc = leagueLeaders(state, ulg.id, 'g', 3);
    if (sc.length && sc[0].value >= 3) add({ type: 'scorers', prio: 2, league: ulg.id, title: `Carrera por el Pichichi: ${sc[0].p.name} manda con ${sc[0].value}`, body: sc.map((x, i) => `${i + 1}. ${x.p.name} (${x.team.name}) ${x.value}`).join(' · '), teamId: sc[0].team.id, pid: sc[0].p.id });

    // 4) fichajes importantes de la semana
    for (const tr of state.transfers.filter(t => t.s === state.season && t.w === state.week && t.fee).sort((a, b) => b.fee - a.fee).slice(0, 2)) {
      add({ type: 'transfer', prio: tr.to === me.name || tr.from === me.name ? 4 : 2, title: `${tr.name} ficha por ${tr.to}`, body: `Traspaso de ${money(tr.fee)} desde ${tr.from}.` });
    }

    // 5) copas: finales y campeones de la semana
    for (const cup of Object.values(state.cups || {})) {
      if (cup.champion && cup.doneWeek === undefined) {
        cup.doneWeek = state.week;
        add({ type: 'cup', prio: cup.champion === me.id ? 5 : cup.type === 'continental' || cup.type === 'world' ? 3 : 2, title: `${state.teams[cup.champion]?.name || 'Un club'} conquista la ${cup.name}`, body: cup.runnerUp ? `Venció en la final a ${state.teams[cup.runnerUp]?.name}.` : '', teamId: cup.champion });
      }
    }

    // 6) premios del mes (cada 4 semanas)
    const awards = [];
    if (state.week > 0 && (state.week + 1) % 4 === 0) {
      const perf = {};
      for (const tid of ulg.teamIds) for (const p of state.teams[tid].squad) if (p.form?.length >= 3) perf[p.id] = { p, team: state.teams[tid], avg: p.form.slice(-4).reduce((a, b) => a + b, 0) / Math.min(4, p.form.length) };
      const list = Object.values(perf).sort((a, b) => b.avg - a.avg);
      const pom = list[0], young = list.find(x => x.p.age <= 21);
      // entrenador del mes: más puntos en las últimas 4 jornadas
      const pts = {};
      for (let k = Math.max(0, ulg.round - 4); k < ulg.round; k++) for (const m of ulg.fixtures[k] || []) {
        if (!m.r) continue;
        pts[m.h] = (pts[m.h] || 0) + (m.r.hg > m.r.ag ? 3 : m.r.hg === m.r.ag ? 1 : 0);
        pts[m.a] = (pts[m.a] || 0) + (m.r.ag > m.r.hg ? 3 : m.r.hg === m.r.ag ? 1 : 0);
      }
      const coachTeam = Object.entries(pts).sort((a, b) => b[1] - a[1])[0];
      if (pom) awards.push({ kind: 'Jugador del mes', name: pom.p.name, teamId: pom.team.id, detail: `nota media ${pom.avg.toFixed(2)}`, pid: pom.p.id });
      if (young) awards.push({ kind: 'Joven del mes', name: young.p.name, teamId: young.team.id, detail: `${young.p.age} años · nota ${young.avg.toFixed(2)}`, pid: young.p.id });
      if (coachTeam) {
        const ct = state.teams[coachTeam[0]];
        const mine = ct.id === me.id;
        awards.push({ kind: 'Entrenador del mes', name: mine ? state.metadata.managerName : coachName(ct), teamId: ct.id, detail: `${coachTeam[1]} puntos de 12` });
        if (mine) {
          state.user.boardConf = clamp(state.user.boardConf + 5, 0, 100);
          state.user.fans = clamp(state.user.fans + 3, 5, 100);
          news(state, 'award', '🏅 ¡Eres el entrenador del mes!', `La liga te premia por sumar ${coachTeam[1]} de 12 puntos posibles. La directiva y la afición están encantadas.`, { league: ulg.id });
        }
      }
      for (const a of awards) if (a.pid) { const pl = findPlayer(state, a.pid)?.p; if (pl) pl.mor = clamp(pl.mor + 6, 10, 100); }
      if (awards.length) add({ type: 'awards', prio: 4, league: ulg.id, title: `Premios del mes en ${ulg.name}: ${awards[0].name}, el mejor`, body: awards.map(a => `${a.kind}: ${a.name}`).join(' · ') });
    }

    items.sort((a, b) => b.prio - a.prio || rng() - 0.5);
    const issue = { s: state.season, w: state.week, items: items.slice(0, 14), tow: teamOfWeek(state, ulg.id).map(x => ({ pid: x.p.id, name: x.p.name, pos: x.p.pos, teamId: x.team.id, rt: x.rt })), awards };
    state.press = (state.press || []).concat(issue).slice(-10);
    return issue;
  }

  // ═════════════════════ Vestuario: personalidad y charlas ═════════════════════
  const PERS = ['Tranquilo', 'Temperamental', 'Sensible', 'Líder', 'Profesional'];
  const persOf = p => p.pers || (p.pers = PERS[Core.hashString(String(p.id)) % PERS.length]);
  const TALKS = {
    pre: [
      { id: 'motivate', label: '🔥 Motivar', desc: '¡Salid a comeros el campo!' },
      { id: 'demand', label: '😤 Exigir', desc: 'Hoy no valen excusas: quiero los tres puntos.' },
      { id: 'calm', label: '🧘 Tranquilizar', desc: 'Jugad sin presión, disfrutad.' },
      { id: 'trust', label: '🤝 Confianza', desc: 'Confío en vosotros, sois mejores de lo que creéis.' },
      { id: 'none', label: '🤐 Sin charla', desc: 'Dejar que el equipo se concentre solo.' },
    ],
    half: [
      { id: 'praise', label: '👏 Elogiar', desc: '¡Gran primera parte, seguid así!' },
      { id: 'demand', label: '😤 Exigir más', desc: 'Esto no es suficiente, quiero más intensidad.' },
      { id: 'calm', label: '🧘 Calma', desc: 'Mantened la cabeza fría.' },
      { id: 'motivate', label: '🔥 Motivar', desc: '¡Es nuestra noche, vamos a por ello!' },
      { id: 'angry', label: '💢 Bronca', desc: 'Golpe en la mesa: lo que estoy viendo es inaceptable.' },
    ],
    full: [
      { id: 'praise', label: '👏 Felicitar', desc: 'Orgulloso del equipo.' },
      { id: 'critic', label: '😠 Criticar', desc: 'Así no podemos seguir.' },
      { id: 'calm', label: '😐 Neutral', desc: 'A pensar ya en el siguiente partido.' },
      { id: 'motivate', label: '🔥 Ánimo', desc: 'Levantad la cabeza, la próxima es nuestra.' },
    ],
  };
  // efecto base por fase/charla/situación (W=ganando o favorito, D=igualado, L=perdiendo o inferior)
  const TALK_FX = {
    pre: { motivate: { W: 1, D: 1.5, L: 1.8 }, demand: { W: 1.2, D: 0.8, L: -0.5 }, calm: { W: -0.4, D: 0.6, L: 1.2 }, trust: { W: 0.3, D: 0.9, L: 1.4 }, none: { W: 0, D: 0, L: 0 } },
    half: { praise: { W: 1.4, D: 0.3, L: -1.2 }, demand: { W: -0.3, D: 1.1, L: 1.4 }, calm: { W: 1, D: 0.5, L: -0.2 }, motivate: { W: 0.5, D: 1.3, L: 1.5 }, angry: { W: -1.8, D: 0.3, L: 1.6 } },
    full: { praise: { W: 6, D: 2, L: -3 }, critic: { W: -6, D: -1, L: 2 }, calm: { W: 1, D: 0.5, L: 0 }, motivate: { W: 2, D: 3, L: 4 } },
  };
  const PERS_FX = {
    Tranquilo: { calm: 1.4, angry: 0.3, demand: 0.7, motivate: 0.7 },
    Temperamental: { motivate: 1.5, demand: 1.4, angry: 1.6, calm: 0.4, critic: 1.3 },
    Sensible: { praise: 1.6, trust: 1.6, calm: 1.2, demand: -0.6, angry: -1.2, critic: -1.5 },
    Líder: { demand: 1.5, angry: 1.2, critic: 1.3, motivate: 1.2 },
    Profesional: { demand: 1.2, calm: 1.1, critic: 1.2, praise: 0.8 },
  };

  /**
   * Aplica una charla. phase: pre | half | full. sit: W | D | L.
   * En pre/half da un empujón temporal en el partido (p._talk); en full cambia la moral.
   * Devuelve las reacciones de los jugadores.
   */
  function teamTalk(state, phase, talkId, sit, playerIds) {
    const me = state.teams[state.userTeamId];
    const players = playerIds ? me.squad.filter(p => playerIds.includes(p.id)) : me.squad;
    const bank = TALK_BANK[phase].find(t => t.id === talkId);
    const base = bank?.fx?.[sit] ?? TALK_FX[phase][talkId]?.[sit] ?? (bank ? Math.max(...Object.values(bank.fx)) * 0.5 : 0);
    const rng = makeRng(`${state.seed}:talk:${state.season}:${state.week}:${phase}:${talkId}`);
    const out = [];
    for (const p of players) {
      const mult = PERS_FX[persOf(p)][talkId] ?? PERS_FX2[talkId]?.[persOf(p)] ?? 1;
      let v = base * (base >= 0 ? Math.abs(mult) : 1) * (mult < 0 && base > 0 ? -1 : 1) + rng.normal(0, 0.35);
      if (talkId === 'none') v = rng.normal(0, 0.2);
      if (phase === 'full') {
        p.mor = clamp(p.mor + v, 10, 100);
      } else {
        p._talk = clamp((p._talk || 0) + v * 0.9, -3, 3.5);
        p.mor = clamp(p.mor + v * 0.2, 10, 100);
      }
      const mood = v > 0.6 ? 'up' : v < -0.4 ? 'down' : 'same';
      out.push({ pid: p.id, name: p.name, pers: persOf(p), mood, v: Math.round(v * 10) / 10 });
    }
    out.sort((a, b) => b.v - a.v);
    return out;
  }
  function situation(state, p) {
    if (!p) return 'D';
    const mine = state.teams[state.userTeamId];
    const opp = state.teams[p.h === state.userTeamId ? p.a : p.h];
    const d = teamStrength(mine) - teamStrength(opp) + (p.h === state.userTeamId ? 1 : -1);
    return d > 2.5 ? 'W' : d < -2.5 ? 'L' : 'D';
  }
  function teamMorale(state) {
    const sq = state.teams[state.userTeamId].squad;
    return Math.round(sq.reduce((a, p) => a + p.mor, 0) / sq.length);
  }

  // ═════════════════════ Charlas según el contexto ═════════════════════
  const TALK_BANK = {
    pre: [
      { id: 'motivate', label: '🔥 Motivar', desc: '¡Salid a comeros el campo!', when: () => true, fx: { W: 1, D: 1.5, L: 1.8 } },
      { id: 'demand', label: '😤 Exigir', desc: 'Hoy no valen excusas: quiero los tres puntos.', when: () => true, fx: { W: 1.2, D: 0.8, L: -0.5 } },
      { id: 'calm', label: '🧘 Tranquilizar', desc: 'Jugad sin presión, disfrutad.', when: () => true, fx: { W: -0.4, D: 0.6, L: 1.2 } },
      { id: 'trust', label: '🤝 Confianza', desc: 'Confío en vosotros, sois mejores de lo que creéis.', when: () => true, fx: { W: 0.3, D: 0.9, L: 1.4 } },
      { id: 'nothing', label: '🎲 Nada que perder', desc: 'Nadie espera nada de nosotros. ¡A sorprender!', when: c => c.sit === 'L', fx: { L: 2 } },
      { id: 'respect', label: '🧐 No subestimar', desc: 'Que nadie se confíe: este rival muerde.', when: c => c.sit === 'W', fx: { W: 1.6 } },
      { id: 'final', label: '🏆 Es una final', desc: 'Partidos así definen una carrera. ¡Hoy se gana!', when: c => c.big, fx: { W: 1.4, D: 1.8, L: 1.6 } },
      { id: 'revenge', label: '⚔️ Revancha', desc: 'Nos ganaron la última vez. Hoy se devuelve.', when: c => c.revenge, fx: { W: 1.3, D: 1.6, L: 1.6 } },
      { id: 'none', label: '🤐 Sin charla', desc: 'Dejar que el equipo se concentre solo.', when: () => true, fx: { W: 0, D: 0, L: 0 } },
    ],
    half: [
      { id: 'focus', label: '🎯 No os relajéis', desc: 'El partido no está ganado. Seguid igual de serios.', when: c => c.diff >= 1, fx: { W: 1.3 } },
      { id: 'praise', label: '👏 Elogiar', desc: '¡Gran primera parte, seguid así!', when: c => c.diff >= 0, fx: { W: 1.4, D: 0.3 } },
      { id: 'manage', label: '🧊 Gestionar ventaja', desc: 'Balón y calma. Que corra el reloj.', when: c => c.diff >= 2, fx: { W: 1.1 } },
      { id: 'calm', label: '🧘 Calma', desc: 'Mantened la cabeza fría.', when: c => c.diff > -2, fx: { W: 1, D: 0.5, L: -0.2 } },
      { id: 'motivate', label: '🔥 Motivar', desc: '¡Es nuestra noche, vamos a por ello!', when: c => c.diff <= 0, fx: { D: 1.3, L: 1.5 } },
      { id: 'demand', label: '😤 Exigir más', desc: 'Esto no es suficiente, quiero más intensidad.', when: c => c.diff <= 0 || c.dominated, fx: { W: -0.3, D: 1.1, L: 1.4 } },
      { id: 'unlucky', label: '🍀 Mala suerte', desc: 'Estamos jugando bien, los goles llegarán.', when: c => c.diff < 0 && c.xgDiff > 0.3, fx: { L: 1.7 } },
      { id: 'pride', label: '🦁 Orgullo', desc: 'Defended esta camiseta. Por la afición, por vosotros.', when: c => c.diff <= -2, fx: { L: 1.8 } },
      { id: 'angry', label: '💢 Bronca', desc: 'Golpe en la mesa: lo que estoy viendo es inaceptable.', when: c => c.diff <= 0, fx: { D: 0.3, L: 1.6 } },
    ],
    full: [
      { id: 'praise', label: '👏 Felicitar', desc: 'Orgulloso del equipo.', when: c => c.res >= 0, fx: { W: 6, D: 2 } },
      { id: 'epic', label: '🎉 Noche histórica', desc: '¡Esto lo recordaremos siempre!', when: c => c.res > 0 && (c.big || c.upset), fx: { W: 9 } },
      { id: 'keepgoing', label: '➡️ Seguir así', desc: 'Buen trabajo, pero no hemos ganado nada todavía.', when: c => c.res > 0, fx: { W: 4 } },
      { id: 'critic', label: '😠 Criticar', desc: 'Así no podemos seguir.', when: c => c.res <= 0, fx: { D: -1, L: 2 } },
      { id: 'unfair', label: '🙄 Injusto', desc: 'Merecimos más. El resultado no refleja el partido.', when: c => c.res <= 0 && c.xgDiff > 0, fx: { D: 3, L: 3 } },
      { id: 'motivate', label: '🔥 Ánimo', desc: 'Levantad la cabeza, la próxima es nuestra.', when: c => c.res <= 0, fx: { D: 3, L: 4 } },
      { id: 'disappointed', label: '😔 Decepcionado', desc: 'Esperaba mucho más de vosotros hoy.', when: c => c.res < 0 || (c.res === 0 && c.sit === 'W'), fx: { D: 1, L: 2.5 } },
      { id: 'calm', label: '😐 Neutral', desc: 'A pensar ya en el siguiente partido.', when: () => true, fx: { W: 1, D: 0.5, L: 0 } },
    ],
  };
  /** Contexto de la charla para un partido pendiente del usuario (p) y su estado actual. */
  function talkContext(state, p, score, stats) {
    const side = p.userSide;
    const oppId = side === 0 ? p.a : p.h;
    const opp = state.teams[oppId];
    const sit = situation(state, p);
    const sc = score || [0, 0];
    const diff = side === 0 ? sc[0] - sc[1] : sc[1] - sc[0];
    const st = stats || [{ xg: 0, poss: 0 }, { xg: 0, poss: 0 }];
    const xgDiff = side === 0 ? st[0].xg - st[1].xg : st[1].xg - st[0].xg;
    const possTot = st[0].poss + st[1].poss || 1;
    const myPoss = (side === 0 ? st[0].poss : st[1].poss) / possTot;
    const big = (opp?.rep || 0) >= 4 || p.kind === 'cup' && /Final|Semi/.test(p.label || '') || !!Cups.CONT[p.comp];
    const lg = state.leagues[state.userLeagueId];
    const lost = lg.fixtures.some(r => r.some(m => m.r && ((m.h === oppId && m.a === state.userTeamId && m.r.hg > m.r.ag) || (m.a === oppId && m.h === state.userTeamId && m.r.ag > m.r.hg))));
    return { sit, diff, res: Math.sign(diff), big, upset: sit === 'L' && diff > 0, revenge: lost, xgDiff, dominated: myPoss < 0.4 };
  }

  /** Opciones de charla según la situación. ctx: { sit, diff, res, big, upset, revenge, xgDiff, dominated } */
  function talkOptions(state, phase, ctx) {
    return TALK_BANK[phase].filter(t => { try { return t.when(ctx); } catch { return false; } });
  }
  const PERS_FX2 = {
    focus: { Profesional: 1.3, Líder: 1.2 }, manage: { Tranquilo: 1.3, Profesional: 1.2, Temperamental: 0.6 },
    nothing: { Temperamental: 1.4, Sensible: 1.3 }, respect: { Profesional: 1.3, Líder: 1.2 }, final: { Líder: 1.4, Temperamental: 1.4, Sensible: 0.6 },
    revenge: { Temperamental: 1.6, Líder: 1.2 }, unlucky: { Sensible: 1.5, Tranquilo: 1.2 }, pride: { Líder: 1.5, Temperamental: 1.4 },
    epic: { Sensible: 1.3 }, keepgoing: { Profesional: 1.4, Líder: 1.2 }, unfair: { Sensible: 1.4, Profesional: 0.6 }, disappointed: { Profesional: 1.3, Sensible: -1, Temperamental: -0.5 },
  };

  /** Charla individual a un jugador. kind: praise | demand | calm | promise */
  function talkPlayer(state, pid, kind) {
    const p = state.teams[state.userTeamId].squad.find(x => x.id === pid);
    if (!p) return null;
    const pers = persOf(p);
    const stamp = `${state.season}-${state.week}`;
    if (p.lastTalk === stamp) return { v: 0, text: `Ya hablaste con ${p.name} esta semana. Insistir más sería contraproducente.`, pers };
    p.lastTalk = stamp;
    const rng = makeRng(`${state.seed}:ptalk:${pid}:${state.week}:${kind}`);
    const table = {
      praise: { Tranquilo: 3, Temperamental: 2, Sensible: 6, Líder: 2, Profesional: 2 },
      demand: { Tranquilo: 0, Temperamental: 3, Sensible: -6, Líder: 4, Profesional: 3 },
      calm: { Tranquilo: 3, Temperamental: -1, Sensible: 3, Líder: 0, Profesional: 1 },
      promise: { Tranquilo: 3, Temperamental: 4, Sensible: 4, Líder: 3, Profesional: 2 },
      future: { Tranquilo: 2, Temperamental: 1, Sensible: 3, Líder: 3, Profesional: 4 },
      rest: { Tranquilo: 2, Temperamental: -1, Sensible: 2, Líder: -1, Profesional: 1 },
      leader: { Tranquilo: 0, Temperamental: 2, Sensible: -2, Líder: 6, Profesional: 3 },
      warn: { Tranquilo: -1, Temperamental: 2, Sensible: -5, Líder: 1, Profesional: 2 },
    };
    let v = (table[kind]?.[pers] ?? 0) + rng.normal(0, 1.5);
    if (kind === 'praise' && p.form?.length && p.form.slice(-3).reduce((a, b) => a + b, 0) / Math.min(3, p.form.length) < 6.2) v -= 4; // elogio sin motivo
    if (kind === 'demand' && p.mor < 40) v -= 3;
    if (kind === 'promise') p.role = ROLE_ORDER.indexOf(p.role || 'rotation') < 2 ? 'starter' : p.role;
    if (kind === 'future') { if (p.contract <= 1) v += 2; if (p.age >= 31) v -= 1; }
    if (kind === 'rest') { p.fit = clamp(p.fit + 8, 30, 100); if (p.fit > 90) v -= 2; }
    if (kind === 'leader' && state.user.captain !== p.id && state.user.vice !== p.id) v -= 1;
    if (kind === 'warn' && (p.mor > 70 || (p.form?.length && p.form.slice(-3).reduce((a, b) => a + b, 0) / Math.min(3, p.form.length) >= 7))) v -= 3;
    p.mor = clamp(p.mor + v, 10, 100);
    p._talk = clamp((p._talk || 0) + v * 0.15, -3, 3.5);
    const txt = v > 2 ? `${p.name} sale de la charla muy motivado.` : v > 0 ? `${p.name} agradece la conversación.` : v > -2 ? `${p.name} no parece muy convencido.` : `${p.name} se lo toma mal. Su moral baja.`;
    const extra = { promise: ' (Le has prometido más minutos)', future: p.contract <= 1 ? ' (Le has dicho que cuentas con él: espera una renovación)' : '', rest: ' (Descansará: recupera físico)', leader: ' (Le pides que lidere el vestuario)', warn: ' (Le has advertido que debe rendir más)' }[kind] || '';
    return { v: Math.round(v * 10) / 10, text: txt + extra, pers };
  }

  // ═════════════════════ Ruedas de prensa ═════════════════════
  /** Genera una rueda de prensa. phase: pre | post. ctx: { oppId, report } */
  function pressConference(state, phase, ctx = {}) {
    const me = state.teams[state.userTeamId];
    const opp = state.teams[ctx.oppId];
    const rng = makeRng(`${state.seed}:press:${state.season}:${state.week}:${phase}:${ctx.oppId}`);
    const star = me.squad.slice().sort((a, b) => b.ovr - a.ovr)[rng.int(0, 2)];
    const poor = me.squad.filter(p => p.form?.length >= 2).sort((a, b) => a.form.reduce((x, y) => x + y, 0) / a.form.length - b.form.reduce((x, y) => x + y, 0) / b.form.length)[0];
    const form = recentForm(state, me.id);
    const losses = form.slice(-3).filter(x => x === 'L').length;
    const qs = [];
    const r = ctx.report;
    if (phase === 'pre') {
      if (opp) qs.push({ q: `¿Qué espera del partido contra ${opp.name}?`, a: [
        { t: 'Vamos a ganar, sin discusión.', fx: { team: 2, fans: 3, rival: 1, label: 'Mensaje ambicioso: el vestuario se viene arriba… y el rival también.' } },
        { t: 'Respeto máximo, es un rival muy difícil.', fx: { team: 0.5, board: 1, label: 'Respuesta prudente.' } },
        { t: 'Lo importante somos nosotros, no el rival.', fx: { team: 1, label: 'El foco en el propio equipo gusta en el vestuario.' } }] });
      if (star) qs.push({ q: `¿Está ${star.name} en su mejor momento?`, player: star.id, a: [
        { t: `Es el mejor jugador de la liga.`, fx: { player: 5, team: -0.5, label: `${star.name} se siente valorado; algún compañero, no tanto.` } },
        { t: 'Es uno más, aquí juega el equipo.', fx: { player: -2, team: 1, label: 'Mensaje de grupo.' } },
        { t: 'Puede dar mucho más todavía.', fx: { player: 'demand', label: `Le exiges públicamente a ${star.name}.` } }] });
      if (losses >= 2) qs.push({ q: 'Llevan varias derrotas. ¿Está en peligro su puesto?', a: [
        { t: 'Tengo la confianza del club. Esto se va a revertir.', fx: { board: -1, team: 1, label: 'Mensaje de calma.' } },
        { t: 'Asumo toda la responsabilidad.', fx: { team: 2, board: 1, fans: 2, label: 'La autocrítica gusta a todos.' } },
        { t: 'Los jugadores tienen que dar un paso adelante.', fx: { team: -3, board: 1, label: 'Señalas al vestuario. No sienta bien.' } }] });
      const rumor = state.inbox.find(m => m.type === 'rumor' && m.s === state.season && state.week - m.w <= 3);
      if (rumor) qs.push({ q: 'Hay rumores de salida de uno de sus jugadores. ¿Qué nos dice?', a: [
        { t: 'Nadie se va. Está muy feliz aquí.', fx: { team: 1, fans: 2, label: 'Tranquilizas a la afición.' } },
        { t: 'Si llega una oferta irrechazable, la estudiaremos.', fx: { team: -1, board: 2, label: 'La directiva aprecia la sinceridad; el vestuario, menos.' } },
        { t: 'No hablo de rumores.', fx: { label: 'Sin comentarios.' } }] });
    } else if (r) {
      const isHome = r.h === me.id;
      const my = isHome ? r.hg : r.ag, op = isHome ? r.ag : r.hg;
      const pw = r.pens ? (home ? r.pens[0] > r.pens[1] : r.pens[1] > r.pens[0]) : null;
      const res = pw === true ? 'PW' : pw === false ? 'PL' : my > op ? 'W' : my < op ? 'L' : 'D';
      const pens = r.pens ? `${home ? r.pens[0] : r.pens[1]}-${home ? r.pens[1] : r.pens[0]}` : '';
      const motm = me.squad.find(p => p.id === r.motm);
      if (res === 'W') qs.push({ q: '¿Satisfecho con la victoria?', a: [
        { t: 'Muy orgulloso del equipo.', fx: { team: 2, fans: 2, label: 'El vestuario lo agradece.' } },
        { t: 'Hemos ganado, pero hay mucho que mejorar.', fx: { team: 0.5, board: 1, label: 'Exigencia incluso ganando.' } },
        { t: 'Hemos sido muy superiores.', fx: { team: 1, fans: 3, rival: 1, label: 'Algo de soberbia que encanta a la grada.' } }] });
      if (res === 'L') qs.push({ q: '¿Qué ha fallado hoy?', a: [
        { t: 'El árbitro ha condicionado el partido.', fx: { fans: 3, board: -2, fine: true, label: 'Críticas arbitrales: posible multa.' } },
        { t: 'Los jugadores no han estado a la altura.', fx: { team: -4, board: 1, label: 'Señalas a la plantilla en público.' } },
        { t: 'Es culpa mía, no di con la tecla.', fx: { team: 2, board: -1, label: 'Proteges al grupo.' } }] });
      if (res === 'D') qs.push({ q: '¿Es un buen punto?', a: [
        { t: 'Sí, contra este rival hay que valorarlo.', fx: { team: 1, label: 'Mensaje positivo.' } },
        { t: 'No, veníamos a ganar.', fx: { team: 0.5, fans: 1, board: 1, label: 'Ambición.' } }] });
      if (motm) qs.push({ q: `Gran partido de ${motm.name}. ¿Qué le diría?`, player: motm.id, a: [
        { t: 'Ha estado sensacional.', fx: { player: 4, label: `${motm.name} lo agradece.` } },
        { t: 'Es su obligación, para eso juega aquí.', fx: { player: 'demand', label: `Respuesta fría con ${motm.name}.` } }] });
      if (poor && poor.id !== motm?.id && rng.chance(0.6)) qs.push({ q: `${poor.name} no está en su mejor momento. ¿Sigue confiando en él?`, player: poor.id, a: [
        { t: 'Totalmente, es un jugador clave.', fx: { player: 5, label: `${poor.name} se siente respaldado.` } },
        { t: 'Tiene que mejorar, como todos.', fx: { player: 'demand', label: `Mensaje exigente para ${poor.name}.` } },
        { t: 'Hay otros que merecen jugar.', fx: { player: -8, team: 0.5, label: `${poor.name} queda señalado.` } }] });
    }
    return { phase, oppId: ctx.oppId, questions: qs.slice(0, 3), answered: [] };
  }

  function answerPress(state, conf, qi, ai) {
    const q = conf.questions[qi], a = q?.a[ai];
    if (!a || conf.answered.includes(qi)) return null;
    conf.answered.push(qi);
    const u = state.user, me = state.teams[state.userTeamId];
    const fx = a.fx;
    const notes = [fx.label];
    if (fx.team) me.squad.forEach(p => { p.mor = clamp(p.mor + fx.team, 10, 100); });
    if (fx.fans) u.fans = clamp(u.fans + fx.fans, 5, 100);
    if (fx.board) u.boardConf = clamp(u.boardConf + fx.board, 0, 100);
    if (fx.rival && conf.oppId) { state.teams[conf.oppId].squad.forEach(p => { p._talk = (p._talk || 0) + 0.8; }); notes.push(`El rival usará tus palabras como motivación.`); }
    if (fx.fine) {
      const rng = makeRng(`${state.seed}:fine:${state.week}`);
      if (rng.chance(0.5)) { const f = roundMoney(u.revBase * 0.15); u.budget -= f; addExpense(state, 'Multas', f); notes.push(`La federación te multa con ${money(f)}.`); }
    }
    if (q.player && fx.player !== undefined) {
      const p = me.squad.find(x => x.id === q.player);
      if (p) {
        if (fx.player === 'demand') {
          const d = { Temperamental: 3, Líder: 3, Profesional: 2, Tranquilo: -1, Sensible: -6 }[persOf(p)];
          p.mor = clamp(p.mor + d, 10, 100);
          notes.push(d > 0 ? `${p.name} (${persOf(p)}) se lo toma como un reto.` : `${p.name} (${persOf(p)}) se siente señalado.`);
        } else { p.mor = clamp(p.mor + fx.player, 10, 100); }
      }
    }
    if (conf.answered.length === 1) post(state, { author: 'Diario Gol', handle: '@DiarioGol', avatar: '🎤', kind: 'press', text: `${state.metadata.managerName} en rueda de prensa: "${a.t}"` });
    return notes.join(' ');
  }

  // ═════════════════════ Seguidores y publicaciones del club ═════════════════════
  const CLUB_POSTS = [
    { id: 'celebrate', label: '🎉 Celebrar la victoria', when: c => c.last === 'W', text: c => `¡VICTORIA! 💪 Gracias por el apoyo, familia. ${c.tag}`, fx: { fans: 2, followers: 0.012, team: 1 } },
    { id: 'mock', label: '😏 Vacilar al rival', when: c => c.last === 'W' && c.lastOpp, text: c => `Tres puntos más 😏 Saludos a ${c.lastOpp} 👋 ${c.tag}`, risky: true, fx: { fans: 4, followers: 0.03, board: -2, rivalNext: true } },
    { id: 'apologize', label: '🙏 Pedir disculpas', when: c => c.last === 'L', text: c => `No fue nuestro día. Pedimos disculpas a nuestra afición. Volveremos más fuertes. ${c.tag}`, fx: { fans: 3, followers: 0.004, team: 0.5 } },
    { id: 'blame', label: '😤 Criticar al árbitro', when: c => c.last === 'L', text: c => `Hoy nos han robado. Exigimos explicaciones. ${c.tag}`, risky: true, fx: { fans: 4, followers: 0.02, board: -3, fine: true } },
    { id: 'hype', label: '📣 Calentar el próximo partido', when: c => c.next, text: c => `Se viene ${c.next} 🔥 ¡Os queremos a todos en el estadio! ${c.tag}`, fx: { fans: 2, followers: 0.008, attendance: true } },
    { id: 'thanks', label: '❤️ Agradecer a la afición', when: () => true, text: c => `Sin vosotros nada de esto sería posible ❤️ ${c.tag}`, fx: { fans: 3, followers: 0.005 } },
    { id: 'player', label: '⭐ Destacar a un jugador', when: c => c.star, text: c => `Nuestro ${c.star} 🐐 ¿Quién más lo ama? ${c.tag}`, fx: { followers: 0.01, starMor: 4 } },
    { id: 'meme', label: '😂 Publicar un meme', when: () => true, text: c => `Nosotros después de ver el calendario de este mes 🥵😂 ${c.tag}`, risky: true, fx: { followers: 0.035, fans: 1, board: -1 } },
    { id: 'signing', label: '✍️ Presentar fichaje', when: c => c.signing, text: c => `🚨 ¡OFICIAL! ${c.signing} es nuevo jugador del club. ¡Bienvenido! ✍️ ${c.tag}`, fx: { followers: 0.025, fans: 3 } },
    { id: 'youth', label: '🌱 Promocionar la cantera', when: c => c.youth, text: c => `El futuro es nuestro 🌱 Así entrena ${c.youth}, joya de la cantera. ${c.tag}`, fx: { followers: 0.008, fans: 2 } },
  ];
  function postContext(state) {
    const me = state.teams[state.userTeamId];
    const last = state.reports && Object.values(state.reports).at(-1);
    let lastRes = null, lastOpp = null;
    if (last && (state.week - (last.week ?? state.week)) <= 1) {
      const isHome = last.h === me.id; const my = isHome ? last.hg : last.ag, op = isHome ? last.ag : last.hg;
      lastRes = my > op ? 'W' : my < op ? 'L' : 'D'; lastOpp = state.teams[isHome ? last.a : last.h]?.name;
    }
    const nf = userWeekFixtures(state)[0];
    const recent = state.transfers.filter(t => t.to === me.name && t.s === state.season && state.week - t.w <= 2).at(-1);
    return {
      tag: '#' + me.name.replace(/[^A-Za-zÁÉÍÓÚáéíóúÑñ0-9]/g, ''), last: lastRes, lastOpp,
      next: nf ? state.teams[nf.h === me.id ? nf.a : nf.h]?.name : null,
      star: me.squad.slice().sort((a, b) => b.s.g + b.s.a - a.s.g - a.s.a || b.ovr - a.ovr)[0]?.name,
      signing: recent?.name, youth: me.squad.filter(p => p.age <= 19).sort((a, b) => b.pot - a.pot)[0]?.name,
    };
  }
  const MAX_POSTS = 3;
  function postsThisWeek(state) {
    const u = state.user;
    return u.postWeekKey === `${state.season}-${state.week}` ? (u.postCount || 0) : 0;
  }
  function registerPost(state) {
    const u = state.user, key = `${state.season}-${state.week}`;
    if (u.postWeekKey !== key) { u.postWeekKey = key; u.postCount = 0; }
    u.postCount++;
    u.lastPostWeek = state.week; u.lastPostSeason = state.season;
    return u.postCount; // 1, 2 o 3
  }
  /** Sugerencias de publicación según el momento del club. */
  function postSuggestions(state) {
    const c = postContext(state), me = state.teams[state.userTeamId];
    const out = [];
    if (c.last === 'W') out.push(`¡Qué noche, familia! 💪 Tres puntos que saben a gloria${c.lastOpp ? ` ante ${c.lastOpp}` : ''}. ${c.tag}`, `Este equipo no se rinde nunca. Gracias a los que alentaron hasta el final ❤️ ${c.tag}`, `${c.star} en modo leyenda 🐐 ¿Lo vieron? ${c.tag}`);
    if (c.last === 'L') out.push(`Hoy no salió. Damos la cara y a trabajar para el próximo partido. ${c.tag}`, `Pedimos disculpas a nuestra gente. Esta camiseta merece más y lo vamos a demostrar 💪 ${c.tag}`);
    if (c.last === 'D') out.push(`Un punto que suma. Seguimos en la pelea. ${c.tag}`, `Merecimos más, pero esto sigue. ¡Vamos! ${c.tag}`);
    if (c.next) out.push(`Semana de ${c.next}. Necesitamos el estadio lleno 🏟️ ¿Quién viene? ${c.tag}`, `${c.next}, os esperamos 😏 ${c.tag}`);
    if (c.signing) out.push(`🚨 ¡Bienvenido, ${c.signing}! Ya es parte de esta familia ✍️ ${c.tag}`);
    if (c.youth) out.push(`El futuro ya está aquí 🌱 ${c.youth} entrena con el primer equipo. ${c.tag}`);
    const form = recentForm(state, me.id).slice(-3);
    if (form.length === 3 && form.every(x => x === 'W')) out.push(`Tres de tres 🔥 Que nadie nos baje de esta nube. ${c.tag}`);
    out.push(`Gracias por estar siempre ❤️ Sin vosotros no somos nada. ${c.tag}`);
    return [...new Set(out)].slice(0, 6);
  }

  function postOptions(state) {
    const c = postContext(state);
    return { canPost: postsThisWeek(state) < MAX_POSTS, left: MAX_POSTS - postsThisWeek(state), suggestions: postSuggestions(state), options: CLUB_POSTS.filter(p => p.when(c)).map(p => ({ id: p.id, label: p.label, preview: p.text(c), risky: !!p.risky })) };
  }
  function clubPost(state, id) {
    const u = state.user;
    if (postsThisWeek(state) >= MAX_POSTS) return { status: 'error', msg: `Ya publicaste ${MAX_POSTS} veces esta semana. El community manager recomienda no saturar.` };
    const def = CLUB_POSTS.find(p => p.id === id);
    const c = postContext(state);
    if (!def || !def.when(c)) return { status: 'error', msg: 'Esa publicación no tiene sentido ahora.' };
    const rng = makeRng(`${state.seed}:clubpost:${state.season}:${state.week}:${id}`);
    const me = state.teams[state.userTeamId];
    // éxito variable: algunas publicaciones pueden salir mal
    const viral = rng.chance(0.15), backfire = def.risky && rng.chance(0.3);
    const nth = postsThisWeek(state) + 1;
    const fatigue = nth === 1 ? 1 : nth === 2 ? 0.65 : 0.4; // saturar a la afición rinde menos
    const mult = (backfire ? -0.6 : viral ? 2.5 : 0.6 + rng() * 0.8) * fatigue;
    const fx = def.fx;
    const gain = Math.round(u.followers * (fx.followers || 0) * mult);
    u.followers = Math.max(1000, u.followers + gain);
    if (fx.fans) u.fans = clamp(u.fans + fx.fans * (backfire ? -1 : 1), 5, 100);
    if (fx.board) u.boardConf = clamp(u.boardConf + fx.board * (backfire ? 2 : 1), 0, 100);
    if (fx.team) me.squad.forEach(p => { p.mor = clamp(p.mor + fx.team, 10, 100); });
    if (fx.starMor) { const st = me.squad.find(p => p.name === c.star); if (st) st.mor = clamp(st.mor + fx.starMor, 10, 100); }
    if (fx.attendance) u.hype = 0.08;
    if (fx.rivalNext) u.rivalAngry = true;
    let extra = '';
    if (fx.fine && rng.chance(0.5)) { const f = roundMoney(u.revBase * 0.2); u.budget -= f; addExpense(state, 'Multas', f); extra = ` La federación abre expediente: multa de ${money(f)}.`; }
    registerPost(state);
    if (def.risky) riskyReaction(state, rng);
    const likes = Math.max(50, Math.round(u.followers * (viral ? 0.08 : 0.015) * (backfire ? 0.6 : 1) * fatigue * (0.5 + rng())));
    state.social = state.social || [];
    const pid = (state.social[0]?.id || 0) + 1;
    const mood = backfire ? 'L' : c.last || 'X';
    const replies = makeReplies(state, { kind: 'club', mood, risky: !!def.risky, mentions: id === 'mock' ? c.lastOpp : null }, rng);
    if (backfire) replies.unshift({ id: 99, type: 'angry', author: 'Socio_crítico', handle: '@socio_critico', avatar: '🤦', text: 'Qué vergüenza de community manager. Borrad esto.', likes: rng.int(200, 900) });
    if (viral) replies.unshift({ id: 98, type: 'fan', author: 'MiClubMiVida', handle: '@miclubmivida', avatar: '🔥', text: 'JAJAJA el admin está on fire 🔥🔥 subidle el sueldo', likes: rng.int(500, 3000) });
    state.social.unshift({ id: pid, w: state.week, d: state.day, s: state.season, author: me.name, handle: '@' + me.short.toLowerCase() + '_oficial', avatar: '🛡️', kind: 'club', verified: true, text: def.text(c), likes, rts: Math.round(likes * 0.2), replies, comments: replies.length + Math.round(likes / 30) });
    const msg = backfire ? `La publicación sale mal: críticas en redes y ${gain} seguidores.${extra}` : viral ? `¡Se hace viral! +${gain.toLocaleString('es')} seguidores.${extra}` : `Publicado. +${gain.toLocaleString('es')} seguidores.${extra}`;
    return { status: backfire ? 'backfire' : 'accepted', msg };
  }
  /** Contexto del club para que la IA comente con sentido. */
  function aiContext(state) {
    const me = state.teams[state.userTeamId];
    const table = computeTable(state, state.userLeagueId);
    const pos = table.findIndex(r => r.id === me.id) + 1;
    const c = postContext(state);
    return {
      club: me.name, country: state.leagues[state.userLeagueId].country, league: state.leagues[state.userLeagueId].name,
      position: `${pos}º de ${table.length}`, form: recentForm(state, me.id).join(''), lastResult: c.last || 'X', lastOpponent: c.lastOpp, nextOpponent: c.next,
      manager: state.metadata.managerName, star: c.star, fansMood: Math.round(state.user.fans), season: state.season,
      stadium: me.stadium?.name, hashtag: c.tag,
    };
  }
  /** Perfiles que comentarán una publicación (mezcla según tipo). */
  function commentersFor(state, n = 8, text = '') {
    ensurePersonas(state);
    const rng = makeRng(`${state.seed}:cmt:${state.week}:${state.day}:${(state.social || []).length}`);
    const tagged = mentionedIn(state, text);
    // cada perfil comenta según su actividad: no aparecen siempre los mismos ni todos a la vez
    const active = state.personas.filter(pe => !pe.muted && !tagged.includes(pe) && rng() < actOf(pe)).sort(() => rng() - 0.5);
    const want = Math.max(3, Math.min(n, rng.int(Math.ceil(n / 2), n)));
    return [...tagged, ...active].slice(0, want).map(pe => ({ id: pe.id, name: pe.name, handle: pe.handle, type: personaType(pe), attitude: Math.round(pe.attitude), personality: pe.personality, style: pe.style }));
  }
  /** Publicación con texto libre del usuario. Devuelve el post (con comentarios de plantilla de momento). */
  function customPost(state, text) {
    const u = state.user;
    text = String(text || '').trim().slice(0, 280);
    if (!text) return { status: 'error', msg: 'Escribe algo para publicar.' };
    if (postsThisWeek(state) >= MAX_POSTS) return { status: 'error', msg: `Ya publicaste ${MAX_POSTS} veces esta semana.` };
    const me = state.teams[state.userTeamId];
    const rng = makeRng(`${state.seed}:custom:${state.week}:${text.length}:${postsThisWeek(state)}`);
    const mentioned = state.leagues[state.userLeagueId].teamIds.map(id => state.teams[id]).find(t => t.id !== me.id && text.toLowerCase().includes(t.name.toLowerCase()));
    const likes = Math.round(u.followers * 0.012 * (0.5 + rng()));
    state.social = state.social || [];
    const id = (state.social[0]?.id || 0) + 1;
    const replies = makeReplies(state, { kind: 'club', mood: postContext(state).last || 'X', mentions: mentioned?.name }, rng);
    const tagged = mentionedIn(state, text);
    tagged.forEach((pe, i) => {
      const t = personaType(pe);
      if (!FIXED_TYPES.has(pe.base)) pe.attitude = Math.max(-100, Math.min(100, pe.attitude + ({ fan: 8, ultra: 8, angry: 4, neutral: 5, nostalgic: 6, hater: -2 }[t] ?? 0)));
      replies.unshift({ id: 200 + i, type: t, personaId: pe.id, author: pe.name, handle: '@' + pe.handle, avatar: pe.avatar, text: rng.pick(MENTION_LINES[t] || MENTION_LINES.neutral), likes: rng.int(50, 600), mentioned: true });
    });
    state.social.unshift({ id, w: state.week, d: state.day, s: state.season, author: me.name, handle: '@' + me.short.toLowerCase() + '_oficial', avatar: '🛡️', kind: 'club', verified: true, custom: true, text, likes, rts: Math.round(likes * 0.2), replies, comments: replies.length + Math.round(likes / 30), mentions: mentioned?.name });
    registerPost(state);
    u.followers += Math.round(u.followers * 0.003);
    return { status: 'accepted', post: state.social[0] };
  }
  /** Sustituye los comentarios de una publicación por los generados por la IA y aplica la reacción. */
  function applyAIComments(state, postId, result) {
    const po = (state.social || []).find(x => x.id === postId);
    if (!po || !result?.comments) return null;
    const byId = Object.fromEntries((state.personas || []).map(p => [p.id, p]));
    po.replies = result.comments.map((c, i) => {
      const pe = byId[c.personaId];
      return { id: 100 + i, type: pe ? personaType(pe) : 'neutral', personaId: c.personaId, author: pe?.name || 'Usuario', handle: '@' + (pe?.handle || 'usuario'), avatar: pe?.avatar || '🙂', text: c.text, likes: c.likes, ai: true };
    }).sort((a, b) => b.likes - a.likes);
    po.ai = true;
    const r = result.reaction || {};
    const u = state.user;
    const sent = Math.max(-1, Math.min(1, +r.sentiment || 0)), contro = Math.max(0, Math.min(1, +r.controversy || 0));
    u.fans = clamp(u.fans + sent * 3, 5, 100);
    u.followers = Math.max(1000, Math.round(u.followers * (1 + sent * 0.006 + contro * 0.012)));
    if (contro > 0.6) u.boardConf = clamp(u.boardConf - Math.round(contro * 4), 0, 100);
    po.likes = Math.round(po.likes * (1 + sent * 0.6 + contro));
    po.reaction = { sentiment: sent, controversy: contro, summary: r.summary || '' };
    // la actitud de quien comenta cambia según su comentario y la publicación
    for (const c of result.comments) { const pe = byId[c.personaId]; if (pe && !FIXED_TYPES.has(pe.base)) pe.attitude = Math.max(-100, Math.min(100, pe.attitude + sent * 6 * pe.sens)); }
    return po.reaction;
  }

  /** Responder desde la cuenta oficial a un comentario. tone: thanks | humor | harsh */
  function addChronicle(state, headline, body, reportKey) {
    news(state, 'match', `📰 ${headline}`, String(body).replace(/\n+/g, '<br><br>'), { report: reportKey, chronicle: true });
    post(state, { author: 'Diario Gol', handle: '@DiarioGol', avatar: '📰', kind: 'press', text: `${headline} — crónica completa en nuestra web.` });
  }

  /** Busca un comentario (de cualquier nivel) dentro de una publicación. */
  function findComment(po, id) {
    const walk = list => { for (const c of list || []) { if (String(c.id) === String(id)) return c; const f = walk(c.children); if (f) return f; } return null; };
    return po ? walk(po.replies) : null;
  }

  function replyComment(state, postId, replyId, tone, customText, opts = {}) {
    const po = (state.social || []).find(x => x.id === postId);
    const r = findComment(po, replyId);
    if (!r || r.answer) return { status: 'error', msg: 'Ya respondiste a ese comentario.' };
    if (customText) {
      r.answer = { text: String(customText).slice(0, 280), tone: 'custom' };
      return { status: 'accepted', msg: 'Respuesta publicada.', custom: true };
    }
    const u = state.user, me = state.teams[state.userTeamId];
    const rng = makeRng(`${state.seed}:reply:${postId}:${replyId}:${tone}`);
    const T = {
      thanks: { fan: '¡Gracias por estar siempre! ❤️', angry: 'Entendemos tu enfado. Trabajamos para mejorar 🙏', hater: 'Te deseamos lo mejor igualmente 🙂', troll: 'Gracias por pasarte 😅', rival: 'Respeto siempre 🤝', press: 'Gracias por el seguimiento 📰', bot: '🤖', neutral: '¡Gracias! ⚽' },
      humor: { fan: '¡Tú sí que eres otro nivel! 😎', angry: 'Prometemos que el domingo os alegramos 😉', hater: 'Tanto odio y nos sigues… 👀', troll: 'Ratio y bloqueo, campeón 🤡', rival: '¿Y vuestras copas dónde están? 🏆😏', press: '¿Exclusiva? Os la damos el lunes 😏', bot: 'Nosotros ya somos millonarios en afición 💛', neutral: '¡Eso, que viva el fútbol! 🙌' },
      harsh: { fan: 'Gracias, pero aquí se viene a apoyar siempre 💪', angry: 'Los verdaderos hinchas están en las buenas y en las malas.', hater: 'Ni te contestamos.', troll: 'Cuando tengas escudo, hablamos.', rival: 'Seguid soñando 😴', press: 'Rectifique, por favor. Esa información es falsa.', bot: 'Reportado.', neutral: 'Ok.' },
    };
    const text = T[tone][r.type] || T[tone].neutral;
    r.answer = { text, tone };
    const pe = r.personaId && (state.personas || []).find(x => x.id === r.personaId);
    if (pe && !FIXED_TYPES.has(pe.base)) pe.attitude = Math.max(-100, Math.min(100, pe.attitude + (tone === 'thanks' ? 8 : tone === 'humor' ? (r.type === 'hater' ? -5 : 4) : -14)));
    let msg;
    const type = r.type;
    if (tone === 'thanks') {
      if (type === 'fan' || type === 'angry') u.fans = clamp(u.fans + 0.6, 5, 100);
      u.followers += Math.round(u.followers * 0.0005);
      msg = 'Respuesta amable. La afición lo valora.';
    } else if (tone === 'humor') {
      const viral = rng.chance(type === 'troll' || type === 'rival' || type === 'hater' ? 0.4 : 0.15), bad = rng.chance(0.15);
      if (viral) { const g = Math.round(u.followers * 0.012); u.followers += g; u.fans = clamp(u.fans + 1.5, 5, 100); msg = `¡La respuesta se hace viral! +${g.toLocaleString('es')} seguidores.`; r.answer.viral = true; }
      else if (bad) { u.boardConf = clamp(u.boardConf - 1, 0, 100); msg = 'La broma no cae bien a todos. A la directiva no le hace gracia.'; }
      else msg = 'Respuesta simpática.';
    } else {
      const viral = rng.chance(0.25);
      u.boardConf = clamp(u.boardConf - (type === 'press' ? 3 : 1), 0, 100);
      if (type === 'fan' || type === 'angry') u.fans = clamp(u.fans - 2, 5, 100);
      if (viral) { const g = Math.round(u.followers * 0.008); u.followers += g; msg = `Respuesta dura que genera polémica… y seguidores (+${g.toLocaleString('es')}). La directiva pide moderación.`; }
      else msg = type === 'press' ? 'Choque con la prensa: la directiva no lo ve bien.' : 'Respuesta dura. No todos lo entienden.';
    }
    // el perfil contesta (versión sin IA)
    const BACK = {
      thanks: { fan: '¡Gracias por responder! ❤️ Siempre con ustedes', angry: 'Bueno… al menos responden. A ver si se nota en la cancha', hater: 'Ni con buenas palabras lo arreglan 🙄', troll: 'jajaja me respondió el club 😂 captura', rival: 'Respeto, pero igual les ganamos 😏', press: 'Gracias por la atención 📰', neutral: '¡Así da gusto! 👏' },
      humor: { fan: '😂😂 el admin es un crack', angry: 'Jaja bueno, me ganaron esta vez', hater: '¿Y eso era gracioso? 🥱', troll: 'Ok, esta vez ganaste tú 🤡', rival: 'Jaja buena, pero el domingo hablamos 😏', press: 'Tomamos nota 😅', neutral: '😂😂' },
      harsh: { fan: 'Uff, tampoco era para tanto…', angry: '¿Así tratan a su propia gente? Vergüenza', hater: 'Se picaron 😂😂', troll: 'Se picó el club JAJAJA', rival: 'Les dolió 😂', press: 'Lamentable respuesta de la cuenta oficial. Lo publicaremos.', neutral: 'Qué necesidad de responder así…' },
    };
    const back = !opts.noBack && BACK[tone]?.[r.type];
    if (back) (r.children ||= []).push({ id: `${r.id}-b${(r.children || []).length}`, type: r.type, personaId: r.personaId, author: r.author, handle: r.handle, avatar: r.avatar, text: back, likes: rng.int(5, 200) });
    return { status: 'accepted', msg };
  }

  /** El club da "me gusta" a un comentario. */
  function likeComment(state, postId, cid) {
    const po = (state.social || []).find(x => x.id === postId);
    const c = findComment(po, cid);
    if (!c || c.clubLiked) return { status: 'error' };
    c.clubLiked = true; c.likes += 1;
    const pe = c.personaId && (state.personas || []).find(x => x.id === c.personaId);
    if (pe && !FIXED_TYPES.has(pe.base)) pe.attitude = Math.max(-100, Math.min(100, pe.attitude + (personaType(pe) === 'hater' ? 1 : 3)));
    if (c.type === 'troll' && makeRng(`${state.seed}:like:${postId}:${cid}`).chance(0.4)) {
      (c.children ||= []).push({ id: `${c.id}-l`, type: 'troll', personaId: c.personaId, author: c.author, handle: c.handle, avatar: c.avatar, text: 'JAJAJA me dio like la cuenta oficial 🤡 captura y a dormir', likes: 120 });
    }
    return { status: 'accepted' };
  }
  /** Seguir a un hincha desde la cuenta oficial. */
  function followPersona(state, pid) {
    const pe = (state.personas || []).find(x => x.id === pid);
    if (!pe || pe.followed) return { status: 'error', msg: 'Ya lo sigues.' };
    pe.followed = true;
    const t = personaType(pe);
    const d = { fan: 12, ultra: 15, angry: 8, neutral: 10, nostalgic: 12, hater: 2, troll: 0 }[t] ?? 0;
    if (!FIXED_TYPES.has(pe.base)) pe.attitude = Math.max(-100, Math.min(100, pe.attitude + d));
    const text = { fan: '😭😭 ¡ME SIGUE EL CLUB! El mejor día de mi vida 💛', ultra: '¡EL CLUB ME SIGUE! ESTO ES AMOR VERDADERO 🥁🔥', angry: 'Bueno… que me siga el club no cambia que hay que mejorar. Pero gracias.', hater: '¿Me siguen? Ni así los voy a apoyar 🙄', troll: 'El club me sigue 🤡 ahora soy influencer', neutral: 'Qué detalle que me siga el club 🙂' }[t] || '👀';
    post(state, { author: pe.name, handle: '@' + pe.handle, avatar: pe.avatar, kind: 'fan', personaId: pe.id, noReplies: true, text });
    if (t === 'fan' || t === 'ultra') state.user.fans = clamp(state.user.fans + 0.5, 5, 100);
    return { status: 'accepted', msg: `Ahora sigues a @${pe.handle}.` };
  }
  function unmutePersona(state, pid) { const pe = (state.personas || []).find(x => x.id === pid); if (pe) pe.muted = false; }
  /** Ficha de un hincha: datos y sus últimos comentarios. */
  function personaProfile(state, pid) {
    const pe = (state.personas || []).find(x => x.id === pid);
    if (!pe) return null;
    const comments = [];
    const walk = (po, list) => { for (const c of list || []) { if (c.personaId === pid) comments.push({ post: po.text, text: c.text, w: po.w }); walk(po, c.children); } };
    for (const po of state.social || []) { if (po.personaId === pid) comments.push({ post: null, text: po.text, w: po.w }); walk(po, po.replies); }
    return { ...pe, type: personaType(pe), comments: comments.slice(0, 8) };
  }
  /** @menciones de una publicación (perfiles e hinchas rivales). */
  function mentionedIn(state, text) {
    const handles = (String(text).match(/@([\wÁÉÍÓÚáéíóúÑñ.]+)/g) || []).map(h => h.slice(1).toLowerCase());
    if (!handles.length) return [];
    const all = [...(state.personas || [])];
    return all.filter(pe => handles.includes(pe.handle.toLowerCase()));
  }
  const MENTION_LINES = {
    fan: ['😍😍 ¡Me mencionó el club! Siempre con ustedes ❤️', '¡NO LO PUEDO CREER! Gracias por la mención 💛'],
    ultra: ['¡PRESENTE! LA BARRA SIEMPRE ESTÁ 🥁🔥', '¡NOS NOMBRARON! A ALENTAR COMO NUNCA 💥'],
    angry: ['¿Me mencionan a mí? Bueno, ya que estamos: a ver si se ponen las pilas en la cancha.', 'Gracias por la mención, pero sigo esperando resultados.'],
    hater: ['¿Me mencionan para qué? Sigo pensando lo mismo 😂', 'Me buscaron y me encontraron 🙄'],
    troll: ['JAJAJA me nombraron 🤡 ya soy famoso', 'Mención oficial, esto va al currículum 😂'],
    neutral: ['¡Qué sorpresa la mención! 🙂', 'Gracias por tenerme en cuenta ⚽'],
    nostalgic: ['¡Me mencionaron! Como en los viejos tiempos ❤️'],
    analyst: ['Gracias por la mención. Seguiremos analizando cada partido 📊'],
    press: ['Recibido. Lo contamos en nuestra próxima edición 📰'],
    rival: ['¿Me mencionan? Se nota que les duele 😏'],
    bot: ['🎁 Gracias por mencionarnos. ¡Entra en el link de la bio!'],
    influencer: ['¡Gracias por la mención! Esto va al próximo vídeo 🎥'], meme: ['Me mencionó el club. Ya tengo meme para hoy 🐸'], tipster: ['Mención recibida. Pick especial para este partido 📈'],
    legend: ['Siempre a disposición del club ⭐'], family: ['¡Qué detalle! Gracias de corazón 🧡'], kid: ['¡¡ME MENCIONARON!! se lo voy a enseñar a todo el cole 😁'],
  };

  /** Aplica la continuación del hilo generada por la IA. */
  function applyThreadAI(state, postId, replyId, result) {
    const po = (state.social || []).find(x => x.id === postId);
    const r = findComment(po, replyId);
    if (!r || !result) return null;
    const byId = Object.fromEntries((state.personas || []).map(p => [p.id, p]));
    for (const [i, x] of (result.replies || []).entries()) {
      const pe = byId[x.personaId];
      (r.children ||= []).push({ id: `${r.id}-a${(r.children || []).length}`, type: pe ? personaType(pe) : r.type, personaId: x.personaId, author: pe?.name || r.author, handle: '@' + (pe?.handle || r.handle.replace('@', '')), avatar: pe?.avatar || r.avatar, text: x.text, likes: x.likes, ai: true });
    }
    const pe = r.personaId && byId[r.personaId];
    if (pe && !FIXED_TYPES.has(pe.base)) pe.attitude = Math.max(-100, Math.min(100, pe.attitude + Math.max(-20, Math.min(20, result.attitudeDelta | 0))));
    const u = state.user;
    const sent = Math.max(-1, Math.min(1, +result.sentiment || 0)), contro = Math.max(0, Math.min(1, +result.controversy || 0));
    u.fans = clamp(u.fans + sent * 1.5, 5, 100);
    u.followers = Math.max(1000, Math.round(u.followers * (1 + contro * 0.006 + sent * 0.002)));
    if (contro > 0.6) u.boardConf = clamp(u.boardConf - 2, 0, 100);
    r.answer.summary = result.summary;
    return { summary: result.summary, attitudeDelta: result.attitudeDelta };
  }

  /** Efectos de una respuesta de rueda de prensa valorada por la IA. */
  function applyPressEffects(state, fx, playerName, oppId) {
    const me = state.teams[state.userTeamId], u = state.user;
    me.squad.forEach(p => { p.mor = clamp(p.mor + (fx.team || 0), 10, 100); });
    if (playerName) { const pl = me.squad.find(p => p.name === playerName); if (pl) pl.mor = clamp(pl.mor + (fx.player || 0), 10, 100); }
    u.fans = clamp(u.fans + (fx.fans || 0), 5, 100);
    u.boardConf = clamp(u.boardConf + (fx.board || 0), 0, 100);
    if (fx.rival && oppId && state.teams[oppId]) state.teams[oppId].squad.forEach(p => { p._talk = (p._talk || 0) + 0.8; });
    if (fx.headline) post(state, { author: 'Diario Gol', handle: '@DiarioGol', avatar: '🎤', kind: 'press', text: fx.headline });
  }

  function blockComment(state, postId, replyId) {
    const po = (state.social || []).find(x => x.id === postId);
    const r = findComment(po, replyId);
    if (!r) return { status: 'error' };
    const prune = list => (list || []).filter(x => x !== r).map(x => (x.children ? { ...x, children: prune(x.children) } : x));
    po.replies = prune(po.replies);
    const pe = r.personaId && (state.personas || []).find(x => x.id === r.personaId);
    if (pe) pe.muted = true;
    const rng = makeRng(`${state.seed}:block:${postId}:${replyId}`);
    if (r.type === 'troll' && rng.chance(0.2)) { state.user.followers = Math.round(state.user.followers * 0.997); return { status: 'backfire', msg: `@${r.author} publica una captura del bloqueo y se ríe del club. Efecto rebote.` }; }
    if (r.type === 'fan' || r.type === 'angry') { state.user.fans = clamp(state.user.fans - 1.5, 5, 100); return { status: 'backfire', msg: 'Bloquear a un aficionado molesto sienta mal a la grada.' }; }
    return { status: 'accepted', msg: `@${r.author} bloqueado.` };
  }
  function pinPost(state, postId) { state.user.pinned = state.user.pinned === postId ? null : postId; }

  /** Charla en redes de un día cualquiera (sin partido). */
  /** Cuentas que puede usar la IA en el feed semanal: comunidad, cuentas parodia y algún jugador. */
  function feedAccounts(state) {
    ensurePersonas(state);
    const me = state.teams[state.userTeamId];
    const acc = state.personas.filter(x => !x.muted).map(x => ({ id: x.id, name: x.name, handle: x.handle, type: personaType(x), note: x.personality || '' }));
    for (const k of [...new Set(['rumano', 'chips', ...localInsiders(state)])]) acc.push({ id: 'ins:' + k, name: INSIDERS[k].author, handle: INSIDERS[k].handle.replace('@', ''), type: INSIDERS[k].role === 'insider' ? 'press' : INSIDERS[k].role === 'stats' ? 'analyst' : 'press', note: INSIDERS[k].bio });
    for (const p of me.squad.slice().sort((a, b) => b.ovr - a.ovr).slice(0, 3)) acc.push({ id: 'pl:' + p.id, name: p.name, handle: p.name.toLowerCase().replace(/[^a-z0-9]/g, ''), type: 'player', note: `jugador de ${me.name}` });
    return acc;
  }
  /** Hechos de la semana para que la IA escriba sobre lo que de verdad pasó. */
  function weekEvents(state) {
    const me = state.teams[state.userTeamId], lg = state.leagues[state.userLeagueId];
    const ev = [];
    const reps = Object.values(state.reports).filter(r => (r.h === me.id || r.a === me.id) && r.week >= state.week - 1).slice(-2);
    for (const r of reps) {
      const home = r.h === me.id, gf = home ? r.hg : r.ag, ga = home ? r.ag : r.hg;
      const motm = me.squad.find(p => p.id === r.motm);
      ev.push(`${r.compName}: ${me.name} ${gf > ga ? 'GANÓ' : gf < ga ? 'PERDIÓ' : 'EMPATÓ'} ${gf}-${ga} ${home ? 'en casa contra' : 'de visitante en el campo de'} ${state.teams[home ? r.a : r.h].name}${motm ? ` (figura: ${motm.name})` : ''}`);
    }
    const t = computeTable(state, lg.id), i = t.findIndex(r => r.id === me.id);
    if (t[0]?.p) { const diff = t[0].pts - t[i].pts; ev.push(`${lg.name}: ${me.name} va ${i + 1}º con ${t[i].pts} pts tras ${t[i].p} jornadas; ${i === 0 ? 'es el líder' : diff === 0 ? `empatado a puntos con el líder ${state.teams[t[0].id].name}` : `a ${diff} pts del líder ${state.teams[t[0].id].name}`}`); }
    for (const m of state.inbox.filter(x => x.s === state.season && x.w >= state.week - 1 && ['transfer', 'medical', 'world', 'award', 'board'].includes(x.type)).slice(0, 8)) ev.push(m.title.replace(/^[^\wÁÉÍÓÚ¡¿]+/, ''));
    const nx = postContext(state).next; if (nx) ev.push(`Próximo partido: contra ${nx}`);
    return [...new Set(ev)];
  }
  /** Aplica el feed semanal generado por la IA: publicaciones de cuentas reales de tu red con sus comentarios. */
  function applyAIFeed(state, data, accounts) {
    const byId = Object.fromEntries(accounts.map(a => [a.id, a]));
    const pe = Object.fromEntries((state.personas || []).map(x => [x.id, x]));
    const kindOf = t => ({ fan: 'fan', ultra: 'fan', angry: 'fan', nostalgic: 'fan', neutral: 'fan', press: 'press', analyst: 'press', rival: 'rival', troll: 'troll', hater: 'troll', bot: 'troll', player: 'player' }[t] || 'fan');
    let n = 0;
    for (const p of data.posts || []) {
      const a = byId[p.authorId]; if (!a) continue;
      let base;
      if (p.authorId.startsWith('ins:')) base = insiderAcc(p.authorId.slice(4));
      else if (p.authorId.startsWith('pl:')) base = { author: a.name, handle: '@' + a.handle, avatar: '⚽', kind: 'player', verified: true };
      else base = { author: a.name, handle: '@' + a.handle, avatar: pe[p.authorId]?.avatar || '🙂', kind: kindOf(a.type), personaId: p.authorId };
      const po = post(state, { ...base, text: p.text, situation: p.situation, noReplies: true, ai: true, mood: { victoria: 'W', racha_buena: 'W', derrota: 'L', racha_mala: 'L', empate: 'D' }[p.situation] });
      po.replies = (p.comments || []).map((c, i) => { const x = pe[c.personaId], acc = byId[c.personaId]; return { id: 200 + i, type: x ? personaType(x) : acc?.type || 'neutral', personaId: x ? c.personaId : undefined, author: acc?.name || 'Usuario', handle: '@' + (acc?.handle || 'usuario'), avatar: x?.avatar || '🙂', text: c.text, likes: c.likes, ai: true }; }).sort((a, b) => b.likes - a.likes);
      po.comments = Math.max(po.comments, po.replies.length);
      n++;
    }
    return n;
  }

  function chatter(state, rng) {
    const me = state.teams[state.userTeamId];
    const p = rng.pick(me.squad);
    const tag = '#' + me.name.replace(/[^A-Za-zÁÉÍÓÚáéíóúÑñ0-9]/g, '');
    const recent = new Set((state.social || []).slice(0, 40).map(x => x.text));
    // a veces, una publicación que la IA escribió antes (banco), firmada por un perfil de la comunidad del mismo tipo
    ensurePersonas(state);
    const aiPosts = AI_BANK.filter(e => e.kind === 'post' && (!e.club || e.club === me.name) && e.type !== 'player');
    if (aiPosts.length && rng.chance(0.45)) {
      for (let k = 0; k < 6; k++) {
        const e = rng.pick(aiPosts), who = rng.pick(state.personas.filter(x => !x.muted && personaType(x) === e.type));
        const text = fillSlots(state, e.text, rng, p.name.split(' ').pop(), p.name.split(' ').pop());
        if (!who || recent.has(text) || /\{\w+\}/.test(text)) continue;
        return post(state, { author: who.name, handle: '@' + who.handle, avatar: who.avatar, kind: e.type === 'rival' ? 'rival' : e.type === 'troll' || e.type === 'hater' ? 'troll' : 'fan', personaId: who.id, situation: e.situation, text });
      }
    }
    const fan = rng.pick(state.personas.filter(x => !x.muted && ['fan', 'ultra'].includes(personaType(x)))) || { name: 'MiClubMiVida', handle: 'miclubmivida', avatar: '❤️' };
    const angry = rng.pick(state.personas.filter(x => !x.muted && ['angry', 'hater'].includes(personaType(x)))) || { name: 'HinchaHarto', handle: 'hinchaharto', avatar: '😤' };
    const troll = rng.pick(state.personas.filter(x => !x.muted && personaType(x) === 'troll')) || { name: 'TrolMaster', handle: 'trolmaster', avatar: '🤡' };
    const nost = rng.pick(state.personas.filter(x => !x.muted && personaType(x) === 'nostalgic')) || { name: 'AbueloFutbolero', handle: 'abuelofutbolero', avatar: '👴' };
    const by = (x, kind, text, extra = {}) => ({ author: x.name, handle: '@' + x.handle, avatar: x.avatar, kind, text, personaId: x.id, ...extra });
    const nx = postContext(state).next || 'el próximo rival';
    const opts = [
      by(fan, 'fan', rng.pick([`Contando los días para el partido contra ${nx} 😍 ${tag}`, `¿Quién va al estadio este finde? Yo ya tengo la entrada 🎟️ ${tag}`, `${p.name} merece más minutos, lo digo y lo sostengo 💪`, `Hoy me puse la camiseta para ir al trabajo. Orgullo ${tag} 💙`, `Vamos ${me.name}, este año se puede 🔥`])),
      by(angry, 'fan', rng.pick([`¿Alguien me explica por qué ${p.name} sigue jugando? ${tag}`, `Con este planteamiento no vamos a ningún lado. ${state.metadata.managerName} despierta 😤`, `La directiva duerme mientras los rivales se refuerzan 🙄`, `Otra semana sin un fichaje de verdad…`]), { mood: 'L' }),
      by(troll, 'troll', rng.pick([`${me.name} campeón… del FIFA de mi primo 🤡`, `Filtración exclusiva: ${p.name} pidió el cambio para ir a comer 🍕`, `Encuesta: ¿${me.name} gana algo este año? A) No B) Tampoco 🤡`, `Me contó mi tío que trabaja en Nintendo que ${me.name} ficha a Messi 😂`, `Modo carrera de ${me.name}: dificultad leyenda 🤡`])),
      by(nost, 'fan', rng.pick([`En mis tiempos ${me.name} jugaba con alma. Qué recuerdos 👴`, `Hoy se cumplen años de aquel gol histórico… qué época 🥲`, `Los de antes sudaban la camiseta de verdad 👴`])),
      { author: 'Analista_Táctico', handle: '@analista_tactico', avatar: '📊', kind: 'press', text: rng.pick([`Hilo 🧵: por qué ${p.name} es clave en el sistema de ${state.metadata.managerName}. ${tag}`, `Dato: ${me.name} gana más duelos cuando presiona alto. ¿Lo veremos contra ${nx}? 📊`, `Análisis: el ${state.user.formation} de ${state.metadata.managerName} y sus puntos débiles 🧵`]) },
      { author: p.name, handle: '@' + p.name.toLowerCase().replace(/\s+/g, ''), avatar: '⚽', kind: 'player', verified: true, text: rng.pick(['Trabajando duro 💪', 'Gran sesión hoy con los compañeros 🔥', `Gracias por todo el cariño ❤️ ${tag}`, 'Día de recuperación 🧊', `A por el partido contra ${nx} 💪 ${tag}`, 'Familia y descanso antes de volver al trabajo 🙏']) },
    ];
    const fresh = opts.filter(o => !recent.has(o.text));
    if (fresh.length) post(state, rng.pick(fresh));
  }

  function chatterLegacy(state, rng) {
    const me = state.teams[state.userTeamId];
    const p = rng.pick(me.squad);
    const tag = '#' + me.name.replace(/[^A-Za-zÁÉÍÓÚáéíóúÑñ0-9]/g, '');
    const opts = [
      { author: 'Analista_Táctico', handle: '@analista_tactico', avatar: '📊', kind: 'press', text: `Hilo 🧵: por qué ${p.name} es clave en el sistema de ${state.metadata.managerName}. ${tag}` },
      { author: 'MiClubMiVida', handle: '@miclubmivida', avatar: '❤️', kind: 'fan', text: `Contando los días para el próximo partido 😍 ${tag}` },
      { author: 'HinchaHarto', handle: '@hinchaharto', avatar: '😤', kind: 'fan', mood: 'L', text: `¿Alguien me explica por qué ${p.name} sigue jugando? ${tag}` },
      { author: 'Mercado Insider', handle: '@MercadoInsider', avatar: '🕵️', kind: 'rumor', text: `👀 Movimientos en ${me.name}: ojo al mercado en las próximas semanas.` },
      { author: p.name, handle: '@' + p.name.toLowerCase().replace(/\s+/g, ''), avatar: '⚽', kind: 'player', verified: true, text: rng.pick(['Trabajando duro 💪', 'Gran sesión hoy con los compañeros 🔥', `Gracias por todo el cariño ❤️ ${tag}`, 'Día de recuperación 🧊']) },
      { author: 'TrolMaster', handle: '@trolmaster', avatar: '🤡', kind: 'troll', text: `${me.name} campeón… del FIFA de mi primo 🤡` },
    ];
    post(state, rng.pick(opts));
  }

  /** Lo arriesgado divide: la barra y parte de la afición lo celebran; prensa y neutrales, no. */
  function riskyReaction(state, rng) {
    ensurePersonas(state);
    const FX = { ultra: 8, fan: 3, angry: 2, nostalgic: -3, neutral: -6, press: 0, analyst: 0, hater: -2 };
    for (const pe of state.personas) {
      if (FIXED_TYPES.has(pe.base)) continue;
      const t = personaType(pe);
      pe.attitude = Math.max(-100, Math.min(100, pe.attitude + (FX[t] ?? 0) * (0.6 + rng() * 0.8)));
    }
  }

  // ─── Un par de hinchas por cada club de la liga ───
  const RIVAL_NAMES = ['Hincha_{s}', '{s}DeCorazón', 'Pasión{s}', 'Ultra_{s}', '{s}_Siempre', 'ElDel{s}'];
  const RIVAL_LINES = {
    W: ['Ganaron de suerte. Ya los veremos contra el {t} 😏', 'Disfruten mientras dure, el {t} es el que manda', 'Ni así llegan a nuestra altura 😂'],
    L: ['JAJAJA a llorar al rincón 😂 Saludos desde el {t}', 'Les queda grande todo. Aguante el {t} 💪', 'Otra derrota más, ya es costumbre 🥱'],
    D: ['Ni para ganar sirven jaja', 'Empate con olor a derrota 😂'],
    X: ['El {t} es más grande, y lo saben 😏', '¿Hablaban de nosotros? El {t} no se toca 👀', 'Nos vemos en la cancha, ahí se habla 🔥'],
  };
  function rivalFans(state, teamId) {
    state.rivalFans = state.rivalFans || {};
    if (state.rivalFans[teamId]) return state.rivalFans[teamId];
    const t = state.teams[teamId];
    const rng = makeRng(`${state.seed}:rf:${teamId}`);
    const s = t.name.replace(/^(FC|CF|Club|CA|SC)\s+/i, '').replace(/\s+(FC|SC|CF)$/i, '').replace(/[^A-Za-zÁÉÍÓÚáéíóúÑñ0-9]/g, '').slice(0, 14);
    const names = [...RIVAL_NAMES].sort(() => rng() - 0.5).slice(0, 2).map(n => n.replace('{s}', s));
    state.rivalFans[teamId] = names.map((n, i) => ({ id: `rf-${teamId}-${i}`, name: n, handle: n.toLowerCase() + rng.int(1, 99), team: teamId, avatar: i ? '😏' : '🙄' }));
    return state.rivalFans[teamId];
  }

  /** Seguidores: evolución semanal por resultados y títulos. */
  function followersWeekly(state, reports) {
    const u = state.user;
    let g = 0.002 + (u.fans - 55) / 10000;
    for (const r of reports) {
      const isHome = r.h === state.userTeamId; const my = isHome ? r.hg : r.ag, op = isHome ? r.ag : r.hg;
      g += my > op ? 0.006 : my < op ? -0.004 : 0.001;
      if (state.cups?.[r.comp]?.type !== 'domestic' && Cups.CONT[r.comp]) g += 0.004;
    }
    u.followers = Math.max(1000, Math.round(u.followers * (1 + g)));
    u.followerHistory = (u.followerHistory || []).concat(u.followers).slice(-40);
    u.hype = 0; 
  }

  // ═════════════════════ Decisiones durante el partido ═════════════════════
  /**
   * Genera una decisión para el partido del usuario según lo que pasa (o null).
   * live: { side, minute, score:[h,a], on:[{p,slot,fatigue}], bench, booked:[ids] }
   * Cada opción devuelve una acción que la interfaz aplica con los ganchos del partido.
   */
  function matchDecision(state, live, used) {
    const rng = makeRng(`${state.seed}:mdec:${state.season}:${state.week}:${live.minute}:${used.length}`);
    const my = live.side === 0 ? live.score[0] : live.score[1], op = live.side === 0 ? live.score[1] : live.score[0];
    const diff = my - op;
    const on = live.on.filter(e => e.slot !== 'GK');
    const cands = [];
    const tired = on.slice().sort((a, b) => a.fatigue - b.fatigue)[0];
    const booked = on.find(e => live.booked.includes(e.p.id));
    const knock = rng.pick(on);
    const young = live.bench.filter(b => b.age <= 20).sort((a, b) => b.pot - a.pot)[0];
    if (!used.includes('knock') && knock) cands.push({ id: 'knock', title: '🩹 Jugador tocado', text: `${knock.p.name} ha recibido un golpe y se resiente. Dice que puede seguir.`, options: [
      { label: 'Que siga jugando', act: { knock: knock.p.id }, note: `${knock.p.name} sigue en el campo… con riesgo de que se agrave.` },
      { label: 'Cambiarlo por precaución', act: { sub: knock.p.id }, note: `${knock.p.name} se retira por precaución.` }] });
    if (!used.includes('hot') && booked) cands.push({ id: 'hot', title: '🟨 Amonestado y caliente', text: `${booked.p.name} tiene amarilla y está discutiendo con todo el mundo.`, options: [
      { label: 'Cambiarlo ya', act: { sub: booked.p.id }, note: `${booked.p.name} se va al banquillo enfadado.`, mor: -3 },
      { label: 'Pedirle calma desde la banda', act: { hot: booked.p.id, chance: 0.6, ok: { hotOff: true }, okNote: `${booked.p.name} se calma.`, failNote: `${booked.p.name} no hace caso: sigue al límite.` } },
      { label: 'Que siga así, nos da intensidad', act: { hot: booked.p.id, boost: [[booked.p.id, 1.5]] }, note: `${booked.p.name} sigue a tope… y al borde de la expulsión.` }] });
    if (!used.includes('tired') && tired && tired.fatigue < 0.92 && live.minute > 55) cands.push({ id: 'tired', title: '🥵 Pide el cambio', text: `${tired.p.name} hace gestos al banquillo: está agotado.`, options: [
      { label: 'Cambiarlo', act: { sub: tired.p.id }, note: `${tired.p.name} se retira.` },
      { label: 'Aguanta un poco más', act: { chance: 0.5, ok: { boost: [[tired.p.id, 1]] }, fail: { knock: tired.p.id }, okNote: `${tired.p.name} saca fuerzas de donde no hay.`, failNote: `${tired.p.name} sigue, pero está al límite físico.` } }] });
    if (!used.includes('allin') && diff < 0 && live.minute >= 70) cands.push({ id: 'allin', title: '🎲 Todo o nada', text: 'Vamos perdiendo y queda poco. El segundo entrenador propone arriesgarlo todo: tres delanteros y presión total.', options: [
      { label: '¡A por todas!', act: { mentality: 1, pressing: 1, boostAll: 0.8, chance: 0.25, ok: { goal: true }, okNote: '¡La apuesta funciona!', failNote: 'El equipo se vuelca al ataque…' } },
      { label: 'Mantener el plan', act: {}, note: 'Mantienes la calma táctica.' }] });
    if (!used.includes('time') && diff === 1 && live.minute >= 75) cands.push({ id: 'time', title: '⏳ Gestionar el resultado', text: 'Ganamos por la mínima. ¿Pedimos al equipo que pierda tiempo?', options: [
      { label: 'Sí, enfriar el partido', act: { mentality: -1, cardRisk: 1.8 }, note: 'El equipo se cierra y enfría el juego. Más riesgo de amarillas.' },
      { label: 'No, a por el segundo', act: { mentality: 1 }, note: 'Seguimos buscando el gol de la tranquilidad.' }] });
    if (!used.includes('young') && young && live.minute >= 60 && live.minute <= 85) cands.push({ id: 'young', title: '🌱 La grada pide al canterano', text: `La afición corea el nombre de ${young.name} (${young.age} años, potencial ${young.pot}).`, options: [
      { label: `Darle minutos a ${young.name}`, act: { subIn: young.id, fans: 3, mor: [[young.id, 8]] }, note: `¡Debut ante su gente! La afición enloquece.` },
      { label: 'No es el momento', act: { fans: -2 }, note: 'La grada silba la decisión.' }] });
    if (!used.includes('ref') && live.minute > 20 && rng.chance(0.5)) cands.push({ id: 'ref', title: '🧑‍⚖️ Árbitro polémico', text: 'El árbitro no pita una falta clarísima sobre uno de tus jugadores. El banquillo está encendido.', options: [
      { label: 'Protestar con todo', act: { chance: 0.5, ok: { boostAll: 0.6 }, fail: { cardRisk: 1.5 }, okNote: 'Tu enfado contagia al equipo, que sale enchufado.', failNote: 'El árbitro te advierte y se pone más estricto con tu equipo.' } },
      { label: 'Pedir calma', act: { boostAll: 0.2 }, note: 'Mantienes la compostura.' }] });
    const avail = cands.filter(c => !used.includes(c.id));
    return avail.length ? rng.pick(avail) : null;
  }

  // ═════════════════════ Eventos con decisiones ═════════════════════
  const pickPlayer = (state, rng, f) => {
    const list = state.teams[state.userTeamId].squad.filter(f || (() => true));
    return list.length ? rng.pick(list) : null;
  };
  const EVENTS = [
    { id: 'charity', when: s => true, make: (s, rng) => ({ title: 'Visita solidaria al hospital infantil', body: 'Una fundación invita a la plantilla a visitar el hospital infantil de la ciudad. Coincide con una sesión de entrenamiento.',
      options: ['Ir toda la plantilla', 'Enviar solo al capitán y dos jugadores', 'Declinar la invitación'] }),
      resolve: (s, d, i) => { const sq = s.teams[s.userTeamId].squad;
        if (i === 0) { s.user.fans = clamp(s.user.fans + 5, 5, 100); sq.forEach(p => { p.mor = clamp(p.mor + 3, 10, 100); p.fit = Math.min(100, p.fit + 2); }); return 'Una jornada emotiva: la afición y el vestuario salen reforzados. Se pierde algo de trabajo táctico.'; }
        if (i === 1) { s.user.fans = clamp(s.user.fans + 2, 5, 100); return 'Gesto bien recibido. Las fotos del capitán con los niños circulan por las redes.'; }
        s.user.fans = clamp(s.user.fans - 3, 5, 100); return 'Algunos medios critican que el club no haya ido.'; } },
    { id: 'tvdeal', when: s => true, make: (s, rng) => { const amt = roundMoney(s.user.revBase * rng.normal(0.35, 0.08)); return { amt,
      title: 'Una plataforma quiere grabar un documental', body: `Una plataforma de streaming ofrece <b>${money(amt)}</b> por grabar el día a día del vestuario durante la temporada.`,
      options: ['Aceptar con acceso total', 'Aceptar con acceso limitado (mitad de dinero)', 'Rechazar'] }; },
      resolve: (s, d, i) => { const sq = s.teams[s.userTeamId].squad;
        if (i === 0) { s.user.budget += d.amt; addIncome(s, 'Derechos audiovisuales', d.amt); s.user.followers = Math.round(s.user.followers * 1.06); sq.forEach(p => { if (persOf(p) === 'Sensible') p.mor = clamp(p.mor - 6, 10, 100); }); return `Ingresamos ${money(d.amt)} y ganamos seguidores. A los más reservados del vestuario no les gustan las cámaras.`; }
        if (i === 1) { const a = roundMoney(d.amt / 2); s.user.budget += a; addIncome(s, 'Derechos audiovisuales', a); s.user.followers = Math.round(s.user.followers * 1.02); return `Acuerdo cerrado: ${money(a)} y las cámaras fuera del vestuario.`; }
        return 'El vestuario agradece la intimidad.'; } },
    { id: 'pena', when: s => true, make: (s, rng) => { const cities = ['Madrid', 'Nueva York', 'Milán', 'Buenos Aires', 'Bogotá', 'Ciudad de México', 'Barcelona', 'Lima', 'Santiago', 'Miami'];
      const c = rng.pick(cities); return { c, title: `La peña de ${c} cumple 25 años`, body: `La peña oficial del club en ${c} celebra su aniversario y pide un vídeo del equipo o la visita de un jugador.`, options: ['Mandar a un jugador (2 días)', 'Grabar un vídeo de la plantilla', 'Enviar una camiseta firmada'] }; },
      resolve: (s, d, i) => {
        if (i === 0) { const p = s.teams[s.userTeamId].squad.filter(x => !x.inj).sort((a, b) => a.ovr - b.ovr)[3]; if (p) p.fit = Math.max(60, p.fit - 10); s.user.fans = clamp(s.user.fans + 4, 5, 100); s.user.followers = Math.round(s.user.followers * 1.01); return `${p ? p.name : 'Un jugador'} viaja a ${d.c}: la peña enloquece. Vuelve algo cansado.`; }
        if (i === 1) { s.user.fans = clamp(s.user.fans + 2, 5, 100); return `El vídeo se proyecta en la fiesta de ${d.c} y se hace viral entre los hinchas.`; }
        s.user.fans = clamp(s.user.fans + 1, 5, 100); return 'La camiseta firmada preside la sede de la peña.'; } },
    { id: 'agent', when: s => true, make: (s, rng) => { const p = pickPlayer(s, rng, x => x.ovr >= teamStrength(s.teams[s.userTeamId]) + 2 && x.contract <= 2); return p && { p: p.id,
      title: `Un gigante tienta a ${p.name}`, body: `El agente de ${p.name} confirma que un club grande de Europa ha preguntado por él. Le queda poco contrato y el jugador está pensándoselo.`,
      options: ['Ofrecer renovación ya', 'Decirle que no saldrá por menos de su cláusula', 'Dejarle decidir'] }; },
      resolve: (s, d, i) => { const p = findPlayer(s, d.p)?.p; if (!p) return '—';
        if (i === 0) { p.mor = clamp(p.mor + 8, 10, 100); return `${p.name} valora el gesto. Abre la negociación de renovación desde su ficha.`; }
        if (i === 1) { p.mor = clamp(p.mor - 8, 10, 100); s.user.fans = clamp(s.user.fans + 2, 5, 100); return 'Mensaje firme. La afición lo aplaude; el jugador, no tanto.'; }
        p.mor = clamp(p.mor + 3, 10, 100); if (!s.user.listed.includes(p.id) && Math.random() < 0.4) s.user.listed.push(p.id); return `${p.name} agradece la libertad. Puede que lleguen ofertas.`; } },
    { id: 'pitch', when: s => true, make: () => ({ title: 'El césped del estadio está en mal estado', body: 'Las lluvias han dejado el campo muy dañado. El jardinero pide renovarlo antes del próximo partido en casa.',
      options: ['Renovar el césped (coste alto)', 'Parche de emergencia', 'Jugar así'] }),
      resolve: (s, d, i) => { const c = roundMoney(s.user.revBase * 0.15);
        if (i === 0) { s.user.budget -= c; addExpense(s, 'Gastos de estadio', c); return `Césped nuevo por ${money(c)}. El campo luce perfecto.`; }
        if (i === 1) { const h = roundMoney(c / 4); s.user.budget -= h; addExpense(s, 'Gastos de estadio', h); return `Parche por ${money(h)}. Aguantará unas semanas.`; }
        s.teams[s.userTeamId].squad.forEach(p => { p.fit = Math.max(50, p.fit - 3); }); return 'Se juega en un patatal: más riesgo de lesiones y peor juego.'; } },
    { id: 'raise', when: s => true, make: (s, rng) => { const p = pickPlayer(s, rng, x => x.ovr >= teamStrength(s.teams[s.userTeamId]) && x.contract >= 2); return p && { p: p.id,
      title: `${p.name} pide un aumento`, body: `El representante de ${p.name} dice que su cliente cobra por debajo de su nivel (${money(p.wage)}/sem) y exige una mejora del 25%.`,
      options: ['Aceptar el aumento', 'Prometer revisarlo en verano', 'Negarse'] }; },
      resolve: (s, d, i) => { const p = findPlayer(s, d.p)?.p; if (!p) return 'El jugador ya no está en el club.';
        if (i === 0) { p.wage = roundMoney(p.wage * 1.25); p.mor = clamp(p.mor + 15, 10, 100); return `${p.name} está encantado. Nuevo salario: ${money(p.wage)}/sem.`; }
        if (i === 1) { p.mor = clamp(p.mor - 4, 10, 100); return `${p.name} acepta esperar, aunque no está del todo convencido.`; }
        p.mor = clamp(p.mor - 18, 10, 100); return `${p.name} se siente infravalorado. Su moral cae.`; } },
    { id: 'party', when: s => true, make: (s, rng) => { const p = pickPlayer(s, rng, x => x.age < 30); return p && { p: p.id,
      title: `${p.name}, cazado de fiesta`, body: `Unas fotos muestran a ${p.name} de fiesta hasta las 5 de la mañana dos días antes del partido. Las redes arden.`,
      options: ['Multarlo (2 semanas de sueldo)', 'Apartarlo una semana', 'Restarle importancia'] }; },
      resolve: (s, d, i) => { const p = findPlayer(s, d.p)?.p; if (!p) return '—';
        if (i === 0) { s.user.budget += p.wage * 2; p.mor = clamp(p.mor - 8, 10, 100); s.user.fans = clamp(s.user.fans + 2, 5, 100); return `Multa ejemplar. La afición lo aprueba; ${p.name} no tanto.`; }
        if (i === 1) { p.sus = Math.max(p.sus, 1); p.mor = clamp(p.mor - 12, 10, 100); s.user.boardConf = clamp(s.user.boardConf + 3, 0, 100); return `${p.name} se pierde el próximo partido. La directiva valora la mano dura.`; }
        p.mor = clamp(p.mor + 5, 10, 100); s.user.fans = clamp(s.user.fans - 5, 5, 100); s.user.boardConf = clamp(s.user.boardConf - 3, 0, 100); return 'El jugador te lo agradece, pero afición y directiva no lo ven con buenos ojos.'; } },
    { id: 'press', when: s => !!nextUserFixture(s)?.h, make: (s) => { const n = nextUserFixture(s); const opp = s.teams[n.h === s.userTeamId ? n.a : n.h]; return opp && { opp: opp.id,
      title: 'Rueda de prensa caliente', body: `Un periodista te pregunta por unas declaraciones del entrenador de ${opp.name}, que dijo que tu equipo "juega a nada".`,
      options: ['Responder con dureza', 'Respuesta diplomática', 'Elogiar al rival'] }; },
      resolve: (s, d, i) => { const sq = s.teams[s.userTeamId].squad;
        if (i === 0) { sq.forEach(p => { if (['Temperamental', 'Líder'].includes(persOf(p))) p.mor = clamp(p.mor + 6, 10, 100); else if (persOf(p) === 'Sensible') p.mor = clamp(p.mor - 3, 10, 100); }); s.user.fans = clamp(s.user.fans + 4, 5, 100); return 'Titulares incendiarios. Los temperamentales se vienen arriba y la afición lo celebra.'; }
        if (i === 1) { s.user.boardConf = clamp(s.user.boardConf + 2, 0, 100); return 'Respuesta elegante. La directiva aprecia la imagen del club.'; }
        sq.forEach(p => { if (persOf(p) === 'Tranquilo' || persOf(p) === 'Sensible') p.mor = clamp(p.mor + 3, 10, 100); }); return 'Rebajas la tensión. El vestuario llega tranquilo al partido.'; } },
    { id: 'tour', when: s => transferWindow(s).open, make: (s) => ({ amount: roundMoney(s.user.revBase * 2.5),
      title: 'Invitación a un torneo amistoso', body: `Un organizador ofrece ${money(roundMoney(s.user.revBase * 2.5))} por jugar un amistoso internacional entre semana.`,
      options: ['Aceptar', 'Rechazar para descansar'] }),
      resolve: (s, d, i) => { if (i === 0) { s.user.budget += d.amount; addIncome(s, 'Amistosos', d.amount); s.teams[s.userTeamId].squad.forEach(p => p.fit = Math.max(40, p.fit - 12)); s.user.fans = clamp(s.user.fans + 2, 5, 100); return `Ingresamos ${money(d.amount)}, pero los jugadores llegan más cansados.`; }
        s.teams[s.userTeamId].squad.forEach(p => p.fit = Math.min(100, p.fit + 6)); return 'El equipo aprovecha para descansar.'; } },
    { id: 'fanprotest', when: s => (s.user.prices.general / refPrice(s, 'general')) > 1.15 || s.user.fans < 40, make: () => ({
      title: 'La afición protesta', body: 'Peñas de aficionados cuelgan pancartas criticando el precio de las entradas y la marcha del equipo.',
      options: ['Bajar precios un 15%', 'Reunirse con las peñas', 'Ignorar las protestas'] }),
      resolve: (s, d, i) => { if (i === 0) { for (const k of Object.keys(SECTORS)) s.user.prices[k] = Math.round(s.user.prices[k] * 0.85); s.user.fans = clamp(s.user.fans + 10, 5, 100); return 'Precios rebajados. La afición lo agradece.'; }
        if (i === 1) { s.user.fans = clamp(s.user.fans + 5, 5, 100); return 'La reunión calma los ánimos por ahora.'; }
        s.user.fans = clamp(s.user.fans - 8, 5, 100); return 'Las protestas van a más.'; } },
    { id: 'injurycare', when: s => s.teams[s.userTeamId].squad.some(p => p.inj >= 3), make: (s) => { const p = s.teams[s.userTeamId].squad.filter(x => x.inj >= 3).sort((a, b) => b.ovr - a.ovr)[0]; return { p: p.id, cost: roundMoney(s.user.revBase * 0.8),
      title: `Tratamiento especial para ${p.name}`, body: `Los médicos proponen un tratamiento en una clínica especializada (${money(roundMoney(s.user.revBase * 0.8))}) que podría reducir a la mitad la baja de ${p.name} (${p.inj} semanas).`,
      options: ['Pagar el tratamiento', 'Recuperación normal'] }; },
      resolve: (s, d, i) => { const p = findPlayer(s, d.p)?.p; if (!p) return '—'; if (i === 0) { s.user.budget -= d.cost; addExpense(s, 'Servicios médicos', d.cost); p.inj = Math.max(1, Math.ceil(p.inj / 2)); p.mor = clamp(p.mor + 5, 10, 100); return `${p.name} volverá en ${p.inj} semana(s).`; } return 'Seguirá el plan de recuperación habitual.'; } },
    { id: 'youngstar', when: s => (s.user.academy || []).length > 0, make: (s) => { const y = s.user.academy.slice().sort((a, b) => b.pot - a.pot)[0]; return { y: y.id,
      title: `${y.name} brilla en la cantera`, body: `El director de la cantera insiste: ${y.name} (${y.age} años, potencial ${y.pot}) está listo para entrenar con el primer equipo.`,
      options: ['Subirlo al primer equipo', 'Que siga en la cantera'] }; },
      resolve: (s, d, i) => { if (i === 0) { const r = promoteYouth(s, d.y); return r.msg || 'Hecho.'; } return 'Seguirá formándose un tiempo más.'; } },
    { id: 'split', when: s => teamMorale(s) < 55, make: (s, rng) => { const cap = findPlayer(s, s.user.captain)?.p; const p = pickPlayer(s, rng, x => x.id !== s.user.captain && x.mor < 50); return cap && p && { cap: cap.id, p: p.id,
      title: 'Vestuario dividido', body: `Discusión fuerte en el entrenamiento entre el capitán ${cap.name} y ${p.name}. Parte del vestuario toma partido.`,
      options: [`Apoyar al capitán`, `Apoyar a ${p.name}`, 'Reunión con toda la plantilla'] }; },
      resolve: (s, d, i) => { const cap = findPlayer(s, d.cap)?.p, p = findPlayer(s, d.p)?.p; if (!cap || !p) return '—';
        if (i === 0) { cap.mor = clamp(cap.mor + 8, 10, 100); p.mor = clamp(p.mor - 15, 10, 100); return 'El capitán sale reforzado; el otro jugador, tocado.'; }
        if (i === 1) { p.mor = clamp(p.mor + 10, 10, 100); cap.mor = clamp(cap.mor - 10, 10, 100); s.teams[s.userTeamId].squad.forEach(x => { if (persOf(x) === 'Líder') x.mor = clamp(x.mor - 4, 10, 100); }); return 'Desautorizas al capitán. A los líderes del vestuario no les gusta.'; }
        s.teams[s.userTeamId].squad.forEach(x => x.mor = clamp(x.mor + 3, 10, 100)); return 'La reunión limpia el ambiente. El grupo sale más unido.'; } },
    { id: 'betsponsor', when: s => true, make: (s) => ({ amount: roundMoney(s.user.revBase * 2),
      title: 'Oferta de una casa de apuestas', body: `Una casa de apuestas ofrece ${money(roundMoney(s.user.revBase * 2))} por una campaña puntual con la imagen del club.`,
      options: ['Aceptar', 'Rechazar por imagen'] }),
      resolve: (s, d, i) => { if (i === 0) { s.user.budget += d.amount; addIncome(s, 'Campañas comerciales', d.amount); s.user.fans = clamp(s.user.fans - 5, 5, 100); s.user.boardConf = clamp(s.user.boardConf + 2, 0, 100); return `Ingresamos ${money(d.amount)}. Parte de la afición critica la decisión.`; }
        s.user.fans = clamp(s.user.fans + 3, 5, 100); return 'La afición aplaude que el club cuide su imagen.'; } },
    { id: 'legend', when: s => true, make: (s) => ({ cost: roundMoney(s.user.revBase * 0.6),
      title: 'Homenaje a una leyenda', body: `Un exjugador histórico del club celebra su aniversario. Organizar un homenaje en el estadio costaría ${money(roundMoney(s.user.revBase * 0.6))}.`,
      options: ['Organizar el homenaje', 'Solo un comunicado'] }),
      resolve: (s, d, i) => { if (i === 0) { s.user.budget -= d.cost; addExpense(s, 'Eventos del club', d.cost); s.user.fans = clamp(s.user.fans + 7, 5, 100); return 'Una noche emotiva. La afición, entregada.'; } return 'Comunicado publicado.'; } },
    { id: 'wantsout', when: s => s.teams[s.userTeamId].squad.some(p => p.mor < 30), make: (s) => { const p = s.teams[s.userTeamId].squad.filter(x => x.mor < 30).sort((a, b) => b.ovr - a.ovr)[0]; return { p: p.id,
      title: `${p.name} quiere salir`, body: `${p.name} pide públicamente salir del club en el próximo mercado.`,
      options: ['Ponerlo en venta', 'Convencerlo con más minutos', 'Mano dura: no se va'] }; },
      resolve: (s, d, i) => { const p = findPlayer(s, d.p)?.p; if (!p) return '—';
        if (i === 0) { if (!s.user.listed.includes(p.id)) s.user.listed.push(p.id); p.mor = clamp(p.mor + 10, 10, 100); return `${p.name} pasa a la lista de transferibles.`; }
        if (i === 1) { p.role = 'starter'; p.mor = clamp(p.mor + 12, 10, 100); return `Le prometes ser titular. Más vale cumplirlo…`; }
        p.mor = clamp(p.mor - 10, 10, 100); s.teams[s.userTeamId].squad.forEach(x => { if (persOf(x) === 'Líder') x.mor = clamp(x.mor + 2, 10, 100); }); return 'Te mantienes firme. El jugador está muy molesto.'; } },
    // ── vida personal de los jugadores
    { id: 'baby', when: s => true, make: (s, rng) => { const p = pickPlayer(s, rng, x => x.age >= 24 && x.age <= 34); return p && { p: p.id,
      title: `¡${p.name} va a ser padre!`, body: `${p.name} pide unos días libres: su pareja está a punto de dar a luz.`,
      options: ['Darle libre toda la semana', 'Que se pierda solo un entrenamiento', 'Pedirle que se quede'] }; },
      resolve: (s, d, i) => { const p = findPlayer(s, d.p)?.p; if (!p) return '—';
        if (i === 0) { p.mor = clamp(p.mor + 15, 10, 100); p.fit = Math.min(100, p.fit + 5); p.sus = Math.max(p.sus, 1); s.teams[s.userTeamId].squad.forEach(x => { if (persOf(x) === 'Sensible') x.mor = clamp(x.mor + 2, 10, 100); }); return `¡Enhorabuena! ${p.name} vuelve feliz, aunque se pierde el próximo partido.`; }
        if (i === 1) { p.mor = clamp(p.mor + 6, 10, 100); return `${p.name} llega a tiempo al nacimiento y vuelve enseguida.`; }
        p.mor = clamp(p.mor - 20, 10, 100); s.user.fans = clamp(s.user.fans - 4, 5, 100); return `La decisión trasciende y cae fatal. ${p.name} está muy dolido.`; } },
    { id: 'flu', when: s => true, make: (s, rng) => { const p = pickPlayer(s, rng, x => !x.inj && x.ovr >= teamStrength(s.teams[s.userTeamId])); return p && { p: p.id,
      title: `${p.name}, con fiebre`, body: `${p.name} se ha levantado con gripe. Los médicos recomiendan reposo, pero es una pieza clave.`,
      options: ['Reposo absoluto', 'Que se entrene suave e intente jugar'] }; },
      resolve: (s, d, i) => { const p = findPlayer(s, d.p)?.p; if (!p) return '—';
        if (i === 0) { p.inj = Math.max(p.inj, 1); return `${p.name} se perderá el próximo partido, pero volverá recuperado.`; }
        const rng = makeRng(`${s.seed}:flu:${s.week}`); p.fit = Math.max(40, p.fit - 20);
        if (rng.chance(0.3)) { p.inj = 2; return `Mala idea: ${p.name} recae y estará dos semanas de baja.`; }
        return `${p.name} juega, pero muy mermado físicamente.`; } },
    { id: 'viral', when: s => true, make: (s, rng) => { const p = pickPlayer(s, rng, x => x.age <= 28); return p && { p: p.id, good: rng.chance(0.5),
      title: `Vídeo viral de ${p.name}`, body: rng.chance(0.5) ? `Un vídeo de ${p.name} haciendo una jugada imposible en el entrenamiento arrasa en redes.` : `Un vídeo de ${p.name} bailando en una discoteca a las 3 de la mañana se hace viral.`,
      options: ['Publicarlo en la cuenta del club', 'Pedirle discreción', 'No decir nada'] }; },
      resolve: (s, d, i) => { const p = findPlayer(s, d.p)?.p; if (!p) return '—';
        if (i === 0) { s.user.followers = Math.round(s.user.followers * 1.02); p.mor = clamp(p.mor + 4, 10, 100); s.user.boardConf = clamp(s.user.boardConf - 1, 0, 100); return 'El club se suma al fenómeno: +2% de seguidores.'; }
        if (i === 1) { p.mor = clamp(p.mor - 3, 10, 100); s.user.boardConf = clamp(s.user.boardConf + 1, 0, 100); return `${p.name} acepta, a regañadientes.`; }
        return 'El tema se olvida en un par de días.'; } },
    { id: 'crash', when: s => true, make: (s, rng) => { const p = pickPlayer(s, rng, x => !x.inj); return p && { p: p.id,
      title: `${p.name}, en un accidente de tráfico`, body: `${p.name} ha sufrido un pequeño accidente con su coche. Está bien, pero con molestias cervicales.`,
      options: ['Que descanse unos días', 'Revisión médica completa (cuesta dinero)'] }; },
      resolve: (s, d, i) => { const p = findPlayer(s, d.p)?.p; if (!p) return '—';
        if (i === 0) { p.inj = Math.max(p.inj, 1); p.mor = clamp(p.mor + 2, 10, 100); return `${p.name} descansará esta semana.`; }
        const c = roundMoney(s.user.revBase * 0.1); s.user.budget -= c; addExpense(s, 'Servicios médicos', c); p.mor = clamp(p.mor + 5, 10, 100); return `Todo en orden: ${p.name} puede jugar. Revisión: ${money(c)}.`; } },
    { id: 'callup', when: s => true, make: (s, rng) => { const p = pickPlayer(s, rng, x => x.ovr >= teamStrength(s.teams[s.userTeamId]) + 1 && x.age <= 31); return p && { p: p.id,
      title: `${p.name}, convocado con su selección`, body: `${Core.flag(p.nat)} La selección convoca a ${p.name} para un amistoso entre semana. Es un orgullo, pero vendrá cansado.`,
      options: ['Felicitarlo y dejarlo ir', 'Pedir a la federación que no lo cite'] }; },
      resolve: (s, d, i) => { const p = findPlayer(s, d.p)?.p; if (!p) return '—';
        if (i === 0) { p.mor = clamp(p.mor + 8, 10, 100); p.fit = Math.max(45, p.fit - 15); p.value = roundMoney(p.value * 1.05); return `${p.name} vuelve motivado y más valorado, aunque cansado.`; }
        p.mor = clamp(p.mor - 12, 10, 100); return `${p.name} se queda… muy molesto contigo.`; } },
    { id: 'position', when: s => true, make: (s, rng) => { const p = pickPlayer(s, rng, x => ['RW', 'LW', 'CM', 'CAM', 'CB', 'RB', 'LB'].includes(x.pos)); if (!p) return null;
      const to = { RW: 'ST', LW: 'ST', CM: 'CAM', CAM: 'ST', CB: 'CDM', RB: 'RW', LB: 'LW' }[p.pos];
      return { p: p.id, to, title: `${p.name} quiere cambiar de posición`, body: `${p.name} cree que rendiría mejor como ${ {ST: 'delantero centro', CAM: 'mediapunta', CDM: 'pivote', RW: 'extremo', LW: 'extremo'}[to] }.`,
        options: ['Probarlo en esa posición', 'Seguirá donde está'] }; },
      resolve: (s, d, i) => { const p = findPlayer(s, d.p)?.p; if (!p) return '—';
        if (i === 0) { const rng = makeRng(`${s.seed}:pos:${p.id}`); p.pos = d.to; p.ovr = Math.max(45, p.ovr + (rng.chance(0.4) ? 1 : -2)); p.mor = clamp(p.mor + 8, 10, 100); return `${p.name} ahora es ${d.to}. Su media pasa a ${p.ovr}.`; }
        p.mor = clamp(p.mor - 6, 10, 100); return `${p.name} acepta, pero no está contento.`; } },
    { id: 'birthday', when: s => true, make: (s, rng) => { const p = pickPlayer(s, rng); return p && { p: p.id,
      title: `Cumpleaños de ${p.name}`, body: `${p.name} celebra su cumpleaños y quiere invitar a toda la plantilla a cenar esta noche.`,
      options: ['Dar permiso', 'Solo una cena tranquila, sin salir', 'Prohibirlo: hay entrenamiento mañana'] }; },
      resolve: (s, d, i) => { const sq = s.teams[s.userTeamId].squad;
        if (i === 0) { sq.forEach(x => { x.mor = clamp(x.mor + 4, 10, 100); x.fit = Math.max(40, x.fit - 4); }); return 'Noche larga y vestuario más unido, aunque algunos llegan cansados.'; }
        if (i === 1) { sq.forEach(x => { x.mor = clamp(x.mor + 2, 10, 100); }); return 'Una cena agradable que une al grupo.'; }
        sq.forEach(x => { x.mor = clamp(x.mor - 2, 10, 100); }); return 'El vestuario no entiende la decisión.'; } },
    { id: 'retire', when: s => s.teams[s.userTeamId].squad.some(p => p.age >= 33), make: (s) => { const p = s.teams[s.userTeamId].squad.filter(x => x.age >= 33).sort((a, b) => b.ovr - a.ovr)[0]; return { p: p.id,
      title: `${p.name} se plantea retirarse`, body: `${p.name} (${p.age} años) te confiesa que está pensando en colgar las botas a final de temporada.`,
      options: ['Convencerlo de seguir un año más', 'Ofrecerle un puesto en el cuerpo técnico', 'Respetar su decisión'] }; },
      resolve: (s, d, i) => { const p = findPlayer(s, d.p)?.p; if (!p) return '—';
        if (i === 0) { p.contract = Math.max(p.contract, 2); p.mor = clamp(p.mor + 6, 10, 100); return `${p.name} seguirá un año más.`; }
        if (i === 1) { s.teams[s.userTeamId].squad.filter(x => x.age <= 21).forEach(x => { x.pot = Math.min(95, x.pot + 1); }); p.mor = clamp(p.mor + 10, 10, 100); return `${p.name} será técnico cuando se retire. Ya ejerce de mentor: los jóvenes ganan potencial.`; }
        p.contract = 1; return `${p.name} disfrutará de su última temporada.`; } },
    { id: 'criticism', when: s => s.teams[s.userTeamId].squad.some(p => p.mor < 45), make: (s) => { const p = s.teams[s.userTeamId].squad.filter(x => x.mor < 45).sort((a, b) => b.ovr - a.ovr)[0]; return { p: p.id,
      title: `${p.name} te critica en redes`, body: `${p.name} publica una indirecta: "Hay entrenadores que no ven lo evidente…". Los medios ya lo están comentando.`,
      options: ['Multarlo y apartarlo un partido', 'Hablar con él en privado', 'Responderle públicamente'] }; },
      resolve: (s, d, i) => { const p = findPlayer(s, d.p)?.p; if (!p) return '—';
        if (i === 0) { p.sus = Math.max(p.sus, 1); p.mor = clamp(p.mor - 10, 10, 100); s.user.budget += p.wage; s.user.boardConf = clamp(s.user.boardConf + 3, 0, 100); return 'Mano dura. La directiva te respalda.'; }
        if (i === 1) { const ok = makeRng(`${s.seed}:crit:${p.id}`).chance(0.6); p.mor = clamp(p.mor + (ok ? 15 : -5), 10, 100); return ok ? `${p.name} pide disculpas. Asunto cerrado.` : `${p.name} no da su brazo a torcer.`; }
        s.user.fans = clamp(s.user.fans + 2, 5, 100); p.mor = clamp(p.mor - 15, 10, 100); s.teams[s.userTeamId].squad.forEach(x => { if (persOf(x) === 'Líder') x.mor = clamp(x.mor + 2, 10, 100); }); return 'Guerra abierta en redes. La afición está contigo; el jugador, no.'; } },
    { id: 'mentor', when: s => s.teams[s.userTeamId].squad.some(p => p.age <= 20) && s.teams[s.userTeamId].squad.some(p => p.age >= 30), make: (s) => { const y = s.teams[s.userTeamId].squad.filter(x => x.age <= 20).sort((a, b) => b.pot - a.pot)[0]; const v = s.teams[s.userTeamId].squad.filter(x => x.age >= 30).sort((a, b) => b.ovr - a.ovr)[0]; return { y: y.id, v: v.id,
      title: 'Un mentor para el canterano', body: `${v.name} se ofrece a apadrinar a ${y.name} (${y.age} años) y ayudarle a adaptarse al primer equipo.`,
      options: ['¡Gran idea!', 'Prefiero que cada uno vaya a lo suyo'] }; },
      resolve: (s, d, i) => { const y = findPlayer(s, d.y)?.p, v = findPlayer(s, d.v)?.p; if (!y || !v) return '—';
        if (i === 0) { y.pot = Math.min(95, y.pot + 2); y.mor = clamp(y.mor + 8, 10, 100); v.mor = clamp(v.mor + 5, 10, 100); return `${y.name} aprende de ${v.name}: +2 de potencial.`; }
        return 'Cada uno seguirá su camino.'; } },
    // ── el entrenador
    { id: 'offerCoach', when: s => s.user.boardConf >= 60 && s.week > 6, make: (s) => { const t = Object.values(s.teams).filter(x => x.leagueId && x.id !== s.userTeamId && x.rep >= s.teams[s.userTeamId].rep).sort(() => Math.random() - 0.5)[0]; return t && { t: t.id,
      title: `${t.name} quiere ficharte`, body: `${t.name} se ha puesto en contacto con tu agente: quieren que seas su próximo entrenador.`,
      options: ['Rechazar: estoy comprometido con el club', 'Usar la oferta para pedir más presupuesto', 'Filtrar el interés a la prensa'] }; },
      resolve: (s, d, i) => { const t = s.teams[d.t];
        if (i === 0) { s.user.boardConf = clamp(s.user.boardConf + 8, 0, 100); s.user.fans = clamp(s.user.fans + 5, 5, 100); s.teams[s.userTeamId].squad.forEach(x => { x.mor = clamp(x.mor + 2, 10, 100); }); return 'Tu lealtad conquista a directiva, afición y vestuario.'; }
        if (i === 1) { const ok = makeRng(`${s.seed}:coach:${s.week}`).chance(0.6); if (ok) { const b = roundMoney(s.user.revBase * 3); s.user.budget += b; s.user.boardConf = clamp(s.user.boardConf - 3, 0, 100); return `La directiva cede: +${money(b)} para fichajes, aunque no le ha gustado el pulso.`; } s.user.boardConf = clamp(s.user.boardConf - 10, 0, 100); return 'La directiva no acepta chantajes. Tu relación con ellos se resiente.'; }
        s.user.fans = clamp(s.user.fans - 6, 5, 100); s.user.boardConf = clamp(s.user.boardConf - 5, 0, 100); return `El rumor de tu marcha a ${t?.name} enfada a todos.`; } },
    { id: 'coachAward', when: s => recentForm(s, s.userTeamId).slice(-4).filter(x => x === 'W').length >= 3, make: () => ({
      title: '🏅 Mejor entrenador del mes', body: 'La liga te nombra entrenador del mes. Te invitan a la gala de entrega.',
      options: ['Ir a la gala y dedicarlo a la afición', 'Dedicarlo a los jugadores', 'No ir: hay que preparar el partido'] }),
      resolve: (s, d, i) => { const sq = s.teams[s.userTeamId].squad;
        if (i === 0) { s.user.fans = clamp(s.user.fans + 6, 5, 100); return 'La afición se emociona con tu dedicatoria.'; }
        if (i === 1) { sq.forEach(x => { x.mor = clamp(x.mor + 4, 10, 100); }); return 'El vestuario valora el gesto.'; }
        s.user.tacPrep = Math.min(1.2, (s.user.tacPrep || 0) + 0.3); s.user.boardConf = clamp(s.user.boardConf + 1, 0, 100); return 'Te quedas trabajando: el equipo llega mejor preparado.'; } },
    { id: 'assistant', when: s => true, make: () => ({
      title: 'Tu segundo entrenador tiene una oferta', body: 'Tu asistente ha recibido una oferta para ser primer entrenador en otro club.',
      options: ['Subirle el sueldo para que se quede', 'Dejarle ir y buscar sustituto'] }),
      resolve: (s, d, i) => { if (i === 0) { const c = roundMoney(s.user.revBase * 0.5); s.user.budget -= c; addExpense(s, 'Cuerpo técnico', c); return `Se queda (coste ${money(c)}). La continuidad del cuerpo técnico ayuda.`; }
        s.user.tacPrep = 0; s.teams[s.userTeamId].squad.forEach(x => { x.mor = clamp(x.mor - 1, 10, 100); }); return 'Se marcha. Los primeros días con el nuevo asistente hay algo de desorden.'; } },
    // ── el club
    { id: 'vandal', when: s => s.user.fans < 50, make: (s) => ({ cost: roundMoney(s.user.revBase * 0.3),
      title: 'Pintadas en la ciudad deportiva', body: 'Un grupo de ultras ha llenado de pintadas la ciudad deportiva tras los últimos resultados.',
      options: ['Reunirse con los líderes de la grada', 'Denunciar y reforzar la seguridad'] }),
      resolve: (s, d, i) => { s.user.budget -= d.cost; addExpense(s, 'Seguridad y daños', d.cost); if (i === 0) { s.user.fans = clamp(s.user.fans + 5, 5, 100); return 'La reunión calma los ánimos.'; } s.user.boardConf = clamp(s.user.boardConf + 2, 0, 100); s.user.fans = clamp(s.user.fans - 3, 5, 100); return 'Mano dura con los violentos.'; } },
    { id: 'kitleak', when: s => true, make: () => ({
      title: 'Se filtra la nueva camiseta', body: 'Una cuenta anónima ha filtrado el diseño de la camiseta de la próxima temporada. La marca deportiva está furiosa.',
      options: ['Adelantar el lanzamiento oficial', 'Desmentir la filtración'] }),
      resolve: (s, d, i) => { if (i === 0) { const b = roundMoney(s.user.revBase * 0.8); s.user.budget += b; addIncome(s, 'Merchandising y bares', b); s.user.followers = Math.round(s.user.followers * 1.01); return `Lanzamiento exprés: ventas récord (+${money(b)}).`; } return 'El desmentido no se lo cree nadie, pero la marca lo agradece.'; } },
    { id: 'celeb', when: s => true, make: () => ({
      title: 'Un famoso visita el entrenamiento', body: 'Un cantante muy conocido, hincha del club, pide visitar el entrenamiento y grabar contenido con los jugadores.',
      options: ['¡Adelante!', 'Mejor otro día, hay que concentrarse'] }),
      resolve: (s, d, i) => { if (i === 0) { s.user.followers = Math.round(s.user.followers * 1.03); s.user.fans = clamp(s.user.fans + 2, 5, 100); s.user.tacPrep = Math.max(0, (s.user.tacPrep || 0) - 0.2); return 'El vídeo arrasa: +3% de seguidores. El entrenamiento, algo disperso.'; } return 'Se pospone la visita.'; } },
  ];

  /** Pequeñas noticias del día a día, sin decisión. */
  function flavorEvent(state, rng) {
    const me = state.teams[state.userTeamId];
    const p = rng.pick(me.squad);
    const items = [
      [`${p.name} visita un hospital infantil`, `${p.name} pasa la tarde con niños hospitalizados. Las imágenes emocionan a la afición.`, () => { state.user.fans = clamp(state.user.fans + 1, 5, 100); }],
      [`${p.name} estrena peinado`, `${p.name} aparece en el entrenamiento con un look nuevo. Las redes, divididas: unos lo comparan con una estrella del fútbol y otros piden que vuelva al de antes. En el vestuario, risas y alguna broma.`, () => { p.mor = clamp(p.mor + 1, 10, 100); }],
      [`Gran sesión de ${p.name}`, `El cuerpo técnico destaca la intensidad de ${p.name} en los entrenamientos de esta semana.`, () => { p.mor = clamp(p.mor + 2, 10, 100); }],
      ['Nuevo récord de abonados', `El club supera los ${(memberCount(state)).toLocaleString('es')} socios.`, () => {}],
      [`${p.name} se casa`, `${p.name} celebra su boda con varios compañeros como invitados.`, () => { p.mor = clamp(p.mor + 5, 10, 100); }],
      ['Entrenamiento a puerta abierta', 'Cientos de aficionados acuden a ver el entrenamiento del equipo.', () => { state.user.fans = clamp(state.user.fans + 1, 5, 100); me.squad.forEach(x => { x.mor = clamp(x.mor + 1, 10, 100); }); }],
      [`${p.name}, molestias leves`, `${p.name} se retira antes del entrenamiento por precaución tras notar una sobrecarga. Los médicos no creen que sea nada grave, pero recomiendan dosificarle (físico ${Math.max(40, Math.round(p.fit - 6))}%).`, () => { p.fit = Math.max(40, p.fit - 6); }],
    ];
    const recentK = new Set(state.inbox.filter(m => m.flavor != null && m.s === state.season && state.week - m.w < 6).map(m => m.flavor));
    const pool = items.map((x, i) => [x, i]).filter(([, i]) => !recentK.has(i));
    if (!pool.length) return null;
    const [[title, body, fx], k] = rng.pick(pool);
    fx();
    news(state, 'club', title, body, { flavor: k, pid: p.id });
    return { title };
  }

  function randomEvent(state, rng) {
    if (state.inbox.filter(m => m.decision && !m.done).length >= 2) return null;
    rng = rng || makeRng(`${state.seed}:ev:${state.season}:${state.week}:${state.day}`);
    const recent = new Set(state.inbox.filter(m => m.decision && m.s === state.season && state.week - m.w < 6).map(m => m.decision.ev));
    const pool = EVENTS.filter(e => !recent.has(e.id)).filter(e => { try { return e.when(state); } catch { return false; } });
    for (let tries = 0; tries < 5 && pool.length; tries++) {
      const ev = rng.pick(pool);
      const d = ev.make(state, rng);
      if (!d) continue;
      news(state, 'event', d.title, d.body, { decision: { ev: ev.id, data: d, options: d.options }, day: state.day });
      return { title: d.title, decision: true };
    }
    return null;
  }

  function resolveDecision(state, msgId, idx) {
    const m = state.inbox.find(x => x.id === msgId);
    if (!m || !m.decision || m.done) return { status: 'error', msg: 'Decisión no disponible.' };
    const ev = EVENTS.find(e => e.id === m.decision.ev);
    const text = ev.resolve(state, m.decision.data, idx);
    m.done = `Elegiste: ${m.decision.options[idx]}`;
    m.result = text;
    m.read = true;
    post(state, { author: 'Prensa deportiva', handle: '@DiarioGol', avatar: '📰', text: `${m.title}: ${text}`, kind: 'press' });
    return { status: 'accepted', msg: text };
  }

  // ═════════════════════ Redes sociales ═════════════════════
  const FAN_NAMES = ['Carlos_ultra', 'lafiel_1925', 'DaniGolazo', 'MariSoyHincha', 'ElProfeTáctico', 'PibeDeBarrio', 'Rocío_💛', 'AbonadoDesdeNiño', 'JuanchoFútbol', 'LaVozDeLaGrada'];
  const COMMENTERS = {
    fan: { avatar: ['😍', '💪', '🙌', '❤️'], names: ['lafiel_1925', 'AbonadoDesdeNiño', 'Rocío_💛', 'JuanchoFútbol', 'MiClubMiVida', 'Vale_hincha', 'PapáFutbolero', 'LaVozDeLaGrada', 'Sebas10', 'NataliaGol'] },
    angry: { avatar: ['😤', '😡', '😒'], names: ['HinchaHarto', 'YaNoAguanto', 'Socio_crítico', 'ElExigente', 'Gaby_fut', 'DirectivaOUT'] },
    hater: { avatar: ['🤬', '👎'], names: ['AntiTodo_99', 'OdioEterno', 'ElQueNoPerdona', 'Destructor_77'] },
    troll: { avatar: ['🤡', '🧌', '😂'], names: ['TrolMaster', 'ElTioDelMeme', 'cuenta_parodia', 'Xx_ProGamer_xX', 'NadieSabeQuienSoy'] },
    rival: { avatar: ['😏', '🙄', '😎'], names: ['HinchaRival', 'ElDelOtroLado', 'ClasicoSiempre', 'TuPadreFutbolero'] },
    press: { avatar: ['📰', '🎙️'], names: ['PeriodistaDeportivo', 'Radio_Gol', 'Analista_Táctico', 'ElInformador'] },
    bot: { avatar: ['🤖'], names: ['GanaDinero_Ya', 'CriptoFutbol', 'SeguidoresGratis'] },
    ultra: { avatar: ['🥁', '🔥'], names: ['LaBarraNoSeRinde', 'Bombo_Eterno', 'AlientoSur', 'Tribuna_Popular'] },
    analyst: { avatar: ['📊'], names: ['Analista_Táctico', 'DatosYGoles', 'xG_Fútbol'] },
    nostalgic: { avatar: ['👴', '📼'], names: ['Abuelo_Futbolero', 'MemoriaAzulgrana', 'LosDeAntes'] },
    neutral: { avatar: ['🙂', '🤔', '⚽'], names: ['FútbolTotal', 'ElNeutral', 'AmanteDelFútbol', 'Abuelo_Futbolero'] },
    influencer: { avatar: ['🎥', '📸'], names: ['ElCrackTV', 'FutbolConSebas', 'LaKarenFútbol', 'StreamGolazo'] },
    meme: { avatar: ['🐸', '😹'], names: ['MemesDelFútbol', 'FutMemesOficial', 'ElMemeDelDía'] },
    tipster: { avatar: ['🎰', '📈'], names: ['TipsterPro', 'ApuestaSegura99', 'CuotasFútbol'] },
    legend: { avatar: ['🏅', '⭐'], names: ['ExCapitán_10', 'LeyendaDelClub', 'ElViejoGoleador'] },
    family: { avatar: ['👪', '🧡'], names: ['MamáDeUnCrack', 'HermanoDelNueve', 'TíoOrgulloso'] },
    kid: { avatar: ['🧒', '⚽'], names: ['Mateo_10años', 'PequeHincha', 'FutbolistaDelFuturo'] },
  };
  const REPLY_TEXT = {
    influencer: { W: ['VÍDEO NUEVO analizando esta victoria 🔥 link en bio', 'Reaccionando en directo a este partidazo 🎥', 'Lo dije en mi último vídeo y pasó 😎'], L: ['Hoy toca vídeo de reacción enfadado 😤 link en bio', 'Esto merece un directo de 3 horas…'], X: ['¿Hacemos directo hoy? 👀', 'Nuevo vídeo: el once ideal de la temporada 📸'] },
    meme: { W: ['Los rivales viendo este resultado: 💀', 'Nivel de felicidad: 📈📈📈'], L: ['La afición hoy: 🤡🤡🤡', 'Yo esperando que el equipo ataque: 🧍', 'POV: eres hincha y el lunes vas al trabajo 💀'], D: ['Empate. El meme se escribe solo 🐸'], X: ['Nadie: / Absolutamente nadie: / El club:', 'Esto merece un meme y lo sabéis 😹'] },
    tipster: { W: ['Cuota pagada ✅ el que me siguió, ganó 💰', 'Lo avisé: victoria a 1.85 ✅'], L: ['Cuota fallada ❌ pero la próxima la pegamos 📈', 'El fútbol no tiene lógica, mi combinada tampoco 🎰'], X: ['Pick del día: más de 2,5 goles 📈 (+18)', 'Mi pronóstico para el finde 👇 (apuesta con cabeza)'] },
    legend: { W: ['Orgulloso de ver así al club que tanto me dio ⭐', 'Así se defiende esta camiseta. ¡Bien, muchachos!'], L: ['Sé lo que se siente. Cabeza alta y a trabajar.', 'En el vestuario hay que hablar claro. Se sale de esta.'], X: ['Siempre de este club. Gracias por tanto ❤️', 'Hoy pasé por el estadio y me emocioné 🏅'] },
    family: { W: ['¡Qué orgullo, hijo! 🧡 Te lo mereces', 'Lloré con ese partido 😭 ¡vamos!'], L: ['Se critica mucho sin saber lo que trabajan… 💔', 'Fuerza, campeón. Mañana será otro día 🧡'], X: ['Familia, siempre con vosotros 🧡', 'Gracias a la afición por el cariño 🙏'] },
    kid: { W: ['¡¡GANAMOS!! mañana voy al cole con la camiseta 😁⚽', '¡De mayor quiero ser como {p}!'], L: ['Hoy estoy triste 😢 pero sigo siendo del club', 'Mi papá dice que la próxima ganamos 💪'], X: ['¿Me firmáis la camiseta? 🙏⚽', 'Hoy entrené como {p} 😎'] },
    fan: { W: ['¡QUÉ EQUIPAZO! 🔥', 'Así se juega, carajo 💪', 'Orgulloso de este club ❤️', 'Vamos a por todo este año 🏆', '{p} es otro nivel 🐐'], L: ['Hay que levantarse, siempre con el club ❤️', 'Una mala noche la tiene cualquiera', 'Confío en el míster, esto se arregla'], D: ['Punto importante, a seguir', 'Merecimos más, pero bueno'], X: ['Siempre con el club ❤️', '¡Vamos! 💪', 'Ojalá ganemos el domingo 🙏', 'Este año sí 🔥'] },
    angry: { L: ['Esto es una vergüenza. ¡Queremos explicaciones!', 'Con este planteamiento no vamos a ningún lado', '{m} no sabe lo que hace', '{p} no puede ser titular, por favor'], D: ['Otro empate… así no se puede', 'Falta ambición'], W: ['Ganamos, pero jugando así no llegamos lejos'], X: ['Menos fotos y más ganar 🙄', 'Precio de las entradas = robo'] },
    hater: { X: ['Equipo de segunda, siempre lo fuisteis', 'Ojalá desciendan 🤮', 'Club de mentira', 'Nadie os quiere'] },
    troll: { X: ['Primero 🥇', 'Y el que lo lea es…', 'Ratio 📉', 'Esto con {m} no pasaba… ah, espera 🤡', 'Mi abuela juega mejor que {p}', 'Equipo de PlayStation 🎮'] },
    rival: { W: ['Suerte, nada más 🙄', 'Árbitro comprado como siempre', 'Disfrutad mientras dure'], L: ['JAJAJA lloren 😂', 'Así me gusta verlos 😎', 'Pasaron por encima de ustedes'], D: ['Ni para ganar sirven jaja'], X: ['El mejor equipo de la ciudad es el nuestro 😏', 'Ya quisieran tener nuestra historia'] },
    press: { W: ['Gran partido de {p}. ¿Está para la selección?', 'El equipo de {m} encadena buenos resultados.'], L: ['Tercera derrota en las últimas jornadas: ¿se tambalea el banquillo?', '¿Qué está fallando? Hilo de análisis 🧵'], D: ['Partido táctico. Ambos equipos se anularon.'], X: ['Exclusiva: el club prepara movimientos en el mercado 👀', 'Análisis: así juega el equipo de {m} 🧵'] },
    bot: { X: ['Gana 500€ al día desde casa 👉 link en bio', '🚀 Consigue 10.000 seguidores GRATIS', 'Invierte en FutbolCoin 💰📈'] },
    neutral: { X: ['Qué bonito es el fútbol ⚽', 'Partidazo el que se viene', 'Respeto para ambos equipos', 'Gran ambiente en el estadio'] },
    ultra: { W: ['¡¡DALE CAMPEÓN, DALE CAMPEÓN!! 🥁🔥', 'ESTA BARRA NO PARA DE ALENTAR 💥', 'AL QUE NO SALTE LO SACAMOS 😤🔥'], L: ['EN LAS MALAS MÁS QUE NUNCA 🥁', 'PONGAN HUEVOS QUE LA BARRA ESTÁ 😤'], D: ['HAY QUE GANAR EL PRÓXIMO SÍ O SÍ 🥁'], X: ['¡ESO! ASÍ SE HABLA 🔥🔥', 'EL DOMINGO TODOS AL ESTADIO 🥁', 'ESTE CLUB ES UN SENTIMIENTO 💥', 'JAJAJA ASÍ SE LES CONTESTA 😂🔥'] },
    analyst: { W: ['La presión alta marcó la diferencia: muchas recuperaciones en campo rival 📊', 'Buen xG generado, victoria merecida.'], L: ['Demasiado espacio entre líneas. Hay que ajustar el bloque medio 📊'], X: ['Ojo al dato: el equipo mejora cuando {p} juega por dentro 📊'] },
    nostalgic: { W: ['Esto me recuerda a los grandes años del club 🥹', 'Así jugábamos en mis tiempos ❤️'], L: ['En mis tiempos esto no pasaba…', 'Qué falta hacen los de antes 😔'], X: ['Recuerdo cuando este estadio se llenaba cada domingo… ojalá vuelva ❤️'] },
  };
  // ─── Ecosistema de perfiles (seguidores recurrentes con actitud cambiante) ───
  let AI_BANK = [];
  const MOOD_SIT = { victoria: 'W', goleada_favor: 'W', racha_buena: 'W', titulo: 'W', derrota: 'L', goleada_contra: 'L', racha_mala: 'L', eliminacion: 'L', empate: 'D' };
  /** Rellena los huecos {club} {jugador} {rival} {entrenador} de un comentario-plantilla. */
  function fillSlots(state, text, rng, star, worst) {
    const me = state.teams[state.userTeamId];
    const c = postContext(state);
    const rival = c.lastOpp || c.next || state.teams[rng.pick(state.leagues[state.userLeagueId].teamIds.filter(id => id !== me.id))]?.name || 'el rival';
    return text.replace(/\{club\}/g, me.name).replace(/\{jugador\}/g, rng.chance(0.5) ? star : worst || star).replace(/\{rival\}/g, rival).replace(/\{entrenador\}/g, state.metadata.managerName);
  }
  function aiBankSize() { return AI_BANK.length; }
  function setAIBank(entries) { AI_BANK = Array.isArray(entries) ? entries : []; }
  const FIXED_TYPES = new Set(['troll', 'rival', 'press', 'analyst', 'bot', 'influencer', 'meme', 'tipster']);
  const PERSONA_AVATAR = { fan: '😍', ultra: '🥁', angry: '😤', hater: '🤬', troll: '🤡', rival: '😏', press: '📰', analyst: '📊', nostalgic: '👴', bot: '🤖', neutral: '🙂', influencer: '🎥', meme: '🐸', tipster: '🎰', legend: '🏅', family: '👪', kid: '🧒' };
  const PERSONA_TYPES = Object.keys(PERSONA_AVATAR);
  // con qué frecuencia comenta cada tipo (no todos aparecen en todas las publicaciones)
  const TYPE_ACT = { fan: 0.6, ultra: 0.75, angry: 0.55, hater: 0.45, troll: 0.5, rival: 0.45, press: 0.3, analyst: 0.35, nostalgic: 0.3, bot: 0.15, neutral: 0.3, influencer: 0.4, meme: 0.45, tipster: 0.25, legend: 0.2, family: 0.25, kid: 0.45 };
  const actOf = pe => pe.act ?? TYPE_ACT[pe.base] ?? 0.4;
  /** El tipo de los perfiles "volátiles" depende de su actitud hacia el club. */
  function personaType(pe) {
    if (FIXED_TYPES.has(pe.base)) return pe.base;
    if (pe.base === 'ultra') return pe.attitude > -20 ? 'ultra' : 'angry';
    if (pe.base === 'nostalgic') return pe.attitude > 0 ? 'nostalgic' : 'angry';
    if (pe.base === 'legend' || pe.base === 'family' || pe.base === 'kid') return pe.attitude > -25 ? pe.base : 'angry';
    const a = pe.attitude;
    // cada perfil conserva su naturaleza salvo que su actitud cambie claramente
    if (pe.base === 'fan') return a >= 10 ? 'fan' : a >= -45 ? 'angry' : 'hater';
    if (pe.base === 'angry') return a >= 55 ? 'fan' : a >= -50 ? 'angry' : 'hater';
    if (pe.base === 'hater') return a >= 50 ? 'fan' : a >= -15 ? 'angry' : 'hater';
    return a >= 50 ? 'fan' : a >= -20 ? 'neutral' : a >= -55 ? 'angry' : 'hater';
  }
  function ensurePersonas(state) {
    if (state.personas?.length) return state.personas;
    const rng = makeRng(`${state.seed}:personas`);
    const local = [
      ['fan', 70, 'Socio de toda la vida, va al estadio cada domingo', 'Escribe con muchos emojis y mayúsculas cuando gana'],
      ['fan', 55, 'Joven que sigue al club por redes', 'Frases cortas, jerga juvenil'],
      ['fan', 80, 'Madre de familia futbolera', 'Cariñosa, siempre positiva'],
      ['ultra', 90, 'Miembro de la barra brava', 'Cánticos, mayúsculas, muy pasional'],
      ['angry', -10, 'Abonado exigente que lo ha visto todo', 'Crítico, señala a jugadores y al entrenador'],
      ['angry', 10, 'Aficionado desencantado con la directiva', 'Ironía, pide cambios'],
      ['hater', -70, 'Odia al club desde siempre', 'Agresivo y burlón'],
      ['troll', 0, 'Busca reacciones', 'Memes, respuestas absurdas'],
      ['troll', 0, 'Cuenta parodia', 'Sarcasmo constante'],
      ['rival', -60, 'Hincha del eterno rival', 'Provoca y se burla en cada derrota'],
      ['press', 0, 'Periodista deportivo local', 'Formal, da "exclusivas"'],
      ['analyst', 10, 'Analista táctico', 'Habla de sistemas, datos y xG'],
      ['nostalgic', 40, 'Abuelo que vio los títulos de antes', '"En mis tiempos…"'],
      ['bot', 0, 'Cuenta de spam', 'Promociones falsas'],
      ['neutral', 20, 'Amante del fútbol en general', 'Comentarios equilibrados'],
      ['fan', 60, 'Coleccionista de camisetas', 'Habla de equipaciones y fichajes'],
    ];
    state.personas = local.map(([base, att, personality, style], i) => {
      const names = (COMMENTERS[base] || COMMENTERS.neutral).names;
      const name = names[i % names.length] + (i >= names.length ? i : '');
      return { id: `p${i}`, name, handle: name.toLowerCase().replace(/[^a-z0-9_]/g, '') + rng.int(1, 99), base, attitude: att, base0: att, personality, style, avatar: PERSONA_AVATAR[base] || '🙂', sens: 0.5 + rng() };
    });
    return state.personas;
  }
  /** Añade perfiles al elenco (sin repetir usuario). */
  function addPersonas(state, list, ai = true) {
    ensurePersonas(state);
    const have = new Set(state.personas.map(p => p.handle.toLowerCase()));
    const added = [];
    for (const p of list) {
      let handle = String(p.handle || p.name || 'usuario').replace(/^@/, '').replace(/\s+/g, '_').slice(0, 30);
      while (have.has(handle.toLowerCase())) handle += Math.floor(Math.random() * 9);
      have.add(handle.toLowerCase());
      const type = PERSONA_TYPES.includes(p.type) ? p.type : 'neutral';
      const att = Math.max(-100, Math.min(100, p.attitude | 0));
      const pe = { id: `${ai ? 'ai' : 'u'}${Date.now().toString(36)}${state.personas.length}`, name: String(p.name || handle).slice(0, 40), handle, base: type, attitude: att, base0: att, personality: p.personality || '', style: p.style || '', avatar: p.avatar || PERSONA_AVATAR[type] || '🙂', sens: 0.5 + Math.random(), act: p.act ?? TYPE_ACT[type], ai, custom: !ai };
      state.personas.push(pe); added.push(pe);
    }
    return added;
  }
  function removePersona(state, id) { state.personas = (state.personas || []).filter(p => p.id !== id); }
  function setPersonaActivity(state, id, v) { const pe = (state.personas || []).find(p => p.id === id); if (pe) pe.act = clamp(+v, 0.05, 1); }
  /** Sustituye el elenco por el creado por la IA. */
  function setPersonas(state, list) {
    state.personas = list.map((p, i) => ({ id: p.id || `ai${i}`, name: p.name, handle: String(p.handle || p.name).replace(/^@/, ''), base: p.type, attitude: Math.max(-100, Math.min(100, p.attitude | 0)), base0: Math.max(-100, Math.min(100, p.attitude | 0)), personality: p.personality, style: p.style, avatar: p.avatar || PERSONA_AVATAR[p.type] || '🙂', sens: 0.6 + (i % 5) * 0.2, ai: true }));
  }
  /** Los resultados mueven la actitud de los perfiles (según su sensibilidad). */
  function personasWeekly(state, reports) {
    ensurePersonas(state);
    let delta = 0;
    for (const r of reports) {
      const isHome = r.h === state.userTeamId; const my = isHome ? r.hg : r.ag, op = isHome ? r.ag : r.hg;
      delta += my > op ? 4 : my < op ? -6 : -1;
    }
    delta += (state.user.fans - 60) / 40;
    for (const pe of state.personas) {
      if (FIXED_TYPES.has(pe.base)) continue;
      const before = personaType(pe);
      const home = pe.base0 ?? pe.attitude;
      pe.attitude = Math.max(-100, Math.min(100, pe.attitude + delta * pe.sens * 0.6 + (home - pe.attitude) * 0.08));
      const after = personaType(pe);
      if (before !== after && (after === 'hater' || before === 'hater' || after === 'fan' && before === 'angry')) {
        post(state, { author: pe.name, handle: '@' + pe.handle, avatar: pe.avatar, kind: 'fan', personaId: pe.id, noReplies: true,
          text: after === 'hater' ? 'Se acabó. Me cansé de este club. Ya no los sigo defendiendo.' : after === 'fan' ? 'Tengo que reconocerlo: este equipo me volvió a enamorar ❤️' : 'Quizá me pasé con las críticas… a ver cómo sigue esto.' });
      }
    }
  }

  /** Comentarios simulados para una publicación según su tipo y el estado de ánimo. */
  function makeReplies(state, p, rng) {
    const me = state.teams[state.userTeamId];
    const mood = p.mood || 'X';
    const fans = state.user.fans;
    const mix = p.kind === 'club'
      ? [['fan', 4 + fans / 25], ['angry', mood === 'L' ? 4 : 1 + (100 - fans) / 40], ['troll', 1.5], ['rival', 1.5], ['hater', 0.8], ['press', 0.6], ['bot', 0.5], ['neutral', 0.8]]
      : p.kind === 'rival' ? [['fan', 3], ['rival', 3], ['troll', 1.5], ['neutral', 1]]
        : p.kind === 'press' ? [['fan', 2], ['angry', mood === 'L' ? 3 : 1], ['press', 1], ['troll', 1], ['neutral', 1.5]]
          : [['fan', 3], ['angry', mood === 'L' ? 2 : 0.5], ['troll', 1], ['rival', 0.8], ['neutral', 1], ['bot', 0.3]];
    if (p.situation && TOPIC_LINES[p.situation]) return topicReplies(state, p, rng);
    const n = rng.int(3, 6);
    const out = [];
    if (p.world) {
      const WORLD = ['Esta liga está durísima este año', 'No los para nadie 🔥', 'Hasta que no termine, no hay nada decidido', 'Mi equipo es mejor y lo sabéis 😎', 'Con ese presupuesto, cualquiera…', 'Qué temporadón están haciendo', 'Fuente: me lo invento 🤡', 'Pues yo creo que se caen en la segunda vuelta'];
      const types = ['neutral', 'neutral', 'fan', 'rival', 'troll', 'press'];
      for (let i = 0; i < n; i++) {
        const type = rng.pick(types), c = COMMENTERS[type], name = rng.pick(c.names), text = rng.pick(WORLD);
        if (out.some(x => x.text === text)) continue;
        out.push({ id: i, type, author: name, handle: '@' + name.toLowerCase().replace(/[^a-z0-9_]/g, '') + rng.int(1, 99), avatar: rng.pick(c.avatar), text, likes: rng.int(0, 300) });
      }
      return out.sort((a, b) => b.likes - a.likes);
    }
    if (p.kind === 'rumor') {
      const RUMOR = { fan: ['Que no se vaya, por favor 🙏', 'Por menos de 30 millones ni lo escuchen', 'Renovación YA 🔥'], angry: ['Si pagan bien, que se vaya. No rinde.', 'Venderlo y fichar a dos'], troll: ['Lo vendo yo por un bocadillo 🥪', 'Fake. Fuente: mi primo'], press: ['Puedo confirmar contactos, pero nada avanzado.', 'El club no tiene intención de vender.'], rival: ['Que se venga con nosotros 😏'], neutral: ['A ver en qué queda esto 🤔'] };
      for (let i = 0; i < n; i++) {
        const type = rng.pick(['fan', 'fan', 'angry', 'troll', 'press', 'rival', 'neutral']);
        const c = COMMENTERS[type], name = rng.pick(c.names), text = rng.pick(RUMOR[type]);
        if (out.some(x => x.text === text)) continue;
        out.push({ id: i, type, author: name, handle: '@' + name.toLowerCase().replace(/[^a-z0-9_]/g, '') + rng.int(1, 99), avatar: rng.pick(c.avatar), text, likes: rng.int(0, 400) });
      }
      return out.sort((a, b) => b.likes - a.likes);
    }
    const star = me.squad.slice().sort((a, b) => b.s.g + b.s.a - a.s.g - a.s.a || b.ovr - a.ovr)[0]?.name.split(' ').slice(-1)[0];
    const worst = me.squad.filter(x => x.form?.length).sort((a, b) => a.form.at(-1) - b.form.at(-1))[0]?.name.split(' ').slice(-1)[0] || star;
    if (p.risky) mix.push(['ultra', 4], ['fan', 2]);
    if (p.kind === 'club' || p.kind === 'press') {
      mix.push(['meme', 0.7], ['influencer', 0.5], ['kid', fans > 50 ? 0.6 : 0.2], ['tipster', 0.25]);
      const has = t => (state.personas || []).some(x => !x.muted && x.base === t);
      if (has('legend')) mix.push(['legend', 0.35]);
      if (has('family')) mix.push(['family', 0.3]);
    }
    const used = new Set();
    // hinchas del rival concreto (el mencionado, el último o el próximo)
    const ctx = postContext(state);
    const rivalName = p.mentions || ctx.lastOpp || ctx.next;
    const rivalTeam = rivalName && Object.values(state.teams).find(t => t.name === rivalName);
    if (rivalTeam && p.kind !== 'press' && rng.chance(p.mentions ? 1 : 0.6)) {
      for (const rf of rivalFans(state, rivalTeam.id).slice(0, p.mentions ? 2 : 1)) {
        const line = rng.pick(RIVAL_LINES[mood] || RIVAL_LINES.X).replace('{t}', rivalTeam.name);
        out.push({ id: 50 + out.length, type: 'rival', author: rf.name, handle: '@' + rf.handle, avatar: rf.avatar, text: line, likes: rng.int(10, 400), team: rivalTeam.id });
      }
    }
    for (let i = 0; i < n; i++) {
      const type = rng.weighted(mix, x => x[1])[0];
      const bank = REPLY_TEXT[type][mood] || REPLY_TEXT[type].X || Object.values(REPLY_TEXT[type])[0];
      let text = rng.pick(bank);
      if (used.has(text)) continue;
      used.add(text);
      text = text.replace('{p}', type === 'angry' || type === 'troll' ? worst : star).replace('{m}', state.metadata.managerName);
      // si la IA generó comentarios antes para este tipo y momento, a veces se reutilizan
      const sit = p.situation || (p.kind === 'rumor' ? 'rumor' : mood === 'W' ? 'victoria' : mood === 'L' ? 'derrota' : mood === 'D' ? 'empate' : 'club');
      const fromBank = AI_BANK.filter(e => e.kind !== 'post' && e.type === type && (!e.club || e.club === me.name) &&
        (e.situation ? e.situation === sit || (MOOD_SIT[e.situation] && MOOD_SIT[e.situation] === mood) : (e.mood === mood || e.mood === 'X')));
      if (fromBank.length && rng.chance(0.7)) text = fillSubject(state, rng.pick(fromBank).text, p.subject, rng, star, worst);
      if (out.some(o => o.text === text)) continue;
      ensurePersonas(state);
      const pe = rng.pick(state.personas.filter(x => !x.muted && personaType(x) === type && !out.some(o => o.personaId === x.id) && rng() < actOf(x) + 0.15)) || null;
      const c = COMMENTERS[type] || COMMENTERS.neutral;
      const name = pe ? pe.name : rng.pick(c.names);
      out.push({ id: i, type, personaId: pe?.id, author: name, handle: '@' + (pe ? pe.handle : name.toLowerCase().replace(/[^a-z0-9_]/g, '') + rng.int(1, 99)), avatar: pe?.avatar || rng.pick(c.avatar), text, likes: Math.round(rng.int(0, 300) * (type === 'troll' ? 2 : type === 'bot' ? 0.05 : 1)) });
    }
    // algunos comentarios reciben respuesta de otro perfil (discusiones)
    for (const c of out) {
      const opp = DEBATE[c.type];
      if (!opp || !rng.chance(0.3)) continue;
      const t2 = rng.pick(opp);
      const pe2 = rng.pick((state.personas || []).filter(x => personaType(x) === t2 && x.id !== c.personaId));
      const line = rng.pick(DEBATE_LINES[t2] || DEBATE_LINES.neutral).replace('{a}', c.author);
      const cc = COMMENTERS[t2] || COMMENTERS.neutral;
      const nm = pe2 ? pe2.name : rng.pick(cc.names);
      (c.children ||= []).push({ id: `${c.id}-d`, type: t2, personaId: pe2?.id, author: nm, handle: '@' + (pe2 ? pe2.handle : nm.toLowerCase().replace(/[^a-z0-9_]/g, '') + rng.int(1, 99)), avatar: pe2?.avatar || rng.pick(cc.avatar), text: line, likes: rng.int(0, 150) });
    }
    return out.sort((a, b) => b.likes - a.likes);
  }

  /** Comentarios por tema de la noticia. Los huecos se rellenan con los protagonistas de esa noticia. */
  const TOPIC_LINES = {
    fichaje: {
      fan: ['¡Bienvenido {jugador}! A romperla con la camiseta de {club} 💪', 'Fichajazo. {jugador} nos va a dar mucho 🔥', 'Por fin un refuerzo de verdad. ¡Vamos {club}!', 'Ya quiero ver a {jugador} en el estadio 😍'],
      angry: ['¿{jugador}? ¿En serio? Necesitábamos otra cosa', '¿Cuánto pagaron por {jugador}? Ojalá no sea otro fracaso', 'Fichar por fichar… {jugador} no es lo que pedía la hinchada'],
      troll: ['{jugador} llega para calentar banca 🤡', 'Me dicen que {jugador} pidió el FIFA de regalo para venir 😂', 'Bombazo… de humo 💨'],
      rival: ['Se llevan a nuestros descartes jaja 😏', '{jugador} en {club}… suerte la van a necesitar 😂', 'Gracias por pagar tanto por {jugador} 💸'],
      press: ['Contrato largo para {jugador}, que pasará el reconocimiento esta semana.', '{club} cierra la llegada de {jugador}. Se espera su presentación en los próximos días.'],
      analyst: ['{jugador} encaja en el sistema: aporta lo que le faltaba a {club} 📊', 'Buen perfil {jugador}. Habrá que ver la adaptación a la liga.'],
      neutral: ['Buen movimiento de {club}, a ver cómo se adapta {jugador}', 'Interesante fichaje. Veremos.'],
      ultra: ['¡BIENVENIDO {jugador}! ¡AQUÍ SE DEJA TODO! 🥁🔥'], hater: ['Otro que viene a cobrar y nada más 🙄'], nostalgic: ['Ojalá {jugador} sea como los ídolos de antes'], bot: ['🔥 Gana dinero desde casa, link en mi perfil 🔥'],
    },
    venta: {
      fan: ['Gracias por todo, {jugador} ❤️ Suerte en {rival}', 'Duele ver irse a {jugador}, pero buen dinero para el club', 'Se va un grande. Gracias {jugador} 🙏'],
      angry: ['¿Vender a {jugador}? La directiva no tiene ambición', 'Siempre vendemos a los mejores. Así no se puede 😡', 'Por esa plata no se vende a {jugador}'],
      troll: ['{jugador} se fue antes de que le pidieran el autógrafo 🤡'], rival: ['{jugador} ya entendió dónde está el equipo grande 😏'],
      press: ['Operación cerrada: {jugador} jugará en {rival}.'], analyst: ['Sin {jugador}, {club} pierde mucho en su sistema. Habrá que reemplazarlo 📊'],
      neutral: ['Buena venta si se reinvierte bien'], ultra: ['NADIE ES MÁS GRANDE QUE EL CLUB 🥁'], hater: ['Hasta los jugadores huyen de {club} 😂'], nostalgic: ['Antes los ídolos no se iban tan rápido'], bot: ['💰 Duplica tu dinero hoy 💰'],
    },
    oferta: {
      fan: ['¡Que no se vaya {jugador}! 🙏', 'Por esa plata ni lo escuchen', 'Renovación YA para {jugador} 🔥'],
      angry: ['Si pagan bien, que se vaya {jugador}. No rinde.', 'Vender a {jugador} y fichar a dos'], troll: ['Lo vendo yo por un bocadillo 🥪'],
      rival: ['{jugador} que se venga con nosotros 😏'], press: ['Puedo confirmar el interés de {rival}, pero no hay acuerdo.', '{club} no tiene intención de vender a {jugador} por esa cifra.'],
      analyst: ['La oferta de {rival} está por debajo de lo que vale {jugador} hoy 📊'], neutral: ['A ver qué decide {club} 🤔'], ultra: ['{jugador} NO SE VENDE 🥁'], hater: ['Que se lo lleven, total…'], nostalgic: ['Antes los cracks se quedaban toda la vida'], bot: ['💸 Apuesta segura, link en bio'],
    },
    rumor_fichaje: {
      fan: ['¡Que venga {jugador}! 🙏🔥', 'Sería un fichajazo para {club}', 'Ojalá se dé lo de {jugador}'],
      angry: ['{jugador} no es lo que necesitamos', 'Otro rumor que acaba en nada…'], troll: ['Fuente: su primo 🤡', 'Lo vi en un sueño, viene seguro 😂'],
      rival: ['{jugador} no se va a un equipo así 😂'], press: ['Hay contactos por {jugador}, pero aún falta.', '{rival} pide más de lo que ofrece {club}.'],
      analyst: ['{jugador} encajaría bien en el esquema de {entrenador} 📊'], neutral: ['Veremos en qué queda esto'], ultra: ['¡TRAIGAN A {jugador} YA! 🥁'], hater: ['Ni con {jugador} salvan la temporada'], nostalgic: ['Me recuerda a los fichajes de antes'], bot: ['🔥 Ofertas increíbles en mi perfil'],
    },
    mercado: {
      fan: ['Buen fichaje para {club}', 'Mercado movido este año 🔥'], angry: ['Y nosotros mirando… así no se compite'], troll: ['Here we go… a la banca 🤡'],
      rival: ['Nosotros fichamos mejor 😎'], press: ['{jugador} firma con {club} procedente de {rival}.'], analyst: ['Buen movimiento de {club}: {jugador} les da otra cosa 📊'],
      neutral: ['Interesante, a ver cómo le va a {jugador}', 'Mercado caliente 🔥'], ultra: ['Que fichen lo que quieran, nosotros tenemos alma 🥁'], hater: ['Fichaje inflado'], nostalgic: ['Antes los traspasos no costaban tanto'], bot: ['💰 Gana dinero rápido'],
    },
    destitucion: {
      fan: ['Era lo mejor para {club}. Gracias por todo, {entrenador}', 'Ojalá el nuevo míster cambie la dinámica'], angry: ['Tarde. {entrenador} se tenía que ir hace semanas', 'La culpa no es solo del técnico, la directiva también'],
      troll: ['Siguiente en la lista: el utilero 🤡'], rival: ['Cambien al que quieran, igual no les alcanza 😂'], press: ['{club} ya busca reemplazo. Hay dos nombres sobre la mesa.'],
      analyst: ['El problema de {club} era estructural, no solo de {entrenador} 📊'], neutral: ['El fútbol es así de cruel'], ultra: ['¡AHORA A LEVANTAR CABEZA! 🥁'], hater: ['Eso pasa por ser un club chico'], nostalgic: ['Cuántos técnicos han pasado ya…'], bot: ['🔥 Sorteo exclusivo, link en mi perfil'],
    },
    estadistica: {
      fan: ['¡Qué números de {jugador}! 🔥', 'Este {club} da gusto'], angry: ['Números bonitos, pero hay que ganar cosas'], troll: ['Yo tengo mejores números en el FIFA 🤡'],
      rival: ['Estadísticas infladas contra equipos chicos 😏'], press: ['Dato muy relevante el de {jugador}.'], analyst: ['Y su xG va por encima de lo esperado 📊', 'Ojo a la tendencia: no es casualidad'],
      neutral: ['Qué buen dato'], ultra: ['¡{jugador} IDOLO! 🥁'], hater: ['Datos sin títulos no sirven'], nostalgic: ['En mis tiempos eso lo hacía cualquiera'], bot: ['📈 Invierte con nosotros'],
    },
  };
  const TOPIC_MIX = {
    fichaje: [['fan', 4], ['angry', 1.5], ['troll', 1], ['rival', 1], ['press', 1], ['analyst', 1], ['neutral', 1], ['ultra', 0.6]],
    venta: [['fan', 2.5], ['angry', 2.5], ['troll', 1], ['rival', 1], ['press', 0.8], ['analyst', 1], ['neutral', 1]],
    oferta: [['fan', 3], ['angry', 1.5], ['troll', 1], ['rival', 0.8], ['press', 1], ['analyst', 0.8], ['neutral', 1], ['ultra', 0.6]],
    rumor_fichaje: [['fan', 3], ['angry', 1.5], ['troll', 1.5], ['rival', 0.8], ['press', 1], ['analyst', 0.8], ['neutral', 1]],
    mercado: [['neutral', 3], ['fan', 1], ['rival', 1], ['troll', 1], ['press', 1], ['analyst', 1], ['angry', 0.8]],
    destitucion: [['neutral', 2], ['fan', 1.5], ['angry', 2], ['troll', 1], ['rival', 1], ['press', 1], ['analyst', 1]],
    estadistica: [['fan', 2], ['analyst', 2], ['neutral', 1.5], ['troll', 1], ['rival', 0.8], ['angry', 0.8], ['press', 0.5]],
  };
  /** Rellena los huecos de una plantilla con los protagonistas de la noticia (si los hay). */
  function fillSubject(state, text, subject, rng, star, worst) {
    const s = subject || {};
    let t = text;
    if (s.jugador) t = t.replace(/\{jugador\}/g, s.jugador);
    if (s.club) t = t.replace(/\{club\}/g, s.club);
    if (s.rival) t = t.replace(/\{rival\}/g, s.rival);
    if (s.entrenador) t = t.replace(/\{entrenador\}/g, s.entrenador);
    return fillSlots(state, t, rng, star, worst);
  }
  /** Comentarios de una noticia con tema: plantillas del tema + banco de la IA para ese tema. */
  function topicReplies(state, p, rng) {
    const sit = p.situation;
    const lines = TOPIC_LINES[sit];
    const me = state.teams[state.userTeamId];
    const star = me.squad.slice().sort((a, b) => b.ovr - a.ovr)[0]?.name.split(' ').slice(-1)[0];
    const n = rng.int(3, 6), out = [];
    ensurePersonas(state);
    for (let i = 0; i < n * 2 && out.length < n; i++) {
      const type = rng.weighted(TOPIC_MIX[sit] || [['fan', 1], ['neutral', 1]], x => x[1])[0];
      const bank = AI_BANK.filter(e => e.kind !== 'post' && e.situation === sit && e.type === type && (!e.club || e.club === me.name || e.club === p.subject?.club));
      const local = lines?.[type] || lines?.neutral || ['Interesante 🤔'];
      const raw = bank.length && rng.chance(0.6) ? rng.pick(bank).text : rng.pick(local);
      if (/\{jugador\}/.test(raw) && !p.subject?.jugador && sit !== 'fichaje') continue;
      const text = fillSubject(state, raw, p.subject, rng, star, star);
      if (out.some(o => o.text === text)) continue;
      const pe = rng.pick(state.personas.filter(x => !x.muted && personaType(x) === type && !out.some(o => o.personaId === x.id) && rng() < actOf(x) + 0.15)) || null;
      const c = COMMENTERS[type] || COMMENTERS.neutral;
      const name = pe ? pe.name : rng.pick(c.names);
      out.push({ id: i, type, personaId: pe?.id, author: name, handle: '@' + (pe ? pe.handle : name.toLowerCase().replace(/[^a-z0-9_]/g, '') + rng.int(1, 99)), avatar: pe?.avatar || rng.pick(c.avatar), text, likes: Math.round(rng.int(0, 400) * (type === 'bot' ? 0.05 : 1)) });
    }
    return out.sort((a, b) => b.likes - a.likes);
  }

  // quién suele contestar a quién y cómo
  const DEBATE = { hater: ['fan', 'ultra'], rival: ['ultra', 'fan'], angry: ['fan', 'neutral'], fan: ['angry', 'troll'], troll: ['angry', 'fan'], ultra: ['rival', 'troll'], press: ['angry', 'analyst'] };
  const DEBATE_LINES = {
    fan: ['@{a} si no te gusta, no comentes. Aquí se apoya siempre 💪', '@{a} hinchas de las buenas nomás 🙄', '@{a} respeta al club, por favor'],
    ultra: ['@{a} ANDÁ A LLORAR A TU CASA 😤', '@{a} VEN A DECIRLO AL ESTADIO 🥁', '@{a} EL CLUB NO SE TOCA 🔥'],
    angry: ['@{a} abre los ojos, el equipo no da para más', '@{a} con esa mentalidad no ganamos nada', '@{a} defender lo indefendible…'],
    troll: ['@{a} ok boomer 🤡', '@{a} nadie te preguntó jaja', '@{a} ratio 📉'],
    rival: ['@{a} sigan soñando 😂'],
    neutral: ['@{a} calma, que es solo fútbol 😅', '@{a} tiene parte de razón, la verdad'],
    analyst: ['@{a} los datos dicen otra cosa: el xG fue bastante parejo 📊'],
  };

  // ── interacción en redes: alcance según autor y tema, y crecimiento durante los días
  const SIT_BOOST = { titulo: 4.5, fichaje: 2.6, venta: 2.2, oferta: 1.8, rumor_fichaje: 2, rumor: 1.9, mercado: 1.5, destitucion: 2.4, victoria: 1.4, derrota: 1.35, empate: 0.9, racha_buena: 1.5, racha_mala: 1.5, estadistica: 0.75, club: 1 };
  const SIT_TALK = { derrota: 1.8, racha_mala: 1.9, rumor_fichaje: 1.6, rumor: 1.6, destitucion: 1.7, venta: 1.5, titulo: 1.2, empate: 1.3 };
  function engagementFor(state, p, rng) {
    const u = state.user, me = state.teams[state.userTeamId];
    const audience = p.kind === 'club' ? u.followers || 50000
      : p.kind === 'press' || p.kind === 'rumor' ? (p.followers || 250000 + (p.insider ? 900000 : 0))
        : p.kind === 'player' ? 40000 + Math.pow(Math.max(0, (p.ovr || 70) - 55), 2.4) * 900
          : 800 + rng.int(0, 4000);
    const sit = SIT_BOOST[p.situation] ?? (p.mood === 'W' ? 1.3 : p.mood === 'L' ? 1.3 : 1);
    const fansF = 0.6 + (u.fans || 50) / 100 * 0.8, repF = 0.7 + (me.rep || 3) * 0.12;
    const viral = rng.chance(0.04) ? rng.int(3, 8) : 1;
    const likes = Math.max(3, Math.round(audience * 0.012 * sit * fansF * repF * viral * Math.exp(rng.normal(0, 0.45))));
    const rtR = (p.kind === 'press' || p.kind === 'rumor' ? 0.28 : p.kind === 'club' ? 0.16 : 0.08) * (p.situation === 'titulo' ? 1.5 : 1) * (0.7 + rng() * 0.6);
    const talk = SIT_TALK[p.situation] ?? (p.mood === 'L' ? 1.6 : 1);
    return { likes, rts: Math.round(likes * rtR), quotes: Math.round(likes * rtR * 0.18 * talk), views: Math.round(likes * rng.int(14, 32)), comments: Math.round(likes * 0.045 * talk) };
  }
  /** Interacción que se ve ahora: los números crecen durante los primeros días. */
  function liveEngagement(state, p) {
    const age = Math.max(0, ((state.season - (p.s ?? state.season)) * 40 + state.week - (p.w ?? state.week)) * 7 + (state.day - (p.d ?? 0)));
    const f = 1 - 0.62 * Math.exp(-age / 1.3);
    const g = v => Math.round((v || 0) * f);
    return { likes: g(p.likes) + (p.clubLiked ? 1 : 0), rts: g(p.rts) + (p.clubRT ? 1 : 0), quotes: g(p.quotes), views: g(p.views || (p.likes || 0) * 20), comments: Math.max((p.replies || []).length, g(p.comments)), age };
  }
  /** El club da like o retuitea una publicación ajena. */
  function socialAct(state, postId, kind) {
    const p = (state.social || []).find(x => x.id === postId);
    if (!p) return { status: 'error', msg: 'La publicación ya no está.' };
    const u = state.user;
    if (kind === 'like') { if (p.clubLiked) return { status: 'error', msg: 'Ya le diste like.' }; p.clubLiked = true; }
    else { if (p.clubRT) return { status: 'error', msg: 'Ya lo retuiteaste.' }; p.clubRT = true; }
    // efectos: apoyar a los hinchas gusta; difundir rumores o críticas, no tanto
    const neg = p.mood === 'L' || ['rumor', 'rumor_fichaje', 'destitucion'].includes(p.situation);
    const w = kind === 'rt' ? 1 : 0.4;
    if (p.kind === 'fan') u.fans = clamp(u.fans + 0.6 * w, 5, 100);
    if (neg && p.kind !== 'club') { u.boardConf = clamp(u.boardConf - 1.5 * w, 0, 100); p.likes = Math.round(p.likes * (1 + 0.15 * w)); }
    else { p.likes = Math.round(p.likes * (1 + 0.08 * w)); p.rts = Math.round(p.rts * (1 + 0.12 * w)); }
    u.followers = Math.round((u.followers || 0) * (1 + 0.0015 * w));
    return { status: 'accepted', msg: kind === 'rt' ? `🔁 Retuiteado desde la cuenta oficial${neg && p.kind !== 'club' ? ' (a la directiva no le hace gracia)' : ''}.` : '❤️ Like desde la cuenta oficial.' };
  }

  function post(state, p) {
    state.social = state.social || [];
    const id = (state.social[0]?.id || 0) + 1;
    const rng = makeRng(`${state.seed}:post:${id}`);
    const eng = engagementFor(state, p, rng);
    const replies = p.noReplies ? [] : makeReplies(state, p, rng);
    state.social.unshift({ id, w: state.week, d: state.day, s: state.season, ...eng, replies, comments: Math.max(replies.length, eng.comments), ...p });
    if (state.social.length > 70) state.social.length = 70;
    return state.social[0];
  }
  function socialFeed(state, reports) {
    const rng = makeRng(`${state.seed}:social:${state.season}:${state.week}`);
    const me = state.teams[state.userTeamId];
    const tag = '#' + me.name.replace(/[^A-Za-zÁÉÍÓÚáéíóúÑñ0-9]/g, '');
    for (const r of reports) {
      const isHome = r.h === me.id;
      const my = isHome ? r.hg : r.ag, op = isHome ? r.ag : r.hg;
      const opp = state.teams[isHome ? r.a : r.h];
      const res = my > op ? 'W' : my < op ? 'L' : 'D';
      const motm = me.squad.find(p => p.id === r.motm);
      const fanW = [`¡QUÉ PARTIDAZO! ${my}-${op} y a seguir soñando ${tag} 🔥`, `Este equipo tiene alma. Orgulloso de ser de ${me.name} 💪 ${tag}`, `${motm ? motm.name + ' está en otro planeta 🪐 ' : ''}¡Vamos ${me.name}!`];
      const fanD = [`Empate con sabor a poco… hay que mejorar ${tag}`, `Ni fu ni fa. Un punto es un punto 🤷`, `No me gustó el planteamiento hoy. ${S_MGR(state)} tiene que mover el banquillo.`];
      const fanL = [`Vergüenza. Así no se puede ${tag} 😡`, `${S_MGR(state)} OUT. No hay idea de juego. ${tag}`, `Duele perder contra ${opp.name}. Toca levantarse 💔`, `Algunos no merecen esta camiseta.`];
      const lines = res === 'W' ? fanW : res === 'D' ? fanD : fanL;
      const pool = [...lines].sort(() => rng() - 0.5);
      const fans = [...FAN_NAMES].sort(() => rng() - 0.5);
      for (let i = 0; i < 2; i++) post(state, { author: fans[i], handle: '@' + fans[i].toLowerCase().replace(/[^a-z0-9_]/g, ''), avatar: res === 'W' ? '😍' : res === 'D' ? '😐' : '😤', text: pool[i % pool.length], kind: 'fan', mood: res });
      post(state, { author: 'Diario Gol', handle: '@DiarioGol', avatar: '📰', kind: 'press', mood: res, text: `${r.compName}: ${state.teams[r.h].name} ${r.hg}-${r.ag} ${state.teams[r.a].name}${r.pens ? ` (pen. ${r.pens[0]}-${r.pens[1]})` : ''}. ${motm ? `Destacó ${motm.name} (${r.ratings[motm.id]}).` : ''}` });
      if (motm && rng.chance(0.7)) post(state, { author: motm.name, handle: '@' + motm.name.toLowerCase().replace(/\s+/g, ''), avatar: '⚽', kind: 'player', mood: res, verified: true, text: res === 'W' ? `Tres puntos importantísimos. ¡Gracias a la afición por el apoyo! 🙌 ${tag}` : `Seguimos trabajando. Esto es de todos. ${tag}` });
      if (rng.chance(0.5)) post(state, { author: `Hinchas de ${opp.name}`, handle: '@' + opp.short.toLowerCase() + '_fans', avatar: res === 'L' ? '😎' : '🙄', kind: 'rival', mood: res === 'W' ? 'L' : res === 'L' ? 'W' : 'D', text: res === 'L' ? `Os pasamos por encima 😂 ${opp.name} > ${me.name}` : res === 'W' ? `Árbitro comprado, como siempre 🙄` : `Robamos un punto en su casa jaja` });
    }
    // ruido del mundo
    const leagues = Object.values(state.leagues);
    if (leagues.length && rng.chance(0.8)) {
      const lg = rng.pick(leagues);
      const t = computeTable(state, lg.id)[0];
      if (t?.p) post(state, { author: 'Fútbol Data', handle: '@FutbolData', avatar: '📊', kind: 'press', world: lg.id !== state.userLeagueId || t.id !== state.userTeamId, text: `${state.teams[t.id].name} lidera ${lg.name} con ${t.pts} pts tras ${t.p} partidos. ¿Quién puede pararlos? #${lg.name.replace(/\s+/g, '')}` });
    }
    if (rng.chance(0.35)) {
      const star = me.squad.slice().sort((a, b) => b.ovr - a.ovr)[rng.int(0, 2)];
      if (star) post(state, { author: 'Mercado Insider', handle: '@MercadoInsider', avatar: '🕵️', kind: 'rumor', situation: 'oferta', subject: { jugador: star.name, club: me.name, rival: 'otros clubes' }, text: `🚨 Ojo: varios clubes preguntan por ${star.name} (${me.name}). Valor estimado: ${money(star.value)}.` });
    }
    insidersFeed(state, reports, makeRng(`${state.seed}:insiders:${state.season}:${state.week}`));
  }
  const S_MGR = state => state.metadata.managerName;

  // ═════════════════════ Cuentas parodia de periodistas y medios ═════════════════════
  // Personajes ficticios inspirados en periodistas y medios conocidos (nombres alterados, marcados como parodia).
  const INSIDERS = {
    rumano: { author: 'Fabrizio Rumano', handle: '@FabrizioRumano', avatar: '🚨', role: 'insider', bio: 'Parodia. Here we go (a veces).' },
    dimarcio: { author: 'Gianluca Di Marcio', handle: '@DiMarcioMercato', avatar: '🇮🇹', role: 'insider', bio: 'Parodia. Calciomercato 24/7.' },
    chips: { author: 'Míster Chips', handle: '@MisterChips_', avatar: '📊', role: 'stats', bio: 'Parodia. Datos, récords y efemérides.' },
    espm: { author: 'ESPM Fútbol', handle: '@ESPMfutbol', avatar: '📺', role: 'media', bio: 'Parodia de canal deportivo.' },
    chiringo: { author: 'El Chiringuitazo', handle: '@ChiringuitazoTV', avatar: '🌴', role: 'hype', bio: 'Parodia. Bombazos cada noche.' },
    pedrerola: { author: 'Josep Pedrerola', handle: '@jpedrerola', avatar: '🎙️', role: 'opinion', bio: 'Parodia. Hay que decirlo más.' },
    ornsteen: { author: 'David Ornsteen', handle: '@David_Ornsteen', avatar: '🇬🇧', role: 'insider', bio: 'Parodia. Fuentes fiables, cero emojis.' },
    skysporks: { author: 'Sky Sporks News', handle: '@SkySporksNews', avatar: '📡', role: 'media', bio: 'Parodia. BREAKING NEWS.' },
    revelo: { author: 'Revelo', handle: '@revelo_es', avatar: '🔎', role: 'media', bio: 'Parodia de medio digital.' },
    wim: { author: 'Wim Sports', handle: '@WimSportsCO', avatar: '🟢', role: 'media', bio: 'Parodia del canal del fútbol colombiano.' },
    veliz: { author: 'Carlos Antonio Véliz', handle: '@CAVeliz_lodije', avatar: '🧐', role: 'opinion', bio: 'Parodia. Lo dije, lo digo y lo diré.' },
    mejilla: { author: 'Iván Mejilla', handle: '@IvanMejilla', avatar: '🗯️', role: 'opinion', bio: 'Parodia. Crítico profesional.' },
    kanal: { author: 'El Kanal del Fútbol', handle: '@KanalDelFutbolEC', avatar: '🇪🇨', role: 'media', bio: 'Parodia del canal del fútbol ecuatoriano.' },
    diblin: { author: 'Radio Diblín', handle: '@RadioDiblin', avatar: '📻', role: 'media', bio: 'Parodia. La radio del fútbol.' },
    tyk: { author: 'TyK Sports', handle: '@TyKSports', avatar: '🇦🇷', role: 'media', bio: 'Parodia de canal argentino.' },
    edil: { author: 'Gastón Edil', handle: '@gastonedil', avatar: '🕵️', role: 'insider', bio: 'Parodia. Info de vestuario.' },
    tudm: { author: 'TUDM', handle: '@TUDMmx', avatar: '🇲🇽', role: 'media', bio: 'Parodia de cadena mexicana.' },
    faitelzon: { author: 'David Faitelzon', handle: '@DavidFaitelzon', avatar: '🔥', role: 'opinion', bio: 'Parodia. Polémica garantizada.' },
    globo: { author: 'Globo Esporti', handle: '@GloboEsporti', avatar: '🇧🇷', role: 'media', bio: 'Parodia de medio brasileño.' },
  };
  const INSIDERS_BY_COUNTRY = {
    Colombia: ['wim', 'veliz', 'mejilla'], Ecuador: ['kanal', 'diblin'], Argentina: ['tyk', 'edil'], Mexico: ['tudm', 'faitelzon'],
    Spain: ['chiringo', 'pedrerola', 'revelo'], England: ['ornsteen', 'skysporks'], Italy: ['dimarcio'], Brazil: ['globo'],
  };
  /** Frases propias de cada personaje de opinión según el resultado (W/D/L). {e}=equipo {m}=míster {r}=rival {s}=marcador */
  const INSIDER_LINES = {
    pedrerola: { L: ['Hay que decirlo más: {e} no tiene plan. {m} está en la cuerda floja 🎯', 'Hay que decirlo más: el {s} ante {r} es inaceptable para un club como {e}.'],
      W: ['Hay que decirlo más: {m} está haciendo un trabajazo en {e} 👏', 'Hay que decirlo más: este {e} juega a otra cosa.'], D: ['Hay que decirlo más: {e} se ha acomodado. {s} ante {r} y nadie se enfada.'] },
    chiringo: { L: ['🚨 BOMBAZO 🚨 ¿Crisis en {e}? El vestuario duda de {m}… esta noche, todo 🌴', '🌴 ESCÁNDALO: {e} cae {s} y en el vestuario hay gritos. Lo contamos a medianoche 🚨'],
      W: ['🌴 {e} ilusiona: ¿candidato al título? Lo debatimos esta noche 🔥', '🚨 {e} arrasa: {s} a {r}. ¡Tenemos tertulia hasta las 3! 🌴'], D: ['🌴 {s} ante {r}… ¿Se le acaba el crédito a {m}? Debate encendido esta noche 🔥'] },
    veliz: { L: ['Lo dije en enero y lo repito: con este {e} no alcanza. {s} ante {r} 🧐', 'Se lo advertí a {m}: así no. Lo dije, lo digo y lo diré 🧐', 'El fútbol no perdona la improvisación. {e} perdió {s} y yo ya lo había dicho.'],
      W: ['Yo lo dije: {e} tenía con qué. {s} a {r}. Que no me vengan ahora con que no 🧐', 'Lo dije antes que nadie: {m} sabe lo que hace.'], D: ['{s} ante {r}. Lo dije: a {e} le falta un 9 de verdad 🧐'] },
    mejilla: { L: ['Vergonzoso. {e} cae {s} y nadie dice nada. Yo sí lo digo 🗯️', '¿Esto es un equipo grande? {e} pierde {s} con {r}. Que alguien explique 🗯️'],
      W: ['Ganó {e}, sí, pero jugó mal. No me engañan con un {s} 🗯️', 'Bien {e}, pero ojo: el rival no exigió nada 🗯️'], D: ['Empate pobre de {e}. {s} y a casa. Mediocridad 🗯️'] },
    faitelzon: { L: ['¿Hasta cuándo {m}? {e} hace el ridículo: {s} ante {r} 🔥', 'Lo digo sin miedo: {e} es un fraude. {s} 🔥'],
      W: ['Que no se emocionen: un {s} no tapa los problemas de {e} 🔥', '{e} gana, pero la pregunta sigue: ¿alcanza para algo grande? 🔥'], D: ['{s}. {e} sigue sin carácter. Y nadie se atreve a decirlo 🔥'] },
  };
  const insiderLine = (key, res, vars) => {
    const lines = INSIDER_LINES[key]?.[res] || ['{e} {s} {r}.'];
    return vars.rng.pick(lines).replace(/\{e\}/g, vars.e).replace(/\{m\}/g, vars.m).replace(/\{r\}/g, vars.r).replace(/\{s\}/g, vars.s);
  };
  const insiderAcc = key => ({ ...INSIDERS[key], kind: INSIDERS[key].role === 'insider' ? 'rumor' : 'press', verified: true, parody: true, insider: key });
  function localInsiders(state) {
    const c = state.leagues[state.userLeagueId]?.country;
    return INSIDERS_BY_COUNTRY[c] || ['espm'];
  }
  const fmtFee = f => f ? money(f) : 'libre';
  /** Anuncio de un fichaje cerrado (lo llama el mercado en cuanto se firma). */
  function insiderTransfer(state, t, opts = {}) {
    const rng = makeRng(`${state.seed}:hwg:${state.season}:${state.week}:${t.name}`);
    const until = state.season + (t.years || rng.int(3, 5));
    const big = (t.fee || 0) >= 15e6 || opts.user;
    const key = state.leagues[state.userLeagueId]?.country === 'England' && rng.chance(0.4) ? 'ornsteen' : 'rumano';
    const txt = key === 'ornsteen'
      ? `${t.to} have reached agreement to sign ${t.name} from ${t.from} for ${fmtFee(t.fee)}. Medical scheduled. Contract until ${until}. @TheAthletix`
      : `${t.name} al ${t.to}, here we go! ✅🔴\n\nAcuerdo cerrado con ${t.from} por ${fmtFee(t.fee)}${t.fee ? ' + variables' : ''}. Contrato hasta ${until}. Firmas ${rng.chance(0.5) ? 'listas' : 'en las próximas horas'} ⏳${big ? ' 🚨' : ''}`;
    const me = state.teams[state.userTeamId].name;
    const sit = opts.user ? 'fichaje' : t.from === me ? 'venta' : 'mercado';
    const subject = sit === 'venta' ? { jugador: t.name, club: me, rival: t.to } : { jugador: t.name, club: t.to, rival: t.from };
    post(state, { ...insiderAcc(key), text: txt, mood: opts.user ? 'W' : undefined, situation: sit, subject });
    if (opts.user && rng.chance(0.6)) {
      const loc = rng.pick(localInsiders(state));
      post(state, { ...insiderAcc(loc), situation: 'fichaje', subject: { jugador: t.name, club: t.to, rival: t.from }, text: rng.pick([
        `${t.to} se refuerza con ${t.name}. ¿Acierto o error? Lo debatimos esta noche 📺`,
        `Fichaje de ${t.name} por ${t.to}: ${t.fee ? `se pagan ${fmtFee(t.fee)}` : 'llega libre'}. Opina la afición 👇`,
        `Ojo con ${t.name}: ${t.to} apuesta fuerte. Veremos si rinde 🤔`]) });
    }
  }
  /** Publicaciones semanales de las cuentas parodia. */
  function insidersFeed(state, reports, rng) {
    const me = state.teams[state.userTeamId];
    const lg = state.leagues[state.userLeagueId];
    const loc = localInsiders(state);
    const posts = [];
    // 1) filtraciones: ofertas recibidas por tus jugadores y tus negociaciones en curso
    for (const o of (state.user.offers || []).slice(0, 2)) {
      const p = me.squad.find(x => x.id === o.pid);
      const buyer = state.teams[o.teamId] || { name: 'un club' };
      if (p && rng.chance(0.65)) posts.push({ ...insiderAcc('rumano'), situation: 'oferta', subject: { jugador: p.name, club: me.name, rival: buyer.name }, text: `🚨 EXCLUSIVO: ${buyer.name} ha presentado una oferta de ${money(o.fee)} por ${p.name} (${me.name}). El club estudia la propuesta. Más información pronto ⏳` });
    }
    for (const n of Object.values(state.negs || {}).slice(0, 2)) {
      const f = findPlayer(state, n.pid);
      if (!f || n.kind === 'renew' || !rng.chance(0.5)) continue;
      const from = f.team ? f.team.name : 'agente libre';
      posts.push({ ...insiderAcc(rng.chance(0.7) ? 'rumano' : (loc.find(k => INSIDERS[k].role === 'insider') || 'rumano')), situation: 'rumor_fichaje', subject: { jugador: f.p.name, club: me.name, rival: from, entrenador: S_MGR(state) }, text: rng.pick([
        `🔴 ${me.name} está en conversaciones avanzadas por ${f.p.name} (${from}). Contactos directos con el entorno del jugador 🤝`,
        `Ojo: ${me.name} pregunta por ${f.p.name}. ${from === 'agente libre' ? 'Llegaría sin coste.' : `${from} pide más de ${money(n.valuation || f.p.value)}.`} Seguimos 👀`,
        `${f.p.name} quiere el ${me.name}. Ahora todo depende del acuerdo entre clubes. Here we go… todavía no 😉`]) });
    }
    // 2) rumores del mercado mundial
    if (rng.chance(0.55)) {
      const big = Object.values(state.teams).filter(t => t.leagueId && t.rep >= 4 && t.id !== me.id);
      const buyer = big.length ? rng.pick(big) : null;
      const pool = Object.values(state.teams).filter(t => t.leagueId && t !== buyer).flatMap(t => t.squad.filter(p => p.ovr >= 80 && p.age <= 27).map(p => ({ p, t })));
      if (buyer && pool.length) {
        const { p, t } = rng.pick(pool);
        posts.push({ ...insiderAcc(rng.chance(0.75) ? 'rumano' : 'dimarcio'), situation: 'mercado', subject: { jugador: p.name, club: buyer.name, rival: t.name }, text: rng.pick([
          `🚨 ${buyer.name} ha preguntado por ${p.name} (${t.name}). Conversaciones iniciales, nada cerrado. Precio: unos ${money(askingPrice(state, p, t))} 💰`,
          `${p.name} está en la lista de ${buyer.name} para el próximo mercado. ${t.name} no quiere vender 🔒`,
          `Contactos entre ${buyer.name} y el entorno de ${p.name}. Esperad novedades ⏳🔴`]) });
      }
    }
    // 3) fichajes de la semana de otros clubes (los más sonados)
    for (const t of state.transfers.filter(x => x.s === state.season && x.w === state.week && x.from !== me.name && x.to !== me.name).sort((a, b) => b.fee - a.fee).slice(0, 1)) {
      if (t.fee >= 8e6) insiderTransfer(state, t);
    }
    // 4) estadísticas
    if (lg?.round >= 3 && rng.chance(0.7)) {
      const sc = leagueLeaders(state, lg.id, 'g', 1)[0];
      const row = computeTable(state, lg.id);
      const myRow = row.find(r => r.id === me.id);
      const opts = [];
      if (sc && sc.value >= 3) opts.push({ t: `${sc.p.name} (${sc.team.name}) suma ${sc.value} goles en ${sc.p.s.apps} partidos de ${lg.name}: ${(sc.value / Math.max(1, sc.p.s.apps)).toFixed(2)} por encuentro 📈`, sub: { jugador: sc.p.name, club: sc.team.name } });
      const streak = f => { const r = f.slice().reverse(); const i = r.findIndex(x => x !== 'W'); return i === -1 ? r.length : i; };
      if (myRow && myRow.form.length >= 4 && myRow.form.slice(-4).every(f => f === 'W')) opts.push({ t: `${me.name} encadena ${streak(myRow.form)} victorias seguidas en ${lg.name} 🔥 Su mejor racha con ${S_MGR(state)}.`, sub: { club: me.name, entrenador: S_MGR(state) } });
      if (myRow && myRow.form.length >= 3 && myRow.form.slice(-3).every(f => f === 'L')) opts.push({ t: `${me.name} suma 3 derrotas consecutivas en ${lg.name}. Solo ${myRow.w} victorias en ${myRow.p} jornadas 📉`, sub: { club: me.name, entrenador: S_MGR(state) }, sit: 'racha_mala' });
      if (row[0]) opts.push({ t: `${state.teams[row[0].id].name} lidera ${lg.name} con ${row[0].pts} puntos (${row[0].w}V ${row[0].d}E ${row[0].l}D) y ${row[0].gf} goles a favor 📊`, sub: { club: state.teams[row[0].id].name } });
      if (opts.length) { const o = rng.pick(opts); posts.push({ ...insiderAcc('chips'), situation: o.sit || 'estadistica', subject: o.sub, text: o.t, mood: o.sit === 'racha_mala' ? 'L' : undefined }); }
    }
    // 5) opinión y polémica según tus resultados
    const r = reports.find(x => x.h === me.id || x.a === me.id);
    if (r) {
      const home = r.h === me.id, gf = home ? r.hg : r.ag, ga = home ? r.ag : r.hg;
      const opp = state.teams[home ? r.a : r.h];
      const opin = loc.filter(k => ['opinion', 'hype'].includes(INSIDERS[k].role));
      const media = loc.filter(k => INSIDERS[k].role === 'media');
      if (opin.length && (ga - gf >= 2 || gf - ga >= 3 || rng.chance(0.4))) {
        const k = rng.pick(opin);
        const res = gf > ga ? 'W' : gf < ga ? 'L' : 'D';
        posts.push({ ...insiderAcc(k), text: insiderLine(k, res, { rng, e: me.name, m: S_MGR(state), r: opp.name, s: `${gf}-${ga}` }), mood: res, situation: res === 'W' ? 'victoria' : res === 'L' ? 'derrota' : 'empate', subject: { club: me.name, rival: opp.name, entrenador: S_MGR(state) } });
      }
      if (media.length && rng.chance(0.6)) {
        const motm = me.squad.find(p => p.id === r.motm) || state.teams[home ? r.a : r.h]?.squad.find(p => p.id === r.motm);
        posts.push({ ...insiderAcc(rng.pick(media)), situation: gf > ga ? 'victoria' : gf < ga ? 'derrota' : 'empate', subject: { club: me.name, rival: opp.name, jugador: motm?.name }, text: `⚽ FINAL | ${state.teams[r.h].name} ${r.hg}-${r.ag} ${state.teams[r.a].name}${motm ? ` · Figura: ${motm.name} ⭐` : ''}. ¿Cómo lo viste? 👇`, mood: gf > ga ? 'W' : gf < ga ? 'L' : 'D' });
      }
    }
    // 6) destituciones (de la edición del diario)
    const issue = (state.press || []).at(-1);
    for (const it of (issue && issue.w === state.week ? issue.items.filter(i => i.type === 'sacked') : []).slice(0, 1)) {
      const club = state.teams[it.teamId]?.name || '';
      const coachOld = (it.title.match(/destituye a (.+)$/) || [])[1];
      posts.push({ ...insiderAcc(rng.pick(loc.filter(k => INSIDERS[k].role !== 'stats').concat('rumano'))), situation: 'destitucion', subject: { club, entrenador: coachOld }, text: `🚨 ÚLTIMA HORA: ${it.title}. ${it.body}` });
    }
    // como mucho 4 por semana, para no saturar la red
    for (const p of posts.sort(() => rng() - 0.5).slice(0, 4)) post(state, p);
  }

  // ═════════════════════ Noticias ═════════════════════
  function news(state, type, title, body, extra = {}) {
    state.inbox.unshift({ id: state.nextMsg++, type, cat: catOf(type), title, body, s: state.season, w: state.week, d: state.day, read: false, ...extra });
    if (state.inbox.length > 200) state.inbox.length = 200;
  }

  // ═════════════════════ Utilidades ═════════════════════
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const sum = o => Object.values(o).reduce((s, v) => s + v, 0);
  function money(v) {
    const sign = v < 0 ? '-' : '';
    v = Math.abs(v);
    if (v >= 1e6) return `${sign}€${(v / 1e6).toFixed(v >= 1e8 ? 0 : 1)}M`;
    if (v >= 1e3) return `${sign}€${Math.round(v / 1e3)}K`;
    return `${sign}€${Math.round(v)}`;
  }

  const api = {
    VERSION, TRAINING, MAX_SQUAD, createCareer, playWeek, beginWeek, completeUserMatch, endWeek, userWeekFixtures, userCalendar, Cups, nextUserFixture, computeTable, teamFixtures, leagueLeaders,
    recentForm, teamStrength, transferWindow, seasonLength, seasonSummary, startNextSeason, ensureWorld,
    NATIONS, intlInfo, fifaWindow, nextFifaWindow, nationRanking,
    autoLineup, userLineup, setFormation, assignSlot, bestXI, fixtureDay, assignDays, dateOf, fmtDate, bTeam, sendToB, recallFromB, youthToB, B_MAX, president, PRES_TRAITS, BOARD_REQS, boardRequest, jobOffers, switchClub, AGENTS, agentOf, acceptWithSellOn, dressingRoom, LANG_LABEL, ACHIEVEMENTS, CHALLENGES, setChallenge, checkAchievements, clubRanking, playerRanking, eloOf, setRole, setDevPlan, devRate, DEV_KINDS, ATTR_FOCUS, Depth, addPersonas, removePersona, setPersonaActivity, PERSONA_TYPES, STAFF_ROLES, staffCandidates, hireStaff, fireStaff, staffWages, ensureStaff, creditRating, loanOffers, takeLoan, repayLoan, LEVERS, leverQuote, useLever, matchSuggestions, applySuggestions, EXTRAS, extraCost, buildExtra, clubValue, ACAD_FOCUS, ACAD_SCOUT, MAX_ACAD_FIRST, potRange, setAcademy, toggleAcadFirst, signYouthPro, youthTryouts, familiarity, TAC_FOCUS, signFit, toggleShortlist, contractEnd, chatReply, chatRead, chatList, chatPush, savePreset, loadPreset, deletePreset, MAX_PRESETS, liveEngagement, socialAct, socialMood, clubSituation, loanTerms, requestLoan, exerciseLoanOption, loanOutOffers, loanOut, loansInfo, demandParts, leagueAttendance, PLAZOS, feedAccounts, weekEvents, applyAIFeed, personalGoalOptions, choosePersonalGoal, goalCheck, reviewGoals, makeGoals, negotiateSponsor, sponsorGoalProgress, userShape, setSlotPosition, fixSquad, addLeagues, refreshMeta, resetShape, zonePos, setNumber, toggleIndiv, MAX_INDIV, legendTotals, clubAllTime, archivePlayer, squadSpot, movePlayer, autoBench, MAX_BENCH, facilityEffect, rushUpgrade, rushCost,
    searchMarket, askingPrice, wageDemand, respondOffer, counterIncoming, toggleListed, releasePlayer, findPlayer,
    ROLES, expectedRole, startNegotiation, clubOffer, playerOffer, cancelNegotiation, demandFor, wagesTotal, negStep, playerThreshold, moneyExact,
    money, news, previewTeam, teamBudget,
    FACILITIES, facilityCost, facilityUpkeep, upgradeFacility, capacity, matchdayEstimate, setTicket, shiftBudget, chooseSponsor, ticketBase,
    SECTORS, COMP_LABEL, refPrice, setPrice, setPriceMult, TIERS, tierRef, memberTarget, membersMonthly, membersAnnual, memberCount, setMemberPrice, setMemberDiscount, annualShare,
    SLOTS, inContinental,
    promoteYouth, releaseYouth, ensureDefaults,
    DAYS, SESSIONS, matchDays, setSession, advanceDay,
    TALKS, teamTalk, situation, teamMorale, persOf, PERS, resolveDecision, talkOptions, talkContext, talkPlayer, pressConference, answerPress, postOptions, clubPost, matchDecision, replyComment, blockComment, pinPost, setAIBank, aiBankSize, ensurePersonas, setPersonas, personaType, aiContext, commentersFor, customPost, applyAIComments, postsThisWeek, postSuggestions, rivalFans, applyThreadAI, applyPressEffects, addChronicle, findComment, likeComment, followPersona, unmutePersona, personaProfile, mentionedIn, buildIssue, teamOfWeek, coachName,
  };
  if (isNode) module.exports = api;
  else root.Career = api;
})(typeof window !== 'undefined' ? window : globalThis);
