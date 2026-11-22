/**
 * DATAPACK API SERVER
 * Endpoints para acceder a clubes, competiciones, jugadores y logos
 */

const express = require('express');
const path = require('path');
const datapackManager = require('../modules/datapack');

const router = express.Router();
const DATAPACK_BASE = path.join(__dirname, '../datapack all competitions logos');

/**
 * Inicializar API
 */
async function initDatapackAPI(app) {
  // Asegurar que el datapack esté cargado
  await datapackManager.load();

  // ==================== ENDPOINTS ====================
  
  /**
   * GET /api/datapack/stats
   * Obtener estadísticas generales
   */
  router.get('/stats', (req, res) => {
    res.json(datapackManager.getStats());
  });

  /**
   * GET /api/datapack/clubs/:id
   * Obtener club específico
   */
  router.get('/clubs/:id', (req, res) => {
    const club = datapackManager.getClub(parseInt(req.params.id));
    if (!club) {
      return res.status(404).json({ error: 'Club no encontrado' });
    }
    res.json(club);
  });

  /**
   * GET /api/datapack/clubs/search?q=query
   * Buscar clubes
   */
  router.get('/clubs/search', (req, res) => {
    if (!req.query.q) {
      return res.status(400).json({ error: 'Parámetro q requerido' });
    }
    const results = datapackManager.searchClubs(req.query.q);
    res.json(results);
  });

  /**
   * GET /api/datapack/competitions/:id
   * Obtener competición específica
   */
  router.get('/competitions/:id', (req, res) => {
    const comp = datapackManager.getCompetition(parseInt(req.params.id));
    if (!comp) {
      return res.status(404).json({ error: 'Competición no encontrada' });
    }
    res.json(comp);
  });

  /**
   * GET /api/datapack/competitions
   * Listar todas las competiciones
   */
  router.get('/competitions', (req, res) => {
    res.json({
      count: datapackManager.competitions.length,
      competitions: datapackManager.competitions.map(c => ({
        id: c.id,
        name: c.name,
        logo: c.logoExists ? `/datapack/competition_logos/${c.id}.webp` : null,
        hasAdboards: c.adboards.length > 0
      }))
    });
  });

  /**
   * GET /api/datapack/players/:id
   * Obtener jugador específico
   */
  router.get('/players/:id', (req, res) => {
    const player = datapackManager.getPlayer(parseInt(req.params.id));
    if (!player) {
      return res.status(404).json({ error: 'Jugador no encontrado' });
    }
    res.json(player);
  });

  /**
   * GET /api/datapack/players/search?q=query
   * Buscar jugadores
   */
  router.get('/players/search', (req, res) => {
    if (!req.query.q) {
      return res.status(400).json({ error: 'Parámetro q requerido' });
    }
    const results = datapackManager.searchPlayers(req.query.q);
    res.json({ count: results.length, results });
  });

  /**
   * GET /api/datapack/export
   * Exportar todo para frontend
   */
  router.get('/export', (req, res) => {
    const exported = datapackManager.exportForFrontend();
    res.json(exported);
  });

  // Servir archivos estáticos (logos, adboards)
  app.use('/datapack', express.static(DATAPACK_BASE));

  // Registrar rutas
  app.use('/api/datapack', router);

  console.log('✅ API Datapack inicializada');
  console.log('   📍 GET /api/datapack/stats');
  console.log('   📍 GET /api/datapack/clubs/:id');
  console.log('   📍 GET /api/datapack/clubs/search?q=query');
  console.log('   📍 GET /api/datapack/competitions');
  console.log('   📍 GET /api/datapack/competitions/:id');
  console.log('   📍 GET /api/datapack/players/:id');
  console.log('   📍 GET /api/datapack/players/search?q=query');
  console.log('   📍 GET /api/datapack/export\n');
}

module.exports = { initDatapackAPI, datapackManager };
