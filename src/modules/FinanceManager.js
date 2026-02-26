/**
 * FinanceManager.js - Presupuesto y Salarios
 * Gestiona el presupuesto del equipo, salarios y renovaciones
 */

class FinanceManager {
  constructor(dataManager) {
    this.dataManager = dataManager;
  }

  /**
   * Calcula el presupuesto inicial basado en la liga y equipo
   */
  calculateInitialBudget(teamId, leagueId) {
    const leagueBudgets = {
      'PL': 80000000,
      'LL': 60000000,
      'SA': 55000000,
      'L1': 50000000,
      'BL': 65000000,
      'LMX': 25000000,
      'LP': 10000000,
      'SB': 5000000,
      'CH': 30000000
    };

    const baseBudget = leagueBudgets[leagueId] || 20000000;
    const teamAvg = this.dataManager.calculateTeamAverage(teamId);
    const teamFactor = teamAvg / 80;

    return Math.round(baseBudget * teamFactor);
  }

  /**
   * Calcula el salario semanal de un jugador basado en su overall
   */
  calculateWeeklySalary(player) {
    if (player.overall >= 85) return Math.round(player.overall * 2500);
    if (player.overall >= 75) return Math.round(player.overall * 1500);
    return Math.round(player.overall * 800);
  }

  /**
   * Calcula el gasto total semanal en salarios
   */
  calculateTotalWeeklySalary(teamId) {
    const players = this.dataManager.getTeamPlayers(teamId);
    return players.reduce((total, player) => total + this.calculateWeeklySalary(player), 0);
  }

  /**
   * Procesa los salarios semanales (se llama al simular jornada)
   */
  processWeeklySalaries(gameState) {
    const weeklyCost = this.calculateTotalWeeklySalary(gameState.playerTeamId);
    gameState.budget = (gameState.budget || 0) - weeklyCost;

    // Match day revenue
    const matchRevenue = 500000 + Math.floor(Math.random() * 300000);
    gameState.budget += matchRevenue;

    return { weeklyCost, matchRevenue, newBudget: gameState.budget };
  }

  /**
   * Obtiene datos financieros para la UI
   */
  getFinanceData(gameState) {
    const players = this.dataManager.getTeamPlayers(gameState.playerTeamId);
    const salaryData = players.map(p => ({
      name: p.name,
      position: p.position,
      overall: p.overall,
      weeklySalary: this.calculateWeeklySalary(p)
    })).sort((a, b) => b.weeklySalary - a.weeklySalary);

    const totalWeekly = salaryData.reduce((sum, p) => sum + p.weeklySalary, 0);

    return {
      budget: gameState.budget || 0,
      totalWeeklySalary: totalWeekly,
      annualSalaryCost: totalWeekly * 52,
      players: salaryData
    };
  }
}

window.FinanceManager = FinanceManager;
