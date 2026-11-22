/**
 * LogoManager.js - Gestor de Logos de Equipos
 * Usa escudos .webp del datapack como fuente principal
 * Fallback a SVG generado con iniciales del equipo
 */

class LogoManager {
  constructor() {
    this.useLogos = localStorage.getItem('displayLogos') !== 'false';
    this.nameToClubId = new Map();
  }

  /**
   * Poblar el mapa nombre→clubId desde los equipos cargados
   * @param {Array} teams - Array de objetos team con {name, clubId}
   */
  setTeams(teams) {
    this.nameToClubId.clear();
    teams.forEach(t => {
      if (t.name && t.clubId) {
        this.nameToClubId.set(t.name, t.clubId);
      }
    });
  }

  /**
   * Genera SVG logo como fallback con iniciales
   */
  getDefaultLogoSVG(teamName, color = '#ff006e') {
    const initials = teamName
      .split(' ')
      .map(w => w[0])
      .join('')
      .toUpperCase()
      .slice(0, 3);

    const id = teamName.replace(/[^a-zA-Z]/g, '');
    return `data:image/svg+xml,${encodeURIComponent(`
      <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="g${id}" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" style="stop-color:${color};stop-opacity:1" />
            <stop offset="100%" style="stop-color:#1a1a2e;stop-opacity:1" />
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r="48" fill="url(#g${id})" stroke="rgba(255,255,255,0.2)" stroke-width="2"/>
        <text x="50" y="62" font-size="32" font-weight="bold" text-anchor="middle" fill="white" font-family="Inter,Arial,sans-serif">${initials}</text>
      </svg>
    `)}`;
  }

  /**
   * Genera color basado en nombre del equipo
   */
  getTeamColor(teamName) {
    const colors = {
      'Real Madrid': '#FEBE10', 'FC Barcelona': '#A50044', 'Barcelona': '#A50044',
      'Atletico Madrid': '#CE3524', 'Sevilla FC': '#D4001E', 'Valencia': '#EE8707',
      'Villarreal': '#FFD700', 'Real Sociedad': '#003DA5', 'Real Betis': '#00954C',
      'Manchester City': '#6CABDD', 'Manchester United': '#DA291C', 'Liverpool': '#C8102E',
      'Chelsea': '#034694', 'Arsenal': '#EF0107', 'Tottenham': '#132257',
      'Newcastle United': '#241F20', 'Brighton': '#0057B8', 'West Ham': '#7A263A',
      'Aston Villa': '#670E36', 'Leeds United': '#FFCD00',
      'Inter': '#010E80', 'AC Milan': '#FB090B', 'Juventus': '#000000',
      'Napoli': '#12A0D7', 'Roma': '#8E1F2F', 'Lazio': '#87D8F7',
      'Fiorentina': '#482683', 'Atalanta': '#1E71B8',
      'PSG': '#004170', 'Monaco': '#E7192E', 'Marseille': '#2FAEE0',
      'Lyon': '#1B3E6F', 'Lille': '#E1192E', 'Rennes': '#E5003B',
      'Bayern Munich': '#DC052D', 'Borussia Dortmund': '#FDE100',
      'RB Leipzig': '#DD0741', 'Bayer Leverkusen': '#E32221',
      'Wolfsburg': '#65B32E', 'Eintracht Frankfurt': '#E1000F',
      'Club America': '#FFCD00', 'Guadalajara': '#CD1735', 'Cruz Azul': '#003DA5',
      'Monterrey': '#003DA5', 'Tigres': '#FFCD00', 'Pumas': '#003DA5',
      'Emelec': '#003DA5', 'Barcelona SC': '#FFD700', 'Liga de Quito': '#FFFFFF',
      'Independiente del Valle': '#D4001E',
    };
    if (colors[teamName]) return colors[teamName];
    let hash = 0;
    for (let i = 0; i < teamName.length; i++) hash = teamName.charCodeAt(i) + ((hash << 5) - hash);
    return `hsl(${Math.abs(hash) % 360}, 65%, 45%)`;
  }

  /**
   * Retorna HTML string para un logo de equipo
   * @param {string} teamName - Nombre del equipo
   * @param {string} size - Tamaño CSS: 'xs' (20px), 'sm' (28px), 'md' (48px), 'lg' (72px), 'xl' (100px)
   * @returns {string} HTML string con img tag
   */
  getLogoHTML(teamName, size = 'md') {
    if (!this.useLogos || !teamName) {
      return `<span class="team-logo-fallback team-logo-${size}">${this.getTeamInitials(teamName)}</span>`;
    }

    const sizes = { xs: 20, sm: 28, md: 48, lg: 72, xl: 100 };
    const px = sizes[size] || 48;
    const clubId = this.nameToClubId.get(teamName);
    const fallbackSVG = this.getDefaultLogoSVG(teamName, this.getTeamColor(teamName));

    if (clubId) {
      return `<img src="/datapack/club_logos/${clubId}.webp" alt="${teamName}" title="${teamName}"
        class="team-logo team-logo-${size}" width="${px}" height="${px}"
        onerror="this.onerror=null;this.src='${fallbackSVG}'"
        loading="lazy">`;
    }

    return `<img src="${fallbackSVG}" alt="${teamName}" title="${teamName}"
      class="team-logo team-logo-${size}" width="${px}" height="${px}">`;
  }

  /**
   * Obtiene iniciales del equipo
   */
  getTeamInitials(teamName) {
    if (!teamName) return '?';
    return teamName
      .split(' ')
      .map(w => w[0])
      .join('')
      .toUpperCase()
      .slice(0, 3);
  }

  /**
   * Activa/desactiva logos
   */
  toggleLogos(enabled) {
    this.useLogos = enabled;
    localStorage.setItem('displayLogos', enabled);
  }
}

// Hacerlo disponible globalmente
window.LogoManager = LogoManager;
