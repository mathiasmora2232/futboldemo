/**
 * DATAPACK INTEGRATION MODULE
 * Integra CSVs + Logos + Adboards en una estructura optimizada
 * 
 * ✅ 4,110 Clubes con logos
 * ✅ 319 Competiciones con logos
 * ✅ 61,193 Jugadores
 * ✅ Adboards por competición/país/continente
 */

const fs = require('fs').promises;
const path = require('path');
const csv = require('csv-parse/sync');

const DATAPACK_PATH = path.join(__dirname, '../../datapack all competitions logos');

class DatapackManager {
  constructor() {
    this.clubs = [];
    this.competitions = [];
    this.players = [];
    this.clubsMap = new Map(); // ID -> Club
    this.competitionsMap = new Map(); // ID -> Competition
    this.playersMap = new Map(); // ID -> Player
    this.loaded = false;
  }

  /**
   * Cargar todo el datapack en memoria
   */
  async load() {
    if (this.loaded) return;
    
    try {
      console.log('⏳ Cargando datapack...');
      
      // Cargar CSVs
      await this.loadClubs();
      await this.loadCompetitions();
      await this.loadPlayers();
      
      // Vincular logos
      await this.linkLogos();
      
      this.loaded = true;
      console.log('✅ Datapack cargado exitosamente');
      this.printStats();
    } catch (error) {
      console.error('❌ Error cargando datapack:', error.message);
      throw error;
    }
  }

  /**
   * Cargar clubes desde CSV
   */
  async loadClubs() {
    try {
      const filePath = path.join(DATAPACK_PATH, 'clubs.csv');
      const content = await fs.readFile(filePath, 'utf-8');
      const records = csv.parse(content, {
        columns: ['id', 'name'],
        skip_empty_lines: true,
        relax_column_count: true,
        relax: true
      });

      this.clubs = records.map(record => ({
        id: parseInt(record.id),
        name: record.name,
        logo: `club_logos/${record.id}.webp`,
        logoExists: false // Se verifica después
      }));

      records.forEach(record => {
        this.clubsMap.set(parseInt(record.id), this.clubs.find(c => c.id === parseInt(record.id)));
      });

      console.log(`📊 ${this.clubs.length} clubes cargados`);
    } catch (error) {
      console.error('Error cargando clubs:', error.message);
      throw error;
    }
  }

  /**
   * Cargar competiciones desde CSV
   */
  async loadCompetitions() {
    try {
      const filePath = path.join(DATAPACK_PATH, 'competitions.csv');
      const content = await fs.readFile(filePath, 'utf-8');
      const records = csv.parse(content, {
        columns: ['id', 'name'],
        skip_empty_lines: true,
        relax_column_count: true,
        relax: true
      });

      this.competitions = records.map(record => ({
        id: parseInt(record.id),
        name: record.name,
        logo: `competition_logos/${record.id}.webp`,
        logoExists: false,
        adboards: [] // Se cargan después
      }));

      records.forEach(record => {
        this.competitionsMap.set(parseInt(record.id), 
          this.competitions.find(c => c.id === parseInt(record.id)));
      });

      console.log(`🏆 ${this.competitions.length} competiciones cargadas`);
    } catch (error) {
      console.error('Error cargando competitions:', error.message);
      throw error;
    }
  }

  /**
   * Cargar jugadores desde CSV (con timeout)
   */
  async loadPlayers() {
    try {
      const filePath = path.join(DATAPACK_PATH, 'players.csv');
      console.log('⏳ Cargando jugadores (puede tomar unos segundos)...');
      
      const content = await fs.readFile(filePath, 'utf-8');
      
      // Dividir por líneas manualmente para más flexibilidad
      const lines = content.split('\n').filter(line => line.trim());
      
      this.players = lines.map((line, idx) => {
        try {
          const parts = line.split(',');
          if (parts.length < 2) return null;
          
          const id = parseInt(parts[0].trim());
          const name = parts.slice(1).join(',').trim();
          
          if (isNaN(id) || !name) return null;
          
          return { id, name };
        } catch (e) {
          return null;
        }
      }).filter(p => p !== null);

      console.log(`👥 ${this.players.length} jugadores cargados`);
      
      // Actualizar playersMap
      this.players.forEach(player => {
        this.playersMap.set(player.id, player);
      });
    } catch (error) {
      console.warn('⚠️  Error cargando players (continuando sin ellos):', error.message);
      this.players = [];
    }
  }

  /**
   * Verificar existencia de logos y vincularlos
   */
  async linkLogos() {
    console.log('🔗 Vinculando logos...');
    
    // Verificar logos de clubes
    const clubLogosPath = path.join(DATAPACK_PATH, 'club_logos');
    const clubFiles = await fs.readdir(clubLogosPath).catch(() => []);
    const clubFilesSet = new Set(clubFiles.map(f => f.replace('.webp', '')));

    this.clubs.forEach(club => {
      club.logoExists = clubFilesSet.has(String(club.id));
    });

    const clubsWithLogo = this.clubs.filter(c => c.logoExists).length;
    console.log(`✅ ${clubsWithLogo}/${this.clubs.length} clubes con logo`);

    // Verificar logos de competiciones
    const compLogosPath = path.join(DATAPACK_PATH, 'competition_logos');
    const compFiles = await fs.readdir(compLogosPath).catch(() => []);
    const compFilesSet = new Set(compFiles.map(f => f.replace('.webp', '')));

    this.competitions.forEach(comp => {
      comp.logoExists = compFilesSet.has(String(comp.id));
    });

    const compsWithLogo = this.competitions.filter(c => c.logoExists).length;
    console.log(`✅ ${compsWithLogo}/${this.competitions.length} competiciones con logo`);

    // Cargar adboards
    await this.loadAdboards();
  }

  /**
   * Cargar adboards organizados por competición y país
   */
  async loadAdboards() {
    try {
      const adboardsPath = path.join(DATAPACK_PATH, 'adboards');
      const items = await fs.readdir(adboardsPath);

      for (const item of items) {
        const itemPath = path.join(adboardsPath, item);
        const stat = await fs.stat(itemPath);

        if (!stat.isDirectory()) continue;

        // Procesar directorios de competición
        if (item.startsWith('competition-')) {
          const compCode = item.replace('competition-', '');
          const comp = this.competitions.find(c => c.name.includes(compCode) || c.id.toString().includes(compCode));
          
          if (comp) {
            try {
              const adboards = await fs.readdir(itemPath);
              comp.adboards = adboards.map(ab => `adboards/${item}/${ab}`);
            } catch (e) {
              // Ignorar errores de lectura de adboards
            }
          }
        }
      }

      console.log('✅ Adboards vinculados');
    } catch (error) {
      console.warn('⚠️  Advertencia al cargar adboards:', error.message);
    }
  }

  /**
   * Obtener club por ID
   */
  getClub(id) {
    return this.clubsMap.get(id);
  }

  /**
   * Obtener competición por ID
   */
  getCompetition(id) {
    return this.competitionsMap.get(id);
  }

  /**
   * Obtener jugador por ID
   */
  getPlayer(id) {
    return this.playersMap.get(id);
  }

  /**
   * Buscar clubes por nombre
   */
  searchClubs(query) {
    const q = query.toLowerCase();
    return this.clubs.filter(club => 
      club.name.toLowerCase().includes(q)
    ).slice(0, 10);
  }

  /**
   * Buscar jugadores por nombre
   */
  searchPlayers(query) {
    const q = query.toLowerCase();
    return this.players.filter(player => 
      player.name.toLowerCase().includes(q)
    ).slice(0, 10);
  }

  /**
   * Obtener estadísticas del datapack
   */
  getStats() {
    const clubsWithLogo = this.clubs.filter(c => c.logoExists).length;
    const compsWithLogo = this.competitions.filter(c => c.logoExists).length;

    return {
      clubs: this.clubs.length,
      clubsWithLogo,
      competitions: this.competitions.length,
      competitionsWithLogo: compsWithLogo,
      players: this.players.length,
      datapackPath: DATAPACK_PATH,
      coverage: {
        clubs: ((clubsWithLogo / this.clubs.length) * 100).toFixed(1) + '%',
        competitions: ((compsWithLogo / this.competitions.length) * 100).toFixed(1) + '%'
      }
    };
  }

  /**
   * Imprimir estadísticas
   */
  printStats() {
    const stats = this.getStats();
    console.log('\n📈 ESTADÍSTICAS DEL DATAPACK:');
    console.log(`  🏟️  Clubes: ${stats.clubs} (${stats.clubsWithLogo} con logo - ${stats.coverage.clubs})`);
    console.log(`  🏆 Competiciones: ${stats.competitions} (${stats.competitionsWithLogo} con logo - ${stats.coverage.competitions})`);
    console.log(`  👥 Jugadores: ${stats.players}`);
    console.log(`  📁 Ruta: ${stats.datapackPath}\n`);
  }

  /**
   * Exportar datos para uso frontend
   */
  exportForFrontend() {
    return {
      clubs: this.clubs.map(c => ({
        id: c.id,
        name: c.name,
        logo: c.logoExists ? `/datapack/club_logos/${c.id}.webp` : null
      })),
      competitions: this.competitions.map(c => ({
        id: c.id,
        name: c.name,
        logo: c.logoExists ? `/datapack/competition_logos/${c.id}.webp` : null,
        adboards: c.adboards.length > 0
      })),
      stats: this.getStats()
    };
  }
}

// Crear instancia única (Singleton)
const datapackManager = new DatapackManager();

module.exports = datapackManager;
