// Breakout maps, drawn by hand. # wall  . floor  R runner start  M monster start
// V valve  G gate. Each quarter of a map has its own wall colour so you can
// always tell where you are.
import { TileMap } from './world.js';

export const MAPS = {
  canal: {
    name: 'Canal Yard', sky: 0x9fd4e6, floor: ['#c9c2ae', '#b9b29d'], walls: [0x4f9fc4, 0xe0a13c, 0x5fae74, 0xd9694f],
    rows: [
      '#####################',
      '#V....#.......#....V#',
      '#.##....##.##....##.#',
      '#.#..#..#...#..#..#.#',
      '#....#....#....#....#',
      '###....##...##....###',
      '#....#....R....#....#',
      'G..#.#.#.RRR.#.#.#..#',
      '#....#....R....#....#',
      '###....##...##....###',
      '#....#....#....#....#',
      '#.#..#..#...#..#..#.#',
      '#.##....##.##....##.#',
      '#M....#...V...#.....#',
      '#####################',
    ],
  },
  glass: {
    name: 'Greenhouse', sky: 0xcdebc4, floor: ['#b7c98f', '#a5ba7e'], walls: [0x3f9c6b, 0xe58fb0, 0xf0d060, 0x8f7fd0],
    rows: [
      '###################',
      '#V...#.......#...V#',
      '#.##.#.##.##.#.##.#',
      '#.................#',
      '#.#.###.#.#.###.#.#',
      '#.#.....#.#.....#.#',
      '#...#.#..R..#.#...#',
      '###.#...RRR...#.###',
      '#...#.#..R..#.#...#',
      '#.#.....#.#.....#.#',
      '#.#.###.#.#.###.#.#',
      '#.................#',
      '#.##.#.##.##.#.##.#',
      '#....#...V...#...M#',
      '#########G#########',
    ],
  },
  clock: {
    name: 'Clock Court', sky: 0xf3cfa2, floor: ['#d6b48c', '#c7a27a'], walls: [0xb8563f, 0x3f7f9c, 0x7a9c4a, 0x8c5f9c],
    rows: [
      '#######################',
      '#.........#V..........#',
      '#.##.####...####.##.#.#',
      '#.#.....#.#.#.....#...#',
      '#...###.......###...#.#',
      '#.#.#...##.##...#.#.#.#',
      '#.#...#...R...#...#...G',
      '#...#.#..RRR..#.#...#.#',
      '#.#...#...R...#...#...#',
      '#.#.#...##.##...#.#.#.#',
      '#...###.......###...#.#',
      '#.#.....#.#.#.....#...#',
      '#.##.####...####.##.#.#',
      '#V........#M.........V#',
      '#######################',
    ],
  },
};

export function loadMap(id) {
  const def = MAPS[id], { rows } = def;
  const m = new TileMap(rows[0].length, rows.length);
  Object.assign(m, { theme: def, runners: [], valves: [], embers: [], oil: [], creatures: [] });
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === '#') return;
    m.open[m.i(x, y)] = c === 'G' ? 0 : 1; // the gate opens later
    if (c === 'R') m.runners.push([x, y]);
    if (c === 'V') m.valves.push([x, y]);
    if (c === 'M') m.monster = [x, y];
    if (c === 'G') m.gate = [x, y];
  }));
  m.start = m.runners[0];
  return m;
}
