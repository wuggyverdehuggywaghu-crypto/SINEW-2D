// Checks every map and 500 generated floors are fully connected.
import assert from 'node:assert';
import { MAPS, loadMap } from './src/maps.js';
import { makeArchive } from './src/world.js';
for (const id in MAPS) {
  const m = loadMap(id);
  assert(new Set(MAPS[id].rows.map((r) => r.length)).size === 1, id + ' rows differ in width');
  assert(m.valves.length === 3 && m.runners.length === 5 && m.monster && m.gate, id + ' markers');
  m.open[m.i(...m.gate)] = 1;
  const d = m.distances(...m.start);
  m.open.forEach((o, i) => assert(!o || d[i] >= 0, `${id}: tile ${i % m.w},${Math.floor(i / m.w)} is cut off`));
}
for (let s = 0; s < 500; s++) {
  const depth = 1 + (s % 10), m = makeArchive(depth, s), d = m.distances(2, 2);
  for (const e of [...m.embers, ...m.oil, ...m.creatures]) assert(d[m.i(e.x, e.y)] > 0, `seed ${s}`);
}
console.log('maps ok');
