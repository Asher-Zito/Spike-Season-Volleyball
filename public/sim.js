/* Spike Season - rules, physics and AI. No graphics in here, so it also runs in Node for tests.
   Units are metres and seconds. x = across the court, y = up, z = along the court, net at z = 0. */
(function (root) {
  'use strict';
  const NET = 2.43, NETLOW = 1.43, R = 0.105, G = 9.81, DRAG = .021, STEP = 1 / 60, PG = 13, JUMP = 5.75, REACH = 2.3, SPEED = 6.3;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const hyp = Math.hypot;
  const NAMES = [['Kite', 'Harlow', 'Juno', 'Bram', 'Sol', 'Pax'], ['Vesper', 'Onyx', 'Rook', 'Mika', 'Dax', 'Wren']];
  const DIFF = {
    easy: { spd: .92, react: .24, err: 1.3, block: .25, pow: .72, dive: .12 },
    normal: { spd: 1, react: .15, err: 1, block: .42, pow: .82, dive: .2 },
    hard: { spd: 1.06, react: .1, err: .75, block: .5, pow: 1.04, dive: .3 }
  };
  // Service positions by rotation index (0 = position 1, the server). [right of centre, distance from net]
  const FORM = {
    2: [[2, 5], [-2, 5]],
    3: [[0, 6.2], [2, 3.4], [-2, 3.4]],
    4: [[0, 7], [2.9, 4.6], [.5, 1.7], [-2.9, 4.6]],
    6: [[3, 6.6], [2.6, 1.8], [0, 2.4], [-3, 3.2], [-3, 6.6], [0, 7]]
  };
  const SETTER = { 2: 1, 3: 1, 4: 2, 6: 1 };

  function create(cfg) {
    const n = cfg.size || 4;
    const S = {
      cfg, n, HL: n <= 3 ? 8 : 9, HW: n <= 3 ? 4 : 4.5, time: 0, phase: 'pre', pt: 0,
      score: [0, 0], sets: [0, 0], history: [], setNo: 1, dir: [1, -1], rot: [[], []],
      serving: Math.random() < .5 ? 0 : 1, touches: 0, touchTeam: -1, last: -1, lastT: 0, lastBlock: false,
      isServe: false, forP: -1, who: -1, whoT: 0, ev: [], evId: 0, P: [], msg: '', winner: -1, swapped: false,
      b: { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, g: G, cx: 0 }
    };
    S.firstServe = S.serving;
    for (let t = 0; t < 2; t++) for (let k = 0; k < n; k++) {
      S.rot[t].push(k);
      S.P.push({
        i: t * n + k, t, k, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, st: 0, at: 0, sw: null, dive: 0, rec: 0, cd: 0,
        human: null, remote: false, name: NAMES[t][k], takeLz: 9, blk: -1, stats: [0, 0, 0, 0, 0], e: null, call: -9, ai: {}
      });
    }
    place(S, true);
    return S;
  }
  const ri = (S, p) => S.rot[p.t].indexOf(p.k);
  const server = S => S.P[S.serving * S.n + S.rot[S.serving][0]];
  const setterOf = (S, t) => S.P[t * S.n + S.rot[t][SETTER[S.n]]];
  const isBack = (S, p) => S.n === 6 && [0, 4, 5].includes(ri(S, p));
  const lz = (S, p) => p.z * S.dir[p.t];
  const need = S => S.setNo === S.cfg.best && S.cfg.best > 1 ? 15 : (S.cfg.points || 25);
  const ev = (S, k, a, b) => { S.ev.push([++S.evId, k, a == null ? 0 : a, b == null ? 0 : b]); if (S.ev.length > 7) S.ev.shift(); };
  const setSt = (p, s) => { if (p.st !== s) { p.st = s; p.at = 0; } };

  function base(S, p) {
    const r = ri(S, p), d = S.dir[p.t], f = FORM[S.n][r], sc = S.HW / 4.5;
    if (p === server(S)) return { x: d * 1.5, z: d * (S.HL + 1.9) };
    let l = f[1];
    if (S.serving === p.t && S.n === 4 && r !== 2) l = 6;
    return { x: d * f[0] * sc, z: d * l };
  }
  function place(S, snap) {
    for (const p of S.P) { const b = base(S, p); p.bx = b.x; p.bz = b.z; if (snap) { p.x = b.x; p.z = b.z; p.yaw = S.dir[p.t] > 0 ? Math.PI : 0; } }
  }

  /* ---------- ball flight ---------- */
  // Gravity, quadratic air drag and spin (topspin is folded into g, sidespin into cx), stepped the same way everywhere.
  function air(b, dt) {
    const k = DRAG * hyp(b.vx, b.vy, b.vz);
    b.vx += (b.cx - k * b.vx) * dt; b.vy += (-b.g - k * b.vy) * dt; b.vz += -k * b.vz * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  }
  const copy = b => ({ x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, g: b.g, cx: b.cx });
  function fly(b, t) { const q = copy(b); while (t > 1e-4) { const d = Math.min(STEP, t); air(q, d); t -= d; } return q; }
  // The whole coming flight, worked out once and reused until the ball changes.
  function path(S) {
    const b = S.b, c = S.path; if (c && c.vy === b.vy && c.y === b.y && c.x === b.x && c.vx === b.vx) return c;
    const q = copy(b), p = [[q.x, q.y, q.z]]; let net = null;
    for (let i = 0; i < 330 && q.y > 0; i++) { const z = q.z, x = q.x, y = q.y; air(q, STEP); p.push([q.x, q.y, q.z]); if (!net && z * q.z < 0) { const f = z / (z - q.z), ny = y + (q.y - y) * f, nx = x + (q.x - x) * f; net = { i, x: nx, y: ny, z: Math.sign(z) * .5, hit: ny < NET - .02 && Math.abs(nx) < S.HW + .3 }; } }
    return S.path = { x: b.x, y: b.y, vx: b.vx, vy: b.vy, p, net };
  }
  // When the ball next falls through height h, and where. Accounts for the net stopping it.
  function land(S, h) {
    const { p, net } = path(S);
    for (let i = 1; i < p.length; i++) if (p[i - 1][1] >= h && p[i][1] < h) {
      const a = p[i - 1], c = p[i], f = (a[1] - h) / (a[1] - c[1]), q = { x: a[0] + (c[0] - a[0]) * f, y: h, z: a[2] + (c[2] - a[2]) * f, t: (i - 1 + f) * STEP };
      if (net && net.hit && net.i < i) { q.x = net.x; q.z = net.z; q.net = true; }
      return q;
    }
    return null;
  }
  // Where a flight comes down to height h, its peak, and its height at the net
  function trial(b, h) { const q = copy(b); let top = q.y, ny = 99, t = 0; while (t < 6) { const z = q.z, y = q.y; air(q, STEP); t += STEP; if (z * q.z < 0) ny = y + (q.y - y) * z / (z - q.z); if (q.y > top) top = q.y; if (q.y < h && q.vy < 0) break; } return { x: q.x, z: q.z, t, top, ny }; }
  function launchArc(S, tx, ty, tz, apex, g) {
    const b = S.b; b.g = g || G; b.cx = 0; apex = Math.max(apex, b.y + .25, ty + .25);
    b.vy = Math.sqrt(2 * b.g * (apex - b.y));
    const t = b.vy / b.g + Math.sqrt(2 * (apex - ty) / b.g);
    b.vx = (tx - b.x) / t; b.vz = (tz - b.z) / t;
    for (let i = 0; i < 5; i++) { const r = trial(b, ty); b.vx += (tx - r.x) / r.t; b.vz += (tz - r.z) / r.t; b.vy += (apex - r.top) * b.g / Math.max(3, b.vy); }
  }
  // Fast ball to a floor target; slows down until it clears the net by `margin`.
  function launchShot(S, tx, tz, speed, margin, g, curve) {
    const b = S.b; b.g = g; b.cx = curve || 0;
    for (let i = 0; i < 40; i++) {
      let ax = tx, az = tz, r;
      for (let j = 0; j < 7; j++) {
        const T = hyp(ax - b.x, az - b.z) / speed; b.vx = (ax - b.x) / T - .5 * b.cx * T; b.vz = (az - b.z) / T; b.vy = (R - b.y + .5 * g * T * T) / T;
        r = trial(b, R); ax += (tx - r.x) * .8; az += (tz - r.z) * .8;
      }
      if (r.ny > NET + R + margin) return;
      speed *= .955;
    }
  }
  // A real swing is never perfect: small errors in speed and direction grow with distance.
  const bell = () => (Math.random() + Math.random() + Math.random() - 1.5) / .5;
  function mishit(b, deg, pace) {
    const h = hyp(b.vx, b.vz), v = hyp(h, b.vy) * (1 + bell() * pace), up = Math.atan2(b.vy, h) + bell() * deg * .01745, side = Math.atan2(b.vx, b.vz) + bell() * deg * .9 * .01745;
    b.vy = Math.sin(up) * v; b.vx = Math.sin(side) * Math.cos(up) * v; b.vz = Math.cos(side) * Math.cos(up) * v;
  }

  /* ---------- movement (also used by online clients to predict themselves) ---------- */
  function move(S, p, inp, dt) {
    const d = S.dir[p.t], e = inp.edge || {}, ground = p.y <= 0;
    p.at += dt; if (p.cd > 0) p.cd -= dt;
    const serving = S.phase === 'serve' || S.phase === 'toss', isSrv = serving && p.i === S.srv;
    let sp = SPEED * (inp.spd || 1);
    if (p.dive > 0) {
      p.dive -= dt; p.vx *= Math.exp(-2.2 * dt); p.vz *= Math.exp(-2.2 * dt);
      if (p.dive <= 0) { p.rec = .3; }
    } else if (p.rec > 0) { p.rec -= dt; p.vx *= Math.exp(-12 * dt); p.vz *= Math.exp(-12 * dt); if (p.rec <= 0) setSt(p, 0); }
    else {
      let mx = inp.mx || 0, mz = inp.mz || 0; const m = hyp(mx, mz); if (m > 1) { mx /= m; mz /= m; }
      const a = 1 - Math.exp(-(ground ? 13 : 1.3) * dt);
      p.vx += (mx * sp - p.vx) * a; p.vz += (mz * sp - p.vz) * a;
      if (e.j && ground && !(isSrv && S.phase === 'serve') && S.phase !== 'pre') { p.vy = JUMP; p.y = .001; p.takeLz = lz(S, p); setSt(p, 2); }
      else if (e.d && ground && !isSrv && S.phase === 'rally') {
        let dx = mx, dz = mz; if (hyp(dx, dz) < .2) { dx = Math.sin(inp.yaw || 0); dz = Math.cos(inp.yaw || 0); }
        const l = hyp(dx, dz) || 1; p.vx = dx / l * 9.5; p.vz = dz / l * 9.5; p.dive = .5; p.yaw = Math.atan2(dx, dz); setSt(p, 8); p.sw = { k: 'd', t: .5, m: 9 };
      }
    }
    if (p.y > 0 || p.vy > 0) { p.vy -= PG * dt; p.y += p.vy * dt; if (p.y <= 0) { p.y = 0; p.vy = 0; if (p.st !== 8) setSt(p, 0); } }
    p.x += p.vx * dt; p.z += p.vz * dt;
    p.x = clamp(p.x, -S.HW - 3.2, S.HW + 3.2);
    let L = p.z * d, lo = p.dive > 0 ? .6 : .38;
    if (L < lo) { L = lo; p.vz = 0; } if (L > S.HL + 4.2) L = S.HL + 4.2;
    if (isSrv && p.y <= 0 && L < S.HL + .12) { L = S.HL + .12; p.vz = 0; }       // no foot faults
    p.z = L * d;
    if (serving && !isSrv) {                                                     // hold rotation order until the serve
      const dx = p.x - p.bx, dz = p.z - p.bz, m = hyp(dx, dz); if (m > 1.1) { const k = Math.max(1.1, m - 7 * dt) / m; p.x = p.bx + dx * k; p.z = p.bz + dz * k; }
    }
    if (p.dive <= 0) {
      let want = inp.yaw; if (want == null) want = d > 0 ? Math.PI : 0;
      let df = want - p.yaw; df = Math.atan2(Math.sin(df), Math.cos(df)); p.yaw += df * (1 - Math.exp(-14 * dt));
    }
  }

  /* ---------- rules ---------- */
  function award(S, team, why, who, stat) {
    if (S.phase !== 'rally' && S.phase !== 'toss' && S.phase !== 'serve') return;
    S.phase = 'dead'; S.pt = 0; S.score[team]++; S.sure = null; S.slowT = 0; S.msg = why; S.wonBy = team; S.who = -1;
    if (who != null && who >= 0 && stat != null) S.P[who].stats[stat]++;
    ev(S, 'point', team, why); ev(S, 'whistle');
    for (const p of S.P) { p.sw = null; if (p.y <= 0 && p.dive <= 0) setSt(p, p.t === team ? 10 : 11); }
    if (team !== S.serving) { S.rot[team].push(S.rot[team].shift()); S.serving = team; }  // side-out: rotate clockwise
  }
  const fault = (S, t, why) => award(S, 1 - t, why);

  function afterPoint(S) {
    const [a, b] = S.score, w = a > b ? 0 : 1, hi = Math.max(a, b), lo = Math.min(a, b), N = need(S);
    if (hi >= N && hi - lo >= 2) {
      S.sets[w]++; S.history.push([a, b]);
      if (S.sets[w] > S.cfg.best / 2) { S.phase = 'over'; S.winner = w; S.pt = 0; S.msg = 'Match'; ev(S, 'over', w); for (const p of S.P) setSt(p, p.t === w ? 10 : 11); return; }
      S.phase = 'setbreak'; S.pt = 0; ev(S, 'setwon', w, S.setNo); return;
    }
    if (S.setNo === S.cfg.best && S.cfg.best > 1 && !S.swapped && hi === 8) { swap(S); S.swapped = true; ev(S, 'info', 0, 'Change ends'); }
    S.phase = 'pre'; S.pt = 0; place(S);
  }
  function swap(S) {
    S.dir.reverse();
    for (const p of S.P) { p.x = -p.x; p.z = -p.z; p.yaw += Math.PI; }
  }

  function touch(S, p, kind, inp, m) {
    const b = S.b, d = S.dir[p.t], t = p.t, od = -d, human = !!p.human;
    if (S.last === p.i && !S.lastBlock) {
      if (S.time - S.lastT < .55) return false;
      fault(S, t, 'Double contact'); return true;
    }
    if (S.isServe && kind === 'a') kind = 's';                                   // a serve may not be attacked
    if (S.isServe && S.touchTeam === t) { if (S.time - S.lastT > .3) fault(S, t, 'Serve touched by own team'); return true; }
    const inSpeed = hyp(b.vx, b.vy, b.vz), overpass = S.touchTeam !== t;
    if (overpass) { S.touchTeam = t; S.touches = 0; }
    S.touches++;
    if (overpass) S.offServe = S.isServe ? S.last : -1;
    if (S.touches > 3) { fault(S, t, 'Four touches'); return true; }
    if (overpass && S.last >= 0 && inSpeed > 9) p.stats[3]++;
    const prev = S.last; S.assist = S.touches > 1 && (kind === 's' || kind === 'b') ? p.i : S.assist;
    S.last = p.i; S.lastT = S.time; S.lastBlock = false; S.isServe = false; S.forP = -1; S.who = -1; S.whoT = 0;
    const sk = p.sk, err = human ? .75 : sk.err;
    // Tilt: what the player is holding, relative to their own view of the net
    const fwd = -(inp.mz || 0) * d, lat = (inp.mx || 0);
    const noise = (a) => { const g = rnd(0, 6.283), r = Math.sqrt(Math.random()) * a; return [Math.cos(g) * r, Math.sin(g) * r]; };
    if (kind === 'a') { spike(S, p, inp, m, false); return true; }
    const hard = clamp((inSpeed - 6.5) / 10, 0, 1);
    let q = clamp(1 - hard * .5 - m * .25 - (kind === 'd' ? .12 : 0) + (kind === 's' ? .05 - hard * .3 : 0), .1, 1);
    if (S.touches === 3 || (kind === 's' && p.y > .15 && fwd > .6 && lz(S, p) < 2.6 && human)) {   // over the net
      const dump = S.touches < 3, deep = dump ? 2.4 : 6.3 + fwd * 1.6, e2 = noise((1 - q) * 2.2 + .3);
      const tx = inp.tgt ? inp.tgt[0] : clamp(aimX(S, p, inp, deep) + lat * 1.5, -S.HW + .5, S.HW - .5);
      launchArc(S, tx + e2[0], R, od * deep + e2[1], dump ? Math.max(3.1, b.y + .4) : 4.7);
      ev(S, kind === 'd' ? 'bump' : kind === 's' ? 'set' : 'bump', p.i); setSt(p, kind === 'd' ? 8 : kind === 's' ? 6 : 5); return true;
    }
    const st = setterOf(S, t);
    if (S.touches === 1 && hard > .3 && Math.random() < (hard - .3) * (human ? .3 : .42 * err)) {       // shanked
      const a = rnd(0, 6.28); launchArc(S, p.x + Math.cos(a) * rnd(3.5, 7), 1, d * clamp(lz(S, p) + Math.sin(a) * 5, 1, 14), rnd(1.9, 3.6));
      ev(S, 'bump', p.i, 2); setSt(p, kind === 'd' ? 8 : 5); return true;
    }
    if (S.touches === 1 && !(p === st && S.n > 2 && kind === 's' && hard < .2)) {   // pass to the setter's spot
      let tx = d * (S.n === 2 ? clamp(p.x * d, -1.5, 1.5) : .7), tl = S.n === 2 ? 2.2 : 1.7;
      if (human) { tx += lat * 1.8; tl = clamp(tl - fwd * 1, 1.1, 5); }
      const e2 = noise((1 - q) * 3.1 * err + .15);
      let z = tl + e2[1]; if (z < .55 && Math.random() < .7) z = .7;               // tight passes sometimes sail over
      launchArc(S, tx + e2[0], 2.2, d * z, 5.3 + rnd(0, .5));
    } else {                                                                      // set a hitter
      const h = pickHitter(S, p, inp, fwd, lat), e2 = noise((1 - q) * 1.7 * err + (kind === 's' ? .08 : .5));
      const L = isBack(S, h) ? 3.6 : 1.2, lane = laneOf(S, h);
      const tx = h.human ? clamp(h.x + h.vx * .25, -S.HW + .5, S.HW - .5) : d * lane;
      launchArc(S, tx + e2[0], 3.3, d * Math.max(.75, L + e2[1] * .5 + (kind === 's' ? 0 : .6)), kind === 's' ? (p.y > .15 ? 5 : 5.5) : 5.9);
      S.forP = h.i;
    }
    ev(S, kind === 's' ? 'set' : 'bump', p.i, kind === 'd' ? 1 : 0);
    setSt(p, kind === 'd' ? 8 : kind === 's' ? 6 : 5);
    return true;
  }
  function laneOf(S, p) { const x = FORM[S.n][ri(S, p)][0]; return Math.abs(x) < .8 ? (S.n === 4 && ri(S, p) === 2 ? 1 : 0) : Math.sign(x) * (S.HW - 1.4); }
  function pickHitter(S, p, inp, fwd, lat) {
    const mates = S.P.filter(q => q.t === p.t && q !== p), d = S.dir[p.t];
    if (p.human) {
      let dx = lat, dz = -fwd * d; if (hyp(dx, dz) < .3) { dx = Math.sin(inp.yaw || 0); dz = Math.cos(inp.yaw || 0); }
      return mates.sort((a, b) => sc(b) - sc(a))[0];
      function sc(q) { const x = q.x - p.x, z = q.z - p.z, l = hyp(x, z) || 1; return (x * dx + z * dz) / l + (q.human && S.time - q.call < 3 ? .5 : 0) - (isBack(S, q) ? .6 : 0); }
    }
    let tot = 0; const w = mates.map(q => { const v = isBack(S, q) ? .12 : q.human ? (S.time - q.call < 4 ? 9 : 1.7) : ri(S, q) === 0 && S.n === 4 ? .35 : 1; tot += v; return v; });
    let r = Math.random() * tot; for (let i = 0; i < mates.length; i++) { r -= w[i]; if (r <= 0) return mates[i]; } return mates[0];
  }
  function aimX(S, p, inp, depth) {
    const d = S.dir[p.t], fx = Math.sin(inp.yaw || 0), fz = Math.cos(inp.yaw || 0) * -d;   // fz > 0 when facing the net
    if (inp.yaw == null || fz < .25) return p.x;
    return p.x + fx / fz * (lz(S, p) + depth);
  }
  // Jump timing: hitting at the top of your jump (vertical speed near zero) is the most powerful.
  const timing = vy => Math.abs(vy) < 1.1 ? 0 : Math.abs(vy) < 2.4 ? 1 : vy > 0 ? 2 : 3;       // perfect, good, early, late
  // The power meter after a perfect spike: an intro, then a bar that speeds up as it rises.
  const METER = { intro: .65, run: 1.45, green: [.78, .88], yellow: [.64, .95], end: 1.8 };
  const meter = pt => Math.max(0, Math.pow(Math.max(0, pt - METER.intro) / METER.run, 1.5));
  function spike(S, p, inp, m, serve, o) {
    const b = S.b, d = S.dir[p.t], human = !!p.human, sk = p.sk;
    if (!serve && S.n === 6 && isBack(S, p) && p.takeLz < 3 && b.y > NET) { fault(S, p.t, 'Back-row attack'); return; }
    const hf = clamp((b.y - 2.45) / 1.05, 0, 1), tg = serve ? 1 : timing(p.vy), tq = serve ? 1 : clamp(1 - Math.abs(p.vy) / 4.5, 0, 1);
    let q = o ? o.q : serve ? clamp(hf * .65 + (1 - m) * .4, 0, 1) : clamp(hf * .45 + (1 - m) * .3 + tq * .35, 0, 1);
    if (!serve && !o) {
      if (human) ev(S, 'jt', p.i, tg);
      if (human && tg === 0 && m < .62 && b.y - p.y > REACH - .4 && S.cfg.meter !== false) {          // perfect: to the meter
        S.phase = 'meter'; S.pt = 0; S.mp = p.i; p.vy = 0; setSt(p, 2); ev(S, 'perfect', p.i); return;
      }
    }
    let tx, deep, curve = 0;
    if (inp.tgt) { tx = inp.tgt[0]; deep = Math.abs(inp.tgt[1]); }
    else {
      const fwd = -(inp.mz || 0) * d, lat = inp.mx || 0;
      deep = (serve ? 6.2 : 5.6) + fwd * (fwd > 0 ? (serve ? 2.1 : 2.75) : 2.4);
      tx = aimX(S, p, inp, deep) + lat * 2.2; curve = lat * 5;
      tx = clamp(tx, -S.HW - .7, S.HW + .7); deep = Math.min(deep, S.HL - .35);
    }
    let sp, margin = .1, gr = 12.6;
    if (serve) {
      const jump = p.y > .3; sp = jump ? 12.6 + 3 * q : 11; gr = jump ? 12.6 : G; margin = jump ? .12 : .3; if (!human) sp *= .85 + .15 * sk.pow;
      if (!jump) curve = rnd(-1.6, 1.6);                                          // a standing serve floats and drifts
      if (Math.random() < (human ? (1 - q) * .12 : .05 * sk.err)) margin = -.4;
    } else { sp = 10.6 + 3.4 * hf + 1.8 * (1 - m) + 1.8 * tq + (o ? o.boost : 0); if (!human) sp *= sk.pow; if (Math.random() < (1 - q) * .22 + (human ? 0 : .03)) margin = -.35; }
    launchShot(S, tx, -d * deep, sp, Math.max(margin, 0), gr, curve);
    const loose = (1 - q) * 5 + (human ? 1.5 : 1.5 + .6 * sk.err);
    mishit(b, serve ? loose * .8 : loose, .015 + (1 - q) * .05 + (human ? 0 : .02 * sk.err));
    if (margin < 0) { const want = NET - rnd(.15, .6), tn = -b.z / b.vz; for (let i = 0; i < 8; i++) { const n = trial(b, .12).ny; b.vy += n === 99 ? 1 : (want - n) / tn; } }
    ev(S, serve ? 'serve' : 'spike', p.i, Math.round(hyp(b.vx, b.vy, b.vz) * 5)); setSt(p, 4);
  }

  function resolveMeter(S, p, inp, v) {
    const b = S.b, d = S.dir[p.t], grade = v >= METER.green[0] && v <= METER.green[1] ? 0 : v >= METER.yellow[0] && v <= METER.yellow[1] ? 1 : 2;
    S.phase = 'rally'; S.pt = 0; S.mp = -1; ev(S, 'meter', p.i, grade);
    if (grade === 0) {                                                            // guaranteed: in, unblockable, untouchable
      S.sure = p.t; S.slowT = 1; b.x = clamp(b.x, -S.HW + .3, S.HW - .3);
      const fwd = -(inp.mz || 0) * d, lat = inp.mx || 0; let tx, deep;
      if (hyp(fwd, lat) > .3) { deep = 5.6 + fwd * 2.4; tx = aimX(S, p, inp, deep) + lat * 2.2; } else { const t = pickShot(S, p); tx = t[0]; deep = Math.abs(t[1]); }
      tx = clamp(tx, -S.HW + .7, S.HW - .7); deep = clamp(deep, 2.6, S.HL - 1);
      launchShot(S, tx, -d * deep, 20, .3, 12.6, 0);
      ev(S, 'spike', p.i, Math.round(hyp(b.vx, b.vy, b.vz) * 5)); setSt(p, 4);
    } else {
      let aim = inp; if (grade === 1) { S.slowT = .6; if (hyp(inp.mx || 0, inp.mz || 0) < .3) aim = Object.assign({}, inp, { tgt: pickShot(S, p) }); }   // yellow finds open court
      spike(S, p, aim, .2, false, grade === 1 ? { q: .97, boost: 4 } : { q: .1, boost: -2.5 });
    }
  }
  function meterStep(S, inputs) {
    const p = S.P[S.mp], v = meter(S.pt);
    for (const q of S.P) {                                                        // keys pressed during the cut scene do nothing later
      const r = inputs && inputs[q.i]; if (!q.human || !r || !q.e) continue;
      for (const k of ['j', 's', 'd', 'c']) q.e[k] = r[k];
      if (q !== p && r.b !== q.e.b) q.e.b = r.b;
    }
    const r = p && p.human && inputs && inputs[p.i];
    if (!p || !p.human) return resolveMeter(S, p || S.P[S.last], { mx: 0, mz: 0 }, .7);
    let press = false;
    if (r && p.e && r.b !== p.e.b) { p.e.b = r.b; press = S.pt > METER.intro; }
    if (press) { const mt = Number(r.mt); return resolveMeter(S, p, r, Number.isFinite(mt) && Math.abs(mt - v) < .35 ? mt : v); }
    if (S.pt > METER.intro + METER.end) resolveMeter(S, p, r || { mx: 0, mz: 0 }, 9);
  }
  function tryContact(S, p, inp, dt) {
    const w = p.sw; if (!w) return;
    if (S.sure != null && p.t !== S.sure) { p.sw = null; return; }                 // a green-meter kill cannot be touched
    const b = S.b, dx = b.x - p.x, dz = b.z - p.z, dy = b.y - p.y, h = hyp(dx, dz), x = p.human ? (p.remote ? .28 : .1) : 0;
    w.t -= dt; let m = 9;
    if (b.z * S.dir[p.t] > -.12 || S.phase === 'toss') {
      if (w.k === 'b' && dy > .05 && dy < 2.15) m = h / (1.2 + x);
      else if (w.k === 'd' && dy < 1.35) m = h / (w.roll === false ? .4 : 1.45 + x);       // most AI dives come up short
      else if (w.k === 's' && dy > 1.3 && dy < 3.05) m = h / (1.1 + x);
      else if (w.k === 'a' || w.k === 'v') m = hyp(dx, dz, (b.y - p.y - REACH) * .9) / (1.12 + x);
    }
    if (m < 1 && (m < .38 || m > w.m || w.t <= dt)) {
      p.sw = null; p.cd = .12;
      if (w.k === 'v') { S.phase = 'rally'; S.pt = 0; S.isServe = true; S.touchTeam = p.t; S.touches = 0; S.last = p.i; S.lastT = S.time; S.lastBlock = false; S.whoT = 0; spike(S, p, inp, m, true); }
      else touch(S, p, w.k, inp, m);
      return;
    }
    w.m = m; if (w.t <= 0) { p.sw = null; p.cd = .16; }
  }

  function tryBlock(S, p) {
    const b = S.b, d = S.dir[p.t], l = b.z * d;
    if (S.isServe || S.sure != null || p.y < .2 || p.sw || S.last < 0 || S.P[S.last].t === p.t || p.blk === S.lastT || isBack(S, p)) return false;
    if (b.vz * d < 2 || l < -.5 || l > .45 || lz(S, p) > 1.25 || Math.abs(b.x - p.x) > .72) return false;
    const dy = b.y - p.y; if (dy < 1.7 || dy > 2.85) return false;
    p.blk = S.lastT;
    const off = Math.abs(b.x - p.x) / .72, r = Math.random(), stuff = .58 - off * .3 - (dy > 2.6 ? .15 : 0);
    if (b.z * d > 0) b.z = -.02 * d;
    S.touchTeam = p.t; S.touches = 0; S.last = p.i; S.lastT = S.time; p.blk = S.lastT; S.lastBlock = true; S.forP = -1; S.whoT = 0;
    b.cx = 0; b.g = G;
    if (r < stuff) { b.z = -.15 * d; b.vx = b.vx * .25 + rnd(-1.5, 1.5); b.vy = -rnd(3, 6); b.vz = -d * rnd(4, 8); ev(S, 'block', p.i, 1); }
    else if (r < stuff + .34) { b.z = .25 * d; launchArc(S, b.x + rnd(-2, 2), 1, d * rnd(3, 6.5), rnd(4.2, 5.2)); ev(S, 'block', p.i, 2); }
    else { b.z = .2 * d; const s = Math.sign(b.x) || 1; b.vx = s * rnd(4, 7); b.vy = rnd(1, 4); b.vz = d * rnd(2, 5); ev(S, 'block', p.i, 3); }
    return true;
  }

  function stepBall(S, dt) {
    const b = S.b, live = S.phase === 'rally', pz = b.z, px = b.x, py = b.y;
    air(b, dt);
    if (pz !== 0 && pz * b.z <= 0 && pz !== b.z) {                                // crossing the net plane
      const f = pz / (pz - b.z), y = py + (b.y - py) * f, x = px + (b.x - px) * f, s = Math.sign(pz);
      const lt = S.last >= 0 ? S.P[S.last].t : 0;
      if (Math.abs(x) > S.HW) { if (live) fault(S, lt, 'Outside the antenna'); }
      else if (y < NETLOW) { if (live) fault(S, lt, 'Under the net'); }
      else if (y < NET - .05) { b.z = s * .13; b.vz *= -.14; b.vx *= .35; b.vy = Math.min(b.vy * .4, .5); b.cx = 0; b.g = G; ev(S, 'net'); }
      else if (y < NET + R * .7) { b.vz *= .45; b.vx *= .6; b.vy = Math.abs(b.vy) * .25 + 1; b.cx = 0; b.g = G; ev(S, 'net'); }
    }
    if (b.y < R) {
      if (live || S.phase === 'toss') {
        const inn = Math.abs(b.x) <= S.HW + R && Math.abs(b.z) <= S.HL + R;        // on the line is in
        ev(S, 'floor', inn ? 1 : 0);
        if (S.phase === 'toss') fault(S, S.serving, 'Serve missed');
        else {
          const lp = S.P[S.last], T = lp.t, side = b.z * S.dir[0] > 0 ? 0 : 1;
          if (inn && side !== T) {
            if (S.isServe) award(S, T, 'Ace', lp.i, 1);
            else if (S.lastBlock) award(S, T, 'Stuff block', lp.i, 2);
            else { if (S.assist >= 0 && S.assist !== lp.i && S.P[S.assist].t === T) S.P[S.assist].stats[4]++; award(S, T, 'Kill', lp.i, 0); }
          } else if (S.offServe >= 0 && S.touches === 1 && !S.lastBlock && S.P[S.offServe].t !== T) award(S, 1 - T, 'Ace', S.offServe, 1);
          else if (S.prevAtk != null && S.touches === 1 && !S.lastBlock && S.P[S.prevAtk].t !== T) award(S, 1 - T, 'Kill', S.prevAtk, 0);
          else if (inn) {
            if (S.isServe) fault(S, T, 'Serve into the net');
            else fault(S, T, S.lastBlock ? 'Off the block' : S.touches === 3 ? 'Into the net' : 'Ball down');
          } else if (S.lastBlock && S.prevAtk != null) award(S, 1 - T, 'Off the block', S.prevAtk, 0);
          else fault(S, T, S.isServe ? 'Serve out' : 'Out');
        }
      }
      b.y = R; b.vy = Math.abs(b.vy) * .62; b.vx *= .8; b.vz *= .8; b.cx = 0; if (b.vy < .6) b.vy = 0;
    }
    if (Math.abs(b.x) > 10.5 || Math.abs(b.z) > 16.5) {
      if (live) fault(S, S.P[S.last].t, S.isServe ? 'Serve out' : 'Out');
      if (Math.abs(b.x) > 10.5) { b.x = Math.sign(b.x) * 10.5; b.vx *= -.5; } if (Math.abs(b.z) > 16.5) { b.z = Math.sign(b.z) * 16.5; b.vz *= -.5; }
    }
  }

  /* ---------- AI ---------- */
  // Decide who on which team should play the ball next.
  function assign(S) {
    const g = land(S, 1); S.g = g; if (!g) { S.who = -1; return; }
    const lt = S.last >= 0 ? S.P[S.last].t : -1, side = g.z * S.dir[0] > 0 ? 0 : 1;
    const f = land(S, R) || g, out = !g.net && (Math.abs(f.x) > S.HW + .22 || Math.abs(f.z) > S.HL + .22);   // judged where it would land
    S.leave = out && (side !== lt) && !S.lastBlock;
    const tch = S.touchTeam === side ? S.touches : 0;
    if (lt === side && (tch >= 3 || S.isServe)) { S.who = -1; S.side = -1; return; }
    const hgt = tch === 0 ? g : (tch === 1 ? land(S, 2.1) : land(S, 2.9)) || g;
    let best = null, bc = 1e9; const st = setterOf(S, side);
    for (const p of S.P) {
      if (p.t !== side || (p.i === S.last && !S.lastBlock)) continue;
      const sp = SPEED * (p.human ? 1 : p.sk.spd);
      let c = hyp(p.x - hgt.x, p.z - hgt.z) / sp + (p.y > 0 ? .3 : 0) + (p.rec > 0 || p.dive > 0 ? .5 : 0);
      const late = c > hgt.t + .25;
      if (tch === 1 && p === st && !late) c -= .9;
      if (tch === 0 && p === st && S.n > 2) c += .35;
      if (tch === 2 && p.i === S.forP && !late) c -= 2;
      if (p.human && !late) c -= .2;
      if (p.i === S.who) c -= .15;
      if (c < bc) { bc = c; best = p; }
    }
    S.who = best ? best.i : -1; S.side = side; S.tch = tch;
  }
  function blockers(S, t, ax) {
    const c = S.P.filter(p => p.t === t && !isBack(S, p) && !(S.n === 4 && ri(S, p) === 0));
    c.sort((a, b) => Math.abs(a.x - ax) - Math.abs(b.x - ax));
    const hardB = c[0] && c[0].sk.block > .5;
    return c.slice(0, S.n === 6 || (S.n === 4 && hardB) ? 2 : 1);
  }
  function think(S, p) {
    const A = p.ai, sk = p.sk, d = S.dir[p.t], b = S.b, inp = { mx: 0, mz: 0, yaw: d > 0 ? Math.PI : 0, spd: sk.spd, edge: {} };
    const go = (x, z, slow) => { const dx = x - p.x, dz = z - p.z, m = hyp(dx, dz); if (m > .08) { const k = Math.min(1, m / .55) * (slow || 1) / m; inp.mx = dx * k; inp.mz = dz * k; } return m; };
    if (S.phase === 'pre') { go(p.bx, p.bz); return inp; }
    if (S.phase === 'dead' || S.phase === 'setbreak' || S.phase === 'over') return inp;
    const isSrv = p.i === S.srv;
    if (isSrv && S.phase === 'serve') { if (S.pt > 1.1 + (p.i % 3) * .25) inp.edge.b = 1; return inp; }
    if (isSrv && S.phase === 'toss') {
      const h = land(S, 3.25); if (!h) { if (b.y < p.y + 2.6) inp.edge.b = 1; inp.tgt = A.tgt; return inp; }
      if (!A.tgt) A.tgt = [rnd(-S.HW + .8, S.HW - .8), -d * rnd(4.5, S.HL - .9)];
      inp.tgt = A.tgt;
      if (p.y <= 0) { go(h.x, h.z + d * .25); if (h.t < .4) inp.edge.j = 1; } else if (h.t < .06) inp.edge.b = 1;
      return inp;
    }
    if (S.phase !== 'rally') { go(p.bx, p.bz); return inp; }
    const lt = S.last >= 0 ? S.P[S.last].t : -1, since = S.time - S.lastT;
    if (lt !== p.t && since < sk.react) { inp.mx = A.mx || 0; inp.mz = A.mz || 0; return inp; }
    const mine = S.who === p.i;
    if (mine && S.leave && sk.err < 1.4) { return inp; }
    if (mine) {
      const t = S.tch;
      if (t === 2 || (t === 0 && b.y > 2.8 && !S.isServe && Math.abs(S.g.z) < 1.6 && lt !== p.t)) {     // attack
        const H = 3.25, h = land(S, H) || null, back = isBack(S, p);
        if (h && h.z * d > .25 && h.z * d < 5.5 && Math.abs(h.x) < S.HW + 1 && !(back && h.z * d < 3)) {
          const tx = h.x, tz = h.z + d * .3, m = hyp(tx - p.x, tz - p.z), run = m / (SPEED * sk.spd);
          if (p.y <= 0) {
            if (A.jk !== S.lastT) { A.jk = S.lastT; A.jt = bell() * .075 * sk.err; }
            if (h.t < .4 + A.jt && m < 1.1) inp.edge.j = 1;
            else if (h.t - .42 > run + .12) go(clamp(tx, -S.HW, S.HW) + (Math.sign(tx) || 1) * .6, h.z + d * 2.4); else go(tx, tz);
            if (h.t < .4 && m >= 1.1) go(tx, tz);
          } else { go(tx, tz, .6); if (h.t < .06) inp.edge.b = 1; }
          if (inp.edge.b) inp.tgt = pickShot(S, p);
          A.mx = inp.mx; A.mz = inp.mz; return inp;
        }
        if (p.y > 0) { if (hyp(b.x - p.x, b.y - p.y - REACH, b.z - p.z) < .8) { inp.edge.b = 1; inp.tgt = pickShot(S, p); } return inp; }
      }
      const s2 = t === 1 ? land(S, 2.15) : null;
      if (s2 && s2.z * d > .2 && hyp(s2.x - p.x, s2.z - p.z) < SPEED * sk.spd * s2.t + .5) {               // set
        go(s2.x, Math.max(.45, s2.z * d) * d); if (s2.t < .07) inp.edge.s = 1;
      } else {                                                                                             // pass / dig
        const g = land(S, .95) || S.g; if (g) {
          if (A.rk !== S.lastT) { A.rk = S.lastT; A.rx = bell() * .6 * sk.err; A.rz = bell() * .85 * sk.err; }   // first read of the ball is off
          const k = clamp(g.t / 1.1, 0, 1), m = go(g.x + A.rx * k, Math.max(.5, g.z * d + .25 + A.rz * k) * d), can = SPEED * sk.spd * g.t + .75;
          if (m > can && g.t < .55 && g.t > .12 && m < 4.6 && p.dive <= 0 && p.y <= 0) inp.edge.d = 1;
          else if (g.t < .09) inp.edge.b = 1;
          if (t === 2) inp.tgt = [rnd(-3, 3), 0];
        }
      }
      A.mx = inp.mx; A.mz = inp.mz; return inp;
    }
    // Off the ball
    const r = ri(S, p), f = FORM[S.n][r], oursNow = S.side === p.t && S.who >= 0;
    if (oursNow) {
      if (S.tch === 0) go(p === setterOf(S, p.t) && S.n > 2 ? d * .7 : d * f[0], p === setterOf(S, p.t) && S.n > 2 ? d * 1.9 : d * Math.max(f[1], 4.2));
      else if (S.tch === 1) { if (isBack(S, p) || (S.n === 4 && r === 0)) go(d * f[0], d * 6); else go(d * laneOf(S, p) * 1.12, d * 3.9); }
      else go(d * f[0] * .8, d * (p === setterOf(S, p.t) ? 2.6 : 4.8));
    } else {
      const h = S.tch === 2 ? land(S, 3.2) : null, ax = h ? h.x : 0, bl = blockers(S, p.t, ax), n = bl.indexOf(p);
      if (n >= 0 && S.tch >= 1) {
        const bx = h ? clamp(ax, -S.HW + .4, S.HW - .4) + (n ? -Math.sign(ax || 1) * .8 : 0) : p.x * .9;
        const m = go(bx, d * .62); if (A.bk !== S.lastT) { A.bk = S.lastT; A.will = Math.random() < sk.block; A.off = rnd(-.07, .07) * sk.err; }
        if (h && A.will && h.t < .3 + A.off && m < .9 && p.y <= 0 && h.z * -d < 2.2) inp.edge.j = 1;
      } else {
        const free = S.P.filter(q => q.t === p.t && !bl.includes(q)).sort((a, c) => a.k - c.k); let best = free.map(q => q);
        best.sort((a, c) => a.x - c.x); const i = best.indexOf(p), c = best.length;
        const spread = c > 1 ? (i / (c - 1) * 2 - 1) * (S.HW - 1.6) : 0;
        go((h ? spread + ax * -.1 : spread), d * (c > 2 && i > 0 && i < c - 1 ? 7 : 5.7));
      }
    }
    A.mx = inp.mx; A.mz = inp.mz; return inp;
  }
  function pickShot(S, p) {
    const d = S.dir[p.t], foes = S.P.filter(q => q.t !== p.t), opt = []; let best = null, bs = -1e9;
    for (let i = 0; i < 7; i++) opt.push([rnd(-S.HW + .35, S.HW - .35), S.HL - .45 - Math.pow(Math.random(), 1.4) * (S.HL - 3.8)]);
    if (Math.random() < .12) opt.push([p.x + rnd(-1, 1), 2.4]);
    for (const o of opt) { let m = 9; for (const f of foes) m = Math.min(m, hyp(f.x - o[0], f.z + d * o[1])); for (const f of foes) if (Math.abs(f.z) < 1.4) { const xn = p.x + (o[0] - p.x) * Math.abs(p.z) / (Math.abs(p.z) + o[1]); if (Math.abs(xn - f.x) < .7) m -= 1.6; } m += rnd(0, 2.2) * p.sk.err + o[1] * .14; if (m > bs) { bs = m; best = o; } }
    return [best[0], -d * best[1]];
  }

  /* ---------- one fixed step ---------- */
  function step(S, dt, inputs) {
    S.pt += dt; if (S.slowT > 0) S.slowT -= dt;
    const hs = [0, 1].map(t => S.P.some(p => p.t === t && p.human)), D = DIFF[S.cfg.diff] || DIFF.normal;
    for (const p of S.P) p.sk = p.human ? DIFF.hard : (hs[p.t] && !hs[1 - p.t] ? { spd: 1, react: .14, err: .8, block: .45, pow: .85, dive: .2 } : D);
    const b = S.b, srv = server(S); S.srv = srv.i;
    if (S.phase === 'meter') return meterStep(S, inputs);                          // the world holds still
    S.time += dt;
    if (S.phase === 'pre') {
      if (S.pt > 1.9) { S.phase = 'serve'; S.pt = 0; S.touches = 0; S.touchTeam = -1; S.last = -1; S.prevAtk = null; S.assist = -1; S.isServe = false; S.lastBlock = false; S.who = -1; srv.x = srv.bx; srv.z = srv.bz; for (const p of S.P) { p.ai = {}; p.sw = null; p.rec = 0; } ev(S, 'whistle'); }
    } else if (S.phase === 'serve' && S.pt > 8) fault(S, S.serving, 'Eight-second serve violation');
    else if (S.phase === 'dead' && S.pt > 2.3) afterPoint(S);
    else if (S.phase === 'setbreak' && S.pt > 5) {
      S.setNo++; S.score = [0, 0]; S.firstServe = S.setNo === S.cfg.best ? (Math.random() < .5 ? 0 : 1) : 1 - S.firstServe; S.serving = S.firstServe; swap(S); S.phase = 'pre'; S.pt = 0; place(S);
    }
    if (S.phase === 'rally') { S.whoT -= dt; if (S.whoT <= 0) { assign(S); S.whoT = .12; } else S.g = land(S, 1) || S.g; }
    if (S.last >= 0 && S.phase === 'rally' && !S.lastBlock) { if (S.ev.length && S.ev[S.ev.length - 1][1] === 'spike') S.prevAtk = S.last; else if (S.isServe) S.prevAtk = null; }
    for (const p of S.P) {
      let inp;
      if (p.human && inputs && inputs[p.i]) {
        const r = inputs[p.i]; inp = { mx: r.mx, mz: r.mz, yaw: r.yaw, edge: {} };
        if (!p.e) p.e = { j: r.j, b: r.b, s: r.s, d: r.d, c: r.c };
        for (const k of ['j', 'b', 's', 'd', 'c']) if (r[k] !== p.e[k]) { inp.edge[k] = 1; p.e[k] = r[k]; }
        if (inp.edge.c) { p.call = S.time; ev(S, 'call', p.i); }
        if (S.phase === 'pre') { const dx = p.bx - p.x, dz = p.bz - p.z, m = hyp(dx, dz); inp.mx = m > .15 ? dx / m : 0; inp.mz = m > .15 ? dz / m : 0; }
      } else if (p.human) inp = { mx: 0, mz: 0, yaw: p.yaw, edge: {} };
      else inp = think(S, p);
      if (p.st >= 10 && S.phase === 'pre') setSt(p, 0);
      const e = inp.edge, up = p.y > 0;
      if (p.human && up && (S.who === p.i || S.phase === 'toss' && p.i === S.srv)) {       // gentle mid-air pull toward your ball
        const dx = b.x - p.x, dz = b.z + S.dir[p.t] * .25 - p.z, m = hyp(dx, dz);
        if (m > .15 && m < 2 && b.y > p.y + 1.6) { p.x += dx / m * 1.7 * dt; p.z += dz / m * 1.7 * dt; }
      }
      move(S, p, inp, dt);
      if (!p.human && p.sw && p.sw.k === 'd' && p.sw.roll == null) p.sw.roll = Math.random() < p.sk.dive;
      if (p.i === S.srv && S.phase === 'serve') {
        const dd = S.dir[p.t]; b.x = p.x + .28 * dd; b.y = p.y + 1.15; b.z = p.z - dd * .35; b.vx = b.vy = b.vz = b.cx = 0; b.g = G; setSt(p, 12);
        if (e.b) { S.phase = 'toss'; S.pt = 0; b.vy = 8.5; b.vz = -dd * (p.human ? (-(inp.mz || 0) * dd > .4 ? 1.3 : .3) : 1.05); b.x = p.x; p.cd = .35; setSt(p, 9); ev(S, 'toss', p.i); }
      } else if ((S.phase === 'rally' || (S.phase === 'toss' && p.i === S.srv)) && p.cd <= 0 && p.dive <= 0 && p.rec <= 0 && !p.sw) {
        const lag = p.remote ? .1 : 0;
        if (S.phase === 'toss') { if (e.b) { p.sw = { k: 'v', t: .2 + lag, m: 9 }; setSt(p, 4); } }
        else if (e.b) { if (up) { p.sw = { k: 'a', t: .2 + lag, m: 9 }; setSt(p, 4); } else { p.sw = { k: 'b', t: .34 + lag, m: 9 }; setSt(p, 5); } }
        else if (e.s) { p.sw = { k: 's', t: .3 + lag, m: 9 }; setSt(p, 6); }
      }
      if (p.y > 0 && p.st === 2 && lz(S, p) < 1.3 && S.last >= 0 && S.P[S.last].t !== p.t && S.phase === 'rally') setSt(p, 7);
      if ((p.st === 4 || p.st === 5 || p.st === 6) && p.at > .45) setSt(p, p.y > 0 ? 2 : 0);
      if (p.st === 9 && p.at > .6) setSt(p, p.y > 0 ? 2 : 0);
      if (p.st === 12 && S.phase !== 'serve') setSt(p, 0);
      if (S.phase === 'rally' || S.phase === 'toss') { if (p.sw) tryContact(S, p, inp, dt); if (S.phase === 'rally') tryBlock(S, p); }
    }
    for (let i = 0; i < S.P.length; i++) for (let j = i + 1; j < S.P.length; j++) {
      const p = S.P[i], q = S.P[j]; if (p.t !== q.t) continue; const dx = q.x - p.x, dz = q.z - p.z, m = hyp(dx, dz);
      if (m < .55 && m > .001) { const k = (.55 - m) * .25 / m; p.x -= dx * k; p.z -= dz * k; q.x += dx * k; q.z += dz * k; }
    }
    if (S.phase !== 'serve' && S.phase !== 'pre') stepBall(S, dt);
    else if (S.phase === 'pre') { b.x = srv.x + .28 * S.dir[srv.t]; b.y = 1.15; b.z = srv.z - S.dir[srv.t] * .35; b.vx = b.vy = b.vz = 0; }
  }

  /* ---------- network snapshot ---------- */
  const r2 = v => Math.round(v * 100) / 100;
  function pack(S) {
    const b = S.b, g = S.phase === 'rally' ? S.g : null;
    return {
      t: r2(S.time), ph: S.phase, pt: r2(S.pt), n: S.n, sc: S.score, se: S.sets, h: S.history, sn: S.setNo, nd: need(S), bo: S.cfg.best, dr: S.dir, sv: S.serving, sr: S.srv == null ? -1 : S.srv,
      tc: S.touches, tt: S.touchTeam, la: S.last, w: S.who, sd: S.side == null ? -1 : S.side, tk: S.tch || 0, m: S.msg, mp: S.phase === 'meter' ? S.mp : -1, sl: S.slowT > 0 ? 1 : 0, lv: S.leave && S.phase === 'rally' ? 1 : 0, wb: S.wonBy == null ? -1 : S.wonBy, wi: S.winner,
      g: g ? [r2(g.x), r2(g.z), r2(g.t)] : 0, ev: S.ev, st: [setterOf(S, 0).i, setterOf(S, 1).i],
      b: [b.x, b.y, b.z, b.vx, b.vy, b.vz, b.g, b.cx].map(r2),
      P: S.P.map(p => [r2(p.x), r2(p.y), r2(p.z), r2(p.yaw), p.st, r2(p.at), r2(p.vx), r2(p.vz), r2(p.bx), r2(p.bz)]),
      N: S.P.map(p => p.human ? [p.name, 1] : [p.name, 0]),
      X: S.phase === 'over' ? S.P.map(p => p.stats) : 0
    };
  }
  const api = { create, think, step, move, pack, land, fly, meter, METER, NET, R, G, REACH, SPEED, FORM };
  if (typeof module !== 'undefined') module.exports = api; else root.Sim = api;
})(this);
