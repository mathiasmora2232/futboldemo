/**
 * i18n.js - Sistema de Traducciones Multiidioma
 * Soporta ES (Español) e EN (English)
 */

const i18n = {
  currentLanguage: localStorage.getItem('gameLanguage') || 'es',
  
  translations: {
    es: {
      // Main Menu
      'menu.newGame': 'Nueva Partida',
      'menu.loadGame': 'Cargar Partida',
      'menu.settings': 'Ajustes',
      'menu.exit': 'Salir',
      'menu.version': 'VERSIÓN DEMO',
      'menu.copyright': '© 2026 Global Football Manager',
      'menu.changelog': 'Novedades',
      'menu.continue': 'Continuar partida',
      'menu.tagline': 'Dirige a tu club, ficha estrellas y conquista la liga. Cada decisión cuenta.',
      'menu.clubs': 'Clubes',
      'menu.competitions': 'Competiciones',
      'menu.players': 'Jugadores',
      'menu.footer': 'Demo con datos y escudos reales',
      'menu.season': 'Temporada',
      'menu.manager': 'Mánager',

      // League Selection
      'league.selectLeagues': 'Selecciona las Ligas',
      'league.chooseCompetencies': 'Elige qué competencias deseas jugar',
      'league.confirm': 'Confirmar Selección',
      'league.selectAtLeastOne': 'Debes seleccionar al menos una liga',
      'league.backToMenu': 'Volver al Menú',

      // Settings
      'settings.title': 'Ajustes del Juego',
      'settings.language': 'Idioma',
      'settings.difficulty': 'Dificultad',
      'settings.graphics': 'Gráficos',
      'settings.soundEffects': 'Efectos de Sonido',
      'settings.displayLogos': 'Mostrar Logos Reales',
      'settings.autoSave': 'Guardado Automático',
      'settings.resetGame': 'Reiniciar Juego',
      'settings.easy': 'Fácil',
      'settings.medium': 'Normal',
      'settings.hard': 'Difícil',
      'settings.low': 'Bajo',
      'settings.high': 'Alto',
      'settings.on': 'Activado',
      'settings.off': 'Desactivado',
      'settings.yes': 'Sí',
      'settings.no': 'No',
      'settings.confirmReset': '¿Estás seguro? Se eliminarán todos los datos guardados.',
      'settings.applySettings': 'Aplicar Cambios',

      // Main Game
      'game.standings': 'Clasificación',
      'game.myTeam': 'Mi Equipo',
      'game.simulateGameweek': 'Simular Jornada',
      'game.returnToMenu': 'Volver al Menú',
      'game.gameweek': 'Jornada',
      'game.points': 'Puntos',
      'game.matches': 'Partidos',
      'game.season': 'Temporada',

      // Team View
      'team.players': 'Jugadores',
      'team.formation': 'Formación',
      'team.tactics': 'Tácticas',
      'team.transfers': 'Traspasos',
      'team.rating': 'Puntuación',
      'team.position': 'Posición',
      'team.goals': 'Goles',
      'team.assists': 'Asistencias',

      // Standings
      'standings.position': 'Pos',
      'standings.team': 'Equipo',
      'standings.played': 'PJ',
      'standings.won': 'G',
      'standings.drawn': 'E',
      'standings.lost': 'P',
      'standings.goalsFor': 'GF',
      'standings.goalsAgainst': 'GC',
      'standings.goalDifference': 'DG',
      'standings.points': 'Pts',

      // Save/Load
      'save.slot': 'Slot',
      'save.empty': 'Vacío',
      'save.load': 'Cargar',
      'save.delete': 'Eliminar',
      'save.save': 'Guardar',
      'save.newSlot': 'Nueva Partida',

      // Errors
      'error.loadData': 'Error al cargar datos',
      'error.saveGame': 'Error al guardar la partida',
      'error.loadGame': 'Error al cargar la partida',

      // Common
      'common.back': 'Volver',
      'common.next': 'Siguiente',
      'common.confirm': 'Confirmar',
      'common.cancel': 'Cancelar',
      'common.close': 'Cerrar',
      'common.loading': 'Cargando...',

      // Transfer Market
      'transfer.title': 'Mercado de Fichajes',
      'transfer.budget': 'Presupuesto',
      'transfer.buy': 'Comprar',
      'transfer.sell': 'Vender',
      'transfer.value': 'Valor',
      'transfer.sellPlayers': 'Vender Jugadores',
      'transfer.youth': 'Cantera',
      'transfer.youthUsed': 'Ya has generado un canterano esta temporada.',
      'transfer.generateYouth': 'Generar Canterano',
      'transfer.noPlayers': 'No hay jugadores disponibles en el mercado.',

      // Training
      'training.title': 'Entrenamiento',
      'training.progress': 'Progreso',
      'training.morale': 'Moral',
      'training.description': 'El entrenamiento se ejecuta automáticamente cada jornada. Los jugadores jóvenes con mayor diferencia OVR-POT mejoran más rápido.',
      'training.moraleHigh': 'Alta',
      'training.moraleMedium': 'Media',
      'training.moraleLow': 'Baja',

      // Finances
      'finance.title': 'Finanzas',
      'finance.weeklySalary': 'Salario Semanal',
      'finance.annualCost': 'Gasto Anual',
      'finance.budget': 'Presupuesto',
      'finance.weeklySalaries': 'Salarios Semanales',
      'finance.salaryByPlayer': 'Salarios por Jugador',

      // Common extras
      'common.select': 'Seleccionar',
      'common.teams': 'equipos',
      'common.age': 'Edad',
      'common.player': 'Jugador',
      'common.position': 'Pos',
      'common.overall': 'OVR',
      'common.potential': 'POT',
      'common.team': 'Equipo',
      'common.saleValue': 'Valor Venta',
      'common.form': 'Forma',
      'common.goals': 'Goles',
      'common.assists': 'Asist.',

      // Stats
      'stats.title': 'Estadísticas',
      'stats.topScorers': 'Goleadores',
      'stats.topAssists': 'Asistencias',
      'stats.topKeepers': 'Porteros',
      'stats.teamForm': 'Forma',
      'stats.cleanSheets': 'Vallas Invictas',
      'stats.yellowCards': 'Tarjetas Amarillas',
      'stats.redCards': 'Tarjetas Rojas',
      'stats.motm': 'MVP',
      'stats.matchesPlayed': 'PJ',
      'stats.noData': 'Simula jornadas para ver estadísticas.',

      // Formation
      'formation.title': 'Formación',
      'formation.select': 'Seleccionar Formación',
      'formation.bench': 'Suplentes',
      'formation.depth': 'Profundidad de Plantilla',
      'formation.strong': 'Fuerte',
      'formation.adequate': 'Adecuado',
      'formation.weak': 'Débil',

      // Enhanced Transfer
      'transfer.windowClosed': 'Ventana de fichajes cerrada',
      'transfer.windowOpen': 'Ventana abierta',
      'transfer.summer': 'Verano',
      'transfer.winter': 'Invierno',
      'transfer.freeAgents': 'Agentes Libres',
      'transfer.negotiate': 'Negociar',
      'transfer.offer': 'Ofertar',
      'transfer.counterOffer': 'Contraoferta',
      'transfer.offerAccepted': 'Oferta aceptada',
      'transfer.negotiationFailed': 'Negociación fallida',
      'transfer.insufficientBudget': 'Presupuesto insuficiente',
      'transfer.playerNotFound': 'Jugador no encontrado',
      'transfer.minPlayers': 'No puedes tener menos de 11 jugadores',
      'transfer.loan': 'Préstamo',
      'transfer.filter': 'Filtrar',
      'transfer.search': 'Buscar jugador...',
      'transfer.history': 'Historial',
      'transfer.aiNews': 'Noticias de Fichajes',

      // Enhanced Finance
      'finance.sponsors': 'Sponsors',
      'finance.acceptSponsor': 'Aceptar',
      'finance.rejectSponsor': 'Rechazar',
      'finance.tvRights': 'Derechos TV',
      'finance.prizeMoney': 'Premios',
      'finance.matchDayRevenue': 'Ingresos Taquilla',
      'finance.stadium': 'Estadio',
      'finance.capacity': 'Capacidad',
      'finance.attendance': 'Asistencia',
      'finance.financialHealth': 'Salud Financiera',
      'finance.wageRatio': 'Ratio Salarios/Presupuesto',
      'finance.contract': 'Contrato',
      'finance.years': 'años',
      'finance.revenueBreakdown': 'Desglose de Ingresos',
      'finance.transactions': 'Transacciones Recientes',
    },
    en: {
      // Main Menu
      'menu.newGame': 'New Game',
      'menu.loadGame': 'Load Game',
      'menu.settings': 'Settings',
      'menu.exit': 'Exit',
      'menu.version': 'DEMO VERSION',
      'menu.copyright': '© 2026 Global Football Manager',
      'menu.changelog': 'What\'s New',
      'menu.continue': 'Continue game',
      'menu.tagline': 'Run your club, sign stars and conquer the league. Every decision counts.',
      'menu.clubs': 'Clubs',
      'menu.competitions': 'Competitions',
      'menu.players': 'Players',
      'menu.footer': 'Demo with real data and crests',
      'menu.season': 'Season',
      'menu.manager': 'Manager',

      // League Selection
      'league.selectLeagues': 'Select Leagues',
      'league.chooseCompetencies': 'Choose which competitions you want to play',
      'league.confirm': 'Confirm Selection',
      'league.selectAtLeastOne': 'You must select at least one league',
      'league.backToMenu': 'Back to Menu',

      // Settings
      'settings.title': 'Game Settings',
      'settings.language': 'Language',
      'settings.difficulty': 'Difficulty',
      'settings.graphics': 'Graphics',
      'settings.soundEffects': 'Sound Effects',
      'settings.displayLogos': 'Show Real Logos',
      'settings.autoSave': 'Auto Save',
      'settings.resetGame': 'Reset Game',
      'settings.easy': 'Easy',
      'settings.medium': 'Normal',
      'settings.hard': 'Hard',
      'settings.low': 'Low',
      'settings.high': 'High',
      'settings.on': 'On',
      'settings.off': 'Off',
      'settings.yes': 'Yes',
      'settings.no': 'No',
      'settings.confirmReset': 'Are you sure? All saved data will be deleted.',
      'settings.applySettings': 'Apply Settings',

      // Main Game
      'game.standings': 'Standings',
      'game.myTeam': 'My Team',
      'game.simulateGameweek': 'Simulate Gameweek',
      'game.returnToMenu': 'Return to Menu',
      'game.gameweek': 'Gameweek',
      'game.points': 'Points',
      'game.matches': 'Matches',
      'game.season': 'Season',

      // Team View
      'team.players': 'Players',
      'team.formation': 'Formation',
      'team.tactics': 'Tactics',
      'team.transfers': 'Transfers',
      'team.rating': 'Rating',
      'team.position': 'Position',
      'team.goals': 'Goals',
      'team.assists': 'Assists',

      // Standings
      'standings.position': 'Pos',
      'standings.team': 'Team',
      'standings.played': 'MP',
      'standings.won': 'W',
      'standings.drawn': 'D',
      'standings.lost': 'L',
      'standings.goalsFor': 'GF',
      'standings.goalsAgainst': 'GA',
      'standings.goalDifference': 'GD',
      'standings.points': 'Pts',

      // Save/Load
      'save.slot': 'Slot',
      'save.empty': 'Empty',
      'save.load': 'Load',
      'save.delete': 'Delete',
      'save.save': 'Save',
      'save.newSlot': 'New Game',

      // Errors
      'error.loadData': 'Error loading data',
      'error.saveGame': 'Error saving game',
      'error.loadGame': 'Error loading game',

      // Common
      'common.back': 'Back',
      'common.next': 'Next',
      'common.confirm': 'Confirm',
      'common.cancel': 'Cancel',
      'common.close': 'Close',
      'common.loading': 'Loading...',

      // Transfer Market
      'transfer.title': 'Transfer Market',
      'transfer.budget': 'Budget',
      'transfer.buy': 'Buy',
      'transfer.sell': 'Sell',
      'transfer.value': 'Value',
      'transfer.sellPlayers': 'Sell Players',
      'transfer.youth': 'Youth Academy',
      'transfer.youthUsed': 'You have already generated a youth player this season.',
      'transfer.generateYouth': 'Generate Youth Player',
      'transfer.noPlayers': 'No players available in the market.',

      // Training
      'training.title': 'Training',
      'training.progress': 'Progress',
      'training.morale': 'Morale',
      'training.description': 'Training runs automatically each gameweek. Younger players with a higher OVR-POT gap improve faster.',
      'training.moraleHigh': 'High',
      'training.moraleMedium': 'Medium',
      'training.moraleLow': 'Low',

      // Finances
      'finance.title': 'Finances',
      'finance.weeklySalary': 'Weekly Salary',
      'finance.annualCost': 'Annual Cost',
      'finance.budget': 'Budget',
      'finance.weeklySalaries': 'Weekly Salaries',
      'finance.salaryByPlayer': 'Salary by Player',

      // Common extras
      'common.select': 'Select',
      'common.teams': 'teams',
      'common.age': 'Age',
      'common.player': 'Player',
      'common.position': 'Pos',
      'common.overall': 'OVR',
      'common.potential': 'POT',
      'common.team': 'Team',
      'common.saleValue': 'Sale Value',
      'common.form': 'Form',
      'common.goals': 'Goals',
      'common.assists': 'Assists',

      // Stats
      'stats.title': 'Statistics',
      'stats.topScorers': 'Top Scorers',
      'stats.topAssists': 'Top Assists',
      'stats.topKeepers': 'Top Keepers',
      'stats.teamForm': 'Form',
      'stats.cleanSheets': 'Clean Sheets',
      'stats.yellowCards': 'Yellow Cards',
      'stats.redCards': 'Red Cards',
      'stats.motm': 'MVP',
      'stats.matchesPlayed': 'MP',
      'stats.noData': 'Simulate gameweeks to see statistics.',

      // Formation
      'formation.title': 'Formation',
      'formation.select': 'Select Formation',
      'formation.bench': 'Bench',
      'formation.depth': 'Squad Depth',
      'formation.strong': 'Strong',
      'formation.adequate': 'Adequate',
      'formation.weak': 'Weak',

      // Enhanced Transfer
      'transfer.windowClosed': 'Transfer window closed',
      'transfer.windowOpen': 'Window open',
      'transfer.summer': 'Summer',
      'transfer.winter': 'Winter',
      'transfer.freeAgents': 'Free Agents',
      'transfer.negotiate': 'Negotiate',
      'transfer.offer': 'Offer',
      'transfer.counterOffer': 'Counter Offer',
      'transfer.offerAccepted': 'Offer accepted',
      'transfer.negotiationFailed': 'Negotiation failed',
      'transfer.insufficientBudget': 'Insufficient budget',
      'transfer.playerNotFound': 'Player not found',
      'transfer.minPlayers': 'Cannot have fewer than 11 players',
      'transfer.loan': 'Loan',
      'transfer.filter': 'Filter',
      'transfer.search': 'Search player...',
      'transfer.history': 'History',
      'transfer.aiNews': 'Transfer News',

      // Enhanced Finance
      'finance.sponsors': 'Sponsors',
      'finance.acceptSponsor': 'Accept',
      'finance.rejectSponsor': 'Reject',
      'finance.tvRights': 'TV Rights',
      'finance.prizeMoney': 'Prize Money',
      'finance.matchDayRevenue': 'Match Day Revenue',
      'finance.stadium': 'Stadium',
      'finance.capacity': 'Capacity',
      'finance.attendance': 'Attendance',
      'finance.financialHealth': 'Financial Health',
      'finance.wageRatio': 'Wage/Budget Ratio',
      'finance.contract': 'Contract',
      'finance.years': 'years',
      'finance.revenueBreakdown': 'Revenue Breakdown',
      'finance.transactions': 'Recent Transactions',
    }
  },

  /**
   * Obtiene una traducción por clave
   */
  t(key) {
    const lang = this.currentLanguage;
    return this.translations[lang]?.[key] || `[${key}]`;
  },

  /**
   * Cambia el idioma
   */
  setLanguage(lang) {
    if (['es', 'en'].includes(lang)) {
      this.currentLanguage = lang;
      localStorage.setItem('gameLanguage', lang);
      document.documentElement.lang = lang;
      return true;
    }
    return false;
  },

  /**
   * Obtiene el idioma actual
   */
  getLanguage() {
    return this.currentLanguage;
  }
};

// Hacerlo disponible globalmente
window.i18n = i18n;
