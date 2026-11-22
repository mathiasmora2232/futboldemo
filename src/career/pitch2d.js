/**
 * pitch2d.js — Vista 2D del partido en directo.
 *
 * Cada jugador es un círculo con dorsal que se mueve con inercia (aceleración y velocidad máxima
 * según su velocidad y su cansancio). El bloque de cada equipo sigue su táctica: altura de la línea,
 * presión, anchura, ritmo y el rol de cada jugador (carrileros que suben, falso 9 que baja, extremos
 * invertidos que se meten por dentro…).
 *
 * El balón siempre está en los pies de alguien o viajando. Entre eventos hay juego vivo: pases cortos,
 * paredes, cambios de orientación, balones largos, regates, entradas, intercepciones, centros despejados
 * y cesiones al portero. Cada evento del motor (gol, tiro, parada, córner, falta, penalti, contra,
 * fuera de juego, tarjetas, lesiones…) se convierte en una jugada animada con los jugadores reales.
 * Mientras se reproduce una jugada importante, `busy()` devuelve true para que el reloj espere,
 * y el gol solo sube al marcador (onGoal) cuando el balón entra en la portería.
 */
(function (root) {
  'use strict';
  // posición base de cada puesto (x: 0 portería propia → 100 portería rival; y: 0 arriba → 100 abajo)
  const BASE = { GK: [5, 50], CB: [21, 50], RB: [26, 84], LB: [26, 16], CDM: [36, 50], CM: [45, 50], CAM: [57, 50], RW: [64, 85], LW: [64, 15], ST: [72, 50] };
  const SPREAD = { CB: 19, CDM: 18, CM: 24, CAM: 22, ST: 18 };
  const DEF_SLOTS = ['CB', 'RB', 'LB'], ATT_SLOTS = ['ST', 'LW', 'RW', 'CAM'];
  // ajuste de cada rol: [profundidad al atacar, profundidad al defender, hacia el centro (0-1), más abierto]
  const ROLE_ADJ = {
    sweeper: [6, 2, 0, 0], bpd: [3, 0, 0, 0], stopper: [1, 3, 0, 0],
    fb: [5, 0, 0, 0], wb: [15, 2, 0, 3], ifb: [6, 0, 0.4, 0],
    dm: [-1, 0, 0, 0], regista: [-3, 0, 0, 0], anchor: [-6, -2, 0.2, 0],
    cm: [2, 0, 0, 0], b2b: [8, 2, 0, 0], mez: [7, 0, 0, 5], dlp: [-3, 0, 0, 0],
    am: [2, 0, 0, 0], sha: [9, 2, 0, 0], enganche: [-2, 0, 0, 0],
    w: [4, 0, 0, 5], iw: [5, 0, 0.32, 0], if: [6, 0, 0.22, 0],
    af: [5, 1, 0, 0], tm: [3, 0, 0.1, 0], f9: [-9, -2, 0, 0], pf: [3, 6, 0, 0],
  };

  function layout(on) {
    const bySlot = {};
    on.forEach((e, i) => (bySlot[e.slot] ||= []).push(i));
    const out = new Array(on.length);
    for (const [slot, idxs] of Object.entries(bySlot)) {
      const b = BASE[slot] || [45, 50];
      const n = idxs.length, sp = SPREAD[slot] || 14;
      idxs.forEach((idx, k) => {
        const off = n === 1 ? 0 : (k - (n - 1) / 2) * sp * (n > 2 ? 0.9 : 1.2);
        out[idx] = [b[0], Math.max(8, Math.min(92, b[1] + off))];
      });
    }
    return out;
  }

  /** Texto negro o blanco según la claridad del color de fondo. */
  function textOn(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return '#fff';
    const n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) > 160 ? '#111' : '#fff';
  }

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const easeOut = t => 1 - (1 - t) * (1 - t);
  const AR = 0.62; // relación alto/ancho del campo (las distancias en y valen menos)

  function create(canvas, opts) {
    const ctx = canvas.getContext('2d');
    const colors = opts.colors || ['#3b82f6', '#ef4444'];
    const st = {
      ball: { x: 50, y: 50, h: 0, spin: 0 },
      tween: null, holder: null,
      poss: 0, possPrev: 0, lost: null, players: [[], []], caption: null, captionT: 0, flash: 0, alive: true, net: null,
      queue: [], frame: null, frameEnd: 0, important: 0, dive: null, celebrate: null,
      fx: [], tac: [{}, {}], tacT: 0, corner: null, setPiece: null, lastAct: 0,
    };
    const spd = () => Math.max(1, opts.speed());
    // vallas publicitarias (franjas LED arriba y abajo del campo)
    const boards = (opts.adboards || []).map(src => { const im = new Image(); im.src = src; return im; });
    const band = () => boards.length ? Math.round(canvas.width * 0.045) : 0;
    const W = () => canvas.width, H = () => canvas.height - 2 * band();
    const toPx = (x, y) => [x / 100 * W(), y / 100 * H()];

    function drawBoards(t) {
      const b = band(); if (!b) return;
      const bw = b * 8, w = canvas.width, total = boards.length * bw;
      ctx.fillStyle = '#05060f'; ctx.fillRect(0, 0, w, b); ctx.fillRect(0, canvas.height - b, w, b);
      for (const [y, dir] of [[0, 1], [canvas.height - b, -1]]) {
        const off = ((t / 28) * dir % total + total) % total;
        for (let x = -off, i = 0; x < w; x += bw, i++) {
          const im = boards[((i % boards.length) + boards.length) % boards.length];
          if (im.complete && im.naturalWidth) ctx.drawImage(im, x, y + 1, bw, b - 2);
        }
      }
      ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fillRect(0, b - 1, w, 1); ctx.fillRect(0, canvas.height - b, w, 1);
    }

    // ── táctica de cada equipo (se relee cada poco: los cambios en directo se ven en el campo)
    function readTactics(now) {
      if (now - st.tacT < 700) return;
      st.tacT = now;
      for (const s of [0, 1]) {
        let sd; try { sd = opts.side(s) || {}; } catch (e) { sd = {}; }
        st.tac[s] = { m: sd.mentality || 0, press: sd.pressing || 0, tempo: sd.tempo || 0, width: sd.width || 0, line: sd.line || 0, focus: sd.focus || null };
        const fat = {}; for (const e of sd.on || []) fat[e.p.id] = e.fatigue ?? 1;
        for (const p of st.players[s]) if (fat[p.id] != null) p.fat = fat[p.id];
      }
    }
    const T = s => st.tac[s] || {};

    function paceOf(p) {
      try {
        const D = root.CareerDepth; if (!D) return 1;
        const a = D.attributes(p); return clamp(0.82 + ((a.pac + a.acc) / 2 - 50) / 160, 0.8, 1.16);
      } catch (e) { return 1; }
    }
    function syncPlayers() {
      for (const side of [0, 1]) {
        let sd; try { sd = opts.side(side); } catch (e) { continue; }
        const on = sd.on;
        const base = layout(on);
        const prev = st.players[side];
        st.players[side] = on.map((e, i) => {
          const old = prev.find(q => q.id === e.p.id);
          const bx = side === 0 ? base[i][0] : 100 - base[i][0], by = side === 0 ? base[i][1] : 100 - base[i][1];
          return { id: e.p.id, side, num: e.p.num ?? '', name: e.p.name.split(' ').slice(-1)[0], slot: e.slot, role: e.role || null, bx, by,
            x: old ? old.x : bx, y: old ? old.y : by, vx: old ? old.vx : 0, vy: old ? old.vy : 0, face: old ? old.face : (side === 0 ? 0 : Math.PI),
            pace: old ? old.pace : paceOf(e.p), fat: e.fatigue ?? 1, run: null, down: old?.down || 0, card: old?.card || null, nextRun: 0 };
        });
      }
      if (st.holder && !byId(st.holder.id)) st.holder = null;
      st.tacT = 0;
    }

    const all = () => st.players[0].concat(st.players[1]);
    const byId = id => id && all().find(p => p.id === id);
    const team = s => st.players[s] || [];
    const gkOf = s => team(s).find(p => p.slot === 'GK');
    const outfield = s => team(s).filter(p => p.slot !== 'GK');
    const up = (p, now = performance.now()) => !(p.down > now);
    const attackX = (side, depth) => side === 0 ? depth : 100 - depth; // depth: 0 propia → 100 rival
    const depthOf = (side, x) => side === 0 ? x : 100 - x;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const pick = arr => arr[Math.floor(Math.random() * arr.length)];
    const dist = (a, b) => Math.hypot(a.x - b.x, (a.y - b.y) * AR);
    function say(text, ms = 1800) { st.caption = text; st.captionT = performance.now() + ms / Math.min(2, spd()); }
    function nearest(list, x, y, except) { let best = null, bd = 1e9; for (const p of list) { if (p === except) continue; const d = (p.x - x) ** 2 + ((p.y - y) * AR) ** 2; if (d < bd) { bd = d; best = p; } } return best; }
    /** Jugador de un equipo según el puesto (para cuando el evento no trae un id). */
    function bySlots(s, slots) { const l = outfield(s).filter(p => slots.includes(p.slot)); return l.length ? pick(l) : pick(outfield(s)) || gkOf(s); }
    function weighted(items) { const tot = items.reduce((a, x) => a + Math.max(0, x[0]), 0); let r = Math.random() * tot; for (const it of items) { r -= Math.max(0, it[0]); if (r <= 0) return it[1]; } return items[items.length - 1]?.[1]; }
    function puff(x, y, kind = 'dust') { st.fx.push({ x, y, t: performance.now(), kind }); if (st.fx.length > 30) st.fx.shift(); }

    // ── jugadas: una cola de "frames" (pase/conducción/disparo) con duración
    function enqueue(frames, important) {
      frames = frames.filter(Boolean);
      if (!frames.length) return;
      if (important) {
        // una jugada importante sustituye a la circulación pendiente
        st.queue = st.queue.filter(f => f.important);
        st.important++;
      }
      frames.forEach((f, i) => { f.important = !!important; f.last = important && i === frames.length - 1; });
      st.queue.push(...frames);
      if (st.queue.length > 40) st.queue.splice(0, st.queue.length - 40);
    }
    /** Pase/conducción: el balón va a (x, y) y acaba en los pies de `to` (si se indica). */
    const F = (o) => ({ dur: 700, ...o });

    function startFrame(f) {
      st.frame = f;
      const now = performance.now();
      const dur = f.dur / Math.min(spd(), 6);
      st.frameEnd = now + dur * 1.2;
      let tx = f.x, ty = f.y;
      const to = byId(f.to);
      if (tx == null && to) { tx = to.x + to.vx * 8; ty = to.y + to.vy / AR * 8; } // el pase va adonde estará
      if (tx == null) { tx = st.ball.x; ty = st.ball.y; }
      const d = Math.hypot(tx - st.ball.x, (ty - st.ball.y) * 0.65);
      if (f.carry) { const need = d / 0.03 / Math.min(spd(), 6); if (need > dur) st.frameEnd = now + need; }
      const arc = f.arc ?? (!f.carry && d > 30 ? Math.min(9, d / 7) : 0); // los pases largos van por el aire
      st.tween = { fx: st.ball.x, fy: st.ball.y, tx, ty, t0: now, dur: f.carry ? Math.max(dur, st.frameEnd - now) : dur * (d > 30 && f.arc == null ? 1.2 : 1), arc, shot: !!f.shot };
      if (f.shot) st.trail = { fx: st.ball.x, fy: st.ball.y, tx, ty, t: now };
      // quien recibe corre hacia el punto de recepción; quien conduce, va con el balón
      if (to && !f.carry) to.run = { x: tx - (to.side === 0 ? 1.2 : -1.2), y: ty, until: now + dur + 400, sprint: d > 18 };
      for (const [id, pos] of Object.entries(f.runs || {})) { const p = byId(id); if (p) p.run = { x: pos[0], y: pos[1], until: now + dur + (pos[2] ?? 900), sprint: pos[3] ?? true }; }
      st.holder = f.carry ? byId(f.carry) : null; // conducción: el balón pegado al jugador
      if (f.say) say(f.say, f.sayMs || 1800);
      if (f.poss != null) st.poss = f.poss;
      if (f.dive) st.dive = { id: f.dive.id, y: f.dive.y, x: f.dive.x, t: now, dur: dur + 500 };
      if (f.onStart) f.onStart(now);
    }
    function endFrame(f) {
      st.tween = null;
      const to = byId(f.to);
      st.holder = to || null;
      if (to) st.poss = to.side;
      if (f.loose) {
        // balón suelto: se lo queda el que llegue antes
        const n = nearest(all().filter(p => up(p) && p.slot !== 'GK'), st.ball.x, st.ball.y);
        if (n) { st.poss = n.side; st.holder = n; }
      }
      if (f.onEnd) f.onEnd(performance.now());
      if (f.last) st.important = Math.max(0, st.important - 1);
      st.frame = null;
    }

    // ── juego vivo cuando no pasa nada destacable
    function circulate() {
      const now = performance.now();
      const s = st.poss, o = 1 - s, Ts = T(s), To = T(o);
      let h = st.holder && st.holder.side === s ? st.holder : nearest(outfield(s).filter(p => up(p, now)), st.ball.x, st.ball.y);
      if (!h) return;
      const hd = depthOf(s, h.x);
      const tm = 1 - (Ts.tempo || 0) * 0.14; // ritmo: pases más rápidos o más pausados
      const share = opts.possession ? (s === 0 ? opts.possession() : 1 - opts.possession()) : 0.5;
      const opp = outfield(o).filter(p => up(p, now));
      const mark = nearest(opp, h.x, h.y);
      const pressure = mark ? dist(mark, h) : 99;
      const mates = outfield(s).filter(p => p !== h && up(p, now));
      if (!mates.length) return;

      // portero con el balón: en corto a un central o en largo a los de arriba
      if (h.slot === 'GK') {
        const short = mates.filter(p => ['CB', 'RB', 'LB', 'CDM'].includes(p.slot));
        if (short.length && Math.random() < 0.62 - (Ts.tempo || 0) * 0.2) { enqueue([F({ to: pick(short).id, dur: 700 * tm })]); return; }
        const fw = mates.filter(p => ATT_SLOTS.includes(p.slot) || p.slot === 'CM');
        const tgt = pick(fw.length ? fw : mates);
        aerialDuel(s, tgt, 'saque largo'); return;
      }

      // ¿pérdida? entrada, robo o pase interceptado (depende de la posesión y la presión rival)
      const lossP = 0.05 + 0.15 * (1 - share) + (To.press || 0) * 0.025 + (pressure < 5 ? 0.06 : 0);
      const best = mates.map(p => {
        const d = depthOf(s, p.x) - hd, ds = dist(p, h);
        const free = (() => { const m = nearest(opp, p.x, p.y); return m ? dist(m, p) : 20; })();
        return { p, w: Math.max(0.05, 1 + d / 16 - Math.abs(ds - 20) / 28 + Math.min(free, 12) / 10 + (d > 38 ? -1.2 : 0)) };
      });
      const choosePass = () => weighted(best.map(x => [x.w, x.p]));
      const act = weighted([
        [lossP * 0.55, 'tackle'],
        [lossP * 0.45, 'intercept'],
        [3, 'pass'],
        [hd > 38 ? 1.1 : 0.3, 'through'],
        [hd < 45 ? 0.35 + Math.max(0, Ts.tempo || 0) * 0.4 : 0.05, 'long'],
        [Math.abs(h.y - 50) > 18 ? 0.55 : 0.1, 'switch'],
        [hd > 35 && hd < 78 ? 0.6 : 0, 'onetwo'],
        [1.2, 'carry'],
        [pressure < 9 && ATT_SLOTS.concat(['CM', 'RB', 'LB']).includes(h.slot) ? 0.9 : 0.1, 'dribble'],
        [hd > 70 && (h.y < 24 || h.y > 76) ? 1.4 : hd > 66 ? 0.3 : 0, 'cross'],
        [pressure < 6 && hd < 45 ? 0.5 : 0.06, 'back'],
      ]);
      st.lastAct = now;

      switch (act) {
        case 'tackle': {
          if (!mark) break;
          const nice = Math.random() < 0.3;
          enqueue([F({ x: h.x, y: h.y, to: mark.id, dur: 420, poss: o, runs: { [mark.id]: [h.x, h.y, 300] },
            onEnd: () => { puff(h.x, h.y); if (Math.random() < 0.35) h.down = performance.now() + 700 / Math.min(2, spd()); if (nice) say(`🦶 Entrada limpia de ${mark.name}`, 1300); } })]);
          return;
        }
        case 'intercept': {
          const tgt = choosePass(); if (!tgt || !mark) break;
          const cut = nearest(opp, (h.x + tgt.x) / 2, (h.y + tgt.y) / 2) || mark;
          const ix = h.x + (tgt.x - h.x) * rnd(0.45, 0.7), iy = h.y + (tgt.y - h.y) * rnd(0.45, 0.7);
          enqueue([F({ x: ix, y: iy, to: cut.id, dur: 480 * tm, poss: o, runs: { [cut.id]: [ix, iy, 200] }, onEnd: () => { if (Math.random() < 0.25) say(`✋ Intercepta ${cut.name}`, 1100); } })]);
          return;
        }
        case 'through': {
          const runners = mates.filter(p => depthOf(s, p.x) > hd + 4 && ATT_SLOTS.concat(['CM', 'RW', 'LW']).includes(p.slot));
          const tgt = runners.length ? pick(runners) : choosePass();
          const ax = attackX(s, clamp(depthOf(s, tgt.x) + rnd(8, 15), 10, 92)), ay = clamp(tgt.y + rnd(-7, 7), 8, 92);
          enqueue([F({ x: ax, y: ay, to: tgt.id, dur: 760 * tm, runs: { [tgt.id]: [ax, ay, 300] } })]);
          return;
        }
        case 'long': {
          const fw = mates.filter(p => ['ST', 'LW', 'RW', 'CAM'].includes(p.slot));
          aerialDuel(s, pick(fw.length ? fw : mates), 'balón largo'); return;
        }
        case 'switch': {
          const far = mates.filter(p => Math.abs(p.y - h.y) > 35).sort((a, b) => depthOf(s, b.x) - depthOf(s, a.x))[0];
          if (far) { enqueue([F({ to: far.id, dur: 1050 * tm, arc: 6 }), F({ x: attackX(s, clamp(depthOf(s, far.x) + rnd(4, 9), 10, 85)), y: far.y, carry: far.id, dur: 500 })]); if (Math.random() < 0.2) say('↔️ Cambio de orientación', 1100); return; }
          break;
        }
        case 'onetwo': {
          const m = nearest(mates, h.x + (s === 0 ? 8 : -8), h.y);
          if (!m) break;
          const ax = attackX(s, clamp(hd + rnd(12, 18), 10, 90)), ay = clamp(h.y + rnd(-6, 6), 8, 92);
          enqueue([F({ to: m.id, dur: 420 * tm, runs: { [h.id]: [ax, ay, 600] } }), F({ x: ax, y: ay, to: h.id, dur: 520 * tm })]);
          if (Math.random() < 0.25) say(`🔁 Pared de ${h.name} y ${m.name}`, 1200);
          return;
        }
        case 'dribble': {
          if (!mark) break;
          const swerve = (h.y > mark.y ? 1 : -1) * rnd(5, 8);
          const past = attackX(s, clamp(depthOf(s, mark.x) + rnd(5, 9), 8, 92)), py = clamp(h.y + swerve, 6, 94);
          const win = Math.random() < 0.55 + (share - 0.5) * 0.5;
          if (win) {
            enqueue([F({ x: attackX(s, clamp(depthOf(s, mark.x) - 2, 5, 95)), y: h.y, carry: h.id, dur: 380, runs: { [mark.id]: [h.x, h.y, 200] } }),
              F({ x: past, y: py, carry: h.id, dur: 520, onStart: () => { mark.down = performance.now() + 450 / Math.min(2, spd()); }, say: Math.random() < 0.35 ? `🔥 Regate de ${h.name}` : null, sayMs: 1200 })]);
          } else {
            enqueue([F({ x: attackX(s, clamp(depthOf(s, mark.x) - 1, 5, 95)), y: h.y, carry: h.id, dur: 380, runs: { [mark.id]: [h.x, h.y, 200] } }),
              F({ to: mark.id, dur: 300, poss: o, onEnd: () => puff(mark.x, mark.y) })]);
          }
          return;
        }
        case 'cross': {
          const by = h.y < 50 ? rnd(5, 12) : rnd(88, 95);
          const box = attackX(s, rnd(88, 94)), boxY = rnd(38, 62);
          const cb = nearest(outfield(o).filter(p => DEF_SLOTS.includes(p.slot)), box, boxY) || nearest(opp, box, boxY);
          const strikers = mates.filter(p => ATT_SLOTS.includes(p.slot)).slice(0, 2);
          const runs = {}; strikers.forEach((p, i) => { runs[p.id] = [attackX(s, rnd(86, 93)), 42 + i * 14, 1200]; });
          const frames = [F({ x: attackX(s, rnd(90, 95)), y: by, carry: h.id, dur: 650, runs })];
          if (cb) frames.push(F({ x: box, y: boxY, to: cb.id, dur: 750, arc: 8, poss: o, runs: { [cb.id]: [box, boxY, 300] } }),
            F({ x: attackX(s, rnd(55, 68)), y: rnd(25, 75), dur: 800, arc: 7, loose: true, say: Math.random() < 0.35 ? `💪 Despeja ${cb.name} de cabeza` : null, sayMs: 1200 }));
          enqueue(frames); return;
        }
        case 'back': {
          const gk = gkOf(s), cbs = mates.filter(p => p.slot === 'CB');
          const tgt = Math.random() < 0.4 && gk ? gk : (cbs.length ? pick(cbs) : gk);
          if (tgt) { enqueue([F({ to: tgt.id, dur: 650 * tm })]); return; }
          break;
        }
        case 'carry': {
          const nx = attackX(s, clamp(hd + rnd(5, 12), 8, 85)), ny = clamp(h.y + rnd(-9, 9), 6, 94);
          const tgt = choosePass();
          enqueue([F({ x: nx, y: ny, carry: h.id, dur: 700 }), tgt ? F({ to: tgt.id, dur: 540 * tm }) : null]);
          return;
        }
      }
      const tgt = choosePass();
      if (tgt) enqueue([F({ to: tgt.id, dur: 560 * tm })]);
    }
    /** Balón por alto con duelo aéreo: lo gana el atacante o lo despeja un defensor. */
    function aerialDuel(s, tgt, label) {
      if (!tgt) return;
      const o = 1 - s, tx = attackX(s, clamp(depthOf(s, tgt.x) + rnd(3, 8), 10, 90)), ty = clamp(tgt.y + rnd(-5, 5), 8, 92);
      const def = nearest(outfield(o), tx, ty);
      const won = !def || Math.random() < 0.5;
      const frames = [];
      if (won) {
        frames.push(F({ x: tx, y: ty, to: tgt.id, dur: 1150, arc: 9, runs: def ? { [def.id]: [tx, ty, 300] } : {} }));
        const m = nearest(outfield(s).filter(p => p !== tgt), tx, ty);
        if (m && Math.random() < 0.5) frames.push(F({ to: m.id, dur: 520, arc: 2.5 })); // la baja de cabeza para un compañero
      } else {
        frames.push(F({ x: tx, y: ty, to: def.id, dur: 1150, arc: 9, poss: o, runs: { [def.id]: [tx, ty, 300], [tgt.id]: [tx, ty, 300] }, onEnd: () => { puff(tx, ty, 'head'); if (Math.random() < 0.25) say(`💪 Gana ${def.name} por arriba`, 1100); } }));
        frames.push(F({ x: attackX(s, clamp(depthOf(s, tx) - rnd(14, 24), 8, 92)), y: clamp(ty + rnd(-14, 14), 8, 92), dur: 700, arc: 5, loose: true }));
      }
      enqueue(frames);
    }

    // ── jugadas a partir de los eventos del motor
    function buildUp(s, holderId, depth) {
      // el balón llega al iniciador de la jugada (si no lo tiene ya)
      const h = byId(holderId) || bySlots(s, ['CM', 'CAM', 'CDM']);
      const frames = [];
      if (!h) return frames;
      if (!(st.holder && st.holder.id === h.id)) frames.push(F({ to: h.id, dur: 520, poss: s }));
      const y = clamp(h.y, 10, 90);
      frames.push(F({ x: attackX(s, depth), y, carry: h.id, dur: 700, poss: s }));
      return frames;
    }
    function shotFrames(e, outcome) {
      const now = performance.now();
      const s = e.att ?? (outcome === 'save' || outcome === 'pen-saved' ? 1 - e.side : e.side);
      const o = 1 - s;
      const shooter = byId(e.pid) || bySlots(s, ['ST', 'LW', 'RW', 'CAM']);
      const assister = byId(e.aid);
      const gk = gkOf(o);
      let kind = e.kind || (e.type === 'counter' ? 'counter' : 'open');
      if (kind === 'open' && e.xg != null && e.xg < 0.055) kind = 'long';
      const goalX = attackX(s, 100.8), gy = rnd(43.5, 56.5);
      const frames = [];
      if (!shooter) return frames;
      const close = kind === 'open' && (e.xg ?? 0) > 0.3;
      const box = attackX(s, close ? rnd(90, 93) : rnd(83, 89)), boxY = clamp(rnd(34, 66), 25, 75);
      if (kind === 'pen') {
        frames.push(F({ x: attackX(s, 89), y: 50, carry: shooter.id, dur: 500, poss: s, runs: { [shooter.id]: [attackX(s, 87), 50] } }));
        frames.push(F({ x: attackX(s, 89), y: 50, carry: shooter.id, dur: 900 })); // carrerilla: un instante de tensión
      } else if (kind === 'fk') {
        const sp = st.setPiece && st.setPiece.s === s && now - st.setPiece.t < 15000 ? st.setPiece : null;
        const fx = sp ? sp.x : attackX(s, rnd(70, 76)), fy = sp ? sp.y : rnd(30, 70);
        frames.push(F({ x: fx, y: fy, carry: shooter.id, dur: 600, poss: s, say: sp ? null : '🎯 Falta peligrosa', runs: { [shooter.id]: [fx - (s === 0 ? 2 : -2), fy] }, onStart: () => wall(s, fx, fy) }));
        frames.push(F({ x: fx, y: fy, carry: shooter.id, dur: 1000 }));
        st.setPiece = null;
      } else if (kind === 'head') {
        const cn = st.corner && st.corner.s === s && now - st.corner.t < 15000 ? st.corner : null;
        if (cn) {
          // córner: centro desde el banderín al rematador, que gana la posición
          frames.push(F({ to: shooter.id, dur: 900, arc: 10, runs: { [shooter.id]: [attackX(s, rnd(91, 95)), rnd(42, 58), 400] } }));
          st.corner = null;
        } else {
          const wingY = Math.random() < 0.5 ? rnd(6, 14) : rnd(86, 94);
          const crosser = assister || bySlots(s, wingY < 50 ? ['LW', 'LB'] : ['RW', 'RB']);
          frames.push(...buildUp(s, crosser?.id, 80));
          frames.push(F({ x: attackX(s, 93), y: wingY, carry: crosser?.id, dur: 650 }));
          frames.push(F({ to: shooter.id, dur: 750, arc: 9, runs: { [shooter.id]: [attackX(s, 92), rnd(42, 58)] } }));
        }
      } else if (kind === 'counter') {
        const starter = assister || bySlots(s, ['CDM', 'CM', 'CB']);
        frames.push(F({ to: starter?.id, dur: 380, poss: s, say: '⚡ ¡Contraataque!' }));
        frames.push(F({ to: shooter.id, dur: 800, arc: 5, runs: { [shooter.id]: [attackX(s, 70), rnd(30, 70)] } }));
        frames.push(F({ x: box, y: boxY, carry: shooter.id, dur: 900 }));
      } else if (kind === 'og') {
        const from = byId(e.from) || bySlots(s, ['RW', 'LW', 'ST']);
        frames.push(...buildUp(s, from?.id, 84));
      } else if (kind === 'long') {
        // disparo lejano desde la frontal
        const mid = assister || bySlots(s, ['CM', 'CDM', 'LW', 'RW']);
        frames.push(...buildUp(s, mid?.id, rnd(58, 64)));
        const lx = attackX(s, rnd(70, 77)), ly = rnd(30, 70);
        if (mid && mid.id !== shooter.id) frames.push(F({ x: lx, y: ly, to: shooter.id, dur: 560, runs: { [shooter.id]: [lx, ly] } }));
        frames.push(F({ x: attackX(s, depthOf(s, lx) + 2), y: ly, carry: shooter.id, dur: 420, say: Math.random() < 0.5 ? `💥 ¡Lo intenta ${shooter.name} desde lejos!` : null, sayMs: 1300 }));
      } else {
        // jugada elaborada: el asistente recibe, pasa al área y el rematador define
        const mid = assister || bySlots(s, ['CM', 'CAM', 'LW', 'RW']);
        frames.push(...buildUp(s, mid?.id, rnd(66, 74)));
        if (mid && mid.id !== shooter.id) frames.push(F({ to: shooter.id, dur: 620, runs: { [shooter.id]: [box, boxY] } }));
        frames.push(F({ x: box, y: clamp(boxY + rnd(-6, 6), 28, 72), carry: shooter.id, dur: 520, onStart: close && gk ? () => { gk.run = { x: attackX(s, 93), y: boxY, until: performance.now() + 1400, sprint: true }; } : null }));
      }
      // el disparo
      const goal = outcome === 'goal';
      const shotDur = kind === 'fk' ? 950 : kind === 'long' ? 750 : kind === 'pen' ? 480 : 600;
      const shotArc = kind === 'fk' ? 7 : kind === 'head' ? 2 : kind === 'long' ? 3 : 1.5;
      if (goal) {
        frames.push(F({ shot: true, x: goalX, y: gy, dur: shotDur, arc: shotArc,
          dive: gk ? { id: gk.id, y: gy < 50 ? gy + 6 : gy - 6 } : null,
          onEnd: now2 => {
            try { opts.onGoal && opts.onGoal(e); } catch (er) { /* opcional */ }
            st.net = { side: s, t: now2 }; st.flash = now2 + 1400 / Math.min(2, spd());
            say(e.kind === 'og' ? '😬 ¡Autogol!' : `⚽ ¡GOOOL de ${byId(shooter.id)?.name || ''}!`, 2600);
            const sc = byId(shooter.id);
            const mates = sc ? outfield(s).filter(p => p !== sc).sort((a, b) => dist(a, sc) - dist(b, sc)).slice(0, 4).map(p => p.id) : [];
            for (const p of outfield(o)) if (Math.random() < 0.5) p.down = now2 + rnd(600, 1400) / Math.min(2, spd()); // los rivales, abatidos
            st.celebrate = { side: s, id: shooter.id, mates, corner: [attackX(s, 97), (sc?.y ?? 50) < 50 ? 5 : 95], until: now2 + 2400 / Math.min(3, spd()) };
            puff(goalX, gy, 'net');
          } }));
        frames.push(F({ x: goalX, y: gy, dur: 1500 }));
        // saque de centro del que recibe el gol
        const kick = bySlots(o, ['ST', 'CAM', 'CM']);
        frames.push(F({ x: 50, y: 50, dur: 2200, onStart: () => { st.ball.x = 50; st.ball.y = 50; resetShape(); } }));
        if (kick) frames.push(F({ to: kick.id, dur: 300, poss: o }));
      } else if (outcome === 'save' || outcome === 'pen-saved') {
        const sy = rnd(40, 60);
        const parry = outcome !== 'pen-saved' && Math.random() < 0.45;
        frames.push(F({ shot: true, x: attackX(s, 96.5), y: sy, dur: shotDur, arc: shotArc, dive: gk ? { id: gk.id, y: sy } : null, say: outcome === 'pen-saved' ? '🧤 ¡Penalti parado!' : parry ? '🧤 ¡Paradón! La saca' : '🧤 ¡Atrapa el portero!', onEnd: () => puff(attackX(s, 96.5), sy, 'save') }));
        if (parry) {
          const ry = sy < 50 ? rnd(8, 22) : rnd(78, 92);
          frames.push(F({ x: attackX(s, rnd(88, 97)), y: ry, dur: 520, arc: 3, loose: true }));
        } else if (gk) {
          frames.push(F({ to: gk.id, dur: 300, poss: o }));
          frames.push(F({ x: attackX(s, 93), y: 50, carry: gk.id, dur: 900 }));
          // saque del portero: con la mano a un lateral o en largo
          const fb = bySlots(o, ['RB', 'LB', 'CB']);
          if (fb && Math.random() < 0.55) frames.push(F({ to: fb.id, dur: 700, arc: 3 }));
        }
      } else if (outcome === 'woodwork') {
        const py = Math.random() < 0.5 ? 44.5 : 55.5;
        frames.push(F({ shot: true, x: attackX(s, 100), y: py, dur: shotDur, arc: 2, say: '🥅 ¡Al palo!', dive: gk ? { id: gk.id, y: py } : null, onEnd: () => puff(attackX(s, 100), py, 'post') }));
        frames.push(F({ x: attackX(s, rnd(84, 90)), y: rnd(30, 70), dur: 600, arc: 2, loose: true }));
      } else {
        const blocked = outcome === 'shot' && kind !== 'pen' && Math.random() < 0.33;
        const blk = blocked && nearest(outfield(o), attackX(s, depthOf(s, shooter.x) + 6), shooter.y);
        if (blk) {
          // tiro bloqueado: un defensor se lanza y el balón sale rebotado
          const bx = attackX(s, clamp(depthOf(s, st.ball.x) + 5, 0, 96)), by = clamp(st.ball.y + rnd(-3, 3), 10, 90);
          frames.push(F({ shot: true, x: bx, y: by, dur: 260, runs: { [blk.id]: [bx, by, 200] }, say: '🛡️ ¡Bloqueado!', onEnd: () => { puff(bx, by); blk.down = performance.now() + 600; } }));
          frames.push(F({ x: attackX(s, rnd(70, 80)), y: clamp(by + rnd(-22, 22), 8, 92), dur: 520, arc: 3, loose: true }));
        } else {
          // fuera: el balón sale por la línea de fondo y saca el portero
          const wy = Math.random() < 0.5 ? rnd(28, 42) : rnd(58, 72);
          frames.push(F({ shot: true, x: attackX(s, 103), y: wy, dur: shotDur, arc: shotArc + 1.5, say: outcome === 'pen-miss' ? '😱 ¡Penalti fuera!' : e.type === 'miss' ? '❌ ¡Se le va!' : kind === 'long' ? '💨 Se marcha por encima' : '🎯 Disparo desviado' }));
          if (gk) frames.push(F({ x: attackX(s, 95), y: 50, dur: 700, onStart: () => { st.ball.x = attackX(s, 95); st.ball.y = 44; } }));
          if (gk) frames.push(F({ to: gk.id, dur: 300, poss: o }));
        }
      }
      return frames;
    }
    /** Barrera: 3-4 defensores entre el balón y la portería, el resto marca en el área. */
    function wall(s, fx, fy) {
      const o = 1 - s, now = performance.now();
      const gx = attackX(s, 100), gy = 50;
      const dx = gx - fx, dy = gy - fy, d = Math.hypot(dx, dy) || 1;
      const wx = fx + dx / d * 9, wy = fy + dy / d * 9;
      const defs = outfield(o).sort((a, b) => dist(a, { x: wx, y: wy }) - dist(b, { x: wx, y: wy }));
      defs.slice(0, 4).forEach((p, i) => { p.run = { x: wx, y: wy + (i - 1.5) * 2.6, until: now + 4500, sprint: true }; });
      defs.slice(4, 8).forEach(p => { p.run = { x: attackX(s, rnd(88, 94)), y: rnd(35, 65), until: now + 4500, sprint: false }; });
      outfield(s).filter(p => ATT_SLOTS.includes(p.slot) || p.slot === 'CB').slice(0, 4).forEach(p => { p.run = { x: attackX(s, rnd(86, 92)), y: rnd(35, 65), until: now + 4500, sprint: false }; });
    }
    /** Córner: los rematadores y los defensores se amontonan en el área. */
    function crowdBox(s, cy) {
      const o = 1 - s, now = performance.now();
      const att = outfield(s).filter(p => ['CB', 'ST', 'CAM', 'CDM', 'CM'].includes(p.slot)).slice(0, 5);
      att.forEach((p, i) => { p.run = { x: attackX(s, rnd(86, 94)), y: 36 + i * 7 + rnd(-2, 2), until: now + 5000, sprint: false }; });
      outfield(o).forEach((p, i) => { if (i < 8) p.run = { x: attackX(s, rnd(88, 96)), y: rnd(34, 66), until: now + 5000, sprint: false }; });
      const fp = outfield(o).find(p => ['RW', 'LW', 'ST'].includes(p.slot));
      if (fp) fp.run = { x: attackX(s, 80), y: 50, until: now + 5000 }; // uno se queda arriba para la contra
      void cy;
    }

    function resetShape() {
      for (const p of all()) {
        const own = p.side === 0 ? Math.min(p.bx * 0.62, 47) : Math.max(100 - (100 - p.bx) * 0.62, 53);
        if (!st.started) { p.x = own; p.y = p.by; p.vx = p.vy = 0; }
        p.run = null; p.kick = performance.now() + 2600; p.down = 0;
      }
      st.holder = null; st.celebrate = null; st.started = true; st.corner = null; st.setPiece = null;
    }

    /** Traduce los eventos del motor en jugadas. */
    function onEvents(evs) {
      readTactics(performance.now());
      if (!evs.length) { if (!st.queue.length && !st.frame) circulate(); return; }
      for (const e of evs) {
        const s = e.side === 0 || e.side === 1 ? e.side : st.poss;
        const now = performance.now();
        switch (e.type) {
          case 'kickoff': case 'half': {
            syncPlayers(); resetShape(); st.queue = []; st.frame = null; st.tween = null; st.important = 0;
            st.ball.x = 50; st.ball.y = 50;
            const k = e.type === 'half' ? 1 : 0; st.poss = k;
            const taker = bySlots(k, ['ST', 'CAM', 'CM']);
            if (taker) enqueue([F({ to: taker.id, dur: 200, poss: k })]);
            if (e.type === 'half') say('⏸️ Descanso', 2000);
            break;
          }
          case 'possession': case 'tactic': if (!st.important) { st.poss = s; const h = bySlots(s, ['CM', 'CDM', 'CAM']); if (h) enqueue([F({ to: h.id, dur: 500, poss: s })]); } break;
          case 'counter': {
            // la contra la resuelve el disparo que viene detrás; aquí solo arranca el corredor
            const runner = byId(e.pid) || bySlots(s, ['RW', 'LW', 'ST']);
            if (runner) runner.run = { x: attackX(s, rnd(68, 76)), y: clamp(runner.y, 20, 80), until: now + 1600, sprint: true };
            break;
          }
          case 'goal': enqueue(shotFrames(e, 'goal'), true); break;
          case 'save': enqueue(shotFrames(e, 'save'), !e.quiet); break;
          case 'pen-saved': enqueue(shotFrames({ ...e, kind: 'pen' }, 'pen-saved'), true); break;
          case 'pen-miss': enqueue(shotFrames({ ...e, kind: 'pen' }, 'pen-miss'), true); break;
          case 'woodwork': enqueue(shotFrames(e, 'woodwork'), true); break;
          case 'miss': case 'shot': enqueue(shotFrames(e, e.type), !e.quiet); break;
          case 'corner': {
            const cy = Math.random() < 0.5 ? 1 : 99;
            const taker = byId(e.pid) || bySlots(s, cy < 50 ? ['LW', 'LB', 'CM'] : ['RW', 'RB', 'CM']);
            st.corner = { s, cy, t: now };
            if (taker) enqueue([F({ x: attackX(s, 99.5), y: cy, dur: 500, poss: s, say: `🚩 Córner · lo saca ${taker.name}`, onStart: () => crowdBox(s, cy) }),
              F({ x: attackX(s, 99.5), y: cy, carry: taker.id, dur: 1100, runs: { [taker.id]: [attackX(s, 99.5), cy, 1200] } })], true);
            break;
          }
          case 'freekick': {
            const x = attackX(s, rnd(70, 76)), y = rnd(25, 75);
            st.setPiece = { s, x, y, t: now };
            const taker = byId(e.pid) || bySlots(s, ['CM', 'CAM', 'RW', 'LW']);
            enqueue([F({ x, y, dur: 450, poss: s, say: `🎯 Falta peligrosa · ${taker?.name || ''}`, onStart: () => wall(s, x, y) })], true);
            break;
          }
          case 'foul': {
            // falta de `s`: su jugador derriba al rival y saca el otro equipo
            const o = 1 - s;
            const fouler = byId(e.pid) || bySlots(s, ['CM', 'CDM', 'CB']);
            const victim = (st.holder && st.holder.side === o) ? st.holder : nearest(outfield(o), fouler?.x ?? 50, fouler?.y ?? 50);
            if (!fouler || !victim) { say('🟡 Falta'); break; }
            const vx = victim.x, vy = victim.y;
            const mate = nearest(outfield(o), vx, vy, victim);
            enqueue([F({ x: vx, y: vy, dur: 420, poss: o, runs: { [fouler.id]: [vx, vy, 200] }, say: `🟡 Falta de ${fouler.name}`, sayMs: 1400, onEnd: () => { victim.down = performance.now() + 1500 / Math.min(2, spd()); puff(vx, vy); } }),
              F({ x: vx, y: vy, dur: 900 }),
              mate ? F({ x: vx, y: vy, carry: mate.id, dur: 500, runs: { [mate.id]: [vx, vy] } }) : null,
              mate ? F({ to: nearest(outfield(o), vx + (o === 0 ? 10 : -10), vy, mate)?.id, dur: 500 }) : null]);
            break;
          }
          case 'error': {
            // resbalón de un defensor: el balón queda suelto (el disparo llega detrás)
            const def = byId(e.pid); if (def) { def.down = now + 1800 / Math.min(2, spd()); puff(def.x, def.y, 'splash'); }
            say('💦 ¡Resbalón!', 1400);
            break;
          }
          case 'offside': {
            const runner = byId(e.pid) || bySlots(s, ['ST', 'LW', 'RW']);
            const gk = gkOf(1 - s);
            const passer = bySlots(s, ['CM', 'CAM', 'CDM']);
            const ox = attackX(s, rnd(80, 86)), oy = clamp(runner?.y ?? 50, 20, 80);
            enqueue([passer && !(st.holder && st.holder.id === passer.id) ? F({ to: passer.id, dur: 450, poss: s }) : null,
              runner ? F({ x: ox, y: oy, dur: 800, runs: { [runner.id]: [ox, oy, 400] }, say: `🚩 Fuera de juego de ${runner.name}`, sayMs: 1500 }) : null,
              F({ x: ox, y: oy, dur: 600 }),
              gk ? F({ to: gk.id, dur: 600, poss: 1 - s }) : null]);
            break;
          }
          case 'penalty': { const sp = attackX(s, 89); enqueue([F({ x: sp, y: 50, dur: 600, poss: s, say: '❗ ¡Penalti!', sayMs: 2400, onStart: () => { const n = performance.now(); for (const p of all()) if (p.slot !== 'GK') p.run = { x: attackX(s, rnd(76, 82)), y: rnd(25, 75), until: n + 5000, sprint: false }; } })], true); break; }
          case 'penalty-taker': { const t = byId(e.pid); if (t) enqueue([F({ x: attackX(s, 89), y: 50, carry: t.id, dur: 600, runs: { [t.id]: [attackX(s, 87), 50] } })], true); break; }
          case 'yellow': { const p = byId(e.pid); if (p) p.card = { c: '#facc15', until: now + 2600 / Math.min(2, spd()) }; say(`🟨 Amarilla${p ? ` para ${p.name}` : ''}`); break; }
          case 'red': { const p = byId(e.pid); if (p) p.card = { c: '#ef4444', until: now + 2600 }; say(`🟥 ¡Expulsión${p ? ` de ${p.name}` : ''}!`, 2400); setTimeout(syncPlayers, 1600 / Math.min(2, spd())); break; }
          case 'sub': syncPlayers(); say('🔁 Cambio'); break;
          case 'injury': { const p = byId(e.pid); if (p) p.down = now + 3500 / Math.min(2, spd()); say(`🚑 Lesión${p ? ` de ${p.name}` : ''}`, 2000); break; }
          case 'var': say('📺 Revisión VAR', 2400); break;
          case 'brawl': {
            say('🥊 ¡Tangana!', 2600);
            const c = { x: st.ball.x, y: st.ball.y };
            for (const p of all()) if (p.slot !== 'GK' && dist(p, c) < 30) p.run = { x: c.x + rnd(-4, 4), y: c.y + rnd(-5, 5), until: now + 3000, sprint: true };
            break;
          }
          case 'mgr-yellow': say('🟨 Amarilla al entrenador', 2000); break;
          case 'mgr-red': say('🟥 ¡Entrenador expulsado!', 2600); break;
          case 'end': st.queue = []; st.important = 0; say('🏁 Final', 3000); break;
        }
      }
    }

    // ── objetivo de cada jugador sin balón según la táctica y el rol
    function targetOf(p, now, ctxS) {
      const { side, attacking, dir, lineD, comp, wF, ballY } = ctxS;
      const baseD = depthOf(side, p.bx);
      const adj = ROLE_ADJ[p.role] || [0, 0, 0, 0];
      let d = lineD + (baseD - 21) * comp + (attacking ? adj[0] : adj[1]);
      let y = 50 + (p.by - 50) * wF;
      if (attacking) {
        if (adj[2]) y = y + (50 - y) * adj[2];
        if (adj[3]) y = y + Math.sign(y - 50) * adj[3];
        y += (ballY - 50) * 0.14;
      } else {
        y += (ballY - 50) * 0.3; // el bloque bascula hacia el lado del balón
      }
      return [attackX(side, d), y];
    }

    let lastStep = performance.now();
    function step() {
      const now = performance.now();
      const dt = Math.max(8, Math.min(60, now - lastStep)); lastStep = now;
      const dtf = dt / 16;
      readTactics(now);
      if (st.frame && now >= st.frameEnd) endFrame(st.frame);
      if (!st.frame && st.queue.length) startFrame(st.queue.shift());
      const b = st.ball;
      const px = b.x, py = b.y;
      // balón: en un pase sigue la interpolación; si lo lleva alguien, va a sus pies
      if (st.tween) {
        const tw = st.tween, k = clamp((now - tw.t0) / tw.dur, 0, 1), e = tw.shot ? easeOut(k) : ease(k);
        b.x = tw.fx + (tw.tx - tw.fx) * e; b.y = tw.fy + (tw.ty - tw.fy) * e;
        b.h = tw.arc ? Math.sin(Math.PI * k) * tw.arc : 0;
      } else if (st.holder) {
        const hd = st.holder, fd = Math.hypot(hd.vx, hd.vy) > 0.02 ? Math.atan2(hd.vy, hd.vx) : (hd.side === 0 ? 0 : Math.PI);
        if (Math.hypot(hd.x - b.x, (hd.y - b.y) * AR) < 3.5) { b.x += (hd.x + Math.cos(fd) * 1.2 - b.x) * 0.35; b.y += (hd.y + Math.sin(fd) * 1.2 / AR * 0.6 - b.y) * 0.35; }
        else hd.run = { x: b.x, y: b.y, until: now + 400, sprint: true }; // el balón espera: el jugador va a buscarlo
        b.h = 0;
      }
      b.spin += Math.hypot(b.x - px, b.y - py) * 0.9;
      if (st.poss !== st.possPrev) { st.lost = { side: st.possPrev, t: now }; st.possPrev = st.poss; }
      const sp = Math.min(3, spd());
      const cele = st.celebrate && now < st.celebrate.until ? st.celebrate : null;
      for (const side of [0, 1]) {
        const attacking = st.poss === side;
        const dir = side === 0 ? 1 : -1;
        const Ts = T(side);
        const bd = depthOf(side, b.x);
        // altura del bloque: línea defensiva según el balón y la táctica (línea alta/baja, presión, mentalidad)
        const lineD = attacking
          ? clamp(bd * 0.55 + 7 + (Ts.line || 0) * 5 + (Ts.m || 0) * 4, 16, 54)
          : clamp(bd * 0.5 + 3 + (Ts.line || 0) * 6 + (Ts.press || 0) * 3 - (Ts.m < 0 ? 3 : 0), 9, 44);
        const comp = attacking ? 1.12 + (Ts.m || 0) * 0.05 : 0.78 - (Ts.press > 0 ? 0.04 : 0);
        const wF = attacking ? 1.04 + (Ts.width || 0) * 0.13 : 0.8 + (Ts.width || 0) * 0.04;
        const ctxS = { side, attacking, dir, lineD, comp, wF, ballY: b.y };
        const ps = st.players[side];
        // presión: 1-3 jugadores van al poseedor según la táctica; tras perder el balón, presión inmediata
        const field = ps.filter(p => p.slot !== 'GK' && up(p, now));
        let pressers = [];
        if (!attacking && !cele) {
          const counterPress = st.lost && st.lost.side === side && now - st.lost.t < 2600 / Math.min(2, spd()) && (Ts.press || 0) >= 0;
          const inOwnHalf = bd < 50;
          const n = counterPress ? 3 : (Ts.press || 0) > 0 ? 2 : (Ts.press || 0) < 0 ? (inOwnHalf ? 1 : 0) : 1;
          pressers = field.slice().sort((a, c) => dist(a, b) - dist(c, b)).slice(0, n);
          // el delantero presionante siempre aprieta
          const pf = field.find(p => p.role === 'pf'); if (pf && !pressers.includes(pf) && bd > 55) pressers.push(pf);
        }
        // desmarques de ruptura de los de arriba
        if (attacking && !cele && depthOf(side, b.x) > 38) {
          for (const p of field) if (ATT_SLOTS.includes(p.slot) && now > p.nextRun && (!p.run || now > p.run.until) && st.holder !== p) {
            p.nextRun = now + rnd(2500, 5500) / Math.min(2, spd());
            if (Math.random() < 0.45 + (Ts.m || 0) * 0.1) p.run = { x: attackX(side, clamp(depthOf(side, b.x) + rnd(12, 22), 40, 90)), y: clamp(p.y + rnd(-10, 10), 10, 90), until: now + 1400 / Math.min(2, spd()), sprint: true };
          }
        }
        for (const p of ps) {
          let tx, ty, mode = 'jog';
          if (!up(p, now)) { p.vx *= 0.8; p.vy *= 0.8; p.x += p.vx; p.y += p.vy; continue; } // en el suelo
          if (cele) {
            // celebración: el goleador corre al banderín, los más cercanos lo persiguen y el resto vuelve a su sitio
            const c = byId(cele.id);
            if (side === cele.side && p.id === cele.id) { [tx, ty] = cele.corner; mode = 'sprint'; }
            else if (side === cele.side && cele.mates.includes(p.id) && c) { tx = c.x - dir * 2.5 + Math.sin(p.bx) * 2; ty = c.y + Math.cos(p.by) * 3; mode = 'sprint'; }
            else if (p.slot === 'GK') { tx = side === 0 ? 4 : 96; ty = 50; mode = 'walk'; }
            else { tx = p.bx * 0.5 + 25; ty = p.by; mode = 'walk'; }
          } else if (st.frame?.carry === p.id && st.tween) {
            tx = b.x - dir * 1.1; ty = b.y; mode = 'carry';
          } else if (p.run && now < p.run.until) {
            tx = p.run.x; ty = p.run.y; mode = p.run.sprint === false ? 'jog' : 'sprint';
          } else if (p.slot === 'GK') {
            const own = side === 0 ? 4 : 96;
            const out = attacking ? (p.role === 'sweeper' ? 9 : 4) : bd < 25 ? 2 : 1.5;
            tx = own + dir * out; ty = 50 + (b.y - 50) * (bd < 30 ? 0.3 : 0.15); mode = 'jog';
            if (st.dive && st.dive.id === p.id && now < st.dive.t + st.dive.dur) { ty = st.dive.y; mode = 'dive'; }
          } else if (pressers.includes(p)) {
            tx = b.x - dir * 1.8; ty = b.y; mode = 'sprint';
          } else {
            [tx, ty] = targetOf(p, now, ctxS);
            if (attacking && ATT_SLOTS.includes(p.slot)) tx += Math.sin(now / 1300 + p.by) * 2.5 * dir;
            if (!attacking) {
              // marcaje: se acercan al atacante más próximo, entre él y su portería
              const opp = nearest(st.players[1 - side].filter(q => q.slot !== 'GK'), tx, ty);
              if (opp && Math.hypot(opp.x - tx, (opp.y - ty) * AR) < 14) { tx = tx * 0.6 + (opp.x - dir * 4) * 0.4; ty = ty * 0.6 + (opp.y + (50 - opp.y) * 0.08) * 0.4; }
              // la línea defensiva se mantiene alineada (y no pasa por detrás del balón en exceso)
              if (DEF_SLOTS.includes(p.slot)) tx = attackX(side, Math.min(depthOf(side, tx), Math.max(lineD, depthOf(side, b.x) - 2)));
              mode = Math.hypot(tx - p.x, ty - p.y) > 12 ? 'sprint' : 'jog';
            }
          }
          if (p.kick && now < p.kick && st.holder !== p) { tx = side === 0 ? Math.min(p.bx * 0.62, 47) : Math.max(100 - (100 - p.bx) * 0.62, 53); ty = p.by; mode = 'jog'; }
          if (st.holder === p && st.frame?.carry === p.id && !st.tween) { tx = st.frame.x ?? p.x; ty = st.frame.y ?? p.y; mode = 'carry'; }
          if (p.slot !== 'GK') tx = clamp(tx, 3, 97); // los de campo no se meten en la portería
          tx = clamp(tx, 1, 99); ty = clamp(ty, 2, 98);
          // movimiento con inercia: aceleración limitada y velocidad máxima según el jugador
          const fat = 0.88 + 0.12 * ((p.fat ?? 1) - 0.84) / 0.16;
          const vmaxBase = { walk: 0.16, jog: 0.3, sprint: 0.5, carry: 0.48, dive: 0.9 }[mode];
          const vmax = vmaxBase * (mode === 'dive' ? 1 : p.pace * fat) * sp * dtf;
          const ddx = tx - p.x, ddy = (ty - p.y) * AR, dd = Math.hypot(ddx, ddy);
          const want = Math.min(vmax, dd * 0.09 * sp * dtf + (dd > 0.4 ? 0.01 : 0));
          const dvx = dd > 0.01 ? ddx / dd * want : 0, dvy = dd > 0.01 ? ddy / dd * want : 0;
          const acc = (mode === 'dive' ? 0.4 : mode === 'sprint' ? 0.06 : 0.045) * sp * dtf;
          let ax = dvx - p.vx, ay = dvy - p.vy; const al = Math.hypot(ax, ay);
          if (al > acc) { ax *= acc / al; ay *= acc / al; }
          p.vx += ax; p.vy += ay;
          p.x += p.vx; p.y += p.vy / AR;
          // hacia dónde mira: hacia donde corre, o hacia el balón si está quieto
          const fa = Math.hypot(p.vx, p.vy) > 0.05 ? Math.atan2(p.vy, p.vx) : Math.atan2((b.y - p.y) * AR, b.x - p.x);
          let da = fa - p.face; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
          p.face += da * 0.2;
          p.mode = mode;
        }
      }
      // separación: que no se monten unos encima de otros (salvo el que pelea el balón)
      const ps = all();
      for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i], c = ps[j];
        if (a === st.holder || c === st.holder) continue;
        const dx = c.x - a.x, dy = (c.y - a.y) * AR, d = Math.hypot(dx, dy);
        const min = a.side === c.side ? 3.8 : 3.1;
        if (d > 0 && d < min) {
          const push = (min - d) / 2 * 0.5;
          a.x -= dx / d * push; c.x += dx / d * push; a.y -= dy / d * push / AR; c.y += dy / d * push / AR;
        }
      }
    }

    function draw() {
      const w = W(), h = H();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawBoards(performance.now());
      ctx.setTransform(1, 0, 0, 1, 0, band());
      for (let i = 0; i < 12; i++) { ctx.fillStyle = i % 2 ? '#1f7a4d' : '#1c7046'; ctx.fillRect(i * w / 12, 0, w / 12 + 1, h); }
      ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 2;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.beginPath(); ctx.moveTo(w / 2, 4); ctx.lineTo(w / 2, h - 4); ctx.stroke();
      ctx.beginPath(); ctx.arc(w / 2, h / 2, h * 0.15, 0, Math.PI * 2); ctx.stroke();
      for (const left of [true, false]) {
        const x0 = left ? 4 : w - 4, d = left ? 1 : -1;
        ctx.strokeRect(left ? 4 : w - 4 - w * 0.15, h * 0.2, w * 0.15, h * 0.6);
        ctx.strokeRect(left ? 4 : w - 4 - w * 0.055, h * 0.36, w * 0.055, h * 0.28);
        ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(left ? 0 : w - 4, h * 0.44, 4, h * 0.12);
        ctx.beginPath(); ctx.arc(x0 + d * w * 0.11, h / 2, 2.5, 0, Math.PI * 2); ctx.fill();
        // semicírculo del área
        ctx.beginPath(); ctx.arc(x0 + d * w * 0.11, h / 2, h * 0.15, left ? -0.93 : Math.PI - 0.93, left ? 0.93 : Math.PI + 0.93); ctx.stroke();
      }
      const now = performance.now();
      // línea defensiva del equipo que defiende (la del fuera de juego)
      {
        const ds = 1 - st.poss, defs = team(ds).filter(p => DEF_SLOTS.includes(p.slot));
        if (defs.length >= 2 && depthOf(st.poss, st.ball.x) > 55) {
          const lx = ds === 0 ? Math.min(...defs.map(p => p.x)) : Math.max(...defs.map(p => p.x));
          const [x] = toPx(lx, 0);
          ctx.setLineDash([3, 7]); ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(x, 6); ctx.lineTo(x, h - 6); ctx.stroke(); ctx.setLineDash([]);
        }
      }
      if (st.net && now - st.net.t < 1400) {
        const gx = st.net.side === 0 ? w - 6 : 0, a = 0.55 * (1 - (now - st.net.t) / 1400);
        ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.fillRect(gx, h * 0.41, 6, h * 0.18);
      }
      // efectos: polvo de las entradas, salpicaduras, paradas
      st.fx = st.fx.filter(f => now - f.t < 700);
      for (const f of st.fx) {
        const k = (now - f.t) / 700, [x, y] = toPx(f.x, f.y);
        const col = f.kind === 'splash' ? '170,200,255' : f.kind === 'save' || f.kind === 'net' ? '255,255,255' : f.kind === 'post' ? '255,230,120' : '210,190,140';
        ctx.strokeStyle = `rgba(${col},${0.6 * (1 - k)})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, 4 + k * 16, 0, Math.PI * 2); ctx.stroke();
      }
      // estela del disparo
      if (st.trail && now - st.trail.t < 900) {
        const a = 1 - (now - st.trail.t) / 900, [x1, y1] = toPx(st.trail.fx, st.trail.fy), [x2, y2] = toPx(st.ball.x, st.ball.y);
        const g = ctx.createLinearGradient(x1, y1, x2, y2); g.addColorStop(0, 'rgba(255,230,120,0)'); g.addColorStop(1, `rgba(255,230,120,${0.75 * a})`);
        ctx.strokeStyle = g; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      }
      // línea de pase
      if (st.tween && !st.frame?.carry && !st.tween.shot) {
        const [ax, ay] = toPx(st.tween.fx, st.tween.fy), [bx2, by2] = toPx(st.tween.tx, st.tween.ty);
        ctx.setLineDash([4, 6]); ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx2, by2); ctx.stroke(); ctx.setLineDash([]);
      }
      const r = Math.max(10, Math.min(19, w / 46));
      for (const side of [0, 1]) for (const p of st.players[side]) {
        const [x, y] = toPx(p.x, p.y);
        const fill = p.slot === 'GK' ? (side === 0 ? '#facc15' : '#a3e635') : colors[side];
        const downNow = p.down > now;
        const diving = st.dive && st.dive.id === p.id && now < st.dive.t + st.dive.dur;
        // estela al esprintar
        const v = Math.hypot(p.vx, p.vy);
        if (v > 0.32 && !downNow) {
          ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = r * 0.9; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - p.vx / 100 * w * 6, y - p.vy / AR / 100 * h * 6); ctx.stroke(); ctx.lineCap = 'butt';
        }
        ctx.beginPath(); ctx.ellipse(x, y + 2, r, r * 0.9, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fill();
        if (downNow || diving) {
          // en el suelo o lanzándose: el jugador se "tumba"
          ctx.save(); ctx.translate(x, y); ctx.rotate(diving ? Math.PI / 2 : p.face + Math.PI / 2);
          ctx.beginPath(); ctx.ellipse(0, 0, r * 1.25, r * 0.6, 0, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.globalAlpha = downNow ? 0.75 : 1; ctx.fill(); ctx.globalAlpha = 1;
          ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.stroke(); ctx.restore();
          if (downNow && !diving) { ctx.font = `${Math.round(r * 0.8)}px system-ui`; ctx.textAlign = 'center'; ctx.fillText('💫', x, y - r - 2); }
          continue;
        }
        if (st.holder === p) { ctx.beginPath(); ctx.arc(x, y, r + 4, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2; ctx.stroke(); }
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = fill; ctx.fill();
        ctx.lineWidth = 2.5; ctx.strokeStyle = p.slot === 'GK' ? '#111' : (opts.trim?.[side] || (opts.mine === side ? '#fff' : 'rgba(255,255,255,.6)')); ctx.stroke();
        // hacia dónde mira (pequeña muesca)
        const fx = Math.cos(p.face), fy = Math.sin(p.face) / AR * 0.62;
        const fl = Math.hypot(fx, fy) || 1;
        ctx.beginPath(); ctx.arc(x + fx / fl * (r + 2), y + fy / fl * (r + 2), 2.4, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fill();
        ctx.fillStyle = p.slot === 'GK' ? '#111' : textOn(fill); ctx.font = `bold ${Math.round(r * 0.95)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(p.num), x, y + 0.5);
        if (opts.showNames() || st.holder === p) { ctx.font = `600 ${Math.round(r * 0.72)}px system-ui, sans-serif`; ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillText(p.name, x, y + r + 8); }
        if (p.card && now < p.card.until) { ctx.fillStyle = p.card.c; ctx.fillRect(x + r * 0.5, y - r * 1.9, r * 0.6, r * 0.85); ctx.strokeStyle = '#111'; ctx.lineWidth = 1; ctx.strokeRect(x + r * 0.5, y - r * 1.9, r * 0.6, r * 0.85); }
      }
      // balón (con altura en los centros y disparos, y girando al rodar)
      const b = st.ball; const [bx, by] = toPx(b.x, b.y);
      const lift = b.h * h / 100, br = 5.5 + b.h / 3;
      ctx.beginPath(); ctx.arc(bx + 2, by + 3, 5 - Math.min(2, b.h / 4), 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fill();
      ctx.beginPath(); ctx.arc(bx, by - lift, br, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#111'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = '#222';
      for (let i = 0; i < 2; i++) { const a = b.spin + i * Math.PI; ctx.beginPath(); ctx.arc(bx + Math.cos(a) * br * 0.45, by - lift + Math.sin(a) * br * 0.45, br * 0.28, 0, Math.PI * 2); ctx.fill(); }
      // clima: lluvia o nieve cayendo, niebla
      if (opts.weather === 'rain' || opts.weather === 'storm' || opts.weather === 'snow') {
        const snow = opts.weather === 'snow', n = opts.weather === 'storm' ? 140 : 90;
        ctx.strokeStyle = 'rgba(200,220,255,.35)'; ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1;
        for (let i = 0; i < n; i++) {
          const sx = (i * 97.3 + (now / (snow ? 30 : 4)) * (snow ? 0.3 : 1)) % w, sy = (i * 53.7 + now / (snow ? 14 : 2.2)) % h;
          if (snow) { ctx.beginPath(); ctx.arc(sx, sy, 1.6, 0, Math.PI * 2); ctx.fill(); } else { ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - 3, sy + 10); ctx.stroke(); }
        }
        if (opts.weather === 'storm' && Math.floor(now / 3700) % 7 === 0 && now % 3700 < 120) { ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(0, 0, w, h); }
      } else if (opts.weather === 'fog') { ctx.fillStyle = 'rgba(220,225,235,.18)'; ctx.fillRect(0, 0, w, h); }
      else if (opts.weather === 'heat') { ctx.fillStyle = 'rgba(255,170,60,.06)'; ctx.fillRect(0, 0, w, h); }
      // indicador táctico de cada equipo (esquinas inferiores)
      if (opts.showTactics ? opts.showTactics() : true) {
        ctx.font = '600 11px system-ui, sans-serif'; ctx.textBaseline = 'alphabetic';
        for (const s of [0, 1]) {
          const t = T(s); const parts = [t.m > 0 ? 'Ofensivo' : t.m < 0 ? 'Defensivo' : 'Equilibrado', t.press > 0 ? 'presión alta' : t.press < 0 ? 'bloque bajo' : null, t.line > 0 ? 'línea alta' : t.line < 0 ? 'línea baja' : null, t.tempo > 0 ? 'ritmo alto' : t.tempo < 0 ? 'pausado' : null].filter(Boolean);
          const txt = parts.join(' · ');
          ctx.textAlign = s === 0 ? 'left' : 'right';
          ctx.fillStyle = 'rgba(0,0,0,.35)'; const tw = ctx.measureText(txt).width + 12;
          ctx.fillRect(s === 0 ? 8 : w - 8 - tw, h - 24, tw, 17);
          ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fillText(txt, s === 0 ? 14 : w - 14, h - 11);
        }
        ctx.textBaseline = 'middle';
      }
      if (st.caption && now < st.captionT) {
        ctx.font = 'bold 18px system-ui, sans-serif'; ctx.textAlign = 'center';
        const tw = ctx.measureText(st.caption).width + 28;
        ctx.fillStyle = now < st.flash ? 'rgba(236,72,153,.9)' : 'rgba(10,12,30,.75)';
        ctx.fillRect(w / 2 - tw / 2, 12, tw, 32); ctx.fillStyle = '#fff'; ctx.fillText(st.caption, w / 2, 29);
      }
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(300, rect.width * dpr);
      const b = boards.length ? Math.round(canvas.width * 0.045) : 0;
      canvas.height = Math.max(180, rect.width * 0.6 * dpr) + 2 * b;
      canvas.style.height = canvas.height / dpr + 'px';
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    syncPlayers();
    resize();
    const ro = window.ResizeObserver ? new ResizeObserver(resize) : null; ro?.observe(canvas);
    let last = 0;
    const loop = t => {
      if (!st.alive || !document.body.contains(canvas)) { st.alive = false; ro?.disconnect(); return; }
      if (t - last > 15) { try { step(); draw(); } catch (e) { console.warn('pitch2d', e); } last = t; }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    return {
      onEvents, sync: syncPlayers,
      /** true mientras se reproduce una jugada importante (el reloj del partido espera). */
      busy: () => st.alive && st.important > 0 && document.body.contains(canvas) && !canvas.closest('.off'),
      destroy() { st.alive = false; ro?.disconnect(); },
      _st: st,
    };
  }

  root.Pitch2D = { create, layout, textOn };
})(typeof window !== 'undefined' ? window : globalThis);
