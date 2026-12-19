'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const B = require('../server/arena.cjs');
require('../battle/wire.js');
const { Arena, roster, distance, STEP, LIMIT, FINALE, bounds } = B;
function arena(...list) {
  const a = new Arena(
    list.map((hero, i) => ({ id: i + 1, hero, name: '旅者' + (i + 1) })),
    301
  );
  a.capture = false;
  return a;
}
function advance(a, seconds) {
  for (let i = 0; i < Math.round(seconds / STEP); i++) a.step();
}
function quiet(...list) {
  const a = arena(...list);
  a.s.mobs = [];
  a.spawnAt = Infinity;
  return a;
}
const cast = (a, id, slot, target = {}) => a.input(id, { op: 'cast', slot, x: target.x, y: target.y });
test('三系各四人，所有技能均可施放，冷却、充能和闪避由模拟器裁定', () => {
  for (const i of [0, 1, 2]) assert.equal(Object.values(roster).filter((h) => h.faction === i).length, 4);
  for (const hero of Object.keys(roster)) {
    const a = quiet(hero),
      p = a.player(1),
      m = a.spawn(6, { x: p.x + 90, y: p.y });
    m.hp = m.max = 100000;
    p.hp -= 90;
    assert.equal(cast(a, 1, 2), false);
    for (const slot of [0, 1, 2, 3]) {
      if (slot === 2) p.energy = 100;
      assert.equal(cast(a, 1, slot, m), true, hero + slot);
      assert.equal(cast(a, 1, slot, m), false);
    }
    assert.equal(p.stats.casts, 3);
    assert.equal(p.energy, 0);
    advance(a, 4);
    assert.ok(p.stats.damage > 0, hero);
    assert.ok(p.x >= bounds.x && p.y >= bounds.y && p.x <= bounds.right && p.y <= bounds.bottom);
    assert.ok(p.energy > 0 && p.energy < 100);
  }
});
test('圣光铃在远处治疗受伤队友，满血转盾，单人可自保，颂歌拉起倒地队友', () => {
  const a = quiet('angel', 'poet', 'sage');
  const p = a.player(1),
    ally = a.player(2),
    other = a.player(3);
  ally.x = p.x + 568;
  ally.hp -= 78;
  assert.ok(cast(a, 1, 0, ally));
  advance(a, 2.6);
  assert.equal(ally.hp, ally.max);
  assert.ok(ally.guard > 0 && p.stats.heals >= 78);
  assert.equal(other.hp, other.max);
  a.hurt(other, 1000, other);
  p.energy = 100;
  assert.ok(cast(a, 1, 2));
  assert.equal(other.hp, Math.ceil(other.max * 0.75));
  assert.equal(p.stats.rescues, 1);
  const b = quiet('angel'),
    self = b.player(1);
  self.hp = 42;
  const m = b.spawn(6, { x: self.x + 200, y: self.y });
  cast(b, 1, 0);
  advance(b, 1);
  assert.ok(self.hp > 42 && m.hp < m.max);
});
test('四足机兵与重锤铁卫能拦截飞弹，火箭飞兵跃升可避开冲击', () => {
  for (const hero of ['walker', 'smith', 'ice']) {
    const a = quiet(hero, 'mage'),
      p = a.player(1),
      other = a.player(2);
    other.x = p.x - 38;
    assert.ok(cast(a, 1, 1, { x: p.x + 252, y: p.y }));
    const m = a.spawn(3, { x: p.x + 300, y: p.y });
    m.atk = 10;
    a.missile(m, Math.PI, 415, 95);
    advance(a, 0.78);
    assert.equal(a.s.shots.length, 0, hero);
    assert.ok(p.stats.blocks >= 95);
    assert.equal(p.hp, p.max);
    assert.equal(other.hp, other.max);
  }
  const a = quiet('pilot'),
    p = a.player(1);
  cast(a, 1, 1, { x: p.x + 220, y: p.y });
  a.hurt(p, 70, p);
  assert.equal(p.hp, p.max);
  advance(a, 2.2);
  a.hurt(p, 70, p);
  assert.equal(p.hp, p.max - 70);
});
test('所有主动技能只打怪，不伤队友。救援靠近读条，守护风铃有次数上限', () => {
  for (const hero of Object.keys(roster)) {
    const a = quiet(hero, 'angel'),
      p = a.player(1),
      friend = a.player(2);
    p.energy = 100;
    for (const slot of [0, 1, 2]) cast(a, 1, slot, friend);
    advance(a, 3);
    assert.equal(friend.hp, friend.max, hero);
  }
  const a = quiet('pilot', 'sage'),
    dead = a.player(1),
    hero = a.player(2);
  a.hurt(dead, 5000);
  assert.equal(cast(a, 1, 0), false);
  advance(a, 2);
  assert.equal(dead.hp, 0);
  assert.ok(dead.rescue > 1);
  advance(a, 0.3);
  assert.ok(dead.hp > 0);
  assert.equal(hero.stats.rescues, 1);
  const b = quiet('mage');
  for (const lives of [1, 0]) {
    b.hurt(b.player(1), 5000);
    advance(b, 6);
    assert.equal(b.s.lives, lives);
    assert.ok(b.player(1).hp > 0);
  }
  b.hurt(b.player(1), 5000);
  advance(b, 0.1);
  assert.equal(b.s.result, 'loss');
  assert.equal(b.input(1, { op: 'move', mx: 1, my: 1 }), false);
});
test('野外英雄按种子随机出现，远程招募、重复领取和错过时限均无效，全队共享伙伴', () => {
  const a = quiet('mage', 'angel'),
    p = a.player(1),
    ally = a.player(2);
  advance(a, 31);
  const w = a.s.wild;
  assert.ok(w && distance(w, p) > 300);
  assert.equal(a.input(1, { op: 'hire', id: w.id }), false);
  ally.x = p.x = w.x;
  ally.y = p.y = w.y;
  assert.equal(a.input(1, { op: 'hire', id: w.id + 1 }), false);
  assert.equal(a.input(2, { op: 'hire', id: w.id }), true);
  assert.equal(a.input(1, { op: 'hire', id: w.id }), false);
  assert.equal(a.s.pets.length, 1);
  assert.equal(a.s.pets[0].owner, 2);
  const m = a.spawn(6, { x: p.x + 109, y: p.y });
  p.atk = ally.atk = 999;
  a.hurt(ally, 999);
  advance(a, 1.2);
  assert.ok(m.hp < m.max);
  for (let i = 1; i < B.guests.length; i++) {
    a.encounterAt(p);
    const other = a.s.wild;
    p.x = other.x;
    p.y = other.y;
    assert.ok(a.input(1, { op: 'hire', id: other.id }));
  }
  assert.equal(new Set(a.s.pets.map((a) => a.index)).size, 6);
  const b = quiet('sage');
  b.encounterAt(b.player(1));
  b.s.wild.until = 0;
  assert.equal(b.input(1, { op: 'hire', id: b.s.wild.id }), false);
  b.explore();
  assert.equal(b.s.wild, null);
});
test('全队共享经验与宝箱，选择独立；超时自动选择，重放或伪造升级无效', () => {
  const a = quiet('pilot', 'mage');
  const p = a.player(1),
    q = a.player(2);
  q.hp = 100;
  a.drop('chest', p);
  a.step();
  assert.ok(p.energy >= 87 && q.energy >= 87 && q.hp > 100);
  a.gain(4);
  const o = p.offer;
  assert.equal(a.input(2, { op: 'pick', card: o.cards[0], offer: o.id }), false);
  assert.equal(a.input(1, { op: 'pick', card: '__proto__', offer: o.id }), false);
  assert.ok(a.input(1, { op: 'pick', card: o.cards[1], offer: o.id }));
  assert.equal(a.input(1, { op: 'pick', card: o.cards[0], offer: o.id }), false);
  advance(a, 12.2);
  assert.equal(q.offer, null);
  assert.equal(Object.keys(p.skills).length, 1);
  assert.equal(Object.keys(q.skills).length, 1);
});
test('只接受本人有效输入，移动不能加速或跑出地图，失联自动停步，快照不传指令', () => {
  const a = arena('smith', 'lotus'),
    p = a.player(1);
  for (const cmd of [
    null,
    {},
    { op: 'move', mx: NaN, my: 1 },
    { op: 'cast', slot: '0' },
    { op: 'cast', slot: 9 },
    { op: 'cast', slot: 1, x: Infinity, y: 0 },
    { op: 'hit', damage: 999 },
  ])
    assert.equal(a.input(1, cmd), false);
  assert.equal(a.input(9, { op: 'move', mx: 1, my: 1 }), false);
  const start = { ...p };
  a.input(1, { op: 'move', mx: 999999, my: -999999, id: 2 });
  advance(a, 1);
  assert.ok(distance(start, p) <= roster.smith.speed * 0.66 && distance(start, p) > 1);
  const stopped = { ...p };
  advance(a, 0.5);
  assert.equal(distance(stopped, p), 0);
  const view = B.restore(JSON.parse(B.encode(B.snapshot(a.s))));
  assert.equal(view.players[0].name, p.name);
  assert.equal(view.mobs[0].index, a.s.mobs[0].index);
  assert.equal(view.controls, undefined);
  assert.equal(view.mobs[0].r, a.s.mobs[0].r);
});
test('第 20 分钟刷出最终魔龙；到 22 分钟仍未击败时正常失败并停止时钟', () => {
  const a = quiet('angel'),
    s = a.s;
  a.nextBoss = 5;
  s.tick = FINALE / STEP - 1;
  a.step();
  assert.equal(s.final, true);
  assert.equal(s.mobs[0].index, 11);
  s.tick = LIMIT / STEP - 1;
  a.step();
  assert.equal(s.result, 'loss');
  assert.equal(s.t, LIMIT);
  a.step();
  assert.equal(s.t, LIMIT);
});

test('点名远程治疗时只允许选活着且在施法范围内的队友', () => {
  const a = quiet('angel', 'mage', 'sage');
  const p = a.player(1),
    friend = a.player(2),
    other = a.player(3);
  friend.x = p.x + 810;
  assert.equal(a.input(p.id, { op: 'cast', slot: 0, ally: 2 }), false);
  friend.x = other.x = p.x + 380;
  friend.hp -= 50;
  other.hp -= 130;
  assert.equal(a.input(p.id, { op: 'cast', slot: 0, ally: 88 }), false);
  assert.equal(a.input(2, { op: 'cast', slot: 0, ally: 3 }), false);
  assert.ok(a.input(1, { op: 'cast', slot: 0, ally: 2 }));
  advance(a, 0.2);
  assert.equal(friend.hp, friend.max - 31);
  assert.equal(other.hp, other.max - 130);
});

test('魔龙吐息有预警，可横移避开或由铁卫为同伴挡下', () => {
  for (const protect of ['miss', 'shield', 'exposed']) {
    const a = quiet('smith', 'sage'),
      tank = a.player(1),
      ally = a.player(2);
    const boss = a.spawn(11, { x: tank.x - 400, y: tank.y });
    boss.atk = 99;
    boss.hp = 100000;
    a.breath(boss, ally, [0]);
    if (protect === 'shield') cast(a, 1, 1, boss);
    if (protect === 'miss') ally.y += 118;
    advance(a, 1.25);
    assert.equal(ally.hp, ally.max);
    advance(a, 0.6);
    if (protect === 'exposed') assert.ok(ally.hp < ally.max);
    else assert.equal(ally.hp, ally.max);
    if (protect === 'shield') assert.ok(tank.stats.blocks > 0);
  }
});

test('共用小地图标记集结点，倒地时优先标出本人求救位置，救起后清除', () => {
  const a = quiet('smith', 'pilot'),
    p = a.player(1);
  const ping = (x, y) => a.input(1, { op: 'ping', x, y });
  assert.equal(ping('远', 0), false);
  assert.equal(ping(30, NaN), false);
  assert.ok(ping(bounds.x - 99, bounds.bottom + 99999));
  assert.equal(a.s.marks[0].x, bounds.x);
  assert.equal(a.s.marks[0].y, bounds.bottom);
  assert.equal(ping(1000, 1000), false);
  a.hurt(p, 1e4);
  assert.equal(a.s.marks.length, 0);
  assert.ok(ping(1000, 1000));
  assert.equal(a.s.marks[0].help, true);
  assert.equal(a.s.marks[0].x, p.x);
  assert.equal(a.s.marks[0].y, p.y);
  advance(a, 2.5);
  assert.ok(p.hp > 0);
  assert.equal(a.s.marks.length, 0);
  advance(a, 1);
  assert.ok(ping(1860, 645));
  advance(a, 6.6);
  assert.equal(a.s.marks.length, 0);
});
