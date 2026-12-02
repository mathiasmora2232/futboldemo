/**
 * FinanceManager.js - Sistema de Finanzas Completo
 * Presupuesto, salarios, sponsors, derechos TV, premios, estadio, indicador financiero
 */

class FinanceManager {
  constructor(dataManager) {
    this.dataManager = dataManager;
    this.transactionHistory = []; // { type, description, amount, gameweek }
    this.sponsors = [];
  }

  /**
   * Calculates initial budget based on league and team quality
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
   * Calculates weekly salary for a player
   */
  calculateWeeklySalary(player) {
    if (player.overall >= 85) return Math.round(player.overall * 2500);
    if (player.overall >= 75) return Math.round(player.overall * 1500);
    return Math.round(player.overall * 800);
  }

  /**
   * Calculates total weekly salary for a team
   */
  calculateTotalWeeklySalary(teamId) {
    const players = this.dataManager.getTeamPlayers(teamId);
    return players.reduce((total, player) => total + this.calculateWeeklySalary(player), 0);
  }

  /**
   * Calculates match day revenue based on stadium, results, and attendance
   */
  calculateMatchDayRevenue(teamId, recentForm) {
    const team = this.dataManager.getTeamById(teamId);
    const stadiumCapacity = team?.stadium?.capacity || 30000;
    const ticketPrice = 35;

    // Base attendance: 70-90% of capacity
    let attendancePct = 0.75;

    // Winning streak bonus
    const wins = (recentForm || []).filter(r => r === 'W').length;
    attendancePct += wins * 0.03;

    // Losing penalty
    const losses = (recentForm || []).filter(r => r === 'L').length;
    attendancePct -= losses * 0.03;

    attendancePct = Math.max(0.50, Math.min(0.98, attendancePct));

    const attendance = Math.round(stadiumCapacity * attendancePct);
    const baseRevenue = attendance * ticketPrice;
    const extraRevenue = Math.round(baseRevenue * 0.2); // Food, merchandise

    return {
      attendance,
      stadiumCapacity,
      attendancePct: Math.round(attendancePct * 100),
      revenue: baseRevenue + extraRevenue
    };
  }

  /**
   * Processes weekly finances (called each gameweek)
   */
  processWeeklySalaries(gameState, recentForm) {
    const weeklyCost = this.calculateTotalWeeklySalary(gameState.playerTeamId);
    gameState.budget = (gameState.budget || 0) - weeklyCost;

    this.transactionHistory.push({
      type: 'expense',
      description: 'Salarios semanales',
      amount: -weeklyCost,
      gameweek: gameState.metadata?.gameweek || 0
    });

    // Match day revenue
    const matchData = this.calculateMatchDayRevenue(gameState.playerTeamId, recentForm);
    gameState.budget += matchData.revenue;

    this.transactionHistory.push({
      type: 'income',
      description: `Taquilla (${matchData.attendance.toLocaleString()} fans)`,
      amount: matchData.revenue,
      gameweek: gameState.metadata?.gameweek || 0
    });

    // Sponsor income (weekly portion)
    const sponsorIncome = this.getWeeklySponsorIncome();
    if (sponsorIncome > 0) {
      gameState.budget += sponsorIncome;
      this.transactionHistory.push({
        type: 'income',
        description: 'Sponsors',
        amount: sponsorIncome,
        gameweek: gameState.metadata?.gameweek || 0
      });
    }

    return {
      weeklyCost,
      matchRevenue: matchData.revenue,
      attendance: matchData.attendance,
      sponsorIncome,
      newBudget: gameState.budget
    };
  }

  /**
   * Generates random sponsor offers for the season
   */
  generateSponsorOffers(teamId, leagueId) {
    const teamAvg = this.dataManager.calculateTeamAverage(teamId);

    const sponsorTypes = [
      { type: 'shirt', label: { es: 'Camiseta', en: 'Shirt Sponsor' } },
      { type: 'stadium', label: { es: 'Naming Rights', en: 'Stadium Naming' } },
      { type: 'training', label: { es: 'Kit Entrenamiento', en: 'Training Kit' } }
    ];

    const sponsorNames = [
      'Emirates', 'Etihad', 'Rakuten', 'AIA', 'Standard Chartered',
      'Three', 'Jeep', 'Qatar Airways', 'Coca-Cola', 'Nike',
      'Adidas', 'Puma', 'Bwin', 'Betway', 'Samsung',
      'T-Mobile', 'Hyundai', 'Heineken', 'Mastercard'
    ];

    const leagueMultiplier = {
      'PL': 2.0, 'LL': 1.5, 'SA': 1.3, 'L1': 1.2, 'BL': 1.6,
      'LMX': 0.8, 'LP': 0.4, 'SB': 0.2, 'CH': 0.9
    };

    const mult = leagueMultiplier[leagueId] || 0.5;

    this.sponsors = sponsorTypes.map(st => {
      const basePay = (teamAvg * 50000) * mult;
      const annualValue = Math.round(basePay * (0.8 + Math.random() * 0.4));
      const name = sponsorNames[Math.floor(Math.random() * sponsorNames.length)];

      return {
        id: `${st.type}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: st.type,
        typeLabel: st.label,
        sponsorName: name,
        annualValue,
        weeklyValue: Math.round(annualValue / 52),
        duration: 1 + Math.floor(Math.random() * 2),
        accepted: false
      };
    });

    return this.sponsors;
  }

  /**
   * Accept a sponsor deal
   */
  acceptSponsor(sponsorId) {
    const sponsor = this.sponsors.find(s => s.id === sponsorId);
    if (sponsor) {
      sponsor.accepted = true;
      return true;
    }
    return false;
  }

  /**
   * Reject a sponsor deal
   */
  rejectSponsor(sponsorId) {
    const idx = this.sponsors.findIndex(s => s.id === sponsorId);
    if (idx !== -1) {
      this.sponsors.splice(idx, 1);
      return true;
    }
    return false;
  }

  /**
   * Gets weekly income from accepted sponsors
   */
  getWeeklySponsorIncome() {
    return this.sponsors
      .filter(s => s.accepted)
      .reduce((sum, s) => sum + s.weeklyValue, 0);
  }

  /**
   * Calculates TV rights income based on league position (end of season)
   */
  calculateTVRights(leagueId, position, totalTeams) {
    const leagueTVPool = {
      'PL': 200000000, 'LL': 120000000, 'SA': 100000000,
      'L1': 80000000, 'BL': 130000000, 'LMX': 40000000,
      'LP': 10000000, 'SB': 3000000, 'CH': 60000000
    };

    const pool = leagueTVPool[leagueId] || 20000000;
    const share = (totalTeams - position + 1) / ((totalTeams * (totalTeams + 1)) / 2);
    return Math.round(pool * share);
  }

  /**
   * Calculates end-of-season prize money
   */
  calculatePrizeMoney(leagueId, position) {
    const prizePools = {
      'PL': [50000000, 30000000, 20000000, 10000000, 5000000],
      'LL': [40000000, 25000000, 15000000, 8000000, 4000000],
      'SA': [35000000, 20000000, 12000000, 6000000, 3000000],
      'L1': [30000000, 18000000, 10000000, 5000000, 2500000],
      'BL': [38000000, 22000000, 14000000, 7000000, 3500000],
      'LMX': [10000000, 6000000, 3000000, 1500000, 800000],
      'LP': [3000000, 1500000, 800000, 400000, 200000]
    };

    const pool = prizePools[leagueId] || [5000000, 3000000, 1500000, 800000, 400000];
    return position <= pool.length ? pool[position - 1] : 0;
  }

  /**
   * Contract expiry estimation
   */
  estimateContractYears(player) {
    if (player.age <= 23) return 4 + Math.floor(Math.random() * 2);
    if (player.age <= 28) return 3 + Math.floor(Math.random() * 2);
    if (player.age <= 32) return 1 + Math.floor(Math.random() * 2);
    return 1;
  }

  /**
   * Financial health indicator
   */
  getFinancialHealth(gameState) {
    const budget = gameState.budget || 0;
    const weeklyWages = this.calculateTotalWeeklySalary(gameState.playerTeamId);
    const annualWages = weeklyWages * 52;

    if (budget < 0) return { status: 'critical', color: '#e74c3c', label: { es: 'Crítico', en: 'Critical' } };
    if (annualWages > budget * 2) return { status: 'danger', color: '#e74c3c', label: { es: 'Peligro', en: 'Danger' } };
    if (annualWages > budget) return { status: 'warning', color: '#f39c12', label: { es: 'Precaución', en: 'Warning' } };
    return { status: 'healthy', color: '#2ecc71', label: { es: 'Saludable', en: 'Healthy' } };
  }

  /**
   * Gets complete financial data for the UI
   */
  getFinanceData(gameState) {
    const players = this.dataManager.getTeamPlayers(gameState.playerTeamId);
    const team = this.dataManager.getTeamById(gameState.playerTeamId);

    const salaryData = players.map(p => ({
      name: p.name,
      position: p.position,
      overall: p.overall,
      age: p.age,
      weeklySalary: this.calculateWeeklySalary(p),
      annualSalary: this.calculateWeeklySalary(p) * 52,
      contractYears: this.estimateContractYears(p),
      isLoan: p.isLoan || false
    })).sort((a, b) => b.weeklySalary - a.weeklySalary);

    const totalWeekly = salaryData.reduce((sum, p) => sum + p.weeklySalary, 0);
    const sponsorWeekly = this.getWeeklySponsorIncome();
    const health = this.getFinancialHealth(gameState);

    return {
      budget: gameState.budget || 0,
      totalWeeklySalary: totalWeekly,
      annualSalaryCost: totalWeekly * 52,
      sponsorIncomeWeekly: sponsorWeekly,
      sponsorIncomeAnnual: sponsorWeekly * 52,
      stadium: team?.stadium || { name: 'Estadio', capacity: 30000 },
      financialHealth: health,
      wageRatio: totalWeekly > 0 ? Math.round(((totalWeekly * 52) / Math.max(1, gameState.budget || 1)) * 100) : 0,
      players: salaryData,
      sponsors: this.sponsors,
      recentTransactions: this.transactionHistory.slice(-10).reverse()
    };
  }

  /**
   * Gets revenue breakdown for display
   */
  getRevenueBreakdown() {
    const income = this.transactionHistory.filter(t => t.type === 'income');
    const expenses = this.transactionHistory.filter(t => t.type === 'expense');

    return {
      matchday: income.filter(t => t.description.includes('Taquilla')).reduce((s, t) => s + t.amount, 0),
      sponsors: income.filter(t => t.description.includes('Sponsor')).reduce((s, t) => s + t.amount, 0),
      transfers: income.filter(t => t.description.includes('Venta')).reduce((s, t) => s + t.amount, 0),
      salaries: expenses.reduce((s, t) => s + Math.abs(t.amount), 0)
    };
  }
}

window.FinanceManager = FinanceManager;
