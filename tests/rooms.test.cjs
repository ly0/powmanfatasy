'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createServer } = require('../server.cjs');
const { WebSocket } = require('ws');

async function host(t, invite = '') {
  const server = createServer({ file: ':memory:', invite });
  server.web.listen(0, '127.0.0.1');
  await once(server.web, 'listening');
  const address = '127.0.0.1:' + server.web.address().port;
  const all = [];
  t.after(async () => {
    for (const c of all) c.ws.terminate();
    await server.stop();
  });
  async function connect(cmd) {
    const ws = new WebSocket('ws://' + address + '/party');
    const inbox = [],
      requests = [];
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw);
      const i = requests.findIndex((r) => r.match(msg));
      if (i !== -1) requests.splice(i, 1)[0].resolve(msg);
      else inbox.push(msg);
    });
    const wait = (type, check = () => true) => {
      const match = (m) => m.type === type && check(m);
      const i = inbox.findIndex(match);
      if (i !== -1) return Promise.resolve(inbox.splice(i, 1)[0]);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('未收到 ' + type)), 5000);
        requests.push({
          match,
          resolve: (msg) => {
            clearTimeout(timer);
            resolve(msg);
          },
        });
      });
    };
    const client = { ws, wait, send: (c) => ws.send(JSON.stringify(c)) };
    all.push(client);
    await once(ws, 'open');
    if (cmd) client.send(cmd);
    return client;
  }
  return { server, address, connect };
}
test('验证邀请码、昵称、容量、所属房间、队长权限与重连码隔离', async (t) => {
  const { connect, server, address } = await host(t, 'local');
  const health = await (await fetch('http://' + address + '/health')).json();
  assert.equal(health.partySize, 4);
  const c = await connect({ op: 'create', name: 'one', hero: 'ice' });
  assert.match((await c.wait('refused')).error, /邀请码/);
  const enter = { name: '一', hero: 'ice', invite: 'local', op: 'create' };
  c.send({ ...enter, name: '<script>' });
  assert.match((await c.wait('refused')).error, /昵称/);
  c.send({ ...enter, hero: 'constructor' });
  await c.wait('refused');
  c.send(enter);
  const me = await c.wait('joined');
  assert.match(me.code, /^\d{6}$/);
  const join = { ...enter, op: 'join', code: me.code };
  const teammates = [];
  for (const hero of ['angel', 'pilot', 'smith']) {
    const q = await connect({ ...join, hero, name: hero });
    await q.wait('joined');
    teammates.push(q);
  }
  const roster = await c.wait('lobby', (r) => r.players.length === 4);
  assert.equal(JSON.stringify(roster).includes('token'), false);
  assert.equal(server.parties.rooms.size, 1);
  const extra = await connect(join);
  assert.match((await extra.wait('refused')).error, /已满/);
  extra.send({ op: 'resume', token: 'bad', code: me.code });
  await extra.wait('refused');
  teammates[0].send({ op: 'start' });
  await teammates[0].wait('refused');
  c.send({ op: 'select', hero: 'mage' });
  await c.wait('lobby', (r) => r.players[0].hero === 'mage');
  c.send({ op: 'start' });
  const frame = await c.wait('frame');
  assert.equal(frame.state.players[0].hero, 'mage');
  assert.equal(frame.state.players.length, 4);
  assert.ok(!JSON.stringify(frame).includes(me.token));
  extra.send(join);
  assert.match((await extra.wait('refused')).error, /已开始/);
  const first = await teammates[0].wait('frame');
  assert.deepEqual(first, frame);
  // The claimed id and health are ignored. Duplicated sequences and commands
  // from a previous round cannot cast or take over another hero.
  teammates[0].send({ op: 'cast', id: 1, hp: 99999, slot: 0, seq: 3, round: 1 });
  teammates[0].send({ op: 'cast', slot: 1, seq: 3, round: 1 });
  teammates[0].send({ op: 'cast', slot: 1, seq: 4, round: 0 });
  const result = await c.wait('frame', (m) => m.state.players[1].stats.casts > 0);
  assert.equal(result.state.players[0].stats.casts, 0);
  assert.equal(result.state.players[1].stats.casts, 1);
  assert.ok(result.state.players[1].hp <= result.state.players[1].max);
  c.ws.close();
  await teammates[0].wait('lobby', (m) => !m.players[0].online && m.host === 2);
  extra.send({ op: 'resume', token: me.token, code: me.code });
  assert.equal((await extra.wait('joined')).id, me.id);
  const resumed = await extra.wait('frame');
  assert.equal(resumed.state.players[0].hero, 'mage');
  assert.ok(resumed.state.tick >= result.state.tick);
  assert.equal(server.world.accounts.length, 0);
});
test('快速匹配与私房隔离，全员掉线后暂停，恢复时钟，离队后清理房间', async (t) => {
  const { connect, server } = await host(t);
  const config = { op: 'match', name: '星', hero: 'poet' };
  const c = await connect({ ...config, op: 'create' }),
    me = await c.wait('joined');
  const m = await connect(config),
    q = await m.wait('joined');
  const n = await connect({ ...config, name: '火' }),
    r = await n.wait('joined');
  assert.notEqual(me.code, q.code);
  assert.equal(q.code, r.code);
  c.send({ op: 'start' });
  await c.wait('frame');
  c.ws.terminate();
  await once(c.ws, 'close');
  const room = server.parties.rooms.get(me.code);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.ok(room.emptyAt);
  const tick = room.game.s.tick;
  for (let i = 0; i < 100; i++) server.parties.tick();
  assert.equal(room.game.s.tick, tick);
  const back = await connect({ op: 'resume', token: me.token, code: me.code });
  await back.wait('frame', (m) => m.state.tick > tick);
  back.send({ op: 'leave' });
  await once(back.ws, 'close');
  assert.ok(!server.parties.rooms.has(me.code));
});
test('两个时钟步之间由技能结束战斗时立即广播结算，能在原房间再开一局', async (t) => {
  const { server, connect } = await host(t);
  const c = await connect({ op: 'create', name: '甲', hero: 'mage' });
  const me = await c.wait('joined');
  const ally = await connect({ op: 'join', code: me.code, name: '乙', hero: 'angel' });
  await ally.wait('joined');
  c.send({ op: 'start' });
  await c.wait('frame');
  const a = server.parties.rooms.get(me.code).game;
  a.s.mobs = [];
  for (const p of a.s.players) p.atk = 99999;
  const p = a.player(1),
    boss = a.spawn(11, { x: p.x + 100, y: p.y });
  boss.hp = 1;
  c.send({ op: 'cast', slot: 0, x: boss.x, y: boss.y, round: 1, seq: 1 });
  const won = (f) => f.state.result === 'win';
  const [u, v] = await Promise.all([c.wait('frame', won), ally.wait('frame', won)]);
  assert.equal(u.state.players[0].stats.kills, 1);
  assert.deepEqual(u, v);
  c.send({ op: 'again' });
  await ally.wait('lobby', (m) => !m.running && m.round === 1);
  c.send({ op: 'start' });
  const again = await ally.wait('frame', (m) => m.round === 2);
  assert.equal(again.state.kills, 0);
  assert.equal(again.state.t, 0);
});

test('重复标签页接管时旧页收到明确提示，不能再操纵同一角色', async (t) => {
  const { connect } = await host(t);
  const initial = await connect({ op: 'create', hero: 'lotus', name: '荷' });
  const me = await initial.wait('joined');
  const next = await connect({ op: 'resume', code: me.code, token: me.token });
  await initial.wait('replaced');
  assert.equal((await next.wait('joined')).id, me.id);
  const lobby = await next.wait('lobby');
  assert.equal(lobby.players.length, 1);
  assert.equal(lobby.players[0].online, true);
});

test('战斗中掉线自动跟队，重连交还控制权，主动离队失去重连资格，空房超时释放', async (t) => {
  const { connect, server } = await host(t);
  const a = await connect({ op: 'create', hero: 'pilot', name: '甲' });
  const { code } = await a.wait('joined');
  const b = await connect({ op: 'join', code, hero: 'angel', name: '乙' });
  const guest = await b.wait('joined');
  a.send({ op: 'start' });
  await a.wait('frame');
  b.ws.terminate();
  await a.wait('lobby', (m) => m.running && !m.players[1].online);
  const room = server.parties.rooms.get(code),
    peer = room.members[1],
    ally = room.game.player(2);
  peer.away = Date.now() - 3000;
  ally.x = room.game.player(1).x + 230;
  const start = ally.x;
  for (let i = 0; i < 18; i++) server.parties.tick();
  assert.ok(ally.x < start && ally.stats.casts > 0);
  const rejoin = { op: 'resume', code, token: guest.token };
  const c = await connect(rejoin);
  assert.equal((await c.wait('joined')).id, 2);
  c.send({ op: 'move', mx: 1, my: 0, seq: 1, round: 1 });
  const moved = await c.wait('frame', (f) => f.state.players[1].x > start);
  assert.equal(moved.state.players[1].hero, 'angel');
  c.send({ op: 'leave' });
  await once(c.ws, 'close');
  const stale = await connect(rejoin);
  await stale.wait('refused');
  a.ws.terminate();
  await once(a.ws, 'close');
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.ok(room.emptyAt);
  room.emptyAt = Date.now() - 121000;
  server.parties.tick();
  assert.equal(server.parties.rooms.size, 0);
});
