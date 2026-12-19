'use strict';
// Seeded balance smoke test. Simulate ordinary movement and spell inputs
// on all 39,600 potential ticks. No direct edits to characters or clocks.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Arena, roster, LIMIT, FINALE, STEP, distance, W, H, HOME } = require('../server/arena.cjs');
function play(team, seed, hire) {
  const a = new Arena(
    team.map((hero, i) => ({ id: i + 1, name: hero, hero })),
    seed
  );
  a.capture = false;
  const s = a.s;
  const manage = (op, data) => a.input(1, { op, ...data });
  for (const [kind, x, y] of [
    ['hotel', -216, 0],
    ['barracks', 216, 0],
    ['tower', -108, 108],
  ])
    assert.ok(manage('build', { kind, x: HOME.x + x, y: HOME.y + y }), a.reason);
  const hall = s.buildings[0],
    post = s.buildings[2];
  assert.ok(manage('train', { id: post.id, kind: 'archer' }));
  for (let i = 0; i < LIMIT / STEP && s.result === 'run'; i++) {
    if (i % 9 === 0) {
      if (i % 90 === 0) {
        for (const u of s.troops)
          if (u.points) {
            const slot = u.skills[0] > u.skills[1] ? 1 : 0;
            manage('teach', { id: u.id, slot, level: u.skills[slot] });
          }
        if (s.t > 70 && hall.lv < 3) manage('upgrade', { id: hall.id, level: hall.lv });
        if (hall.hp < hall.max * 0.48) manage('repair', { id: hall.id });
      }
      const center = s.mobs.find((m) => m.boss) || { x: W / 2, y: H / 2 };
      for (const p of a.standing()) {
        const radius = roster[p.hero].range < 230 ? 97 : 240;
        const phase = p.id * 1.6 + s.t * 0.66;
        const goal = (hire && s.wild) || {
          x: center.x + radius * Math.cos(phase),
          y: center.y + radius * Math.sin(phase),
        };
        a.input(p.id, { op: 'move', mx: (goal.x - p.x) / 85, my: (goal.y - p.y) / 85 });
        if (hire && s.wild) a.input(p.id, { op: 'hire', id: s.wild.id });
        if (s.mobs.some((m) => distance(m, p) < 400))
          for (const slot of [0, 1, 2]) a.input(p.id, { op: 'cast', slot });
        if (s.shots.some((b) => b.kind === 'circle' && distance(b, p) <= b.r + 4))
          a.input(p.id, { op: 'cast', slot: 3 });
        if (p.offer) a.input(p.id, { op: 'pick', offer: p.offer.id, card: p.offer.cards[0] });
      }
    }
    a.step();
  }
  assert.equal(s.result, 'win', team + ' ' + s.why);
  assert.ok(s.players[0].stats.income > 0 && s.players[0].stats.trained === 2);
  assert.ok(s.troops.every((u) => u.casts > 0 && u.damage > 0));
  assert.ok(hall.hp > 0 && hall.lv > 1 && s.raids >= 30);
  assert.equal(s.wave, 11);
  assert.ok(s.t >= FINALE && s.t <= LIMIT);
  assert.ok(s.pets.length === (hire ? 6 : 0));
  assert.ok(s.players.every((p) => p.stats.casts > 0 && p.stats.damage > 0));
  return s.t;
}
test('12 名英雄均可单人击败最终首领，2–4 人队伍在同一时间窗口结算', (t) => {
  const solo = Object.keys(roster).map((h) => play([h], 351, true));
  t.diagnostic(
    '单人招募伙伴，通关用时 ' + Math.round(Math.min(...solo)) + '–' + Math.round(Math.max(...solo)) + ' 秒'
  );
  for (const group of [
    ['poet', 'angel'],
    ['pilot', 'angel', 'monk'],
    ['poet', 'angel', 'smith', 'mage'],
  ]) {
    const time = play(group, 827, true);
    t.diagnostic(group.length + ' 人合作，通关用时 ' + Math.round(time) + ' 秒');
  }
});
test('天使、法师和剑修单人不招募伙伴也有足够的输出打完整局', () => {
  for (const hero of ['angel', 'mage', 'poet']) play([hero], 351, false);
});
