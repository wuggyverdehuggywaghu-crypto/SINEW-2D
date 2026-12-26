import * as THREE from 'three';
import { T, WALL_H, makeArchive, makeLampHouse } from './world.js';
import { MAPS, loadMap } from './maps.js';
import * as art from './art.js';
import { sfx, unlock, setVolume, setDrone, suspend } from './audio.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- save ----------
const KEY = 'lowlight.save.v1';
const NEW_RUN = { coins: 0, shift: 1, round: 1, deepest: 1, up: { oil: 0, arms: 0, bag: 0, glass: 0 } };
const PREFS = { fur: 'moss', sens: 1, vol: 0.8, quality: 1.5, third: false, best: 0, seen: false, seenRun: false, map: 'canal', role: 'random', escapes: 0, catches: 0 };
const fresh = () => ({ ...NEW_RUN, up: { ...NEW_RUN.up } });
let save = { ...PREFS, ...fresh() };
try {
  const s = JSON.parse(localStorage.getItem(KEY));
  if (s) save = { ...save, ...s, up: { ...save.up, ...s.up } };
} catch { /* unreadable or blocked storage: start fresh */ }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* private mode */ } };

const tithe = () => Math.round((140 * 1.4 ** (save.round - 1)) / 10) * 10;
const SHOP = {
  oil: { name: 'Deeper oil tank', note: '+30% lamp time', cost: 70, max: 4 },
  arms: { name: 'Sprung shoulders', note: 'Faster, longer sprints', cost: 90, max: 4 },
  bag: { name: 'Wider satchel', note: '+1 ember slot', cost: 80, max: 4 },
  glass: { name: 'Thicker chest glass', note: '+1 hit survived', cost: 160, max: 2 },
};
const price = (k) => Math.round(SHOP[k].cost * 1.6 ** save.up[k]);

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05090a);
scene.fog = new THREE.FogExp2(0x05090a, 0.075);
const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 70);
camera.rotation.order = 'YXZ';
scene.add(camera);
const ambient = new THREE.HemisphereLight(0x8fc4c8, 0x1a2624, 0.35);
scene.add(ambient);
const sun = new THREE.DirectionalLight(0xfff1d6, 0);
sun.position.set(0.5, 1, 0.8);
scene.add(sun);
const glow = new THREE.PointLight(0xffc27a, 0, 15, 1.5);
const beam = new THREE.SpotLight(0xffd9a0, 0, 24, 0.62, 0.7, 1.3);
beam.target.position.set(0, -0.1, -4);
camera.add(glow, beam, beam.target);
glow.position.set(0, -0.1, 0.35);
beam.position.set(0, 0, 0.35);

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, save.quality));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w < h ? 84 : 70;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

// ---------- state ----------
const G = {
  mode: 'title', map: null, level: null, t: 0, items: [], foes: [], depth: 1, stash: 0, bag: [], clock: 0, late: false,
  p: { x: 0, y: 0, z: 0, vy: 0, yaw: 0, pitch: 0, air: false, kicks: 0 },
  lamp: true, oil: 1, stam: 1, winded: false, glass: 2, safeFor: 0, stride: 0, speed: 0, heart: 0, shake: 0, target: null,
};
const maxGlass = () => 2 + save.up.glass;
const slots = () => 4 + save.up.bag;
let hands = [], avatar = null;

function dressPlayer(monster = null) {
  hands.forEach((h) => camera.remove(h));
  hands = art.makeHands(save.fur, G.mode === 'chase');
  camera.add(...hands);
  if (avatar) scene.remove(avatar);
  avatar = monster ? art.makeCreature(monster) : art.makePlayerApe(save.fur);
  scene.add(avatar);
}

function loadLevel(map) {
  if (G.level) {
    scene.remove(G.level);
    G.level.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); });
  }
  G.map = map;
  ambient.color.set(map.theme ? 0xffffff : 0x8fc4c8);
  ambient.groundColor.set(map.theme ? 0xd8d2c4 : 0x1a2624);
  sun.intensity = map.theme ? 1.6 : 0;
  G.level = art.buildLevel(map);
  const sky = map.theme?.sky ?? 0x05090a;
  scene.background.set(sky);
  scene.fog.color.set(sky);
  scene.fog.density = map.theme ? 0.012 : 0.06;
  G.known = new Uint8Array(map.w * map.h).fill(map.theme ? 1 : 0);
  scene.add(G.level);
  G.items = [];
  G.foes = [];
  const [x, z] = map.centre(...map.start);
  Object.assign(G.p, { x, y: 0, z, vy: 0, pitch: 0, air: false, kicks: 0 });
  Object.assign(G, { speed: 0, target: null, stam: 1, winded: false, safeFor: 0 });
}
function place(kind, obj, x, z, extra = {}) {
  obj.position.set(x, 0, z);
  G.level.add(obj);
  const it = { kind, obj, x, z, reach: 2.1, ...extra };
  G.items.push(it);
  return it;
}

function enterHouse() {
  loadLevel(makeLampHouse());
  const c = (x, y) => G.map.centre(x, y);
  G.p.z += 1.2;
  G.p.yaw = 0;
  place('descend', art.makeLift(), ...c(3, 1), { label: 'Descend', reach: 2.6 });
  const bench = place('shop', art.makeBench(), c(5, 3)[0] + 0.8, c(5, 3)[1], { label: 'Workbench', reach: 2.6 });
  bench.obj.rotation.y = -Math.PI / 2;
  const ledger = place('ledger', art.makeLedger(), ...c(1, 3), { label: 'Read ledger', reach: 2.6 });
  ledger.obj.rotation.y = Math.PI / 2;
  Object.assign(G, { mode: 'house', lamp: true, oil: 1, bag: [], stash: 0, glass: maxGlass() });
  setDrone(0.05);
  hud();
}

function descend(depth) {
  G.depth = depth;
  const map = makeArchive(depth, (Math.random() * 2 ** 31) | 0);
  loadLevel(map);
  Object.assign(G, { mode: 'archive', bag: [], stash: 0, clock: 0, late: false, oil: 1, lamp: true, glass: maxGlass() });
  place('lift', art.makeLift(), ...map.centre(2, 2), { label: '', reach: 2.4 });
  for (const e of map.embers) place('ember', art.makeEmber(e.value), ...map.centre(e.x, e.y), { value: e.value, label: `Take ember · ${e.value}` });
  for (const e of map.oil) place('oil', art.makeOil(), ...map.centre(e.x, e.y), { label: 'Pour oil' });
  for (const c of map.creatures) {
    const obj = art.makeCreature(c.kind), [x, z] = map.centre(c.x, c.y);
    G.level.add(obj);
    G.foes.push({ kind: c.kind, obj, x, z, goal: null, field: null, hunt: 0, flee: 0, lit: 0, think: Math.random(), call: 2 + Math.random() * 4, v: 0 });
  }
  // Stand beside the lift, facing an open way off the landing.
  G.p.x += 1.9; G.p.z += 1.9;
  G.p.yaw = map.isOpen(4, 2) ? -Math.PI / 2 : Math.PI;
  sfx.lift();
  setDrone(0.13);
  toast(depth === 1 ? 'Depth 1 — it listens. Creep past it.' : depth === 2 ? 'Depth 2 — something here loves lamplight.' : depth === 3 ? 'Depth 3 — it waits in the dark. Shine on it.' : `Depth ${depth}`, 4200);
  hud();
}

function endShift(survived) {
  const earned = G.stash, lost = G.bag.reduce((a, b) => a + b, 0);
  save.coins += earned;
  save.best = Math.max(save.best, survived ? G.depth : 0);
  if (survived && G.depth >= save.deepest) save.deepest = G.depth + 1;
  let text = survived ? `You rode the lift home with ${earned} coins of embers.` : `Your glass broke. ${lost ? `${lost} in your satchel is gone.` : 'Your satchel was empty.'} ${earned ? `The lift kept your ${earned}.` : ''}`;
  let title = survived ? 'Home, still lit' : 'Lights out';
  if (save.shift >= 3) {
    const due = tithe();
    if (save.coins >= due) {
      save.coins -= due;
      save.round++;
      save.shift = 1;
      text += ` The tide-keeper took the ${due} tithe. The next one is ${tithe()}.`;
    } else {
      title = 'The tide took the house';
      text += ` The tithe was ${due} and you had ${save.coins}. You start again with nothing but your fur.`;
      Object.assign(save, fresh());
    }
  } else save.shift++;
  store();
  enterHouse();
  panel(title, `<p>${text}</p>`, [['Continue', close]]);
}

// ---------- panels ----------
let open = false;
function panel(title, html, actions) {
  open = true;
  releaseInput();
  $('panel-title').textContent = title;
  $('panel-body').innerHTML = html;
  $('panel-actions').replaceChildren(...actions.map(([label, fn, off]) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.disabled = !!off;
    b.onclick = fn;
    return b;
  }));
  $('panel').hidden = false;
  document.body.classList.add('paused');
  $('panel-actions').querySelector('button')?.focus({ preventScroll: true });
}
function close() {
  open = false;
  $('panel').hidden = true;
  document.body.classList.remove('paused');
  hud();
}
function shop() {
  const rows = Object.entries(SHOP).map(([k, s]) => {
    const full = save.up[k] >= s.max, c = price(k);
    return `<div class="row"><div><b>${s.name}</b><small>${s.note} · ${save.up[k]}/${s.max}</small></div>
      <button data-buy="${k}" ${full || save.coins < c ? 'disabled' : ''}>${full ? 'Full' : c}</button></div>`;
  }).join('');
  panel('Workbench', `<p>${save.coins} coins. The tithe of ${tithe()} is due after shift 3.</p>${rows}`, [['Done', close]]);
  document.querySelectorAll('[data-buy]').forEach((b) => {
    b.onclick = () => {
      const k = b.dataset.buy;
      save.coins -= price(k);
      save.up[k]++;
      G.glass = maxGlass();
      store();
      sfx.buy();
      shop();
    };
  });
}
function chooseDepth(d = Math.min(save.deepest, save.depth || 1)) {
  save.depth = d;
  panel('Lift', `<div class="stepper"><button id="up" ${d <= 1 ? 'disabled' : ''} aria-label="Shallower">−</button><strong>Depth ${d}</strong><button id="down" ${d >= save.deepest ? 'disabled' : ''} aria-label="Deeper">+</button></div>
    <p>Deeper embers are worth more. ${d >= save.deepest ? 'Come back alive to unlock the next depth.' : ''}</p>`,
  [['Stay', close], ['Descend', () => { close(); store(); descend(d); }]]);
  $('up').onclick = () => chooseDepth(d - 1);
  $('down').onclick = () => chooseDepth(d + 1);
}
const GUIDE = `<p>Collect embers, bring them to the lift, and ride home. Pay the tithe every third shift.</p>
  <ul><li><b>The Hush</b> is blind. It hears sprinting and landings. Creep near it.</li>
  <li><b>The Vesper</b> hunts your lamp. Switch it off and slip away.</li>
  <li><b>The Pane</b> stalks the dark. Hold your light on it until it scatters.</li>
  <li>Leap over a grab. Press Leap again beside a wall to kick off it.</li></ul>`;
function ledger() {
  panel('Ledger', `<p>Shift ${save.shift} of 3 · ${save.coins} coins · tithe ${tithe()}</p>${GUIDE}`, [['Close', close]]);
}
function settings() {
  const furs = Object.entries(art.FURS).map(([k, c]) => `<button class="fur" data-fur="${k}" aria-label="${k} fur" aria-pressed="${save.fur === k}" style="background:#${c.toString(16).padStart(6, '0')}"></button>`).join('');
  panel('Settings', `<div class="furs">${furs}</div>
    <label>Look speed<input type="range" id="s-sens" min="0.4" max="2.2" step="0.1" value="${save.sens}"></label>
    <label>Volume<input type="range" id="s-vol" min="0" max="1" step="0.05" value="${save.vol}"></label>
    <label>Sharpness<select id="s-q"><option value="1">Battery</option><option value="1.5">Balanced</option><option value="2.5">Sharp</option></select></label>
    <label>Third-person view<input type="checkbox" id="s-third" ${save.third ? 'checked' : ''}></label>`,
  [...(G.mode === 'archive' ? [['Abandon shift', () => { close(); endShift(false); }]] : G.mode === 'title' ? [] : [[G.mode === 'chase' ? 'Leave round' : 'Main menu', () => { store(); close(); toTitle(); }]]), ['Done', () => { store(); close(); }]]);
  $('s-q').value = String(save.quality);
  $('s-sens').oninput = (e) => { save.sens = +e.target.value; };
  $('s-vol').oninput = (e) => { save.vol = +e.target.value; setVolume(save.vol); };
  $('s-q').onchange = (e) => { save.quality = +e.target.value; resize(); };
  $('s-third').onchange = (e) => { save.third = e.target.checked; };
  document.querySelectorAll('[data-fur]').forEach((b) => {
    b.onclick = () => { save.fur = b.dataset.fur; dressPlayer(G.mode === 'chase' && G.role === 'monster' ? G.kind : null); settings(); };
  });
}
let toastTimer;
function toast(s, ms = 1800) {
  $('toast').textContent = s;
  $('toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('on'), ms);
}

function hud() {
  const down = G.mode === 'archive';
  document.body.dataset.mode = G.mode;
  if (G.mode === 'chase') return chaseHud();
  $('coins').textContent = down ? `${G.stash} stashed` : `${save.coins} coins`;
  $('goal').textContent = down ? `Depth ${G.depth}` : `Shift ${save.shift}/3 · tithe ${tithe()}`;
  $('bag').textContent = `Satchel ${G.bag.length}/${slots()}`;
  $('glass').textContent = `Glass ${'◆'.repeat(Math.max(0, G.glass))}${'◇'.repeat(Math.max(0, maxGlass() - G.glass))}`;
  $('b-lamp').setAttribute('aria-pressed', G.lamp);
}

// ---------- input ----------
const input = { x: 0, y: 0, run: false, creep: false, keys: new Set() };
let stick = null, look = null;
function releaseInput() {
  stick = look = null;
  input.x = input.y = 0;
  input.keys.clear();
  $('stick').classList.remove('on');
}
const pad = $('view');
pad.addEventListener('pointerdown', (e) => {
  unlock();
  if (open || G.mode === 'title') return;
  if (e.pointerType === 'mouse') {
    if (document.pointerLockElement !== pad) pad.requestPointerLock?.()?.catch?.(() => {});
  }
  pad.setPointerCapture?.(e.pointerId);
  if (e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.42 && !stick) {
    stick = { id: e.pointerId, x: e.clientX, y: e.clientY };
    $('stick').style.left = `${e.clientX}px`;
    $('stick').style.top = `${e.clientY}px`;
    $('nub').style.transform = '';
    $('stick').classList.add('on');
  } else if (!look) look = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
function turn(dx, dy, k) {
  G.p.yaw -= dx * k * save.sens;
  G.p.pitch = clamp(G.p.pitch - dy * k * save.sens, -1.3, 1.3);
}
pad.addEventListener('pointermove', (e) => {
  if (open) return;
  if (stick?.id === e.pointerId) {
    let dx = e.clientX - stick.x, dy = e.clientY - stick.y;
    const d = Math.hypot(dx, dy), R = 52;
    if (d > R) { dx *= R / d; dy *= R / d; }
    input.x = dx / R;
    input.y = dy / R;
    $('nub').style.transform = `translate(${dx}px,${dy}px)`;
  } else if (document.pointerLockElement === pad) turn(e.movementX, e.movementY, 0.0024);
  else if (look?.id === e.pointerId) {
    turn(e.clientX - look.x, e.clientY - look.y, 0.0062);
    look.x = e.clientX;
    look.y = e.clientY;
  }
});
function lift(e) {
  if (stick?.id === e.pointerId) {
    stick = null;
    input.x = input.y = 0;
    $('stick').classList.remove('on');
  }
  if (look?.id === e.pointerId) look = null;
}
pad.addEventListener('pointerup', lift);
pad.addEventListener('pointercancel', lift);

const press = (id, fn) => $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); unlock(); if (!open) fn(); });
const setGait = (k) => {
  input.run = k === 'run' && !input.run;
  input.creep = k === 'creep' && !input.creep;
  $('b-run').setAttribute('aria-pressed', input.run);
  $('b-creep').setAttribute('aria-pressed', input.creep);
};
press('b-run', () => setGait('run'));
press('b-creep', () => setGait('creep'));
press('b-lamp', toggleLamp);
press('b-leap', leap);
press('b-use', use);
$('b-menu').onclick = () => { if (!open) settings(); };
addEventListener('keydown', (e) => {
  if (open) { if (e.code === 'Escape') close(); return; }
  if (e.repeat || G.mode === 'title') return;
  input.keys.add(e.code);
  if (e.code === 'Space') { e.preventDefault(); leap(); }
  if (e.code === 'KeyE') use();
  if (e.code === 'KeyF') toggleLamp();
  if (e.code === 'KeyC') setGait('creep');
  if (e.code === 'KeyV') save.third = !save.third;
  if (e.code === 'KeyP') settings();
});
addEventListener('keyup', (e) => input.keys.delete(e.code));
addEventListener('blur', releaseInput);
addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => {
  suspend(document.hidden);
  if (document.hidden && (G.mode === 'archive' || G.mode === 'chase') && !open) settings();
});

// ---------- player ----------
const buzz = (p) => navigator.vibrate?.(p);
function toggleLamp() {
  if (G.mode === 'chase') return;
  if (G.oil <= 0) { sfx.no(); toast('No oil left'); return; }
  G.lamp = !G.lamp;
  sfx.lamp(G.lamp);
  hud();
}
const nearWall = () => {
  const q = { x: G.p.x, z: G.p.z };
  G.map.collide(q, 0.75);
  return Math.hypot(q.x - G.p.x, q.z - G.p.z) > 0.01;
};
function leap() {
  if (open || G.stam < 0.12) return;
  if (G.p.air) {
    if (G.p.kicks >= 2 || !nearWall()) return;
    G.p.kicks++;
  }
  G.p.air = true;
  G.p.vy = 5.6;
  G.stam -= 0.12;
  sfx.step(0.9);
}
function noise(radius) {
  for (const f of G.foes) if (f.kind === 'hush' && !playerSafe() && Math.hypot(f.x - G.p.x, f.z - G.p.z) < radius) {
    if (f.hunt <= 0) alertFrom(f);
    f.hunt = 5;
    setGoal(f, ...G.map.tile(G.p.x, G.p.z));
  }
}
function playerSafe() {
  const [x, y] = G.map.tile(G.p.x, G.p.z);
  return G.map.safe[G.map.i(x, y)] === 1;
}

function use() {
  const it = G.target;
  if (!it || open) return;
  if (it.kind === 'descend') return chooseDepth();
  if (it.kind === 'shop') return shop();
  if (it.kind === 'ledger') return ledger();
  if (it.kind === 'lift') {
    if (G.bag.length) {
      const v = G.bag.reduce((a, b) => a + b, 0);
      G.stash += v;
      G.bag = [];
      sfx.stash();
      toast(`Stashed ${v}`);
      return hud();
    }
    sfx.lift();
    return endShift(true);
  }
  if (it.kind === 'ember') {
    if (G.bag.length >= slots()) { sfx.no(); return toast('Satchel full. Stash at the lift.'); }
    G.bag.push(it.value);
    sfx.ember();
  } else {
    G.oil = Math.min(1, G.oil + 0.55);
    sfx.oil();
  }
  buzz(15);
  G.level.remove(it.obj);
  G.items.splice(G.items.indexOf(it), 1);
  G.target = null;
  hud();
}

function movePlayer(dt) {
  const p = G.p, k = input.keys;
  let ix = input.x + (k.has('KeyD') || k.has('ArrowRight')) - (k.has('KeyA') || k.has('ArrowLeft'));
  let iy = input.y + (k.has('KeyS') || k.has('ArrowDown')) - (k.has('KeyW') || k.has('ArrowUp'));
  const m = Math.hypot(ix, iy);
  if (m > 1) { ix /= m; iy /= m; }
  const amount = Math.min(m, 1), arms = G.mode === 'chase' ? 0 : save.up.arms;
  const wantRun = (input.run || k.has('ShiftLeft')) && amount > 0.5 && !G.winded && !input.creep;
  if (wantRun) G.stam -= dt / (5 + arms * 1.6);
  else if (!p.air) G.stam += dt / 6;
  if (G.stam <= 0) G.winded = true;
  if (G.stam > 0.35) G.winded = false;
  G.stam = clamp(G.stam, 0, 1);
  const chase = G.mode === 'chase', beast = chase && G.role === 'monster';
  if (chase && G.frozen > 0 && beast) ix = iy = 0;
  const top = beast ? (input.creep ? 2 : wantRun ? 5.5 : 4) : chase ? (input.creep ? 1.5 : wantRun ? 5.2 : 3.5) : input.creep ? 1.5 : wantRun ? 5 + arms * 0.18 : 3;
  const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
  p.x += (ix * c + iy * s) * top * dt;
  p.z += (iy * c - ix * s) * top * dt;
  G.map.collide(p, 0.38);
  if (p.air) {
    p.vy -= 14 * dt;
    p.y += p.vy * dt;
    if (p.y > WALL_H - 1.75) { p.y = WALL_H - 1.75; p.vy = Math.min(p.vy, 0); }
    if (p.y <= 0) {
      Object.assign(p, { y: 0, vy: 0, air: false, kicks: 0 });
      sfx.step(1);
      noise(input.creep ? 5 : 11);
    }
  }
  G.speed = amount * top;
  if (!p.air && G.speed > 0.2) {
    const before = Math.floor(G.stride);
    G.stride += G.speed * dt * 0.62;
    if (Math.floor(G.stride) !== before) {
      sfx.step(input.creep ? 0.12 : wantRun ? 0.9 : 0.45);
      noise(input.creep ? 1.5 : wantRun ? 17 : 6.5);
    }
  }
}

// ---------- creatures ----------
const HUNT_SPEED = { hush: 4.1, vesper: 3.8, pane: 3.4 };
function setGoal(f, x, y) {
  if (f.goal && f.goal[0] === x && f.goal[1] === y) return;
  f.goal = [x, y];
  f.field = G.map.distances(x, y, true);
}
function hear(f) {
  const dx = f.x - G.p.x, dz = f.z - G.p.z, d = Math.hypot(dx, dz) || 1;
  const pan = (dx * Math.cos(G.p.yaw) - dz * Math.sin(G.p.yaw)) / d;
  return [clamp(1 - d / 22, 0, 1) ** 1.5, pan * 0.8];
}
function alertFrom(f) { sfx.alert(...hear(f)); }
function farTile(f, awayFrom) {
  const d = G.map.distances(...awayFrom), reach = G.map.distances(...G.map.tile(f.x, f.z), true);
  let best = null, top = -1;
  for (let i = 0; i < d.length; i++) {
    if (reach[i] < 0 || G.map.safe[i]) continue;
    const s = d[i] + Math.random() * 6;
    if (s > top) { top = s; best = [i % G.map.w, Math.floor(i / G.map.w)]; }
  }
  return best;
}
function wander(f) {
  const { map } = G;
  for (let n = 0; n < 40; n++) {
    const x = Math.floor(Math.random() * map.w), y = Math.floor(Math.random() * map.h);
    if (map.isOpen(x, y) && !map.safe[map.i(x, y)]) return setGoal(f, x, y);
  }
}
// Is this creature held in the lamp beam?
function inBeam(f, d) {
  if (!G.lamp || d > 9.5) return false;
  const facing = ((f.x - G.p.x) * -Math.sin(G.p.yaw) + (f.z - G.p.z) * -Math.cos(G.p.yaw)) / d;
  return facing > 0.82 && G.map.sees(G.p.x, G.p.z, f.x, f.z);
}

// Follow the current distance field, or head straight for `direct`.
function walk(f, v, dt, direct) {
  const { map } = G, here = map.tile(f.x, f.z);
  let tx, tz;
  if (direct) [tx, tz] = direct;
  else {
    let next = here, best = f.field?.[map.i(...here)] ?? -1;
    if (best > 0) for (const n of map.neighbours(...here)) {
      const s = f.field[map.i(...n)];
      if (s >= 0 && s < best) { best = s; next = n; }
    }
    [tx, tz] = map.centre(...next);
  }
  const dx = tx - f.x, dz = tz - f.z, l = Math.hypot(dx, dz), step = Math.min(v * dt, l);
  if (l > 0.02) {
    f.x += (dx / l) * step;
    f.z += (dz / l) * step;
    map.collide(f, 0.35);
    const by = Math.atan2(-dx, -dz) - f.obj.rotation.y;
    f.obj.rotation.y += Math.atan2(Math.sin(by), Math.cos(by)) * Math.min(1, dt * 8);
  }
  f.v += ((l > 0.02 ? v : 0) - f.v) * Math.min(1, dt * 6);
  f.phase = (f.phase || 0) + dt;
  f.obj.position.set(f.x, 0, f.z);
  f.obj.animate(f.phase, f.v);
}

function moveFoe(f, dt) {
  const { map, p } = G, safe = playerSafe();
  const d = Math.hypot(f.x - p.x, f.z - p.z) || 0.01;
  const here = map.tile(f.x, f.z);
  f.think -= dt;
  f.hunt -= dt;
  f.flee -= dt;
  if (safe) f.hunt = Math.min(f.hunt, 0);

  if (f.kind === 'pane') {
    f.lit = clamp(f.lit + (inBeam(f, d) ? dt : -dt * 0.6), 0, 1);
    f.obj.scatter = f.flee > 0 ? Math.min(1, f.obj.scatter + dt * 3) : f.lit * 0.6;
    if (f.lit >= 0.95 && f.flee <= 0) {
      f.flee = 6;
      f.hunt = 0;
      f.lit = 0;
      sfx.pane(1, hear(f)[1]);
      setGoal(f, ...farTile(f, map.tile(p.x, p.z)));
    }
  }
  if (f.think <= 0) {
    f.think = 0.3;
    const sees = !safe && d < 17 && map.sees(f.x, f.z, p.x, p.z);
    const drawn = f.kind === 'vesper' ? G.lamp && (sees || d < 6) : f.kind === 'pane' ? f.flee <= 0 && (sees || d < 8) : false;
    if (drawn && !safe) {
      if (f.hunt <= 0) alertFrom(f);
      f.hunt = f.kind === 'vesper' ? 1.6 : 3;
      setGoal(f, ...map.tile(p.x, p.z));
    }
    const arrived = !f.goal || (here[0] === f.goal[0] && here[1] === f.goal[1]) || f.field[map.i(...here)] < 0;
    if (arrived && (f.hunt <= 0 || f.kind === 'hush') && f.flee <= 0) wander(f);
  }

  const base = f.flee > 0 ? 5 : f.hunt > 0 ? HUNT_SPEED[f.kind] : 1.5;
  const v = base * (1 + Math.min(G.depth, 12) * 0.025) * (G.late ? 1.2 : 1) * (f.lit > 0 ? 0.45 : 1);
  const lunge = !safe && f.hunt > 0 && d < 2.6 && map.sees(f.x, f.z, p.x, p.z);
  walk(f, v, dt, lunge ? [p.x, p.z] : null);

  f.call -= dt;
  if (f.call <= 0) {
    f.call = f.hunt > 0 ? 1.4 : 3.5 + Math.random() * 4;
    const [vol, pan] = hear(f);
    if (vol > 0.02) sfx[f.kind](vol, pan);
  }
  if (!safe && d < 0.95 && p.y < 0.85 && G.safeFor <= 0 && f.flee <= 0) grab(f);
  return d;
}
function grab(f) {
  G.glass--;
  G.safeFor = 2.5;
  G.shake = 1;
  sfx.hit();
  buzz([60, 40, 120]);
  $('hurt').classList.remove('on');
  void $('hurt').offsetWidth;
  $('hurt').classList.add('on');
  if (G.glass <= 0) return endShift(false);
  const [x, y] = farTile(f, G.map.tile(G.p.x, G.p.z));
  [f.x, f.z] = G.map.centre(x, y);
  Object.assign(f, { hunt: 0, goal: null });
  toast('Your glass cracked');
  hud();
}

// ---------- breakout: one monster, everyone else escapes ----------
const NAMES = { rust: 'Bram', slate: 'Odd', plum: 'Tansy', bone: 'Rook', moss: 'Fenn' };
const ROUND = 240, TURN = 14, HEAD_START = 8;

function startChase() {
  const map = loadMap(save.map);
  loadLevel(map);
  G.role = save.role === 'random' ? (Math.random() < 0.25 ? 'monster' : 'runner') : save.role;
  G.kind = ['hush', 'vesper', 'pane'][Math.floor(Math.random() * 3)];
  G.mode = 'chase';
  dressPlayer(G.role === 'monster' ? G.kind : null);
  avatar.wings?.forEach((w) => w.scale.setScalar(0.5)); // keep the view clear
  Object.assign(G, { clock: ROUND, frozen: HEAD_START, gateOpen: false, lamp: false, apes: [], tally: { caught: 0, escaped: 0 }, shake: 0 });
  const add = (obj, [tx, ty], extra) => {
    const [x, z] = map.centre(tx, ty);
    obj.position.set(x, 0, z);
    G.level.add(obj);
    const a = { obj, x, z, v: 0, think: Math.random() * 0.3, goal: null, field: null, scare: 0, ...extra };
    G.apes.push(a);
    return a;
  };
  const furs = Object.keys(art.FURS).filter((f) => f !== save.fur);
  const spots = [...map.runners];
  if (G.role === 'runner') {
    [G.p.x, G.p.z] = map.centre(...spots.shift());
    add(art.makeCreature(G.kind), map.monster, { monster: true, stun: HEAD_START });
  } else {
    [G.p.x, G.p.z] = map.centre(...map.monster);
    furs.push(save.fur);
  }
  spots.forEach((s, i) => add(art.makePlayerApe(furs[i]), s, { name: NAMES[furs[i]], fur: furs[i], order: i }));
  G.valves = map.valves.map(([x, y]) => {
    const obj = art.makeValve(), [wx, wz] = map.centre(x, y);
    obj.position.set(wx, 0, wz);
    G.level.add(obj);
    return { x: wx, z: wz, tile: [x, y], obj, done: 0 };
  });
  G.gate = art.makeGate();
  const [gx, gz] = map.centre(...map.gate);
  G.gate.position.set(gx, 0, gz);
  G.level.add(G.gate);
  // Face the middle of the map.
  G.p.yaw = Math.atan2(G.p.x - (map.w * T) / 2, G.p.z - (map.h * T) / 2);
  setDrone(0.06);
  sfx.bell();
  toast(G.role === 'monster' ? `You are the monster. Catch all ${spots.length}.` : 'Turn the red valves, then reach the gate.', 4500);
  hud();
}
const runners = () => G.apes.filter((a) => !a.monster);

function chaseHud() {
  const left = G.valves.filter((v) => v.done < 1).length;
  $('coins').textContent = G.role === 'monster' ? 'You are the monster' : left ? `${left} valve${left > 1 ? 's' : ''} left` : 'Gate open. Run!';
  const s = Math.max(0, Math.ceil(G.clock));
  $('goal').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} · ${G.tally.caught} caught · ${G.tally.escaped} out`;
}
function endChase(title, text) {
  store();
  panel(title, `<p>${text}</p><p>${G.tally.caught} caught, ${G.tally.escaped} escaped.</p>`, [['Menu', () => { close(); toTitle(); }], ['Play again', () => { close(); startChase(); }]]);
}
function removeApe(a, how) {
  G.level.remove(a.obj);
  G.apes.splice(G.apes.indexOf(a), 1);
  G.tally[how]++;
  toast(how === 'caught' ? `${a.name} was caught` : `${a.name} escaped`);
  how === 'caught' ? sfx.hit() : sfx.buy();
}

function thinkRunner(a, danger) {
  const { map } = G, here = map.tile(a.x, a.z);
  const d = Math.hypot(a.x - danger.x, a.z - danger.z);
  if (G.frozen <= 0 && (d < 4.5 || (d < 10 && map.sees(a.x, a.z, danger.x, danger.z)))) a.scare = 1.6;
  if (a.scare > 0) {
    // Run to a tile we can reach well before the monster can.
    const mine = map.distances(...here), theirs = map.distances(...map.tile(danger.x, danger.z));
    let best = here, top = -Infinity;
    for (let i = 0; i < mine.length; i++) {
      if (mine[i] < 0 || mine[i] > 9 || mine[i] >= theirs[i]) continue;
      const x = i % map.w, y = Math.floor(i / map.w);
      const score = theirs[i] * 1.5 - mine[i] * 0.5 + map.neighbours(x, y).length * 0.7;
      if (score > top) { top = score; best = [x, y]; }
    }
    return setGoal(a, ...best);
  }
  if (G.gateOpen) return setGoal(a, ...map.gate);
  const todo = G.valves.filter((v) => v.done < 1);
  if (!todo.length) return;
  // Spread out: each runner prefers a different valve.
  if (!a.job || a.job.done >= 1) a.job = todo[a.order % todo.length];
  setGoal(a, ...a.job.tile);
}

function tickChase(dt) {
  const { p, map } = G, beast = G.role === 'monster';
  G.clock -= dt;
  if (G.frozen > 0) {
    const n = Math.ceil(G.frozen);
    G.frozen -= dt;
    if (beast && Math.ceil(G.frozen) !== n && G.frozen > 0) toast(`Released in ${Math.ceil(G.frozen)}`);
    if (G.frozen <= 0) { sfx.alert(1, 0); toast(beast ? 'Hunt!' : 'The monster is loose!'); }
  }
  const npc = G.apes.find((a) => a.monster), monster = npc || p;

  for (const a of runners()) {
    a.think -= dt;
    a.scare -= dt;
    if (a.think <= 0) { a.think = 0.3; thinkRunner(a, monster); }
    walk(a, a.scare > 0 ? 4.25 : 3.4, dt, null);
    if (a.x < 0 || Math.hypot(a.x - G.gate.position.x, a.z - G.gate.position.z) < 1.2 && G.gateOpen) { removeApe(a, 'escaped'); continue; }
    if (beast && G.frozen <= 0 && Math.hypot(a.x - p.x, a.z - p.z) < 1.25) {
      removeApe(a, 'caught');
      save.catches++;
      G.frozen = 1.5;
      buzz(60);
    }
  }

  let near = 99;
  if (npc) {
    near = Math.hypot(npc.x - p.x, npc.z - p.z);
    npc.stun -= dt;
    npc.think -= dt;
    const prey = [{ x: p.x, z: p.z, y: p.y, me: true }, ...runners()];
    if (npc.think <= 0 && npc.stun <= 0) {
      npc.think = 0.3;
      npc.scare -= 0.3;
      const field = map.distances(...map.tile(npc.x, npc.z));
      let best = null, top = 99;
      for (const q of prey) {
        const steps = field[map.i(...map.tile(q.x, q.z))];
        if (steps < 0 || !(steps < 4 || map.sees(npc.x, npc.z, q.x, q.z))) continue;
        if (steps < top) { top = steps; best = q; }
      }
      if (best) {
        if (best.me && npc.scare <= 0) sfx.alert(...hear(npc));
        npc.scare = 2;
        setGoal(npc, ...map.tile(best.x, best.z));
      } else if (npc.scare <= 0) {
        // Nobody in sight: patrol the valves that still matter, or the gate.
        const h = map.tile(npc.x, npc.z);
        if (!npc.goal || npc.scare > -0.3 || Math.abs(h[0] - npc.goal[0]) + Math.abs(h[1] - npc.goal[1]) < 2) {
          const spots = G.valves.filter((v) => v.done < 1).map((v) => v.tile);
          if (G.gateOpen) spots.push(map.gate);
          spots.push(map.start);
          setGoal(npc, ...spots[Math.floor(Math.random() * spots.length)]);
        }
      }
    }
    if (npc.stun <= 0) {
      const target = prey.find((q) => Math.hypot(q.x - npc.x, q.z - npc.z) < 2.4 && map.sees(q.x, q.z, npc.x, npc.z));
      walk(npc, npc.scare > 0 ? 4.35 : 3.3, dt, target ? [target.x, target.z] : null);
      for (const q of prey) {
        if (Math.hypot(q.x - npc.x, q.z - npc.z) > 0.95 || (q.me && p.y > 0.85)) continue;
        if (q.me) {
          G.tally.caught++;
          sfx.hit();
          buzz([60, 40, 120]);
          return endChase('Caught', 'The monster got its fists on you.');
        }
        removeApe(q, 'caught');
        npc.stun = 2.5;
        break;
      }
    } else { npc.phase = (npc.phase || 0) + dt; npc.obj.animate(npc.phase, 0); }
  } else for (const a of runners()) near = Math.min(near, Math.hypot(a.x - p.x, a.z - p.z));

  // Valves turn while a runner stands beside them.
  let mine = null;
  for (const v of G.valves) {
    if (v.done >= 1) continue;
    const at = (q) => Math.hypot(q.x - v.x, q.z - v.z) < 1.9;
    const me = !beast && at(p), hands = (me ? 1 : 0) + runners().filter((a) => a.scare <= 0 && at(a)).length;
    if (me) mine = v;
    if (!hands) continue;
    v.done += (dt / TURN) * Math.min(hands, 2);
    v.obj.wheel.rotation.z += dt * 4;
    if (v.done >= 1) {
      v.obj.setDone();
      sfx.stash();
      if (G.valves.every((o) => o.done >= 1)) {
        G.gateOpen = true;
        map.open[map.i(...map.gate)] = 1;
        G.gate.door.visible = false;
        G.gate.beam.visible = true;
        for (const a of G.apes) a.goal = null;
        sfx.bell();
        toast('The gate is open!', 3000);
      } else toast('Valve open');
    }
  }
  $('turn').hidden = !mine;
  if (mine) $('turn-bar').style.transform = `scaleX(${Math.min(1, mine.done)})`;

  G.heart -= dt;
  if (!beast && G.frozen <= 0 && near < 12 && G.heart <= 0) {
    sfx.heart(1 - near / 12);
    G.heart = 0.45 + (near / 12) * 0.7;
  }
  chaseHud();
  if (!beast && G.gateOpen && Math.hypot(p.x - G.gate.position.x, p.z - G.gate.position.z) < 1.4) {
    G.tally.escaped++;
    save.escapes++;
    sfx.lift();
    return endChase('You escaped', `That makes ${save.escapes} escape${save.escapes === 1 ? '' : 's'}.`);
  }
  if (beast && !runners().length) {
    return G.tally.escaped ? endChase(G.tally.caught > G.tally.escaped ? 'Good hunting' : 'They slipped away', 'The round is over.') : endChase('Clean sweep', 'Nobody got out.');
  }
  if (G.clock <= 0) endChase('Time is up', beast ? 'The runners held out until the bell.' : 'The gate locked with you inside.');
}

function breakoutMenu() {
  const pick = (key, opts) => `<div class="pick" role="group">${opts.map(([v, l]) => `<button data-pick="${key}" data-v="${v}" aria-pressed="${save[key] === v}">${l}</button>`).join('')}</div>`;
  panel('Breakout', `<p>One ape is the monster. The rest turn three valves and run for the gate.</p>
    ${pick('map', Object.entries(MAPS).map(([k, m]) => [k, m.name]))}
    ${pick('role', [['runner', 'Escape'], ['monster', 'Be the monster'], ['random', 'Random']])}`,
  [['Back', close], ['Start', () => { store(); close(); leaveTitle(); startChase(); }]]);
  document.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = () => { save[b.dataset.pick] = b.dataset.v; breakoutMenu(); }; });
}

// ---------- minimap ----------
const mini = $('mini'), mg = mini.getContext('2d');
let miniWait = 0;
function drawMini(dt) {
  const { map, p } = G;
  miniWait -= dt;
  if (miniWait > 0) return;
  miniWait = 0.1;
  if (G.mode === 'archive') {
    const [cx, cy] = map.tile(p.x, p.z);
    for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx - 3; x <= cx + 3; x++) {
      if (map.isOpen(x, y) && map.sees(p.x, p.z, ...map.centre(x, y))) G.known[map.i(x, y)] = 1;
    }
  }
  const S = mini.width, k = S / Math.max(map.w, map.h), ox = (S - map.w * k) / 2, oy = (S - map.h * k) / 2;
  mg.clearRect(0, 0, S, S);
  mg.fillStyle = '#0b1416cc';
  mg.fillRect(ox, oy, map.w * k, map.h * k);
  mg.fillStyle = map.theme ? '#dfe6dc' : '#6f8f8b';
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
    if (map.isOpen(x, y) && G.known[map.i(x, y)]) mg.fillRect(ox + x * k, oy + y * k, k + 0.5, k + 0.5);
  }
  const dot = (x, z, c, r) => {
    mg.fillStyle = c;
    mg.beginPath();
    mg.arc(ox + (x / T) * k, oy + (z / T) * k, r, 0, 7);
    mg.fill();
  };
  if (G.mode === 'chase') {
    for (const v of G.valves) dot(v.x, v.z, v.done >= 1 ? '#1f9e4d' : '#e0392b', 7);
    dot(G.gate.position.x, G.gate.position.z, G.gateOpen ? '#1f9e4d' : '#5b6b70', 9);
    for (const a of runners()) if (G.role === 'runner' || map.sees(a.x, a.z, p.x, p.z)) dot(a.x, a.z, '#2f6fd0', 5);
    const m = G.apes.find((a) => a.monster);
    if (m && map.sees(m.x, m.z, p.x, p.z)) dot(m.x, m.z, '#a3164f', 8);
  } else {
    dot(...map.centre(2, 2), '#ffc766', 7);
    for (const it of G.items) if (it.kind === 'ember' && G.known[map.i(...map.tile(it.x, it.z))]) dot(it.x, it.z, '#ff8a3a', 4);
  }
  mg.save();
  mg.translate(ox + (p.x / T) * k, oy + (p.z / T) * k);
  mg.rotate(-p.yaw);
  mg.fillStyle = '#11181a';
  mg.strokeStyle = '#ffc766';
  mg.lineWidth = 3;
  mg.beginPath();
  mg.moveTo(0, -11); mg.lineTo(8, 8); mg.lineTo(-8, 8); mg.closePath();
  mg.fill(); mg.stroke();
  mg.restore();
}

// ---------- frame ----------
function pickTarget() {
  let best = null, score = Infinity;
  const fx = -Math.sin(G.p.yaw), fz = -Math.cos(G.p.yaw);
  for (const it of G.items) {
    const dx = it.x - G.p.x, dz = it.z - G.p.z, d = Math.hypot(dx, dz);
    if (d > it.reach) continue;
    const s = d - ((dx * fx + dz * fz) / (d || 1)) * 1.2;
    if (s < score) { score = s; best = it; }
  }
  G.target = best;
  const b = $('b-use');
  b.hidden = !best;
  if (best) {
    const label = best.kind === 'lift' ? (G.bag.length ? 'Stash embers' : G.stash ? 'Ride home' : 'Leave empty') : best.label;
    if (b.textContent !== label) b.textContent = label;
  }
}
const camPos = new THREE.Vector3();
function placeCamera(dt) {
  const p = G.p, k = Math.min(G.speed / 5, 1), ph = G.stride * Math.PI;
  G.shake = Math.max(0, G.shake - dt * 1.8);
  const bob = p.air ? 0 : Math.abs(Math.sin(ph)) * 0.07 * k, eye = 1.38 + p.y + bob;
  camera.rotation.set(p.pitch + (Math.random() - 0.5) * G.shake * 0.08, p.yaw, Math.sin(ph) * 0.012 * k + (Math.random() - 0.5) * G.shake * 0.08);
  camPos.set(p.x, eye, p.z);
  const third = save.third;
  if (third) {
    const bx = Math.sin(p.yaw) * Math.cos(p.pitch), bz = Math.cos(p.yaw) * Math.cos(p.pitch), by = -Math.sin(p.pitch);
    let r = 0;
    while (r < 2.6) {
      const x = p.x + bx * (r + 0.35), z = p.z + bz * (r + 0.35), y = eye + 0.3 + by * (r + 0.1);
      if (!G.map.isOpen(...G.map.tile(x, z)) || y < 0.25 || y > WALL_H - 0.2) break;
      r += 0.1;
    }
    camPos.set(p.x + bx * r, eye + 0.3 + by * r, p.z + bz * r);
  }
  camera.position.copy(camPos);
  avatar.visible = third;
  if (third) {
    avatar.position.set(p.x, p.y, p.z);
    avatar.rotation.y = p.yaw;
    avatar.animate(G.t, p.air ? 0 : G.speed);
    if (p.air) avatar.arms.forEach((a) => { a.rotation.x = 2.2; });
    if (avatar.flame) avatar.flame.visible = G.lamp;
  }
  hands.forEach((h, i) => {
    h.visible = !third;
    const s = i ? 1 : -1, w = Math.sin(ph + (i ? Math.PI : 0));
    const up = p.air ? 0.2 : 0;
    h.position.set(s * (0.36 - up * 0.3) * Math.min(1, 0.45 + camera.aspect * 0.4), -0.42 + Math.max(0, w) * 0.17 * k + up, -0.72 - w * 0.2 * k);
    h.rotation.set(0.35 + w * 0.3 * k + up * 2, s * 0.22, 0);
  });
}

function light(dt) {
  if (G.mode === 'archive' && G.lamp) {
    G.oil -= dt / (150 * (1 + save.up.oil * 0.3));
    if (G.oil <= 0) { G.oil = 0; G.lamp = false; sfx.lamp(false); toast('Your lamp ran dry'); hud(); }
  }
  if (G.mode === 'chase') { glow.intensity = beam.intensity = 0; ambient.intensity = 2.3; return; }
  const flick = 0.93 + Math.sin(G.t * 13) * 0.03 + Math.sin(G.t * 31) * 0.03;
  const low = G.oil < 0.15 ? 0.6 + Math.sin(G.t * 9) * 0.2 : 1, want = G.lamp ? flick * low : 0;
  glow.intensity += (want * 9 - glow.intensity) * Math.min(1, dt * 14);
  beam.intensity += (want * 34 - beam.intensity) * Math.min(1, dt * 14);
  ambient.intensity = G.mode === 'archive' ? (G.lamp ? 0.75 : 0.8) : 1.6;
}

function tick(dt) {
  G.t += dt;
  G.safeFor -= dt;
  movePlayer(dt);
  light(dt);
  for (const it of G.items) if (it.kind === 'ember') {
    it.obj.rotation.y += dt;
    it.obj.position.y = Math.sin(G.t * 2 + it.x) * 0.07;
  }
  if (G.mode === 'chase') { tickChase(dt); if (open) return; }
  if (G.mode !== 'house') drawMini(dt);
  if (G.mode === 'archive') {
    G.clock += dt;
    if (!G.late && G.clock > 270) { G.late = true; sfx.bell(); toast('The tide bell. Everything is faster now.', 3500); }
    let near = 99;
    for (const f of [...G.foes]) {
      near = Math.min(near, moveFoe(f, dt));
      if (G.mode !== 'archive') return;
    }
    G.heart -= dt;
    if (near < 11 && G.heart <= 0) {
      const v = 1 - near / 11;
      sfx.heart(v);
      G.heart = 1.15 - v * 0.7;
    }
    const [lx, lz] = G.map.centre(2, 2), dx = lx - G.p.x, dz = lz - G.p.z;
    $('arrow').style.transform = `rotate(${G.p.yaw + Math.atan2(dx, -dz)}rad)`;
    $('metres').textContent = `Lift ${Math.round(Math.hypot(dx, dz))} m`;
  }
  pickTarget();
  $('m-oil').style.transform = `scaleX(${G.oil})`;
  $('m-stam').style.transform = `scaleX(${G.stam})`;
  $('m-stam').classList.toggle('low', G.winded);
}

// The title scene: your ape idling in the Lamp House.
function titleFrame(dt) {
  G.t += dt;
  const [x, z] = G.map.centre(3, 3), tall = innerWidth < innerHeight;
  avatar.visible = true;
  avatar.position.set(x, 0, z);
  avatar.rotation.y = Math.PI + Math.sin(G.t * 0.35) * 0.45;
  avatar.animate(G.t, 0);
  hands.forEach((h) => { h.visible = false; });
  camera.position.set(x + (tall ? 0 : 1.15), tall ? 1.0 : 1.15, z + (tall ? 3.6 : 2.9));
  camera.rotation.set(tall ? -0.12 : -0.04, 0, 0);
  glow.intensity = 7;
  beam.intensity = 10;
  ambient.intensity = 0.9;
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (G.mode === 'title') titleFrame(dt);
  else {
    if (!open) tick(dt);
    placeCamera(open ? 0 : dt);
  }
  renderer.render(scene, camera);
}

function leaveTitle() {
  setVolume(save.vol);
  $('title').hidden = true;
  if (matchMedia('(pointer: coarse)').matches && window.self === window.top) document.documentElement.requestFullscreen?.().catch(() => {});
}
function toTitle() {
  G.role = null;
  G.mode = 'title';
  dressPlayer();
  loadLevel(makeLampHouse());
  G.mode = 'title';
  $('b-use').hidden = $('turn').hidden = true;
  $('title').hidden = false;
  setDrone(0);
  hud();
}
$('breakout').onclick = () => { unlock(); breakoutMenu(); };
$('start').onclick = () => {
  unlock();
  leaveTitle();
  enterHouse();
  if (!save.seen) {
    save.seen = true;
    store();
    panel('Before you go down', GUIDE, [['Got it', close]]);
  }
};
$('title-settings').onclick = () => { unlock(); settings(); };

resize();
dressPlayer();
loadLevel(makeLampHouse());
hud();
requestAnimationFrame(frame);
if (location.hash === '#debug') window.lowlight = { startChase, breakoutMenu, toTitle, G, save, input, descend, endShift, enterHouse, close, tick, leap, use, art, scene, camera, renderer, placeCamera };
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !location.hostname.endsWith('appassets.androidplatform.net')) navigator.serviceWorker.register('sw.js').catch(() => {});
