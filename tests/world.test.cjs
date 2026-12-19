'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { World } = require('../server/world.cjs');
const { frame } = require('../server/sync.cjs');
function advance(w, seconds) {
  for (let i = 0; i < seconds * 30; i++) w.tick();
}
function place(w, uid, kind) {
  const g = w.game;
  g.use(uid);
  const p = g.plots(kind)[0];
  assert.ok(p);
  const building = w.command(uid, {
    op: 'place',
    kind,
    x: p.x,
    y: Math.round(p.y + Valley.BUILD[kind].foot * 0.66),
  });
  assert.equal(building.owner, uid);
  return building;
}
test('32 位领主各有城址和建设用地，主城可通往全部探索点与据点', (t) => {
  const w = new World(':memory:');
  t.after(() => w.close());
  const g = w.game;
  for (let i = 1; i <= 32; i++) {
    const { uid } = w.join({ name: '城主' + i });
    assert.equal(uid, i);
    place(w, uid, 'hotel');
    place(w, uid, 'barracks');
    assert.equal(g.pop, 2);
    assert.equal(g.limit, 8);
  }
  assert.ok(w.join({ name: '后来的城主' }).error);
  for (const p of [...Valley.sites, ...Valley.strongholds, ...Valley.homesteads]) {
    const route = g.nav.route({ x: 707, y: 511 }, { x: p.x, y: p.y + 58 });
    assert.ok(route.length && Valley.dist(p, route.at(-1)) < 142, p.name || String(p.x));
  }
  advance(w, 15);
  for (const r of Object.values(g.realms)) assert.ok(r.stats.served >= 1);
});
test('领地独立，拒绝越权操作和非法坐标，共享建筑位置与在线状态', (t) => {
  const w = new World(':memory:');
  t.after(() => w.close());
  const a = w.join({ name: '经营者' }),
    b = w.join({ name: '将军' });
  const inn = place(w, a.uid, 'hotel');
  const unit = w.game.allies[0];
  const cash = w.game.realms[b.uid].g;
  for (const cmd of [
    { op: 'sell', id: inn.id },
    { op: 'upgrade', id: inn.id },
    { op: 'rate', id: inn.id, n: 2 },
    { op: 'learn', id: unit.id, n: 0 },
    { op: 'attack', ids: [unit.id], id: w.game.find('camp').id },
    { op: 'place', kind: 'house', x: Infinity, y: 40 },
    { op: 'research', kind: 'unknown' },
  ])
    assert.equal(w.command(b.uid, cmd), false);
  assert.equal(inn.rate, 1);
  assert.equal(unit.points, 1);
  assert.equal(w.game.realms[b.uid].g, cash);
  assert.equal(w.command(a.uid, { op: 'aid', id: b.uid }), true);
  assert.equal(w.game.realms[b.uid].g, cash + 50);
  const peer = { uid: b.uid, acks: [], events: [] };
  const { state } = frame(w, peer, true);
  assert.ok(state.buildings.find((o) => o.id === inn.id));
  assert.equal(state.buildings.find((o) => o.id === inn.id).rooms, undefined);
  assert.equal(state.people[a.uid].key, undefined);
  assert.equal(state.people[a.uid].g, undefined);
  assert.equal(frame(w, peer).state.units, undefined);
});
test('旅客与部队在领主离开后继续结算，重启后用恢复码接回原文明', (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'valley-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const file = path.join(temp, 'world.sqlite');
  const w = new World(file);
  const a = w.join({ name: '青云' }),
    b = w.join({ name: '晨星' });
  assert.ok(w.join({ name: '青云' }).error);
  assert.ok(w.join({ token: '无效' }).error);
  place(w, a.uid, 'hotel');
  const barracks = place(w, b.uid, 'barracks');
  assert.ok(w.command(a.uid, { op: 'research', kind: 'dao' }));
  assert.ok(w.command(b.uid, { op: 'research', kind: 'arc' }));
  assert.ok(w.command(b.uid, { op: 'train', kind: 'witch', id: barracks.id }));
  advance(w, 2);
  const saved = structuredClone(w.game.realms);
  w.close();
  const next = new World(file);
  try {
    assert.deepEqual(next.game.realms, saved);
    assert.equal(next.join({ token: a.token }).uid, a.uid);
    assert.equal(next.join({ token: b.token }).uid, b.uid);
    advance(next, 25);
    assert.ok(next.game.realms[a.uid].stats.served > 0);
    assert.equal(next.game.realms[b.uid].stats.served, 0);
    assert.equal(next.game.realms[b.uid].stats.trained, 1);
    assert.equal(next.game.realms[a.uid].main, 'dao');
    assert.equal(next.game.realms[b.uid].main, 'arc');
  } finally {
    next.close();
  }
});
test('共同出征，双方均获得战利品，世界不重置', (t) => {
  const w = new World(':memory:');
  t.after(() => w.close());
  const g = w.game;
  for (const uid of [1, 2]) {
    w.join({ name: '远征军' + uid });
    const b = place(w, uid, 'barracks');
    w.command(uid, { op: 'research', kind: uid === 1 ? 'dao' : 'tech' });
    for (const kind of ['knight', 'archer', 'knight', 'archer'])
      assert.ok(w.command(uid, { op: 'train', id: b.id, kind }));
  }
  advance(w, 26);
  const camp = g.find('camp');
  for (const uid of [2, 1]) {
    g.use(uid);
    for (const u of g.allies) g.learn(u, 0);
    assert.ok(w.command(uid, { op: 'attack', ids: g.allies.map((u) => u.id), id: camp.id }));
    advance(w, uid === 2 ? 6 : 38);
  }
  assert.equal(g.find('camp'), undefined);
  assert.equal(g.s.result, 'play');
  for (const uid of [1, 2]) {
    assert.ok(camp.attackers.includes(uid));
    assert.equal(g.realms[uid].stats.forts, 1);
    assert.equal(g.realms[uid].raid, null);
  }
});
test('共用一轮同步数据仍保留各自的队列和技能，跳帧后收到完整变化', (t) => {
  const { prepare } = require('../server/sync.cjs');
  const w = new World(':memory:');
  t.after(() => w.close());
  const peers = ['水月', '林海'].map((name) => ({ ...w.join({ name }), acks: [], events: [] }));
  const barracks = place(w, 1, 'barracks'),
    unit = w.game.allies[0];
  const first = prepare(w);
  for (const peer of peers) frame(w, peer, true, first);
  w.command(1, { op: 'learn', id: unit.id, n: 0 });
  w.command(1, { op: 'train', id: barracks.id, kind: 'archer' });
  const batch = prepare(w);
  const observer = frame(w, peers[1], false, batch);
  assert.equal(observer.state.buildings, undefined);
  assert.equal(observer.state.units, undefined);
  const owner = frame(w, peers[0], false, batch);
  assert.equal(owner.state.buildings[0].queue.length, 1);
  assert.deepEqual(owner.state.units[0].skills, [0]);
  w.command(1, { op: 'sell', id: barracks.id });
  const interim = prepare(w);
  assert.ok(frame(w, peers[0], false, interim).removed.includes(barracks.id));
  const newInn = place(w, 1, 'hotel');
  const next = frame(w, peers[1], false, prepare(w));
  assert.ok(next.removed.includes(barracks.id));
  const visibleInn = next.state.buildings.find((b) => b.id === newInn.id);
  assert.ok(visibleInn && !Object.hasOwn(visibleInn, 'rate'));
});
test('守军伤亡消息发给所属领主，阵亡不影响其他人的兵位', (t) => {
  const w = new World(':memory:');
  t.after(() => w.close());
  w.join({ name: '一' });
  w.join({ name: '二' });
  const g = w.game;
  g.use(2);
  const target = g.allies[0],
    events = [];
  w.emit = (uid, type, data) => {
    if (type === 'notice') events.push({ uid, msg: data.msg });
  };
  g.use(1);
  g.hit(g.enemies[0], target, 999, 'cut');
  g.cleanup();
  assert.equal(g.s.uid, 1);
  assert.equal(g.pop, 2);
  assert.deepEqual(events, [{ uid: 2, msg: '剑士阵亡' }]);
  g.use(2);
  assert.equal(g.pop, 1);
});
test('开通驿站、探索与调遣冷却分别记录，远方城址受保护', (t) => {
  const w = new World(':memory:');
  t.after(() => w.close());
  const g = w.game;
  w.join({ name: '山' });
  w.join({ name: '海' });
  const west = Valley.sites[0];
  g.use(1);
  assert.match(g.frontierError(Valley.homesteads[1].x + 202, Valley.homesteads[1].y), /其他领主/);
  const ids = g.allies.map((u) => u.id);
  assert.equal(w.command(1, { op: 'transit', ids, n: west.id }), false);
  assert.ok(w.command(1, { op: 'move', ids, x: west.x, y: west.y + 35 }));
  advance(w, 18);
  assert.ok(g.realms[1].marks.includes(west.id));
  assert.ok(!g.realms[2].marks.includes(west.id));
  assert.ok(w.command(1, { op: 'transit', ids, n: 0 }));
  assert.equal(w.command(1, { op: 'transit', ids, n: west.id }), false);
  advance(w, 21);
  assert.ok(w.command(1, { op: 'transit', ids, n: west.id }));
  assert.ok(g.allies.every((u) => Valley.dist(west, u) < 150));
  assert.equal(g.realms[2].travel, 0);
});
