/**
 * ai-social.js — Comentarios de redes sociales generados con IA (OpenAI).
 *
 * Opcional: solo se activa si el servidor arranca con OPENAI_API_KEY (por ejemplo en un
 * archivo .env, que está en .gitignore). La clave nunca se envía al navegador.
 * Todo lo generado se guarda en data/ai/ para reutilizarlo sin volver a llamar a la API.
 *
 * Endpoints:
 *   GET  /api/ai/status            → { enabled, model }
 *   POST /api/ai/personas          → crea el elenco de perfiles de un club
 *   POST /api/ai/comments          → comentarios de varios perfiles para una publicación
 *   GET  /api/ai/bank              → comentarios guardados (para reutilizar sin IA)
 */
const fs = require('fs');
const path = require('path');
const P = require('./ai-prompts');

let OpenAI = null;
try { ({ OpenAI } = require('openai')); } catch { /* SDK no instalado: IA desactivada */ }

const MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const DATA_DIR = path.join(__dirname, '../../data/ai');
const BANK_FILE = path.join(DATA_DIR, 'comment-bank.json');
const MAX_BANK = 8000;

const TYPES = ['fan', 'ultra', 'angry', 'hater', 'troll', 'rival', 'press', 'analyst', 'nostalgic', 'bot', 'neutral', 'influencer', 'meme', 'tipster', 'legend', 'family', 'kid'];

let client = null;
let disabledReason = null;
function getClient() {
  if (disabledReason) return null;
  if (!OpenAI) { disabledReason = 'El paquete openai no está instalado.'; return null; }
  if (!process.env.OPENAI_API_KEY) { disabledReason = 'Falta OPENAI_API_KEY en el entorno del servidor.'; return null; }
  if (!client) client = new OpenAI(); // lee OPENAI_API_KEY del entorno
  return client;
}

function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJSON(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 1));
  try { require('./db').storeFile(path.basename(file), data); } catch (e) { /* base de datos opcional */ }
}
const safeName = s => String(s || 'club').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').slice(0, 40);

/** Llamada con salida JSON validada por esquema (structured outputs). */
async function jsonCall(system, user, name, schema) {
  const c = getClient();
  if (!c) throw Object.assign(new Error(disabledReason), { status: 503 });
  const res = await c.chat.completions.create({
    model: MODEL,
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    response_format: { type: 'json_schema', json_schema: { name, strict: true, schema } },
  });
  const msg = res.choices?.[0]?.message;
  if (!msg) throw new Error('Respuesta vacía de la IA');
  if (msg.refusal) throw Object.assign(new Error(`La IA rechazó la petición: ${msg.refusal}`), { status: 422 });
  return JSON.parse(msg.content);
}

function apiError(res, err) {
  // Errores tipados del SDK: de más específico a más general
  if (OpenAI && err instanceof OpenAI.AuthenticationError) {
    disabledReason = 'La clave de OpenAI no es válida.';
    return res.status(401).json({ error: disabledReason });
  }
  if (OpenAI && err instanceof OpenAI.RateLimitError) return res.status(429).json({ error: 'Límite de uso de la API alcanzado. Inténtalo más tarde.' });
  if (OpenAI && err instanceof OpenAI.APIConnectionError) return res.status(502).json({ error: 'No se pudo conectar con OpenAI.' });
  if (OpenAI && err instanceof OpenAI.APIError) return res.status(err.status || 500).json({ error: err.message });
  return res.status(err.status || 500).json({ error: err.message || 'Error de la IA' });
}

const PERSONA_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['personas'],
  properties: {
    personas: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'handle', 'type', 'personality', 'style', 'attitude', 'avatar'],
        properties: {
          name: { type: 'string', description: 'Nombre visible del perfil' },
          handle: { type: 'string', description: 'Usuario sin @, estilo red social' },
          type: { type: 'string', enum: TYPES },
          personality: { type: 'string', description: 'Quién es y cómo piensa, 1 frase' },
          style: { type: 'string', description: 'Cómo escribe: emojis, mayúsculas, jerga, faltas, longitud' },
          attitude: { type: 'integer', description: 'Actitud hacia el club de -100 (lo odia) a 100 (lo adora)' },
          avatar: { type: 'string', description: 'Un emoji que represente al perfil' },
        },
      },
    },
  },
};

const COMMENTS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['comments', 'reaction'],
  properties: {
    comments: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['personaId', 'text', 'likes'],
        properties: {
          personaId: { type: 'string' },
          text: { type: 'string' },
          likes: { type: 'integer', description: 'Me gusta estimados que recibiría el comentario' },
        },
      },
    },
    reaction: {
      type: 'object',
      additionalProperties: false,
      required: ['sentiment', 'controversy', 'summary'],
      properties: {
        sentiment: { type: 'number', description: 'Recepción global de la publicación, de -1 (muy mala) a 1 (muy buena)' },
        controversy: { type: 'number', description: 'Polémica generada, de 0 a 1' },
        summary: { type: 'string', description: 'Una frase resumiendo cómo reaccionó la gente' },
      },
    },
  },
};

const RULES = P.RULES;

// Situaciones para ampliar el banco de respuestas (abanico)
const SITUATIONS = {
  victoria: 'el equipo acaba de ganar', derrota: 'el equipo acaba de perder', empate: 'el equipo acaba de empatar',
  goleada_favor: 'el equipo ganó por goleada', goleada_contra: 'el equipo perdió por goleada',
  fichaje: 'el club anuncia un fichaje ({jugador})', rumor: 'rumor de venta de una figura ({jugador})',
  lesion: 'se lesiona una figura del equipo ({jugador})', racha_buena: 'el equipo encadena varias victorias',
  racha_mala: 'el equipo encadena varias derrotas', titulo: 'el club gana un título', eliminacion: 'el club queda eliminado de una copa',
  arbitro: 'polémica arbitral en el último partido', entradas: 'el club sube el precio de las entradas',
  previa: 'se acerca el próximo partido contra {rival}', cantera: 'debuta un canterano', club: 'publicación genérica del club en redes',
  entrenador: 'debate sobre el trabajo del entrenador ({entrenador})',
  venta: 'el club vende a una figura ({jugador}) a {rival}', oferta: 'llega una oferta de {rival} por una figura del club ({jugador})',
  rumor_fichaje: 'se filtra que el club negocia el fichaje de {jugador} ({rival})', mercado: 'fichaje de otro club: {jugador} se va de {rival} a {club}',
  destitucion: 'un club destituye a su entrenador ({entrenador})', estadistica: 'un dato o récord llamativo de {jugador} o de {club}',
};
const MOOD_OF = { victoria: 'W', goleada_favor: 'W', racha_buena: 'W', titulo: 'W', derrota: 'L', goleada_contra: 'L', racha_mala: 'L', eliminacion: 'L', empate: 'D' };

/** Convierte nombres concretos (jugador, clubes, entrenador) en huecos {jugador} {club} {rival} {entrenador}. */
function templatize(text, subject = {}) {
  let t = text, template = false;
  const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const swap = (name, slot) => {
    if (!name || name.length < 3) return;
    const parts = [name, name.split(' ').slice(-1)[0]].filter((x, i, a) => x.length >= 4 && a.indexOf(x) === i);
    for (const n of parts) { const re = new RegExp(`(^|[^\\p{L}])${esc(n)}(?=$|[^\\p{L}])`, 'giu'); if (re.test(t)) { t = t.replace(re, `$1{${slot}}`); template = true; } }
  };
  swap(subject.jugador, 'jugador'); swap(subject.entrenador, 'entrenador'); swap(subject.rival, 'rival'); swap(subject.club, 'club');
  return { text: t, template };
}

const BANK_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['items'],
  properties: { items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['type', 'text'],
    properties: { type: { type: 'string', enum: TYPES }, text: { type: 'string' } } } } },
};

function initAISocial(app) {
  // registro en la base de datos de todo lo que responde la IA (si DATABASE_URL está configurada)
  app.use('/api/ai', (req, res, next) => {
    if (req.method !== 'POST') return next();
    const orig = res.json.bind(res);
    res.json = body => {
      try {
        if (res.statusCode < 400) {
          const b = req.body || {};
          const ctx = {};
          for (const k of ['club', 'post', 'comment', 'reply', 'phase', 'question', 'answer', 'situation', 'situations', 'tone', 'country', 'league']) if (b[k] !== undefined) ctx[k] = b[k];
          require('./db').recordAI(req.path.replace(/^\//, '').replace(/\//g, '-') || 'ai', b.club, { request: ctx, response: body });
        }
      } catch (e) { /* base de datos opcional */ }
      return orig(body);
    };
    next();
  });

  const express = require('express');
  const json = express.json({ limit: '200kb' });

  app.get('/api/ai/status', (req, res) => {
    getClient();
    res.json({ enabled: !disabledReason, model: MODEL, reason: disabledReason });
  });

  app.get('/api/ai/bank', (req, res) => {
    const bank = readJSON(BANK_FILE, []);
    res.json({ entries: req.query.club ? bank.filter(e => !e.club || e.club === req.query.club) : bank });
  });

  app.get('/api/ai/bank/stats', (req, res) => {
    const bank = readJSON(BANK_FILE, []);
    const byType = {}, bySit = {};
    for (const e of bank) { byType[e.type] = (byType[e.type] || 0) + 1; const k = e.situation || e.mood || 'X'; bySit[k] = (bySit[k] || 0) + 1; }
    res.json({ total: bank.length, byType, bySituation: bySit, situations: Object.keys(SITUATIONS) });
  });

  /** Genera en bloque un abanico de comentarios-plantilla para una situación y todos los tipos. */
  app.post('/api/ai/bank/expand', json, async (req, res) => {
    const { situation, country = '', league = '', perType = 4 } = req.body || {};
    if (!SITUATIONS[situation]) return res.status(400).json({ error: 'Situación desconocida', situations: Object.keys(SITUATIONS) });
    try {
      const out = await jsonCall(P.BANK_SYSTEM, P.bankUser({ situationText: SITUATIONS[situation], country, league, perType, types: TYPES }), 'bank', BANK_SCHEMA);
      // si el modelo se quedó corto con algunos tipos, segunda pasada solo para esos
      const count = {}; out.items.forEach(it => { count[it.type] = (count[it.type] || 0) + 1; });
      const missing = TYPES.filter(t => (count[t] || 0) < Math.ceil(perType / 2));
      if (missing.length) {
        const extra = await jsonCall(P.BANK_SYSTEM, P.bankUser({ situationText: SITUATIONS[situation], country, league, perType, types: missing }), 'bank', BANK_SCHEMA);
        out.items.push(...extra.items.filter(it => missing.includes(it.type)));
      }
      const bank = readJSON(BANK_FILE, []);
      const seen = new Set(bank.map(e => e.text));
      const added = [];
      for (const it of out.items) {
        const text = String(it.text).slice(0, 280);
        if (seen.has(text)) continue;
        seen.add(text);
        added.push({ type: it.type, situation, mood: MOOD_OF[situation] || 'X', kind: 'any', text, template: /\{(club|jugador|rival|entrenador)\}/.test(text), at: Date.now() });
      }
      writeJSON(BANK_FILE, bank.concat(added).slice(-MAX_BANK));
      res.json({ added: added.length, entries: added });
    } catch (err) { apiError(res, err); }
  });

  const PRESS_FILE = path.join(DATA_DIR, 'press-bank.json');
  const saveTo = (file, item, max = 2000) => {
    const arr = readJSON(file, []); arr.push({ ...item, at: Date.now() }); writeJSON(file, arr.slice(-max));
  };

  /** El perfil al que respondió el club contesta (y quizá otros se meten). */
  app.post('/api/ai/thread', json, async (req, res) => {
    const { club, context = {}, post, comment, reply, others = [] } = req.body || {};
    if (!club || !comment?.id || !reply) return res.status(400).json({ error: 'Faltan datos del hilo' });
    const roster = others.slice(0, 8).map(p => `- id=${p.id} | @${p.handle} | ${p.type} | actitud ${p.attitude} | ${p.personality || ''}`).join('\n') || '(nadie más)';
    try {
      const out = await jsonCall(P.THREAD_SYSTEM, P.threadUser({ club, context, post, comment, reply, others: roster }), 'thread', {
        type: 'object', additionalProperties: false, required: ['replies', 'attitudeDelta', 'sentiment', 'controversy', 'summary'],
        properties: {
          replies: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['personaId', 'text', 'likes'], properties: { personaId: { type: 'string' }, text: { type: 'string' }, likes: { type: 'integer' } } } },
          attitudeDelta: { type: 'integer' }, sentiment: { type: 'number' }, controversy: { type: 'number' }, summary: { type: 'string' },
        },
      });
      const ids = new Set([comment.id, ...others.map(o => o.id)]);
      out.replies = out.replies.filter(r => ids.has(r.personaId)).map(r => ({ ...r, text: r.text.slice(0, 280) }));
      const bank = readJSON(BANK_FILE, []);
      for (const r of out.replies) bank.push({ type: r.personaId === comment.id ? comment.type : (others.find(o => o.id === r.personaId)?.type || 'neutral'), situation: 'respuesta', mood: 'X', kind: 'thread', text: r.text, club, at: Date.now() });
      writeJSON(BANK_FILE, bank.slice(-MAX_BANK));
      res.json(out);
    } catch (err) { apiError(res, err); }
  });

  /** Preguntas de rueda de prensa con respuestas sugeridas. */
  app.post('/api/ai/press', json, async (req, res) => {
    const { club, phase = 'pre', context = {}, players = [] } = req.body || {};
    if (!club) return res.status(400).json({ error: 'Falta el club' });
    try {
      const out = await jsonCall(P.PRESS_SYSTEM, P.pressQuestionsUser({ club, phase, context, players }), 'press', {
        type: 'object', additionalProperties: false, required: ['questions'],
        properties: { questions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['journalist', 'q', 'player', 'answers'],
          properties: { journalist: { type: 'string' }, q: { type: 'string' }, player: { type: 'string', description: 'Nombre exacto del jugador aludido o cadena vacía' },
            answers: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['t', 'tone'], properties: { t: { type: 'string' }, tone: { type: 'string' } } } } } } } },
      });
      out.questions = out.questions.slice(0, 3);
      saveTo(PRESS_FILE, { club, phase, questions: out.questions });
      res.json(out);
    } catch (err) { apiError(res, err); }
  });

  /** Valora una respuesta (sugerida o escrita) del entrenador. */
  app.post('/api/ai/press/evaluate', json, async (req, res) => {
    const { club, context = {}, question, answer, player } = req.body || {};
    if (!club || !question || !answer) return res.status(400).json({ error: 'Faltan la pregunta o la respuesta' });
    try {
      const out = await jsonCall(P.PRESS_SYSTEM, P.pressEvalUser({ club, context, question, answer: String(answer).slice(0, 500), player }), 'press_eval', {
        type: 'object', additionalProperties: false, required: ['team', 'player', 'fans', 'board', 'rival', 'headline'],
        properties: { team: { type: 'number' }, player: { type: 'number' }, fans: { type: 'number' }, board: { type: 'number' }, rival: { type: 'boolean' }, headline: { type: 'string' } },
      });
      const clampN = (v, m) => Math.max(-m, Math.min(m, +v || 0));
      const effects = { team: clampN(out.team, 5), player: clampN(out.player, 10), fans: clampN(out.fans, 5), board: clampN(out.board, 5), rival: !!out.rival, headline: String(out.headline).slice(0, 140) };
      saveTo(PRESS_FILE, { club, question, answer, effects });
      res.json(effects);
    } catch (err) { apiError(res, err); }
  });

  /** Recorta un texto al último final de frase dentro del límite. */
  const cutSentence = (t, max) => { if (t.length <= max) return t; const c = t.slice(0, max); const i = c.lastIndexOf('.'); return i > max * 0.5 ? c.slice(0, i + 1) : c.trimEnd() + '…'; };

  /** Feed semanal: varias publicaciones de distintas cuentas, cada una con comentarios. */
  app.post('/api/ai/feed', json, async (req, res) => {
    const { club, context = {}, events = [], accounts = [], names = [], count = 5 } = req.body || {};
    if (!club || accounts.length < 4) return res.status(400).json({ error: 'Faltan cuentas para el feed' });
    const SIT = ['victoria', 'derrota', 'empate', 'fichaje', 'rumor', 'lesion', 'racha_buena', 'racha_mala', 'previa', 'entrenador', 'mercado', 'estadistica', 'club'];
    try {
      const out = await jsonCall(P.FEED_SYSTEM, P.feedUser({ club, context, events: events.slice(0, 14), accounts: accounts.slice(0, 24), count: Math.min(6, Math.max(2, count)) }), 'feed', {
        type: 'object', additionalProperties: false, required: ['posts'],
        properties: { posts: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['authorId', 'text', 'situation', 'comments'],
          properties: { authorId: { type: 'string' }, text: { type: 'string' }, situation: { type: 'string', enum: SIT },
            comments: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['personaId', 'text', 'likes'], properties: { personaId: { type: 'string' }, text: { type: 'string' }, likes: { type: 'integer' } } } } } } } },
      });
      const byId = Object.fromEntries(accounts.map(a => [a.id, a]));
      const posts = out.posts.filter(p => byId[p.authorId]).map(p => ({ ...p, text: p.text.slice(0, 280), comments: p.comments.filter(c => byId[c.personaId] && c.personaId !== p.authorId).map(c => ({ ...c, text: c.text.slice(0, 280), likes: Math.max(0, c.likes | 0) })) }));
      // al banco: publicaciones (kind 'post') y comentarios, por tema y con nombres convertidos en huecos
      const subject = { club, entrenador: context.manager, jugador: null };
      const bank = readJSON(BANK_FILE, []);
      const tpl = t => { let x = templatize(t, subject); for (const n of names) { const r = templatize(x.text, { jugador: n }); if (r.template) x = { text: r.text, template: true }; } return x; };
      for (const p of posts) {
        const a = byId[p.authorId], t = tpl(p.text);
        bank.push({ type: a.type, kind: 'post', situation: p.situation, text: t.text, template: t.template, club: t.template ? null : club, at: Date.now() });
        for (const c of p.comments) { const ct = tpl(c.text); bank.push({ type: byId[c.personaId].type, kind: 'comment', situation: p.situation, text: ct.text, template: ct.template, club: ct.template ? null : club, at: Date.now() }); }
      }
      writeJSON(BANK_FILE, bank.slice(-MAX_BANK));
      res.json({ posts });
    } catch (err) { apiError(res, err); }
  });

  /** Portada del diario semanal. */
  app.post('/api/ai/frontpage', json, async (req, res) => {
    const { club, country = '', league = '', items = [] } = req.body || {};
    if (!club || !items.length) return res.status(400).json({ error: 'No hay noticias para la portada' });
    try {
      const out = await jsonCall(P.FRONTPAGE_SYSTEM, P.frontpageUser({ club, country, league, items: items.slice(0, 12) }), 'frontpage', {
        type: 'object', additionalProperties: false, required: ['headline', 'subheadline', 'columns'],
        properties: { headline: { type: 'string' }, subheadline: { type: 'string' },
          columns: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['title', 'body'], properties: { title: { type: 'string' }, body: { type: 'string' } } } } },
      });
      const result = { headline: out.headline.slice(0, 120), subheadline: out.subheadline.slice(0, 200), columns: out.columns.slice(0, 3).map(c => ({ title: c.title.slice(0, 90), body: cutSentence(c.body, 650) })) };
      saveTo(path.join(DATA_DIR, 'frontpages.json'), { club, ...result }, 300);
      res.json(result);
    } catch (err) { apiError(res, err); }
  });

  /** Crónica periodística de un partido. */
  app.post('/api/ai/chronicle', json, async (req, res) => {
    const { club, match } = req.body || {};
    if (!club || !match) return res.status(400).json({ error: 'Faltan datos del partido' });
    try {
      const out = await jsonCall(P.CHRONICLE_SYSTEM, P.chronicleUser({ club, match }), 'chronicle', {
        type: 'object', additionalProperties: false, required: ['headline', 'body'],
        properties: { headline: { type: 'string' }, body: { type: 'string' } },
      });
      const result = { headline: out.headline.slice(0, 120), body: out.body.slice(0, 1200) };
      saveTo(path.join(DATA_DIR, 'chronicles.json'), { club, match: { h: match.home, a: match.away, score: match.score }, ...result }, 500);
      res.json(result);
    } catch (err) { apiError(res, err); }
  });

  app.post('/api/ai/suggest', json, async (req, res) => {
    const { club, context = {}, tone } = req.body || {};
    if (!club) return res.status(400).json({ error: 'Falta el club' });
    try {
      const out = await jsonCall(P.SUGGEST_SYSTEM, P.suggestUser({ club, context, tone }), 'suggestions', {
        type: 'object', additionalProperties: false, required: ['posts'],
        properties: { posts: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['text', 'style'], properties: { text: { type: 'string' }, style: { type: 'string', description: 'emotiva, cercana, atrevida…' } } } } },
      });
      res.json({ posts: out.posts.slice(0, 3).map(p => ({ text: p.text.slice(0, 280), style: p.style })) });
    } catch (err) { apiError(res, err); }
  });

  app.post('/api/ai/personas', json, async (req, res) => {
    const { club, country, league, rivals = [], players = [], exclude = [], types = [], add = false } = req.body || {};
    const count = Math.max(1, Math.min(add ? 10 : 24, +req.body?.count || (add ? 6 : 18)));
    if (!club) return res.status(400).json({ error: 'Falta el club' });
    const cacheFile = path.join(DATA_DIR, `personas-${safeName(club)}.json`);
    const cached = readJSON(cacheFile, null);
    if (add) {
      try {
        const out = await jsonCall(P.PERSONAS_SYSTEM, P.personasUser({ club, country, league, rivals, players, count, exclude, types, add: true }), 'personas', PERSONA_SCHEMA);
        const personas = out.personas.map((p, i) => ({ ...p, id: `ai-${Date.now().toString(36)}-${i}-${safeName(p.handle)}`, attitude: Math.max(-100, Math.min(100, p.attitude)) }));
        writeJSON(cacheFile, [...(cached || []), ...personas]); // se suman a las que ya había
        return res.json({ personas, cached: false, added: true });
      } catch (err) { return apiError(res, err); }
    }
    if (cached && !req.body.refresh) return res.json({ personas: cached, cached: true });
    try {
      const out = await jsonCall(P.PERSONAS_SYSTEM, P.personasUser({ club, country, league, rivals, players, count }), 'personas', PERSONA_SCHEMA);
      const personas = out.personas.map((p, i) => ({ ...p, id: `ai-${i}-${safeName(p.handle)}`, attitude: Math.max(-100, Math.min(100, p.attitude)) }));
      writeJSON(cacheFile, personas);
      res.json({ personas, cached: false });
    } catch (err) { apiError(res, err); }
  });

  app.post('/api/ai/comments', json, async (req, res) => {
    const { club, post, context = {}, personas = [] } = req.body || {};
    if (!club || !post?.text || !personas.length) return res.status(400).json({ error: 'Faltan datos de la publicación o de los perfiles' });
    const roster = personas.slice(0, 12).map(p => `- id=${p.id} | @${p.handle} (${p.name}) | tipo: ${p.type} | actitud hacia el club: ${p.attitude} | ${p.personality} | escribe así: ${p.style}`).join('\n');
    try {
      const out = await jsonCall(P.COMMENTS_SYSTEM, P.commentsUser({ club, post, context, roster }), 'comments', COMMENTS_SCHEMA);
      const byId = Object.fromEntries(personas.map(p => [p.id, p]));
      const comments = out.comments.filter(c => byId[c.personaId]).map(c => ({ ...c, text: c.text.slice(0, 280), likes: Math.max(0, c.likes | 0) }));
      // guardar en el banco para reutilizar sin IA: etiquetado por tema y con los protagonistas convertidos en huecos
      const bank = readJSON(BANK_FILE, []);
      const mood = context.lastResult || 'X';
      const situation = post.situation && SITUATIONS[post.situation] ? post.situation : null;
      for (const c of comments) {
        const { text, template } = templatize(c.text, post.subject);
        bank.push({ type: byId[c.personaId].type, mood, kind: post.kind || 'club', situation, text, template, club: template ? null : club, at: Date.now() });
      }
      writeJSON(BANK_FILE, bank.slice(-MAX_BANK));
      res.json({ comments, reaction: out.reaction });
    } catch (err) { apiError(res, err); }
  });
}

module.exports = { initAISocial };
