// game.js - Blitz Scrimmage engine: rules, AI and drawing.
// (c) Ethos Creative Works. All names, units and art are original.
(() => {
  const W = 900, H = 1400, TAU = Math.PI * 2;
  const canvas = document.getElementById("field");
  const ctx = canvas.getContext("2d");

  // ---------- Rules ----------
  const COMMANDERS = {
    vance: { name: "Marshal Ada Vance", side: "Cobalt Guard", perk: "Everything has 15% more health", color: "#4ba3f5", dark: "#1d4f85", hp: 1.15, speed: 1, rate: 1 },
    dax: { name: "Captain Dax Orro", side: "Ember Pact", perk: "Units move 15% faster and fire 10% faster", color: "#ff7d3b", dark: "#8a3410", hp: 1, speed: 1.15, rate: 1.1 },
  };
  const LEVELS = {
    easy: { income: 0.65, think: 3, wave: 5, first: 270 },
    normal: { income: 1, think: 1.6, wave: 8, first: 200 },
    hard: { income: 1.4, think: 0.9, wave: 10, first: 150 },
  };
  // Damage multipliers by weapon and target class. 0 = cannot hit.
  const VS = {
    bullet: { inf: 1, veh: 0.35, air: 0.5, bld: 0.25 },
    rocket: { inf: 0.5, veh: 1.2, air: 1.4, bld: 0.8 },
    shell: { inf: 0.6, veh: 1, air: 0, bld: 1 },
    blast: { inf: 1.2, veh: 0.8, air: 0, bld: 1.5 },
    flame: { inf: 1.8, veh: 0.8, air: 0, bld: 1.3 },
  };
  const UNITS = {
    rifle: { name: "Rifle Squad", tip: "Cheap. Good against infantry", from: "barracks", cost: 60, time: 4, hp: 80, spd: 46, r: 7, cls: "inf", wpn: "bullet", rng: 85, dmg: 8, cd: 0.5 },
    rocket: { name: "Bazooka Team", tip: "Beats vehicles and aircraft", from: "barracks", cost: 110, time: 6, hp: 75, spd: 40, r: 7, cls: "inf", wpn: "rocket", rng: 120, dmg: 26, cd: 1.6 },
    hauler: { name: "Ore Truck", tip: "Brings in credits by itself", from: "factory", cost: 200, time: 8, hp: 280, spd: 52, r: 11, cls: "veh" },
    buggy: { name: "Scout Jeep", tip: "Fast raider", from: "factory", cost: 110, time: 5, hp: 130, spd: 92, r: 9, cls: "veh", wpn: "bullet", rng: 95, dmg: 11, cd: 0.4 },
    tank: { name: "Bulwark Tank", tip: "Solid all-round tank", from: "factory", cost: 230, time: 9, hp: 330, spd: 50, r: 11, cls: "veh", wpn: "shell", rng: 115, dmg: 34, cd: 1.3 },
    mender: { name: "Repair Truck", tip: "Repairs units near it", from: "factory", cost: 160, time: 8, hp: 160, spd: 56, r: 9, cls: "veh" },
    heavy: { name: "Colossus", tip: "Cobalt only. Slow, twin guns", from: "factory", needs: "lab", only: "vance", cost: 460, time: 15, hp: 800, spd: 33, r: 14, cls: "veh", wpn: "shell", rng: 130, dmg: 68, cd: 1.5 },
    scorcher: { name: "Scorcher", tip: "Ember only. Short range fire", from: "factory", needs: "lab", only: "dax", cost: 390, time: 13, hp: 560, spd: 50, r: 13, cls: "veh", wpn: "flame", rng: 70, dmg: 13, cd: 0.18 },
    arty: { name: "Longshot Gun", tip: "Outranges defences", from: "factory", needs: "lab", cost: 360, time: 13, hp: 150, spd: 36, r: 11, cls: "veh", wpn: "blast", rng: 230, dmg: 75, cd: 3.2, splash: 38 },
    gunship: { name: "Kite Fighter", tip: "Flies over everything", from: "airpad", cost: 380, time: 13, hp: 230, spd: 95, r: 12, cls: "air", wpn: "rocket", rng: 105, dmg: 28, cd: 1 },
  };
  const BUILDINGS = {
    hq: { name: "Headquarters", hp: 6000, r: 34, power: 60 },
    power: { name: "Power Plant", tip: "+100 power", cost: 120, time: 5, hp: 750, r: 20, power: 100 },
    refinery: { name: "Refinery", tip: "Ore drop-off. Comes with a hauler", cost: 350, time: 9, hp: 1400, r: 26, power: -30 },
    barracks: { name: "Barracks", tip: "Trains infantry", cost: 180, time: 6, hp: 1050, r: 22, power: -15 },
    factory: { name: "Factory", tip: "Builds vehicles", cost: 350, time: 10, hp: 1500, r: 26, power: -30, needs: "refinery" },
    airpad: { name: "Airfield", tip: "Builds fighter planes", cost: 400, time: 11, hp: 1050, r: 23, power: -30, needs: "factory" },
    lab: { name: "Tech Lab", tip: "Unlocks top units and the Skyfall bombing run", cost: 500, time: 14, hp: 1050, r: 23, power: -45, needs: "factory" },
    turret: { name: "Gun Turret", tip: "Stops ground attacks", cost: 180, time: 6, hp: 900, r: 13, power: -10, needs: "barracks", wpn: "shell", rng: 160, dmg: 38, cd: 0.9 },
    flak: { name: "Flak Gun", tip: "Stops aircraft and armor", cost: 230, time: 7, hp: 800, r: 13, power: -15, needs: "barracks", wpn: "rocket", rng: 185, dmg: 40, cd: 1.3 },
  };
  const STRIKE = { cost: 400, cooldown: 150, delay: 2.5, dmg: 550, r: 95 };
  const UNIT_CAP = 40, QUEUE_CAP = 5, BUILD_RANGE = 200;
  const def = (k) => UNITS[k] || BUILDINGS[k];

  // ---------- State ----------
  let S = null;            // the whole match, plain JSON
  let ids = new Map();     // id -> entity
  let paused = true, rafId = null, lastTime = 0;
  // View only, never saved:
  let cam = { x: W / 2, y: H - 300 }, view = { w: 400, h: 400, z: 1 };
  let selected = new Set(), mode = null, fx = [], pointer = null, drag = null;
  let note = null; // { text, t }

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const cmd = (team) => COMMANDERS[S.teams[team].cmd];
  const done = (e) => !e.b || e.prog >= 1;
  const has = (team, k) => S.ents.some((e) => e.team === team && e.k === k && e.prog >= 1);
  const say = (text) => { note = { text, t: 2.5 }; };

  function add(team, k, x, y, prog = 1) {
    const d = def(k), b = k in BUILDINGS;
    const max = Math.round(d.hp * cmd(team).hp * (k === "hq" ? S.hqScale : 1));
    const e = { id: S.next++, team, k, x, y, a: team ? Math.PI / 2 : -Math.PI / 2, max, hp: b && prog < 1 ? max * 0.2 : max, cd: 0, tgt: 0, rt: 0 };
    if (b) Object.assign(e, { b: true, prog, q: [], qt: 0, rally: null, fix: false });
    else Object.assign(e, { o: "idle", ox: x, oy: y, bd: 1e9, bt: 0 });
    if (k === "hauler") Object.assign(e, { cargo: 0, ore: -1, mine: 0 });
    S.ents.push(e);
    ids.set(e.id, e);
    return e;
  }

  function newMatch(o) {
    const minutes = o.minutes ?? 10, me = o.commander in COMMANDERS ? o.commander : "vance";
    const them = me === "vance" ? "dax" : "vance";
    S = {
      v: 2, next: 1, time: 0, remaining: minutes * 60, minutes, level: o.level in LEVELS ? o.level : "normal",
      hqScale: { 10: 1, 25: 1.8, 45: 3, 60: 4 }[minutes] ?? 1,
      over: null, ents: [], shots: [], strikes: [], ore: [], rocks: [],
      teams: [me, them].map((c, i) => ({
        cmd: c, credits: 700, score: 0, strike: STRIKE.cooldown,
        ai: i || o.demo ? { t: 2, waves: 0, next: LEVELS[o.level]?.first ?? 140 } : null,
      })),
    };
    ids = new Map(); selected.clear(); fx = []; look.clear(); ground = groundCtx = null; mode = null; note = null;
    // Mirrored so neither side gets the better half.
    const mirror = (list, x, y, rest) => list.push({ x, y, ...rest }, { x: W - x, y: H - y, ...rest });
    mirror(S.ore, 200, H - 270, { amt: 4000, max: 4000, r: 46 });
    mirror(S.ore, 760, H - 420, { amt: 5000, max: 5000, r: 50 });
    mirror(S.ore, 170, H / 2 + 20, { amt: 7000, max: 7000, r: 58 });
    for (let i = 0, n = 0; i < 200 && n < 7; i++) {
      const r = 14 + Math.random() * 20, p = { x: 50 + Math.random() * (W - 100), y: H / 2 + 40 + Math.random() * 330 };
      const m = { x: W - p.x, y: H - p.y };
      if ([...S.ore, ...S.rocks].some((q) => dist(q, p) < q.r + r + 45) || dist(p, m) < 2 * r + 45) continue;
      mirror(S.rocks, p.x, p.y, { r }); n++;
    }
    for (const t of [0, 1]) {
      const y = t ? 130 : H - 130, f = t ? 1 : -1;
      add(t, "hq", W / 2, y);
      add(t, "power", W / 2 + f * 90, y);
      add(t, "refinery", W / 2 + f * 105, y + f * 85);
      add(t, "hauler", W / 2 + f * 160, y + f * 110);
      for (let i = -1; i <= 1; i++) add(t, "rifle", W / 2 + i * 24, y + f * 80);
    }
    cam = { x: W / 2, y: H - 260 };
  }

  // ---------- Economy and building ----------
  function power(team) {
    let make = 0, use = 0;
    for (const e of S.ents) if (e.b && e.team === team && e.prog >= 1) {
      const p = BUILDINGS[e.k].power;
      if (p > 0) make += p; else use -= p;
    }
    return { make, use, low: use > make };
  }
  const unitCount = (team) => S.ents.reduce((n, e) => n + (e.team !== team ? 0 : e.b ? e.q.length : 1), 0);

  // "" when allowed, otherwise the reason it isn't.
  function blocked(team, k) {
    const d = def(k), T = S.teams[team];
    if (d.only && d.only !== T.cmd) return "hidden";
    if (d.from && !has(team, d.from)) return `Needs ${BUILDINGS[d.from].name}`;
    if (d.needs && !has(team, d.needs)) return `Needs ${BUILDINGS[d.needs].name}`;
    if (T.credits < d.cost) return "Not enough credits";
    if (d.from && unitCount(team) >= UNIT_CAP) return `Unit limit is ${UNIT_CAP}`;
    return "";
  }
  function train(team, k) {
    const why = blocked(team, k);
    if (why) return why;
    const from = S.ents.filter((e) => e.team === team && e.k === UNITS[k].from && e.prog >= 1 && e.q.length < QUEUE_CAP)
      .sort((a, b) => a.q.length - b.q.length)[0];
    if (!from) return "Queue is full";
    from.q.push(k);
    S.teams[team].credits -= UNITS[k].cost;
    return "";
  }
  function canPlace(team, k, x, y) {
    const r = BUILDINGS[k].r;
    if (x < r + 8 || y < r + 8 || x > W - r - 8 || y > H - r - 8) return false;
    if (!S.ents.some((e) => e.b && e.team === team && Math.hypot(e.x - x, e.y - y) < BUILD_RANGE)) return false;
    for (const e of S.ents) if (e.b && Math.hypot(e.x - x, e.y - y) < radius(e) + r + 27) return false;
    for (const o of S.ore) if (Math.hypot(o.x - x, o.y - y) < o.r + r + 14) return false;
    for (const o of S.rocks) if (Math.hypot(o.x - x, o.y - y) < o.r + r + 27) return false;
    return true;
  }
  function place(team, k, x, y) {
    if (blocked(team, k) || !canPlace(team, k, x, y)) return false;
    S.teams[team].credits -= BUILDINGS[k].cost;
    add(team, k, x, y, 0);
    return true;
  }
  function launch(team, x, y) {
    const T = S.teams[team];
    if (T.strike > 0 || T.credits < STRIKE.cost || !has(team, "lab")) return false;
    T.credits -= STRIKE.cost; T.strike = STRIKE.cooldown;
    S.strikes.push({ team, x, y, t: STRIKE.delay });
    fx.push({ bomber: team ? 1 : -1, team, x, y, t: 4.6, life: 4.6 });
    return true;
  }

  // ---------- Simulation ----------
  function hurt(e, dmg, team) {
    if (e.hp <= 0) return;
    e.hp -= dmg; e.hit = S.time;
    if (e.hp > 0) return;
    const cost = def(e.k).cost ?? 1500;
    if (team !== e.team) S.teams[team].score += cost;
    boom(e.x, e.y, radius(e) * (e.b ? 1.6 : 1.3));
    wreck(e, look.get(e.id));
  }
  const radius = (e) => def(e.k).r;
  const canHit = (d, t) => d.wpn && VS[d.wpn][t.b ? "bld" : UNITS[t.k].cls] > 0;

  function acquire(e, d, reach) {
    let best = null, bs = Infinity;
    for (const t of S.ents) {
      if (t.team === e.team || t.hp <= 0 || !canHit(d, t)) continue;
      const g = dist(e, t) - radius(t);
      if (g > reach) continue;
      const s = g + (t.b && !BUILDINGS[t.k].wpn ? 90 : 0); // shoot what shoots back first
      if (s < bs) { bs = s; best = t; }
    }
    return best;
  }
  function fire(e, d, t) {
    e.cd = d.cd / (e.b ? 1 : cmd(e.team).rate);
    e.a2 = Math.atan2(t.y - e.y, t.x - e.x);
    const spd = { bullet: 520, rocket: 260, shell: 420, blast: 230, flame: 260 }[d.wpn];
    S.shots.push({ x: e.x + Math.cos(e.a2) * radius(e), y: e.y + Math.sin(e.a2) * radius(e), id: t.id, tx: t.x, ty: t.y, w: d.wpn, dmg: d.dmg, spl: d.splash || 0, spd, team: e.team });
    if (d.wpn !== "flame") { const m = radius(e) + (d.wpn === "bullet" ? 3 : 8); puff("flash", e.x + Math.cos(e.a2) * m, e.y + Math.sin(e.a2) * m, d.wpn === "bullet" ? 3.5 : 8, 2, 0.08); }
  }
  function steer(e, gx, gy, near, dt) {
    const d = UNITS[e.k], dx = gx - e.x, dy = gy - e.y, g = Math.hypot(dx, dy);
    if (g <= near) return true;
    const step = Math.min(d.spd * cmd(e.team).speed * dt, g);
    e.a = Math.atan2(dy, dx);
    let x = e.x + (dx / g) * step, y = e.y + (dy / g) * step;
    if (d.cls !== "air") {
      const push = (o, r) => {
        const ox = x - o.x, oy = y - o.y, q = Math.hypot(ox, oy) || 1, lim = r + d.r;
        if (q >= lim) return;
        const nx = ox / q, ny = oy / q;
        let side = Math.sign(-ny * dx + nx * dy);
        if (Math.abs(-ny * dx + nx * dy) < g * 0.12) side = e.id % 2 ? 1 : -1;
        x = o.x + nx * lim - ny * side * step; y = o.y + ny * lim + nx * side * step; // slide around it
      };
      for (const o of S.rocks) push(o, o.r);
      for (const o of S.ents) if (o.b) push(o, radius(o));
    }
    e.x = clamp(x, 10, W - 10); e.y = clamp(y, 10, H - 10);
    // Give up on spots that can't be reached, such as inside a crowd.
    if (g < e.bd - 3) { e.bd = g; e.bt = 0; } else if ((e.bt += dt) > 3) return true;
    return false;
  }
  function order(e, o, x, y, tgt = 0) {
    e.o = o; e.ox = clamp(x, 12, W - 12); e.oy = clamp(y, 12, H - 12); e.tgt = tgt; e.bd = 1e9; e.bt = 0; e.rt = 0;
  }
  function orderGroup(list, o, x, y) {
    const n = Math.ceil(Math.sqrt(list.length)), gap = 27;
    list.forEach((e, i) => order(e, o, x + ((i % n) - (n - 1) / 2) * gap, y + (Math.floor(i / n) - (n - 1) / 2) * gap));
  }

  function haul(e, dt) {
    if (e.o === "move") { if (steer(e, e.ox, e.oy, 4, dt)) e.o = "idle"; return; }
    const go = (t, near) => { if (e.goal !== t) { e.goal = t; e.bd = 1e9; e.bt = 0; } if (e.bt > 3) { e.bd = 1e9; e.bt = 0; } const o = t[0] === "o" ? S.ore[+t.slice(1)] : ids.get(+t); steer(e, o.x, o.y, near, dt); return dist(e, o) <= near; };
    if (e.cargo >= 100) {
      let home = null, hd = 1e9;
      for (const b of S.ents) if (b.team === e.team && b.prog >= 1 && (b.k === "refinery" || b.k === "hq")) { const g = dist(e, b); if (g < hd) { hd = g; home = b; } }
      if (home && go(String(home.id), radius(home) + 16)) {
        const T = S.teams[e.team];
        T.credits += e.cargo * (T.ai ? LEVELS[S.level].income : 1);
        if (!T.ai) fx.push({ t: 1, life: 1, x: e.x, y: e.y, text: "+100" });
        e.cargo = 0; e.ore = -1;
      }
      return;
    }
    if (!(S.ore[e.ore]?.amt >= 100) || e.ore < 0) {
      let bd = 1e9; e.ore = -1;
      S.ore.forEach((o, i) => { const g = dist(e, o); if (o.amt >= 100 && g < bd) { bd = g; e.ore = i; } });
      if (e.ore < 0) return;
    }
    const o = S.ore[e.ore];
    if (go("o" + e.ore, o.r * 0.75)) {
      e.mine += dt;
      if (e.mine >= 2.6) { e.mine = 0; e.cargo = 100; o.amt -= 100; }
    }
  }

  function stepUnit(e, dt) {
    const d = UNITS[e.k];
    if (e.cd > 0) e.cd -= dt;
    if (e.k === "hauler") return haul(e, dt);
    if (e.k === "mender" && (e.rt -= dt) <= 0) {
      e.rt = 0.5;
      let w = null;
      for (const f of S.ents) if (!f.b && f !== e && f.team === e.team && f.hp < f.max && dist(e, f) < 95 && (!w || f.hp / f.max < w.hp / w.max)) w = f;
      if (w) { w.hp = Math.min(w.max, w.hp + 12); fx.push({ t: 0.3, life: 0.3, x: e.x, y: e.y, x2: w.x, y2: w.y, c: "#9cf08a" }); }
    }
    let t = e.tgt ? ids.get(e.tgt) : null;
    if (t && t.hp <= 0) t = null;
    if (e.o === "attack" && !t) { e.o = "idle"; e.tgt = 0; }
    if (d.wpn && e.o !== "attack" && (e.rt -= dt) <= 0) {
      e.rt = 0.35;
      t = acquire(e, d, d.rng + (e.o === "move" ? 0 : 70));
      e.tgt = t ? t.id : 0;
    }
    if (t) {
      if (dist(e, t) - radius(t) <= d.rng) {
        if (e.cd <= 0) fire(e, d, t);
        if (e.o !== "move") return;
      } else if (e.o !== "move") { if (steer(e, t.x, t.y, 2, dt)) { e.bd = 1e9; e.bt = 0; } return; }
    }
    if (e.o === "move" || e.o === "amove") if (steer(e, e.ox, e.oy, 4, dt)) e.o = "idle";
  }

  function stepBuilding(e, dt, low) {
    const d = BUILDINGS[e.k], rate = low ? 0.5 : 1;
    if (e.prog < 1) {
      e.prog = Math.min(1, e.prog + dt / d.time);
      e.hp = Math.min(e.max, e.hp + (dt / d.time) * e.max * 0.8);
      if (e.prog >= 1) {
        if (e.k === "refinery") add(e.team, "hauler", e.x, e.y + (e.team ? 1 : -1) * (d.r + 14));
        if (!S.teams[e.team].ai) say(`${d.name} ready`);
      }
      return;
    }
    if (e.fix) {
      const T = S.teams[e.team];
      if (e.hp >= e.max || T.credits < 1) e.fix = false;
      else { e.hp = Math.min(e.max, e.hp + 30 * dt); T.credits -= 5 * dt; }
    }
    if (d.wpn) {
      if (e.cd > 0) e.cd -= dt * rate;
      if ((e.rt -= dt) <= 0) { e.rt = 0.3; e.tgt = acquire(e, d, d.rng)?.id ?? 0; }
      const t = e.tgt && ids.get(e.tgt);
      if (t && t.hp > 0 && e.cd <= 0) fire(e, d, t);
    }
    if (e.q.length) {
      e.qt += dt * rate;
      if (e.qt >= UNITS[e.q[0]].time) {
        e.qt = 0;
        const f = e.team ? 1 : -1, u = add(e.team, e.q.shift(), e.x + (Math.random() - 0.5) * 20, e.y + f * (d.r + 14));
        if (u.k !== "hauler") { const r = e.rally ?? { x: e.x, y: e.y + f * 85 }; order(u, "amove", r.x + (Math.random() - 0.5) * 50, r.y + (Math.random() - 0.5) * 50); }
      }
    }
  }

  // ---------- AI commander ----------
  const PLAN = ["power", "refinery", "barracks", "turret", "factory", "power", "flak", "turret", "lab", "refinery", "power", "airpad", "flak", "turret", "power", "factory", "turret", "flak", "power"];
  function think(team, dt) {
    const T = S.teams[team], A = T.ai, L = LEVELS[S.level], mine = S.ents.filter((e) => e.team === team), foe = S.ents.filter((e) => e.team !== team);
    if ((A.t -= dt) > 0) return;
    A.t = L.think;
    const count = {};
    for (const e of mine) count[e.k] = (count[e.k] || 0) + 1;
    const queued = mine.reduce((n, e) => n + (e.q?.filter((k) => k === "hauler").length ?? 0), 0);
    const p = power(team), hq = mine.find((e) => e.k === "hq");

    let want = p.use + 15 > p.make && !mine.some((e) => e.k === "power" && e.prog < 1) ? "power" : null;
    if (!want) { const seen = {}; for (const k of PLAN) if ((seen[k] = (seen[k] || 0) + 1) > (count[k] || 0)) { want = k; break; } }
    const building = mine.some((e) => e.b && e.prog < 1);
    if (want && !building && !blocked(team, want)) {
      const guard = want === "turret" || want === "flak", f = team ? 1 : -1;
      for (let i = 0; i < 50; i++) {
        const a = Math.random() * TAU, r = 60 + Math.random() * 170;
        if (place(team, want, hq.x + Math.cos(a) * r * 1.3, hq.y + (guard ? f * (90 + Math.random() * 140) : Math.sin(a) * r))) break;
      }
    }
    for (const e of mine) if (e.b && e.prog >= 1 && e.hp < e.max * 0.6 && T.credits > 250) e.fix = true;

    const army = mine.filter((e) => !e.b && UNITS[e.k].wpn);
    const saving = want && S.time > 60 ? def(want).cost * 0.6 : 0;
    if ((count.hauler || 0) + queued < Math.min(5, 1 + (count.refinery || 0))) train(team, "hauler");
    else if (army.length < 4 || T.credits > saving) {
      const pool = ["rifle", "rocket", "rocket", "buggy", "tank", "tank", "tank", "arty", "gunship", T.cmd === "vance" ? "heavy" : "scorcher", T.cmd === "vance" ? "heavy" : "scorcher"].filter((k) => !blocked(team, k));
      if (pool.length) train(team, pool[Math.floor(Math.random() * pool.length)]);
    }

    // Defend first, then attack in growing waves.
    const near = foe.find((f) => !f.b && UNITS[f.k].wpn && mine.some((b) => b.b && dist(b, f) < 230));
    const free = army.filter((e) => e.o === "idle" || e.o === "amove");
    if (near) for (const e of free) { if (dist(e, near) < 520 && !e.tgt) order(e, "amove", near.x, near.y); }
    else {
      const idle = army.filter((e) => e.o === "idle"), home = idle.filter((e) => dist(e, hq) < 380);
      for (const e of idle) if (!home.includes(e)) { const t = pick(foe, e); if (t) order(e, "amove", t.x, t.y); }
      if (S.time >= A.next && home.length >= Math.min(24, L.wave + A.waves * 2)) {
        const t = A.waves % 3 === 1 ? foe.find((f) => f.k === "refinery") : null, goal = t || pick(foe, hq);
        if (goal) { orderGroup(home, "amove", goal.x, goal.y); A.waves++; A.next = S.time + 60; }
      }
    }
    if (T.strike <= 0 && T.credits > STRIKE.cost) {
      let best = null, bs = 0;
      for (const f of foe) { const s = foe.reduce((n, g) => n + (dist(f, g) < STRIKE.r ? def(g.k).cost ?? 900 : 0), 0); if (s > bs) { bs = s; best = f; } }
      if (best) launch(team, best.x, best.y);
    }
  }
  const pick = (foe, from) => foe.filter((f) => f.b).sort((a, b) => dist(a, from) - dist(b, from))[0];

  function finish() {
    const alive = (t) => S.ents.some((e) => e.team === t && e.k === "hq" && e.hp > 0);
    let r = null, why = "";
    if (!alive(1)) { r = "win"; why = "Enemy headquarters destroyed"; }
    else if (!alive(0)) { r = "loss"; why = "Your headquarters was destroyed"; }
    else if (S.remaining <= 0) {
      const [a, b] = S.teams.map((t) => t.score);
      r = a > b ? "win" : a < b ? "loss" : "draw"; why = "Time's up. Most damage done wins";
    }
    if (r) { S.over = { r, why }; paused = true; selected.clear(); mode = null; }
  }

  function update(dt) {
    S.time += dt; S.remaining = Math.max(0, S.remaining - dt);
    for (const o of S.ore) o.amt = Math.min(o.max, o.amt + dt * 6);
    const low = [power(0).low, power(1).low];
    for (const t of [0, 1]) {
      const T = S.teams[t];
      T.credits += dt * 2;
      if (T.strike > 0 && has(t, "lab")) T.strike -= dt;
      if (T.ai) think(t, dt);
    }
    for (const e of S.ents.slice()) if (e.hp > 0) e.b ? stepBuilding(e, dt, low[e.team]) : stepUnit(e, dt);
    // Keep units from stacking
    const us = S.ents.filter((e) => !e.b);
    for (let i = 0; i < us.length; i++) for (let j = i + 1; j < us.length; j++) {
      const a = us[i], b = us[j], da = UNITS[a.k], db = UNITS[b.k];
      if ((da.cls === "air") !== (db.cls === "air") || (a.k === "hauler" && b.k === "hauler")) continue;
      const dx = b.x - a.x, dy = b.y - a.y, m = da.r + db.r + 2, q = dx * dx + dy * dy;
      if (q >= m * m) continue;
      const g = Math.sqrt(q) || 0.01, s = ((m - g) / g) * Math.min(0.5, dt * 6);
      a.x = clamp(a.x - dx * s, 8, W - 8); a.y = clamp(a.y - dy * s, 8, H - 8); b.x = clamp(b.x + dx * s, 8, W - 8); b.y = clamp(b.y + dy * s, 8, H - 8);
    }
    S.shots = S.shots.filter((s) => {
      const t = ids.get(s.id);
      if (t && t.hp > 0) { s.tx = t.x; s.ty = t.y; }
      const dx = s.tx - s.x, dy = s.ty - s.y, g = Math.hypot(dx, dy), step = s.spd * dt;
      if (g > step + 3) { s.x += (dx / g) * step; s.y += (dy / g) * step; return true; }
      const land = (e, m) => hurt(e, s.dmg * m * VS[s.w][e.b ? "bld" : UNITS[e.k].cls], s.team);
      if (s.spl) { boom(s.tx, s.ty, s.spl * 0.7); crater(s.tx, s.ty, 8, 0.6); for (const e of S.ents) if (e.team !== s.team && Math.hypot(e.x - s.tx, e.y - s.ty) < s.spl + radius(e)) land(e, 1); }
      else if (t && t.hp > 0) { land(t, 1); if (s.w !== "bullet") boom(s.tx, s.ty, s.w === "flame" ? 6 : 8); }
      return false;
    });
    S.strikes = S.strikes.filter((s) => {
      if ((s.t -= dt) > 0) return true;
      for (let i = 0; i < 9; i++) { const a = i * 2.4, q = STRIKE.r * 0.8 * Math.sqrt(i / 9), x = s.x + Math.cos(a) * q, y = s.y + Math.sin(a) * q; boom(x, y, 34); crater(x, y, 15); }
      for (const e of S.ents) if (e.team !== s.team) { const g = dist(e, s) - radius(e); if (g < STRIKE.r) hurt(e, STRIKE.dmg * (1 - 0.6 * Math.max(0, g) / STRIKE.r), s.team); }
      return false;
    });
    if (S.ents.some((e) => e.hp <= 0)) {
      S.ents = S.ents.filter((e) => { if (e.hp > 0) return true; ids.delete(e.id); selected.delete(e.id); return false; });
    }
    finish();
  }

  // ---------- Drawing ----------
  // ---------- Art ----------
  // Every picture is painted once at high resolution, then reused each frame.
  const RES = 4, GR = 1.5; // sprite and ground resolution
  const PAL = {
    vance: { hull: "#66756f", lit: "#93a29b", dim: "#3b4744", roof: "#50657a", roof2: "#3a4b5c", cloth: "#5c6c60", mark: "#4ba3f5" },
    dax: { hull: "#b3935f", lit: "#dcc08b", dim: "#735a34", roof: "#a4553a", roof2: "#7b3d29", cloth: "#a98d5b", mark: "#ff7d3b" },
  };
  const INK = "#1d201a", CONC = "#a09c8c", CONC2 = "#74715f";
  let seed = 1;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const box = (c, x, y, w, h, r = 3) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
  const disc = (c, x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
  const grad = (c, x0, y0, x1, y1, ...stops) => { const g = c.createLinearGradient(x0, y0, x1, y1); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; };
  const ball = (c, x, y, r, a, b) => { const g = c.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; disc(c, x, y, r); };

  function layer(size, paint, wear = 0) {
    const cv = document.createElement("canvas"); cv.width = cv.height = size * RES;
    const c = cv.getContext("2d"); c.scale(RES, RES); c.translate(size / 2, size / 2);
    paint(c);
    if (wear) { // dirt, chips and faded paint
      c.globalCompositeOperation = "source-atop";
      for (let i = 0; i < wear; i++) { c.fillStyle = ["#2a2416", "#5b4a2c", "#e8dfc0"][i % 3]; c.globalAlpha = 0.05 + rnd() * 0.14; const q = 0.3 + rnd() * 1.3; c.fillRect((rnd() - 0.5) * size, (rnd() - 0.5) * size, q * (1 + rnd() * 2), q); }
    }
    return { cv, size };
  }
  function shadowOf(l) {
    const cv = document.createElement("canvas"); cv.width = cv.height = l.cv.width;
    const c = cv.getContext("2d"); c.drawImage(l.cv, 0, 0); c.globalCompositeOperation = "source-in"; c.fillStyle = "#0c0e08"; c.fillRect(0, 0, cv.width, cv.height);
    return { cv, size: l.size };
  }
  const put = (c, l) => c.drawImage(l.cv, -l.size / 2, -l.size / 2, l.size, l.size);

  // --- Vehicles face right; the game rotates them ---
  function tracks(c, L, w, tw) {
    for (const s of [-1, 1]) {
      const y = s * (w / 2 - tw / 2) - tw / 2;
      c.fillStyle = grad(c, 0, y, 0, y + tw, "#171814", "#4c4a3f", "#171814"); box(c, -L / 2, y, L, tw, 1.6);
      c.fillStyle = "#0f100d"; for (let x = -L / 2 + 0.9; x < L / 2 - 0.6; x += 1.7) c.fillRect(x, y + 0.3, 0.6, tw - 0.6);
    }
  }
  function hull(c, P, L, w, nose) {
    c.fillStyle = grad(c, 0, -w / 2, 0, w / 2, P.lit, P.hull, P.hull, P.dim);
    c.beginPath(); c.moveTo(-L / 2, -w / 2); c.lineTo(L / 2 - nose, -w / 2); c.lineTo(L / 2, -w / 3); c.lineTo(L / 2, w / 3); c.lineTo(L / 2 - nose, w / 2); c.lineTo(-L / 2, w / 2); c.closePath(); c.fill();
    c.strokeStyle = "rgba(15,17,12,.65)"; c.lineWidth = 0.55; c.stroke();
    c.beginPath(); c.moveTo(L / 2 - nose, -w / 2); c.lineTo(L / 2 - nose, w / 2); c.moveTo(-L * 0.24, -w / 2); c.lineTo(-L * 0.24, w / 2); c.stroke();
    c.fillStyle = "rgba(15,17,12,.6)"; for (let i = 0; i < 4; i++) c.fillRect(-L / 2 + 1.2 + i * 1.3, -w * 0.3, 0.6, w * 0.6); // engine grille
    c.fillStyle = "#f3e9b8"; disc(c, L / 2 - 1, -w * 0.3, 0.6); disc(c, L / 2 - 1, w * 0.3, 0.6);
  }
  function barrel(c, P, from, to, y, w, brake = true) {
    c.fillStyle = grad(c, 0, y - w / 2, 0, y + w / 2, P.lit, P.dim, INK); c.fillRect(from, y - w / 2, to - from, w);
    if (brake) { c.fillStyle = INK; c.fillRect(to - 2, y - w * 0.8, 2.4, w * 1.6); }
  }
  function turretTop(c, P, l, w) {
    c.fillStyle = grad(c, 0, -w / 2, 0, w / 2, P.lit, P.hull, P.dim);
    c.beginPath(); c.moveTo(-l * 0.55, -w * 0.36); c.lineTo(-l * 0.2, -w / 2); c.lineTo(l * 0.3, -w * 0.42); c.lineTo(l * 0.5, -w * 0.2); c.lineTo(l * 0.5, w * 0.2); c.lineTo(l * 0.3, w * 0.42); c.lineTo(-l * 0.2, w / 2); c.lineTo(-l * 0.55, w * 0.36); c.closePath(); c.fill();
    c.strokeStyle = "rgba(12,14,10,.8)"; c.lineWidth = 0.6; c.stroke();
    c.fillStyle = P.mark; c.fillRect(-l * 0.52, -w * 0.33, l * 0.17, w * 0.66); // side colour stripe
    ball(c, -l * 0.08, -w * 0.16, w * 0.17, P.lit, P.dim); c.strokeStyle = INK; c.lineWidth = 0.4; c.stroke();
  }
  function wheels(c, xs, w) { c.fillStyle = "#171814"; for (const x of xs) for (const s of [-1, 1]) box(c, x - 2.1, s * w / 2 - 1.2, 4.2, 2.4, 0.8); }

  const VEHICLE = {
    tank: (P) => [(c) => { tracks(c, 25, 17, 4); hull(c, P, 24, 11.5, 4); }, (c) => { barrel(c, P, 4, 19, 0, 2); turretTop(c, P, 13, 10.5); }],
    heavy: (P) => [(c) => { tracks(c, 34, 25, 6); hull(c, P, 33, 16, 5); c.fillStyle = P.dim; box(c, -15, -12.4, 9, 2.4, 0.6); box(c, -3, 10, 9, 2.4, 0.6); }, (c) => { barrel(c, P, 6, 25, -3.2, 2.5); barrel(c, P, 6, 25, 3.2, 2.5); turretTop(c, P, 20, 17); }],
    scorcher: (P) => [(c) => { tracks(c, 29, 21, 5); hull(c, P, 28, 14, 4); ball(c, -10, -3.4, 3.2, "#d8cfae", "#6e6442"); ball(c, -10, 3.4, 3.2, "#d8cfae", "#6e6442"); }, (c) => { barrel(c, P, 4, 15, 0, 4); c.fillStyle = "#2b1c10"; c.fillRect(13.5, -2.6, 2.6, 5.2); c.fillStyle = "#ffb03a"; disc(c, 16, 0, 1.1); turretTop(c, P, 14, 12); }],
    arty: (P) => [(c) => { tracks(c, 25, 17, 4); hull(c, P, 24, 11.5, 3); c.fillStyle = "#3a2f1c"; for (let i = 0; i < 4; i++) box(c, -11, -4.4 + i * 2.3, 5, 1.7, 0.8); }, (c) => { barrel(c, P, -3, 26, 0, 2.6); c.fillStyle = grad(c, 0, -6, 0, 6, P.lit, P.hull, P.dim); c.beginPath(); c.moveTo(4.5, -6.5); c.lineTo(6.5, 0); c.lineTo(4.5, 6.5); c.lineTo(2.5, 6.5); c.lineTo(4, 0); c.lineTo(2.5, -6.5); c.fill(); c.fillStyle = P.mark; c.fillRect(-5, -2, 4, 4); }],
    buggy: (P) => [(c) => {
      wheels(c, [-6, 6.5], 11.5); c.fillStyle = grad(c, 0, -5, 0, 5, P.lit, P.hull, P.dim); box(c, -10, -4.8, 20, 9.6, 1.5); c.strokeStyle = INK; c.lineWidth = 0.5; c.stroke();
      c.fillStyle = "#2c2a20"; box(c, -7, -3.8, 9, 7.6, 1); c.fillStyle = "#6b5a3a"; for (const [x, y] of [[-1.6, -3.1], [-1.6, 0.5], [-5.8, -3.1], [-5.8, 0.5]]) box(c, x, y, 2.8, 2.6, 0.7);
      c.fillStyle = "#c6dde0"; c.fillRect(2.4, -4.2, 0.9, 8.4); c.fillStyle = P.mark; c.fillRect(5, -1.7, 3.4, 3.4); c.fillStyle = "#171814"; disc(c, -10, 0, 2.3);
    }, (c) => { c.fillStyle = INK; c.fillRect(-1, -0.7, 12, 1.4); ball(c, -2, 0, 2.4, P.lit, P.dim); }],
    hauler: (P) => [(c) => {
      wheels(c, [-10, -5, 8], 14); c.fillStyle = "#2a281f"; c.fillRect(-14, -2, 26, 4);
      c.fillStyle = grad(c, 0, -6, 0, 6, "#8b7750", "#55472c"); box(c, -15, -6.4, 18, 12.8, 1); c.fillStyle = "#332a1a"; box(c, -13.8, -5.2, 15.6, 10.4, 0.6); c.fillStyle = "rgba(160,135,90,.5)"; for (let i = 0; i < 4; i++) c.fillRect(-13.8, -4.8 + i * 2.6, 15.6, 0.5);
      c.fillStyle = grad(c, 0, -6, 0, 6, P.lit, P.hull, P.dim); box(c, 4, -5.6, 10.5, 11.2, 2); c.strokeStyle = INK; c.lineWidth = 0.5; c.stroke(); c.fillStyle = "#233036"; box(c, 7.4, -4.4, 2, 8.8, 0.5); c.fillStyle = P.mark; c.fillRect(4.6, -5, 1.6, 10);
    }],
    mender: (P) => [(c) => {
      wheels(c, [-7, 7], 12); c.fillStyle = grad(c, 0, -5.5, 0, 5.5, P.lit, P.hull, P.dim); box(c, 3.5, -4.8, 8.5, 9.6, 2); c.fillStyle = "#233036"; box(c, 6, -3.8, 1.7, 7.6, 0.4);
      c.fillStyle = grad(c, 0, -5.8, 0, 5.8, "#8a8a66", "#c9c59d", "#6a6a4a"); box(c, -12, -5.6, 15, 11.2, 1.2); c.strokeStyle = "rgba(40,40,25,.5)"; c.lineWidth = 0.5; for (let x = -9; x < 3; x += 3) { c.beginPath(); c.moveTo(x, -5.6); c.lineTo(x, 5.6); c.stroke(); }
      c.fillStyle = "#f4f1df"; disc(c, -4.5, 0, 3.7); c.fillStyle = "#3f7d3a"; c.fillRect(-7, -0.8, 5, 1.6); c.fillRect(-5.3, -2.5, 1.6, 5); c.fillStyle = P.mark; c.fillRect(3.6, -4.5, 1.3, 9);
    }],
    gunship: (P) => [(c) => {
      c.fillStyle = grad(c, 0, -21, 0, 21, P.hull, P.lit, P.hull, P.dim); c.beginPath(); c.moveTo(7, -3); c.lineTo(5, -20); c.quadraticCurveTo(1, -23, -1.5, -20); c.lineTo(-3.5, -3); c.lineTo(-3.5, 3); c.lineTo(-1.5, 20); c.quadraticCurveTo(1, 23, 5, 20); c.lineTo(7, 3); c.closePath(); c.fill(); c.strokeStyle = "rgba(12,14,10,.7)"; c.lineWidth = 0.5; c.stroke();
      c.fillStyle = P.mark; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(5.2, s * 16.5); c.lineTo(5.5, s * 14); c.lineTo(-2.4, s * 14); c.lineTo(-2, s * 16.5); c.fill(); }
      c.fillStyle = P.hull; c.beginPath(); c.moveTo(-14, 0); c.lineTo(-13, -7.5); c.lineTo(-17, -7.5); c.lineTo(-18, 0); c.lineTo(-17, 7.5); c.lineTo(-13, 7.5); c.fill(); c.stroke();
      c.fillStyle = grad(c, 0, -3.4, 0, 3.4, P.dim, P.lit, P.hull, P.dim); c.beginPath(); c.moveTo(13, -2.6); c.quadraticCurveTo(15, 0, 13, 2.6); c.lineTo(2, 3.3); c.lineTo(-18, 1); c.lineTo(-18, -1); c.lineTo(2, -3.3); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = "#26302f"; box(c, -4, -1.9, 7, 3.8, 1.9); c.fillStyle = "#b9d6da"; box(c, -2.6, -1.4, 2.4, 1.4, 0.6); c.fillStyle = INK; c.fillRect(9, -2.9, 0.7, 5.8);
      for (const s of [-1, 1]) c.fillRect(6, s * 8 - 0.4, 4, 0.8);
    }],
    rifle: (P) => [(c) => { for (const [x, y] of [[-4.5, -4.5], [-4.5, 4.5], [4, 0]]) soldier(c, P, x, y); }],
    rocket: (P) => [(c) => { soldier(c, P, -3, 4.6); soldier(c, P, 2, -3.6, true); }],
  };
  function soldier(c, P, x, y, tube) {
    c.save(); c.translate(x, y);
    c.fillStyle = "#3a2d1c"; c.fillRect(-4, -1.8, 2.6, 3.6); // pack
    c.fillStyle = grad(c, 0, -4, 0, 4, P.lit, P.cloth, P.dim); c.beginPath(); c.ellipse(-0.6, 0, 2.3, 4, 0, 0, TAU); c.fill(); c.strokeStyle = "rgba(12,14,10,.7)"; c.lineWidth = 0.4; c.stroke();
    if (tube) { c.fillStyle = "#4b4c35"; c.fillRect(-5.5, 1.6, 14, 2.1); c.fillStyle = INK; c.fillRect(7.6, 1.3, 1.2, 2.7); }
    else { c.fillStyle = "#4a321b"; c.fillRect(0, 1.7, 5, 1.2); c.fillStyle = INK; c.fillRect(4.6, 1.95, 4, 0.7); }
    ball(c, 0, 0, 2.5, P.lit, P.dim); c.strokeStyle = INK; c.lineWidth = 0.4; c.stroke();
    c.fillStyle = P.mark; c.fillRect(-1.9, -0.55, 3.2, 1.1);
    c.restore();
  }

  // --- Buildings, lit from the top left ---
  function dirt(c, r) { for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU, q = r * (0.72 + rnd() * 0.4), s = r * 0.42; const g = c.createRadialGradient(Math.cos(a) * q * 0.7, Math.sin(a) * q * 0.7, 0, Math.cos(a) * q * 0.7, Math.sin(a) * q * 0.7, s); g.addColorStop(0, "rgba(98,80,50,.4)"); g.addColorStop(1, "rgba(98,80,50,0)"); c.fillStyle = g; c.fillRect(-r * 1.6, -r * 1.6, r * 3.2, r * 3.2); } }
  function cast(c, x, y, w, h, d) { c.fillStyle = "rgba(12,14,8,.38)"; c.beginPath(); c.moveTo(x + w, y); c.lineTo(x + w + d, y + d); c.lineTo(x + w + d, y + h + d); c.lineTo(x + d, y + h + d); c.lineTo(x, y + h); c.lineTo(x + w, y + h); c.fill(); }
  function wall(c, x, y, w, h, col) { c.fillStyle = grad(c, 0, y, 0, y + h, col, "#2c241a"); c.fillRect(x, y, w, h); c.fillStyle = "rgba(20,16,10,.35)"; for (let j = 1; j < h; j += 1.4) c.fillRect(x, y + j, w, 0.25); }
  function gable(c, x, y, w, h, ht, P) { // tiled roof with a ridge along the middle
    cast(c, x, y, w, h + ht, ht + 3); wall(c, x + 0.8, y + h - 0.5, w - 1.6, ht, "#8d6a4c");
    c.fillStyle = "#e9d9a0"; for (let i = x + 4; i < x + w - 4; i += 6) c.fillRect(i, y + h + ht * 0.3, 2.2, ht * 0.4);
    c.fillStyle = grad(c, 0, y, 0, y + h / 2, P.roof, P.lit); c.fillRect(x, y, w, h / 2); c.fillStyle = grad(c, 0, y + h / 2, 0, y + h, P.roof, P.roof2); c.fillRect(x, y + h / 2, w, h / 2);
    c.fillStyle = "rgba(15,12,8,.28)"; for (let j = 1.6; j < h; j += 1.8) c.fillRect(x, y + j, w, 0.35); for (let i = 0; i < w; i += 2.4) for (let j = 0; j < h; j += 3.6) c.fillRect(x + i + (j % 2), y + j, 0.3, 1.8);
    c.fillStyle = "rgba(255,240,205,.5)"; c.fillRect(x, y + h / 2 - 0.4, w, 0.8);
  }
  function slab(c, x, y, w, h, ht) { // flat concrete roof
    cast(c, x, y, w, h + ht, ht + 3); wall(c, x, y + h - 0.5, w, ht, CONC2);
    c.fillStyle = grad(c, x, y, x + w, y + h, "#c3bfad", CONC, CONC2); c.fillRect(x, y, w, h); c.strokeStyle = "rgba(255,250,225,.4)"; c.lineWidth = 0.8; c.strokeRect(x + 0.6, y + 0.6, w - 1.2, h - 1.2); c.strokeStyle = "rgba(25,25,18,.4)"; c.lineWidth = 0.4; c.strokeRect(x + 2, y + 2, w - 4, h - 4);
  }
  function hut(c, x, y, w, h, P) { // corrugated half-round hut
    cast(c, x, y, w, h, 5); c.fillStyle = grad(c, 0, y, 0, y + h, P.dim, P.lit, P.hull, P.dim, "#1f221b"); box(c, x, y, w, h, 1);
    c.fillStyle = "rgba(15,17,12,.3)"; for (let i = 1; i < w; i += 1.6) c.fillRect(x + i, y, 0.5, h);
    c.fillStyle = "#4b3a22"; c.fillRect(x + w - 2.2, y + h * 0.28, 2.2, h * 0.44); c.fillStyle = P.mark; c.fillRect(x + 3, y + h * 0.2, 3, h * 0.6);
  }
  function bags(c, r, gap = 0) { const n = Math.round(r * 1.7); for (let i = 0; i < n; i++) { const a = (i / n) * TAU; if (gap && Math.abs(a - Math.PI / 2) < gap) continue; c.save(); c.translate(Math.cos(a) * r, Math.sin(a) * r); c.rotate(a + Math.PI / 2); c.fillStyle = grad(c, 0, -1.5, 0, 1.5, "#c9b688", "#7d6b45"); box(c, -2, -1.4, 4, 2.8, 1.2); c.strokeStyle = "rgba(35,28,14,.6)"; c.lineWidth = 0.35; c.stroke(); c.restore(); } }
  const flag = (c, x, y, P) => { c.fillStyle = "#1d1c16"; c.fillRect(x, y - 15, 1.1, 15); c.fillStyle = grad(c, x, 0, x + 13, 0, P.mark, P.mark, "#ffffff", P.mark); c.beginPath(); c.moveTo(x + 1, y - 15); c.quadraticCurveTo(x + 7, y - 18, x + 14, y - 14); c.lineTo(x + 14, y - 7); c.quadraticCurveTo(x + 7, y - 11, x + 1, y - 8); c.fill(); };
  const stack = (c, x, y, r) => { c.fillStyle = "rgba(12,14,8,.38)"; c.beginPath(); c.ellipse(x + r * 1.6, y + r * 1.6, r * 1.7, r, 0.78, 0, TAU); c.fill(); ball(c, x, y, r, "#c78a68", "#5c3423"); c.fillStyle = "#14110d"; disc(c, x, y, r * 0.55); };
  const tankTop = (c, x, y, r, P) => { c.fillStyle = "rgba(12,14,8,.38)"; disc(c, x + 3, y + 3.5, r); ball(c, x, y, r, "#d8d4c0", "#6c6a5a"); c.strokeStyle = "rgba(25,25,18,.5)"; c.lineWidth = 0.5; c.beginPath(); c.arc(x, y, r * 0.65, 0, TAU); c.stroke(); c.strokeStyle = P.mark; c.lineWidth = 1.3; c.beginPath(); c.arc(x, y, r * 0.9, 0, TAU); c.stroke(); };

  const HOUSE = {
    hq: (P) => [(c) => { dirt(c, 40); bags(c, 35, 0.35); slab(c, -26, -18, 52, 32, 7); slab(c, -14, -25, 28, 27, 6); c.fillStyle = P.mark; c.fillRect(-11, -8, 22, 2.4); c.fillStyle = INK; c.fillRect(-4, 14, 8, 7); c.fillStyle = "#e9d9a0"; for (const x of [-22, -14, 11, 19]) c.fillRect(x, 16, 4, 2); ball(c, -19, -9, 4.5, "#ddd9c6", "#6c6a5a"); c.strokeStyle = INK; c.lineWidth = 0.6; c.beginPath(); c.moveTo(20, -8); c.lineTo(20, -24); c.moveTo(16, -20); c.lineTo(24, -20); c.moveTo(17, -16); c.lineTo(23, -16); c.stroke(); flag(c, 0, -12, P); }],
    power: (P) => [(c) => { dirt(c, 24); gable(c, -18, -7, 36, 17, 6, P); stack(c, -9, -12, 4.6); stack(c, 6, -12, 4.6); c.fillStyle = "#3b3d33"; box(c, 9, 11, 9, 7, 1); c.fillStyle = "#ffe066"; c.fillRect(12, 13, 3, 3); }],
    refinery: (P) => [(c) => { dirt(c, 31); gable(c, -24, -20, 26, 32, 7, P); tankTop(c, 13, -12, 9, P); tankTop(c, 14, 10, 8, P); c.strokeStyle = "#4a483b"; c.lineWidth = 2; c.beginPath(); c.moveTo(2, -4); c.lineTo(14, -2); c.lineTo(14, 4); c.stroke(); c.fillStyle = "#c99a2c"; for (let i = 0; i < 12; i++) disc(c, -4 + rnd() * 9, 17 + rnd() * 6, 1 + rnd() * 1.3); }],
    barracks: (P) => [(c) => { dirt(c, 26); hut(c, -19, -18, 36, 14, P); hut(c, -19, 3, 36, 14, P); c.fillStyle = "#7a6135"; for (let i = 0; i < 3; i++) box(c, -16 + i * 5, -2.4, 4, 3.4, 0.4); }],
    factory: (P) => [(c) => { dirt(c, 31); cast(c, -25, -22, 50, 38, 11); wall(c, -25, 9, 50, 9, "#8d6a4c"); for (let i = 0; i < 4; i++) { const y = -22 + i * 8; c.fillStyle = grad(c, 0, y, 0, y + 5.4, P.roof, P.roof2); c.fillRect(-25, y, 50, 5.4); c.fillStyle = grad(c, -25, 0, 25, 0, "#a9c5c8", "#e4f1ee", "#7f9b9f"); c.fillRect(-25, y + 5.4, 50, 2.6); c.fillStyle = "rgba(20,24,20,.6)"; for (let x = -25; x < 25; x += 4) c.fillRect(x, y + 5.4, 0.5, 2.6); } c.fillStyle = "#16150f"; c.fillRect(-11, 9.5, 22, 9); c.fillStyle = "#d9a92e"; for (let x = -11; x < 11; x += 4.4) c.fillRect(x, 9.5, 2.2, 1.5); stack(c, 19, -18, 3.8); c.fillStyle = P.mark; c.fillRect(-22, 11, 7, 3.4); }],
    airpad: (P) => [(c) => { dirt(c, 30); c.fillStyle = "rgba(12,14,8,.25)"; c.fillRect(-21, -5, 46, 22); c.fillStyle = grad(c, 0, -6, 0, 16, "#6f6e63", "#57564c"); c.fillRect(-23, -5, 46, 20); c.fillStyle = "#e8e3cd"; for (let x = -20; x < 20; x += 8) c.fillRect(x, 4.3, 5, 1.2); c.fillRect(-22, -3, 1.2, 16); c.fillRect(20.8, -3, 1.2, 16); hut(c, -20, -22, 24, 15, P); c.fillStyle = "#c9c4b0"; c.fillRect(11, -20, 9, 9); c.fillStyle = "#26302f"; c.fillRect(12, -13, 7, 1.6); c.strokeStyle = "#1d1c16"; c.lineWidth = 0.7; c.beginPath(); c.moveTo(16, -20); c.lineTo(16, -26); c.stroke(); c.fillStyle = P.mark; c.fillRect(16, -26, 6, 3); }],
    lab: (P) => [(c) => { dirt(c, 27); slab(c, -20, -13, 40, 25, 6); ball(c, -6, -2, 10.5, "#e8e5d6", "#77766a"); c.strokeStyle = "rgba(40,40,32,.45)"; c.lineWidth = 0.5; for (const q of [3.5, 7]) { c.beginPath(); c.arc(-6, -2, q, 0, TAU); c.stroke(); } c.fillStyle = P.mark; c.fillRect(8, -10, 9, 3); c.strokeStyle = INK; c.lineWidth = 0.7; c.beginPath(); c.moveTo(13, 4); c.lineTo(13, -23); c.moveTo(9, 4); c.lineTo(13, -23); c.lineTo(17, 4); for (const y of [-14, -7, -1]) { c.moveTo(10.5, y); c.lineTo(15.5, y); } c.stroke(); c.fillStyle = "#ff4a3a"; disc(c, 13, -23, 1.1); }],
    turret: (P) => [(c) => { dirt(c, 17); c.fillStyle = "#4d4028"; disc(c, 0, 0, 12); bags(c, 13); bags(c, 11); }, (c) => { c.fillStyle = "#33301f"; c.fillRect(-11, -3.4, 9, 1.4); c.fillRect(-11, 2, 9, 1.4); barrel(c, P, -4, 20, 0, 2.6); c.fillStyle = grad(c, 0, -7, 0, 7, P.lit, P.hull, P.dim); c.beginPath(); c.moveTo(1, -7.5); c.lineTo(4, -6.5); c.lineTo(5, 0); c.lineTo(4, 6.5); c.lineTo(1, 7.5); c.lineTo(2, 0); c.fill(); c.strokeStyle = INK; c.lineWidth = 0.5; c.stroke(); c.fillStyle = P.mark; c.fillRect(-5, -2.2, 4, 4.4); }],
    flak: (P) => [(c) => { dirt(c, 17); c.fillStyle = CONC2; disc(c, 0, 0, 12); ball(c, 0, 0, 9, "#b9b5a3", "#6b6857"); bags(c, 13); }, (c) => { c.fillStyle = "#33301f"; disc(c, 0, 0, 5.5); for (const y of [-4.6, -2, 2, 4.6]) barrel(c, P, -4, 17, y, 1.4); c.fillStyle = grad(c, 0, -7, 0, 7, P.lit, P.hull, P.dim); box(c, -5, -7, 6.5, 14, 1.5); c.strokeStyle = INK; c.lineWidth = 0.5; c.stroke(); c.fillStyle = P.mark; c.fillRect(-4, -5.5, 2.2, 11); }],
  };
  const cache = {};
  function art(k, side) {
    const key = k + side;
    if (cache[key]) return cache[key];
    seed = 7 + k.length * 131 + k.charCodeAt(0);
    const b = k in BUILDINGS, size = Math.ceil(def(k).r * (b ? 3.4 : 4.2)) + 14, [base, top] = (b ? HOUSE : VEHICLE)[k](PAL[side]);
    const out = { base: layer(size, base, b ? 260 : UNITS[k].cls === "inf" ? 0 : 160) };
    if (top) { out.top = layer(size, top, 60); out.topShade = shadowOf(out.top); }
    if (!b) out.shade = shadowOf(out.base);
    return (cache[key] = out);
  }
  // Draws one thing centred on 0,0. Also used for the build buttons.
  function sprite(c, k, side, a, ta) {
    const A = art(k, side), air = UNITS[k]?.cls === "air", al = c.globalAlpha;
    const cast2 = (l, ang, dx, dy, o) => { c.save(); c.globalAlpha = al * o; c.translate(dx, dy); c.rotate(ang); put(c, l); c.restore(); };
    if (A.shade) air ? cast2(A.shade, a, 15, 22, 0.28) : cast2(A.shade, a, 1.8, 2.6, 0.42);
    c.save(); if (A.shade) c.rotate(a); put(c, A.base); c.restore();
    if (A.top) { cast2(A.topShade, ta, 1.3, 1.9, 0.4); c.save(); c.rotate(ta); put(c, A.top); c.restore(); }
    if (air) { c.save(); c.rotate(a); c.fillStyle = "rgba(235,235,215,.22)"; c.beginPath(); c.ellipse(14.5, 0, 1.6, 8.5, 0, 0, TAU); c.fill(); c.restore(); }
  }

  // --- Terrain: painted once per match, then marked by tracks and craters ---
  let ground = null, groundCtx = null;
  function makeGround() {
    seed = 11 + Math.round((S?.rocks[0]?.x ?? 50) * 97);
    ground = document.createElement("canvas"); ground.width = W * GR; ground.height = H * GR;
    const g = (groundCtx = ground.getContext("2d")); g.scale(GR, GR);
    g.fillStyle = "#636a42"; g.fillRect(0, 0, W, H);
    const blot = (x, y, r, col, a) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, col); q.addColorStop(1, col + "00"); g.globalAlpha = a; g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); g.globalAlpha = 1; };
    for (let i = 0; i < 420; i++) blot(rnd() * W, rnd() * H, 30 + rnd() * 110, ["#4d5a34", "#7b7648", "#58633c", "#877a4e", "#6d7a45"][i % 5], 0.3);
    // Dirt roads joining the two bases
    const road = (pts) => { g.lineCap = g.lineJoin = "round"; for (const [w, col] of [[44, "rgba(112,94,60,.25)"], [34, "rgba(124,104,68,.55)"], [26, "rgba(140,119,80,.6)"]]) { g.strokeStyle = col; g.lineWidth = w; path(pts); } g.strokeStyle = "rgba(78,62,38,.5)"; g.lineWidth = 3; for (const o of [-6, 6]) path(pts.map(([x, y]) => [x + o, y])); };
    const path = (p) => { g.beginPath(); g.moveTo(...p[0]); for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(...p[i], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2); g.lineTo(...p[p.length - 1]); g.stroke(); };
    road([[W / 2, 150], [W / 2 + 130, 400], [W / 2 + 40, 620], [W / 2, H / 2], [W / 2 - 40, H - 620], [W / 2 - 130, H - 400], [W / 2, H - 150]]); road([[-20, H / 2 - 60], [250, H / 2 - 90], [W / 2, H / 2], [650, H / 2 + 90], [W + 20, H / 2 + 60]]);
    // Grass, stones
    for (let i = 0; i < 15000; i++) { const x = rnd() * W, y = rnd() * H; g.globalAlpha = 0.18 + rnd() * 0.3; g.fillStyle = ["#3f4a2a", "#8d8f58", "#a39a63", "#2f3a20"][i % 4]; g.fillRect(x, y, 0.8, 1 + rnd() * 2.4); }
    g.globalAlpha = 1;
    for (let i = 0; i < 260; i++) { const x = rnd() * W, y = rnd() * H, r = 0.8 + rnd() * 1.8; g.fillStyle = "rgba(20,20,12,.35)"; disc(g, x + 0.8, y + 1, r); ball(g, x, y, r, "#b5af98", "#6a6552"); }
    for (let i = 0; i < 26; i++) crater(rnd() * W, 330 + rnd() * (H - 660), 9 + rnd() * 13, 0.7);
    // Wood line along the edges
    for (const s of [0, 1]) for (let y = 0; y < H; y += 17) if (Math.abs(y - (H / 2 + (s ? 60 : -60))) > 45) tree(g, s ? W + 4 - rnd() * 12 : rnd() * 12 - 4, y + rnd() * 8, 9 + rnd() * 7);
    for (const s of [0, 1]) for (let x = 0; x < W; x += 17) tree(g, x + rnd() * 8, s ? H + 3 - rnd() * 9 : rnd() * 9 - 3, 9 + rnd() * 7);
    S?.rocks.forEach((o, i) => [boulder, copse, ruin][(i >> 1) % 3](g, o.x, o.y, o.r));
  }
  function tree(g, x, y, r) { g.fillStyle = "rgba(12,15,7,.4)"; disc(g, x + r * 0.45, y + r * 0.55, r); for (let i = 0; i < 9; i++) { const a = rnd() * TAU, q = r * 0.55 * Math.sqrt(rnd()); ball(g, x + Math.cos(a) * q, y + Math.sin(a) * q, r * (0.4 + rnd() * 0.25), ["#6f8045", "#5d7140", "#7b8a4c"][i % 3], "#2a3a1e"); } }
  const copse = (g, x, y, r) => { for (let i = 0; i < 7; i++) { const a = i * 2.4, q = r * 0.62 * Math.sqrt(i / 7); tree(g, x + Math.cos(a) * q, y + Math.sin(a) * q, r * 0.52); } };
  function boulder(g, x, y, r) { const p = Array.from({ length: 11 }, (_, i) => { const a = (i / 11) * TAU, q = r * (0.84 + rnd() * 0.2); return [Math.cos(a) * q, Math.sin(a) * q]; }); const poly = (dx, dy, s, f) => { g.fillStyle = f; g.beginPath(); p.forEach(([a, b]) => g.lineTo(x + dx + a * s, y + dy + b * s)); g.fill(); }; poly(5, 7, 1, "rgba(12,14,8,.42)"); poly(0, 0, 1, "#4c4a3e"); poly(-1, -2, 0.9, "#6e6a58"); poly(-3, -4, 0.66, "#8d8973"); poly(-5, -6, 0.36, "#aba78f"); }
  function ruin(g, x, y, r) { const w = r * 1.5, x0 = x - w / 2, y0 = y - w / 2; g.fillStyle = "rgba(12,14,8,.35)"; g.fillRect(x0 + 5, y0 + 6, w, w); g.fillStyle = "#5a4c36"; g.fillRect(x0, y0, w, w); for (let i = 0; i < 40; i++) { g.fillStyle = ["#8a6a50", "#a39a84", "#4a3d2b", "#6e5038"][i % 4]; g.fillRect(x0 + rnd() * w * 0.92, y0 + rnd() * w * 0.92, 1.5 + rnd() * 3, 1.5 + rnd() * 2.4); } const seg = (a, b, c, d) => { g.fillStyle = "#3f3428"; g.fillRect(a, b + 2.5, c, d); g.fillStyle = "#b8ad94"; g.fillRect(a, b, c, d); }; seg(x0, y0, w * 0.75, 3.4); seg(x0, y0, 3.4, w * 0.95); seg(x0 + w - 3.4, y0 + w * 0.35, 3.4, w * 0.5); seg(x0 + w * 0.1, y0 + w - 3.4, w * 0.4, 3.4); }
  function crater(x, y, r, al = 0.85) {
    if (!groundCtx) return;
    const g = groundCtx, n = 14, shape = (k, col, ox = 0, oy = 0) => { g.fillStyle = col; g.beginPath(); for (let i = 0; i < n; i++) { const a = (i / n) * TAU, q = r * k * (0.82 + 0.3 * Math.abs(Math.sin(i * 1.9 + x))); g.lineTo(x + ox + Math.cos(a) * q, y + oy + Math.sin(a) * q * 0.9); } g.fill(); };
    g.globalAlpha = al * 0.35; shape(1.55, "#5a4a2e"); g.globalAlpha = al * 0.6; shape(1.15, "#94805a"); g.globalAlpha = al; shape(0.9, "#544529", 0.5, 0.5); shape(0.68, "#352b1a", -r * 0.06, -r * 0.08); shape(0.4, "#241d11", -r * 0.1, -r * 0.14);
    for (let i = 0; i < 9; i++) { const a = i * 2.4 + x, q = r * (1.1 + ((i * 5) % 7) / 8); g.fillStyle = i % 2 ? "#3d321f" : "#9c8862"; g.fillRect(x + Math.cos(a) * q, y + Math.sin(a) * q, 1.5, 1.2); }
    g.globalAlpha = 1;
  }
  function wreck(e, m) {
    crater(e.x, e.y, radius(e) * (e.b ? 0.9 : 0.6), 0.8);
    if (!groundCtx || e.b || UNITS[e.k].cls === "inf") return;
    const g = groundCtx, A = art(e.k, S.teams[e.team].cmd); g.save(); g.translate(e.x, e.y); g.rotate(m?.a ?? e.a); put(g, A.base); g.globalAlpha = 0.72; put(g, A.shade); g.restore();
  }

  // --- Particles ---
  let puffs = null, lite = false, slow = 0; // lite: fewer effects on slow computers
  function makePuffs() {
    const mk = (...stops) => { const cv = document.createElement("canvas"); cv.width = cv.height = 64; const c = cv.getContext("2d"), g = c.createRadialGradient(32, 32, 0, 32, 32, 32); stops.forEach(([p, col]) => g.addColorStop(p, col)); c.fillStyle = g; c.fillRect(0, 0, 64, 64); return cv; };
    puffs = {
      fire: mk([0, "rgba(255,250,205,1)"], [0.3, "rgba(255,196,72,.95)"], [0.62, "rgba(226,88,22,.7)"], [1, "rgba(90,24,6,0)"]),
      smoke: mk([0, "rgba(38,35,30,.75)"], [0.55, "rgba(52,48,41,.45)"], [1, "rgba(60,56,48,0)"]),
      dust: mk([0, "rgba(158,138,98,.6)"], [1, "rgba(158,138,98,0)"]),
      flash: mk([0, "rgba(255,255,235,1)"], [0.4, "rgba(255,226,140,.8)"], [1, "rgba(255,170,60,0)"]),
    };
  }
  function puff(img, x, y, r0, r1, life, vx = 0, vy = 0, al = 1) { if (fx.length < (lite ? 90 : 320)) fx.push({ img, x, y, r0, r1, t: life, life, vx, vy, al }); }
  function boom(x, y, r) {
    puff("flash", x, y, r * 1.5, r * 0.4, 0.12);
    const n = r < 12 ? 1 : lite ? 3 : Math.min(9, 3 + r / 8);
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, q = Math.random() * r * 0.5, v = r * 0.9 * Math.random(); puff("fire", x + Math.cos(a) * q, y + Math.sin(a) * q, r * 0.35, r * 0.85, 0.25 + Math.random() * 0.3, Math.cos(a) * v, Math.sin(a) * v); }
    if (r >= 12) for (let i = 0; i < n; i++) { const a = Math.random() * TAU; puff("smoke", x + Math.cos(a) * r * 0.4, y + Math.sin(a) * r * 0.4, r * 0.4, r * 1.1, 0.9 + Math.random() * 0.9, 9 + Math.cos(a) * 8, -14 + Math.sin(a) * 8, 0.75); }
    else puff("dust", x, y, 3, r * 1.2, 0.4);
  }

  // View-only details per entity: smooth turning, tracks, smoke. Never saved.
  let look = new Map();
  const turn = (a, b, s) => { const d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + clamp(d, -s, s); };
  function animate(dt) {
    for (const f of fx) { f.t -= dt; if (f.img) { f.x += f.vx * dt; f.y += f.vy * dt; } }
    fx = fx.filter((f) => f.t > 0);
    if (look.size > S.ents.length + 60) look = new Map([...look].filter(([id]) => ids.has(id)));
    for (const e of S.ents) {
      let m = look.get(e.id);
      if (!m) look.set(e.id, (m = { x: e.x, y: e.y, a: e.a, ta: e.a, d: 0, mv: 0 }));
      const dx = e.x - m.x, dy = e.y - m.y, moved = Math.hypot(dx, dy), aim = e.tgt && e.a2 !== undefined ? e.a2 : e.a;
      m.x = e.x; m.y = e.y; m.ta = turn(m.ta, aim, dt * 7);
      if (!e.b) {
        const cls = UNITS[e.k].cls;
        m.mv += ((moved > 0.25 ? 1 : 0) - m.mv) * Math.min(1, dt * 3);
        if (cls === "air") m.a = turn(m.a, m.mv > 0.5 ? e.a : S.time * 1.9 + e.id + Math.PI / 2, dt * 6);
        else if (moved > 0.05 || cls === "inf") m.a = turn(m.a, cls === "inf" && e.tgt ? aim : e.a, dt * 8);
        if (cls === "veh" && (m.d += moved) > 5) {
          m.d = 0;
          if (groundCtx) { const g = groundCtx, w = radius(e) * 0.62; g.save(); g.translate(e.x, e.y); g.rotate(m.a); g.fillStyle = "rgba(58,46,27,.13)"; g.fillRect(-4, -w - 1.5, 5, 3); g.fillRect(-4, w - 1.5, 5, 3); g.restore(); }
          if (!lite && Math.random() < 0.3) puff("dust", e.x - Math.cos(m.a) * radius(e), e.y - Math.sin(m.a) * radius(e), 3, 9, 0.7, 0, -4, 0.6);
        }
      }
      const f = e.hp / e.max;
      if (e.prog !== undefined ? e.prog >= 1 : UNITS[e.k].cls !== "inf") {
        if (f < 0.5 && Math.random() < dt * (f < 0.25 ? 7 : 3)) { puff("smoke", e.x, e.y - 4, 4, 14, 1.5, 9, -20, 0.8); if (f < 0.25) puff("fire", e.x + (Math.random() - 0.5) * radius(e), e.y - 2, 3, 6, 0.35, 0, -12); }
        else if ((e.k === "power" || e.k === "factory") && !lite && Math.random() < dt * 2) puff("smoke", e.x + (e.k === "power" ? -9 + (Math.random() < 0.5 ? 15 : 0) : 19), e.y - (e.k === "power" ? 14 : 20), 2, 9, 2, 9, -16, 0.4);
      }
    }
  }

  const MAP = () => { const w = Math.min(84, view.cw * 0.22), h = (w * H) / W; return { x: view.cw - w - 8, y: 8, w, h }; };
  function resize() {
    const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (!r.width || !r.height) return;
    view.cw = r.width; view.ch = r.height; view.dpr = dpr;
    view.z = clamp(r.width / 520, 0.72, 1.15); view.w = r.width / view.z; view.h = r.height / view.z;
    canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
    draw();
  }
  function draw() {
    if (!view.cw) return;
    const c = ctx, k = view.dpr * view.z;
    cam.x = view.w >= W ? W / 2 : clamp(cam.x, view.w / 2, W - view.w / 2);
    cam.y = view.h >= H ? H / 2 : clamp(cam.y, view.h / 2, H - view.h / 2);
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = "#2b2f22"; c.fillRect(0, 0, canvas.width, canvas.height);
    c.setTransform(k, 0, 0, k, (view.w / 2 - cam.x) * k, (view.h / 2 - cam.y) * k);
    if (!puffs) makePuffs();
    if (!ground) makeGround();
    c.drawImage(ground, 0, 0, W, H);
    if (!S) return;
    const vis = (e, m = 50) => Math.abs(e.x - cam.x) < view.w / 2 + m && Math.abs(e.y - cam.y) < view.h / 2 + m;

    S.ore.forEach((o, i) => {
      if (!vis(o, 70)) return;
      const g = c.createRadialGradient(o.x, o.y, o.r * 0.3, o.x, o.y, o.r * 1.15); g.addColorStop(0, "rgba(74,56,26,.75)"); g.addColorStop(1, "rgba(74,56,26,0)"); c.fillStyle = g; disc(c, o.x, o.y, o.r * 1.15);
      const n = Math.ceil((o.amt / o.max) * 38);
      for (let j = 0; j < n; j++) {
        const a = j * 2.4 + i, q = Math.sqrt(j / 38) * o.r * 0.92, x = o.x + Math.cos(a) * q, y = o.y + Math.sin(a) * q, z = 3 + ((j * 7) % 4);
        c.fillStyle = "rgba(15,12,6,.45)"; c.beginPath(); c.ellipse(x + 2, y + 2, z, z * 0.7, 0, 0, TAU); c.fill();
        c.fillStyle = "#7d5715"; c.beginPath(); c.moveTo(x - z, y + z * 0.5); c.lineTo(x - z * 0.3, y - z); c.lineTo(x + z * 0.8, y - z * 0.4); c.lineTo(x + z, y + z * 0.6); c.fill();
        c.fillStyle = j % 3 ? "#d9a02a" : "#f4cf62"; c.beginPath(); c.moveTo(x - z, y + z * 0.5); c.lineTo(x - z * 0.3, y - z); c.lineTo(x + z * 0.2, y + z * 0.3); c.fill();
      }
    });
    if (mode?.t === "place") {
      c.strokeStyle = "rgba(255,255,255,.18)"; c.lineWidth = 1;
      for (const e of S.ents) if (e.b && !e.team) { c.beginPath(); c.arc(e.x, e.y, BUILD_RANGE, 0, TAU); c.stroke(); }
    }
    const list = S.ents.slice().sort((a, b) => (b.b ? 1 : 0) - (a.b ? 1 : 0) || (UNITS[a.k]?.cls === "air") - (UNITS[b.k]?.cls === "air"));
    for (const e of list) {
      if (!vis(e)) continue;
      const r = radius(e), C = cmd(e.team), sel = selected.has(e.id), m = look.get(e.id) ?? { a: e.a, ta: e.a, mv: 1 };
      if (!e.b) { c.strokeStyle = C.color; c.globalAlpha = 0.55; c.lineWidth = 1.4; c.beginPath(); c.ellipse(e.x, e.y + 1, r + 3, r + 3, 0, 0, TAU); c.stroke(); c.globalAlpha = 1; } // side colour ring
      if (sel) { c.strokeStyle = "rgba(255,255,255,.75)"; c.lineWidth = 1; c.beginPath(); c.arc(e.x, e.y, r + 5, 0, TAU); c.stroke(); }
      if (sel && e.rally) { c.strokeStyle = "rgba(255,255,255,.6)"; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(e.x, e.y); c.lineTo(e.rally.x, e.rally.y); c.stroke(); c.setLineDash([]); }
      c.save(); c.translate(e.x, e.y); if (e.prog < 1) c.globalAlpha = 0.35 + e.prog * 0.45;
      if (UNITS[e.k]?.cls === "air") { const o = S.time * 1.9 + e.id, q = 18 * (1 - m.mv); c.translate(Math.cos(o) * q, Math.sin(o) * q); } // planes circle, they can't hover
      sprite(c, e.k, S.teams[e.team].cmd, m.a, m.ta);
      if (e.cargo) { c.rotate(m.a); for (let i = 0; i < 9; i++) { c.fillStyle = i % 2 ? "#d9a02a" : "#8a6118"; disc(c, -12 + (i % 5) * 3, i < 5 ? -2.4 : 2.2, 2.1); } }
      c.restore();
      const bar = (y, f, col) => { const w = Math.max(16, r * 1.7); c.fillStyle = "#1a1d16"; c.fillRect(e.x - w / 2 - 1, y - 1, w + 2, 5); c.fillStyle = col; c.fillRect(e.x - w / 2, y, w * clamp(f, 0, 1), 3); };
      if (sel || e.hp < e.max * 0.99) { const f = e.hp / e.max; bar(e.y - r - 9, f, f > 0.6 ? "#8fe07a" : f > 0.3 ? "#ffd23f" : "#ff5a4a"); }
      if (e.prog < 1) bar(e.y + r + 4, e.prog, "#fff"); else if (e.q?.length) bar(e.y + r + 4, e.qt / UNITS[e.q[0]].time, "#d9fbff");
    }
    for (const s of S.shots) {
      const a = Math.atan2(s.ty - s.y, s.tx - s.x), n = { bullet: 6, rocket: 9, shell: 5, blast: 8, flame: 0 }[s.w];
      if (!n) { c.globalAlpha = 0.85; const q = 6 + Math.random() * 5; c.drawImage(puffs.fire, s.x - q, s.y - q, q * 2, q * 2); c.globalAlpha = 1; continue; }
      if ((s.w === "rocket" || s.w === "blast") && !paused && !lite && Math.random() < 0.5) puff("smoke", s.x, s.y, 1.5, 5, 0.5, 0, -3, 0.5);
      c.strokeStyle = s.w === "bullet" ? "#ffe9a0" : "#ffd27a"; c.lineWidth = s.w === "bullet" ? 1.1 : 2.2; c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(s.x - Math.cos(a) * n, s.y - Math.sin(a) * n); c.stroke();
    }
    for (const s of S.strikes) { c.strokeStyle = "#ff3b2f"; c.lineWidth = 3; for (const q of [1, s.t / STRIKE.delay]) { c.beginPath(); c.arc(s.x, s.y, STRIKE.r * q, 0, TAU); c.stroke(); } }
    for (const f of fx) {
      const p = 1 - f.t / f.life; c.globalAlpha = 1 - p;
      if (f.text) { c.fillStyle = "#ffe28a"; c.font = "700 13px system-ui"; c.textAlign = "center"; c.fillText(f.text, f.x, f.y - 14 - p * 18); }
      else if (f.x2 !== undefined) { c.strokeStyle = f.c; c.lineWidth = 2; c.beginPath(); c.moveTo(f.x, f.y); c.lineTo(f.x2, f.y2); c.stroke(); }
      else if (f.ring) { c.strokeStyle = f.ring; c.lineWidth = 2; c.beginPath(); c.arc(f.x, f.y, 14 * (1 - p) + 2, 0, TAU); c.stroke(); }
      else if (f.bomber) {
        const y = f.y + f.bomber * (p * f.life - STRIKE.delay) * 330, side = S.teams[f.team].cmd, A = art("gunship", side); c.globalAlpha = 1;
        for (const [l, dx, dy, o] of [[A.shade, 34, 48, 0.3], [A.base, 0, 0, 1]]) { c.save(); c.globalAlpha = o; c.translate(f.x + dx, y + dy); c.rotate(f.bomber * Math.PI / 2); c.scale(2.6, 2.6); put(c, l); c.restore(); }
      } else { const q = f.r0 + (f.r1 - f.r0) * p; c.globalAlpha = (1 - p) * f.al; c.drawImage(puffs[f.img], f.x - q, f.y - q, q * 2, q * 2); }
      c.globalAlpha = 1;
    }
    if (mode && pointer) {
      const p = world(pointer.x, pointer.y);
      if (mode.t === "place") { const ok = canPlace(0, mode.k, p.x, p.y); c.save(); c.translate(p.x, p.y); c.globalAlpha = 0.7; sprite(c, mode.k, S.teams[0].cmd, 0, -Math.PI / 2); c.restore(); c.strokeStyle = ok ? "#8fe07a" : "#ff5a4a"; c.lineWidth = 2.5; c.beginPath(); c.arc(p.x, p.y, BUILDINGS[mode.k].r + 7, 0, TAU); c.stroke(); }
      else { c.strokeStyle = "#ff3b2f"; c.lineWidth = 2; c.beginPath(); c.arc(p.x, p.y, STRIKE.r, 0, TAU); c.stroke(); }
    }
    // Screen space
    c.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    if (!lite) { const g = c.createRadialGradient(view.cw / 2, view.ch / 2, Math.min(view.cw, view.ch) * 0.45, view.cw / 2, view.ch / 2, Math.hypot(view.cw, view.ch) / 2); g.addColorStop(0, "rgba(30,20,8,0)"); g.addColorStop(1, "rgba(30,20,8,.38)"); c.fillStyle = g; c.fillRect(0, 0, view.cw, view.ch); }
    if (drag?.box) { c.strokeStyle = "#fff"; c.lineWidth = 1; c.fillStyle = "rgba(255,255,255,.12)"; c.fillRect(drag.x, drag.y, pointer.x - drag.x, pointer.y - drag.y); c.strokeRect(drag.x, drag.y, pointer.x - drag.x, pointer.y - drag.y); }
    const m = MAP(), s = m.w / W;
    c.fillStyle = "rgba(28,32,22,.85)"; c.fillRect(m.x - 2, m.y - 2, m.w + 4, m.h + 4);
    c.fillStyle = "#c79a2c"; for (const o of S.ore) { c.beginPath(); c.arc(m.x + o.x * s, m.y + o.y * s, o.r * s, 0, TAU); c.fill(); }
    for (const e of S.ents) { c.fillStyle = cmd(e.team).color; const q = e.b ? 5 : 2.6; c.fillRect(m.x + e.x * s - q / 2, m.y + e.y * s - q / 2, q, q); }
    c.strokeStyle = "#fff"; c.lineWidth = 1; const vw = Math.min(W, view.w) * s, vh = Math.min(H, view.h) * s; c.strokeRect(m.x + cam.x * s - vw / 2, m.y + cam.y * s - vh / 2, vw, vh);
  }

  function loop(ts) {
    if (paused || !S) return;
    const dt = Math.min(0.05, (ts - lastTime) / 1000 || 0);
    if (ts - lastTime < 250) slow = slow * 0.98 + (ts - lastTime) * 0.02; // average frame time
    if (slow > 30) lite = true;
    lastTime = ts;
    update(dt);
    if (S) animate(dt);
    if (note && (note.t -= dt) <= 0) note = null;
    const v = 520 * dt;
    if (keys.has("ArrowLeft") || keys.has("KeyA")) cam.x -= v;
    if (keys.has("ArrowRight") || keys.has("KeyD")) cam.x += v;
    if (keys.has("ArrowUp") || keys.has("KeyW")) cam.y -= v;
    if (keys.has("ArrowDown") || keys.has("KeyS")) cam.y += v;
    draw();
    rafId = paused ? null : requestAnimationFrame(loop);
  }

  // ---------- Input ----------
  const keys = new Set();
  const world = (x, y) => ({ x: x / view.z - view.w / 2 + cam.x, y: y / view.z - view.h / 2 + cam.y });
  const mine = () => S.ents.filter((e) => selected.has(e.id) && e.team === 0);
  function under(p) {
    return S.ents.filter((e) => dist(e, p) < radius(e) + (e.b ? 2 : 7)).sort((a, b) => (a.b ? 1 : 0) - (b.b ? 1 : 0) || dist(a, p) - dist(b, p))[0];
  }
  function command(p) {
    const units = mine().filter((e) => !e.b), hit = under(p);
    if (units.length) {
      if (hit && hit.team === 1) { for (const e of units) canHit(UNITS[e.k], hit) ? order(e, "attack", hit.x, hit.y, hit.id) : order(e, "move", hit.x, hit.y + 60); fx.push({ t: 0.4, life: 0.4, x: hit.x, y: hit.y, ring: "#ff5a4a" }); }
      else { orderGroup(units, "move", p.x, p.y); fx.push({ t: 0.4, life: 0.4, x: p.x, y: p.y, ring: "#8fe07a" }); }
      return;
    }
    for (const e of mine()) if (e.b) e.rally = { x: p.x, y: p.y };
  }
  function click(p) {
    if (mode?.t === "place") { if (place(0, mode.k, p.x, p.y)) mode = null; else say(blocked(0, mode.k) || "Build near your base, on clear ground"); return; }
    if (mode?.t === "strike") { launch(0, p.x, p.y); mode = null; return; }
    const hit = under(p);
    if (hit && hit.team === 0) { selected = new Set([hit.id]); return; }
    if (selected.size) command(p);
  }
  const active = () => S && !paused && !S.over;
  const at = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const onMap = (p) => { const m = MAP(); return p.x >= m.x && p.x <= m.x + m.w && p.y >= m.y && p.y <= m.y + m.h; };
  const jump = (p) => { const m = MAP(); cam.x = ((p.x - m.x) / m.w) * W; cam.y = ((p.y - m.y) / m.h) * H; };
  canvas.addEventListener("pointerdown", (e) => {
    if (!active()) return;
    pointer = at(e); canvas.setPointerCapture?.(e.pointerId);
    if (onMap(pointer)) { drag = { map: true }; jump(pointer); return; }
    if (e.button === 2) { if (mode) mode = null; else command(world(pointer.x, pointer.y)); return; }
    drag = { ...pointer, box: false, pan: e.button === 1, cx: cam.x, cy: cam.y };
  });
  canvas.addEventListener("pointermove", (e) => {
    pointer = at(e);
    if (!drag || !active()) return;
    if (drag.map) jump(pointer);
    else if (drag.pan) { cam.x = drag.cx - (pointer.x - drag.x) / view.z; cam.y = drag.cy - (pointer.y - drag.y) / view.z; }
    else if (!mode && Math.hypot(pointer.x - drag.x, pointer.y - drag.y) > 8) drag.box = true;
  });
  canvas.addEventListener("pointerup", (e) => {
    const d = drag; drag = null; pointer = at(e);
    if (!d || d.map || d.pan || !active()) return;
    if (!d.box) return click(world(pointer.x, pointer.y));
    const a = world(d.x, d.y), b = world(pointer.x, pointer.y);
    const inside = S.ents.filter((u) => u.team === 0 && !u.b && u.x > Math.min(a.x, b.x) && u.x < Math.max(a.x, b.x) && u.y > Math.min(a.y, b.y) && u.y < Math.max(a.y, b.y));
    const fighters = inside.filter((u) => u.k !== "hauler");
    selected = new Set((fighters.length ? fighters : inside).map((u) => u.id));
  });
  canvas.addEventListener("pointercancel", () => { drag = null; });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); if (active()) { cam.x += e.deltaX; cam.y += e.deltaY; } }, { passive: false });
  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^(Arrow|Key[WASD]$)/.test(e.code) && active()) { keys.add(e.code); e.preventDefault(); }
    else if (e.code === "Escape") { mode = null; selected.clear(); }
    else if (e.code === "KeyE" && active()) api.selectArmy();
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));
  window.addEventListener("blur", () => keys.clear());

  // ---------- Public ----------
  const api = (window.BlitzGame = {
    COMMANDERS, UNITS, BUILDINGS, STRIKE,
    pauseGame() { paused = true; if (rafId) cancelAnimationFrame(rafId); rafId = null; drag = null; keys.clear(); draw(); },
    resumeGame() {
      if (!S || S.over || !paused) return;
      paused = false; lastTime = performance.now(); rafId = requestAnimationFrame(loop);
    },
    // options: { commander, minutes, level }, or null to clear the match
    resetGame(options) { api.stop(); if (options) newMatch(options); else S = null; draw(); },
    stop() { paused = true; if (rafId) cancelAnimationFrame(rafId); rafId = null; },
    isPaused: () => paused,
    getState: () => (S ? JSON.parse(JSON.stringify(S)) : null),
    loadState(saved) {
      if (saved?.v !== 2 || !Array.isArray(saved.ents) || !Array.isArray(saved.teams)) return false;
      api.stop();
      S = JSON.parse(JSON.stringify(saved));
      ids = new Map(S.ents.map((e) => [e.id, e]));
      selected.clear(); mode = null; fx = []; look.clear(); ground = groundCtx = null; note = null; cam = { x: W / 2, y: H - 260 };
      draw();
      return true;
    },
    resize,
    pick(k) {
      if (!active()) return;
      const why = blocked(0, k);
      if (why) return say(why);
      if (k in BUILDINGS) { mode = mode?.k === k ? null : { t: "place", k }; pointer = null; } else { const w = train(0, k); if (w) say(w); }
    },
    cancel(k) {
      const e = active() && S.ents.filter((b) => b.b && b.team === 0 && b.q.includes(k)).pop();
      if (!e) return;
      const i = e.q.lastIndexOf(k); e.q.splice(i, 1); if (i === 0) e.qt = 0;
      S.teams[0].credits += UNITS[k].cost;
    },
    aimStrike() {
      if (!active()) return;
      const T = S.teams[0];
      if (!has(0, "lab")) say("Needs Tech Lab"); else if (T.strike > 0) say("Skyfall is still charging"); else if (T.credits < STRIKE.cost) say("Not enough credits");
      else { mode = mode?.t === "strike" ? null : { t: "strike" }; pointer = null; }
    },
    selectArmy() { if (active()) selected = new Set(S.ents.filter((e) => e.team === 0 && !e.b && UNITS[e.k].wpn).map((e) => e.id)); },
    repair() { for (const e of mine()) if (e.b) e.fix = !e.fix; },
    sell() {
      for (const e of mine()) if (e.b && e.k !== "hq") {
        S.teams[0].credits += BUILDINGS[e.k].cost / 2 + e.q.reduce((n, k) => n + UNITS[k].cost, 0);
        S.ents = S.ents.filter((x) => x !== e); ids.delete(e.id); selected.delete(e.id);
      }
    },
    icon(k, commander, cv) { const c = cv.getContext("2d"), s = cv.width / (def(k).r * 2 + (k in BUILDINGS ? 13 : 9)); c.clearRect(0, 0, cv.width, cv.height); c.save(); c.translate(cv.width / 2, cv.height / 2); c.scale(s, s); sprite(c, k, commander, -Math.PI / 2, -Math.PI / 2); c.restore(); },
    hud() {
      if (!S) return null;
      const T = S.teams[0], sel = mine(), queue = {}, items = {};
      for (const e of S.ents) if (e.b && e.team === 0) for (const k of e.q) queue[k] = (queue[k] || 0) + 1;
      for (const k of [...Object.keys(UNITS), ...Object.keys(BUILDINGS)]) if (k !== "hq") items[k] = { why: blocked(0, k), n: queue[k] || 0 };
      return { commander: T.cmd, credits: Math.floor(T.credits), power: power(0), remaining: S.remaining, minutes: S.minutes, over: S.over, scores: S.teams.map((t) => t.score), units: unitCount(0), cap: UNIT_CAP, items, placing: mode?.k ?? null, aiming: mode?.t === "strike", strike: { lab: has(0, "lab"), left: Math.max(0, T.strike) }, note: note?.text ?? "", sel: sel.length === 1 ? { name: def(sel[0].k).name, b: !!sel[0].b, hq: sel[0].k === "hq", hp: Math.ceil(sel[0].hp), max: sel[0].max, fix: sel[0].fix } : sel.length ? { name: `${sel.length} units selected`, b: false } : null };
    },
  });
})();
