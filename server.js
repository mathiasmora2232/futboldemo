#!/usr/bin/env node

/**
 * 🎮 GLOBAL FOOTBALL MANAGER GAME SERVER
 * 
 * Servidor Express con integración de datapack
 * Sirve frontend + API de datapack
 * 
 * Uso: npm start
 *      node server.js
 *      node server.js --port 3000
 */

const express = require('express');
const path = require('path');
const fs = require('fs');

// ============ CONFIGURACIÓN ============
const PORT = process.env.PORT || process.argv[3] || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const app = express();

// ============ MIDDLEWARE ============
app.use(express.json({ limit: '200mb' }));
app.use(express.urlencoded({ extended: true }));

// Servir archivos estáticos
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.static(path.join(__dirname, '.')));
// Escudos y logos del datapack (usados como /datapack/club_logos/ID.webp)
app.use('/datapack', express.static(path.join(__dirname, 'datapack all competitions logos'), { maxAge: '7d' }));

// ============ DATAPACK API ============
let datapackAPI;

async function initServer() {
  try {
    // Intentar cargar la API del datapack
    try {
      const { initDatapackAPI } = require('./src/api/datapack-api');
      await initDatapackAPI(app);
      console.log('✅ Datapack API cargada exitosamente\n');
    } catch (err) {
      console.warn('⚠️  Datapack API no disponible (ok para desarrollo básico)');
      console.warn(`   ${err.message}\n`);
    }

    // Base de datos PostgreSQL (opcional: requiere DATABASE_URL)
    try {
      const db = require('./src/api/db');
      const st = await db.initDB();
      db.registerRoutes(app, express);
      console.log(st.enabled ? '🗄️  Base de datos: conectada (PostgreSQL)' : `🗄️  Base de datos: desactivada (${st.reason}) · se usa el navegador`);
    } catch (err) {
      console.warn('⚠️  Base de datos no disponible:', err.message);
    }

    // IA para redes sociales (opcional: requiere OPENAI_API_KEY)
    try {
      require('./src/api/ai-social').initAISocial(app);
      console.log(process.env.OPENAI_API_KEY ? '🤖 IA de redes sociales: activada' : '🤖 IA de redes sociales: desactivada (sin OPENAI_API_KEY)');
    } catch (err) {
      console.warn('⚠️  IA de redes sociales no disponible:', err.message);
    }

    // ============ RUTAS PRINCIPALES ============
    
    /**
     * GET /
     * Servir index.html
     */
    app.get('/', (req, res) => {
      res.sendFile(path.join(__dirname, 'index.html'));
    });

    /**
     * GET /health
     * Health check para validar servidor
     */
    app.get('/health', (req, res) => {
      res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        // Estadísticas de datapack si está disponible
        features: {
          datapack: datapackAPI ? '✅' : '❌',
          frontend: '✅'
        }
      });
    });

    /**
     * GET /api/config
     * Obtener configuración del cliente
     */
    app.get('/api/config', (req, res) => {
      res.json({
        apiAvailable: datapackAPI ? true : false,
        version: '1.0.0',
        environment: process.env.NODE_ENV || 'development'
      });
    });

    // ============ MANEJO DE ERRORES ============

    /**
     * 404 Handler
     */
    app.use((req, res) => {
      res.status(404).json({
        error: 'No encontrado',
        path: req.path,
        method: req.method
      });
    });

    /**
     * Error handler global
     */
    app.use((err, req, res, next) => {
      console.error('❌ Error:', err);
      res.status(err.status || 500).json({
        error: err.message || 'Error interno del servidor',
        ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
      });
    });

    // ============ INICIAR SERVIDOR ============
    
    const server = app.listen(PORT, HOST, () => {
      console.log('\n' + '='.repeat(50));
      console.log('🎮 GLOBAL FOOTBALL MANAGER - SERVIDOR');
      console.log('='.repeat(50));
      console.log(`\n📍 URL: http://${HOST}:${PORT}`);
      console.log(`📍 Local: http://localhost:${PORT}`);
      console.log(`\n🛑 Presiona Ctrl+C para detener\n`);
    });

    // ============ GRACEFUL SHUTDOWN ============
    
    const gracefulShutdown = () => {
      console.log('\n\n🛑 Deteniendo servidor...');
      server.close(() => {
        console.log('✅ Servidor detenido');
        process.exit(0);
      });

      // Force shutdown después de 10 segundos
      setTimeout(() => {
        console.log('⚠️  Forzando cierre...');
        process.exit(1);
      }, 10000);
    };

    process.on('SIGTERM', gracefulShutdown);
    process.on('SIGINT', gracefulShutdown);

  } catch (error) {
    console.error('❌ Error fatal al iniciar servidor:', error);
    process.exit(1);
  }
}

// Iniciar servidor
initServer().catch(error => {
  console.error('❌ Error inicializando servidor:', error);
  process.exit(1);
});

module.exports = app;
