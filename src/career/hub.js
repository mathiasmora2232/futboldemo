/**
 * hub.js — Interfaz del modo carrera (hub tipo "modo carrera").
 * Uso: CareerHub.open(state, slot, { onExit, save })
 */
(function () {
  'use strict';
  const C = window.Career, Core = window.CareerCore, M = window.CareerMatch;
  const { money } = C;
  const FORMATIONS = Core.FORMATIONS;
  const POS_GROUP = Core.POS_GROUP;

  let S = null;           // estado de la carrera
  let slot = 1;
  let hooks = {};
  let view = 'home';
  let ui = { squadSort: 'pos', squadGroup: 'ALL', tableLeague: null, statsLeague: null, market: { sort: 'ovr', pos: 'ALL', league: 'ALL' }, marketTab: 'search', tacticsSlot: null, inboxSel: null };

  const NAV = [
    ['home', '🏠', 'Inicio'], ['inbox', '📨', 'Bandeja'], ['chats', '💬', 'Mensajes'], ['social', '📱', 'Redes'], ['world', '📰', 'Diario'], ['squad', '👥', 'Plantilla'], ['tactics', '📋', 'Tácticas'],
    ['calendar', '📅', 'Calendario'], ['table', '📊', 'Clasificación'], ['cups', '🏆', 'Competiciones'], ['market', '💰', 'Mercado'],
    ['stats', '📈', 'Estadísticas'], ['awards', '🏅', 'Premios'], ['training', '🏋️', 'Entrenamiento'], ['academy', '🌱', 'Cantera'], ['finances', '💵', 'Finanzas'], ['club', '🏟️', 'Club'],
  ];
  const POS_ORDER = ['GK', 'RB', 'CB', 'LB', 'CDM', 'CM', 'CAM', 'RW', 'LW', 'ST'];
  const POS_ES = { GK: 'POR', RB: 'LD', CB: 'DFC', LB: 'LI', CDM: 'MCD', CM: 'MC', CAM: 'MCO', RW: 'ED', LW: 'EI', ST: 'DC' };

  // ───────────── helpers ─────────────
  const $ = sel => document.querySelector(sel);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const me = () => S.teams[S.userTeamId];
  const team = id => S.teams[id];
  const initials = n => n.split(/\s+/).map(w => w[0]).join('').slice(0, 3).toUpperCase();
  function crest(t, size = 32) {
    if (!t) return '';
    const fb = `<span class=\\'crest-fb\\' style=\\'width:${size}px;height:${size}px\\'>${esc(initials(t.name))}</span>`;
    return t.clubId
      ? `<img class="crest" src="/datapack/club_logos/${t.clubId}.webp" width="${size}" height="${size}" alt="" onerror="this.outerHTML='${fb}'">`
      : `<span class="crest-fb" style="width:${size}px;height:${size}px">${esc(initials(t.name))}</span>`;
  }
  const flag = nat => Core.flag(nat);
  const ovrClass = o => o >= 85 ? 'o-elite' : o >= 78 ? 'o-high' : o >= 70 ? 'o-mid' : o >= 62 ? 'o-low' : 'o-poor';
  const ovrBadge = o => `<span class="ovr ${ovrClass(o)}">${o}</span>`;
  const pos = p => `<span class="pos pos-${POS_GROUP[p]}">${POS_ES[p] || p}</span>`;
  const bar = (v, cls = '') => `<span class="bar ${cls}"><i style="width:${Math.max(0, Math.min(100, v))}%;background:${v >= 80 ? 'var(--h-green)' : v >= 60 ? 'var(--h-yellow)' : 'var(--h-red)'}"></i></span>`;
  const formAvg = p => p.form && p.form.length ? (p.form.reduce((s, x) => s + x, 0) / p.form.length).toFixed(1) : '–';
  const avgRating = p => p.s.apps ? (p.s.rt / p.s.apps).toFixed(2) : '–';
  const moraleIcon = m => m >= 85 ? '😄' : m >= 65 ? '🙂' : m >= 45 ? '😐' : m >= 25 ? '🙁' : '😠';
  const status = p => (p.loan ? `<span class="tag t-gray" title="Cedido por ${esc(p.loan.fromName)}">🔁 Cedido</span>` : '') + (p.inj ? `<span class="tag t-red" title="Lesionado ${p.inj} sem.">🚑 ${p.inj}s</span>` : '') +
    (p.sus ? `<span class="tag t-red" title="Sancionado">🟥 ${p.sus}</span>` : '') +
    (S.user.listed.includes(p.id) ? '<span class="tag t-yellow" title="Transferible">💲</span>' : '') +
    (p.contract <= 1 ? '<span class="tag t-orange" title="Último año de contrato">✍️</span>' : '');
  const resultChip = r => `<span class="fchip f-${r}">${{ W: 'V', D: 'E', L: 'D' }[r]}</span>`;
  const seasonLabel = () => `${S.season}/${String(S.season + 1).slice(2)}`;
  const toast = (msg, type = 'info') => {
    const t = document.createElement('div');
    t.className = `hub-toast hub-toast-${type}`;
    t.innerHTML = msg;
    document.body.appendChild(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 3200);
  };

  function save(immediate) {
    try {
      S.metadata.teamName = me().name;
      const ok = hooks.save ? hooks.save(slot, S, { immediate: immediate === true }) : true;
      if (ok === false) toast('⚠️ No se pudo guardar la partida (almacenamiento lleno).', 'error');
    } catch (e) { toast('⚠️ Error al guardar: ' + esc(e.message), 'error'); }
  }

  // ───────────── estructura ─────────────
  function open(state, saveSlot, h) {
    S = state; slot = saveSlot || 1; hooks = h || {};
    C.ensureDefaults(S);
    C.ensurePersonas(S);
    ui.ai = ui.ai || { enabled: false, checked: false };
    if (!ui.kits) fetch('src/data/kits.json').then(r => r.ok ? r.json() : null).then(k => { ui.kits = k || {}; }).catch(() => { ui.kits = {}; });
    if (!ui.clubInfo) fetch('src/data/club_info_mp.json').then(r => r.ok ? r.json() : null).then(h => { ui.clubInfo = h || {}; }).catch(() => { ui.clubInfo = {}; });
    if (!ui.clubHist) fetch('src/data/club_history.json').then(r => r.ok ? r.json() : null).then(h => { ui.clubHist = h || {}; if (view === 'club') render(); }).catch(() => { ui.clubHist = {}; });
    if (!ui.adboards) fetch('src/data/adboards.json').then(r => r.ok ? r.json() : null).then(a => { ui.adboards = a || {}; }).catch(() => { ui.adboards = {}; });
    fetch('/api/ai/status').then(r => r.ok ? r.json() : null).then(st => { if (st) { ui.ai = { ...st, checked: true }; if (view === 'social') render(); } }).catch(() => {});
    fetch('/api/ai/bank?club=' + encodeURIComponent(state.teams[state.userTeamId].name)).then(r => r.ok ? r.json() : null).then(b => b && C.setAIBank(b.entries)).catch(() => {});
    fetch('/api/ai/bank/stats').then(r => r.ok ? r.json() : null).then(st => { ui.bankStats = st; }).catch(() => {});
    view = 'home';
    ui.tableLeague = ui.statsLeague = S.userLeagueId;
    ui.market.league = 'ALL';
    let root = document.getElementById('careerHub');
    root.innerHTML = `
      <aside class="hub-side">
        <div class="hub-club" id="hub-club"></div>
        <nav class="hub-nav" id="hub-nav">
          ${NAV.map(([id, ico, label]) => `<button data-nav="${id}"><span class="ico">${ico}</span><span class="lbl">${label}</span><span class="badge" data-badge="${id}"></span></button>`).join('')}
        </nav>
        <div class="hub-side-foot">
          <button class="hub-ghost" data-act="save">💾 Guardar</button>
          <button class="hub-ghost" data-act="exit">🚪 Menú principal</button>
        </div>
      </aside>
      <section class="hub-main">
        <header class="hub-top" id="hub-top"></header>
        <div class="hub-view" id="hub-view"></div>
      </section>
      <div class="hub-modal" id="hub-modal" hidden><div class="hub-modal-card" id="hub-modal-card"></div></div>
      <div class="hub-match" id="hub-match" hidden></div>`;
    if (!root.dataset.bound) {
      root.addEventListener('click', onClick);
      root.addEventListener('change', onChange);
      root.addEventListener('input', onInput);
      root.dataset.bound = '1';
    }
    document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden'));
    root.classList.remove('hidden');
    render();
    if (S.seasonOver) showSeasonSummary();
  }

  function render() {
    C.fixSquad(S);
    renderSide();
    renderTop();
    const v = $('#hub-view');
    const keep = ui.lastView === view ? window.scrollY : 0;
    v.innerHTML = VIEWS[view]();
    window.scrollTo(0, keep);
    if (view === 'tactics') bindPitchDrag();
    ui.lastView = view;
    document.querySelectorAll('#hub-nav button').forEach(b => b.classList.toggle('active', b.dataset.nav === view));
  }

  function renderSide() {
    const t = me();
    const lg = S.leagues[S.userLeagueId];
    $('#hub-club').innerHTML = `${crest(t, 56)}<div><strong>${esc(t.name)}</strong><small>${esc(S.metadata.managerName)} · ${esc(lg.name)}</small></div>`;
    const unread = S.inbox.filter(m => !m.read && m.cat !== 'world').length;
    const b = document.querySelector('[data-badge="inbox"]');
    if (b) { b.textContent = unread || ''; b.hidden = !unread; }
    const offers = S.user.offers.length;
    { const n = C.chatList(S).reduce((a, c) => a + (c.unread || 0), 0); const bc = document.querySelector('[data-badge="chats"]'); if (bc) { bc.textContent = n || ''; bc.hidden = !n; } }
    const bm = document.querySelector('[data-badge="market"]');
    if (bm) { bm.textContent = offers || ''; bm.hidden = !offers; }
    const bad = me().squad.filter(p => p.inj || p.sus).length;
    const bs = document.querySelector('[data-badge="squad"]');
    if (bs) { bs.textContent = bad || ''; bs.hidden = !bad; bs.classList.add('b-red'); }
  }

  function renderTop() {
    const title = NAV.find(n => n[0] === view)?.[2] || '';
    const win = C.transferWindow(S);
    const lg = S.leagues[S.userLeagueId];
    const md = C.matchDays(S);
    const todayM = md.find(f => f.day === S.day && !f.played);
    const btn = S.seasonOver
      ? `<button class="hub-cta" data-act="season-summary">🏁 Fin de temporada</button>`
      : todayM ? `<button class="hub-cta" data-act="play">⚽ Jugar hoy: ${esc(todayM.compName)}</button>`
        : `<div class="cta-group"><button class="hub-ghost-cta" data-act="play-to-match" title="Avanza los días hasta el próximo partido (se detiene si pasa algo importante)">⏩ Hasta el partido</button><button class="hub-cta" data-act="play">▶ Avanzar día · ${C.DAYS[S.day]}</button></div>`;
    $('#hub-top').innerHTML = `
      <button class="hub-burger" data-act="toggle-nav">☰</button>
      <h1>${title}</h1>
      <div class="hub-top-info">
        <span class="chip" title="Temporada ${seasonLabel()} · semana ${S.week + 1}">📆 ${C.fmtDate(S, S.week, Math.min(6, S.day), true)} · ${seasonLabel()}</span>
        <span class="chip ${S.user.budget < 0 ? 'chip-red' : ''}">💶 ${money(S.user.budget)}</span>
        <span class="chip ${win.open ? 'chip-green' : ''}" title="${win.open ? `Cierra en ${win.closesIn} jornada(s)` : ''}">🔁 ${win.name}</span>
      </div>
      ${btn}`;
  }

  // ───────────── vistas ─────────────
  const VIEWS = {};

  VIEWS.home = () => {
    const t = me(), lg = S.leagues[S.userLeagueId];
    const wf = C.userWeekFixtures(S);
    const nf = wf.find(f => !f.played);
    const next = nf ? { ...nf, round: lg.round } : null;
    const table = C.computeTable(S, S.userLeagueId);
    const myPos = table.findIndex(r => r.id === t.id);
    const from = Math.max(0, Math.min(myPos - 2, table.length - 5));
    const mini = table.slice(from, from + 5);
    const lastRep = Object.values(S.reports).filter(r => r.h === t.id || r.a === t.id).at(-1);
    const jp = ui.justPlayed && S.reports[ui.justPlayed] && ui.justPlayedWeek === S.week ? S.reports[ui.justPlayed] : null;
    let resultHero = '';
    if (jp) {
      const mine = jp.h === t.id ? 0 : 1, gf = mine ? jp.ag : jp.hg, gc = mine ? jp.hg : jp.ag;
      const pw = jp.pens ? (mine ? jp.pens[1] > jp.pens[0] : jp.pens[0] > jp.pens[1]) : null;
      const res = gf > gc || pw === true ? 'W' : gf < gc || pw === false ? 'L' : 'D';
      const pn = id => { const p = id && C.findPlayer(S, id)?.p; return p ? p.name.split(' ').pop() : ''; };
      const scorers = side => (jp.events || []).filter(e => e.type === 'goal' && e.side === side).map(e => e.og ? `${esc(pn(e.og))} (p.p.) ${e.min}'` : `⚽ ${esc(pn(e.pid))} ${e.min}'`).join(' · ');
      resultHero = `<div class="card result-hero r-${res}">
        <div class="card-head"><h3>${res === 'W' ? '✅ Victoria' : res === 'L' ? '❌ Derrota' : '➖ Empate'}</h3><button class="link" data-act="report" data-key="${jp.key}">Ver informe →</button></div>
        <div class="versus">
          <div class="vs-team">${crest(team(jp.h), 64)}<strong>${esc(team(jp.h).name)}</strong><small>${scorers(0)}</small></div>
          <div class="vs-mid"><span class="score">${jp.hg} - ${jp.ag}</span>${jp.pens ? `<small>Penaltis ${jp.pens[0]}-${jp.pens[1]}</small>` : ''}<small>Final</small></div>
          <div class="vs-team">${crest(team(jp.a), 64)}<strong>${esc(team(jp.a).name)}</strong><small>${scorers(1)}</small></div>
        </div></div>`;
    }
    const conf = S.user.boardConf;
    const unavailable = t.squad.filter(p => p.inj || p.sus);
    const tired = t.squad.filter(p => !p.inj && p.fit < 75).sort((a, b) => a.fit - b.fit).slice(0, 4);
    const top = t.squad.filter(p => p.s.apps).sort((a, b) => b.s.g - a.s.g || b.s.a - a.s.a)[0];
    const bestRated = t.squad.filter(p => p.s.apps >= 2).sort((a, b) => b.s.rt / b.s.apps - a.s.rt / a.s.apps)[0];
    const last = S.user.finances.history.at(-1);

    let nextCard;
    if (S.seasonOver) nextCard = `<div class="card next"><h3>Temporada terminada</h3><p class="muted">Revisa el resumen y empieza la siguiente.</p><button class="hub-btn" data-act="season-summary">Ver resumen</button></div>`;
    else if (!next) nextCard = `<div class="card next"><h3>Esta semana</h3><p class="muted">${wf.length ? `Ya jugaste ${wf.length > 1 ? 'todos los partidos' : 'el partido'} de esta semana (${wf.map(f => `${esc(team(f.h).name)} ${f.r ? `${f.r.hg}-${f.r.ag}` : ''} ${esc(team(f.a).name)}`).join(' · ')}).` : 'Tu equipo no juega esta semana.'}</p><button class="hub-btn" data-act="play">Avanzar semana</button></div>`;
    else {
      const home = team(next.h), away = team(next.a);
      const opp = next.h === t.id ? away : home;
      const oppRow = table.find(r => r.id === opp.id) || { pts: '–', form: [] }, oppPos = table.indexOf(oppRow) + 1;
      const rowOf = id => table.find(r => r.id === id);
      nextCard = `
        <div class="card next">
          <div class="card-head"><h3>Próximo partido</h3><span class="muted">${compBadge(next)} ${esc(next.compName)} · ${esc(next.label)}</span></div>
          ${(() => { const md = C.matchDays(S).find(m => m.h === next.h && m.a === next.a); if (!md) return ''; const left = md.day - S.day; return `<p class="next-date">📅 <b>${C.fmtDate(S, S.week, md.day, true)}</b> · ${left <= 0 ? '<span class="tag t-green">¡Hoy!</span>' : left === 1 ? 'mañana' : `dentro de ${left} días`}</p>`; })()}
          <div class="versus">
            <div class="vs-team">${crest(home, 72)}<strong>${esc(home.name)}</strong><small>${rowOf(home.id) ? `${ordinal(table.indexOf(rowOf(home.id)) + 1)} · ${rowOf(home.id).form.map(resultChip).join('')}` : esc(home.country || '')}</small></div>
            <div class="vs-mid"><span>VS</span><small>${esc(home.stadium.name)}</small></div>
            <div class="vs-team">${crest(away, 72)}<strong>${esc(away.name)}</strong><small>${rowOf(away.id) ? `${ordinal(table.indexOf(rowOf(away.id)) + 1)} · ${rowOf(away.id).form.map(resultChip).join('')}` : esc(away.country || '')}</small></div>
          </div>
          <div class="next-foot">
            <span class="muted">Rival: ${opp.formation} · Media ${Math.round(C.teamStrength(opp))}${oppPos ? ` · ${oppPos}º con ${oppRow.pts} pts` : ''}${wf.length > 1 ? ` · También esta semana: ${wf.slice(1).map(x => esc(x.compName)).join(', ')}` : ''}</span>
            <div><button class="hub-btn ghost" data-nav="tactics">📋 Tácticas</button><button class="hub-btn" data-act="play">▶ Jugar</button></div>
          </div>
        </div>`;
    }

    const alerts = [];
    if (S.user.sacked) alerts.push(`<div class="banner b-red">❌ Has sido destituido. <button class="link" data-act="club-tab-go" data-v="board">Ver ofertas de otros clubes →</button></div>`);
    else if (S.user.ultimatum) alerts.push(`<div class="banner b-red">🚨 La directiva te ha dado un ultimátum. <button class="link" data-act="club-tab-go" data-v="board">Directiva →</button></div>`);
    if (Object.keys(S.user.sponsorOffers || {}).length) alerts.push(`<div class="banner b-yellow">🤝 Tienes espacios de patrocinio libres con ofertas. <button class="link" data-nav="finances">Elegir patrocinadores →</button></div>`);
    if (S.user.offers.length) alerts.push(`<div class="banner b-green">💰 Tienes ${S.user.offers.length} oferta(s) por tus jugadores. <button class="link" data-act="goto-offers">Ver ofertas →</button></div>`);
    const dec = S.inbox.find(m => m.decision && !m.done);
    if (dec) alerts.push(`<div class="banner b-yellow">⚖️ Decisión pendiente: <b>${esc(dec.title)}</b>. <button class="link" data-act="open-msg" data-id="${dec.id}">Decidir →</button></div>`);
    if (openNegs().length) alerts.push(`<div class="banner b-gray">🤝 ${openNegs().length} negociación(es) abierta(s). <button class="link" data-act="goto-negs">Continuar →</button></div>`);
    const planner = plannerHTML();
    return `${resultHero}${alerts.join('')}${planner}<div class="grid home-grid">
      ${nextCard}
      <div class="card">
        <div class="card-head"><h3>Clasificación</h3><button class="link" data-nav="table">Ver todo →</button></div>
        <table class="tbl compact">${mini.map(r => `<tr class="${r.id === t.id ? 'me' : ''}"><td class="num">${table.indexOf(r) + 1}</td><td class="team-cell">${crest(team(r.id), 20)} ${esc(team(r.id).name)}</td><td class="num">${r.p}</td><td class="num">${r.gd > 0 ? '+' : ''}${r.gd}</td><td class="num"><b>${r.pts}</b></td></tr>`).join('')}</table>
      </div>
      ${(() => { const up = C.userCalendar(S).filter(m => !m.r && !m.bye && m.week >= S.week).slice(0, 5); return up.length ? `<div class="card"><div class="card-head"><h3>🗓️ Agenda</h3><button class="link" data-nav="calendar">Calendario →</button></div>
        <table class="tbl compact">${up.map(m => { const home = m.h === t.id, o = team(home ? m.a : m.h); return o ? `<tr><td class="muted small">${C.fmtDate(S, m.week, m.day ?? 5)}</td><td>${compBadge(m)}</td><td class="team-cell">${crest(o, 18)} ${esc(o.name)}</td><td><span class="tag ${home ? 't-green' : 't-gray'}">${home ? 'L' : 'V'}</span></td></tr>` : ''; }).join('')}</table></div>` : ''; })()}
      ${(() => { const sit = C.clubSituation(S); const aw = S.awards?.[S.userLeagueId]?.weeks?.at(-1); return `<div class="card"><div class="card-head"><h3>📊 Situación del club</h3><button class="link" data-act="club-story">Detalle →</button></div>
        <div class="sit-big"><b>${sit.score}</b><small>/100</small>${bar(sit.score)}</div><p class="muted small">${sit.factors.filter(x => x.v).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 3).map(x => `${x.v > 0 ? '👍' : '👎'} ${esc(x.label)}`).join(' · ')}</p>
        ${aw ? `<p class="small">⭐ Jugador de la semana: <b>${esc(aw.pow.n)}</b> <span class="muted">(${esc(team(aw.pow.tid)?.name || '')}, ${aw.pow.rt.toFixed(1)})</span></p>` : ''}</div>`; })()}
      <div class="card">
        <div class="card-head"><h3>🎯 Objetivos</h3><button class="link" data-act="goto-goals">Ver todos →</button></div>
        ${(S.user.goals || []).filter(g => !g.status).slice(0, 4).map(g => { const r = C.goalCheck(S, g, false); return `<div class="goal mini"><b>${g.personal ? '⭐' : '🏛️'} ${esc(g.text)}</b><small class="muted">${esc(r.progress || '')}</small></div>`; }).join('') || '<p class="muted small">Sin objetivos pendientes.</p>'}
      </div>
      <div class="card">
        <div class="card-head"><h3>Directiva</h3></div>
        <p class="obj">🎯 ${esc(S.user.objective.text)}</p>
        <div class="meter"><span style="width:${conf}%;background:${conf >= 60 ? 'var(--h-green)' : conf >= 35 ? 'var(--h-yellow)' : 'var(--h-red)'}"></span></div>
        <p class="muted small">Confianza: <b>${conf}%</b> · Posición actual: <b>${myPos + 1}º</b></p>
        <p class="muted small">Moral del vestuario: ${bar(C.teamMorale(S))} <b>${C.teamMorale(S)}</b> · Afición: ${bar(S.user.fans)} <b>${Math.round(S.user.fans)}</b></p>
      </div>
      <div class="card">
        <div class="card-head"><h3>Último resultado</h3>${lastRep ? `<button class="link" data-act="report" data-key="${lastRep.key}">Informe →</button>` : ''}</div>
        ${lastRep ? `<div class="last-res">${crest(team(lastRep.h), 40)}<b>${lastRep.hg} - ${lastRep.ag}</b>${crest(team(lastRep.a), 40)}</div>
          <p class="muted small center">${esc(team(lastRep.h).name)} vs ${esc(team(lastRep.a).name)} · J${lastRep.round + 1}</p>` : '<p class="muted">Aún no se ha jugado ningún partido.</p>'}
      </div>
      ${(() => { const cl = C.chatList(S).slice(0, 4); return cl.length ? `<div class="card wa-mini"><div class="card-head"><h3>💬 Mensajes</h3><button class="link" data-nav="chats">Abrir →</button></div>${cl.map(c => { const m = c.msgs.at(-1); return `<div class="wa-item ${c.unread ? 'unread' : ''}" data-act="chat-open" data-id="${c.pid}"><span class="wa-av">${esc(c.p.num ?? '')}</span><div><b>${esc(c.p.name)}</b><small>${m.from === 'me' ? '✓✓ ' : ''}${esc(m.text.slice(0, 60))}${m.text.length > 60 ? '…' : ''}</small></div>${c.unread ? `<span class="wa-badge">${c.unread}</span>` : ''}</div>`; }).join('')}</div>` : ''; })()}
      <div class="card">
        <div class="card-head"><h3>Bandeja de entrada</h3><button class="link" data-nav="inbox">Ver todo →</button></div>
        <ul class="inbox-mini">${S.inbox.slice(0, 5).map(m => `<li class="${m.read ? '' : 'unread'}" data-act="open-msg" data-id="${m.id}"><span>${msgIcon(m.type)}</span><span>${esc(m.title)}</span></li>`).join('')}</ul>
      </div>
      <div class="card">
        <div class="card-head"><h3>Estado de la plantilla</h3><button class="link" data-nav="squad">Plantilla →</button></div>
        ${unavailable.length ? unavailable.map(p => `<div class="mini-row" data-act="player" data-id="${p.id}">${pos(p.pos)} ${esc(p.name)} ${status(p)}</div>`).join('') : '<p class="muted small">✅ Todos disponibles</p>'}
        ${tired.length ? `<p class="muted small" style="margin-top:8px">Cansados:</p>${tired.map(p => `<div class="mini-row" data-act="player" data-id="${p.id}">${pos(p.pos)} ${esc(p.name)} ${bar(p.fit)} <small>${Math.round(p.fit)}%</small></div>`).join('')}` : ''}
      </div>
      <div class="card">
        <div class="card-head"><h3>Figuras del equipo</h3></div>
        ${top ? `<div class="mini-row" data-act="player" data-id="${top.id}">⚽ <b>${esc(top.name)}</b> <span class="muted">${top.s.g} goles · ${top.s.a} asist.</span></div>` : '<p class="muted small">Sin datos todavía.</p>'}
        ${bestRated ? `<div class="mini-row" data-act="player" data-id="${bestRated.id}">⭐ <b>${esc(bestRated.name)}</b> <span class="muted">nota media ${avgRating(bestRated)}</span></div>` : ''}
      </div>
      <div class="card">
        <div class="card-head"><h3>Finanzas</h3><button class="link" data-nav="finances">Detalle →</button></div>
        <div class="big-num ${S.user.budget < 0 ? 'neg' : ''}">${money(S.user.budget)}</div>
        <p class="muted small">${last ? `Última semana: <b class="${last.inc - last.exp >= 0 ? 'pos-t' : 'neg-t'}">${last.inc - last.exp >= 0 ? '+' : ''}${money(last.inc - last.exp)}</b>` : 'Masa salarial semanal: ' + money(t.squad.reduce((s, p) => s + p.wage, 0))}</p>
      </div>
    </div>`;
  };

  const CATS = [['all', 'Todo'], ['decisions', '⚖️ Decisiones'], ['club', '🏛️ Club'], ['transfers', '✍️ Fichajes'], ['medical', '🚑 Médico'], ['world', '🌍 Mundo']];
  const leagueTag = m => {
    const l = m.league && S.leagues[m.league];
    return l ? `<span class="lg-tag">${l.logo ? `<img src="${l.logo}" class="${l.logoDark ? 'dark' : ''}" alt="">` : ''}${esc(l.name)}</span>` : '';
  };
  VIEWS.inbox = () => {
    const f = S.newsFilter || 'all';
    const list = S.inbox.filter(m => f === 'all' || m.cat === f);
    const sel = list.find(m => m.id === ui.inboxSel) || list[0];
    if (sel && !sel.read) { sel.read = true; setTimeout(renderSide, 0); }
    const offer = sel?.offer && S.user.offers.find(o => o.id === sel.offer);
    return `<div class="toolbar"><div class="seg">${CATS.map(([k, l]) => `<button class="${f === k ? 'on' : ''}" data-act="news-filter" data-k="${k}">${l} <small class="muted">${S.inbox.filter(m => k === 'all' || m.cat === k).filter(m => !m.read).length || ''}</small></button>`).join('')}</div>
      <button class="hub-btn ghost sm" data-act="read-all">Marcar todo como leído</button></div>
      <div class="inbox">
      <ul class="inbox-list">${list.map(m => `<li class="${m.read ? '' : 'unread'} ${sel && m.id === sel.id ? 'sel' : ''}" data-act="open-msg" data-id="${m.id}">
        <span class="ico">${msgIcon(m.type)}</span><div><strong>${esc(m.title)}</strong><small>${leagueTag(m)} ${m.s === S.season ? C.fmtDate(S, m.w, m.d ?? 0) : `${m.s}/${String(m.s + 1).slice(2)}`}${m.done ? ` · ${m.done}` : ''}</small></div></li>`).join('') || '<li class="muted">Sin mensajes en esta categoría</li>'}</ul>
      <article class="inbox-detail card">${sel ? `
        <h2>${msgIcon(sel.type)} ${esc(sel.title)}</h2>
        <p class="muted small">${leagueTag(sel)} Temporada ${sel.s}/${String(sel.s + 1).slice(2)} · ${sel.s === S.season ? C.fmtDate(S, sel.w, sel.d ?? 0, true) : `semana ${sel.w + 1}`}</p>
        <div class="msg-body">${sel.body}</div>
        ${offer && !sel.done ? offerActions(offer) : ''}
        ${sel.pid ? `<div class="pcard-actions"><button class="hub-btn ghost" data-act="player" data-id="${sel.pid}">📋 Ver ficha del jugador</button></div>` : ''}
        ${sel.actions?.length ? `<div class="msg-actions">${sel.actions.map(x => x.act === 'nav' ? `<button class="hub-btn ghost sm" data-nav="${x.id}">${esc(x.label)}</button>` : `<button class="hub-btn ghost sm" data-act="${x.act}" data-id="${x.id}">${esc(x.label)}</button>`).join('')}</div>` : ''}
        ${sel.decision && !sel.done ? `<div class="decision">${sel.decision.options.map((o, i) => `<button class="hub-btn ${i ? 'ghost' : ''}" data-act="decide" data-id="${sel.id}" data-i="${i}">${esc(o)}</button>`).join('')}</div>` : ''}
        ${sel.result ? `<p class="banner b-gray">${esc(sel.result)}</p>` : ''}
        ${sel.done ? `<p class="tag t-gray">${esc(sel.done)}</p>` : ''}
        ${sel.report && S.reports[sel.report] ? `<button class="hub-btn ghost" data-act="report" data-key="${sel.report}">📊 Ver informe del partido</button>` : ''}
      ` : '<p class="muted">Selecciona un mensaje.</p>'}</article>
    </div>`;
  };
  const offerActions = o => `<div class="msg-actions">
      <button class="hub-btn" data-act="offer-resp" data-id="${o.id}" data-accept="1">✅ Aceptar ${money(o.fee)}</button>
      <button class="hub-btn ghost" data-act="offer-counter" data-id="${o.id}">💬 Pedir más</button>
      <button class="hub-btn ghost" data-act="offer-sellon" data-id="${o.id}" title="El comprador baja algo la oferta, pero cobras un % cuando lo revenda">💰 Aceptar con 15% de futura venta</button>
      <button class="hub-btn ghost" data-act="offer-resp" data-id="${o.id}" data-accept="0">❌ Rechazar</button></div>`;

  // ── perfil visible del jugador: atributos tipo carta (derivados de su media y su puesto) y rasgos
  const CARD_OFF = {
    ST: [3, 6, -6, 1, -35, 0], LW: [8, 0, -1, 5, -35, -8], RW: [8, 0, -1, 5, -35, -8], CAM: [0, 0, 5, 5, -28, -10],
    CM: [-6, -6, 4, 1, -6, 0], CDM: [-8, -14, 0, -5, 3, 4], CB: [-10, -35, -12, -15, 4, 3], LB: [4, -25, -4, -4, 0, -2], RB: [4, -25, -4, -4, 0, -2], GK: [1, 0, -4, 3, -10, 0],
  };
  const CARD_KEYS = ['RIT', 'TIR', 'PAS', 'REG', 'DEF', 'FIS'];
  const GK_KEYS = ['EST', 'MAN', 'SAQ', 'REF', 'VEL', 'POS'];
  const TRAIT = { RIT: '⚡ Veloz', TIR: '🎯 Goleador', PAS: '🧠 Pasador', REG: '🪄 Regateador', DEF: '🧱 Muro', FIS: '💪 Potente', EST: '🧤 Seguro', MAN: '🧤 Buenas manos', SAQ: '🦶 Buen saque', REF: '🐈 Reflejos felinos', VEL: '🏃 Sale bien', POS: '📐 Colocación' };
  function cardStats(p) {
    const keys0 = p.pos === 'GK' ? GK_KEYS : CARD_KEYS;
    // atributos reales de EA: se desplazan con lo que haya cambiado la media desde entonces
    if (Array.isArray(p.attrs) && p.attrs.length === 6) { const d = p.ovr - (p.attrsOvr ?? p.ovr); return keys0.map((k, i) => [k, Math.max(20, Math.min(99, p.attrs[i] + d))]); }
    const off = CARD_OFF[p.pos] || CARD_OFF.CM;
    const h = CareerCore.hashString('card:' + p.id);
    const vals = off.map((o, i) => Math.max(25, Math.min(99, Math.round(p.ovr + o + (((h >> (i * 4)) & 15) - 7.5) * 0.8 - (p.age >= 31 && i === 0 ? (p.age - 30) * 2 : 0)))));
    const keys = p.pos === 'GK' ? GK_KEYS : CARD_KEYS;
    return keys.map((k, i) => [k, vals[i]]);
  }
  function traits(p) {
    const st = cardStats(p).slice().sort((a, b) => b[1] - a[1]);
    const out = [TRAIT[st[0][0]]];
    if (st[1][1] >= p.ovr + 2) out.push(TRAIT[st[1][0]]);
    if (p.age <= 21 && p.pot - p.ovr >= 7) out.push('💎 Promesa');
    if (p.age >= 32) out.push('🎖️ Veterano');
    if ((p.s.g || 0) >= 8) out.push('🔥 En racha goleadora');
    return out;
  }
  const ROLE_TAG = { xi: ['Titular', 't-green'], bench: ['Suplente', 't-yellow'], res: ['Reserva', 't-gray'] };
  const roleTag = id => { const r = ROLE_TAG[C.squadSpot(S, id).kind]; return `<span class="tag ${r[1]}">${r[0]}</span>`; };
  function miniCard(p, extra = '') {
    const st = cardStats(p);
    return `<div class="fcard ${ovrClass(p.ovr)} ${p.inj || p.sus ? 'out' : ''}" data-act="player" data-id="${p.id}">
      <div class="fcard-top"><div class="fcard-ovr"><b>${p.ovr}</b><small>${POS_ES[p.pos]}</small><span>${flag(p.nat)}</span></div>
        <div class="fcard-av">${esc(p.name.split(' ').map(x => x[0]).slice(0, 2).join(''))}<i>#${p.num || ''}</i></div></div>
      <div class="fcard-name">${esc(p.name.split(' ').slice(-1)[0])}</div>
      <div class="fcard-stats">${st.map(([k, v]) => `<span><b>${v}</b>${k}</span>`).join('')}</div>
      <div class="fcard-foot">${roleTag(p.id)} ${status(p)}<span class="muted small">${p.age}a · ${moraleIcon(p.mor)}</span></div>
      <div class="fcard-fit"><i style="width:${p.fit}%;background:${p.fit >= 85 ? 'var(--h-green)' : p.fit >= 70 ? 'var(--h-yellow)' : 'var(--h-red)'}"></i></div>${extra}
    </div>`;
  }

  const SQ_FILTERS = [['all', 'Todos'], ['xi', 'Titulares'], ['bench', 'Suplentes'], ['res', 'Reservas'], ['avail', 'Disponibles'], ['out', 'Lesionados / sancionados'], ['tired', 'Cansados (<75%)'], ['young', 'Sub-21'], ['prospect', 'Promesas (pot. +6)'], ['contract', 'Contrato acaba pronto'], ['listed', 'Transferibles'], ['unhappy', 'Descontentos']];
  VIEWS.squad = () => {
    const t = me();
    const q = (ui.squadQ || '').toLowerCase();
    const flt = ui.squadFilter || 'all';
    const spot = id => C.squadSpot(S, id).kind;
    const test = {
      all: () => true, xi: p => spot(p.id) === 'xi', bench: p => spot(p.id) === 'bench', res: p => spot(p.id) === 'res',
      avail: p => !p.inj && !p.sus, out: p => p.inj || p.sus, tired: p => p.fit < 75, young: p => p.age <= 21, prospect: p => p.pot - p.ovr >= 6,
      contract: p => p.contract <= 1, listed: p => S.user.listed.includes(p.id), unhappy: p => p.mor < 45,
    };
    let list = t.squad.filter(p => (ui.squadGroup === 'ALL' || POS_GROUP[p.pos] === ui.squadGroup) && test[flt](p) && (!q || p.name.toLowerCase().includes(q)));
    const sorters = {
      pos: (a, b) => POS_ORDER.indexOf(a.pos) - POS_ORDER.indexOf(b.pos) || b.ovr - a.ovr,
      role: (a, b) => ['xi', 'bench', 'res'].indexOf(spot(a.id)) - ['xi', 'bench', 'res'].indexOf(spot(b.id)) || POS_ORDER.indexOf(a.pos) - POS_ORDER.indexOf(b.pos),
      ovr: (a, b) => b.ovr - a.ovr, pot: (a, b) => b.pot - a.pot, age: (a, b) => a.age - b.age, mor: (a, b) => b.mor - a.mor,
      fit: (a, b) => a.fit - b.fit, sta: (a, b) => CareerCore.staOf(b) - CareerCore.staOf(a), value: (a, b) => b.value - a.value, g: (a, b) => b.s.g - a.s.g, rt: (a, b) => (b.s.apps ? b.s.rt / b.s.apps : 0) - (a.s.apps ? a.s.rt / a.s.apps : 0),
      wage: (a, b) => b.wage - a.wage, contract: (a, b) => a.contract - b.contract,
    };
    list.sort(sorters[ui.squadSort] || sorters.pos);
    const wages = t.squad.reduce((s, p) => s + p.wage, 0);
    const avgAge = (t.squad.reduce((s, p) => s + p.age, 0) / t.squad.length).toFixed(1);
    const th = (k, label, cls = '') => `<th class="sortable ${cls} ${ui.squadSort === k ? 'sorted' : ''}" data-act="squad-sort" data-k="${k}">${label}</th>`;
    const depth = ['GK', 'DEF', 'MID', 'ATT'].map(g => {
      const ps = t.squad.filter(p => POS_GROUP[p.pos] === g).sort((a, b) => b.ovr - a.ovr);
      const ok = ps.filter(p => !p.inj && !p.sus).length;
      return `<button class="depth ${ui.squadGroup === g ? 'on' : ''}" data-act="squad-group" data-g="${ui.squadGroup === g ? 'ALL' : g}"><small>${{ GK: 'Porteros', DEF: 'Defensas', MID: 'Medios', ATT: 'Delanteros' }[g]}</small>
        <b>${ps.length}</b><span class="muted small">${ok < ps.length ? `${ps.length - ok} baja(s) · ` : ''}media ${ps.length ? Math.round(ps.reduce((s, p) => s + p.ovr, 0) / ps.length) : '–'}</span>
        <span class="depth-names">${ps.slice(0, 3).map(p => esc(p.name.split(' ').pop())).join(' · ')}</span></button>`;
    }).join('');
    const tableView = `<div class="tbl-wrap"><table class="tbl squad-tbl">
        <thead><tr><th>#</th><th>Jugador</th>${th('role', 'Rol')}${th('pos', 'Pos')}${th('age', 'Edad', 'num')}${th('ovr', 'Med', 'num')}${th('pot', 'Pot', 'num')}${th('fit', 'Físico')}${th('mor', 'Moral')}${th('rt', 'Nota', 'num')}<th class="num">PJ</th>${th('g', 'G', 'num')}<th class="num">A</th>${th('value', 'Valor', 'num')}${th('wage', 'Salario', 'num')}${th('contract', 'Contr.', 'num')}</tr></thead>
        <tbody>${list.map(p => `<tr data-act="player" data-id="${p.id}" class="${spot(p.id) === 'xi' ? 'starter' : ''}">
          <td class="num muted">${p.num}</td>
          <td class="name-cell"><span class="av-mini">${esc(p.name.split(' ').map(x => x[0]).slice(0, 2).join(''))}</span>${flag(p.nat)} <b>${esc(p.name)}</b> ${status(p)}<div class="traits">${traits(p).slice(0, 2).map(x => `<small>${x}</small>`).join('')}</div></td>
          <td>${roleTag(p.id)}</td><td>${pos(p.pos)}</td><td class="num">${p.age}</td><td class="num">${ovrBadge(p.ovr)}</td><td class="num muted">${p.pot}${p.pot - p.ovr >= 6 ? ' 📈' : ''}</td>
          <td>${bar(p.fit)}</td><td title="${C.persOf(p)}">${moraleIcon(p.mor)} <small class="muted">${Math.round(p.mor)}</small></td>
          <td class="num">${avgRating(p)}</td><td class="num">${p.s.apps}</td><td class="num">${p.s.g}</td><td class="num">${p.s.a}</td>
          <td class="num">${money(p.value)}</td><td class="num muted">${money(p.wage)}</td><td class="num ${p.contract <= 1 ? 'neg-t' : 'muted'}" title="Contrato hasta el ${C.contractEnd(S, p)}">${C.contractEnd(S, p).replace('30 jun ', 'jun ')}</td>
        </tr>`).join('') || '<tr><td colspan="16" class="muted center">Ningún jugador cumple el filtro.</td></tr>'}</tbody>
      </table></div>`;
    const cardsView = `<div class="fcard-grid">${list.map(p => miniCard(p)).join('') || '<p class="muted">Ningún jugador cumple el filtro.</p>'}</div>`;
    return `
      <div class="depth-row">${depth}</div>
      <div class="toolbar squad-bar">
        <input class="hub-input" data-sq="q" placeholder="🔎 Buscar jugador…" value="${esc(ui.squadQ || '')}">
        <select class="hub-select" data-sq="filter">${SQ_FILTERS.map(([k, l]) => `<option value="${k}" ${flt === k ? 'selected' : ''}>${l} (${t.squad.filter(test[k]).length})</option>`).join('')}</select>
        <select class="hub-select" data-sq="sort">${[['pos', 'Ordenar: posición'], ['role', 'Rol en el equipo'], ['ovr', 'Media'], ['pot', 'Potencial'], ['age', 'Edad'], ['fit', 'Físico (menos)'], ['mor', 'Moral'], ['rt', 'Nota media'], ['g', 'Goles'], ['value', 'Valor'], ['wage', 'Salario'], ['contract', 'Fin de contrato']].map(([k, l]) => `<option value="${k}" ${ui.squadSort === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <div class="seg">${[['table', '☰ Tabla'], ['cards', '🃏 Cartas'], ['room', '👥 Vestuario']].map(([k, l]) => `<button class="${(ui.squadView || 'cards') === k ? 'on' : ''}" data-act="squad-view" data-v="${k}">${l}</button>`).join('')}</div>
        <span class="muted small">${list.length}/${t.squad.length} · Media ${Math.round(C.teamStrength(t))} · Edad ${avgAge} · ${money(wages)}/sem</span>
      </div>
      ${ui.squadView === 'room' ? dressingHTML() : (ui.squadView || 'cards') === 'cards' ? cardsView : tableView}`;
  };

  // ── tácticas: alineación (once, banquillo y reservas) e instrucciones
  VIEWS.tactics = () => {
    const t = me();
    const tab = ui.tacTab || 'lineup';
    const f = C.userShape(S);
    const byId = id => t.squad.find(p => p.id === id);
    const xi = S.user.xi.map(byId);
    const side = { on: xi.map((p, i) => p ? { p, slot: f.slots[i] } : null).filter(Boolean) };
    const str = M.lineStrength(side);
    const pick = ui.tpick;
    const isPick = (kind, i, pid) => pick && pick.kind === kind && (kind === 'res' ? pick.pid === pid : pick.i === i);
    const head = `<div class="toolbar tac-bar">
        <div class="seg">${[['lineup', '👕 Alineación'], ['instr', '🧠 Instrucciones']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="tac-tab" data-v="${k}">${l}</button>`).join('')}</div>
        <div class="tac-sum"><span>⚔️ ${Math.round(str.attack)}</span><span>🎛️ ${Math.round(str.control)}</span><span>🛡️ ${Math.round(str.defense)}</span><span class="muted small">${f ? S.user.formation : ''} · ${['🛡️ Defensiva', '⚖️ Equilibrada', '⚔️ Ofensiva'][S.user.mentality + 1]} · Presión ${['baja', 'media', 'alta'][S.user.pressing + 1]}</span></div>
      </div>`;
    if (tab === 'instr') {
      const opt = (act, cur, list) => `<div class="instr-opts">${list.map(([v, icon, l, d]) => `<button class="instr ${cur === v ? 'on' : ''}" data-act="${act}" data-v="${v}"><span>${icon}</span><b>${l}</b><small>${d}</small></button>`).join('')}</div>`;
      const cap = byId(S.user.captain);
      return `${head}<div class="grid two">
        <div class="card"><h3>Mentalidad</h3>${opt('mentality', S.user.mentality, [[-1, '🛡️', 'Defensiva', 'Líneas juntas y atrás. El rival dispara menos, pero tú también.'], [0, '⚖️', 'Equilibrada', 'Ni arriesgas ni renuncias. La opción por defecto.'], [1, '⚔️', 'Ofensiva', 'Más gente en ataque: más ocasiones a favor y más espacios atrás.']])}</div>
        <div class="card"><h3>Presión</h3>${opt('pressing', S.user.pressing, [[-1, '🧱', 'Baja', 'Esperas en tu campo. Ahorra mucha energía.'], [0, '🏃', 'Media', 'Presión normal tras pérdida.'], [1, '🔥', 'Alta', 'Robas arriba y generas más ocasiones, pero cansa mucho más.']])}</div>
        <div class="card span2"><h3>🎭 Roles del once</h3><p class="muted small">Cada rol cambia lo que hace el jugador en el partido (quién remata, quién da el último pase, quién presiona…). El % es su encaje según sus atributos.</p>
          ${(() => { const D = C.Depth, f = C.userShape ? C.userShape(S) : null; const sh = f || { slots: FORMATIONS[S.user.formation].slots }; const lu = C.userLineup(S); return `<table class="tbl compact roles-tbl">${lu.xi.map((e, idx) => { const i = sh.slots.indexOf(e.slot) >= 0 ? S.user.xi.indexOf(e.p.id) : idx; const roles = D.ROLES[e.slot] || {}; return `<tr><td>${pos(e.slot)}</td><td><b>${esc(e.p.name)}</b></td><td><select class="hub-select sm" data-act-input="role" data-i="${i}">${Object.entries(roles).map(([k, r]) => `<option value="${k}" ${e.role === k ? 'selected' : ''}>${r.label} · ${D.roleFit(e.p, e.slot, k)}%</option>`).join('')}</select></td><td class="muted small">${esc(Object.values(roles).find((r, j) => Object.keys(roles)[j] === e.role)?.keys.map(k => D.ATTR_LABEL[k]).join(', ') || '')}</td></tr>`; }).join('')}</table>`; })()}</div>
        <div class="card"><h3>Ritmo</h3>${opt('tempo', S.user.tempo || 0, [[-1, '🐢', 'Pausado', 'Más posesión y menos desgaste; menos ocasiones.'], [0, '⏱️', 'Normal', 'Equilibrio.'], [1, '⚡', 'Rápido', 'Más ocasiones y verticalidad; cansa más y pierdes balón.']])}</div>
        <div class="card"><h3>Amplitud</h3>${opt('width', S.user.width || 0, [[-1, '↔️', 'Estrecha', 'Juego por dentro; menos centros.'], [0, '⬌', 'Normal', 'Mezcla de banda y centro.'], [1, '🪽', 'Amplia', 'Bandas abiertas: más centros y córners.']])}</div>
        <div class="card"><h3>Línea defensiva</h3>${opt('line', S.user.line || 0, [[-1, '⬇️', 'Baja', 'Cierras espacios a la espalda; el rival llega más pero sin contras.'], [0, '➖', 'Media', 'Equilibrada.'], [1, '⬆️', 'Alta', 'Asfixias al rival, pero te pueden pillar a la contra.']])}</div>
        <div class="card"><h3>©️ Capitanía y lanzadores</h3>
          ${(() => {
            const sel = (key, label, list, hint) => `<label class="role-sel"><span>${label}</span><select class="hub-select" data-act-input="role-${key}"><option value="">${key === 'captain' ? '—' : 'Automático'}</option>${list.map(p => `<option value="${p.id}" ${S.user[key] === p.id ? 'selected' : ''}>${esc(p.name)} · ${POS_ES[p.pos]} · ${hint(p)}</option>`).join('')}</select></label>`;
            const att = p => cardStats(p);
            const byOvr = t.squad.slice().sort((a, b) => b.ovr - a.ovr);
            const shoot = p => p.pos === 'GK' ? 0 : att(p)[1][1];
            const pass = p => p.pos === 'GK' ? 0 : att(p)[2][1];
            return sel('captain', '©️ Capitán', byOvr, p => C.persOf(p))
              + sel('vice', '🅥 Segundo capitán', byOvr.filter(p => p.id !== S.user.captain), p => C.persOf(p))
              + sel('penTaker', '🎯 Penaltis', t.squad.filter(p => p.pos !== 'GK').sort((a, b) => shoot(b) - shoot(a)), p => `tiro ${shoot(p)}`)
              + sel('fkTaker', '🌀 Faltas', t.squad.filter(p => p.pos !== 'GK').sort((a, b) => (shoot(b) + pass(b)) - (shoot(a) + pass(a))), p => `tiro ${shoot(p)} · pase ${pass(p)}`)
              + sel('cornerTaker', '🚩 Córners', t.squad.filter(p => p.pos !== 'GK').sort((a, b) => pass(b) - pass(a)), p => `pase ${pass(p)}`);
          })()}
          <p class="muted small">Si el capitán juega, el equipo rinde un poco mejor; si no juega, el segundo capitán aporta la mitad. Los lanzadores designados tiran los penaltis (si dejas que el asistente dirija), las faltas directas y los córners.${cap && !S.user.xi.includes(cap.id) ? ' <b class="neg-t">El capitán no es titular ahora mismo.</b>' : ''}</p></div>
        <div class="card"><h3>📊 Fuerza por líneas</h3><div class="str-grid">
            ${[['Ataque', str.attack], ['Medio', str.control], ['Defensa', str.defense]].map(([l, v]) => `<div><small>${l}</small><b>${Math.round(v)}</b>${bar((v - 50) * 2.5)}</div>`).join('')}</div>
          <p class="muted small">Calculada con la media de cada jugador en el puesto que ocupa (un jugador fuera de su posición rinde menos).</p></div>
      </div>`;
    }
    const prow = (p, kind, i, extra = '') => `<div class="cand ${isPick(kind, i, p.id) ? 'sel' : ''} ${p.inj || p.sus ? 'bad' : ''}" data-act="tp" data-kind="${kind}" data-i="${i}" data-id="${p.id}">
      <span class="num-mini">${p.num ?? ''}</span>${pos(p.pos)}<span class="nm">${esc(p.name)} ${status(p)}</span>${extra}<span class="fit-mini" title="Físico"><i style="width:${p.fit}%"></i></span>${moraleIcon(p.mor)}${ovrBadge(p.ovr)}<button class="info-btn" data-act="player" data-id="${p.id}" title="Ver ficha">ⓘ</button></div>`;
    let right;
    if (pick && pick.kind === 'xi' && !pick.pid || pick && pick.kind === 'xi' && ui.tSlotList) {
      const slot = f.slots[pick.i];
      const cands = t.squad.filter(p => p.id !== S.user.xi[pick.i]).sort((a, b) => M.effective(b, slot) - M.effective(a, slot));
      right = `<div class="card"><div class="card-head"><h3>Elegir ${POS_ES[slot]}</h3><button class="link" data-act="tp-clear">Cerrar ✕</button></div>
        <p class="muted small">Ordenados por rendimiento en ese puesto.</p>
        <div class="cand-list">${cands.map(p => `<div class="cand ${p.inj || p.sus ? 'bad' : ''}" data-act="tp-assign" data-id="${p.id}">${pos(p.pos)}<span class="nm">${esc(p.name)} ${status(p)}</span>${roleTag(p.id)}<span class="fit-mini"><i style="width:${p.fit}%"></i></span>${ovrBadge(Math.round(M.effective(p, slot)))}<button class="info-btn" data-act="player" data-id="${p.id}">ⓘ</button></div>`).join('')}</div></div>`;
    } else {
      const bench = S.user.bench.map(byId).filter(Boolean);
      const res = t.squad.filter(p => !S.user.xi.includes(p.id) && !S.user.bench.includes(p.id)).sort((a, b) => POS_ORDER.indexOf(a.pos) - POS_ORDER.indexOf(b.pos) || b.ovr - a.ovr);
      right = `<div class="card"><div class="card-head"><h3>🪑 Banquillo <small class="muted">${bench.length}/${C.MAX_BENCH}</small></h3><button class="link" data-act="auto-bench">✨ Automático</button></div>
          <div class="cand-list">${bench.map((p, i) => prow(p, 'bench', i)).join('')}${bench.length < C.MAX_BENCH ? `<div class="cand empty ${isPick('bench', bench.length) ? 'sel' : ''}" data-act="tp" data-kind="bench" data-i="${bench.length}">＋ Hueco libre en el banquillo</div>` : ''}</div></div>
        <div class="card"><h3>📋 Reservas <small class="muted">${res.length} · no convocados</small></h3>
          <div class="cand-list">${res.map(p => prow(p, 'res', -1)).join('') || '<p class="muted small">Todos convocados.</p>'}</div></div>`;
    }
    const pickedP = pick?.pid ? byId(pick.pid) : null;
    const presets = presetsBar();
    return `${head}${presets}
      ${pick ? `<div class="banner b-yellow tp-help">${pickedP ? `Has elegido a <b>${esc(pickedP.name)}</b>. Toca otro jugador o hueco (campo, banquillo o reservas) para intercambiarlos.` : 'Elige quién ocupa este hueco.'} <button class="link" data-act="tp-clear">Cancelar</button>${pick.kind === 'xi' && pick.pid && !ui.tSlotList ? ` · <button class="link" data-act="tp-slotlist">Ver candidatos para el puesto</button>` : ''}</div>` : '<p class="muted small tp-help">Toca un jugador y luego otro para intercambiarlos: entre el campo, el banquillo y las reservas. ⓘ abre su ficha.</p>'}
      <div class="tactics">
      <div class="card pitch-card">
        <div class="toolbar">
          <label class="form-pick">Formación <select class="hub-select" data-act-input="formation-sel">${Object.keys(FORMATIONS).map(k => `<option value="${k}" ${S.user.formation === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
          <div class="btn-row">${f.custom ? '<button class="hub-btn ghost sm" data-act="reset-shape">↺ Posiciones originales</button>' : ''}<button class="hub-btn ghost" data-act="auto-xi">✨ Once automático</button></div>
        </div>
        <p class="muted small pitch-tip">✋ Arrastra a un jugador por el campo para cambiarlo de sitio (su puesto cambia según la zona: un MC llevado a la banda pasa a extremo) o suéltalo sobre otro para intercambiarlos.</p>
        <div class="pitch" id="tac-pitch">
          <div class="pitch-lines"><i class="mid"></i><i class="circle"></i><i class="box top"></i><i class="box bot"></i></div>
          ${f.coords.map(([x, y], i) => {
            const p = xi[i];
            const slotPos = f.slots[i];
            const eff = p ? Math.round(M.effective(p, slotPos)) : 0;
            const off = p && eff < p.ovr - 3;
            return `<button class="pl-slot ${isPick('xi', i) ? 'sel' : ''} ${p && (p.inj || p.sus) ? 'bad' : ''}" style="left:${x}%;top:${y}%" data-act="tp" data-kind="xi" data-i="${i}" data-id="${p ? p.id : ''}">
              <span class="pl-dot ${ovrClass(eff)}">${p ? eff : '+'}${p ? `<span class="pl-num">${p.num ?? ''}</span>` : ''}</span>
              <span class="pl-name">${p ? esc(p.name.split(' ').slice(-1)[0]) : 'Vacío'}${p && S.user.captain === p.id ? ' ©️' : ''}</span>
              <span class="pl-pos ${off ? 'off' : ''}">${POS_ES[slotPos]}${p ? ` · ${Math.round(p.fit)}%` : ''}</span>
              ${p ? `<span class="pl-fit"><i style="width:${p.fit}%;background:${p.fit >= 85 ? 'var(--h-green)' : p.fit >= 70 ? 'var(--h-yellow)' : 'var(--h-red)'}"></i></span>` : ''}
            </button>`;
          }).join('')}
        </div>
      </div>
      <div class="tactics-side">${right}</div>
    </div>`;
  };

  const compBadge = x => {
    if (x.logo) return `<img class="comp-ico ${x.logoDark ? 'dark' : ''}" src="${x.logo}" alt="">`;
    const cup = x.cup && typeof x.cup === 'object' ? x.cup : S.cups?.[x.comp];
    return cup ? `<span class="comp-ico trophy" style="--c:${cup.color}">${cup.icon}</span>` : '';
  };
  VIEWS.calendar = () => {
    const fx = C.userCalendar(S);
    const t = me();
    return `<div class="card"><table class="tbl cal-tbl">
      <thead><tr><th>Fecha</th><th>Competición</th><th></th><th>Rival</th><th class="center">Resultado</th><th></th></tr></thead>
      <tbody>${fx.map(m => {
        if (m.bye) return `<tr><td class="muted small">${C.fmtDate(S, m.week, 5)}</td><td colspan="5" class="muted">Descanso en liga</td></tr>`;
        const home = m.h === t.id, opp = team(home ? m.a : m.h);
        if (!opp) return '';
        let res = '<span class="muted">–</span>';
        if (m.r) {
          const my = home ? m.r.hg : m.r.ag, op = home ? m.r.ag : m.r.hg;
          const pw = m.r.pens ? (home ? m.r.pens[0] > m.r.pens[1] : m.r.pens[1] > m.r.pens[0]) : null;
          const cls = my > op ? 'W' : my < op ? 'L' : pw === null ? 'D' : pw ? 'W' : 'L';
          res = `${resultChip(cls)} <b>${m.r.hg} - ${m.r.ag}</b>${m.r.pens ? ` <small class="muted">(pen. ${m.r.pens[0]}-${m.r.pens[1]})</small>` : ''}`;
        }
        const isNext = !m.r && m.week === S.week;
        const day = m.day ?? 5;
        return `<tr class="${isNext ? 'me' : ''} ${m.cup ? 'cup-row' : ''}"><td class="small"><b>${C.fmtDate(S, m.week, day)}</b><br><span class="muted">sem. ${m.week + 1}</span></td><td class="team-cell">${compBadge(m)} <small>${esc(m.compName)} · ${esc(m.label)}</small></td><td><span class="tag ${home ? 't-green' : 't-gray'}">${home ? 'Local' : 'Visita'}</span></td>
          <td class="team-cell">${crest(opp, 22)} ${esc(opp.name)}</td><td class="center">${res}</td>
          <td>${m.rep && S.reports[m.rep] ? `<button class="link" data-act="report" data-key="${m.rep}">Informe</button>` : isNext ? '<span class="tag t-yellow">Esta semana</span>' : ''}</td></tr>`;
      }).join('')}</tbody></table></div>`;
  };

  // ── competiciones (copas)
  VIEWS.cups = () => {
    const cups = Object.values(S.cups || {});
    if (!cups.length) return '<div class="card"><p class="muted">No hay copas esta temporada.</p></div>';
    const mine = cups.filter(c => c.teams.includes(S.userTeamId));
    const sel = S.cups[ui.cupSel] || mine[0] || cups[0];
    ui.cupSel = sel.key;
    const tabs = `<div class="cup-tabs">${cups.map(c => `<button class="${c === sel ? 'on' : ''} ${c.teams.includes(S.userTeamId) ? 'mine' : ''}" data-act="cup-sel" data-k="${c.key}">${compBadge({ cup: c, logo: c.logo })}<span>${esc(c.short || c.name)}</span>${c.champion ? '✓' : ''}</button>`).join('')}</div>`;
    const tn = id => { const t = team(id); return t ? `${crest(t, 18)} ${esc(t.name)}` : '<span class="muted">Por decidir</span>'; };
    let body = '';
    sel.stages.forEach(st => {
      if (st.kind === 'league') {
        const tb = C.Cups.leagueTableCup(S, st);
        const played = Math.max(0, ...tb.map(r => r.p));
        const myM = st.m.filter(m => m.h === S.userTeamId || m.a === S.userTeamId).sort((a, b) => a.d - b.d);
        body += `<h3>${esc(st.name)} <small class="muted">· jornada ${played}/${st.dates.length} · 1º-8º a octavos, 9º-24º al play-off, 25º-36º eliminados</small></h3>
          ${myM.length ? `<div class="card"><h4>Mis partidos</h4><div class="lp-mine">${myM.map(m => { const home = m.h === S.userTeamId, o = team(home ? m.a : m.h); return `<div class="lp-m"><small class="muted">J${m.d + 1} · ${C.fmtDate(S, C.Cups.weekOf(S, st.dates[m.d]), 2)}</small>${crest(o, 22)}<span>${esc(o?.name || '')}</span><small>${home ? 'L' : 'V'}</small><b>${m.r ? `${m.r.hg}-${m.r.ag}` : '–'}</b></div>`; }).join('')}</div></div>` : ''}
          <div class="card"><table class="tbl compact"><thead><tr><th>#</th><th>Equipo</th><th class="num">PJ</th><th class="num">G</th><th class="num">E</th><th class="num">P</th><th class="num">DG</th><th class="num">Pts</th></tr></thead><tbody>
          ${tb.map((r, i) => `<tr class="${r.id === S.userTeamId ? 'me' : ''} ${i < 8 ? 'z-top' : i < 24 ? 'z-po' : 'z-out'}"><td class="num">${i + 1}</td><td class="team-cell">${tn(r.id)}</td><td class="num">${r.p}</td><td class="num">${r.w}</td><td class="num">${r.d}</td><td class="num">${r.l}</td><td class="num">${r.gd > 0 ? '+' : ''}${r.gd}</td><td class="num"><b>${r.pts}</b></td></tr>`).join('')}</tbody></table></div>`;
        return;
      }
      if (st.kind === 'group') {
        body += `<h3>${esc(st.name)}</h3><div class="grid groups-grid">${st.groups.map(g => {
          const tb = C.Cups.groupTable(S, g);
          return `<div class="card"><h4>Grupo ${g.name}</h4><table class="tbl compact">${tb.map((r, i) => `<tr class="${r.id === S.userTeamId ? 'me' : ''} ${i < 2 ? 'qual' : ''}"><td class="num">${i + 1}</td><td class="team-cell">${tn(r.id)}</td><td class="num">${r.p}</td><td class="num">${r.gd > 0 ? '+' : ''}${r.gd}</td><td class="num"><b>${r.pts}</b></td></tr>`).join('')}</table></div>`;
        }).join('')}</div>`;
      } else {
        body += `<h3>${esc(st.name)}${st.legs > 1 ? ' <small class="muted">(ida y vuelta)</small>' : ''}</h3><div class="ties">${st.ties.map(t => {
          const legs = (t.m || []).filter(m => m?.r).map(m => `${m.r.hg}-${m.r.ag}${m.r.pens ? ` (p. ${m.r.pens[0]}-${m.r.pens[1]})` : ''}`).join(' · ');
          return `<div class="tie ${t.a === S.userTeamId || t.b === S.userTeamId ? 'me' : ''}"><div class="${t.winner === t.a ? 'win' : ''}">${tn(t.a)}</div><div class="${t.winner === t.b ? 'win' : ''}">${t.b == null ? '<span class="muted">Exento</span>' : tn(t.b)}</div><small class="muted">${legs || 'Pendiente'}</small></div>`;
        }).join('')}</div>`;
      }
    });
    if (!sel.stages.length) body = `<p class="muted">Se disputará al final de la temporada con los campeones continentales.</p>`;
    const champ = sel.champion ? `<div class="banner b-green">🏆 Campeón: <b>${tn(sel.champion)}</b>${sel.runnerUp ? ` · Subcampeón: ${tn(sel.runnerUp)}` : ''}</div>` : '';
    const history = (S.trophies || []).filter(t => t.key === sel.key).reverse();
    return `${tabs}<div class="card cup-head" style="--c:${sel.color}">${compBadge({ cup: sel, logo: sel.logo })}<div><h2>${esc(sel.name)}</h2><p class="muted">${sel.teams.length} equipos${sel.teams.includes(S.userTeamId) ? ' · ✅ Participas' : ''}</p></div></div>
      ${champ}${body}
      ${history.length ? `<div class="card"><h3>Palmarés</h3><table class="tbl compact">${history.map(h => `<tr><td>${h.season}/${String(h.season + 1).slice(2)}</td><td>${esc(h.teamName || '')}</td></tr>`).join('')}</table></div>` : ''}`;
  };

  // ── redes sociales
  VIEWS.social = () => {
    const posts = S.social || [];
    const mood = S.user.fans;
    const pinned = posts.find(p => p.id === S.user.pinned);
    const ordered = pinned ? [pinned, ...posts.filter(p => p !== pinned)] : posts;
    const po = C.postOptions(S);
    const fh = S.user.followerHistory || [];
    const delta = fh.length > 1 ? fh.at(-1) - fh.at(-2) : 0;
    const tab = ui.socTab || 'feed';
    const personas = S.personas || [];
    const tabs = `<div class="seg soc-tabs">${[['feed', '📱 Publicaciones'], ['community', `👥 Comunidad (${personas.length})`]].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="soc-tab" data-v="${k}">${l}</button>`).join('')}</div>`;
    const account = `<div class="card soc-account">
        <div class="follow-row"><div><h3>📱 ${esc(me().name)} <span class="verified">✔</span></h3><p class="muted small">@${esc(me().short.toLowerCase())}_oficial</p></div>
          <div class="follow-kpi"><b>${(S.user.followers || 0).toLocaleString('es')}</b><small>seguidores ${delta ? `<span class="${delta > 0 ? 'pos-t' : 'neg-t'}">${delta > 0 ? '+' : ''}${delta.toLocaleString('es')}</span>` : ''}</small></div></div>
        <p class="muted small">Afición: ${bar(mood)} <b>${mood >= 70 ? '😍 Ilusionada' : mood >= 50 ? '🙂 Tranquila' : mood >= 30 ? '😒 Molesta' : '😡 Furiosa'}</b></p>
        <p class="muted small">Publicaciones esta semana: <b>${3 - po.left}/3</b>${po.left < 3 ? ' · las extra rinden menos' : ''}</p>
        <p class="small">${ui.ai.enabled ? `<span class="tag t-green">🤖 IA · ${esc(ui.ai.model)}</span>` : `<span class="tag t-gray" title="${esc(ui.ai.reason || '')}">IA desactivada</span>`}</p>
        ${ui.ai.enabled ? `<label class="check-row small"><input type="checkbox" data-act-input="auto-news-ai" ${S.user.autoNewsAI ? 'checked' : ''}> 🤖 IA automática en noticias importantes <span class="muted">(máx. 2/semana)</span></label>
          <label class="check-row small"><input type="checkbox" data-act-input="ai-feed" ${S.user.aiFeed ? 'checked' : ''}> 🤖 La IA genera publicaciones cada semana <span class="muted">(1 llamada/semana)</span></label>
          <button class="hub-btn sm ghost" data-act="ai-feed-now" ${ui.aiBusy ? 'disabled' : ''}>${ui.aiFeedBusy ? '⏳ Generando publicaciones…' : '✨ Generar publicaciones ahora'}</button>` : ''}</div>`;
    if (tab === 'community') {
      return `${tabs}<div class="card community"><div class="card-head"><h3>👥 Comunidad</h3><div class="btn-row">
          ${ui.ai.enabled ? `<select class="hub-select sm" id="pa-count">${[3, 6, 10].map(n => `<option value="${n}" ${n === 6 ? 'selected' : ''}>${n} perfiles</option>`).join('')}</select>
          <select class="hub-select sm" id="pa-type"><option value="">Tipos variados</option>${C.PERSONA_TYPES.map(t => `<option value="${t}">${(TYPE_TAG[t] || [t])[0] || 'Neutral'}</option>`).join('')}</select>
          <button class="hub-btn sm" data-act="ai-personas-add" ${ui.aiBusy ? 'disabled' : ''}>🤖 Añadir con IA</button>` : ''}
          <button class="hub-btn sm ghost" data-act="persona-new">✍️ Crear perfil</button>
          ${ui.ai.enabled ? `<button class="hub-btn sm ghost danger" data-act="ai-personas" ${ui.aiBusy ? 'disabled' : ''} title="Borra la comunidad actual y crea una nueva">${personas.some(x => x.ai) ? '↺ Rehacer todo' : '🤖 Crear comunidad'}</button>` : ''}</div></div>
        <div class="bank-row"><span>📚 Banco de respuestas: <b>${C.aiBankSize().toLocaleString('es')}</b> comentarios guardados${ui.bankStats ? ` · ${Object.entries(ui.bankStats.byType).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${(TYPE_TAG[k] || [k])[0] || k} ${v}`).join(' · ')}` : ''}</span>
          ${ui.ai.enabled ? `<button class="hub-btn sm ghost" data-act="ai-expand" ${ui.aiBusy ? 'disabled' : ''}>${ui.aiExpand ? `⏳ ${esc(ui.aiExpand)}` : '🤖 Ampliar el banco'}</button>` : ''}</div>
        <p class="muted small">Cuentas que comentan habitualmente. Su actitud cambia con los resultados y con cómo les respondes: un aficionado puede acabar de hater, o al revés. Toca un perfil para verlo, seguirlo o mencionarlo.</p>
        <div class="persona-grid">${personas.map(pe => { const t = C.personaType(pe); const tag = TYPE_TAG[t] || ['', '']; return `<div class="persona" data-act="profile" data-pid="${pe.id}" title="${esc(pe.personality || '')} · ${esc(pe.style || '')}"><span class="post-av sm">${pe.avatar}</span><div><b>${esc(pe.name)}</b>${tag[0] ? ` <span class="tag ${tag[1]}">${tag[0]}</span>` : t === 'neutral' ? ' <span class="tag t-gray">Neutral</span>' : ''}${pe.muted ? ' <span class="tag t-red">Bloqueado</span>' : ''}<div class="att"><i style="width:${(pe.attitude + 100) / 2}%;background:${pe.attitude >= 30 ? 'var(--h-green)' : pe.attitude >= -30 ? 'var(--h-yellow)' : 'var(--h-red)'}"></i></div><small class="muted">${esc(pe.personality || '')}</small></div></div>`; }).join('')}</div></div>`;
    }
    const ideas = po.suggestions.length + (ui.aiSuggest || []).length;
    const composer = `<div class="card composer-card">
        <div class="composer"><div class="post-av">🛡️</div><textarea id="free-post" rows="2" maxlength="280" placeholder="${po.canPost ? '¿Qué quieres decirle a tu afición?' : 'Ya no quedan publicaciones esta semana'}" ${po.canPost ? '' : 'disabled'}>${esc(ui.draft || '')}</textarea></div>
        <div class="composer-bar">
          <select class="hub-select sm" id="mention-sel" ${po.canPost ? '' : 'disabled'}><option value="">@ Mencionar…</option>${personas.filter(x => !x.muted).map(pe => `<option value="${pe.id}">@${esc(pe.handle)} · ${(TYPE_TAG[C.personaType(pe)] || ['Neutral'])[0] || 'Neutral'}</option>`).join('')}</select>
          ${po.canPost ? `<button class="hub-btn sm ghost ${ui.showIdeas ? 'on' : ''}" data-act="toggle-ideas">💡 Ideas${ideas ? ` (${ideas})` : ''}</button>` : ''}
          ${po.canPost && ui.ai.enabled ? `<button class="hub-btn sm ghost" data-act="ai-suggest" ${ui.aiBusy ? 'disabled' : ''}>${ui.aiSuggesting ? '⏳ Pensando…' : '✨ Sugerir con IA'}</button>` : ''}
          <span class="grow"></span><span class="muted small">${3 - po.left}/3</span>
          <button class="hub-btn sm" data-act="free-post" ${po.canPost ? '' : 'disabled'}>Publicar</button>
        </div>
        ${po.canPost && (ui.showIdeas || (ui.aiSuggest || []).length) ? `<div class="suggest-row">${(ui.aiSuggest || []).map(x => `<button class="sug ai" data-act="use-sug" data-text="${esc(x.text)}" title="${esc(x.style)}">✨ ${esc(x.text)}</button>`).join('')}${ui.showIdeas ? po.suggestions.map(x => `<button class="sug" data-act="use-sug" data-text="${esc(x)}">${esc(x)}</button>`).join('') : ''}</div>` : ''}
      </div>`;
    const quick = `<div class="card"><h3>⚡ Publicación rápida</h3>${po.canPost ? '' : '<p class="muted small">No quedan publicaciones esta semana.</p>'}
        <div class="quick-list">${po.options.map(o => `<button class="quick ${po.canPost ? '' : 'disabled'}" data-act="club-post" data-id="${o.id}" ${po.canPost ? '' : 'disabled'} title="${esc(o.preview)}"><b>${o.label}</b>${o.risky ? '<span class="tag t-orange">arriesgado</span>' : ''}<small>${esc(o.preview)}</small></button>`).join('')}</div></div>`;
    const top = personas.slice().sort((a, b) => Math.abs(b.attitude) - Math.abs(a.attitude)).slice(0, 6);
    const comm = `<div class="card"><div class="card-head"><h3>👥 Más activos</h3><button class="link" data-act="soc-tab" data-v="community">Ver todos →</button></div>
        ${top.map(pe => { const tg = TYPE_TAG[C.personaType(pe)] || ['', '']; return `<div class="persona slim" data-act="profile" data-pid="${pe.id}"><span class="post-av sm">${pe.avatar}</span><div><b>${esc(pe.name)}</b> ${tg[0] ? `<span class="tag ${tg[1]}">${tg[0]}</span>` : ''}<div class="att"><i style="width:${(pe.attitude + 100) / 2}%;background:${pe.attitude >= 30 ? 'var(--h-green)' : pe.attitude >= -30 ? 'var(--h-yellow)' : 'var(--h-red)'}"></i></div></div></div>`; }).join('') || '<p class="muted small">Aún no hay comunidad.</p>'}</div>`;
    return `${tabs}<div class="social-grid">
      <div class="social-main">${composer}
        <div class="feed">${ordered.map(p => postHTML(p)).join('') || '<p class="muted">Aún no hay publicaciones.</p>'}</div></div>
      <aside class="social-side">${account}${quick}${comm}
        ${ui.ai.enabled ? '' : `<p class="muted small">Sin IA, los comentarios salen de plantillas y de lo que la IA generó antes. Para activarla, crea un archivo <code>.env</code> con <code>OPENAI_API_KEY=…</code> y reinicia el servidor.</p>`}</aside>
    </div>`;
  };

  const TYPE_TAG = { ultra: ['Barra', 't-green'], analyst: ['Analista', 't-gray'], nostalgic: ['Nostálgico', 't-gray'], fan: ['Aficionado', 't-green'], angry: ['Aficionado molesto', 't-orange'], hater: ['Hater', 't-red'], troll: ['Trol', 't-red'], rival: ['Hincha rival', 't-gray'], press: ['Prensa', 't-gray'], bot: ['Bot', 't-gray'], neutral: ['', ''], influencer: ['Influencer', 't-yellow'], meme: ['Memes', 't-yellow'], tipster: ['Apuestas', 't-gray'], legend: ['Leyenda', 't-green'], family: ['Familiar', 't-green'], kid: ['Peque hincha', 't-green'] };
  /** Un comentario y sus respuestas, a cualquier profundidad. Se puede responder a todos. */
  function commentHTML(p, r, depth) {
    const tag = TYPE_TAG[r.type] || ['', ''];
    const key = `${p.id}-${r.id}`;
    const nameBtn = r.personaId ? `<button class="link name-link" data-act="profile" data-pid="${r.personaId}">${esc(r.author)}</button>` : `<b>${esc(r.author)}</b>`;
    return `<div class="reply reply-${r.type} ${depth ? 'child' : ''}"><div class="post-av sm">${r.avatar}</div><div class="reply-body">
      <div class="post-top">${nameBtn} <span class="muted small">${esc(r.handle)}</span> ${tag[0] ? `<span class="tag ${tag[1]}">${tag[0]}</span>` : ''}${r.ai ? ' <span class="tag t-gray" title="Generado con IA">🤖</span>' : ''}${r.mentioned ? ' <span class="tag t-yellow">@ mencionado</span>' : ''}</div>
      <p>${esc(r.text)}</p>
      <div class="post-meta muted"><button class="link ${r.clubLiked ? 'liked' : ''}" data-act="like-c" data-post="${p.id}" data-r="${r.id}" ${r.clubLiked ? 'disabled' : ''}>${r.clubLiked ? '💛' : '🤍'} ${r.likes}</button>
        ${!r.answer ? `<button class="link" data-act="reply-menu" data-key="${key}">Responder como club</button>` : ''}
        ${depth === 0 ? `<button class="link" data-act="block" data-post="${p.id}" data-r="${r.id}">🚫 Bloquear</button>` : ''}</div>
      ${ui.replyMenu === key && !r.answer ? `<div class="reply-tones">${[['thanks', '❤️ Agradecer'], ['humor', '😂 Con humor'], ['harsh', '🔥 Con dureza']].map(([k, l]) => `<button class="hub-btn sm ghost" data-act="reply" data-post="${p.id}" data-r="${r.id}" data-tone="${k}">${l}</button>`).join('')}
        <div class="reply-own"><input type="text" maxlength="280" id="own-${key}" placeholder="…o escribe tu respuesta a @${esc(r.handle.replace('@', ''))}"><button class="hub-btn sm" data-act="reply-own" data-post="${p.id}" data-r="${r.id}" data-key="${key}">Responder</button></div></div>` : ''}
      ${r.answer ? `<div class="reply club-answer"><div class="post-av sm">🛡️</div><div class="reply-body"><div class="post-top"><b>${esc(me().name)}</b> <span class="verified">✔</span>${r.answer.viral ? ' <span class="tag t-yellow">🔥 Viral</span>' : ''}</div><p>${esc(r.answer.text)}</p>${r.answer.summary ? `<p class="ai-reaction">🤖 ${esc(r.answer.summary)}</p>` : ''}</div></div>` : ''}
      ${ui.threadPending === key ? '<p class="muted small">⏳ Respondiendo…</p>' : ''}
      ${depth < 3 ? (r.children || []).map(ch => commentHTML(p, ch, depth + 1)).join('') : ''}
    </div></div>`;
  }

  function postHTML(p) {
    const club = p.kind === 'club';
    const open = ui.thread === p.id;
    const reps = p.replies || [];
    const shown = open ? reps : reps.slice(0, 2);
    return `<article class="post post-${p.kind} ${S.user.pinned === p.id ? 'pinned' : ''}">
      <div class="post-av">${p.avatar}</div>
      <div class="post-body">
        ${S.user.pinned === p.id ? '<div class="muted small">📌 Fijado</div>' : ''}
        <div class="post-top"><b ${p.bio ? `title="${esc(p.bio)}"` : ''}>${esc(p.author)}</b>${p.verified ? ' <span class="verified">✔</span>' : ''}${p.parody ? ' <span class="tag t-gray" title="Cuenta parodia (ficticia)">Parodia</span>' : ''} <span class="muted">${esc(p.handle)} · ${(p.s ?? S.season) === S.season ? C.fmtDate(S, p.w, Math.min(6, p.d ?? 0)) : `${p.s}/${String(p.s + 1).slice(2)}`}</span></div>
        <p>${esc(p.text)}</p>
        ${p.reaction ? `<p class="ai-reaction ${p.reaction.sentiment >= 0.2 ? 'good' : p.reaction.sentiment <= -0.2 ? 'bad' : ''}">🤖 ${esc(p.reaction.summary)} · recepción ${p.reaction.sentiment >= 0 ? '+' : ''}${p.reaction.sentiment.toFixed(1)} · polémica ${Math.round(p.reaction.controversy * 100)}%</p>` : ''}
        ${ui.aiPending === p.id ? '<p class="muted small">⏳ La afición está escribiendo…</p>' : ''}
        <div class="post-meta muted">${(() => { const E = C.liveEngagement(S, p), k = n => n >= 1e6 ? (n / 1e6).toFixed(1) + ' M' : n >= 1e4 ? Math.round(n / 1e3) + ' mil' : n.toLocaleString('es'); return `<button class="link" data-act="thread" data-post="${p.id}">💬 ${k(E.comments)}</button>${club ? `<span>🔁 ${k(E.rts)}</span><span>❤️ ${k(E.likes)}</span>` : `<button class="link ${p.clubRT ? 'liked' : ''}" data-act="soc-rt" data-post="${p.id}" title="Retuitear desde la cuenta del club">🔁 ${k(E.rts)}</button><button class="link ${p.clubLiked ? 'liked' : ''}" data-act="soc-like" data-post="${p.id}" title="Like desde la cuenta del club">${p.clubLiked ? '💛' : '❤️'} ${k(E.likes)}</button>`}<span title="Citas">🗨️ ${k(E.quotes)}</span><span title="Visualizaciones">👁 ${k(E.views)}</span>${E.age < 2 && E.likes > 8000 ? '<span class="tag t-green">🔥 tendencia</span>' : ''}`; })()}${club ? `<button class="link" data-act="pin" data-post="${p.id}">${S.user.pinned === p.id ? 'Desfijar' : '📌 Fijar'}</button>` : ''}${ui.ai.enabled && !p.ai && ui.aiPending !== p.id ? `<button class="link" data-act="ai-comments" data-post="${p.id}">🤖 Comentarios con IA</button>` : ''}</div>
        ${shown.length ? `<div class="replies">${shown.map(r => commentHTML(p, r, 0)).join('')}${reps.length > 2 ? `<button class="link" data-act="thread" data-post="${p.id}">${open ? 'Ocultar comentarios' : `Ver los ${reps.length} comentarios`}</button>` : ''}</div>` : ''}
      </div></article>`;
  }

  // ── mundo: resultados de todas las ligas y noticias
  function resultsHTML() {
    const lid = ui.worldLeague && S.leagues[ui.worldLeague] ? ui.worldLeague : S.userLeagueId;
    const lg = S.leagues[lid];
    const table = C.computeTable(S, lid);
    const last = lg.round > 0 ? lg.fixtures[Math.min(lg.round, lg.fixtures.length) - 1] : null;
    const next = lg.round < lg.fixtures.length ? lg.fixtures[lg.round] : null;
    const nextPlayed = next && next.some(m => m.r);
    const rowM = m => `<div class="res-row ${m.h === S.userTeamId || m.a === S.userTeamId ? 'me' : ''}" ${m.rep && S.reports[m.rep] ? `data-act="report" data-key="${m.rep}"` : ''}>
        <span class="rt">${esc(team(m.h).name)} ${crest(team(m.h), 22)}</span><b class="sc">${m.r ? `${m.r.hg} - ${m.r.ag}` : 'vs'}</b><span>${crest(team(m.a), 22)} ${esc(team(m.a).name)}</span></div>`;
    const scorers = lg.teamIds.flatMap(id => team(id).squad.map(p => ({ p, id }))).filter(x => x.p.s.g).sort((a, b) => b.p.s.g - a.p.s.g || b.p.s.a - a.p.s.a).slice(0, 8);
    const show = table.slice(0, 8); const myRow = table.find(r => r.id === S.userTeamId);
    if (myRow && !show.includes(myRow)) show.push(myRow);
    return `${leagueTabs('world-league', lid)}
      <div class="grid two">
        <div>
          ${nextPlayed ? `<div class="card"><h3>Jornada ${lg.round + 1} · en juego</h3>${next.map(rowM).join('')}</div>` : ''}
          ${last ? `<div class="card"><h3>Resultados · Jornada ${lg.round}</h3>${last.map(rowM).join('')}</div>` : '<div class="card"><p class="muted">Aún no se ha jugado ninguna jornada.</p></div>'}
          ${next && !nextPlayed ? `<div class="card"><h3>Próxima jornada · ${lg.round + 1}</h3>${next.map(rowM).join('')}</div>` : ''}
        </div>
        <div>
          <div class="card"><div class="card-head"><h3>Clasificación</h3><button class="link" data-act="goto-table" data-l="${lid}">Completa →</button></div>
            <table class="tbl compact">${show.map(r => `<tr class="${r.id === S.userTeamId ? 'me' : ''}"><td class="num">${table.indexOf(r) + 1}</td><td class="team-cell">${crest(team(r.id), 20)} ${esc(team(r.id).name)}</td><td class="num">${r.p}</td><td class="num">${r.gf - r.ga > 0 ? '+' : ''}${r.gf - r.ga}</td><td class="num"><b>${r.pts}</b></td><td>${r.form.slice(-5).map(resultChip).join('')}</td></tr>`).join('')}</table></div>
          <div class="card"><h3>👟 Goleadores</h3><table class="tbl compact">${scorers.map((x, i) => `<tr data-act="player" data-id="${x.p.id}"><td class="num">${i + 1}</td><td>${esc(x.p.name)}</td><td class="team-cell">${crest(team(x.id), 18)} <small class="muted">${esc(team(x.id).name)}</small></td><td class="num"><b>${x.p.s.g}</b></td></tr>`).join('') || '<tr><td class="muted">Aún sin goles.</td></tr>'}</table></div>
        </div>
      </div>`;
  }

  VIEWS.world = () => {
    const ptab = ui.paperTab || 'front';
    const ptabs = `<div class="seg paper-tabs">${[['front', '📰 Portada'], ['results', '🌍 Resultados y tablas']].map(([k, l]) => `<button class="${ptab === k ? 'on' : ''}" data-act="paper-tab" data-v="${k}">${l}</button>`).join('')}</div>`;
    if (ptab === 'results') return ptabs + resultsHTML();
    return ptabs + paperHTML();
  };
  function paperHTML() {
    const issues = S.press || [];
    if (!issues.length) return '<div class="card"><p class="muted">El diario sale cada lunes. Avanza la primera semana para leer la primera edición.</p></div>';
    const idx = ui.issue != null && issues[ui.issue] ? ui.issue : issues.length - 1;
    const is = issues[idx];
    const mine = is.items.filter(i => !i.league || i.league === S.userLeagueId);
    const intl = is.items.filter(i => i.league && i.league !== S.userLeagueId);
    const top = is.ai ? null : mine[0] || is.items[0];
    const ICON = { mine: '⚽', upset: '😱', rout: '💥', leader: '🔝', potw: '⭐', sacked: '🪑', scorers: '👟', transfer: '✍️', cup: '🏆', awards: '🏅' };
    const head = (i, big) => `<article class="news ${big ? 'big' : ''}">${i.teamId && team(i.teamId) ? crest(team(i.teamId), big ? 72 : 32) : `<span class="news-ico">${ICON[i.type] || '📰'}</span>`}
      <div><span class="news-kicker">${ICON[i.type] || '📰'} ${{ mine: 'Tu club', upset: 'Sorpresa', rout: 'Goleada', leader: 'Clasificación', potw: 'Jugador de la jornada', sacked: 'Banquillos', scorers: 'Goleadores', transfer: 'Mercado', cup: 'Copas', awards: 'Premios' }[i.type] || 'Actualidad'}${i.league && S.leagues[i.league] ? ` · ${esc(S.leagues[i.league].name)}` : ''}</span>
      <h3>${esc(i.title)}</h3><p>${esc(i.body)}</p>${i.report && S.reports[i.report] ? `<button class="link" data-act="report" data-key="${i.report}">Ver crónica del partido →</button>` : ''}</div></article>`;
    const towPos = { GK: [50, 88], DEF: [[15, 66], [38, 70], [62, 70], [85, 66]], MID: [[25, 44], [50, 48], [75, 44]], ATT: [[20, 20], [50, 14], [80, 20]] };
    const cnt = { DEF: 0, MID: 0, ATT: 0 };
    const tow = is.tow.map(x => { const g = CareerCore.POS_GROUP[x.pos]; const c = g === 'GK' ? towPos.GK : towPos[g][cnt[g]++] || [50, 50]; return `<div class="tow-p" style="left:${c[0]}%;top:${c[1]}%">${team(x.teamId) ? crest(team(x.teamId), 22) : ''}<b>${esc(x.name.split(' ').pop())}</b><small>${x.rt}</small></div>`; }).join('');
    return `<div class="paper">
      <div class="paper-mast"><div><h1>DIARIO GOL</h1><span class="muted small">Edición del ${is.s === S.season ? C.fmtDate(S, is.w, 0, true) : `${is.s}/${String(is.s + 1).slice(2)} · semana ${is.w + 1}`} · temporada ${is.s}/${String(is.s + 1).slice(2)}</span></div>
        <div class="seg">${issues.map((x, k) => `<button class="${k === idx ? 'on' : ''}" data-act="issue" data-k="${k}">${x.s === S.season ? C.fmtDate(S, x.w, 0).replace(/^\S+ /, '') : `S${x.w + 1}`}</button>`).join('')}</div></div>
      ${is.ai ? `<div class="card ai-front"><span class="news-kicker">🤖 Portada de la redacción</span><h2>${esc(is.ai.headline)}</h2><p class="lead">${esc(is.ai.subheadline)}</p>
        <div class="cols">${is.ai.columns.map(c => `<div><h4>${esc(c.title)}</h4><p>${esc(c.body)}</p></div>`).join('')}</div></div>`
        : ui.ai.enabled ? `<div class="banner b-gray">🤖 <button class="link" data-act="ai-front" data-k="${idx}" ${ui.aiBusy ? 'disabled' : ''}>${ui.aiFront ? '⏳ La redacción está escribiendo la portada…' : 'Que la redacción escriba la portada con IA'}</button></div>` : ''}
      ${top ? head(top, true) : ''}
      <div class="grid two">
        <div class="news-list">${mine.filter(i => i !== top).map(i => head(i, false)).join('') || '<p class="muted">Sin más noticias de tu liga.</p>'}</div>
        <div>
          ${is.tow.length ? `<div class="card"><h3>🧩 Equipo ideal de la semana</h3><div class="tow-pitch">${tow}</div></div>` : ''}
          ${is.awards.length ? `<div class="card"><h3>🏅 Premios del mes</h3>${is.awards.map(a => `<div class="award">${team(a.teamId) ? crest(team(a.teamId), 36) : ''}<div><small class="muted">${esc(a.kind)}</small><b>${esc(a.name)}</b><small>${esc(team(a.teamId)?.name || '')} · ${esc(a.detail)}</small></div></div>`).join('')}</div>` : ''}
          <div class="card"><h3>🌍 Internacional</h3>${intl.length ? intl.map(i => head(i, false)).join('') : '<p class="muted small">Sin noticias de otras ligas esta semana.</p>'}</div>
        </div>
      </div></div>`;
  };

  VIEWS.market = () => {
    const win = C.transferWindow(S);
    const tabs = `<div class="seg tabs">${[['search', '🔎 Buscar jugadores'], ['free', '🆓 Agentes libres'], ['offers', `📩 Ofertas recibidas${S.user.offers.length ? ` (${S.user.offers.length})` : ''}`], ['negs', `🤝 Negociaciones${openNegs().length ? ` (${openNegs().length})` : ''}`], ['shortlist', `⭐ Seguidos${(S.user.shortlist || []).length ? ` (${S.user.shortlist.length})` : ''}`], ['listed', '💲 Mis transferibles'], ['loans', `🔁 Cesiones${(() => { const L = C.loansInfo(S); const n = L.in.length + L.out.length; return n ? ` (${n})` : ''; })()}`], ['history', '📜 Traspasos']].map(([k, l]) => `<button class="${ui.marketTab === k ? 'on' : ''}" data-act="market-tab" data-k="${k}">${l}</button>`).join('')}</div>`;
    const banner = `<div class="banner ${win.open ? 'b-green' : 'b-gray'}">${win.open ? `🟢 <b>${win.name}</b> abierto · cierra en ${win.closesIn} jornada(s)` : `🔴 Mercado cerrado${win.opensIn ? ` · abre en ${win.opensIn} jornada(s)` : ''}. Solo puedes fichar agentes libres.`} · Presupuesto: <b>${money(S.user.budget)}</b></div>`;
    let body = '';
    if (ui.marketTab === 'search' || ui.marketTab === 'free') {
      const f = ui.market;
      const res = C.searchMarket(S, { ...f, freeOnly: ui.marketTab === 'free', limit: 120 });
      body = `
        ${ui.marketTab === 'search' ? `<div class="filters">
          <input type="search" placeholder="Nombre o club…" data-mf="q" value="${esc(f.q || '')}">
          <select data-mf="pos"><option value="ALL">Todas las posiciones</option>${['DEF', 'MID', 'ATT'].map(g => `<option value="${g}" ${f.pos === g ? 'selected' : ''}>${{ DEF: 'Defensas', MID: 'Medios', ATT: 'Atacantes' }[g]}</option>`).join('')}${POS_ORDER.map(p => `<option value="${p}" ${f.pos === p ? 'selected' : ''}>${POS_ES[p]}</option>`).join('')}</select>
          <select data-mf="league"><option value="ALL">Todas las ligas</option>${Object.values(S.leagues).map(l => `<option value="${l.id}" ${f.league === l.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>
          <select data-mf="maxPrice"><option value="">Sin límite de precio</option>${[1e6, 5e6, 10e6, 20e6, 40e6, 80e6].map(v => `<option value="${v}" ${+f.maxPrice === v ? 'selected' : ''}>Hasta ${money(v)}</option>`).join('')}<option value="${Math.max(0, S.user.budget)}" ${+f.maxPrice === S.user.budget ? 'selected' : ''}>Mi presupuesto</option></select>
          <select data-mf="minOvr"><option value="">Media mín.</option>${[65, 70, 75, 80, 85].map(v => `<option value="${v}" ${+f.minOvr === v ? 'selected' : ''}>${v}+</option>`).join('')}</select>
          <select data-mf="maxAge"><option value="">Edad máx.</option>${[21, 23, 25, 28, 31].map(v => `<option value="${v}" ${+f.maxAge === v ? 'selected' : ''}>≤ ${v}</option>`).join('')}</select>
          <select data-mf="sort">${[['ovr', 'Ordenar: Media'], ['pot', 'Potencial'], ['price', 'Precio ↑'], ['age', 'Edad ↑'], ['value', 'Calidad/precio']].map(([v, l]) => `<option value="${v}" ${f.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        </div>` : ''}
        <div class="tbl-wrap"><table class="tbl market-tbl">
          <thead><tr><th></th><th>Jugador</th><th>Pos</th><th class="num">Edad</th><th class="num">Med</th><th class="num">Pot</th><th>Club</th><th>Contrato</th><th>Encaje</th><th class="num" title="Probabilidad de que quiera venir">Interés</th><th class="num">Valor</th><th class="num">Precio</th><th></th></tr></thead>
          <tbody>${(() => { ui._sit = C.clubSituation(S); return ''; })()}${res.map(x => { const fit = C.signFit(S, x.p, x.team, ui._sit); const star = (S.user.shortlist || []).includes(x.p.id); return `<tr>
            <td><button class="link star ${star ? 'on' : ''}" data-act="shortlist" data-id="${x.p.id}" title="${star ? 'Quitar de seguidos' : 'Seguir'}">${star ? '⭐' : '☆'}</button></td>
            <td class="name-cell" data-act="player" data-id="${x.p.id}">${flag(x.p.nat)} <b>${esc(x.p.name)}</b>${fit.bargain ? ' <span class="tag t-green" title="Contrato acabando o precio por debajo de su valor">chollo</span>' : ''}${x.p.loan ? ' <span class="tag t-gray">cedido</span>' : ''}</td><td>${pos(x.p.pos)}</td><td class="num">${x.p.age}</td>
            <td class="num">${ovrBadge(x.p.ovr)}</td><td class="num muted">${x.p.pot}</td>
            <td class="team-cell">${x.team ? `${crest(x.team, 18)} ${esc(x.team.name)}` : '<span class="tag t-green">Libre</span>'}</td>
            <td class="small ${x.p.contract <= 1 ? 'neg-t' : 'muted'}">${x.team ? C.contractEnd(S, x.p).replace('30 jun ', 'jun ') : '—'}</td>
            <td><span class="tag ${fit.role === 'titular' ? 't-green' : fit.role === 'rotación' ? 't-yellow' : 't-gray'}">${fit.role}</span></td>
            <td class="num"><b class="${fit.interest >= 65 ? 'pos-t' : fit.interest < 35 ? 'neg-t' : ''}">${fit.interest}%</b></td>
            <td class="num muted">${money(x.p.value)}</td><td class="num"><b>${x.team ? money(x.price) : '—'}</b></td>
            <td><button class="hub-btn sm" data-act="neg" data-id="${x.p.id}">${S.negs[x.p.id] && ['club', 'player'].includes(S.negs[x.p.id].stage) ? 'Continuar' : 'Negociar'}</button></td></tr>`; }).join('') || '<tr><td colspan="9" class="muted center">Sin resultados con esos filtros.</td></tr>'}</tbody>
        </table></div>`;
    } else if (ui.marketTab === 'offers') {
      body = S.user.offers.length ? `<div class="card">${S.user.offers.map(o => {
        const p = me().squad.find(x => x.id === o.pid), b = team(o.teamId);
        return p ? `<div class="offer-row">${crest(b, 36)}<div><b>${esc(b.name)}</b> ofrece <b>${money(o.fee)}</b> por <a data-act="player" data-id="${p.id}">${esc(p.name)}</a><br><small class="muted">Valor ${money(p.value)} · caduca en ${o.expires - S.week} semana(s)</small></div>
          <button class="hub-btn sm" data-act="offer-resp" data-id="${o.id}" data-accept="1">Aceptar</button><button class="hub-btn sm ghost" data-act="offer-counter" data-id="${o.id}">Pedir más</button><button class="hub-btn sm ghost" data-act="offer-resp" data-id="${o.id}" data-accept="0">Rechazar</button></div>` : '';
      }).join('')}</div>` : '<div class="card"><p class="muted">No hay ofertas. Pon jugadores como transferibles para atraer compradores.</p></div>';
    } else if (ui.marketTab === 'negs') {
      const negs = Object.values(S.negs);
      body = `<div class="card">${negs.length ? negs.map(n => {
        const f = C.findPlayer(S, n.pid); if (!f) return '';
        const st = { club: '🏢 Negociando con el club', player: '✍️ Negociando contrato', done: '✅ Cerrada', broken: `❌ Rota${n.until > S.week ? ` (${n.until - S.week} sem.)` : ''}` }[n.stage];
        return `<div class="offer-row">${f.team ? crest(f.team, 32) : ''}<div><b>${esc(f.p.name)}</b> ${pos(f.p.pos)} ${ovrBadge(f.p.ovr)}<br><small class="muted">${n.kind === 'renew' ? 'Renovación · ' : ''}${st}</small></div>
          ${n.stage === 'club' || n.stage === 'player' ? `<button class="hub-btn sm" data-act="neg" data-id="${n.pid}">Continuar</button>` : ''}</div>`;
      }).join('') : '<p class="muted">No hay negociaciones abiertas.</p>'}</div>`;
    } else if (ui.marketTab === 'shortlist') {
      const sl = (S.user.shortlist || []).map(id => C.findPlayer(S, id)).filter(Boolean);
      const sit = C.clubSituation(S);
      body = `<div class="card">${sl.length ? `<table class="tbl"><thead><tr><th>Jugador</th><th>Pos</th><th class="num">Edad</th><th class="num">Med</th><th class="num">Pot</th><th>Club</th><th>Contrato</th><th>Encaje</th><th class="num">Interés</th><th class="num">Precio</th><th class="num">Pide</th><th></th></tr></thead><tbody>
        ${sl.map(({ p, team: tm }) => { const fit = C.signFit(S, p, tm, sit); const mine = tm?.id === S.userTeamId; return `<tr><td class="name-cell" data-act="player" data-id="${p.id}">${flag(p.nat)} <b>${esc(p.name)}</b></td><td>${pos(p.pos)}</td><td class="num">${p.age}</td><td class="num">${ovrBadge(p.ovr)}</td><td class="num muted">${p.pot}</td>
          <td class="team-cell">${tm ? `${crest(tm, 18)} ${esc(tm.name)}` : '<span class="tag t-green">Libre</span>'}</td><td class="small ${p.contract <= 1 ? 'neg-t' : 'muted'}">${tm ? C.contractEnd(S, p) : '—'}</td>
          <td><span class="tag">${mine ? 'ya es tuyo' : fit.role}</span></td><td class="num">${mine ? '—' : fit.interest + '%'}</td><td class="num">${tm && !mine ? money(C.askingPrice(S, p, tm)) : '—'}</td><td class="num muted">${money(C.wageDemand(S, p))}/sem</td>
          <td>${mine ? '' : `<button class="hub-btn sm" data-act="neg" data-id="${p.id}">Negociar</button>`} <button class="link" data-act="shortlist" data-id="${p.id}">Quitar</button></td></tr>`; }).join('')}</tbody></table>` : '<p class="muted">Marca jugadores con ☆ en la búsqueda (o desde los informes de ojeadores) para seguirlos aquí: verás su precio, contrato e interés por venir.</p>'}</div>`;
    } else if (ui.marketTab === 'loans') {
      const L = C.loansInfo(S);
      body = `<div class="grid two">
        <div class="card"><h3>📥 Cedidos en mi club</h3>${L.in.length ? `<table class="tbl compact"><thead><tr><th>Jugador</th><th>Dueño</th><th class="num">Pago</th><th class="num">PJ/G</th><th></th></tr></thead><tbody>${L.in.map(({ p, owner }) => `<tr><td><b data-act="player" data-id="${p.id}">${esc(p.name)}</b> ${ovrBadge(p.ovr)}</td><td class="team-cell">${owner ? crest(owner, 18) : ''} ${esc(p.loan.fromName)}</td><td class="num">${p.loan.pct}% · ${money(p.wage)}/sem</td><td class="num">${p.s.apps}/${p.s.g}</td><td>${p.loan.option ? `<button class="hub-btn sm" data-act="loan-option" data-id="${p.id}">Comprar ${money(p.loan.option)}</button>` : '<span class="muted small">Sin opción</span>'}</td></tr>`).join('')}</tbody></table>` : '<p class="muted small">Nadie cedido. Abre la ficha de un jugador de otro club y pulsa <b>🔁 Pedir cedido</b>: los clubes ceden suplentes y jóvenes, y tú decides qué parte del sueldo pagas.</p>'}</div>
        <div class="card"><h3>📤 Mis jugadores cedidos</h3>${L.out.length ? `<table class="tbl compact"><thead><tr><th>Jugador</th><th>Club</th><th class="num">Pagamos</th><th class="num">PJ</th><th class="num">G</th><th class="num">Nota</th></tr></thead><tbody>${L.out.map(({ p, team: t, apps, g, rt }) => `<tr><td><b data-act="player" data-id="${p.id}">${esc(p.name)}</b> ${ovrBadge(p.ovr)}</td><td class="team-cell">${crest(t, 18)} ${esc(t.name)}</td><td class="num">${money(Math.round(p.loan.wage * (100 - p.loan.pct) / 100))}/sem</td><td class="num">${apps}</td><td class="num">${g}</td><td class="num">${rt ? rt.toFixed(2) : '–'}</td></tr>`).join('')}</tbody></table>` : '<p class="muted small">No tienes jugadores cedidos. Desde la ficha de un jugador tuyo pulsa <b>🔁 Ceder</b> para que gane minutos y te ahorres parte del sueldo.</p>'}</div></div>
        <p class="muted small">Las cesiones terminan al final de la temporada: los cedidos vuelven solos a su club.</p>`;
    } else if (ui.marketTab === 'listed') {
      const listed = me().squad.filter(p => S.user.listed.includes(p.id));
      body = `<div class="card">${listed.length ? listed.map(p => `<div class="offer-row"><span>${pos(p.pos)}</span><div><b data-act="player" data-id="${p.id}">${esc(p.name)}</b><br><small class="muted">Valor ${money(p.value)}</small></div><button class="hub-btn sm ghost" data-act="list" data-id="${p.id}">Quitar</button></div>`).join('') : '<p class="muted">No tienes jugadores en la lista de transferibles. Ábrelos desde la plantilla.</p>'}</div>`;
    } else {
      const tr = S.transfers.slice().reverse().slice(0, 80);
      body = `<div class="card"><table class="tbl"><thead><tr><th>Temp.</th><th>Jugador</th><th>De</th><th>A</th><th class="num">Precio</th></tr></thead><tbody>
        ${tr.map(x => `<tr class="${x.to === me().name || x.from === me().name ? 'me' : ''}"><td>${x.s}</td><td>${esc(x.name)}</td><td>${esc(x.from)}</td><td>${esc(x.to)}</td><td class="num">${x.loan ? `<span class="tag t-gray">Cesión</span>${x.fee ? ` ${money(x.fee)}` : ''}` : x.fee ? money(x.fee) : 'Libre'}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Sin traspasos todavía.</td></tr>'}</tbody></table></div>`;
    }
    return banner + tabs + body;
  };

  // ── clasificación: general / local / visitante, zonas reales y evolución
  function splitTable(lid, mode, uptoRound) {
    const lg = S.leagues[lid];
    const rows = {}; for (const id of lg.teamIds) rows[id] = { id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] };
    const last = uptoRound ?? lg.round;
    for (let r = 0; r < Math.min(last, lg.fixtures.length); r++) for (const m of lg.fixtures[r]) {
      if (!m.r) continue;
      const sides = [[m.h, m.r.hg, m.r.ag, 'home'], [m.a, m.r.ag, m.r.hg, 'away']];
      for (const [id, gf, ga, where] of sides) {
        if (mode !== 'all' && mode !== where) continue;
        const o = rows[id]; if (!o) continue;
        o.p++; o.gf += gf; o.ga += ga;
        const res = gf > ga ? 'W' : gf < ga ? 'L' : 'D';
        o[{ W: 'w', D: 'd', L: 'l' }[res]]++; o.pts += res === 'W' ? 3 : res === 'D' ? 1 : 0; o.form.push(res);
      }
    }
    return Object.values(rows).map(o => ({ ...o, gd: o.gf - o.ga, form: o.form.slice(-5) })).sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf);
  }
  function zonesFor(lg, n) {
    const out = [];
    const CONT = window.CareerCups?.CONT || {};
    if (lg.tier === 1) for (const [k, def] of Object.entries(CONT)) { const q = def.quotas?.[lg.country]; if (q) out.push({ from: q[0], to: q[1], cls: def.tier === 1 ? 'z-top' : 'z-eu', label: def.name }); }
    if (!out.length) out.push({ from: 1, to: 1, cls: 'z-top', label: 'Campeón' });
    if (lg.tier === 1 && n >= 10) out.push({ from: n - 1, to: n, cls: 'z-rel', label: 'Descenso' });
    return out;
  }
  VIEWS.table = () => {
    const lid = ui.tableLeague in S.leagues ? ui.tableLeague : S.userLeagueId;
    const lg = S.leagues[lid];
    const mode = ui.tableMode || 'all';
    const table = mode === 'all' ? C.computeTable(S, lid) : splitTable(lid, mode);
    const n = table.length;
    const zones = zonesFor(lg, n);
    const zone = i => (zones.find(z => i + 1 >= z.from && i + 1 <= z.to) || {}).cls || '';
    // evolución de la posición del equipo seguido (por jornada)
    const follow = lg.teamIds.includes(S.userTeamId) ? S.userTeamId : table[0]?.id;
    const evo = [];
    for (let r = 1; r <= Math.min(lg.round, lg.fixtures.length); r++) evo.push(splitTable(lid, 'all', r).findIndex(x => x.id === follow) + 1);
    const chart = evo.length > 1 ? `<svg viewBox="0 0 ${Math.max(1, evo.length - 1) * 20} ${n * 10}" preserveAspectRatio="none" class="evo">
        ${zones.map(z => `<rect x="0" y="${(z.from - 1) * 10}" width="${(evo.length - 1) * 20}" height="${(z.to - z.from + 1) * 10}" class="${z.cls}"/>`).join('')}
        <polyline fill="none" stroke="var(--h-accent)" stroke-width="2.5" vector-effect="non-scaling-stroke" points="${evo.map((v, i) => `${i * 20},${(v - 0.5) * 10}`).join(' ')}"/></svg>
        <div class="evo-axis muted small"><span>J1</span><span>Mejor: ${Math.min(...evo)}º · Peor: ${Math.max(...evo)}º · Ahora: ${evo.at(-1)}º</span><span>J${evo.length}</span></div>` : '<p class="muted small">Se verá cuando se jueguen dos jornadas.</p>';
    return `${leagueTabs('table-league', lid)}
      <div class="toolbar"><div class="seg">${[['all', 'General'], ['home', '🏠 Local'], ['away', '✈️ Visitante']].map(([k, l]) => `<button class="${mode === k ? 'on' : ''}" data-act="table-mode" data-v="${k}">${l}</button>`).join('')}</div></div>
      <div class="grid table-grid">
      <div class="card"><div class="card-head"><h3>${lg.logo ? `<img src="${lg.logo}" class="lg-logo ${lg.logoDark ? 'dark' : ''}" alt="">` : ''} ${esc(lg.name)}</h3><span class="muted">Jornada ${Math.min(lg.round, lg.fixtures.length)}/${lg.fixtures.length}</span></div>
      <div class="tbl-wrap"><table class="tbl league-tbl">
        <thead><tr><th>#</th><th>Equipo</th><th class="num">PJ</th><th class="num">G</th><th class="num">E</th><th class="num">P</th><th class="num">GF</th><th class="num">GC</th><th class="num">DG</th><th class="num">Pts</th><th class="num">Pts/PJ</th><th>Forma</th></tr></thead>
        <tbody>${table.map((r, i) => `<tr class="${r.id === S.userTeamId ? 'me' : ''} ${zone(i)}">
          <td class="num"><span class="zone-pos">${i + 1}</span></td><td class="team-cell">${crest(team(r.id), 22)} ${esc(team(r.id).name)}</td>
          <td class="num">${r.p}</td><td class="num">${r.w}</td><td class="num">${r.d}</td><td class="num">${r.l}</td><td class="num">${r.gf}</td><td class="num">${r.ga}</td>
          <td class="num">${r.gd > 0 ? '+' : ''}${r.gd}</td><td class="num"><b>${r.pts}</b></td><td class="num muted">${r.p ? (r.pts / r.p).toFixed(2) : '–'}</td><td>${r.form.slice(-5).map(resultChip).join('')}</td></tr>`).join('')}</tbody>
      </table></div>
      <div class="legend">${zones.map(z => `<span class="z ${z.cls}">${z.from === z.to ? z.from + 'º' : `${z.from}º-${z.to}º`} ${esc(z.label)}</span>`).join('')}</div></div>
      <div class="card"><h3>📈 Evolución · ${esc(team(follow).name)}</h3>${chart}
        <h3 style="margin-top:16px">Récords de la liga</h3>
        ${(() => { const by = (f, rev) => table.slice().sort((a, b) => rev ? a[f] - b[f] : b[f] - a[f])[0]; const a = by('gf'), d = by('ga', true), w = by('w'); return a && a.p ? `<p class="small">⚽ Más goleador: <b>${esc(team(a.id).name)}</b> (${a.gf})</p><p class="small">🧱 Menos goleado: <b>${esc(team(d.id).name)}</b> (${d.ga})</p><p class="small">🏆 Más victorias: <b>${esc(team(w.id).name)}</b> (${w.w})</p>` : '<p class="muted small">Aún sin partidos.</p>'; })()}
      </div></div>`;
  };

  // ── estadísticas: liga / mi plantilla / histórico
  // ── premios: semana, mes y temporada
  /** Alineaciones guardadas: Equipo A, B, C, D. */
  function presetsBar(compact) {
    const pr = S.user.presets || [];
    return `<div class="card presets ${compact ? 'compact' : ''}"><div class="card-head"><h3>🗂️ Alineaciones guardadas</h3>${compact ? '' : '<small class="muted">Guarda variantes (titulares, rotaciones, copa…) y cárgalas antes de cada partido.</small>'}</div>
      <div class="preset-row">${Array.from({ length: C.MAX_PRESETS }, (_, i) => { const x = pr[i]; return `<div class="preset ${S.user.activePreset === i && x ? 'on' : ''}">
        ${x ? `<b>${esc(x.name)}</b><small class="muted">${esc(x.formation)} · ${x.mentality > 0 ? 'ofensiva' : x.mentality < 0 ? 'defensiva' : 'equilibrada'}</small>
          <div class="btn-row"><button class="hub-btn sm" data-act="preset-load" data-i="${i}">Cargar</button>${compact ? '' : `<button class="hub-btn sm ghost" data-act="preset-save" data-i="${i}" title="Sobrescribir con la alineación actual">💾</button><button class="hub-btn sm ghost" data-act="preset-del" data-i="${i}">✕</button>`}</div>`
          : compact ? `<span class="muted small">Vacía</span>` : `<span class="muted small">Vacía</span><button class="hub-btn sm ghost" data-act="preset-save" data-i="${i}">💾 Guardar actual</button>`}</div>`; }).join('')}</div></div>`;
  }
  // ── chat con los jugadores (estilo WhatsApp)
  const CHAT_OPTS = {
    minutes: ['Tendrás tu oportunidad pronto, sigue así 💪', 'Tienes que ganártelo en los entrenamientos', 'Si no estás contento, podemos buscarte una cesión'],
    contract: ['Quiero que sigas, hablemos de renovar ✍️', 'Lo veremos a final de temporada', 'De momento no entra en los planes'],
    thanks: ['¡Partidazo! Sigue así 🔥', 'Bien, pero aún puedes dar más', '👍'],
    injury: ['Tranquilo, tómate el tiempo que haga falta 🙏', 'Te necesitamos cuanto antes', 'Ánimo, crack 💪'],
    welcome: ['¡Bienvenido! Aquí vas a ser importante', 'Bienvenido. Trabaja y jugarás', '👋'],
    mood: ['Gracias por avisar, hablaré con el grupo', 'Que se concentren en jugar', 'Organiza una cena del equipo, yo invito 🍽️'],
    bench: ['Fue una decisión táctica, cuento contigo', 'Los que están mejor juegan', 'El próximo partido empiezas tú'],
  };
  VIEWS.chats = () => {
    const list = C.chatList(S);
    if (!list.length) return '<div class="card"><p class="muted">Todavía no te ha escrito nadie. Los jugadores te escribirán cuando quieran minutos, renovar, tras un gran partido o si el vestuario está tocado.</p></div>';
    const cur = list.find(c => c.pid === ui.chatSel) || list[0];
    ui.chatSel = cur.pid; C.chatRead(S, cur.pid);
    const when = m => m.s === S.season ? C.fmtDate(S, m.w, Math.min(6, m.d ?? 0)) : `${m.s}`;
    const pending = [...cur.msgs].reverse().find(m => m.from === 'p' && m.options && m.answered == null);
    return `<div class="wa">
      <aside class="wa-list">${list.map(c => { const m = c.msgs.at(-1); return `<div class="wa-item ${c.pid === cur.pid ? 'sel' : ''} ${c.unread ? 'unread' : ''}" data-act="chat-open" data-id="${c.pid}"><span class="wa-av">${esc(c.p.num ?? '')}</span><div><b>${esc(c.p.name)}</b><small>${m.from === 'me' ? '✓✓ ' : ''}${esc(m.text.slice(0, 48))}${m.text.length > 48 ? '…' : ''}</small></div><span class="wa-time">${when(m)}</span>${c.unread ? `<span class="wa-badge">${c.unread}</span>` : ''}</div>`; }).join('')}</aside>
      <section class="wa-chat"><header><span class="wa-av big">${esc(cur.p.num ?? '')}</span><div><b>${esc(cur.p.name)}</b><small class="muted">${POS_ES[cur.p.pos]} · moral ${moraleIcon(cur.p.mor)} ${Math.round(cur.p.mor)} · contrato hasta el ${C.contractEnd(S, cur.p)}</small></div><button class="link" data-act="player" data-id="${cur.p.id}">Ver ficha</button></header>
        <div class="wa-msgs" id="wa-msgs">${cur.msgs.map(m => `<div class="wa-b ${m.from === 'me' ? 'me' : 'them'}">${esc(m.text)}<small>${when(m)}${m.from === 'me' ? ' ✓✓' : ''}</small></div>`).join('')}</div>
        <footer>${pending ? (CHAT_OPTS[pending.kind] || []).map((t, i) => `<button class="wa-reply" data-act="chat-reply" data-id="${cur.pid}" data-i="${i}">${esc(t)}</button>`).join('') : '<span class="muted small">Sin nada pendiente de responder.</span>'}
          ${pending?.kind === 'contract' ? `<button class="hub-btn sm" data-act="renew" data-id="${cur.pid}">✍️ Negociar renovación</button>` : ''}</footer></section></div>`;
  };
  VIEWS.awards = () => {
    const topTabs = `<div class="seg tabs aw-top">${[['comp', '🏅 Mis competiciones'], ['world', '🌍 Ranking mundial'], ['gala', '🏆 Balón de Oro y gala'], ['ach', '🎖️ Logros y desafíos'], ['intl', '🌍 Selecciones']].map(([k, l]) => `<button class="${(ui.awTab || 'comp') === k ? 'on' : ''}" data-act="aw-tab" data-k="${k}">${l}</button>`).join('')}</div>`;
    if (ui.awTab === 'world') return topTabs + worldRankingHTML();
    if (ui.awTab === 'gala') return topTabs + galaHTML();
    if (ui.awTab === 'intl') return topTabs + intlHTML();
    if (ui.awTab === 'ach') return topTabs + (typeof achievementsHTML === 'function' ? achievementsHTML() : '');
    return topTabs + compAwardsHTML();
  };
  function dressingHTML() {
    const dr = C.dressingRoom(S);
    const lvlCls = { 'Líder del vestuario': 't-yellow', 'Muy influyente': 't-green', 'Influyente': 't-gray', 'Integrado': '', 'Recién llegado': 't-orange' };
    const gMood = list => Math.round(list.reduce((a, r) => a + r.p.mor, 0) / Math.max(1, list.length));
    return `<div class="kpis small"><div class="kpi"><small>Armonía del vestuario</small><b class="${dr.harmony >= 65 ? 'pos-t' : dr.harmony < 45 ? 'neg-t' : ''}">${dr.harmony}/100</b>${bar(dr.harmony)}<span class="muted">${dr.harmony >= 70 ? 'Grupo unido: rinde un poco más' : dr.harmony < 45 ? 'Vestuario roto: rinde menos' : 'Ambiente normal'}</span></div>
        <div class="kpi"><small>Líderes descontentos</small><b class="${dr.unhappyLeaders ? 'neg-t' : 'pos-t'}">${dr.unhappyLeaders}</b><span class="muted">arrastran a su grupo</span></div>
        <div class="kpi"><small>Aislados por idioma</small><b class="${dr.isolated.length ? 'neg-t' : ''}">${dr.isolated.length}</b><span class="muted">${dr.isolated.map(r => esc(r.p.name.split(' ').pop())).join(', ') || 'nadie'}</span></div></div>
      <div class="grid two"><div class="card"><h3>👑 Jerarquía</h3><p class="muted small">Pesa la edad, la media, el liderazgo, los años en el club y la capitanía. Si un líder está contento contagia al grupo; si está enfadado, también.</p>
        <table class="tbl compact">${dr.rows.map((r, i) => `<tr data-act="player" data-id="${r.p.id}"><td class="num">${i + 1}</td><td>${pos(r.p.pos)} <b>${esc(r.p.name)}</b>${S.user.captain === r.p.id ? ' ©️' : ''}</td><td><span class="tag ${lvlCls[r.level]}">${r.level}</span></td><td>${moraleIcon(r.p.mor)} ${Math.round(r.p.mor)}</td><td class="num muted">${r.inf}</td></tr>`).join('')}</table></div>
      <div class="card"><h3>🧩 Grupos</h3>${Object.entries(dr.groups).sort((a, b) => b[1].length - a[1].length).map(([k, list]) => `<div class="dr-group"><b>${C.LANG_LABEL[k] || k}</b> <small class="muted">${list.length} · ánimo ${gMood(list)}</small><div>${list.map(r => `<span class="chip ${r.level === 'Líder del vestuario' ? 'trait' : ''}">${flag(r.p.nat)} ${esc(r.p.name.split(' ').pop())}</span>`).join(' ')}</div></div>`).join('')}
        <div class="dr-group"><b>🧒 Jóvenes (≤21)</b> <small class="muted">${dr.young.length} · ánimo ${gMood(dr.young)}</small></div><div class="dr-group"><b>🎖️ Veteranos (31+)</b> <small class="muted">${dr.vets.length} · ánimo ${gMood(dr.vets)}</small></div>
        <p class="muted small">Consejo: un capitán con mucha influencia y líderes contentos mantienen la armonía. Los fichajes que comparten idioma con un líder se integran antes.</p></div></div>`;
  }
  function achievementsHTML() {
    const u = S.user, got = u.ach || {};
    const done = C.ACHIEVEMENTS.filter(a => got[a.id]).length;
    const ch = u.challenges || {};
    return `<div class="kpis small"><div class="kpi"><small>Prestigio del mánager</small><b>${u.prestige || 0}</b><span class="muted">sube con logros y desafíos</span></div><div class="kpi"><small>Logros</small><b>${done}/${C.ACHIEVEMENTS.length}</b>${bar(done / C.ACHIEVEMENTS.length * 100)}</div></div>
      <div class="card"><h3>🎯 Desafíos de la temporada <small class="muted">(máx. 2 activos · se evalúan al final)</small></h3><div class="ach-grid">${Object.entries(C.CHALLENGES).map(([k, c]) => { const st = ch[k]; const active = st && st.season === S.season && !st.done; return `<div class="ach ${st?.done === 'ok' ? 'got' : ''}"><span class="ach-ico">${c.icon}</span><div><b>${esc(c.label)}</b><small>${esc(c.desc)}</small><small class="muted">+${c.pts} de prestigio</small>
        ${st?.done ? `<span class="tag ${st.done === 'ok' ? 't-green' : 't-red'}">${st.done === 'ok' ? '✅ Superado' : '❌ Fallado'} (${st.season})</span>` : active ? `<span class="tag t-yellow">En curso</span> <button class="link" data-act="challenge" data-k="${k}" data-on="0">Retirar</button>` : `<button class="hub-btn sm ghost" data-act="challenge" data-k="${k}" data-on="1">Aceptar desafío</button>`}</div></div>`; }).join('')}</div></div>
      <div class="card"><h3>🎖️ Logros</h3><div class="ach-grid">${C.ACHIEVEMENTS.map(a => `<div class="ach ${got[a.id] ? 'got' : 'locked'}"><span class="ach-ico">${got[a.id] ? a.icon : '🔒'}</span><div><b>${esc(a.label)}</b><small>${esc(a.desc)}</small><small class="muted">${got[a.id] ? `Conseguido en ${got[a.id].s}/${String(got[a.id].s + 1).slice(2)}` : `+${a.pts} de prestigio`}</small></div></div>`).join('')}</div></div>`;
  }
  function intlHTML() {
    const I = C.intlInfo(S), N = C.NATIONS;
    const nf = c => `${flag(c)} ${esc(N[c]?.[0] || c)}`;
    const called = I.mine.filter(m => m.called);
    const tourney = h => `<div class="card intl-t"><h3>${h.icon} ${esc(h.name)}</h3>
      <div class="intl-champ"><span class="big-flag">${flag(h.champ)}</span><div><b>${esc(N[h.champ][0])}</b> campeona<br><small class="muted">Final: ${nf(h.final.a)} ${h.final.ga}-${h.final.gb} ${nf(h.final.b)}${h.final.pen ? ' (pen.)' : ''}</small></div></div>
      <p class="small">${h.top ? `👟 Goleador: <b>${esc(h.top.name)}</b> (${h.top.g})` : ''}${h.mvp ? ` · ⭐ MVP: <b>${esc(h.mvp.name)}</b>` : ''}</p>
      ${h.ko?.length ? `<details><summary>Cuadro final</summary><table class="tbl compact">${h.ko.map(m => `<tr><td class="muted small">${esc(m.stage)}</td><td>${nf(m.a)}</td><td class="num"><b>${m.ga}-${m.gb}</b>${m.pen ? `<small class="muted"> pen. ${m.pen === 'a' ? N[m.a][0] : N[m.b][0]}</small>` : ''}</td><td>${nf(m.b)}</td></tr>`).join('')}</table></details>` : ''}
      ${h.groups?.length ? `<details><summary>Fase de grupos</summary><div class="intl-groups">${h.groups.map((g, i) => `<table class="tbl compact"><tr><th colspan="3">Grupo ${'ABCDEFGH'[i]}</th></tr>${g.map((r, j) => `<tr class="${j < 2 ? 'me' : ''}"><td>${nf(r.c)}</td><td class="num muted">${r.gd > 0 ? '+' : ''}${r.gd}</td><td class="num"><b>${r.pts}</b></td></tr>`).join('')}</table>`).join('')}</div></details>` : ''}</div>`;
    return `<div class="kpis small"><div class="kpi"><small>Próxima fecha FIFA</small><b>${I.next ? esc(I.next.date) : '—'}</b><span class="muted">${I.next ? esc(I.next.label) : ''}</span></div>
        <div class="kpi"><small>Convocables de tu plantilla</small><b>${called.length}</b><span class="muted">${called.filter(m => m.starter).length} serían titulares</span></div>
        <div class="kpi"><small>Este verano</small><b class="small">${I.upcoming.map(esc).join(' · ')}</b><span class="muted">al terminar la temporada</span></div></div>
      <div class="grid two"><div class="card"><h3>🧑‍🤝‍🧑 Tus internacionales</h3><p class="muted small">En cada fecha FIFA juegan dos partidos y vuelven cansados (a veces lesionados). Marcar con su selección les sube la moral y el valor.</p>
        <table class="tbl compact"><tr><th>Jugador</th><th>Selección</th><th>Estado</th><th class="num">PJ</th><th class="num">G</th></tr>${I.mine.slice(0, 30).map(m => `<tr data-act="player" data-id="${m.p.id}"><td>${pos(m.p.pos)} <b>${esc(m.p.name)}</b></td><td>${nf(m.p.nat)}</td><td>${m.called ? `<span class="tag ${m.starter ? 't-green' : 't-yellow'}">${m.starter ? 'Titular' : 'Convocado'}</span>` : '<span class="muted small">No convocado</span>'}</td><td class="num">${m.caps}</td><td class="num">${m.g}</td></tr>`).join('') || '<tr><td class="muted">Ningún jugador con selección registrada.</td></tr>'}</table>
        ${I.results.length ? `<h4>📋 ${esc(I.lastLabel || 'Última fecha FIFA')}</h4><table class="tbl compact">${I.results.filter(r => I.mine.some(m => m.p.nat === r.a || m.p.nat === r.b)).concat(I.results).slice(0, 12).map(r => `<tr><td>${nf(r.a)}</td><td class="num"><b>${r.ga}-${r.gb}</b></td><td>${nf(r.b)}</td><td class="muted small">${esc(r.comp)}</td></tr>`).join('')}</table>` : ''}</div>
      <div class="card"><h3>📊 Ranking de selecciones</h3><p class="muted small">Nivel según su historia, los jugadores que tienen en tus ligas y la forma en fechas FIFA y torneos.</p>
        <table class="tbl compact">${I.ranking.slice(0, 40).map(r => `<tr class="${I.mine.some(m => m.p.nat === r.code) ? 'me' : ''}"><td class="num">${r.rank}</td><td>${nf(r.code)}</td><td class="muted small">${r.conf}</td><td class="num"><b>${r.r.toFixed(1)}</b></td></tr>`).join('')}</table></div></div>
      ${I.history.length ? `<h3 class="sec-title">🏆 Palmarés de selecciones</h3><div class="grid two">${I.history.slice(0, 8).map(tourney).join('')}</div>` : '<div class="card"><p class="muted">Aún no se ha jugado ningún torneo de selecciones: el primero llega al final de esta temporada.</p></div>'}`;
  }
  function worldRankingHTML() {
    const clubs = C.clubRanking(S, 50), players = C.playerRanking(S, 40);
    const myRank = C.clubRanking(S, 5000).find(r => r.id === S.userTeamId);
    const mv = r => r.prev == null ? '<span class="muted">·</span>' : r.prev > r.rank ? `<span class="pos-t">▲${r.prev - r.rank}</span>` : r.prev < r.rank ? `<span class="neg-t">▼${r.rank - r.prev}</span>` : '<span class="muted">=</span>';
    return `<div class="kpis small"><div class="kpi"><small>Tu club en el ranking mundial</small><b>${myRank ? `${myRank.rank}º` : '—'}</b><span class="muted">${myRank ? `${myRank.elo} puntos Elo` : ''}</span></div><div class="kpi"><small>Clubes clasificados</small><b>${C.clubRanking(S, 5000).length}</b><span class="muted">ligas simuladas e invitados</span></div></div>
      <div class="grid two"><div class="card"><h3>🏟️ Ranking mundial de clubes</h3><p class="muted small">Puntos Elo: suben al ganar (más ante rivales fuertes y en copas internacionales). Flecha: cambio desde el mes pasado.</p>
        <table class="tbl compact">${clubs.map(r => { const t = team(r.id); return `<tr class="${r.id === S.userTeamId ? 'me' : ''}"><td class="num">${r.rank}</td><td>${mv(r)}</td><td class="team-cell">${crest(t, 18)} ${esc(t.name)}</td><td class="muted small">${esc(S.leagues[t.leagueId]?.name || 'Invitado')}</td><td class="num"><b>${r.elo}</b></td></tr>`; }).join('')}</table></div>
      <div class="card"><h3>⭐ Ranking mundial de jugadores</h3><p class="muted small">Rendimiento de la temporada: notas, goles, asistencias, porterías a cero, títulos y nivel de la liga.</p>
        <table class="tbl compact">${players.map((x, i) => `<tr class="${x.t.id === S.userTeamId ? 'me' : ''}" data-act="player" data-id="${x.p.id}"><td class="num">${i + 1}</td><td>${pos(x.p.pos)}</td><td><b>${esc(x.p.name)}</b><br><small class="muted team-cell">${crest(x.t, 14)} ${esc(x.t.name)}</small></td><td class="num muted small">${x.p.s.apps} PJ · ${x.p.s.g} G</td><td class="num"><b>${x.sc}</b></td></tr>`).join('') || '<tr><td class="muted">Aún no hay suficientes partidos.</td></tr>'}</table></div></div>`;
  }
  function galaHTML() {
    const G = (S.globalAwards || []).slice().reverse();
    const live = C.playerRanking(S, 10);
    const row = (x, i, extra = '') => x ? `<tr class="${x.tid === S.userTeamId ? 'me' : ''}"><td class="num">${i + 1}</td><td>${pos(x.pos)} <b>${esc(x.name)}</b></td><td class="team-cell small">${crest(team(x.tid), 14)} ${esc(x.team)}</td><td class="num">${extra}</td></tr>` : '';
    return `<div class="card"><h3>🔮 Carrera por el Balón de Oro ${S.season}/${String(S.season + 1).slice(2)} (en directo)</h3><table class="tbl compact">${live.map((x, i) => row({ pid: x.p.id, name: x.p.name, pos: x.p.pos, tid: x.t.id, team: x.t.name }, i, `${x.sc} pts`)).join('') || '<tr><td class="muted">Aún no hay suficientes partidos.</td></tr>'}</table><p class="muted small">La gala se celebra al terminar la temporada.</p></div>
      ${G.map(g => `<div class="card gala"><h3>🏆 Gala ${g.season}/${String(g.season + 1).slice(2)}</h3>
        <div class="gala-podium">${g.ballon.slice(0, 3).map((x, i) => `<div class="pod p${i + 1}">${crest(team(x.tid), 40)}<b>${['🥇', '🥈', '🥉'][i]} ${esc(x.name)}</b><small class="muted">${esc(x.team)}</small></div>`).join('')}</div>
        <div class="grid two"><div><h4>Balón de Oro · top 10</h4><table class="tbl compact">${g.ballon.slice(0, 10).map((x, i) => row(x, i, `${x.sc} pts`)).join('')}</table></div>
          <div><h4>👟 Bota de Oro</h4><table class="tbl compact">${g.boot.slice(0, 5).map((x, i) => row(x, i, `${x.lg} goles · ${x.pts} pts`)).join('')}</table>
          <h4>🌟 Golden Boy (sub-21)</h4><table class="tbl compact">${g.golden.slice(0, 3).map((x, i) => row(x, i, `${x.age} años`)).join('')}</table>
          <h4>🧤 Trofeo Yashin</h4><table class="tbl compact">${g.yashin.slice(0, 3).map((x, i) => row(x, i)).join('')}</table>
          <h4>🧠 Mejor entrenador</h4><table class="tbl compact">${g.coaches.slice(0, 3).map((c, i) => `<tr class="${c.user ? 'me' : ''}"><td class="num">${i + 1}</td><td><b>${esc(c.coach)}</b></td><td class="team-cell small">${crest(team(c.tid), 14)} ${esc(c.team)}</td></tr>`).join('')}</table></div></div></div>`).join('') || '<div class="card"><p class="muted">Todavía no se ha celebrado ninguna gala: será al final de esta temporada.</p></div>'}`;
  }
  function compAwardsHTML() {
    const A = S.awards || {};
    const H = S.awardsHistory || [];
    const comps = Object.entries(A).filter(([, a]) => a.season === S.season);
    const seasons = [...new Set(H.map(h => h.season))].sort((a, b) => b - a);
    const mode = ui.awSeason && ui.awSeason !== 'now' ? +ui.awSeason : 'now';
    const segS = `<div class="seg tabs"><button class="${mode === 'now' ? 'on' : ''}" data-act="awards-season" data-k="now">Temporada actual</button>${seasons.map(y => `<button class="${mode === y ? 'on' : ''}" data-act="awards-season" data-k="${y}">${y}/${String(y + 1).slice(2)}</button>`).join('')}</div>`;
    const tn = id => { const t = team(id); return t ? `${crest(t, 16)} ${esc(t.name)}` : ''; };
    const pl = x => x ? `<span class="aw-pl ${x.tid === S.userTeamId ? 'mine' : ''}">${pos(x.pos)} <b>${esc(x.n)}</b> <small class="muted team-cell">${tn(x.tid)}</small></span>` : '<span class="muted">—</span>';
    const xiHTML = xi => `<div class="aw-xi">${['GK', 'DEF', 'MID', 'ATT'].map(g => `<div class="aw-line">${xi.filter(x => POS_GROUP[x.pos] === g).map(x => `<div class="aw-p ${x.tid === S.userTeamId ? 'mine' : ''}">${crest(team(x.tid), 22)}<b>${esc(x.n.split(' ').slice(-1)[0])}</b><small>${(+x.rt).toFixed(1)}${x.g ? ` · ⚽${x.g}` : ''}</small></div>`).join('')}</div>`).reverse().join('')}</div>`;
    if (mode !== 'now') {
      const list = H.filter(h => h.season === mode);
      return segS + list.map(h => `<div class="card"><h3>🏅 ${esc(h.name)} · ${h.season}/${String(h.season + 1).slice(2)}</h3>
        <div class="aw-grid">
          <div><small>⭐ Jugador del año</small>${pl(h.poy)}${h.poy ? `<small class="muted">${h.poy.apps} PJ · nota ${h.poy.rt} · ${h.poy.g} G · ${h.poy.a} A</small>` : ''}</div>
          <div><small>🌱 Joven del año</small>${pl(h.young)}</div>
          <div><small>⚽ Máximo goleador</small>${pl(h.scorer)}${h.scorer ? `<small class="muted">${h.scorer.g} goles</small>` : ''}</div>
          <div><small>🎯 Máximo asistente</small>${pl(h.assist)}${h.assist ? `<small class="muted">${h.assist.a} asistencias</small>` : ''}</div>
          <div><small>🧤 Mejor portero</small>${pl(h.gk)}</div>
          <div><small>🔁 Más veces jugador de la semana</small>${pl(h.pow)}${h.pow ? `<small class="muted">${h.pow.times} veces</small>` : ''}</div>
        </div>
        <h4>📋 Once de la temporada</h4>${xiHTML(h.xi || [])}
        ${h.months?.length ? `<h4>📅 Jugadores y equipos del mes</h4><table class="tbl compact">${h.months.map(m => `<tr><td class="muted">${esc(m.label)}</td><td>${pl(m.pom)}</td><td class="team-cell">${m.team ? `${tn(m.team.tid)} <small class="muted">${m.team.pts} pts</small>` : ''}</td></tr>`).join('')}</table>` : ''}</div>`).join('') || '<div class="card"><p class="muted">Sin premios esa temporada.</p></div>';
    }
    if (!comps.length) return segS + '<div class="card"><p class="muted">Los premios empiezan con la primera jornada: jugador y equipo de la semana, del mes y, al final, los de la temporada.</p></div>';
    const key = A[ui.awComp]?.season === S.season ? ui.awComp : (A[S.userLeagueId] ? S.userLeagueId : comps[0][0]);
    const a = A[key];
    const segC = `<div class="seg tabs">${comps.map(([k, x]) => `<button class="${k === key ? 'on' : ''}" data-act="awards-comp" data-k="${k}">${esc(x.name)}</button>`).join('')}</div>`;
    const lastW = a.weeks.at(-1);
    const list = Object.values(a.agg);
    const maxApps = Math.max(1, ...list.map(x => x.apps));
    const race = list.filter(x => x.apps >= Math.ceil(maxApps * 0.4)).sort((x, y) => ((y.pos === "GK" ? -0.3 : 0) + y.rt / y.apps + (y.g * 0.36 + y.a * 0.18) / y.apps) - ((x.pos === "GK" ? -0.3 : 0) + x.rt / x.apps + (x.g * 0.36 + x.a * 0.18) / x.apps)).slice(0, 8);
    return segS + segC + `<div class="grid two">
      <div class="card"><h3>⭐ Jugador de la semana</h3>${lastW ? `<p class="muted small">${C.fmtDate(S, lastW.w, 0)} – ${C.fmtDate(S, lastW.w, 6)}</p><div class="aw-hero">${pl(lastW.pow)}<b class="aw-rt">${lastW.pow.rt.toFixed(1)}</b></div><p class="small">${lastW.pow.g ? `⚽ ${lastW.pow.g} ` : ''}${lastW.pow.a ? `🎯 ${lastW.pow.a}` : ''}</p>
        <p>🏅 Equipo de la semana: <b>${lastW.team ? tn(lastW.team.tid) : '—'}</b>${lastW.team ? ` <small class="muted">(${lastW.team.gf}-${lastW.team.ga})</small>` : ''}</p>` : '<p class="muted">—</p>'}</div>
      <div class="card"><h3>📈 Carrera por el jugador del año</h3><table class="tbl compact">${race.map((x, i) => `<tr class="${x.tid === S.userTeamId ? 'me' : ''}"><td class="num">${i + 1}</td><td>${pl(x)}</td><td class="num muted">${x.apps} PJ</td><td class="num">${(x.rt / x.apps).toFixed(2)}</td><td class="num">${x.g} G</td></tr>`).join('') || '<tr><td class="muted">Sin datos.</td></tr>'}</table></div>
      </div>
      ${lastW ? `<div class="card"><h3>📋 Once de la semana</h3>${xiHTML(lastW.xi)}</div>` : ''}
      <div class="grid two">
        <div class="card"><h3>📅 Premios del mes</h3>${a.months.length ? `<table class="tbl compact"><thead><tr><th>Mes</th><th>Jugador</th><th>Equipo</th></tr></thead>${a.months.slice().reverse().map(m => `<tr><td class="muted">${esc(m.label)}</td><td>${pl(m.pom)}${m.pom ? ` <small class="muted">${m.pom.rt}</small>` : ''}</td><td class="team-cell">${m.team ? `${tn(m.team.tid)} <small class="muted">${m.team.pts} pts</small>` : '—'}</td></tr>`).join('')}</table>` : '<p class="muted small">El primer premio mensual se entrega al acabar el mes.</p>'}</div>
        <div class="card"><h3>🗓️ Semana a semana</h3><div class="tbl-wrap" style="max-height:340px"><table class="tbl compact">${a.weeks.slice().reverse().map(w => `<tr><td class="muted small">${C.fmtDate(S, w.w, 6)}</td><td>${pl(w.pow)}</td><td class="num">${w.pow.rt.toFixed(1)}</td><td class="team-cell small">${w.team ? tn(w.team.tid) : ''}</td></tr>`).join('')}</table></div></div>
      </div>`;
  };

  /** Historia del club (Wikipedia, CC BY-SA) + lo que llevas tú. */
  function clubStoryHTML() {
    const t = me();
    const mp = (ui.clubInfo || {})[t.id];
    const h = (ui.clubHist || {})[t.id] || (mp ? { fullName: mp.name, founded: mp.founded, stadium: mp.stadium, wiki: null, titles: [], scorers: [], src: 'mp',
      summary: `${mp.name} es un club de ${mp.city || 'Argentina'}${mp.province ? ` (${mp.province})` : ''}${mp.founded ? `, fundado en ${mp.founded}` : ''}. Juega como local en ${mp.stadium || 'su estadio'}${mp.kits?.[0] ? ` y viste camiseta ${String(mp.kits[0]).toLowerCase()}${mp.kits[1] ? ` (suplente: ${String(mp.kits[1]).toLowerCase()})` : ''}` : ''}.` } : null);
    const yearsOld = h?.founded ? S.season - h.founded : null;
    const myTitles = (S.trophies || []).filter(x => x.teamId === S.userTeamId);
    const titles = (h?.titles || []).map(x => ({ ...x }));
    // títulos ganados en tu etapa se suman a los históricos
    for (const tr of myTitles) {
      const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      const m = titles.find(x => norm(x.name).includes(norm(tr.name)) || norm(tr.name).includes(norm(x.name)));
      if (m) { m.count++; m.mine = (m.mine || 0) + 1; } else titles.push({ name: tr.name, count: 1, mine: 1 });
    }
    const total = titles.reduce((a, x) => a + x.count, 0);
    const sit = C.clubSituation(S);
    const allTime = C.clubAllTime(S).sort((a, b) => b.g - a.g).slice(0, 10);
    if (!ui.clubHist) return '<div class="card"><p class="muted">Cargando historia…</p></div>';
    return `<div class="grid two">
      <div class="card"><h3>📖 ${esc(h?.fullName || t.name)}</h3>
        ${h ? `<p class="club-facts">${h.founded ? `<span class="chip">🗓️ Fundado en ${h.founded} · <b>${yearsOld} años</b> de historia</span>` : ''}${h.nicknames ? `<span class="chip">🗣️ ${esc(h.nicknames)}</span>` : ''}${h.stadium ? `<span class="chip">🏟️ ${esc(h.stadium)}${h.capacity ? ` (${esc(h.capacity)})` : ''}</span>` : ''}${h.president ? `<span class="chip">👔 Presidente: ${esc(h.president)}</span>` : ''}</p>
          <p class="club-summary">${esc(h.summary || '')}</p>
          <p class="muted small">${h.src === 'mp' ? 'Fuente: base de datos de clubes argentinos del Megapack 2026 (falsobohemio).' : `Fuente: <a href="https://es.wikipedia.org/wiki/${encodeURIComponent(h.wiki || t.name)}" target="_blank" rel="noopener">Wikipedia</a> (CC BY-SA 4.0).`} Estado real antes de tu llegada; lo de abajo se actualiza con tu carrera.</p>`
          : '<p class="muted">No hay historia descargada para este club todavía.</p>'}
      </div>
      <div class="card"><h3>📊 Situación actual · ${sit.score}/100</h3>${bar(sit.score)}
        <ul class="sit-list">${sit.factors.map(x => `<li><span>${esc(x.label)}</span><b class="${x.v > 0 ? 'pos-t' : x.v < 0 ? 'neg-t' : 'muted'}">${x.v > 0 ? '+' : ''}${x.v}</b></li>`).join('')}</ul>
        <p class="muted small">Influye en lo que piden los jugadores al negociar, en la paciencia de los agentes y en la asistencia al estadio.</p></div>
    </div>
    <div class="grid two">
      <div class="card"><h3>🏆 Palmarés total · ${total} títulos</h3>${titles.length ? `<table class="tbl compact">${titles.sort((a, b) => b.count - a.count).map(x => `<tr><td>${esc(x.name)}</td><td class="num"><b>${x.count}</b></td><td class="muted small">${x.mine ? `+${x.mine} contigo` : ''}</td></tr>`).join('')}</table>` : '<p class="muted small">Sin títulos registrados.</p>'}</div>
      <div class="card"><h3>⚽ Máximos goleadores históricos</h3>${h?.scorers?.length ? `<table class="tbl compact">${h.scorers.map((x, i) => `<tr><td class="num">${i + 1}</td><td><b>${esc(x.name)}</b></td><td class="muted small">${esc(x.seasons || '')}</td><td class="num">${x.goals}</td></tr>`).join('')}</table>` : '<p class="muted small">Sin datos históricos de goleadores.</p>'}
        <h4>Desde tu llegada</h4><table class="tbl compact">${allTime.map((x, i) => `<tr ${x.active ? `data-act="player" data-id="${x.id}"` : ''}><td class="num">${i + 1}</td><td><b>${esc(x.name)}</b> ${x.active ? '' : '<small class="muted">(ya no está)</small>'}</td><td class="num muted">${x.apps} PJ</td><td class="num">${x.g}</td></tr>`).join('') || '<tr><td class="muted">Aún sin goles.</td></tr>'}</table></div>
    </div>`;
  }
  /** Directiva: presidente, peticiones, exigencias y ofertas de otros clubes. */
  function boardHTML() {
    const u = S.user, pr = C.president(S), tr = C.PRES_TRAITS[pr.trait];
    const wait = u.lastBoardReq != null && u.lastBoardSeason === S.season ? Math.max(0, 4 - (S.week - u.lastBoardReq)) : 0;
    const offers = (u.sacked || (u.prestige || 0) >= 60 || S.seasonOver) ? C.jobOffers(S) : [];
    return `${u.sacked ? `<div class="banner b-red">❌ Has sido destituido por la directiva de ${esc(me().name)}. Elige uno de los clubes interesados para continuar tu carrera.</div>` : ''}
      ${u.ultimatum && !u.sacked ? '<div class="banner b-red">🚨 Estás bajo ultimátum: necesitas resultados ya o serás destituido.</div>' : ''}
      <div class="grid two"><div class="card"><h3>🏛️ Presidente: ${esc(pr.name)}</h3><p><span class="tag t-gray">${tr.icon} ${tr.label}</span> ${esc(tr.desc)}</p>
        <p>Confianza de la directiva: <b>${u.boardConf}%</b> ${bar(u.boardConf)}</p><p class="muted small">Objetivo: ${esc(u.objective?.text || '')}</p>
        ${u.boardDemand && u.boardDemand.until >= S.week ? `<p class="banner b-yellow small">📝 Exigencia del presidente: ${esc(u.boardDemand.text)}</p>` : ''}
        <h4>Pedir una reunión</h4>${wait ? `<p class="muted small">Próxima reunión posible en ${wait} semana(s).</p>` : ''}
        <div class="btn-row">${Object.entries(C.BOARD_REQS).map(([k, r]) => `<button class="hub-btn sm ghost" data-act="board-req" data-k="${k}" ${wait || u.sacked ? 'disabled' : ''}>${r.icon} ${r.label}</button>`).join('')}</div>
        <p class="muted small">La respuesta depende de la confianza, la situación del club, las finanzas y el carácter del presidente. Si te dan algo, pedirán algo a cambio.</p></div>
      <div class="card"><h3>📨 Ofertas de otros clubes</h3>${offers.length ? `<table class="tbl compact">${offers.map(o => `<tr><td class="team-cell">${crest(team(o.teamId), 22)} <b>${esc(o.name)}</b><br><small class="muted">${esc(o.league)} · ${'★'.repeat(o.rep)} · media ${o.strength}</small></td><td class="num muted small">${money(o.budget)}</td><td><button class="hub-btn sm" data-act="job-take" data-id="${o.teamId}">Aceptar</button></td></tr>`).join('')}</table>` : `<p class="muted small">Ningún club te ha llamado todavía. Las ofertas llegan con prestigio (ahora ${u.prestige || 0}; a partir de 60), al terminar la temporada o si te destituyen.</p>`}
        ${(u.career || []).length ? `<h4>Tu trayectoria</h4><ul class="muted small">${u.career.map(c => `<li>${esc(c.team)} · ${c.trophies} títulos${c.sacked ? ' · destituido' : ''}</li>`).join('')}</ul>` : ''}</div></div>`;
  }
  /** Cuerpo técnico: quién está, qué aporta y candidatos para cada puesto. */
  function staffHTML() {
    C.ensureStaff(S);
    const st = S.user.staff || {};
    const role = ui.staffRole && C.STAFF_ROLES[ui.staffRole] ? ui.staffRole : 'assistant';
    const stars = n => `<span class="stars">${'★'.repeat(n)}<span class="muted">${'☆'.repeat(5 - n)}</span></span>`;
    const cands = C.staffCandidates(S, role);
    return `<div class="kpis small"><div class="kpi"><small>Salarios del cuerpo técnico</small><b>${money(C.staffWages(S))}/sem</b></div><div class="kpi"><small>Nivel medio</small><b>${(Object.values(st).filter(Boolean).reduce((a, x) => a + x.stars, 0) / Math.max(1, Object.values(st).filter(Boolean).length)).toFixed(1)} ★</b></div><div class="kpi"><small>Sanción del entrenador</small><b class="${S.user.mgrBan ? 'neg-t' : ''}">${S.user.mgrBan ? `${S.user.mgrBan} partido(s)` : 'Ninguna'}</b><span class="muted">${S.user.mgrYellows || 0} amarilla(s) acumulada(s)</span></div></div>
      <div class="grid two">
        <div class="card"><h3>👔 Tu cuerpo técnico</h3><table class="tbl compact">${Object.entries(C.STAFF_ROLES).map(([k, r]) => { const x = st[k]; return `<tr class="${k === role ? 'me' : ''}" data-act="staff-role" data-k="${k}" style="cursor:pointer"><td>${r.icon} <b>${r.label}</b><br><small class="muted">${x ? esc(r.eff(x.stars)) : 'Puesto vacío: sin efecto'}</small></td><td style="white-space:nowrap">${x ? `${esc(x.name)}<br>${stars(x.stars)} <small class="muted">${money(x.wage)}/sem</small>${x ? ` <button class="link danger small" data-act="staff-fire" data-k="${k}">✕</button>` : ''}` : '<span class="tag t-red">Vacante</span>'}</td></tr>`; }).join('')}</table></div>
        <div class="card"><h3>${C.STAFF_ROLES[role].icon} Candidatos: ${C.STAFF_ROLES[role].label}</h3><p class="muted small">Toca un puesto a la izquierda para ver sus candidatos. La lista cambia cada mes.</p>
          ${cands.map(c => `<div class="fx"><span class="fx-ico">${C.STAFF_ROLES[role].icon}</span><div><b>${esc(c.name)}</b> ${stars(c.stars)} <small class="muted">${c.age} años</small><small>${esc(C.STAFF_ROLES[role].eff(c.stars))}</small><small>💶 ${money(c.wage)}/sem · prima ${money(c.wage * 4)}${c.wantsRep ? ` · exige club de ${c.wantsRep}★` : ''}</small>
            <button class="hub-btn sm ${(st[role]?.stars || 0) >= c.stars ? 'ghost' : ''}" data-act="staff-hire" data-k="${role}" data-id="${c.cid}">Contratar</button></div></div>`).join('')}</div>
      </div>`;
  }
  /** Fichajes de tu etapa: cuánto costaron y qué han dado. */
  function mySigningsHTML() {
    const meName = me().name;
    const ins = S.transfers.filter(x => x.to === meName);
    const outs = S.transfers.filter(x => x.from === meName);
    const totals = C.clubAllTime(S);
    const rows = ins.slice().reverse().map(x => {
      const st = totals.find(y => y.id === x.pid) || C.legendTotals(S, x.pid);
      const live = me().squad.find(p => p.id === x.pid);
      const left = outs.find(o => o.pid === x.pid && (o.s > x.s || (o.s === x.s && o.w >= x.w)));
      const status = live ? (live.loan ? '<span class="tag t-gray">Cedido aquí</span>' : '<span class="tag t-green">En plantilla</span>') : left ? `<span class="tag t-gray">${left.loan ? 'Cedido' : 'Vendido'} · ${esc(left.to)}${left.fee && !left.loan ? ` · ${money(left.fee)}` : ''}</span>` : '<span class="tag t-gray">Se fue</span>';
      return `<tr ${live ? `data-act="player" data-id="${x.pid}"` : ''}><td class="muted small">${x.s}/${String(x.s + 1).slice(2)}</td><td><b>${esc(x.name)}</b>${live ? ` ${ovrBadge(live.ovr)}` : ''}</td><td class="muted">${esc(x.from)}</td><td class="num">${x.loan ? 'Cesión' : x.fee ? money(x.fee) : 'Libre'}</td><td class="num">${st.apps || 0}</td><td class="num">${st.g || 0}</td><td class="num">${st.a || 0}</td><td class="num">${st.avg ? st.avg.toFixed(2) : '–'}</td><td>${status}</td></tr>`;
    }).join('');
    const spent = ins.reduce((a, x) => a + (x.fee || 0), 0), got = outs.reduce((a, x) => a + (x.fee || 0), 0);
    return `<div class="kpis"><div class="kpi"><small>Fichajes</small><b>${ins.length}</b></div><div class="kpi"><small>Invertido</small><b>${money(spent)}</b></div><div class="kpi"><small>Ventas</small><b>${outs.length}</b><span class="muted">${money(got)}</span></div><div class="kpi"><small>Balance</small><b class="${got - spent >= 0 ? 'pos-t' : 'neg-t'}">${money(got - spent)}</b></div></div>
      <div class="card"><h3>✍️ Jugadores que has traído</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Temp.</th><th>Jugador</th><th>Procedencia</th><th class="num">Coste</th><th class="num">PJ</th><th class="num">G</th><th class="num">A</th><th class="num">Nota</th><th>Estado</th></tr></thead><tbody>${rows || '<tr><td colspan="9" class="muted">Todavía no has fichado a nadie.</td></tr>'}</tbody></table></div></div>`;
  }
  /** Asistencia de la liga (los partidos de los demás también se simulan). */
  function attendanceHTML(lid) {
    const rows = C.leagueAttendance(S, lid);
    const any = rows.some(r => r.n);
    return `<div class="card"><h3>🎟️ Asistencia media · ${esc(S.leagues[lid].name)}</h3>${any ? `<table class="tbl"><thead><tr><th>#</th><th>Club</th><th class="num">Media</th><th class="num">Récord</th><th class="num">Aforo</th><th>Ocupación</th></tr></thead><tbody>${rows.map((r, i) => `<tr class="${r.id === S.userTeamId ? 'me' : ''}"><td class="num">${i + 1}</td><td class="team-cell">${crest(team(r.id), 18)} ${esc(team(r.id).name)}</td><td class="num"><b>${r.avg.toLocaleString('es')}</b></td><td class="num muted">${r.max.toLocaleString('es')}</td><td class="num muted">${r.cap.toLocaleString('es')}</td><td>${bar(Math.round(r.occ * 100))} <small>${Math.round(r.occ * 100)}%</small></td></tr>`).join('')}</tbody></table>
      <p class="muted small">Depende de la reputación, la posición en la tabla, la racha, el rival y, en tu club, también de los precios, socios y el ánimo en redes.</p>` : '<p class="muted">Se registra a partir de la próxima jornada.</p>'}</div>`;
  }

  VIEWS.stats = () => {
    const tab = ui.statsTab || 'league';
    const tabs = `<div class="seg stats-tabs">${[['league', '🏟️ Liga'], ['squad', '👥 Mi plantilla'], ['attendance', '🎟️ Asistencia'], ['history', '📜 Histórico del club']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="stats-tab" data-v="${k}">${l}</button>`).join('')}</div>`;
    const t = me();
    if (tab === 'squad') {
      const comps = [...new Set(t.squad.flatMap(p => Object.keys(p.sc || {})))];
      const compName = k => S.cups?.[k]?.name || k;
      const sortK = ui.sqStatSort || 'g';
      const tot = p => { const c = Object.values(p.sc || {}); return { apps: p.s.apps + c.reduce((a, x) => a + x.apps, 0), g: p.s.g + c.reduce((a, x) => a + x.g, 0), a: p.s.a + c.reduce((a, x) => a + x.a, 0) }; };
      const list = t.squad.slice().sort((a, b) => sortK === 'rt' ? (b.s.apps ? b.s.rt / b.s.apps : 0) - (a.s.apps ? a.s.rt / a.s.apps : 0) : (tot(b)[sortK] ?? b.s[sortK]) - (tot(a)[sortK] ?? a.s[sortK]));
      const th = (k, l) => `<th class="num sortable ${sortK === k ? 'sorted' : ''}" data-act="sq-stat-sort" data-k="${k}">${l}</th>`;
      return `${tabs}<div class="card"><h3>Temporada ${S.season}/${String(S.season + 1).slice(2)} · todas las competiciones</h3><div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>Jugador</th><th>Pos</th>${th('apps', 'PJ')}${th('g', 'Goles')}${th('a', 'Asist.')}${th('rt', 'Nota liga')}${th('motm', 'MVP')}${th('cs', 'P. a cero')}<th class="num">🟨</th><th class="num">🟥</th><th class="num">Liga (PJ/G/A)</th>${comps.map(k => `<th class="num">${esc(compName(k))}</th>`).join('')}</tr></thead>
        <tbody>${list.map(p => { const T = tot(p); return `<tr data-act="player" data-id="${p.id}"><td class="name-cell"><span class="num-mini">${p.num ?? ''}</span> <b>${esc(p.name)}</b></td><td>${pos(p.pos)}</td><td class="num">${T.apps}</td><td class="num"><b>${T.g}</b></td><td class="num">${T.a}</td><td class="num">${avgRating(p)}</td><td class="num">${p.s.motm}</td><td class="num">${p.s.cs}</td><td class="num">${p.s.yc}</td><td class="num">${p.s.rc}</td><td class="num muted">${p.s.apps}/${p.s.g}/${p.s.a}</td>${comps.map(k => { const c = p.sc?.[k]; return `<td class="num muted">${c ? `${c.apps}/${c.g}/${c.a}` : '–'}</td>`; }).join('')}</tr>`; }).join('')}</tbody></table></div></div>`;
    }
    if (tab === 'history') return tabs + clubHistoryHTML(true);
    if (tab === 'attendance') { const lid = ui.statsLeague in S.leagues ? ui.statsLeague : S.userLeagueId; return tabs + leagueTabs('stats-league', lid) + attendanceHTML(lid); }
    const lid = ui.statsLeague in S.leagues ? ui.statsLeague : S.userLeagueId;
    const block = (title, field, fmt) => {
      const list = C.leagueLeaders(S, lid, field, 10);
      return `<div class="card"><h3>${title}</h3><table class="tbl compact">${list.map((x, i) => `<tr class="${x.team.id === S.userTeamId ? 'me' : ''}" data-act="player" data-id="${x.p.id}"><td class="num">${i + 1}</td><td class="name-cell"><b>${esc(x.p.name)}</b><br><small class="muted team-cell">${crest(x.team, 14)} ${esc(x.team.name)}</small></td><td class="num muted">${x.p.s.apps} PJ</td><td class="num"><b>${fmt ? fmt(x.value) : x.value}</b></td></tr>`).join('') || '<tr><td class="muted">Sin datos todavía.</td></tr>'}</table></div>`;
    };
    const row = C.computeTable(S, S.userLeagueId).find(r => r.id === t.id);
    const tot = t.squad.reduce((a, p) => ({ g: a.g + p.s.g, a: a.a + p.s.a, yc: a.yc + p.s.yc, rc: a.rc + p.s.rc }), { g: 0, a: 0, yc: 0, rc: 0 });
    const lgTable = C.computeTable(S, lid);
    const teamRank = (f, asc) => lgTable.slice().sort((a, b) => asc ? a[f] - b[f] : b[f] - a[f]).slice(0, 5);
    return `${tabs}${leagueTabs('stats-league', lid)}
      <div class="kpis">
        <div class="kpi"><small>Goles a favor</small><b>${row.gf}</b><span class="muted">${row.p ? (row.gf / row.p).toFixed(2) : 0} por partido</span></div>
        <div class="kpi"><small>Goles en contra</small><b>${row.ga}</b><span class="muted">${row.p ? (row.ga / row.p).toFixed(2) : 0} por partido</span></div>
        <div class="kpi"><small>Victorias</small><b>${row.w}</b><span class="muted">${row.p ? Math.round(row.w / row.p * 100) : 0}% de los partidos</span></div>
        <div class="kpi"><small>Tarjetas</small><b>🟨 ${tot.yc} · 🟥 ${tot.rc}</b><span class="muted">Asistencias del equipo: ${tot.a}</span></div>
      </div>
      <div class="grid stats-grid">
        ${block('⚽ Goleadores', 'g')}${block('🎯 Asistencias', 'a')}${block('⭐ Mejor nota media', 'rt', v => v.toFixed(2))}${block('🧤 Porterías a cero', 'cs')}${block('🏅 MVP del partido', 'motm')}${block('🟨 Tarjetas amarillas', 'yc')}
        <div class="card"><h3>🏟️ Equipos más goleadores</h3><table class="tbl compact">${teamRank('gf').map((r, i) => `<tr class="${r.id === S.userTeamId ? 'me' : ''}"><td class="num">${i + 1}</td><td class="team-cell">${crest(team(r.id), 18)} ${esc(team(r.id).name)}</td><td class="num"><b>${r.gf}</b></td></tr>`).join('')}</table></div>
        <div class="card"><h3>🧱 Defensas menos goleadas</h3><table class="tbl compact">${teamRank('ga', true).map((r, i) => `<tr class="${r.id === S.userTeamId ? 'me' : ''}"><td class="num">${i + 1}</td><td class="team-cell">${crest(team(r.id), 18)} ${esc(team(r.id).name)}</td><td class="num"><b>${r.ga}</b></td></tr>`).join('')}</table></div>
      </div>`;
  };

  /** Historia del club desde que llegaste: récord por competición, temporadas y máximos históricos. */
  function clubHistoryHTML(compact) {
    const u = S.user, at = u.allTime;
    const all = C.clubAllTime(S);
    const top = (k, n = 10, filter) => all.filter(filter || (() => true)).sort((a, b) => b[k] - a[k]).filter(x => x[k] > 0).slice(0, n);
    const lead = (title, k, unit) => `<div class="card"><h3>${title}</h3><table class="tbl compact">${top(k).map((x, i) => `<tr ${x.active ? `data-act="player" data-id="${x.id}"` : ''}><td class="num">${i + 1}</td><td><b>${esc(x.name)}</b> ${x.active ? '' : '<small class="muted">· ex</small>'}</td><td class="muted small">${x.from === x.to ? x.from : `${x.from}-${String(x.to).slice(2)}`}</td><td class="num"><b>${x[k]}</b> <small class="muted">${unit}</small></td></tr>`).join('') || '<tr><td class="muted">Sin datos todavía.</td></tr>'}</table></div>`;
    const pct = o => o.p ? Math.round(o.w / o.p * 100) : 0;
    const titles = (S.trophies || []).filter(x => x.teamId === S.userTeamId);
    const kp = at ? `<div class="kpis">
        <div class="kpi"><small>Partidos dirigidos</small><b>${at.p}</b><span class="muted">${at.w}V · ${at.d}E · ${at.l}D · ${pct(at)}% victorias</span></div>
        <div class="kpi"><small>Goles</small><b>${at.gf} : ${at.ga}</b><span class="muted">${(at.gf / Math.max(1, at.p)).toFixed(2)} a favor por partido</span></div>
        <div class="kpi"><small>En casa / fuera</small><b>${pct(at.home)}% · ${pct(at.away)}%</b><span class="muted">de victorias</span></div>
        <div class="kpi"><small>Títulos</small><b>${titles.length}</b><span class="muted">${S.history.length + 1} temporada(s)</span></div>
      </div>` : '<p class="banner b-gray">Las estadísticas históricas del club se registran desde esta versión: juega partidos y aparecerán aquí.</p>';
    const comps = at ? Object.entries(at.comp).sort((a, b) => b[1].p - a[1].p) : [];
    return `${kp}
      <div class="grid two">
        ${comps.length ? `<div class="card span2"><h3>🏆 Por competición</h3><table class="tbl compact"><thead><tr><th>Competición</th><th class="num">PJ</th><th class="num">V</th><th class="num">E</th><th class="num">D</th><th class="num">GF</th><th class="num">GC</th><th class="num">% V</th><th class="num">Títulos</th></tr></thead><tbody>
          ${comps.map(([k, o]) => `<tr><td>${esc(k)}</td><td class="num">${o.p}</td><td class="num">${o.w}</td><td class="num">${o.d}</td><td class="num">${o.l}</td><td class="num">${o.gf}</td><td class="num">${o.ga}</td><td class="num">${pct(o)}%</td><td class="num">${titles.filter(x => x.name === k).length || ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
        <div class="card span2"><h3>📅 Temporada a temporada</h3><table class="tbl compact"><thead><tr><th>Temporada</th><th>Liga</th><th class="num">Pos</th><th class="num">Pts</th><th class="num">V-E-D</th><th class="num">Goles</th><th>Máximo goleador</th><th>Mejor jugador</th><th>Títulos</th><th>Objetivo</th></tr></thead><tbody>
          ${S.history.slice().reverse().map(h => `<tr><td>${h.season}/${String(h.season + 1).slice(2)}</td><td>${esc(h.league)}</td><td class="num">${h.pos === 1 ? '🏆' : h.pos + 'º'}</td><td class="num">${h.pts}</td><td class="num">${h.w != null ? `${h.w}-${h.d}-${h.l}` : '–'}</td><td class="num">${h.gf != null ? `${h.gf}:${h.ga}` : '–'}</td><td>${h.top ? `${esc(h.top.name)} (${h.top.g})` : '–'}</td><td>${h.best ? `${esc(h.best.name)} (${h.best.rt})` : '–'}</td><td class="small">${(h.trophies || []).map(x => `🏆 ${esc(x)}`).join('<br>') || '–'}</td><td>${h.met ? '✅' : '❌'}</td></tr>`).join('') || '<tr><td colspan="10" class="muted">Primera temporada en curso.</td></tr>'}</tbody></table></div>
        ${lead('⚽ Máximos goleadores históricos', 'g', 'goles')}${lead('👕 Más partidos', 'apps', 'PJ')}${lead('🎯 Más asistencias', 'a', 'asist.')}${lead('🏅 Más veces MVP', 'motm', 'MVP')}
        ${compact ? '' : `<div class="card span2"><h3>✍️ Altas y bajas</h3><table class="tbl compact">${S.transfers.filter(x => x.to === me().name || x.from === me().name).reverse().map(x => `<tr><td>${x.to === me().name ? '🟢 Alta' : '🔴 Baja'}</td><td>${esc(x.name)}</td><td class="muted">${esc(x.to === me().name ? x.from : x.to)}</td><td class="muted">${x.s}/${String(x.s + 1).slice(2)}</td><td class="num">${x.loan ? `<span class="tag t-gray">Cesión</span>${x.fee ? ` ${money(x.fee)}` : ''}` : x.fee ? money(x.fee) : 'Libre'}</td></tr>`).join('') || '<tr><td class="muted">Sin movimientos.</td></tr>'}</table></div>`}
      </div>`;
  }

  const rewardTxt = r => [r?.budget ? `+${money(r.budget)}` : '', r?.conf ? `${r.conf > 0 ? '+' : ''}${r.conf} confianza` : '', r?.fans ? `+${r.fans} afición` : '', r?.prestige ? `+${r.prestige} prestigio` : ''].filter(Boolean).join(' · ');
  function goalRow(g) {
    const r = C.goalCheck(S, g, false);
    const st = g.status === 'done' ? '<span class="tag t-green">✔ Cumplido</span>' : g.status === 'failed' ? '<span class="tag t-red">✖ Fallado</span>' : '<span class="tag t-yellow">En curso</span>';
    return `<div class="goal ${g.status || ''}"><div><b>${esc(g.text)}</b><small class="muted">${esc(g.progress || r.progress || '')}</small></div>
      <div class="goal-side">${st}<small class="pos-t">🎁 ${rewardTxt(g.reward)}</small>${g.penalty ? `<small class="neg-t">Si falla: ${rewardTxt(g.penalty)}</small>` : ''}</div></div>`;
  }
  function goalsHTML() {
    const goals = S.user.goals || [];
    const board = goals.filter(g => !g.personal), mine = goals.filter(g => g.personal);
    const opts = C.personalGoalOptions(S).filter(o => !mine.some(g => g.id === o.id));
    const hist = (S.user.goalHistory || []).slice(-12).reverse();
    return `<div class="grid two">
      <div class="card"><h3>🏛️ Objetivos de la directiva</h3><p class="muted small">Si los cumples, premio en presupuesto y confianza. Si fallas, la directiva te lo tendrá en cuenta.</p>${board.map(goalRow).join('') || '<p class="muted">Sin objetivos.</p>'}</div>
      <div class="card"><h3>⭐ Objetivos personales <small class="muted">${mine.filter(g => !g.status).length}/3</small></h3><p class="muted small">Elige tus propios retos: dan prestigio, afición y un pequeño premio. Prestigio acumulado: <b>${S.user.prestige || 0}</b></p>
        ${mine.map(g => goalRow(g) + (g.status ? '' : `<button class="link small" data-act="goal-toggle" data-id="${g.id}">Quitar</button>`)).join('') || '<p class="muted small">Aún no has elegido ninguno.</p>'}
        ${opts.length && mine.filter(g => !g.status).length < 3 ? `<h4 style="margin-top:14px">Añadir un reto</h4><div class="goal-opts">${opts.map(o => `<button class="choice" data-act="goal-toggle" data-id="${o.id}"><b>${esc(o.text)}</b><small>🎁 ${rewardTxt(o.reward)}</small></button>`).join('')}</div>` : ''}</div>
      ${hist.length ? `<div class="card span2"><h3>📜 Temporadas anteriores</h3><table class="tbl compact">${hist.map(h => `<tr><td>${h.season}/${String(h.season + 1).slice(2)}</td><td>${h.personal ? '⭐' : '🏛️'} ${esc(h.text)}</td><td>${h.status === 'done' ? '✅' : '❌'}</td></tr>`).join('')}</table></div>` : ''}
    </div>`;
  }

  /** Salón de la fama: los jugadores más importantes de tu etapa en el club. */
  function hallOfFameHTML() {
    const all = C.clubAllTime(S).sort((a, b) => b.score - a.score);
    const inducted = all.filter(x => x.apps >= 60 || x.g >= 30 || x.titles >= 3 || x.score >= 180);
    const near = all.filter(x => !inducted.includes(x)).slice(0, 8);
    const card = (x, big) => `<div class="hof ${big ? 'big' : ''}" ${x.active ? `data-act="player" data-id="${x.id}"` : ''}>
        <div class="hof-num">${x.num ?? ''}</div><div class="hof-body"><b>${flag(x.nat)} ${esc(x.name)}</b><small class="muted">${POS_ES[x.pos] || x.pos} · ${x.from === x.to ? x.from : `${x.from}–${x.to}`} · ${x.active ? 'en el club' : `se fue (${esc(x.leftTo || 'salida')})`}</small>
        <div class="hof-stats"><span><b>${x.apps}</b>PJ</span><span><b>${x.g}</b>G</span><span><b>${x.a}</b>A</span><span><b>${x.motm}</b>MVP</span><span><b>${x.titles}</b>🏆</span><span><b>${x.peak}</b>pico</span></div></div>
        <div class="hof-score" title="Puntuación de leyenda">${x.score}</div></div>`;
    return `<p class="muted small">Entran en el Salón de la fama los jugadores con 60+ partidos, 30+ goles, 3+ títulos o una gran trayectoria (partidos, goles, asistencias, MVP y títulos) desde que llegaste al club.</p>
      ${inducted.length ? `<div class="hof-grid">${inducted.map((x, i) => card(x, i < 3)).join('')}</div>` : '<div class="card"><p class="muted">Todavía nadie ha entrado en el Salón de la fama. ¡Hacen falta leyendas!</p></div>'}
      ${near.length ? `<div class="card"><h3>🔜 Camino de la leyenda</h3><div class="hof-grid small">${near.map(x => card(x)).join('')}</div></div>` : ''}`;
  }

  // ── entrenamiento: plan semanal, enfoque, planes individuales y progreso
  function plannerHTML() {
    const t = me();
    const mdays = C.matchDays(S);
    return `<div class="card week-plan"><div class="card-head"><h3>🗓️ Semana del ${C.fmtDate(S, S.week, 0)} al ${C.fmtDate(S, S.week, 6)}</h3><span class="muted small">Preparación táctica acumulada: ${bar((S.user.tacPrep || 0) / 1.2 * 100)} · Físico medio ${Math.round(t.squad.reduce((a, p) => a + p.fit, 0) / t.squad.length)}%</span></div>
      <div class="days">${C.DAYS.map((dn, i) => {
        const m = mdays.find(f => f.day === i);
        const past = i < S.day, today = i === S.day;
        const dnum = C.dateOf(S, S.week, i).getUTCDate();
        if (m) { const opp = team(m.h === S.userTeamId ? m.a : m.h); return `<div class="day match ${past ? 'past' : ''} ${today ? 'today' : ''}"><b>${dn.slice(0, 3)} ${dnum}</b>${crest(opp, 30)}<small>${esc(m.compName)}</small><small class="muted">${m.h === S.userTeamId ? 'Local' : 'Visita'}${m.played ? ` · ${m.r.hg}-${m.r.ag}` : ''}</small></div>`; }
        const ses = S.user.plan[i] || 'rest', def = C.SESSIONS[ses];
        return `<div class="day ${past ? 'past' : ''} ${today ? 'today' : ''}"><b>${dn.slice(0, 3)} ${dnum}</b><span class="ses-ico">${def.icon}</span>
          ${past ? `<small>${def.label}</small>` : `<select class="ses-sel" data-day="${i}">${Object.entries(C.SESSIONS).map(([k, v]) => `<option value="${k}" ${k === ses ? 'selected' : ''}>${v.icon} ${v.label}</option>`).join('')}</select>`}</div>`;
      }).join('')}</div>
      <p class="muted small">${Object.values(C.SESSIONS).map(v => `${v.icon} <b>${v.label}</b>: ${v.desc}`).join(' · ')}</p></div>`;
  }
  VIEWS.training = () => {
    const tr = S.user.training;
    const t = me();
    const indiv = S.user.indiv || [];
    const focusInfo = { balanced: 'Progresión repartida entre toda la plantilla.', attack: 'Delanteros y extremos progresan más rápido.', defense: 'Defensas y porteros progresan más rápido.', fitness: 'Recuperación física +25% cada semana.', youth: 'Jugadores de 21 años o menos progresan mucho más.' };
    const cands = t.squad.filter(p => p.ovr < p.pot).sort((a, b) => (b.pot - b.ovr) - (a.pot - a.ovr) || a.age - b.age);
    const prog = t.squad.map(p => ({ p, d: p.ovr - (p.ovr0 ?? p.ovr) })).sort((a, b) => b.d - a.d || b.p.pot - b.p.ovr - (a.p.pot - a.p.ovr));
    const log = (S.user.growLog || []).slice(0, 12);
    return `${plannerHTML()}<div class="grid two">
      <div class="card"><h3>Enfoque del entrenamiento</h3>
        <div class="choice-grid">${Object.entries(C.TRAINING.focus).map(([k, l]) => `<button class="choice ${tr.focus === k ? 'on' : ''}" data-act="train-focus" data-k="${k}"><b>${{ balanced: '⚖️', attack: '⚔️', defense: '🛡️', fitness: '🔋', youth: '🌱' }[k]} ${l}</b><small>${focusInfo[k]}</small></button>`).join('')}</div>
        <h3 style="margin-top:20px">Intensidad</h3>
        <div class="seg full">${Object.entries(C.TRAINING.intensity).map(([k, v]) => `<button class="${tr.intensity === k ? 'on' : ''}" data-act="train-int" data-k="${k}">${v.label}</button>`).join('')}</div>
        <p class="muted small" style="margin-top:8px">Más intensidad = más progresión, pero menos recuperación física y más riesgo de lesión. Las sesiones Física, Técnica y Táctica del plan semanal son las que hacen progresar.</p>
      </div>
      <div class="card"><h3>🧠 Trabajo táctico</h3>
        <div class="choice-grid">${[['', '—', 'Ninguno', 'Sin trabajo específico.'], ['possession', '🎛️', 'Posesión', 'Más control del balón.'], ['attack', '⚔️', 'Ataque posicional', 'Generas más ocasiones.'], ['counter', '⚡', 'Contragolpe', 'Más contras peligrosas.'], ['setpieces', '🎯', 'Balón parado', 'Más y mejores faltas y córners.'], ['defense', '🛡️', 'Bloque defensivo', 'El rival genera menos.']].map(([k, ic, l, d]) => `<button class="choice ${(S.user.trainFocus || '') === k ? 'on' : ''}" data-act="tac-focus" data-k="${k}"><b>${ic} ${l}</b><small>${d}</small></button>`).join('')}</div>
        <p class="muted small">Solo tiene efecto en el partido si la semana incluye al menos una sesión <b>Táctica</b> (${(S.user.plan || []).includes('tactical') ? '✅ esta semana sí' : '⚠️ esta semana no hay'}).</p>
        <h3 style="margin-top:14px">🤝 Compenetración por formación</h3>
        <table class="tbl compact">${Object.keys(FORMATIONS).map(f => ({ f, v: C.familiarity(S, f) })).sort((a, b) => b.v - a.v).slice(0, 6).map(x => `<tr class="${x.f === S.user.formation ? 'me' : ''}"><td>${esc(x.f)}</td><td style="width:55%">${bar(x.v)}</td><td class="num">${x.v}%</td></tr>`).join('')}</table>
        <p class="muted small">Jugar y entrenar táctica con una formación la mecaniza (los jugadores rinden más). Cambiar a menudo baja el rendimiento.</p></div>
      <div class="card"><div class="card-head"><h3>🎯 Planes individuales <small class="muted">${indiv.length}/${C.MAX_INDIV}</small></h3></div>
        <p class="muted small">Hasta ${C.MAX_INDIV} jugadores con trabajo específico: progresan un 60% más rápido (también con hasta 31 años), pero se cansan algo más en cada sesión.</p>
        <div class="cand-list">${cands.slice(0, 14).map(p => `<div class="cand ${indiv.includes(p.id) ? 'sel' : ''}" data-act="indiv" data-id="${p.id}"><span class="num-mini">${p.num ?? ''}</span>${pos(p.pos)}<span class="nm">${esc(p.name)} <small class="muted">${p.age}a</small></span>${ovrBadge(p.ovr)}<small class="muted">→ ${p.pot}</small><span class="tag ${indiv.includes(p.id) ? 't-green' : 't-gray'}">${indiv.includes(p.id) ? '✔ Plan' : '+ Plan'}</span></div>`).join('')}</div>
      </div>
      <div class="card"><h3>📈 Progreso de la temporada</h3>
        <table class="tbl compact">${prog.slice(0, 12).map(({ p, d }) => `<tr data-act="player" data-id="${p.id}"><td>${pos(p.pos)}</td><td><b>${esc(p.name)}</b> ${indiv.includes(p.id) ? '🎯' : ''}</td><td class="num muted">${p.ovr0 ?? p.ovr}</td><td class="num">→ ${ovrBadge(p.ovr)}</td><td class="num ${d > 0 ? 'pos-t' : 'muted'}">${d > 0 ? '+' + d : '–'}</td><td style="width:80px">${bar((p.ovr / Math.max(p.pot, 1)) * 100)}</td><td class="num muted">${p.pot}</td></tr>`).join('')}</table></div>
      <div class="card"><h3>🆙 Últimas mejoras</h3>${log.length ? `<ul class="grow-log">${log.map(x => `<li><span class="pos-t">▲ ${x.ovr}</span> <b>${esc(x.name)}</b> <small class="muted">${C.fmtDate(S, x.w, Math.min(6, x.d ?? 0))} ${x.s}</small></li>`).join('')}</ul>` : '<p class="muted small">Aún no ha mejorado nadie esta temporada.</p>'}
        <h3 style="margin-top:14px">🔋 Estado físico</h3>
        <table class="tbl compact">${t.squad.slice().sort((a, b) => a.fit - b.fit).slice(0, 8).map(p => `<tr data-act="player" data-id="${p.id}"><td>${pos(p.pos)}</td><td>${esc(p.name)} ${status(p)}</td><td style="width:110px">${bar(p.fit)}</td><td class="num">${Math.round(p.fit)}%</td></tr>`).join('')}</table>
      </div>
    </div>`;
  };

  /** Banca: calificación, préstamos, deudas con plantilla y palancas para conseguir dinero. */
  function bankHTML() {
    const u = S.user, cr = C.creditRating(S);
    const loans = u.loans || [];
    const offers = C.loanOffers(S);
    const weeklyDebt = loans.reduce((a, l) => a + l.weekly, 0);
    const amounts = [...new Set(offers.map(o => o.amount))];
    const sel = ui.loanAmt && amounts.includes(ui.loanAmt) ? ui.loanAmt : amounts[0];
    const gc = { AAA: 't-green', AA: 't-green', A: 't-green', BBB: 't-yellow', BB: 't-yellow', B: 't-red', C: 't-red' }[cr.grade];
    return `<div class="card span2"><h3>🏦 Banco, deudas y financiación</h3>
      <div class="kpis small">
        <div class="kpi"><small>Calificación crediticia</small><b><span class="tag ${gc}" style="font-size:1em">${cr.grade}</span></b><span class="muted">${cr.score}/100</span></div>
        <div class="kpi"><small>Deuda total</small><b class="${cr.debt ? 'neg-t' : ''}">${money(cr.debt)}</b><span class="muted">${Math.round(cr.ratio * 100)}% de los ingresos anuales</span></div>
        <div class="kpi"><small>Cuotas semanales</small><b>${money(weeklyDebt)}</b></div>
        <div class="kpi"><small>Deuda con la plantilla</small><b class="${u.owed ? 'neg-t' : 'pos-t'}">${u.owed ? money(u.owed) : 'Al día ✅'}</b>${u.owed ? `<span class="neg-t">${u.owedWeeks} semana(s) sin pagar</span>` : ''}</div>
      </div>
      ${u.owed ? `<p class="banner b-red">⚠️ Debes ${money(u.owed)} en salarios. La moral cae cada semana; a las 3 semanas la plantilla amenaza con huelga y a las 6 la federación te prohíbe fichar.</p>` : ''}
      ${u.transferBan === S.season ? '<p class="banner b-red">⛔ Prohibición de fichar esta temporada por impagos.</p>' : ''}
      <div class="grid two">
        <div><h4>Préstamos activos</h4>${loans.length ? `<table class="tbl compact">${loans.map(l => `<tr><td><b>${esc(l.bank)}</b><br><small class="muted">${money(l.amount)} al ${(l.rate * 100).toFixed(1)}%</small></td><td class="num">${money(l.left)}<br><small class="muted">quedan ${l.leftWeeks} cuotas de ${money(l.weekly)}</small></td><td>${l.bank === 'Federación' ? '' : `<button class="hub-btn sm ghost" data-act="loan-repay" data-id="${l.id}">Cancelar</button>`}</td></tr>`).join('')}</table>` : '<p class="muted small">Sin préstamos.</p>'}
          <h4 style="margin-top:12px">Pedir un préstamo</h4>
          ${offers.length ? `<div class="seg">${amounts.map(a => `<button class="${a === sel ? 'on' : ''}" data-act="loan-amt" data-v="${a}">${money(a)}</button>`).join('')}</div>
          <table class="tbl compact">${offers.filter(o => o.amount === sel).map(o => `<tr><td>${esc(o.bank)}</td><td>${o.weeks} semanas</td><td class="num">${(o.rate * 100).toFixed(1)}%</td><td class="num">${money(o.weekly)}/sem<br><small class="muted">total ${money(o.total)}</small></td><td><button class="hub-btn sm" data-act="loan-take" data-a="${o.amount}" data-w="${o.weeks}">Firmar</button></td></tr>`).join('')}</table>
          <p class="muted small">Con mejor calificación, más dinero y menos interés. Los préstamos cuentan como deuda en el valor del club.</p>` : '<p class="banner b-red small">Con esta calificación ningún banco te presta. Reduce deudas o consigue ingresos.</p>'}</div>
        <div><h4>Otras vías para conseguir dinero</h4>${Object.entries(C.LEVERS).map(([k, l]) => { const q = C.leverQuote(S, k); return `<div class="fx ${q.ok ? '' : 'locked'}"><span class="fx-ico">${l.icon}</span><div><b>${esc(l.label)}</b><small>${esc(l.desc)}</small><small>💶 <b>+${money(q.amount)}</b> · a cambio: ${esc(q.cost)}</small>${q.ok ? `<button class="hub-btn sm ghost" data-act="lever" data-k="${k}">Aceptar</button>` : '<span class="tag t-gray">Ya usado</span>'}</div></div>`; }).join('')}</div>
      </div></div>`;
  }
  /** Gráfico semanal: barras de ingresos y gastos y la línea del presupuesto. */
  function finChart(hist) {
    const W = 760, H = 220, pad = 34, n = hist.length;
    const maxV = Math.max(1, ...hist.map(h => Math.max(h.inc, h.exp)));
    const bals = hist.map(h => h.bal), bMin = Math.min(...bals, 0), bMax = Math.max(...bals, 1);
    const bw = (W - pad * 2) / n;
    const y = v => H - 22 - v / maxV * (H - 50);
    const yb = v => H - 22 - (v - bMin) / Math.max(1, bMax - bMin) * (H - 50);
    const bars = hist.map((h, i) => {
      const x = pad + i * bw;
      return `<g><title>${C.fmtDate(S, h.w, 0)}: ingresos ${money(h.inc)} · gastos ${money(h.exp)} · neto ${money(h.inc - h.exp)} · presupuesto ${money(h.bal)}</title>
        <rect x="${x + bw * 0.12}" y="${y(h.inc)}" width="${bw * 0.36}" height="${H - 22 - y(h.inc)}" rx="2" fill="var(--h-green)" opacity=".85"/>
        <rect x="${x + bw * 0.52}" y="${y(h.exp)}" width="${bw * 0.36}" height="${H - 22 - y(h.exp)}" rx="2" fill="var(--h-red)" opacity=".85"/>
        ${n <= 16 || i % Math.ceil(n / 12) === 0 ? `<text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle" font-size="10" fill="currentColor" opacity=".6">${C.fmtDate(S, h.w, 0).replace(/^\S+ /, '')}</text>` : ''}</g>`;
    }).join('');
    const line = hist.map((h, i) => `${pad + i * bw + bw / 2},${yb(h.bal)}`).join(' ');
    return `<svg class="fin-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" width="100%" height="${H}">
      <text x="4" y="14" font-size="10" fill="currentColor" opacity=".6">${money(maxV)}</text>
      ${bars}<polyline points="${line}" fill="none" stroke="var(--h-yellow)" stroke-width="2.2"/>
      ${hist.map((h, i) => `<circle cx="${pad + i * bw + bw / 2}" cy="${yb(h.bal)}" r="2.6" fill="var(--h-yellow)"/>`).join('')}
    </svg><p class="muted small"><span style="color:var(--h-green)">■</span> Ingresos · <span style="color:var(--h-red)">■</span> Gastos · <span style="color:var(--h-yellow)">●</span> Presupuesto (${money(bMin)} – ${money(bMax)})</p>`;
  }
  VIEWS.finances = () => {
    const u = S.user, f = u.finances, t = me();
    const wages = C.wagesTotal(S);
    const hist = f.history.filter(h => h.s === S.season).slice(-30);
    const inc = Object.values(f.season.income).reduce((s, v) => s + v, 0), exp = Object.values(f.season.expense).reduce((s, v) => s + v, 0);
    const chart = hist.length ? finChart(hist) : '<p class="muted">Juega alguna jornada para ver la evolución.</p>';
    const wks = Math.max(1, hist.length);
    const list = (o, tot, cls) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="fin-share"><span class="bar"><i style="width:${Math.round(v / Math.max(1, tot) * 100)}%;background:var(${cls})"></i></span><small class="muted">${Math.round(v / Math.max(1, tot) * 100)}%</small></td><td class="num muted small">${money(Math.round(v / wks))}/sem</td><td class="num"><b>${money(v)}</b></td></tr>`).join('') || '<tr><td class="muted">—</td></tr>';
    const lastW = f.history.at(-1);
    const remaining = Math.max(0, (C.seasonLength ? C.seasonLength(S) : 30) - S.week);
    const avgNet = hist.length ? hist.reduce((a, h) => a + h.inc - h.exp, 0) / hist.length : 0;
    const pendingInst = (u.installments || []).reduce((a, i) => a + i.amount, 0);
    const proj = u.budget + avgNet * remaining - pendingInst;
    const est = C.matchdayEstimate(S);
    const wagePct = Math.min(100, wages / u.wageBudget * 100);
    return `<div class="kpis">
        <div class="kpi"><small>Presupuesto de fichajes</small><b class="${u.budget < 0 ? 'neg-t' : ''}">${money(u.budget)}</b></div>
        <div class="kpi"><small>Masa salarial</small><b>${money(wages)}</b><span class="muted">de ${money(u.wageBudget)}/sem · libre ${money(u.wageBudget - wages)}</span>${bar(100 - wagePct)}</div>
        <div class="kpi"><small>Ingresos temporada</small><b class="pos-t">${money(inc)}</b></div>
        <div class="kpi"><small>Gastos temporada</small><b class="neg-t">${money(exp)}</b><span class="muted">Balance ${money(inc - exp)}</span></div>
      </div>
      <div class="grid two">
        <div class="card span2"><h3>🎟️ Precios de entradas por sector</h3>
          <div class="sector-grid">${est.sectors.map(sec => `<div class="sector">
            <b>${sec.label}</b><small class="muted">${sec.cap.toLocaleString('es')} plazas · ${sec.reserved.toLocaleString('es')} de socios abonados</small>
            <label class="slider-row">€<input type="number" min="1" step="1" value="${u.prices[sec.key]}" data-price="${sec.key}" class="num-in"> <small class="muted">referencia €${C.refPrice(S, sec.key)}</small></label>
            ${bar(sec.occ * 100)} <small>${Math.round(sec.occ * 100)}% de ocupación · ${money(sec.sold * sec.price)}</small></div>`).join('')}</div>
          <div class="mult-row">${Object.entries(C.COMP_LABEL).map(([k, l]) => `<label>${l}: ×<input type="number" min="0.5" max="2.5" step="0.05" value="${u.priceMult[k]}" data-pmult="${k}" class="num-in sm"></label>`).join('')}
            <label class="check-row"><input type="checkbox" data-act-input="dynamic" ${u.dynamic ? 'checked' : ''}> Precio dinámico (sube en partidos grandes y baja en los menores)</label></div>
          <p class="muted small">Partido de liga estimado: <b>${est.att.toLocaleString('es')}</b> espectadores (${Math.round(est.occ * 100)}%) · Taquilla <b>${money(est.revenue)}</b> · Afición ${bar(u.fans)} <b>${Math.round(u.fans)}</b>/100. Precios altos dan más dinero, pero vacían la grada y enfadan a la afición.</p>
          ${(() => { const dp = C.demandParts(S, 'league', null); return `<p class="small">📣 Qué mueve la asistencia ahora: ${dp.parts.map(x => `<span class="chip ${x.v > 0.005 ? 'pos-t' : x.v < -0.005 ? 'neg-t' : ''}">${esc(x.label)} ${x.v > 0 ? '+' : ''}${Math.round(x.v * 100)}%</span>`).join(' ')} <button class="link" data-act="goto-attendance">Ver asistencia de la liga →</button></p>`; })()}
        </div>
        <div class="card span2"><h3>🎫 Socios</h3>
          <table class="tbl compact members"><thead><tr><th>Nivel</th><th>Ventajas</th><th class="num">Cuota mensual</th><th class="num">Socios</th><th class="num">Objetivo</th><th class="num">Ingreso/mes</th></tr></thead><tbody>
          ${Object.entries(C.TIERS).map(([k, def]) => { const tr = u.members.tiers[k]; const tgt = C.memberTarget(S, k); return `<tr><td><b>${def.label}</b></td><td class="muted small" style="white-space:normal">${def.perks}</td>
            <td class="num">€<input type="number" min="1" step="1" value="${tr.price}" data-mprice="${k}" class="num-in sm"> <small class="muted">ref. €${C.tierRef(S, k)}</small></td>
            <td class="num"><b>${tr.count.toLocaleString('es')}</b></td><td class="num ${tgt > tr.count ? 'pos-t' : tgt < tr.count ? 'neg-t' : ''}">${tgt.toLocaleString('es')}</td><td class="num">${money(tr.price * tr.count)}</td></tr>`; }).join('')}</tbody></table>
          <label class="slider-row">Descuento por pago anual: <b>${Math.round(u.members.discount * 100)}%</b><input type="range" min="0" max="0.4" step="0.01" value="${u.members.discount}" data-act-input="mdiscount"></label>
          <p class="muted small">Total: <b>${C.memberCount(S).toLocaleString('es')}</b> socios · ${Math.round(C.annualShare(S) * 100)}% paga la anualidad (cobrada al empezar cada temporada: ~${money(C.membersAnnual(S))}) y el resto paga cada mes (~${money(C.membersMonthly(S))} cada 4 semanas). El número de socios se acerca poco a poco al objetivo, que depende del precio, la afición y la reputación.</p>
        </div>
        <div class="card span2"><h3>🤝 Patrocinadores</h3>${(() => { const act = Object.values(u.sponsors).filter(Boolean); const wk = act.reduce((a, x) => a + x.weekly, 0); const sat = act.length ? Math.round(act.reduce((a, x) => a + (x.sat ?? 70), 0) / act.length) : 0;
          return `<div class="kpis small"><div class="kpi"><small>Ingreso fijo</small><b>${money(wk)}/sem</b><span class="muted">≈ ${money(wk * 40)} por temporada</span></div><div class="kpi"><small>Espacios ocupados</small><b>${act.length}/${Object.keys(C.SLOTS).length}</b></div><div class="kpi"><small>Satisfacción media</small><b class="${sat >= 65 ? 'pos-t' : sat < 35 ? 'neg-t' : ''}">${sat}%</b><span class="muted">resultados, afición y redes</span></div><div class="kpi"><small>Bonus cobrados</small><b>${money(f.season.income['Bonus de patrocinio'] || 0)}</b></div></div>`; })()}
          <div class="slot-grid">${Object.entries(C.SLOTS).map(([k, def]) => {
          const sp = u.sponsors[k], offers = u.sponsorOffers?.[k];
          return `<div class="slot"><div class="slot-top"><span>${def.icon}</span><b>${def.label}</b></div>
            ${sp ? `<p><b>${esc(sp.name)}</b> <span class="tag t-gray">${sp.type}</span></p><p class="small">💶 ${money(sp.weekly)}/sem · hasta ${sp.until}/${String(sp.until + 1).slice(2)}</p><p class="small">😊 Satisfacción ${bar(Math.round(sp.sat ?? 70))} <b>${Math.round(sp.sat ?? 70)}%</b></p>${sp.goal ? (() => { const g = C.sponsorGoalProgress(S, sp); return `<p class="small">🎯 Objetivo: ${esc(sp.goal.text)} → <b>${money(sp.goal.bonus)}</b> <span class="tag ${g?.ok ? 't-green' : 't-yellow'}">${esc(g?.text || '')}</span></p>`; })() : ''}<p class="muted small">${money(sp.weekly)}/sem${sp.win ? ` · +${money(sp.win)} por victoria` : ''}${sp.title ? ` · +${money(sp.title)} por título` : ''}${sp.continental ? ` · +${money(sp.continental)}/sem en torneos internacionales` : ''}${sp.merch ? ` · +${Math.round(sp.merch * 100)}% camisetas` : ''}</p><p class="muted small">Contrato hasta ${sp.until}/${String(sp.until + 1).slice(2)}</p>`
              : offers ? offers.map((o, i) => `<div class="sp-offer"><button class="choice" data-act="sponsor" data-slot="${k}" data-i="${i}"><b>${o.renewal ? '🔁 ' : ''}${esc(o.name)} · ${o.type} · ${o.years} año(s)${o.fansEffect ? ` <span class="tag ${o.fansEffect > 0 ? 't-green' : 't-red'}">${o.fansEffect > 0 ? '+' : ''}${o.fansEffect} afición</span>` : ''}</b><small>${money(o.weekly)}/sem${o.win ? ` · +${money(o.win)}/victoria` : ''}${o.title ? ` · +${money(o.title)}/título` : ''}${o.goal ? ` · 🎯 +${money(o.goal.bonus)} si ${esc(o.goal.text)}` : ''}</small><small>${o.desc}</small></button>
                ${o.negotiated ? '<small class="muted">Ya negociado</small>' : `<div class="sp-neg"><small class="muted">Pedir más:</small>${[0.05, 0.1, 0.2].map(pc => `<button class="hub-btn sm ghost" data-act="sp-neg" data-slot="${k}" data-i="${i}" data-p="${pc}">+${pc * 100}%</button>`).join('')}</div>`}</div>`).join('') : '<p class="muted small">Sin ofertas ahora.</p>'}
          </div>`; }).join('')}</div></div>
        ${bankHTML()}
        <div class="card"><h3>⚖️ Reparto del presupuesto</h3>
          <p class="muted small">Pasa dinero de fichajes a masa salarial o al revés (1 € semanal de salario = 30 € de fichajes).</p>
          <div class="btn-row">${[-50000, -10000, 10000, 50000].map(v => { const amt = Math.round(v * Math.max(0.2, u.revBase / 1e6)); return `<button class="hub-btn ghost sm" data-act="shift" data-v="${amt}">${amt > 0 ? '+' : '−'}${money(Math.abs(amt))}/sem salarios</button>`; }).join('')}</div>
          <p class="muted small" style="margin-top:8px">Margen salarial libre: <b>${money(u.wageBudget - wages)}/sem</b></p>
        </div>

        <div class="card"><h3>🧾 Pagos pendientes</h3>${(u.installments || []).length ? `<table class="tbl compact">${u.installments.map(i => `<tr><td>${esc(i.name)}</td><td class="num">${money(i.amount)}</td><td class="muted">${i.left} plazo(s) · próximo en ${Math.max(0, i.next - S.week)} sem.</td></tr>`).join('')}</table>` : '<p class="muted small">Sin fichajes a plazos.</p>'}
          <p class="muted small">Mantenimiento de instalaciones: <b>${money(C.facilityUpkeep(S))}/sem</b></p></div>
        <div class="card span2"><h3>🏗️ Instalaciones</h3><p class="muted small">${Object.entries(C.FACILITIES).map(([k, f]) => `${f.icon} ${f.label} <b>${u.facilities[k]}</b>/5`).join(' · ')}</p><button class="link" data-act="goto-facilities">Gestionar obras en Club → Instalaciones</button></div>
        <div class="card span2"><h3>📊 Ingresos y gastos por semana</h3>${chart}
          <div class="kpis small" style="margin-top:10px">
            <div class="kpi"><small>Media semanal</small><b class="${avgNet >= 0 ? 'pos-t' : 'neg-t'}">${avgNet >= 0 ? '+' : ''}${money(Math.round(avgNet))}</b></div>
            <div class="kpi"><small>Semanas que quedan</small><b>${remaining}</b></div>
            <div class="kpi"><small>Plazos por pagar</small><b>${money(pendingInst)}</b></div>
            <div class="kpi"><small>Proyección a fin de temporada</small><b class="${proj >= 0 ? 'pos-t' : 'neg-t'}">${money(Math.round(proj))}</b><span class="muted">si sigues al mismo ritmo</span></div>
          </div></div>
        ${lastW?.income ? `<div class="card span2"><h3>🧾 Última semana · ${C.fmtDate(S, lastW.w, 0)} – ${C.fmtDate(S, lastW.w, 6)}</h3><div class="grid two">
          <table class="tbl compact"><thead><tr><th>Ingresos</th><th class="num pos-t">${money(lastW.inc)}</th></tr></thead>${Object.entries(lastW.income).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${money(v)}</td></tr>`).join('')}</table>
          <table class="tbl compact"><thead><tr><th>Gastos</th><th class="num neg-t">${money(lastW.exp)}</th></tr></thead>${Object.entries(lastW.expense).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${money(v)}</td></tr>`).join('')}</table></div>
          <p class="muted small">Resultado de la semana: <b class="${lastW.inc - lastW.exp >= 0 ? 'pos-t' : 'neg-t'}">${money(lastW.inc - lastW.exp)}</b>. Las semanas con partido en casa dejan taquilla y bares; las de visitante cuestan viajes.</p></div>` : ''}
        <div class="card"><h3>💚 Ingresos de la temporada · ${money(inc)}</h3><table class="tbl compact fin-tbl">${list(f.season.income, inc, '--h-green')}</table></div>
        <div class="card"><h3>❤️ Gastos de la temporada · ${money(exp)}</h3><table class="tbl compact fin-tbl">${list(f.season.expense, exp, '--h-red')}</table></div>
      </div>`;
  };

  VIEWS.academy = () => {
    const tabs = `<div class="seg tabs">${[['youth', '🌱 Juveniles'], ['b', `🅱️ Filial${(S.user.bteam || []).length ? ` (${S.user.bteam.length})` : ''}`]].map(([k, l]) => `<button class="${(ui.acTab || 'youth') === k ? 'on' : ''}" data-act="ac-tab" data-k="${k}">${l}</button>`).join('')}</div>`;
    if (ui.acTab === 'b') return tabs + bTeamHTML();
    return tabs + youthHTML();
  };
  function bTeamHTML() {
    const b = C.bTeam(S), R = S.user.bres || {};
    const cands = me().squad.filter(p => p.age <= 23 && !p.loan).sort((x, y) => x.ovr - y.ovr);
    return `<div class="kpis small"><div class="kpi"><small>Plantilla de la filial</small><b>${b.length}/${C.B_MAX}</b><span class="muted">${b.length < 11 ? 'Completan juveniles e inferiores' : 'Juega cada semana'}</span></div>
        <div class="kpi"><small>Liga de reservas</small><b>${R.w || 0}G ${R.d || 0}E ${R.l || 0}P</b><span class="muted">${R.gf || 0}-${R.ga || 0} · ${(R.form || []).join('')}</span></div>
        <div class="kpi"><small>Último partido</small><b>${S.user.bLast ? `${S.user.bLast.gf}-${S.user.bLast.ga}` : '—'}</b></div></div>
      <p class="muted small">La filial sirve para que los jóvenes (hasta 23 años) jueguen cada semana y progresen más rápido que en el banquillo del primer equipo. Sus sueldos cuentan como gasto aparte.</p>
      <div class="grid two"><div class="card"><h3>🅱️ Filial</h3><table class="tbl compact"><thead><tr><th>Jugador</th><th>Pos</th><th class="num">Edad</th><th class="num">Media</th><th class="num">Pot</th><th class="num">PJ</th><th class="num">G</th><th class="num">Nota</th><th></th></tr></thead><tbody>
        ${b.slice().sort((x, y) => y.ovr - x.ovr).map(p => `<tr><td><b>${esc(p.name)}</b></td><td>${pos(p.pos)}</td><td class="num">${p.age}</td><td class="num">${ovrBadge(p.ovr)}</td><td class="num muted">${p.pot}</td><td class="num">${p.bs?.apps || 0}</td><td class="num">${p.bs?.g || 0}</td><td class="num">${p.bs?.apps ? (p.bs.rt / p.bs.apps).toFixed(1) : '–'}</td><td><button class="hub-btn sm" data-act="b-up" data-id="${p.id}">⬆️ Primer equipo</button></td></tr>`).join('') || '<tr><td colspan="9" class="muted">Vacía. Baja jóvenes del primer equipo o sube juveniles.</td></tr>'}</tbody></table></div>
      <div class="card"><h3>⬇️ Bajar desde el primer equipo</h3><table class="tbl compact">${cands.map(p => `<tr><td>${pos(p.pos)} ${esc(p.name)}</td><td class="num">${p.age}</td><td class="num">${ovrBadge(p.ovr)}</td><td class="num muted">${p.s.apps} PJ</td><td><button class="hub-btn sm ghost" data-act="b-down" data-id="${p.id}">A la filial</button></td></tr>`).join('') || '<tr><td class="muted">No hay jugadores de 23 años o menos.</td></tr>'}</table></div></div>`;
  }
  function youthHTML() {
    const u = S.user, ac = u.academy || [];
    const lvl = u.facilities.academy;
    const first = u.acadFirst || [];
    const sortK = ui.acSort || 'pot';
    const list = ac.slice().sort((a, b) => sortK === 'ovr' ? b.ovr - a.ovr : sortK === 'age' ? a.age - b.age : sortK === 'form' ? ((b.ys?.apps ? b.ys.rt / b.ys.apps : 0) - (a.ys?.apps ? a.ys.rt / a.ys.apps : 0)) : C.potRange(S, b)[1] - C.potRange(S, a)[1]);
    const gems = ac.filter(y => C.potRange(S, y)[1] >= 80).length;
    const th = (k, l) => `<th class="num sortable ${sortK === k ? 'sorted' : ''}" data-act="ac-sort" data-k="${k}">${l}</th>`;
    return `<div class="kpis">
        <div class="kpi"><small>Nivel de la cantera</small><b>${'★'.repeat(lvl)}${'☆'.repeat(5 - lvl)}</b><span class="muted">${3 + lvl} juveniles por generación</span></div>
        <div class="kpi"><small>Juveniles</small><b>${ac.length}</b><span class="muted">${ac.filter(y => y.pro).length} con contrato profesional</span></div>
        <div class="kpi"><small>Joyas (pot. 80+)</small><b>${gems}</b></div>
        <div class="kpi"><small>Coste semanal</small><b>${money(Math.round(u.revBase * (0.006 + lvl * 0.002 + C.ACAD_SCOUT[u.acadScout || 'local'].cost)))}</b><span class="muted">cantera y ojeo</span></div>
      </div>
      <div class="grid two">
        <div class="card"><h3>🎯 Enfoque del trabajo juvenil</h3><div class="seg full">${Object.entries(C.ACAD_FOCUS).map(([k, l]) => `<button class="${(u.acadFocus || 'balanced') === k ? 'on' : ''}" data-act="ac-set" data-k="focus" data-v="${k}">${l}</button>`).join('')}</div>
          <p class="muted small">Los juveniles de las posiciones del enfoque progresan más rápido; el resto, algo más lento.</p></div>
        <div class="card"><h3>🔭 Red de ojeo juvenil</h3><div class="seg full">${Object.entries(C.ACAD_SCOUT).map(([k, v]) => `<button class="${(u.acadScout || 'local') === k ? 'on' : ''}" data-act="ac-set" data-k="scout" data-v="${k}" title="${esc(v.desc)}">${v.label}</button>`).join('')}</div>
          <p class="muted small">${esc(C.ACAD_SCOUT[u.acadScout || 'local'].desc)} Afecta a la próxima generación y a las pruebas.</p>
          <button class="hub-btn sm ${u.tryouts === S.season ? 'ghost' : ''}" data-act="ac-tryouts" ${u.tryouts === S.season ? 'disabled' : ''}>🔍 Pruebas de captación (${money(Math.round(u.revBase * 0.12))})${u.tryouts === S.season ? ' · hechas' : ''}</button></div>
      </div>
      <p class="muted small">🏋️ Hasta ${C.MAX_ACAD_FIRST} juveniles pueden entrenar con el primer equipo (progresan +60%). Los que cumplen 19 sin contrato profesional se marchan a final de temporada. El potencial es una estimación que se afina con el tiempo y con el nivel de la cantera.</p>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Juvenil</th><th>Pos</th>${th('age', 'Edad')}${th('ovr', 'Media')}${th('pot', 'Potencial')}<th class="num">Progreso</th>${th('form', 'Sub-19')}<th></th></tr></thead><tbody>
      ${list.map(y => { const [lo, hi] = C.potRange(S, y); const d = y.ovr - (y.ovrIn ?? y.ovr); const ys = y.ys || {}; return `<tr><td class="name-cell">${flag(y.nat)} <b>${esc(y.name)}</b> ${y.pro ? '<span class="tag t-green">pro</span>' : ''}${first.includes(y.id) ? ' <span class="tag t-yellow">1er equipo</span>' : ''}</td><td>${pos(y.pos)}</td><td class="num">${y.age}</td><td class="num">${ovrBadge(y.ovr)}</td>
        <td class="num"><span class="ovr ${ovrClass(hi)}">${lo === hi ? hi : `${lo}–${hi}`}</span> ${hi >= 85 ? '💎' : hi >= 78 ? '⭐' : ''}</td>
        <td class="num ${d > 0 ? 'pos-t' : 'muted'}">${d > 0 ? `+${d}` : '—'}</td>
        <td class="num small">${ys.apps ? `${ys.apps} PJ · ${ys.g} G · ${(ys.rt / ys.apps).toFixed(1)}` : '<span class="muted">—</span>'}</td>
        <td class="btn-row"><button class="hub-btn sm" data-act="promote" data-id="${y.id}" ${y.age < 16 ? 'disabled title="Debe tener 16 años"' : ''}>⬆️ Subir</button><button class="hub-btn sm ghost" data-act="b-youth" data-id="${y.id}" ${y.age < 16 ? 'disabled' : ''}>🅱️ Filial</button><button class="hub-btn sm ghost" data-act="ac-first" data-id="${y.id}">${first.includes(y.id) ? '↩️ Al sub-19' : '🏋️ Con el 1er equipo'}</button>${y.pro ? '' : `<button class="hub-btn sm ghost" data-act="ac-pro" data-id="${y.id}">✍️ Contrato pro</button>`}<button class="hub-btn sm ghost danger" data-act="release-youth" data-id="${y.id}">✕</button></td></tr>`; }).join('') || '<tr><td colspan="8" class="muted center">No hay juveniles. Haz pruebas de captación o espera a la próxima generación.</td></tr>'}
      </tbody></table></div>`;
  };

  VIEWS.club = () => {
    const t = me(), u = S.user;
    const titles = S.history.filter(h => h.pos === 1).length;
    const value = t.squad.reduce((a, p) => a + p.value, 0);
    const wages = C.wagesTotal(S);
    const age = (t.squad.reduce((a, p) => a + p.age, 0) / t.squad.length).toFixed(1);
    const nats = {}; t.squad.forEach(p => nats[p.nat] = (nats[p.nat] || 0) + 1);
    const conf = u.confHistory || [];
    const spark = conf.length > 1 ? `<svg viewBox="0 0 ${conf.length - 1} 100" preserveAspectRatio="none" class="spark"><polyline fill="none" stroke="var(--h-green)" stroke-width="2" vector-effect="non-scaling-stroke" points="${conf.map((v, i) => `${i},${100 - v}`).join(' ')}"/></svg>` : '<p class="muted small">Sin datos todavía.</p>';
    const scorers = t.squad.filter(p => p.s.g).sort((a, b) => b.s.g - a.s.g).slice(0, 5);
    const rec = u.records || {};
    const cap = t.squad.find(p => p.id === u.captain);
    const tab = ui.clubTab || 'summary';
    const tabs = `<div class="seg club-tabs">${[['summary', '🏛️ Resumen'], ['board', '🏛️ Directiva'], ['staff', '👔 Cuerpo técnico'], ['story', '📖 Historia del club'], ['signings', '✍️ Mis fichajes'], ['goals', '🎯 Objetivos'], ['facilities', '🏗️ Instalaciones'], ['history', '📜 Mi etapa'], ['hof', '🌟 Salón de la fama']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="club-tab" data-v="${k}">${l}</button>`).join('')}</div>`;
    const kits = ['home', 'away', 'third'].map(sl => kitImg(t.id, sl, 76)).filter(Boolean).join('');
    const hero = `<div class="club-hero card">${crest(t, 96)}<div><h2>${esc(t.name)}</h2><p class="muted">${esc(S.leagues[S.userLeagueId].name)} · ${esc(t.stadium.name)} (${C.capacity(S).toLocaleString('es')}) · Reputación ${'★'.repeat(t.rep)}${'☆'.repeat(5 - t.rep)}</p>
      <p>Mánager: <b>${esc(S.metadata.managerName)}</b> · Temporadas: <b>${S.history.length + 1}</b> · Títulos: <b>${(S.trophies || []).filter(x => x.teamId === S.userTeamId).length}</b> · Capitán: <b>${cap ? esc(cap.name) : '—'}</b></p></div>${kits ? `<div class="club-kits">${kits}</div>` : ''}</div>${tabs}`;
    if (tab === 'facilities') return hero + facilitiesHTML();
    if (tab === 'hof') return hero + hallOfFameHTML();
    if (tab === 'story') return hero + clubStoryHTML();
    if (tab === 'staff') return hero + staffHTML();
    if (tab === 'board') return hero + boardHTML();
    if (tab === 'signings') return hero + mySigningsHTML();
    if (tab === 'goals') return hero + goalsHTML();
    if (tab === 'history') return hero + `<div class="grid two"><div class="card"><h3>🏅 Récords de tu etapa</h3>
          <p>Mayor goleada: <b>${rec.bigWin ? esc(rec.bigWin.label) : '—'}</b></p><p>Peor derrota: <b>${rec.bigLoss ? esc(rec.bigLoss.label) : '—'}</b></p>
          <p>Racha sin perder: <b>${rec.unbeaten || 0}</b> (mejor: ${rec.bestUnbeaten || 0})</p></div>
        <div class="card"><h3>📈 Confianza de la directiva</h3>${spark}<p class="muted small">Objetivo: ${esc(u.objective.text)}</p></div></div>` + clubHistoryHTML(false);
    return hero + `
      ${(() => { const tr = (S.trophies || []).filter(x => x.teamId === S.userTeamId); return `<div class="card trophy-cabinet"><h3>🏆 Vitrina</h3>${tr.length ? `<div class="cabinet">${tr.map(x => `<div class="trophy-item"><span>🏆</span><b>${esc(x.name)}</b><small>${x.season}/${String(x.season + 1).slice(2)}</small></div>`).join('')}</div>` : '<p class="muted small">Todavía no hay títulos. ¡A por ellos!</p>'}</div>`; })()}
      ${(() => { const cv = C.clubValue(S); const hist = (S.user.finances.history || []).filter(h => h.cv); const first = hist[0]?.cv, d = first ? cv.total - first : 0;
        const parts = [['⚽ Plantilla', cv.squad], ['🏟️ Estadio', cv.stadium], ['✨ Marca', cv.brand], ['🏗️ Instalaciones', cv.facilities], ['💶 Caja', cv.cash]];
        const pts = hist.slice(-30).map(h => h.cv), mn = Math.min(...pts, cv.total), mx = Math.max(...pts, cv.total);
        return `<div class="card club-value"><div class="card-head"><h3>💎 Valor del club · ${money(cv.total)}</h3>${first ? `<span class="${d >= 0 ? 'pos-t' : 'neg-t'}">${d >= 0 ? '▲' : '▼'} ${money(Math.abs(d))} desde que se registra</span>` : ''}</div>
          <div class="cv-bar">${parts.map(([l, v], i) => `<i style="width:${Math.max(1, v / Math.max(1, cv.total + cv.debt) * 100)}%;background:hsl(${150 + i * 45} 60% 45%)" title="${l}: ${money(v)}"></i>`).join('')}</div>
          <div class="cv-legend">${parts.map(([l, v], i) => `<span><i style="background:hsl(${150 + i * 45} 60% 45%)"></i>${l} <b>${money(v)}</b></span>`).join('')}${cv.debt ? `<span class="neg-t">🧾 Deuda por plazos −${money(cv.debt)}</span>` : ''}</div>
          ${pts.length > 2 ? `<svg viewBox="0 0 ${pts.length - 1} 100" preserveAspectRatio="none" class="spark"><polyline fill="none" stroke="var(--h-green)" stroke-width="2" vector-effect="non-scaling-stroke" points="${pts.map((v, i) => `${i},${100 - (v - mn) / Math.max(1, mx - mn) * 90 - 5}`).join(' ')}"/></svg>` : ''}</div>`; })()}
      <div class="kpis">
        <div class="kpi"><small>Valor de la plantilla</small><b>${money(value)}</b></div>
        <div class="kpi"><small>Masa salarial</small><b>${money(wages)}</b><span class="muted">por semana</span></div>
        <div class="kpi"><small>Edad media</small><b>${age}</b><span class="muted">${t.squad.length} jugadores · ${Object.keys(nats).length} nacionalidades</span></div>
        <div class="kpi"><small>Afición</small><b>${Math.round(u.fans)}/100</b>${bar(u.fans)}</div>
        <div class="kpi"><small>Confianza directiva</small><b>${u.boardConf}%</b>${bar(u.boardConf)}</div>
      </div>
      <div class="grid two">
        <div class="card"><h3>📈 Confianza de la directiva</h3>${spark}<p class="muted small">Objetivo: ${esc(u.objective.text)}</p></div>
        <div class="card"><h3>🏗️ Instalaciones</h3><table class="tbl compact">${Object.entries(C.FACILITIES).map(([k, f]) => `<tr><td>${f.icon} ${f.label}</td><td><div class="lvl">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= u.facilities[k] ? 'on' : ''}"></i>`).join('')}</div></td><td class="muted small">${u.upgrades.find(x => x.type === k) ? '🚧 En obras' : ''}</td></tr>`).join('')}</table><button class="link" data-act="club-tab" data-v="facilities">Mejorar instalaciones →</button></div>
        <div class="card"><h3>🏅 Récords de tu etapa</h3>
          <p>Mayor goleada: <b>${rec.bigWin ? esc(rec.bigWin.label) : '—'}</b></p>
          <p>Peor derrota: <b>${rec.bigLoss ? esc(rec.bigLoss.label) : '—'}</b></p>
          <p>Racha sin perder: <b>${rec.unbeaten || 0}</b> (mejor: ${rec.bestUnbeaten || 0})</p></div>
        <div class="card"><h3>⚽ Goleadores de la temporada</h3><table class="tbl compact">${scorers.map(p => `<tr data-act="player" data-id="${p.id}"><td>${esc(p.name)}</td><td class="num">${p.s.g} goles</td><td class="num muted">${p.s.apps} PJ</td></tr>`).join('') || '<tr><td class="muted">Aún sin goles.</td></tr>'}</table></div>
        <div class="card"><h3>🌍 Nacionalidades</h3><p>${Object.entries(nats).sort((a, b) => b[1] - a[1]).map(([n, c]) => `<span class="chip">${flag(n)} ${c}</span>`).join(' ')}</p></div>
      </div>`;
  };

  function facilitiesHTML() {
    const u = S.user;
    return `<div class="banner b-gray">💶 Presupuesto de fichajes: <b>${money(u.budget)}</b> · Mantenimiento actual: <b>${money(C.facilityUpkeep(S))}/sem</b> · Las obras se pagan del presupuesto de fichajes y cada nivel sube el mantenimiento.</div>
      <div class="fac-grid big">${Object.entries(C.FACILITIES).map(([k, fac]) => {
        const lvl = u.facilities[k], c = C.facilityCost(S, k), work = u.upgrades.find(x => x.type === k);
        const now = C.facilityEffect(S, k, lvl), next = lvl < 5 ? C.facilityEffect(S, k, lvl + 1) : null;
        const total = work ? (work.total || work.weeks) : 0;
        return `<div class="fac card"><div class="fac-top"><span class="fac-ico">${fac.icon}</span><div><b>${fac.label}</b><div class="lvl">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= lvl ? 'on' : work && i === lvl + 1 ? 'wip' : ''}"></i>`).join('')}</div><small class="muted">Nivel ${lvl}/5</small></div></div>
          <p class="muted small">${fac.desc}</p>
          <div class="fac-eff"><div><small>Ahora</small><b>${now}</b></div>${next ? `<span>→</span><div><small>Nivel ${lvl + 1}</small><b class="pos-t">${next}</b></div>` : ''}</div>
          ${work ? `<div class="fac-work"><span class="tag t-yellow">🚧 En obras · faltan ${work.weeks} sem.</span><div class="meter"><span style="width:${Math.round((1 - work.weeks / total) * 100)}%;background:var(--h-yellow)"></span></div>
              ${!work.rushed && work.weeks > 1 ? `<button class="hub-btn sm ghost" data-act="rush" data-k="${k}">⏩ Acelerar obras · ${money(C.rushCost(S, k))}</button><small class="muted">Turnos extra: lo que queda se reduce a la mitad.</small>` : work.rushed ? '<small class="muted">Obras aceleradas.</small>' : ''}</div>`
            : c ? `<button class="hub-btn sm ${u.budget < c.cost ? 'ghost' : ''}" data-act="upgrade" data-k="${k}">Mejorar a nivel ${lvl + 1} · ${money(c.cost)}</button><small class="muted">${c.weeks} semanas de obras · +${money(c.upkeep)}/sem de mantenimiento</small>` : '<span class="tag t-green">Nivel máximo</span>'}
          <div class="fac-extras"><small class="muted">Proyectos</small>${Object.entries(C.EXTRAS).filter(([, x]) => x.fac === k).map(([id, x]) => {
            const built = u.extras?.[id], wk = (u.extraWork || []).find(w => w.id === id), locked = lvl < x.req, cost = C.extraCost(S, id);
            return `<div class="fx ${built ? 'built' : locked ? 'locked' : ''}"><span class="fx-ico">${x.icon}</span><div><b>${esc(x.label)}</b><small>${esc(x.desc)}</small>
              ${built ? '<span class="tag t-green">✅ Construido</span>' : wk ? `<span class="tag t-yellow">🚧 ${wk.weeks} sem.</span><div class="meter"><span style="width:${Math.round((1 - wk.weeks / wk.total) * 100)}%;background:var(--h-yellow)"></span></div>` : locked ? `<span class="tag t-gray">🔒 Requiere nivel ${x.req}</span>` : `<button class="hub-btn sm ${u.budget < cost ? 'ghost' : ''}" data-act="extra" data-k="${id}">Construir · ${money(cost)} · ${x.weeks} sem.</button>`}</div></div>`;
          }).join('')}</div>
        </div>`;
      }).join('')}</div>`;
  }

  /** Pide a la IA comentarios de varios perfiles para una publicación del club. */
  const TOPIC_DESC = { fichaje: 'fichaje cerrado del club', venta: 'venta de un jugador del club', oferta: 'oferta de otro club por un jugador del club', rumor_fichaje: 'filtración de que el club negocia un fichaje',
    mercado: 'fichaje de otro club (mercado)', destitucion: 'destitución de un entrenador', estadistica: 'dato estadístico', victoria: 'victoria del club', derrota: 'derrota del club', empate: 'empate del club' };
  const AUTO_SITS = ['fichaje', 'venta', 'oferta', 'rumor_fichaje', 'destitucion'];
  /** IA automática para las noticias importantes (como mucho 2 por semana). */
  async function autoNewsAI() {
    if (!ui.ai.enabled || !S.user.autoNewsAI || ui.aiBusy) return;
    const key = `${S.season}:${S.week}`;
    S.user.autoNewsDone ||= {};
    const done = S.user.autoNewsDone[key] || 0;
    const todo = (S.social || []).filter(p => AUTO_SITS.includes(p.situation) && !p.ai && !p.aiTried && p.s === S.season && p.w >= S.week - 1).slice(0, Math.max(0, 2 - done));
    for (const p of todo) {
      p.aiTried = true;
      S.user.autoNewsDone[key] = (S.user.autoNewsDone[key] || 0) + 1;
      await aiComments(p.id);
    }
  }

  /** Feed semanal con IA: varias publicaciones con comentarios (una llamada por semana). */
  async function aiFeed(force) {
    if (!ui.ai.enabled || (!S.user.aiFeed && !force) || ui.aiBusy) return;
    const key = `${S.season}:${S.week}`;
    if (!force && S.user.aiFeedDone === key) return;
    S.user.aiFeedDone = key;
    ui.aiBusy = true; ui.aiFeedBusy = true; if (view === 'social') render();
    try {
      const accounts = C.feedAccounts(S);
      const names = me().squad.map(p => p.name);
      const data = await aiPost('/api/ai/feed', { club: me().name, context: { ...C.aiContext(S), manager: S.metadata.managerName }, events: C.weekEvents(S), accounts, names, count: 5 });
      const n = C.applyAIFeed(S, data, accounts);
      save();
      toast(`🤖 ${n} publicaciones nuevas en tu red`, 'ok');
    } catch (e) { toast('⚠️ ' + esc(e.message), 'error'); }
    ui.aiBusy = false; ui.aiFeedBusy = false; if (view === 'social') render();
  }

  async function aiComments(postId) {
    const po = (S.social || []).find(x => x.id === postId);
    if (!po) return;
    ui.aiPending = postId; if (view === 'social') render();
    try {
      const res = await fetch('/api/ai/comments', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ club: me().name, post: { author: po.author, text: po.text, kind: po.kind || 'club', official: po.kind === 'club', situation: po.situation, subject: po.subject, topic: TOPIC_DESC[po.situation] }, context: C.aiContext(S), personas: C.commentersFor(S, 8, po.text) }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error de la IA');
      const rx = C.applyAIComments(S, postId, data);
      save();
      toast(`🤖 ${esc(rx?.summary || 'La afición ha reaccionado.')}`, rx && rx.sentiment < -0.2 ? 'error' : 'ok');
    } catch (e) { toast('⚠️ ' + esc(e.message), 'error'); }
    ui.aiPending = null;
    if (view === 'social') render();
  }
  /** Genera un abanico de respuestas para todas las situaciones (una llamada por situación). */
  async function aiExpandBank() {
    const st = await fetch('/api/ai/bank/stats').then(r => r.json()).catch(() => null);
    if (!st) return toast('⚠️ No se pudo leer el banco', 'error');
    ui.aiBusy = true;
    const lg = S.leagues[S.userLeagueId];
    let added = 0;
    const all = [];
    for (let i = 0; i < st.situations.length; i++) {
      const sit = st.situations[i];
      ui.aiExpand = `${i + 1}/${st.situations.length}: ${sit.replace('_', ' ')}`; if (view === 'social') render();
      try {
        const res = await fetch('/api/ai/bank/expand', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ situation: sit, country: lg.country, league: lg.name, perType: 4 }) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error de la IA');
        added += data.added; all.push(...data.entries);
      } catch (e) { toast('⚠️ ' + esc(e.message), 'error'); break; }
    }
    const b = await fetch('/api/ai/bank?club=' + encodeURIComponent(me().name)).then(r => r.json()).catch(() => null);
    if (b) C.setAIBank(b.entries);
    ui.bankStats = await fetch('/api/ai/bank/stats').then(r => r.json()).catch(() => null);
    ui.aiBusy = false; ui.aiExpand = null;
    toast(`📚 Banco ampliado: +${added} respuestas nuevas.`, 'ok');
    if (view === 'social') render();
  }

  const aiPost = async (path, body) => {
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error de la IA');
    return data;
  };

  /** El perfil al que respondió el club contesta (con IA). */
  async function aiThread(postId, replyId) {
    const po = (S.social || []).find(x => x.id === postId);
    const r = C.findComment(po, replyId);
    if (!r?.answer) return;
    const key = `${postId}-${replyId}`;
    const pe = (S.personas || []).find(x => x.id === r.personaId);
    const comment = { id: r.personaId || 'anon', handle: r.handle.replace('@', ''), type: r.type, attitude: Math.round(pe?.attitude ?? 0), personality: pe?.personality, style: pe?.style, text: r.text };
    const others = C.commentersFor(S, 6).filter(o => o.id !== comment.id).slice(0, 4);
    ui.threadPending = key; if (view === 'social') render();
    try {
      const data = await aiPost('/api/ai/thread', { club: me().name, context: C.aiContext(S), post: po.text, comment, reply: r.answer.text, others });
      if (!r.personaId) data.replies = data.replies.filter(x => x.personaId !== 'anon');
      const rx = C.applyThreadAI(S, postId, replyId, data);
      save();
      toast(`🤖 ${esc(rx?.summary || 'Te han respondido.')}`, (rx?.attitudeDelta || 0) < 0 ? 'error' : 'ok');
    } catch (e) { toast('⚠️ ' + esc(e.message), 'error'); }
    ui.threadPending = null;
    if (view === 'social') render();
  }

  /** Rueda de prensa generada por la IA, con respuestas sugeridas o escritas. */
  async function aiPressModal(phase, oppId, report, onDone) {
    const ov = $('#ls-overlay');
    ov.hidden = false;
    ov.innerHTML = `<div class="card ov-card"><h2>🎤 Rueda de prensa</h2><p class="muted">⏳ Los periodistas preparan sus preguntas…</p></div>`;
    const t = me();
    const players = t.squad.slice().sort((a, b) => b.ovr - a.ovr).slice(0, 8).map(p => ({ name: p.name, pers: C.persOf(p), form: p.form?.length ? (p.form.reduce((a, b) => a + b, 0) / p.form.length).toFixed(1) : 'sin datos' }));
    const ctx = { ...C.aiContext(S), opponent: team(oppId)?.name };
    if (report) ctx.result = `${team(report.h).name} ${report.hg}-${report.ag} ${team(report.a).name}`;
    let qs;
    try { qs = (await aiPost('/api/ai/press', { club: t.name, phase, context: ctx, players })).questions; }
    catch (e) { toast('⚠️ ' + esc(e.message) + ' Uso la rueda de prensa normal.', 'error'); return pressModal(C.pressConference(S, phase, { oppId, report }), onDone); }
    let i = 0;
    const notes = [];
    const draw = (note) => {
      if (i >= qs.length) {
        ov.innerHTML = `<div class="card ov-card"><h2>🎤 Rueda de prensa terminada</h2>${notes.map(n => `<p class="banner b-gray">${n}</p>`).join('')}<div class="pcard-actions"><button class="hub-btn" id="pr-done">Volver</button></div></div>`;
        $('#pr-done').onclick = () => { ov.hidden = true; save(); onDone && onDone(); };
        return;
      }
      const q = qs[i];
      const pl = q.player && t.squad.find(p => p.name === q.player);
      ov.innerHTML = `<div class="card ov-card"><h2>🎤 Rueda de prensa <span class="muted small">${i + 1}/${qs.length}</span></h2>
        ${note ? `<p class="banner b-gray">${note}</p>` : ''}
        <p class="muted small">${esc(q.journalist)}</p><p class="press-q">«${esc(q.q)}»</p>${pl ? `<p class="muted small">Sobre ${esc(pl.name)} · ${C.persOf(pl)} · moral ${Math.round(pl.mor)}</p>` : ''}
        <div class="choice-grid">${q.answers.map((a, k) => `<button class="choice" data-pa="${k}"><b>«${esc(a.t)}»</b><small>${esc(a.tone)}</small></button>`).join('')}</div>
        <div class="reply-own"><input type="text" id="pr-own" maxlength="400" placeholder="…o escribe tu propia respuesta"><button class="hub-btn sm" id="pr-send">Responder</button></div>
        <div class="pcard-actions"><button class="hub-btn ghost" id="pr-leave">Terminar la rueda de prensa</button></div></div>`;
      const answer = async (text) => {
        ov.querySelector('.ov-card').insertAdjacentHTML('beforeend', '<p class="muted small">⏳ La prensa analiza tu respuesta…</p>');
        try {
          const fx = await aiPost('/api/ai/press/evaluate', { club: t.name, context: ctx, question: q.q, answer: text, player: pl ? { name: pl.name, pers: C.persOf(pl) } : null });
          C.applyPressEffects(S, fx, pl?.name, oppId);
          const parts = [];
          if (fx.team) parts.push(`vestuario ${fx.team > 0 ? '+' : ''}${fx.team}`);
          if (pl && fx.player) parts.push(`${pl.name.split(' ').pop()} ${fx.player > 0 ? '+' : ''}${fx.player}`);
          if (fx.fans) parts.push(`afición ${fx.fans > 0 ? '+' : ''}${fx.fans}`);
          if (fx.board) parts.push(`directiva ${fx.board > 0 ? '+' : ''}${fx.board}`);
          if (fx.rival) parts.push('el rival se motiva');
          const n = `📰 «${esc(fx.headline)}»${parts.length ? ` · ${esc(parts.join(' · '))}` : ''}`;
          notes.push(n); i++; draw(n);
        } catch (e) { toast('⚠️ ' + esc(e.message), 'error'); i++; draw(); }
      };
      ov.querySelectorAll('[data-pa]').forEach(b => b.onclick = () => answer(q.answers[+b.dataset.pa].t));
      $('#pr-send').onclick = () => { const v = $('#pr-own').value.trim(); if (v) answer(v); };
      $('#pr-leave').onclick = () => { ov.hidden = true; save(); onDone && onDone(); };
    };
    draw();
  }

  /** Crónica periodística del partido (en segundo plano). */
  async function aiChronicle(report) {
    try {
      const H = team(report.h), A = team(report.a);
      const name = id => C.findPlayer(S, id)?.p.name;
      const match = { competition: report.compName, round: report.label, home: H.name, away: A.name, score: `${report.hg}-${report.ag}`, penalties: report.pens ? report.pens.join('-') : null,
        goals: report.events.filter(e => e.type === 'goal').map(e => ({ min: e.label, team: e.side === 0 ? H.name : A.name, scorer: e.pid ? name(e.pid) : 'autogol', assist: e.aid ? name(e.aid) : null })),
        reds: report.events.filter(e => e.type === 'red').map(e => ({ min: e.label, player: name(e.pid) })),
        stats: { possession: `${report.stats[0].poss}-${report.stats[1].poss}`, shots: `${report.stats[0].shots}-${report.stats[1].shots}`, xg: `${report.stats[0].xg}-${report.stats[1].xg}` },
        motm: report.motm ? name(report.motm) : null, attendance: report.attendance };
      const out = await aiPost('/api/ai/chronicle', { club: me().name, match });
      C.addChronicle(S, out.headline, out.body, report.key);
      save(); renderSide();
      toast(`📰 Crónica publicada: ${esc(out.headline)}`);
    } catch (e) { /* la crónica es opcional */ }
  }

  async function aiFrontpage(k) {
    const is = (S.press || [])[k];
    if (!is) return;
    ui.aiFront = true; ui.aiBusy = true; render();
    try {
      const lg = S.leagues[S.userLeagueId];
      const out = await aiPost('/api/ai/frontpage', { club: me().name, country: lg.country, league: lg.name, items: is.items.map(i => ({ title: i.title, body: i.body })) });
      is.ai = out; save();
      toast('📰 Portada lista', 'ok');
    } catch (e) { toast('⚠️ ' + esc(e.message), 'error'); }
    ui.aiFront = false; ui.aiBusy = false; render();
  }

  async function aiSuggest() {
    const ta = document.getElementById('free-post'); if (ta) ui.draft = ta.value;
    ui.aiSuggesting = true; render();
    try {
      const res = await fetch('/api/ai/suggest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ club: me().name, context: C.aiContext(S) }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error de la IA');
      ui.aiSuggest = data.posts;
    } catch (e) { toast('⚠️ ' + esc(e.message), 'error'); }
    ui.aiSuggesting = false; render();
  }

  async function aiPersonas() {
    const t = me(), lg = S.leagues[S.userLeagueId];
    ui.aiBusy = true; render(); toast('🤖 Creando la comunidad de tu club…');
    try {
      const rivals = C.computeTable(S, S.userLeagueId).filter(r => r.id !== t.id).slice(0, 4).map(r => team(r.id).name);
      const res = await fetch('/api/ai/personas', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ club: t.name, country: lg.country, league: lg.name, rivals, players: t.squad.slice().sort((a, b) => b.ovr - a.ovr).slice(0, 5).map(p => p.name), refresh: (S.personas || []).some(x => x.ai) }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error de la IA');
      C.setPersonas(S, data.personas);
      save();
      toast(`🤖 ${data.personas.length} perfiles creados${data.cached ? ' (guardados de antes)' : ''}.`, 'ok');
    } catch (e) { toast('⚠️ ' + esc(e.message), 'error'); }
    ui.aiBusy = false; render();
  }

  /** Añade perfiles a la comunidad con IA (se suman a los que ya hay). */
  async function aiPersonasAdd(count, type) {
    const t = me(), lg = S.leagues[S.userLeagueId];
    ui.aiBusy = true; render(); toast(`🤖 Creando ${count} perfiles nuevos…`);
    try {
      const rivals = C.computeTable(S, S.userLeagueId).filter(r => r.id !== t.id).slice(0, 4).map(r => team(r.id).name);
      const res = await fetch('/api/ai/personas', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ add: true, count, types: type ? [type] : [], club: t.name, country: lg.country, league: lg.name, rivals, players: t.squad.slice().sort((a, b) => b.ovr - a.ovr).slice(0, 8).map(p => p.name), exclude: (S.personas || []).map(p => `${p.name} (@${p.handle}, ${p.base})`) }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error de la IA');
      const added = C.addPersonas(S, data.personas, true);
      save();
      toast(`🤖 ${added.length} perfiles nuevos en la comunidad (ya sois ${S.personas.length}).`, 'ok');
    } catch (e) { toast('⚠️ ' + esc(e.message), 'error'); }
    ui.aiBusy = false; render();
  }
  /** Crear un perfil a mano. */
  function personaForm() {
    modal(`<h2>✍️ Crear un perfil</h2><form id="pf" class="offer-form">
      <label>Nombre visible<input name="name" class="hub-input" maxlength="40" required placeholder="Ej.: La Tía del Nueve"></label>
      <label>Usuario (sin @)<input name="handle" class="hub-input" maxlength="30" required placeholder="tia_del_nueve"></label>
      <label>Tipo<select name="type" class="hub-select">${C.PERSONA_TYPES.map(t => `<option value="${t}">${(TYPE_TAG[t] || [t])[0] || 'Neutral'}</option>`).join('')}</select></label>
      <label>Actitud hacia el club <output id="pf-att">50</output><input type="range" name="attitude" min="-100" max="100" value="50"></label>
      <label>¿Quién es? (personalidad)<input name="personality" class="hub-input" maxlength="140" placeholder="Hincha de toda la vida que va a todos los partidos"></label>
      <label>¿Cómo escribe?<input name="style" class="hub-input" maxlength="140" placeholder="Mayúsculas, muchos emojis, jerga local"></label>
      <label>Frecuencia con la que comenta <output id="pf-act">50%</output><input type="range" name="act" min="0.05" max="1" step="0.05" value="0.5"></label>
      <div class="pcard-actions"><button type="button" class="hub-btn ghost" data-act="close-modal">Cancelar</button><button class="hub-btn">Crear</button></div></form>`);
    const f = $('#pf');
    f.addEventListener('input', () => { const fd = new FormData(f); $('#pf-att').textContent = fd.get('attitude'); $('#pf-act').textContent = Math.round(fd.get('act') * 100) + '%'; });
    f.addEventListener('submit', e => {
      e.preventDefault();
      const fd = new FormData(f);
      const [pe] = C.addPersonas(S, [{ name: fd.get('name'), handle: fd.get('handle'), type: fd.get('type'), attitude: +fd.get('attitude'), personality: fd.get('personality'), style: fd.get('style'), act: +fd.get('act') }], false);
      save(); closeModal(); render(); toast(`✅ @${esc(pe.handle)} se une a la comunidad.`, 'ok');
    });
  }
  const openNegs = () => Object.values(S.negs || {}).filter(n => n.stage === 'club' || n.stage === 'player');

  /** Arrastrar jugadores en el campo de Tácticas: mover de sitio o intercambiar. */
  function bindPitchDrag() {
    const pitch = document.getElementById('tac-pitch');
    if (!pitch) return;
    pitch.querySelectorAll('.pl-slot').forEach(el => {
      el.addEventListener('pointerdown', ev => {
        if (ev.button !== 0) return;
        const i = +el.dataset.i, start = [ev.clientX, ev.clientY];
        let dragging = false;
        const label = el.querySelector('.pl-pos');
        const move = e => {
          if (!dragging && Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 7) return;
          if (!dragging) { dragging = true; el.classList.add('dragging'); el.setPointerCapture?.(ev.pointerId); }
          const r = pitch.getBoundingClientRect();
          const x = Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100)), y = Math.max(0, Math.min(100, (e.clientY - r.top) / r.height * 100));
          el.style.left = x + '%'; el.style.top = y + '%';
          if (label && C.userShape(S).slots[i] !== 'GK') label.textContent = POS_ES[C.zonePos(x, y)];
          pitch.querySelectorAll('.pl-slot.drop').forEach(x => x.classList.remove('drop'));
          const over = document.elementsFromPoint(e.clientX, e.clientY).find(n => n !== el && n.closest && n.closest('.pl-slot, .cand[data-id]') && !el.contains(n));
          over?.closest('.pl-slot, .cand[data-id]')?.classList.add('drop');
        };
        const up = e => {
          window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
          if (!dragging) return;
          ui.dragEnd = Date.now();
          el.classList.remove('dragging');
          const target = document.elementsFromPoint(e.clientX, e.clientY).map(n => n.closest && n.closest('.pl-slot, .cand[data-id]')).find(n => n && n !== el);
          const pid = el.dataset.id;
          let r = { ok: true };
          if (target && target.classList.contains('pl-slot')) {
            if (pid) r = C.movePlayer(S, pid, { kind: 'xi', i: +target.dataset.i });
            else if (target.dataset.id) r = C.movePlayer(S, target.dataset.id, { kind: 'xi', i });
          } else if (target && target.dataset.id) {
            r = C.movePlayer(S, target.dataset.id, { kind: 'xi', i });
          } else {
            const rc = pitch.getBoundingClientRect();
            r = C.setSlotPosition(S, i, (e.clientX - rc.left) / rc.width * 100, (e.clientY - rc.top) / rc.height * 100);
            if (r.ok) toast(`📍 Nuevo puesto: ${POS_ES[r.pos]}`);
          }
          if (r.error) toast('⚠️ ' + esc(r.error), 'error');
          ui.tpick = null; save(); render();
        };
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
      });
    });
  }

  function leagueTabs(act, current) {
    const ls = Object.values(S.leagues);
    const more = hooks.leaguesData ? `<button class="hub-btn ghost sm" data-act="add-leagues">➕ Más ligas${S.pendingLeagues?.length ? ` (${S.pendingLeagues.length} en espera)` : ''}</button>` : '';
    if (ls.length < 2) return `<div class="league-bar">${more}</div>`;
    return `<div class="league-bar"><div class="seg tabs">${ls.map(l => `<button class="${l.id === current ? 'on' : ''}" data-act="${act}" data-l="${l.id}">${l.logo ? `<img src="${l.logo}" alt="" class="${l.logoDark ? 'dark' : ''}">` : ''}${esc(l.name)}</button>`).join('')}</div>${more}</div>`;
  }
  /** Elegir más ligas para seguir/simular en esta carrera. */
  function showAddLeagues() {
    const data = hooks.leaguesData; if (!data) return;
    const started = Object.values(S.leagues).some(l => l.round > 0);
    modal(`<h2>➕ Seguir más ligas</h2>
      <p class="muted small">${started ? 'La temporada ya empezó: las ligas que elijas entrarán al <b>comenzar la próxima temporada</b> (con sus equipos, plantillas, mercado y copas).' : 'Aún no se ha jugado nada: las ligas que elijas entran ya.'} Cuantas más ligas, más lento avanza cada jornada.</p>
      <form id="add-lg-form" class="add-lg">${data.continents.map(c => c.countries.map(co => { const ls = co.leagues; return `<div class="add-lg-country"><b>${esc(co.name.es || co.name)}</b>${ls.map(l => { const on = !!S.leagues[l.id], pend = (S.pendingLeagues || []).includes(l.id); return `<label class="check-row ${on ? 'muted' : ''}"><input type="checkbox" name="lg" value="${l.id}" ${on || pend ? 'checked disabled' : ''}> ${l.logo ? `<img src="${l.logo}" class="lg-logo sm ${l.logoDark ? 'dark' : ''}" alt="">` : ''} ${esc(l.name)} <small class="muted">${l.teams.length} equipos${on ? ' · ya en la carrera' : pend ? ' · en espera' : ''}</small></label>`; }).join('')}</div>`; }).join('')).join('')}</form>
      <div class="pcard-actions"><button class="hub-btn ghost" data-act="close-modal">Cancelar</button><button class="hub-btn" data-act="add-leagues-go">Añadir</button></div>`, 'wide');
  }
  const msgIcon = type => ({ board: '🏛️', match: '⚽', medical: '🚑', transfer: '✍️', offer: '💰', world: '🌍', training: '🏋️', youth: '🌱', event: '⚖️', rumor: '🕵️', award: '🏅', finance: '💶' }[type] || '📨');
  const ordinal = n => `${n}º`;

  // ───────────── modales ─────────────
  function modal(html, cls = '') {
    const m = $('#hub-modal');
    $('#hub-modal-card').className = 'hub-modal-card ' + cls;
    $('#hub-modal-card').innerHTML = `<button class="modal-x" data-act="close-modal">✕</button>${html}`;
    m.hidden = false;
  }
  const closeModal = () => { $('#hub-modal').hidden = true; };

  function showProfile(pid) {
    const pr = C.personaProfile(S, pid);
    if (!pr) return;
    const tag = TYPE_TAG[pr.type] || ['Neutral', 't-gray'];
    modal(`<div class="persona-card"><div class="pcard-top"><div class="post-av" style="width:64px;height:64px;font-size:2rem">${pr.avatar}</div>
        <div><h2>${esc(pr.name)} ${pr.followed ? '<span class="tag t-green">La sigues</span>' : ''}${pr.muted ? '<span class="tag t-red">Silenciado</span>' : ''}</h2><p class="muted">@${esc(pr.handle)} · <span class="tag ${tag[1]}">${tag[0] || 'Neutral'}</span>${pr.ai ? ' · 🤖 creado con IA' : ''}</p></div></div>
      <p>${esc(pr.personality || '')}</p><p class="muted small">Escribe así: ${esc(pr.style || '')}</p>
      <p class="small">Actitud hacia el club: <b>${Math.round(pr.attitude)}</b></p><div class="att big"><i style="width:${(pr.attitude + 100) / 2}%;background:${pr.attitude >= 30 ? 'var(--h-green)' : pr.attitude >= -30 ? 'var(--h-yellow)' : 'var(--h-red)'}"></i></div>
      <h4>Últimos comentarios</h4>${pr.comments.length ? `<ul class="timeline">${pr.comments.map(c => `<li class="n"><span class="min">S${c.w + 1}</span><span>${esc(c.text)}${c.post ? `<br><small class="muted">en «${esc(c.post.slice(0, 60))}…»</small>` : ''}</span></li>`).join('')}</ul>` : '<p class="muted small">Todavía no ha comentado.</p>'}
      <label class="slider-row small">Frecuencia con la que comenta: <b>${Math.round((pr.act ?? 0.5) * 100)}%</b><input type="range" min="0.05" max="1" step="0.05" value="${pr.act ?? 0.5}" data-act-input="persona-act" data-pid="${pid}"></label>
      <div class="pcard-actions">
        <button class="hub-btn ghost danger" data-act="persona-del" data-pid="${pid}">🗑️ Eliminar perfil</button>
        ${pr.muted ? `<button class="hub-btn ghost" data-act="unmute" data-pid="${pid}">Quitar silencio</button>` : ''}
        ${pr.followed ? '' : `<button class="hub-btn ghost" data-act="follow" data-pid="${pid}">➕ Seguir</button>`}
        <button class="hub-btn" data-act="mention" data-pid="${pid}">@ Mencionar en una publicación</button>
      </div></div>`);
  }

  function showPlayer(pid) {
    const found = C.findPlayer(S, pid);
    if (!found) return;
    const { p, team: t } = found;
    const mine = t && t.id === S.userTeamId;
    const ask = t && !mine ? C.askingPrice(S, p, t) : 0;
    modal(`
      <div class="pcard">
        <div class="pcard-top">
          <div class="pcard-ovr ${ovrClass(p.ovr)}"><b>${p.ovr}</b><small>${POS_ES[p.pos]}</small></div>
          <div><h2>${flag(p.nat)} ${esc(p.name)} ${S.user.captain === p.id ? '<span class="tag t-yellow">©️ Capitán</span>' : ''}${p.role && mine ? `<span class="tag t-gray">${C.ROLES[p.role].label}</span>` : ''}</h2><p class="muted">${t ? `${crest(t, 18)} ${esc(t.name)}` : 'Agente libre'} · ${mine ? `Dorsal <select class="hub-select num-sel" data-act-input="num" data-id="${p.id}">${Array.from({ length: 99 }, (_, k) => k + 1).map(n => { const o = t.squad.find(x => x.num === n && x.id !== p.id); return `<option value="${n}" ${p.num === n ? 'selected' : ''}>${n}${o ? ` · ${esc(o.name.split(' ').pop())}` : ''}</option>`; }).join('')}</select>` : `#${p.num || '-'}`} · ${p.age} años</p>
            <p>Potencial <b>${p.pot}</b> · Valor <b>${money(p.value)}</b> · Salario <b>${money(p.wage)}</b>/sem · Contrato hasta el <b>${C.contractEnd(S, p)}</b>${p.contract <= 1 ? ' <span class="tag t-red">último año</span>' : ''}</p></div>
        </div>
        <div class="pcard-attrs">${cardStats(p).map(([k, v]) => `<div><b class="ovr ${ovrClass(v)}">${v}</b><small>${k}</small></div>`).join('')}</div>
        <p class="traits big">${traits(p).map(x => `<span class="chip">${x}</span>`).join(' ')}${mine ? ` ${roleTag(p.id)}` : ''}</p>
        ${attrsHTML(p, mine)}
        <div class="pcard-grid">
          <div><small>Físico</small>${bar(p.fit)}<b>${Math.round(p.fit)}%</b><span class="muted small">Resistencia ${CareerCore.staOf(p)} · desgaste en su puesto ×${CareerCore.drainFactor(p).toFixed(2)}</span></div>
          <div><small>Moral</small>${bar(p.mor)}<b>${moraleIcon(p.mor)} ${Math.round(p.mor)}</b></div>
          <div><small>Carácter</small><b>${C.persOf(p)}</b><span class="muted small">${{ Tranquilo: 'Responde bien a la calma', Temperamental: 'Se crece con charlas intensas', Sensible: 'Necesita confianza y elogios', Líder: 'Responde a la exigencia', Profesional: 'Estable, acepta la exigencia' }[C.persOf(p)]}</span></div>
          <div><small>Forma</small><b>${formAvg(p)}</b><span class="muted small">${(p.form || []).join(' · ') || 'sin partidos'}</span></div>
        </div>
        <div class="kpis small">
          <div class="kpi"><small>PJ</small><b>${p.s.apps}</b></div><div class="kpi"><small>Goles</small><b>${p.s.g}</b></div>
          <div class="kpi"><small>Asist.</small><b>${p.s.a}</b></div><div class="kpi"><small>Nota</small><b>${avgRating(p)}</b></div>
          <div class="kpi"><small>MVP</small><b>${p.s.motm}</b></div><div class="kpi"><small>🟨/🟥</small><b>${p.s.yc}/${p.s.rc}</b></div>
        </div>
        ${p.inj ? `<p class="banner b-red">🚑 Lesionado: ${p.inj} semana(s)</p>` : ''}${p.sus ? `<p class="banner b-red">🟥 Sancionado: ${p.sus} partido(s)</p>` : ''}
        <div class="pcard-actions">
          ${mine ? `
            <button class="hub-btn ghost" data-act="talk-menu" data-id="${p.id}">🗣️ Hablar con él</button>
            <button class="hub-btn ghost" data-act="tpick-player" data-id="${p.id}">👕 Mover en tácticas</button>
            <button class="hub-btn ghost" data-act="list" data-id="${p.id}">${S.user.listed.includes(p.id) ? 'Quitar de transferibles' : '💲 Poner transferible'}</button>
            <button class="hub-btn ghost" data-act="renew" data-id="${p.id}">✍️ Negociar renovación</button>
            <button class="hub-btn ghost" data-act="captain" data-id="${p.id}">${S.user.captain === p.id ? '©️ Es el capitán' : '©️ Nombrar capitán'}</button>
            <button class="hub-btn ghost" data-act="set-role" data-k="vice" data-id="${p.id}">${S.user.vice === p.id ? '🅥 Es el 2º capitán' : '🅥 2º capitán'}</button>
            <button class="hub-btn ghost" data-act="set-role" data-k="penTaker" data-id="${p.id}">${S.user.penTaker === p.id ? '🎯 Tira los penaltis' : '🎯 Penaltis'}</button>
            <button class="hub-btn ghost" data-act="set-role" data-k="fkTaker" data-id="${p.id}">${S.user.fkTaker === p.id ? '🌀 Tira las faltas' : '🌀 Faltas'}</button>
            <button class="hub-btn ghost" data-act="set-role" data-k="cornerTaker" data-id="${p.id}">${S.user.cornerTaker === p.id ? '🚩 Tira los córners' : '🚩 Córners'}</button>
            ${p.loan ? `<span class="tag t-gray">🔁 Cedido por ${esc(p.loan.fromName)} · pagas el ${p.loan.pct}%</span>${p.loan.option ? `<button class="hub-btn" data-act="loan-option" data-id="${p.id}">Ejecutar opción de compra · ${money(p.loan.option)}</button>` : ''}`
              : `<button class="hub-btn ghost" data-act="loan-out" data-id="${p.id}">🔁 Ceder</button><button class="hub-btn ghost danger" data-act="release" data-id="${p.id}">Rescindir contrato</button>`}` :
            p.loan ? `<span class="tag t-gray">🔁 Cedido en ${esc(t?.name || '')} por ${esc(p.loan.fromName)} hasta final de temporada</span>` :
            `<span class="muted">${t ? `Precio estimado: <b>${money(ask)}</b>` : 'Sin coste de traspaso'} · Pide unos ${money(C.wageDemand(S, p))}/sem</span><button class="hub-btn" data-act="neg" data-id="${p.id}">🤝 Negociar fichaje</button>${t ? `<button class="hub-btn ghost" data-act="loan-in" data-id="${p.id}">🔁 Pedir cedido</button>` : ''}<button class="hub-btn ghost" data-act="shortlist" data-id="${p.id}">${(S.user.shortlist || []).includes(p.id) ? '⭐ Siguiendo' : '☆ Seguir'}</button>`}
        </div>
      </div>`);
  }

  /** Pedir un jugador cedido: % del salario, pago por la cesión y opción de compra. */
  function loanInModal(pid, flash) {
    const f = C.findPlayer(S, pid);
    if (!f?.team) return;
    const { p, team: t } = f;
    const terms = C.loanTerms(S, p, t);
    const sit = C.clubSituation(S);
    if (terms.no) { toast('⚠️ ' + esc(terms.no), 'error'); return; }
    const pct0 = ui.loanPct?.[pid] ?? Math.max(20, terms.pct - 20);
    modal(`<div class="nego"><div class="neg-head"><div class="pcard-ovr ${ovrClass(p.ovr)}"><b>${p.ovr}</b><small>${POS_ES[p.pos]}</small></div>
      <div><h2>🔁 Pedir cedido: ${flag(p.nat)} ${esc(p.name)}</h2><p class="muted">${crest(t, 18)} ${esc(t.name)} · ${p.age} años · cobra ${money(p.wage)}/sem · contrato hasta ${S.season + p.contract}</p></div></div>
      ${flash ? `<p class="banner ${flash.ok ? 'b-green' : 'b-yellow'}">${esc(flash.msg)}</p>` : ''}
      <form class="offer-form" id="loan-form">
        <label><span>Pagamos el <output id="l-pct-out">${pct0}%</output> de su salario (<span id="l-wage">${money(Math.round(p.wage * pct0 / 100))}</span>/sem)</span><input type="range" name="pct" min="0" max="100" step="5" value="${pct0}"></label>
        <label><span>Pago al club por la cesión <output id="l-fee-out">${money(ui.loanFee?.[pid] ?? 0)}</output></span><input type="range" name="fee" min="0" max="${Math.max(50000, Math.round(p.value * 0.2))}" step="${p.value > 5e6 ? 50000 : 5000}" value="${ui.loanFee?.[pid] ?? 0}"></label>
        <label class="check-row"><input type="checkbox" name="option" ${ui.loanOpt?.[pid] ? 'checked' : ''}> Pedir opción de compra (${money(terms.option)} al final de la cesión)</label>
        <p class="muted small">Su club suele pedir alrededor del ${terms.pct}% del salario${terms.fee ? ` y un pago de unos ${money(terms.fee)}` : ''}. Pagar más sueldo compensa no pagar la cesión, y al revés. Atractivo de tu club: <b>${sit.score}/100</b> · Margen salarial: ${money(S.user.wageBudget - C.wagesTotal(S))}/sem.</p>
        <div class="pcard-actions"><button type="button" class="hub-btn ghost" data-act="close-modal">Cancelar</button><button type="submit" class="hub-btn">Enviar propuesta</button></div>
      </form></div>`, 'wide');
    const fm = $('#loan-form');
    const upd = () => { const fd = new FormData(fm); $('#l-pct-out').textContent = fd.get('pct') + '%'; $('#l-wage').textContent = money(Math.round(p.wage * fd.get('pct') / 100)); $('#l-fee-out').textContent = money(+fd.get('fee')); };
    fm.addEventListener('input', upd);
    fm.addEventListener('submit', e => {
      e.preventDefault();
      const fd = new FormData(fm);
      (ui.loanPct ||= {})[pid] = +fd.get('pct'); (ui.loanFee ||= {})[pid] = +fd.get('fee'); (ui.loanOpt ||= {})[pid] = fd.get('option') === 'on';
      const r = C.requestLoan(S, pid, { pct: +fd.get('pct'), fee: +fd.get('fee'), option: fd.get('option') === 'on' });
      if (r.status === 'accepted') { toast('✅ ' + esc(r.msg), 'ok'); closeModal(); save(); render(); return; }
      loanInModal(pid, { msg: r.msg });
    });
  }
  /** Ceder a un jugador mío: tres clubes interesados. */
  function loanOutModal(pid) {
    const p = me().squad.find(x => x.id === pid);
    if (!p) return;
    const offers = C.loanOutOffers(S, pid);
    const win = C.transferWindow(S);
    modal(`<div class="nego"><div class="neg-head"><div class="pcard-ovr ${ovrClass(p.ovr)}"><b>${p.ovr}</b><small>${POS_ES[p.pos]}</small></div>
      <div><h2>🔁 Ceder a ${esc(p.name)}</h2><p class="muted">${p.age} años · cobra ${money(p.wage)}/sem · ${p.s.apps} partidos esta temporada</p></div></div>
      ${!win.open ? '<p class="banner b-gray">El mercado está cerrado: podrás cederlo cuando abra.</p>' : ''}
      ${offers.length ? `<table class="tbl"><thead><tr><th>Club</th><th>Rol previsto</th><th class="num">Ellos pagan</th><th class="num">Tú pagas</th><th class="num">Pago</th><th></th></tr></thead><tbody>
        ${offers.map(o => { const t = team(o.teamId); return `<tr><td class="team-cell">${crest(t, 20)} <b>${esc(o.name)}</b><br><small class="muted">${esc(o.league || '')}</small></td><td><span class="tag ${o.minutes === 'titular' ? 't-green' : o.minutes === 'rotación' ? 't-yellow' : 't-gray'}">${o.minutes}</span></td><td class="num">${o.pct}%</td><td class="num">${money(Math.round(p.wage * (100 - o.pct) / 100))}/sem</td><td class="num">${o.fee ? money(o.fee) : '—'}</td><td>${win.open ? `<button class="hub-btn sm" data-act="loan-out-go" data-id="${p.id}" data-t="${o.teamId}">Ceder</button>` : ''}</td></tr>`; }).join('')}</tbody></table>
        <p class="muted small">Vuelve al final de la temporada. Un jugador joven que juega de titular progresa y llega con más moral.</p>` : '<p class="muted">Ahora mismo ningún club se interesa por cederlo.</p>'}
      <div class="pcard-actions"><button class="hub-btn ghost" data-act="close-modal">Cerrar</button></div></div>`, 'wide');
  }

  /** Atributos 0-100, rasgos, posiciones y plan de desarrollo. */
  function attrsHTML(p, mine) {
    const D = C.Depth, a = D.attributes(p);
    const groups = Object.entries(D.ATTR_GROUPS).filter(([g]) => p.pos === 'GK' ? g !== 'tec' : g !== 'gk');
    const cls = v => v >= 85 ? 'o-elite' : v >= 75 ? 'o-high' : v >= 65 ? 'o-mid' : v >= 50 ? 'o-low' : 'o-poor';
    const tr = D.traitsOf(p);
    const dev = p.dev;
    const devTxt = dev ? (dev.kind === 'retrain' ? `🔄 Reconversión a ${POS_ES[dev.to]}` : dev.kind === 'trait' ? `✨ Aprendiendo «${D.TRAITS[dev.key].label}»` : `📈 Mejorando ${C.ATTR_FOCUS[dev.focus][0].toLowerCase()}`) : '';
    const kind = ui.devKind || 'attr';
    const opts = kind === 'retrain' ? POS_ORDER.filter(x => x !== p.pos && !(p.alt || []).includes(x) && ((x === 'GK') === (p.pos === 'GK'))).map(x => [x, `${POS_ES[x]} (${D.posPenalty(p, x) ? `−${D.posPenalty(p, x)} ahora` : 'natural'})`])
      : kind === 'trait' ? Object.entries(D.TRAITS).filter(([k]) => !tr.includes(k)).map(([k, t]) => [k, `${t.icon} ${t.label}`])
        : Object.entries(C.ATTR_FOCUS).map(([k, f]) => [k, f[0]]);
    return `<div class="attr-wrap">
      ${p.intl?.caps || C.NATIONS[p.nat] ? `<div class="attr-pos">🌍 Internacional con <b>${flag(p.nat)} ${esc(C.NATIONS[p.nat]?.[0] || '')}</b>: ${p.intl?.caps || 0} partidos, ${p.intl?.g || 0} goles${(p.honours || []).length ? ` · 🏆 ${p.honours.map(esc).join(', ')}` : ''}</div>` : ''}
      <div class="attr-pos">Posiciones: <b>${POS_ES[p.pos]}</b>${(p.alt || []).map(x => ` · ${POS_ES[x]}`).join('')}${p.retrain ? ` <span class="muted small">(aprendiendo ${POS_ES[p.retrain.to]}: ${Math.round(p.retrain.prog)}%)</span>` : ''}</div>
      ${tr.length ? `<div class="attr-traits">${tr.map(k => `<span class="chip trait" title="${(p.learned || []).includes(k) ? 'Aprendido' : 'Por sus atributos'}">${D.TRAITS[k].icon} ${D.TRAITS[k].label}</span>`).join('')}</div>` : ''}
      <div class="attr-grid">${groups.map(([g, def]) => `<div class="attr-col"><h4>${def.label}</h4>${Object.entries(def.keys).filter(([k]) => !(p.pos === 'GK' && k === 'otb')).map(([k, l]) => `<div class="attr-row"><span>${l}${p.atb?.[k] ? ' <small class="pos-t">▲</small>' : ''}</span><b class="ovr ${cls(a[k])}">${a[k]}</b></div>`).join('')}</div>`).join('')}</div>
      ${mine ? `<div class="dev-box"><h4>🎯 Plan de desarrollo</h4>${dev ? `<p>${devTxt} <span class="bar"><i style="width:${Math.round(dev.prog)}%;background:var(--h-green)"></i></span> <b>${Math.round(dev.prog)}%</b> <button class="link" data-act="dev-stop" data-id="${p.id}">Quitar plan</button></p>` : '<p class="muted small">Sin plan: progresa con el entrenamiento normal.</p>'}
        <div class="btn-row"><select class="hub-select sm" data-act-input="dev-kind" data-id="${p.id}">${Object.entries(C.DEV_KINDS).map(([k, l]) => `<option value="${k}" ${kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <select class="hub-select sm" data-act-input="dev-go" data-id="${p.id}"><option value="">Elegir…</option>${opts.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select></div>
        <p class="muted small">Velocidad para ${esc(p.name.split(' ').slice(-1)[0])}: ${C.devRate(S, p, kind).toFixed(1)}%/semana (edad, instalaciones y cuerpo técnico).</p></div>` : ''}
    </div>`;
  }
  /** Ventana de negociación: fase club (traspaso) y fase jugador (contrato). */
  function showNegotiation(pid, kind = 'buy') {
    const r = C.startNegotiation(S, pid, kind);
    if (r.error) { toast('⚠️ ' + esc(r.error), 'error'); return; }
    renderNegotiation(pid);
  }

  function renderNegotiation(pid, flash) {
    const neg = S.negs[pid];
    const found = C.findPlayer(S, pid);
    if (!neg || !found) return closeModal();
    const { p, team: t } = found;
    const log = `<ul class="neg-log">${neg.log.map(l => `<li class="who-${l.who}"><span>${l.who === 'me' ? '🧑‍💼 Tú' : l.who === 'club' ? `🏢 ${esc(t ? t.name : 'Club')}` : `✍️ Agente`}</span>${esc(l.text)}</li>`).join('')}</ul>`;
    const head = `<div class="neg-head"><div class="pcard-ovr ${ovrClass(p.ovr)}"><b>${p.ovr}</b><small>${POS_ES[p.pos]}</small></div>
      <div><h2>${flag(p.nat)} ${esc(p.name)}</h2><p class="muted">${t ? `${crest(t, 18)} ${esc(t.name)}` : 'Agente libre'} · ${p.age} años · Pot. ${p.pot} · Valor ${money(p.value)} · Cobra ${money(p.wage)}/sem</p></div></div>`;
    const steps = `<div class="neg-steps"><span class="${neg.stage === 'club' ? 'on' : neg.kind === 'buy' && t && neg.stage !== 'club' ? 'ok' : 'skip'}">1 · Traspaso</span><span class="${neg.stage === 'player' ? 'on' : neg.stage === 'done' ? 'ok' : ''}">2 · Contrato</span></div>`;
    let form = '';
    if (neg.stage === 'club') {
      const start = Math.max(0, Math.min(S.user.budget, neg.counter ? Math.round(neg.counter * 0.95) : Math.round(C.askingPrice(S, p, t) * 0.8)));
      const max = Math.max(neg.valuation * 1.6, 2e5);
      form = `<form class="offer-form" data-neg="club">
        <label>Tu oferta <output id="n-fee-out">${money(start)}</output><input type="range" name="fee" min="0" max="${max}" step="${max > 2e7 ? 2.5e5 : 5e4}" value="${start}" data-out="n-fee-out"></label>
        <label>Forma de pago <select name="inst" class="hub-select">${[[1, 'Al contado'], [2, '2 plazos (el club la valora un 3% menos)'], [3, '3 plazos (−7%)'], [4, '4 plazos (−10%)'], [6, '6 plazos (−15%)']].map(([n, l]) => `<option value="${n}" ${(neg.installments || 1) === n ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <p class="muted small">En plazos pagas ahora solo una parte y el resto cada pocas semanas, para no hundir tu balance.</p>
        ${(() => { const est = C.wageDemand(S, p), room = S.user.wageBudget - C.wagesTotal(S); return est > room ? `<p class="banner b-yellow">⚠️ Ojo: el jugador pedirá unos ${money(est)}/sem y tu margen salarial es ${money(room)}/sem. Si el club acepta, podrás ampliar la masa salarial en la fase de contrato (cuesta presupuesto de fichajes).</p>` : ''; })()}
        <p class="muted small">Presupuesto: ${money(S.user.budget)} · Paciencia del club: ${'●'.repeat(Math.max(0, neg.clubPatience))}${'○'.repeat(Math.max(0, 5 - neg.clubPatience))}</p>
        <div class="pcard-actions">
          <button type="button" class="hub-btn ghost danger" data-act="neg-cancel" data-id="${pid}">Abandonar</button>
          ${neg.counter ? `<button type="button" class="hub-btn ghost" data-act="neg-accept-counter" data-id="${pid}">Aceptar ${money(neg.counter)}</button>` : ''}
          <button type="submit" class="hub-btn">Enviar oferta</button>
        </div></form>`;
    } else if (neg.stage === 'player') {
      const lt = neg.lastTerms || {};
      const role = ui.negRole?.[pid] || neg.lastTerms?.role || neg.role;
      const years = neg.lastTerms?.years || neg.prefYears;
      const step = C.negStep(neg);
      const ask = C.playerThreshold(neg, { role, years, bonus: lt.bonus || 0, goalBonus: lt.goalBonus || 0, appBonus: lt.appBonus || 0, clause: +lt.clause || 0 });
      const wage0 = ui.negOffered?.[pid] || (neg.lastAsk && neg.lastTerms?.role === role ? neg.lastAsk : Math.round(ask * 0.92 / step) * step);
      const room = S.user.wageBudget - C.wagesTotal(S) + (neg.kind === 'renew' ? p.wage : 0);
      const wMin = Math.floor(ask * 0.5 / step) * step, wMax = Math.ceil(ask * 1.8 / step) * step;
      form = `<form class="offer-form" data-neg="player">
        <label>Rol prometido <select name="role">${Object.entries(C.ROLES).map(([k, v]) => `<option value="${k}" ${k === role ? 'selected' : ''}>${v.label}${k === neg.role ? ' (lo que espera)' : ''}</option>`).join('')}</select></label>
        <label>Salario semanal <output id="n-wage-out">${C.moneyExact(wage0)}</output><input type="range" name="wage" min="${wMin}" max="${wMax}" step="${step}" value="${wage0}" data-out="n-wage-out" data-exact="1"></label>
        <label>Años de contrato <select name="years">${[1, 2, 3, 4, 5].map(y => `<option ${y === years ? 'selected' : ''}>${y}</option>`).join('')}</select></label>
        <div class="nego-extras">
          <label>Prima de fichaje <output id="n-bonus-out">${C.moneyExact(lt.bonus || 0)}</output><input type="range" name="bonus" min="0" max="${Math.round(ask * 40 / step) * step}" step="${step * 10}" value="${lt.bonus || 0}" data-out="n-bonus-out" data-exact="1"></label>
          ${neg.attacker ? `<label>Prima por gol <output id="n-goal-out">${C.moneyExact(lt.goalBonus || 0)}</output><input type="range" name="goalBonus" min="0" max="${Math.round(ask * 1.5 / step) * step}" step="${step}" value="${lt.goalBonus || 0}" data-out="n-goal-out" data-exact="1"></label>` : '<input type="hidden" name="goalBonus" value="0">'}
          <label>Prima por partido jugado <output id="n-app-out">${C.moneyExact(lt.appBonus || 0)}</output><input type="range" name="appBonus" min="0" max="${Math.round(ask * 0.8 / step) * step}" step="${step}" value="${lt.appBonus || 0}" data-out="n-app-out" data-exact="1"></label>
          <div class="clause-checks"><b class="small">Cláusulas extra (bajan lo que pide):</b>
            <label class="check-row small"><input type="checkbox" name="minutesRaise" ${lt.minutesRaise ? 'checked' : ''}> 📈 Subida del 15% si juega 25 partidos (−6%)</label>
            <label class="check-row small"><input type="checkbox" name="loyalty" ${lt.loyalty ? 'checked' : ''}> 🤝 Prima de fidelidad anual: 8 semanas de sueldo (−5%)</label>
            <label class="check-row small"><input type="checkbox" name="relegation" ${lt.relegation ? 'checked' : ''}> 🚪 Puede irse libre si quedamos en los 3 últimos (−4%)</label></div>
          <label>Cláusula de rescisión <select name="clause">${[[0, 'Sin cláusula'], [1.5, '1,5× su valor (le gusta, pero pueden llevárselo)'], [2, '2× su valor'], [3, '3× su valor'], [5, '5× su valor (no le gusta)']].map(([v, l]) => `<option value="${v}" ${(+lt.clause || 0) === v ? 'selected' : ''}>${l}${v ? ` · ${money(neg.value * v)}` : ''}</option>`).join('')}</select></label>
        </div>
        ${room < Math.max(ask, ui.negOffered?.[pid] || 0) ? (() => { const need = Math.max(ask, ui.negOffered?.[pid] || 0); const gap = Math.max(1000, Math.ceil((need - room) / 1000) * 1000); const feeNow = (neg.fee || 0) / (neg.installments === true ? 3 : neg.installments || 1); const can = S.user.budget - gap * 30 >= feeNow; return `<div class="banner b-yellow">⚠️ ${need > ask ? `Tu oferta (${C.moneyExact(need)}/sem)` : `Lo que pide (${C.moneyExact(ask)}/sem)`} no cabe en tu masa salarial: te faltan <b>${C.moneyExact(need - room)}/sem</b>.
          ${can ? `<button type="button" class="hub-btn sm" data-act="neg-room" data-id="${pid}" data-v="${gap}">Ampliar masa salarial +${money(gap)}/sem (cuesta ${money(gap * 30)} de fichajes)</button>` : `<span class="neg-t">Tu presupuesto de fichajes (${money(S.user.budget)}) no da para ampliarla y pagar el traspaso.</span> ${need > ask ? `Ofrece lo que pide (${C.moneyExact(ask)}/sem): no hace falta pagar más.` : 'Prueba con primas por partido en vez de sueldo, otro rol o vende a alguien para liberar masa salarial.'}`}</div>`; })() : ''}
        <div class="nego-ask">Con estas condiciones pediría: <b id="n-ask">${C.moneyExact(ask)}</b>/sem <small class="muted" id="n-ask-note"></small></div>
        <p class="muted small">La prima de fichaje se paga una vez y baja el sueldo que pide. Las primas por gol y por partido solo se pagan si juega o marca. Margen salarial disponible: <b class="${room < ask ? 'neg-t' : ''}">${C.moneyExact(room)}/sem</b> · Paciencia: ${'●'.repeat(Math.max(0, neg.playerPatience))}${neg.fee ? ` · Traspaso acordado: ${money(neg.fee)}${neg.installments ? ` (${neg.installments === true ? 3 : neg.installments} plazos)` : ''}` : ''}</p>
        <div class="pcard-actions">
          <button type="button" class="hub-btn ghost danger" data-act="neg-cancel" data-id="${pid}">Abandonar</button>
          ${neg.lastAsk && neg.lastTerms ? `<button type="button" class="hub-btn ghost" data-act="neg-accept-ask" data-id="${pid}">Aceptar su última petición (${C.moneyExact(neg.lastAsk)}/sem${neg.lastTerms.bonus ? ` + prima ${C.moneyExact(neg.lastTerms.bonus)}` : ''})</button>` : ''}
          <button type="submit" class="hub-btn">Proponer contrato</button>
        </div></form>`;
    } else {
      form = `<div class="pcard-actions"><button class="hub-btn" data-act="close-modal">Cerrar</button></div>`;
    }
    modal(`<div class="nego">${head}${steps}${flash ? `<p class="banner b-red">${esc(flash)}</p>` : ''}${log}${form}</div>`, 'wide');
    const card = $('#hub-modal-card');
    card.querySelector('.neg-log')?.lastElementChild?.scrollIntoView({ block: 'nearest' });
    const f = card.querySelector('form[data-neg]');
    if (!f) return;
    f.querySelector('select[name=role]')?.addEventListener('change', e => { (ui.negRole ||= {})[pid] = e.target.value; renderNegotiation(pid); });
    if (f.dataset.neg === 'player') {
      const preview = () => {
        const fd = new FormData(f);
        const terms = { role: fd.get('role'), years: +fd.get('years'), bonus: +fd.get('bonus'), goalBonus: +fd.get('goalBonus'), appBonus: +fd.get('appBonus'), clause: +fd.get('clause'), minutesRaise: fd.get('minutesRaise') === 'on', loyalty: fd.get('loyalty') === 'on', relegation: fd.get('relegation') === 'on' };
        const a = C.playerThreshold(neg, terms);
        const w = +fd.get('wage');
        const askEl = $('#n-ask'); if (!askEl) return;
        askEl.textContent = C.moneyExact(a);
        askEl.className = w >= a ? 'pos-t' : w >= a * 0.93 ? '' : 'neg-t';
        const bonusEq = terms.bonus ? ` · la prima equivale a ${C.moneyExact(terms.bonus / (terms.years * 52) * 1.25)}/sem` : '';
        $('#n-ask-note').textContent = (w >= a ? '✅ Con tu oferta firmaría' : w >= a * 0.93 ? 'Muy cerca' : 'Lejos de lo que pide') + bonusEq;
      };
      f.addEventListener('input', preview); f.addEventListener('change', preview); preview();
    }
    f.addEventListener('submit', e => {
      e.preventDefault();
      const fd = new FormData(f);
      if (f.dataset.neg === 'player') (ui.negOffered ||= {})[pid] = +fd.get('wage');
      const res = f.dataset.neg === 'club'
        ? C.clubOffer(S, pid, +fd.get('fee'), { installments: +fd.get('inst') || 1 })
        : C.playerOffer(S, pid, { wage: +fd.get('wage'), years: +fd.get('years'), role: fd.get('role'), bonus: +fd.get('bonus'), goalBonus: +fd.get('goalBonus'), appBonus: +fd.get('appBonus'), clause: +fd.get('clause'), minutesRaise: fd.get('minutesRaise') === 'on', loyalty: fd.get('loyalty') === 'on', relegation: fd.get('relegation') === 'on' });
      if (res.error) return renderNegotiation(pid, res.error);
      save();
      if (res.status === 'done') { setTimeout(autoNewsAI, 300); toast('✅ ' + esc(neg.log.at(-1).text), 'ok'); renderSide(); renderTop(); if (view !== 'home') $('#hub-view').innerHTML = VIEWS[view](); }
      renderNegotiation(pid);
    });
  }

  function showCounterIncoming(offerId) {
    const o = S.user.offers.find(x => x.id === offerId);
    if (!o) return;
    const p = me().squad.find(x => x.id === o.pid), b = team(o.teamId);
    modal(`<h2>Pedir más por ${esc(p.name)}</h2>
      <p class="muted">${crest(b, 18)} ${esc(b.name)} ofrece ${money(o.fee)} · Valor de mercado ${money(p.value)}</p>
      <form class="offer-form" id="counter-form">
        <label>Tu precio <output id="c-out">${money(Math.round(o.fee * 1.15))}</output><input type="range" name="amount" min="${o.fee}" max="${Math.round(o.fee * 2)}" step="${o.fee > 2e7 ? 2.5e5 : 5e4}" value="${Math.round(o.fee * 1.15)}" data-out="c-out"></label>
        <p class="muted small">Si pides demasiado pueden retirar la oferta.</p>
        <div class="pcard-actions"><button type="button" class="hub-btn ghost" data-act="close-modal">Cancelar</button><button class="hub-btn" type="submit">Enviar</button></div>
      </form>`);
    $('#counter-form').addEventListener('submit', e => {
      e.preventDefault();
      const r = C.counterIncoming(S, offerId, +new FormData(e.target).get('amount'));
      closeModal(); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : r.status === 'rejected' ? 'error' : 'info'); save(); render();
    });
  }

  /** Análisis: mapa de tiros (tamaño = xG) y xG acumulado minuto a minuto. */
  function matchAnalysisHTML(r, H, A) {
    const mc = matchColors(r.h, r.a);
    const W = 420, Hh = 270;
    const dots = r.shots.map((sh, i) => {
      const hs = CareerCore.hashString(`${r.key}:${i}`);
      const depth = sh.k === 'pen' ? 88.5 : Math.min(97, 62 + Math.sqrt(sh.x) * 52 + (hs % 7)); // más xG = más cerca de la portería
      const y = sh.k === 'pen' ? 50 : 50 + (((hs >> 4) % 100) - 50) * (sh.k === 'head' ? 0.25 : 0.55) * (1 - sh.x);
      const x = sh.s === 0 ? depth : 100 - depth;
      const rad = 3 + Math.sqrt(sh.x) * 13;
      const col = mc.fill[sh.s];
      const nm = (C.findPlayer(S, sh.p)?.p.name || '').split(' ').pop();
      return `<circle cx="${x / 100 * W}" cy="${y / 100 * Hh}" r="${rad}" fill="${sh.o === 'goal' ? col : 'transparent'}" stroke="${col}" stroke-width="${sh.o === 'saved' ? 2.5 : 1.5}" opacity="${sh.o === 'off' ? 0.55 : 0.95}"><title>${sh.m}' ${esc(nm)} · xG ${sh.x.toFixed(2)} · ${{ goal: 'GOL', saved: 'parada', off: 'fuera', post: 'palo' }[sh.o] || sh.o}</title></circle>`;
    }).join('');
    // xG acumulado
    const cum = [[0, 0, 0]];
    let a = 0, b = 0;
    r.shots.slice().sort((x, y) => x.m - y.m).forEach(sh => { if (sh.s === 0) a += sh.x; else b += sh.x; cum.push([sh.m, a, b]); });
    cum.push([95, a, b]);
    const mx = Math.max(1, a, b);
    const line = k => cum.map((c, i) => `${i ? 'L' : 'M'}${c[0] / 95 * 400},${110 - c[k] / mx * 100}`).join(' ');
    const goalsAt = r.shots.filter(sh => sh.o === 'goal').map(sh => `<text x="${sh.m / 95 * 400}" y="${sh.s === 0 ? 12 : 124}" font-size="11" text-anchor="middle">⚽</text>`).join('');
    return `<div class="grid two analysis"><div><h4>🎯 Mapa de tiros <small class="muted">relleno = gol · borde grueso = parada · tamaño = xG</small></h4>
      <svg viewBox="0 0 ${W} ${Hh}" class="shotmap"><rect width="${W}" height="${Hh}" rx="8" fill="#1c7046"/><g stroke="rgba(255,255,255,.55)" fill="none" stroke-width="1.5"><rect x="3" y="3" width="${W - 6}" height="${Hh - 6}"/><line x1="${W / 2}" y1="3" x2="${W / 2}" y2="${Hh - 3}"/><circle cx="${W / 2}" cy="${Hh / 2}" r="34"/><rect x="3" y="${Hh * 0.2}" width="${W * 0.15}" height="${Hh * 0.6}"/><rect x="${W - 3 - W * 0.15}" y="${Hh * 0.2}" width="${W * 0.15}" height="${Hh * 0.6}"/></g>${dots}</svg>
      <p class="muted small">${esc(H.short || H.name)} ataca → · ← ataca ${esc(A.short || A.name)}</p></div>
      <div><h4>📈 xG acumulado</h4><svg viewBox="0 0 400 130" class="xgchart"><path d="${line(1)}" fill="none" stroke="${mc.fill[0]}" stroke-width="2.5"/><path d="${line(2)}" fill="none" stroke="${mc.fill[1]}" stroke-width="2.5"/>${goalsAt}<line x1="${45 / 95 * 400}" y1="0" x2="${45 / 95 * 400}" y2="130" stroke="rgba(255,255,255,.15)" stroke-dasharray="3 4"/></svg>
      <p class="small"><b style="color:${mc.fill[0]}">${esc(H.short || H.name)} ${a.toFixed(2)}</b> · <b style="color:${mc.fill[1]}">${esc(A.short || A.name)} ${b.toFixed(2)}</b> xG · ${r.shots.filter(x => x.s === 0).length}-${r.shots.filter(x => x.s === 1).length} tiros</p>
      <p class="muted small">${a - b > 0.6 ? `${esc(H.name)} generó claramente más peligro.` : b - a > 0.6 ? `${esc(A.name)} generó claramente más peligro.` : 'Partido muy parejo en ocasiones.'}${(r.hg > r.ag && a < b - 0.3) || (r.ag > r.hg && b < a - 0.3) ? ' El resultado no refleja lo que pasó: hubo eficacia (o suerte).' : ''}</p></div></div>`;
  }
  function showReport(key, live) {
    const r = typeof key === 'object' ? key : S.reports[key];
    if (!r) return;
    const H = team(r.h), A = team(r.a);
    const nameOf = id => C.findPlayer(S, id)?.p.name || '';
    const stat = (label, a, b, fmt = x => x) => {
      const tot = (a + b) || 1;
      return `<div class="stat-row"><b>${fmt(a)}</b><div class="stat-bar"><i class="l" style="width:${a / tot * 100}%"></i><i class="r" style="width:${b / tot * 100}%"></i></div><b>${fmt(b)}</b><small>${label}</small></div>`;
    };
    const [sh, sa] = r.stats;
    const ratings = side => Object.entries(r.ratings).map(([id, rt]) => ({ id, rt, f: C.findPlayer(S, id) })).filter(x => x.f && x.f.team && x.f.team.id === (side === 0 ? r.h : r.a)).sort((a, b) => b.rt - a.rt);
    const goals = r.events.filter(e => e.type === 'goal' || e.type === 'red');
    modal(`
      <div class="report">
        <div class="score-head">
          <div>${crest(H, 64)}<strong>${esc(H.name)}</strong><small>${goals.filter(e => e.side === 0).map(e => `${e.type === 'red' ? '🟥' : '⚽'} ${esc(e.pid ? nameOf(e.pid).split(' ').slice(-1)[0] : 'p.p.')} ${esc(e.label || e.min + "'")}`).join('<br>')}</small></div>
          <div class="score">${r.hg} - ${r.ag}<small>${r.pens ? `Penaltis ${r.pens[0]}-${r.pens[1]} · ` : ''}${esc(r.compName || '')} ${r.label ? '· ' + esc(r.label) : r.round != null ? '· Jornada ' + (r.round + 1) : ''}</small></div>
          <div>${crest(A, 64)}<strong>${esc(A.name)}</strong><small>${goals.filter(e => e.side === 1).map(e => `${e.type === 'red' ? '🟥' : '⚽'} ${esc(e.pid ? nameOf(e.pid).split(' ').slice(-1)[0] : 'p.p.')} ${esc(e.label || e.min + "'")}`).join('<br>')}</small></div>
        </div>
        <div class="stats-box">
          ${stat('Posesión', sh.poss, sa.poss, x => x + '%')}${stat('Tiros', sh.shots, sa.shots)}${stat('A puerta', sh.onT, sa.onT)}
          ${stat('xG', sh.xg, sa.xg, x => x.toFixed(2))}${stat('Córners', sh.corners, sa.corners)}${stat('Paradas', sh.saves, sa.saves)}${stat('Amarillas', sh.yc, sa.yc)}
        </div>
        ${r.shots?.length ? matchAnalysisHTML(r, H, A) : ''}
        ${r.motm ? `<p class="center motm">⭐ Jugador del partido: <b>${esc(nameOf(r.motm))}</b> (${r.ratings[r.motm]})</p>` : ''}
        <div class="grid two">${[0, 1].map(s => `<div><h4>${esc((s ? A : H).name)}</h4><table class="tbl compact">${ratings(s).map(x => `<tr><td>${pos(x.f.p.pos)}</td><td>${esc(x.f.p.name)}</td><td class="num"><span class="rt ${x.rt >= 7.5 ? 'g' : x.rt < 6 ? 'r' : ''}">${x.rt.toFixed(1)}</span></td></tr>`).join('')}</table></div>`).join('')}</div>
        <h4>Crónica</h4>
        <ul class="timeline">${r.events.filter(e => e.type !== 'kickoff' && !e.quiet).map(e => `<li class="ev-${e.type} ${e.side === 0 ? 'h' : e.side === 1 ? 'a' : 'n'}"><span class="min">${esc(e.label || e.min + "'")}</span>${e.side === 0 || e.side === 1 ? `<span class="ev-team">${crest(e.side === 0 ? H : A, 16)} ${esc((e.side === 0 ? H : A).short || '')}</span>` : ''}<span>${esc(e.text)}</span></li>`).join('')}</ul>
      </div>`, 'wide');
  }

  // ───────────── partido en directo ─────────────
  let week = null; // semana en curso (Career.beginWeek)

  function playMatchday(toMatch) {
    if (S.seasonOver) return showSeasonSummary();
    const decBefore = S.inbox.filter(m => m.decision && !m.done).length;
    const log = [];
    for (let i = 0; i < (toMatch ? 14 : 1); i++) {
      const dayName = C.DAYS[S.day];
      const r = C.advanceDay(S);
      if (r.match) { week = C.beginWeek(S); save(); showPrematch(r.match); return; }
      if (r.session && r.session !== 'match') log.push(`${dayName}: ${C.SESSIONS[r.session]?.label || ''}`);
      (r.events || []).forEach(e => log.push(`${e.decision ? '⚖️' : '📰'} ${e.title}`));
      if (r.endOfWeek || r.seasonOver) { save(); render(); autoNewsAI().then(() => aiFeed()); toast(`📅 Semana terminada.${log.length ? ' ' + esc(log.slice(-3).join(' · ')) : ''}`); if (S.seasonOver) showSeasonSummary(); return; }
      if (S.inbox.filter(m => m.decision && !m.done).length > decBefore) { save(); render(); toast(`⚖️ Ha pasado algo que requiere tu decisión: revisa la bandeja.`); return; }
    }
    save(); render();
    if (log.length) toast(esc(log.slice(-3).join(' · ')));
  }

  function backToHub() {
    $('#hub-match').hidden = true;
    $('#hub-match').innerHTML = '';
    week = null;
    save();
    view = 'home'; ui.lastView = null;
    render();
    window.scrollTo(0, 0);
    requestAnimationFrame(() => setTimeout(() => window.scrollTo({ top: 0, behavior: 'instant' }), 30));
    if (S.seasonOver) showSeasonSummary();
  }

  function nextPending() {
    if (!week) return;
    const p = week.pending.find(x => !x.done);
    if (!p) return finishWeek();
    if (p.home.xi.length < 11 && p.userSide === 0 || p.away.xi.length < 11 && p.userSide === 1) toast('⚠️ No tienes 11 jugadores disponibles.', 'error');
    showPrematch(p);
  }

  function finishWeek() {
    if (!week) return;
    const hadMatch = week.pending.length > 0;
    C.endWeek(S);
    week = null;
    save();
    $('#hub-match').hidden = true;
    render();
    if (!hadMatch) toast('Tu equipo no juega esta semana. Resto de partidos simulados.');
    if (S.seasonOver) showSeasonSummary();
  }

  const assistantTalk = (phase, sit) => ({ pre: { W: 'demand', D: 'motivate', L: 'motivate' }, half: { W: 'praise', D: 'motivate', L: 'demand' }, full: { W: 'praise', D: 'motivate', L: 'motivate' } }[phase][sit]);
  const myIds = p => (p.userSide === 0 ? p.home : p.away).xi.map(e => e.p.id).concat((p.userSide === 0 ? p.home : p.away).bench.map(b => b.id));

  function reactionsHTML(list) {
    const up = list.filter(r => r.mood === 'up').slice(0, 4), down = list.filter(r => r.mood === 'down').slice(-4).reverse();
    const WHY = { Tranquilo: 'valora la calma', Temperamental: 'se crece con la intensidad', Sensible: 'necesita confianza y elogios', Líder: 'responde a la exigencia', Profesional: 'estable, poco afectado' };
    const row = (r, ico) => `<li>${ico} <b>${esc(r.name)}</b> <small class="muted">${esc(r.pers)} · ${WHY[r.pers] || ''}</small></li>`;
    const avg = list.length ? list.reduce((a, r) => a + r.v, 0) / list.length : 0;
    const counts = {}; list.forEach(r => { if (r.mood !== 'same') counts[r.pers] = (counts[r.pers] || 0) + (r.mood === 'up' ? 1 : -1); });
    return `<p class="muted small">Efecto medio en el grupo: <b class="${avg >= 0 ? 'pos-t' : 'neg-t'}">${avg >= 0 ? '+' : ''}${avg.toFixed(1)}</b> · ${list.filter(r => r.mood === 'up').length} motivados, ${list.filter(r => r.mood === 'down').length} molestos, ${list.filter(r => r.mood === 'same').length} indiferentes</p>
      <div class="reactions">
      <div><h4>Reaccionan bien</h4><ul>${up.map(r => row(r, '😊')).join('') || '<li class="muted">Nadie en especial</li>'}</ul></div>
      <div><h4>Reaccionan mal</h4><ul>${down.map(r => row(r, '😟')).join('') || '<li class="muted">Nadie</li>'}</ul></div></div>`;
  }

  /** Rueda de prensa en el overlay del partido. */
  function pressModal(conf, onDone) {
    const ov = $('#ls-overlay');
    ov.hidden = false;
    const draw = (note) => {
      const qi = conf.questions.findIndex((q, i) => !conf.answered.includes(i));
      if (qi < 0) {
        ov.innerHTML = `<div class="card ov-card"><h2>🎤 Rueda de prensa terminada</h2>${note ? `<p class="banner b-gray">${esc(note)}</p>` : ''}<div class="pcard-actions"><button class="hub-btn" id="pr-done">Volver</button></div></div>`;
        $('#pr-done').onclick = () => { ov.hidden = true; onDone && onDone(); };
        return;
      }
      const q = conf.questions[qi];
      const pl = q.player ? C.findPlayer(S, q.player)?.p : null;
      ov.innerHTML = `<div class="card ov-card"><h2>🎤 Rueda de prensa <span class="muted small">${conf.answered.length + 1}/${conf.questions.length}</span></h2>
        ${note ? `<p class="banner b-gray">${esc(note)}</p>` : ''}
        <p class="press-q">📰 «${esc(q.q)}»</p>${pl ? `<p class="muted small">Sobre ${esc(pl.name)} · carácter ${C.persOf(pl)} · moral ${Math.round(pl.mor)}</p>` : ''}
        <div class="choice-grid">${q.a.map((a, i) => `<button class="choice" data-pa="${i}"><b>«${esc(a.t)}»</b></button>`).join('')}</div>
        <div class="pcard-actions"><button class="hub-btn ghost" id="pr-leave">Terminar la rueda de prensa</button></div></div>`;
      ov.querySelectorAll('[data-pa]').forEach(b => b.onclick = () => draw(C.answerPress(S, conf, qi, +b.dataset.pa)));
      $('#pr-leave').onclick = () => { ov.hidden = true; onDone && onDone(); };
    };
    if (!conf.questions.length) { toast('Hoy no hay preguntas de la prensa.'); ov.hidden = true; return; }
    draw();
  }

  function playerTalkModal(ids, onDone) {
    const ov = $('#ls-overlay');
    ov.hidden = false;
    const players = me().squad.filter(x => ids.includes(x.id));
    let sel = players[0]?.id;
    const draw = (note) => {
      const pl = players.find(x => x.id === sel);
      ov.innerHTML = `<div class="card ov-card"><h2>🗣️ Hablar con un jugador</h2>
        <select class="hub-select" id="pt-sel">${players.map(x => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(x.name)} · ${C.persOf(x)} · moral ${Math.round(x.mor)}</option>`).join('')}</select>
        ${pl ? `<p class="muted small">${esc(pl.name)} es <b>${C.persOf(pl)}</b>. Forma reciente: ${pl.form?.length ? (pl.form.reduce((a, b) => a + b, 0) / pl.form.length).toFixed(1) : '–'}</p>` : ''}
        <div class="talk-grid">${[['praise', '👏 Elogiar', 'Estás haciendo un gran trabajo.'], ['demand', '😤 Exigir', 'Espero mucho más de ti.'], ['calm', '🧘 Tranquilizar', 'Sin presión, confía en ti.'], ['promise', '🤝 Prometer minutos', 'Vas a tener tu oportunidad.']].map(([k, l, d]) => `<button class="talk" data-pk="${k}"><b>${l}</b><small>${d}</small></button>`).join('')}</div>
        ${note ? `<p class="banner b-gray">${esc(note)}</p>` : ''}
        <div class="pcard-actions"><button class="hub-btn" id="pt-done">Listo</button></div></div>`;
      $('#pt-sel').onchange = e => { sel = e.target.value; draw(); };
      ov.querySelectorAll('[data-pk]').forEach(b => b.onclick = () => { const r = C.talkPlayer(S, sel, b.dataset.pk); draw(r?.text); });
      $('#pt-done').onclick = () => { ov.hidden = true; onDone && onDone(); };
    };
    draw();
  }

  function showPrematch(p) {
    const H = team(p.h), A = team(p.a);
    const ctx = C.talkContext(S, p);
    const sit = ctx.sit;
    const opts = C.talkOptions(S, 'pre', ctx);
    const el = $('#hub-match');
    el.hidden = false;
    el.innerHTML = `<div class="live prematch">
      <p class="comp-tag">${esc(p.compName)} · ${esc(p.label)}</p>
      <div class="live-board">
        <div class="lt">${crest(H, 72)}<strong>${esc(H.name)}</strong><small class="muted">Media ${Math.round(C.teamStrength(H))}</small>${kitImg(H.id, matchColors(H.id, A.id).slots[0], 84)}</div>
        <div class="lc"><div class="live-score">VS</div><div class="muted small">${esc(p.opts.stadium || '')}</div>${p.opts.weather ? (() => { const w = C.Depth.WEATHER[p.opts.weather]; const tip = { rain: 'Campo pesado: más errores defensivos y tiros lejanos peligrosos.', storm: 'Tormenta: errores, cansancio y balones impredecibles.', heat: 'Calor: el equipo se cansa mucho antes. Rota y baja la presión.', wind: 'Viento: centros y tiros lejanos poco precisos.', snow: 'Nieve: errores y poco control.', fog: 'Niebla: menos tiros lejanos certeros.' }[p.opts.weather]; return `<div class="weather-chip" title="${esc(tip || '')}">${w.icon} ${w.label}</div>${tip ? `<div class="muted small">${esc(tip)}</div>` : ''}`; })() : ''}${p.opts.attendance ? `<div class="muted small">👥 ${p.opts.attendance.toLocaleString('es')} espectadores</div>` : ''}</div>
        <div class="lt">${crest(A, 72)}<strong>${esc(A.name)}</strong><small class="muted">Media ${Math.round(C.teamStrength(A))}</small>${kitImg(A.id, matchColors(H.id, A.id).slots[1], 84)}</div>
      </div>
      ${p.mgrBanned ? `<p class="banner b-red">🟥 Estás sancionado: verás el partido desde la grada. Dirige tu segundo entrenador${S.user.staff?.assistant ? ` (${esc(S.user.staff.assistant.name)}, ${'★'.repeat(S.user.staff.assistant.stars)})` : ''}: puedes preparar el once y la charla, pero no hacer cambios durante el partido.</p>` : ''}
      ${p.opts?.derby ? '<p class="banner b-yellow">🔥 ¡CLÁSICO! Partido de máxima rivalidad: más tensión, más tarjetas y posibles tanganas.</p>' : p.opts?.heated ? '<p class="banner b-gray">🌡️ Partido caliente: el árbitro estará atento a las protestas.</p>' : ''}
      ${p.lineupNotes?.length ? `<p class="banner b-yellow small">${p.lineupNotes.map(esc).join(' ')}</p>` : ''}
      ${(() => { const oppId = p.userSide === 0 ? p.a : p.h; const sg = C.matchSuggestions(S, oppId); const any = sg.swaps.length || sg.tactic || sg.famTip;
        return `<div class="card pm-sugg"><div class="card-head"><h3>🧑‍💼 Sugerencias del asistente</h3><label class="check-row small"><input type="checkbox" id="pm-autorot" ${S.user.autoRotate ? 'checked' : ''}> Rotación automática antes de cada partido</label></div>
          ${any ? `<ul class="sugg-list">${sg.swaps.map(sw => `<li>🔄 <b>${esc(sw.inName)}</b> por ${esc(sw.outName)} <span class="muted">— ${esc(sw.why)}${sw.gain > 0 ? ` (+${sw.gain} de rendimiento)` : ''}</span></li>`).join('')}
            ${sg.tactic ? `<li>📋 ${esc(sg.tactic.why)} <span class="muted">(${['defensiva', 'equilibrada', 'ofensiva'][sg.tactic.mentality + 1]}, presión ${['baja', 'media', 'alta'][sg.tactic.pressing + 1]}, línea ${['baja', 'media', 'alta'][sg.tactic.line + 1]})</span></li>` : ''}
            ${sg.famTip ? `<li>🤝 ${esc(sg.famTip)}</li>` : ''}</ul>
            <div class="btn-row">${sg.swaps.length || sg.tactic ? '<button class="hub-btn sm" id="pm-sugg-all">✅ Aplicar todo</button>' : ''}${sg.swaps.length ? '<button class="hub-btn sm ghost" id="pm-sugg-swaps">Solo cambios</button>' : ''}${sg.tactic ? '<button class="hub-btn sm ghost" id="pm-sugg-tac">Solo táctica</button>' : ''}</div>`
            : '<p class="muted small">✅ Todo en orden: once descansado y en su sitio.</p>'}</div>`; })()}
      ${(S.user.presets || []).some(Boolean) ? `<div class="card pm-presets"><h3>🗂️ Alineación para este partido</h3><div class="preset-row">${(S.user.presets || []).map((x, i) => x ? `<button class="preset-btn ${S.user.activePreset === i ? 'on' : ''}" data-pm-preset="${i}"><b>${esc(x.name)}</b><small>${esc(x.formation)}</small></button>` : '').join('')}</div>
        <p class="muted small">Once actual (${esc(S.user.formation)}): ${(p.userSide === 0 ? p.home : p.away)?.xi?.map(e => esc(e.p.name.split(' ').slice(-1)[0])).join(', ') || ''}</p></div>` : ''}
      <div class="card">
        <h3>🗣️ Charla previa <span class="muted small">· ${sit === 'W' ? 'Somos favoritos' : sit === 'L' ? 'Somos inferiores' : 'Partido igualado'}${ctx.big ? ' · Partido grande' : ''}${ctx.revenge ? ' · Toca revancha' : ''} · Moral del equipo ${C.teamMorale(S)}</span></h3>
        <div class="talk-grid">${opts.map(t => `<button class="talk" data-talk="${t.id}"><b>${t.label}</b><small>${t.desc}</small></button>`).join('')}</div>
        <div id="talk-result"></div>
      </div>
      <div class="live-ctrl">
        <button class="hub-btn ghost" id="pm-press">🎤 Rueda de prensa (opcional)</button>
        <button class="hub-btn ghost" id="pm-ptalk">🗣️ Hablar con un jugador</button>
        <label class="check-row"><input type="checkbox" id="assist-mode" ${ui.assist ? 'checked' : ''}> Dejar que el asistente dirija (sin pausas)</label>
        <button class="hub-btn ghost" id="pm-tactics">📋 Tácticas</button>
        <button class="hub-btn" id="pm-start">▶ Empezar partido</button>
      </div><div class="live-overlay" id="ls-overlay" hidden></div></div>`;
    let pressed = false;
    $('#pm-press').onclick = () => {
      if (pressed) return toast('Ya diste la rueda de prensa.');
      pressed = true;
      const oppId = p.userSide === 0 ? p.a : p.h;
      if (ui.ai.enabled) aiPressModal('pre', oppId, null); else pressModal(C.pressConference(S, 'pre', { oppId }));
    };
    $('#pm-ptalk').onclick = () => playerTalkModal(myIds(p));
    let talked = false;
    el.querySelectorAll('[data-talk]').forEach(b => b.onclick = () => {
      if (talked) return;
      talked = true;
      const r = C.teamTalk(S, 'pre', b.dataset.talk, sit, myIds(p));
      el.querySelectorAll('[data-talk]').forEach(x => { x.disabled = true; x.classList.toggle('on', x === b); });
      $('#talk-result').innerHTML = reactionsHTML(r);
    });
    const sugg = which => { const r = C.applySuggestions(S, p.userSide === 0 ? p.a : p.h, which); C.beginWeek(S); save(); toast('🧑‍💼 ' + esc(r.msg), 'ok'); showPrematch(p); };
    $('#pm-sugg-all') && ($('#pm-sugg-all').onclick = () => sugg('all'));
    $('#pm-sugg-swaps') && ($('#pm-sugg-swaps').onclick = () => sugg('swaps'));
    $('#pm-sugg-tac') && ($('#pm-sugg-tac').onclick = () => sugg('tactic'));
    $('#pm-autorot').onchange = e => { S.user.autoRotate = e.target.checked; save(); toast(e.target.checked ? 'El asistente rotará a los cansados antes de cada partido.' : 'Rotación automática desactivada.'); };
    el.querySelectorAll('[data-pm-preset]').forEach(b => b.onclick = () => {
      const r = C.loadPreset(S, +b.dataset.pmPreset);
      C.beginWeek(S); // vuelve a preparar el partido con el nuevo once
      save(); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error');
      showPrematch(p);
    });
    $('#pm-tactics').onclick = () => { el.hidden = true; week = null; view = 'tactics'; render(); toast('Ajusta tu once y vuelve a pulsar Jugar.'); };
    $('#pm-start').onclick = () => {
      ui.assist = $('#assist-mode').checked || !!p.mgrBanned;
      if (!talked) C.teamTalk(S, 'pre', ui.assist ? assistantTalk('pre', sit) : 'none', sit, myIds(p));
      // los cambios de once/charla deben reflejarse: recrear el partido si aún no empezó
      p.runner.change({ side: p.userSide, manual: !ui.assist });
      liveMatch(p);
    };
  }

  /** Energía que le queda a un jugador en el partido (combina su físico de partida y el cansancio acumulado). */
  const energy = e => Math.max(0, Math.min(100, (e.p.fit ?? 100) * (1 - 0.45 * Math.min(1, (1 - e.fatigue) / 0.16))));

  /** Vallas del partido: las de la competición si existen, si no las del país de la liga, mezcladas con genéricas. */
  const ISO3 = { England: 'ENG', Spain: 'ESP', Italy: 'ITA', Germany: 'DEU', France: 'FRA', Portugal: 'PRT', Netherlands: 'NLD', Argentina: 'ARG', Brazil: 'BRA', Mexico: 'MEX', Ecuador: 'ECU',
    Colombia: 'COL', Chile: 'CHL', Uruguay: 'URY', Peru: 'PER', Paraguay: 'PRY', Bolivia: 'BOL', Venezuela: 'VEN', Belgium: 'BEL', Turkey: 'TUR', 'Saudi Arabia': 'SAU', USA: 'USA' };
  const COMP_BOARDS = { LIB: 'competition-LIBERT', SUD: 'competition-SUD', REC: 'competition-LIBERT', UEL: 'competition-EUROPA', CCC: 'competition-NA_CCL', 'CUP-Spain': 'competition-ESP-CUP', 'SUP-Spain': 'competition-ESP-SCUP',
    PL: 'competition-ENG1', LL: 'competition-ESP1', L1: 'competition-FRA1', PPL: 'competition-PRT1', BRA: 'competition-BRA1' };
  function adboardsFor(p) {
    const A = ui.adboards || {};
    const lg = S.leagues[p.comp] || S.leagues[team(p.h).leagueId];
    const cup = S.cups?.[p.comp];
    const country = cup?.country || lg?.country || team(p.h).country;
    const folders = [COMP_BOARDS[p.comp], ISO3[country] && `country-${ISO3[country]}`].filter(f => f && A[f]);
    const files = folders.flatMap(f => A[f].map(x => `/datapack/adboards/${f}/${encodeURIComponent(x)}`));
    const gen = (A.generic || []).map(x => `/datapack/adboards/generic/${encodeURIComponent(x)}`);
    const pool = files.length ? files.concat(gen.slice(0, Math.ceil(files.length / 3))) : gen;
    const out = pool.slice().sort(() => Math.random() - 0.5);
    return out.slice(0, 14);
  }

  /** Colores de camiseta de un equipo ([principal, secundario]) para una equipación. */
  function kitColors(tid, slot = 'home') {
    const k = (ui.kits || {})[tid] || {};
    if (slot !== 'home') return k.colors?.[slot] || null;
    return k.colors?.home || k.crest || null;
  }
  const colorDist = (a, b) => { const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); const x = p(a), y = p(b); return Math.sqrt(x.reduce((s, v, i) => s + (v - y[i]) ** 2, 0)); };
  /** Colores del partido: local con su primera equipación; visitante con la que no se confunda. */
  function matchColors(h, a) {
    const home = kitColors(h, 'home') || ['#2563eb', '#ffffff'];
    const opts = [kitColors(a, 'home'), kitColors(a, 'away'), kitColors(a, 'third'), ((ui.kits || {})[a]?.crest || []).slice().reverse(), ['#f5f5f5', '#111111'], ['#111111', '#f5f5f5']].filter(c => c && c[0]);
    const away = opts.find(c => colorDist(c[0], home[0]) > 110) || ['#dc2626', '#ffffff'];
    const slot = away === kitColors(a, 'away') ? 'away' : away === kitColors(a, 'third') ? 'third' : 'home';
    return { fill: [home[0], away[0]], trim: [home[1], away[1]], slots: ['home', slot] };
  }
  const kitImg = (tid, slot, size = 64) => { const u = (ui.kits || {})[tid]?.kits?.[slot]; return u ? `<img class="kit-img" src="${u}" alt="" style="width:${size}px;height:${size}px">` : ''; };

  function liveMatch(p) {
    const r = p.runner;
    const H = team(p.h), A = team(p.a);
    const me = p.userSide;
    const el = $('#hub-match');
    el.hidden = false;
    el.innerHTML = `
      <div class="live">
        <p class="comp-tag">${esc(p.compName)} · ${esc(p.label)}${p.item?.opts?.agg ? ` · Ida: ${team(p.item.tie.a).short} ${p.item.tie.m[0].r.hg}-${p.item.tie.m[0].r.ag} ${team(p.item.tie.b).short}` : ''}</p>
        <div class="live-board">
          <div class="lt">${crest(H, 64)}<strong>${esc(H.name)}</strong></div>
          <div class="lc"><div class="live-score"><span id="ls-h">0</span> - <span id="ls-a">0</span></div><div class="live-min" id="ls-min">0'</div><div class="live-prog"><i id="ls-prog"></i></div>
            <div class="momentum" title="Quién domina el partido ahora"><svg id="ls-mom" viewBox="0 0 90 30" preserveAspectRatio="none"></svg><small id="ls-mom-t" class="muted">Partido igualado</small></div></div>
          <div class="lt">${crest(A, 64)}<strong>${esc(A.name)}</strong></div>
        </div>
        <div class="live-body">
          <div class="live-main">
            <div class="pitch2d-wrap ${ui.pitch2d === false ? 'off' : ''}" id="ls-pitch-wrap">
              <canvas id="ls-pitch"></canvas>
              <div class="pitch2d-bar"><span class="kit" style="--c:#2563eb"></span>${esc(H.short || H.name)} <span class="muted small">ataca →</span><span class="grow"></span><label class="check-row small"><input type="checkbox" id="ls-names" ${ui.pitchNames ? 'checked' : ''}> Nombres</label><span class="grow"></span><span class="muted small">← ataca</span> ${esc(A.short || A.name)}<span class="kit" style="--c:#dc2626"></span></div>
            </div>
            <ul class="timeline live-feed" id="ls-feed"></ul>
          </div>
          <aside class="live-side card" id="ls-side"></aside>
        </div>
        <div class="live-ctrl" id="ls-ctrl">
          <div class="seg"><button data-speed="1" class="on">x1</button><button data-speed="3">x3</button><button data-speed="10">x10</button></div>
          <button class="hub-btn ghost" id="ls-pause">⏸ Pausa</button>
          <button class="hub-btn ghost" id="ls-view">${ui.pitch2d === false ? '🏟️ Ver campo' : '📝 Solo texto'}</button>
          <button class="hub-btn ghost" id="ls-changes">🔁 Cambios y tácticas</button>
          <button class="hub-btn ghost" id="ls-skip">⏭ Simular hasta el final</button>
        </div>
        <div class="live-overlay" id="ls-overlay" hidden></div>
      </div>`;
    let speed = 1, timer = null, paused = false;
    const feed = $('#ls-feed');
    const mc = matchColors(p.h, p.a);
    const pitch = window.__pitch = window.Pitch2D ? Pitch2D.create($('#ls-pitch'), { adboards: adboardsFor(p), side: i => r.side(i), speed: () => speed, onGoal: ev => releaseGoal(ev), weather: p.opts?.weather, possession: () => { const st = r.stats, t = st[0].poss + st[1].poss; return t ? st[0].poss / t : 0.5; }, colors: mc.fill, trim: mc.trim, mine: me, showNames: () => !!ui.pitchNames }) : null;
    el.querySelectorAll('.pitch2d-bar .kit').forEach((k, i) => { k.style.setProperty('--c', mc.fill[i]); k.style.borderColor = mc.trim[i]; });
    $('#ls-names').onchange = e => { ui.pitchNames = e.target.checked; };
    $('#ls-view').onclick = () => { ui.pitch2d = ui.pitch2d === false; $('#ls-pitch-wrap').classList.toggle('off', ui.pitch2d === false); $('#ls-view').textContent = ui.pitch2d === false ? '🏟️ Ver campo' : '📝 Solo texto'; };
    // dominio del partido: tiros, córners, contras y goles empujan la barra hacia un lado
    let mom = 0; const momHist = []; let momMin = -1;
    const MOM_W = { goal: 0.55, shot: 0.12, miss: 0.16, woodwork: 0.2, corner: 0.07, counter: 0.1, freekick: 0.06, penalty: 0.25, 'pen-miss': 0.15, possession: 0.05 };
    const momentum = evs => {
      for (const e of evs) {
        let w = MOM_W[e.type] || 0, sd = e.side;
        if (e.type === 'save' || e.type === 'pen-saved') { w = 0.14; sd = 1 - e.side; } // la parada es de quien defiende: empuja el que dispara
        if (!w || (sd !== 0 && sd !== 1)) continue;
        mom = Math.max(-1, Math.min(1, mom + (sd === 0 ? w : -w)));
      }
    };
    const drawMom = () => {
      const m = parseInt(r.minuteLabel) || 0;
      if (m !== momMin) { momMin = m; mom *= 0.9; momHist.push(mom); if (momHist.length > 95) momHist.shift(); }
      const svg = $('#ls-mom'); if (!svg) return;
      const n = Math.max(1, momHist.length);
      svg.innerHTML = `<line x1="0" y1="15" x2="90" y2="15" stroke="rgba(255,255,255,.2)" stroke-width="0.5"/>` + momHist.map((v, i) => `<rect x="${i * 90 / 95}" y="${v > 0 ? 15 - v * 14 : 15}" width="${90 / 95 * 0.85}" height="${Math.abs(v) * 14}" fill="${v > 0 ? mc.fill[0] : mc.fill[1]}" opacity="0.85"/>`).join('');
      const t = $('#ls-mom-t'); if (t) t.textContent = mom > 0.25 ? `Domina ${H.short || H.name}` : mom < -0.25 ? `Domina ${A.short || A.name}` : 'Partido igualado';
    };
    const addEvs = evs => { momentum(evs); addEvs0(evs); };
    const addEvs0 = evs => evs.filter(e => !e.quiet).forEach(e => {
      if (e.type === 'kickoff' && feed.childElementCount) return;
      const li = document.createElement('li');
      li.className = `ev-${e.type} ${e.side === 0 ? 'h' : e.side === 1 ? 'a' : 'n'}`;
      const tm = e.side === 0 ? H : e.side === 1 ? A : null;
      li.innerHTML = `<span class="min">${esc(e.label || e.min + "'")}</span>${tm ? `<span class="ev-team">${crest(tm, 16)} ${esc(tm.short || '')}</span>` : ''}<span>${esc(e.text)}</span>`;
      feed.prepend(li);
      if (e.type === 'goal') { const b = el.querySelector('.live-board'); b.classList.add('flash'); setTimeout(() => b?.classList.remove('flash'), 900); }
    });
    // el gol (marcador, crónica y destello) espera a que el balón entre en la red en la vista 2D
    const held = [];
    const live2d = () => !!pitch && speed < 10 && ui.pitch2d !== false && !document.hidden;
    const flushHeld = () => { if (held.length) { addEvs(held.splice(0)); refresh(); } };
    const releaseGoal = ev => {
      const i = held.indexOf(ev);
      if (i < 0) return;
      let j = i + 1; while (j < held.length && held[j].type !== 'goal') j++;
      addEvs(held.splice(0, j)); refresh();
    };
    const emit = evs => {
      if (!evs?.length) { pitch?.onEvents([]); return; }
      if (evs.some(e => e.type === 'half' || e.type === 'kickoff')) flushHeld();
      if (!live2d()) { flushHeld(); addEvs(evs); pitch?.onEvents(evs); refresh(); return; }
      const gi = evs.findIndex(e => e.type === 'goal');
      if (gi < 0 && !held.length) { addEvs(evs); pitch.onEvents(evs); refresh(); return; }
      const cut = gi < 0 ? 0 : gi;
      addEvs(evs.slice(0, cut)); held.push(...evs.slice(cut));
      pitch.onEvents(evs); refresh();
    };
    const refresh = () => {
      const sc = r.score.slice();
      for (const e of held) if (e.type === 'goal' && (e.side === 0 || e.side === 1)) sc[e.side]--;
      $('#ls-h').textContent = sc[0]; $('#ls-a').textContent = sc[1];
      $('#ls-min').textContent = r.finished ? 'Final' : r.minuteLabel;
      drawMom();
      $('#ls-prog').style.width = (r.tickIndex / r.totalTicks * 100) + '%';
      const st = r.stats, side = r.side(me);
      $('#ls-side').innerHTML = `
        <div class="mini-stats"><span>${st[0].poss + st[1].poss ? Math.round(st[0].poss / (st[0].poss + st[1].poss) * 100) : 50}%</span><small>Posesión</small><span>${st[1].poss + st[0].poss ? Math.round(st[1].poss / (st[0].poss + st[1].poss) * 100) : 50}%</span>
          <span>${st[0].shots}</span><small>Tiros</small><span>${st[1].shots}</span><span>${st[0].onT}</span><small>A puerta</small><span>${st[1].onT}</span><span>${st[0].xg.toFixed(1)}</span><small>xG</small><span>${st[1].xg.toFixed(1)}</span></div>
        <h4>Tu equipo · ${side.subs}/5 cambios</h4>
        <ul class="live-xi">${side.on.map(e => `<li>${pos(e.slot)} <span>${esc(e.p.name.split(' ').slice(-1)[0])}</span>${bar(energy(e))}<small class="muted">${Math.round(energy(e))}%</small></li>`).join('')}</ul>`;
    };
    // decisiones: 1-2 momentos al azar si dirige el usuario
    const decTicks = [];
    if (!ui.assist) {
      const n = Math.random() < 0.55 ? 2 : 1;
      for (let i = 0; i < n; i++) decTicks.push(Math.floor(r.totalTicks * (0.2 + Math.random() * 0.65)));
    }
    const usedDec = [];
    r.askPenalties(me, !ui.assist);
    let busySince = 0;
    const tick = () => {
      if (paused || r.finished) return;
      // la vista 2D está reproduciendo una jugada (gol, tiro, córner…): el reloj espera, como en la tele
      if (pitch && speed < 10 && ui.pitch2d !== false && pitch.busy()) {
        busySince ||= Date.now();
        if (Date.now() - busySince < 9000) return;
      }
      if (busySince) flushHeld(); // la jugada se atascó: se muestra todo
      busySince = 0;
      const evs = r.step();
      emit(evs);
      const pr = r.pendingProtest;
      if (pr) {
        if (ui.assist || p.mgrBanned) emit(r.resolveProtest('calm'));
        else { stop(); paused = true; protestOverlay(p, pr, () => { paused = false; refresh(); start(); }); return; }
      }
      if (r.mgrOff && !p._mgrOffShown) { p._mgrOffShown = true; ui.assist = true; const b = $('#ls-changes'); if (b) { b.disabled = true; b.title = 'Estás expulsado: dirige el segundo entrenador'; } toast('🟥 Te han expulsado: ves el resto desde la grada. Dirige tu segundo entrenador.', 'error'); }
      const pp = r.pendingPenalty;
      if (pp) { stop(); paused = true; penaltyOverlay(p, pp, () => { paused = false; refresh(); start(); }); return; }
      if (decTicks.includes(r.tickIndex) && !r.atHalfTime) {
        const sd = r.side(me);
        const dec = C.matchDecision(S, { side: me, minute: parseInt(r.minuteLabel) || 0, score: r.score, on: sd.on, bench: sd.bench, booked: r.hook.booked(me) }, usedDec);
        if (dec) { usedDec.push(dec.id); stop(); paused = true; decisionOverlay(p, dec, () => { paused = false; refresh(); start(); }); return; }
      }
      if (r.atHalfTime && !p._htDone) { p._htDone = true; if (ui.assist) autoHalfTime(p); else { stop(); halfTime(p); } }
      if (r.finished) { stop(); let waited = 0; const fin = () => { if (held.length && live2d() && pitch.busy() && waited++ < 30) return setTimeout(fin, 300); flushHeld(); fullTime(p); }; fin(); }
    };
    const start = () => { stop(); timer = setInterval(tick, 260 / speed); };
    const stop = () => { clearInterval(timer); timer = null; };
    el.querySelectorAll('[data-speed]').forEach(b => b.onclick = () => { speed = +b.dataset.speed; el.querySelectorAll('[data-speed]').forEach(x => x.classList.toggle('on', x === b)); if (!paused && !r.finished) start(); });
    $('#ls-pause').onclick = () => { paused = !paused; $('#ls-pause').textContent = paused ? '▶ Reanudar' : '⏸ Pausa'; if (!paused) start(); };
    $('#ls-changes').onclick = () => { paused = true; $('#ls-pause').textContent = '▶ Reanudar'; changesPanel(p, () => { paused = false; $('#ls-pause').textContent = '⏸ Pausa'; pitch?.sync(); refresh(); start(); }); };
    $('#ls-skip').onclick = () => {
      stop();
      if (!p._htDone) { addEvs(r.toHalfTime()); p._htDone = true; autoHalfTime(p); }
      flushHeld(); addEvs(r.toEnd()); refresh(); fullTime(p);
    };
    p._resume = () => { $('#ls-overlay').hidden = true; pitch?.sync(); refresh(); start(); };
    p._addEvs = emit; p._refresh = refresh;
    window.__live = { r, held };
    addEvs(r.step()); refresh(); start();
  }

  /** Decisión polémica: ¿protestas al árbitro? */
  function protestOverlay(p, pr, onDone) {
    const ov = $('#ls-overlay');
    ov.hidden = false;
    const heated = p.opts?.heated;
    ov.innerHTML = `<div class="card ov-card"><h2>😠 ${esc(pr.reason)} · ${pr.min}'</h2><p class="muted">${esc(pr.text)}</p>
      <p>El banquillo está que arde${heated ? ' y es un partido caliente: el árbitro está con la mano rápida' : ''}. ¿Cómo reaccionas?</p>
      <div class="choice-grid">
        <button class="choice" data-pr="angry"><b>🤬 Protestar a gritos</b><small>El equipo se enchufa, pero te juegas la amarilla o la roja (${heated ? 'muy probable' : 'probable'}).</small></button>
        <button class="choice" data-pr="firm"><b>🗣️ Pedir explicaciones</b><small>Un poco de empuje al equipo; pequeño riesgo de amarilla.</small></button>
        <button class="choice" data-pr="calm"><b>🧘 Mantener la calma</b><small>Sin riesgo. Pides concentración a los tuyos.</small></button>
      </div></div>`;
    ov.querySelectorAll('[data-pr]').forEach(b => b.onclick = () => { ov.hidden = true; p._addEvs && p._addEvs(p.runner.resolveProtest(b.dataset.pr)); onDone && onDone(); });
  }
  function penaltyOverlay(p, pp, onDone) {
    const ov = $('#ls-overlay');
    ov.hidden = false;
    ov.innerHTML = `<div class="card ov-card"><h2>❗ ¡Penalti a favor! <span class="muted small">${esc(p.runner.minuteLabel)}</span></h2>
      <p>¿Quién lo tira? Se muestra su acierto estimado (media ajustada a su puesto y su cansancio).</p>
      <div class="choice-grid">${pp.candidates.map((c, i) => `<button class="choice" data-pen="${c.p.id}"><b>${pos(c.slot)} ${esc(c.p.name)} ${S.user.penTaker === c.p.id ? '<span class="tag t-yellow">⭐ Lanzador designado</span>' : ''}${i === 0 ? '<span class="tag t-green">Recomendado</span>' : ''}</b><small>Acierto ${c.score} · ${C.persOf(c.p)} · moral ${Math.round(c.p.mor)}</small></button>`).join('')}</div></div>`;
    ov.querySelectorAll('[data-pen]').forEach(b => b.onclick = () => {
      const evs = p.runner.resolvePenalty(b.dataset.pen);
      p._addEvs(evs);
      const scored = evs.some(e => e.type === 'goal');
      const taker = C.findPlayer(S, b.dataset.pen)?.p;
      if (taker) taker.mor = Math.max(10, Math.min(100, taker.mor + (scored ? 4 : -5)));
      ov.innerHTML = `<div class="card ov-card"><h2>${scored ? '⚽ ¡GOOOL!' : '❌ ¡Fallado!'}</h2><p>${esc(evs.filter(e => e.type !== 'crowd').map(e => e.text).join(' '))}</p><div class="pcard-actions"><button class="hub-btn" id="pen-go">▶ Seguir</button></div></div>`;
      $('#pen-go').onclick = () => { ov.hidden = true; onDone(); };
    });
  }

  /** Muestra una decisión del partido y aplica la opción elegida con los ganchos del motor. */
  function decisionOverlay(p, dec, onDone) {
    const r = p.runner, side = p.userSide, H = r.hook;
    const ov = $('#ls-overlay');
    ov.hidden = false;
    ov.innerHTML = `<div class="card ov-card"><h2>${esc(dec.title)} <span class="muted small">${esc(r.minuteLabel)}</span></h2><p>${esc(dec.text)}</p>
      <div class="choice-grid">${dec.options.map((o, i) => `<button class="choice" data-dec="${i}"><b>${esc(o.label)}</b></button>`).join('')}</div></div>`;
    const bestBench = (outId) => {
      const sd = r.side(side);
      const out = sd.on.find(e => e.p.id === outId);
      if (!out) return null;
      const group = CareerCore.POS_GROUP[out.slot];
      return sd.bench.filter(b => !b.inj && CareerCore.POS_GROUP[b.pos] === group).sort((a, b) => b.ovr - a.ovr)[0] || sd.bench.filter(b => b.pos !== 'GK')[0];
    };
    const apply = (a) => {
      const evs = [];
      if (a.penTaker) H.setPenTaker(side, a.penTaker);
      if (a.knock) H.setKnock(side, a.knock, true);
      if (a.hot) H.setHot(side, a.hot, true);
      if (a.hotOff) { r.side(side).on.forEach(e => H.setHot(side, e.p.id, false)); }
      if (a.cardRisk) H.cardRisk(side, a.cardRisk);
      if (a.boostAll) H.boostAll(side, a.boostAll);
      (a.boost || []).forEach(([pid, v]) => H.boost(side, pid, v));
      (a.mor || []).forEach(([pid, v]) => { const pl = me().squad.find(x => x.id === pid); if (pl) pl.mor = Math.max(10, Math.min(100, pl.mor + v)); });
      if (a.fans) S.user.fans = Math.max(5, Math.min(100, S.user.fans + a.fans));
      if (a.mentality !== undefined || a.pressing !== undefined) evs.push(...r.change({ side, mentality: a.mentality, pressing: a.pressing }));
      if (a.sub) { const inn = bestBench(a.sub); if (inn) evs.push(...r.change({ side, subs: [{ outId: a.sub, inId: inn.id }] })); }
      if (a.subIn) {
        const sd = r.side(side), y = sd.bench.find(b => b.id === a.subIn);
        const out = y && sd.on.filter(e => e.slot !== 'GK' && CareerCore.POS_GROUP[e.slot] === CareerCore.POS_GROUP[y.pos]).sort((x, z) => x.fatigue - z.fatigue)[0];
        if (out) evs.push(...r.change({ side, subs: [{ outId: out.p.id, inId: y.id }] }));
      }
      if (a.goal) {
        const sh = r.side(side).on.filter(e => e.slot !== 'GK').sort((x, z) => z.p.ovr - x.p.ovr)[0];
        if (sh) evs.push(...H.goal(side, sh.p.id, `${sh.p.name} aparece en el área y marca tras el arreón final.`));
      }
      return evs;
    };
    ov.querySelectorAll('[data-dec]').forEach(b => b.onclick = () => {
      const o = dec.options[+b.dataset.dec];
      const a = o.act || {};
      let note = o.note || '';
      const evs = [];
      if (a.chance !== undefined) {
        const base = { ...a }; delete base.chance; delete base.ok; delete base.fail; delete base.okNote; delete base.failNote;
        evs.push(...apply(base));
        const ok = H.rng() < a.chance;
        if (ok && a.ok) evs.push(...apply(a.ok));
        if (!ok && a.fail) evs.push(...apply(a.fail));
        note = ok ? a.okNote : a.failNote;
      } else evs.push(...apply(a));
      if (o.mor) me().squad.forEach(x => { x.mor = Math.max(10, Math.min(100, x.mor + o.mor)); });
      evs.push(...H.event(side, `🧠 ${note}`));
      p._addEvs(evs);
      ov.innerHTML = `<div class="card ov-card"><h2>${esc(dec.title)}</h2><p class="banner b-gray">${esc(note)}</p><div class="pcard-actions"><button class="hub-btn" id="dec-go">▶ Seguir</button></div></div>`;
      $('#dec-go').onclick = () => { ov.hidden = true; onDone(); };
    });
  }

  function autoHalfTime(p) {
    const sc = p.runner.score, d = p.userSide === 0 ? sc[0] - sc[1] : sc[1] - sc[0];
    const sit = d > 0 ? 'W' : d < 0 ? 'L' : 'D';
    C.teamTalk(S, 'half', assistantTalk('half', sit), sit, p.runner.side(p.userSide).on.map(e => e.p.id));
  }

  function halfTime(p) {
    const r = p.runner, sc = r.score, st = r.stats;
    const d = p.userSide === 0 ? sc[0] - sc[1] : sc[1] - sc[0];
    const sit = d > 0 ? 'W' : d < 0 ? 'L' : 'D';
    const ov = $('#ls-overlay');
    ov.hidden = false;
    ov.innerHTML = `<div class="card ov-card">
      <h2>⏸️ Descanso · ${sc[0]} - ${sc[1]}</h2>
      <p class="muted">Posesión ${Math.round(st[0].poss / Math.max(1, st[0].poss + st[1].poss) * 100)}%-${Math.round(st[1].poss / Math.max(1, st[0].poss + st[1].poss) * 100)}% · Tiros ${st[0].shots}-${st[1].shots} · xG ${st[0].xg.toFixed(2)}-${st[1].xg.toFixed(2)} · ${sit === 'W' ? 'Vamos ganando' : sit === 'L' ? 'Vamos perdiendo' : 'Empate'}</p>
      <h3>🗣️ Charla del descanso</h3>
      <div class="talk-grid">${C.talkOptions(S, 'half', C.talkContext(S, p, sc, st)).map(t => `<button class="talk" data-talk="${t.id}"><b>${t.label}</b><small>${t.desc}</small></button>`).join('')}</div>
      <div id="ht-result"></div>
      <div class="pcard-actions"><button class="hub-btn ghost" id="ht-changes">🔁 Cambios y tácticas</button><button class="hub-btn" id="ht-go">▶ Segunda parte</button></div></div>`;
    let talked = false;
    ov.querySelectorAll('[data-talk]').forEach(b => b.onclick = () => {
      if (talked) return; talked = true;
      const res = C.teamTalk(S, 'half', b.dataset.talk, sit, r.side(p.userSide).on.map(e => e.p.id));
      ov.querySelectorAll('[data-talk]').forEach(x => { x.disabled = true; x.classList.toggle('on', x === b); });
      $('#ht-result').innerHTML = reactionsHTML(res);
    });
    $('#ht-changes').onclick = () => changesPanel(p, () => halfTime(p));
    $('#ht-go').onclick = () => { if (!talked) autoHalfTime(p); p._resume(); };
  }

  function changesPanel(p, onClose) {
    const r = p.runner, side = r.side(p.userSide);
    let out = null, inn = null;
    const ov = $('#ls-overlay');
    ov.hidden = false;
    const draw = () => {
      const sd = r.side(p.userSide);
      ov.innerHTML = `<div class="card ov-card">
        <h2>🔁 Cambios y tácticas <span class="muted small">${sd.subs}/5 cambios</span></h2>
        <div class="grid two">
          <div><h4>En el campo (sale)</h4><div class="cand-list">${sd.on.map(e => `<button class="cand ${out === e.p.id ? 'sel' : ''}" data-out="${e.p.id}">${pos(e.slot)}<span class="nm">${esc(e.p.name)}</span><small class="muted">${Math.round(energy(e))}% energía</small>${ovrBadge(e.p.ovr)}</button>`).join('')}</div></div>
          <div><h4>Banquillo (entra)</h4><div class="cand-list">${sd.bench.map(b => `<button class="cand ${inn === b.id ? 'sel' : ''}" data-in="${b.id}">${pos(b.pos)}<span class="nm">${esc(b.name)}</span><small class="muted">${Math.round(b.fit)}%</small>${ovrBadge(b.ovr)}</button>`).join('') || '<p class="muted">Sin suplentes</p>'}</div></div>
        </div>
        <div class="pcard-actions" style="justify-content:flex-start"><button class="hub-btn sm" id="do-sub" ${out && inn && sd.subs < 5 ? '' : 'disabled'}>Hacer cambio</button></div>
        <h4>Mentalidad</h4><div class="seg full">${[[-1, '🛡️ Defensiva'], [0, '⚖️ Equilibrada'], [1, '⚔️ Ofensiva']].map(([v, l]) => `<button class="${sd.mentality === v ? 'on' : ''}" data-ment="${v}">${l}</button>`).join('')}</div>
        <h4>Presión</h4><div class="seg full">${[[-1, '🧱 Baja'], [0, 'Media'], [1, '🔥 Alta']].map(([v, l]) => `<button class="${sd.pressing === v ? 'on' : ''}" data-press="${v}">${l}</button>`).join('')}</div>
        <div class="pcard-actions"><button class="hub-btn" id="ch-close">Volver al partido</button></div></div>`;
      ov.querySelectorAll('[data-out]').forEach(b => b.onclick = () => { out = b.dataset.out; draw(); });
      ov.querySelectorAll('[data-in]').forEach(b => b.onclick = () => { inn = b.dataset.in; draw(); });
      ov.querySelectorAll('[data-ment]').forEach(b => b.onclick = () => { p._addEvs(r.change({ side: p.userSide, mentality: +b.dataset.ment })); draw(); });
      ov.querySelectorAll('[data-press]').forEach(b => b.onclick = () => { r.change({ side: p.userSide, pressing: +b.dataset.press }); draw(); });
      const ds = $('#do-sub');
      if (ds) ds.onclick = () => { p._addEvs(r.change({ side: p.userSide, subs: [{ outId: out, inId: inn }] })); out = inn = null; draw(); };
      $('#ch-close').onclick = () => { ov.hidden = true; onClose && onClose(); };
    };
    draw();
  }

  function fullTime(p) {
    if (!week || p._ftShown) return;
    p._ftShown = true;
    const report = C.completeUserMatch(S, p);
    ui.justPlayed = report.key; ui.justPlayedWeek = S.week;
    if (ui.ai.enabled) aiChronicle(report);
    const sc = [report.hg, report.ag];
    const d = p.userSide === 0 ? sc[0] - sc[1] : sc[1] - sc[0];
    const won = d > 0 || (report.pens && (p.userSide === 0 ? report.pens[0] > report.pens[1] : report.pens[1] > report.pens[0]));
    const sit = won ? 'W' : d === 0 ? 'D' : 'L';
    p._refresh && p._refresh();
    $('#ls-ctrl').hidden = true;
    const ov = $('#ls-overlay');
    ov.hidden = false;
    const more = week.pending.some(x => !x.done);
    ov.innerHTML = `<div class="card ov-card">
      <h2>🏁 Final · ${sc[0]} - ${sc[1]}${report.pens ? ` <small>(pen. ${report.pens[0]}-${report.pens[1]})</small>` : ''}</h2>
      <p class="muted">${sit === 'W' ? '¡Victoria!' : sit === 'L' ? 'Derrota.' : 'Empate.'} ${report.motm ? `Jugador del partido: ${esc(C.findPlayer(S, report.motm)?.p.name || '')}` : ''}</p>
      <h3>🗣️ Charla final</h3>
      <div class="talk-grid">${C.talkOptions(S, 'full', { ...C.talkContext(S, p, sc, report.stats), res: won ? 1 : d === 0 ? 0 : -1 }).map(t => `<button class="talk" data-talk="${t.id}"><b>${t.label}</b><small>${t.desc}</small></button>`).join('')}</div>
      <div id="ft-result"></div>
      <div class="pcard-actions"><button class="hub-btn ghost" id="ft-press">🎤 Rueda de prensa</button><button class="hub-btn ghost" id="ft-report">📊 Informe</button><button class="hub-btn" id="ft-go">Volver al club →</button></div></div>`;
    let talked = false;
    const ids = (p.userSide === 0 ? p.home : p.away).xi.map(e => e.p.id).concat(Object.keys(report.minutes));
    ov.querySelectorAll('[data-talk]').forEach(b => b.onclick = () => {
      if (talked) return; talked = true;
      const res = C.teamTalk(S, 'full', b.dataset.talk, sit, [...new Set(ids)]);
      ov.querySelectorAll('[data-talk]').forEach(x => { x.disabled = true; x.classList.toggle('on', x === b); });
      $('#ft-result').innerHTML = reactionsHTML(res);
    });
    const go = () => { $('#ft-go').disabled = true; if (!talked) C.teamTalk(S, 'full', ui.assist ? assistantTalk('full', sit) : 'calm', sit, [...new Set(ids)]); backToHub(); };
    $('#ft-report').onclick = () => { if (!talked) { talked = true; C.teamTalk(S, 'full', 'calm', sit, [...new Set(ids)]); } showReport(report); $('#hub-modal').style.zIndex = 70; };
    $('#ft-go').onclick = go;
    let pressed = false;
    $('#ft-press').onclick = () => {
      if (pressed) return toast('Ya diste la rueda de prensa.');
      pressed = true;
      const saved = ov.innerHTML;
      const oppId = p.userSide === 0 ? p.a : p.h;
      if (ui.ai.enabled) aiPressModal('post', oppId, report, () => { fullTimeRestore(); });
      else pressModal(C.pressConference(S, 'post', { oppId, report }), () => { fullTimeRestore(); });
      function fullTimeRestore() { ov.hidden = false; ov.innerHTML = saved; rebind(); }
    };
    const rebind = () => {
      ov.querySelectorAll('[data-talk]').forEach(b => b.onclick = () => {
        if (talked) return; talked = true;
        const res = C.teamTalk(S, 'full', b.dataset.talk, sit, [...new Set(ids)]);
        ov.querySelectorAll('[data-talk]').forEach(x => { x.disabled = true; x.classList.toggle('on', x === b); });
        $('#ft-result').innerHTML = reactionsHTML(res);
      });
      $('#ft-go').onclick = go;
      $('#ft-press').onclick = () => toast('Ya diste la rueda de prensa.');
      $('#ft-report').onclick = () => showReport(report);
    };
    if (ui.assist) { talked = true; const res = C.teamTalk(S, 'full', assistantTalk('full', sit), sit, [...new Set(ids)]); ov.querySelectorAll('[data-talk]').forEach(x => x.disabled = true); $('#ft-result').innerHTML = `<p class="muted small">El asistente dio la charla.</p>${reactionsHTML(res)}`; }
  }

  function showSeasonSummary() {
    const s = C.seasonSummary(S);
    modal(`
      <div class="season-end">
        <h2>🏁 Fin de la temporada ${seasonLabel()}</h2>
        <div class="season-pos ${s.pos === 1 ? 'champ' : ''}">${s.pos === 1 ? '🏆' : `${s.pos}º`}<small>${s.row.pts} pts · ${s.row.w}V ${s.row.d}E ${s.row.l}D</small></div>
        <p>Objetivo: <b>${esc(s.objective.text)}</b> → ${s.met ? '✅ Cumplido' : '❌ No cumplido'}</p>
        <p>Premio por posición: <b>${money(s.prize)}</b></p>
        ${s.topScorer ? `<p>Pichichi de la liga: <b>${esc(s.topScorer.p.name)}</b> (${esc(s.topScorer.team.name)}) · ${s.topScorer.value} goles</p>` : ''}
        ${s.myBest ? `<p>Mejor jugador de tu equipo: <b>${esc(s.myBest.name)}</b> · nota ${(s.myBest.s.rt / s.myBest.s.apps).toFixed(2)}</p>` : ''}
        <h4>Campeones</h4>
        <div class="champs">${s.champs.map(c => `<div>${crest(c.team, 28)}<span><b>${esc(c.team.name)}</b><small>${esc(c.league)}</small></span></div>`).join('')}
          ${Object.values(S.cups || {}).filter(c => c.champion).map(c => `<div class="${c.champion === S.userTeamId ? 'mine' : ''}">${crest(team(c.champion), 28)}<span><b>${esc(team(c.champion)?.name || '')}</b><small>${esc(c.name)}</small></span></div>`).join('')}</div>
        <p class="muted small">Al continuar: los jugadores cumplen un año, los jóvenes progresan, los veteranos pueden retirarse y los contratos que terminan quedan libres.</p>
        <div class="pcard-actions"><button class="hub-btn ghost" data-act="close-modal">Revisar temporada</button><button class="hub-btn" data-act="next-season">Comenzar temporada ${S.season + 1}/${String(S.season + 2).slice(2)} →</button></div>
      </div>`, 'wide');
  }

  // ───────────── eventos ─────────────
  function onClick(e) {
    const nav = e.target.closest('[data-nav]');
    if (nav) { view = nav.dataset.nav; closeModal(); document.getElementById('careerHub').classList.remove('nav-open'); render(); if (view === 'social') autoNewsAI(); return; }
    const el = e.target.closest('[data-act]');
    if (!el) { if (e.target.id === 'hub-modal') closeModal(); return; }
    const d = el.dataset;
    switch (d.act) {
      case 'play': if (S.user.sacked) { view = 'club'; ui.clubTab = 'board'; render(); toast('Has sido destituido: elige un nuevo club para seguir.', 'error'); break; } playMatchday(false); break;
      case 'play-to-match': if (S.user.sacked) { view = 'club'; ui.clubTab = 'board'; render(); toast('Has sido destituido: elige un nuevo club para seguir.', 'error'); break; } playMatchday(true); break;
      case 'board-req': { const r = C.boardRequest(S, d.k); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); break; }
      case 'job-take': if (confirm('¿Aceptar la oferta y cambiar de club? Dejarás tu club actual.')) { const r = C.switchClub(S, d.id); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); if (r.status === 'accepted') { S.metadata.teamName = team(S.userTeamId).name; save(); open(S, slot, hooks); view = 'home'; render(); } } break;
      case 'session': C.setSession(S, +d.day, d.k); save(); render(); break;
      case 'reply': { const r = C.replyComment(S, +d.post, d.r, d.tone, null, { noBack: ui.ai.enabled }); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); ui.replyMenu = null; save(); render(); if (r.status === 'accepted' && ui.ai.enabled) aiThread(+d.post, d.r); break; }
      case 'reply-own': {
        const inp = document.getElementById('own-' + d.key);
        const text = inp?.value.trim();
        if (!text) { toast('Escribe algo primero.', 'error'); break; }
        const rr = C.replyComment(S, +d.post, d.r, null, text);
        ui.replyMenu = null; save(); render();
        if (rr.status !== 'accepted') toast(esc(rr.msg), 'error');
        else if (ui.ai.enabled) aiThread(+d.post, d.r); else toast('Respuesta publicada.', 'ok');
        break;
      }
      case 'block': { const r = C.blockComment(S, +d.post, d.r); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); break; }
      case 'pin': C.pinPost(S, +d.post); save(); render(); break;
      case 'thread': ui.thread = ui.thread === +d.post ? null : +d.post; render(); break;
      case 'reply-menu': ui.replyMenu = ui.replyMenu === d.key ? null : d.key; render(); break;
      case 'save': save(true); toast(window.uiController?.saveSystem?.remote ? '🗄️ Partida guardada en la base de datos' : '💾 Partida guardada', 'ok'); break;
      case 'exit': save(); hooks.onExit && hooks.onExit(); break;
      case 'toggle-nav': document.getElementById('careerHub').classList.toggle('nav-open'); break;
      case 'close-modal': closeModal(); break;
      case 'player': showPlayer(d.id); break;
      case 'offer': case 'neg': closeModal(); showNegotiation(d.id); break;
      case 'neg-cancel': C.cancelNegotiation(S, d.id); closeModal(); save(); render(); break;
      case 'neg-accept-ask': { const n = S.negs[d.id]; const r = C.playerOffer(S, d.id, { wage: n.lastAsk, ...n.lastTerms }); if (r.error) renderNegotiation(d.id, r.error); else { save(); if (r.status === 'done') { toast('✅ ' + esc(n.log.at(-1).text), 'ok'); renderSide(); renderTop(); } renderNegotiation(d.id); } break; }
      case 'neg-accept-counter': { const n = S.negs[d.id]; const r = C.clubOffer(S, d.id, n.counter); if (r.error) renderNegotiation(d.id, r.error); else { save(); renderNegotiation(d.id); } break; }
      case 'offer-counter': showCounterIncoming(+d.id); break;
      case 'news-filter': S.newsFilter = d.k; ui.inboxSel = null; render(); break;
      case 'read-all': S.inbox.forEach(m => { m.read = true; }); render(); break;
      case 'captain': S.user.captain = d.id; closeModal(); toast('©️ Nuevo capitán'); save(); render(); break;
      case 'pressing': S.user.pressing = +d.v; save(); render(); break;
      case 'tempo': case 'width': case 'line': S.user[d.act] = +d.v; save(); render(); break;
      case 'sponsor': { const r = C.chooseSponsor(S, d.slot, +d.i); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); break; }
      case 'shift': { const r = C.shiftBudget(S, +d.v); if (r.status === 'error') toast('⚠️ ' + esc(r.msg), 'error'); save(); render(); break; }
      case 'club-tab': ui.clubTab = d.v; render(); break;
      case 'goto-goals': view = 'club'; ui.clubTab = 'goals'; render(); break;
      case 'goal-toggle': { const r = C.choosePersonalGoal(S, d.id); if (r.error) toast('⚠️ ' + esc(r.error), 'error'); else toast(r.removed ? 'Reto quitado' : '⭐ Nuevo objetivo personal', 'ok'); save(); render(); break; }
      case 'set-role': { S.user[d.k] = S.user[d.k] === d.id ? null : d.id; if (d.k === 'vice' && S.user.captain === d.id) S.user.captain = null; save(); showPlayer(d.id); toast('✔ Actualizado', 'ok'); break; }
      case 'talk-menu': {
        const p = C.findPlayer(S, d.id)?.p; if (!p) break;
        const T = [['praise', '👏 Elogiarle', 'Reconocer su buen momento'], ['demand', '😤 Exigirle más', 'Pedirle un paso adelante'], ['calm', '🧘 Tranquilizarle', 'Quitarle presión'], ['promise', '🤝 Prometer minutos', 'Asegurarle que jugará más'],
          ['future', '📅 Hablar de su futuro', 'Decirle que cuentas con él'], ['rest', '🛌 Darle descanso', 'Recupera físico esta semana'], ['leader', '©️ Pedirle que lidere', 'Que tire del vestuario'], ['warn', '⚠️ Advertirle', 'Toque de atención serio']];
        modal(`<h2>🗣️ Hablar con ${esc(p.name)}</h2><p class="muted small">Carácter: <b>${C.persOf(p)}</b> · moral ${Math.round(p.mor)} · ${p.contract <= 1 ? 'contrato a punto de acabar' : `contrato hasta ${S.season + p.contract}`}. Cada carácter reacciona distinto; solo puedes hablar con él una vez por semana.</p>
          <div class="choice-grid">${T.map(([k, l, dsc]) => `<button class="choice" data-act="talk-do" data-id="${p.id}" data-k="${k}"><b>${l}</b><small>${dsc}</small></button>`).join('')}</div><div id="talk-out"></div>`);
        break;
      }
      case 'talk-do': {
        const r = C.talkPlayer(S, d.id, d.k); if (!r) break;
        const out = document.getElementById('talk-out');
        if (out) out.innerHTML = `<p class="banner ${r.v > 0 ? 'b-green' : r.v < 0 ? 'b-red' : 'b-gray'}">${r.v > 0 ? '😊' : r.v < 0 ? '😟' : '😐'} ${esc(r.text)} <small>(moral ${r.v > 0 ? '+' : ''}${r.v})</small></p>`;
        document.querySelectorAll('[data-act="talk-do"]').forEach(b => b.disabled = true);
        save(); break;
      }
      case 'sp-neg': { const r = C.negotiateSponsor(S, d.slot, +d.i, +d.p); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : r.status === 'withdrawn' ? 'error' : ''); save(); render(); break; }
      case 'table-mode': ui.tableMode = d.v; render(); break;
      case 'add-leagues': showAddLeagues(); break;
      case 'add-leagues-go': {
        const ids = [...document.querySelectorAll('#add-lg-form input[name=lg]:checked:not(:disabled)')].map(x => x.value);
        if (!ids.length) { toast('Elige al menos una liga.'); break; }
        const r = C.addLeagues(S, ids, hooks.leaguesData, hooks.playersData);
        closeModal(); save(); render();
        toast(r.status === 'added' ? '✅ Ligas añadidas a la carrera' : r.status === 'queued' ? '🗓️ Las ligas entrarán al comenzar la próxima temporada' : 'Esas ligas ya están en la carrera.', 'ok');
        break;
      }
      case 'stats-tab': ui.statsTab = d.v; render(); break;
      case 'sq-stat-sort': ui.sqStatSort = d.k; render(); break;
      case 'indiv': { const r = C.toggleIndiv(S, d.id); if (r.error) toast('⚠️ ' + esc(r.error), 'error'); save(); render(); break; }
      case 'goto-facilities': view = 'club'; ui.clubTab = 'facilities'; render(); break;
      case 'rush': { const r = C.rushUpgrade(S, d.k); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); break; }
      case 'neg-room': {
        const n = S.negs[d.id]; const v = +d.v;
        const feeNow = n ? (n.fee || 0) / (n.installments === true ? 3 : n.installments || 1) : 0;
        if (S.user.budget - v * 30 < feeNow) { toast('⚠️ No te alcanza: el presupuesto de fichajes no cubre el traspaso y la ampliación salarial.', 'error'); break; }
        const r = C.shiftBudget(S, v);
        if (r.status === 'error') toast('⚠️ ' + esc(r.msg), 'error'); else { toast(`💶 Masa salarial ampliada en ${money(v)}/sem`, 'ok'); save(); renderTop(); }
        renderNegotiation(d.id); break;
      }
      case 'upgrade': { const r = C.upgradeFacility(S, d.k); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); break; }
      case 'promote': { const r = C.promoteYouth(S, d.id); toast(esc(r.msg || ''), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); break; }
      case 'release-youth': C.releaseYouth(S, d.id); render(); break;
      case 'like-c': C.likeComment(S, +d.post, d.r); save(); render(); break;
      case 'profile': showProfile(d.pid); break;
      case 'follow': { const r = C.followPersona(S, d.pid); toast(esc(r.msg || ''), r.status === 'accepted' ? 'ok' : 'error'); save(); closeModal(); render(); break; }
      case 'unmute': C.unmutePersona(S, d.pid); save(); closeModal(); render(); toast('Ya no está silenciado.'); break;
      case 'mention': { const pe = (S.personas || []).find(x => x.id === d.pid); if (pe) { ui.draft = `${(ui.draft || '').trim()} @${pe.handle} `.trimStart(); } closeModal(); view = 'social'; render(); const ta = document.getElementById('free-post'); if (ta) { ta.focus(); ta.scrollIntoView({ block: 'center' }); ta.setSelectionRange(ta.value.length, ta.value.length); } break; }
      case 'use-sug': { ui.draft = d.text; render(); const ta = document.getElementById('free-post'); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } break; }
      case 'ai-suggest': aiSuggest(); break;
      case 'free-post': {
        const ta = document.getElementById('free-post');
        const r = C.customPost(S, ta?.value);
        if (r.status === 'accepted') { ui.draft = ''; ui.aiSuggest = null; }
        if (r.status !== 'accepted') { toast(esc(r.msg), 'error'); break; }
        save(); render();
        if (ui.ai.enabled) aiComments(r.post.id); else toast('Publicado. La afición ya está comentando.', 'ok');
        break;
      }
      case 'ai-comments': aiComments(+d.post); break;
      case 'ai-personas': if (!(S.personas || []).length || confirm('Esto borra la comunidad actual y crea una nueva. ¿Seguro? (Para sumar perfiles usa «Añadir con IA»)')) aiPersonas(); break;
      case 'ai-personas-add': aiPersonasAdd(+($('#pa-count')?.value || 6), $('#pa-type')?.value || ''); break;
      case 'persona-new': personaForm(); break;
      case 'persona-del': if (confirm('¿Eliminar este perfil de la comunidad?')) { C.removePersona(S, d.pid); closeModal(); save(); render(); } break;
      case 'ai-expand': aiExpandBank(); break;
      case 'club-post': { const r = C.clubPost(S, d.id); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : r.status === 'backfire' ? 'error' : 'info'); save(); render(); break; }
      case 'decide': { const r = C.resolveDecision(S, +d.id, +d.i); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); break; }
      case 'cup-sel': ui.cupSel = d.k; render(); break;
      case 'world-league': ui.worldLeague = d.l; render(); break;
      case 'issue': ui.issue = +d.k; render(); break;
      case 'paper-tab': ui.paperTab = d.v; render(); break;
      case 'soc-tab': ui.socTab = d.v; render(); break;
      case 'ai-feed-now': aiFeed(true); break;
      case 'toggle-ideas': ui.showIdeas = !ui.showIdeas; render(); break;
      case 'goto-table': view = 'table'; ui.tableLeague = d.l; render(); break;
      case 'ai-front': aiFrontpage(+d.k); break;
      case 'goto-table': ui.tableLeague = d.l; view = 'table'; render(); break;
      case 'goto-offers': view = 'market'; ui.marketTab = 'offers'; render(); break;
      case 'goto-negs': view = 'market'; ui.marketTab = 'negs'; render(); break;
      case 'report': showReport(d.key); break;
      case 'season-summary': showSeasonSummary(); break;
      case 'next-season': C.startNextSeason(S, { leaguesData: hooks.leaguesData, playersData: hooks.playersData }); closeModal(); save(); view = 'home'; render(); toast(`🎉 ¡Comienza la temporada ${seasonLabel()}!`, 'ok'); break;
      case 'open-msg': ui.inboxSel = +d.id; view = 'inbox'; render(); break;
      case 'offer-resp': { const r = C.respondOffer(S, +d.id, d.accept === '1'); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'info'); save(); render(); break; }
      case 'list': { const on = C.toggleListed(S, d.id); toast(on ? '💲 Añadido a transferibles' : 'Quitado de transferibles'); closeModal(); render(); break; }
      case 'renew': closeModal(); showNegotiation(d.id, 'renew'); break;
      case 'release': {
        const p = me().squad.find(x => x.id === d.id);
        if (p && confirm(`¿Rescindir el contrato de ${p.name}? Pagarás la mitad de lo que le queda de contrato.`)) { const r = C.releasePlayer(S, d.id); toast(esc(r.msg || 'Hecho'), r.status === 'accepted' ? 'ok' : 'error'); closeModal(); save(); render(); }
        break;
      }
      case 'squad-sort': ui.squadSort = d.k; render(); break;
      case 'squad-group': ui.squadGroup = d.g; render(); break;
      case 'formation': C.setFormation(S, d.f); ui.tacticsSlot = null; ui.tpick = null; save(); render(); break;
      case 'auto-xi': C.autoLineup(S); ui.tacticsSlot = null; ui.tpick = null; save(); render(); toast('✨ Once ideal aplicado'); break;
      case 'mentality': S.user.mentality = +d.v; save(); render(); break;
      case 'slot': ui.tacticsSlot = ui.tacticsSlot === +d.i ? null : +d.i; render(); break;
      case 'assign': C.assignSlot(S, ui.tacticsSlot, d.id); ui.tacticsSlot = null; render(); break;
      case 'tac-tab': ui.tacTab = d.v; ui.tpick = null; render(); break;
      case 'squad-view': ui.squadView = d.v; render(); break;
      case 'tp-clear': ui.tpick = null; ui.tSlotList = false; render(); break;
      case 'tp-slotlist': ui.tSlotList = true; render(); break;
      case 'auto-bench': C.autoBench(S); save(); render(); toast('✨ Banquillo con los mejores disponibles'); break;
      case 'tp-assign': { const r = C.movePlayer(S, d.id, { kind: 'xi', i: ui.tpick.i }); if (r.error) toast('⚠️ ' + esc(r.error), 'error'); ui.tpick = null; ui.tSlotList = false; save(); render(); break; }
      case 'reset-shape': C.resetShape(S); C.autoLineup(S); save(); render(); toast('↺ Posiciones de la formación restablecidas'); break;
      case 'tp': {
        if (ui.dragEnd && Date.now() - ui.dragEnd < 300) break;
        const here = { kind: d.kind, i: d.kind === 'res' ? -1 : +d.i, pid: d.id || null };
        const cur = ui.tpick;
        if (!cur) { ui.tpick = here; ui.tSlotList = false; render(); break; }
        const same = cur.kind === here.kind && (here.kind === 'res' ? cur.pid === here.pid : cur.i === here.i);
        if (same) { ui.tpick = null; ui.tSlotList = false; render(); break; }
        let r = { ok: true };
        if (cur.kind === 'res' && here.kind === 'res') { ui.tpick = here; render(); break; }
        if (here.kind === 'res') r = C.movePlayer(S, here.pid, { kind: cur.kind, i: cur.i });
        else if (cur.pid) r = C.movePlayer(S, cur.pid, { kind: here.kind, i: here.i });
        else if (here.pid) r = C.movePlayer(S, here.pid, { kind: cur.kind, i: cur.i });
        if (r.error) toast('⚠️ ' + esc(r.error), 'error');
        ui.tpick = null; ui.tSlotList = false; save(); render(); break;
      }
      case 'tpick-player': ui.tpick = (() => { const sp = C.squadSpot(S, d.id); return { kind: sp.kind, i: sp.i, pid: d.id }; })(); view = 'tactics'; ui.tacTab = 'lineup'; closeModal(); render(); break;
      case 'table-league': ui.tableLeague = d.l; render(); break;
      case 'stats-league': ui.statsLeague = d.l; render(); break;
      case 'market-tab': ui.marketTab = d.k; render(); break;
      case 'loan-in': loanInModal(d.id); break;
      case 'loan-out': loanOutModal(d.id); break;
      case 'loan-out-go': { const r = C.loanOut(S, d.id, d.t); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); if (r.status === 'accepted') { closeModal(); save(); render(); } break; }
      case 'loan-option': {
        const p = me().squad.find(x => x.id === d.id);
        if (!p?.loan) break;
        const n = +(prompt(`Opción de compra de ${p.name}: ${money(p.loan.option)}. ¿En cuántos plazos? (1, 2, 3, 4 o 6)`, '1') || 0);
        if (![1, 2, 3, 4, 6].includes(n)) break;
        const r = C.exerciseLoanOption(S, d.id, n); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); closeModal(); save(); render(); break;
      }
      case 'goto-attendance': view = 'stats'; ui.statsTab = 'attendance'; render(); break;
      case 'soc-like': case 'soc-rt': { const r = C.socialAct(S, +d.post, d.act === 'soc-rt' ? 'rt' : 'like'); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); break; }
      case 'preset-save': { const i = +d.i, cur = S.user.presets?.[i]; const name = prompt('Nombre de la alineación', cur?.name || `Equipo ${'ABCD'[i]}`); if (name == null) break; const r = C.savePreset(S, i, name); toast(esc(r.msg), 'ok'); save(); render(); break; }
      case 'preset-load': { const r = C.loadPreset(S, +d.i); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); if ($('#hub-match') && !$('#hub-match').hidden && hooks._pmRefresh) hooks._pmRefresh(); else render(); break; }
      case 'preset-del': if (confirm('¿Borrar esta alineación?')) { C.deletePreset(S, +d.i); save(); render(); } break;
      case 'chat-open': ui.chatSel = d.id; view = 'chats'; render(); setTimeout(() => { const m = document.getElementById('wa-msgs'); if (m) m.scrollTop = m.scrollHeight; }, 0); break;
      case 'chat-reply': { const r = C.chatReply(S, d.id, +d.i); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); setTimeout(() => { const m = document.getElementById('wa-msgs'); if (m) m.scrollTop = m.scrollHeight; }, 0); break; }
      case 'club-story': view = 'club'; ui.clubTab = 'story'; render(); break;
      case 'shortlist': { const on = C.toggleShortlist(S, d.id); toast(on ? '⭐ Añadido a seguidos' : 'Quitado de seguidos'); save(); render(); break; }
      case 'ac-sort': ui.acSort = d.k; render(); break;
      case 'ac-tab': ui.acTab = d.k; render(); break;
      case 'b-down': case 'b-up': case 'b-youth': { const fn = { 'b-down': C.sendToB, 'b-up': C.recallFromB, 'b-youth': C.youthToB }[d.act]; const r = fn(S, d.id); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); break; }
      case 'ac-set': C.setAcademy(S, d.k, d.v); save(); render(); break;
      case 'ac-first': { const r = C.toggleAcadFirst(S, d.id); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); break; }
      case 'ac-pro': { const r = C.signYouthPro(S, d.id); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); break; }
      case 'ac-tryouts': { const r = C.youthTryouts(S); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); break; }
      case 'tac-focus': S.user.trainFocus = d.k || null; save(); render(); break;
      case 'extra': { const r = C.buildExtra(S, d.k); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); break; }
      case 'loan-amt': ui.loanAmt = +d.v; render(); break;
      case 'loan-take': if (confirm('¿Firmar el préstamo? Pagarás cuotas semanales hasta devolverlo.')) { const r = C.takeLoan(S, +d.a, +d.w); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); } break;
      case 'loan-repay': { const r = C.repayLoan(S, d.id); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); break; }
      case 'lever': if (confirm('¿Seguro? Esta decisión tiene consecuencias a largo plazo.')) { const r = C.useLever(S, d.k); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); } break;
      case 'staff-hire': if (confirm('¿Contratar? Pagarás una prima de fichaje y, si hay alguien en el puesto, su indemnización.')) { const r = C.hireStaff(S, d.k, d.id); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); } break;
      case 'staff-fire': if (confirm('¿Despedir? Pagarás 8 semanas de salario.')) { const r = C.fireStaff(S, d.k); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); } break;
      case 'staff-role': ui.staffRole = d.k; render(); break;
      case 'dev-stop': { const r = C.setDevPlan(S, d.id, null); toast(esc(r.msg)); save(); showPlayer(d.id); break; }
      case 'offer-sellon': { const r = C.acceptWithSellOn(S, +d.id, 0.15); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); break; }
      case 'club-tab-go': view = 'club'; ui.clubTab = d.v; render(); break;
      case 'aw-tab': ui.awTab = d.k; render(); break;
      case 'nav-awards': ui.awTab = d.id; view = 'awards'; closeModal(); render(); break;
      case 'challenge': { const r = C.setChallenge(S, d.k, d.on === '1'); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); break; }
      case 'awards-comp': ui.awComp = d.k; render(); break;
      case 'awards-season': ui.awSeason = d.k; render(); break;
      case 'train-focus': S.user.training.focus = d.k; render(); break;
      case 'train-int': S.user.training.intensity = d.k; render(); break;
    }
  }

  let searchTimer;
  function onChange(e) {
    if (e.target.id === 'mention-sel' && e.target.value) {
      const pe = (S.personas || []).find(x => x.id === e.target.value);
      const ta = document.getElementById('free-post');
      if (pe && ta) { ta.value = `${ta.value.trim()} @${pe.handle} `.trimStart(); ui.draft = ta.value; ta.focus(); }
      e.target.value = '';
      return;
    }
    if (e.target.classList.contains('ses-sel')) { C.setSession(S, +e.target.dataset.day, e.target.value); save(); render(); return; }
    const ai = e.target.dataset.actInput;
    if (ai === 'num') { const r = C.setNumber(S, e.target.dataset.id, +e.target.value); if (r.error) toast('⚠️ ' + esc(r.error), 'error'); else toast(`👕 Dorsal ${e.target.value}${r.swapped ? ` (intercambiado con ${esc(r.swapped)})` : ''}`, 'ok'); save(); showPlayer(e.target.dataset.id); render(); return; }
    if (ai === 'role') { const r = C.setRole(S, +e.target.dataset.i, e.target.value); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); render(); return; }
    if (ai === 'dev-kind') { ui.devKind = e.target.value; showPlayer(e.target.dataset.id); return; }
    if (ai === 'dev-go') { const k = ui.devKind || 'attr'; const v = e.target.value; if (!v) return; const r = C.setDevPlan(S, e.target.dataset.id, k === 'retrain' ? { kind: k, to: v } : k === 'trait' ? { kind: k, key: v } : { kind: k, focus: v }); toast(esc(r.msg), r.status === 'accepted' ? 'ok' : 'error'); save(); showPlayer(e.target.dataset.id); return; }
    if (ai === 'formation-sel') { C.setFormation(S, e.target.value); ui.tacticsSlot = null; ui.tpick = null; save(); render(); return; }
    if (ai === 'persona-act') { C.setPersonaActivity(S, e.target.dataset.pid, +e.target.value); save(); showProfile(e.target.dataset.pid); return; }
    if (ai === 'ai-feed') { S.user.aiFeed = e.target.checked; save(); if (S.user.aiFeed) aiFeed(); return; }
    if (ai === 'auto-news-ai') { S.user.autoNewsAI = e.target.checked; save(); if (S.user.autoNewsAI) autoNewsAI(); return; }
    if (ai === 'captain') { S.user.captain = e.target.value; toast('©️ Nuevo capitán'); save(); return; }
    if (ai && ai.startsWith('role-')) {
      const key = ai.slice(5); S.user[key] = e.target.value || null;
      if (key === 'captain' && S.user.vice === S.user.captain) S.user.vice = null;
      toast({ captain: '©️ Nuevo capitán', vice: '🅥 Nuevo segundo capitán', penTaker: '🎯 Lanzador de penaltis', fkTaker: '🌀 Lanzador de faltas', cornerTaker: '🚩 Lanzador de córners' }[key] + (e.target.value ? '' : ': automático'));
      save(); render(); return;
    }
    if (ai === 'ticket') { C.setTicket(S, +e.target.value); save(); render(); return; }
    if (ai === 'dynamic') { S.user.dynamic = e.target.checked; save(); render(); return; }
    if (ai === 'mdiscount') { C.setMemberDiscount(S, +e.target.value); save(); render(); return; }
    const ds = e.target.dataset;
    if (ds.price) { C.setPrice(S, ds.price, +e.target.value); save(); render(); return; }
    if (ds.pmult) { C.setPriceMult(S, ds.pmult, +e.target.value); save(); render(); return; }
    if (ds.mprice) { C.setMemberPrice(S, ds.mprice, +e.target.value); save(); render(); return; }
    const mf = e.target.dataset.mf;
    if (mf && mf !== 'q') { ui.market[mf] = e.target.value; render(); }
    const sq = e.target.dataset.sq;
    if (sq === 'filter') { ui.squadFilter = e.target.value; render(); }
    if (sq === 'sort') { ui.squadSort = e.target.value; render(); }
  }
  function onInput(e) {
    const t = e.target;
    if (t.dataset.out) {
      const out = document.getElementById(t.dataset.out);
      if (out) out.textContent = t.dataset.exact ? C.moneyExact(+t.value) : money(+t.value);
    }
    if (t.id === 'free-post') ui.draft = t.value;
    if (t.dataset.sq === 'q') {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        ui.squadQ = t.value; render();
        const inp = document.querySelector('[data-sq="q"]');
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      }, 250);
    }
    if (t.dataset.mf === 'q') {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        ui.market.q = t.value; render();
        const inp = document.querySelector('[data-mf="q"]');
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      }, 300);
    }
  }

  window.CareerHub = { open };
})();
