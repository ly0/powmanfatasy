'use strict';
globalThis.Valley = globalThis.Valley || {};
(() => {
  // The old town retains its coordinate system so old saves keep their positions.
  const land = {
    x: -4758,
    y: -2976,
    right: 6344,
    bottom: 3968,
    w: 11102,
    h: 6944,
    town: { x: 793, y: 496 },
    home: { x: 634, y: 472 },
  };
  const inValley = (x, y) => x >= 0 && x <= 1586 && y >= 0 && y <= 992;
  const regions = [
    ['霜脊雪原', '#d1e9f4', ['snowFir', 'snowFir', 'summit'], 'snowFir'],
    ['苍松高地', '#7baa4e', ['pine', 'pine', 'spires'], 'pine'],
    ['星辉秘境', '#ad82ca', ['amethyst', 'amethyst', 'spires'], 'amethyst'],
    ['桃源仙谷', '#b8d680', ['sakura', 'sakura', 'spires'], 'sakura'],
    ['风铃河谷', '#aaca55', ['oak', 'pine', 'bush'], 'oak'],
    ['金穗平原', '#e7bb59', ['maple', 'maple', 'oak'], 'maple'],
    ['幽碧湿地', '#559e83', ['willow', 'willow', 'stone'], 'willow'],
    ['远帆海岸', '#e8cf90', ['palms', 'palms', 'stone'], 'palms'],
    ['赤铜荒原', '#d28458', ['mesa', 'stone', 'mesa'], 'mesa'],
  ].map(([name, color, trees, art], id) => ({ name, color, trees, art, id }));
  const divideX = (y, i) => i * 3370 - 955 + 234 * Math.sin(y * 0.0025) + 78 * Math.sin(y * 0.006);
  const divideY = (x, i) => i * 2130 - 604 + 191 * Math.sin(x * 0.0021) + 48 * Math.sin(x * 0.0068);
  function zone(x, y) {
    return (
      (x < divideX(y, 0) ? 0 : x < divideX(y, 1) ? 1 : 2) +
      3 * (y < divideY(x, 0) ? 0 : y < divideY(x, 1) ? 1 : 2)
    );
  }
  function water(y) {
    const start = y < 0 ? 1185 : 1069,
      d = y < 0 ? y : y - 992;
    const x = start + Math.sin(d * 0.003) * 135 + Math.sin(d * 0.01) * 34;
    const r = (y < 0 ? 60 : 74) + Math.sin(d * 0.008) * 15;
    return [x - r, x + r];
  }
  const bridges = [-2400, -840, 1750, 3060];
  const pools = [
    [-3960, -2300, 441, 217],
    [-1885, -1236, 235, 145],
    [2830, -1735, 472, 250],
    [5035, -1790, 242, 135],
    [-3370, -167, 419, 166],
    [-1920, 1077, 357, 170],
    [3390, 948, 280, 130],
    [5620, 160, 330, 156],
    [-3725, 2360, 426, 190],
    [-2880, 2912, 312, 250],
    [-2104, 2170, 325, 230],
    [-870, 2830, 201, 278],
    [2607, 2387, 310, 130],
    [5388, 2640, 247, 227],
    [481, 3972, 1610, 378],
    [3490, 3939, 908, 267],
  ];
  const trails = [
    [
      [0, 490],
      [-320, 509],
      [-925, 492],
      [-1560, 283],
      [-2300, 414],
      [-2900, 404],
      [-3570, 716],
      [-4610, 672],
    ],
    [
      [1586, 476],
      [2160, 446],
      [3040, 245],
      [3570, 434],
      [4420, 488],
      [5290, 640],
      [6200, 572],
    ],
    [
      [504, 992],
      [408, 1302],
      [237, 1750],
      [569, 2168],
      [424, 3060],
      [93, 3394],
    ],
    [
      [760, 149],
      [780, 0],
      [509, -436],
      [554, -840],
      [393, -1540],
      [63, -2400],
      [186, -2814],
    ],
    [
      [-4490, -1419],
      [-3510, -1536],
      [-2720, -948],
      [-1920, -795],
      [-916, -908],
      [554, -840],
      [1860, -840],
      [2680, -1000],
      [3610, -1436],
      [4430, -986],
      [5570, -1074],
      [6092, -872],
    ],
    [
      [-4300, -2660],
      [-3045, -2165],
      [-1548, -2238],
      [63, -2400],
      [1920, -2400],
      [4190, -2232],
      [5890, -2510],
    ],
    [
      [-4306, 1880],
      [-3010, 1719],
      [-1690, 1850],
      [-712, 1666],
      [237, 1750],
      [1889, 1750],
      [3068, 1604],
      [4332, 1887],
      [5710, 1697],
    ],
    [
      [-4497, 3438],
      [-3440, 3313],
      [-1744, 3172],
      [424, 3060],
      [2050, 3060],
      [3710, 3188],
      [4422, 2805],
      [6024, 3424],
    ],
    [
      [-3045, -2165],
      [-3510, -1536],
      [-2736, -947],
      [-2900, 404],
      [-3010, 1719],
      [-3270, 2595],
      [-3440, 3313],
    ],
    [
      [-1548, -2238],
      [-916, -908],
      [-925, 492],
      [-712, 1666],
      [-1744, 3172],
    ],
    [
      [4190, -2232],
      [3610, -1436],
      [3570, 434],
      [3068, 1604],
      [3710, 3188],
    ],
    [
      [5890, -2510],
      [5570, -1074],
      [5290, 640],
      [5710, 1697],
      [6024, 3424],
    ],
  ];
  const segments = trails.flatMap((path) =>
    path.slice(1).map(([x, y], i) => {
      const [a, b] = path[i],
        dx = x - a,
        dy = y - b;
      return { a, b, x, y, dx, dy, len: dx * dx + dy * dy };
    })
  );
  const onTrail = (x, y, r = 18) =>
    segments.some((s) => {
      if (
        x < Math.min(s.a, s.x) - r ||
        x > Math.max(s.a, s.x) + r ||
        y < Math.min(s.b, s.y) - r ||
        y > Math.max(s.b, s.y) + r
      )
        return false;
      const f = Math.max(0, Math.min(1, ((x - s.a) * s.dx + (y - s.b) * s.dy) / s.len));
      return (x - s.a - f * s.dx) ** 2 + (y - s.b - f * s.dy) ** 2 < r * r;
    });
  function wildTerrain(x, y, ignoreTrail = false) {
    if (x < land.x + 34 || x > land.right - 34 || y < land.y + 30 || y > land.bottom - 30) return 'forest';
    if (y < 0 || y > 992) {
      const [a, b] = water(y);
      if (x > a - 6 && x < b + 6) return bridges.some((h) => Math.abs(h - y) < 25) ? 'bridge' : 'river';
    }
    for (const [cx, cy, w, h] of pools) {
      if (
        Math.abs(cx - x) < w + 6 &&
        Math.abs(cy - y) < h + 6 &&
        ((x - cx) / (w + 6)) ** 2 + ((y - cy) / (h + 6)) ** 2 < 1
      )
        return 'river';
    }
    return !ignoreTrail && onTrail(x, y) ? 'road' : 'grass';
  }
  const posts = [
    ['西风驿', -464, 400],
    ['北林驿', 436, -513],
    ['南岸驿', 303, 1320],
    ['东篱驿', 2095, 365],
    ['雪松驿', -3080, -1460],
    ['松涛驿', -454, -2295],
    ['紫晶驿', 3624, -1522],
    ['落花驿', -2790, 316],
    ['金枫驿', 4073, 393],
    ['青苔驿', -3040, 1642],
    ['海风驿', 312, 2995],
    ['黄沙驿', 4160, 1870],
  ];
  const strongholds = [
    ['霜狼关', -4020, -1580, 'barbarian', 3],
    ['古松寨', -523, -1274, 'barbarian', 1],
    ['暗星堡', 5647, -2295, 'darkCastle', 4],
    ['山鬼寨', -3950, 742, 'barbarian', 2],
    ['黄金壁垒', 5160, 741, 'ironFort', 2],
    ['迷雾港', -4040, 3383, 'pirate', 3],
    ['沉锚湾', 2060, 3310, 'pirate', 2],
    ['熔铁城', 5638, 3370, 'ironFort', 4],
  ].map(([name, x, y, art, rank], i) => ({ name, x, y, art, rank, key: 'fort' + i }));
  const sites = [];
  const kinds = {
    stable: ['驿站', 124, '开通驿路，附近可建造，部队可在各驿站与主城之间快速调遣。'],
    mine: ['金矿', 127, '派兵接管，每 10 秒获得 18 金币。'],
    lumber: ['林场', 121, '派兵接管，每 10 秒获得 20 木材。'],
    portal: ['古代遗迹', 122, '解读石碑，获得 40 学识与 80 金币。'],
    chest: ['宝箱', 67, '打开宝箱，获得 120 金币和 50 木材。'],
    shrine: ['灵莲祠', 110, '首次参悟获得 30 学识，附近部队获得 30 经验。'],
    spring: ['圣泉', 123, '激活后在周围持续治疗我军。'],
    market: ['集市', 137, '开辟商路，所有酒店新订单房费增加 3 金币。'],
  };
  function addSite(kind, x, y, name) {
    const [title, w, desc] = kinds[kind],
      z = zone(x, y);
    sites.push({
      id: -sites.length - 1,
      kind,
      x,
      y,
      name: name || regions[z].name + title,
      desc,
      w,
      foot: 48,
      zone: z,
      site: true,
    });
  }
  for (const [name, x, y] of posts) addSite('stable', x, y, name);
  for (const [kind, pairs] of Object.entries({
    market: [
      [-2260, 311],
      [3123, 175],
      [-329, 2495],
      [4640, -935],
    ],
    mine: [
      [-945, -186],
      [-2817, -2317],
      [2337, -1136],
      [3903, 2365],
      [2589, 760],
      [-1510, 2704],
    ],
    lumber: [
      [-1264, 687],
      [211, -1805],
      [1851, 1508],
      [-4170, 2032],
      [5940, -765],
    ],
    shrine: [
      [-3565, 1463],
      [-3717, -888],
      [3182, -2252],
      [2262, 2650],
      [1587, -1508],
    ],
    portal: [
      [-1240, -1112],
      [1738, -354],
      [-2132, 3180],
      [4270, 877],
      [5040, 3052],
    ],
    spring: [
      [-282, 974],
      [3063, 1318],
      [5400, -1311],
      [-2634, -1310],
      [123, 2138],
      [-4274, 2804],
    ],
    chest: [
      [-246, 613],
      [258, -291],
      [747, 1152],
      [1886, 710],
      [-1739, 407],
      [-4214, -460],
      [-1383, 1437],
      [1602, 2337],
      [-4565, -2458],
      [4229, -2571],
      [5723, 1244],
      [4628, 3585],
      [3638, -417],
      [3126, 2894],
      [-3071, 3500],
      [-2404, 1843],
      [-647, -2687],
      [2091, -2153],
    ],
  }))
    for (const [x, y] of pairs) addSite(kind, x, y);
  // Deterministic clustered vegetation. Terrain and collision data are shared
  // by all players. The squares below only index props and are never level gates.
  let seed = 13072026;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const foliage = [],
    index = new Map(),
    size = 512;
  const reserved = [...sites, ...strongholds];
  // Reserve flat, well separated plots for new settlers. The same input
  // always produces the same plots, even after a restart or a late join.
  const homesteads = [{ x: 634, y: 426 }];
  const lot = (x, y) => {
    if (inValley(x, y) || homesteads.some((h) => Math.hypot(x - h.x, y - h.y) < 865)) return false;
    if (reserved.some((p) => Math.hypot(x - p.x, y - p.y) < (p.rank ? 635 : 385))) return false;
    for (let i = -292; i <= 292; i += 73)
      for (let j = -170; j <= 316; j += 54)
        if (inValley(x + i, y + j) || wildTerrain(x + i, y + j) !== 'grass' || onTrail(x + i, y + j, 30))
          return false;
    return true;
  };
  for (let n = 0; n < 30000 && homesteads.length < 32; n++) {
    const x = Math.round(land.x + rnd() * land.w),
      y = Math.round(land.y + rnd() * land.h);
    if (lot(x, y)) homesteads.push({ x, y });
  }
  homesteads.sort((a, b) => Math.hypot(a.x - 634, a.y - 426) - Math.hypot(b.x - 634, b.y - 426));
  Valley.homesteads = homesteads;
  function plant(x, y, kind, w, solid) {
    const entry = { x, y, kind, w, solid };
    foliage.push(entry);
    const key = Math.floor(x / size) + ',' + Math.floor(y / size);
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(entry);
  }
  for (let n = 0; n < 1730; n++) {
    const cx = Math.round(land.x + rnd() * land.w),
      cy = Math.round(land.y + rnd() * land.h);
    const cluster = rnd(),
      count = cluster > 0.5 ? 1 : Math.floor(3 + rnd() * 10);
    for (let j = 0; j < count; j++) {
      const x = cx + Math.round((rnd() - 0.5) * 310),
        y = cy + Math.round((rnd() - 0.5) * 213);
      if (inValley(x, y) || wildTerrain(x, y) !== 'grass' || onTrail(x, y, 72)) continue;
      if (reserved.some((p) => Math.abs(x - p.x) < 185 && Math.abs(y - p.y) < 176)) continue;
      if (homesteads.some((p) => Math.abs(x - p.x) < 344 && Math.abs(y - p.y - 64) < 302)) continue;
      const reg = regions[zone(x, y)];
      const kind = cluster > 0.66 ? (rnd() < 0.44 ? 'stone' : 'bush') : reg.trees[Math.floor(rnd() * 3)];
      const large = ['summit', 'spires', 'mesa'].includes(kind),
        small = kind === 'bush' || kind === 'stone';
      const w = Math.round((large ? 176 : small ? 56 : 106) * (0.72 + rnd() * 0.65));
      plant(x, y, kind, w, small ? 0 : Math.round(w * (large ? 0.65 : 0.34)));
    }
  }
  function nearby(left, top, right, bottom) {
    const list = [];
    for (let i = Math.floor(left / size); i <= Math.floor(right / size); i++)
      for (let j = Math.floor(top / size); j <= Math.floor(bottom / size); j++) {
        const group = index.get(i + ',' + j);
        if (group)
          for (const p of group) if (p.x >= left && p.x <= right && p.y >= top && p.y <= bottom) list.push(p);
      }
    return list;
  }
  Object.assign(Valley, {
    land,
    inValley,
    regions,
    zone,
    divideX,
    divideY,
    water,
    bridges,
    pools,
    trails,
    onTrail,
    wildTerrain,
    sites,
    posts,
    strongholds,
    foliage,
    nearby,
  });
})();
