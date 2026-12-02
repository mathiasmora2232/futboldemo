/**
 * LeagueManager.js
 * Gestiona ligas, tablas de posiciones y calendarios
 */

class LeagueManager {
  constructor(dataManager, matchEngine) {
    this.dataManager = dataManager;
    this.matchEngine = matchEngine;
    this.schedules = {};
  }

  /**
   * Crea la tabla de posiciones para una liga
   */
  createLeagueTable(leagueId) {
    const league = this.dataManager.getLeagueById(leagueId);

    if (!league) {
      console.error(`Liga no encontrada: ${leagueId}`);
      return [];
    }

    return league.teams.map(team => ({
      teamId: team.id,
      teamName: team.name,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      goalDifference: 0,
      points: 0
    }));
  }

  /**
   * Actualiza la tabla con el resultado de un partido
   */
  updateTableWithMatch(table, match) {
    const homeTeam = table.find(t => t.teamId === match.homeTeamId);
    const awayTeam = table.find(t => t.teamId === match.awayTeamId);

    if (!homeTeam || !awayTeam) return;

    homeTeam.played++;
    awayTeam.played++;

    homeTeam.goalsFor += match.homeGoals;
    homeTeam.goalsAgainst += match.awayGoals;
    awayTeam.goalsFor += match.awayGoals;
    awayTeam.goalsAgainst += match.homeGoals;

    const points = this.matchEngine.getPoints(match.result);

    if (match.result === 'HOME_WIN') {
      homeTeam.won++;
      awayTeam.lost++;
    } else if (match.result === 'AWAY_WIN') {
      homeTeam.lost++;
      awayTeam.won++;
    } else {
      homeTeam.drawn++;
      awayTeam.drawn++;
    }

    homeTeam.points += points.home;
    awayTeam.points += points.away;

    homeTeam.goalDifference = homeTeam.goalsFor - homeTeam.goalsAgainst;
    awayTeam.goalDifference = awayTeam.goalsFor - awayTeam.goalsAgainst;
  }

  /**
   * Ordena la tabla según criterios de liga
   */
  sortTable(table) {
    return [...table].sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.goalDifference !== a.goalDifference) return b.goalDifference - a.goalDifference;
      return b.goalsFor - a.goalsFor;
    });
  }

  /**
   * Obtiene la tabla ordenada
   */
  getLeagueTable(leagueId, matches = []) {
    const table = this.createLeagueTable(leagueId);
    matches.forEach(match => {
      this.updateTableWithMatch(table, match);
    });
    return this.sortTable(table);
  }

  /**
   * Genera el schedule completo para una liga usando round-robin.
   * Generates a proper round-robin where each team plays every other team home and away.
   * Divides into gameweeks so each team plays exactly once per gameweek.
   */
  generateFullSchedule(leagueId) {
    const league = this.dataManager.getLeagueById(leagueId);
    if (!league) return [];

    const teams = [...league.teams];
    const n = teams.length;

    // For round-robin with n teams (n even), we need (n-1) rounds per half
    // If odd, add a bye
    const hasBye = n % 2 !== 0;
    if (hasBye) {
      teams.push({ id: 'BYE', name: 'BYE' });
    }
    const totalTeams = teams.length;
    const roundsPerHalf = totalTeams - 1;
    const matchesPerRound = totalTeams / 2;

    const gameweeks = [];

    // First half (ida)
    const teamIndices = teams.map((_, i) => i);
    for (let round = 0; round < roundsPerHalf; round++) {
      const roundMatches = [];

      for (let match = 0; match < matchesPerRound; match++) {
        const home = teamIndices[match];
        const away = teamIndices[totalTeams - 1 - match];

        if (teams[home].id === 'BYE' || teams[away].id === 'BYE') continue;

        roundMatches.push({
          homeTeamId: teams[home].id,
          awayTeamId: teams[away].id
        });
      }
      gameweeks.push(roundMatches);

      // Rotate: keep first element fixed, rotate the rest
      const last = teamIndices.pop();
      teamIndices.splice(1, 0, last);
    }

    // Second half (vuelta) - reverse home/away
    for (let i = 0; i < roundsPerHalf; i++) {
      const returnMatches = gameweeks[i].map(m => ({
        homeTeamId: m.awayTeamId,
        awayTeamId: m.homeTeamId
      }));
      gameweeks.push(returnMatches);
    }

    return gameweeks;
  }

  /**
   * Gets or creates the schedule for a league, caching it
   */
  getSchedule(leagueId) {
    if (!this.schedules[leagueId]) {
      this.schedules[leagueId] = this.generateFullSchedule(leagueId);
    }
    return this.schedules[leagueId];
  }

  /**
   * Returns total number of gameweeks for a league
   */
  getTotalGameweeks(leagueId) {
    return this.getSchedule(leagueId).length;
  }

  /**
   * Simula una jornada de una liga específica
   */
  simulateLeagueGameweek(leagueId, currentGameweek) {
    const schedule = this.getSchedule(leagueId);

    if (schedule.length === 0) return [];

    // Gameweek is 1-indexed, array is 0-indexed
    const gwIndex = currentGameweek - 1;

    if (gwIndex >= schedule.length) {
      console.log(`Liga ${leagueId}: temporada terminada (${schedule.length} jornadas)`);
      return [];
    }

    const gameweekMatches = schedule[gwIndex];
    return this.matchEngine.simulateGameweek(gameweekMatches);
  }
}

// Exportar para uso global
window.LeagueManager = LeagueManager;
