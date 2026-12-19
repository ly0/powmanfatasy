// Map coordinates are in pixels of valley.png. Object anchors are at their feet.
'use strict';
globalThis.Valley = globalThis.Valley || {};
(() => {
  const { land, inValley, wildTerrain, foliage, sites } = Valley;
  const W = 1586,
    H = 992,
    CELL = 12,
    X0 = -4764,
    Y0 = -2976,
    NX = Math.ceil((land.right - X0) / CELL),
    NY = Math.ceil((land.bottom - Y0) / CELL);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const roads = [
    [
      [0, 490],
      [82, 497],
      [210, 455],
      [262, 460],
      [374, 503],
      [472, 509],
      [525, 502],
      [627, 478],
      [685, 481],
      [814, 508],
      [872, 508],
      [968, 486],
      [1044, 500],
      [1160, 497],
      [1325, 510],
      [1510, 470],
      [1586, 476],
    ],
    [
      [507, 503],
      [476, 563],
      [431, 625],
      [427, 665],
      [492, 775],
      [473, 881],
      [504, 992],
    ],
  ];
  // Outline of the open ground inside the forest, plus the banks of the stream.
  const ground = [
    [5, 476],
    [131, 450],
    [176, 419],
    [143, 377],
    [202, 292],
    [301, 221],
    [390, 218],
    [431, 160],
    [528, 151],
    [576, 104],
    [700, 154],
    [799, 138],
    [959, 119],
    [1086, 62],
    [1243, 64],
    [1394, 117],
    [1541, 181],
    [1580, 272],
    [1580, 689],
    [1493, 808],
    [1401, 905],
    [1263, 944],
    [1066, 970],
    [940, 964],
    [893, 902],
    [767, 953],
    [606, 921],
    [531, 979],
    [487, 987],
    [426, 903],
    [354, 913],
    [204, 871],
    [166, 793],
    [218, 702],
    [172, 605],
    [72, 554],
    [4, 517],
  ];
  // y, left shore, right shore
  const river = [
    [0, 1125, 1245],
    [60, 1104, 1198],
    [105, 1128, 1236],
    [176, 1080, 1212],
    [253, 1044, 1153],
    [343, 1088, 1199],
    [426, 1050, 1172],
    [493, 1041, 1166],
    [568, 1067, 1188],
    [641, 1034, 1152],
    [706, 1034, 1147],
    [773, 1076, 1186],
    [837, 1065, 1178],
    [903, 1021, 1140],
    [992, 995, 1143],
  ];
  const inPolygon = (x, y, points) => {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [ax, ay] = points[i],
        [bx, by] = points[j];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
    return inside;
  };
  function banks(y) {
    let i = 1;
    while (i < river.length - 1 && river[i][0] < y) i++;
    const [y0, a, b] = river[i - 1],
      [y1, c, d] = river[i],
      f = (y - y0) / (y1 - y0);
    return [a + (c - a) * f, b + (d - b) * f];
  }
  const nearRoad = (x, y, extra = 0) =>
    roads.some((path, k) =>
      path.slice(1).some(([bx, by], i) => {
        const [ax, ay] = path[i],
          dx = bx - ax,
          dy = by - ay;
        const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
        return Math.hypot(x - ax - dx * t, y - ay - dy * t) < (k ? 17 : 22) + extra;
      })
    );
  function terrain(x, y, quick = false) {
    if (!inValley(x, y)) return wildTerrain(x, y, quick);
    if (
      (x < 85 && Math.abs(y - 490) < 28) ||
      (x > 1520 && Math.abs(y - 476) < 30) ||
      (y > 916 && Math.abs(x - 497) < 26) ||
      (y < 160 && Math.abs(x - (780 - (y * 20) / 149)) < 27)
    )
      return 'road';

    if (!inPolygon(x, y, ground)) return 'forest';
    const [a, b] = banks(y);
    if (x >= a && x <= b) return y > 473 && y < 517 ? 'bridge' : 'river';
    return !quick && nearRoad(x, y) ? 'road' : 'grass';
  }

  // Small garden and farm fixtures. Only the last attribute marks solid props.
  const props = [
    ['pine', 200, 355, 84, 36],
    ['oak', 232, 390, 112, 54],
    ['bush', 193, 398, 49],
    ['fence', 261, 409, 63, 56],
    ['fence', 393, 411, 58, 52],
    ['garden', 418, 378, 69, 60],
    ['bush', 373, 409, 41],
    ['bush', 346, 294, 51],
    ['stone', 475, 254, 47, 30],
    ['sign', 479, 472, 39, 20],
    ['well', 516, 419, 64, 50],
    ['flag', 516, 346, 42],
    ['flag', 774, 401, 51],
    ['fence', 745, 350, 58, 52],
    ['bush', 740, 376, 47],
    ['bush', 560, 424, 38],
    ['bush', 721, 433, 49],
    ['cargo', 767, 444, 46, 36],
    ['pine', 852, 216, 76, 38],
    ['pine', 899, 213, 61, 36],
    ['stone', 846, 233, 49, 30],
    ['bush', 894, 231, 43],
    ['oak', 244, 615, 108, 57],
    ['pine', 194, 635, 85, 40],
    ['bush', 225, 638, 46],
    ['cargo', 347, 678, 55, 48],
    ['cart', 338, 574, 67, 44],
    ['bush', 221, 689, 45],
    ['fence', 266, 765, 76, 65],
    ['fence', 336, 765, 76, 65],
    ['bush', 374, 775, 40],
    ['pine', 551, 888, 80, 41],
    ['oak', 602, 905, 129, 56],
    ['stone', 543, 919, 50, 34],
    ['bush', 625, 912, 54],
    ['bush', 988, 301, 54],
    ['stone', 1028, 330, 37, 25],
    ['bush', 1035, 457, 35],
    ['stone', 1020, 574, 45, 34],
    ['bush', 988, 584, 50],
    ['pine', 970, 820, 94, 52],
    ['bush', 944, 832, 63],
    ['pine', 1273, 202, 94, 44],
    ['oak', 1518, 345, 131, 66],
    ['pine', 1560, 375, 89, 40],
    ['stone', 1501, 381, 62, 48],
    ['bush', 1225, 336, 49],
    ['cargo', 1491, 425, 53, 40],
    ['stone', 1269, 719, 60, 43],
    ['pine', 1452, 790, 98, 41],
    ['pine', 1496, 779, 78, 40],
    ['bush', 1414, 810, 68],
    ['bush', 1202, 657, 47],
    ['bush', 1516, 615, 43],
  ].map(([kind, x, y, w, solid = 0]) => ({ kind, x, y, w, solid }));
  const propBlocks = (x, y, p, pad = 0) =>
    p.solid > 0 && Math.abs(x - p.x) < p.solid / 2 + pad && Math.abs(y - p.y + 11) < 12 + pad;
  const buildingBlocks = (x, y, b, pad = 0) =>
    Math.abs(x - b.x) < b.w * 0.44 + pad && y > b.y - b.foot - pad && y < b.y + pad;

  const cell = (x, y) =>
    clamp(Math.floor((y - Y0) / CELL), 0, NY - 1) * NX + clamp(Math.floor((x - X0) / CELL), 0, NX - 1);
  const center = (i) => ({ x: X0 + ((i % NX) + 0.5) * CELL, y: Y0 + (((i / NX) | 0) + 0.5) * CELL });
  const base = new Uint8Array(NX * NY);
  for (let i = 0; i < base.length; i++) {
    const { x, y } = center(i);
    const tile = terrain(x, y, true);
    base[i] = tile === 'river' || tile === 'forest' || (tile === 'bridge' && inValley(x, y) && y < 480);
  }
  for (const p of [...props, ...foliage, ...sites.map((s) => ({ ...s, solid: s.w * 0.68 }))]) {
    if (!p.solid) continue;
    const lo = cell(p.x - p.solid - 10, p.y - 35),
      hi = cell(p.x + p.solid + 10, p.y + 15);
    for (let j = Math.floor(lo / NX); j <= Math.floor(hi / NX); j++)
      for (let i = lo % NX; i <= hi % NX; i++) {
        const n = j * NX + i,
          { x, y } = center(n);
        if (propBlocks(x, y, p, 5)) base[n] = 1;
      }
  }
  // Shared, synchronous A* scratch buffers keep extra rooms lightweight.
  // A generation counter avoids clearing half a million grid cells per order.
  const from = new Int32Array(base.length),
    cost = new Int32Array(base.length),
    stamp = new Int32Array(base.length);
  let search = 0;
  function searchPath(grid, s, t) {
    const tx = t % NX,
      ty = Math.floor(t / NX),
      heap = [],
      priority = [];
    function push(i, d) {
      const dx = Math.abs((i % NX) - tx),
        dy = Math.abs(Math.floor(i / NX) - ty);
      const f = d + Math.max(dx, dy) * 11 + Math.min(dx, dy) * 4;
      let n = heap.length;
      while (n > 0) {
        const parent = (n - 1) >> 1;
        if (priority[parent] <= f) break;
        priority[n] = priority[parent];
        heap[n] = heap[parent];
        n = parent;
      }
      priority[n] = f;
      heap[n] = i;
    }
    function pop() {
      const first = heap[0],
        tail = heap.pop(),
        score = priority.pop();
      if (heap.length) {
        let n = 0;
        while (2 * n + 1 < heap.length) {
          let child = 2 * n + 1;
          if (child + 1 < heap.length && priority[child + 1] < priority[child]) child++;
          if (priority[child] >= score) break;
          priority[n] = priority[child];
          heap[n] = heap[child];
          n = child;
        }
        priority[n] = score;
        heap[n] = tail;
      }
      return first;
    }
    if (++search === 0x7fffffff) {
      stamp.fill(0);
      search = 1;
    }
    from[s] = s;
    stamp[s] = search;
    cost[s] = 0;
    push(s, 0);
    while (heap.length) {
      const i = pop();
      if (i === t) return true;
      if (stamp[i] === -search) continue;
      stamp[i] = -search;
      for (let dy = -NX; dy <= NX; dy += NX)
        for (let dx = -1; dx <= 1; dx++) {
          const j = i + dy + dx;
          if (grid[j] || stamp[j] === -search || (dx && dy && (grid[i + dx] || grid[i + dy]))) continue;
          const d = cost[i] + (dx && dy ? 14 : 10);
          if (stamp[j] === search && cost[j] <= d) continue;
          cost[j] = d;
          from[j] = i;
          stamp[j] = search;
          push(j, d);
        }
    }
    return false;
  }
  class Navigation {
    constructor() {
      this.grid = base.slice();

      this.revision = 0;
    }
    refresh(buildings) {
      this.grid.set(base);
      for (const b of buildings) {
        const start = cell(b.x - b.w * 0.5 - 18, b.y - b.foot - 18),
          end = cell(b.x + b.w * 0.5 + 18, b.y + 18);
        for (let y = (start / NX) | 0; y <= Math.floor(end / NX); y++)
          for (let x = start % NX; x <= end % NX; x++) {
            const i = y * NX + x,
              p = center(i);
            if (buildingBlocks(p.x, p.y, b, 6)) this.grid[i] = 1;
          }
      }
      this.revision++;
    }
    // Return the nearest actually walkable point for spawn and map orders.
    nearest(x, y) {
      x = clamp(x, land.x + 20, land.right - 20);
      y = clamp(y, land.y + 20, land.bottom - 20);
      const n = cell(x, y);
      if (!this.grid[n]) return { x, y };
      for (let r = 1; r < Math.max(NX, NY); r++) {
        const ox = n % NX,
          oy = (n / NX) | 0;
        let best,
          score = Infinity;
        for (let j = Math.max(0, oy - r); j <= Math.min(oy + r, NY - 1); j++) {
          for (let i = Math.max(0, ox - r); i <= Math.min(ox + r, NX - 1); i++) {
            if ((Math.abs(i - ox) !== r && Math.abs(j - oy) !== r) || this.grid[j * NX + i]) continue;
            const p = center(j * NX + i),
              d = (p.x - x) ** 2 + (p.y - y) ** 2;
            if (d < score) {
              best = p;
              score = d;
            }
          }
        }
        if (best) return best;
      }
      return { x: 630, y: 490 };
    }
    clear(a, b) {
      const n = Math.ceil(dist(a, b) / 5);
      for (let i = 1; i <= n; i++) {
        if (this.grid[cell(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n)]) return false;
      }
      return true;
    }
    route(start, end) {
      const dest = this.nearest(end.x, end.y),
        src = this.nearest(start.x, start.y);
      if (this.clear(src, dest)) return [dest];
      const s = cell(src.x, src.y),
        t = cell(dest.x, dest.y);
      if (!searchPath(this.grid, s, t)) return [];
      const path = [dest];
      for (let j = from[t]; j !== s; j = from[j]) path.push(center(j));
      const corners = [];
      let last = src;
      // Shorten the route with collision-tested straight segments.
      path.reverse();
      for (let i = 0; i < path.length;) {
        let lo = i,
          hi = path.length - 1;
        while (lo < hi) {
          const mid = Math.ceil((lo + hi) / 2);
          if (this.clear(last, path[mid])) lo = mid;
          else hi = mid - 1;
        }
        last = path[lo];
        corners.push(last);
        i = lo + 1;
      }
      return corners;
    }
  }
  Object.assign(Valley, {
    W,
    H,
    clamp,
    dist,
    banks,
    terrain,
    nearRoad,
    props,
    buildingBlocks,
    Navigation,
    cell,
  });
})();
