/**
 * db.js — Persistencia en PostgreSQL (opcional). Se activa con DATABASE_URL en .env.
 *
 * Tablas:
 *   saves          partidas guardadas (ranuras ilimitadas; estado completo en JSONB)
 *   game_matches   partidos jugados de cada partida (informe completo)
 *   game_social    publicaciones de la red social de cada partida, con las respuestas de los hinchas
 *   ai_outputs     todo lo que genera la IA, fila a fila (comentarios, prensa, crónicas, portadas, perfiles…)
 *   ai_files       copia de los archivos de la IA (banco de comentarios, perfiles por club…)
 *   leagues / teams / players   datos maestros (tools/db_seed.js)
 */
let Pool;
try { ({ Pool } = require('pg')); } catch { Pool = null; }

let pool = null;
let status = { enabled: false, reason: 'sin DATABASE_URL' };

const SCHEMA = `
CREATE TABLE IF NOT EXISTS saves (
  slot INTEGER PRIMARY KEY,
  name TEXT,
  metadata JSONB,
  state JSONB NOT NULL,
  size_bytes INTEGER,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE saves ADD COLUMN IF NOT EXISTS title TEXT;
CREATE TABLE IF NOT EXISTS save_history (
  id BIGSERIAL PRIMARY KEY,
  slot INTEGER NOT NULL,
  label TEXT,
  metadata JSONB,
  state JSONB NOT NULL,
  size_bytes INTEGER,
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS save_history_slot ON save_history (slot, created_at DESC);
CREATE TABLE IF NOT EXISTS game_matches (
  slot INTEGER NOT NULL,
  match_key TEXT NOT NULL,
  season INTEGER, week INTEGER, competition TEXT,
  home TEXT, away TEXT, home_goals INTEGER, away_goals INTEGER,
  data JSONB,
  PRIMARY KEY (slot, match_key)
);
CREATE TABLE IF NOT EXISTS game_social (
  slot INTEGER NOT NULL,
  post_id INTEGER NOT NULL,
  season INTEGER, week INTEGER,
  author TEXT, kind TEXT, text TEXT,
  likes INTEGER, replies JSONB, data JSONB,
  PRIMARY KEY (slot, post_id)
);
CREATE TABLE IF NOT EXISTS ai_outputs (
  id BIGSERIAL PRIMARY KEY,
  kind TEXT NOT NULL,
  club TEXT,
  payload JSONB,
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_outputs_kind ON ai_outputs (kind, created_at);
CREATE TABLE IF NOT EXISTS ai_files (
  name TEXT PRIMARY KEY,
  data JSONB,
  updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS leagues (
  id TEXT PRIMARY KEY, name TEXT, country TEXT, tier INTEGER, data JSONB
);
CREATE TABLE IF NOT EXISTS teams (
  id TEXT PRIMARY KEY, league_id TEXT, name TEXT, club_id INTEGER, reputation INTEGER, data JSONB
);
CREATE TABLE IF NOT EXISTS players (
  team_id TEXT NOT NULL, idx INTEGER NOT NULL,
  name TEXT, position TEXT, age INTEGER, overall INTEGER, potential INTEGER, nat TEXT, data JSONB,
  PRIMARY KEY (team_id, idx)
);
`;

async function initDB() {
  if (!process.env.DATABASE_URL) return status;
  if (!Pool) { status = { enabled: false, reason: 'falta el paquete pg (npm install pg)' }; return status; }
  try {
    pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 6 });
    await pool.query(SCHEMA);
    status = { enabled: true };
  } catch (e) {
    status = { enabled: false, reason: e.code === 'ECONNREFUSED' ? 'no se puede conectar con el servidor de base de datos' : e.message.split('\n')[0] };
    pool = null;
  }
  return status;
}
const enabled = () => !!pool;

/** Guarda una partida y extrae partidos y publicaciones a sus tablas. */
async function saveGame(slot, state) {
  const json = JSON.stringify(state);
  const meta = state.metadata || {};
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO saves (slot, name, metadata, state, size_bytes, updated_at) VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (slot) DO UPDATE SET name = EXCLUDED.name, metadata = EXCLUDED.metadata, state = EXCLUDED.state, size_bytes = EXCLUDED.size_bytes, updated_at = now()`,
      [slot, `${meta.managerName || ''} · ${meta.teamName || meta.selectedTeamId || ''}`, meta, json, json.length]);
    const teamName = id => state.teams?.[id]?.name || id;
    for (const r of Object.values(state.reports || {})) {
      await client.query(
        `INSERT INTO game_matches (slot, match_key, season, week, competition, home, away, home_goals, away_goals, data)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (slot, match_key) DO UPDATE SET data = EXCLUDED.data, home_goals = EXCLUDED.home_goals, away_goals = EXCLUDED.away_goals`,
        [slot, String(r.key), state.season, r.week ?? null, r.compName || r.comp || null, teamName(r.h), teamName(r.a), r.hg, r.ag, JSON.stringify(r)]);
    }
    for (const p of state.social || []) {
      await client.query(
        `INSERT INTO game_social (slot, post_id, season, week, author, kind, text, likes, replies, data)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (slot, post_id) DO UPDATE SET likes = EXCLUDED.likes, replies = EXCLUDED.replies, data = EXCLUDED.data`,
        [slot, p.id, p.s ?? state.season, p.w ?? null, p.author || null, p.kind || null, p.text || null, p.likes || 0, JSON.stringify(p.replies || []), JSON.stringify(p)]);
    }
    // copia de seguridad: una cada 20 minutos de juego o al cambiar de temporada (se guardan las 8 últimas)
    const last = await client.query('SELECT created_at, metadata FROM save_history WHERE slot = $1 ORDER BY created_at DESC LIMIT 1', [slot]);
    const prev = last.rows[0];
    if (!prev || Date.now() - new Date(prev.created_at).getTime() > 20 * 60e3 || prev.metadata?.season !== meta.season) {
      await client.query('INSERT INTO save_history (slot, label, metadata, state, size_bytes) VALUES ($1, $2, $3, $4, $5)',
        [slot, `Temporada ${meta.season ?? state.season} · jornada ${meta.gameweek ?? '?'}`, meta, json, json.length]);
      await client.query('DELETE FROM save_history WHERE slot = $1 AND id NOT IN (SELECT id FROM save_history WHERE slot = $1 ORDER BY created_at DESC LIMIT 8)', [slot]);
    }
    await client.query('COMMIT');
    return { ok: true, size: json.length };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

async function listSaves() {
  const r = await pool.query(`SELECT s.slot, s.metadata, s.size_bytes, s.updated_at, s.title,
      (SELECT count(*) FROM save_history h WHERE h.slot = s.slot)::int AS backups,
      (SELECT count(*) FROM game_matches m WHERE m.slot = s.slot)::int AS matches
    FROM saves s ORDER BY s.updated_at DESC`);
  return r.rows.map(x => ({ slotNumber: x.slot, ...(x.metadata || {}), title: x.title, sizeBytes: x.size_bytes, updatedAt: x.updated_at, backups: x.backups, matches: x.matches }));
}
async function loadGame(slot) {
  const r = await pool.query('SELECT state FROM saves WHERE slot = $1', [slot]);
  return r.rows[0]?.state || null;
}
async function dbStats() {
  const q = async sql => (await pool.query(sql)).rows[0];
  const [saves, matches, social, ai, leagues, teams, players] = await Promise.all([
    q('SELECT count(*)::int n, coalesce(sum(size_bytes),0)::bigint b FROM saves'), q('SELECT count(*)::int n FROM game_matches'), q('SELECT count(*)::int n FROM game_social'),
    q('SELECT count(*)::int n FROM ai_outputs'), q('SELECT count(*)::int n FROM leagues'), q('SELECT count(*)::int n FROM teams'), q('SELECT count(*)::int n FROM players')]);
  return { saves: saves.n, bytes: Number(saves.b), matches: matches.n, social: social.n, ai: ai.n, leagues: leagues.n, teams: teams.n, players: players.n };
}
async function deleteGame(slot) {
  await pool.query('DELETE FROM save_history WHERE slot = $1', [slot]);
  await pool.query('DELETE FROM game_matches WHERE slot = $1', [slot]);
  await pool.query('DELETE FROM game_social WHERE slot = $1', [slot]);
  await pool.query('DELETE FROM saves WHERE slot = $1', [slot]);
}

/** Registro de lo que genera la IA (no bloquea: si falla, solo avisa en consola). */
function recordAI(kind, club, payload) {
  if (!pool) return;
  pool.query('INSERT INTO ai_outputs (kind, club, payload) VALUES ($1, $2, $3)', [kind, club || null, JSON.stringify(payload)])
    .catch(e => console.warn('BD (ai_outputs):', e.message));
}
function storeFile(name, data) {
  if (!pool) return;
  pool.query(`INSERT INTO ai_files (name, data, updated_at) VALUES ($1, $2, now()) ON CONFLICT (name) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`, [name, JSON.stringify(data)])
    .catch(e => console.warn('BD (ai_files):', e.message));
}

function registerRoutes(app, express) {
  const big = express.json({ limit: '200mb' });
  app.get('/api/db/status', (req, res) => res.json(status));
  const guard = (req, res, next) => (pool ? next() : res.status(503).json({ error: 'Base de datos no disponible', reason: status.reason }));
  app.get('/api/saves', guard, async (req, res) => {
    try { res.json(await listSaves()); } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.get('/api/saves/:slot', guard, async (req, res) => {
    try {
      const st = await loadGame(+req.params.slot);
      if (!st) return res.status(404).json({ error: 'Ranura vacía' });
      res.json(st);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.put('/api/saves/:slot', guard, big, async (req, res) => {
    const slot = +req.params.slot;
    if (!(slot >= 1 && slot <= 100000) || !req.body?.state) return res.status(400).json({ error: 'Datos de guardado no válidos' });
    try { res.json(await saveGame(slot, req.body.state)); } catch (e) { console.error('BD guardado:', e.message); res.status(500).json({ error: e.message }); }
  });
  app.get('/api/db/stats', guard, async (req, res) => { try { res.json(await dbStats()); } catch (e) { res.status(500).json({ error: e.message }); } });
  app.get('/api/saves/:slot/history', guard, async (req, res) => {
    try {
      const r = await pool.query('SELECT id, label, metadata, size_bytes, created_at FROM save_history WHERE slot = $1 ORDER BY created_at DESC', [+req.params.slot]);
      res.json(r.rows);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.post('/api/saves/:slot/restore/:id', guard, async (req, res) => {
    try {
      const r = await pool.query('SELECT state FROM save_history WHERE slot = $1 AND id = $2', [+req.params.slot, +req.params.id]);
      if (!r.rows[0]) return res.status(404).json({ error: 'Copia no encontrada' });
      await saveGame(+req.params.slot, r.rows[0].state);
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.put('/api/saves/:slot/title', guard, express.json(), async (req, res) => {
    try { await pool.query('UPDATE saves SET title = $2 WHERE slot = $1', [+req.params.slot, String(req.body?.title || '').slice(0, 60) || null]); res.json({ ok: true }); } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.post('/api/saves/:slot/copy/:to', guard, async (req, res) => {
    try {
      const st = await loadGame(+req.params.slot);
      if (!st) return res.status(404).json({ error: 'Ranura vacía' });
      await saveGame(+req.params.to, st);
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.delete('/api/saves/:slot', guard, async (req, res) => {
    try { await deleteGame(+req.params.slot); res.json({ ok: true }); } catch (e) { res.status(500).json({ error: e.message }); }
  });
}

module.exports = { initDB, registerRoutes, enabled, recordAI, storeFile, getPool: () => pool, status: () => status };
