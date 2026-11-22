/**
 * DataManager.js v3 - Mejorado con validación exhaustiva
 * Carga y gestiona los datos del juego (ligas, equipos, jugadores)
 */

class DataManager {
  constructor() {
    this.leaguesData = null;
    this.playersData = null;
    this.validationErrors = [];
  }

  /**
   * Carga todos los datos necesarios
   */
  async loadAllData() {
    try {
      console.log('🔄 Cargando datos del juego (v3)...');

      // Cargar leagues.json como fuente principal (tiene equipos correctos de primera división)
      let leagues, players;
      let dataSource = 'demo';

      try {
        leagues = await this.loadJSON('src/data/leagues.json');
        if (this.validateLeaguesData(leagues)) {
          console.log('✅ Datos de ligas cargados correctamente');
          dataSource = 'main';
        } else {
          console.error('❌ Error crítico: leagues.json inválido');
          return false;
        }
      } catch (e) {
        console.error('❌ Error crítico: No se pudieron cargar ligas', e);
        return false;
      }
      
      // Cargar jugadores
      try {
        players = await this.loadJSON('src/data/players.json');
        if (!this.validatePlayersData(players)) {
          console.warn('⚠️ Datos de jugadores parcialmente inválidos');
          players = { players: {} };
        }
      } catch (e) {
        console.warn('ℹ️ Datos de jugadores no disponibles');
        players = { players: {} };
      }

      this.leaguesData = leagues;
      this.playersData = players;
      
      console.log(`✅ Datos cargados exitosamente (Origen: ${dataSource})`);
      console.log(`📊 Estadísticas: ${this.getLeagues().length} ligas, ${this.getAllTeams().length} equipos`);
      
      return true;
    } catch (error) {
      console.error('❌ Error crítico al cargar datos:', error);
      this.validationErrors.push(error.message);
      return false;
    }
  }

  /**
   * Valida estructura de datos de ligas (nueva estructura por continentes)
   */
  validateLeaguesData(data) {
    if (!data || !data.continents || !Array.isArray(data.continents)) {
      this.validationErrors.push('Estructura de continentes inválida');
      return false;
    }

    for (let continent of data.continents) {
      if (!continent.id || !continent.countries || !Array.isArray(continent.countries)) {
        this.validationErrors.push(`Continente inválido: ${continent.id}`);
        return false;
      }

      for (let country of continent.countries) {
        if (!country.code || !country.leagues || !Array.isArray(country.leagues)) {
          this.validationErrors.push(`País inválido en continente: ${continent.id}`);
          return false;
        }

        for (let league of country.leagues) {
          if (!league.id || !league.name || !Array.isArray(league.teams) || league.teams.length === 0) {
            this.validationErrors.push(`Liga inválida: ${league.name || 'desconocida'}`);
            return false;
          }

          for (let team of league.teams) {
            if (!team.id || !team.name) {
              this.validationErrors.push(`Equipo inválido en ${league.name}`);
              return false;
            }
          }
        }
      }
    }

    return true;
  }

  /**
   * Valida estructura de datos de jugadores
   */
  validatePlayersData(data) {
    if (!data || !data.players || typeof data.players !== 'object') {
      return false;
    }
    return true;
  }

  /**
   * Carga un archivo JSON
   */
  async loadJSON(url) {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      return await response.json();
    } catch (error) {
      throw new Error(`No se puede cargar ${url}: ${error.message}`);
    }
  }

  /**
   * Obtiene todas las ligas (navega estructura de continentes)
   */
  getLeagues() {
    const leagues = [];
    if (!this.leaguesData?.continents) return leagues;
    
    this.leaguesData.continents.forEach(continent => {
      if (continent.countries && Array.isArray(continent.countries)) {
        continent.countries.forEach(country => {
          if (country.leagues && Array.isArray(country.leagues)) {
            leagues.push(...country.leagues);
          }
        });
      }
    });
    return leagues;
  }

  /**
   * Obtiene las ligas habilitadas
   */
  getEnabledLeagues() {
    return this.getLeagues().filter(league => league.enabled !== false);
  }

  /**
   * Obtiene una liga por ID
   */
  getLeagueById(leagueId) {
    return this.getLeagues().find(league => league.id === leagueId);
  }

  /**
   * Obtiene stadium de un equipo
   */
  getTeamStadium(teamId) {
    const team = this.getTeamById(teamId);
    if (team && team.stadium) {
      return team.stadium;
    }
    return { name: 'Estadio', capacity: 50000 };
  }

  /**
   * Obtiene todos los equipos de las ligas habilitadas
   */
  getAllTeams() {
    const teams = [];
    this.getEnabledLeagues().forEach(league => {
      if (league.teams && Array.isArray(league.teams)) {
        league.teams.forEach(team => {
          teams.push({
            ...team,
            leagueId: league.id,
            league: league.name,
            country: league.country
          });
        });
      }
    });
    return teams;
  }

  /**
   * Obtiene un equipo por ID
   */
  getTeamById(teamId) {
    const allTeams = this.getAllTeams();
    return allTeams.find(team => team.id === teamId);
  }

  /**
   * Obtiene los jugadores de un equipo
   */
  getTeamPlayers(teamId) {
    const players = this.playersData?.players[teamId];
    
    // Si existen datos, retornarlos
    if (players && Array.isArray(players) && players.length > 0) {
      return players;
    }
    
    // Si no existen, generar equipo sobre la marcha usando TeamGenerator
    if (typeof TeamGenerator !== 'undefined') {
      const team = this.getAllTeams().find(t => t.id === teamId);
      if (team) {
        console.log(`🎲 Generando squad para ${team.name}...`);
        const generatedSquad = TeamGenerator.generateTeamSquad(teamId, team.name, team.league);
        // Cachear para futuras consultas
        if (!this.playersData.players[teamId]) {
          this.playersData.players[teamId] = generatedSquad;
        }
        return generatedSquad;
      }
    }
    
    return [];
  }

  /**
   * Calcula la media del equipo (overall promedio)
   */
  calculateTeamAverage(teamId) {
    const players = this.getTeamPlayers(teamId);
    if (players.length === 0) return 0;
    
    const sum = players.reduce((acc, player) => acc + (player.overall || 70), 0);
    return Math.round(sum / players.length);
  }

  /**
   * Habilita/deshabilita una liga
   */
  toggleLeague(leagueId, enabled) {
    const league = this.getLeagueById(leagueId);
    if (league) {
      league.enabled = enabled;
      return true;
    }
    return false;
  }

  /**
   * Obtiene las competencias
   */
  getCompetitions() {
    return this.leaguesData?.competitions || [];
  }

  /**
   * Obtiene las competencias habilitadas
   */
  getEnabledCompetitions() {
    return this.getCompetitions().filter(comp => comp.enabled !== false);
  }

  /**
   * Busca un equipo por nombre
   */
  searchTeam(query) {
    const allTeams = this.getAllTeams();
    const normalized = query.toLowerCase().trim();
    return allTeams.filter(team => 
      team.name.toLowerCase().includes(normalized)
    );
  }

  /**
   * Obtiene los errores de validación
   */
  getValidationErrors() {
    return this.validationErrors;
  }

  /**
   * Limpia los errores de validación
   */
  clearValidationErrors() {
    this.validationErrors = [];
  }

  /**
   * Obtiene estadísticas de los datos cargados
   */
  getDataStats() {
    return {
      totalLeagues: this.getLeagues().length,
      totalTeams: this.getAllTeams().length,
      totalPlayers: Object.keys(this.playersData?.players || {}).length,
      enabledLeagues: this.getEnabledLeagues().length,
      dataSource: this.leaguesData?.meta?.source || 'unknown',
      lastUpdate: this.leaguesData?.meta?.lastUpdate || 'unknown'
    };
  }
}

// Hacerlo disponible globalmente
window.DataManager = DataManager;
