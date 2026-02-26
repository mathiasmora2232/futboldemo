/**
 * UIController.js v3 - Con traducciones y logos
 * Gestiona la interfaz de usuario y navegación entre pantallas
 */

class UIController {
  constructor() {
    this.currentScreen = 'mainMenu';
    this.gameState = null;
    this.dataManager = null;
    this.leagueManager = null;
    this.matchEngine = null;
    this.logoManager = null;
    this.transferMarket = null;
    this.training = null;
    this.financeManager = null;
    this.saveSystem = new SaveSystem();
  }

  /**
   * Inicializa el controlador
   */
  async init() {
    console.log('🎮 Inicializando Football Manager v3...');

    this.logoManager = new LogoManager();
    window.logoManager = this.logoManager; // Expose for onerror fallbacks
    this.dataManager = new DataManager();
    
    // Cargar datos
    const loaded = await this.dataManager.loadAllData();
    
    if (!loaded) {
      console.warn('⚠️ No se pudieron cargar datos reales');
      this.showNotification('Cargando datos demo...');
    } else {
      console.log('✅ Datos cargados correctamente');
    }

    this.matchEngine = new MatchEngine(this.dataManager);
    this.leagueManager = new LeagueManager(this.dataManager, this.matchEngine);
    this.transferMarket = new TransferMarket(this.dataManager);
    this.training = new Training(this.dataManager);
    this.financeManager = new FinanceManager(this.dataManager);

    // Inicializar idioma
    document.documentElement.lang = i18n.getLanguage();
    
    this.updateUITexts();
    this.attachEventListeners();
    this.showScreen('mainMenu');
  }

  /**
   * Muestra una pantalla específica
   */
  showScreen(screenName) {
    // Ocultar todas las pantallas
    document.querySelectorAll('.screen').forEach(screen => {
      screen.classList.add('hidden');
    });

    // Mostrar la pantalla solicitada
    const screen = document.getElementById(screenName);
    if (screen) {
      screen.classList.remove('hidden');
      this.currentScreen = screenName;
      console.log(`📺 Pantalla: ${screenName}`);
      this.updateUITexts();

      // Inicializar elementos específicos de pantallas
      if (screenName === 'leagueSelection') {
        setTimeout(() => this.initLeagueSelection(), 100);
      } else if (screenName === 'standings') {
        setTimeout(() => this.renderStandings(), 100);
      } else if (screenName === 'teamView') {
        setTimeout(() => this.renderTeamView(), 100);
      } else if (screenName === 'transferMarket') {
        setTimeout(() => this.renderTransferMarket(), 100);
      } else if (screenName === 'training') {
        setTimeout(() => this.renderTraining(), 100);
      } else if (screenName === 'finances') {
        setTimeout(() => this.renderFinances(), 100);
      } else if (screenName === 'mainGame') {
        setTimeout(() => this.updateMainGameUI(), 100);
      }
    }
  }

  /**
   * Actualiza todos los textos de UI según idioma
   */
  updateUITexts() {
    // Main Menu buttons
    const btnNewGame = document.getElementById('btn-new-game');
    if (btnNewGame) btnNewGame.innerHTML = `<span>▶ ${i18n.t('menu.newGame')}</span>`;

    const btnLoadGame = document.getElementById('btn-load-game');
    if (btnLoadGame) btnLoadGame.innerHTML = `<span>📂 ${i18n.t('menu.loadGame')}</span>`;

    const btnSettings = document.getElementById('btn-settings');
    if (btnSettings) btnSettings.innerHTML = `<span>⚙ ${i18n.t('menu.settings')}</span>`;

    const btnChangelog = document.getElementById('btn-changelog');
    if (btnChangelog) btnChangelog.innerHTML = `<span>📝 Changelog</span>`;

    const btnExit = document.getElementById('btn-exit');
    if (btnExit) btnExit.innerHTML = `<span>🔴 ${i18n.t('menu.exit')}</span>`;

    // League selection
    const leagueTitle = document.getElementById('league-title');
    if (leagueTitle) leagueTitle.textContent = `⚽ ${i18n.t('league.selectLeagues')}`;

    const leagueSubtitle = document.getElementById('league-subtitle');
    if (leagueSubtitle) leagueSubtitle.textContent = i18n.t('league.chooseCompetencies');
  }

  /**
   * Muestra una notificación flotante
   */
  showNotification(message, duration = 3000) {
    const notification = document.createElement('div');
    notification.className = 'notification';
    notification.textContent = message;
    notification.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      background: rgba(46, 204, 113, 0.9);
      color: white;
      padding: 15px 25px;
      border-radius: 8px;
      z-index: 9999;
      animation: slideIn 0.3s ease;
      box-shadow: 0 4px 12px rgba(0,0,0,0.3);
    `;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
      notification.style.animation = 'slideOut 0.3s ease';
      setTimeout(() => notification.remove(), 300);
    }, duration);
  }

  /**
   * Adjunta event listeners a los botones
   */
  attachEventListeners() {
    // Main Menu
    document.getElementById('btn-new-game')?.addEventListener('click', () => this.showScreen('leagueSelection'));
    document.getElementById('btn-load-game')?.addEventListener('click', () => this.showScreen('loadGame'));
    document.getElementById('btn-settings')?.addEventListener('click', () => this.showScreen('settings'));
    document.getElementById('btn-changelog')?.addEventListener('click', () => this.showScreen('changelog'));
    document.getElementById('btn-exit')?.addEventListener('click', () => console.log('Saliendo...'));

    // Idiomas
    document.getElementById('btn-lang-es')?.addEventListener('click', () => this.changeLanguage('es'));
    document.getElementById('btn-lang-en')?.addEventListener('click', () => this.changeLanguage('en'));

    // League Selection
    document.getElementById('btn-confirm-leagues')?.addEventListener('click', () => this.confirmLeagueSelection());
    document.getElementById('btn-back-to-menu')?.addEventListener('click', () => this.showScreen('mainMenu'));

    // Team Selection
    document.getElementById('btn-back-team-selection')?.addEventListener('click', () => this.showScreen('leagueSelection'));

    // Load Game
    this.updateLoadGameUI();

    // Main Game Screen
    document.getElementById('btn-view-standings')?.addEventListener('click', () => this.showScreen('standings'));
    document.getElementById('btn-view-team')?.addEventListener('click', () => this.showScreen('teamView'));
    document.getElementById('btn-simulate-gameweek')?.addEventListener('click', () => this.simulateGameweek());
    document.getElementById('btn-return-to-menu')?.addEventListener('click', () => this.showScreen('mainMenu'));

    // Standings
    document.getElementById('btn-back-from-standings')?.addEventListener('click', () => this.showScreen('mainGame'));

    // Team View
    document.getElementById('btn-back-from-team')?.addEventListener('click', () => this.showScreen('mainGame'));

    // Transfer Market
    document.getElementById('btn-transfer-market')?.addEventListener('click', () => this.showScreen('transferMarket'));
    document.getElementById('btn-back-from-transfer')?.addEventListener('click', () => this.showScreen('mainGame'));

    // Training
    document.getElementById('btn-training')?.addEventListener('click', () => this.showScreen('training'));
    document.getElementById('btn-back-from-training')?.addEventListener('click', () => this.showScreen('mainGame'));

    // Finances
    document.getElementById('btn-finances')?.addEventListener('click', () => this.showScreen('finances'));
    document.getElementById('btn-back-from-finances')?.addEventListener('click', () => this.showScreen('mainGame'));
  }

  /**
   * Cambia el idioma de la interfaz
   */
  changeLanguage(lang) {
    if (i18n.setLanguage(lang)) {
      document.documentElement.lang = lang;
      this.updateUITexts();
      if (typeof updateLanguageButtons === 'function') updateLanguageButtons();
      if (typeof updateAllUITexts === 'function') updateAllUITexts();
      this.showNotification(
        lang === 'es' ? '✓ Idioma cambiado a Español' : '✓ Language changed to English',
        2000
      );
    }
  }

  /**
   * Actualiza la interfaz de carga de juego
   */
  updateLoadGameUI() {
    const container = document.getElementById('save-slots-container');
    if (!container) return;

    container.innerHTML = '';
    const metadata = this.saveSystem.getAllSaveMetadata();

    metadata.forEach(save => {
      const slotDiv = document.createElement('div');
      slotDiv.className = 'save-slot';

      if (save.isEmpty) {
        slotDiv.innerHTML = `
          <div class="save-slot-content">
            <p class="save-empty">Slot ${save.slotNumber} - Vacío</p>
          </div>
        `;
      } else {
        const date = new Date(save.lastPlayedDate).toLocaleDateString();
        slotDiv.innerHTML = `
          <div class="save-slot-content">
            <h3>${save.managerName}</h3>
            <p><strong>Club:</strong> ${save.selectedTeamId}</p>
            <p><strong>Temporada:</strong> ${save.season}</p>
            <p><strong>Jornada:</strong> ${save.gameweek}</p>
            <p class="save-date">${date}</p>
          </div>
          <button class="btn btn-small" onclick="uiController.loadGameFromSlot(${save.slotNumber})">Cargar</button>
          <button class="btn btn-danger btn-small" onclick="uiController.deleteSave(${save.slotNumber})">Eliminar</button>
        `;
      }

      container.appendChild(slotDiv);
    });
  }

  /**
   * Inicia la selección de ligas con interfaz mejorada - Dinámico desde JSON
   */
  initLeagueSelection() {
    const container = document.getElementById('leagues-container');
    if (!container) return;

    container.innerHTML = '';
    container.style.display = 'grid';
    container.style.gridTemplateColumns = 'repeat(auto-fit, minmax(280px, 1fr))';
    container.style.gap = '20px';
    container.style.marginBottom = '30px';

    const allLeagues = this.dataManager.getLeagues();

    allLeagues.forEach(league => {
      const countrySection = document.createElement('div');
      countrySection.className = 'glass-card';
      countrySection.style.padding = '25px';
      countrySection.style.cursor = 'pointer';
      countrySection.style.transition = 'all 0.3s ease';
      countrySection.style.borderRadius = '16px';

      const flagEmoji = this.getCountryEmoji(league.country || league.id);

      // Show mini logos of first 4 teams as preview
      let teamLogosPreview = '';
      if (league.teams && league.teams.length > 0) {
        const previewTeams = league.teams.slice(0, 5);
        const logosHTML = previewTeams.map(t => this.logoManager.getLogoHTML(t.name, 'xs')).join(' ');
        teamLogosPreview = `<div style="display: flex; gap: 6px; margin-top: 12px; flex-wrap: wrap; align-items: center;">${logosHTML}${league.teams.length > 5 ? `<span style="color: var(--text-muted); font-size: 0.8rem;">+${league.teams.length - 5}</span>` : ''}</div>`;
      }

      let leaguesHTML = `<h3 style="margin: 0 0 15px 0; font-size: 1.3rem;">${flagEmoji} ${(league.country || league.name).toUpperCase()}</h3>`;

      if (league.teams && league.teams.length > 0) {
        leaguesHTML += `<label style="display: flex; align-items: center; gap: 12px; margin: 8px 0; cursor: pointer; font-size: 1rem;">
          <input type="checkbox" class="league-checkbox-new" value="${league.id}" style="width: 18px; height: 18px; cursor: pointer;">
          <span><strong>${league.name}</strong> (${league.teams.length} ${i18n.t('team.players') ? 'equipos' : 'equipos'})</span>
        </label>`;
        leaguesHTML += teamLogosPreview;
      }

      countrySection.innerHTML = leaguesHTML;

      countrySection.addEventListener('mouseover', () => {
        countrySection.style.transform = 'translateY(-5px)';
        countrySection.style.boxShadow = '0 10px 30px rgba(51, 56, 255, 0.3)';
      });

      countrySection.addEventListener('mouseout', () => {
        countrySection.style.transform = 'translateY(0)';
        countrySection.style.boxShadow = '';
      });

      container.appendChild(countrySection);
    });

    // Recargar event listeners
    this.attachEventListeners();
  }

  /**
   * Obtiene emoji por país
   */
  getCountryEmoji(countryName) {
    const emojiMap = {
      'Germany': '🇩🇪', 'Alemania': '🇩🇪', 'DE': '🇩🇪',
      'England': '🇬🇧', 'England': '🇬🇧', 'PL': '🇬🇧',  // Poland - Ekstraklasa
      'Poland': '🇵🇱', 'Polonia': '🇵🇱',
      'Netherlands': '🇳🇱', 'Países Bajos': '🇳🇱', 'NL': '🇳🇱',
      'Spain': '🇪🇸', 'España': '🇪🇸', 'LL': '🇪🇸',
      'Italy': '🇮🇹', 'Italia': '🇮🇹', 'SA': '🇮🇹',
      'France': '🇫🇷', 'Francia': '🇫🇷', 'L1': '🇫🇷',
      'Portugal': '🇵🇹', 'Portugal': '🇵🇹',
      'Turkey': '🇹🇷', 'Turquía': '🇹🇷',
      'Belgium': '🇧🇪', 'Bélgica': '🇧🇪',
      'Mexico': '🇲🇽', 'México': '🇲🇽', 'LMX': '🇲🇽',
      'Ecuador': '🇪🇨', 'Ecuador': '🇪🇨', 'LP': '🇪🇨', 'SB': '🇪🇨',
    };
    return emojiMap[countryName] || '⚽';
  }

  /**
   * Confirma la selección de ligas
   */
  confirmLeagueSelection() {
    const checkboxes = document.querySelectorAll('.league-checkbox-new:checked');
    const selectedLeagues = Array.from(checkboxes).map(cb => cb.value);

    if (selectedLeagues.length === 0) {
      this.showNotification('⚠️ Selecciona al menos una liga', 2000);
      return;
    }

    // Habilitar ligas seleccionadas
    selectedLeagues.forEach(leagueId => {
      this.dataManager.toggleLeague(leagueId, true);
    });

    this.showScreen('teamSelection');
    this.renderTeamSelection();
  }

  /**
   * Renderiza la selección de equipos con interfaz moderna e imágenes
   */
  renderTeamSelection() {
    const container = document.getElementById('teams-container');
    if (!container) return;

    container.innerHTML = '';
    container.style.display = 'grid';
    container.style.gridTemplateColumns = 'repeat(auto-fit, minmax(240px, 1fr))';
    container.style.gap = '20px';
    container.style.marginBottom = '30px';

    const teams = this.dataManager.getAllTeams();

    if (teams.length === 0) {
      container.innerHTML = '<p style="grid-column: 1/-1; text-align: center; color: var(--text-secondary); padding: 40px;">No hay equipos disponibles. Selecciona ligas primero.</p>';
      return;
    }

    teams.forEach(team => {
      const teamCard = document.createElement('div');
      teamCard.className = 'glass-card';
      teamCard.style.padding = '0';
      teamCard.style.overflow = 'hidden';
      teamCard.style.cursor = 'pointer';
      teamCard.style.transition = 'all 0.3s ease';
      teamCard.style.borderRadius = '16px';
      teamCard.style.display = 'flex';
      teamCard.style.flexDirection = 'column';

      const avgOverall = this.dataManager.calculateTeamAverage(team.id);
      const teamColor = this.generateTeamColor(team.name);
      const logoHTML = this.logoManager.getLogoHTML(team.name, 'xl');
      const players = this.dataManager.getTeamPlayers(team.id);

      teamCard.innerHTML = `
        <div style="
          background: linear-gradient(135deg, ${teamColor}22 0%, ${teamColor}44 100%);
          padding: 30px 20px;
          text-align: center;
          border-bottom: 2px solid ${teamColor}66;
        ">
          <div style="margin-bottom: 12px; display: flex; justify-content: center;">
            ${logoHTML}
          </div>
          <h4 style="margin: 0; font-size: 1.1rem; font-weight: bold;">${team.name}</h4>
          <p style="margin: 5px 0 0 0; font-size: 0.85rem; color: var(--text-secondary);">
            ${this.getCountryEmoji(team.country || team.leagueId)} ${team.league}
          </p>
        </div>

        <div style="padding: 20px; flex-grow: 1; display: flex; flex-direction: column; justify-content: space-between;">
          <div>
            <div style="margin: 12px 0; text-align: center;">
              <span style="
                background: linear-gradient(135deg, ${teamColor}, ${teamColor}cc);
                color: white;
                padding: 8px 16px;
                border-radius: 20px;
                font-weight: bold;
                font-size: 1.1rem;
                display: inline-block;
                text-shadow: 0 1px 2px rgba(0,0,0,0.3);
              ">⭐ ${avgOverall}/100</span>
            </div>
            <div style="font-size: 0.9rem; color: var(--text-secondary); margin-top: 12px; line-height: 1.6;">
              <p style="margin: 0;">📊 ${i18n.t('team.rating')}: ${avgOverall}</p>
              <p style="margin: 5px 0 0 0;">👥 ${players.length} ${i18n.t('team.players')}</p>
            </div>
          </div>

          <button class="btn btn-success" style="
            width: 100%;
            margin-top: 15px;
            background: linear-gradient(135deg, ${teamColor}, ${teamColor}cc);
            border: none;
            color: white;
            font-weight: bold;
          ">
            ${i18n.t('common.select') || 'Seleccionar'} ✓
          </button>
        </div>
      `;

      teamCard.addEventListener('mouseover', () => {
        teamCard.style.transform = 'translateY(-10px)';
        teamCard.style.boxShadow = `0 20px 50px ${teamColor}40`;
      });

      teamCard.addEventListener('mouseout', () => {
        teamCard.style.transform = 'translateY(0)';
        teamCard.style.boxShadow = '';
      });

      teamCard.addEventListener('click', () => this.startGameWithTeam(team.id, team.name));

      container.appendChild(teamCard);
    });
  }

  /**
   * Obtiene emoji para posición de jugador
   */
  getPositionEmoji(position) {
    return TeamGenerator.getPositionEmoji(position) || '👤';
  }

  /**
   * Obtiene emoji para equipo según su nombre
   */
  getTeamEmoji(teamName) {
    const emojiMap = {
      // Españoles
      'Real Madrid': '👑', 'Barcelona': '🦁', 'Atletico': '📍', 'Sevilla': '⚔️',
      'Valencia': '🌶️', 'Athletic': '⚽', 'Villarreal': '💛', 'Real Sociedad': '🔵',
      
      // Ingleses
      'Manchester City': '💙', 'Liverpool': '🔴', 'Chelsea': '🔵', 'Arsenal': '❤️',
      'Tottenham': '⚪', 'Manchester United': '😈', 'Newcastle': '⬛', 'Brighton': '⚪',
      
      // Italianos
      'Inter': '🔵', 'Milan': '🔴', 'Juventus': '⬛', 'Roma': '🟡', 'Lazio': '💙',
      
      // Franceses
      'PSG': '🔴', 'Monaco': '❤️', 'Lyon': '⚪', 'Marseille': '💙',
      
      // Alemanes
      'Bayern Munich': '❌', 'Dortmund': '💛', 'RB Leipzig': '⚪', 'Schalke': '⚰️',
      
      // Polaco (lo que está viendo el usuario)
      'Legia': '⚪', 'Lech Poznan': '⬜', 'Gornik Zabrze': '⬛', 'Pogon Szczecin': '🔴',
      'Cracovia': '❌', 'Ruch Chorzow': '⚫', 'Slask Wroclaw': '🟠', 'Warta Poznan': '🟢',
      'Jagiellonia': '🔵', 'Radomiak Radom': '🟤', 'Korona Kielce': '👑', 'Zaglebie': '🟠',
      'Piast Gliwice': '⚪', 'Rakow': '🔴', 'Puszcza': '🟢', 'LKS Lodz': '🔴', 'Widzew Lodz': '🔵',
      'Stal Mielec': '🟠',
      
      // Latam
      'Liga MX': '🇲🇽', 'LigaPro': '🇪🇨', 'Serie B': '🇪🇨',
    };
    return emojiMap[teamName] || '⚽';
  }

  /**
   * Genera color para equipo
   */
  generateTeamColor(teamName) {
    const colors = {
      // Españoles
      'Real Madrid': '#FFFFFF', 'Barcelona': '#004A9F', 'Atletico': '#E63946',
      'Sevilla': '#FF0000', 'Valencia': '#F4AA1F', 'Athletic': '#FF0000',
      'Villarreal': '#FFD700', 'Real Sociedad': '#0099FF',
      
      // Ingleses
      'Manchester City': '#6BB6FF', 'Liverpool': '#E31936', 'Chelsea': '#034694',
      'Arsenal': '#EF0107', 'Tottenham': '#FFFFFF', 'Manchester United': '#DA291C',
      'Newcastle': '#241F20', 'Brighton': '#0057B8',
      
      // Italianos
      'Inter': '#0055CC', 'Milan': '#E41E3F', 'Juventus': '#000000',
      'Roma': '#FCDC00', 'Lazio': '#7DD5F7',
      
      // Por defecto aleatorio basado en nombre
      'default': this.hashToColor(teamName)
    };
    return colors[teamName] || colors['default'];
  }

  /**
   * Convierte nombre en color hexadecimal
   */
  hashToColor(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }
    const hue = hash % 360;
    return `hsl(${hue}, 70%, 45%)`;
  }

  /**
   * Aclara un color hexadecimal
   */
  lightenColor(color) {
    // Si es hsl, convertir; si es hexadecimal, aclarar
    if (color.startsWith('hsl')) {
      return color.replace('45%', '60%');
    }
    // Para hexadecimal simple
    return color;
  }

  /**
   * Inicia una partida con equipo seleccionado
   */
  startGameWithTeam(teamId, teamName) {
    const managerName = prompt('¿Cuál es tu nombre como manager?');
    if (!managerName) return;

    // Determine primary league
    const enabledLeagues = this.dataManager.getEnabledLeagues();
    const primaryLeague = enabledLeagues.find(l => l.teams.some(t => t.id === teamId));
    const leagueId = primaryLeague?.id || enabledLeagues[0]?.id || 'PL';

    // Crear estado del juego
    this.gameState = {
      metadata: this.saveSystem.createSaveMetadata(managerName, teamId,
        enabledLeagues.map(l => l.id)
      ),
      playerTeamId: teamId,
      matches: {},
      tables: {},
      budget: this.financeManager.calculateInitialBudget(teamId, leagueId),
      youthUsedThisSeason: false
    };

    // Guardar automáticamente
    this.saveSystem.saveGame(1, this.gameState);

    this.showScreen('mainGame');
    this.updateMainGameUI();
  }

  /**
   * Actualiza la interfaz del juego principal
   */
  updateMainGameUI() {
    if (!this.gameState) return;

    const managerName = document.getElementById('manager-name');
    const teamName = document.getElementById('team-name');
    const gameweek = document.getElementById('gameweek-info');

    if (managerName) managerName.textContent = this.gameState.metadata.managerName;
    if (teamName) {
      const team = this.dataManager.getTeamById(this.gameState.playerTeamId);
      const logoSmall = this.logoManager.getLogoHTML(team?.name, 'sm');
      teamName.innerHTML = `<span class="team-name-with-logo compact">${logoSmall} ${team?.name || 'N/A'}</span>`;
    }
    if (gameweek) gameweek.textContent = `${i18n.t('game.gameweek')}: ${this.gameState.metadata.gameweek}`;

    // Update game summary panel
    const summaryPanel = document.getElementById('game-summary');
    if (summaryPanel) {
      const pos = this.getPlayerPosition();
      const budget = this.gameState.budget != null ? `$${(this.gameState.budget / 1000000).toFixed(1)}M` : '-';
      const team = this.dataManager.getTeamById(this.gameState.playerTeamId);
      const teamLogo = this.logoManager.getLogoHTML(team?.name, 'lg');
      summaryPanel.innerHTML = `
        <div style="display: flex; align-items: center; gap: 25px;">
          <div style="flex-shrink: 0;">${teamLogo}</div>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(100px, 1fr)); gap: 15px; text-align: center; flex-grow: 1;">
            <div>
              <label style="color: var(--text-muted); font-size: 0.75rem; text-transform: uppercase;">${i18n.t('standings.position')}</label>
              <p style="font-size: 1.5rem; font-weight: bold; color: var(--accent-primary);">${pos}</p>
            </div>
            <div>
              <label style="color: var(--text-muted); font-size: 0.75rem; text-transform: uppercase;">${i18n.t('game.season')}</label>
              <p style="font-size: 1.5rem; font-weight: bold;">${this.gameState.metadata.season}</p>
            </div>
            <div>
              <label style="color: var(--text-muted); font-size: 0.75rem; text-transform: uppercase;">${i18n.t('transfer.budget') || 'Presupuesto'}</label>
              <p style="font-size: 1.3rem; font-weight: bold; color: var(--success);">${budget}</p>
            </div>
          </div>
        </div>
      `;
    }
  }

  /**
   * Simula una jornada con modal visual de resultados
   */
  simulateGameweek() {
    if (!this.gameState) return;

    const enabledLeagues = this.dataManager.getEnabledLeagues();
    const allResults = [];

    enabledLeagues.forEach(league => {
      if (!this.gameState.matches[league.id]) {
        this.gameState.matches[league.id] = [];
      }

      const matches = this.leagueManager.simulateLeagueGameweek(league.id, this.gameState.metadata.gameweek);
      this.gameState.matches[league.id].push(...matches);
      allResults.push({ league, matches });
    });

    // Process training
    this.training.trainTeam(this.gameState.playerTeamId);

    // Process salaries
    this.financeManager.processWeeklySalaries(this.gameState);

    // Update morale based on player team results
    this.updateMorale(allResults);

    const currentGW = this.gameState.metadata.gameweek;
    this.gameState.metadata.gameweek++;
    this.gameState.metadata.lastPlayedDate = new Date().toISOString();

    this.saveSystem.saveGame(1, this.gameState);
    this.updateMainGameUI();

    this.showMatchResultsModal(currentGW, allResults);
  }

  /**
   * Muestra modal con resultados de la jornada
   */
  showMatchResultsModal(gameweek, results) {
    const overlay = document.createElement('div');
    overlay.style.cssText = `
      position: fixed; top: 0; left: 0; width: 100%; height: 100%;
      background: rgba(0,0,0,0.85); z-index: 10000;
      display: flex; align-items: center; justify-content: center;
      animation: fadeInUp 0.3s ease;
    `;

    let matchesHTML = '';
    results.forEach(({ league, matches }) => {
      if (matches.length === 0) return;
      matchesHTML += `<h3 style="color: var(--accent-primary); margin: 15px 0 10px;">${this.getCountryEmoji(league.country)} ${league.name}</h3>`;
      matches.forEach(m => {
        const isPlayerMatch = m.homeTeamId === this.gameState.playerTeamId || m.awayTeamId === this.gameState.playerTeamId;
        const bgColor = isPlayerMatch ? 'rgba(51, 56, 255, 0.3)' : 'rgba(255,255,255,0.05)';
        const border = isPlayerMatch ? 'border: 1px solid var(--accent-tertiary);' : '';
        const homeLogo = this.logoManager.getLogoHTML(m.homeTeam, 'sm');
        const awayLogo = this.logoManager.getLogoHTML(m.awayTeam, 'sm');

        matchesHTML += `<div style="
          display: flex; align-items: center; justify-content: space-between;
          padding: 10px 15px; margin: 5px 0; border-radius: 8px;
          background: ${bgColor}; ${border}
        ">
          <span style="flex: 1; display: flex; align-items: center; justify-content: flex-end; gap: 8px; font-weight: ${m.result === 'HOME_WIN' ? 'bold' : 'normal'};">
            ${m.homeTeam} ${homeLogo}
          </span>
          <span style="
            padding: 5px 15px; margin: 0 10px; border-radius: 6px;
            background: linear-gradient(135deg, var(--accent-primary), var(--accent-secondary));
            font-weight: bold; font-size: 1.1rem; min-width: 60px; text-align: center;
          ">${m.homeGoals} - ${m.awayGoals}</span>
          <span style="flex: 1; display: flex; align-items: center; gap: 8px; font-weight: ${m.result === 'AWAY_WIN' ? 'bold' : 'normal'};">
            ${awayLogo} ${m.awayTeam}
          </span>
        </div>`;
      });
    });

    overlay.innerHTML = `
      <div style="
        background: var(--secondary-bg); border-radius: 20px; padding: 30px;
        max-width: 600px; width: 90%; max-height: 80vh; overflow-y: auto;
        border: 1px solid var(--glass-border);
      ">
        <h2 style="text-align: center; margin-bottom: 20px;">
          ${i18n.t('game.gameweek')} ${gameweek}
        </h2>
        ${matchesHTML}
        <div style="text-align: center; margin-top: 25px;">
          <button class="btn" id="btn-close-modal" style="padding: 12px 40px;">
            <span>${i18n.t('common.close')}</span>
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    overlay.querySelector('#btn-close-modal').addEventListener('click', () => overlay.remove());
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) overlay.remove();
    });
  }

  /**
   * Returns the player's current league position
   */
  getPlayerPosition() {
    if (!this.gameState) return '-';
    const enabledLeagues = this.dataManager.getEnabledLeagues();
    for (const league of enabledLeagues) {
      const matches = this.gameState.matches[league.id] || [];
      const table = this.leagueManager.getLeagueTable(league.id, matches);
      const idx = table.findIndex(t => t.teamId === this.gameState.playerTeamId);
      if (idx !== -1) return `${idx + 1}/${table.length}`;
    }
    return '-';
  }

  /**
   * Carga una partida desde un slot
   */
  loadGameFromSlot(slotNumber) {
    this.gameState = this.saveSystem.loadGame(slotNumber);
    if (this.gameState) {
      // Rehabilitar las ligas guardadas
      this.gameState.metadata.enabledLeagues.forEach(leagueId => {
        this.dataManager.toggleLeague(leagueId, true);
      });

      this.showScreen('mainGame');
      this.updateMainGameUI();
    } else {
      alert('Error al cargar la partida');
    }
  }

  /**
   * Elimina una partida guardada
   */
  deleteSave(slotNumber) {
    if (confirm('¿Estás seguro de que deseas eliminar este guardado?')) {
      this.saveSystem.deleteSave(slotNumber);
      this.updateLoadGameUI();
    }
  }

  /**
   * Renderiza la tabla de posiciones de TODAS las ligas habilitadas
   */
  renderStandings() {
    const container = document.getElementById('standings-content');
    if (!container) return;

    if (!this.gameState) {
      container.innerHTML = '<p>No hay partida activa</p>';
      return;
    }

    const enabledLeagues = this.dataManager.getEnabledLeagues();
    let html = '';

    enabledLeagues.forEach(league => {
      const matches = this.gameState.matches[league.id] || [];
      const standings = this.leagueManager.getLeagueTable(league.id, matches);

      html += `<div style="margin-bottom: 40px;">
        <h2 style="margin-bottom: 15px; color: var(--accent-primary);">${this.getCountryEmoji(league.country)} ${league.name} - ${i18n.t('game.gameweek')} ${this.gameState.metadata.gameweek}</h2>
        <table class="standings-table">
          <thead>
            <tr>
              <th>${i18n.t('standings.position')}</th>
              <th>${i18n.t('standings.team')}</th>
              <th>${i18n.t('standings.played')}</th>
              <th>${i18n.t('standings.won')}</th>
              <th>${i18n.t('standings.drawn')}</th>
              <th>${i18n.t('standings.lost')}</th>
              <th>${i18n.t('standings.goalsFor')}</th>
              <th>${i18n.t('standings.goalsAgainst')}</th>
              <th>${i18n.t('standings.goalDifference')}</th>
              <th>${i18n.t('standings.points')}</th>
            </tr>
          </thead>
          <tbody>`;

      standings.forEach((team, index) => {
        const isPlayerTeam = team.teamId === this.gameState.playerTeamId;
        const rowStyle = isPlayerTeam ? 'background: rgba(51, 56, 255, 0.2); border-left: 3px solid var(--accent-tertiary);' : '';
        const logoSmall = this.logoManager.getLogoHTML(team.teamName, 'sm');

        html += `<tr style="${rowStyle}">
          <td style="text-align: center; font-weight: bold;">${index + 1}</td>
          <td><span class="team-name-with-logo compact">${logoSmall} ${team.teamName}</span></td>
          <td style="text-align: center;">${team.played}</td>
          <td style="text-align: center; color: #2ecc71;">${team.won}</td>
          <td style="text-align: center;">${team.drawn}</td>
          <td style="text-align: center; color: #e74c3c;">${team.lost}</td>
          <td style="text-align: center;">${team.goalsFor}</td>
          <td style="text-align: center;">${team.goalsAgainst}</td>
          <td style="text-align: center; font-weight: bold;">${team.goalDifference > 0 ? '+' : ''}${team.goalDifference}</td>
          <td style="text-align: center; font-weight: bold; font-size: 1.1rem;">${team.points}</td>
        </tr>`;
      });

      html += `</tbody></table></div>`;
    });

    container.innerHTML = html;
  }

  /**
   * Renderiza la plantilla del equipo del jugador
   */
  renderTeamView() {
    const container = document.getElementById('team-players-content');
    if (!container) return;

    if (!this.gameState) {
      container.innerHTML = '<p>No hay partida activa</p>';
      return;
    }

    const teamId = this.gameState.playerTeamId;
    const team = this.dataManager.getTeamById(teamId);
    const players = this.dataManager.getTeamPlayers(teamId);
    const teamOverall = this.dataManager.calculateTeamAverage(teamId);

    const teamLogo = this.logoManager.getLogoHTML(team?.name, 'lg');
    let html = `<div>
      <div style="display: flex; align-items: center; gap: 20px; margin-bottom: 25px;">
        ${teamLogo}
        <div>
          <h2 style="margin: 0;">${team?.name || teamId}</h2>
          <p style="color: var(--text-secondary); margin: 0;">Rating: <strong style="color: var(--accent-primary);">${teamOverall}/100</strong> | ${players.length} ${i18n.t('team.players')}</p>
        </div>
      </div>

      <table class="players-table">
        <thead>
          <tr>
            <th>Pos</th>
            <th>${i18n.t('team.players')}</th>
            <th>Edad</th>
            <th>OVR</th>
            <th>POT</th>
          </tr>
        </thead>
        <tbody>`;

    const positionOrder = ['GK', 'CB', 'RB', 'LB', 'CM', 'RW', 'LW', 'ST'];
    const sortedPlayers = [...players].sort((a, b) => {
      const aIdx = positionOrder.indexOf(a.position);
      const bIdx = positionOrder.indexOf(b.position);
      return (aIdx === -1 ? 99 : aIdx) - (bIdx === -1 ? 99 : bIdx);
    });

    sortedPlayers.forEach(player => {
      const statusColor = player.overall >= 80 ? '#2ecc71' : player.overall >= 70 ? '#f39c12' : '#e74c3c';
      html += `<tr>
        <td>${this.getPositionEmoji(player.position)} ${player.position}</td>
        <td style="font-weight: bold;">${player.name}</td>
        <td style="text-align: center;">${player.age}</td>
        <td style="text-align: center; color: ${statusColor}; font-weight: bold;">${player.overall}</td>
        <td style="text-align: center; color: var(--text-secondary);">${player.potential}</td>
      </tr>`;
    });

    html += `</tbody></table></div>`;

    container.innerHTML = html;
  }

  /**
   * Updates player morale based on match results
   */
  updateMorale(allResults) {
    if (!this.gameState) return;
    const teamId = this.gameState.playerTeamId;
    const players = this.dataManager.getTeamPlayers(teamId);

    allResults.forEach(({ matches }) => {
      matches.forEach(m => {
        let moraleChange = 0;
        if (m.homeTeamId === teamId) {
          moraleChange = m.result === 'HOME_WIN' ? 5 : m.result === 'DRAW' ? 0 : -5;
        } else if (m.awayTeamId === teamId) {
          moraleChange = m.result === 'AWAY_WIN' ? 5 : m.result === 'DRAW' ? 0 : -5;
        }

        if (moraleChange !== 0) {
          players.forEach(p => {
            p.morale = Math.max(0, Math.min(100, (p.morale || 70) + moraleChange));
          });
        }
      });
    });
  }

  /**
   * Renderiza la pantalla del mercado de fichajes
   */
  renderTransferMarket() {
    const container = document.getElementById('transfer-content');
    const budgetEl = document.getElementById('transfer-budget');
    if (!container || !this.gameState) return;

    const budget = this.gameState.budget || 0;
    budgetEl.innerHTML = `<p style="font-size: 1.2rem; color: var(--success);">${i18n.t('transfer.budget')}: <strong>$${(budget / 1000000).toFixed(1)}M</strong></p>`;

    const marketPlayers = this.transferMarket.generateMarketPlayers(this.gameState.playerTeamId);

    if (marketPlayers.length === 0) {
      container.innerHTML = `<p style="color: var(--text-secondary);">${i18n.t('transfer.noPlayers')}</p>`;
      return;
    }

    let html = `<table class="players-table">
      <thead><tr>
        <th>${i18n.t('common.player')}</th><th>${i18n.t('common.position')}</th><th>${i18n.t('common.age')}</th><th>${i18n.t('common.overall')}</th><th>${i18n.t('common.potential')}</th><th>${i18n.t('common.team')}</th><th>${i18n.t('transfer.value')}</th><th></th>
      </tr></thead><tbody>`;

    marketPlayers.forEach((player, idx) => {
      const statusColor = player.overall >= 80 ? '#2ecc71' : player.overall >= 70 ? '#f39c12' : '#e74c3c';
      const teamLogo = this.logoManager.getLogoHTML(player.teamName, 'xs');
      html += `<tr>
        <td style="font-weight: bold;">${player.name}</td>
        <td>${this.getPositionEmoji(player.position)} ${player.position}</td>
        <td style="text-align: center;">${player.age}</td>
        <td style="text-align: center; color: ${statusColor}; font-weight: bold;">${player.overall}</td>
        <td style="text-align: center;">${player.potential}</td>
        <td><span class="team-name-with-logo compact">${teamLogo} ${player.teamName}</span></td>
        <td style="color: var(--success);">$${(player.value / 1000000).toFixed(1)}M</td>
        <td><button class="btn btn-small btn-success" onclick="uiController.handleBuyPlayer(${idx})">${i18n.t('transfer.buy') || 'Comprar'}</button></td>
      </tr>`;
    });

    html += '</tbody></table>';

    // Sell section
    const myPlayers = this.dataManager.getTeamPlayers(this.gameState.playerTeamId);
    html += `<h3 style="margin-top: 30px; color: var(--accent-primary);">${i18n.t('transfer.sellPlayers')}</h3>`;
    html += `<table class="players-table"><thead><tr><th>${i18n.t('common.player')}</th><th>${i18n.t('common.position')}</th><th>${i18n.t('common.overall')}</th><th>${i18n.t('common.saleValue')}</th><th></th></tr></thead><tbody>`;

    myPlayers.forEach(p => {
      const value = Math.round(this.transferMarket.calculatePlayerValue(p) * 0.8);
      html += `<tr>
        <td style="font-weight: bold;">${p.name}</td>
        <td>${this.getPositionEmoji(p.position)} ${p.position}</td>
        <td style="text-align: center;">${p.overall}</td>
        <td style="color: var(--warning);">$${(value / 1000000).toFixed(1)}M</td>
        <td><button class="btn btn-small btn-danger" onclick="uiController.handleSellPlayer(${p.id})">${i18n.t('transfer.sell')}</button></td>
      </tr>`;
    });

    html += '</tbody></table>';

    // Youth Academy
    html += `<h3 style="margin-top: 30px; color: var(--accent-primary);">${i18n.t('transfer.youth')}</h3>`;
    if (this.gameState.youthUsedThisSeason) {
      html += `<p style="color: var(--text-secondary);">${i18n.t('transfer.youthUsed')}</p>`;
    } else {
      html += `<button class="btn btn-success" onclick="uiController.handleGenerateYouth()">${i18n.t('transfer.generateYouth')}</button>`;
    }

    container.innerHTML = html;
    this._currentMarketPlayers = marketPlayers;
  }

  handleBuyPlayer(idx) {
    if (!this._currentMarketPlayers) return;
    const player = this._currentMarketPlayers[idx];
    const result = this.transferMarket.buyPlayer(this.gameState, player);
    this.showNotification(result.message, 3000);
    if (result.success) {
      this.saveSystem.saveGame(1, this.gameState);
      this.renderTransferMarket();
    }
  }

  handleSellPlayer(playerId) {
    const result = this.transferMarket.sellPlayer(this.gameState, playerId);
    this.showNotification(result.message, 3000);
    if (result.success) {
      this.saveSystem.saveGame(1, this.gameState);
      this.renderTransferMarket();
    }
  }

  handleGenerateYouth() {
    if (!this.gameState || this.gameState.youthUsedThisSeason) return;
    const youth = this.transferMarket.generateYouthPlayer(this.gameState.playerTeamId);
    const players = this.dataManager.getTeamPlayers(this.gameState.playerTeamId);
    players.push(youth);
    this.gameState.youthUsedThisSeason = true;
    this.saveSystem.saveGame(1, this.gameState);
    this.showNotification(`Canterano generado: ${youth.name} (${youth.position}, OVR ${youth.overall}, POT ${youth.potential})`, 4000);
    this.renderTransferMarket();
  }

  /**
   * Renderiza la pantalla de entrenamiento
   */
  renderTraining() {
    const container = document.getElementById('training-content');
    if (!container || !this.gameState) return;

    const data = this.training.getTrainingData(this.gameState.playerTeamId);

    let html = `<p style="color: var(--text-secondary); margin-bottom: 20px;">${i18n.t('training.description')}</p>`;

    html += `<table class="players-table">
      <thead><tr><th>${i18n.t('common.player')}</th><th>${i18n.t('common.position')}</th><th>${i18n.t('common.age')}</th><th>${i18n.t('common.overall')}</th><th>${i18n.t('common.potential')}</th><th>${i18n.t('training.progress')}</th><th>${i18n.t('training.morale')}</th></tr></thead><tbody>`;

    data.forEach(p => {
      const barColor = p.progressPct >= 90 ? '#2ecc71' : p.progressPct >= 70 ? '#f39c12' : '#3a86ff';
      const moraleColor = (p.morale || 70) >= 70 ? '#2ecc71' : (p.morale || 70) >= 40 ? '#f39c12' : '#e74c3c';
      const moraleText = (p.morale || 70) >= 70 ? i18n.t('training.moraleHigh') : (p.morale || 70) >= 40 ? i18n.t('training.moraleMedium') : i18n.t('training.moraleLow');

      html += `<tr>
        <td style="font-weight: bold;">${p.name}</td>
        <td>${this.getPositionEmoji(p.position)} ${p.position}</td>
        <td style="text-align: center;">${p.age}</td>
        <td style="text-align: center; font-weight: bold;">${p.overall}</td>
        <td style="text-align: center;">${p.potential}</td>
        <td>
          <div style="background: rgba(255,255,255,0.1); border-radius: 10px; height: 12px; overflow: hidden;">
            <div style="background: ${barColor}; height: 100%; width: ${p.progressPct}%; border-radius: 10px; transition: width 0.3s;"></div>
          </div>
          <span style="font-size: 0.75rem; color: var(--text-muted);">${p.progressPct}%</span>
        </td>
        <td style="text-align: center; color: ${moraleColor}; font-weight: bold;">${moraleText}</td>
      </tr>`;
    });

    html += '</tbody></table>';
    container.innerHTML = html;
  }

  /**
   * Renderiza la pantalla de finanzas
   */
  renderFinances() {
    const container = document.getElementById('finances-content');
    if (!container || !this.gameState) return;

    const data = this.financeManager.getFinanceData(this.gameState);

    let html = `
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 20px; margin-bottom: 30px;">
        <div class="glass-card" style="text-align: center; padding: 20px;">
          <label style="color: var(--text-muted); font-size: 0.8rem; text-transform: uppercase;">${i18n.t('finance.budget')}</label>
          <p style="font-size: 1.8rem; font-weight: bold; color: ${data.budget >= 0 ? 'var(--success)' : '#e74c3c'};">$${(data.budget / 1000000).toFixed(1)}M</p>
        </div>
        <div class="glass-card" style="text-align: center; padding: 20px;">
          <label style="color: var(--text-muted); font-size: 0.8rem; text-transform: uppercase;">${i18n.t('finance.weeklySalaries')}</label>
          <p style="font-size: 1.8rem; font-weight: bold; color: var(--warning);">$${(data.totalWeeklySalary / 1000).toFixed(0)}K</p>
        </div>
        <div class="glass-card" style="text-align: center; padding: 20px;">
          <label style="color: var(--text-muted); font-size: 0.8rem; text-transform: uppercase;">${i18n.t('finance.annualCost')}</label>
          <p style="font-size: 1.8rem; font-weight: bold; color: var(--text-secondary);">$${(data.annualSalaryCost / 1000000).toFixed(1)}M</p>
        </div>
      </div>

      <h3 style="margin-bottom: 15px; color: var(--accent-primary);">${i18n.t('finance.salaryByPlayer')}</h3>
      <table class="players-table">
        <thead><tr><th>${i18n.t('common.player')}</th><th>${i18n.t('common.position')}</th><th>${i18n.t('common.overall')}</th><th>${i18n.t('finance.weeklySalary')}</th></tr></thead>
        <tbody>`;

    data.players.forEach(p => {
      html += `<tr>
        <td style="font-weight: bold;">${p.name}</td>
        <td>${this.getPositionEmoji(p.position)} ${p.position}</td>
        <td style="text-align: center;">${p.overall}</td>
        <td style="text-align: center; color: var(--warning);">$${(p.weeklySalary / 1000).toFixed(0)}K</td>
      </tr>`;
    });

    html += '</tbody></table>';
    container.innerHTML = html;
  }
}

// Exportar para uso global
window.UIController = UIController;
