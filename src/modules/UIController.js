/**
 * UIController.js — Navegación fuera de la partida: menú principal, cargar partida,
 * ajustes, selección de ligas y de club. Al empezar o cargar una carrera cede el
 * control al hub (src/career/hub.js).
 */

class UIController {
  constructor() {
    this.currentScreen = 'mainMenu';
    this.dataManager = null;
    this.logoManager = null;
    this.saveSystem = new SaveSystem();
    this.selectedLeagues = new Set();
    this.teamFilter = { league: 'ALL', q: '', sort: 'rep' };
    this.previewCache = new Map();
  }

  async init() {
    this.logoManager = new LogoManager();
    window.logoManager = this.logoManager; // usado por los onerror de los escudos
    this.dataManager = new DataManager();

    const [loaded] = await Promise.all([this.dataManager.loadAllData(), this.saveSystem.init()]);
    if (!loaded) this.showNotification('⚠️ No se pudieron cargar los datos de ligas');
    if (this.saveSystem.remote) {
      const moved = await this.saveSystem.migrateLocal();
      if (moved) this.showNotification(`🗄️ ${moved} partida(s) del navegador copiadas a la base de datos`, 4000);
    }
    window.addEventListener('gfm-save-error', e => this.showNotification('⚠️ No se pudo guardar en la base de datos: ' + e.detail, 5000));

    const allTeams = [];
    this.dataManager.getLeagues().forEach(l => l.teams.forEach(t => allTeams.push(t)));
    this.logoManager.setTeams(allTeams);

    document.documentElement.lang = i18n.getLanguage();
    this.updateUITexts();
    this.attachEventListeners();
    this.showScreen('mainMenu');
  }

  showScreen(screenName) {
    document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden'));
    const screen = document.getElementById(screenName);
    if (!screen) return;
    screen.classList.remove('hidden');
    this.currentScreen = screenName;
    window.scrollTo(0, 0);
    this.updateUITexts();

    if (screenName === 'mainMenu') this.renderMainMenu();
    else if (screenName === 'leagueSelection') this.initLeagueSelection();
    else if (screenName === 'teamSelection') this.renderTeamSelection();
    else if (screenName === 'loadGame') this.updateLoadGameUI();
  }

  updateUITexts() {
    updateMainMenuTexts();
  }

  // ═════════════ Menú principal ═════════════
  renderMainMenu() {
    const card = document.getElementById('mm-continue');
    if (card) {
      const last = this.saveSystem.getAllSaveMetadata()
        .filter(s => !s.isEmpty)
        .sort((a, b) => new Date(b.lastPlayedDate || 0) - new Date(a.lastPlayedDate || 0))[0];
      if (last) {
        const teamName = last.teamName || this.findTeam(last.selectedTeamId)?.name || last.selectedTeamId;
        card.dataset.slot = last.slotNumber;
        document.getElementById('mm-continue-team').textContent = teamName;
        document.getElementById('mm-continue-meta').textContent =
          `${last.managerName} · ${i18n.t('menu.season')} ${last.season} · ${i18n.t('game.gameweek')} ${last.gameweek}`;
        document.getElementById('mm-continue-crest').innerHTML = this.logoManager.getLogoHTML(teamName, 'md');
        card.hidden = false;
      } else {
        card.hidden = true;
      }
    }

    if (!this._menuStatsLoaded) {
      this._menuStatsLoaded = true;
      fetch('/api/datapack/stats')
        .then(r => (r.ok ? r.json() : null))
        .then(stats => {
          if (!stats) return;
          const fmt = n => new Intl.NumberFormat(i18n.getLanguage(), { useGrouping: 'always' }).format(n);
          const set = (id, n) => { const el = document.getElementById(id); if (el && n) el.textContent = fmt(n); };
          set('mm-stat-clubs', stats.clubs);
          set('mm-stat-comps', stats.competitions);
          set('mm-stat-players', stats.players);
        })
        .catch(() => {});
    }

    const track = document.getElementById('mm-marquee-track');
    if (track && !track.childElementCount) {
      // Real Madrid, Barcelona, Atlético, Man City, Man United, Liverpool, Arsenal, Chelsea, Bayern,
      // Leverkusen, PSG, Juventus, Inter, Milan, Napoli, Ajax, Benfica, Celtic, Galatasaray, Boca,
      // River, Flamengo, Palmeiras, Corinthians
      const ids = [2921, 2880, 2835, 919, 920, 915, 810, 845, 1215, 1213, 1164, 1597,
        1596, 1566, 1622, 1964, 2362, 2594, 3163, 106, 114, 410, 422, 428];
      const html = ids.map(id => `<img src="/datapack/club_logos/${id}.webp" alt="" decoding="async" onerror="this.remove()">`).join('');
      track.innerHTML = html + html;
    }
  }

  showNotification(message, duration = 3000) {
    const t = document.createElement('div');
    t.className = 'hub-toast';
    t.textContent = message;
    document.body.appendChild(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, duration);
  }

  attachEventListeners() {
    const on = (id, fn) => document.getElementById(id)?.addEventListener('click', fn);
    on('btn-new-game', () => this.showScreen('leagueSelection'));
    on('btn-load-game', () => this.showScreen('loadGame'));
    on('btn-settings', () => this.showScreen('settings'));
    on('btn-changelog', () => this.showScreen('changelog'));
    on('mm-continue', () => {
      const slot = Number(document.getElementById('mm-continue').dataset.slot);
      if (slot) this.loadGameFromSlot(slot);
    });
    on('btn-lang-es', () => this.changeLanguage('es'));
    on('btn-lang-en', () => this.changeLanguage('en'));

    on('btn-confirm-leagues', () => this.confirmLeagueSelection());
    on('btn-back-to-menu', () => this.showScreen('mainMenu'));
    on('btn-leagues-all', () => { this.dataManager.getLeagues().forEach(l => this.selectedLeagues.add(l.id)); this.initLeagueSelection(); });
    on('btn-leagues-none', () => { this.selectedLeagues.clear(); this.initLeagueSelection(); });
    on('btn-back-team-selection', () => this.showScreen('leagueSelection'));

    document.getElementById('leagues-container')?.addEventListener('click', e => {
      const card = e.target.closest('[data-league]');
      if (!card) return;
      const id = card.dataset.league;
      if (this.selectedLeagues.has(id)) this.selectedLeagues.delete(id); else this.selectedLeagues.add(id);
      card.classList.toggle('on', this.selectedLeagues.has(id));
      this.updateLeagueCount();
    });
    document.getElementById('teams-container')?.addEventListener('click', e => {
      const card = e.target.closest('[data-team]');
      if (card) this.showTeamDetail(card.dataset.team);
    });
  }

  changeLanguage(lang) {
    if (i18n.setLanguage(lang)) {
      document.documentElement.lang = lang;
      this.updateUITexts();
      if (typeof updateLanguageButtons === 'function') updateLanguageButtons();
      if (typeof updateAllUITexts === 'function') updateAllUITexts();
      this.showNotification(lang === 'es' ? '✓ Idioma cambiado a Español' : '✓ Language changed to English', 2000);
    }
  }

  // ═════════════ Cargar partida ═════════════
  async updateLoadGameUI() {
    const container = document.getElementById('save-slots-container');
    if (!container) return;
    const ss = this.saveSystem;
    await ss.refresh();
    let stats = null;
    if (ss.mode === 'remote') { try { const r = await fetch('/api/db/stats'); stats = r.ok ? await r.json() : null; } catch (e) { /* nada */ } }
    const saves = ss.getAllSaveMetadata().filter(s => !s.isEmpty).sort((a, b) => new Date(b.lastPlayedDate || 0) - new Date(a.lastPlayedDate || 0));
    const mb = b => b ? `${(b / 1048576).toFixed(1)} MB` : '';
    container.innerHTML = `
      <div class="save-top">
        <div><p class="save-mode">${ss.modeLabel}</p>
          ${ss.mode !== 'remote' ? `<p class="muted small">¿Quieres guardar en tu PostgreSQL? Ejecuta <code>npm run db:setup</code> en la carpeta del juego, escribe tu contraseña (no se muestra) y reinicia el juego: tus partidas se suben solas.${ss.dbStatus?.reason ? ` <span class="muted">(estado: ${this.esc(ss.dbStatus.reason)})</span>` : ''}</p>` : ''}
          ${stats ? `<p class="muted small">En la base: ${stats.saves} partidas (${mb(stats.bytes)}) · ${stats.matches.toLocaleString('es')} partidos · ${stats.social.toLocaleString('es')} publicaciones · ${stats.ai.toLocaleString('es')} respuestas de IA · ${stats.teams.toLocaleString('es')} equipos y ${stats.players.toLocaleString('es')} jugadores</p>` : ''}
          ${ss.migrated ? `<p class="small">✅ ${ss.migrated} partida(s) pasadas del almacenamiento antiguo a IndexedDB.</p>` : ''}</div>
        <label class="hub-btn ghost">📥 Importar partida<input type="file" id="save-import" accept=".json,.gz,application/json" hidden></label>
      </div>
      ${saves.length ? '' : '<p class="muted">Todavía no hay partidas guardadas. Empieza una desde «Nueva partida».</p>'}
      <div class="save-grid">${saves.map(save => {
        const team = this.findTeam(save.selectedTeamId);
        const teamName = save.teamName || team?.name || save.selectedTeamId;
        const when = save.lastPlayedDate ? new Date(save.lastPlayedDate).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' }) : '';
        return `<div class="save-card" data-slot="${save.slotNumber}">
          <div class="save-head">${this.crestHTML(team || { name: teamName }, 56)}<div>
            <h3>${this.esc(save.title || teamName)}</h3>
            <p class="muted small">${save.title ? `${this.esc(teamName)} · ` : ''}Mánager: <b>${this.esc(save.managerName || '')}</b></p></div>
            <span class="save-slot-n">#${save.slotNumber}</span></div>
          <div class="save-meta"><span>📅 Temporada ${save.season}/${String((save.season || 0) + 1).slice(2)}</span><span>⚽ Jornada ${save.gameweek}</span>${save.matches ? `<span>🏟️ ${save.matches} partidos</span>` : ''}${save.backups ? `<span>🛟 ${save.backups} copias</span>` : ''}${save.sizeBytes ? `<span>💾 ${mb(save.sizeBytes)}</span>` : ''}</div>
          <p class="muted small">Última vez: ${when}</p>
          <div class="save-actions">
            <button class="hub-btn green sm" data-sa="load">▶ Cargar</button>
            ${ss.unlimited ? '<button class="hub-btn ghost sm" data-sa="rename">✏️ Nombre</button><button class="hub-btn ghost sm" data-sa="dup">📄 Duplicar</button>' : ''}
            <button class="hub-btn ghost sm" data-sa="export">📤 Exportar</button>
            ${ss.unlimited ? '<button class="hub-btn ghost sm" data-sa="hist">🛟 Copias</button>' : ''}
            <button class="hub-btn ghost sm danger" data-sa="del">🗑️</button>
          </div><div class="save-hist" hidden></div></div>`;
      }).join('')}</div>`;
    container.querySelector('#save-import').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try { const slot = await ss.importSave(f); this.showNotification(`📥 Partida importada en la ranura ${slot}`, 3000); this.updateLoadGameUI(); }
      catch (err) { this.showNotification('⚠️ ' + err.message, 4000); }
    };
    container.querySelectorAll('.save-card').forEach(card => {
      const slot = +card.dataset.slot;
      card.querySelectorAll('[data-sa]').forEach(b => b.onclick = async () => {
        const a = b.dataset.sa;
        try {
          if (a === 'load') return this.loadGameFromSlot(slot);
          if (a === 'del') return this.deleteSave(slot);
          if (a === 'export') { await ss.exportSave(slot); return this.showNotification('📤 Partida exportada: guarda el archivo para llevarla a otro equipo o como copia.', 3500); }
          if (a === 'rename') { const cur = ss.list.find(x => x.slotNumber === slot)?.title || ''; const t = prompt('Nombre de la partida', cur); if (t == null) return; await ss.rename(slot, t.trim()); return this.updateLoadGameUI(); }
          if (a === 'dup') { const to = await ss.duplicate(slot); this.showNotification(`📄 Copia creada en la ranura ${to}`, 2500); return this.updateLoadGameUI(); }
          if (a === 'hist') {
            const box = card.querySelector('.save-hist');
            if (!box.hidden) { box.hidden = true; return; }
            const h = await ss.history(slot);
            box.hidden = false;
            box.innerHTML = h.length ? `<p class="muted small">Copias automáticas (cada 20 minutos de juego y al cambiar de temporada):</p>${h.map(x => `<div class="hist-row"><span>${this.esc(x.label || '')}</span><small class="muted">${new Date(x.at).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}</small><button class="hub-btn ghost sm" data-restore="${x.id}">↺ Restaurar</button></div>`).join('')}` : '<p class="muted small">Todavía no hay copias de esta partida.</p>';
            box.querySelectorAll('[data-restore]').forEach(r => r.onclick = async () => {
              if (!confirm('¿Volver a esta copia? Se perderá lo jugado después (se guarda otra copia antes).')) return;
              await ss.restore(slot, +r.dataset.restore); this.showNotification('↺ Partida restaurada', 2500); this.updateLoadGameUI();
            });
          }
        } catch (err) { this.showNotification('⚠️ ' + err.message, 4000); }
      });
    });
  }

  async loadGameFromSlot(slotNumber) {
    this.showNotification('⏳ Cargando partida…', 1500);
    const state = await this.saveSystem.loadGameAsync(slotNumber);
    if (!state) return alert('Error al cargar la partida');
    if (state.version !== Career.VERSION) {
      alert('Esta partida es de una versión anterior del juego y no es compatible con el nuevo modo carrera. Empieza una partida nueva.');
      return;
    }
    try { Career.ensureWorld(state, this.dataManager.leaguesData); } catch (e) { console.warn('ensureWorld', e); }
    this.openHub(state, slotNumber);
  }

  deleteSave(slotNumber) {
    if (confirm('¿Seguro que quieres eliminar esta partida?')) {
      this.saveSystem.deleteSave(slotNumber);
      setTimeout(() => this.updateLoadGameUI(), 300);
    }
  }

  // ═════════════ Selección de ligas ═════════════
  initLeagueSelection() {
    const container = document.getElementById('leagues-container');
    if (!container) return;
    const data = this.dataManager.leaguesData;
    const lang = i18n.getLanguage();
    const lf = (this.leagueFilter ||= { q: '', cont: 'ALL', tier: 'ALL' });
    const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const q = norm(lf.q);
    const all = this.dataManager.getLeagues();
    const conf = data.confederations || {};
    const PRESETS = [
      ['sa1', '🌎 Sudamérica (primeras)', l => conf[l.country] === 'CONMEBOL' && l.tier === 1],
      ['sa', '🌎 Sudamérica completa', l => conf[l.country] === 'CONMEBOL'],
      ['top5', '⭐ Top 5 de Europa', l => ['PL', 'LL', 'SA', 'BL', 'L1'].includes(l.id)],
      ['eu1', '🇪🇺 Europa (primeras)', l => conf[l.country] === 'UEFA' && l.tier === 1],
      ['latam', '🌮 Latinoamérica (primeras)', l => ['CONMEBOL', 'CONCACAF'].includes(conf[l.country]) && l.tier === 1],
      ['world1', '🌍 Todas las primeras', l => l.tier === 1],
    ];
    this._presets = PRESETS;
    const tools = `<div class="lg-tools">
        <input type="search" id="lg-q" placeholder="Buscar liga, país o club…" value="${this.esc(lf.q)}">
        <div class="seg">${[['ALL', 'Todo el mundo'], ...data.continents.map(c => [c.id, c.name?.[lang] || c.id])].map(([k, l]) => `<button class="${lf.cont === k ? 'on' : ''}" data-lgc="${k}">${this.esc(l)}</button>`).join('')}</div>
        <div class="seg">${[['ALL', 'Todas'], ['1', '1ª'], ['2', '2ª'], ['3', '3ª y más']].map(([k, l]) => `<button class="${lf.tier === k ? 'on' : ''}" data-lgt="${k}">${l}</button>`).join('')}</div>
      </div>
      <div class="lg-presets"><span class="muted small">Packs rápidos:</span>${PRESETS.map(([k, l, fn]) => `<button class="chip-btn" data-preset="${k}">${l} <small>${all.filter(fn).length}</small></button>`).join('')}</div>`;
    const okL = (lg, country) => (lf.tier === 'ALL' || (lf.tier === '3' ? lg.tier >= 3 : lg.tier === +lf.tier))
      && (!q || norm(lg.name).includes(q) || norm(lg.country).includes(q) || norm(country.name?.[lang]).includes(q) || lg.teams.some(t => norm(t.name).includes(q)));
    const body = data.continents.filter(c => lf.cont === 'ALL' || c.id === lf.cont).map(cont => {
      const cards = cont.countries.flatMap(country => country.leagues.filter(lg => okL(lg, country)).map(lg => this.leagueCardHTML(lg, country, lang)));
      return cards.length ? `<h2 class="sel-continent">${this.esc(cont.name?.[lang] || cont.id)} <small>${cards.length}</small></h2><div class="lg-grid">${cards.join('')}</div>` : '';
    }).join('') || '<p class="muted">Ninguna liga coincide con la búsqueda.</p>';
    container.innerHTML = tools + body;
    const qi = document.getElementById('lg-q');
    qi.oninput = () => { lf.q = qi.value; clearTimeout(this._lgT); this._lgT = setTimeout(() => { this.initLeagueSelection(); const n = document.getElementById('lg-q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
    container.querySelectorAll('[data-lgc]').forEach(b => b.onclick = e => { e.stopPropagation(); lf.cont = b.dataset.lgc; this.initLeagueSelection(); });
    container.querySelectorAll('[data-lgt]').forEach(b => b.onclick = e => { e.stopPropagation(); lf.tier = b.dataset.lgt; this.initLeagueSelection(); });
    container.querySelectorAll('[data-preset]').forEach(b => b.onclick = e => { e.stopPropagation(); const fn = PRESETS.find(x => x[0] === b.dataset.preset)[2]; all.filter(fn).forEach(l => this.selectedLeagues.add(l.id)); this.initLeagueSelection(); this.showNotification(`✓ Añadido: ${b.textContent.replace(/\d+$/, '').trim()}`, 1500); });
    this.updateLeagueCount();
  }

  leagueCardHTML(lg, country, lang) {
    const flag = this.getCountryEmoji(lg.country);
    const logo = lg.logo
      ? `<div class="lg-logo-box ${lg.logoDark ? 'dark' : ''}"><img src="${lg.logo}" alt="" onerror="this.parentNode.className='lg-logo-box flag';this.outerHTML='${flag}'"></div>`
      : `<div class="lg-logo-box flag">${flag}</div>`;
    const crests = lg.teams.slice().sort((a, b) => (b.reputation || 0) - (a.reputation || 0)).slice(0, 8)
      .map(t => t.clubId ? `<img src="/datapack/club_logos/${t.clubId}.webp" alt="" title="${this.esc(t.name)}" loading="lazy">` : '').join('');
    return `
      <button class="lg-card ${this.selectedLeagues.has(lg.id) ? 'on' : ''}" data-league="${lg.id}">
        <span class="check">✓</span>
        <div class="lg-top">${logo}<div><h3>${this.esc(lg.name)}</h3><small>${flag} ${this.esc(country.name?.[lang] || lg.country)}</small></div></div>
        <div class="lg-meta"><span>${lg.teams.length} equipos</span><span>${['Primera', 'Segunda', 'Tercera', 'Cuarta'][lg.tier - 1] || `${lg.tier}ª`} división</span><span>Nivel ${lg.avgOverall || '–'}</span></div>
        <div class="crest-strip">${crests}<span class="more">+${Math.max(0, lg.teams.length - 8)}</span></div>
      </button>`;
  }

  updateLeagueCount() {
    const leagues = this.dataManager.getLeagues().filter(l => this.selectedLeagues.has(l.id));
    const teams = leagues.reduce((s, l) => s + l.teams.length, 0);
    const el = document.getElementById('leagues-count');
    const load = teams > 1100 ? ' · ⚠️ mundo muy grande: las semanas tardarán más y el guardado pesará más' : teams > 600 ? ' · mundo grande' : '';
    if (el) el.innerHTML = leagues.length
      ? `${leagues.length} liga${leagues.length > 1 ? 's' : ''}<small>${teams} equipos en tu mundo${load}</small>`
      : 'Ninguna liga seleccionada<small>Elige al menos una</small>';
    const btn = document.getElementById('btn-confirm-leagues');
    if (btn) btn.disabled = !leagues.length;
  }

  confirmLeagueSelection() {
    if (!this.selectedLeagues.size) return this.showNotification('⚠️ Selecciona al menos una liga', 2000);
    this.teamFilter.league = 'ALL';
    this.showScreen('teamSelection');
  }

  // ═════════════ Selección de club ═════════════
  getPreview(team, league) {
    if (!this.previewCache.has(team.id)) {
      this.previewCache.set(team.id, Career.previewTeam(team, league, this.dataManager.playersData));
    }
    return this.previewCache.get(team.id);
  }

  renderTeamSelection() {
    if (!this._clubHist) fetch('src/data/club_history.json').then(r => r.ok ? r.json() : {}).then(h => { this._clubHist = h; }).catch(() => { this._clubHist = {}; });
    if (!this._kits) fetch('src/data/kits.json').then(r => r.ok ? r.json() : {}).then(k => { this._kits = k; }).catch(() => { this._kits = {}; });
    const leagues = this.dataManager.getLeagues().filter(l => this.selectedLeagues.has(l.id));
    const f = this.teamFilter;
    document.getElementById('team-filters').innerHTML = `
      <input type="search" id="team-q" placeholder="Buscar club…" value="${this.esc(f.q)}">
      <div class="seg">${[['ALL', 'Todas'], ...leagues.map(l => [l.id, l.name])].map(([id, name]) =>
        `<button class="${f.league === id ? 'on' : ''}" data-tl="${id}">${this.esc(name)}</button>`).join('')}</div>
      <button class="hub-btn ghost sm" id="team-random" title="Elige un club al azar de las ligas seleccionadas">🎲 Club al azar</button>
      <select id="team-sort">
        <option value="rep" ${f.sort === 'rep' ? 'selected' : ''}>Ordenar: Reputación</option>
        <option value="ovr" ${f.sort === 'ovr' ? 'selected' : ''}>Media de la plantilla</option>
        <option value="budget" ${f.sort === 'budget' ? 'selected' : ''}>Presupuesto</option>
        <option value="name" ${f.sort === 'name' ? 'selected' : ''}>Nombre</option>
      </select>`;
    const filters = document.getElementById('team-filters');
    filters.querySelectorAll('[data-tl]').forEach(b => b.onclick = () => { f.league = b.dataset.tl; this.renderTeamSelection(); });
    document.getElementById('team-sort').onchange = e => { f.sort = e.target.value; this.renderTeamGrid(leagues); };
    document.getElementById('team-random').onclick = () => { const pool = leagues.flatMap(l => l.teams); const t = pool[Math.floor(Math.random() * pool.length)]; if (t) this.showTeamDetail(t.id); };
    const q = document.getElementById('team-q');
    q.oninput = () => { f.q = q.value; this.renderTeamGrid(leagues); };
    this.renderTeamGrid(leagues);
  }

  renderTeamGrid(leagues) {
    const f = this.teamFilter;
    const q = f.q.trim().toLowerCase();
    const items = leagues.filter(l => f.league === 'ALL' || l.id === f.league)
      .flatMap(l => l.teams.map(t => ({ t, l, pv: this.getPreview(t, l) })))
      .filter(x => !q || x.t.name.toLowerCase().includes(q));
    const sorters = {
      rep: (a, b) => (b.t.reputation - a.t.reputation) || (b.pv.strength - a.pv.strength),
      ovr: (a, b) => b.pv.strength - a.pv.strength,
      budget: (a, b) => b.pv.budget - a.pv.budget,
      name: (a, b) => a.t.name.localeCompare(b.t.name),
    };
    items.sort(sorters[f.sort]);
    const stars = r => `<span class="stars">${'★'.repeat(r)}<span class="off">${'★'.repeat(5 - r)}</span></span>`;
    const card = ({ t, l, pv }) => `
      <button class="tm-card" data-team="${t.id}" style="--tc:${this.teamColor(t.name)}">
        ${this.crestHTML(t, 72)}
        <strong>${this.esc(t.name)}</strong>
        <small>${this.getCountryEmoji(l.country)} ${this.esc(l.name)}</small>
        ${stars(t.reputation || 3)}
        <div class="tm-stats"><span>⭐ ${pv.strength}</span><span>💶 ${Career.money(pv.budget)}</span></div>
      </button>`;
    const container = document.getElementById('teams-container');
    if (!items.length) { container.innerHTML = '<p class="muted">No hay clubes con ese nombre.</p>'; return; }
    // En "Todas", un bloque por liga para que no se mezclen equipos de distintos países
    const groups = leagues.map(l => ({ l, list: items.filter(x => x.l === l) })).filter(g => g.list.length);
    container.innerHTML = groups.map(g => `
      <h2 class="sel-continent tm-group">${g.l.logo ? `<img src="${g.l.logo}" alt="" class="lg-mini ${g.l.logoDark ? 'dark' : ''}">` : ''}${this.getCountryEmoji(g.l.country)} ${this.esc(g.l.name)} <small>${g.list.length} clubes</small></h2>
      <div class="tm-grid">${g.list.map(card).join('')}</div>`).join('');
  }

  showTeamDetail(teamId) {
    const league = this.dataManager.getLeagues().find(l => l.teams.some(t => t.id === teamId));
    const team = league.teams.find(t => t.id === teamId);
    const pv = this.getPreview(team, league);
    const POS_ES = { GK: 'POR', RB: 'LD', CB: 'DFC', LB: 'LI', CDM: 'MCD', CM: 'MC', CAM: 'MCO', RW: 'ED', LW: 'EI', ST: 'DC' };
    let modal = document.getElementById('team-detail-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'team-detail-modal';
      modal.className = 'hub-modal';
      modal.innerHTML = '<div class="hub-modal-card wide"></div>';
      modal.addEventListener('click', e => { if (e.target === modal) modal.hidden = true; });
      document.body.appendChild(modal);
    }
    const savedName = localStorage.getItem('gfm_manager_name') || '';
    const rep = team.reputation || 3;
    // dificultad: cuánto más flojo es el club respecto a los mejores de su liga
    const pvs = league.teams.map(t => this.getPreview(t, league).strength).sort((a, b) => b - a);
    const rank = pvs.indexOf(pv.strength) + 1, n = pvs.length;
    const diff = rank <= 2 ? ['Fácil', 't-green', 'Candidato al título: la afición exige ganarlo todo.'] : rank <= Math.ceil(n * 0.35) ? ['Normal', 't-yellow', 'Aspirante a puestos internacionales.'] : rank <= Math.ceil(n * 0.7) ? ['Difícil', 't-orange', 'Objetivo: mitad de tabla y crecer poco a poco.'] : ['Muy difícil', 't-red', 'Salvar la categoría será todo un logro.'];
    const hist = (this._clubHist || {})[team.id];
    const kits = (this._kits || {})[team.id]?.kits || {};
    if (!this._clubHist) fetch('src/data/club_history.json').then(r => r.ok ? r.json() : {}).then(h => { this._clubHist = h; }).catch(() => { this._clubHist = {}; });
    if (!this._kits) fetch('src/data/kits.json').then(r => r.ok ? r.json() : {}).then(k => { this._kits = k; }).catch(() => { this._kits = {}; });
    modal.querySelector('.hub-modal-card').innerHTML = `
      <button class="modal-x" data-close>✕</button>
      <div class="team-detail">
        <div class="td-head">${this.crestHTML(team, 96)}<div>
          <h2>${this.esc(team.name)}</h2>
          <p class="muted">${this.getCountryEmoji(league.country)} ${this.esc(league.name)} · ${this.esc(team.stadium?.name || '')} (${(team.stadium?.capacity || 0).toLocaleString('es')})</p>
          <p><span class="stars">${'★'.repeat(rep)}<span class="off">${'★'.repeat(5 - rep)}</span></span> <span class="tag ${diff[1]}">Dificultad: ${diff[0]}</span> <span class="muted small">${rank}º de ${n} en nivel</span></p>
          <p class="muted small">🎯 ${diff[2]}</p>
          ${hist ? `<p class="small">📖 ${hist.founded ? `Fundado en ${hist.founded} · ` : ''}${hist.totalTitles ? `${hist.totalTitles} títulos` : ''}${hist.nicknames ? ` · «${this.esc(String(hist.nicknames).split(',')[0])}»` : ''}</p>` : ''}
        </div>${Object.values(kits).length ? `<div class="td-kits">${['home', 'away', 'third'].filter(k => kits[k]).map(k => `<img src="${kits[k]}" alt="${k}" loading="lazy">`).join('')}</div>` : ''}</div>
        <div>
          <div class="kpis small" style="grid-template-columns:repeat(3,1fr)">
            <div class="kpi"><small>Media</small><b>${pv.strength}</b></div>
            <div class="kpi"><small>Presupuesto</small><b>${Career.money(pv.budget)}</b></div>
            <div class="kpi"><small>Edad media</small><b>${pv.avgAge}</b></div>
          </div>
          <h4>Jugadores clave</h4>
          <ul class="td-list">${pv.stars.map(p => `<li><span class="pos pos-${CareerCore.POS_GROUP[p.pos]}">${POS_ES[p.pos]}</span><span>${CareerCore.flag(p.nat)} ${this.esc(p.name)}</span><span class="muted small">${p.age} años</span><span class="ovr ${p.ovr >= 85 ? 'o-elite' : p.ovr >= 78 ? 'o-high' : p.ovr >= 70 ? 'o-mid' : 'o-low'}">${p.ovr}</span></li>`).join('')}</ul>
        </div>
        <form id="start-career-form">
          <label for="manager-name-input">Tu nombre como mánager</label>
          <input type="text" id="manager-name-input" maxlength="30" required placeholder="Ej. Mathias" value="${this.esc(savedName)}">
          <label style="margin-top:14px" for="slot-select">Ranura de guardado</label>
          <select id="slot-select" style="width:100%;background:var(--h-bg);color:var(--h-text);border:1px solid var(--h-line-2);border-radius:10px;padding:10px;font:inherit">
            ${this.saveSystem.getAllSaveMetadata().map(s => `<option value="${s.slotNumber}">Ranura ${s.slotNumber} · ${s.isEmpty ? (this.saveSystem.unlimited ? 'nueva' : 'vacía') : `${this.esc(s.title || s.teamName || this.findTeam(s.selectedTeamId)?.name || s.selectedTeamId)} (se sobrescribirá)`}</option>`).join('')}
          </select>
          <p class="muted small" style="margin:14px 0">Ligas simuladas: ${[...this.selectedLeagues].map(id => this.esc(this.dataManager.getLeagueById(id)?.name)).join(', ')}</p>
          <button type="submit" class="hub-btn green" style="width:100%;padding:14px">🚀 Empezar carrera con ${this.esc(team.name)}</button>
        </form>
      </div>`;
    modal.hidden = false;
    modal.querySelector('[data-close]').onclick = () => { modal.hidden = true; };
    const emptySlot = this.saveSystem.getAllSaveMetadata().find(s => s.isEmpty);
    if (emptySlot) modal.querySelector('#slot-select').value = emptySlot.slotNumber;
    const input = modal.querySelector('#manager-name-input');
    setTimeout(() => input.focus(), 50);
    modal.querySelector('#start-career-form').onsubmit = e => {
      e.preventDefault();
      const name = input.value.trim();
      if (!name) return;
      localStorage.setItem('gfm_manager_name', name);
      modal.hidden = true;
      this.startCareer(teamId, name, +modal.querySelector('#slot-select').value);
    };
  }

  startCareer(teamId, managerName, slot) {
    const state = Career.createCareer({
      leaguesData: this.dataManager.leaguesData,
      playersData: this.dataManager.playersData,
      userTeamId: teamId,
      leagueIds: [...this.selectedLeagues],
      managerName,
    });
    if (!this.saveCareer(slot, state)) this.showNotification('⚠️ No se pudo guardar: el almacenamiento del navegador está lleno. Prueba con menos ligas.', 5000);
    this.openHub(state, slot);
  }

  saveCareer(slot, state, opts) {
    return this.saveSystem.saveGame(slot, state, opts);
  }

  openHub(state, slot) {
    CareerHub.open(state, slot, {
      save: (s, st, o) => this.saveCareer(s, st, o),
      leaguesData: this.dataManager.leaguesData,
      playersData: this.dataManager.playersData,
      onExit: () => { this.saveSystem.flush(); this.showScreen('mainMenu'); },
    });
  }

  // ═════════════ Utilidades ═════════════
  findTeam(teamId) {
    for (const l of this.dataManager.getLeagues()) {
      const t = l.teams.find(x => x.id === teamId);
      if (t) return t;
    }
    return null;
  }

  crestHTML(team, size) {
    const initials = String(team.name || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 3).toUpperCase();
    return team.clubId
      ? `<img class="crest" src="/datapack/club_logos/${team.clubId}.webp" width="${size}" height="${size}" alt="" loading="lazy">`
      : `<span class="crest-fb" style="width:${size}px;height:${size}px">${initials}</span>`;
  }

  teamColor(name) {
    let h = 0;
    for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h);
    return `hsl(${Math.abs(h) % 360}, 65%, 50%)`;
  }

  esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  getCountryEmoji(country) {
    if (!this.countryCode && this.dataManager?.leaguesData?.continents) {
      this.countryCode = {};
      for (const c of this.dataManager.leaguesData.continents) for (const co of c.countries) for (const l of co.leagues) this.countryCode[l.country] = co.code;
    }
    return {
      England: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', Spain: '🇪🇸', Italy: '🇮🇹', Germany: '🇩🇪', France: '🇫🇷', Portugal: '🇵🇹',
      Netherlands: '🇳🇱', Argentina: '🇦🇷', Brazil: '🇧🇷', Mexico: '🇲🇽', Ecuador: '🇪🇨',
      Colombia: '🇨🇴', Chile: '🇨🇱', Uruguay: '🇺🇾', Peru: '🇵🇪', Paraguay: '🇵🇾', Bolivia: '🇧🇴', Venezuela: '🇻🇪',
      Belgium: '🇧🇪', Turkey: '🇹🇷', Scotland: '🏴󠁧󠁢󠁳󠁣󠁴󠁿', 'Saudi Arabia': '🇸🇦',
    }[country] || (CareerCore.flag && this.countryCode?.[country] ? CareerCore.flag(this.countryCode[country]) : '⚽');
  }
}

window.UIController = UIController;
