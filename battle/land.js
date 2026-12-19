'use strict';
(() => {
  // The same coordinate always yields the same block. Only player changes
  // need to be saved or sent to other machines.
  const { W, H, clamp, distance } = Bell;
  const CELL = 72,
    HOME = { x: W / 2, y: H / 2 - 2 * CELL };
  const BIOMES = ['风铃原', '金枫林', '霜松谷', '樱石岭', '浅滩', '石溪'];
  const blockKey = (i, j) => i + ',' + j;
  const blockCenter = (i, j) => ({ x: (i + 0.5) * CELL, y: (j + 0.5) * CELL });
  const grid = (p) => ({ i: Math.floor(p.x / CELL), j: Math.floor(p.y / CELL) });
  function noise(seed, i, j) {
    let n = seed ^ Math.imul(i, 0x2c9277b5) ^ Math.imul(j, 0x27d4eb2d);
    n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
    n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }
  function smooth(seed, x, y) {
    const i = Math.floor(x),
      j = Math.floor(y),
      u = x - i,
      v = y - j;
    const a = noise(seed, i, j) * (1 - u) + noise(seed, i + 1, j) * u;
    const b = noise(seed, i, j + 1) * (1 - u) + noise(seed, i + 1, j + 1) * u;
    return a * (1 - v) + b * v;
  }
  function block(seed, i, j) {
    const { x, y } = blockCenter(i, j);
    const d = Math.hypot(x - HOME.x, y - (HOME.y + CELL));
    const temp = smooth(seed + 31, i / 10, j / 10);
    const height = smooth(seed - 91, i / 5, j / 5);
    const roll = noise(seed ^ 2415, i, j);
    const soil = noise(seed + 76, i, j);
    const rim = d < 480;
    const biome = rim
      ? 0
      : height < 0.232
        ? 4
        : height > 0.828
          ? 5
          : temp > 0.695
            ? 2
            : temp > 0.553
              ? 3
              : temp < 0.344
                ? 1
                : 0;
    let node = '';
    if (!rim && biome !== 4 && roll < (biome === 5 ? 0.62 : 0.238)) {
      if (biome === 5 || soil < 0.26) node = soil < 0.061 ? 'ore' : 'stone';
      else
        node =
          biome === 1
            ? 'maple'
            : biome === 2
              ? 'snowFir'
              : biome === 3
                ? 'sakura'
                : soil < 0.6
                  ? 'pine'
                  : 'oak';
    }
    // Every start has wood and stone within a few steps, plus a clear village square.
    const u = i - HOME.x / CELL,
      v = j - HOME.y / CELL;
    if (rim) {
      if ((Math.abs(u + 0.5) === 5.5 && [-2, 0, 2, 4].includes(v)) || (v === 5 && [2, -3].includes(u)))
        node = (u + v) % 2 ? 'pine' : 'oak';
      if (Math.abs(u + 0.5) === 3.5 && [3, -3].includes(v)) node = 'stone';
    }
    return { i, j, x, y, biome, node, soil, height };
  }
  function resource(s, i, j) {
    const t = block(s.seed, i, j);
    if (!t.node || s.cut[blockKey(i, j)] > s.t || s.buildings.some((b) => occupies(b, t))) return null;
    return t;
  }
  const occupies = (b, p) =>
    Math.abs(p.x - b.x) < b.span * CELL * 0.5 && Math.abs(p.y - b.y) < b.span * CELL * 0.5;
  function nearestNode(s, p, range = 245) {
    const center = grid(p),
      radius = Math.ceil(range / CELL);
    let best = null;
    for (let i = center.i - radius; i <= center.i + radius; i++)
      for (let j = center.j - radius; j <= center.j + radius; j++) {
        const d = distance(p, blockCenter(i, j));
        if (d > range) continue;
        const t = resource(s, i, j);
        if (t) {
          range = d;
          best = t;
        }
      }
    return best;
  }
  const snap = (p, span = 1) => {
    const i = Math.round(p.x / CELL - span / 2),
      j = Math.round(p.y / CELL - span / 2);
    return { i, j, x: (i + span / 2) * CELL, y: (j + span / 2) * CELL, span };
  };
  const mapWindow = (p) => ({
    x: Math.round((p.x - W / 2) / (W / 4)) * (W / 4),
    y: Math.round((p.y - H / 2) / (H / 4)) * (H / 4),
    w: W,
    h: H,
  });
  const nightAt = (t) => {
    const n = t % 120;
    return t >= Bell.FINALE ? 1 : clamp(Math.min((n - 62) / 12, (120 - n) / 12), 0, 1);
  };
  Object.assign(Bell, {
    CELL,
    HOME,
    BIOMES,
    blockKey,
    blockCenter,
    grid,
    noise,
    block,
    resource,
    occupies,
    nearestNode,
    snap,
    mapWindow,
    nightAt,
  });
})();
