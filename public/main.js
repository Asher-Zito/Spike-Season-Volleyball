/* Spike Season - rendering, input, menus, and the host / client loops. */
(function () {
'use strict';
const $ = id => document.getElementById(id), T = THREE, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const TEAM = ['Harbor Kites', 'Night Foxes'], COL = [0x2457ff, 0xe3263f], CSSCOL = ['#2457ff', '#e3263f'];
const num = v => Number.isFinite(+v) ? +v : 0;

/* ================= scene ================= */
const canvas = $('view');
let R3; try { R3 = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch {
  $('playAI').textContent = '3D graphics are off'; $('menuErr').hidden = false; $('menuErr').textContent = 'This browser cannot show 3D graphics, so the game cannot start. Turn on graphics (hardware) acceleration in the browser settings and restart it, or try another browser.'; return;
}
R3.shadowMap.enabled = true; R3.shadowMap.type = T.PCFSoftShadowMap;
let ratio = Math.min(window.devicePixelRatio || 1, 2);
const scene = new T.Scene(); scene.background = new T.Color(0xbfe3e0); scene.fog = new T.Fog(0xbfe3e0, 34, 80);
const cam = new T.PerspectiveCamera(62, 1, .1, 140);
function size() { R3.setPixelRatio(ratio); R3.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.fov = cam.aspect < 1 ? 78 : 62; cam.updateProjectionMatrix(); }
addEventListener('resize', size); size();
scene.add(new T.HemisphereLight(0xfff6e0, 0x3f7d80, 1.9));
const sun = new T.DirectionalLight(0xfff0cf, 2.4); sun.position.set(9, 19, 7); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 17, bottom: -17, near: 2, far: 45 }); sun.shadow.bias = -.0006; scene.add(sun);
const grad = new T.DataTexture(new Uint8Array([105, 175, 255]), 3, 1, T.RedFormat); grad.minFilter = grad.magFilter = T.NearestFilter; grad.needsUpdate = true;
const toon = (c, o) => new T.MeshToonMaterial(Object.assign({ color: c, gradientMap: grad }, o));
const cv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
const mesh = (g, m, x, y, z, p) => { const o = new T.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0); (p || scene).add(o); return o; };

/* floor */
let floorMesh = null, floorKey = '', netGroup = null;
function court(HL, HW) {
  const k = HL + '|' + HW; if (k === floorKey) return; floorKey = k;
  if (floorMesh) { scene.remove(floorMesh); floorMesh.material.map.dispose(); } if (netGroup) scene.remove(netGroup);
  const S = 50, W = 26, L = 40;
  const tex = cv(W * S, L * S, (g, w, h) => {
    g.fillStyle = '#12606a'; g.fillRect(0, 0, w, h);
    g.save(); g.translate(w / 2, h / 2); g.scale(S, S);
    g.fillStyle = '#17707a'; g.fillRect(-HW - 3, -HL - 4.2, HW * 2 + 6, HL * 2 + 8.4);
    g.fillStyle = '#f0743a'; g.fillRect(-HW, -HL, HW * 2, HL * 2);
    g.fillStyle = '#f78a50'; g.fillRect(-HW, -3, HW * 2, 6);
    g.strokeStyle = '#fff'; g.lineWidth = .07; g.strokeRect(-HW + .035, -HL + .035, HW * 2 - .07, HL * 2 - .07);
    for (const z of [-3, 0, 3]) { g.beginPath(); g.moveTo(-HW, z); g.lineTo(HW, z); g.stroke(); }
    g.setLineDash([.15, .2]); for (const z of [-3, 3]) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * HW, z); g.lineTo(s * (HW + 1.75), z); g.stroke(); }
    g.setLineDash([]); g.globalAlpha = .9; g.fillStyle = '#0f545d'; g.font = '1.5px "Dela Gothic One","Arial Black",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.save(); g.translate(0, HL + 2.4); g.fillText('HARBOR HALL', 0, 0); g.restore(); g.save(); g.translate(0, -HL - 2.4); g.rotate(Math.PI); g.fillText('HARBOR HALL', 0, 0); g.restore();
    g.restore();
  });
  floorMesh = mesh(new T.PlaneGeometry(W, L), new T.MeshLambertMaterial({ map: tex })); floorMesh.rotation.x = -Math.PI / 2; floorMesh.receiveShadow = true;
  netGroup = new T.Group(); scene.add(netGroup);
  const nt = cv(64, 64, g => { g.clearRect(0, 0, 64, 64); g.strokeStyle = 'rgba(12,30,34,.85)'; g.lineWidth = 6; g.strokeRect(0, 0, 64, 64); }); nt.wrapS = nt.wrapT = T.RepeatWrapping; nt.repeat.set((HW * 2 + 1) / .11, 9);
  mesh(new T.PlaneGeometry(HW * 2 + 1, 1), new T.MeshBasicMaterial({ map: nt, transparent: true, side: 2, depthWrite: false }), 0, 1.93, 0, netGroup);
  mesh(new T.BoxGeometry(HW * 2 + 1, .07, .03), toon(0xffffff), 0, 2.4, 0, netGroup).castShadow = true; mesh(new T.BoxGeometry(HW * 2 + 1, .05, .02), toon(0xffffff), 0, 1.44, 0, netGroup);
  for (const s of [-1, 1]) {
    mesh(new T.CylinderGeometry(.06, .06, 2.6, 12), toon(0xdfe6e6), s * (HW + .8), 1.3, 0, netGroup); mesh(new T.CylinderGeometry(.17, .17, 1.8, 14), toon(0xffd23f), s * (HW + .8), .9, 0, netGroup).castShadow = true;
    for (let i = 0; i < 8; i++) mesh(new T.CylinderGeometry(.014, .014, .225, 6), new T.MeshBasicMaterial({ color: i % 2 ? 0xffffff : 0xe3263f }), s * HW, 1.55 + i * .225, 0, netGroup);
  }
}
/* hall */
const crowds = [];
(function hall() {
  const wall = toon(0xf3e6cb), dark = toon(0x0d4a52), wood = toon(0xd9a066);
  mesh(new T.PlaneGeometry(80, 80), toon(0x12606a), 0, -.02, 0).rotation.x = -Math.PI / 2;
  for (const s of [-1, 1]) {
    const w = mesh(new T.BoxGeometry(.5, 16, 52), wall, s * 21, 8, 0);
    const e = mesh(new T.BoxGeometry(42, 16, .5), wall, 0, 8, s * 25);
    for (let i = -3; i <= 3; i++) { mesh(new T.PlaneGeometry(5, 4.4), new T.MeshBasicMaterial({ color: 0xe9fbff }), s * 20.7, 12, i * 6.6).rotation.y = -s * Math.PI / 2; mesh(new T.BoxGeometry(.2, 4.6, .2), dark, s * 20.6, 12, i * 6.6); }
    for (let r = 0; r < 6; r++) mesh(new T.BoxGeometry(1.3, .6 + r * .62, 36), r % 2 ? wood : toon(0xc98c52), s * (12.2 + r * 1.3), (.6 + r * .62) / 2, 0);
    for (let r = 0; r < 3; r++) mesh(new T.BoxGeometry(22, .6 + r * .62, 1.3), r % 2 ? wood : toon(0xc98c52), 0, (.6 + r * .62) / 2, s * (20.4 + r * 1.3));
    const pal = s > 0 ? [0xe3263f, 0xffffff, 0x23262e, 0xff8a5c] : [0x2457ff, 0xffffff, 0xffd23f, 0x7fd0ff];
    for (let g = 0; g < 4; g++) {                                        // crowd, in four groups that bounce separately
      const N = 105, body = new T.InstancedMesh(new T.CapsuleGeometry(.23, .38, 3, 8), toon(0xffffff), N), head = new T.InstancedMesh(new T.SphereGeometry(.17, 10, 8), toon(0xffffff), N), m = new T.Matrix4(), c = new T.Color();
      const skin = [0xf2c9a0, 0xd79b6c, 0x8e5a3a, 0xf7dcc0], hair = [0x2a1c18, 0x6b3b1d, 0x111111, 0xc98a3a];
      for (let i = 0; i < N; i++) { const r = Math.floor(Math.random() * 6), z = -17.4 + Math.random() * 34.8, x = s * (12.2 + r * 1.3 + Math.random() * .3), y = .62 + r * .62; m.makeTranslation(x, y + .42, z); body.setMatrixAt(i, m); body.setColorAt(i, c.set(pal[(i + g) % 4])); m.makeTranslation(x, y + .98, z); head.setMatrixAt(i, m); head.setColorAt(i, c.set(Math.random() < .5 ? skin[i % 4] : hair[i % 4])); }
      const grp = new T.Group(); grp.add(body, head); scene.add(grp); crowds.push({ g: grp, s, ph: Math.random() * 6 });
    }
    const words = ['FLY HIGH', 'ONE MORE BALL', 'HARBOR KITES', 'NIGHT FOXES', 'NEVER LET IT DROP'];
    for (let i = 0; i < 3; i++) {
      const t = words[(i * 2 + (s > 0 ? 3 : 0)) % 5], bg = i % 2 ? '#ffd23f' : s > 0 ? '#e3263f' : '#2457ff';
      const tx = cv(1024, 200, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = i % 2 ? '#0b2a30' : '#fff'; g.font = '92px "Dela Gothic One","Arial Black",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, w / 2, h / 2 + 4, w - 60); });
      const b = mesh(new T.PlaneGeometry(9, 1.76), new T.MeshLambertMaterial({ map: tx }), s * 20.5, 7.6, (i - 1) * 11); b.rotation.y = -s * Math.PI / 2;
      if (i < 2) { const c = mesh(new T.PlaneGeometry(10, 1.95), new T.MeshLambertMaterial({ map: tx }), (i ? 7 : -7), 7.2, s * 24.6); c.rotation.y = s > 0 ? Math.PI : 0; }
    }
  }
  for (let i = -3; i <= 3; i++) { mesh(new T.BoxGeometry(42, .35, .35), dark, 0, 15, i * 7); mesh(new T.BoxGeometry(42, .16, .16), dark, 0, 13.7, i * 7); for (let j = -2; j <= 2; j++) mesh(new T.BoxGeometry(2.2, .12, .7), new T.MeshBasicMaterial({ color: 0xfffbe6 }), j * 7, 13.5, i * 7); }
  const roof = mesh(new T.PlaneGeometry(42, 52), new T.MeshBasicMaterial({ color: 0xe8d3a8 }), 0, 16, 0); roof.rotation.x = Math.PI / 2;
  // referee stand
  mesh(new T.BoxGeometry(.9, .1, .9), dark, 6.5, 1.3, 0); for (const a of [-.4, .4]) for (const b of [-.4, .4]) mesh(new T.BoxGeometry(.07, 1.3, .07), dark, 6.5 + a, .65, b);
})();

/* ================= characters ================= */
const G3 = {
  torso: new T.CapsuleGeometry(.165, .3, 4, 12), hip: new T.CapsuleGeometry(.15, .08, 4, 12), head: new T.SphereGeometry(.175, 20, 16), up: new T.CapsuleGeometry(.056, .2, 3, 8), fore: new T.CapsuleGeometry(.047, .2, 3, 8), hand: new T.SphereGeometry(.068, 10, 8),
  thigh: new T.CapsuleGeometry(.087, .28, 3, 10), shin: new T.CapsuleGeometry(.062, .3, 3, 8), shoe: new T.BoxGeometry(.13, .1, .29), pad: new T.SphereGeometry(.088, 10, 8), sleeve: new T.CapsuleGeometry(.08, .09, 3, 8), short: new T.CapsuleGeometry(.112, .12, 3, 10),
  spike: new T.ConeGeometry(.085, .24, 6), eye: new T.SphereGeometry(.026, 8, 8), cap: new T.SphereGeometry(.19, 18, 12, 0, 6.3, 0, 1.75), num: new T.PlaneGeometry(.26, .26)
};
const INK = new T.MeshBasicMaterial({ color: 0x0b2028, side: T.BackSide });
const SKIN = [0xf4cda5, 0xd99c6b, 0x8d5736, 0xf7dcc0, 0xb97a4c, 0xeab88c], HAIR = [0xff8a1f, 0x1c1c24, 0x5b3420, 0xf3e3b0, 0x7a1f2b, 0x3c6e71];
function part(geo, mat, x, y, z, par, line) {
  const m = mesh(geo, mat, x, y, z, par); m.castShadow = true;
  if (line !== 0) { const o = mesh(geo, INK, 0, 0, 0, m); geo.boundingSphere || geo.computeBoundingSphere(); const r = geo.boundingSphere.radius; o.scale.setScalar(1 + .016 / r); if (r > .15) o.scale.set(1.08, 1 + .016 / r, 1.08); else if (r > .09) o.scale.set(1.2, 1.06, 1.2); }
  return m;
}
function makeChar(t, k) {
  const jersey = toon(t ? 0x23262e : 0x2457ff), trim = toon(t ? 0xe3263f : 0xffffff), skin = toon(SKIN[(k * 2 + t * 3) % 6]), hair = toon(HAIR[(k + t * 3) % 6]), shoe = toon(t ? 0xe3263f : 0xffd23f), pad = toon(0x15181d);
  const root = new T.Group(), body = new T.Group(), up = new T.Group(); root.add(body); body.add(up); up.position.y = .95; scene.add(root);
  part(G3.hip, trim, 0, 0, 0, up); part(G3.torso, jersey, 0, .33, 0, up);
  const nt = cv(128, 128, g => { g.fillStyle = t ? '#ff5c70' : '#fff'; g.font = '104px "Dela Gothic One","Arial Black",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String([1, 4, 7, 9, 10, 12][k] + t), 64, 68); });
  const nm = new T.MeshBasicMaterial({ map: nt, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 });
  mesh(G3.num, nm, 0, .37, .182, up); mesh(G3.num, nm, 0, .37, -.182, up).rotation.y = Math.PI;
  const head = new T.Group(); head.position.y = .79; up.add(head); part(G3.head, skin, 0, 0, 0, head); part(G3.cap, hair, 0, .02, -.02, head).rotation.x = -.35;
  const st = (k + t * 2) % 4, sp = (x, y, z, rx, rz, s) => { const m = part(G3.spike, hair, x, y, z, head, 0); m.rotation.set(rx, 0, rz); m.scale.setScalar(s); };
  if (st === 0) for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28; sp(Math.cos(a) * .12, .16, Math.sin(a) * .12 - .02, Math.sin(a) * .7, -Math.cos(a) * .7, 1); }
  else if (st === 1) { for (let i = -2; i <= 2; i++) sp(i * .06, .1, .14, 2.5, i * .2, .7); for (let i = -1; i <= 1; i++) sp(i * .1, .02, -.17, -2.3, i * .2, .9); }
  else if (st === 2) { sp(0, .06, -.24, -1.9, 0, 1.9); for (let i = -1; i <= 1; i++) sp(i * .08, .13, .12, 2.1, -i * .5, .7); }
  else for (let i = 0; i < 5; i++) sp(0, .19 - Math.abs(i - 1.5) * .02, .13 - i * .075, .5 - i * .4, 0, 1.05);
  const em = new T.MeshBasicMaterial({ color: 0x14161c }); for (const s of [-1, 1]) { const e = mesh(G3.eye, em, s * .062, .005, .162, head); e.scale.set(1, 1.5, .5); const b = mesh(G3.shoe, em, s * .066, .062, .168, head); b.scale.set(.5, .13, .04); b.rotation.z = s * .22; }
  if (k % 3 === 1) { const hb = mesh(new T.TorusGeometry(.18, .018, 6, 24), shoe, 0, .085, 0, head); hb.rotation.x = Math.PI / 2 - .1; }
  const limb = (x, y, a, b, la, par, mats, geos) => { const u = new T.Group(); u.position.set(x, y, 0); par.add(u); part(geos[0], mats[0], 0, -la / 2, 0, u); const f = new T.Group(); f.position.y = -la; u.add(f); part(geos[1], mats[1], 0, -la / 2, 0, f); return [u, f]; };
  const arms = [-1, 1].map(s => { const [u, f] = limb(s * .225, .52, 0, 0, .27, up, [skin, skin], [G3.up, G3.fore]); part(G3.sleeve, jersey, 0, -.05, 0, u); part(G3.hand, skin, 0, -.31, 0, f); return [u, f]; });
  const legs = [-1, 1].map(s => { const [u, f] = limb(s * .1, 0, 0, 0, .43, up, [skin, skin], [G3.thigh, G3.shin]); part(G3.short, trim, 0, -.09, 0, u); part(G3.pad, pad, 0, 0, .025, f); part(G3.shoe, shoe, 0, -.45, .05, f); return [u, f]; });
  return { root, body, up, head, arms, legs, ph: Math.random() * 6, c: new Float32Array(13), tag: null, tagName: '' };
}
// pose = [R arm x, R arm z, R elbow, L arm x, L arm z, L elbow, R hip, R knee, L hip, L knee, waist, whole-body pitch, height]
const POSE = {
  idle: [-.75, -.15, -.9, -.75, .15, -.9, -.5, .85, -.5, .85, .35, 0, -.07],
  air: [-2.3, -.75, -1.7, -2.75, .1, -.1, .45, 1.3, .2, 1, -.35, 0, 0], swing: [-1.5, .15, -.1, -.5, .3, -.9, -.45, .25, -.3, .3, .5, 0, 0],
  bump0: [-.9, .34, 0, -.9, -.34, 0, -.85, 1.35, -.75, 1.3, .5, 0, -.2], bump1: [-1.5, .34, 0, -1.5, -.34, 0, -.5, .8, -.45, .8, .22, 0, -.07],
  set0: [-2.45, .05, -.95, -2.45, -.05, -.95, -.35, .6, -.35, .6, .02, 0, -.04], set1: [-2.85, .08, -.1, -2.85, -.08, -.1, 0, .05, 0, .05, 0, 0, 0],
  block: [-2.95, .02, -.03, -2.95, -.02, -.03, -.1, .25, -.1, .25, .08, 0, 0], dive: [-2.8, .22, 0, -2.8, -.22, 0, .25, .35, .1, .6, 0, 1.42, -.72],
  toss: [-.2, -.7, -1.2, -2.6, .05, 0, -.2, .3, -.05, .2, -.1, 0, 0], hold: [-.45, -.1, -.8, -1, .2, -.55, -.12, .2, .05, .1, .1, 0, 0],
  cheer: [-2.7, -.45, -.5, -2.7, .45, -.5, -.1, .2, -.1, .2, -.08, 0, 0], sad: [-.15, -.1, -.3, -.15, .1, -.3, -.15, .25, -.15, .25, .45, 0, -.02]
};
const tmp = new Float32Array(13);
function poseChar(c, p, dt, time) {
  const s = p.st, a = p.at, sp = Math.hypot(p.vx, p.vz); let q = POSE.idle, k = 16;
  if (s === 8) { q = POSE.dive; k = 20; } else if (s === 7) { q = POSE.block; k = 22; } else if (s === 2 || (p.y > .05 && ![4, 6].includes(s))) { q = POSE.air; k = 13; }
  else if (s === 4) { q = POSE.swing; k = 34; } else if (s === 5) { q = a < .1 ? POSE.bump0 : POSE.bump1; k = 24; } else if (s === 6) { q = a < .08 ? POSE.set0 : POSE.set1; k = 24; }
  else if (s === 9) q = POSE.toss; else if (s === 10) { q = POSE.cheer; k = 10; } else if (s === 11) { q = POSE.sad; k = 5; } else if (s === 12) q = POSE.hold;
  tmp.set(q);
  if (p.y <= .05 && sp > .7 && (s <= 1 || s === 9 || s === 12 || s >= 10)) {
    c.ph += sp * dt * 2.1; const w = Math.sin(c.ph), z = clamp(sp / 4, 0, 1);
    const fwd = (p.vx * Math.sin(p.yaw) + p.vz * Math.cos(p.yaw)) / sp, g = .95 * z * (Math.abs(fwd) > .3 ? Math.sign(fwd) : .7);
    tmp[6] = -.25 - w * g; tmp[7] = .5 + Math.max(0, w) * .5 + Math.max(0, Math.cos(c.ph)) * .8 * z; tmp[8] = -.25 + w * g; tmp[9] = .5 + Math.max(0, -w) * .5 + Math.max(0, -Math.cos(c.ph)) * .8 * z;
    if (s <= 1) { tmp[0] = -.5 + w * .9 * z; tmp[3] = -.5 - w * .9 * z; tmp[10] = .3; } tmp[12] = -.03 + Math.abs(Math.cos(c.ph)) * .05;
  }
  if (s === 10) tmp[12] = Math.abs(Math.sin(time * 7 + c.ph)) * .16; if (s === 0 && sp <= .7) tmp[12] += Math.sin(time * 4 + c.ph) * .012;
  const f = 1 - Math.exp(-k * dt); for (let i = 0; i < 13; i++) c.c[i] += (tmp[i] - c.c[i]) * f;
  const v = c.c; c.root.position.set(p.x, p.y, p.z); c.root.rotation.y = p.yaw; c.body.position.y = v[12] + (v[11] > .2 ? v[11] * .18 : 0); c.body.rotation.x = v[11];
  if (v[11] > .2) c.body.position.z = -v[11] * .5; else c.body.position.z = 0;
  // facing +z, the right hand is on -x
  c.arms[0][0].rotation.set(v[0], 0, v[1]); c.arms[0][1].rotation.x = v[2]; c.arms[1][0].rotation.set(v[3], 0, v[4]); c.arms[1][1].rotation.x = v[5];
  c.legs[0][0].rotation.x = v[6] - v[10]; c.legs[0][1].rotation.x = v[7]; c.legs[1][0].rotation.x = v[8] - v[10]; c.legs[1][1].rotation.x = v[9];
  c.up.rotation.x = v[10]; c.head.rotation.x = -v[10] * .6 - v[11] * .7;
}
function tag(c, name, show) {
  if (!show) { if (c.tag) c.tag.visible = false; return; }
  if (c.tagName !== name) {
    c.tagName = name; if (c.tag) { c.root.remove(c.tag); c.tag.material.map.dispose(); }
    const tx = cv(256, 64, g => { g.font = '800 38px "M PLUS Rounded 1c",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 10; g.lineJoin = 'round'; g.strokeStyle = '#0b2a30'; g.strokeText(name, 128, 34, 240); g.fillStyle = '#fff'; g.fillText(name, 128, 34, 240); });
    c.tag = new T.Sprite(new T.SpriteMaterial({ map: tx, depthTest: false, transparent: true })); c.tag.scale.set(1.5, .375, 1); c.tag.position.y = 2.25; c.root.add(c.tag);
  } c.tag.visible = true;
}
let chars = [];
function roster(n) { if (chars.length === n * 2) return; for (const c of chars) scene.remove(c.root); chars = []; for (let i = 0; i < n * 2; i++) chars.push(makeChar(i < n ? 0 : 1, i % n)); }

/* ball, trail, markers */
const ballTex = cv(512, 256, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); const c = ['#ffd23f', '#12a3a0', '#ff6a3d']; for (let i = 0; i < 9; i++) { g.fillStyle = c[i % 3]; g.beginPath(); g.moveTo(i * 57, 0); g.bezierCurveTo(i * 57 + 70, h * .33, i * 57 - 40, h * .66, i * 57 + 30, h); g.lineTo(i * 57 + 60, h); g.bezierCurveTo(i * 57 - 8, h * .66, i * 57 + 100, h * .33, i * 57 + 30, 0); g.fill(); } });
const ball = new T.Group(); scene.add(ball); const ballM = mesh(new T.SphereGeometry(.125, 24, 18), toon(0xffffff, { map: ballTex }), 0, 0, 0, ball); ballM.castShadow = true; mesh(new T.SphereGeometry(.14, 18, 14), INK, 0, 0, 0, ball);
const trail = Array.from({ length: 16 }, (_, i) => mesh(new T.SphereGeometry(.11 * (1 - i / 18), 10, 8), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .34 * (1 - i / 16), depthWrite: false }))); const hist = [];
const ring = (r, w, c, o) => { const m = mesh(new T.RingGeometry(r - w, r, 40), new T.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, side: 2 }), 0, .02, 0); m.rotation.x = -Math.PI / 2; return m; };
const mark = ring(.42, .1, 0xffffff, .95), markOut = ring(1, .05, 0xffffff, .8), meRing = ring(.45, .07, 0xffd23f, .95);
const arrow = mesh(new T.ConeGeometry(.12, .22, 4), new T.MeshBasicMaterial({ color: 0xffd23f })); arrow.rotation.x = Math.PI;
const puffs = Array.from({ length: 24 }, () => { const m = mesh(new T.SphereGeometry(.09, 8, 6), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false })); m.visible = false; m.l = 0; return m; }); let pi = 0;
function burst(x, y, z, n, c, sp) { for (let i = 0; i < n; i++) { const m = puffs[pi++ % 24]; m.visible = true; m.position.set(x, y, z); m.material.color.set(c); m.l = .4; m.v = [(Math.random() - .5) * sp, Math.random() * sp * .6, (Math.random() - .5) * sp]; } }

/* ================= sound ================= */
let AC = null, muted = false, master = null, crowdGain = null;
function audio() {
  if (AC) { if (AC.state === 'suspended') AC.resume().catch(() => {}); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)(); master = AC.createGain(); master.gain.value = muted ? 0 : .6; master.connect(AC.destination);
    const b = AC.createBuffer(1, AC.sampleRate * 3, AC.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { l = l * .97 + (Math.random() * 2 - 1) * .03; d[i] = l * 6; }
    const s = AC.createBufferSource(); s.buffer = b; s.loop = true; const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = .5; crowdGain = AC.createGain(); crowdGain.gain.value = .05; s.connect(f); f.connect(crowdGain); crowdGain.connect(master); s.start();
  } catch { AC = null; }
}
function thump(f0, f1, len, vol, noise) {
  if (!AC) return; const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(g); g.connect(master); o.start(t); o.stop(t + len);
  if (noise) { const n = AC.createBuffer(1, AC.sampleRate * .06, AC.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2; const s = AC.createBufferSource(), k = AC.createGain(); k.gain.value = noise; s.buffer = n; s.connect(k); k.connect(master); s.start(t); }
}
function whistle() { if (!AC) return; const t = AC.currentTime, o = AC.createOscillator(), l = AC.createOscillator(), lg = AC.createGain(), g = AC.createGain(); o.type = 'triangle'; o.frequency.value = 2350; l.frequency.value = 38; lg.gain.value = 160; l.connect(lg); lg.connect(o.frequency); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.16, t + .02); g.gain.setValueAtTime(.16, t + .3); g.gain.linearRampToValueAtTime(0, t + .38); o.connect(g); g.connect(master); o.start(t); l.start(t); o.stop(t + .4); l.stop(t + .4); }
function roar(v) { if (!AC) return; const t = AC.currentTime; crowdGain.gain.cancelScheduledValues(t); crowdGain.gain.setTargetAtTime(v, t, .12); crowdGain.gain.setTargetAtTime(.05, t + 1, .7); }

/* ================= input ================= */
const keyBtn = {};
const keys = new Set(), I = { mx: 0, mz: 0, yaw: 0, j: 0, b: 0, s: 0, d: 0, c: 0 };
/* Key bindings: one key per control, saved in this browser. Mouse buttons count as keys. */
const ACTIONS = [['up', 'Move forward', 'In the air: hit deep'], ['down', 'Move back', 'In the air: hit short and steep'], ['left', 'Move left', 'In the air: curve left'], ['right', 'Move right', 'In the air: curve right'],
  ['b', 'Hit', 'Bump on the ground, spike in the air, toss and hit a serve'], ['j', 'Jump', 'At the net, in front of a hitter, it is your block'], ['s', 'Set', 'Jump first for a jump set; tilt toward the teammate you want'], ['d', 'Dive', 'Save a low ball'], ['c', 'Call for the set', 'Tell your setter you want the ball'], ['m', 'Mouse lock', 'On: the mouse turns the camera freely. Off: your pointer is free']];
const DEF = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', b: 'Mouse0', j: 'Space', s: 'KeyQ', d: 'Shift', c: 'KeyF', m: 'Tab' };
const SPARE = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Control: 'd', Mouse2: 'd' };   // extras, until you assign them
let bind = Object.assign({}, DEF), capture = null;
const norm = c => String(c).replace(/^(Shift|Control|Alt|Meta)(Left|Right)$/, '$1');
const NICE = { Mouse0: 'Click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5', Control: 'Ctrl', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Minus: '-', Equal: '=', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backquote: '`', CapsLock: 'Caps', Backspace: 'Bksp' };
Object.assign(NICE, { BracketLeft: 'Left bracket', BracketRight: 'Right bracket' });
const label = c => NICE[c] || c.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
const keyOf = a => label(bind[a]);
const actionOf = c => { for (const a in bind) if (bind[a] === c) return a; return SPARE[c] || null; };
const held = a => { for (const c of keys) if (actionOf(c) === a) return 1; return 0; };
let camYaw = Math.PI, camPitch = 0, locked = false, mouseN = .5, stick = [0, 0], touch = false, playing = false, paused = false, shake = 0, lastDir = 0;
const act = k => { if (k === 'm') { if (playing && !paused) setLock(!locked); return; } if (playing && !paused) { I[k] = (I[k] + 1) % 1000; flash(k); } };
addEventListener('keydown', e => {
  const c = norm(e.code || e.key);
  if (capture) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) c === 'Escape' ? endCapture('') : assignKey(c); return; }
  if (e.target.tagName === 'INPUT' || !playing) return;
  if (c === 'Escape') { togglePause(); return; }
  if (paused) return;
  const a = actionOf(c); if (a || c === 'Tab') e.preventDefault();
  if (!e.repeat && a && a.length === 1) act(a);
  keys.add(c);
}, true);
addEventListener('keyup', e => { const c = norm(e.code || e.key); keys.delete(c); if (playing && !paused && actionOf(c)) e.preventDefault(); }); addEventListener('blur', () => keys.clear());
addEventListener('beforeunload', e => { if (playing && keys.has('KeyW') && keys.has('Control')) e.preventDefault(); });   // Ctrl+W by accident
canvas.addEventListener('contextmenu', e => e.preventDefault());
function lock() { if (touch || set.lock === false || locked || !canvas.requestPointerLock) return; try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch {} }
// Tab (or the on-screen button) switches mouse lock on and off; the choice is remembered
function setLock(on) { set.lock = on; save(); if (on) lock(); else if (locked) { letGo = true; document.exitPointerLock(); } lockUI(); }
function lockUI() { const t = $('lockT'); if (t) t.textContent = locked ? 'Mouse lock: on' : 'Mouse lock: off'; if (keyBtn.m) keyBtn.m.classList.toggle('held', locked); }
let letGo = false;
document.addEventListener('pointerlockchange', () => { const was = locked; locked = document.pointerLockElement === canvas; const mine = letGo; if (!locked) letGo = false; lockUI(); if (was && !locked && !mine && playing && !paused) togglePause(true); });
canvas.addEventListener('pointerdown', e => {
  audio(); if (e.pointerType === 'touch') { setTouch(); look = { id: e.pointerId, x: e.clientX, y: e.clientY }; return; }
  if (!playing || paused) return; lock(); press(e.button);
});
// Extra buttons pressed while one is already down arrive as mousedown, not pointerdown
canvas.addEventListener('mousedown', e => { if (e.button) e.preventDefault(); if (playing && !paused && !touch && e.buttons & (e.buttons - 1)) press(e.button); });
function press(n) { const c = 'Mouse' + n, a = actionOf(c); keys.add(c); if (a && a.length === 1) act(a); }
addEventListener('mouseup', e => { keys.delete('Mouse' + e.button); if (e.button > 2 && playing) e.preventDefault(); });
// While a control is waiting for a key, the next mouse button is the answer, wherever it lands
let swallow = 0;
addEventListener('pointerdown', e => { if (!capture) return; e.preventDefault(); e.stopPropagation(); if (e.pointerType === 'touch') return endCapture(''); swallow = performance.now() + 500; assignKey('Mouse' + e.button); }, true);
for (const t of ['click', 'contextmenu', 'auxclick']) addEventListener(t, e => { if (performance.now() < swallow) { e.preventDefault(); e.stopPropagation(); if (t !== 'contextmenu') swallow = 0; } }, true);
let look = null;
addEventListener('pointermove', e => {
  if (!playing || paused) return;
  if (look && e.pointerId === look.id) { camYaw -= (e.clientX - look.x) * .007; camPitch = clamp(camPitch - (e.clientY - look.y) * .004, -.5, .6); look.x = e.clientX; look.y = e.clientY; }
  else if (locked) { camYaw -= e.movementX * .0026; camPitch = clamp(camPitch - e.movementY * .0022, -.5, .6); }
  else if (e.pointerType === 'mouse') mouseN = e.clientX / innerWidth;
});
addEventListener('pointerup', e => { if (look && e.pointerId === look.id) look = null; }); addEventListener('pointercancel', () => { look = null; });
function setTouch() { if (!touch) { touch = true; document.body.classList.add('touch'); } }
if (matchMedia('(hover:none) and (pointer:coarse)').matches) setTouch();
(() => {
  const s = $('stick'), k = s.firstElementChild; let id = null;
  const mv = e => { const r = s.getBoundingClientRect(); let x = (e.clientX - r.left - 62) / 46, y = (e.clientY - r.top - 62) / 46; const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; } stick = [x, -y]; k.style.transform = `translate(${x * 38}px,${y * 38}px)`; };
  s.addEventListener('pointerdown', e => { setTouch(); id = e.pointerId; s.setPointerCapture(id); mv(e); }); s.addEventListener('pointermove', e => { if (e.pointerId === id) mv(e); });
  const up = e => { if (e.pointerId === id) { id = null; stick = [0, 0]; k.style.transform = ''; } }; s.addEventListener('pointerup', up); s.addEventListener('pointercancel', up);
  document.querySelectorAll('#pads button').forEach(b => b.addEventListener('pointerdown', e => { e.preventDefault(); audio(); act(b.dataset.k); }));
})();
function readInput(myDir) {
  if (!locked && !touch && playing && !paused) { const w = (myDir > 0 ? Math.PI : 0) - (mouseN - .5) * 1.7 - camYaw; camYaw += Math.atan2(Math.sin(w), Math.cos(w)) * .18; }
  let f = stick[1], r = stick[0]; if (!paused) { f += held('up') - held('down'); r += held('right') - held('left'); }
  const m = Math.hypot(f, r); if (m > 1) { f /= m; r /= m; } const s = Math.sin(camYaw), c = Math.cos(camYaw);
  I.mx = Math.round((s * f - c * r) * 100) / 100; I.mz = Math.round((c * f + s * r) * 100) / 100; I.yaw = Math.round(Math.atan2(s, c) * 1000) / 1000;
}

/* ================= game state ================= */
const DT = 1 / 60; let mode = 'demo', S = null, M = null, acc = 0, me = -1, time = 0, lastEv = 0, snaps = [], pred = null, ballErr = [0, 0, 0], shown = null;
const V = { P: [], b: { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, g: 10.5, cx: 0 } };
const set = { size: 4, len: 5, diff: 'normal', name: '' };
try { Object.assign(set, JSON.parse(localStorage.getItem('spike-season') || '{}')); } catch {}
const cfg = () => ({ size: set.size, best: set.len || 1, points: set.len ? 25 : 15, diff: set.diff });
function demo() { mode = 'demo'; S = Sim.create({ size: 4, best: 5, points: 25, diff: 'normal' }); me = -1; lastEv = 0; playing = false; paused = false; $('hud').hidden = true; document.exitPointerLock && document.exitPointerLock(); }
function show(id) { for (const s of ['menu', 'lobby', 'pause']) $(s).hidden = s !== id; }
function begin() { playing = true; paused = false; lastDir = 0; camPitch = 0; show(null); $('hud').hidden = false; lastEv = S ? S.evId : lastEv; statsDone = false; document.activeElement && document.activeElement.blur(); keys.clear(); lock(); }
function playAI() { audio(); mode = 'ai'; S = Sim.create(cfg()); me = Math.min(1, S.n - 1); S.P[me].human = 'me'; S.P[me].name = myName(); begin(); }
const myName = () => (set.name || 'Player').slice(0, 12);

/* ---------- online ---------- */
let link = null, code = '', role = '', peers = [], slots = [], hostId = null, hostGone = 0, want = null, lastSend = 0, lastSent = '', started = false, inputs = {}, hostD = null, joinedAt = 0;
function down(msg) { if (!link) return; const l = link; link = null; l.leave(); role = ''; started = false; hostD = null; demo(); show('menu'); err(msg); }
function err(m) { $('menuErr').textContent = m || ''; $('menuErr').hidden = !m; }
const cbs = token => ({ peers: p => { if (token.live) onPeers(p); }, down: w => { if (token.live) down(WHY[w] || 'The connection to the room was lost.'); } });
const WHY = { full: 'That room is full.', none: 'No room found with that code. Check it with the host.', locked: 'The host has locked that room.', removed: 'The host removed you from the room.', closed: 'The host left, so the room closed.', idle: 'The room closed because nobody started a match.', busy: 'The server is full right now. Try again in a few minutes.', slow: 'Too many tries. Wait a minute, then try again.', rate: 'The connection was closed for sending too much.', restart: 'The server restarted. Create a new room.' };
let token = { live: false }, locked2 = false;
async function open(c, r) {
  err(''); audio(); for (const b of ['host', 'join', 'playAI']) $(b).disabled = true;
  token.live = false; const tk = token = { live: true }; peers = []; hostId = null; slots = []; want = null; started = false; hostD = null; snaps = []; lastSent = '';
  try {
    for (let tries = 0; ; tries++) {
      code = r === 'h' && !c ? Net.code() : c; try { link = await Net.join(code, cbs(tk), r === 'h'); } catch (e) { if (e.message === 'taken' && tries < 5) continue; throw e; } role = r; joinedAt = performance.now();
      await new Promise(z => setTimeout(z, r === 'h' ? 900 : 300));
      if (r === 'h' && !Net.PUB && peers.some(p => !p.me) && tries < 4) { link.leave(); peers = []; continue; }   // code already in use
      break;
    }
    if (r === 'h') { slots = Array(set.size * 2).fill(null); slots[Math.min(1, set.size - 1)] = 'host'; locked2 = false; }
    show('lobby'); lobby();
  } catch (e) {
    link = null; role = ''; tk.live = false;
    err(WHY[e.message] ? WHY[e.message] : Net.PUB ? 'Could not reach the game server. If it was asleep it needs about a minute to wake up, so try again shortly.' : Net.LAN ? 'Could not reach the local server. Check that its window is still open.' : 'Online rooms are not available here. Open this page on claude.ai while signed in with access to it, or use the local network version.');
  }
  for (const b of ['host', 'join', 'playAI']) $(b).disabled = false;
}
const okIn = i => i && typeof i === 'object' ? { mx: clamp(num(i.mx), -1, 1), mz: clamp(num(i.mz), -1, 1), yaw: clamp(num(i.yaw), -7, 7), j: num(i.j), b: num(i.b), s: num(i.s), d: num(i.d), c: num(i.c) } : null;
function onPeers(list) {
  peers = list; const now = performance.now();
  if (role === 'h') seats();
  else {
    let h = hostId && list.find(p => p.id === hostId);
    if (!h) { const c = list.find(p => !p.me && p.d && p.d.r === 'h'); if (c) { hostId = c.id; h = c; } }
    if (h && h.d && h.d.r === 'h') { hostGone = 0; hostD = h.d; client(h.d, now); } else if (!hostGone) hostGone = now;
  }
  if (!$('lobby').hidden) lobby();
}
function seats() {
  const there = new Map(peers.filter(p => !p.me && p.d && p.d.r === 'c').map(p => [p.id, p.d]));
  slots = slots.map(x => x === 'host' || there.has(x) ? x : null);
  for (const [id, d] of there) {
    const cur = slots.indexOf(id), w = Number.isInteger(d.w) ? d.w : -1;
    if (w >= 0 && w < slots.length && w !== cur && !slots[w]) { if (cur >= 0) slots[cur] = null; slots[w] = id; }
    else if (cur < 0) { const n = slots.length / 2, c = [0, 1].map(t => slots.slice(t * n, t * n + n).filter(Boolean).length), t = c[0] <= c[1] ? 0 : 1, f = [t, 1 - t].flatMap(q => Array.from({ length: n }, (_, k) => q * n + (k + 1) % n)).find(i => !slots[i]); if (f != null) slots[f] = id; }
  }
  if (S && mode === 'host') sync(there);
}
function nameOf(id) { if (id === 'host') return myName(); const p = peers.find(q => q.id === id); return String(p && p.d && p.d.n || 'Guest').slice(0, 12); }
function sync(there) {
  S.P.forEach((p, i) => { const h = slots[i] || null; if (p.human !== h) { p.human = h; p.e = null; p.remote = !!h && h !== 'host'; if (!h) p.name = ['Kite', 'Harlow', 'Juno', 'Bram', 'Sol', 'Pax', 'Vesper', 'Onyx', 'Rook', 'Mika', 'Dax', 'Wren'][p.t * 6 + p.k]; } if (h) p.name = nameOf(h); });
  inputs = {}; slots.forEach((h, i) => { if (h && h !== 'host' && there.has(h)) { const v = okIn(there.get(h).i); if (v) inputs[i] = v; } });
  me = slots.indexOf('host');
}
function hostStart() { mode = 'host'; S = Sim.create(cfg()); started = true; seats(); begin(); }
function client(d, now) {
  if (Array.isArray(d.sl)) slots = d.sl.slice(0, 12).map(x => Array.isArray(x) ? [String(x[0]), String(x[1]).slice(0, 12)] : null);
  const s = d.s; if (!s || ![2, 3, 4, 6].includes(s.n) || !Array.isArray(s.P) || s.P.length !== s.n * 2 || !Array.isArray(s.b) || !Array.isArray(s.ev) || !Array.isArray(s.N)) { if (mode === 'client' && !d.s) { demo(); show('lobby'); started = false; } return; }
  if (mode !== 'client') { mode = 'client'; S = null; snaps = []; pred = null; shown = null; lastEv = s.ev.length ? s.ev[s.ev.length - 1][0] : 0; started = true; begin(); lastEv = s.ev.length ? s.ev[s.ev.length - 1][0] : 0; }
  const last = snaps[snaps.length - 1]; if (last && last.s.t === s.t) return; if (last && s.t < last.s.t - 1) { snaps = []; pred = null; lastEv = 0; statsDone = false; if (paused) { paused = false; show(null); } }
  snaps.push({ s, at: now }); if (snaps.length > 14) snaps.shift();
  const self = peers.find(p => p.me); me = self ? slots.findIndex(x => x && x[0] === self.id) : -1;
  if (shown) { const b = s.b.map(num); ballErr = [shown[0] - b[0], shown[1] - b[1], shown[2] - b[2]]; if (Math.hypot(...ballErr) > 4) ballErr = [0, 0, 0]; }
}
function netSend(now) {
  if (!link) return;
  if (role === 'c') { const d = { r: 'c', n: myName(), w: want, i: started ? I : 0 }, j = JSON.stringify(d); if ((j !== lastSent && now - lastSend > 30) || now - lastSend > 900) { lastSent = j; lastSend = now; link.send(JSON.parse(j)); } if (hostGone && now - hostGone > 5000) down('The host left the room.'); else if (started && snaps.length && now - snaps[snaps.length - 1].at > 9000) down('Lost contact with the host.'); else if (!hostD && now - joinedAt > 7000) down('No room found with code ' + code + '. Check the code with the host.'); }
  else if (now - lastSend > (started ? 38 : 400)) { lastSend = now; link.send({ r: 'h', n: myName(), sz: set.size, sl: slots.map(x => x ? [x === 'host' ? myId() : x, nameOf(x)] : 0), s: started && S ? Sim.pack(S) : 0 }); }
}
const myId = () => { const p = peers.find(q => q.me); return p ? p.id : 'host'; };
let lobKey = '';
function lobby() {
  const h = role === 'h', n = h ? set.size : (hostD ? slots.length / 2 : 0), key = JSON.stringify([code, role, n, slots, hostD && hostD.n, peers.length, slots.map(x => x && h ? nameOf(x) : 0)]); if (key === lobKey) return; lobKey = key;
  $('theCode').textContent = code; $('lobTitle').textContent = h ? 'Your room' : hostD ? `${String(hostD.n).slice(0, 12)}’s room` : 'Finding the room…';
  const u = window.SPIKE_LAN && window.SPIKE_LAN.urls && window.SPIKE_LAN.urls[0];
  $('lobHow').textContent = !h ? 'Tap a spot to switch position. AI plays every empty one.' : u ? `On the same Wi-Fi, friends open ${u} and enter this code.` : 'Friends open this same page, signed in and invited to it, and enter this code. AI plays every empty spot.';
  for (const t of [0, 1]) { const box = $('t' + t); box.textContent = ''; for (let k = 0; k < n; k++) { const i = t * n + k, x = slots[i], b = document.createElement('button'), mine = h ? x === 'host' : x && peers.some(p => p.me && p.id === x[0]); b.textContent = x ? (h ? nameOf(x) : x[1]) + (mine ? ' (you)' : '') : 'AI'; b.className = mine ? 'me' : x ? '' : 'ai'; b.onclick = () => { if (x) return; if (h) { slots[slots.indexOf('host')] = null; slots[i] = 'host'; lobby(); } else want = i; }; box.append(b); } }
  const c = slots.filter(Boolean).length; $('lobState').textContent = h ? `${c} ${c === 1 ? 'player' : 'players'} in the room, ${n * 2 - c} AI.` : hostD ? 'Waiting for the host to start.' : '';
  $('start').hidden = !h; if (Net.PUB) { $('lobHow').textContent = h ? 'Send friends the invite link, or have them open this site and enter the code. AI plays every empty spot.' : $('lobHow').textContent; } hostTools();
}
// Public version only: the host can lock the room and remove people
function hostTools() {
  const on = Net.PUB && role === 'h'; $('invite').hidden = !on; for (const i of ['lockRoom', 'lockRoom2']) { $(i).hidden = !on; $(i).textContent = locked2 ? 'Unlock room' : 'Lock room'; }
  for (const i of ['kick', 'kick2']) { const box = $(i); box.textContent = ''; box.hidden = !on; if (on) for (const id of slots) if (id && id !== 'host') { const b = document.createElement('button'); b.className = 'btn alt'; b.textContent = 'Remove ' + nameOf(id); b.onclick = () => { if (link) link.ctl({ ctl: 'kick', id }); b.disabled = true; setTimeout(hostTools, 400); }; box.append(b); } }
}
function leaveAll() { token.live = false; if (link) { const l = link; link = null; l.leave(); } role = ''; started = false; hostD = null; demo(); show('menu'); }

/* ================= pause / end ================= */
let statsDone = false;
function togglePause(on) {
  if (!playing || (M && M.ph === 'over')) return; paused = on === true ? true : !paused; keys.clear();
  if (paused) { tab($('pTabs').children[0]); document.exitPointerLock && document.exitPointerLock(); const a = mode === 'ai'; $('pTitle').textContent = a ? 'Paused' : 'Match menu'; $('pText').textContent = a ? 'The rally is waiting for you.' : `Room ${code}. The match keeps going while this is open.`; $('pStats').textContent = ''; $('resume').hidden = false; $('resume').textContent = 'Keep playing'; $('quit').textContent = 'Leave match'; hostTools(); show('pause'); }
  else { show(null); lock(); }
}
function finish(m) {
  statsDone = true; paused = true; tab($('pTabs').children[0]); document.exitPointerLock && document.exitPointerLock(); const mt = me >= 0 ? (me < m.n ? 0 : 1) : 0;
  $('pTitle').textContent = me < 0 ? `${TEAM[m.wi]} win` : m.wi === mt ? 'You won the match' : 'Match lost'; $('pText').textContent = 'Sets: ' + m.h.map(x => num(x[0]) + '–' + num(x[1])).join(', ');
  const tb = document.createElement('table'), hd = tb.insertRow(); for (const h of ['Player', 'Kills', 'Aces', 'Blocks', 'Digs', 'Assists']) { const c = document.createElement('th'); c.textContent = h; hd.append(c); }
  (m.X || []).map((s, i) => ({ s, i })).sort((a, b) => b.s[0] + b.s[1] + b.s[2] - a.s[0] - a.s[1] - a.s[2]).forEach(({ s, i }) => { const r = tb.insertRow(); r.style.color = CSSCOL[i < m.n ? 0 : 1]; r.style.fontWeight = i === me ? 800 : 500; const N = r.insertCell(); N.textContent = String(m.N[i][0]).slice(0, 12) + (i === me ? ' (you)' : ''); for (const v of s) r.insertCell().textContent = num(v); });
  $('pStats').replaceChildren(tb); $('resume').hidden = mode === 'client'; $('resume').textContent = 'Play again'; $('quit').textContent = 'Back to menu'; show('pause');
}
$('resume').onclick = () => { if (M && M.ph === 'over') { if (mode === 'ai') playAI(); else if (mode === 'host') hostStart(); } else togglePause(false); };
$('quit').onclick = leaveAll; $('leave').onclick = leaveAll; $('menuBtn').onclick = () => togglePause(); $('playAI').onclick = playAI;
$('host').onclick = () => open('', 'h'); $('start').onclick = hostStart;
$('pCtl2').append(...[...$('pCtl').children].slice(1).map(n => n.cloneNode(true)));
function endCapture(msg) { capture = null; drawBinds(); document.querySelectorAll('.bindMsg').forEach(e => e.textContent = msg); }
function assignKey(c) {
  const a = capture, name = k => ACTIONS.find(x => x[0] === k)[1], other = Object.keys(bind).find(k => k !== a && bind[k] === c); let msg = `${name(a)} is now ${label(c)}.`;
  if (/^(F5|F11|F12|Meta|Unidentified)?$/.test(c)) return endCapture('The browser or computer keeps that key for itself. Pick another.');
  if (other) { bind[other] = bind[a]; msg += ` ${name(other)} moved to ${label(bind[other])}.`; }              // swap, so nothing is left without a key
  bind[a] = c; set.keys = bind; save(); endCapture(msg);
}
function drawBinds() {
  document.querySelectorAll('.binds').forEach(box => {
    const f = box.contains(document.activeElement) ? [...box.children].indexOf(document.activeElement) : -1; box.textContent = '';
    for (const [a, n, d] of ACTIONS) { const b = document.createElement('button'), t = document.createElement('b'), k = document.createElement('kbd'), s = document.createElement('small'); t.textContent = n; s.textContent = d; k.textContent = capture === a ? 'Press a key' : keyOf(a); b.className = capture === a ? 'wait' : ''; b.append(t, k, s); b.onclick = () => { capture = a; drawBinds(); document.querySelectorAll('.bindMsg').forEach(e => e.textContent = 'Press any key or mouse button. Esc cancels.'); }; box.append(b); }
    if (f >= 0) box.children[f].focus({ preventScroll: true });
  });
  for (const a in bind) { const e = a.length === 1 ? document.querySelector(`#keys [data-k=${a}] kbd`) : document.querySelector(`#keys [data-c=${a}]`); e.textContent = keyOf(a); e.title = keyOf(a); }
  hintKey = '';
}
if (set.keys && typeof set.keys === 'object') { const k = {}; for (const a in DEF) if (typeof set.keys[a] === 'string') k[a] = set.keys[a].slice(0, 24); const all = Object.assign({}, DEF, k); if (new Set(Object.values(all)).size === Object.keys(DEF).length) bind = all; else if (!k.m) { all.m = ['KeyL', 'KeyM', 'KeyG', 'KeyB'].find(c => !Object.values(all).includes(c)); if (new Set(Object.values(all)).size === Object.keys(DEF).length) bind = all; } }
document.querySelectorAll('.resetKeys').forEach(b => b.onclick = () => { bind = Object.assign({}, DEF); set.keys = bind; save(); endCapture('Back to the default keys.'); });
function tab(b) { for (const x of b.parentNode.children) { const on = x === b; x.setAttribute('aria-pressed', on); if (capture) endCapture(''); $(x.dataset.tab).hidden = !on; } }
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => tab(b));
// On-screen keys: click them, or watch them light up as you press the real ones
document.querySelectorAll('#keys button').forEach(b => { keyBtn[b.dataset.k] = b; b.addEventListener('pointerdown', e => { e.preventDefault(); audio(); if (b.dataset.k === 'esc') togglePause(); else act(b.dataset.k); }); });
const moveKeys = [...document.querySelectorAll('#keys .mv i')], flash = k => { const b = keyBtn[k]; if (!b) return; b.classList.add('on'); clearTimeout(b.t); b.t = setTimeout(() => b.classList.remove('on'), 160); };
const doJoin = () => { const c = Net.clean($('codeIn').value); $('codeIn').value = c; if (c.length !== Net.LEN) return err(`Room codes are ${Net.LEN === 5 ? 'five' : 'four'} letters or numbers.`); open(c, 'c'); };
$('join').onclick = doJoin; $('codeIn').onkeydown = e => { if (e.key === 'Enter') doJoin(); };
$('mute').onclick = () => { audio(); muted = !muted; if (master) master.gain.value = muted ? 0 : .6; $('waves').style.display = muted ? 'none' : ''; };
function save() { try { localStorage.setItem('spike-season', JSON.stringify(set)); } catch {} }
$('name').value = set.name; $('name').oninput = e => { set.name = e.target.value.trim(); save(); };
for (const id of ['size', 'len', 'diff']) { const bs = [...$(id).children], up = () => bs.forEach(b => b.setAttribute('aria-pressed', String(set[id]) === b.dataset.v)); bs.forEach(b => b.onclick = () => { set[id] = id === 'diff' ? b.dataset.v : +b.dataset.v; up(); save(); }); up(); }

/* ================= HUD ================= */
let hudKey = '', hintKey = '';
function txt(id, v) { const e = $(id); if (e.textContent !== v) e.textContent = v; }
function callout(big, small, col) { const c = $('call'); c.textContent = big; if (small) { const s = document.createElement('small'); s.textContent = small; c.append(s); } c.style.color = col || '#fff'; c.classList.remove('go'); void c.offsetWidth; c.classList.add('go'); }
const LOUD = { Kill: 'Kill!', Ace: 'Ace!', 'Stuff block': 'Stuffed!' };
function events(m) {
  for (const e of m.ev) {
    if (e[0] <= lastEv) continue; lastEv = e[0]; const k = e[1], b = V.b, p = V.P[e[2]];
    if (k === 'bump') { thump(210, 90, .14, .5, .12); burst(b.x, b.y, b.z, 3, 0xffffff, 2); if (playing && e[3] === 1) callout('Dig!', '', '#ffd23f'); }
    else if (k === 'set') thump(330, 200, .07, .25, .05);
    else if (k === 'spike') { thump(170, 45, .22, 1, .6); burst(b.x, b.y, b.z, 8, 0xffd23f, 6); if (p && V.P[me] && Math.hypot(p.x - V.P[me].x, p.z - V.P[me].z) < 4) shake = .16; if (playing && e[2] === me) txt2(Math.round(num(e[3])) + ' km/h'); }
    else if (k === 'serve') { thump(190, 60, .18, .8, .4); burst(b.x, b.y, b.z, 5, 0xffffff, 4); }
    else if (k === 'block') { thump(260, 80, .16, .9, .7); burst(b.x, b.y, b.z, 8, 0xffffff, 5); shake = .1; if (playing && e[3] === 1) callout('Block!', '', '#ffd23f'); }
    else if (k === 'net') thump(120, 60, .12, .25, .15); else if (k === 'floor') { thump(130, 50, .2, .7, .2); burst(b.x, .1, b.z, 7, 0xffe2cc, 3.5); }
    else if (k === 'whistle') { if (playing) whistle(); }
    else if (k === 'point') { roar(.45); if (playing) { const w = String(e[3]); callout(LOUD[w] || w, 'Point ' + TEAM[num(e[2]) ? 1 : 0], '#fff'); } }
    else if (k === 'setwon' || k === 'over') roar(.9); else if (k === 'info' && playing) callout(String(e[3]), '', '#ffd23f'); else if (k === 'call' && playing && p) callout(e[2] === me ? 'Mine!' : 'Set me!', '', '#ffd23f');
  }
}
function txt2(t) { callout(t, '', '#ffd23f'); }
function hud(m) {
  const k = [m.sc, m.se, m.sn, m.sv, m.tc, m.tt, m.ph].join();
  if (k !== hudKey) {
    hudKey = k; txt('sc0', String(num(m.sc[0]))); txt('sc1', String(num(m.sc[1]))); txt('sets', num(m.se[0]) + ' – ' + num(m.se[1])); txt('setno', num(m.bo) > 1 ? 'Set ' + num(m.sn) + ', to ' + num(m.nd) : 'To ' + num(m.nd)); $('sv0').className = m.sv === 0 ? 'on' : ''; $('sv1').className = m.sv === 1 ? 'on' : '';
    [...$('pips').children].forEach((e, i) => e.style.background = m.ph === 'rally' && i < m.tc && m.tt >= 0 ? (m.tt ? '#ff5c70' : '#7ea0ff') : ''); $('pips').style.visibility = m.ph === 'rally' ? '' : 'hidden';
    if (m.ph === 'setbreak') callout(`Set ${num(m.sn)} to ${m.sc[0] > m.sc[1] ? TEAM[0] : TEAM[1]}`, 'Changing ends', '#ffd23f');
  }
  const p = V.P[me]; let h = '', now = false; const K = touch ? { b: 'Hit', j: 'Jump', s: 'Set', d: 'Dive' } : { b: keyOf('b'), j: keyOf('j'), s: keyOf('s'), d: keyOf('d') };
  if (p) {
    const b = V.b, fk = { b, HW: m.n <= 3 ? 4 : 4.5 }, t = me < m.n ? 0 : 1, d = m.dr[t];
    if (m.ph === 'pre') h = m.sr === me ? 'You serve next' : m.st[t] === me && m.n > 2 ? 'Rotation: you are the setter' : 'Rotating into position';
    else if (m.ph === 'serve') h = m.sr === me ? `[${K.b}] to toss, run up, [${K.j}] to jump, [${K.b}] to hit` : t === m.sv ? 'Your team serves' : 'Get ready to receive';
    else if (m.ph === 'toss' && m.sr === me) { const q = Sim.land(fk, 3.3); if (p.y > .1) { h = `[${K.b}] at the peak`; now = b.y - p.y < 2.9; } else { h = `[${K.j}] to jump`; now = q && q.t < .5; } }
    else if (m.ph === 'rally' && m.w === me && m.lv) h = 'Going out. Let it drop!';
    else if (m.ph === 'rally' && m.w === me && m.g) {
      if (m.tk === 2) { const q = Sim.land(fk, 3.3); if (p.y > .1) { h = `[${K.b}] to spike`; now = b.y - p.y < 2.9; } else { h = `Yours! [${K.j}] then [${K.b}]`; now = q && q.t < .48; } }
      else if (m.tk === 1) { const q = Sim.land(fk, 2.2); h = `Yours! [${K.s}] to set a teammate`; now = q && q.t < .18; }
      else { const far = Math.hypot(p.x - m.g[0], p.z - m.g[1]); h = far > 3.2 && m.g[2] < .6 ? `[${K.d}] dive!` : `Yours! [${K.b}] to bump`; now = m.g[2] < .22 || far > 3.2; }
    } else if (m.ph === 'rally' && m.sd >= 0 && m.sd !== t && m.tk >= 1 && p.z * d < 3.4) { h = `[${K.j}] at the net to block`; now = m.tk === 2 && Math.abs(b.z) < 2 && b.y > 2.6 && b.vy < 0; }
  }
  const air = p && p.y > .1, srv = m.sr === me, setT = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
  setT('kb', srv && m.ph === 'serve' ? 'Toss' : srv && m.ph === 'toss' ? 'Serve' : air ? 'Spike' : 'Bump'); setT('kj', p && m.ph === 'rally' && m.sd >= 0 && m.sd !== (me < m.n ? 0 : 1) && Math.abs(p.z) < 3 ? 'Block' : 'Jump'); setT('mvT', air ? 'Tilt shot' : 'Move');
  moveKeys.forEach(e => e.classList.toggle('on', !!held(e.dataset.c)));
  const next = (h.match(/\[([^\]]+)\]/) || [])[1]; for (const q in K) keyBtn[q].classList.toggle('tip', K[q] === next);
  const key = h + now; if (key !== hintKey) { hintKey = key; const e = $('hint'); e.hidden = !h; e.className = now ? 'now' : ''; e.textContent = ''; h.split(/(\[[^\]]+\])/).forEach(s => { if (s[0] === '[') { const q = document.createElement('kbd'); q.textContent = s.slice(1, -1); e.append(q); } else e.append(s); }); }
}

/* ================= per-frame update ================= */
function simulate(dt) {
  if (mode === 'ai' && paused && !(S.phase === 'over')) return;
  acc = Math.min(acc + dt, .25);
  if (playing && me >= 0) { const d = S.dir[me < S.n ? 0 : 1]; readInput(d); inputs[me] = I; }
  while (acc >= DT) { acc -= DT; Sim.step(S, DT, inputs); if (mode === 'demo' && S.phase === 'over') demo(); }
}
function viewHost() { M = Sim.pack(S); for (let i = 0; i < S.P.length; i++) { const p = S.P[i], v = V.P[i] || (V.P[i] = {}); v.x = p.x; v.y = p.y; v.z = p.z; v.yaw = p.yaw; v.st = p.st; v.at = p.at; v.vx = p.vx; v.vz = p.vz; } V.P.length = S.P.length; Object.assign(V.b, S.b); }
function viewClient(dt, now) {
  const L = snaps[snaps.length - 1]; if (!L) return; M = L.s; const s = L.s, age = Math.min((now - L.at) / 1000, .4), n = s.P.length;
  const rt = now - 95; let a = snaps[0], b = L; for (let i = snaps.length - 1; i > 0; i--) if (snaps[i - 1].at <= rt) { a = snaps[i - 1]; b = snaps[i]; break; }
  const f = b.at > a.at ? clamp((rt - a.at) / (b.at - a.at), 0, 1.2) : 1; V.P.length = n;
  for (let i = 0; i < n; i++) { const p = a.s.P[i], q = b.s.P[i], v = V.P[i] || (V.P[i] = {}); if (!p || !q) continue; const far = Math.abs(p[2] - q[2]) > 4, g = far ? 1 : f, yd = Math.atan2(Math.sin(q[3] - p[3]), Math.cos(q[3] - p[3])); v.x = p[0] + (q[0] - p[0]) * g; v.y = Math.max(0, p[1] + (q[1] - p[1]) * g); v.z = p[2] + (q[2] - p[2]) * g; v.yaw = p[3] + yd * g; v.st = q[4]; v.at = q[5]; v.vx = q[6]; v.vz = q[7]; }
  const me0 = me >= 0 && s.P[me];
  if (me0) {                                                                    // predict our own player
    const t = me < s.n ? 0 : 1, d = s.dr[t]; readInput(d);
    const W = { dir: s.dr, HL: s.n <= 3 ? 8 : 9, HW: s.n <= 3 ? 4 : 4.5, phase: s.ph, srv: s.sr, time: 0 };
    if (!pred || pred.id !== me || pred.d !== d) pred = { id: me, d, t, i: me, x: me0[0], y: 0, z: me0[2], vx: 0, vy: 0, vz: 0, yaw: me0[3], st: 0, at: 9, dive: 0, rec: 0, cd: 0, sw: null, e: Object.assign({}, I) };
    const e = {}; for (const k of ['j', 'b', 's', 'd']) if (pred.e[k] !== I[k]) { e[k] = 1; pred.e[k] = I[k]; } pred.bx = me0[8]; pred.bz = me0[9];
    if (s.ph === 'pre') { pred.x += (me0[0] - pred.x) * .2; pred.z += (me0[2] - pred.z) * .2; pred.vx = me0[6]; pred.vz = me0[7]; pred.y = 0; pred.vy = 0; pred.yaw = me0[3]; pred.st = 0; }
    else {
      Sim.move(W, pred, { mx: I.mx, mz: I.mz, yaw: I.yaw, edge: e }, dt);
      if (e.b) { pred.st = pred.y > 0 ? 4 : s.ph === 'serve' && s.sr === me ? 9 : 5; pred.at = 0; } else if (e.s) { pred.st = 6; pred.at = 0; }
      const ex = me0[0] + me0[6] * (age + .05) - pred.x, ez = me0[2] + me0[7] * (age + .05) - pred.z, m = Math.hypot(ex, ez), k = m > 2.5 ? 1 : 1 - Math.exp(-(pred.dive > 0 ? 1 : 3.5) * dt); pred.x += ex * k; pred.z += ez * k;
    }
    const v = V.P[me], own = pred.y > 0 || pred.dive > 0 || pred.rec > 0 || pred.at < .4; v.x = pred.x; v.y = pred.y; v.z = pred.z; v.yaw = pred.yaw; v.vx = pred.vx; v.vz = pred.vz; if (own && s.ph !== 'dead') { v.st = pred.st; v.at = pred.at; }
  }
  const B = s.b, vb = V.b; [vb.x, vb.y, vb.z, vb.vx, vb.vy, vb.vz, vb.g, vb.cx] = B.map(num);
  if (s.ph === 'rally' || s.ph === 'toss' || s.ph === 'dead') { const z0 = vb.z; Object.assign(vb, Sim.fly(vb, age)); vb.y = Math.max(.105, vb.y); if (z0 * vb.z < 0 && vb.y < 2.35) vb.z = Math.sign(z0) * .13; }
  const dk = Math.exp(-14 * dt); ballErr = ballErr.map(x => x * dk); vb.x += ballErr[0]; vb.y += ballErr[1]; vb.z += ballErr[2]; shown = [vb.x, vb.y, vb.z];
}
const look3 = new T.Vector3(0, 2, 0), camP = new T.Vector3(0, 6, 14); let lift = 0;
function camera(dt, d) {
  const p = V.P[me];
  if (!playing || !p) { const a = time * .07, r = cam.aspect < 1 ? 17 : 13.5; camP.set(Math.sin(a) * 4 - 9, 4.6 + Math.sin(a * 1.7), Math.cos(a) * r * .75); const off = innerWidth > 900 ? -3.2 : 0; cam.position.lerp(camP, 1 - Math.exp(-2 * dt)); look3.lerp(new T.Vector3(off * .4 + V.b.x * .12, 1.8, V.b.z * .22), 1 - Math.exp(-3 * dt)); cam.lookAt(look3); if (innerWidth > 900 && !playing) cam.setViewOffset(innerWidth, innerHeight, -230, 0, innerWidth, innerHeight); else cam.clearViewOffset(); return; }
  cam.clearViewOffset();
  if (d !== lastDir) { lastDir = d; camYaw = d > 0 ? Math.PI : 0; cam.position.set(p.x, 4, p.z + d * 6); }
  const s = Math.sin(camYaw), c = Math.cos(camYaw), b = V.b, dist = (cam.aspect < 1 ? 6.6 : 5.6) + lift * 6;
  const px = p.x - s * dist, pz = p.z - c * dist, py = 2.75 + p.y * .45 - camPitch * 1.6 - lift * 4;
  cam.position.x += (px - cam.position.x) * (1 - Math.exp(-16 * dt)); cam.position.z += (pz - cam.position.z) * (1 - Math.exp(-16 * dt)); cam.position.y += (Math.max(.5, py) - cam.position.y) * (1 - Math.exp(-12 * dt));
  // tilt up just enough to keep a high ball in frame
  const bx = b.x - cam.position.x, bz = b.z - cam.position.z, fd = bx * s + bz * c, el = Math.atan2(b.y - cam.position.y, Math.max(1.5, Math.abs(fd))), want = clamp(el - .3, 0, .24);
  lift += ((fd > 0 ? want : .12) - lift) * (1 - Math.exp(-5 * dt)); const pt = -.1 + camPitch + lift; shake *= Math.exp(-9 * dt);
  look3.set(cam.position.x + s * Math.cos(pt) * 10, cam.position.y + Math.sin(pt) * 10, cam.position.z + c * Math.cos(pt) * 10); cam.lookAt(look3); if (shake > .005) { cam.rotation.z += (Math.random() - .5) * shake * .15; cam.position.y += (Math.random() - .5) * shake * .4; }
}
function draw(dt) {
  const m = M; if (!m) return; court(m.n <= 3 ? 8 : 9, m.n <= 3 ? 4 : 4.5); roster(m.n);
  for (let i = 0; i < chars.length; i++) { const p = V.P[i]; if (!p) continue; poseChar(chars[i], p, dt, time); tag(chars[i], String(m.N[i][0]).slice(0, 12), playing && !!m.N[i][1] && i !== me); }
  const b = V.b, sp = Math.hypot(b.vx, b.vy, b.vz); ball.position.set(b.x, b.y, b.z); ballM.rotation.x += b.vz * dt * 1.6; ballM.rotation.z -= b.vx * dt * 1.6;
  hist.unshift([b.x, b.y, b.z]); if (hist.length > 17) hist.pop(); const hot = sp > 12; trail.forEach((t, i) => { const h = hist[i + 1]; t.visible = !!h && sp > 5 && m.ph !== 'pre' && m.ph !== 'serve'; if (h) t.position.set(h[0], h[1], h[2]); t.material.color.set(hot ? 0xffd23f : 0xffffff); });
  const g = m.ph === 'rally' && m.g; mark.visible = markOut.visible = !!g; if (g) { const t = g[2], mine = m.w === me && me >= 0, c = mine ? 0xffd23f : 0xffffff; mark.position.set(g[0], .025, g[1]); markOut.position.set(g[0], .025, g[1]); markOut.scale.setScalar(.45 + clamp(t, 0, 2) * 1.1); mark.material.color.set(c); markOut.material.color.set(c); }
  const p = V.P[me]; meRing.visible = arrow.visible = playing && !!p; if (p) { meRing.position.set(p.x, .022, p.z); arrow.position.set(p.x, p.y + 2.35 + Math.sin(time * 5) * .05, p.z); arrow.rotation.y = time * 2; }
  for (const f of puffs) if (f.l > 0) { f.l -= dt; f.position.x += f.v[0] * dt; f.position.y += f.v[1] * dt; f.position.z += f.v[2] * dt; f.scale.setScalar(Math.max(.01, f.l * 2.4)); f.material.opacity = f.l * 2; if (f.l <= 0) f.visible = false; }
  const hype = m.ph === 'dead' || m.ph === 'over' || m.ph === 'setbreak'; for (const c of crowds) { const w = hype && (m.wb === 0 ? c.s < 0 : c.s > 0); c.g.position.y = w ? Math.abs(Math.sin(time * 8 + c.ph)) * .3 : Math.sin(time * 1.6 + c.ph) * .03; }
}
let prev = performance.now(), slow = 0, frames = 0;
function update(now, render) {
  const dt = clamp((now - prev) / 1000, 0, .25); prev = now; time += dt;
  if (mode === 'client') viewClient(dt, now); else { simulate(dt); viewHost(); }
  netSend(now); if (!M || !V.P.length) return; events(M);
  if (playing) { hud(M); if (M.ph === 'over' && !statsDone && M.pt > 2) finish(M); }
  if (!render) return; const fd = Math.min(dt, .05); draw(fd); camera(fd, me >= 0 ? M.dr[me < M.n ? 0 : 1] : 0); R3.render(scene, cam);
  if (dt > .026) slow++; if (++frames >= 90) { if (slow > 55 && ratio > .75) { ratio = Math.max(.75, ratio * .8); size(); } frames = slow = 0; }
}
function loop(now) { requestAnimationFrame(loop); try { update(now, true); } catch (e) { console.error(e); } }
// A hidden tab stops animation frames, so an online host keeps the match running from a worker timer.
try { const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)'], { type: 'text/javascript' }))); w.onmessage = () => { if (document.hidden && link) update(performance.now(), false); }; } catch {}
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'ai' && playing && !paused) togglePause(true); });

drawBinds(); lockUI(); demo(); for (const b of ['playAI', 'host', 'join']) $(b).disabled = false; $('playAI').textContent = 'Play against AI';
const h = Net.clean(location.hash.slice(1)); if (h.length === Net.LEN) $('codeIn').value = h; $('codeIn').maxLength = Net.LEN;
$('invite').onclick = async () => { const u = location.origin + '/#' + code, b = $('invite'); try { await navigator.clipboard.writeText(u); b.textContent = 'Link copied'; } catch { b.textContent = u; } setTimeout(() => { b.textContent = 'Copy invite link'; }, 4000); };
for (const i of ['lockRoom', 'lockRoom2']) $(i).onclick = () => { locked2 = !locked2; if (link && link.ctl) link.ctl({ ctl: 'lock', on: locked2 }); hostTools(); };
if (document.fonts) document.fonts.ready.then(() => { floorKey = ''; for (const c of chars) scene.remove(c.root); chars = []; });
window.__spike = { get S() { return S; }, get M() { return M; }, V, I, get me() { return me; }, get mode() { return mode; } };
requestAnimationFrame(loop);
})();
