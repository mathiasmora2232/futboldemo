#!/usr/bin/env node
/**
 * Carga en PostgreSQL los datos maestros: ligas, equipos y jugadores (src/data/leagues.json y players.json).
 * Uso: node --env-file=.env tools/db_seed.js
 */
const fs = require('fs');
const path = require('path');

(async () => {
  if (!process.env.DATABASE_URL) { console.error('Falta DATABASE_URL en .env'); process.exit(1); }
  const db = require('../src/api/db');
  const st = await db.initDB();
  if (!st.enabled) { console.error('Base de datos no disponible:', st.reason); process.exit(1); }
  const pool = db.getPool();
  const root = path.join(__dirname, '..');
  const L = JSON.parse(fs.readFileSync(path.join(root, 'src/data/leagues.json'), 'utf8'));
  const P = JSON.parse(fs.readFileSync(path.join(root, 'src/data/players.json'), 'utf8')).players;
  const client = await pool.connect();
  let nl = 0, nt = 0, np = 0;
  try {
    await client.query('BEGIN');
    await client.query('TRUNCATE players, teams, leagues');
    for (const c of L.continents) for (const co of c.countries) for (const lg of co.leagues) {
      const { teams, ...rest } = lg;
      await client.query('INSERT INTO leagues (id, name, country, tier, data) VALUES ($1,$2,$3,$4,$5)', [lg.id, lg.name, lg.country, lg.tier, JSON.stringify({ ...rest, continent: c.id, countryCode: co.code })]);
      nl++;
      for (const t of teams) {
        await client.query('INSERT INTO teams (id, league_id, name, club_id, reputation, data) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING', [t.id, lg.id, t.name, t.clubId || null, t.reputation || null, JSON.stringify(t)]);
        nt++;
        for (const p of P[t.id] || []) {
          await client.query('INSERT INTO players (team_id, idx, name, position, age, overall, potential, nat, data) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING',
            [t.id, p.id, p.name, p.position, p.age, p.overall, p.potential, p.nat || null, JSON.stringify(p)]);
          np++;
        }
      }
    }
    await client.query('COMMIT');
    console.log(`✅ Cargados: ${nl} ligas, ${nt} equipos, ${np} jugadores`);
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('❌', e.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
})();
