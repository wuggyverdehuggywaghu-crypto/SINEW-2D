'use strict';
{
// =====================================================================
//  Gecko: Street Shootout — a third-person wave shooter (three.js r128)
// =====================================================================

// ---------- helpers ----------
const $ = id => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[(Math.random() * a.length) | 0];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const angDamp = (a, b, k, dt) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * (1 - Math.exp(-k * dt)); };
const store = {
  get(k, d) { try { const v = localStorage.getItem('gecko.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('gecko.' + k, JSON.stringify(v)); } catch (e) {} }
};
const settings = Object.assign({ sens: 1, sfx: 0.8, music: 0.45 }, store.get('settings', {}));
let best = +store.get('best', 0) || 0;
const isTouch = matchMedia('(pointer: coarse)').matches;
if (isTouch) document.body.classList.add('touch');

// ---------- renderer / scene ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let pixelRatio = Math.min(devicePixelRatio || 1, 2);
renderer.setPixelRatio(pixelRatio);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
const maxAniso = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
const FOG = 0x2b1b38;
scene.background = new THREE.Color(FOG);
scene.fog = new THREE.FogExp2(FOG, 0.0095);
const camera = new THREE.PerspectiveCamera(65, 1, 0.08, 900);
scene.add(camera);

const hemi = new THREE.HemisphereLight(0x9a90d8, 0x3a2838, 0.7);
scene.add(hemi);
const moon = new THREE.DirectionalLight(0xb8c4ff, 0.65);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
Object.assign(moon.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 220 });
moon.shadow.bias = -0.0006;
moon.shadow.normalBias = 0.03;
scene.add(moon, moon.target);
const fill = new THREE.PointLight(0xffe6c8, 0.8, 11, 2);
scene.add(fill);
const muzzleLight = new THREE.PointLight(0xffb050, 0, 12, 2);
scene.add(muzzleLight);
const lampLights = [];
for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffb866, 1.8, 24, 2); scene.add(l); lampLights.push(l); }

// ---------- textures ----------
function tex(w, h, draw, srgb = true) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.encoding = THREE.sRGBEncoding;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  return t;
}
function shade(hex, k) { const n = parseInt(hex.slice(1), 16); return `rgb(${((n >> 16) * k) | 0},${(((n >> 8) & 255) * k) | 0},${((n & 255) * k) | 0})`; }
function speckle(g, w, h, n, a) { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * a})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } }

const glowTex = tex(64, 64, (g) => {
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
});
const flashTex = tex(128, 128, (g) => {
  g.translate(64, 64);
  for (let i = 0; i < 7; i++) {
    g.rotate(Math.PI * 2 / 7 + rand(-0.2, 0.2));
    const L = rand(40, 62);
    const r = g.createLinearGradient(0, 0, L, 0); r.addColorStop(0, 'rgba(255,240,200,1)'); r.addColorStop(1, 'rgba(255,150,40,0)');
    g.fillStyle = r; g.beginPath(); g.moveTo(0, -7); g.lineTo(L, 0); g.lineTo(0, 7); g.fill();
  }
  const c = g.createRadialGradient(0, 0, 0, 0, 0, 30); c.addColorStop(0, 'rgba(255,255,230,1)'); c.addColorStop(1, 'rgba(255,180,60,0)');
  g.fillStyle = c; g.fillRect(-64, -64, 128, 128);
});
const smokeTex = tex(64, 64, (g) => {
  for (let i = 0; i < 8; i++) {
    const x = rand(20, 44), y = rand(20, 44), r = rand(10, 20);
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  }
});
const decalTex = tex(32, 32, (g) => {
  const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(10,8,8,1)'); r.addColorStop(0.35, 'rgba(20,16,14,.85)'); r.addColorStop(1, 'rgba(30,25,20,0)');
  g.fillStyle = r; g.fillRect(0, 0, 32, 32);
});
const asphaltTex = tex(512, 512, (g, w, h) => {
  g.fillStyle = '#3a3840'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 26000; i++) { const v = (40 + Math.random() * 40) | 0; g.fillStyle = `rgba(${v},${v},${v + 6},.7)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  g.strokeStyle = 'rgba(15,12,18,.6)'; g.lineWidth = 1.5;
  for (let i = 0; i < 14; i++) { g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += rand(-30, 30); y += rand(-30, 30); g.lineTo(x, y); } g.stroke(); }
  for (let i = 0; i < 10; i++) { g.fillStyle = 'rgba(0,0,0,.12)'; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rand(20, 60), rand(10, 30), rand(0, 3), 0, 7); g.fill(); }
});
asphaltTex.repeat.set(45, 45);
const walkTex = tex(128, 128, (g, w, h) => {
  g.fillStyle = '#8e8780'; g.fillRect(0, 0, w, h); speckle(g, w, h, 2500, 0.12);
  g.fillStyle = 'rgba(40,35,30,.5)'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h); g.fillRect(0, h / 2, w, 1); g.fillRect(w / 2, 0, 1, h);
});
walkTex.repeat.set(13, 13);
const skinTex = tex(256, 256, (g, w, h) => {
  g.fillStyle = '#8c8f87'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 3200; i++) { const v = (118 + Math.random() * 34) | 0; g.fillStyle = `rgb(${v},${v + 3},${v - 5})`; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 1 + Math.random() * 1.8, 0, 7); g.fill(); }
});
skinTex.repeat.set(3, 3);
const skinBump = tex(256, 256, (g, w, h) => {
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 3200; i++) { const x = Math.random() * w, y = Math.random() * h, r = 1.4 + Math.random() * 2.4; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, '#fff'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
}, false);
skinBump.repeat.set(3, 3);

// building facades: matching colour map + emissive map (lit windows)
const TILE_W = 12, TILE_H = 12.8;
function makeFacade(style) {
  const W = 256, H = 256, cw = 64, ch = 64;
  const cells = [], curt = [];
  for (let i = 0; i < 16; i++) { cells.push(Math.random() < 0.38 ? pick(['#ffcf7a', '#ffe2a6', '#a9d4ff', '#ff9e6b', '#ffd2ec', '#ffcf7a']) : null); curt.push(Math.random()); }
  const drawWin = (g, emi) => {
    for (let i = 0; i < 16; i++) {
      const x = (i % 4) * cw, y = ((i / 4) | 0) * ch, lit = cells[i];
      const wx = x + 14, wy = y + 12, ww = cw - 28, wh = ch - 26;
      if (!emi) {
        g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
        g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(wx - 5, wy + wh + 2, ww + 10, 4);
      }
      if (lit) {
        const gr = g.createLinearGradient(0, wy, 0, wy + wh); gr.addColorStop(0, lit); gr.addColorStop(1, shade(lit, 0.6));
        g.fillStyle = gr; g.fillRect(wx, wy, ww, wh);
        if (curt[i] < 0.55) { g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(wx, wy, ww * (0.2 + curt[i] * 0.6), wh); }
      } else {
        g.fillStyle = emi ? '#000' : '#18202c'; g.fillRect(wx, wy, ww, wh);
        if (!emi) { g.fillStyle = 'rgba(160,180,220,.14)'; g.beginPath(); g.moveTo(wx, wy + wh); g.lineTo(wx + ww * 0.5, wy); g.lineTo(wx + ww * 0.75, wy); g.lineTo(wx + ww * 0.25, wy + wh); g.fill(); }
      }
      g.fillStyle = emi ? '#000' : '#2a2622';
      g.fillRect(wx + ww / 2 - 1.5, wy, 3, wh); g.fillRect(wx, wy + wh * 0.45, ww, 2.5);
    }
  };
  const map = tex(W, H, (g) => {
    g.fillStyle = '#d2cbc0'; g.fillRect(0, 0, W, H); speckle(g, W, H, 5000, 0.09);
    if (style % 2) { g.fillStyle = 'rgba(60,40,30,.18)'; for (let y = 0; y < H; y += 6) { g.fillRect(0, y, W, 1); for (let x = (y / 6) % 2 ? 0 : 7; x < W; x += 14) g.fillRect(x, y, 1, 6); } }
    g.fillStyle = 'rgba(0,0,0,.14)'; for (let r = 0; r < 4; r++) g.fillRect(0, r * ch + ch - 5, W, 3);
    drawWin(g, false);
  });
  const emi = tex(W, H, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); drawWin(g, true); });
  return { map, emi };
}
const facades = [0, 1, 2, 3, 4].map(makeFacade);
const BCOLORS = [0xb0715a, 0xc99a6b, 0x7d8a96, 0xa77474, 0x7b8770, 0xd6b48c, 0x8a7aa0, 0x6a7380, 0xb5a48e, 0x9c5f52];
const facadeMats = {};
function facadeMat(fi, ci) {
  const k = fi + '_' + ci;
  return facadeMats[k] || (facadeMats[k] = new THREE.MeshStandardMaterial({ color: BCOLORS[ci], map: facades[fi].map, emissive: 0xffffff, emissiveMap: facades[fi].emi, emissiveIntensity: 1.15, roughness: 0.85 }));
}
const shopTexs = ['#ffcf8a', '#9fe0ff', '#ffb0d0', '#d8ff9a'].map(warm => tex(256, 128, (g, w, h) => {
  g.fillStyle = '#16120f'; g.fillRect(0, 0, w, h);
  for (const x0 of [10, 154]) {
    const gr = g.createLinearGradient(0, 24, 0, h); gr.addColorStop(0, warm); gr.addColorStop(1, shade(warm, 0.35));
    g.fillStyle = gr; g.fillRect(x0, 24, 92, 96);
    g.fillStyle = 'rgba(0,0,0,.45)';
    for (let s = 0; s < 3; s++) { g.fillRect(x0 + 4, 52 + s * 24, 84, 4); for (let k = 0; k < 6; k++) if (Math.random() < 0.7) g.fillRect(x0 + 6 + k * 14, 40 + s * 24, rand(6, 11), rand(6, 12)); }
    g.strokeStyle = '#2b2622'; g.lineWidth = 4; g.strokeRect(x0, 24, 92, 96);
  }
  g.fillStyle = shade(warm, 0.5); g.fillRect(112, 30, 32, 98);
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(115, 33, 26, 92);
  g.fillStyle = warm; g.fillRect(136, 78, 3, 9);
  g.fillStyle = '#000'; g.fillRect(0, 0, w, 20);
}));
const neonCache = {};
function neonTex(word, col) {
  const k = word + col;
  return neonCache[k] || (neonCache[k] = tex(512, 128, (g, w, h) => {
    g.font = `${word.length > 7 ? 64 : 80}px Bungee, Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = col; g.shadowBlur = 30; g.fillStyle = col; g.fillText(word, w / 2, h / 2 + 4); g.fillText(word, w / 2, h / 2 + 4);
    g.shadowBlur = 6; g.fillStyle = 'rgba(255,255,255,.75)'; g.fillText(word, w / 2, h / 2 + 4);
  }));
}

// ---------- geometry merging (keeps the static city to a few draw calls) ----------
const dummy = new THREE.Object3D();
function M4(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz); dummy.scale.set(sx, sy, sz); dummy.updateMatrix();
  return dummy.matrix.clone();
}
const lin = hex => new THREE.Color(hex).convertSRGBToLinear();
function merge(parts, withUV) {
  let n = 0;
  const gs = parts.map(p => { const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone(); g.applyMatrix4(p.m); n += g.attributes.position.count; return g; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), uv = withUV ? new Float32Array(n * 2) : null;
  let o = 0;
  gs.forEach((g, i) => {
    const c = parts[i].c, cnt = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    if (uv) uv.set(g.attributes.uv.array, o * 2);
    for (let k = 0; k < cnt; k++) { col[(o + k) * 3] = c.r; col[(o + k) * 3 + 1] = c.g; col[(o + k) * 3 + 2] = c.b; }
    o += cnt; g.dispose();
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.computeBoundingSphere();
  return geo;
}
const G_BOX = new THREE.BoxGeometry(1, 1, 1);
const G_CYL = new THREE.CylinderGeometry(1, 1, 1, 14);
const G_CONE = new THREE.ConeGeometry(1, 1, 14);
const G_SPH = new THREE.SphereGeometry(1, 14, 10);
const G_PLANE = new THREE.PlaneGeometry(1, 1);
const G_CIRC = new THREE.CircleGeometry(1, 20);
const INVIS = new THREE.MeshBasicMaterial({ visible: false });
const PARTS = { stat: [], glow: [], lines: [], pools: [], blink: [], puddle: [], shop: [[], [], [], []] };
const part = (arr, geo, m, c) => arr.push({ geo, m, c: lin(c) });

// ---------- city ----------
const BLOCK = 40, HALF = 13, N = 2, LIMIT = N * BLOCK + HALF + 13;
const ROADS = []; for (let k = -N - 1; k <= N; k++) ROADS.push(k * BLOCK + BLOCK / 2);
const snapRoad = v => { let b = ROADS[0]; for (const r of ROADS) if (Math.abs(r - v) < Math.abs(b - v)) b = r; return b; };
const boxes = [];   // {x0,x1,z0,z1,h} for movement, bullets, line of sight, camera
const solids = [];  // meshes the player's raycast can hit
const lamps = [];
const addBox = (x0, x1, z0, z1, h) => boxes.push({ x0, x1, z0, z1, h });
function hitMesh(x, y, z, sx, sy, sz, ry = 0) {
  const m = new THREE.Mesh(G_BOX, INVIS); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.y = ry;
  scene.add(m); solids.push(m); return m;
}
function boxUV(w, h, d) {
  const geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, uv.getX(i) * dims[f][0] / TILE_W, uv.getY(i) * dims[f][1] / TILE_H); }
  return geo;
}
const NEON_WORDS = ['NOODLES', 'BAR', '24 HR', 'HOTEL', 'PAWN', 'PIZZA', 'LOUNGE', 'DINER', 'ARCADE', 'TATTOO', 'LAUNDRY', 'LIQUOR', 'DISCO', 'RAMEN', 'MOTEL', 'KARAOKE', 'DONUTS', 'GYM'];
const NEON_COLS = ['#ff4fa3', '#4fe3ff', '#c4f05a', '#ffb347', '#b18cff', '#ff5a4e'];
const AWNING = [0xa8322d, 0x2d6aa8, 0x2f7a4b, 0xb8862d, 0x6d3a8f];
const roofMat = new THREE.MeshStandardMaterial({ color: 0x2c2a30, roughness: 0.95 });
const signs = [];

function addStorefront(x, z, ry, width) {
  const v = (Math.random() * 4) | 0, w = Math.min(width, 8.5);
  part(PARTS.shop[v], G_PLANE, M4(x, 0.25 + w / 4, z, 0, ry, 0, w, w / 2, 1), 0xffffff);
  const nx = Math.sin(ry), nz = Math.cos(ry);
  part(PARTS.stat, G_BOX, M4(x + nx * 0.65, 0.25 + w / 2 + 0.35, z + nz * 0.65, 0, ry, 0).multiply(M4(0, 0, 0, 0.25, 0, 0, w + 0.4, 0.1, 1.4)), pick(AWNING));
}
function addNeon(x, y, z, ry) {
  const word = pick(NEON_WORDS), col = pick(NEON_COLS);
  const m = new THREE.Mesh(G_PLANE, new THREE.MeshBasicMaterial({ map: neonTex(word, col), transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
  m.position.set(x, y, z); m.rotation.y = ry; m.scale.set(4.6, 1.15, 1); scene.add(m);
  const halo = new THREE.Mesh(G_PLANE, new THREE.MeshBasicMaterial({ map: glowTex, color: new THREE.Color(col), transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  halo.position.set(x - Math.sin(ry) * 0.03, y, z - Math.cos(ry) * 0.03); halo.rotation.y = ry; halo.scale.set(9, 4.5, 1); scene.add(halo);
  signs.push({ m, halo, flick: Math.random() < 0.25, t: Math.random() * 10 });
}
function addBuilding(bx, bz, w, d, h, sx, sz, decor) {
  const fi = (Math.random() * facades.length) | 0, ci = (Math.random() * BCOLORS.length) | 0;
  const fm = facadeMat(fi, ci);
  const b = new THREE.Mesh(boxUV(w, h, d), [fm, fm, roofMat, roofMat, fm, fm]);
  b.position.set(bx, 0.25 + h / 2, bz); b.castShadow = b.receiveShadow = true;
  scene.add(b); solids.push(b);
  addBox(bx - w / 2, bx + w / 2, bz - d / 2, bz + d / 2, h + 0.25);
  let top = 0.25 + h;
  part(PARTS.stat, G_BOX, M4(bx, top + 0.2, bz, 0, 0, 0, w + 0.35, 0.4, d + 0.35), 0x3a363c);
  if (h > 18 && Math.random() < 0.45) {
    const tw = w * rand(0.5, 0.75), td = d * rand(0.5, 0.75), th = rand(4, 10);
    const t = new THREE.Mesh(boxUV(tw, th, td), [fm, fm, roofMat, roofMat, fm, fm]);
    t.position.set(bx, top + 0.4 + th / 2, bz); t.castShadow = true; scene.add(t); solids.push(t);
    top += 0.4 + th;
    part(PARTS.stat, G_BOX, M4(bx, top + 0.15, bz, 0, 0, 0, tw + 0.3, 0.3, td + 0.3), 0x3a363c);
  }
  // rooftop clutter for the skyline
  for (let k = 0, n = (Math.random() * 3) | 0; k < n; k++) part(PARTS.stat, G_BOX, M4(bx + rand(-w / 4, w / 4), top + 0.8, bz + rand(-d / 4, d / 4), 0, rand(0, 3), 0, rand(1, 2), rand(0.8, 1.4), rand(1, 2)), 0x7d8288);
  if (Math.random() < 0.25) {
    const tx = bx + rand(-w / 5, w / 5), tz = bz + rand(-d / 5, d / 5);
    for (const [lx, lz] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) part(PARTS.stat, G_CYL, M4(tx + lx, top + 1.2, tz + lz, 0, 0, 0, 0.08, 2.4, 0.08), 0x3b2d22);
    part(PARTS.stat, G_CYL, M4(tx, top + 3.4, tz, 0, 0, 0, 1.25, 2.2, 1.25), 0x6b4a32);
    part(PARTS.stat, G_CONE, M4(tx, top + 5, tz, 0, 0, 0, 1.4, 1, 1.4), 0x4e3424);
  } else if (Math.random() < 0.3) {
    const tx = bx + rand(-w / 4, w / 4), tz = bz + rand(-d / 4, d / 4), ah = rand(4, 8);
    part(PARTS.stat, G_CYL, M4(tx, top + ah / 2, tz, 0, 0, 0, 0.06, ah, 0.06), 0x55585e);
    part(PARTS.blink, G_SPH, M4(tx, top + ah, tz, 0, 0, 0, 0.22, 0.22, 0.22), 0xff2020);
  }
  if (decor) return;
  // street-level shops and neon on the faces that look onto roads
  const fx = bx + sx * (w / 2 + 0.03), fz = bz + sz * (d / 2 + 0.03);
  const ryX = sx > 0 ? Math.PI / 2 : -Math.PI / 2, ryZ = sz > 0 ? 0 : Math.PI;
  if (Math.random() < 0.7) addStorefront(fx, bz, ryX, d - 1.5);
  if (Math.random() < 0.7) addStorefront(bx, fz, ryZ, w - 1.5);
  if (Math.random() < 0.55) {
    if (Math.random() < 0.5) addNeon(fx + sx * 0.05, rand(5.4, 7.5), bz + rand(-1.5, 1.5), ryX);
    else addNeon(bx + rand(-1.5, 1.5), rand(5.4, 7.5), fz + sz * 0.05, ryZ);
  }
}
function addLamp(x, z, dx, dz) {
  const ry = Math.atan2(dx, dz);
  part(PARTS.stat, G_CYL, M4(x, 3.4, z, 0, 0, 0, 0.11, 6.8, 0.11), 0x1d1f24);
  part(PARTS.stat, G_CYL, M4(x, 0.5, z, 0, 0, 0, 0.18, 0.6, 0.18), 0x1d1f24);
  part(PARTS.stat, G_BOX, M4(x + dx, 6.65, z + dz, 0, ry, 0, 0.09, 0.09, 2.2), 0x1d1f24);
  const bx = x + dx * 2, bz = z + dz * 2;
  part(PARTS.stat, G_BOX, M4(bx, 6.55, bz, 0, ry, 0, 0.5, 0.2, 0.8), 0x2a2c31);
  part(PARTS.glow, G_BOX, M4(bx, 6.43, bz, 0, ry, 0, 0.4, 0.05, 0.66), 0xffe0a8);
  part(PARTS.pools, G_PLANE, M4(bx, 0.035, bz, -Math.PI / 2, 0, 0, 13, 13, 1), 0xffb866);
  part(PARTS.pools, G_PLANE, M4(x + dx * 0.6, 0.265, z + dz * 0.6, -Math.PI / 2, 0, 0, 7, 7, 1), 0xffb866);
  lamps.push({ x: bx, y: 6.2, z: bz });
  addBox(x - 0.16, x + 0.16, z - 0.16, z + 0.16, 7);
}
function addCar(x, z, ry, color) {
  const b = M4(x, 0, z, 0, ry, 0);
  const C = (geo, px, py, pz, sx, sy, sz, c, arr = PARTS.stat, rx = 0, rz = 0) => part(arr, geo, b.clone().multiply(M4(px, py, pz, rx, 0, rz, sx, sy, sz)), c);
  C(G_BOX, 0, 0.62, 0, 1.95, 0.6, 4.3, color);
  C(G_BOX, 0, 0.96, 1.35, 1.9, 0.16, 1.5, color);
  C(G_BOX, 0, 1.2, -0.3, 1.74, 0.6, 2.2, 0x10161e);
  C(G_BOX, 0, 1.52, -0.3, 1.7, 0.07, 2.0, color);
  C(G_BOX, 0, 0.45, 2.17, 1.96, 0.26, 0.14, 0x2a2a2c);
  C(G_BOX, 0, 0.45, -2.17, 1.96, 0.26, 0.14, 0x2a2a2c);
  for (const [wx, wz] of [[-1, 1.35], [1, 1.35], [-1, -1.35], [1, -1.35]]) {
    C(G_CYL, wx * 0.9, 0.36, wz, 0.37, 0.26, 0.37, 0x111113, PARTS.stat, 0, Math.PI / 2);
    C(G_CYL, wx * 1.0, 0.36, wz, 0.2, 0.05, 0.2, 0x9a9ca0, PARTS.stat, 0, Math.PI / 2);
  }
  C(G_BOX, -0.65, 0.68, 2.16, 0.38, 0.16, 0.06, 0xfff1c4, PARTS.glow);
  C(G_BOX, 0.65, 0.68, 2.16, 0.38, 0.16, 0.06, 0xfff1c4, PARTS.glow);
  C(G_BOX, -0.7, 0.72, -2.16, 0.34, 0.14, 0.06, 0xff2a2a, PARTS.glow);
  C(G_BOX, 0.7, 0.72, -2.16, 0.34, 0.14, 0.06, 0xff2a2a, PARTS.glow);
  hitMesh(x, 0.78, z, 1.95, 1.56, 4.3, ry);
  const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
  const hx = c * 1.0 + s * 2.2, hz = s * 1.0 + c * 2.2;
  addBox(x - hx, x + hx, z - hz, z + hz, 1.55);
}
function addProp(x, z, ry, kind) {
  if (kind === 'can') {
    part(PARTS.stat, G_CYL, M4(x, 0.7, z, 0, 0, 0, 0.3, 0.9, 0.3), 0x3d4a3f);
    part(PARTS.stat, G_CYL, M4(x, 1.17, z, 0, 0, 0, 0.33, 0.06, 0.33), 0x2a332b);
    addBox(x - 0.3, x + 0.3, z - 0.3, z + 0.3, 1.2);
  } else if (kind === 'hydrant') {
    part(PARTS.stat, G_CYL, M4(x, 0.6, z, 0, 0, 0, 0.16, 0.7, 0.16), 0xc0332b);
    part(PARTS.stat, G_SPH, M4(x, 0.96, z, 0, 0, 0, 0.17, 0.12, 0.17), 0xc0332b);
    part(PARTS.stat, G_CYL, M4(x, 0.7, z, 0, 0, Math.PI / 2, 0.07, 0.45, 0.07), 0xc0332b);
    addBox(x - 0.2, x + 0.2, z - 0.2, z + 0.2, 1);
  } else if (kind === 'dumpster') {
    const col = pick([0x2f5d3a, 0x2c4f7a, 0x5a3a2a]);
    part(PARTS.stat, G_BOX, M4(x, 0.25 + 0.62, z, 0, ry, 0, 2.0, 1.24, 1.1), col);
    part(PARTS.stat, G_BOX, M4(x, 0.25 + 1.3, z - 0.05, 0.12, ry, 0, 2.05, 0.08, 1.15), 0x222);
    hitMesh(x, 0.25 + 0.65, z, 2.0, 1.3, 1.1, ry);
    const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
    addBox(x - (c * 1 + s * 0.55), x + (c * 1 + s * 0.55), z - (s * 1 + c * 0.55), z + (s * 1 + c * 0.55), 1.55);
  } else if (kind === 'bench') {
    part(PARTS.stat, G_BOX, M4(x, 0.7, z, 0, ry, 0, 1.8, 0.08, 0.5), 0x6b4a32);
    part(PARTS.stat, G_BOX, M4(x - Math.sin(ry) * 0.25, 1.0, z - Math.cos(ry) * 0.25, 0, ry, 0, 1.8, 0.5, 0.06), 0x6b4a32);
    part(PARTS.stat, G_BOX, M4(x, 0.47, z, 0, ry, 0, 1.6, 0.42, 0.4), 0x222);
  } else {
    part(PARTS.stat, G_BOX, M4(x, 0.25 + 0.55, z, 0, ry, 0, 0.55, 1.1, 0.45), pick([0x2c62b8, 0xd2a12c, 0xc0332b]));
    addBox(x - 0.3, x + 0.3, z - 0.3, z + 0.3, 1.35);
  }
}

function buildCity() {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(440, 440), new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.92, color: 0xbab6c4 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground); solids.push(ground);
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x77736d, roughness: 0.9 });
  const walkMat = new THREE.MeshStandardMaterial({ map: walkTex, roughness: 0.9 });
  const walkGeo = new THREE.BoxGeometry(HALF * 2, 0.25, HALF * 2);
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    const cx = i * BLOCK, cz = j * BLOCK, decor = Math.abs(i) === 3 || Math.abs(j) === 3;
    const walk = new THREE.Mesh(walkGeo, [curbMat, curbMat, walkMat, curbMat, curbMat, curbMat]);
    walk.position.set(cx, 0.125, cz); walk.receiveShadow = true; scene.add(walk); solids.push(walk);
    for (let q = 0; q < 4; q++) {
      const sx = q & 1 ? 1 : -1, sz = q & 2 ? 1 : -1;
      const ox = HALF - 2.2 - rand(0, 0.7), oz = HALF - 2.2 - rand(0, 0.7);
      const w = ox - 0.15, d = oz - 0.15;
      const h = decor ? rand(14, 42) : rand(9, 34);
      addBuilding(cx + sx * (0.15 + w / 2), cz + sz * (0.15 + d / 2), w, d, h, sx, sz, decor);
    }
    addBox(cx - 10, cx + 10, cz - 10, cz + 10, 9);
    if (decor) continue;
    for (const s of [-1, 1]) addLamp(cx + s * (HALF - 0.6), cz + s * (HALF - 0.6), s * 0.707, s * 0.707);
    for (let side = 0; side < 4; side++) {
      const along = rand(-7.5, 7.5), off = HALF - 0.7;
      const kind = pick(['can', 'can', 'hydrant', 'dumpster', 'dumpster', 'bench', 'news']);
      const ry = side < 2 ? 0 : Math.PI / 2;
      const x = side === 0 ? cx + along : side === 1 ? cx + along : side === 2 ? cx + off : cx - off;
      const z = side === 0 ? cz + off : side === 1 ? cz - off : cz + along;
      addProp(x, z, side === 1 ? Math.PI : side === 3 ? -Math.PI / 2 : ry, kind);
    }
  }
  // road paint
  const nearCross = t => ROADS.some(r => Math.abs(t - r) < 8.5);
  for (const c of ROADS) {
    for (let s = -LIMIT; s <= LIMIT; s += 5) {
      if (nearCross(s)) continue;
      part(PARTS.lines, G_PLANE, M4(c, 0.02, s, -Math.PI / 2, 0, 0, 0.22, 2.4, 1), 0xe8c74a);
      part(PARTS.lines, G_PLANE, M4(s, 0.02, c, -Math.PI / 2, 0, Math.PI / 2, 0.22, 2.4, 1), 0xe8c74a);
    }
    for (let k = 0; k < ROADS.length - 1; k++) {
      const a = ROADS[k] + 7.2, b = ROADS[k + 1] - 7.2, mid = (a + b) / 2, len = b - a;
      for (const e of [-6.3, 6.3]) {
        part(PARTS.lines, G_PLANE, M4(c + e, 0.02, mid, -Math.PI / 2, 0, 0, 0.14, len, 1), 0xdddddd);
        part(PARTS.lines, G_PLANE, M4(mid, 0.02, c + e, -Math.PI / 2, 0, Math.PI / 2, 0.14, len, 1), 0xdddddd);
      }
    }
  }
  for (const rx of ROADS) for (const rz of ROADS) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const cx = rx + dx * 8.2, cz = rz + dz * 8.2;
    for (let k = -3; k <= 3; k++) {
      if (dx) part(PARTS.lines, G_PLANE, M4(cx, 0.021, cz + k * 1.7, -Math.PI / 2, 0, Math.PI / 2, 0.75, 2.6, 1), 0xe6e2da);
      else part(PARTS.lines, G_PLANE, M4(cx + k * 1.7, 0.021, cz, -Math.PI / 2, 0, 0, 0.75, 2.6, 1), 0xe6e2da);
    }
  }
  // puddles that catch the lamp light
  for (let k = 0; k < 40; k++) {
    const c = pick(ROADS), t = rand(-LIMIT, LIMIT), o = rand(-5, 5);
    const [x, z] = Math.random() < 0.5 ? [c + o, t] : [t, c + o];
    part(PARTS.puddle, G_CIRC, M4(x, 0.025, z, -Math.PI / 2, 0, rand(0, 3), rand(0.8, 2.6), rand(0.5, 1.4), 1), 0x2a2733);
  }
  // parked and abandoned cars
  const CARC = [0xc0392b, 0x2e6fd1, 0xe0b23a, 0xe8e8e8, 0x2f8f6a, 0x222428, 0x7b4fa0, 0xd9772b, 0x8a9aa8];
  for (const c of ROADS) for (const axis of [0, 1]) {
    for (let t = -LIMIT + 6; t < LIMIT - 6; t += rand(8, 14)) {
      if (nearCross(t) || Math.random() > 0.34) continue;
      const side = Math.random() < 0.5 ? -4.9 : 4.9;
      if (axis) addCar(t, c + side, Math.PI / 2 * (Math.random() < 0.5 ? 1 : -1), pick(CARC));
      else addCar(c + side, t, Math.random() < 0.5 ? 0 : Math.PI, pick(CARC));
    }
  }
  for (let k = 0; k < 10; k++) {
    const c = pick(ROADS), t = rand(-LIMIT + 12, LIMIT - 12);
    if (nearCross(t) || Math.abs(t) < 6) continue;
    if (Math.random() < 0.5) addCar(c + rand(-1.5, 1.5), t, rand(-0.8, 0.8), pick(CARC)); else addCar(t, c + rand(-1.5, 1.5), Math.PI / 2 + rand(-0.8, 0.8), pick(CARC));
  }

  // merged static meshes
  const statMesh = new THREE.Mesh(merge(PARTS.stat), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15 }));
  statMesh.castShadow = statMesh.receiveShadow = true; scene.add(statMesh);
  scene.add(new THREE.Mesh(merge(PARTS.glow), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })));
  const lineMesh = new THREE.Mesh(merge(PARTS.lines), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  lineMesh.receiveShadow = true; scene.add(lineMesh);
  scene.add(new THREE.Mesh(merge(PARTS.pools, true), new THREE.MeshBasicMaterial({ map: glowTex, vertexColors: true, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })));
  const pud = new THREE.Mesh(merge(PARTS.puddle), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.25, transparent: true, opacity: 0.75, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  pud.receiveShadow = true; scene.add(pud);
  blinkMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  if (PARTS.blink.length) scene.add(new THREE.Mesh(merge(PARTS.blink), blinkMat));
  PARTS.shop.forEach((arr, i) => { if (arr.length) scene.add(new THREE.Mesh(merge(arr, true), new THREE.MeshBasicMaterial({ map: shopTexs[i], color: 0xdddddd, toneMapped: false }))); });
  scene.updateMatrixWorld(true);
}
let blinkMat = null;

// sky dome, stars and moon
const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying vec3 vP; void main(){ float h = vP.y; vec3 top = vec3(0.02,0.02,0.07); vec3 mid = vec3(0.11,0.06,0.17); vec3 hor = vec3(0.33,0.13,0.2); vec3 c = mix(hor, mid, smoothstep(-0.05, 0.22, h)); c = mix(c, top, smoothstep(0.22, 0.8, h)); gl_FragColor = vec4(c, 1.0); }'
}));
sky.renderOrder = -1; scene.add(sky);
{
  const n = 900, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const th = Math.random() * Math.PI * 2, y = rand(0.12, 1), r = Math.sqrt(1 - y * y);
    pos[i * 3] = Math.cos(th) * r * 460; pos[i * 3 + 1] = y * 460; pos[i * 3 + 2] = Math.sin(th) * r * 460;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sky.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.8 })));
  const moonTex = tex(256, 256, (g2) => {
    const r = g2.createRadialGradient(128, 128, 30, 128, 128, 128); r.addColorStop(0, 'rgba(255,245,225,.55)'); r.addColorStop(0.4, 'rgba(255,230,200,.12)'); r.addColorStop(1, 'rgba(0,0,0,0)');
    g2.fillStyle = r; g2.fillRect(0, 0, 256, 256);
    g2.fillStyle = '#f4ecd8'; g2.beginPath(); g2.arc(128, 128, 34, 0, 7); g2.fill();
    g2.fillStyle = 'rgba(160,150,130,.35)'; for (let i = 0; i < 9; i++) { g2.beginPath(); g2.arc(128 + rand(-22, 22), 128 + rand(-22, 22), rand(3, 9), 0, 7); g2.fill(); }
  });
  const ms = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTex, fog: false, depthWrite: false, toneMapped: false }));
  ms.position.set(-170, 190, -330); ms.scale.set(150, 150, 1); sky.add(ms);
}

// ---------- collision helpers ----------
function collide(p, r) {
  p.x = clamp(p.x, -LIMIT + r, LIMIT - r); p.z = clamp(p.z, -LIMIT + r, LIMIT - r);
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (p.x > b.x0 - r && p.x < b.x1 + r && p.z > b.z0 - r && p.z < b.z1 + r) {
      const dl = p.x - (b.x0 - r), dr = b.x1 + r - p.x, dt = p.z - (b.z0 - r), db = b.z1 + r - p.z;
      const m = Math.min(dl, dr, dt, db);
      if (m === dl) p.x = b.x0 - r; else if (m === dr) p.x = b.x1 + r; else if (m === dt) p.z = b.z0 - r; else p.z = b.z1 + r;
    }
  }
}
// first hit of segment a->b against the boxes, as a fraction 0..1 (or 2 if clear)
function segHit(ax, ay, az, bx, by, bz, minH = 0) {
  let best = 2;
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const lx = Math.min(ax, bx), hx = Math.max(ax, bx), lz = Math.min(az, bz), hz = Math.max(az, bz);
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.h < minH || hx < b.x0 || lx > b.x1 || hz < b.z0 || lz > b.z1) continue;
    let t0 = 0, t1 = 1, ta, tb, s;
    if (Math.abs(dx) < 1e-9) { if (ax < b.x0 || ax > b.x1) continue; } else { ta = (b.x0 - ax) / dx; tb = (b.x1 - ax) / dx; if (ta > tb) { s = ta; ta = tb; tb = s; } if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) continue; }
    if (Math.abs(dz) < 1e-9) { if (az < b.z0 || az > b.z1) continue; } else { ta = (b.z0 - az) / dz; tb = (b.z1 - az) / dz; if (ta > tb) { s = ta; ta = tb; tb = s; } if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) continue; }
    if (Math.abs(dy) < 1e-9) { if (ay < 0 || ay > b.h) continue; } else { ta = (0 - ay) / dy; tb = (b.h - ay) / dy; if (ta > tb) { s = ta; ta = tb; tb = s; } if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) continue; }
    if (t0 < best) best = t0;
  }
  return best;
}
const groundY = (x, z) => { const cx = Math.round(x / BLOCK) * BLOCK, cz = Math.round(z / BLOCK) * BLOCK; return Math.abs(x - cx) < HALF && Math.abs(z - cz) < HALF ? 0.25 : 0; };

// ---------- the gecko ----------
const gunMats = {
  black: new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.35, metalness: 0.8 }),
  steel: new THREE.MeshStandardMaterial({ color: 0xb8bcc4, roughness: 0.25, metalness: 0.95 }),
  gold: new THREE.MeshStandardMaterial({ color: 0xe2b23c, roughness: 0.3, metalness: 1 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x6b3f22, roughness: 0.6 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.5, metalness: 0.5 })
};
function gunModel(kind) {
  const g = new THREE.Group(), B = (mat, x, y, z, sx, sy, sz, rx = 0) => { const m = new THREE.Mesh(G_BOX, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.x = rx; m.castShadow = true; g.add(m); return m; };
  const Cy = (mat, x, y, z, r, len) => { const m = new THREE.Mesh(G_CYL, mat); m.position.set(x, y, z); m.scale.set(r, len, r); m.rotation.x = Math.PI / 2; m.castShadow = true; g.add(m); return m; };
  const muzzle = new THREE.Object3D();
  if (kind === 'pistol' || kind === 'gold') {
    const m = kind === 'gold' ? gunMats.gold : gunMats.black;
    B(m, 0, 0.05, 0.1, 0.07, 0.085, 0.34); B(gunMats.dark, 0, 0, 0.06, 0.064, 0.05, 0.26); B(gunMats.dark, 0, -0.08, -0.03, 0.06, 0.17, 0.085, -0.25);
    B(gunMats.dark, 0, -0.035, 0.07, 0.015, 0.05, 0.08); muzzle.position.set(0, 0.05, 0.29);
  } else if (kind === 'viper') {
    B(gunMats.black, 0, 0.05, 0.12, 0.075, 0.095, 0.4); B(gunMats.dark, 0, 0, 0.08, 0.068, 0.055, 0.3); B(gunMats.dark, 0, -0.08, -0.02, 0.06, 0.17, 0.085, -0.2);
    B(gunMats.steel, 0, -0.19, 0.0, 0.05, 0.2, 0.06, -0.2); Cy(gunMats.dark, 0, 0.05, 0.36, 0.03, 0.1); muzzle.position.set(0, 0.05, 0.42);
  } else if (kind === 'cannon') {
    Cy(gunMats.steel, 0, 0.065, 0.24, 0.032, 0.44); B(gunMats.steel, 0, 0.1, 0.24, 0.02, 0.02, 0.42);
    Cy(gunMats.steel, 0, 0.04, 0.0, 0.07, 0.13); B(gunMats.steel, 0, 0.03, -0.03, 0.06, 0.08, 0.22);
    B(gunMats.wood, 0, -0.08, -0.1, 0.065, 0.19, 0.09, -0.35); muzzle.position.set(0, 0.065, 0.47);
  } else if (kind === 'shotgun') {
    Cy(gunMats.black, 0, 0.04, 0.3, 0.035, 0.75); Cy(gunMats.dark, 0, -0.01, 0.25, 0.03, 0.5); B(gunMats.wood, 0, -0.01, 0.22, 0.07, 0.07, 0.2);
    B(gunMats.wood, 0, -0.02, -0.25, 0.07, 0.14, 0.38, 0.12); muzzle.position.set(0, 0.04, 0.68);
  } else if (kind === 'bat') {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.03, 0.85, 10), gunMats.wood); m.position.set(0, 0, 0.42); m.rotation.x = Math.PI / 2; m.castShadow = true; g.add(m);
  }
  g.add(muzzle);
  return { g, muzzle };
}

function makeGecko() {
  const skin = new THREE.MeshStandardMaterial({ color: 0x8c8f86, map: skinTex, bumpMap: skinBump, bumpScale: 0.008, roughness: 0.55 });
  const belly = new THREE.MeshStandardMaterial({ color: 0xc6c2b2, map: skinTex, roughness: 0.7 });
  const eyeM = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.04, metalness: 0.35 });
  const frame = new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.25, metalness: 0.9 });
  const lensM = new THREE.MeshStandardMaterial({ color: 0xdfeaff, transparent: true, opacity: 0.28, roughness: 0.02, metalness: 1, depthWrite: false });
  const dark = new THREE.MeshBasicMaterial({ color: 0x2a2522 });
  const S = new THREE.SphereGeometry(1, 26, 18);
  const root = new THREE.Group(), rig = new THREE.Group(), body = new THREE.Group();
  rig.position.y = 0.95; body.position.y = -0.95; root.add(rig); rig.add(body);
  const E = (parent, mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(S, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz); m.castShadow = true; parent.add(m); return m; };
  E(body, skin, 0, 1.0, 0, 0.31, 0.55, 0.29, 0.12);
  E(body, belly, 0, 0.98, 0.115, 0.235, 0.45, 0.2, 0.12);
  E(body, skin, 0, 0.64, -0.02, 0.33, 0.26, 0.3);
  E(body, skin, 0, 1.5, 0.1, 0.18, 0.28, 0.19, -0.35);
  const head = new THREE.Group(); head.position.set(0, 1.78, 0.18); head.scale.setScalar(1.18); body.add(head);
  E(head, skin, 0, 0, 0, 0.29, 0.25, 0.34);
  E(head, skin, 0, -0.05, 0.28, 0.22, 0.155, 0.3);
  E(head, belly, 0, -0.13, 0.2, 0.2, 0.08, 0.26);
  const mouth = new THREE.CatmullRomCurve3([[-0.27, -0.05, 0.0], [-0.205, -0.1, 0.26], [-0.12, -0.105, 0.44], [0, -0.1, 0.53], [0.12, -0.105, 0.44], [0.205, -0.1, 0.26], [0.27, -0.05, 0.0]].map(a => new THREE.Vector3(...a)));
  head.add(new THREE.Mesh(new THREE.TubeGeometry(mouth, 40, 0.019, 6), dark));
  for (const s of [-1, 1]) {
    E(head, dark, s * 0.06, -0.02, 0.515, 0.02, 0.014, 0.014);
    E(head, skin, s * 0.2, 0.07, 0.1, 0.165, 0.165, 0.165);
    E(head, eyeM, s * 0.235, 0.085, 0.13, 0.152, 0.152, 0.152);
    E(head, new THREE.MeshBasicMaterial({ color: 0xffffff }), s * 0.29, 0.16, 0.24, 0.026, 0.026, 0.026);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.014, 8, 28), frame); ring.position.set(s * 0.2, 0.075, 0.31); ring.rotation.y = s * 0.55; head.add(ring);
    const lens = new THREE.Mesh(G_CIRC, lensM); lens.position.copy(ring.position); lens.rotation.copy(ring.rotation); lens.scale.setScalar(0.128); head.add(lens);
    const arm = new THREE.Mesh(G_BOX, frame); arm.position.set(s * 0.315, 0.085, 0.13); arm.scale.set(0.014, 0.014, 0.34); arm.rotation.y = -s * 0.12; head.add(arm);
  }
  const bridge = new THREE.Mesh(G_BOX, frame); bridge.position.set(0, 0.1, 0.39); bridge.scale.set(0.12, 0.016, 0.016); head.add(bridge);
  const arm = (x) => {
    const g = new THREE.Group(); g.position.set(x, 1.3, 0.06); body.add(g);
    E(g, skin, 0, 0, 0.2, 0.085, 0.085, 0.24);
    E(g, skin, 0, -0.01, 0.43, 0.07, 0.065, 0.11);
    for (let i = 0; i < 4; i++) E(g, skin, (i - 1.5) * 0.04, -0.03, 0.535, 0.024, 0.02, 0.03);
    return g;
  };
  const armR = arm(-0.34), armL = arm(0.34);
  const guns = {};
  for (const k of ['pistol', 'viper', 'cannon']) { const gm = gunModel(k); gm.g.position.set(0, 0.0, 0.49); gm.g.visible = k === 'pistol'; armR.add(gm.g); guns[k] = gm; }
  const legs = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(s * 0.2, 0.62, 0); body.add(leg);
    E(leg, skin, s * 0.06, -0.16, 0, 0.12, 0.22, 0.12, 0, 0, s * 0.25);
    E(leg, skin, s * 0.1, -0.42, 0.04, 0.09, 0.16, 0.09);
    E(leg, skin, s * 0.12, -0.58, 0.12, 0.13, 0.04, 0.17);
    for (let k = -2; k <= 2; k++) { const a = k * 0.35; E(leg, skin, s * 0.12 + Math.sin(a) * 0.17, -0.585, 0.12 + Math.cos(a) * 0.17, 0.034, 0.022, 0.034); }
    legs.push(leg);
  }
  const tail = [];
  let p = body, len = 0.26, r = 0.15, prev = 0;
  for (let i = 0; i < 11; i++) {
    const sg = new THREE.Group();
    if (i === 0) { sg.position.set(0, 0.58, -0.2); sg.rotation.x = -0.55; } else { sg.position.set(0, 0, -prev); sg.rotation.x = 0.06; }
    sg.userData.rx = sg.rotation.x;
    p.add(sg); E(sg, skin, 0, 0, -len / 2, r, r * 0.9, len * 0.78); tail.push(sg);
    p = sg; prev = len; len *= 0.9; r *= 0.86;
  }
  return { root, rig, body, head, armR, armL, legs, tail, guns };
}
const gecko = makeGecko();
scene.add(gecko.root);
const flashSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
flashSprite.visible = false; scene.add(flashSprite);

// ---------- enemies ----------
const TYPES = {
  thug: { name: 'Thug', hp: 100, speed: 3.3, range: [8, 17], cd: [1.4, 2.4], dmg: 7, acc: 0.035, cash: 50, score: 100, scale: 1, gun: 'pistol', speedB: 160 },
  runner: { name: 'Runner', hp: 60, speed: 6.4, melee: true, dmg: 14, cash: 40, score: 120, scale: 0.96, gun: 'bat' },
  brute: { name: 'Brute', hp: 320, speed: 2.5, range: [5, 10], cd: [2.2, 3.0], dmg: 5, pellets: 6, acc: 0.05, cash: 120, score: 300, scale: 1.24, gun: 'shotgun' },
  boss: { name: 'The Kingpin', hp: 2400, speed: 2.3, range: [9, 18], cd: [1.8, 2.4], dmg: 8, burst: 5, acc: 0.03, cash: 1000, score: 3000, scale: 1.5, gun: 'gold' }
};
const SKINS = [0xe0b48f, 0x9c6b4a, 0x6e4a33, 0xf1c9a5, 0xc68e64, 0x8a5a3c];
const hpBgMat = new THREE.SpriteMaterial({ color: 0x000000, opacity: 0.6, transparent: true, depthWrite: false });
const hpFgMat = new THREE.SpriteMaterial({ color: 0xff5a4e, depthWrite: false, toneMapped: false });
function makeEnemy(type) {
  const t = TYPES[type], mats = [];
  const mk = (c, o) => { const m = new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.8 }, o)); mats.push(m); return m; };
  const look = {
    thug: { top: pick([0x2b2d42, 0x7a2630, 0x2f4f3a, 0x5c3d2e, 0x3b3b48, 0x53427a, 0x7a6a2a]), pants: pick([0x2a3445, 0x3a3a3a, 0x4a3f33]), hat: pick(['beanie', 'cap', 'none', 'hood']) },
    runner: { top: pick([0xe0b02a, 0xd64545, 0x3fa7d6, 0xeeeeee]), pants: 0x222226, hat: 'bandana' },
    brute: { top: 0x1b1b1d, pants: 0x3b3026, hat: 'shades' },
    boss: { top: 0xe9e4da, pants: 0xe9e4da, hat: 'fedora' }
  }[type];
  const skin = mk(pick(SKINS)), top = mk(look.top, { roughness: type === 'brute' ? 0.45 : 0.85 }), pants = mk(look.pants), shoe = mk(0x111111), accent = mk(pick([0x222222, 0x8d2b2b, 0x2a4a8d, 0xc0a030]));
  const g = new THREE.Group(); g.rotation.order = 'YXZ';
  const rig = new THREE.Group(); rig.scale.setScalar(t.scale); g.add(rig);
  const B = (p, mat, x, y, z, sx, sy, sz) => { const m = new THREE.Mesh(G_BOX, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; p.add(m); return m; };
  const Sp = (p, mat, x, y, z, sx, sy, sz) => { const m = new THREE.Mesh(G_SPH, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; p.add(m); return m; };
  const wide = type === 'brute' ? 1.18 : 1;
  B(rig, pants, 0, 0.98, 0, 0.44 * wide, 0.22, 0.26);
  B(rig, top, 0, 1.36, 0, 0.54 * wide, 0.62, 0.3);
  if (type === 'boss') { B(rig, mk(0x111111), 0, 1.45, 0.152, 0.14, 0.42, 0.01); B(rig, mk(0xe2b23c, { metalness: 1, roughness: 0.3 }), 0, 1.55, 0.16, 0.26, 0.04, 0.02); }
  if (type === 'thug' && look.hat === 'hood') B(rig, top, 0, 1.68, -0.12, 0.42, 0.22, 0.14);
  Sp(rig, skin, 0, 1.71, 0, 0.09, 0.08, 0.09);
  const head = new THREE.Group(); head.position.y = 1.86; rig.add(head);
  Sp(head, skin, 0, 0, 0, 0.17, 0.19, 0.17);
  Sp(head, mk(0x111111), -0.06, 0.02, 0.15, 0.022, 0.022, 0.02); Sp(head, mats[mats.length - 1], 0.06, 0.02, 0.15, 0.022, 0.022, 0.02);
  B(head, skin, 0, -0.03, 0.17, 0.05, 0.07, 0.05);
  if (look.hat === 'beanie') Sp(head, accent, 0, 0.06, 0, 0.18, 0.15, 0.18);
  else if (look.hat === 'cap') { Sp(head, accent, 0, 0.07, 0, 0.18, 0.12, 0.18); B(head, accent, 0, 0.08, 0.17, 0.2, 0.025, 0.16); }
  else if (look.hat === 'hood') Sp(head, top, 0, 0.04, -0.03, 0.2, 0.21, 0.2);
  else if (look.hat === 'bandana') { Sp(head, mk(0xc0332b), 0, 0.07, 0, 0.178, 0.12, 0.178); }
  else if (look.hat === 'shades') B(head, mk(0x050505, { roughness: 0.1, metalness: 0.6 }), 0, 0.03, 0.155, 0.3, 0.06, 0.04);
  else if (look.hat === 'fedora') { const hm = mk(0x1d1d1f); B(head, hm, 0, 0.14, 0, 0.44, 0.03, 0.44); B(head, hm, 0, 0.23, 0, 0.26, 0.16, 0.26); B(head, mk(0x8d2b2b), 0, 0.17, 0, 0.27, 0.04, 0.27); }
  if (type === 'boss') { const cig = Sp(head, new THREE.MeshBasicMaterial({ color: 0xff6a2a, toneMapped: false }), 0.06, -0.08, 0.3, 0.02, 0.02, 0.02); B(head, mk(0xdddddd), 0.04, -0.08, 0.23, 0.02, 0.02, 0.12); cig.castShadow = false; }
  const legs = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(s * 0.13 * wide, 0.95, 0); rig.add(leg);
    B(leg, pants, 0, -0.43, 0, 0.18, 0.86, 0.2); B(leg, shoe, 0, -0.9, 0.05, 0.2, 0.1, 0.32);
    legs.push(leg);
  }
  const mkArm = (s) => { const a = new THREE.Group(); a.position.set(s * 0.34 * wide, 1.6, 0); rig.add(a); B(a, top, 0, -0.28, 0, 0.15, 0.56, 0.16); Sp(a, skin, 0, -0.6, 0, 0.075, 0.075, 0.075); return a; };
  const armR = mkArm(-1), armL = mkArm(1);
  const gun = gunModel(t.gun); gun.g.position.set(0, -0.62, 0); gun.g.rotation.x = Math.PI / 2; armR.add(gun.g);
  if (t.gun === 'bat') { gun.g.rotation.x = Math.PI / 2 + 0.3; }
  const body = new THREE.Mesh(G_BOX, INVIS); body.position.y = 0.85; body.scale.set(0.66 * wide, 1.7, 0.42); rig.add(body);
  const headBox = new THREE.Mesh(G_SPH, INVIS); headBox.position.y = 1.88; headBox.scale.setScalar(0.23); rig.add(headBox);
  const hpBg = new THREE.Sprite(hpBgMat), hpFg = new THREE.Sprite(hpFgMat);
  hpBg.scale.set(1, 0.1, 1); hpFg.scale.set(0.96, 0.06, 1); hpFg.center.set(0, 0.5);
  hpBg.position.y = hpFg.position.y = 2.35 * t.scale; hpFg.position.x = -0.48; hpBg.visible = hpFg.visible = false;
  g.add(hpBg, hpFg);
  const e = { type, t, g, rig, head, legs, armR, armL, muzzle: gun.muzzle, mats, body, headBox, hpBg, hpFg,
    pos: g.position, vel: new THREE.Vector3(), push: new THREE.Vector3(), yaw: 0,
    hp: 0, maxHp: 0, dead: false, deadT: 0, cd: rand(1, 2.5), walk: Math.random() * 6, strafe: 1, strafeT: 0, los: false, losT: 0, flash: 0, stun: 0, atk: 0, burst: 0, burstT: 0, hpShow: 0, stuck: 0, lastP: new THREE.Vector3(), unstick: 0, unstickDir: 1 };
  body.userData.enemy = e; headBox.userData.enemy = e; headBox.userData.head = true;
  return e;
}

// ---------- particles & effects ----------
function Particles(max, size, blending) {
  const geo = new THREE.BufferGeometry(), pos = new Float32Array(max * 3), col = new Float32Array(max * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.PointsMaterial({ size, map: glowTex, vertexColors: true, transparent: true, depthWrite: false, blending, toneMapped: false });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
  const list = [];
  return {
    emit(p, v, c, life, grav = -14) { if (list.length >= max) list.shift(); list.push({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, c: new THREE.Color(c), life, max: life, grav }); },
    update(dt) {
      let n = 0;
      for (let i = list.length - 1; i >= 0; i--) {
        const q = list[i]; q.life -= dt;
        if (q.life <= 0) { list.splice(i, 1); continue; }
        q.vy += q.grav * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
        if (q.y < 0.03) { q.y = 0.03; q.vy *= -0.3; q.vx *= 0.6; q.vz *= 0.6; }
      }
      for (const q of list) { const k = q.life / q.max; pos[n * 3] = q.x; pos[n * 3 + 1] = q.y; pos[n * 3 + 2] = q.z; col[n * 3] = q.c.r * k; col[n * 3 + 1] = q.c.g * k; col[n * 3 + 2] = q.c.b * k; n++; }
      geo.setDrawRange(0, n); geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    },
    clear() { list.length = 0; }
  };
}
const sparks = Particles(500, 0.16, THREE.AdditiveBlending);
const glints = Particles(200, 0.5, THREE.AdditiveBlending);
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
function burst(p, color, n, speed = 6, life = 0.35, sys = sparks, grav = -14) {
  for (let i = 0; i < n; i++) sys.emit(p, tmpV2.set(rand(-1, 1), rand(-0.2, 1.2), rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.4, 1)), color, life * rand(0.6, 1.2), grav);
}
const smokePool = [];
for (let i = 0; i < 40; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0, color: 0xb8b0c0 })); s.visible = false; scene.add(s); smokePool.push({ s, life: 0, max: 1, grow: 1, vy: 0.4 }); }
let smokeI = 0;
function smoke(p, size = 0.5, life = 0.8, op = 0.5, color = 0xb8b0c0) {
  const o = smokePool[smokeI++ % smokePool.length];
  o.s.position.copy(p); o.s.scale.setScalar(size); o.s.material.color.setHex(color); o.s.material.opacity = op; o.s.material.rotation = rand(0, 6); o.s.visible = true;
  o.life = o.max = life; o.op = op; o.grow = size * 2.2;
}
const decals = [];
const decalMat = new THREE.MeshBasicMaterial({ map: decalTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
for (let i = 0; i < 90; i++) { const m = new THREE.Mesh(G_PLANE, decalMat); m.visible = false; m.scale.setScalar(0.22); scene.add(m); decals.push(m); }
let decalI = 0;
function decal(p, n) { const m = decals[decalI++ % decals.length]; m.position.copy(p).addScaledVector(n, 0.015); m.lookAt(tmpV.copy(p).add(n)); m.rotateZ(rand(0, 6)); m.visible = true; }
const tracers = [];
const tracerGeo = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true); tracerGeo.rotateX(Math.PI / 2); tracerGeo.translate(0, 0, 0.5);
function tracer(a, b, color, w = 0.025, life = 0.07) {
  const m = new THREE.Mesh(tracerGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  m.position.copy(a); m.lookAt(b); m.scale.set(w, w, a.distanceTo(b)); scene.add(m); tracers.push({ m, life, max: life });
}
const casings = [];
const casingGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.045, 6), casingMat = new THREE.MeshStandardMaterial({ color: 0xd8a63c, metalness: 1, roughness: 0.3 });
for (let i = 0; i < 30; i++) { const m = new THREE.Mesh(casingGeo, casingMat); m.visible = false; scene.add(m); casings.push({ m, v: new THREE.Vector3(), life: 0, spin: new THREE.Vector3() }); }
let casingI = 0;
function ejectCasing(p, right) {
  const c = casings[casingI++ % casings.length];
  c.m.position.copy(p); c.m.visible = true; c.life = 2.5;
  c.v.copy(right).multiplyScalar(rand(1.5, 3)).add(tmpV.set(0, rand(2, 3.5), 0)); c.spin.set(rand(-20, 20), rand(-20, 20), rand(-20, 20)); c.bounced = false;
}
const enemyFlashes = [];
for (let i = 0; i < 8; i++) { const s = new THREE.Sprite(flashSprite.material.clone()); s.visible = false; scene.add(s); enemyFlashes.push({ s, life: 0 }); }
let eflI = 0;

// enemy bullets: slow enough to see and dodge
const bullets = [];
const bulletGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 6); bulletGeo.rotateX(Math.PI / 2);
const bulletMat = new THREE.MeshBasicMaterial({ color: 0xffa050, toneMapped: false });
const bulletGlowMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xff7a30, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
function spawnBullet(from, dir, speed, dmg, src) {
  const m = new THREE.Mesh(bulletGeo, bulletMat); m.scale.z = 0.9;
  const gs = new THREE.Sprite(bulletGlowMat); gs.scale.setScalar(0.5); m.add(gs);
  m.position.copy(from); m.lookAt(tmpV.copy(from).add(dir)); scene.add(m);
  bullets.push({ m, v: dir.clone().multiplyScalar(speed), dmg, life: 2, src: src.clone(), whiz: false });
}

// pickups
const pickups = [];
const pickMats = {
  health: new THREE.MeshStandardMaterial({ color: 0x2fb36a, roughness: 0.4, emissive: 0x0c3a1e }),
  white: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x666666 }),
  ammo: new THREE.MeshStandardMaterial({ color: 0x5b6b2e, roughness: 0.5 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xe0b040, metalness: 1, roughness: 0.3 }),
  cash: new THREE.MeshStandardMaterial({ color: 0x6fbf5a, roughness: 0.6, emissive: 0x1b3a12 })
};
function spawnPickup(kind, p, amount = 0) {
  const g = new THREE.Group(), add = (mat, x, y, z, sx, sy, sz) => { const m = new THREE.Mesh(G_BOX, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; g.add(m); };
  let col = 0x9fe8ff;
  if (kind === 'health') { add(pickMats.health, 0, 0, 0, 0.5, 0.36, 0.3); add(pickMats.white, 0, 0, 0.16, 0.28, 0.08, 0.02); add(pickMats.white, 0, 0, 0.16, 0.08, 0.26, 0.02); col = 0x5aff9a; }
  else if (kind === 'ammo') { add(pickMats.ammo, 0, 0, 0, 0.5, 0.28, 0.3); for (let i = 0; i < 5; i++) add(pickMats.brass, -0.16 + i * 0.08, 0.2, 0, 0.04, 0.14, 0.04); col = 0xffd860; }
  else { add(pickMats.cash, 0, 0, 0, 0.42, 0.1, 0.22); add(pickMats.cash, 0.03, 0.1, 0.02, 0.42, 0.1, 0.22); add(pickMats.white, 0.03, 0.1, 0.02, 0.1, 0.11, 0.23); col = 0xc4f05a; }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.7, toneMapped: false })); glow.scale.setScalar(1.6); g.add(glow);
  g.position.set(p.x, groundY(p.x, p.z) + 0.6, p.z); scene.add(g);
  pickups.push({ kind, g, amount, life: 25, t: Math.random() * 6, vy: 3, y0: g.position.y });
}

// ---------- audio ----------
const A = {
  ctx: null,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.connect(c.destination);
      this.master = c.createGain(); this.master.connect(comp);
      this.sfx = c.createGain(); this.sfx.connect(this.master);
      this.mus = c.createGain(); this.mus.connect(this.master);
      const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf; this.vol(); this.startMusic();
    } catch (e) { this.ctx = null; }
  },
  vol() { if (this.ctx) { this.sfx.gain.value = settings.sfx; this.mus.gain.value = settings.music * 0.5; } },
  out(pan, dest) {
    const c = this.ctx; dest = dest || this.sfx;
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); p.connect(dest); return p; }
    return dest;
  },
  noise(t, dur, f, vol, type = 'lowpass', q = 0.7, pan = 0, dest, f1) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur); fl.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(Math.max(vol, 0.0002), t); g.gain.exponentialRampToValueAtTime(0.0002, t + dur);
    s.connect(fl).connect(g).connect(this.out(pan, dest)); s.start(t, Math.random() * 1.5, dur + 0.05);
  },
  tone(t, dur, f0, f1, vol, type = 'sine', pan = 0, dest, attack = 0.003) {
    const c = this.ctx, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out(pan, dest)); o.start(t); o.stop(t + dur + 0.05);
  },
  now() { return this.ctx.currentTime; },
  gun(kind, vol = 1, pan = 0) {
    if (!this.ctx) return; const t = this.now();
    if (kind === 'pistol') { this.noise(t, 0.22, 3800, 0.9 * vol, 'lowpass', 0.7, pan, null, 700); this.tone(t, 0.14, 170, 45, 0.9 * vol, 'sine', pan); this.noise(t, 0.035, 7000, 0.35 * vol, 'highpass', 0.7, pan); }
    else if (kind === 'viper') { this.noise(t, 0.11, 4500, 0.6 * vol, 'lowpass', 0.7, pan, null, 1100); this.tone(t, 0.07, 210, 60, 0.55 * vol, 'sine', pan); this.noise(t, 0.025, 8000, 0.22 * vol, 'highpass', 0.7, pan); }
    else if (kind === 'cannon') { this.noise(t, 0.6, 2600, 1.1 * vol, 'lowpass', 0.7, pan, null, 250); this.tone(t, 0.4, 120, 30, 1.2 * vol, 'sine', pan); this.noise(t + 0.1, 0.8, 900, 0.25 * vol, 'lowpass', 0.5, pan, null, 180); this.noise(t, 0.04, 6000, 0.4 * vol, 'highpass', 0.7, pan); }
    else if (kind === 'shotgun') { this.noise(t, 0.45, 1800, vol, 'lowpass', 0.7, pan, null, 260); this.tone(t, 0.3, 95, 32, vol, 'sine', pan); }
    else { this.noise(t, 0.2, 2800, 0.8 * vol, 'lowpass', 0.7, pan, null, 600); this.tone(t, 0.12, 150, 50, 0.6 * vol, 'sine', pan); }
  },
  click() { if (this.ctx) this.tone(this.now(), 0.04, 2400, 1600, 0.2, 'square'); },
  reload(d) { if (!this.ctx) return; const t = this.now(); this.noise(t + 0.05, 0.06, 2200, 0.5, 'bandpass', 3); this.tone(t + 0.05, 0.05, 900, 600, 0.1, 'square'); this.noise(t + d * 0.55, 0.07, 1600, 0.6, 'bandpass', 3); this.tone(t + d * 0.55, 0.05, 700, 500, 0.12, 'square'); this.noise(t + d - 0.14, 0.05, 3200, 0.6, 'bandpass', 4); this.noise(t + d - 0.07, 0.05, 2600, 0.5, 'bandpass', 4); },
  hit(head) { if (!this.ctx) return; const t = this.now(); if (head) { this.tone(t, 0.25, 1900, 1900, 0.2); this.tone(t, 0.3, 2850, 2850, 0.1); } else { this.tone(t, 0.06, 1100, 700, 0.22, 'triangle'); this.noise(t, 0.05, 1200, 0.22, 'bandpass', 2); } },
  kill() { if (this.ctx) this.tone(this.now(), 0.14, 500, 1000, 0.16, 'triangle'); },
  hurt() { if (!this.ctx) return; const t = this.now(); this.noise(t, 0.18, 700, 0.8); this.tone(t, 0.15, 110, 60, 0.5); },
  pickup(k) { if (!this.ctx) return; const t = this.now(), base = k === 'cash' ? 1320 : k === 'health' ? 660 : 880; [1, 1.26, 1.5].forEach((m, i) => this.tone(t + i * 0.06, 0.14, base * m, base * m, 0.14, 'triangle')); },
  whiz(pan) { if (this.ctx) this.noise(this.now(), 0.16, 2500, 0.28, 'bandpass', 5, pan, null, 6000); },
  swing() { if (this.ctx) this.noise(this.now(), 0.22, 500, 0.5, 'bandpass', 1.5, 0, null, 1800); },
  roll() { if (this.ctx) this.noise(this.now(), 0.3, 420, 0.4, 'lowpass', 0.7, 0, null, 200); },
  step(v) { if (this.ctx) this.noise(this.now(), 0.05, 380, 0.07 * v); },
  ui() { if (this.ctx) this.tone(this.now(), 0.06, 900, 900, 0.1, 'triangle'); },
  buy() { if (!this.ctx) return; const t = this.now(); this.tone(t, 0.08, 880, 880, 0.12, 'square'); this.tone(t + 0.07, 0.16, 1320, 1320, 0.12, 'square'); },
  swap() { if (!this.ctx) return; const t = this.now(); this.noise(t, 0.05, 2000, 0.4, 'bandpass', 3); this.noise(t + 0.09, 0.04, 2800, 0.4, 'bandpass', 4); },
  stinger(up) { if (!this.ctx) return; const t = this.now(); (up ? [440, 554, 659, 880] : [330, 262, 220, 165]).forEach((f, i) => this.tone(t + i * 0.09, 0.35, f, f, 0.14, 'square', 0, this.mus)); },
  // ----- music: a little night-city groove, louder in combat -----
  startMusic() {
    this.step = 0; this.nextT = this.ctx.currentTime + 0.1;
    setInterval(() => { const c = this.ctx; if (!c || c.state !== 'running') return; while (this.nextT < c.currentTime + 0.15) { this.playStep(this.step, this.nextT); this.nextT += 60 / 104 / 4; this.step = (this.step + 1) % 64; } }, 30);
  },
  playStep(s, t) {
    const i = s & 15, bar = s >> 4, roots = [33, 29, 31, 28], minor = [true, false, false, true];
    const r = roots[bar], hot = G.state === 'playing', mf = n => 440 * Math.pow(2, (n - 69) / 12), m = this.mus;
    if (hot && (i === 0 || i === 7 || i === 8 || i === 10)) this.tone(t, 0.28, 150, 42, 0.8, 'sine', 0, m);
    if (hot && (i === 4 || i === 12)) { this.noise(t, 0.14, 1900, 0.32, 'bandpass', 0.9, 0, m); this.tone(t, 0.06, 220, 160, 0.15, 'triangle', 0, m); }
    if (i % 2 === 0) this.noise(t, i === 14 ? 0.12 : 0.03, 8000, hot ? 0.12 : 0.05, 'highpass', 0.7, 0.2, m);
    if ([1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0][i]) {
      const o = this.ctx.createOscillator(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = mf(r + (i === 14 ? 12 : 0)); f.type = 'lowpass'; f.frequency.setValueAtTime(hot ? 700 : 380, t); f.frequency.exponentialRampToValueAtTime(140, t + 0.2);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
      o.connect(f).connect(g).connect(m); o.start(t); o.stop(t + 0.3);
    }
    const chord = [0, minor[bar] ? 3 : 4, 7, 12];
    if (i === 0) chord.slice(0, 3).forEach(k => this.tone(t, 2.2, mf(r + 24 + k), mf(r + 24 + k), 0.035, 'triangle', 0, m, 0.4));
    if (hot && i % 2 === 1) { const n = r + 36 + chord[((s >> 1) + bar) % 4]; this.tone(t, 0.12, mf(n), mf(n), 0.04, 'square', 0.3, m); }
  }
};
function spatial(pos) {
  const dx = pos.x - P.pos.x, dz = pos.z - P.pos.z, d = Math.hypot(dx, dz) || 1;
  const rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
  return { vol: clamp(1 - d / 75, 0.06, 1), pan: clamp((dx * rx + dz * rz) / d, -1, 1) * 0.8, d };
}

// ---------- weapons ----------
const WEAPONS = {
  pistol: { name: 'P9 Pistol', dmg: 34, rate: 0.13, auto: false, mag: 12, reserve: Infinity, spread: 0.012, reload: 1.05, recoil: 0.022, shake: 0.08, pierce: 0, slot: 1 },
  viper: { name: 'Viper Machine Pistol', dmg: 20, rate: 0.065, auto: true, mag: 30, reserve: 150, spread: 0.03, reload: 1.35, recoil: 0.012, shake: 0.05, pierce: 0, slot: 2 },
  cannon: { name: 'Hand Cannon', dmg: 120, rate: 0.45, auto: false, mag: 6, reserve: 36, spread: 0.005, reload: 1.7, recoil: 0.075, shake: 0.28, pierce: 2, slot: 3 }
};
const ORDER = ['pistol', 'viper', 'cannon'];

// ---------- game state ----------
const G = { state: 'loading', wave: 0, score: 0, cash: 0, kills: 0, shots: 0, hits: 0, heads: 0, combo: 1, comboT: 0, queue: [], spawnT: 0, clearT: 0, slowT: 0, boss: null, maxAlive: 5, time: 0, hinted: false };
const P = { pos: new THREE.Vector3(20, 0, 20), y: 0, vel: new THREE.Vector3(), yaw: Math.PI * 0.75, pitch: -0.05, hp: 100, maxHp: 100, armor: 0, walk: 0, rollT: 0, rollCd: 0, rollDir: new THREE.Vector3(), inv: 0, aiming: false, lastShot: -9, cur: 'pistol', reloadT: 0, fireCd: 0, bloom: 0, recoil: 0, kick: 0, dmgMult: 1, reloadMult: 1, up: { dmg: 0, hp: 0, reload: 0 }, w: {}, dead: false, stepPhase: 0 };
const ROLL = 0.42;
const enemies = [];
const cam = { dist: 4.4, side: 0.95, fov: 65, shake: 0, orbit: 0 };

function resetGame() {
  for (const e of enemies) scene.remove(e.g); enemies.length = 0;
  for (const b of bullets) scene.remove(b.m); bullets.length = 0;
  for (const p of pickups) scene.remove(p.g); pickups.length = 0;
  sparks.clear(); glints.clear();
  Object.assign(G, { wave: 0, score: 0, cash: 0, kills: 0, shots: 0, hits: 0, heads: 0, combo: 1, comboT: 0, queue: [], spawnT: 1, clearT: 0, slowT: 0, boss: null });
  Object.assign(P, { y: 0, yaw: Math.PI * 0.75, pitch: -0.05, hp: 100, maxHp: 100, armor: 0, rollT: 0, rollCd: 0, inv: 0, cur: 'pistol', reloadT: 0, fireCd: 0, bloom: 0, recoil: 0, dmgMult: 1, reloadMult: 1, up: { dmg: 0, hp: 0, reload: 0 }, dead: false });
  P.pos.set(20, 0, 20); P.vel.set(0, 0, 0);
  P.w = { pistol: { owned: true, mag: 12, res: Infinity }, viper: { owned: false, mag: 30, res: 90 }, cannon: { owned: false, mag: 6, res: 18 } };
  gecko.rig.rotation.set(0, 0, 0); gecko.rig.position.y = 0.95;
  showGun();
}
function waveList(n) {
  const L = [];
  for (let i = 0; i < 3 + n * 2; i++) L.push('thug');
  for (let i = 0; i < (n >= 2 ? Math.floor(n * 1.2) : 0); i++) L.push('runner');
  for (let i = 0; i < (n >= 3 ? Math.floor((n - 1) / 2) : 0); i++) L.push('brute');
  for (let i = L.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [L[i], L[j]] = [L[j], L[i]]; }
  if (n % 5 === 0) L.splice(Math.min(4, L.length), 0, 'boss');
  return L;
}
function startWave(n) {
  G.wave = n; G.queue = waveList(n); G.maxAlive = Math.min(12, 4 + Math.ceil(n * 0.8)); G.spawnT = 1.2; G.clearT = 0;
  banner(`Wave ${n}`, n % 5 === 0 ? 'The Kingpin is in town' : n === 1 ? 'Clear the streets' : `${G.queue.length} thugs incoming`);
  A.stinger(true);
}
function spawnEnemy(type) {
  let p = new THREE.Vector3(), ok = false;
  for (let tries = 0; tries < 50 && !ok; tries++) {
    const c = pick(ROADS), t = rand(-LIMIT + 4, LIMIT - 4);
    if (Math.random() < 0.5) p.set(c + rand(-4, 4), 0, t); else p.set(t, 0, c + rand(-4, 4));
    collide(p, 0.5);
    const d = p.distanceTo(P.pos);
    ok = d > 30 && d < 85 && (tries > 30 || segHit(p.x, 1.5, p.z, P.pos.x, 1.5, P.pos.z, 2) < 1);
  }
  const e = makeEnemy(type), sc = 1 + (G.wave - 1) * 0.08;
  e.hp = e.maxHp = e.t.hp * sc; e.pos.copy(p); e.pos.y = groundY(p.x, p.z);
  scene.add(e.g); enemies.push(e);
  if (type === 'boss') { G.boss = e; $('boss').classList.remove('hidden'); banner('The Kingpin', 'Take him down'); A.stinger(false); }
}

// ---------- shooting ----------
const ray = new THREE.Raycaster();
function curSpread() {
  const w = WEAPONS[P.cur], moving = Math.hypot(P.vel.x, P.vel.z) > 1;
  return (w.spread + P.bloom) * (P.aiming ? 0.45 : 1) * (moving ? 1.5 : 1);
}
function showGun() { for (const k of ORDER) gecko.guns[k].g.visible = k === P.cur; }
function switchWeapon(k) {
  if (G.state !== 'playing' || k === P.cur || !P.w[k] || !P.w[k].owned) return;
  P.cur = k; P.reloadT = 0; P.fireCd = 0.25; showGun(); A.swap();
}
function cycleWeapon(dir) { const owned = ORDER.filter(k => P.w[k].owned); const i = owned.indexOf(P.cur); switchWeapon(owned[(i + dir + owned.length) % owned.length]); }
function startReload() {
  const w = WEAPONS[P.cur], s = P.w[P.cur];
  if (P.reloadT > 0 || s.mag >= w.mag || s.res <= 0) return;
  P.reloadT = P.reloadTotal = w.reload * P.reloadMult; A.reload(P.reloadT);
}
function muzzleWorld(out) { return gecko.guns[P.cur].muzzle.getWorldPosition(out); }
function tryFire() {
  const w = WEAPONS[P.cur], s = P.w[P.cur];
  if (P.reloadT > 0 || P.fireCd > 0 || P.rollT > 0) return;
  if (s.mag <= 0) { if (s.res > 0) startReload(); else { A.click(); P.fireCd = 0.3; hint('Out of ammo: switch guns with 1-3'); } return; }
  s.mag--; P.fireCd = w.rate; G.shots++; P.lastShot = G.time;
  const sp = curSpread(), th = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * sp;
  ray.setFromCamera({ x: Math.cos(a) * r / th / camera.aspect, y: Math.sin(a) * r / th }, camera);
  ray.near = Math.max(0, camera.position.distanceTo(P.pos) - 0.8); ray.far = 260;
  const targets = solids.slice();
  for (const e of enemies) if (!e.dead) targets.push(e.body, e.headBox);
  const hits = ray.intersectObjects(targets, false);
  let pierce = w.pierce, end = null; const done = new Set();
  for (const h of hits) {
    const e = h.object.userData.enemy;
    if (e) {
      if (done.has(e)) continue; done.add(e);
      const head = !!h.object.userData.head;
      damageEnemy(e, w.dmg * P.dmgMult * (head ? 2.5 : 1), head, h.point, ray.ray.direction);
      end = h.point; if (pierce-- <= 0) break;
    } else {
      end = h.point;
      const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
      decal(h.point, n); burst(h.point, 0xffd58a, 7, 5, 0.3); smoke(tmpV.copy(h.point).addScaledVector(n, 0.15), 0.35, 0.7, 0.35, 0x9a9080);
      break;
    }
  }
  if (!end) end = ray.ray.at(160, new THREE.Vector3());
  const mp = muzzleWorld(new THREE.Vector3());
  tracer(mp, end, 0xffe6a8, P.cur === 'cannon' ? 0.04 : 0.022);
  flashSprite.position.copy(mp); flashSprite.material.rotation = rand(0, 6); flashSprite.scale.setScalar(P.cur === 'cannon' ? 1.1 : 0.6); flashSprite.visible = true; flashSprite.userData.t = 0.05;
  muzzleLight.position.copy(mp); muzzleLight.intensity = P.cur === 'cannon' ? 6 : 3.5;
  smoke(mp, 0.25, 0.6, 0.3);
  const right = tmpV2.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
  ejectCasing(mp, right);
  A.gun(P.cur);
  P.recoil += w.recoil; P.kick = 1; P.bloom = Math.min(P.bloom + w.spread * 0.9, 0.08); cam.shake = Math.max(cam.shake, w.shake);
  if (s.mag === 0 && s.res > 0) setTimeout(() => { if (P.w[P.cur] === s && s.mag === 0) startReload(); }, 180);
}
function damageEnemy(e, dmg, head, point, dir) {
  e.hp -= dmg; G.hits++;
  e.flash = 0.08; e.hpShow = 3;
  const kb = e.type === 'boss' ? 0.3 : e.type === 'brute' ? 0.8 : 2.2;
  e.push.x += dir.x * kb * (head ? 1.4 : 1); e.push.z += dir.z * kb * (head ? 1.4 : 1);
  e.stun = e.type === 'boss' ? 0 : e.type === 'brute' ? 0.05 : 0.14;
  e.los = true; e.cd = Math.min(e.cd, rand(0.4, 0.9));
  burst(point, head ? 0xffd34a : 0xffffff, head ? 12 : 6, 4, 0.28);
  burst(point, 0x6a6058, 4, 2.5, 0.4, glints, -8);
  popup(String(Math.round(dmg)), point, head ? 'head' : '');
  A.hit(head);
  hitMarker(head ? 'head' : '');
  if (e.hp <= 0) killEnemy(e, dir, head);
}
function killEnemy(e, dir, head) {
  e.dead = true; e.deadT = 0; e.hpBg.visible = e.hpFg.visible = false;
  G.kills++; if (head) G.heads++;
  G.combo = G.comboT > 0 ? Math.min(8, G.combo + 1) : 1; G.comboT = 3.2;
  const pts = Math.round(e.t.score * G.combo * (head ? 1.5 : 1));
  G.score += pts; G.cash += e.t.cash;
  popup(`+${pts}`, tmpV.copy(e.pos).setY(e.pos.y + 2.4 * e.t.scale), 'kill');
  hitMarker('kill'); A.kill();
  e.fallYaw = Math.atan2(dir.x, dir.z);
  const drop = Math.random();
  if (e.type === 'boss') { for (let i = 0; i < 6; i++) spawnPickup(i < 2 ? 'health' : i < 4 ? 'ammo' : 'cash', tmpV.copy(e.pos).add(new THREE.Vector3(rand(-2, 2), 0, rand(-2, 2))), 150); G.boss = null; $('boss').classList.add('hidden'); banner('Kingpin down!', '+$1000'); slowmo(1.2); cam.shake = 0.6; }
  else if (drop < 0.18) spawnPickup('health', e.pos);
  else if (drop < 0.36 && (P.w.viper.owned || P.w.cannon.owned)) spawnPickup('ammo', e.pos);
  else if (drop < 0.62) spawnPickup('cash', e.pos, Math.round(rand(15, 40)));
}
function hurt(dmg, src) {
  if (P.inv > 0 || G.state !== 'playing' || P.dead) return;
  let d = dmg;
  if (P.armor > 0) { const ab = Math.min(P.armor, d * 0.6); P.armor -= ab; d -= ab; }
  P.hp -= d; cam.shake = Math.max(cam.shake, 0.22); A.hurt();
  const v = $('vig'); v.style.opacity = 1; clearTimeout(hurt.t); hurt.t = setTimeout(() => (v.style.opacity = 0), 160);
  if (src) damageArrow(src);
  if (P.hp <= 0) die();
}
function die() {
  P.hp = 0; P.dead = true; G.state = 'dying'; slowmo(1.8); A.stinger(false);
  if (document.pointerLockElement) document.exitPointerLock();
  setTimeout(gameOver, 1700);
}
function slowmo(t) { G.slowT = t; }

// ---------- HUD helpers ----------
const popPool = [];
function popup(text, p, cls) {
  let el = popPool.find(o => o.life <= 0);
  if (!el) { if (popPool.length > 40) return; el = { d: document.createElement('b') }; $('pops').appendChild(el.d); popPool.push(el); }
  el.d.textContent = text; el.d.className = cls || ''; el.p = p.clone(); el.life = el.max = cls === 'kill' ? 1.1 : 0.7; el.d.style.display = 'block';
  el.ox = rand(-12, 12);
}
function updatePopups(dt) {
  for (const o of popPool) {
    if (o.life <= 0) continue;
    o.life -= dt; if (o.life <= 0) { o.d.style.display = 'none'; continue; }
    tmpV.copy(o.p); tmpV.y += (1 - o.life / o.max) * 0.8; tmpV.project(camera);
    if (tmpV.z > 1) { o.d.style.display = 'none'; continue; }
    o.d.style.display = 'block';
    const x = (tmpV.x * 0.5 + 0.5) * innerWidth + o.ox, y = (-tmpV.y * 0.5 + 0.5) * innerHeight;
    o.d.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) scale(${1 + Math.max(0, o.life / o.max - 0.75) * 2})`;
    o.d.style.opacity = Math.min(1, o.life / o.max * 3);
  }
}
function hitMarker(kind) { const h = $('hm'); h.className = 'on ' + kind; clearTimeout(hitMarker.t); hitMarker.t = setTimeout(() => (h.className = ''), kind === 'kill' ? 220 : 110); }
function damageArrow(src) {
  const dx = src.x - P.pos.x, dz = src.z - P.pos.z;
  const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
  const ang = Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz);
  const el = document.createElement('i'); el.style.transform = `rotate(${ang}rad) translateY(-120px)`;
  $('dmg').appendChild(el); setTimeout(() => (el.style.opacity = 0), 250); setTimeout(() => el.remove(), 900);
}
function banner(title, sub) {
  const b = $('banner'); b.querySelector('b').textContent = title; b.querySelector('span').textContent = sub || '';
  b.classList.add('on'); clearTimeout(banner.t); banner.t = setTimeout(() => b.classList.remove('on'), 2200);
}
function hint(text, ms = 2600) { const h = $('hint'); h.textContent = text; h.classList.add('on'); clearTimeout(hint.t); hint.t = setTimeout(() => h.classList.remove('on'), ms); }
const hudCache = {};
function setT(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function setW(id, v) { v = Math.round(v * 10) / 10; if (hudCache[id + 'w'] !== v) { hudCache[id + 'w'] = v; $(id).style.width = v + '%'; } }
function updateHUD() {
  const w = WEAPONS[P.cur], s = P.w[P.cur];
  setT('score', G.score.toLocaleString());
  setT('combo', G.combo > 1 && G.comboT > 0 ? `Combo x${G.combo}` : '');
  setT('waveL', `Wave ${G.wave}`);
  setT('left', `${enemies.filter(e => !e.dead).length + G.queue.length} left`);
  setT('hpT', String(Math.ceil(P.hp)));
  setW('hpF', P.hp / P.maxHp * 100);
  $('arW').classList.toggle('empty', P.armor <= 0); setW('arF', P.armor / 50 * 100);
  setW('rollP', P.rollCd > 0 ? (1 - P.rollCd / 0.85) * 100 : 100);
  setT('cash', '$' + G.cash.toLocaleString());
  setT('wname', w.name);
  setT('mag', P.reloadT > 0 ? '··' : String(s.mag));
  setT('res', s.res === Infinity ? '/ ∞' : '/ ' + s.res);
  $('ammo').classList.toggle('low', s.mag <= Math.ceil(w.mag * 0.25));
  const slots = ORDER.filter(k => P.w[k].owned).map(k => `<span class="${k === P.cur ? 'on' : ''}">${WEAPONS[k].slot} ${k === 'pistol' ? 'P9' : k === 'viper' ? 'Viper' : 'Cannon'}</span>`).join('');
  if (hudCache.slots !== slots) { hudCache.slots = slots; $('slots').innerHTML = slots; }
  $('rl').classList.toggle('hidden', !(P.reloadT > 0));
  if (P.reloadT > 0) $('rlF').style.width = (1 - P.reloadT / P.reloadTotal) * 100 + '%';
  const th = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  $('xh').style.setProperty('--g', (4 + curSpread() / th * innerHeight / 2) + 'px');
  $('low').style.opacity = P.hp < 30 ? (0.5 + Math.sin(G.time * 6) * 0.3) * (1 - P.hp / 30) + 0.2 : 0;
  if (G.boss) setW('bossF', Math.max(0, G.boss.hp / G.boss.maxHp * 100));
}
const mapCtx = $('map').getContext('2d');
function drawMap() {
  const c = mapCtx, W = 320, R = 60, k = W / 2 / R;
  c.clearRect(0, 0, W, W);
  c.save(); c.beginPath(); c.arc(W / 2, W / 2, W / 2, 0, 7); c.clip();
  c.fillStyle = '#2a2236'; c.fillRect(0, 0, W, W);
  c.translate(W / 2, W / 2); c.rotate(P.yaw); c.scale(k, k); c.translate(-P.pos.x, -P.pos.z);
  c.fillStyle = '#5b4f6e';
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const x = i * BLOCK, z = j * BLOCK; if (Math.abs(x - P.pos.x) < 90 && Math.abs(z - P.pos.z) < 90) c.fillRect(x - HALF, z - HALF, HALF * 2, HALF * 2); }
  for (const p of pickups) { c.fillStyle = p.kind === 'health' ? '#5aff9a' : p.kind === 'ammo' ? '#ffd860' : '#c4f05a'; c.fillRect(p.g.position.x - 1.2, p.g.position.z - 1.2, 2.4, 2.4); }
  for (const e of enemies) { if (e.dead) continue; c.fillStyle = e.type === 'boss' ? '#ffc94a' : '#ff5a4e'; c.beginPath(); c.arc(e.pos.x, e.pos.z, e.type === 'boss' ? 3.2 : 2, 0, 7); c.fill(); }
  c.restore();
  c.fillStyle = '#c4f05a'; c.beginPath(); c.moveTo(W / 2, W / 2 - 14); c.lineTo(W / 2 + 9, W / 2 + 10); c.lineTo(W / 2, W / 2 + 5); c.lineTo(W / 2 - 9, W / 2 + 10); c.closePath(); c.fill();
}

// ---------- shop ----------
const SHOP = [
  { id: 'viper', name: 'Viper machine pistol', desc: 'Full auto, 30-round mag. Hold to spray.', price: 600, owned: () => P.w.viper.owned, buy: () => { P.w.viper.owned = true; P.cur = 'viper'; showGun(); } },
  { id: 'cannon', name: 'Hand Cannon', desc: 'Six huge rounds that punch through two thugs.', price: 900, owned: () => P.w.cannon.owned, buy: () => { P.w.cannon.owned = true; P.cur = 'cannon'; showGun(); } },
  { id: 'ammo', name: 'Ammo crate', desc: 'Fill the Viper and Hand Cannon reserves.', price: 150, can: () => P.w.viper.owned || P.w.cannon.owned, buy: () => { P.w.viper.res = WEAPONS.viper.reserve; P.w.cannon.res = WEAPONS.cannon.reserve; } },
  { id: 'med', name: 'Medkit', desc: 'Back to full health.', price: 200, can: () => P.hp < P.maxHp, buy: () => { P.hp = P.maxHp; } },
  { id: 'vest', name: 'Kevlar vest', desc: '50 armour that soaks 60% of each hit.', price: 250, can: () => P.armor < 50, buy: () => { P.armor = 50; } },
  { id: 'hp', name: 'Tough scales', desc: '+25 max health, and heals that much.', price: 400, max: 3, lvl: () => P.up.hp, buy: () => { P.up.hp++; P.maxHp += 25; P.hp += 25; } },
  { id: 'dmg', name: 'Hollow points', desc: '+15% damage with every gun.', price: 500, max: 3, lvl: () => P.up.dmg, buy: () => { P.up.dmg++; P.dmgMult = 1 + P.up.dmg * 0.15; } },
  { id: 'reload', name: 'Quick claws', desc: 'Reload 20% faster.', price: 350, max: 2, lvl: () => P.up.reload, buy: () => { P.up.reload++; P.reloadMult = 1 - P.up.reload * 0.2; } }
];
const shopPrice = it => Math.round(it.price * (1 + (it.lvl ? it.lvl() : 0) * 0.5));
function renderShop() {
  $('shopCash').textContent = '$' + G.cash.toLocaleString();
  $('items').innerHTML = SHOP.map(it => {
    const owned = it.owned && it.owned(), maxed = it.max && it.lvl() >= it.max, blocked = it.can && !it.can();
    const price = shopPrice(it), afford = G.cash >= price;
    const label = owned ? 'Owned' : maxed ? 'Maxed' : blocked ? 'Not needed' : '$' + price;
    const lv = it.max ? ` (${it.lvl()}/${it.max})` : '';
    return `<button class="item${owned || maxed ? ' owned' : ''}" data-id="${it.id}" ${owned || maxed || blocked || !afford ? 'disabled' : ''}><b>${it.name}${lv}</b><span>${it.desc}</span><em>${label}</em></button>`;
  }).join('');
  const nxt = waveList(G.wave + 1), cnt = t => nxt.filter(x => x === t).length;
  $('shopNextInfo').textContent = `Next: ${cnt('thug')} thugs` + (cnt('runner') ? `, ${cnt('runner')} runners` : '') + (cnt('brute') ? `, ${cnt('brute')} brutes` : '') + (cnt('boss') ? ', and the Kingpin' : '');
  $('nextBtn').textContent = `Start wave ${G.wave + 1}`;
}
$('items').addEventListener('click', ev => {
  const b = ev.target.closest('.item'); if (!b || b.disabled) return;
  const it = SHOP.find(s => s.id === b.dataset.id), price = shopPrice(it);
  if (G.cash < price) return;
  G.cash -= price; it.buy(); A.buy(); renderShop();
});

// ---------- screens ----------
const screens = ['loadingOv', 'title', 'pause', 'shop', 'over'];
function show(id) { for (const s of screens) $(s).classList.toggle('hidden', s !== id); $('hud').classList.toggle('hidden', !(id === null || id === 'pause')); document.body.classList.toggle('ingame', id === null); }
function lockPointer() { if (isTouch) return; try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) {} }
function toTitle() {
  G.state = 'title'; resetGame(); show('title');
  $('bestT').textContent = best ? `Best score: ${best.toLocaleString()}` : '';
  $('boss').classList.add('hidden');
}
function play() {
  A.init(); resetGame(); G.state = 'playing'; show(null); lockPointer(); startWave(1);
  if (!G.hinted) { G.hinted = true; setTimeout(() => hint(isTouch ? 'Drag the right side to aim. Roll to dodge bullets.' : 'Right-click to zoom. Space to roll through bullets.', 4200), 2600); }
}
function pause() { if (G.state !== 'playing') return; G.state = 'paused'; mouseDown = aimHeld = touchFire = false; if (document.pointerLockElement) document.exitPointerLock(); show('pause'); syncSettings(); }
function resume() { if (G.state !== 'paused') return; G.state = 'playing'; show(null); lockPointer(); A.init(); }
function openShop() { G.state = 'shop'; if (document.pointerLockElement) document.exitPointerLock(); renderShop(); show('shop'); }
function closeShop() { G.state = 'playing'; show(null); lockPointer(); startWave(G.wave + 1); }
function gameOver() {
  G.state = 'over';
  const newBest = G.score > best; if (newBest) { best = G.score; store.set('best', best); }
  $('overH').textContent = newBest && G.score > 0 ? 'New best!' : 'Gecko down';
  $('overP').textContent = `You held the streets until wave ${G.wave}. Dust off the specs and go again.`;
  const acc = G.shots ? Math.round(G.hits / G.shots * 100) : 0;
  $('stats').innerHTML = [[G.score.toLocaleString(), 'Score'], [G.wave, 'Wave reached'], [G.kills, 'Thugs dropped'], [G.heads, 'Headshots'], [acc + '%', 'Accuracy'], [best.toLocaleString(), 'Best score']].map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('');
  show('over'); $('boss').classList.add('hidden');
}
$('playBtn').addEventListener('click', play);
$('againBtn').addEventListener('click', play);
$('menuBtn').addEventListener('click', toTitle);
$('resumeBtn').addEventListener('click', resume);
$('quitBtn').addEventListener('click', toTitle);
$('nextBtn').addEventListener('click', () => { A.ui(); closeShop(); });
for (const b of document.querySelectorAll('button')) b.addEventListener('mouseup', () => b.blur());
function syncSettings() {
  for (const [id, key, fmt] of [['sSens', 'sens', v => v.toFixed(2)], ['sSfx', 'sfx', v => Math.round(v * 100)], ['sMusic', 'music', v => Math.round(v * 100)]]) {
    $(id).value = settings[key]; $('v' + id.slice(1)).textContent = fmt(settings[key]);
    $(id).oninput = () => { settings[key] = +$(id).value; $('v' + id.slice(1)).textContent = fmt(settings[key]); A.vol(); store.set('settings', settings); };
  }
}

// ---------- input ----------
const keys = {};
let mouseDown = false, firePressed = false, aimHeld = false, dodgePressed = false, hadLock = false;
addEventListener('keydown', e => {
  if (e.repeat && e.code !== 'KeyW' && e.code !== 'KeyA' && e.code !== 'KeyS' && e.code !== 'KeyD') { if (e.code === 'Space') e.preventDefault(); return; }
  keys[e.code] = true;
  if (G.state === 'playing') {
    if (e.code === 'Space') { dodgePressed = true; e.preventDefault(); }
    if (e.code === 'KeyR') startReload();
    if (e.code === 'Digit1') switchWeapon('pistol');
    if (e.code === 'Digit2') switchWeapon('viper');
    if (e.code === 'Digit3') switchWeapon('cannon');
    if (e.code === 'KeyQ') cycleWeapon(-1);
    if (e.code === 'KeyE') cycleWeapon(1);
    if (e.code === 'Escape' || e.code === 'KeyP') pause();
  } else if (G.state === 'paused' && (e.code === 'KeyP')) resume();
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouseDown = aimHeld = false; if (G.state === 'playing') pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'playing') pause(); });
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) hadLock = true;
  else if (G.state === 'playing' && hadLock) pause();
});
addEventListener('mousemove', e => {
  if (G.state !== 'playing' || isTouch) return;
  if (Math.abs(e.movementX) > 250 || Math.abs(e.movementY) > 250) return; // ignore pointer-lock spikes
  const s = 0.0022 * settings.sens * (P.aiming ? 0.6 : 1);
  P.yaw -= e.movementX * s;
  P.pitch = clamp(P.pitch - e.movementY * s, -0.75, 0.5);
});
canvas.addEventListener('mousedown', e => {
  if (G.state !== 'playing') return;
  if (!document.pointerLockElement && !isTouch) lockPointer();
  if (e.button === 0) { mouseDown = true; firePressed = true; }
  if (e.button === 2) aimHeld = true;
});
addEventListener('mouseup', e => { if (e.button === 0) mouseDown = false; if (e.button === 2) aimHeld = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => { if (G.state === 'playing') cycleWeapon(e.deltaY > 0 ? 1 : -1); }, { passive: true });

// touch controls
const stick = { id: null, x: 0, y: 0, dx: 0, dy: 0 }, look = { id: null, x: 0, y: 0 };
let touchFire = false, touchAim = false;
canvas.addEventListener('touchstart', e => {
  for (const t of e.changedTouches) {
    if (t.clientX < innerWidth * 0.45 && stick.id === null) Object.assign(stick, { id: t.identifier, x: t.clientX, y: t.clientY, dx: 0, dy: 0 });
    else if (look.id === null) Object.assign(look, { id: t.identifier, x: t.clientX, y: t.clientY });
  }
  e.preventDefault();
}, { passive: false });
canvas.addEventListener('touchmove', e => {
  for (const t of e.changedTouches) {
    if (t.identifier === stick.id) {
      stick.dx = clamp((t.clientX - stick.x) / 50, -1, 1); stick.dy = clamp((t.clientY - stick.y) / 50, -1, 1);
      $('knob').style.transform = `translate(${stick.dx * 40}px,${stick.dy * 40}px)`;
    } else if (t.identifier === look.id && G.state === 'playing') {
      const s = 0.006 * settings.sens * (P.aiming ? 0.6 : 1);
      P.yaw -= (t.clientX - look.x) * s; P.pitch = clamp(P.pitch - (t.clientY - look.y) * s * 0.8, -0.75, 0.5);
      look.x = t.clientX; look.y = t.clientY;
    }
  }
  e.preventDefault();
}, { passive: false });
const endTouch = e => { for (const t of e.changedTouches) { if (t.identifier === stick.id) { stick.id = null; stick.dx = stick.dy = 0; $('knob').style.transform = ''; } if (t.identifier === look.id) look.id = null; } };
canvas.addEventListener('touchend', endTouch); canvas.addEventListener('touchcancel', endTouch);
const tbtn = (id, down, up) => { const el = $(id); el.addEventListener('touchstart', e => { e.preventDefault(); down(el); }, { passive: false }); el.addEventListener('touchend', e => { e.preventDefault(); if (up) up(el); }, { passive: false }); };
tbtn('tFire', () => { touchFire = true; firePressed = true; }, () => { touchFire = false; });
tbtn('tAim', el => { touchAim = !touchAim; el.classList.toggle('on', touchAim); });
tbtn('tRoll', () => { dodgePressed = true; });
tbtn('tReload', () => startReload());
tbtn('tSwap', () => cycleWeapon(1));
tbtn('tPause', () => pause());

// ---------- update: player ----------
const fwd = new THREE.Vector3(), right = new THREE.Vector3();
function updatePlayer(dt) {
  fwd.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)); right.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
  let ix = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + stick.dx;
  let iz = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - stick.dy;
  const il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; }
  P.aiming = aimHeld || touchAim;
  const sprint = (keys.ShiftLeft || keys.ShiftRight) && !P.aiming && iz > 0.3;
  const speed = P.aiming ? 3.6 : sprint ? 9.5 : 6.2;
  const wx = fwd.x * iz + right.x * ix, wz = fwd.z * iz + right.z * ix;
  if (dodgePressed && P.rollCd <= 0 && P.rollT <= 0) {
    if (Math.hypot(wx, wz) > 0.1) P.rollDir.set(wx, 0, wz).normalize(); else P.rollDir.copy(fwd);
    P.rollT = ROLL; P.rollCd = 0.85; P.inv = ROLL + 0.05; P.reloadT = P.reloadT > 0 ? P.reloadT : 0; A.roll();
  }
  dodgePressed = false;
  if (P.rollT > 0) {
    P.rollT -= dt;
    const k = 0.5 + P.rollT / ROLL;
    P.vel.set(P.rollDir.x * 12 * k, 0, P.rollDir.z * 12 * k);
  } else {
    P.vel.x = damp(P.vel.x, wx * speed, 14, dt); P.vel.z = damp(P.vel.z, wz * speed, 14, dt);
  }
  P.rollCd -= dt; P.inv -= dt;
  P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt;
  collide(P.pos, 0.42);
  P.y = damp(P.y, groundY(P.pos.x, P.pos.z), 20, dt); P.pos.y = 0;
  const sp = Math.hypot(P.vel.x, P.vel.z);
  P.walk += dt * sp * 1.7;
  if (sp > 1 && Math.floor(P.walk / Math.PI) !== P.stepPhase) { P.stepPhase = Math.floor(P.walk / Math.PI); A.step(Math.min(1, sp / 6)); }
  // weapon
  P.fireCd -= dt;
  if (P.reloadT > 0) {
    P.reloadT -= dt;
    if (P.reloadT <= 0) { P.reloadT = 0; const w = WEAPONS[P.cur], s = P.w[P.cur], take = Math.min(w.mag - s.mag, s.res); s.mag += take; s.res -= take; }
  }
  const w = WEAPONS[P.cur];
  if ((w.auto ? (mouseDown || touchFire) : firePressed) || (w.auto && firePressed)) tryFire();
  firePressed = false;
  P.bloom = Math.max(0, P.bloom - dt * 0.12);
  P.recoil = damp(P.recoil, 0, 10, dt);
  P.kick = damp(P.kick, 0, 14, dt);
  // pickups
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i], g = p.g.position; p.life -= dt; p.t += dt;
    const dx = P.pos.x - g.x, dz = P.pos.z - g.z, d = Math.hypot(dx, dz);
    if (d < 5) { g.x += dx / d * dt * 9; g.z += dz / d * dt * 9; }
    g.y = p.y0 + Math.sin(p.t * 3) * 0.12; p.g.rotation.y += dt * 2;
    if (p.life < 3) p.g.visible = Math.sin(p.t * 20) > 0;
    let take = d < 1.3;
    if (take && p.kind === 'health' && P.hp >= P.maxHp) take = false;
    if (take) {
      if (p.kind === 'health') { const h = Math.min(30, P.maxHp - P.hp); P.hp += h; popup(`+${Math.round(h)} health`, g, 'pick'); }
      else if (p.kind === 'ammo') { let msg = 'Ammo'; for (const k of ['viper', 'cannon']) if (P.w[k].owned) P.w[k].res = Math.min(WEAPONS[k].reserve, P.w[k].res + Math.ceil(WEAPONS[k].mag * 1.5)); popup(msg, g, 'pick'); }
      else { const a = p.amount || 25; G.cash += a; popup(`+$${a}`, g, 'pick'); }
      A.pickup(p.kind); burst(g, 0xffffff, 10, 3, 0.4, glints, 2);
    }
    if (take || p.life <= 0) { scene.remove(p.g); pickups.splice(i, 1); }
  }
}

// ---------- update: enemies ----------
function navGoal(ex, ez) {
  const px = P.pos.x, pz = P.pos.z;
  const rx = snapRoad(ex), rz = snapRoad(ez), prx = snapRoad(px), prz = snapRoad(pz);
  const onZ = Math.abs(ex - rx) < 6, onX = Math.abs(ez - rz) < 6;
  const pOnZ = Math.abs(px - prx) < 7, pOnX = Math.abs(pz - prz) < 7;
  if (onZ && pOnZ && rx === prx) return [px, pz];
  if (onX && pOnX && rz === prz) return [px, pz];
  if (onZ && onX) {
    const dx = prx - rx, dz = prz - rz;
    if (Math.abs(dx) >= Math.abs(dz) && dx !== 0) return [rx + Math.sign(dx) * BLOCK, rz];
    if (dz !== 0) return [rx, rz + Math.sign(dz) * BLOCK];
    return [px, pz];
  }
  const nextRoad = (v, dir) => { const list = dir > 0 ? ROADS.filter(r => r > v + 0.5) : ROADS.filter(r => r < v - 0.5).reverse(); return list.length ? list[0] : v; };
  if (onZ) return [rx, nextRoad(ez, Math.sign(pz - ez) || 1)];
  if (onX) return [nextRoad(ex, Math.sign(px - ex) || 1), rz];
  return Math.abs(ex - rx) < Math.abs(ez - rz) ? [rx, ez] : [ex, rz];
}
const ePos = new THREE.Vector3();
function enemyFire(e) {
  const t = e.t, from = e.muzzle.getWorldPosition(new THREE.Vector3());
  const d = Math.hypot(P.pos.x - e.pos.x, P.pos.z - e.pos.z), speed = t.pellets ? 30 : 38;
  const lead = clamp(0.25 + G.wave * 0.04, 0, 0.8) * d / speed;
  const target = new THREE.Vector3(P.pos.x + P.vel.x * lead, P.y + 1.05, P.pos.z + P.vel.z * lead);
  const base = target.sub(from).normalize();
  const acc = t.acc * Math.max(0.5, 1 - G.wave * 0.035) * (d > 20 ? 1.3 : 1);
  const dmg = t.dmg * (1 + G.wave * 0.05);
  for (let i = 0; i < (t.pellets || 1); i++) {
    const dir = base.clone(), s = t.pellets ? 0.09 : acc;
    dir.x += rand(-s, s); dir.y += rand(-s, s) * 0.6; dir.z += rand(-s, s); dir.normalize();
    spawnBullet(from, dir, speed, dmg, e.pos);
  }
  const f = enemyFlashes[eflI++ % enemyFlashes.length]; f.s.position.copy(from); f.s.scale.setScalar(t.pellets ? 1 : 0.6); f.s.material.rotation = rand(0, 6); f.s.visible = true; f.life = 0.06;
  smoke(from, 0.3, 0.6, 0.3);
  const sp = spatial(e.pos); A.gun(t.pellets ? 'shotgun' : 'enemy', sp.vol * 0.7, sp.pan);
  e.kick = 1;
}
function updateEnemy(e, dt) {
  const t = e.t;
  if (e.dead) {
    e.deadT += dt;
    e.g.rotation.x = Math.max(-Math.PI / 2, e.g.rotation.x - dt * (2 + e.deadT * 12));
    e.push.multiplyScalar(Math.pow(0.05, dt)); e.pos.x += e.push.x * dt; e.pos.z += e.push.z * dt;
    if (e.deadT > 2.4) e.pos.y -= dt * 0.8;
    return;
  }
  if (e.flash > 0) { e.flash -= dt; for (const m of e.mats) { m.emissive.setHex(0xffffff); m.emissiveIntensity = e.flash > 0 ? 0.8 : 0; } }
  if (e.hpShow > 0) { e.hpShow -= dt; e.hpBg.visible = e.hpFg.visible = true; e.hpFg.scale.x = 0.96 * Math.max(0, e.hp / e.maxHp); } else e.hpBg.visible = e.hpFg.visible = false;
  const dx = P.pos.x - e.pos.x, dz = P.pos.z - e.pos.z, dist = Math.hypot(dx, dz) || 0.01, ux = dx / dist, uz = dz / dist;
  e.losT -= dt;
  if (e.losT <= 0) {
    const was = e.los;
    e.los = segHit(e.pos.x, 1.6, e.pos.z, P.pos.x, 1.2, P.pos.z, 1.3) > 1;
    if (e.los && !was) e.cd = Math.max(e.cd, rand(0.5, 1));
    e.losT = rand(0.15, 0.3);
  }
  let mx = 0, mz = 0;
  e.strafeT -= dt;
  if (e.strafeT <= 0) { e.strafe = Math.random() < 0.2 ? 0 : Math.random() < 0.5 ? -1 : 1; e.strafeT = rand(1, 3); }
  if (P.dead) { mx = -ux; mz = -uz; }
  else if (!e.los && dist > 3) { const [gx, gz] = navGoal(e.pos.x, e.pos.z); mx = gx - e.pos.x; mz = gz - e.pos.z; const l = Math.hypot(mx, mz); if (l < 1) { mx = ux; mz = uz; } }
  else if (t.melee) { if (dist > 1.3) { mx = ux; mz = uz; mx += -uz * Math.sin(G.time * 2 + e.walk) * 0.4; mz += ux * Math.sin(G.time * 2 + e.walk) * 0.4; } }
  else {
    if (dist > t.range[1]) { mx = ux; mz = uz; } else if (dist < t.range[0]) { mx = -ux; mz = -uz; }
    mx += -uz * e.strafe * 0.8; mz += ux * e.strafe * 0.8;
  }
  if (e.unstick > 0) { e.unstick -= dt; mx += -uz * e.unstickDir * 1.5; mz += ux * e.unstickDir * 1.5; }
  // keep some space between enemies
  for (const o of enemies) {
    if (o === e || o.dead) continue;
    const ox = e.pos.x - o.pos.x, oz = e.pos.z - o.pos.z, od = Math.hypot(ox, oz);
    if (od < 1.4 && od > 0.001) { mx += ox / od * (1.4 - od) * 2; mz += oz / od * (1.4 - od) * 2; }
  }
  const ml = Math.hypot(mx, mz);
  if (ml > 1) { mx /= ml; mz /= ml; }
  const spd = t.speed * (1 + G.wave * 0.02) * (e.stun > 0 ? 0 : 1) * (t.melee && e.atk > 0 ? 0.3 : 1);
  e.stun -= dt;
  e.vel.x = damp(e.vel.x, mx * spd, 8, dt); e.vel.z = damp(e.vel.z, mz * spd, 8, dt);
  e.pos.x += (e.vel.x + e.push.x) * dt; e.pos.z += (e.vel.z + e.push.z) * dt;
  e.push.multiplyScalar(Math.pow(0.004, dt));
  collide(e.pos, 0.38 * t.scale);
  e.pos.y = damp(e.pos.y, groundY(e.pos.x, e.pos.z), 20, dt);
  // stuck detection
  e.stuck += dt;
  if (e.stuck > 1) { if (e.pos.distanceTo(e.lastP) < 0.6 && ml > 0.5) { e.unstick = 0.8; e.unstickDir = Math.random() < 0.5 ? -1 : 1; } e.lastP.copy(e.pos); e.stuck = 0; }
  const sp = Math.hypot(e.vel.x, e.vel.z);
  e.walk += dt * sp * 1.9;
  const face = e.los || dist < 12 ? Math.atan2(dx, dz) : Math.atan2(e.vel.x, e.vel.z);
  e.yaw = angDamp(e.yaw, face, 10, dt); e.g.rotation.y = e.yaw;
  const sw = Math.sin(e.walk) * 0.7 * Math.min(1, sp / 3);
  e.legs[0].rotation.x = sw; e.legs[1].rotation.x = -sw;
  e.rig.position.y = Math.abs(Math.sin(e.walk)) * 0.05 * Math.min(1, sp / 3);
  e.kick = damp(e.kick || 0, 0, 12, dt);
  // combat
  if (t.melee) {
    e.armL.rotation.x = -sw * 0.8;
    if (e.atk > 0) {
      e.atk -= dt;
      e.armR.rotation.x = e.atk > 0.15 ? damp(e.armR.rotation.x, -2.6, 20, dt) : damp(e.armR.rotation.x, -0.6, 30, dt);
      if (e.atk <= 0) { A.swing(); if (dist < 2.3 && !P.dead) hurt(t.dmg * (1 + G.wave * 0.05), e.pos); }
    } else {
      e.armR.rotation.x = damp(e.armR.rotation.x, -0.4 + sw * 0.5, 8, dt);
      e.cd -= dt;
      if (dist < 1.9 && e.cd <= 0 && !P.dead) { e.atk = 0.38; e.cd = 1.1; }
    }
    return;
  }
  const aimP = Math.atan2(P.y + 1.1 - (e.pos.y + 1.6 * t.scale), dist);
  const aiming = e.los && dist < t.range[1] + 16 && !P.dead;
  e.armR.rotation.x = damp(e.armR.rotation.x, aiming ? -Math.PI / 2 - aimP - e.kick * 0.4 : sw * 0.5, 10, dt);
  e.armL.rotation.x = damp(e.armL.rotation.x, aiming && t.pellets ? -Math.PI / 2 - aimP : -sw * 0.5, 10, dt);
  e.armL.rotation.z = aiming && t.pellets ? -0.5 : 0;
  if (e.burst > 0) { e.burstT -= dt; if (e.burstT <= 0) { e.burst--; e.burstT = 0.13; if (aiming) enemyFire(e); } return; }
  e.cd -= dt;
  if (aiming && e.cd <= 0) {
    const sc = Math.max(0.55, 1 - G.wave * 0.03);
    e.cd = rand(t.cd[0], t.cd[1]) * sc;
    if (t.burst) { e.burst = t.burst; e.burstT = 0; } else enemyFire(e);
  }
}

function updateBullets(dt) {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i], p = b.m.position;
    const ax = p.x, ay = p.y, az = p.z, bx = ax + b.v.x * dt, by = ay + b.v.y * dt, bz = az + b.v.z * dt;
    b.life -= dt;
    let dead = b.life <= 0 || by < 0;
    // player hit: closest approach of the segment to the gecko's body axis
    const sx = bx - ax, sz = bz - az, L2 = sx * sx + sz * sz || 1e-6;
    const tt = clamp(((P.pos.x - ax) * sx + (P.pos.z - az) * sz) / L2, 0, 1);
    const cx = ax + sx * tt, cz = az + sz * tt, cy = ay + (by - ay) * tt, cd = Math.hypot(cx - P.pos.x, cz - P.pos.z);
    const wall = segHit(ax, ay, az, bx, by, bz);
    if (!dead && cd < 0.42 && cy > P.y && cy < P.y + 1.9 && wall > tt) {
      if (P.inv > 0) { if (!b.dodged) { b.dodged = true; popup('Dodged', tmpV.set(P.pos.x, 2, P.pos.z), 'pick'); } }
      else { hurt(b.dmg, b.src); burst(tmpV.set(cx, cy, cz), 0xff6a4a, 6, 3, 0.3); dead = true; }
    }
    if (!dead && !b.whiz && cd < 1.8 && cd >= 0.42) { b.whiz = true; const s = spatial(p); A.whiz(s.pan); }
    if (!dead && wall <= 1) {
      const hp = tmpV.set(ax + (bx - ax) * wall, ay + (by - ay) * wall, az + (bz - az) * wall);
      burst(hp, 0xffb060, 5, 4, 0.25); dead = true;
    }
    if (dead) { scene.remove(b.m); bullets.splice(i, 1); } else p.set(bx, by, bz);
  }
}

// ---------- gecko pose ----------
function poseGecko(dt) {
  const gk = gecko, t = G.time;
  gk.root.position.set(P.pos.x, P.y, P.pos.z);
  const sp = Math.hypot(P.vel.x, P.vel.z), run = clamp(sp / 6, 0, 1.4);
  if (P.dead) {
    gk.rig.rotation.z = damp(gk.rig.rotation.z, Math.PI / 2, 6, dt); gk.rig.position.y = damp(gk.rig.position.y, 0.35, 6, dt);
    return;
  }
  if (P.rollT > 0) {
    gk.root.rotation.y = Math.atan2(P.rollDir.x, P.rollDir.z);
    gk.rig.rotation.x = (1 - P.rollT / ROLL) * Math.PI * 2; gk.rig.position.y = 0.6;
  } else {
    gk.root.rotation.y = angDamp(gk.root.rotation.y, P.yaw + Math.PI, 18, dt);
    const fwdSpeed = (P.vel.x * -Math.sin(P.yaw) + P.vel.z * -Math.cos(P.yaw));
    gk.rig.rotation.x = damp(gk.rig.rotation.x % (Math.PI * 2), fwdSpeed * 0.025, 10, dt);
    gk.rig.position.y = 0.95 + Math.abs(Math.sin(P.walk)) * 0.06 * run + Math.sin(t * 2) * 0.008;
  }
  gk.rig.rotation.z = 0;
  const sw = Math.sin(P.walk) * 0.75 * Math.min(1, run);
  gk.legs[0].rotation.x = sw; gk.legs[1].rotation.x = -sw;
  const pitch = P.pitch + P.recoil;
  const aimPose = G.state === 'playing' && (P.aiming || t - P.lastShot < 1.4 || P.reloadT > 0);
  if (P.reloadT > 0) { gk.armR.rotation.x = damp(gk.armR.rotation.x, 0.5, 12, dt); gk.armR.rotation.y = damp(gk.armR.rotation.y, 0.6, 12, dt); }
  else if (aimPose) { gk.armR.rotation.x = damp(gk.armR.rotation.x, -pitch - P.kick * 0.5, 25, dt); gk.armR.rotation.y = damp(gk.armR.rotation.y, 0.14, 20, dt); }
  else { gk.armR.rotation.x = damp(gk.armR.rotation.x, 0.85 - sw * 0.3, 8, dt); gk.armR.rotation.y = damp(gk.armR.rotation.y, 0.1, 8, dt); }
  if (aimPose && P.reloadT <= 0 && (P.aiming || P.cur !== 'pistol')) { gk.armL.rotation.x = damp(gk.armL.rotation.x, -pitch, 20, dt); gk.armL.rotation.y = damp(gk.armL.rotation.y, -0.62, 20, dt); }
  else if (P.reloadT > 0) { gk.armL.rotation.x = damp(gk.armL.rotation.x, 0.3, 12, dt); gk.armL.rotation.y = damp(gk.armL.rotation.y, -0.7, 12, dt); }
  else { gk.armL.rotation.x = damp(gk.armL.rotation.x, 0.9 + sw * 0.4, 8, dt); gk.armL.rotation.y = damp(gk.armL.rotation.y, 0, 8, dt); }
  const idle = G.state === 'title';
  gk.head.rotation.x = damp(gk.head.rotation.x, idle ? Math.sin(t * 0.7) * 0.08 : -P.pitch * 0.5, 8, dt);
  gk.head.rotation.y = damp(gk.head.rotation.y, idle ? Math.sin(t * 0.45) * 0.5 : 0, 4, dt);
  for (let i = 0; i < gk.tail.length; i++) {
    const s = gk.tail[i];
    s.rotation.y = Math.sin(t * (2 + run * 4) - i * 0.55) * (0.07 + run * 0.06);
    s.rotation.x = s.userData.rx + (i > 0 ? Math.sin(t * 1.5 - i * 0.4) * 0.02 : 0);
  }
}

// ---------- camera ----------
function updateCamera(dt) {
  if (G.state === 'title' || G.state === 'loading') {
    cam.orbit += dt * 0.16;
    const a = cam.orbit + P.yaw + Math.PI, r = 4.6;
    camera.position.set(P.pos.x + Math.sin(a) * r, 1.9 + Math.sin(cam.orbit * 0.7) * 0.3, P.pos.z + Math.cos(a) * r);
    camera.lookAt(P.pos.x, 1.35, P.pos.z);
    if (innerWidth > 700) camera.rotateY(0.38);
    camera.fov = damp(camera.fov, 55, 4, dt); camera.updateProjectionMatrix();
    return;
  }
  const aim = P.aiming && G.state === 'playing';
  const sprinting = Math.hypot(P.vel.x, P.vel.z) > 8;
  cam.dist = damp(cam.dist, aim ? 2.5 : 4.4, 10, dt);
  cam.side = damp(cam.side, aim ? 0.72 : 0.95, 10, dt);
  camera.fov = damp(camera.fov, aim ? 46 : sprinting ? 72 : 65, 8, dt); camera.updateProjectionMatrix();
  const pitch = P.pitch + P.recoil, cp = Math.cos(pitch);
  const fx = -Math.sin(P.yaw) * cp, fy = Math.sin(pitch), fz = -Math.cos(P.yaw) * cp;
  const rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
  const px = P.pos.x + rx * cam.side, py = P.y + 1.95, pz = P.pos.z + rz * cam.side;
  let cx = px - fx * cam.dist, cy = py + 0.35 - fy * cam.dist * 0.75, cz = pz - fz * cam.dist;
  cy = Math.max(P.y + 0.6, cy);
  const hit = segHit(px, py, pz, cx, cy, cz);
  if (hit < 1) { const k = Math.max(0, hit - 0.08); cx = px + (cx - px) * k; cy = py + (cy - py) * k; cz = pz + (cz - pz) * k; }
  const sh = cam.shake; cam.shake = damp(cam.shake, 0, 7, dt);
  camera.position.set(cx + rand(-sh, sh) * 0.3, cy + rand(-sh, sh) * 0.3, cz + rand(-sh, sh) * 0.3);
  camera.lookAt(px + fx * 30, py + fy * 30, pz + fz * 30);
}

// ---------- world animation ----------
let lampT = 0;
function updateWorld(dt, rdt) {
  sky.position.copy(camera.position);
  moon.position.set(P.pos.x - 30, 60, P.pos.z - 40); moon.target.position.copy(P.pos);
  fill.position.set(P.pos.x, P.y + 3.2, P.pos.z + 0.5);
  lampT -= rdt;
  if (lampT <= 0) {
    lampT = 0.3;
    const sorted = lamps.map(l => [l, (l.x - P.pos.x) ** 2 + (l.z - P.pos.z) ** 2]).sort((a, b) => a[1] - b[1]);
    lampLights.forEach((L, i) => { const l = sorted[i][0]; L.position.set(l.x, l.y, l.z); });
  }
  if (blinkMat) blinkMat.color.setScalar(Math.sin(G.time * 3) > 0.3 ? 1 : 0.15);
  for (const s of signs) {
    s.t += rdt;
    if (s.flick) { const on = Math.sin(s.t * 13) + Math.sin(s.t * 3.1) > -1.2; s.m.material.opacity = on ? 1 : 0.15; s.halo.material.opacity = on ? 0.32 : 0.04; }
  }
  if (flashSprite.visible) { flashSprite.userData.t -= dt; if (flashSprite.userData.t <= 0) flashSprite.visible = false; }
  muzzleLight.intensity = damp(muzzleLight.intensity, 0, 30, rdt);
  for (const f of enemyFlashes) if (f.s.visible) { f.life -= dt; if (f.life <= 0) f.s.visible = false; }
  for (let i = tracers.length - 1; i >= 0; i--) { const o = tracers[i]; o.life -= dt; o.m.material.opacity = Math.max(0, o.life / o.max) * 0.9; if (o.life <= 0) { scene.remove(o.m); o.m.material.dispose(); tracers.splice(i, 1); } }
  for (const o of smokePool) { if (!o.s.visible) continue; o.life -= dt; const k = o.life / o.max; o.s.material.opacity = o.op * k; o.s.scale.setScalar(o.grow * (1.1 - k * 0.6)); o.s.position.y += dt * 0.5; if (o.life <= 0) o.s.visible = false; }
  for (const c of casings) {
    if (!c.m.visible) continue;
    c.life -= dt; c.v.y -= 15 * dt; c.m.position.addScaledVector(c.v, dt);
    c.m.rotation.x += c.spin.x * dt; c.m.rotation.y += c.spin.y * dt; c.m.rotation.z += c.spin.z * dt;
    const gy = groundY(c.m.position.x, c.m.position.z) + 0.015;
    if (c.m.position.y < gy) { c.m.position.y = gy; c.v.y *= -0.35; c.v.x *= 0.5; c.v.z *= 0.5; c.spin.multiplyScalar(0.5); if (!c.bounced && A.ctx) { c.bounced = true; A.tone(A.now(), 0.05, rand(3800, 5200), 3000, 0.03, 'triangle'); } }
    if (c.life <= 0) c.m.visible = false;
  }
  sparks.update(dt); glints.update(dt);
}

// ---------- main loop ----------
let last = performance.now(), perfAcc = 0, perfN = 0, perfT = 0;
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);
function frame(now) {
  requestAnimationFrame(frame);
  const rdt = Math.min(0.05, (now - last) / 1000); last = now;
  // adaptive resolution
  perfAcc += rdt; perfN++; perfT += rdt;
  if (perfT > 3) { const avg = perfAcc / perfN; if (avg > 0.024 && pixelRatio > 0.75) { pixelRatio = Math.max(0.75, pixelRatio - 0.25); renderer.setPixelRatio(pixelRatio); resize(); } perfAcc = perfN = perfT = 0; }
  let scale = 1;
  if (G.slowT > 0) { G.slowT -= rdt; scale = 0.3; }
  const dt = rdt * scale;
  const live = G.state === 'playing' || G.state === 'dying';
  if (live || G.state === 'title') G.time += dt;
  if (G.state === 'playing') {
    updatePlayer(dt);
    if (G.queue.length && G.spawnT <= 0 && enemies.filter(e => !e.dead).length < G.maxAlive) { spawnEnemy(G.queue.shift()); G.spawnT = rand(0.5, 1.4); }
    G.spawnT -= dt;
    G.comboT -= dt; if (G.comboT <= 0) G.combo = 1;
    if (!G.queue.length && !enemies.some(e => !e.dead)) {
      if (G.clearT === 0) { G.clearT = 2.2; const bonus = 100 + G.wave * 25; G.cash += bonus; banner('Street cleared', `+$${bonus} bonus`); A.stinger(true); }
      G.clearT -= dt; if (G.clearT <= 0.0001) openShop();
    }
  } else if (G.state === 'dying') { P.vel.multiplyScalar(0.9); }
  if (live) {
    for (const e of enemies) updateEnemy(e, dt);
    for (let i = enemies.length - 1; i >= 0; i--) if (enemies[i].dead && enemies[i].deadT > 3.6) { scene.remove(enemies[i].g); enemies.splice(i, 1); }
    updateBullets(dt);
  }
  poseGecko(rdt * (G.state === 'paused' || G.state === 'shop' ? 0 : scale) || 0.0001);
  updateCamera(rdt);
  updateWorld(live ? dt : rdt * 0.5, rdt);
  if (G.state === 'playing' || G.state === 'dying') { updateHUD(); drawMap(); updatePopups(rdt); }
  renderer.render(scene, camera);
}

// ---------- boot ----------
const fontReady = document.fonts && document.fonts.load ? Promise.race([document.fonts.load('80px Bungee'), new Promise(r => setTimeout(r, 1500))]) : Promise.resolve();
fontReady.catch(() => {}).then(() => {
  buildCity();
  resetGame(); resize();
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ best }));
  const start = d => { if (d && d.best > best) best = d.best; toTitle(); };
  if (hot && hot.ready) hot.ready(start); else start(hot && hot.data ? hot.data : {});
  requestAnimationFrame(frame);
});
}
