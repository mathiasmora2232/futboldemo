/**
 * TransferMarket.js - Sistema de Fichajes Mejorado
 * Negociaciones, ventanas de fichajes, préstamos, agentes libres, filtros, IA de traspasos
 */

class TransferMarket {
  constructor(dataManager) {
    this.dataManager = dataManager;
    this.marketCache = null;
    this.freeAgents = [];
    this.transferHistory = []; // { type, player, from, to, fee, gameweek }
    this.loanedPlayers = []; // { player, fromTeamId, toTeamId, returnGameweek }
  }

  /**
   * Determines if the transfer window is open
   * Summer: gameweeks 1-4, Winter: gameweeks 19-22 (for 38 GW season)
   */
  isWindowOpen(gameweek, totalGameweeks) {
    const summerEnd = 4;
    const winterStart = Math.floor(totalGameweeks / 2);
    const winterEnd = winterStart + 3;
    return gameweek <= summerEnd || (gameweek >= winterStart && gameweek <= winterEnd);
  }

  /**
   * Gets the current window type
   */
  getWindowType(gameweek, totalGameweeks) {
    if (gameweek <= 4) return 'summer';
    const winterStart = Math.floor(totalGameweeks / 2);
    if (gameweek >= winterStart && gameweek <= winterStart + 3) return 'winter';
    return 'closed';
  }

  /**
   * Calculates player market value with more factors
   */
  calculatePlayerValue(player) {
    const baseValue = player.overall * 100000;
    const potentialBonus = Math.max(0, (player.potential - player.overall)) * 80000;

    let ageFactor;
    if (player.age <= 21) ageFactor = 1.5;
    else if (player.age <= 25) ageFactor = 1.4;
    else if (player.age <= 28) ageFactor = 1.1;
    else if (player.age <= 30) ageFactor = 0.85;
    else if (player.age <= 33) ageFactor = 0.6;
    else ageFactor = 0.35;

    // Position premium (strikers and wingers cost more)
    let posFactor = 1.0;
    if (player.position === 'ST') posFactor = 1.3;
    else if (player.position === 'RW' || player.position === 'LW') posFactor = 1.2;
    else if (player.position === 'CM') posFactor = 1.1;
    else if (player.position === 'GK') posFactor = 0.8;

    const value = (baseValue * ageFactor + potentialBonus) * posFactor;
    return Math.round(value / 100000) * 100000; // Round to nearest 100K
  }

  /**
   * Generates market players - cached per window, refreshes when window changes
   */
  generateMarketPlayers(playerTeamId, count = 20) {
    if (this.marketCache && this.marketCache.forTeam === playerTeamId) {
      return this.marketCache.players;
    }

    const allTeams = this.dataManager.getAllTeams();
    const available = [];

    allTeams.forEach(team => {
      if (team.id === playerTeamId) return;
      const players = this.dataManager.getTeamPlayers(team.id);

      players.forEach(player => {
        // 15% base chance, higher for lower-rated players on good teams
        const listChance = player.overall < 75 ? 0.25 : 0.12;
        if (Math.random() < listChance) {
          available.push({
            ...player,
            teamId: team.id,
            teamName: team.name,
            value: this.calculatePlayerValue(player)
          });
        }
      });
    });

    const players = available.sort((a, b) => b.overall - a.overall).slice(0, count);
    this.marketCache = { forTeam: playerTeamId, players };
    return players;
  }

  /**
   * Refreshes the market (called when transfer window opens)
   */
  refreshMarket() {
    this.marketCache = null;
  }

  /**
   * Generates free agents (players without a team)
   */
  generateFreeAgents(count = 8) {
    if (this.freeAgents.length > 0) return this.freeAgents;

    const positions = ['GK', 'CB', 'RB', 'LB', 'CM', 'RW', 'LW', 'ST'];
    this.freeAgents = [];

    for (let i = 0; i < count; i++) {
      const pos = positions[Math.floor(Math.random() * positions.length)];
      const age = 24 + Math.floor(Math.random() * 10);
      const overall = 60 + Math.floor(Math.random() * 18);
      const name = TeamGenerator.generatePlayerName(pos);

      this.freeAgents.push({
        id: Date.now() + i,
        name,
        position: pos,
        age,
        overall,
        potential: Math.min(99, overall + Math.floor(Math.random() * 8)),
        morale: 70,
        isFreeAgent: true,
        value: 0 // Free transfer, but wages apply
      });
    }

    return this.freeAgents;
  }

  /**
   * Starts a negotiation for a player. Returns an initial offer state.
   */
  startNegotiation(player) {
    const askingPrice = player.value;
    const minAcceptable = Math.round(askingPrice * 0.85);

    return {
      player,
      askingPrice,
      minAcceptable,
      currentOffer: askingPrice,
      rounds: 0,
      maxRounds: 3,
      status: 'open' // open, accepted, rejected, countered
    };
  }

  /**
   * Player makes an offer in negotiation
   */
  makeOffer(negotiation, offerAmount) {
    negotiation.rounds++;
    negotiation.currentOffer = offerAmount;

    if (offerAmount >= negotiation.askingPrice) {
      negotiation.status = 'accepted';
      return { accepted: true, message: i18n.t('transfer.offerAccepted') };
    }

    if (offerAmount >= negotiation.minAcceptable) {
      // 60% chance of acceptance if >= 85% of asking
      if (Math.random() < 0.6) {
        negotiation.status = 'accepted';
        return { accepted: true, message: i18n.t('transfer.offerAccepted') };
      }
    }

    if (negotiation.rounds >= negotiation.maxRounds) {
      negotiation.status = 'rejected';
      return { accepted: false, message: i18n.t('transfer.negotiationFailed') };
    }

    // Counter offer
    const counterAmount = Math.round((offerAmount + negotiation.askingPrice) / 2);
    negotiation.status = 'countered';
    negotiation.askingPrice = counterAmount;
    return {
      accepted: false,
      counter: counterAmount,
      message: `${i18n.t('transfer.counterOffer')}: $${(counterAmount / 1000000).toFixed(1)}M`
    };
  }

  /**
   * Completes a transfer (buy)
   */
  buyPlayer(gameState, player) {
    const cost = player.value || this.calculatePlayerValue(player);

    if (!gameState.budget || gameState.budget < cost) {
      return { success: false, message: i18n.t('transfer.insufficientBudget') };
    }

    // Remove from source team
    if (player.teamId) {
      const sourcePlayers = this.dataManager.playersData.players[player.teamId];
      if (sourcePlayers) {
        const idx = sourcePlayers.findIndex(p => p.id === player.id);
        if (idx !== -1) sourcePlayers.splice(idx, 1);
      }
    }

    // Remove from free agents
    const faIdx = this.freeAgents.findIndex(p => p.id === player.id);
    if (faIdx !== -1) this.freeAgents.splice(faIdx, 1);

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

    gameState.budget -= cost;

    this.transferHistory.push({
      type: 'buy',
      playerName: player.name,
      from: player.teamName || 'Agente Libre',
      to: gameState.playerTeamId,
      fee: cost,
      gameweek: gameState.metadata?.gameweek || 0
    });

    // Refresh market
    this.marketCache = null;

    const costStr = cost > 0 ? `$${(cost / 1000000).toFixed(1)}M` : 'Gratis';
    return { success: true, message: `${player.name} fichado por ${costStr}` };
  }

  /**
   * Sells a player
   */
  sellPlayer(gameState, playerId) {
    const teamPlayers = this.dataManager.getTeamPlayers(gameState.playerTeamId);
    const idx = teamPlayers.findIndex(p => p.id === playerId);

    if (idx === -1) return { success: false, message: i18n.t('transfer.playerNotFound') };
    if (teamPlayers.length <= 11) return { success: false, message: i18n.t('transfer.minPlayers') };

    const player = teamPlayers[idx];
    const saleValue = Math.round(this.calculatePlayerValue(player) * 0.8);

    teamPlayers.splice(idx, 1);
    gameState.budget = (gameState.budget || 0) + saleValue;

    this.transferHistory.push({
      type: 'sell',
      playerName: player.name,
      from: gameState.playerTeamId,
      to: 'Otro equipo',
      fee: saleValue,
      gameweek: gameState.metadata?.gameweek || 0
    });

    return { success: true, message: `${player.name} vendido por $${(saleValue / 1000000).toFixed(1)}M` };
  }

  /**
   * Loan a player (borrow from another team for the season)
   */
  loanPlayer(gameState, player, returnGameweek) {
    const loanFee = Math.round(this.calculatePlayerValue(player) * 0.1);

    if (gameState.budget < loanFee) {
      return { success: false, message: i18n.t('transfer.insufficientBudget') };
    }

    // Don't remove from source team permanently
    const teamPlayers = this.dataManager.getTeamPlayers(gameState.playerTeamId);
    teamPlayers.push({
      id: player.id,
      name: player.name,
      position: player.position,
      age: player.age,
      overall: player.overall,
      potential: player.potential,
      morale: 70,
      isLoan: true,
      loanFromTeamId: player.teamId
    });

    gameState.budget -= loanFee;

    this.loanedPlayers.push({
      player: { ...player },
      fromTeamId: player.teamId,
      toTeamId: gameState.playerTeamId,
      returnGameweek
    });

    return {
      success: true,
      message: `${player.name} prestado por $${(loanFee / 1000000).toFixed(1)}M`
    };
  }

  /**
   * Process loan returns at end of season or when return GW arrives
   */
  processLoanReturns(gameState) {
    const currentGW = gameState.metadata?.gameweek || 0;
    const toReturn = this.loanedPlayers.filter(l =>
      l.toTeamId === gameState.playerTeamId && currentGW >= l.returnGameweek
    );

    toReturn.forEach(loan => {
      const teamPlayers = this.dataManager.getTeamPlayers(gameState.playerTeamId);
      const idx = teamPlayers.findIndex(p => p.id === loan.player.id);
      if (idx !== -1) teamPlayers.splice(idx, 1);
    });

    this.loanedPlayers = this.loanedPlayers.filter(l =>
      !(l.toTeamId === gameState.playerTeamId && currentGW >= l.returnGameweek)
    );

    return toReturn.length;
  }

  /**
   * Simulates AI transfers between other teams (called each window)
   */
  simulateAITransfers(playerTeamId) {
    const news = [];
    const allTeams = this.dataManager.getAllTeams().filter(t => t.id !== playerTeamId);

    // 3-6 AI transfers per window
    const transferCount = 3 + Math.floor(Math.random() * 4);

    for (let i = 0; i < transferCount; i++) {
      const buyerIdx = Math.floor(Math.random() * allTeams.length);
      let sellerIdx;
      do {
        sellerIdx = Math.floor(Math.random() * allTeams.length);
      } while (sellerIdx === buyerIdx);

      const buyer = allTeams[buyerIdx];
      const seller = allTeams[sellerIdx];
      const sellerPlayers = this.dataManager.getTeamPlayers(seller.id);

      if (sellerPlayers.length <= 11) continue;

      // Pick a random non-star player to transfer
      const candidates = sellerPlayers.filter(p => p.overall < 82);
      if (candidates.length === 0) continue;

      const player = candidates[Math.floor(Math.random() * candidates.length)];
      const fee = this.calculatePlayerValue(player);

      news.push({
        playerName: player.name,
        from: seller.name,
        to: buyer.name,
        fee
      });
    }

    return news;
  }

  /**
   * Generates a youth player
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

  /**
   * Filter market players by criteria
   */
  filterMarketPlayers(players, filters) {
    let result = [...players];

    if (filters.position && filters.position !== 'ALL') {
      result = result.filter(p => p.position === filters.position);
    }
    if (filters.minAge) {
      result = result.filter(p => p.age >= filters.minAge);
    }
    if (filters.maxAge) {
      result = result.filter(p => p.age <= filters.maxAge);
    }
    if (filters.minOverall) {
      result = result.filter(p => p.overall >= filters.minOverall);
    }
    if (filters.maxValue) {
      result = result.filter(p => p.value <= filters.maxValue);
    }
    if (filters.search) {
      const q = filters.search.toLowerCase();
      result = result.filter(p => p.name.toLowerCase().includes(q));
    }

    // Sort
    if (filters.sortBy) {
      const dir = filters.sortDir === 'asc' ? 1 : -1;
      result.sort((a, b) => {
        if (filters.sortBy === 'value') return (a.value - b.value) * dir;
        if (filters.sortBy === 'overall') return (a.overall - b.overall) * dir;
        if (filters.sortBy === 'age') return (a.age - b.age) * dir;
        if (filters.sortBy === 'potential') return (a.potential - b.potential) * dir;
        return 0;
      });
    }

    return result;
  }

  /**
   * Gets transfer history
   */
  getTransferHistory() {
    return this.transferHistory;
  }
}

window.TransferMarket = TransferMarket;
