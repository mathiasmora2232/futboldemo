/**
 * StatsManager.js - Sistema de Estadísticas Completo
 * Registra goles, asistencias, clean sheets, tarjetas, MOTM por partido
 * Genera tablas de goleadores, asistentes, y estadísticas de equipo
 */

class StatsManager {
  constructor(dataManager) {
    this.dataManager = dataManager;
    // Acumuladores por jugador: { playerId: { goals, assists, cleanSheets, yellowCards, redCards, motm, matchesPlayed } }
    this.playerStats = {};
    // Historial de stats por jornada para forma del equipo
    this.teamForm = {}; // { teamId: ['W','D','L',...] }
  }

  /**
   * Genera estadísticas detalladas para un partido simulado
   * Recibe el resultado del match y asigna goles/asistencias a jugadores
   */
  processMatchStats(matchResult) {
    if (!matchResult) return null;

    const homePlayers = this.dataManager.getTeamPlayers(matchResult.homeTeamId);
    const awayPlayers = this.dataManager.getTeamPlayers(matchResult.awayTeamId);

    const stats = {
      homeTeamId: matchResult.homeTeamId,
      awayTeamId: matchResult.awayTeamId,
      homeGoals: matchResult.homeGoals,
      awayGoals: matchResult.awayGoals,
      homeScorers: [],
      awayScorers: [],
      homeAssists: [],
      awayAssists: [],
      homeYellows: [],
      awayYellows: [],
      homeReds: [],
      awayReds: [],
      homeMOTM: null,
      awayMOTM: null
    };

    // Assign goal scorers for home team
    stats.homeScorers = this._assignGoalScorers(homePlayers, matchResult.homeGoals);
    stats.awayScorers = this._assignGoalScorers(awayPlayers, matchResult.awayGoals);

    // Assign assists (one per goal, different player than scorer)
    stats.homeAssists = this._assignAssists(homePlayers, stats.homeScorers);
    stats.awayAssists = this._assignAssists(awayPlayers, stats.awayScorers);

    // Yellow cards (random, 0-4 per team)
    stats.homeYellows = this._assignCards(homePlayers, Math.floor(Math.random() * 4));
    stats.awayYellows = this._assignCards(awayPlayers, Math.floor(Math.random() * 4));

    // Red cards (rare, ~5% chance per team)
    if (Math.random() < 0.05) {
      stats.homeReds = this._assignCards(homePlayers, 1);
    }
    if (Math.random() < 0.05) {
      stats.awayReds = this._assignCards(awayPlayers, 1);
    }

    // Clean sheets
    if (matchResult.awayGoals === 0) {
      const homeGK = homePlayers.find(p => p.position === 'GK');
      if (homeGK) this._addPlayerStat(homeGK.id, 'cleanSheets', 1);
    }
    if (matchResult.homeGoals === 0) {
      const awayGK = awayPlayers.find(p => p.position === 'GK');
      if (awayGK) this._addPlayerStat(awayGK.id, 'cleanSheets', 1);
    }

    // Update accumulated stats
    this._updateAccumulatedStats(stats);

    // MOTM: player with most goal contributions in winning team
    stats.homeMOTM = this._pickMOTM(homePlayers, stats.homeScorers, stats.homeAssists);
    stats.awayMOTM = this._pickMOTM(awayPlayers, stats.awayScorers, stats.awayAssists);

    if (stats.homeMOTM) this._addPlayerStat(stats.homeMOTM.id, 'motm', 1);
    if (stats.awayMOTM) this._addPlayerStat(stats.awayMOTM.id, 'motm', 1);

    // Track all players as having played
    homePlayers.slice(0, 11).forEach(p => this._addPlayerStat(p.id, 'matchesPlayed', 1));
    awayPlayers.slice(0, 11).forEach(p => this._addPlayerStat(p.id, 'matchesPlayed', 1));

    // Update team form
    this._updateTeamForm(matchResult);

    return stats;
  }

  /**
   * Process stats for an entire gameweek of results
   */
  processGameweekStats(results) {
    const allStats = [];
    results.forEach(({ matches }) => {
      matches.forEach(match => {
        const stats = this.processMatchStats(match);
        if (stats) allStats.push(stats);
      });
    });
    return allStats;
  }

  /**
   * Assigns goal scorers weighted by position and overall
   */
  _assignGoalScorers(players, goalCount) {
    if (goalCount === 0 || players.length === 0) return [];

    const scorers = [];
    const attackers = players.filter(p => ['ST', 'RW', 'LW', 'CM'].includes(p.position));
    const pool = attackers.length > 0 ? attackers : players.filter(p => p.position !== 'GK');
    if (pool.length === 0) return [];

    // Weight by overall and position
    const weights = pool.map(p => {
      let w = p.overall || 70;
      if (p.position === 'ST') w *= 2.5;
      else if (p.position === 'RW' || p.position === 'LW') w *= 1.8;
      else if (p.position === 'CM') w *= 1.0;
      else w *= 0.3;
      return w;
    });
    const totalWeight = weights.reduce((a, b) => a + b, 0);

    for (let i = 0; i < goalCount; i++) {
      let rand = Math.random() * totalWeight;
      for (let j = 0; j < pool.length; j++) {
        rand -= weights[j];
        if (rand <= 0) {
          scorers.push({ id: pool[j].id, name: pool[j].name, position: pool[j].position });
          this._addPlayerStat(pool[j].id, 'goals', 1);
          break;
        }
      }
    }

    return scorers;
  }

  /**
   * Assigns assists - one per goal, different from scorer
   */
  _assignAssists(players, scorers) {
    if (scorers.length === 0 || players.length < 2) return [];

    const assists = [];
    const pool = players.filter(p => p.position !== 'GK');
    if (pool.length < 2) return [];

    scorers.forEach(scorer => {
      // 80% chance of an assist being recorded
      if (Math.random() < 0.8) {
        const candidates = pool.filter(p => p.id !== scorer.id);
        if (candidates.length === 0) return;

        // Weight by position (midfielders assist more)
        const weights = candidates.map(p => {
          let w = p.overall || 70;
          if (p.position === 'CM') w *= 2.0;
          else if (p.position === 'RW' || p.position === 'LW') w *= 1.5;
          else if (p.position === 'ST') w *= 1.2;
          else w *= 0.5;
          return w;
        });
        const totalW = weights.reduce((a, b) => a + b, 0);

        let rand = Math.random() * totalW;
        for (let j = 0; j < candidates.length; j++) {
          rand -= weights[j];
          if (rand <= 0) {
            assists.push({ id: candidates[j].id, name: candidates[j].name, position: candidates[j].position });
            this._addPlayerStat(candidates[j].id, 'assists', 1);
            break;
          }
        }
      }
    });

    return assists;
  }

  /**
   * Assigns yellow/red cards randomly
   */
  _assignCards(players, count) {
    if (count === 0 || players.length === 0) return [];
    const outfield = players.filter(p => p.position !== 'GK');
    const pool = outfield.length > 0 ? outfield : players;

    const cards = [];
    const used = new Set();

    for (let i = 0; i < count && used.size < pool.length; i++) {
      let idx;
      do {
        idx = Math.floor(Math.random() * pool.length);
      } while (used.has(idx));
      used.add(idx);
      cards.push({ id: pool[idx].id, name: pool[idx].name, position: pool[idx].position });
    }

    return cards;
  }

  /**
   * Pick Man of the Match
   */
  _pickMOTM(players, scorers, assists) {
    if (players.length === 0) return null;

    // Score contributions
    const contributions = {};
    scorers.forEach(s => {
      contributions[s.id] = (contributions[s.id] || 0) + 2;
    });
    assists.forEach(a => {
      contributions[a.id] = (contributions[a.id] || 0) + 1;
    });

    // If no contributions, pick highest OVR
    if (Object.keys(contributions).length === 0) {
      const best = [...players].sort((a, b) => (b.overall || 70) - (a.overall || 70))[0];
      return best ? { id: best.id, name: best.name } : null;
    }

    // Pick player with most contributions
    const bestId = Object.entries(contributions).sort((a, b) => b[1] - a[1])[0][0];
    const bestPlayer = players.find(p => String(p.id) === String(bestId));
    return bestPlayer ? { id: bestPlayer.id, name: bestPlayer.name } : null;
  }

  /**
   * Updates accumulated stats for the entire gameweek
   */
  _updateAccumulatedStats(matchStats) {
    // Yellow cards
    matchStats.homeYellows.forEach(p => this._addPlayerStat(p.id, 'yellowCards', 1));
    matchStats.awayYellows.forEach(p => this._addPlayerStat(p.id, 'yellowCards', 1));
    matchStats.homeReds.forEach(p => this._addPlayerStat(p.id, 'redCards', 1));
    matchStats.awayReds.forEach(p => this._addPlayerStat(p.id, 'redCards', 1));
  }

  /**
   * Adds to a player's stat accumulator
   */
  _addPlayerStat(playerId, stat, value) {
    if (!this.playerStats[playerId]) {
      this.playerStats[playerId] = {
        goals: 0, assists: 0, cleanSheets: 0,
        yellowCards: 0, redCards: 0, motm: 0, matchesPlayed: 0
      };
    }
    this.playerStats[playerId][stat] += value;
  }

  /**
   * Updates team form tracker (last 5 results)
   */
  _updateTeamForm(match) {
    if (!this.teamForm[match.homeTeamId]) this.teamForm[match.homeTeamId] = [];
    if (!this.teamForm[match.awayTeamId]) this.teamForm[match.awayTeamId] = [];

    if (match.result === 'HOME_WIN') {
      this.teamForm[match.homeTeamId].push('W');
      this.teamForm[match.awayTeamId].push('L');
    } else if (match.result === 'AWAY_WIN') {
      this.teamForm[match.homeTeamId].push('L');
      this.teamForm[match.awayTeamId].push('W');
    } else {
      this.teamForm[match.homeTeamId].push('D');
      this.teamForm[match.awayTeamId].push('D');
    }

    // Keep only last 5
    if (this.teamForm[match.homeTeamId].length > 5) this.teamForm[match.homeTeamId].shift();
    if (this.teamForm[match.awayTeamId].length > 5) this.teamForm[match.awayTeamId].shift();
  }

  /**
   * Gets top scorers across all teams
   */
  getTopScorers(limit = 20) {
    return this._getTopByField('goals', limit);
  }

  /**
   * Gets top assist providers
   */
  getTopAssists(limit = 20) {
    return this._getTopByField('assists', limit);
  }

  /**
   * Gets top clean sheet keepers
   */
  getTopKeepers(limit = 10) {
    const keepers = [];
    for (const [playerId, stats] of Object.entries(this.playerStats)) {
      if (stats.cleanSheets > 0) {
        const playerInfo = this._findPlayerInfo(playerId);
        if (playerInfo && playerInfo.position === 'GK') {
          keepers.push({ ...playerInfo, ...stats });
        }
      }
    }
    return keepers.sort((a, b) => b.cleanSheets - a.cleanSheets).slice(0, limit);
  }

  /**
   * Gets team form (last 5 matches as W/D/L array)
   */
  getTeamForm(teamId) {
    return this.teamForm[teamId] || [];
  }

  /**
   * Gets all stats for a specific player
   */
  getPlayerStats(playerId) {
    return this.playerStats[playerId] || {
      goals: 0, assists: 0, cleanSheets: 0,
      yellowCards: 0, redCards: 0, motm: 0, matchesPlayed: 0
    };
  }

  /**
   * Generic top-N by a stat field
   */
  _getTopByField(field, limit) {
    const list = [];
    for (const [playerId, stats] of Object.entries(this.playerStats)) {
      if (stats[field] > 0) {
        const playerInfo = this._findPlayerInfo(playerId);
        if (playerInfo) {
          list.push({ ...playerInfo, ...stats });
        }
      }
    }
    return list.sort((a, b) => b[field] - a[field]).slice(0, limit);
  }

  /**
   * Finds player info (name, position, teamId, teamName) by ID
   */
  _findPlayerInfo(playerId) {
    const allTeams = this.dataManager.getAllTeams();
    for (const team of allTeams) {
      const players = this.dataManager.getTeamPlayers(team.id);
      const player = players.find(p => String(p.id) === String(playerId));
      if (player) {
        return {
          id: player.id,
          name: player.name,
          position: player.position,
          age: player.age,
          overall: player.overall,
          teamId: team.id,
          teamName: team.name
        };
      }
    }
    return null;
  }

  /**
   * Resets all stats (new season)
   */
  resetStats() {
    this.playerStats = {};
    this.teamForm = {};
  }
}

window.StatsManager = StatsManager;
