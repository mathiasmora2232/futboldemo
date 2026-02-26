/**
 * TransferMarket.js - Sistema de Fichajes
 * Permite comprar y vender jugadores entre equipos
 */

class TransferMarket {
  constructor(dataManager) {
    this.dataManager = dataManager;
  }

  /**
   * Calcula el valor de mercado de un jugador basado en overall, potential y edad
   */
  calculatePlayerValue(player) {
    const baseValue = player.overall * 100000;
    const potentialBonus = (player.potential - player.overall) * 50000;
    const ageFactor = player.age < 25 ? 1.3 : player.age < 30 ? 1.0 : 0.6;
    return Math.round(baseValue * ageFactor + potentialBonus);
  }

  /**
   * Genera una lista de jugadores disponibles en el mercado
   */
  generateMarketPlayers(playerTeamId, count = 15) {
    const allTeams = this.dataManager.getAllTeams();
    const available = [];

    allTeams.forEach(team => {
      if (team.id === playerTeamId) return;
      const players = this.dataManager.getTeamPlayers(team.id);
      // 20% chance each player is listed
      players.forEach(player => {
        if (Math.random() < 0.2) {
          available.push({
            ...player,
            teamId: team.id,
            teamName: team.name,
            value: this.calculatePlayerValue(player)
          });
        }
      });
    });

    // Sort by overall descending, take top N
    return available.sort((a, b) => b.overall - a.overall).slice(0, count);
  }

  /**
   * Intenta comprar un jugador
   */
  buyPlayer(gameState, player) {
    if (!gameState.budget || gameState.budget < player.value) {
      return { success: false, message: 'Presupuesto insuficiente' };
    }

    // Remove from source team
    const sourcePlayers = this.dataManager.playersData.players[player.teamId];
    if (sourcePlayers) {
      const idx = sourcePlayers.findIndex(p => p.id === player.id);
      if (idx !== -1) sourcePlayers.splice(idx, 1);
    }

    // Add to player's team
    const teamPlayers = this.dataManager.getTeamPlayers(gameState.playerTeamId);
    teamPlayers.push({
      id: player.id,
      name: player.name,
      position: player.position,
      age: player.age,
      overall: player.overall,
      potential: player.potential,
      morale: 75
    });

    gameState.budget -= player.value;
    return { success: true, message: `${player.name} fichado por $${(player.value / 1000000).toFixed(1)}M` };
  }

  /**
   * Vende un jugador del equipo del jugador
   */
  sellPlayer(gameState, playerId) {
    const teamPlayers = this.dataManager.getTeamPlayers(gameState.playerTeamId);
    const idx = teamPlayers.findIndex(p => p.id === playerId);

    if (idx === -1) return { success: false, message: 'Jugador no encontrado' };
    if (teamPlayers.length <= 11) return { success: false, message: 'No puedes tener menos de 11 jugadores' };

    const player = teamPlayers[idx];
    const saleValue = Math.round(this.calculatePlayerValue(player) * 0.8);

    teamPlayers.splice(idx, 1);
    gameState.budget = (gameState.budget || 0) + saleValue;

    return { success: true, message: `${player.name} vendido por $${(saleValue / 1000000).toFixed(1)}M` };
  }

  /**
   * Genera un canterano aleatorio
   */
  generateYouthPlayer(teamId) {
    const positions = ['GK', 'CB', 'RB', 'LB', 'CM', 'RW', 'LW', 'ST'];
    const pos = positions[Math.floor(Math.random() * positions.length)];
    const name = TeamGenerator.generatePlayerName(pos);
    const overall = 55 + Math.floor(Math.random() * 15);
    const potential = overall + 10 + Math.floor(Math.random() * 20);

    return {
      id: Date.now(),
      name,
      position: pos,
      age: 16 + Math.floor(Math.random() * 3),
      overall: Math.min(99, overall),
      potential: Math.min(99, potential),
      morale: 80,
      isYouth: true
    };
  }
}

window.TransferMarket = TransferMarket;
