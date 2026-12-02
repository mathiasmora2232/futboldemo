/**
 * depth.js — Capa de profundidad al estilo FM/FC:
 *  · Atributos 0-100 (técnicos, mentales, físicos y de portero) derivados de la carta del jugador.
 *  · Roles por puesto (con atributos clave y efectos en el motor).
 *  · Rasgos de juego ("PlayStyles") con efectos concretos.
 *  · Posiciones secundarias (reconversión).
 *  · Clima y estado del césped.
 * Sin estado propio: todo se calcula sobre el jugador (con caché) o se guarda en él.
 */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const Core = isNode ? require('./core.js') : root.CareerCore;
  const { POS_GROUP } = Core;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ── atributos
  const ATTR_GROUPS = {
    tec: { label: 'Técnicos', keys: { fin: 'Remate', lon: 'Tiro lejano', hea: 'Cabeceo', pas: 'Pase', cro: 'Centros', dri: 'Regate', fir: 'Control', tec: 'Técnica', tck: 'Entradas', mar: 'Marcaje', fk: 'Faltas', pen: 'Penaltis' } },
    men: { label: 'Mentales', keys: { vis: 'Visión', dec: 'Decisiones', com: 'Compostura', posi: 'Colocación', otb: 'Desmarque', ant: 'Anticipación', cnc: 'Concentración', tea: 'Juego en equipo', wor: 'Sacrificio', agg: 'Agresividad', ldr: 'Liderazgo', det: 'Determinación' } },
    fis: { label: 'Físicos', keys: { pac: 'Velocidad', acc: 'Aceleración', sta: 'Resistencia', str: 'Fuerza', agi: 'Agilidad', jum: 'Salto' } },
    gk: { label: 'Portero', keys: { ref: 'Reflejos', ovo: 'Mano a mano', aer: 'Juego aéreo', han: 'Blocaje', kic: 'Saque', gpo: 'Colocación (POR)' } },
  };
  const ATTR_LABEL = Object.assign({}, ...Object.values(ATTR_GROUPS).map(g => g.keys));
  const CARD_OFF = {
    ST: [3, 6, -6, 1, -35, 0], LW: [8, 0, -1, 5, -35, -8], RW: [8, 0, -1, 5, -35, -8], CAM: [0, 0, 5, 5, -28, -10],
    CM: [-6, -6, 4, 1, -6, 0], CDM: [-8, -14, 0, -5, 3, 4], CB: [-10, -35, -12, -15, 4, 3], LB: [4, -25, -4, -4, 0, -2], RB: [4, -25, -4, -4, 0, -2], GK: [1, 0, -4, 3, -10, 0],
  };
  /** Carta de 6 valores (RIT, TIR, PAS, REG, DEF, FIS) o de portero: real de EA si existe, si no generada. */
  function card(p) {
    if (Array.isArray(p.attrs) && p.attrs.length === 6) { const d = p.ovr - (p.attrsOvr ?? p.ovr); return p.attrs.map(v => clamp(v + d, 20, 99)); }
    const off = CARD_OFF[p.pos] || CARD_OFF.CM;
    const h = Core.hashString('card:' + p.id);
    return off.map((o, i) => clamp(Math.round(p.ovr + o + (((h >> (i * 4)) & 15) - 7.5) * 0.8 - (p.age >= 31 && i === 0 ? (p.age - 30) * 2 : 0)), 25, 99));
  }
  const cache = new WeakMap();
  /** Atributos 0-100 del jugador (con mejoras de entrenamiento p.atb). */
  function attributes(p) {
    const sig = `${p.ovr}|${p.age}|${p.pos}|${JSON.stringify(p.atb || {})}`;
    const c = cache.get(p);
    if (c && c.sig === sig) return c.a;
    const [PAC, SHO, PAS, DRI, DEF, PHY] = card(p);
    const h = Core.hashString('attr:' + p.id);
    let k = 0;
    const n = (m = 1) => ((((h >>> ((k++ % 8) * 4)) & 15) - 7.5) / 1.3) * m; // ruido determinista ±6
    const exp = clamp((p.age - 22) * 1.2, -6, 9); // la experiencia sube lo mental
    const mental = p.ovr - 9 + exp;
    const g = POS_GROUP[p.pos];
    const wide = ['RB', 'LB', 'RW', 'LW'].includes(p.pos);
    const a = {
      fin: SHO + 2 + n(), lon: SHO - 4 + n(), hea: (PHY + (g === 'DEF' || p.pos === 'ST' ? SHO * 0.3 + DEF * 0.7 : SHO)) / 2 + (p.pos === 'CB' || p.pos === 'ST' ? 6 : -5) + n(),
      pas: PAS + 1 + n(), cro: PAS + (wide ? 4 : -7) + n(), dri: DRI + n(), fir: (DRI + PAS) / 2 + 2 + n(), tec: (DRI + PAS + SHO) / 3 + 3 + n(),
      tck: DEF + 2 + n(), mar: DEF + n(), fk: (SHO + PAS) / 2 - 9 + n(2), pen: SHO - 3 + n(1.5),
      vis: mental * 0.4 + PAS * 0.6 + n(), dec: mental + n(), com: mental + n(), posi: mental * 0.4 + DEF * 0.6 + n(), otb: mental * 0.4 + (SHO + PAC) / 2 * 0.6 + n(),
      ant: mental + n(), cnc: mental * 0.8 + DEF * 0.2 + n(), tea: mental * 0.8 + 12 + n(), wor: mental * 0.5 + PHY * 0.5 + n(), agg: PHY * 0.5 + 25 + n(2),
      ldr: mental * 0.55 + exp * 2.5 + 10 + n(2), det: mental * 0.6 + 28 + n(1.5),
      pac: PAC + n(0.5), acc: PAC + 2 + n(), sta: Core.staOf(p) + n(0.5), str: PHY + 3 + n(), agi: (PAC + DRI) / 2 + n(), jum: PHY + n(),
    };
    if (p.pos === 'GK') {
      const [DIV, HAN, KIC, REF, SPD, POS] = card(p);
      const low = v => v * 0.35 + 8 + n();
      Object.assign(a, { ref: REF + 2 + n(), ovo: (REF + POS) / 2 + n(), aer: (HAN + POS) / 2 + n(), han: HAN + n(), kic: KIC + n(), gpo: POS + 2 + n(),
        fin: low(20), lon: low(30), hea: low(35), pas: KIC * 0.6 + 10 + n(), cro: low(25), dri: low(30), fir: KIC * 0.5 + 15 + n(), tec: low(40), tck: low(30), mar: low(25), fk: low(30), pen: low(35),
        otb: low(25), posi: POS * 0.5 + 20 + n(), pac: SPD - 15 + n(), acc: SPD - 12 + n(), str: DIV * 0.5 + 30 + n(), jum: (DIV + HAN) / 2 - 5 + n() });
    } else Object.assign(a, { ref: 10 + n(0.5), ovo: 10, aer: 10, han: 10, kic: 15, gpo: 10 });
    for (const key of Object.keys(a)) a[key] = clamp(Math.round(a[key] + ((p.atb || {})[key] || 0)), 1, 99);
    cache.set(p, { sig, a });
    return a;
  }

  // ── roles por puesto: atributos clave y efectos en el motor (shoot/assist/head/def/press multiplicadores)
  const ROLES = {
    GK: { gk: { label: 'Portero', keys: ['ref', 'han', 'gpo', 'ovo'] }, sweeper: { label: 'Portero líbero', keys: ['ref', 'kic', 'acc', 'com'], fx: { press: 1.05, build: 1.05 } } },
    CB: { cb: { label: 'Central', keys: ['tck', 'mar', 'hea', 'posi'], fx: { def: 1.04 } }, bpd: { label: 'Central con salida', keys: ['pas', 'com', 'tck', 'vis'], fx: { build: 1.06, assist: 1.3 } }, stopper: { label: 'Central agresivo', keys: ['tck', 'agg', 'str', 'ant'], fx: { def: 1.05, card: 1.3 } } },
    RB: { fb: { label: 'Lateral', keys: ['tck', 'mar', 'pac', 'sta'], fx: { def: 1.03 } }, wb: { label: 'Carrilero', keys: ['cro', 'sta', 'pac', 'otb'], fx: { assist: 1.6, cross: 1.3, def: 0.97 } }, ifb: { label: 'Lateral invertido', keys: ['pas', 'dec', 'tck', 'posi'], fx: { build: 1.05 } } },
    CDM: { dm: { label: 'Mediocentro defensivo', keys: ['tck', 'posi', 'ant', 'cnc'], fx: { def: 1.05 } }, regista: { label: 'Regista', keys: ['pas', 'vis', 'com', 'tec'], fx: { assist: 1.5, build: 1.06 } }, anchor: { label: 'Ancla', keys: ['posi', 'mar', 'str', 'cnc'], fx: { def: 1.07, assist: 0.7 } } },
    CM: { cm: { label: 'Centrocampista', keys: ['pas', 'dec', 'tea', 'sta'] }, b2b: { label: 'Box to box', keys: ['sta', 'wor', 'otb', 'tck'], fx: { shoot: 1.4, press: 1.05 } }, mez: { label: 'Mezzala', keys: ['dri', 'otb', 'pas', 'tec'], fx: { shoot: 1.3, assist: 1.25 } }, dlp: { label: 'Organizador', keys: ['pas', 'vis', 'fir', 'com'], fx: { assist: 1.5, build: 1.05 } } },
    CAM: { am: { label: 'Mediapunta', keys: ['pas', 'vis', 'tec', 'otb'], fx: { assist: 1.2 } }, sha: { label: 'Segundo delantero', keys: ['otb', 'fin', 'com', 'ant'], fx: { shoot: 1.5, assist: 0.85 } }, enganche: { label: 'Enganche', keys: ['vis', 'pas', 'tec', 'fir'], fx: { assist: 1.6, press: 0.95 } } },
    RW: { w: { label: 'Extremo', keys: ['cro', 'dri', 'pac', 'acc'], fx: { cross: 1.3, assist: 1.2 } }, iw: { label: 'Extremo invertido', keys: ['dri', 'lon', 'fin', 'tec'], fx: { shoot: 1.5, assist: 0.9 } }, if: { label: 'Interior', keys: ['otb', 'fin', 'dri', 'com'], fx: { shoot: 1.35 } } },
    ST: { af: { label: 'Delantero de área', keys: ['fin', 'otb', 'com', 'ant'], fx: { shoot: 1.25, assist: 0.8 } }, tm: { label: 'Delantero tanque', keys: ['hea', 'str', 'jum', 'fin'], fx: { head: 1.6, assist: 1.1 } }, f9: { label: 'Falso 9', keys: ['pas', 'vis', 'dri', 'tec'], fx: { assist: 1.6, shoot: 0.8 } }, pf: { label: 'Delantero presionante', keys: ['wor', 'agg', 'sta', 'ant'], fx: { press: 1.08, shoot: 1.05 } } },
  };
  ROLES.LB = ROLES.RB; ROLES.LW = ROLES.RW;
  const DEFAULT_ROLE = { GK: 'gk', CB: 'cb', RB: 'fb', LB: 'fb', CDM: 'dm', CM: 'cm', CAM: 'am', RW: 'w', LW: 'w', ST: 'af' };
  /** Encaje (0-100) de un jugador en un rol. */
  function roleFit(p, slot, roleKey) {
    const r = (ROLES[slot] || {})[roleKey || DEFAULT_ROLE[slot]];
    if (!r) return 50;
    const a = attributes(p);
    return Math.round(r.keys.reduce((s, k) => s + a[k], 0) / r.keys.length);
  }
  /** Mejor rol para un jugador en un puesto. */
  function bestRole(p, slot) {
    const rs = Object.keys(ROLES[slot] || {});
    return rs.sort((x, y) => roleFit(p, slot, y) - roleFit(p, slot, x))[0] || DEFAULT_ROLE[slot];
  }
  const roleFx = (slot, roleKey) => (ROLES[slot]?.[roleKey || DEFAULT_ROLE[slot]]?.fx) || {};

  // ── rasgos de juego (PlayStyles)
  const TRAITS = {
    finesse: { label: 'Tiro colocado', icon: '🎯', need: p => attributes(p).fin >= 75 && attributes(p).tec >= 70, fx: { shoot: 1.08, finish: 1.06 } },
    power: { label: 'Disparo potente', icon: '💥', need: p => attributes(p).lon >= 75, fx: { longshot: 1.25 } },
    header: { label: 'Cabeceador', icon: '🗿', need: p => attributes(p).hea >= 75 && attributes(p).jum >= 65, fx: { head: 1.35 } },
    through: { label: 'Pase al hueco', icon: '🧠', need: p => attributes(p).vis >= 75 && attributes(p).pas >= 70, fx: { assist: 1.25 } },
    crosser: { label: 'Centro preciso', icon: '🎳', need: p => attributes(p).cro >= 75, fx: { cross: 1.3 } },
    dribbler: { label: 'Regateador', icon: '🪄', need: p => attributes(p).dri >= 80 && attributes(p).agi >= 65, fx: { chance: 1.03 } },
    rapid: { label: 'Velocista', icon: '⚡', need: p => attributes(p).pac >= 85, fx: { counter: 1.25 } },
    wall: { label: 'Muro', icon: '🧱', need: p => attributes(p).tck >= 75 && attributes(p).mar >= 75, fx: { def: 1.04 } },
    anticip: { label: 'Anticipación', icon: '🦅', need: p => attributes(p).ant >= 80 && POS_GROUP[p.pos] !== 'ATT', fx: { def: 1.03 } },
    freekick: { label: 'Especialista en faltas', icon: '🌀', need: p => attributes(p).fk >= 80, fx: { fk: 1.4 } },
    penalty: { label: 'Especialista en penaltis', icon: '⚽', need: p => attributes(p).pen >= 80, fx: { pen: 1.12 } },
    leader: { label: 'Líder', icon: '©️', need: p => attributes(p).ldr >= 80, fx: { morale: 1 } },
    engine: { label: 'Incansable', icon: '🔋', need: p => attributes(p).sta >= 80 && attributes(p).wor >= 70, fx: { drain: 0.85 } },
    reflex: { label: 'Reflejos felinos', icon: '🐈', need: p => p.pos === 'GK' && attributes(p).ref >= 80, fx: { save: 1.08 } },
    sweeperk: { label: 'Sale bien', icon: '🧤', need: p => p.pos === 'GK' && attributes(p).ovo >= 75, fx: { save: 1.04 } },
    clutch: { label: 'Decisivo', icon: '⭐', need: p => attributes(p).com >= 80 && attributes(p).det >= 75, fx: { late: 1.15 } },
  };
  /** Rasgos del jugador: los que cumple por atributos + los aprendidos (p.learned). */
  function traitsOf(p) {
    const out = [];
    for (const [k, t] of Object.entries(TRAITS)) if ((p.learned || []).includes(k) || t.need(p)) out.push(k);
    return out.slice(0, 5);
  }
  /** Multiplicador combinado de un efecto (rol + rasgos). */
  function fxOf(p, slot, role, key) {
    let m = roleFx(slot, role)[key] || 1;
    for (const t of traitsOf(p)) m *= TRAITS[t].fx[key] || 1;
    return m;
  }

  // ── posiciones secundarias
  /** Penalización por jugar en un puesto (0 = natural). Considera las posiciones aprendidas (p.alt). */
  function posPenalty(p, slot) {
    if (p.pos === slot || (p.alt || []).includes(slot)) return 0;
    const prog = p.retrain?.to === slot ? p.retrain.prog || 0 : 0;
    const pen = (Core.POS_COMPAT?.[slot] || {})[p.pos];
    const base = pen === undefined ? (slot === 'GK' || p.pos === 'GK' ? 35 : 12) : pen;
    return Math.round(base * (1 - prog / 100));
  }

  // ── clima y césped
  const WEATHER = {
    sun: { label: 'Soleado', icon: '☀️', fx: {} },
    clouds: { label: 'Nublado', icon: '⛅', fx: {} },
    rain: { label: 'Lluvia', icon: '🌧️', fx: { error: 1.6, control: -1, longshot: 1.15 } },
    storm: { label: 'Tormenta', icon: '⛈️', fx: { error: 2.1, control: -2, drain: 1.08, longshot: 1.2 } },
    heat: { label: 'Calor intenso', icon: '🥵', fx: { drain: 1.22 } },
    wind: { label: 'Viento fuerte', icon: '💨', fx: { longshot: 0.75, cross: 0.85 } },
    snow: { label: 'Nieve', icon: '❄️', fx: { error: 1.8, control: -1.5, drain: 1.05 } },
    fog: { label: 'Niebla', icon: '🌫️', fx: { longshot: 0.85 } },
  };
  const CLIMATE = { // probabilidades por país (sol, nubes, lluvia, tormenta, calor, viento, nieve, niebla)
    tropical: [30, 25, 22, 10, 10, 3, 0, 0], temperate: [25, 30, 25, 5, 3, 7, 2, 3], cold: [15, 30, 25, 3, 0, 8, 14, 5], desert: [55, 10, 2, 1, 30, 2, 0, 0], andean: [30, 30, 20, 5, 0, 8, 3, 4],
  };
  const COUNTRY_CLIMATE = { Ecuador: 'tropical', Colombia: 'tropical', Venezuela: 'tropical', Brazil: 'tropical', Paraguay: 'tropical', Peru: 'andean', Bolivia: 'andean', Mexico: 'tropical', 'Costa Rica': 'tropical', Panama: 'tropical', Honduras: 'tropical', Guatemala: 'tropical', 'El Salvador': 'tropical',
    'Saudi Arabia': 'desert', Qatar: 'desert', UAE: 'desert', Egypt: 'desert', Norway: 'cold', Sweden: 'cold', Finland: 'cold', Russia: 'cold', Iceland: 'cold', Scotland: 'cold', Canada: 'cold', Denmark: 'cold', Poland: 'cold', Ukraine: 'cold' };
  /** Clima de un partido (determinista por semilla, depende del país y del mes). */
  function weatherFor(country, month, seed) {
    const cl = CLIMATE[COUNTRY_CLIMATE[country] || 'temperate'].slice();
    const north = !['Argentina', 'Chile', 'Uruguay', 'Brazil', 'Paraguay', 'South Africa', 'Australia', 'New Zealand'].includes(country);
    const winter = north ? [11, 0, 1].includes(month) : [5, 6, 7].includes(month);
    const summer = north ? [5, 6, 7].includes(month) : [11, 0, 1].includes(month);
    if (!winter) cl[6] = 0; else { cl[6] *= 2.5; cl[4] = 0; }
    if (summer) cl[4] *= 2;
    const keys = Object.keys(WEATHER);
    let r = (Core.hashString(seed) % 1000) / 1000 * cl.reduce((a, b) => a + b, 0);
    for (let i = 0; i < keys.length; i++) { r -= cl[i]; if (r <= 0) return keys[i]; }
    return 'sun';
  }

  root.CareerDepth = { ATTR_GROUPS, ATTR_LABEL, attributes, card, ROLES, DEFAULT_ROLE, roleFit, bestRole, roleFx, TRAITS, traitsOf, fxOf, posPenalty, WEATHER, weatherFor };
  if (isNode) module.exports = root.CareerDepth;
})(typeof window !== 'undefined' ? window : globalThis);
