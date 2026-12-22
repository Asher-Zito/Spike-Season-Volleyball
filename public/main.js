/* Spike Season - rendering, input, menus, and the host / client loops. */
(function () {
'use strict';
const $ = id => document.getElementById(id), T = THREE, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const TEAM = ['Harbor Kites', 'Night Foxes'], COL = [0x2457ff, 0xe3263f], CSSCOL = ['#2450e0', '#c92340'];
const num = v => Number.isFinite(+v) ? +v : 0;

/* ================= scene ================= */
const canvas = $('view');
let R3; try { R3 = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch {
  $('playAI').textContent = '3D graphics are off'; $('menuErr').hidden = false; $('menuErr').textContent = 'This browser cannot show 3D graphics, so the game cannot start. Turn on graphics (hardware) acceleration in the browser settings and restart it, or try another browser.'; return;
}
R3.shadowMap.enabled = true; R3.shadowMap.type = T.PCFSoftShadowMap;
let ratio = Math.min(window.devicePixelRatio || 1, 2);
const scene = new T.Scene(); scene.background = new T.Color(0xffe0c2); scene.fog = new T.Fog(0xffd9c0, 30, 95);
const cam = new T.PerspectiveCamera(62, 1, .1, 140);
function size() { R3.setPixelRatio(ratio); R3.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.fov = cam.aspect < 1 ? 78 : 62; cam.updateProjectionMatrix(); }
addEventListener('resize', size); size();
scene.add(new T.HemisphereLight(0xfff3ea, 0x9a86c4, 1.75));
const sun = new T.DirectionalLight(0xffe9c4, 2.3); sun.position.set(9, 19, 7); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 17, bottom: -17, near: 2, far: 45 }); sun.shadow.bias = -.0006; scene.add(sun);
const grad = new T.DataTexture(new Uint8Array([120, 120, 238, 255]), 4, 1, T.RedFormat); grad.minFilter = grad.magFilter = T.NearestFilter; grad.needsUpdate = true;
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
    g.fillStyle = '#2c7f92'; g.fillRect(0, 0, w, h);
    g.save(); g.translate(w / 2, h / 2); g.scale(S, S);
    g.fillStyle = '#3492a3'; g.fillRect(-HW - 3, -HL - 4.2, HW * 2 + 6, HL * 2 + 8.4);
    g.fillStyle = '#ffa468'; g.fillRect(-HW, -HL, HW * 2, HL * 2);
    g.fillStyle = '#ffb97f'; g.fillRect(-HW, -3, HW * 2, 6);
    g.save(); g.beginPath(); g.rect(-HW, -HL, HW * 2, HL * 2); g.clip(); g.strokeStyle = 'rgba(190,85,50,.22)'; g.lineWidth = .02;      // floorboards and slanting window light
    for (let x = -HW; x < HW; x += .3) { g.beginPath(); g.moveTo(x, -HL); g.lineTo(x, HL); g.stroke(); for (let z = -HL + (Math.round(x / .3) * 1.7 % 2.4 + 2.4) % 2.4; z < HL; z += 2.4) { g.beginPath(); g.moveTo(x, z); g.lineTo(x + .3, z); g.stroke(); } }
    g.restore(); g.fillStyle = 'rgba(255,248,215,.2)'; for (let z = -13; z < 16; z += 6.6) { g.beginPath(); g.moveTo(8, z); g.lineTo(8, z + 3); g.lineTo(-7, z + 5); g.lineTo(-7, z + 2); g.fill(); }
    g.strokeStyle = '#fff'; g.lineWidth = .07; g.strokeRect(-HW + .035, -HL + .035, HW * 2 - .07, HL * 2 - .07);
    for (const z of [-3, 0, 3]) { g.beginPath(); g.moveTo(-HW, z); g.lineTo(HW, z); g.stroke(); }
    g.setLineDash([.15, .2]); for (const z of [-3, 3]) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * HW, z); g.lineTo(s * (HW + 1.75), z); g.stroke(); }
    g.setLineDash([]); g.globalAlpha = .9; g.fillStyle = '#d5f3f0'; g.font = '1.5px "Potta One","Arial Black",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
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
/* hall: a painted gym at golden hour */
const crowds = [];
(function hall() {
  const dark = toon(0x4a4f86), wood = toon(0xe7b27c), wood2 = toon(0xd49a66), flat = (map, o) => new T.MeshBasicMaterial(Object.assign({ map }, o));
  mesh(new T.PlaneGeometry(80, 80), toon(0x2c7f92), 0, -.02, 0).rotation.x = -Math.PI / 2;
  const wall = flat(cv(64, 512, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, '#ffe9c9'); l.addColorStop(.5, '#ffd3b0'); l.addColorStop(1, '#c9a6c4'); g.fillStyle = l; g.fillRect(0, 0, w, h); }));
  const cloud = (g, x, y, r) => { g.fillStyle = '#ffffff'; for (const [a, b, c] of [[0, 0, 1], [.9, .15, .8], [-.9, .2, .75], [.4, -.55, .8], [-.4, -.4, .7], [1.6, .4, .5], [-1.6, .45, .5]]) { g.beginPath(); g.arc(x + a * r, y + b * r, c * r, 0, 7); g.fill(); } g.fillStyle = 'rgba(255,196,170,.55)'; g.beginPath(); g.ellipse(x, y + r * .75, r * 2, r * .32, 0, 0, 7); g.fill(); };
  const skies = [0, 1, 2].map(k => flat(cv(300, 264, (g, w, h) => {
    const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, '#2f8df0'); l.addColorStop(.6, '#8fd6ff'); l.addColorStop(1, '#fff0cf'); g.fillStyle = l; g.fillRect(0, 0, w, h); cloud(g, 70 + k * 80, 176 - k * 26, 34 + k * 5); cloud(g, 250 - k * 90, 78 + k * 22, 17);
    g.strokeStyle = '#4a4f86'; g.lineWidth = 9; g.strokeRect(4, 4, w - 8, h - 8); g.lineWidth = 5; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.moveTo(0, h * .42); g.lineTo(w, h * .42); g.stroke();
  }), { fog: false }));
  // Spectators are drawn as flat figures, like background characters in a show
  const fans = (team, k) => cv(256, 256, g => {
    const shirts = team ? ['#d92f4c', '#2b2440', '#ff8a9a', '#fff'] : ['#2f62ff', '#fff', '#ffd84a', '#8cc8ff'], hair = ['#2f2a45', '#8a5238', '#e5c37a', '#6b4a8e', '#38546e', '#b8586a'], skin = ['#ffdfc4', '#e0a478', '#99603f'];
    [[72, 0], [184, 1]].forEach(([x, j]) => {
      const u = k * 2 + j, sk = skin[u % 3], hr = hair[(u * 5 + team) % 6], up = (u + team) % 3 !== 0; g.lineJoin = g.lineCap = 'round'; g.strokeStyle = '#3a2c52'; g.lineWidth = 5;
      const limb = (a, b, c, d, e, f) => { g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo(c, d, e, f); g.lineWidth = 23; g.strokeStyle = '#3a2c52'; g.stroke(); g.lineWidth = 15; g.strokeStyle = sk; g.stroke(); g.lineWidth = 5; g.strokeStyle = '#3a2c52'; };
      if (up) { limb(x - 34, 178, x - 62, 140, x - 44, 72); limb(x + 34, 178, x + 58, 140, x + 40, 78); }
      g.fillStyle = shirts[u % 4]; g.beginPath(); g.moveTo(x - 46, 256); g.quadraticCurveTo(x - 50, 172, x - 14, 164); g.lineTo(x + 14, 164); g.quadraticCurveTo(x + 50, 172, x + 46, 256); g.fill(); g.stroke();
      g.fillStyle = hr; g.beginPath(); g.arc(x, 112, u % 2 ? 43 : 38, 0, 7); if (u % 2) g.rect(x - 41, 112, 82, 42); g.fill(); g.stroke();
      g.fillStyle = sk; g.beginPath(); g.moveTo(x - 29, 108); g.quadraticCurveTo(x - 27, 146, x, 154); g.quadraticCurveTo(x + 27, 146, x + 29, 108); g.closePath(); g.fill();
      g.fillStyle = hr; g.beginPath(); g.moveTo(x - 36, 116); g.quadraticCurveTo(x - 34, 72, x, 72); g.quadraticCurveTo(x + 34, 72, x + 36, 116); g.lineTo(x + 20, 98); g.lineTo(x + 8, 113); g.lineTo(x - 6, 97); g.lineTo(x - 20, 113); g.closePath(); g.fill();
      g.fillStyle = '#2a1c33'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(x + s * 13, 120, 4.5, 8, 0, 0, 7); g.fill(); } g.fillStyle = '#a5364a'; g.beginPath(); g.ellipse(x, 139, up ? 8 : 5, up ? 7 : 2.5, 0, 0, 7); g.fill();
    });
  });
  const lines = ['RISE TOGETHER', 'ONE MORE BALL', 'HARBOR KITES', 'NIGHT FOXES', 'NEVER LET IT DROP'], O = new T.Object3D(), fanG = new T.PlaneGeometry(1.7, 1.7);
  for (const s of [-1, 1]) {
    mesh(new T.PlaneGeometry(52, 16), wall, s * 20.8, 8, 0).rotation.y = -s * Math.PI / 2; mesh(new T.PlaneGeometry(42, 16), wall, 0, 8, s * 24.8).rotation.y = s > 0 ? Math.PI : 0;
    for (let i = -3; i <= 3; i++) { mesh(new T.PlaneGeometry(5.4, 4.9), skies[(i + 3) % 3], s * 20.7, 11.7, i * 6.6).rotation.y = -s * Math.PI / 2; if (Math.abs(i) < 3) mesh(new T.PlaneGeometry(5.4, 4.9), skies[(i + 4) % 3], i * 6.6, 11.7, s * 24.7).rotation.y = s > 0 ? Math.PI : 0; }
    for (let r = 0; r < 6; r++) mesh(new T.BoxGeometry(1.3, .6 + r * .62, 36), r % 2 ? wood : wood2, s * (12.2 + r * 1.3), (.6 + r * .62) / 2, 0);
    for (let r = 0; r < 3; r++) mesh(new T.BoxGeometry(22, .6 + r * .62, 1.3), r % 2 ? wood : wood2, 0, (.6 + r * .62) / 2, s * (20.4 + r * 1.3));
    const spots = [[], [], [], []]; let q = 0;
    for (let r = 0; r < 6; r++) for (let j = 0; j < 21; j++) if (Math.random() < .93) spots[(q++ * 3 + r) % 4].push([s * (12.2 + r * 1.3), .6 + r * .62 + .72, -17 + j * 1.7 + (r % 2) * .8, -s * Math.PI / 2]);
    for (let r = 0; r < 3; r++) for (let j = 0; j < 12; j++) spots[(q++ * 3 + r) % 4].push([-9.6 + j * 1.75, .6 + r * .62 + .72, s * (20.4 + r * 1.3), s > 0 ? Math.PI : 0]);
    spots.forEach((list, k) => { const im = new T.InstancedMesh(fanG, flat(fans(s > 0 ? 1 : 0, k), { alphaTest: .5, side: 2 }), list.length); list.forEach((p, i) => { O.position.set(p[0], p[1], p[2]); O.rotation.set(0, p[3], 0); O.updateMatrix(); im.setMatrixAt(i, O.matrix); }); im.frustumCulled = false; scene.add(im); crowds.push({ g: im, s, ph: Math.random() * 6 }); });
    for (let i = 0; i < 3; i++) {                                              // hand-painted cloth banners
      const t = lines[(i * 2 + (s > 0 ? 3 : 0)) % 5], c = s > 0 ? '#d92f4c' : '#2f62ff';
      const tx = cv(1024, 220, (g, w, h) => { g.beginPath(); g.moveTo(14, 26); g.quadraticCurveTo(w * .3, 2, w * .55, 20); g.quadraticCurveTo(w * .8, 34, w - 10, 12); g.lineTo(w - 22, h - 16); g.quadraticCurveTo(w * .6, h + 4, w * .35, h - 18); g.quadraticCurveTo(w * .15, h - 32, 6, h - 10); g.closePath(); g.fillStyle = i % 2 ? '#fffdf6' : c; g.fill(); g.fillStyle = i % 2 ? c : '#fff'; g.font = '104px "Potta One","Arial Black",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, w / 2, h / 2 + 4, w - 90); });
      mesh(new T.PlaneGeometry(9, 1.93), flat(tx, { transparent: true }), s * 20.4, 7.5, (i - 1) * 11).rotation.y = -s * Math.PI / 2;
      if (i < 2) mesh(new T.PlaneGeometry(9, 1.93), flat(tx, { transparent: true }), i ? 7 : -7, 7.2, s * 24.4).rotation.y = s > 0 ? Math.PI : 0;
    }
  }
  const beam = cv(64, 256, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, 'rgba(255,238,190,.75)'); l.addColorStop(1, 'rgba(255,238,190,0)'); g.fillStyle = l; g.beginPath(); g.moveTo(16, 0); g.lineTo(48, 0); g.lineTo(64, h); g.lineTo(0, h); g.fill(); });
  for (let i = -2; i <= 2; i++) { const b = mesh(new T.PlaneGeometry(4.4, 19), flat(beam, { transparent: true, opacity: .3, blending: T.AdditiveBlending, depthWrite: false, side: 2, fog: false }), 13, 6.4, i * 6.6); b.rotation.set(0, Math.PI / 2, 0); b.rotateX(-.92); }
  for (let i = -3; i <= 3; i++) { const a = mesh(new T.TorusGeometry(27, .16, 6, 40, 1.75), dark, 0, -12.2, i * 7); a.rotation.z = Math.PI / 2 - .875; for (let j = -2; j <= 2; j++) mesh(new T.SphereGeometry(.42, 12, 8), new T.MeshBasicMaterial({ color: 0xfffbe6, fog: false }), j * 6.4, 13.7 - j * j * .28, i * 7); }
  mesh(new T.PlaneGeometry(42, 52), new T.MeshBasicMaterial({ color: 0xffdcb4 }), 0, 16, 0).rotation.x = Math.PI / 2;
  mesh(new T.BoxGeometry(.9, .1, .9), dark, 6.5, 1.3, 0); for (const a of [-.4, .4]) for (const b of [-.4, .4]) mesh(new T.CylinderGeometry(.035, .035, 1.3, 8), dark, 6.5 + a, .65, b);
})();

/* ================= characters ================= */
// Anime look: slim tapered bodies, drawn faces with four moods, layered hair, two-tone shading, thin ink lines.
const LINE = .0095;
const INK = new T.MeshBasicMaterial({ color: 0x1d1a3a, side: T.BackSide });
INK.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normal * ${LINE};`); };
const cel = o => {
  const m = new T.MeshToonMaterial(Object.assign({ color: 0xffffff, gradientMap: grad }, o));
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * .3 * smoothstep(.66, .74, 1. - abs(dot(normalize(vViewPosition), normal)));\n#include <opaque_fragment>'); };
  return m;
};
const PAINT = cel({ vertexColors: true });
const lathe = (pts, n) => new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), n || 14);
// Join coloured pieces into one geometry: [geometry, colour, position, rotation, scale]
function fuse(list) {
  const P = [], N = [], C = [], I = [], m = new T.Matrix4(), q = new T.Quaternion(), c = new T.Color(); let base = 0;
  for (const [geo, col, pos = [0, 0, 0], rot = [0, 0, 0], sc = [1, 1, 1]] of list) {
    m.compose(new T.Vector3(...pos), q.setFromEuler(new T.Euler(...rot)), new T.Vector3(...sc)); const g = geo.clone().applyMatrix4(m), p = g.attributes.position, n = g.attributes.normal; c.set(col);
    for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); C.push(c.r, c.g, c.b); }
    for (let i = 0; i < g.index.count; i++) I.push(g.index.getX(i) + base); base += p.count;
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I); return g;
}
function part(geo, mat, x, y, z, par) { const m = mesh(geo, mat, x, y, z, par); m.castShadow = true; mesh(geo, INK, 0, 0, 0, m); return m; }
const HR = .178;
function skull(geo) {                                                          // sphere to anime head: soft crown, narrow jaw, small chin
  const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const t = clamp(-y / HR, 0, 1), k = Math.pow(t, 1.6); x *= 1 - .5 * k; z = z * (1 - .34 * k) + .035 * k; y *= y < 0 ? 1.14 : 1.03; p.setXYZ(i, x * .96, y, z); }
  geo.computeVertexNormals(); return geo;
}
const shoeGeo = (() => { const g = new T.SphereGeometry(1, 14, 10), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, Math.max(p.getY(i), -.45)); g.scale(.056, .075, .135); g.computeVertexNormals(); return g; })();
const SH = {
  torso: lathe([[.001, .06], [.12, .07], [.118, .17], [.142, .3], [.176, .44], [.18, .51], [.15, .575], [.075, .615], [.001, .63]], 22), hip: lathe([[.001, -.09], [.12, -.06], [.142, .02], [.122, .12], [.001, .13]], 16), neck: lathe([[.001, .56], [.05, .56], [.045, .72], [.001, .73]], 10),
  head: skull(new T.SphereGeometry(HR, 26, 20)), face: skull(new T.SphereGeometry(HR * 1.004, 24, 18, Math.PI / 2 - .95, 1.9, .95, 1.4)), ear: new T.SphereGeometry(.03, 8, 8),
  up: lathe([[.001, -.29], [.036, -.27], [.045, -.12], [.046, -.02], [.001, .03]], 10), sleeve: lathe([[.001, -.15], [.07, -.15], [.066, -.05], [.045, .035], [.001, .05]], 12), cuff: lathe([[.071, -.155], [.075, -.14], [.0715, -.12]], 12),
  fore: lathe([[.001, -.28], [.027, -.27], [.041, -.1], [.036, .01], [.001, .03]], 10), palm: new T.SphereGeometry(.05, 10, 8), finger: new T.CapsuleGeometry(.0125, .05, 2, 6),
  thigh: lathe([[.001, -.45], [.052, -.43], [.075, -.2], [.08, 0], [.001, .04]], 12), short: lathe([[.001, -.23], [.112, -.235], [.104, -.1], [.088, .02], [.001, .06]], 14), hem: lathe([[.113, -.238], [.117, -.22], [.112, -.2]], 14),
  shin: lathe([[.001, -.41], [.034, -.4], [.058, -.15], [.05, .01], [.001, .03]], 12), pad: lathe([[.056, -.075], [.064, -.05], [.066, .03], [.057, .06]], 12), sock: lathe([[.036, -.42], [.043, -.4], [.05, -.27], [.047, -.255]], 12)
};
// One lock of hair: a tapered, slightly flattened curl from the scalp
function tress(base, dir, len, w, droop) {
  const RN = 6, SN = 6, P = [], I = [], d = new T.Vector3(...dir).normalize(), b = new T.Vector3(...base), side = new T.Vector3(0, 1, 0).cross(d); if (side.lengthSq() < .01) side.set(1, 0, 0); side.normalize(); const nm = new T.Vector3().crossVectors(d, side), c = new T.Vector3();
  for (let i = 0; i <= SN; i++) { const t = i / SN, r = w * (i === SN ? .02 : Math.pow(1 - t, .75) * (.8 + .5 * t)); c.copy(b).addScaledVector(d, len * t); c.y -= droop * len * t * t; for (let j = 0; j < RN; j++) { const a = j / RN * 6.2832; P.push(c.x + side.x * Math.cos(a) * r + nm.x * Math.sin(a) * r * .55, c.y + side.y * Math.cos(a) * r + nm.y * Math.sin(a) * r * .55, c.z + side.z * Math.cos(a) * r + nm.z * Math.sin(a) * r * .55); } }
  for (let i = 0; i < SN; i++) for (let j = 0; j < RN; j++) { const a = i * RN + j, e = i * RN + (j + 1) % RN; I.push(a, e, a + RN, e, e + RN, a + RN); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
function hairGeo(style, col) {
  const L = [], hi = new T.Color(col).multiplyScalar(1.28).getHex(), on = (az, el, r = HR * .93) => [r * Math.sin(el) * Math.sin(az), r * Math.cos(el) + .008, r * Math.sin(el) * Math.cos(az) - .008];
  const add = (az, el, out, up, back, side, len, w, droop = 0) => { const n = on(az, el, 1); L.push([tress(on(az, el), [n[0] * out + side, n[1] * out + up, n[2] * out - back], len, w, droop), L.length % 3 ? col : hi]); };
  L.push([new T.SphereGeometry(HR * 1.05, 22, 12, 0, 6.2832, 0, 1.5), col, [0, .008, -.012], [-.42, 0, 0], [.98, 1.02, 1]]);
  const ring = (n, a0, a1, el, ...r) => { for (let i = 0; i < n; i++) add(a0 + (a1 - a0) * i / Math.max(1, n - 1), el + (i % 2) * .08, ...r); };
  const bangs = (n, len, sweep, w) => { for (let i = 0; i < n; i++) { const u = i / (n - 1) * 2 - 1; add(u * .95, .74, .75, -.8, 0, sweep + u * .12, len * (1 + (i % 2) * .22 + Math.abs(u) * .35), w || .042); } };
  if (style === 0) { bangs(6, .12, .25); ring(5, -1.2, 1.2, .3, .5, .35, .75, 0, .19, .062); ring(7, 1.3, 4.98, .85, .7, .15, .55, 0, .17, .06, .3); ring(6, 1.7, 4.58, 1.45, .6, -.6, .3, 0, .13, .05); }          // windswept
  if (style === 1) { bangs(7, .125, 0, .04); ring(11, 1.15, 5.13, 1.05, .3, -1, 0, 0, .27, .062, -.05); ring(6, 1.5, 4.78, .6, .5, -.7, .2, 0, .2, .06); }                                                                 // bob
  if (style === 2) { bangs(5, .12, -.3); for (const s of [-1, 1]) add(s * 1.25, 1.05, .2, -1, 0, 0, .24, .032); for (let i = 0; i < 7; i++) L.push([tress([(i - 3) * .012, .115, -.165], [(i - 3) * .12, .35 - Math.abs(i - 3) * .06, -.8], .36 + (i % 3) * .05, .05, .95), i % 3 ? col : hi]); L.push([new T.TorusGeometry(.038, .014, 6, 14), 0xffffff, [0, .12, -.18], [.35, 0, 0]]); }   // ponytail
  if (style === 3) { bangs(5, .075, 0, .038); ring(6, -1.3, 1.3, .35, .8, .3, .05, 0, .09, .048); ring(9, 1.2, 5.08, .8, .9, 0, .1, 0, .09, .048); ring(8, 1.4, 4.88, 1.3, .7, -.6, 0, 0, .08, .042); }                       // short
  if (style === 4) { bangs(5, .15, .65, .052); ring(4, -.9, .9, .28, .4, .1, .5, .5, .17, .062, .3); ring(8, 1.25, 5.03, 1, .4, -.8, .25, .1, .17, .056); }                                                                 // side swept
  if (style === 5) { bangs(6, .11, .12, .04); for (const s of [-1, 1]) add(s * 1.2, 1, .2, -1, 0, 0, .2, .03); L.push([new T.SphereGeometry(.085, 14, 10), hi, [0, .215, -.08], [0, 0, 0], [1, .86, 1]]); ring(5, 0, 5.03, .5, .3, .9, .25, 0, .08, .03); }  // bun
  return fuse(L);
}
/* Faces are drawn, not modelled. Moods: 0 calm, 1 fired up, 2 happy, 3 down */
function drawFace(g, mood, eye, brow, skin) {
  g.clearRect(0, 0, 256, 256); g.lineCap = g.lineJoin = 'round'; const line = '#2a1c33';
  for (const s of [-1, 1]) {
    g.save(); g.translate(128 + s * 57, 122); g.scale(s, 1);                     // drawn once, outer corner to the right
    if (mood === 2) { g.strokeStyle = line; g.lineWidth = 10; g.beginPath(); g.moveTo(-27, 12); g.quadraticCurveTo(0, -30, 29, 10); g.stroke(); }
    else {
      const top = mood === 1 ? -17 : mood === 3 ? -13 : -30, inn = mood === 1 ? -4 : mood === 3 ? -20 : -14, out = mood === 3 ? -2 : -12;
      const shape = () => { g.beginPath(); g.moveTo(-27, inn + 6); g.quadraticCurveTo(0, top - 14, 30, out); g.quadraticCurveTo(29, 24, 12, 31); g.quadraticCurveTo(-14, 34, -25, 12); g.closePath(); };
      shape(); g.fillStyle = '#fff'; g.fill(); g.save(); shape(); g.clip();
      const gr = g.createLinearGradient(0, -28, 0, 32); gr.addColorStop(0, '#1b1430'); gr.addColorStop(.45, eye); gr.addColorStop(1, '#ffffff'); g.fillStyle = gr; g.beginPath(); g.ellipse(-1, 3, 20, 29, 0, 0, 7); g.fill(); g.lineWidth = 4; g.strokeStyle = line; g.stroke();
      g.fillStyle = '#150f26'; g.beginPath(); g.ellipse(-1, 2, 8, 13, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(40,25,70,.35)'; g.fillRect(-40, top - 12, 80, 17); g.restore();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(-8 * s, -7, 7, 0, 7); g.arc(8 * s, 15, 4, 0, 7); g.fill();
      g.strokeStyle = line; g.lineWidth = 9; g.beginPath(); g.moveTo(-28, inn + 6); g.quadraticCurveTo(0, top - 14, 31, out); g.lineTo(38, out - 7); g.stroke(); g.lineWidth = 3; g.beginPath(); g.moveTo(14, 32); g.quadraticCurveTo(25, 28, 28, 14); g.stroke();
    }
    g.strokeStyle = brow; g.lineWidth = 9; g.beginPath(); if (mood === 1) { g.moveTo(-32, -26); g.quadraticCurveTo(0, -44, 34, -54); } else if (mood === 3) { g.moveTo(-26, -56); g.quadraticCurveTo(6, -50, 32, -36); } else { g.moveTo(-26, -52); g.quadraticCurveTo(4, -64, 33, -50); } g.stroke();
    g.strokeStyle = 'rgba(240,90,90,.38)'; g.lineWidth = 4; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(8 + i * 10, 48); g.lineTo(4 + i * 10, 57); g.stroke(); } g.restore();
  }
  g.strokeStyle = 'rgba(80,35,50,.7)'; g.lineWidth = 4; g.beginPath(); g.moveTo(130, 158); g.lineTo(125, 168); g.stroke();
  g.strokeStyle = line; g.lineWidth = 5; g.fillStyle = '#7d2036';
  if (mood === 1) { g.beginPath(); g.moveTo(103, 190); g.quadraticCurveTo(128, 182, 153, 190); g.quadraticCurveTo(149, 219, 128, 220); g.quadraticCurveTo(107, 219, 103, 190); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.fillRect(109, 189, 38, 7); }
  else if (mood === 2) { g.beginPath(); g.moveTo(98, 184); g.quadraticCurveTo(128, 194, 158, 184); g.quadraticCurveTo(152, 222, 128, 223); g.quadraticCurveTo(104, 222, 98, 184); g.fill(); g.stroke(); g.fillStyle = '#ff8c93'; g.beginPath(); g.ellipse(128, 214, 13, 6, 0, 0, 7); g.fill(); }
  else { g.beginPath(); g.moveTo(112, mood ? 202 : 196); g.quadraticCurveTo(128, mood ? 191 : 203, 144, mood ? 202 : 195); g.stroke(); }
}
const SKIN = [0xffdfc4, 0xe0a478, 0x99603f, 0xffe6d2, 0xc48a5e, 0xf3c39c], HAIR = [0x2f3d73, 0xe9e4f2, 0x5e3b34, 0xf2a0b8, 0xe8c46a, 0x3a2f45, 0x6a4bb5, 0xf6f0de, 0x2c2a38, 0x4d9aa8, 0x8c3a52, 0x3f6fd1], EYE = ['#3f8cff', '#22a884', '#d98a1f', '#c2459b', '#8a5bff', '#2aa9c9'], NUM = [[3, 8, 14, 6, 17, 21], [2, 13, 5, 19, 16, 24]];
function jerseyTex(t, n) {
  return cv(1024, 512, (g, w, h) => {
    const a = t ? '#d92f4c' : '#2f62ff', b = t ? '#2b2440' : '#ffffff', c = t ? '#ffffff' : '#ffd84a';
    g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = b;                    // sweeping side panels
    for (const x of [w * .25, w * .75]) { g.beginPath(); g.moveTo(x - 66, h); g.quadraticCurveTo(x - 12, h * .55, x - 34, h * .16); g.lineTo(x + 34, h * .16); g.quadraticCurveTo(x + 12, h * .55, x + 66, h); g.fill(); }
    g.fillStyle = c; g.fillRect(0, h - 24, w, 9); g.fillRect(0, 46, w, 16);
    g.font = '190px "Potta One","Arial Black",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 16; g.lineJoin = 'round'; g.strokeStyle = t ? '#2b2440' : '#17307f'; g.fillStyle = '#fff';
    for (const [x, sc] of [[0, .62], [w, .62], [w / 2, 1]]) { g.save(); g.translate(x, h * (sc < 1 ? .4 : .46)); g.scale(sc, sc * .86); g.strokeText(n, 0, 0); g.fillText(n, 0, 0); g.restore(); }
  });
}
function makeChar(t, k) {
  const id = t * 6 + k, sk = SKIN[(k * 2 + t * 3 + (k > 2 ? 1 : 0)) % 6], hc = HAIR[id], jer = t ? 0xd92f4c : 0x2f62ff, trim = t ? 0xffffff : 0xffd84a, short = t ? 0x2b2440 : 0xf7f8ff, shoe = t ? 0xf7f8ff : 0x2f62ff, pad = t ? 0x2b2440 : 0xf7f8ff;
  const root = new T.Group(), body = new T.Group(), up = new T.Group(); root.add(body); body.add(up); up.position.y = .95; scene.add(root);
  part(fuse([[SH.hip, short, [0, 0, 0], [0, 0, 0], [1, 1, .78]], [SH.neck, sk]]), PAINT, 0, 0, 0, up);
  const torso = part(SH.torso, cel({ map: jerseyTex(t, String(NUM[t][k])) }), 0, 0, 0, up); torso.scale.z = .68;
  const head = new T.Group(); head.position.y = .84; up.add(head);
  part(fuse([[SH.head, sk], [SH.ear, sk, [-.168, -.015, 0], [0, 0, 0], [.5, 1.1, .8]], [SH.ear, sk, [.168, -.015, 0], [0, 0, 0], [.5, 1.1, .8]]]), PAINT, 0, 0, 0, head);
  const brow = '#' + new T.Color(hc).multiplyScalar(.55).getHexString(), moods = [0, 1, 2, 3].map(m => cv(256, 256, g => drawFace(g, m, EYE[(k * 2 + t) % 6], brow)));
  const face = mesh(SH.face, new T.MeshBasicMaterial({ map: moods[0], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 0, 0, 0, head);
  part(hairGeo([0, 2, 4, 1, 3, 5][(k + t * 2) % 6], hc), PAINT, 0, 0, 0, head);
  if (id === 4 || id === 6) { const hb = mesh(new T.TorusGeometry(HR * 1.03, .013, 6, 30), toon(trim), 0, .075, -.006, head); hb.rotation.x = Math.PI / 2 - .22; hb.scale.z = 1.6; }
  const seg = (x, y, la, geoA, geoB) => { const u = new T.Group(); u.position.set(x, y, 0); up.add(u); part(geoA, PAINT, 0, 0, 0, u); const f = new T.Group(); f.position.y = -la; u.add(f); part(geoB, PAINT, 0, 0, 0, f); return [u, f]; };
  const arms = [-1, 1].map(s => seg(s * .2, .52, .27, fuse([[SH.up, sk], [SH.sleeve, jer], [SH.cuff, trim]]), fuse([[SH.fore, sk], [SH.palm, sk, [0, -.31, 0], [0, 0, 0], [.55, 1, .85]], ...[-1.5, -.5, .5, 1.5].map(i => [SH.finger, sk, [0, -.375 + Math.abs(i) * .008, i * .021], [-i * .13, 0, 0]]), [SH.finger, sk, [-s * .012, -.315, .05], [-.85, 0, 0]]])));
  const legs = [-1, 1].map(s => seg(s * .083, 0, .43, fuse([[SH.thigh, sk], [SH.short, short], [SH.hem, jer]]), fuse([[SH.shin, sk], [SH.pad, pad], [SH.sock, 0xffffff], [shoeGeo, shoe, [0, -.442, .045]], [shoeGeo, 0xffffff, [0, -.468, .045], [0, 0, 0], [1.05, .42, 1.04]]])));
  return { root, body, up, head, arms, legs, face, moods, ph: Math.random() * 6, c: new Float32Array(13), tag: null, tagName: '' };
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
  const mood = s === 10 ? 2 : s === 11 ? 3 : p.y > .05 || (s >= 2 && s <= 8) ? 1 : 0; if (c.face.material.map !== c.moods[mood]) c.face.material.map = c.moods[mood];
  c.up.rotation.x = v[10]; c.head.rotation.x = -v[10] * .6 - v[11] * .7;
}
function tag(c, name, show) {
  if (!show) { if (c.tag) c.tag.visible = false; return; }
  if (c.tagName !== name) {
    c.tagName = name; if (c.tag) { c.root.remove(c.tag); c.tag.material.map.dispose(); }
    const tx = cv(256, 64, g => { g.font = '800 38px "M PLUS Rounded 1c",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 10; g.lineJoin = 'round'; g.strokeStyle = '#1d1a3a'; g.strokeText(name, 128, 34, 240); g.fillStyle = '#fff'; g.fillText(name, 128, 34, 240); });
    c.tag = new T.Sprite(new T.SpriteMaterial({ map: tx, depthTest: false, transparent: true })); c.tag.scale.set(1.5, .375, 1); c.tag.position.y = 2.25; c.root.add(c.tag);
  } c.tag.visible = true;
}
let chars = [];
function roster(n) { if (chars.length === n * 2) return; for (const c of chars) scene.remove(c.root); chars = []; for (let i = 0; i < n * 2; i++) chars.push(makeChar(i < n ? 0 : 1, i % n)); }

/* ball, trail, markers */
const ballTex = cv(512, 256, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); const c = ['#ffd23f', '#12a3a0', '#ff6a3d']; for (let i = 0; i < 9; i++) { g.fillStyle = c[i % 3]; g.beginPath(); g.moveTo(i * 57, 0); g.bezierCurveTo(i * 57 + 70, h * .33, i * 57 - 40, h * .66, i * 57 + 30, h); g.lineTo(i * 57 + 60, h); g.bezierCurveTo(i * 57 - 8, h * .66, i * 57 + 100, h * .33, i * 57 + 30, 0); g.fill(); } });
const ball = new T.Group(); scene.add(ball); const ballM = mesh(new T.SphereGeometry(.125, 24, 18), toon(0xffffff, { map: ballTex }), 0, 0, 0, ball); ballM.castShadow = true; mesh(new T.SphereGeometry(.14, 18, 14), INK, 0, 0, 0, ball);
const RIB = 17, ribG = new T.BufferGeometry(), ribP = new Float32Array(RIB * 6), ribC = new Float32Array(RIB * 8); ribG.setAttribute('position', new T.BufferAttribute(ribP, 3)); ribG.setAttribute('color', new T.BufferAttribute(ribC, 4)); { const I = []; for (let i = 0; i < RIB - 1; i++) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); ribG.setIndex(I); }
const ribbon = mesh(ribG, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: 2, fog: false })); ribbon.frustumCulled = false;
const starT = cv(256, 256, g => { g.translate(128, 128); for (const [r, c] of [[124, '#ffd84a'], [92, '#ffffff']]) { g.fillStyle = c; g.beginPath(); for (let i = 0; i < 24; i++) { const a = i / 24 * 6.2832, q = i % 2 ? r * .42 : r * (.7 + .3 * ((i * 7) % 5) / 4); g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.fill(); } });
const star = new T.Sprite(new T.SpriteMaterial({ map: starT, transparent: true, depthTest: false })); star.visible = false; scene.add(star); let starL = 0, starS = 1;
function impact(x, y, z, size) { star.position.set(x, y, z); star.material.rotation = Math.random() * 6; star.visible = true; starL = .2; starS = size; }
const hist = [];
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
const act = k => { if (k === 'b' && M && M.ph === 'meter' && M.mp === me) I.mt = Math.round(meterNow() * 1000) / 1000; if (k === 'm') { if (playing && !paused) setLock(!locked); return; } if (playing && !paused) { I[k] = (I[k] + 1) % 1000; flash(k); } };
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
const okIn = i => i && typeof i === 'object' ? { mt: i.mt == null ? undefined : clamp(num(i.mt), 0, 1.5), mx: clamp(num(i.mx), -1, 1), mz: clamp(num(i.mz), -1, 1), yaw: clamp(num(i.yaw), -7, 7), j: num(i.j), b: num(i.b), s: num(i.s), d: num(i.d), c: num(i.c) } : null;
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
  const last = snaps[snaps.length - 1]; if (last && last.s.t === s.t && last.s.pt === s.pt && last.s.ph === s.ph) return;      // the clock stands still during a cut scene, but pt runs if (last && s.t < last.s.t - 1) { snaps = []; pred = null; lastEv = 0; statsDone = false; if (paused) { paused = false; show(null); } }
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
    else if (k === 'spike') { impact(b.x, b.y, b.z, e[2] === me ? 1.9 : 1.3); if (playing && e[2] === me) rush(.4); thump(170, 45, .22, 1, .6); burst(b.x, b.y, b.z, 8, 0xffd23f, 6); if (p && V.P[me] && Math.hypot(p.x - V.P[me].x, p.z - V.P[me].z) < 4) shake = .16; if (playing && e[2] === me) txt2(Math.round(num(e[3])) + ' km/h'); }
    else if (k === 'jt') { if (playing && e[2] === me) toast(['Perfect timing!', 'Good timing', 'Jumped early', 'Jumped late'][num(e[3])] || ''); }
    else if (k === 'perfect') { thump(420, 900, .35, .25, 0); roar(.35); }
    else if (k === 'meter') { const g = num(e[3]); if (g === 0) { roar(.95); shake = .2; } if (playing) callout(['Unstoppable!', 'Big hit!', 'Mistimed'][g] || '', g === 0 ? 'Green' : g === 1 ? 'Yellow' : 'Red', g === 0 ? '#2fd26b' : g === 1 ? '#ffd23f' : '#ff6b7d'); }
    else if (k === 'serve') { thump(190, 60, .18, .8, .4); burst(b.x, b.y, b.z, 5, 0xffffff, 4); }
    else if (k === 'block') { impact(b.x, b.y, b.z, 1.4); thump(260, 80, .16, .9, .7); burst(b.x, b.y, b.z, 8, 0xffffff, 5); shake = .1; if (playing && e[3] === 1) callout('Block!', '', '#ffd23f'); }
    else if (k === 'net') thump(120, 60, .12, .25, .15); else if (k === 'floor') { thump(130, 50, .2, .7, .2); burst(b.x, .1, b.z, 7, 0xffe2cc, 3.5); }
    else if (k === 'whistle') { if (playing) whistle(); }
    else if (k === 'point') { roar(.45); if (playing) { const w = String(e[3]); callout(LOUD[w] || w, 'Point ' + TEAM[num(e[2]) ? 1 : 0], '#fff'); } }
    else if (k === 'setwon' || k === 'over') roar(.9); else if (k === 'info' && playing) callout(String(e[3]), '', '#ffd23f'); else if (k === 'call' && playing && p) callout(e[2] === me ? 'Mine!' : 'Set me!', '', '#ffd23f');
  }
}
let timT = 0; function toast(t) { const e = $('tim'); e.textContent = t; e.classList.add('on'); clearTimeout(timT); timT = setTimeout(() => e.classList.remove('on'), 900); }
// The power meter: everyone sees the cut scene; only the hitter's press counts
{ const z = $('meter').children, G = Sim.METER; z[0].style.bottom = G.yellow[0] * 100 + '%'; z[0].style.height = (G.yellow[1] - G.yellow[0]) * 100 + '%'; z[1].style.bottom = G.green[0] * 100 + '%'; z[1].style.height = (G.green[1] - G.green[0]) * 100 + '%'; }
// Speed lines and the eye close-up that open the cut scene
let rushT = 0; function rush(sec) { rushT = Math.max(rushT, sec); }
{ const c = $('speed'), g = c.getContext('2d'); g.fillStyle = '#fff'; for (let i = 0; i < 150; i++) { const a = i / 150 * 6.2832 + Math.random() * .03, r0 = 215 + Math.random() * 110, w = .003 + Math.random() * .011; g.globalAlpha = .45 + Math.random() * .55; g.beginPath(); g.moveTo(400 + Math.cos(a) * r0, 400 + Math.sin(a) * r0); g.lineTo(400 + Math.cos(a - w) * 600, 400 + Math.sin(a - w) * 600); g.lineTo(400 + Math.cos(a + w) * 600, 400 + Math.sin(a + w) * 600); g.fill(); } }
let cutFor = '';
function cutIn(i) {                                                            // the hitter's eyes, redrawn large
  const n = chars.length / 2, t = i < n ? 0 : 1, k = i % n; if (!chars[i]) return; const g = $('cut').getContext('2d'), w = 2400, h = 340, hr = new T.Color(HAIR[t * 6 + k]), css = c => '#' + c.getHexString();
  const f = document.createElement('canvas'); f.width = f.height = 1024; const q = f.getContext('2d'); q.scale(4, 4); drawFace(q, 1, EYE[(k * 2 + t) % 6], css(hr.clone().multiplyScalar(.55)));
  g.fillStyle = css(new T.Color(SKIN[(k * 2 + t * 3 + (k > 2 ? 1 : 0)) % 6])); g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(90,35,90,.22)'; g.fillRect(0, 0, w, 74);
  g.drawImage(f, 56, 262, 912, 366, 776, 0, 848, 340);
  [[0, 460, 250, 300], [330, 420, 560, 150], [620, 360, 850, 96], [1420, 360, 1500, 90], [1650, 420, 1740, 170], [1960, 470, 2230, 310]].forEach(([x, wd, tx, ty], u) => { g.fillStyle = css(hr.clone().multiplyScalar(u % 2 ? 1.25 : 1)); g.strokeStyle = '#1d1a3a'; g.lineWidth = 9; g.beginPath(); g.moveTo(x, -10); g.quadraticCurveTo(x + wd * .2, ty * .5, tx, ty); g.quadraticCurveTo(x + wd * .75, ty * .45, x + wd, -10); g.fill(); g.stroke(); });
}
function meterNow() { if (!M || M.ph !== 'meter') return 0; if (mode === 'client') { const L = snaps[snaps.length - 1]; return L ? Sim.meter(num(L.s.pt) + (performance.now() - L.at) / 1000) : 0; } return S ? Sim.meter(S.pt) : 0; }
function cineUI(m) {
  const fast = playing && (rushT > 0 || m.ph === 'meter' || m.sl); $('speed').classList.toggle('on', !!fast);
  if (playing && m.ph === 'meter' && m.mp >= 0) { if (cutFor !== m.mp + ':' + m.sc) { cutFor = m.mp + ':' + m.sc; cutIn(m.mp); const c = $('cut'); c.classList.remove('go'); void c.offsetWidth; c.classList.add('go'); } } else cutFor = '';
  const on = playing && m.ph === 'meter' && m.mp >= 0; $('cine').classList.toggle('on', on); $('hud').classList.toggle('film', on); if (!on) return;
  const v = meterNow(), mine = m.mp === me, who = String(m.N[m.mp] ? m.N[m.mp][0] : '').slice(0, 12), intro = num(m.pt) < Sim.METER.intro && v === 0;
  $('meter').lastElementChild.style.bottom = Math.min(v, 1.02) * 100 + '%';
  txt('cineT', mine ? 'Perfect timing!' : who + ': perfect timing!'); txt('meterL', intro ? 'Get ready' : mine ? keyOf('b') : 'Power');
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
    if (m.ph === 'meter') { if (m.mp === me) { h = `[${K.b}] when the bar is in the green. Tilt to aim`; now = true; } else h = String(m.N[m.mp] ? m.N[m.mp][0] : 'Someone').slice(0, 12) + ' is going for the kill'; }
    else if (m.ph === 'pre') h = m.sr === me ? 'You serve next' : m.st[t] === me && m.n > 2 ? 'Rotation: you are the setter' : 'Rotating into position';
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
  setT('kb', m.ph === 'meter' && m.mp === me ? 'Power' : srv && m.ph === 'serve' ? 'Toss' : srv && m.ph === 'toss' ? 'Serve' : air ? 'Spike' : 'Bump'); setT('kj', p && m.ph === 'rally' && m.sd >= 0 && m.sd !== (me < m.n ? 0 : 1) && Math.abs(p.z) < 3 ? 'Block' : 'Jump'); setT('mvT', air ? 'Tilt shot' : 'Move');
  moveKeys.forEach(e => e.classList.toggle('on', !!held(e.dataset.c)));
  const next = (h.match(/\[([^\]]+)\]/) || [])[1]; for (const q in K) keyBtn[q].classList.toggle('tip', K[q] === next);
  const key = h + now; if (key !== hintKey) { hintKey = key; const e = $('hint'); e.hidden = !h; e.className = now ? 'now' : ''; e.textContent = ''; h.split(/(\[[^\]]+\])/).forEach(s => { if (s[0] === '[') { const q = document.createElement('kbd'); q.textContent = s.slice(1, -1); e.append(q); } else e.append(s); }); }
}

/* ================= per-frame update ================= */
function simulate(dt) {
  if (mode === 'ai' && paused && !(S.phase === 'over')) return;
  acc = Math.min(acc + dt * (S.slowT > 0 ? .35 : 1), .25);                         // slow motion after a big hit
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
    if (s.ph === 'pre' || s.ph === 'meter') { pred.x += (me0[0] - pred.x) * .2; pred.z += (me0[2] - pred.z) * .2; pred.vx = me0[6]; pred.vz = me0[7]; pred.y = s.ph === 'meter' ? me0[1] : 0; pred.vy = 0; pred.yaw = me0[3]; pred.st = 0; }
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
  const hx = M && M.ph === 'meter' && V.P[M.mp];
  if (hx) {                                                                     // cut scene: swing around the hitter
    const dd = M.dr[M.mp < M.n ? 0 : 1], sd = Math.sign(hx.x) || 1, o = -.62 + num(M.pt) * .13, b = V.b;
    camP.set(hx.x + sd * Math.cos(o) * 2.9, hx.y + 1.25, hx.z + dd * Math.sin(o) * 2.9); cam.position.lerp(camP, 1 - Math.exp(-7 * dt));
    look3.lerp(new T.Vector3((hx.x + b.x) / 2, (hx.y + 1.7 + b.y) / 2, (hx.z + b.z) / 2), 1 - Math.exp(-9 * dt)); cam.lookAt(look3); return;
  }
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
  hist.unshift([b.x, b.y, b.z]); if (hist.length > 17) hist.pop(); const hot = sp > 11.5, show = sp > 5 && m.ph !== 'pre' && m.ph !== 'serve' && m.ph !== 'meter';
  ribbon.visible = show; if (show) { const cl = hot ? [1, .72, .12] : [1, 1, 1], u = new T.Vector3(), e = new T.Vector3(); for (let i = 0; i < RIB; i++) { const h = hist[Math.min(i, hist.length - 1)], n = hist[Math.min(i + 1, hist.length - 1)], q = 1 - i / (RIB - 1), wd = .13 * q; if (n !== h) u.set(h[0] - n[0], h[1] - n[1], h[2] - n[2]); e.set(cam.position.x - h[0], cam.position.y - h[1], cam.position.z - h[2]).cross(u); if (e.lengthSq() < 1e-8) e.set(0, 1, 0); e.normalize().multiplyScalar(wd); ribP.set([h[0] + e.x, h[1] + e.y, h[2] + e.z, h[0] - e.x, h[1] - e.y, h[2] - e.z], i * 6); const al = (hot ? .85 : .42) * q; ribC.set([cl[0], cl[1] + (1 - cl[1]) * q * .6, cl[2] + (1 - cl[2]) * q * .6, al, cl[0], cl[1], cl[2], al * .6], i * 8); } ribG.attributes.position.needsUpdate = ribG.attributes.color.needsUpdate = true; }
  if (starL > 0) { starL -= dt; star.scale.setScalar(starS * (1.25 - starL * 2.5)); star.material.opacity = clamp(starL * 9, 0, 1); if (starL <= 0) star.visible = false; }
  const g = m.ph === 'rally' && m.g; mark.visible = markOut.visible = !!g; if (g) { const t = g[2], mine = m.w === me && me >= 0, c = mine ? 0xffd23f : 0xffffff; mark.position.set(g[0], .025, g[1]); markOut.position.set(g[0], .025, g[1]); markOut.scale.setScalar(.45 + clamp(t, 0, 2) * 1.1); mark.material.color.set(c); markOut.material.color.set(c); }
  const p = V.P[me]; meRing.visible = arrow.visible = playing && !!p && m.ph !== 'meter'; if (p) { meRing.position.set(p.x, .022, p.z); arrow.position.set(p.x, p.y + 2.35 + Math.sin(time * 5) * .05, p.z); arrow.rotation.y = time * 2; }
  for (const f of puffs) if (f.l > 0) { f.l -= dt; f.position.x += f.v[0] * dt; f.position.y += f.v[1] * dt; f.position.z += f.v[2] * dt; f.scale.setScalar(Math.max(.01, f.l * 2.4)); f.material.opacity = f.l * 2; if (f.l <= 0) f.visible = false; }
  const hype = m.ph === 'dead' || m.ph === 'over' || m.ph === 'setbreak'; for (const c of crowds) { const w = hype && (m.wb === 0 ? c.s < 0 : c.s > 0); c.g.position.y = w ? Math.abs(Math.sin(time * 8 + c.ph)) * .3 : Math.sin(time * 1.6 + c.ph) * .03; }
}
let prev = performance.now(), slow = 0, frames = 0;
function update(now, render) {
  const dt = clamp((now - prev) / 1000, 0, .25); prev = now; time += dt; rushT -= dt;
  if (mode === 'client') viewClient(dt, now); else { simulate(dt); viewHost(); }
  netSend(now); if (!M || !V.P.length) return; events(M);
  cineUI(M); if (playing) { hud(M); if (M.ph === 'over' && !statsDone && M.pt > 2) finish(M); }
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
window.__spike = { R3, scene, cam, chars: () => chars, get S() { return S; }, get M() { return M; }, V, I, get me() { return me; }, get mode() { return mode; } };
requestAnimationFrame(loop);
})();
