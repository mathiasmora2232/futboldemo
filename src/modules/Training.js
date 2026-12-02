/**
 * Training.js - Sistema de Entrenamiento
 * Los jugadores pueden mejorar stats basados en la diferencia overall-potential
 */

class Training {
  constructor(dataManager) {
    this.dataManager = dataManager;
  }

  /**
   * Ejecuta una sesión de entrenamiento para todo el equipo
   * Se llama automáticamente al simular cada jornada
   */
  trainTeam(teamId) {
    const players = this.dataManager.getTeamPlayers(teamId);
    const results = [];

    players.forEach(player => {
      const gap = player.potential - player.overall;
      if (gap <= 0) return;

      // Higher gap = higher chance of improvement
      // Young players improve faster
      const ageFactor = player.age < 23 ? 0.15 : player.age < 27 ? 0.10 : 0.05;
      const gapFactor = gap / 100;
      const chance = ageFactor + gapFactor;

      if (Math.random() < chance) {
        const improvement = 1;
        player.overall = Math.min(player.potential, player.overall + improvement);
        results.push({
          name: player.name,
          position: player.position,
          newOverall: player.overall,
          improved: true
        });
      }

      // Aging: players over 32 may decline
      if (player.age >= 32 && Math.random() < 0.08) {
        player.overall = Math.max(60, player.overall - 1);
        results.push({
          name: player.name,
          position: player.position,
          newOverall: player.overall,
          declined: true
        });
      }
    });

    return results;
  }

  /**
   * Envejece a todos los jugadores al fin de temporada
   */
  agePlayersEndOfSeason(teamId) {
    const players = this.dataManager.getTeamPlayers(teamId);
    players.forEach(player => {
      player.age += 1;
    });
  }

  /**
   * Genera datos de entrenamiento para la UI
   */
  getTrainingData(teamId) {
    const players = this.dataManager.getTeamPlayers(teamId);
    return players.map(player => ({
      ...player,
      gap: player.potential - player.overall,
      progressPct: player.potential > 0 ? Math.round((player.overall / player.potential) * 100) : 100,
      canImprove: player.overall < player.potential
    }));
  }
}

window.Training = Training;
