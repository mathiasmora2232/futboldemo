/**
 * MatchEngine.js
 * Simula partidos con resultados realistas basados en calidad de equipos
 */

class MatchEngine {
  constructor(dataManager) {
    this.dataManager = dataManager;
  }

  /**
   * Simula un partido entre dos equipos
   */
  simulateMatch(homeTeamId, awayTeamId) {
    const homeTeam = this.dataManager.getTeamById(homeTeamId);
    const awayTeam = this.dataManager.getTeamById(awayTeamId);

    if (!homeTeam || !awayTeam) {
      console.error('Equipos no encontrados:', homeTeamId, awayTeamId);
      return null;
    }

    const homeQuality = this.dataManager.calculateTeamAverage(homeTeamId);
    const awayQuality = this.dataManager.calculateTeamAverage(awayTeamId);

    // Ventaja local: +5 puntos de calidad efectiva
    const homeEffective = homeQuality + 5;
    const awayEffective = awayQuality;

    // Generar goles con distribución realista tipo Poisson
    const homeGoals = this.generateGoals(homeEffective, awayEffective);
    const awayGoals = this.generateGoals(awayEffective, homeEffective);

    return {
      homeTeam: homeTeam.name,
      homeTeamId,
      awayTeam: awayTeam.name,
      awayTeamId,
      homeGoals,
      awayGoals,
      date: new Date().toISOString(),
      result: this.determineResult(homeGoals, awayGoals),
      homeTeamAverage: homeQuality,
      awayTeamAverage: awayQuality
    };
  }

  /**
   * Genera goles usando distribución Poisson simulada
   * attackQuality: calidad atacante (50-99)
   * defenseQuality: calidad del rival/defensa (50-99)
   */
  generateGoals(attackQuality, defenseQuality) {
    // Lambda (media esperada de goles) basada en diferencia de calidad
    // Un equipo promedio (75) contra otro promedio marca ~1.3 goles
    const qualityDiff = (attackQuality - defenseQuality) / 100;
    const lambda = Math.max(0.3, 1.3 + qualityDiff * 2.5);

    // Poisson simulado: generar número de goles
    let goals = 0;
    let p = Math.exp(-lambda);
    let cumulative = p;
    const rand = Math.random();

    while (cumulative < rand && goals < 8) {
      goals++;
      p *= lambda / goals;
      cumulative += p;
    }

    return goals;
  }

  /**
   * Determina el resultado del partido
   */
  determineResult(homeGoals, awayGoals) {
    if (homeGoals > awayGoals) return 'HOME_WIN';
    if (awayGoals > homeGoals) return 'AWAY_WIN';
    return 'DRAW';
  }

  /**
   * Calcula puntos según resultado
   */
  getPoints(result) {
    switch (result) {
      case 'HOME_WIN': return { home: 3, away: 0 };
      case 'AWAY_WIN': return { home: 0, away: 3 };
      case 'DRAW': return { home: 1, away: 1 };
      default: return { home: 0, away: 0 };
    }
  }

  /**
   * Simula múltiples partidos (jornada)
   */
  simulateGameweek(matchups) {
    return matchups.map(matchup =>
      this.simulateMatch(matchup.homeTeamId, matchup.awayTeamId)
    ).filter(Boolean);
  }
}

window.MatchEngine = MatchEngine;
