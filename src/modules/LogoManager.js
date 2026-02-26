/**
 * LogoManager.js - Gestor de Logos de Equipos
 * Usa logos PNG locales de football-logos-master como fuente principal
 * Fallback a SVG generado con iniciales del equipo
 */

class LogoManager {
  constructor() {
    this.useLogos = localStorage.getItem('displayLogos') !== 'false';
    this.basePath = 'football-logos-master/football-logos-master/logos';
    this.logoCache = {};
    this.failedLogos = new Set();
  }

  /**
   * Mapeo de nombres de equipo en el juego → ruta de archivo PNG local
   * Organizado por liga/directorio
   */
  getLocalLogoMap() {
    const eng = 'England - Premier League';
    const esp = 'Spain - LaLiga';
    const ita = 'Italy - Serie A';
    const fra = 'France - Ligue 1';
    const ger = 'Germany - Bundesliga';
    const ned = 'Netherlands - Eredivisie';
    const pol = 'Poland - PKO BP Ekstraklasa';
    const por = 'Portugal - Liga Portugal';
    const sco = 'Scotland - Scottish Premiership';
    const tur = 'Türkiye - Süper Lig';
    const sui = 'Switzerland - Super League';

    return {
      // ===================== ENGLAND - Premier League =====================
      'Manchester City':    `${eng}/Manchester City.png`,
      'Manchester United':  `${eng}/Manchester United.png`,
      'Liverpool':          `${eng}/Liverpool FC.png`,
      'Chelsea':            `${eng}/Chelsea FC.png`,
      'Arsenal':            `${eng}/Arsenal FC.png`,
      'Newcastle United':   `${eng}/Newcastle United.png`,
      'Tottenham':          `${eng}/Tottenham Hotspur.png`,
      'Brighton':           `${eng}/Brighton & Hove Albion.png`,
      'West Ham':           `${eng}/West Ham United.png`,
      'Aston Villa':        `${eng}/Aston Villa.png`,
      'Leeds United':       `${eng}/Leeds United.png`,
      'Sunderland':         `${eng}/Sunderland AFC.png`,
      'Everton':            `${eng}/Everton FC.png`,
      'Crystal Palace':     `${eng}/Crystal Palace.png`,
      'Fulham':             `${eng}/Fulham FC.png`,
      'Wolverhampton':      `${eng}/Wolverhampton Wanderers.png`,
      'Brentford':          `${eng}/Brentford FC.png`,
      'Nottingham Forest':  `${eng}/Nottingham Forest.png`,
      'Bournemouth':        `${eng}/AFC Bournemouth.png`,
      'Burnley':            `${eng}/Burnley FC.png`,

      // ===================== SPAIN - LaLiga =====================
      'Real Madrid':        `${esp}/Real Madrid.png`,
      'FC Barcelona':       `${esp}/FC Barcelona.png`,
      'Barcelona':          `${esp}/FC Barcelona.png`,
      'Atletico Madrid':    `${esp}/Atlético de Madrid.png`,
      'Atlético Madrid':    `${esp}/Atlético de Madrid.png`,
      'Real Betis':         `${esp}/Real Betis Balompié.png`,
      'Sevilla FC':         `${esp}/Sevilla FC.png`,
      'Sevilla':            `${esp}/Sevilla FC.png`,
      'Valencia':           `${esp}/Valencia CF.png`,
      'Real Sociedad':      `${esp}/Real Sociedad.png`,
      'Villarreal':         `${esp}/Villarreal CF.png`,
      'Athletic Bilbao':    `${esp}/Athletic Bilbao.png`,
      'Celta Vigo':         `${esp}/Celta de Vigo.png`,
      'Osasuna':            `${esp}/CA Osasuna.png`,
      'Getafe':             `${esp}/Getafe CF.png`,
      'Girona':             `${esp}/Girona FC.png`,
      'Mallorca':           `${esp}/RCD Mallorca.png`,
      'Rayo Vallecano':     `${esp}/Rayo Vallecano.png`,
      'Espanyol':           `${esp}/RCD Espanyol Barcelona.png`,
      'Espanol':            `${esp}/RCD Espanyol Barcelona.png`,
      'Alaves':             `${esp}/Deportivo Alavés.png`,
      'Elche':              `${esp}/Elche CF.png`,
      'Levante':            `${esp}/Levante UD.png`,
      'Oviedo':             `${esp}/Real Oviedo.png`,

      // ===================== ITALY - Serie A =====================
      'Inter':              `${ita}/Inter Milan.png`,
      'Inter Milan':        `${ita}/Inter Milan.png`,
      'AC Milan':           `${ita}/AC Milan.png`,
      'Milan':              `${ita}/AC Milan.png`,
      'Juventus':           `${ita}/Juventus FC.png`,
      'Napoli':             `${ita}/SSC Napoli.png`,
      'Roma':               `${ita}/AS Roma.png`,
      'Lazio':              `${ita}/SS Lazio.png`,
      'Fiorentina':         `${ita}/ACF Fiorentina.png`,
      'Atalanta':           `${ita}/Atalanta BC.png`,
      'Bologna':            `${ita}/Bologna FC 1909.png`,
      'Torino':             `${ita}/Torino FC.png`,
      'Udinese':            `${ita}/Udinese Calcio.png`,
      'Sassuolo':           `${ita}/US Sassuolo.png`,
      'Lecce':              `${ita}/US Lecce.png`,
      'Cagliari':           `${ita}/Cagliari Calcio.png`,
      'Genoa':              `${ita}/Genoa CFC.png`,
      'Verona':             `${ita}/Hellas Verona.png`,
      'Como':               `${ita}/Como 1907.png`,
      'Parma':              `${ita}/Parma Calcio 1913.png`,
      'Venezia':            `${ita}/Venezia FC.png`,
      'Sampdoria':          `${ita}/UC Sampdoria.png`,
      'Cremonese':          `${ita}/US Cremonese.png`,
      'Pisa':               `${ita}/Pisa Sporting Club.png`,

      // ===================== FRANCE - Ligue 1 =====================
      'PSG':                `${fra}/Paris Saint-Germain.png`,
      'Paris Saint-Germain': `${fra}/Paris Saint-Germain.png`,
      'Monaco':             `${fra}/AS Monaco.png`,
      'Marseille':          `${fra}/Olympique Marseille.png`,
      'Lyon':               `${fra}/Olympique Lyon.png`,
      'Lille':              `${fra}/LOSC Lille.png`,
      'Rennes':             `${fra}/Stade Rennais FC.png`,
      'Nice':               `${fra}/OGC Nice.png`,
      'Lens':               `${fra}/RC Lens.png`,
      'Strasbourg':         `${fra}/RC Strasbourg Alsace.png`,
      'Nantes':             `${fra}/FC Nantes.png`,
      'Toulouse':           `${fra}/FC Toulouse.png`,
      'Brest':              `${fra}/Stade Brestois 29.png`,
      'Auxerre':            `${fra}/AJ Auxerre.png`,
      'Angers':             `${fra}/Angers SCO.png`,
      'Le Havre':           `${fra}/Le Havre AC.png`,
      'Metz':               `${fra}/FC Metz.png`,
      'Lorient':            `${fra}/FC Lorient.png`,
      'Paris FC':           `${fra}/Paris FC.png`,
      'St Etienne':         `${fra}/AS Saint-Étienne.png`,

      // ===================== GERMANY - Bundesliga =====================
      'Bayern Munich':       `${ger}/Bayern Munich.png`,
      'Borussia Dortmund':   `${ger}/Borussia Dortmund.png`,
      'RB Leipzig':          `${ger}/RB Leipzig.png`,
      'Bayer Leverkusen':    `${ger}/Bayer 04 Leverkusen.png`,
      'Wolfsburg':           `${ger}/VfL Wolfsburg.png`,
      'Eintracht Frankfurt': `${ger}/Eintracht Frankfurt.png`,
      'Freiburg':            `${ger}/SC Freiburg.png`,
      'Werder Bremen':       `${ger}/SV Werder Bremen.png`,
      'Hoffenheim':          `${ger}/TSG 1899 Hoffenheim.png`,
      'Stuttgart':           `${ger}/VfB Stuttgart.png`,
      'Augsburg':            `${ger}/FC Augsburg.png`,
      'Mainz':               `${ger}/1.FSV Mainz 05.png`,
      'Union Berlin':        `${ger}/1.FC Union Berlin.png`,
      'Köln':                `${ger}/1.FC Köln.png`,
      'Gladbach':            `${ger}/Borussia Mönchengladbach.png`,
      'Borussia Mönchengladbach': `${ger}/Borussia Mönchengladbach.png`,
      'Schalke 04':          `${ger}/FC Schalke 04.png`,
      'Heidenheim':          `${ger}/1.FC Heidenheim 1846.png`,
      'St Pauli':            `${ger}/FC St. Pauli.png`,
      'Hamburg':             `${ger}/Hamburger SV.png`,

      // ===================== NETHERLANDS - Eredivisie =====================
      'Ajax':               `${ned}/Ajax Amsterdam.png`,
      'PSV Eindhoven':      `${ned}/PSV Eindhoven.png`,
      'Feyenoord':          `${ned}/Feyenoord Rotterdam.png`,
      'AZ Alkmaar':         `${ned}/AZ Alkmaar.png`,
      'Twente':             `${ned}/Twente Enschede FC.png`,
      'Utrecht':            `${ned}/FC Utrecht.png`,
      'Heerenveen':         `${ned}/SC Heerenveen.png`,
      'Heracles':           `${ned}/Heracles Almelo.png`,
      'Sparta Rotterdam':   `${ned}/Sparta Rotterdam.png`,
      'Volendam':           `${ned}/FC Volendam.png`,
      'Excelsior':          `${ned}/Excelsior Rotterdam.png`,
      'Go Ahead Eagles':    `${ned}/Go Ahead Eagles.png`,
      'Nijmegen':           `${ned}/NEC Nijmegen.png`,
      'Zwolle':             `${ned}/PEC Zwolle.png`,
      'Groningen':          `${ned}/FC Groningen.png`,
      'For Sittard':        `${ned}/Fortuna Sittard.png`,
      'Almere City':        `${ned}/Almere City FC.png`,
      'Waalwijk':           `${ned}/RKC Waalwijk.png`,
      'Vitesse':            `${ned}/Vitesse.png`,

      // ===================== POLAND - Ekstraklasa =====================
      'Cracovia':           `${pol}/Cracovia.png`,
      'Gornik Zabrze':      `${pol}/Górnik Zabrze.png`,
      'Jagiellonia':        `${pol}/Jagiellonia Bialystok.png`,
      'Korona Kielce':      `${pol}/Korona Kielce.png`,
      'Lech Poznan':        `${pol}/Lech Poznan.png`,
      'Legia':              `${pol}/Legia Warszawa.png`,
      'Piast Gliwice':      `${pol}/Piast Gliwice.png`,
      'Pogon Szczecin':     `${pol}/Pogon Szczecin.png`,
      'Radomiak Radom':     `${pol}/Radomiak Radom.png`,
      'Rakow':              `${pol}/Raków Częstochowa.png`,
      'Widzew Lodz':        `${pol}/Widzew Lodz.png`,
      'Zaglebie':           `${pol}/Zaglebie Lubin.png`,

      // ===================== PORTUGAL - Primeira Liga =====================
      'Benfica':            `${por}/SL Benfica.png`,
      'Porto':              `${por}/FC Porto.png`,
      'Sp Lisbon':          `${por}/Sporting CP.png`,
      'Sp Braga':           `${por}/SC Braga.png`,
      'Boavista':           `${por}/Boavista FC.png`,
      'Guimaraes':          `${por}/Vitória SC.png`,
      'Arouca':             `${por}/FC Arouca.png`,
      'Estoril':            `${por}/Estoril Praia.png`,
      'Famalicao':          `${por}/FC Famalicão.png`,
      'Gil Vicente':        `${por}/Gil Vicente FC.png`,
      'Rio Ave':            `${por}/Rio Ave FC.png`,
      'Moreirense':         `${por}/Moreirense FC.png`,

      // ===================== TURKEY - Süper Lig =====================
      'Galatasaray':        `${tur}/Galatasaray.png`,
      'Fenerbahce':         `${tur}/Fenerbahçe.png`,
      'Besiktas':           `${tur}/Beşiktaş JK.png`,
      'Trabzonspor':        `${tur}/Trabzonspor.png`,
      'Antalyaspor':        `${tur}/Antalyaspor.png`,
      'Konyaspor':          `${tur}/Konyaspor.png`,
      'Sivasspor':          `${tur}/Sivasspor.png`,
      'Alanyaspor':         `${tur}/Alanyaspor.png`,
      'Kasimpasa':          `${tur}/Kasımpaşa SK.png`,
      'Kayserispor':        `${tur}/Kayserispor.png`,
      'Rizespor':           `${tur}/Çaykur Rizespor.png`,
      'Samsunspor':         `${tur}/Samsunspor.png`,
      'Gaziantep':          `${tur}/Gaziantep FK.png`,

      // ===================== SWITZERLAND =====================
      'Basel':              `${sui}/FC Basel 1893.png`,
      'Young Boys':         `${sui}/BSC Young Boys.png`,
      'Zurich':             `${sui}/FC Zürich.png`,
      'Lugano':             `${sui}/FC Lugano.png`,
      'Servette':           `${sui}/Servette FC.png`,
      'Luzern':             `${sui}/FC Luzern.png`,
      'St. Gallen':         `${sui}/FC St. Gallen 1879.png`,
      'Grasshoppers':       `${sui}/Grasshopper Club Zürich.png`,
      'Winterthur':         `${sui}/FC Winterthur.png`,
    };
  }

  /**
   * Obtiene la ruta del logo local para un equipo
   */
  getLocalLogoPath(teamName) {
    if (!teamName) return null;
    const map = this.getLocalLogoMap();
    // Buscar coincidencia exacta
    if (map[teamName]) return `${this.basePath}/${map[teamName]}`;
    // Buscar por nombre parcial (case-insensitive)
    const lower = teamName.toLowerCase();
    for (const [key, path] of Object.entries(map)) {
      if (key.toLowerCase() === lower) return `${this.basePath}/${path}`;
    }
    return null;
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
      'Ajax': '#D2122E', 'PSV Eindhoven': '#ED1C24', 'Feyenoord': '#E2001A',
      'Legia': '#005A27', 'Lech Poznan': '#0038A8', 'Cracovia': '#8B0000',
      'Galatasaray': '#FCBF00', 'Fenerbahce': '#FFED00', 'Besiktas': '#000000',
      'Benfica': '#E20E17', 'Porto': '#003893',
    };
    if (colors[teamName]) return colors[teamName];
    // Hash-based color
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
    const localPath = this.getLocalLogoPath(teamName);
    const fallbackSVG = this.getDefaultLogoSVG(teamName, this.getTeamColor(teamName));

    if (localPath && !this.failedLogos.has(teamName)) {
      return `<img src="${localPath}" alt="${teamName}" title="${teamName}"
        class="team-logo team-logo-${size}" width="${px}" height="${px}"
        onerror="this.onerror=null;this.src='${fallbackSVG}';window.logoManager&&window.logoManager.failedLogos.add('${teamName.replace(/'/g, "\\'")}')"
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

  /**
   * Obtiene el logo de un equipo por nombre (compatibilidad legacy)
   */
  getTeamLogo(teamName) {
    if (!this.useLogos) return null;
    return this.getLocalLogoPath(teamName);
  }

  /**
   * Crea un elemento HTML con el logo (compatibilidad legacy)
   */
  createLogoElement(teamName, size = '40px') {
    const container = document.createElement('span');
    container.innerHTML = this.getLogoHTML(teamName, 'md');
    return container.firstElementChild;
  }
}

// Hacerlo disponible globalmente
window.LogoManager = LogoManager;
