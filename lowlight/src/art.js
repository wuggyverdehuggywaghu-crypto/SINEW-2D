// Everything visible is built here from code: textures, props and creatures.
import * as THREE from 'three';
import { T, WALL_H, rng } from './world.js';

function canvasTexture(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
function speckle(g, s, R, n, a) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = R() < 0.5 ? `rgba(0,0,0,${a * R()})` : `rgba(190,235,225,${a * 0.5 * R()})`;
    g.fillRect(R() * s, R() * s, 1 + R() * 4, 1 + R() * 4);
  }
}

let mats;
function materials() {
  if (mats) return mats;
  const R = rng(7);
  // Shelves of waterlogged ledgers.
  const shelf = canvasTexture(256, (g, s) => {
    g.fillStyle = '#1d2a2d'; g.fillRect(0, 0, s, s);
    const hues = ['#5c7f7b', '#7d6a4b', '#46626e', '#83503f', '#8b8765', '#3e5650'];
    for (let r = 0; r < 4; r++) {
      const top = r * 64 + 8;
      for (let x = 6; x < s - 10;) {
        const w = 7 + R() * 12, h = 36 + R() * 14;
        if (R() < 0.1) { x += w; continue; }
        g.fillStyle = hues[Math.floor(R() * hues.length)];
        g.fillRect(x, top + 50 - h, w - 1, h);
        g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x + w - 3, top + 50 - h, 2, h);
        g.fillStyle = 'rgba(240,220,160,.4)'; g.fillRect(x + 2, top + 58 - h, w - 6, 2);
        x += w;
      }
      g.fillStyle = '#5a4a38'; g.fillRect(0, top + 50, s, 6);
    }
    g.fillStyle = '#4a3d30'; g.fillRect(0, 0, 6, s); g.fillRect(s - 6, 0, 6, s);
    speckle(g, s, R, 1200, 0.25);
    const damp = g.createLinearGradient(0, s * 0.55, 0, s);
    damp.addColorStop(0, 'rgba(10,40,42,0)'); damp.addColorStop(1, 'rgba(8,34,36,.85)');
    g.fillStyle = damp; g.fillRect(0, 0, s, s);
  });
  const tiles = canvasTexture(256, (g, s) => {
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const l = 24 + R() * 9 + ((x + y) % 2) * 7;
      g.fillStyle = `hsl(178 18% ${l}%)`; g.fillRect(x * 64, y * 64, 63, 63);
    }
    speckle(g, s, R, 1500, 0.3);
  });
  const plaster = canvasTexture(256, (g, s) => {
    g.fillStyle = '#26373a'; g.fillRect(0, 0, s, s);
    speckle(g, s, R, 1600, 0.25);
    g.fillStyle = '#17272a'; g.fillRect(0, 0, s, 12); g.fillRect(0, 0, 12, s);
  });
  const lam = (o) => new THREE.MeshLambertMaterial(o);
  mats = {
    shelf: lam({ map: shelf }), tiles, plaster,
    brass: lam({ color: 0xb98a3c }), iron: lam({ color: 0x3a4a4e }), wood: lam({ color: 0x6b4f35 }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffc766 }), dark: lam({ color: 0x0f1416 }),
    ember: new THREE.MeshBasicMaterial({ color: 0xff8a3a }), oil: lam({ color: 0x3f9c8c, emissive: 0x12443c }),
    hush: lam({ color: 0x9fb0a6, emissive: 0x0a0f0d }), gill: lam({ color: 0x7a2f3a, emissive: 0x2a0a10 }),
    wing: lam({ color: 0x8c7b9c, emissive: 0x120d1a, side: THREE.DoubleSide }), fur: lam({ color: 0x453a55 }),
    eye: new THREE.MeshBasicMaterial({ color: 0xffe9b0 }),
    glassA: lam({ color: 0x4fd0d8, emissive: 0x0c4248, transparent: true, opacity: 0.75, flatShading: true }),
    glassB: lam({ color: 0xd45a7a, emissive: 0x4a1022, transparent: true, opacity: 0.75, flatShading: true }),
  };
  return mats;
}

const mesh = (geo, mat, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
};
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (a, b, h, n = 10) => new THREE.CylinderGeometry(a, b, h, n);
const ball = (r, n = 10) => new THREE.SphereGeometry(r, n, Math.max(6, n - 2));

// Pale blocks with a bold band; tinted per wall by the map's quarter colours.
function daylight(theme) {
  const R = rng(5);
  const wall = canvasTexture(256, (g, s) => {
    g.fillStyle = '#f2ede0'; g.fillRect(0, 0, s, s);
    for (let r = 0; r < 8; r++) for (let x = -1; x < 4; x++) {
      const l = 82 + R() * 12;
      g.fillStyle = `hsl(42 14% ${l}%)`; g.fillRect(x * 64 + (r % 2) * 32 + 1, r * 32 + 1, 62, 30);
    }
    g.fillStyle = 'rgba(40,40,50,.55)'; g.fillRect(0, s - 26, s, 26);
    g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(0, 74, s, 12);
  });
  const floor = canvasTexture(128, (g, s) => {
    g.fillStyle = theme.floor[0]; g.fillRect(0, 0, s, s);
    g.fillStyle = theme.floor[1]; g.fillRect(0, 0, s / 2, s / 2); g.fillRect(s / 2, s / 2, s / 2, s / 2);
    speckle(g, s, R, 160, 0.12);
  });
  return { wall: new THREE.MeshLambertMaterial({ map: wall }), floor };
}

export function buildLevel(map) {
  const M = materials(), g = new THREE.Group(), day = map.theme && daylight(map.theme);
  const walls = [];
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
    if (map.isOpen(x, y)) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => map.isOpen(x + a, y + b))) walls.push([x, y]);
  }
  const inst = new THREE.InstancedMesh(box(T, WALL_H, T), day ? day.wall : M.shelf, walls.length);
  const mx = new THREE.Matrix4();
  walls.forEach(([x, y], i) => {
    const [wx, wz] = map.centre(x, y);
    inst.setMatrixAt(i, mx.makeTranslation(wx, WALL_H / 2, wz));
  });
  if (day) walls.forEach(([x, y], i) => {
    const q = (x > map.w / 2 ? 1 : 0) + (y > map.h / 2 ? 2 : 0);
    inst.setColorAt(i, new THREE.Color(map.theme.walls[q]));
  });
  inst.computeBoundingSphere();
  g.add(inst);
  const W = map.w * T, H = map.h * T;
  for (const [tex, y, rot] of day ? [[day.floor, 0, -1]] : [[M.tiles, 0, -1], [M.plaster, WALL_H, 1]]) {
    const map2 = tex.clone();
    map2.repeat.set(map.w, map.h);
    const p = mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshLambertMaterial({ map: map2 }), W / 2, y, H / 2);
    p.rotation.x = (rot * Math.PI) / 2;
    g.add(p);
  }
  return g;
}

export function makeLift() {
  const M = materials(), g = new THREE.Group();
  g.add(mesh(cyl(1.3, 1.4, 0.12, 8), M.iron, 0, 0.06, 0));
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    g.add(mesh(cyl(0.05, 0.05, WALL_H, 6), M.brass, Math.cos(a) * 1.2, WALL_H / 2, Math.sin(a) * 1.2));
  }
  const ring = mesh(new THREE.TorusGeometry(1.2, 0.05, 6, 24), M.glow, 0, WALL_H - 0.35, 0);
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  const light = new THREE.PointLight(0xffb85c, 14, 11, 1.6);
  light.position.y = 2.6;
  g.add(light);
  return g;
}

export function makeBench() {
  const M = materials(), g = new THREE.Group();
  g.add(mesh(box(2.4, 0.12, 0.9), M.wood, 0, 0.95, 0));
  for (const x of [-1.05, 1.05]) g.add(mesh(box(0.12, 0.95, 0.8), M.iron, x, 0.47, 0));
  g.add(mesh(box(2.4, 1.1, 0.08), M.iron, 0, 1.7, -0.4));
  for (let i = 0; i < 5; i++) g.add(mesh(cyl(0.05 + i * 0.012, 0.05, 0.35, 6), M.brass, -0.9 + i * 0.45, 1.75, -0.3));
  g.add(mesh(ball(0.12), M.glow, 0.85, 1.14, 0.1));
  return g;
}

export function makeLedger() {
  const M = materials(), g = new THREE.Group();
  g.add(mesh(cyl(0.12, 0.3, 1, 8), M.brass, 0, 0.5, 0));
  const b = mesh(box(0.8, 0.08, 0.6), M.wood, 0, 1.08, 0);
  const p = mesh(box(0.72, 0.03, 0.52), new THREE.MeshLambertMaterial({ color: 0xd8cda8 }), 0, 1.14, 0);
  b.rotation.x = p.rotation.x = 0.3;
  g.add(b, p);
  return g;
}

export function makeEmber(value) {
  const M = materials(), g = new THREE.Group(), s = 0.11 + Math.min(value, 60) * 0.0022;
  g.add(mesh(new THREE.OctahedronGeometry(s), M.ember, 0, 0.55, 0));
  const cage = mesh(new THREE.IcosahedronGeometry(s * 1.7), new THREE.MeshBasicMaterial({ color: 0xb98a3c, wireframe: true }), 0, 0.55, 0);
  g.add(cage);
  return g;
}

export function makeOil() {
  const M = materials(), g = new THREE.Group();
  g.add(mesh(cyl(0.2, 0.24, 0.42, 10), M.oil, 0, 0.21, 0), mesh(cyl(0.04, 0.07, 0.22, 8), M.brass, 0.05, 0.52, 0));
  const h = mesh(new THREE.TorusGeometry(0.13, 0.025, 6, 12), M.brass, -0.22, 0.26, 0);
  g.add(h);
  return g;
}

// Every ape shares this legless build: big arms, a crested head, and a body
// that tapers to a brass spinning-top point. They walk on their knuckles.
export const FURS = { moss: 0x5f8a5a, rust: 0xa8573a, slate: 0x5a7391, plum: 0x7d5690, bone: 0xc9bfa2 };

function ape({ fur, skin, trim, crest = 5, faceless = false }) {
  const M = materials(), g = new THREE.Group(), body = new THREE.Group();
  const chest = mesh(ball(0.44, 12), fur, 0, 0.98, 0);
  chest.scale.set(1.15, 0.95, 0.8);
  const waist = mesh(new THREE.ConeGeometry(0.36, 0.62, 10), fur, 0, 0.56, 0.02);
  waist.rotation.x = Math.PI;
  const band = mesh(new THREE.TorusGeometry(0.25, 0.045, 6, 16), trim, 0, 0.58, 0.02);
  band.rotation.x = Math.PI / 2;
  const tip = mesh(new THREE.ConeGeometry(0.1, 0.22, 8), trim, 0, 0.22, 0.02);
  tip.rotation.x = Math.PI;
  body.add(chest, waist, band, tip);

  const head = new THREE.Group();
  head.position.set(0, 1.5, -0.16);
  const skull = mesh(ball(0.25, 12), fur);
  skull.scale.set(0.9, 1.1, 1);
  const muzzle = mesh(ball(0.16, 10), skin, 0, -0.09, -0.19);
  muzzle.scale.set(1.15, 0.8, 0.8);
  head.add(skull, muzzle);
  if (!faceless) {
    const brow = mesh(box(0.34, 0.06, 0.1), fur, 0, 0.1, -0.21);
    head.add(brow);
    for (const s of [-1, 1]) head.add(mesh(ball(0.035, 8), M.eye, s * 0.09, 0.03, -0.235));
  }
  for (let i = 0; i < crest; i++) {
    const c = mesh(new THREE.ConeGeometry(0.05, 0.2 - Math.abs(i - 1.5) * 0.025, 5), trim, 0, 0.29 - i * i * 0.012, -0.1 + i * 0.085);
    c.rotation.x = -0.3 + i * 0.28;
    head.add(c);
  }
  body.add(head);

  const arms = [-1, 1].map((s) => {
    const a = new THREE.Group();
    a.position.set(s * 0.52, 1.18, -0.04);
    a.add(mesh(ball(0.19, 10), fur));
    const upper = mesh(cyl(0.13, 0.11, 0.5, 8), fur, s * 0.05, -0.28, 0);
    const fore = mesh(cyl(0.12, 0.19, 0.52, 8), fur, s * 0.07, -0.72, -0.03);
    const cuff = mesh(cyl(0.2, 0.2, 0.07, 10), trim, s * 0.07, -0.94, -0.03);
    const fist = mesh(ball(0.17, 10), skin, s * 0.07, -1.03, -0.06);
    fist.scale.set(1, 0.8, 1.15);
    a.add(upper, fore, cuff, fist);
    body.add(a);
    return a;
  });
  g.add(body);
  Object.assign(g, { body, head, arms });
  // v is ground speed in metres per second.
  g.animate = (t, v) => {
    const k = Math.min(v / 4, 1), p = t * (2.2 + v * 1.5);
    arms.forEach((a, i) => { a.rotation.x = Math.sin(p + i * Math.PI) * (0.05 + k * 0.6); });
    body.position.y = Math.abs(Math.cos(p)) * 0.12 * k + Math.sin(t * 1.7) * 0.012;
    body.rotation.z = Math.sin(p) * 0.07 * k;
    body.rotation.x = -0.16 * k;
    head.rotation.y = Math.sin(t * 0.8) * 0.3 * (1 - k);
  };
  return g;
}

export function makePlayerApe(furName) {
  const M = materials();
  const fur = new THREE.MeshLambertMaterial({ color: FURS[furName] ?? FURS.moss });
  const g = ape({ fur, skin: M.iron, trim: M.brass });
  g.flame = mesh(ball(0.1, 10), M.glow.clone(), 0, 1.02, -0.36);
  const ring = mesh(new THREE.TorusGeometry(0.13, 0.025, 6, 16), M.brass, 0, 1.02, -0.36);
  g.body.add(g.flame, ring);
  return g;
}

// The Hush: a pale, faceless ape. It cannot see, only listen through its gills.
function hush() {
  const M = materials(), g = ape({ fur: M.hush, skin: M.hush, trim: M.gill, crest: 0, faceless: true });
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const fan = mesh(new THREE.ConeGeometry(0.15, 0.44 - i * 0.07, 5), M.gill, s * (0.27 + i * 0.03), 0.12 - i * 0.13, i * 0.08);
    fan.rotation.z = -s * 1.2;
    fan.scale.z = 0.25;
    g.head.add(fan);
  }
  g.scale.setScalar(1.3);
  return g;
}

// The Vesper: a moth-winged ape that wants your lamp.
function vesper() {
  const M = materials(), g = ape({ fur: M.fur, skin: M.wing, trim: M.wing, crest: 0 });
  for (const s of [-1, 1]) {
    const f = mesh(cyl(0.012, 0.03, 0.5, 5), M.wing, s * 0.15, 0.42, -0.1);
    f.rotation.z = -s * 0.5;
    g.head.add(f, mesh(ball(0.075, 8), M.eye, s * 0.11, 0.05, -0.21));
  }
  const shape = new THREE.Shape([[0, 0], [1.15, 0.75], [1.35, 0.25], [0.95, -0.15], [1.05, -0.8], [0.6, -0.95], [0, -0.25]].map((p) => new THREE.Vector2(...p)));
  const wings = [-1, 1].map((s) => {
    const w = new THREE.Group(), m = mesh(new THREE.ShapeGeometry(shape), M.wing);
    m.scale.x = s;
    w.position.set(0, 1.2, 0.3);
    w.add(m, mesh(new THREE.CircleGeometry(0.13, 12), new THREE.MeshBasicMaterial({ color: 0xd98b3f, side: THREE.DoubleSide }), s * 0.95, 0.3, -0.02));
    g.body.add(w);
    return w;
  });
  g.wings = wings;
  const gait = g.animate;
  g.animate = (t, v) => {
    gait(t, v);
    wings.forEach((w, i) => { w.rotation.y = (i ? 1 : -1) * (-0.35 - Math.sin(t * (5 + v * 3)) * 0.4); });
  };
  return g;
}

// The Pane: an ape of broken window glass that only holds together in the dark.
function pane() {
  const M = materials(), g = ape({ fur: M.glassA, skin: M.glassB, trim: M.glassB, crest: 4 });
  const R = rng(31), gait = g.animate;
  const shards = Array.from({ length: 12 }, () => {
    const s = mesh(new THREE.TetrahedronGeometry(0.16 + R() * 0.16), R() < 0.6 ? M.glassA : M.glassB);
    s.userData = { a: R() * 6.28, y: 0.4 + R() * 1.3, r: 0.4 + R() * 0.25 };
    s.scale.z = 0.25;
    g.add(s);
    return s;
  });
  g.scatter = 0;
  g.animate = (t, v) => {
    gait(t, v);
    shards.forEach((s) => {
      const u = s.userData, r = u.r + g.scatter * 0.9, a = u.a + t * 0.4;
      s.position.set(Math.cos(a) * r, u.y, Math.sin(a) * r);
      s.rotation.set(a, a * 2, 0);
    });
    g.body.scale.setScalar(1 - g.scatter * 0.35);
  };
  return g;
}

export const makeCreature = (kind) => ({ hush, vesper, pane })[kind]();

// First-person forearms. Coloured very dark because the lamp sits right beside them.
export function makeHands(furName, bright = false) {
  const dim = (c, k) => new THREE.MeshLambertMaterial({ color: new THREE.Color(c).multiplyScalar(bright ? 0.9 : k) });
  const fur = dim(FURS[furName] ?? FURS.moss, 0.12), skin = dim(0x4b5d62, 0.12), brass = dim(0xb98a3c, 0.16);
  return [-1, 1].map((s) => {
    const a = new THREE.Group(), fore = mesh(cyl(0.1, 0.065, 0.5, 10), fur, 0, 0, 0.25);
    fore.rotation.x = -Math.PI / 2;
    const cuff = mesh(cyl(0.108, 0.108, 0.05, 12), brass);
    cuff.rotation.x = Math.PI / 2;
    const fist = mesh(ball(0.095, 12), skin, 0, -0.01, -0.09);
    fist.scale.set(1.05, 0.85, 1.1);
    a.add(fore, cuff, fist);
    for (let i = 0; i < 4; i++) a.add(mesh(ball(0.032, 8), skin, -0.066 + i * 0.044, 0.02, -0.175));
    a.add(mesh(ball(0.036, 8), skin, -s * 0.095, -0.02, -0.1));
    a.position.set(s * 0.36, -0.42, -0.72);
    return a;
  });
}

// A valve and its beacon, tall enough to see over the walls.
export function makeValve() {
  const M = materials(), g = new THREE.Group();
  const beam = new THREE.MeshBasicMaterial({ color: 0xff4d3d, transparent: true, opacity: 0.35, depthWrite: false, fog: false });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xff4d3d });
  g.add(mesh(cyl(0.22, 0.32, 0.9, 10), M.iron, 0, 0.45, 0));
  g.wheel = mesh(new THREE.TorusGeometry(0.36, 0.06, 8, 18), M.brass, 0, 1.05, 0);
  g.wheel.rotation.x = Math.PI / 2;
  g.add(g.wheel, mesh(ball(0.13), lampMat, 0, 1.1, 0), mesh(cyl(0.16, 0.16, 12, 8), beam, 0, 7.2, 0));
  g.setDone = () => { beam.color.set(0x35c46a); lampMat.color.set(0x35c46a); };
  return g;
}

export function makeGate() {
  const g = new THREE.Group(), door = new THREE.MeshLambertMaterial({ color: 0x31434a });
  const beam = new THREE.MeshBasicMaterial({ color: 0x35c46a, transparent: true, opacity: 0.35, depthWrite: false, fog: false });
  g.door = mesh(box(T * 1.03, WALL_H, T * 1.03), door, 0, WALL_H / 2, 0);
  for (let i = 0; i < 3; i++) g.door.add(mesh(box(T * 1.06, 0.18, T * 1.06), materials().brass, 0, -1 + i, 0));
  g.beam = mesh(cyl(0.8, 0.8, 14, 12), beam, 0, 7, 0);
  g.beam.visible = false;
  g.add(g.door, g.beam);
  return g;
}
