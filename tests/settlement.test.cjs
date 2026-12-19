'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const B = require('../server/arena.cjs');
require('../battle/wire.js');
const {
  HOME,
  CELL,
  STEP,
  Arena,
  block,
  blockCenter,
  blockKey,
  grid,
  resource,
  nearestNode,
  buildCheck,
  plans,
  snapshot,
  restore,
  encode,
} = B;
const at = (x, y) => ({ x: HOME.x + x, y: HOME.y + y });
function village(count = 1) {
  const a = new Arena(
    ['poet', 'angel', 'smith', 'pilot']
      .slice(0, count)
      .map((hero, i) => ({ id: i + 1, name: '玩家' + (i + 1), hero })),
    827
  );
  a.s.mobs = [];
  a.spawnAt = 1e6;
  a.s.raidAt = 1e6;
  const s = a.s;
  const issue = (op, fields = {}, id = 1) => a.input(id, { op, ...fields });
  function build(kind, x, y, id = 1) {
    assert.equal(issue('build', { kind, ...at(x, y) }, id), true, kind + ' ' + a.reason);
    return s.buildings.at(-1);
  }
  function advance(t) {
    for (let i = 0; i < Math.round(t / STEP); i++) a.step();
    a.takeEvents();
  }
  const [p, q] = s.players;
  return { a, s, p, q, hall: s.buildings[0], build, advance, issue };
}
test('网格吸附、领主限制、碰撞和资源由模拟器判定，失败不收钱', () => {
  const { a, s, p, q, issue, build, hall } = village(2);
  const before = { ...q.bag };
  const hotel = build('hotel', -202, 14);
  assert.equal(hotel.x, HOME.x - 216);
  assert.equal(hotel.y, HOME.y);
  assert.deepEqual(p.bag, { gold: 250, wood: 124, stone: 64 });
  for (const [kind, where] of [
    ['hotel', at(-144, 0)],
    ['wall', at(-36, 36)],
    ['hall', at(216, 0)],
    ['__proto__', at(216, 0)],
    ['constructor', at(216, 0)],
    [['tower'], at(-180, 108)],
    ['wall', at(3256, 70)],
    ['tower', { x: Infinity, y: p.y }],
    ['wall', { x: p.x, y: NaN }],
    ['road', at(-252, 252)],
  ])
    assert.equal(issue('build', { kind, ...where, owner: p.id, cost: [0, 0, 0] }, 2), false);
  assert.deepEqual(q.bag, before);
  assert.equal(s.buildings.length, 2);
  assert.equal(issue('recycle', { id: hall.id }), false);
  assert.equal(issue('price', { id: hotel.id, rate: 2 }, 2), false);
  assert.equal(issue('price', { id: hotel.id, rate: '2' }), false);
  assert.equal(issue('upgrade', { id: hotel.id, level: 1 }, 2), false);
  assert.equal(issue('recycle', { id: hotel.id }, 2), false);
  const post = build('barracks', 216, 0);
  assert.equal(issue('build', { kind: 'barracks', ...at(0, 216) }), false);
  assert.match(a.reason, /上限/);
  p.bag.gold = 0;
  assert.equal(issue('upgrade', { id: post.id, level: 1 }), false);
  assert.match(a.reason, /金币/);
  assert.equal(issue('build', { kind: 'tower', ...at(108, 108) }), false);
  assert.equal(p.stats.built, 2);
  p.hp = 0;
  assert.equal(issue('recall'), false);
  assert.equal(issue('build', { kind: 'wall', ...at(108, 108) }), false);
});
test('房价不改在住订单，增房按新价接客，酒店回血并给其他玩家分红', () => {
  const { s, build, advance, issue, p, q } = village(2);
  const b = build('hotel', -144, 0);
  p.hp -= 70;
  assert.ok(issue('price', { id: b.id, rate: 2 }));
  assert.equal(b.rooms[0].rate, 1);
  assert.ok(issue('upgrade', { id: b.id, level: 1, civ: 1 }));
  assert.equal(b.rooms.length, 2);
  assert.equal(b.rooms[1].rate, 2);
  assert.equal(issue('upgrade', { id: b.id, level: 1 }), false);
  advance(3);
  assert.equal(p.hp, p.max - 70 + 14);
  advance(7);
  assert.deepEqual([b.served, b.earned, p.stats.income, q.stats.income], [1, 22, 22, 6]);
  assert.equal(b.rooms[0].rate, 2);
  assert.equal(s.buildings.length, 2);
  advance(6);
  assert.deepEqual([b.served, b.earned, p.stats.income, q.stats.income], [2, 64, 64, 18]);
  assert.ok(issue('upgrade', { id: b.id, level: 2 }));
  assert.equal(b.lv, 3);
  assert.equal(b.rooms.length, 3);
  assert.equal(issue('upgrade', { id: b.id, level: 3 }), false);
});
test('工坊持续产料，拆除返还六成，城心升级避免多人重复扣款，协修受距离和冷却限制', () => {
  const { a, build, hall, p, q, advance, issue } = village(2);
  const b = build('mill', -216, 0);
  const prev = { ...p.bag };
  advance(12);
  assert.equal(p.bag.wood, prev.wood + 6);
  assert.equal(p.bag.stone, prev.stone + 4);
  const before = p.bag.gold;
  assert.ok(issue('recycle', { id: b.id }));
  assert.equal(p.bag.gold, before + 48);
  assert.equal(issue('recycle', { id: b.id }), false);
  const other = { ...q.bag };
  assert.ok(issue('upgrade', { id: hall.id, level: 1 }));
  assert.equal(issue('upgrade', { id: hall.id, level: 1 }, 2), false);
  assert.deepEqual(q.bag, other);
  const tower = build('tower', -108, 108);
  a.breakBuilding(tower, 119);
  a.breakBuilding(hall, 950);
  const gold = q.bag.gold;
  assert.ok(issue('repair', { id: tower.id }, 2));
  assert.equal(tower.hp, tower.max);
  assert.equal(q.bag.gold, gold - 6);
  assert.equal(issue('repair', { id: hall.id }, 2), false);
  advance(2);
  q.y += 1000;
  assert.equal(issue('repair', { id: hall.id }, 2), false);
  assert.ok(issue('recall', {}, 2));
  assert.equal(issue('recall', {}, 2), false);
  assert.ok(issue('repair', { id: hall.id }, 2));
  assert.equal(hall.hp, hall.max - 350);
  assert.equal(q.stats.repairs, 719);
});
test('采集物按地块同步，80 秒再生，建成的路覆盖资源，拆掉后可再次采集', () => {
  const { s, p, q, issue, build, advance } = village(2);
  const pt = nearestNode(s, p, 275);
  assert.ok(pt);
  assert.equal(pt.node, 'stone');
  const key = blockKey(pt.i, pt.j);
  const start = p.bag.stone;
  assert.ok(issue('harvest', { x: pt.x, y: pt.y }));
  assert.equal(p.bag.stone, start + 18);
  assert.equal(s.cut[key], 80);
  Object.assign(q, { x: pt.x, y: pt.y });
  assert.equal(issue('harvest', pt, 2), false);
  assert.equal(issue('harvest', at(-396, 36)), false);
  const b = build('road', pt.x - HOME.x, pt.y - HOME.y);
  advance(80);
  assert.equal(s.cut[key], undefined);
  assert.equal(resource(s, pt.i, pt.j), null);
  assert.ok(issue('recycle', { id: b.id }));
  assert.ok(resource(s, pt.i, pt.j));
  assert.ok(issue('harvest', { x: pt.x, y: pt.y }, 2));
  assert.equal(p.stats.gathered, 1);
  assert.equal(q.stats.gathered, 1);
});
test('远处负坐标按种子生成，六种地貌可达，水上只能铺路，走出旧地图后仍能建造及回城', () => {
  const { a, s, p, issue } = village();
  const seen = new Set(),
    tiles = [];
  for (let i = -3000; i < -2920; i++)
    for (let j = 3210; j < 3260; j++) {
      const tile = block(s.seed, i, j);
      seen.add(tile.biome);
      tiles.push(tile);
    }
  assert.equal(seen.size, B.BIOMES.length);
  const water = tiles.find((t) => t.biome === 4);
  const { i, j, x, y } = water;
  assert.deepEqual(block(s.seed, i, j), water);
  assert.deepEqual(grid({ x, y }), { i, j });
  assert.deepEqual(blockCenter(i, j), { x, y });
  assert.ok(buildCheck(s, p, 'road', water));
  Object.assign(p, { x, y });
  assert.ok(B.mapWindow(p).x < 0 && B.mapWindow(p).y > B.H);
  assert.ok(a.movement(p) < 1);
  assert.match(buildCheck(s, p, 'wall', p), /浅滩/);
  assert.ok(issue('build', { kind: 'road', x, y }));
  assert.ok(a.movement(p) > 1);
  const tree = tiles.find((t) => t.node === 'maple');
  p.x = tree.x;
  p.y = tree.y;
  const wood = p.bag.wood;
  assert.ok(issue('harvest', tree));
  assert.equal(p.bag.wood, wood + 24);
  assert.ok(issue('build', { kind: 'tower', x: p.x, y: p.y }));
  assert.ok(issue('recall'));
  assert.ok(B.distance(p, HOME) < 200);
  assert.equal(s.buildings.length, 3);
});
test('兵营赠兵仅一次，付费队列能退费，升级加速，破坏后保留已训练士兵并退排队费用', () => {
  const { a, build, s, issue, p, advance } = village();
  const b = build('barracks', 216, 0);
  const train = (kind) => issue('train', { id: b.id, kind });
  assert.equal(b.queue[0].free, true);
  assert.equal(issue('cancel', { id: b.id, ticket: b.queue[0].id }), false);
  assert.equal(train('constructor'), false);
  const before = { ...p.bag };
  assert.ok(train('archer'));
  const ticket = b.queue[1].id;
  assert.ok(issue('cancel', { id: b.id, ticket }));
  assert.equal(issue('cancel', { id: b.id, ticket }), false);
  assert.deepEqual(p.bag, before);
  assert.ok(train('archer'));
  assert.ok(train('wizard'));
  assert.equal(train('knight'), false);
  advance(4.1);
  assert.equal(s.troops.length, 1);
  assert.ok(issue('upgrade', { id: b.id, level: 1 }));
  advance(3.6);
  assert.deepEqual(
    s.troops.map((u) => u.kind),
    ['knight', 'archer']
  );
  assert.equal(issue('recycle', { id: b.id }), false);
  const gold = p.bag.gold;
  a.breakBuilding(b, b.max);
  assert.equal(p.bag.gold, gold + 65);
  assert.ok(!s.buildings.includes(b));
  p.bag.gold += 100;
  const again = build('barracks', 216, 0);
  assert.equal(again.queue.length, 0);
  assert.equal(s.troops.length, 2);
  assert.equal(issue('recycle', { id: again.id }), false);
});
test('士兵独立学技、手动与自动施法、命令和休整。其他玩家无法越权控制', () => {
  const { a, s, p, build, issue, advance } = village(2);
  const camp = build('barracks', 216, 0);
  build('barracks', -216, 0, 2);
  assert.ok(issue('train', { id: camp.id, kind: 'archer' }));
  advance(9.3);
  const own = s.troops.filter((u) => u.owner === 1),
    unit = own[0],
    id = unit.id;
  const ally = s.troops.find((u) => u.owner === 2);
  assert.equal(own.length, 2);
  for (const fields of [
    { op: 'teach', slot: 1, level: 0 },
    { op: 'use', slot: 1 },
    { op: 'auto', on: false },
    { op: 'order', mode: 'follow' },
  ])
    assert.equal(a.input(2, { ...fields, id, owner: 2 }), false);
  assert.equal(issue('use', { id, slot: 0 }), false);
  assert.ok(issue('teach', { id, slot: 0, level: 0 }));
  assert.equal(issue('teach', { id, slot: 0, level: 0 }), false);
  assert.deepEqual(own[1].skills, [0, 0]);
  assert.ok(issue('auto', { id, on: false }));
  assert.equal(issue('use', { id, slot: 0 }), false);
  const m = a.spawn(6, { x: unit.x + 20, y: unit.y });
  m.max = m.hp = 700;
  assert.ok(issue('use', { id, slot: 0 }));
  assert.ok(unit.damage > 0 && unit.damage === p.stats.army);
  assert.ok(m.hp < 700);
  assert.equal(issue('use', { id, slot: 0 }), false);
  assert.equal(issue('order', { id, mode: 'post', ...at(6000, 0) }), false);
  assert.equal(issue('order', { id, mode: 'focus', target: 301002 }), false);
  assert.ok(issue('order', { id, mode: 'focus', target: m.id }));
  assert.ok(issue('order', { mode: 'post', all: true, ...at(50, 35) }));
  assert.ok(own.every((u) => u.mode === 'post'));
  assert.equal(ally.mode, 'guard');
  assert.ok(issue('order', { id, mode: 'follow' }));
  assert.equal(own[1].mode, 'post');
  a.trainXP(unit, p, 24);
  assert.ok(issue('teach', { id, slot: 1, level: 0 }));
  assert.ok(issue('auto', { id, on: true }));
  m.max = m.hp = 50000;
  advance(0.3);
  assert.ok(unit.casts >= 2);
  a.wound(unit, 5000);
  assert.equal(unit.hp, 0);
  s.mobs = [];
  advance(18.1);
  assert.ok(unit.hp > 0 && unit.skills[1] === 1);
});
test('城墙截住飞弹和攻城怪，墙毁后继续攻击城心，城破失败后本局停止', () => {
  const { a, s, build, hall, issue } = village();
  const b = build('wall', 108, 36);
  const m = a.spawn(0, at(180, 36));
  m.raid = 1;
  m.power = 50;
  a.missile(m, Math.PI, 990, 77);
  a.projectiles();
  assert.equal(s.shots.length, 0);
  assert.equal(b.hp, plans.wall.hp - 77);
  assert.equal(hall.hp, hall.max);
  m.atk = 0;
  s.t = 2;
  for (let i = 0; i < 9; i++) a.enemies();
  assert.ok(b.hp < plans.wall.hp - 77 && hall.hp === hall.max);
  s.t = 5;
  a.breakBuilding(b, b.hp);
  assert.ok(!s.buildings.includes(b));
  m.x = hall.x + 75;
  m.atk = 0;
  m.power = 10000;
  a.enemies();
  assert.equal(hall.hp, 0);
  assert.equal(s.result, 'loss');
  assert.match(s.why, /失守/);
  const time = s.t;
  a.step();
  assert.equal(s.t, time);
  assert.equal(issue('upgrade', { id: hall.id, level: 1 }), false);
});
test('入夜和白天轮替，进攻有方向和倒计时，决战自动回防，首领能直接威胁城心', () => {
  const { a, s, p, advance, hall } = village();
  assert.equal(B.nightAt(40), 0);
  assert.equal(B.nightAt(86), 1);
  assert.equal(B.nightAt(120), 0);
  s.raidAt = s.t + 1;
  const next = B.raidInfo(s);
  advance(1);
  assert.equal(s.raids, 1);
  const mob = s.mobs.find((m) => m.raid);
  assert.ok(Math.abs(Math.cos(next.angle) - (mob.x - hall.x) / B.distance(mob, hall)) < 0.3);
  const day = s.raidAt - s.t,
    count = s.mobs.length;
  s.mobs = [];
  s.t = 80;
  s.raidAt = 80;
  a.raid();
  assert.ok(s.raidAt - s.t < day && s.mobs.length > count);
  Object.assign(p, at(-19043, 6294));
  a.nextBoss = 5;
  s.t = B.FINALE;
  a.direct();
  assert.equal(s.final, true);
  assert.ok(B.distance(p, hall) < 250);
  assert.equal(s.mobs[0].index, 11);
  a.enemies();
  assert.ok(s.shots.some((b) => b.kind === 'circle' && b.x === hall.x && b.y === hall.y));
});
test('联机压缩快照还原建筑、队列、士兵、地块修改、进攻标志和坐标，无模拟器控制状态', () => {
  const { a, s, p, build, advance, issue } = village();
  build('hotel', -216, 0);
  const camp = build('barracks', 216, 0);
  build('wall', 36, -108);
  build('road', 36, 108);
  assert.ok(issue('train', { id: camp.id, kind: 'wizard' }));
  assert.ok(issue('harvest', nearestNode(s, p, 275)));
  advance(5);
  a.raid();
  s.raidAt = s.t;
  a.raid();
  const frame = restore(JSON.parse(encode(snapshot(s))));
  assert.equal(frame.seed, s.seed);
  assert.ok(frame.mobs.some((m) => m.raid === 1));
  assert.deepEqual(frame.cut, s.cut);
  assert.equal(frame.troops[0].kind, 'knight');
  assert.equal(frame.buildings[2].queue[0].kind, 'wizard');
  assert.equal(frame.buildings[1].rooms[0].rate, 1);
  assert.equal(frame.buildings[3].span, 1);
  assert.equal(frame.buildings[4].x, HOME.x + CELL / 2);
  assert.equal(frame.controls, undefined);
});

test('同一名英雄可混搭不同文明，二级分支生效，不能伪造文明或用三级改签', () => {
  const { build, a, s, p, issue } = village();
  const h = build('hotel', -144, 0),
    t = build('tower', 108, 108);
  const old = { ...p.bag };
  for (const civ of [-1, 3, '2', null, [], {}])
    assert.equal(issue('upgrade', { id: h.id, level: 1, civ }), false);
  assert.deepEqual(p.bag, old);
  assert.ok(issue('upgrade', { id: h.id, level: 1, civ: 2 }));
  assert.equal(h.rooms[0].pay, 22);
  assert.equal(h.rooms[1].pay, 28);
  assert.ok(issue('upgrade', { id: t.id, level: 1, civ: 1 }));
  const foe = a.spawn(6, at(244, 108));
  a.sentry(t, p);
  assert.ok(foe.slow > s.t);
  assert.equal(h.civ, 2);
  assert.equal(t.civ, 1);
  B.credit(p, [300, 120, 60]);
  assert.equal(issue('upgrade', { id: h.id, level: 2, civ: 0 }), false);
  assert.ok(issue('upgrade', { id: h.id, level: 2 }));
  assert.equal(h.civ, 2);
});
test('三系哨塔火力、射程与兵营冷却、休整、编制效果与选择一致', () => {
  for (const civ of [0, 1, 2]) {
    const { a, s, p, issue, advance, build } = village();
    B.credit(p, [300, 120, 60]);
    const post = build('barracks', 216, 0),
      tower = build('tower', -108, 108);
    const inn = build('hotel', -144, 0);
    for (const b of [post, tower, inn]) assert.ok(issue('upgrade', { id: b.id, level: 1, civ }));
    assert.equal(B.armyLimit(post), civ === 2 ? 7 : 5);
    assert.equal(B.defenseRange(tower), civ === 2 ? 520 : 425);
    assert.equal(B.roomHeal(inn, 1), civ === 0 ? 33 : 22);
    const energy = p.energy;
    advance(3.2);
    if (civ === 1) assert.ok(p.energy >= energy + 4);
    const u = s.troops[0];
    assert.ok(issue('teach', { id: u.id, slot: 1, level: 0 }));
    assert.ok(issue('use', { id: u.id, slot: 1 }));
    assert.equal(Math.round((u.cd[1] - s.t) * 100), civ === 0 ? 675 : 900);
    a.wound(u, 5000);
    assert.equal(Math.round(u.back - s.t), civ === 1 ? 9 : 18);
    const foe = a.spawn(6, at(-220, 108));
    tower.atk = 0;
    a.sentry(tower, p);
    assert.equal(foe.max - foe.hp, civ === 0 ? 65 : 50);
  }
});
test('工坊消耗真实资源制药和范围抢修，自动喝药受生命、背包、间隔限制，能抢修队友建筑', () => {
  const { a, build, p, issue, hall, s, advance } = village(2);
  const mill = build('mill', -144, 0),
    tower = build('tower', 108, 108, 2),
    far = build('wall', 324, 36, 2);
  const craft = (item, who = 1) => issue('craft', { id: mill.id, item }, who);
  const before = { ...p.bag };
  assert.equal(craft('tonic', 2), false);
  assert.equal(craft('__proto__'), false);
  assert.equal(craft('patch'), false);
  assert.deepEqual(p.bag, before);
  assert.ok(craft('tonic'));
  assert.ok(craft('tonic'));
  assert.equal(craft('tonic'), false);
  assert.equal(p.bag.gold, before.gold - 64);
  assert.equal(p.bag.wood, before.wood - 16);
  advance(1);
  assert.equal(p.tonics.length, 2);
  p.hp = 50;
  advance(0.1);
  assert.equal(p.hp, 50 + Math.round(0.25 * p.max));
  assert.equal(p.tonics.length, 1);
  p.hp = 20;
  advance(0.1);
  assert.equal(p.hp, 20);
  a.breakBuilding(tower, 270);
  a.breakBuilding(hall, 70);
  a.breakBuilding(far, 40);
  assert.ok(craft('patch'));
  assert.equal(tower.hp, tower.max - 100);
  assert.equal(hall.hp, hall.max);
  assert.equal(far.hp, far.max - 40);
  assert.equal(p.stats.repairs, 240);
  assert.equal(craft('patch'), false);
  advance(18);
  assert.equal(p.tonics.length, 0);
  assert.ok(p.hp >= 20 + Math.round(0.25 * p.max));
  assert.ok(mill.patchAt > s.t);
});
