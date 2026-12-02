/**
 * SaveSystem.js
 * Guardado de partidas con tres modos, del mejor al más simple:
 *  1. Base de datos PostgreSQL del servidor (src/api/db.js): ranuras ilimitadas y copias de seguridad.
 *  2. IndexedDB del navegador: ranuras ilimitadas, cientos de MB, copias de seguridad locales.
 *  3. localStorage (último recurso): 3 ranuras.
 * Además: renombrar, duplicar, exportar a archivo e importar desde archivo.
 */

const IDB_NAME = 'gfm', IDB_VER = 1;

function idbOpen() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('Sin IndexedDB'));
    const rq = indexedDB.open(IDB_NAME, IDB_VER);
    rq.onupgradeneeded = () => {
      const db = rq.result;
      if (!db.objectStoreNames.contains('saves')) db.createObjectStore('saves', { keyPath: 'slot' });
      if (!db.objectStoreNames.contains('history')) db.createObjectStore('history', { keyPath: 'id', autoIncrement: true }).createIndex('slot', 'slot');
    };
    rq.onsuccess = () => resolve(rq.result);
    rq.onerror = () => reject(rq.error);
  });
}
const idbReq = rq => new Promise((res, rej) => { rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); });

class SaveSystem {
  constructor() {
    this.SAVE_SLOTS = 3;
    this.STORAGE_KEY = 'gfm_save_';
    this.METADATA_KEY = 'gfm_metadata_';
    this.mode = 'local';      // 'remote' | 'idb' | 'local'
    this.remote = false;
    this.list = [];           // metadatos de las ranuras (modos remote e idb)
    this.pending = {};
    this.timers = {};
    this.lastError = null;
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => this.flush());
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.flush(); });
    }
  }

  get unlimited() { return this.mode !== 'local'; }
  get modeLabel() {
    return this.mode === 'remote' ? '🗄️ Base de datos PostgreSQL · ranuras ilimitadas y copias de seguridad'
      : this.mode === 'idb' ? '💾 Guardado en este navegador (IndexedDB) · ranuras ilimitadas y copias automáticas'
        : `💾 Guardado en este navegador · ${this.SAVE_SLOTS} ranuras`;
  }

  /** Elige el mejor modo disponible y carga la lista de ranuras. */
  async init() {
    try {
      const r = await fetch('/api/db/status');
      const s = await r.json();
      this.dbStatus = s;
      if (s.enabled) { this.mode = 'remote'; this.remote = true; await this.refresh(); return true; }
    } catch (e) { /* servidor sin base de datos */ }
    try {
      this.idb = await idbOpen();
      this.mode = 'idb';
      await this.migrateLocalToIdb();
      await this.refresh();
    } catch (e) { this.mode = 'local'; }
    return this.remote;
  }

  async refresh() {
    if (this.mode === 'remote') {
      try { const r = await fetch('/api/saves'); this.list = r.ok ? await r.json() : []; } catch (e) { /* sin conexión */ }
    } else if (this.mode === 'idb') {
      const tx = this.idb.transaction('saves');
      const rows = await idbReq(tx.objectStore('saves').getAll());
      this.list = rows.map(r => ({ slotNumber: r.slot, ...(r.metadata || {}), title: r.title, sizeBytes: r.size, updatedAt: r.updatedAt }));
      const hx = this.idb.transaction('history');
      const hist = await idbReq(hx.objectStore('history').getAll());
      for (const s of this.list) s.backups = hist.filter(h => h.slot === s.slotNumber).length;
    }
  }

  createSaveMetadata(managerName, selectedTeamId, enabledLeagues) {
    return { managerName, selectedTeamId, enabledLeagues, season: 2026, createdDate: new Date().toISOString(), lastPlayedDate: new Date().toISOString(), gameweek: 1 };
  }

  /** Guarda una partida. En los modos ilimitados se agrupan los guardados seguidos. */
  saveGame(slotNumber, gameState, opts = {}) {
    if (this.mode === 'local') return this.saveLocal(slotNumber, gameState);
    if (!(slotNumber >= 1)) return false;
    if (gameState.metadata) gameState.metadata.lastPlayedDate = new Date().toISOString();
    const meta = { slotNumber, ...(gameState.metadata || {}) };
    const i = this.list.findIndex(x => x.slotNumber === slotNumber);
    if (i >= 0) this.list[i] = { ...this.list[i], ...meta }; else this.list.push(meta);
    this.pending[slotNumber] = gameState;
    clearTimeout(this.timers[slotNumber]);
    this.timers[slotNumber] = setTimeout(() => this.send(slotNumber), opts.immediate ? 0 : 1200);
    return true;
  }

  async send(slotNumber) {
    const state = this.pending[slotNumber];
    if (!state) return true;
    delete this.pending[slotNumber];
    try {
      if (this.mode === 'remote') {
        const r = await fetch(`/api/saves/${slotNumber}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state }) });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `HTTP ${r.status}`);
      } else await this.idbPut(slotNumber, state);
      this.lastError = null; this.lastSync = new Date();
      return true;
    } catch (e) {
      this.lastError = e.message;
      console.error('Error al guardar:', e);
      if (this.mode === 'remote') this.idb ? this.idbPut(slotNumber, state).catch(() => {}) : this.saveLocal(slotNumber, state);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('gfm-save-error', { detail: e.message }));
      return false;
    }
  }

  async idbPut(slot, state, title) {
    const json = JSON.stringify(state);
    const prev = await idbReq(this.idb.transaction('saves').objectStore('saves').get(slot));
    const rec = { slot, metadata: state.metadata || {}, state, title: title ?? prev?.title ?? null, size: json.length, updatedAt: new Date().toISOString() };
    const tx = this.idb.transaction(['saves', 'history'], 'readwrite');
    tx.objectStore('saves').put(rec);
    // copia de seguridad cada 20 minutos o al cambiar de temporada (8 por partida)
    const hs = tx.objectStore('history');
    const all = await idbReq(hs.index('slot').getAll(slot));
    const last = all.sort((a, b) => b.at - a.at)[0];
    if (!last || Date.now() - last.at > 20 * 60e3 || last.season !== state.season) {
      hs.add({ slot, at: Date.now(), season: state.season, label: `Temporada ${state.season} · jornada ${state.metadata?.gameweek ?? '?'}`, state });
      for (const old of all.slice(7)) hs.delete(old.id);
    }
    await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
  }

  /** Envía ya todos los guardados pendientes. */
  flush() {
    for (const slot of Object.keys(this.pending)) { clearTimeout(this.timers[slot]); this.send(+slot); }
  }

  saveLocal(slotNumber, gameState) {
    try {
      localStorage.setItem(this.STORAGE_KEY + slotNumber, JSON.stringify(gameState));
      localStorage.setItem(this.METADATA_KEY + slotNumber, JSON.stringify(gameState.metadata));
      return true;
    } catch (error) {
      console.error('Error al guardar partida en el navegador:', error);
      return false;
    }
  }

  loadGame(slotNumber) {
    try { const json = localStorage.getItem(this.STORAGE_KEY + slotNumber); return json ? JSON.parse(json) : null; } catch (e) { return null; }
  }

  async loadGameAsync(slotNumber) {
    if (this.pending[slotNumber]) return this.pending[slotNumber];
    if (this.mode === 'remote') {
      try { const r = await fetch(`/api/saves/${slotNumber}`); return r.ok ? await r.json() : null; } catch (e) { return this.loadGame(slotNumber); }
    }
    if (this.mode === 'idb') { const r = await idbReq(this.idb.transaction('saves').objectStore('saves').get(slotNumber)); return r?.state || null; }
    return this.loadGame(slotNumber);
  }

  /** Metadatos de las ranuras. En los modos ilimitados siempre hay una ranura nueva al final. */
  getAllSaveMetadata() {
    if (this.unlimited) {
      const out = this.list.slice().sort((a, b) => a.slotNumber - b.slotNumber);
      out.push({ slotNumber: this.nextSlot(), isEmpty: true });
      return out;
    }
    const metadata = [];
    for (let i = 1; i <= this.SAVE_SLOTS; i++) {
      const json = localStorage.getItem(this.METADATA_KEY + i);
      metadata.push(json ? { slotNumber: i, ...JSON.parse(json) } : { slotNumber: i, isEmpty: true });
    }
    return metadata;
  }
  nextSlot() { return Math.max(0, ...this.list.map(x => x.slotNumber)) + 1; }

  deleteSave(slotNumber) {
    this.list = this.list.filter(x => x.slotNumber !== slotNumber);
    delete this.pending[slotNumber];
    if (this.mode === 'remote') fetch(`/api/saves/${slotNumber}`, { method: 'DELETE' }).catch(e => console.error(e));
    if (this.idb) {
      const tx = this.idb.transaction(['saves', 'history'], 'readwrite');
      tx.objectStore('saves').delete(slotNumber);
      idbReq(tx.objectStore('history').index('slot').getAllKeys(slotNumber)).then(keys => keys.forEach(k => tx.objectStore('history').delete(k))).catch(() => {});
    }
    try { localStorage.removeItem(this.STORAGE_KEY + slotNumber); localStorage.removeItem(this.METADATA_KEY + slotNumber); } catch (e) { /* nada */ }
    return true;
  }

  hasSave(slotNumber) {
    if (this.unlimited) return this.list.some(x => x.slotNumber === slotNumber);
    return localStorage.getItem(this.STORAGE_KEY + slotNumber) !== null;
  }

  // ── extras: renombrar, duplicar, copias de seguridad, exportar/importar
  async rename(slot, title) {
    const s = this.list.find(x => x.slotNumber === slot); if (s) s.title = title;
    if (this.mode === 'remote') await fetch(`/api/saves/${slot}/title`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title }) });
    else if (this.mode === 'idb') { const st = await this.loadGameAsync(slot); if (st) await this.idbPut(slot, st, title); }
  }
  async duplicate(slot) {
    const to = this.nextSlot();
    if (this.mode === 'remote') { const r = await fetch(`/api/saves/${slot}/copy/${to}`, { method: 'POST' }); if (!r.ok) throw new Error('No se pudo duplicar'); }
    else { const st = await this.loadGameAsync(slot); if (!st) throw new Error('Ranura vacía'); if (this.mode === 'idb') await this.idbPut(to, st); else if (!this.saveLocal(to, st)) throw new Error('No hay espacio'); }
    await this.refresh();
    return to;
  }
  async history(slot) {
    if (this.mode === 'remote') { const r = await fetch(`/api/saves/${slot}/history`); return r.ok ? (await r.json()).map(h => ({ id: h.id, label: h.label, at: h.created_at, size: h.size_bytes })) : []; }
    if (this.mode === 'idb') { const all = await idbReq(this.idb.transaction('history').objectStore('history').index('slot').getAll(slot)); return all.sort((a, b) => b.at - a.at).map(h => ({ id: h.id, label: h.label, at: h.at })); }
    return [];
  }
  async restore(slot, id) {
    if (this.mode === 'remote') { const r = await fetch(`/api/saves/${slot}/restore/${id}`, { method: 'POST' }); if (!r.ok) throw new Error('No se pudo restaurar'); }
    else if (this.mode === 'idb') { const h = await idbReq(this.idb.transaction('history').objectStore('history').get(id)); if (!h) throw new Error('Copia no encontrada'); await this.idbPut(slot, h.state); }
    await this.refresh();
  }
  /** Descarga la partida como archivo (comprimido si el navegador lo permite). */
  async exportSave(slot) {
    const st = await this.loadGameAsync(slot);
    if (!st) throw new Error('Ranura vacía');
    const json = JSON.stringify({ gfm: 1, exported: new Date().toISOString(), state: st });
    let blob = new Blob([json], { type: 'application/json' }), ext = 'json';
    if (typeof CompressionStream !== 'undefined') { blob = await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob(); ext = 'json.gz'; }
    const team = st.teams?.[st.userTeamId]?.name || 'partida';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `GFM - ${team} - ${st.season}.${ext}`.replace(/[\\/:*?"<>|]/g, '');
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  /** Importa una partida desde un archivo exportado. Devuelve la ranura usada. */
  async importSave(file) {
    let text;
    if (/\.gz$/i.test(file.name) && typeof DecompressionStream !== 'undefined') text = await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text();
    else text = await file.text();
    const data = JSON.parse(text);
    const st = data.state || data;
    if (!st || !st.teams || !st.userTeamId) throw new Error('El archivo no es una partida del juego');
    const to = this.unlimited ? this.nextSlot() : (this.getAllSaveMetadata().find(s => s.isEmpty)?.slotNumber);
    if (!to) throw new Error('No quedan ranuras libres');
    if (this.mode === 'remote') { const r = await fetch(`/api/saves/${to}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: st }) }); if (!r.ok) throw new Error('No se pudo importar'); }
    else if (this.mode === 'idb') await this.idbPut(to, st);
    else if (!this.saveLocal(to, st)) throw new Error('No hay espacio en el navegador');
    await this.refresh();
    return to;
  }

  /** Pasa las partidas de localStorage a IndexedDB (una vez) y libera espacio. */
  async migrateLocalToIdb() {
    let n = 0;
    for (let i = 1; i <= 10; i++) {
      const json = localStorage.getItem(this.STORAGE_KEY + i);
      if (!json) continue;
      try {
        const have = await idbReq(this.idb.transaction('saves').objectStore('saves').get(i));
        if (!have) { await this.idbPut(i, JSON.parse(json)); n++; }
        localStorage.removeItem(this.STORAGE_KEY + i); localStorage.removeItem(this.METADATA_KEY + i);
      } catch (e) { /* se reintentará */ }
    }
    this.migrated = n;
    return n;
  }

  /** Sube a la base de datos las partidas del navegador (localStorage e IndexedDB) que no estén ya. */
  async migrateLocal() {
    if (this.mode !== 'remote') return 0;
    let n = 0;
    const put = async (slot, state) => {
      const to = this.list.some(x => x.slotNumber === slot) ? this.nextSlot() : slot;
      const r = await fetch(`/api/saves/${to}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state }) });
      if (r.ok) { n++; this.list.push({ slotNumber: to }); }
      return r.ok;
    };
    for (let i = 1; i <= 10; i++) {
      const json = localStorage.getItem(this.STORAGE_KEY + i);
      if (!json) continue;
      try { if (await put(i, JSON.parse(json))) { localStorage.removeItem(this.STORAGE_KEY + i); localStorage.removeItem(this.METADATA_KEY + i); } } catch (e) { /* luego */ }
    }
    try {
      const idb = await idbOpen();
      const rows = await idbReq(idb.transaction('saves').objectStore('saves').getAll());
      for (const r of rows) {
        if (localStorage.getItem('gfm_idb_moved_' + r.slot)) continue;
        if (await put(r.slot, r.state)) localStorage.setItem('gfm_idb_moved_' + r.slot, '1');
      }
    } catch (e) { /* sin IndexedDB */ }
    if (n) await this.refresh();
    return n;
  }
}
