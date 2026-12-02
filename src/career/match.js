/**
 * match.js — Motor de simulación de partidos minuto a minuto.
 *
 * simulateMatch(home, away, seed, opts)
 *   home/away: { name, xi: [{p, slot}], bench: [p], mentality: -1|0|1, pressing: -1|0|1 }
 *   opts: { neutral, attendance, stadium, knockout (penaltis si hay empate), competition }
 * Devuelve marcador, eventos con comentario, estadísticas, notas y minutos por jugador.
 */
(function (root) {
  'use strict';
  const Core = typeof module !== 'undefined' && module.exports ? require('./core.js') : root.CareerCore;
  const { makeRng, POS_GROUP, POS_COMPAT } = Core;
  const Depth = typeof module !== 'undefined' && module.exports ? require('./depth.js') : root.CareerDepth;
  const fx = (e, key) => (Depth && e ? Depth.fxOf(e.p, e.slot, e.role, key) : 1);

  const surname = p => p.name.split(' ').slice(1).join(' ') || p.name;

  function effective(p, slot, role) {
    let posPen;
    if (Depth) posPen = Depth.posPenalty(p, slot);
    else { const pen = (POS_COMPAT[slot] || {})[p.pos]; posPen = pen === undefined ? (slot === 'GK' || p.pos === 'GK' ? 35 : 12) : pen; }
    // encaje en el rol: un buen organizador rinde más como organizador que como ancla (±3)
    if (Depth && role) posPen -= Math.max(-3, Math.min(3, (Depth.roleFit(p, slot, role) - p.ovr) * 0.15));
    const fitF = 0.82 + 0.18 * (p.fit ?? 100) / 100;
    const morF = ((p.mor ?? 70) - 70) / 30 * 2.5 + (p._capBoost || 0) + (p._talk || 0);
    return (p.ovr - posPen) * fitF + morF;
  }

  function lineStrength(side) {
    const groups = { GK: [], DEF: [], MID: [], ATT: [] };
    for (const e of side.on) groups[POS_GROUP[e.slot]].push(effective(e.p, e.slot, e.role) * (e.fatigue ?? 1) * (POS_GROUP[e.slot] === 'DEF' || POS_GROUP[e.slot] === 'GK' ? fx(e, 'def') : 1));
    const avg = arr => arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : 40;
    const missing = 11 - side.on.length;
    const pen = 1 - missing * 0.06;
    const gk = avg(groups.GK), def = avg(groups.DEF), mid = avg(groups.MID);
    const att = groups.ATT.length ? avg(groups.ATT) : mid - 3;
    return {
      gk, def, mid, att,
      attack: (att * 0.5 + mid * 0.35 + def * 0.15) * pen,
      defense: (def * 0.55 + mid * 0.25 + gk * 0.2) * pen,
      control: mid * pen,
    };
  }

  const SCORE_W = { ST: 5, RW: 3.2, LW: 3.2, CAM: 2.6, CM: 1.2, CDM: 0.6, RB: 0.45, LB: 0.45, CB: 0.5, GK: 0.01 };
  const HEAD_W = { ST: 4, CB: 2.6, CDM: 1, CM: 1, RW: 0.8, LW: 0.8, CAM: 0.8, RB: 0.6, LB: 0.6, GK: 0.01 };
  const ASSIST_W = { CAM: 3.5, RW: 3, LW: 3, CM: 2.2, ST: 1.6, CDM: 1, RB: 1.4, LB: 1.4, CB: 0.4, GK: 0.05 };

  // ─── textos variados ───
  const T = {
    goalNormal: ['cruza el balón al palo largo', 'empuja el balón a la red', 'bate al portero con un disparo raso', 'define con frialdad', 'la pica por encima del portero', 'fusila desde el punto de penalti'],
    goalBig: ['define a placer', 'no perdona mano a mano', 'remata a quemarropa', 'solo tiene que empujarla'],
    goalLong: ['¡golazo desde fuera del área!', 'la clava en la escuadra desde lejos', 'saca un disparo imposible desde 30 metros', 'engancha una volea espectacular'],
    goalHead: ['remata de cabeza en el segundo palo', 'se eleva más que nadie y cabecea a la red', 'peina el balón al fondo de la portería'],
    goalCounter: ['culmina un contragolpe fulminante', 'remata una contra de manual'],
    wide: ['{p} ({t}) dispara desviado.', 'Disparo de {p} ({t}) que se marcha por encima del larguero.', '{p} lo intenta desde lejos para {t}, pero sin dirección.', 'Remate de {p} ({t}) que sale rozando el poste.', '{p} ({t}) cabecea alto tras un centro.'],
    blocked: ['La defensa de {d} bloquea el disparo de {p}.', 'Un defensor de {d} se tira al suelo y tapa el remate de {p}.'],
    woodwork: ['🥅 ¡AL PALO! El disparo de {p} ({t}) se estrella en el poste.', '🥅 ¡LARGUERO! {p} ({t}) estuvo a centímetros del gol.'],
    bigMiss: ['😱 ¡Increíble! {p} ({t}) la manda fuera solo ante el portero.', '😱 ¡Cómo ha fallado eso {p}! {t} tenía el gol hecho.'],
    save: ['🧤 ¡Paradón de {g} ({d})! Le niega el gol a {p} ({t}).', '🧤 {g}, portero de {d}, vuela y saca una mano prodigiosa ante {p}.', '🧤 Gran reflejo de {g} ({d}) a disparo de {p} ({t}).'],
    offside: ['🚩 Fuera de juego de {p}.', '🚩 {p} se adelanta y el asistente levanta la bandera.'],
    foul: ['Falta dura de {p} que el árbitro deja en advertencia.', '{p} derriba a su rival y se lleva una bronca del árbitro.'],
    possession: ['{t} domina el partido con un {x}% de posesión.', '{t} tiene el balón y mueve al rival de lado a lado ({x}% de posesión).'],
    pressure: ['{t} se vuelca al ataque en busca del empate.', '{t} adelanta líneas: hay que arriesgar.'],
    crowd: ['🏟️ La afición de {t} empuja a su equipo.', '🏟️ Ambiente espectacular en las gradas.'],
  };
  const fill = (s, o) => s.replace(/\{(\w)\}/g, (_, k) => o[k] ?? '');

  function simulateMatch(home, away, seed, opts = {}) {
    const m = createMatch(home, away, seed, opts);
    while (!m.finished) m.step();
    return m.result();
  }

  /**
   * Partido paso a paso. step() avanza un minuto (incluido el descuento) y devuelve los
   * eventos nuevos. change() permite sustituciones y cambios tácticos en cualquier momento.
   */
  function createMatch(home, away, seed, opts = {}) {
    const rng = makeRng(seed);
    const sides = [home, away].map((t, i) => ({
      ...t, idx: i, mentality: t.mentality || 0, pressing: t.pressing || 0, tempo: t.tempo || 0, width: t.width || 0, line: t.line || 0, focus: t.focus || null,
      on: t.xi.map(e => ({ p: e.p, slot: e.slot, role: e.role || (Depth ? Depth.bestRole(e.p, e.slot) : null), fatigue: 1, from: 0 })),
      benchLeft: (t.bench || []).slice(),
      subs: 0, goals: 0, booked: new Set(), pushed: false,
      st: { shots: 0, onT: 0, xg: 0, corners: 0, yc: 0, rc: 0, saves: 0, poss: 0, fouls: 0, offsides: 0, pens: 0 },
    }));
    const events = [];
    const pstats = {};
    const ps = (p, side) => (pstats[p.id] ||= { g: 0, a: 0, saves: 0, yc: 0, rc: 0, on: 0, off: null, side, p, matchGoals: 0 });
    sides.forEach(s => s.on.forEach(e => ps(e.p, s.idx)));
    const injuries = [];
    let label = '';
    // clima: lluvia, calor, viento… (opts.weather)
    const W = (Depth && Depth.WEATHER[opts.weather]?.fx) || {};
    // tarjetas a los entrenadores y protestas (el usuario decide si protesta)
    const mgr = [{ y: 0, r: 0 }, { y: 0, r: 0 }];
    let pendingProtest = null, protests = 0, brawled = false;
    const PS = opts.protestSide ?? null;
    const push = (min, type, side, text, extra = {}) => {
      events.push({ min, label, type, side, text, ...extra });
      if (PS == null || pendingProtest || protests >= 2 || mgr[PS].r) return;
      const trigger = (type === 'penalty' && side !== PS) || (type === 'red' && side === PS) || (type === 'var' && side === PS && /anulado/.test(text));
      if (trigger && rng.chance(0.75)) pendingProtest = { side: PS, min, reason: type === 'penalty' ? 'Penalti en contra' : type === 'red' ? 'Expulsión de un jugador tuyo' : 'Gol anulado por el VAR', text };
    };
    const mgrCard = (side, min, angry) => {
      const s = sides[side];
      if (mgr[side].r) return;
      if (mgr[side].y || (angry && rng.chance(0.25))) { mgr[side].r = 1; s.mgrOff = true; s.manual = false; push(min, 'mgr-red', side, `🟥 ¡EXPULSADO el entrenador de ${s.name}! Se va a la grada; el segundo entrenador toma el mando.`); }
      else { mgr[side].y = 1; push(min, 'mgr-yellow', side, `🟨 Amarilla para el entrenador de ${s.name} por protestar.`); }
    };
    const resolveProtest = (choice) => {
      const pp = pendingProtest; if (!pp) return;
      pendingProtest = null; protests++;
      const s = sides[pp.side], min = pp.min;
      if (choice === 'angry') {
        if (rng.chance(opts.heated ? 0.5 : 0.4)) mgrCard(pp.side, min, true);
        else push(min, 'protest', pp.side, `😤 El entrenador de ${s.name} explota en la banda. El público se calienta.`);
        if (!mgr[pp.side].r) s.on.forEach(e => { e.p._talk = (e.p._talk || 0) + 0.6; });
      } else if (choice === 'firm') {
        if (rng.chance(0.12)) mgrCard(pp.side, min, false);
        else push(min, 'protest', pp.side, `🗣️ El entrenador de ${s.name} le pide explicaciones al cuarto árbitro.`);
        s.on.forEach(e => { e.p._talk = (e.p._talk || 0) + 0.25; });
      } else push(min, 'protest', pp.side, `🧘 El entrenador de ${s.name} pide calma a los suyos.`);
      str = sides.map(lineStrength);
    };
    const HOME_ADV = opts.neutral ? 0 : 2;

    const venue = opts.neutral ? `campo neutral${opts.stadium ? ` (${opts.stadium})` : ''}` : (opts.stadium || 'su estadio');
    label = "0'";
    push(0, 'kickoff', null, `¡Arranca el partido${opts.competition ? ` de ${opts.competition}` : ''}! ${home.name} - ${away.name} en ${venue}${opts.attendance ? ` ante ${opts.attendance.toLocaleString('es')} espectadores` : ''}.`);

    let str = sides.map(lineStrength);
    const mentF = m => (m > 0 ? 1.14 : m < 0 ? 0.84 : 1);
    const gkOf = s => s.on.find(e => e.slot === 'GK');

    const doSub = (s, min, out, reason) => {
      const group = POS_GROUP[out.slot];
      let cand = s.benchLeft.filter(b => !b.inj && (b.pos === out.slot || POS_GROUP[b.pos] === group));
      if (!cand.length) cand = s.benchLeft.filter(b => !b.inj && b.pos !== 'GK');
      if (!cand.length || s.subs >= 5) return false;
      cand.sort((a, b) => effective(b, out.slot) - effective(a, out.slot));
      const inn = cand[0];
      s.benchLeft.splice(s.benchLeft.indexOf(inn), 1);
      s.on.splice(s.on.indexOf(out), 1, { p: inn, slot: out.slot, role: Depth ? Depth.bestRole(inn, out.slot) : null, fatigue: 1, from: min });
      ps(out.p, s.idx).off = min;
      ps(inn, s.idx).on = min;
      s.subs++;
      push(min, 'sub', s.idx, `🔁 Cambio en ${s.name}: entra ${inn.name}, sale ${out.p.name}${reason ? ` (${reason})` : ''}.`, { pid: inn.id, outId: out.p.id });
      return true;
    };

    const scoreGoal = (min, A, D, att, shooter, kind, xg, assister) => {
      if (kind !== 'pen' && rng.chance(0.035)) {
        push(min, 'var', att, `📺 ¡El VAR revisa! Gol de ${surname(shooter.p)} anulado por ${rng.pick(['fuera de juego milimétrico', 'falta previa', 'mano en la jugada'])}.`, { pid: shooter.p.id });
        return;
      }
      const own = kind !== 'pen' && rng.chance(0.03);
      A.goals++;
      const score = [sides[0].goals, sides[1].goals];
      if (own) {
        const def = rng.pick(D.on.filter(e => POS_GROUP[e.slot] === 'DEF')) || rng.pick(D.on);
        push(min, 'goal', att, `⚽ ¡GOL de ${A.name}! Desgraciado autogol de ${def.p.name} al intentar despejar. (${score[0]}-${score[1]})`, { pid: null, og: def.p.id, score, kind: 'og', from: shooter.p.id });
        return;
      }
      const st = ps(shooter.p, att); st.g++; st.matchGoals++;
      if (assister) ps(assister.p, att).a++;
      const how = kind === 'pen' ? 'transforma el penalti con seguridad' : kind === 'head' ? rng.pick(T.goalHead) : kind === 'fk' ? 'clava un libre directo por la escuadra' :
        kind === 'counter' ? rng.pick(T.goalCounter) : xg >= 0.3 ? rng.pick(T.goalBig) : xg < 0.05 ? rng.pick(T.goalLong) : rng.pick(T.goalNormal);
      const late = min >= 88 ? ' ¡En el último suspiro!' : '';
      push(min, 'goal', att, `⚽ ¡GOL de ${A.name}! ${shooter.p.name} ${how}${assister ? ` tras pase de ${surname(assister.p)}` : ''}. (${score[0]}-${score[1]})${late}`,
        { pid: shooter.p.id, aid: assister?.p.id, score, kind, xg: +xg.toFixed(2) });
      if (st.matchGoals === 2) push(min, 'brace', att, `✌️ ¡Doblete de ${shooter.p.name}!`, { pid: shooter.p.id });
      if (st.matchGoals === 3) push(min, 'hattrick', att, `🎩 ¡HAT-TRICK de ${shooter.p.name}! Se lleva el balón a casa.`, { pid: shooter.p.id });
      if (att === 0 && !opts.neutral && rng.chance(0.4)) push(min, 'crowd', 0, fill(rng.pick(T.crowd), { t: A.name }));
    };

    const shotLog = [];
    const shot = (min, att, kind, xg, shooter, assister) => {
      const A = sides[att], D = sides[1 - att];
      const logI = shotLog.push({ m: min, s: att, k: kind, x: 0, p: shooter.p.id, o: 'off' }) - 1;
      const gk = gkOf(D);
      const gkEff = gk ? effective(gk.p, 'GK') : 40;
      // disparos lejanos: el rasgo "disparo potente" y el viento/la lluvia los cambian
      if (kind === 'open' && xg < 0.06) xg *= fx(shooter, 'longshot') * (W.longshot || 1);
      A.st.shots++; A.st.xg += xg;
      const finish = ((kind === 'pen' ? penScore(shooter) : effective(shooter.p, shooter.slot, shooter.role)) - gkEff) / 120;
      const traitF = fx(shooter, 'finish') * (min >= 75 ? fx(shooter, 'late') : 1) / (gk ? fx(gk, 'save') : 1);
      const pGoal = Math.max(0.01, Math.min(0.92, xg * (1 + finish) * traitF));
      shotLog[logI].x = +xg.toFixed(3);
      const pOnT = Math.min(0.94, 0.3 + xg * 1.4);
      const onTarget = rng.chance(pOnT);
      if (onTarget) A.st.onT++;
      if (onTarget && rng.chance(Math.min(0.98, pGoal / pOnT))) {
        shotLog[logI].o = 'goal';
        scoreGoal(min, A, D, att, shooter, kind, xg, assister);
      } else if (onTarget) {
        shotLog[logI].o = 'saved';
        D.st.saves++;
        if (gk) ps(gk.p, 1 - att).saves++;
        const ex = { pid: shooter.p.id, aid: assister?.p.id, kind, att, gkid: gk?.p.id, xg: +xg.toFixed(2) };
        if (kind === 'pen') push(min, 'pen-saved', 1 - att, `🧤 ¡PENALTI PARADO! ${gk ? gk.p.name : 'El portero'} (${D.name}) adivina la intención de ${surname(shooter.p)}.`, ex);
        else if (xg > 0.25 || rng.chance(0.3)) push(min, 'save', 1 - att, fill(rng.pick(T.save), { g: gk ? surname(gk.p) : 'el portero', p: surname(shooter.p), d: D.name, t: A.name }), ex);
        else push(min, 'save', 1 - att, '', { ...ex, quiet: true }); // sin texto, pero se ve en el campo
      } else {
        const ex = { pid: shooter.p.id, aid: assister?.p.id, kind, gkid: gk?.p.id, xg: +xg.toFixed(2) };
        if (kind === 'pen') push(min, 'pen-miss', att, `😱 ¡${surname(shooter.p)} (${A.name}) manda el penalti fuera!`, ex);
        else if (rng.chance(0.07) && (shotLog[logI].o = 'post')) push(min, 'woodwork', att, fill(rng.pick(T.woodwork), { p: surname(shooter.p), t: A.name }), ex);
        else if (xg > 0.28) push(min, 'miss', att, fill(rng.pick(T.bigMiss), { p: surname(shooter.p), t: A.name }), ex);
        else if (rng.chance(0.4)) push(min, 'shot', att, fill(rng.pick(rng.chance(0.3) ? T.blocked : T.wide), { p: surname(shooter.p), t: A.name, d: D.name }), ex);
        else push(min, 'shot', att, '', { ...ex, quiet: true });
      }
    };

    const pickShooter = (A, weights, key = 'shoot') => rng.weighted(A.on, e => (weights[e.slot] ?? 1) * Math.pow(effective(e.p, e.slot, e.role) / 70, 3) * fx(e, key));
    const pickAssist = (A, shooter, key = 'assist') => {
      const others = A.on.filter(e => e !== shooter);
      return others.length ? rng.weighted(others, e => (ASSIST_W[e.slot] || 1) * Math.pow(effective(e.p, e.slot, e.role) / 70, 2) * fx(e, key)) : null;
    };

    const addFirst = rng.int(1, 3), addSecond = rng.int(3, 6);
    const timeline = [];
    for (let m = 1; m <= 45; m++) timeline.push({ min: m, label: `${m}'` });
    for (let k = 1; k <= addFirst; k++) timeline.push({ min: 45, label: `45+${k}'`, added: true });
    timeline.push({ min: 45, half: true });
    for (let m = 46; m <= 90; m++) timeline.push({ min: m, label: `${m}'` });
    for (let k = 1; k <= addSecond; k++) timeline.push({ min: 90, label: `90+${k}'`, added: true });

    const stepTick = tick => {
      const min = tick.min;
      if (tick.half) {
        label = "45'";
        push(45, 'half', null, `⏸️ Descanso: ${home.name} ${sides[0].goals} - ${sides[1].goals} ${away.name}. Tiros: ${sides[0].st.shots}-${sides[1].st.shots}.`);
        return;
      }
      label = tick.label;
      if (tick.label === "45'") push(45, 'added', null, `⏱️ Se añaden ${addFirst} minuto(s) en la primera parte.`);
      if (tick.label === "90'") push(90, 'added', null, `⏱️ El cuarto árbitro indica ${addSecond} minutos de descuento.`);

      for (const s of sides) for (const e of s.on) {
        const drain = (0.0016 + (100 - (e.p.fit ?? 100)) * 0.00004) * Core.drainFactor(e.p, e.slot) * fx(e, 'drain') * (W.drain || 1)
          * (s.pressing > 0 ? 1.3 : s.pressing < 0 ? 0.85 : 1) * (s.mentality > 0 && POS_GROUP[e.slot] !== 'GK' ? 1.06 : 1);
        e.fatigue = Math.max(0.84, e.fatigue - drain * (min - e.from > 60 ? 1.6 : 1));
      }
      if (min % 5 === 0) str = sides.map(lineStrength);

      if (!tick.added && min >= 58 && min <= 85 && min % 4 === 2) {
        for (const s of sides) {
          if (s.manual || s.subs >= 5 || !s.benchLeft.length) continue;
          const diff = s.goals - sides[1 - s.idx].goals;
          const tired = s.on.filter(e => e.slot !== 'GK').sort((a, b) => a.fatigue - b.fatigue)[0];
          const want = tired && (tired.fatigue < 0.93 || (min > 70 && diff < 0 && rng.chance(.5)) || rng.chance(.1));
          if (want) doSub(s, min, tired, tired.fatigue < 0.93 ? 'cansancio' : diff < 0 ? 'buscando el gol' : null);
        }
      }
      if (!tick.added && min >= 75) for (const s of sides) {
        if (!s.manual && !s.pushed && s.goals < sides[1 - s.idx].goals) {
          s.pushed = true; s.mentality = Math.min(1, s.mentality + 1);
          push(min, 'tactic', s.idx, `📣 ${fill(rng.pick(T.pressure), { t: s.name })}`);
        }
      }

      const [a, b] = str;
      // tempo lento = más posesión; foco de entrenamiento en posesión también ayuda
      const ctrlBonus = s => (s.tempo < 0 ? 1.5 : s.tempo > 0 ? -0.8 : 0) + (s.focus === 'possession' ? 1 : 0);
      const ctrlH = Math.pow(a.control + HOME_ADV * 0.6 + ctrlBonus(sides[0]), 4), ctrlA = Math.pow(b.control + ctrlBonus(sides[1]), 4); // el medio campo manda en la posesión
      const pHome = ctrlH / (ctrlH + ctrlA);
      const att = rng.chance(pHome) ? 0 : 1;
      sides[att].st.poss++;
      const A = sides[att], D = sides[1 - att];
      const sa = str[att], sd = str[1 - att];
      const adv = (sa.attack + (att === 0 ? HOME_ADV : 0)) - (sd.defense + (att === 1 ? HOME_ADV : 0));
      const share = att === 0 ? pHome : 1 - pHome;
      const pChance = 0.218 * (0.6 + share * 0.8) * Math.max(0.5, 1 + adv / 52) * mentF(A.mentality) * (D.mentality < 0 ? 0.88 : D.mentality > 0 ? 1.08 : 1)
        * (A.pressing > 0 ? 1.06 : A.pressing < 0 ? 0.95 : 1) * (D.pressing > 0 ? 0.95 : 1)
        * (A.tempo > 0 ? 1.07 : A.tempo < 0 ? 0.93 : 1) * (A.width > 0 ? 1.03 : 1)
        * (D.line > 0 ? 0.94 : D.line < 0 ? 1.06 : 1) * (A.focus === 'attack' ? 1.04 : 1) * (D.focus === 'defense' ? 0.95 : 1);

      if ((min === 15 || min === 30 || min === 60 || min === 75) && !tick.added) {
        const tot = sides[0].st.poss + sides[1].st.poss || 1;
        const dom = sides[0].st.poss / tot >= 0.5 ? 0 : 1;
        const pct = Math.round(sides[dom].st.poss / tot * 100);
        if (pct >= 56) push(min, 'possession', dom, fill(rng.pick(T.possession), { t: sides[dom].name, x: pct }));
      }

      if (rng.chance(pChance)) {
        const r = rng();
        const sp = A.focus === 'setpieces';
        const fkT = 0.1 + (sp ? 0.03 : 0);
        const cornerT = fkT + 0.1 + (A.width > 0 ? 0.04 : A.width < 0 ? -0.03 : 0) + (sp ? 0.03 : 0);
        const counterT = cornerT + 0.07 + (D.line > 0 ? 0.05 : D.line < 0 ? -0.03 : 0) + (A.mentality < 0 ? 0.03 : 0) + (A.focus === 'counter' ? 0.04 : 0);
        if (r < 0.016) {
          A.st.pens++;
          const fouler = rng.pick(D.on.filter(e => POS_GROUP[e.slot] === 'DEF')) || rng.pick(D.on);
          push(min, 'penalty', att, `❗ ¡PENALTI a favor de ${A.name}! ${fouler.p.name} derriba al rival dentro del área.`, { pid: fouler.p.id });
          if (rng.chance(0.12)) {
            push(min, 'var', att, '📺 El VAR revisa la jugada… ¡y el árbitro rectifica! No hay penalti.');
          } else if (A.askPen) {
            pendingPen = { side: att, min };
          } else {
            const forced = A.penTaker && A.on.find(e => e.p.id === A.penTaker);
            const taker = forced || A.on.slice().sort((x, y) => (y.slot === 'ST') - (x.slot === 'ST') || effective(y.p, y.slot) - effective(x.p, x.slot))[0];
            shot(min, att, 'pen', 0.76, taker, null);
          }
        } else if (r < fkT) {
          const kicker = (A.fkTaker && A.on.find(e => e.p.id === A.fkTaker)) || pickShooter(A, { CAM: 4, ST: 2, RW: 2.5, LW: 2.5, CM: 2, CDM: 0.5, CB: 0.2, RB: 0.6, LB: 0.6, GK: 0.01 });
          push(min, 'freekick', att, `🎯 Falta peligrosa al borde del área para ${A.name}. ${surname(kicker.p)} se prepara…`, { pid: kicker.p.id });
          shot(min, att, 'fk', 0.065 * (sp ? 1.2 : 1) * fx(kicker, 'fk'), kicker, null);
        } else if (r < cornerT) {
          A.st.corners++;
          const header = pickShooter(A, HEAD_W, 'head');
          const ct = A.cornerTaker && A.on.find(e => e.p.id === A.cornerTaker && e !== header);
          const taker = ct || pickAssist(A, header, 'cross');
          if (rng.chance(0.5)) push(min, 'corner', att, `🚩 Córner para ${A.name}. Lo pone ${taker ? surname(taker.p) : 'un compañero'}…`, { pid: taker?.p.id, hid: header.p.id });
          shot(min, att, 'head', Math.max(0.03, Math.exp(rng.normal(Math.log(0.07), 0.5))), header, taker);
        } else if (r < counterT) {
          const runner = pickShooter(A, { ST: 4, RW: 4, LW: 4, CAM: 2, CM: 0.8, CDM: 0.2, RB: 0.5, LB: 0.5, CB: 0.1, GK: 0.01 }, 'counter');
          push(min, 'counter', att, `⚡ ¡Contragolpe de ${A.name}! ${surname(runner.p)} arranca a toda velocidad…`, { pid: runner.p.id });
          shot(min, att, 'counter', Math.max(0.08, rng.normal(0.24, 0.08)), runner, rng.chance(0.7) ? pickAssist(A, runner) : null);
        } else {
          const big = rng.chance(0.09 + Math.max(0, adv) / 200);
          let xg = big ? rng.normal(0.38, 0.08) : Math.exp(rng.normal(Math.log(0.075), 0.6));
          xg = Math.max(0.02, Math.min(0.75, xg * Math.max(0.6, 1 + adv / 95)));
          const shooter = pickShooter(A, SCORE_W);
          shot(min, att, 'open', xg, shooter, rng.chance(0.74) ? pickAssist(A, shooter) : null);
          if (rng.chance(0.2)) A.st.corners++;
        }
      } else if (W.error && rng.chance(0.0016 * W.error)) {
        // el campo pesado provoca errores: resbalón, balón que se frena en un charco…
        const def = rng.pick(D.on.filter(x => POS_GROUP[x.slot] === 'DEF')) || rng.pick(D.on);
        push(min, 'error', att, `💦 ¡${surname(def.p)} (${D.name}) resbala en el campo mojado y deja el balón suelto!`, { pid: def.p.id });
        const sh = pickShooter(A, SCORE_W);
        shot(min, att, 'open', Math.max(0.2, rng.normal(0.38, 0.08)), sh, null);
      } else if (rng.chance(0.012)) {
        const e = rng.pick(A.on.filter(x => POS_GROUP[x.slot] === 'ATT')) || rng.pick(A.on);
        A.st.offsides++;
        if (rng.chance(0.55)) push(min, 'offside', att, fill(rng.pick(T.offside), { p: surname(e.p) }), { pid: e.p.id });
      }

      for (const s of sides) {
        if (rng.chance(0.13)) {
          s.st.fouls++;
          if (rng.chance(0.06)) {
            const e = rng.pick(s.on.filter(x => x.slot !== 'GK'));
            if (e) push(min, 'foul', s.idx, fill(rng.pick(T.foul), { p: surname(e.p) }), { pid: e.p.id });
          }
        }
        if (rng.chance(0.02 * (s.cardRisk || 1) * (opts.heated ? 1.35 : 1))) {
          const e = rng.weighted(s.on, x => ({ CB: 2, CDM: 2.2, RB: 1.5, LB: 1.5, CM: 1.3, GK: 0.15 }[x.slot] || 0.8) * (x.p._hot ? 4 : 1));
          const st = ps(e.p, s.idx);
          if (s.booked.has(e.p.id)) {
            st.rc++; st.yc++; s.st.rc++; s.st.yc++;
            push(min, 'red', s.idx, `🟥 ¡Segunda amarilla para ${e.p.name}! ${s.name} se queda con ${s.on.length - 1}.`, { pid: e.p.id });
            s.on.splice(s.on.indexOf(e), 1); st.off = min; str = sides.map(lineStrength);
          } else {
            s.booked.add(e.p.id); st.yc++; s.st.yc++;
            push(min, 'yellow', s.idx, `🟨 Amarilla para ${e.p.name} (${s.name})${rng.chance(0.4) ? ` por ${rng.pick(['una entrada por detrás', 'protestar', 'cortar un contragolpe', 'perder tiempo', 'una mano'])}` : ''}.`, { pid: e.p.id });
          }
        } else if (rng.chance(0.0007)) {
          const e = rng.pick(s.on.filter(x => x.slot !== 'GK'));
          if (e) {
            const st = ps(e.p, s.idx); st.rc++; s.st.rc++;
            push(min, 'red', s.idx, `🟥 ¡Roja directa a ${e.p.name}! ${rng.pick(['Entrada muy dura', 'Agresión sin balón', 'Evitaba una ocasión manifiesta de gol'])}.`, { pid: e.p.id });
            s.on.splice(s.on.indexOf(e), 1); st.off = min; str = sides.map(lineStrength);
          }
        }
        // tangana en partidos calientes
        if (s.idx === 0 && !brawled && min >= 25 && !tick.added && Math.abs(sides[0].goals - sides[1].goals) <= 1 && rng.chance(opts.heated ? 0.0045 : 0.0005)) {
          brawled = true;
          push(min, 'brawl', null, `🥊 ¡TANGANA! Empujones entre jugadores de ${sides[0].name} y ${sides[1].name} tras una entrada durísima. Se enciende el estadio.`);
          for (const sd of sides) {
            for (let k = 0, n = rng.int(1, 2); k < n; k++) {
              const e = rng.pick(sd.on.filter(x => x.slot !== 'GK'));
              if (!e) continue;
              const st2 = ps(e.p, sd.idx);
              if (sd.booked.has(e.p.id) || rng.chance(0.12)) {
                st2.rc++; sd.st.rc++;
                push(min, 'red', sd.idx, `🟥 ¡Roja para ${e.p.name} (${sd.name}) por su papel en la tangana!`, { pid: e.p.id });
                sd.on.splice(sd.on.indexOf(e), 1); st2.off = min;
              } else { sd.booked.add(e.p.id); st2.yc++; sd.st.yc++; push(min, 'yellow', sd.idx, `🟨 Amarilla para ${e.p.name} (${sd.name}) por la tangana.`, { pid: e.p.id }); }
            }
            if (sd.idx !== PS && rng.chance(0.2)) mgrCard(sd.idx, min, false);
          }
          str = sides.map(lineStrength);
        }
        const risky = s.on.find(x => x.p._knock);
        if (risky && rng.chance(0.02)) {
          const weeks = rng.int(2, 6);
          risky.p._knock = false;
          injuries.push({ pid: risky.p.id, weeks, side: s.idx });
          push(min, 'injury', s.idx, `🚑 ¡Se agrava la lesión de ${risky.p.name}! No puede seguir (${weeks} sem.).`, { pid: risky.p.id });
          if (!doSub(s, min, risky, 'lesión')) { s.on.splice(s.on.indexOf(risky), 1); ps(risky.p, s.idx).off = min; }
          str = sides.map(lineStrength);
        } else if (rng.chance(0.0013)) {
          const e = rng.pick(s.on);
          if (e && !injuries.some(x => x.pid === e.p.id)) {
            const weeks = rng.weighted([1, 2, 3, 4, 6, 8, 12], w => ({ 1: 30, 2: 25, 3: 16, 4: 12, 6: 8, 8: 5, 12: 2 }[w]));
            injuries.push({ pid: e.p.id, weeks, side: s.idx });
            push(min, 'injury', s.idx, `🚑 ${e.p.name} se lesiona y no puede seguir (${weeks} sem.).`, { pid: e.p.id });
            if (!doSub(s, min, e, 'lesión')) { s.on.splice(s.on.indexOf(e), 1); ps(e.p, s.idx).off = min; }
            str = sides.map(lineStrength);
          }
        }
      }
    };

    let ended = false, cursor = 0, final = null;
    const finish = () => {
    const hg = sides[0].goals, ag = sides[1].goals;
    label = "90'";
    push(90, 'end', null, `🏁 Final del partido: ${home.name} ${hg} - ${ag} ${away.name}.`);

    let pens = null;
    if ((opts.knockout && hg === ag) || (opts.agg && hg + opts.agg.home === ag + opts.agg.away)) {
      pens = shootout(sides, rng);
      label = 'Pen.';
      push(91, 'shootout', null, `🎯 Tanda de penaltis: ${home.name} ${pens[0]} - ${pens[1]} ${away.name}. ¡Pasa ${pens[0] > pens[1] ? home.name : away.name}!`);
    }

    const totalPoss = sides[0].st.poss + sides[1].st.poss || 1;
    sides.forEach(s => { s.st.poss = Math.round(s.st.poss / totalPoss * 100); s.st.xg = Math.round(s.st.xg * 100) / 100; });

    const ratings = {}, minutes = {};
    for (const [pid, st] of Object.entries(pstats)) {
      const mins = (st.off ?? 90) - st.on;
      if (mins <= 0 && st.on > 0) continue;
      minutes[pid] = Math.max(1, mins);
      const my = sides[st.side], opp = sides[1 - st.side];
      const diff = my.goals - opp.goals;
      const g = POS_GROUP[st.p.pos];
      let r = 6.3 + rng.normal(0, 0.35) + diff * 0.18 + st.g * 1.05 + st.a * 0.7 + (st.p.ovr - 75) * 0.015;
      if (g === 'GK') r += st.saves * 0.25 - opp.goals * 0.3 + (opp.goals === 0 ? 0.6 : 0);
      if (g === 'DEF') r += (opp.goals === 0 ? 0.5 : -opp.goals * 0.15);
      r -= st.rc * 1.5 + st.yc * 0.2;
      if (mins < 25) r = 6 + (r - 6) * 0.5;
      ratings[pid] = Math.round(Math.max(3, Math.min(10, r)) * 10) / 10;
    }
    const motm = Object.entries(ratings).sort((x, y) => y[1] - x[1])[0]?.[0] || null;
    if (motm && pstats[motm]) {
      label = "90'";
      push(90, 'motm', pstats[motm].side, `⭐ Jugador del partido: ${pstats[motm].p.name} (${ratings[motm]}).`, { pid: motm });
    }

    final = {
      hg, ag, pens, events,
      stats: [sides[0].st, sides[1].st],
      ratings, minutes, motm, injuries, mgr, shots: shotLog,
      players: Object.fromEntries(Object.entries(pstats).map(([id, s]) => [id, { g: s.g, a: s.a, yc: s.yc, rc: s.rc, saves: s.saves, side: s.side }])),
    };
    };

    let evCursor = 0;
    let pendingPen = null;
    const PEN_F = { ST: 1, RW: 0.97, LW: 0.97, CAM: 0.97, CM: 0.92, CDM: 0.87, RB: 0.85, LB: 0.85, CB: 0.82, GK: 0.5 };
    const penScore = e => effective(e.p, e.slot, e.role) * (PEN_F[e.p.pos] ?? 0.9) * fx(e, 'pen');
    const takePenalty = (pid) => {
      const pp = pendingPen; pendingPen = null;
      const A = sides[pp.side];
      const cands = A.on.filter(e => e.slot !== 'GK');
      const taker = (pid && A.on.find(e => e.p.id === pid)) || cands.sort((x, y) => penScore(y) - penScore(x))[0];
      const keep = label; label = timeline[Math.max(0, cursor - 1)].label || label;
      push(pp.min, 'penalty-taker', pp.side, `🎯 ${taker.p.name} coloca el balón en el punto de penalti…`);
      shot(pp.min, pp.side, 'pen', 0.76, taker, null);
      label = keep;
    };
    const api = {
      get finished() { return ended; },
      get minuteLabel() { return label; },
      get tickIndex() { return cursor; },
      get totalTicks() { return timeline.length; },
      get atHalfTime() { return timeline[cursor - 1]?.half === true; },
      get score() { return [sides[0].goals, sides[1].goals]; },
      get stats() { return sides.map(s => s.st); },
      side: i => ({ on: sides[i].on.map(e => ({ p: e.p, slot: e.slot, role: e.role, fatigue: e.fatigue })), bench: sides[i].benchLeft.slice(), subs: sides[i].subs, mentality: sides[i].mentality, pressing: sides[i].pressing, tempo: sides[i].tempo, width: sides[i].width, line: sides[i].line, focus: sides[i].focus }),
      /** Avanza un tick. Devuelve los eventos nuevos. */
      /** Penalti a favor de un equipo que elige lanzador (el partido espera). */
      get pendingPenalty() {
        if (!pendingPen) return null;
        const A = sides[pendingPen.side];
        const cands = A.on.filter(e => e.slot !== 'GK').map(e => ({ p: e.p, slot: e.slot, score: Math.round(penScore(e)) })).sort((a, b) => b.score - a.score).slice(0, 4);
        return { side: pendingPen.side, candidates: cands };
      },
      resolvePenalty(pid) { if (pendingPen) takePenalty(pid); const out = events.slice(evCursor); evCursor = events.length; return out; },
      get pendingProtest() { return pendingProtest; },
      resolveProtest(choice) { resolveProtest(choice); const out = events.slice(evCursor); evCursor = events.length; return out; },
      get mgrOff() { return PS != null && !!mgr[PS].r; },
      step() {
        if (ended) return [];
        if (pendingPen || pendingProtest) return [];
        if (cursor < timeline.length) stepTick(timeline[cursor++]);
        if (cursor >= timeline.length && !ended) { finish(); ended = true; }
        const out = events.slice(evCursor); evCursor = events.length;
        return out;
      },
      /** Corre hasta el descanso (incluido) o el final. */
      toHalfTime() { const out = []; while (!ended && !api.atHalfTime) { if (pendingPen) out.push(...api.resolvePenalty(null)); if (pendingProtest) out.push(...api.resolveProtest('calm')); out.push(...api.step()); } if (pendingPen) out.push(...api.resolvePenalty(null)); return out; },
      toEnd() { const out = []; while (!ended) { if (pendingPen) out.push(...api.resolvePenalty(null)); if (pendingProtest) out.push(...api.resolveProtest('calm')); out.push(...api.step()); } return out; },
      /** Cambios del entrenador: { side, mentality, pressing, subs: [{outId, inId}], manual, talk: {pid: boost} } */
      change(c) {
        const s = sides[c.side];
        if (s.mgrOff && (c.subs?.length || c.mentality !== undefined) && !c.assistant) return [];
        if (c.manual !== undefined) s.manual = c.manual;
        if (c.mentality !== undefined && c.mentality !== s.mentality) { s.mentality = c.mentality; push(timeline[Math.max(0, cursor - 1)].min, 'tactic', s.idx, `📋 ${s.name} cambia a mentalidad ${c.mentality > 0 ? 'ofensiva' : c.mentality < 0 ? 'defensiva' : 'equilibrada'}.`); }
        if (c.pressing !== undefined) s.pressing = c.pressing;
        for (const sub of c.subs || []) {
          const out = s.on.find(e => e.p.id === sub.outId);
          const inn = s.benchLeft.find(b => b.id === sub.inId);
          if (!out || !inn || s.subs >= 5) continue;
          s.benchLeft.splice(s.benchLeft.indexOf(inn), 1);
          const min = timeline[Math.max(0, cursor - 1)].min;
          s.on.splice(s.on.indexOf(out), 1, { p: inn, slot: out.slot, role: Depth ? Depth.bestRole(inn, out.slot) : null, fatigue: 1, from: min });
          ps(out.p, s.idx).off = min; ps(inn, s.idx).on = min; s.subs++;
          push(min, 'sub', s.idx, `🔁 Cambio en ${s.name}: entra ${inn.name}, sale ${out.p.name}.`, { pid: inn.id, outId: out.p.id });
        }
        str = sides.map(lineStrength);
        const out = events.slice(evCursor); evCursor = events.length;
        return out;
      },
      result() { if (!ended) api.toEnd(); return final; },
      askPenalties(side, v) { sides[side].askPen = v; },
      /** Ganchos para decisiones durante el partido. */
      hook: {
        rng: () => rng(),
        setPenTaker: (side, pid) => { sides[side].penTaker = pid; },
        boost: (side, pid, v) => { const e = sides[side].on.find(x => x.p.id === pid); if (e) e.p._talk = (e.p._talk || 0) + v; str = sides.map(lineStrength); },
        boostAll: (side, v) => { sides[side].on.forEach(e => { e.p._talk = (e.p._talk || 0) + v; }); str = sides.map(lineStrength); },
        fatigueAll: (side, v) => { sides[side].on.forEach(e => { e.fatigue = Math.max(0.84, e.fatigue - v); }); str = sides.map(lineStrength); },
        setKnock: (side, pid, v) => { const e = sides[side].on.find(x => x.p.id === pid); if (e) e.p._knock = v; },
        setHot: (side, pid, v) => { const e = sides[side].on.find(x => x.p.id === pid); if (e) e.p._hot = v; },
        cardRisk: (side, v) => { sides[side].cardRisk = v; },
        booked: side => [...sides[side].booked],
        event: (side, text, type = 'decision') => { push(timeline[Math.max(0, cursor - 1)].min, type, side, text); const out = events.slice(evCursor); evCursor = events.length; return out; },
        goal: (side, pid, text) => {
          const s = sides[side], e = s.on.find(x => x.p.id === pid);
          s.goals++; s.st.shots++; s.st.onT++;
          if (e) { ps(e.p, side).g++; ps(e.p, side).matchGoals++; }
          const sc = [sides[0].goals, sides[1].goals];
          push(timeline[Math.max(0, cursor - 1)].min, 'goal', side, `⚽ ¡GOL de ${s.name}! ${text} (${sc[0]}-${sc[1]})`, { pid, score: sc });
          const out = events.slice(evCursor); evCursor = events.length; return out;
        },
      },
    };
    return api;
  }

  function shootout(sides, rng) {
    const score = [0, 0];
    const takers = sides.map(s => s.on.filter(e => e.slot !== 'GK').sort((a, b) => effective(b.p, b.slot) - effective(a.p, a.slot)));
    const gk = sides.map(s => s.on.find(e => e.slot === 'GK'));
    const kick = (i, n) => {
      const t = takers[i][n % Math.max(1, takers[i].length)];
      const g = gk[1 - i];
      const p = 0.76 + ((t ? effective(t.p, t.slot) : 60) - (g ? effective(g.p, 'GK') : 50)) / 400;
      if (rng.chance(p)) score[i]++;
    };
    for (let n = 0; n < 5; n++) { kick(0, n); kick(1, n); }
    let n = 5;
    while (score[0] === score[1] && n < 30) { kick(0, n); kick(1, n); n++; }
    if (score[0] === score[1]) score[rng.chance(0.5) ? 0 : 1]++;
    return score;
  }

  const api = { simulateMatch, createMatch, effective, lineStrength };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CareerMatch = api;
})(typeof window !== 'undefined' ? window : globalThis);
