#!/usr/bin/env node
/**
 * Asistente para conectar el juego con PostgreSQL.
 *
 *   npm run db:setup
 *
 * Pide host, puerto, usuario, base y contraseña (la contraseña no se muestra al escribir),
 * prueba la conexión, crea la base si no existe, crea las tablas y guarda DATABASE_URL en .env
 * (el resto de líneas de .env no se tocan y la contraseña nunca se imprime).
 * Opcional: carga ligas, equipos y jugadores (tools/db_seed.js).
 */
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { Client } = require('pg');

const ENV = path.join(__dirname, '..', '.env');

function ask(q, def = '', hidden = false) {
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      // ocultar lo que se escribe
      rl._writeToOutput = s => { if (s.includes(q)) rl.output.write(s); else rl.output.write(s.replace(/[^\r\n]/g, '•')); };
    }
    rl.question(`${q}${def ? ` [${def}]` : ''}: `, a => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(a.trim() || def); });
  });
}

function writeEnv(url) {
  let lines = fs.existsSync(ENV) ? fs.readFileSync(ENV, 'utf8').split(/\r?\n/) : [];
  lines = lines.filter(l => !/^\s*DATABASE_URL\s*=/.test(l));
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  lines.push(`DATABASE_URL=${url}`, '');
  fs.writeFileSync(ENV, lines.join('\n'), { mode: 0o600 });
}

(async () => {
  console.log('\n🗄️  Conectar Global Football Manager con PostgreSQL\n');
  if (!process.stdin.isTTY) { console.log('Ejecuta este asistente en una terminal normal: npm run db:setup'); process.exit(1); }
  const host = await ask('Servidor', '127.0.0.1');
  const port = +(await ask('Puerto', '5433'));
  const user = await ask('Usuario', 'postgres');
  const database = await ask('Base de datos', 'global_football_manager');
  const password = await ask('Contraseña (no se mostrará)', '', true);

  // 1) probar la conexión con la base "postgres" y crear la del juego si falta
  const admin = new Client({ host, port, user, password, database: 'postgres', connectionTimeoutMillis: 5000 });
  try {
    await admin.connect();
  } catch (e) {
    console.error(`\n❌ No se pudo conectar: ${e.message.split('\n')[0]}`);
    console.error('   Revisa el usuario y la contraseña (los mismos con los que entras al panel de la base).');
    process.exit(1);
  }
  const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [database]);
  if (!exists.rowCount) {
    await admin.query(`CREATE DATABASE "${database.replace(/"/g, '')}"`);
    console.log(`✅ Base de datos «${database}» creada.`);
  } else console.log(`✅ Conectado. La base «${database}» ya existe.`);
  await admin.end();

  // 2) guardar la conexión en .env (sin mostrarla)
  const url = `postgres://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${encodeURIComponent(database)}`;
  writeEnv(url);
  console.log('✅ DATABASE_URL guardada en .env (la contraseña no se muestra ni se sube a git: .env está en .gitignore).');

  // 3) crear las tablas
  process.env.DATABASE_URL = url;
  const db = require('../src/api/db');
  const st = await db.initDB();
  if (!st.enabled) { console.error('❌ Tablas no creadas:', st.reason); process.exit(1); }
  console.log('✅ Tablas listas: partidas, copias de seguridad, partidos, redes, IA, ligas, equipos y jugadores.');

  // 4) datos maestros (opcional)
  const seed = (await ask('¿Cargar también ligas, equipos y jugadores en la base? (s/n)', 's')).toLowerCase().startsWith('s');
  await db.getPool().end();
  if (seed) {
    const { spawnSync } = require('child_process');
    spawnSync(process.execPath, [path.join(__dirname, 'db_seed.js')], { stdio: 'inherit', env: { ...process.env, DATABASE_URL: url } });
  }
  console.log('\n🎉 Listo. Reinicia el juego (npm start): tus partidas se guardarán en PostgreSQL con ranuras ilimitadas.');
  console.log('   Las partidas que tengas en el navegador se suben solas la primera vez que abras el juego.\n');
})().catch(e => { console.error('❌', e.message); process.exit(1); });
