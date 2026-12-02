/**
 * DATAPACK SERVICE
 * Cliente para consumir API de datapack desde frontend
 */

class DatapackService {
  constructor(apiUrl = '/api/datapack') {
    this.apiUrl = apiUrl;
    this.cache = new Map();
  }

  /**
   * Hacer petición GET
   */
  async fetch(endpoint) {
    const url = `${this.apiUrl}${endpoint}`;
    
    // Verificar caché
    if (this.cache.has(url)) {
      return this.cache.get(url);
    }

    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();
      this.cache.set(url, data);
      return data;
    } catch (error) {
      console.error(`Error fetching ${endpoint}:`, error);
      throw error;
    }
  }

  /**
   * Obtener estadísticas
   */
  async getStats() {
    return this.fetch('/stats');
  }

  /**
   * Obtener club
   */
  async getClub(id) {
    return this.fetch(`/clubs/${id}`);
  }

  /**
   * Buscar clubes
   */
  async searchClubs(query) {
    return this.fetch(`/clubs/search?q=${encodeURIComponent(query)}`);
  }

  /**
   * Obtener todas las competiciones
   */
  async getCompetitions() {
    return this.fetch('/competitions');
  }

  /**
   * Obtener competición específica
   */
  async getCompetition(id) {
    return this.fetch(`/competitions/${id}`);
  }

  /**
   * Obtener jugador
   */
  async getPlayer(id) {
    return this.fetch(`/players/${id}`);
  }

  /**
   * Buscar jugadores
   */
  async searchPlayers(query) {
    return this.fetch(`/players/search?q=${encodeURIComponent(query)}`);
  }

  /**
   * Exportar todos los datos
   */
  async exportAll() {
    return this.fetch('/export');
  }

  /**
   * Limpiar caché
   */
  clearCache() {
    this.cache.clear();
  }

  /**
   * Obtener URL de logo de club
   */
  getClubLogoUrl(clubId) {
    return `/datapack/club_logos/${clubId}.webp`;
  }

  /**
   * Obtener URL de logo de competición
   */
  getCompetitionLogoUrl(compId) {
    return `/datapack/competition_logos/${compId}.webp`;
  }
}

// Exportar instancia singleton
const datapackService = new DatapackService();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = datapackService;
}
