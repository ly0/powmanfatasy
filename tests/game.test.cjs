'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
for (const f of ['world', 'terrain', 'data', 'game', 'combat', 'explore']) require('../js/' + f + '.js');
const { Game, BUILD, TROOPS, CIV, dist, capacity, cell, abilityCD } = Valley;
function run(g, seconds, check) {
  for (let i = 0; i < Math.round(30 * seconds); i++) {
    g.tick(1 / 30);
    if (check) check();
  }
}
function setUp(id) {
  const g = new Game();
  assert.ok(g.research(id));
  const hotel = g.place('hotel', 886, 409);
  const barracks = g.place('barracks', 630, 658);
  const special = g.place(CIV[id].building, 850, 662);
  assert.ok(hotel && barracks && special);
  return { g, s: g.s, hotel, barracks, special };
}
test('非法地块、重复放置、未解锁、资源不足都不扣钱', () => {
  const g = new Game(),
    s = g.s;
  for (const [k, x, y] of [
    ['barracks', 634, 426],
    ['hotel', 646, 497],
    ['hotel', 1090, 268],
    ['tower', 1480, 440],
    ['temple', 880, 391],
    ['hotel', 84, 84],
    ['hall', 885, 409],
  ]) {
    const before = g.snapshot();
    assert.equal(g.place(k, x, y), false, k + ':' + x);
    assert.equal(g.snapshot(), before);
  }
  s.g = 0;
  assert.equal(g.place('hotel', 886, 409), false);
  assert.equal(g.research('dao'), true); // the first research costs only knowledge
  assert.equal(g.research('tech'), false);
  assert.deepEqual([s.g, s.k, s.l], [0, 0, 320]);
});
test('三种房价可换取不同客流与收入，在住订单不受后续调价影响', () => {
  const stats = [];
  for (let rate = 0; rate < 3; rate++) {
    const g = new Game(),
      b = g.place('hotel', 886, 409);
    assert.equal(b.rooms[0].fee, 28);
    b.rate = rate;
    run(g, 10.1);
    assert.equal(b.earned >= 28, true);
    run(g, 170, () => assert.ok(b.rooms.length <= capacity(b)));
    assert.equal(b.earned, g.s.stats.earn);
    assert.equal(b.served, g.s.stats.served);
    assert.equal(g.s.raid, null);
    stats.push([b.served, b.earned, g.s.k]);
    assert.ok(g.upgrade(b));
    assert.equal(capacity(b), 4);
    g.raze(b, true);
    assert.equal(g.s.guests.length, 0);
  }
  for (let i = 0; i < 2; i++) {
    assert.ok(stats[i][0] > stats[i + 1][0]);
    assert.ok(stats[i][1] < stats[i + 1][1]);
    assert.ok(stats[i][2] > stats[i + 1][2]);
  }
});
test('兵营按顺序训练，预占兵位，取消和拆除按规则退款', () => {
  const g = new Game(),
    s = g.s,
    b = g.place('barracks', 630, 658);
  assert.equal(g.train(b, 'adept'), false);
  const before = s.g;
  g.train(b, 'archer');
  g.train(b, 'knight');
  assert.equal(g.pop, 4);
  assert.equal(s.g, before - 140);
  g.cancel(b, 0);
  assert.equal(s.g, before - 65);
  run(g, 4.1);
  assert.equal(g.pop, 3);
  assert.equal(g.allies.at(-1).kind, 'knight');
  const b2 = g.place('barracks', 886, 409);
  run(g, 6);
  for (let i = 0; i < 5; i++) assert.ok(g.train(b, 'knight'));
  assert.equal(g.pop, g.limit);
  assert.equal(g.train(b2, 'knight'), false);
  const cash = s.g;
  g.raze(b, true);
  assert.equal(g.pop, 3);
  assert.equal(s.g, cash + 65 * 5 + 90);
  assert.equal(g.raze(g.find('hall'), true), false);
});
test('友军过河必经木桥，途中新建建筑会重新寻路', () => {
  const g = new Game();
  g.s.units = g.allies;
  const [u] = g.allies,
    goal = { x: 1310, y: 677 };
  g.order([u], goal);
  run(g, 0.6);
  assert.ok(g.place('tower', 941, 458));
  let crossed = false;
  run(g, 15, () => {
    if (u.x > 1080 && u.x < 1140) {
      crossed = true;
      assert.ok(u.y >= 468 && u.y <= 518, '桥外坐标 ' + JSON.stringify([u.x, u.y]));
    }
    assert.equal(g.nav.grid[cell(u.x, u.y)], 0);
  });
  assert.ok(crossed);
  assert.ok(dist(u, goal) < 8);
});
test('每个兵种都能独立学习两个技能，冷却中不能重复施放', () => {
  for (const [id, t] of Object.entries(TROOPS)) {
    if (!t.g) continue;
    const g = new Game();
    const u = g.spawn(id, 1200, 497);
    assert.equal(g.learn(u, 0), true);
    assert.equal(g.learn(u, 0), false);
    assert.equal(g.learn(u, 1), false);
    assert.equal(g.allies[0].skills.length, 0);
    g.giveXP(u, 30);
    assert.ok(g.learn(u, 1));
    assert.ok(g.cast(u, 0), id);
    assert.ok(u.cool[0] > 0);
    assert.equal(g.cast(u, 0), false);
    g.spawn('brute', 1223, 478);
    u.hp = 40;
    assert.ok(g.cast(u, 1), id);
    assert.ok(u.cool[1] > 0);
  }
});
for (const id in CIV) {
  test(id + ' 从一阶发展到三阶，无需交战即可获得足够学识', () => {
    const { g, s, special } = setUp(id);
    assert.equal(s.main, id);
    assert.equal(g.allies.at(-1).kind, CIV[id].unit);
    assert.equal(g.research(id), false);
    run(g, 160);
    assert.equal(s.raid, null);
    assert.ok(g.research(id));
    assert.match(g.researchError(id), /2 级/);
    assert.ok(g.upgrade(special));
    run(g, 180);
    assert.ok(g.research(id));
    assert.equal(s.civ[id], 3);
    assert.equal(g.research(id), false);
    const u = g.allies[0];
    u.hp = 20;
    special.hp = 23;
    assert.ok(g.power(id));
    if (id === 'dao') {
      assert.equal(u.hp, u.max);
      assert.equal(u.guard, 12);
    }
    if (id === 'arc') {
      assert.ok(g.enemies.filter((e) => e.base === g.find('camp').id).every((e) => e.ice === 10));
      assert.ok(g.enemies.some((e) => e.ice === 0));
      assert.ok(s.raid > 0);
    }
    if (id === 'tech') {
      assert.equal(special.hp, special.max);
      assert.ok(s.overdrive > 0);
    }
    assert.equal(g.power(id), false);
  });
  test(id + ' 经营、招募、学习技能、攻营、继续经营、开发东岸', () => {
    const { g, s, barracks } = setUp(id);
    g.train(barracks, 'knight');
    g.train(barracks, CIV[id].unit);
    run(g, 28);
    assert.ok(s.stats.served >= 3);
    assert.equal(s.stats.trained, 2);
    assert.equal(g.allies.length, 5);
    for (const u of g.allies) assert.ok(g.learn(u, 0));
    const camp = g.find('camp');
    g.order(g.allies, camp);
    run(g, 60);
    assert.equal(s.result, 'play');
    assert.ok(!g.find('camp'));
    assert.equal(s.raid, null);
    assert.ok(s.cleared.fang > 0);
    assert.equal(s.stats.forts, 1);
    assert.equal(s.buildings.filter((b) => b.kind === 'fort').length, 8);
    assert.ok(g.enemies.every((u) => u.base !== camp.id));
    const old = s.time,
      earned = s.stats.earn;
    run(g, 20);
    assert.ok(s.time > old && s.stats.earn > earned);
    assert.ok(g.place('house', 1274, 415));
  });
}
test('兼修保留兵种和建筑，主修技能共用冷却，空放不消耗', () => {
  const { g, s, barracks } = setUp('dao');
  run(g, 154);
  for (const id of ['arc', 'tech']) assert.ok(g.research(id));
  assert.ok(g.place('academy', 586, 267));
  assert.ok(g.place('factory', 756, 277));
  assert.equal(s.main, 'dao');
  const [u, v] = g.allies.slice(-2);
  assert.ok(g.invoke('dao', u, []));
  assert.equal(u.level, 2);
  assert.equal(u.points, 2);
  assert.equal(s.abilityLeft, abilityCD);
  g.setMain('arc');
  assert.equal(g.invoke('arc', { x: 920, y: 505 }, [v]), false);
  run(g, 36);
  const location = { x: 896, y: 483 };
  assert.ok(g.invoke('arc', location, [v]));
  assert.equal(dist(v, location), 0);
  assert.ok(dist(u, v) > 46);
  run(g, 36);
  g.setMain('tech');
  assert.ok(g.train(barracks, 'witch'));
  assert.ok(g.train(barracks, 'adept'));
  assert.equal(g.invoke('tech', location, []), false);
  assert.equal(s.abilityLeft, 0);
  const b = g.find('camp');
  assert.ok(g.invoke('tech', b, []));
  assert.equal(b.hp, b.max - 180);
  assert.ok(s.raid > 0);
});
test('存档可接续在途访客、订单、训练、技能和移动指令', () => {
  const { g, hotel, barracks } = setUp('tech');
  g.learn(g.allies[1], 1);
  hotel.rate = 2;
  g.train(barracks, 'gunner');
  g.order(g.allies, { x: 675, y: 750 });
  run(g, 1.2);
  const loaded = new Game(JSON.parse(g.snapshot()));
  assert.equal(loaded.find('hotel').rate, 2);
  assert.ok(loaded.s.guests.length);
  assert.deepEqual(loaded.allies[1].skills, [1]);
  assert.ok(loaded.allies[0].order);
  assert.ok(loaded.find('barracks').queue.length);
  run(loaded, 28);
  assert.ok(loaded.s.stats.earn >= 28);
  assert.equal(loaded.s.stats.trained, 1);
  assert.ok(loaded.allies.some((u) => u.kind === 'gunner'));
  assert.throws(() => new Game({ version: 0 }));
});
test('放弃防守后会收到反击并失败，开战前城镇可持续经营', () => {
  const g = new Game();
  run(g, 420);
  assert.equal(g.s.raid, null);
  g.order(g.allies, g.find('camp'));
  run(g, 45);
  assert.equal(g.allies.length, 0);
  assert.ok(g.s.raid > 0);
  run(g, 500);
  assert.ok(g.s.wave >= 1);
  assert.equal(g.s.result, 'loss');
});
test('转职保留老兵的经验和血量比例，退回技能点，重新学习专属技能', () => {
  const g = new Game(),
    u = g.allies[0];
  assert.ok(g.research('dao'));
  assert.equal(g.retrain(u, 'dao'), false);
  assert.ok(g.place('temple', 850, 662));
  g.giveXP(u, 37);
  g.learn(u, 0);
  g.learn(u, 1);
  u.hp = u.max * 0.6;
  const coins = g.s.g,
    oldId = u.id;
  assert.ok(g.retrain(u, 'dao'));
  assert.equal(u.id, oldId);
  assert.equal(u.level, 2);
  assert.equal(u.xp, 7);
  assert.ok(Math.abs(u.hp / u.max - 0.6) < 0.01);
  assert.equal(g.s.g, coins - 55);
  assert.equal(u.kind, 'adept');
  assert.deepEqual(u.skills, []);
  assert.equal(u.points, 2);
  assert.ok(g.learn(u, 1));
  assert.ok(g.cast(u, 1));
  assert.ok(u.hp / u.max > 0.9);
});
test('近距离放置辅助和建筑推荐点不占用保留地，移动不会穿过新建筑', () => {
  const g = new Game(),
    s = g.s;
  for (const k of ['house', 'mill', 'tower', 'barracks', 'hotel']) {
    const { x, y } = g.plots(k)[0],
      p = g.snap(k, x, Math.round(y + BUILD[k].foot * 0.66));
    assert.equal(p.error, '');
    assert.ok(g.place(k, p.x, p.y));
  }
  s.units = g.allies;
  g.order(g.allies, { x: 1450, y: 542 });
  run(g, 24, () => {
    for (const u of g.allies) assert.equal(g.nav.grid[cell(u.x, u.y)], 0);
  });
  assert.ok(g.allies.every((u) => u.x > 1380));
});
test('旧版河谷进度接入开放世界，读档不重复生成敌军和城镇', () => {
  const g = new Game();
  g.research('dao');
  const inn = g.place('hotel', 886, 409);
  const old = JSON.parse(g.snapshot());
  old.version = 1;
  old.result = 'peace';
  old.buildings = old.buildings.filter((b) => !b.enemy);
  old.units = old.units.filter((u) => !u.enemy);
  for (const a of [...old.units, ...old.buildings]) delete a.owner;
  for (const k of ['open', 'uid', 'cleared', 'trade', 'marks', 'regions', 'nextExplore', 'travel'])
    delete old[k];
  const migrated = new Game(old);
  assert.equal(migrated.s.result, 'play');
  assert.equal(migrated.s.main, 'dao');
  assert.equal(migrated.allies.length, 3);
  assert.equal(migrated.find('hotel').id, inn.id);
  assert.equal(migrated.find('camp'), undefined);
  assert.equal(migrated.s.buildings.filter((b) => b.enemy).length, 8);
  const restored = new Game(JSON.parse(migrated.snapshot()));
  assert.equal(restored.s.units.length, migrated.s.units.length);
  assert.equal(restored.s.buildings.length, migrated.s.buildings.length);
  run(restored, 12);
  assert.ok(restored.s.stats.earn > 0);
});
