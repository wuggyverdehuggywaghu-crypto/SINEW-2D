// Tile maps: generation, collision, pathfinding and line of sight.
export const T = 3; // metres per tile
export const WALL_H = 3.2;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class TileMap {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.open = new Uint8Array(w * h);
    this.safe = new Uint8Array(w * h); // creatures may not enter
  }
  i(x, y) { return y * this.w + x; }
  isOpen(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h && this.open[this.i(x, y)] === 1; }
  tile(wx, wz) { return [Math.floor(wx / T), Math.floor(wz / T)]; }
  centre(x, y) { return [(x + 0.5) * T, (y + 0.5) * T]; }

  // Push a circle out of any wall tiles it overlaps.
  collide(p, r) {
    const [cx, cy] = this.tile(p.x, p.z);
    for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) {
      if (this.isOpen(x, y)) continue;
      const nx = Math.max(x * T, Math.min(p.x, (x + 1) * T));
      const nz = Math.max(y * T, Math.min(p.z, (y + 1) * T));
      const dx = p.x - nx, dz = p.z - nz, d = Math.hypot(dx, dz);
      if (d < r && d > 1e-6) {
        p.x = nx + (dx / d) * r;
        p.z = nz + (dz / d) * r;
      }
    }
  }

  // Step count from (x, y) to every open tile; -1 where unreachable.
  distances(x, y, forCreature = false) {
    const d = new Int16Array(this.w * this.h).fill(-1);
    if (!this.isOpen(x, y)) return d;
    const q = [x, y];
    d[this.i(x, y)] = 0;
    for (let k = 0; k < q.length; k += 2) {
      const cx = q[k], cy = q[k + 1], cd = d[this.i(cx, cy)];
      for (const [dx, dy] of DIRS) {
        const nx = cx + dx, ny = cy + dy;
        if (!this.isOpen(nx, ny)) continue;
        const n = this.i(nx, ny);
        if (d[n] !== -1 || (forCreature && this.safe[n])) continue;
        d[n] = cd + 1;
        q.push(nx, ny);
      }
    }
    return d;
  }

  neighbours(x, y) {
    return DIRS.map(([dx, dy]) => [x + dx, y + dy])
      .filter(([a, b]) => this.isOpen(a, b) && !this.safe[this.i(a, b)]);
  }

  sees(ax, az, bx, bz) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.4);
    for (let k = 1; k < n; k++) {
      const [x, y] = this.tile(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n);
      if (!this.isOpen(x, y)) return false;
    }
    return true;
  }
}

export function makeArchive(depth, seed) {
  const R = rng(seed);
  const size = Math.min(17 + depth * 2, 31) | 1;
  const m = new TileMap(size, size);
  const set = (x, y) => { m.open[m.i(x, y)] = 1; };

  // Depth-first maze guarantees every room is reachable.
  const stack = [[1, 1]];
  set(1, 1);
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const opts = DIRS.filter(([dx, dy]) => {
      const nx = x + dx * 2, ny = y + dy * 2;
      return nx > 0 && ny > 0 && nx < size - 1 && ny < size - 1 && !m.open[m.i(nx, ny)];
    });
    if (!opts.length) { stack.pop(); continue; }
    const [dx, dy] = opts[Math.floor(R() * opts.length)];
    set(x + dx, y + dy);
    set(x + dx * 2, y + dy * 2);
    stack.push([x + dx * 2, y + dy * 2]);
  }
  // Reading rooms.
  for (let k = 0; k < 4 + depth; k++) {
    const w = R() < 0.5 ? 3 : 5, h = R() < 0.5 ? 3 : 5;
    const x = 1 + 2 * Math.floor((R() * (size - w - 1)) / 2), y = 1 + 2 * Math.floor((R() * (size - h - 1)) / 2);
    for (let b = y; b < y + h; b++) for (let a = x; a < x + w; a++) set(a, b);
  }
  // Extra openings, so there is nearly always a second way out.
  for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
    if (m.open[m.i(x, y)]) continue;
    const across = m.isOpen(x - 1, y) && m.isOpen(x + 1, y), down = m.isOpen(x, y - 1) && m.isOpen(x, y + 1);
    if (across !== down && R() < 0.16) set(x, y);
  }
  // Lift landing.
  for (let y = 1; y <= 3; y++) for (let x = 1; x <= 3; x++) { set(x, y); m.safe[m.i(x, y)] = 1; }
  m.start = [2, 2];

  const dist = m.distances(2, 2);
  const floor = [];
  for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
    const d = dist[m.i(x, y)];
    if (d > 4) floor.push({ x, y, d });
  }
  const far = Math.max(...floor.map((f) => f.d));
  const take = (min) => {
    const pool = floor.filter((f) => f.d >= min * far);
    const from = pool.length ? pool : floor;
    const f = from[Math.floor(R() * from.length)];
    floor.splice(floor.indexOf(f), 1);
    return f;
  };
  m.embers = Array.from({ length: 9 + depth * 2 }, () => {
    const f = take(0);
    return { x: f.x, y: f.y, value: Math.round(8 + (f.d / far) * 22 + depth * 3 + R() * 8) };
  });
  m.oil = Array.from({ length: 2 + Math.ceil(depth / 2) }, () => take(0.2));
  const kinds = ['hush'];
  if (depth >= 2) kinds.push('vesper');
  if (depth >= 3) kinds.push('pane');
  if (depth >= 5) kinds.push('hush');
  if (depth >= 7) kinds.push('vesper');
  m.creatures = kinds.map((kind) => ({ kind, ...take(0.55) }));
  return m;
}

export function makeLampHouse() {
  const m = new TileMap(7, 7);
  for (let y = 1; y <= 5; y++) for (let x = 1; x <= 5; x++) { m.open[m.i(x, y)] = 1; m.safe[m.i(x, y)] = 1; }
  m.start = [3, 3];
  m.embers = []; m.oil = []; m.creatures = [];
  return m;
}
