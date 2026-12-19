'use strict';
const { randomInt, randomBytes } = require('node:crypto');
const { WebSocket, WebSocketServer } = require('ws');
const Bell = require('./arena.cjs');
require('../battle/wire.js');
const { Arena, roster, encode, snapshot, distance, closest } = Bell;
const online = (member) => member?.socket?.readyState === WebSocket.OPEN;
function send(ws, payload) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(typeof payload === 'string' ? payload : encode(payload));
}
const fail = (ws, error) => send(ws, { type: 'refused', error });
const validHero = (id) => typeof id === 'string' && Object.hasOwn(roster, id);
const publicMember = ({ id, name, hero }) => ({ id, name, hero });
// Rooms last one session. Lobby positions and rejoin secrets are separate
// from fighters so neither a spectator nor a stale socket can move a hero.
class Rooms {
  constructor(invite = '') {
    this.rooms = new Map();
    this.invite = invite;
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: false });
    this.wss.on('connection', (ws) => this.listen(ws));
    this.frame = 0;
  }
  make(open) {
    let code;
    do {
      code = String(randomInt(100000, 1000000));
    } while (this.rooms.has(code));
    const room = { code, host: 1, open, members: [], game: null, round: 0, emptyAt: 0 };
    this.rooms.set(code, room);
    return room;
  }
  createOrJoin(ws, c) {
    let room = this.rooms.get(c.code),
      member;
    if (c.op === 'resume') {
      member = room?.members.find((a) => a.token === c.token && !a.left);
      if (!member) return fail(ws, '房间已关闭或重连凭据失效');
      if (member.socket) {
        send(member.socket, { type: 'replaced' });
        member.socket.member = null;
        member.socket.close(1000);
      }
    } else {
      if (this.invite && c.invite !== this.invite) return fail(ws, '请输入正确的服务器邀请码');
      if (typeof c.name !== 'string' || !validHero(c.hero)) return fail(ws, '请先选择英雄与昵称');
      const name = c.name.trim().normalize('NFC');
      if (!/^[\p{L}\p{N}_]{1,12}$/u.test(name)) return fail(ws, '昵称限 1–12 个汉字、字母、数字或下划线');
      if (c.op === 'create') room = this.make(false);
      else if (c.op === 'match')
        room =
          [...this.rooms.values()].find(
            (r) => r.open && !r.game && r.members.some(online) && r.members.length < 4
          ) || this.make(true);
      else if (c.op !== 'join') return fail(ws, '请先加入房间');
      if (!room) return fail(ws, '没找到房间，请核对六位房间码');
      if (room.game) return fail(ws, '这局已开始，等队伍返回房间后再加入');
      if (room.members.length >= 4) return fail(ws, '队伍已满，每局最多 4 人');
      const free = [1, 2, 3, 4].find((n) => !room.members.some((m) => m.id === n));
      member = { id: free, name, hero: c.hero, token: randomBytes(24).toString('base64url') };
      room.members.push(member);
    }
    room.emptyAt = 0;
    member.socket = ws;
    ws.room = room;
    ws.member = member;
    ws.sequence = 0;
    send(ws, { type: 'joined', id: member.id, token: member.token, code: room.code });
    this.lobby(room);
    if (room.game) this.state(room, ws);
  }
  lobby(room) {
    const here = room.members.filter(online);
    if (here.length && !here.some((m) => m.id === room.host)) room.host = here[0].id;
    const payload = encode({
      type: 'lobby',
      code: room.code,
      host: room.host,
      open: room.open,
      round: room.round,
      running: !!room.game,
      players: room.members.map((m) => ({ ...publicMember(m), online: online(m) })),
    });
    for (const m of here) send(m.socket, payload);
  }
  disconnect(ws, voluntary = false) {
    const { member, room } = ws;
    if (!member || member.socket !== ws) return;
    member.socket = null;
    member.left = voluntary;
    member.away = Date.now();
    ws.member = ws.room = null;
    if (!room.game && voluntary) room.members = room.members.filter((m) => m !== member);
    if (!room.members.some(online)) {
      if (!room.members.some((m) => !m.left)) {
        this.rooms.delete(room.code);
        return;
      }
      room.emptyAt = Date.now();
    }
    this.lobby(room);
  }
  command(ws, c) {
    if (!ws.member) return this.createOrJoin(ws, c);
    const { room, member } = ws;
    if (c.op === 'leave') {
      this.disconnect(ws, true);
      return ws.close(1000);
    }
    if (c.op === 'select' && !room.game && validHero(c.hero)) {
      member.hero = c.hero;
      this.lobby(room);
      return;
    }
    if (c.op === 'start') {
      if (room.host !== member.id || room.game) return fail(ws, '等待队长开始');
      if (room.members.some((m) => !online(m))) return fail(ws, '有队友正在重连，请稍等');
      room.game = new Arena(room.members.map(publicMember), randomInt(0x100000000));
      room.round++;
      this.lobby(room);
      this.state(room);
      return;
    }
    if (c.op === 'again') {
      if (member.id !== room.host || !room.game || room.game.s.result === 'run') return false;
      room.game = null;
      room.members = room.members.filter(online);
      this.lobby(room);
      return;
    }
    if (!room.game || c.round !== room.round || !Number.isSafeInteger(c.seq) || c.seq <= ws.sequence) return;
    ws.sequence = c.seq;
    // Direct attacks can finish the round between two timer ticks.
    const ok = room.game.input(member.id, c);
    if (ok && room.game.s.result !== 'run') this.state(room);
    if (!ok && room.game.reason) fail(ws, room.game.reason);
  }
  listen(ws) {
    ws.alive = true;
    ws.on('pong', () => {
      ws.alive = true;
    });
    ws.on('error', () => ws.terminate());
    const timeout = setTimeout(() => {
      if (!ws.member) ws.terminate();
    }, 12000);
    ws.on('close', () => {
      clearTimeout(timeout);
      this.disconnect(ws);
    });
    let tokens = 60,
      prev = performance.now();
    ws.on('message', (data, binary) => {
      if (binary || ws.readyState !== WebSocket.OPEN) return ws.close(1003);
      const now = performance.now();
      tokens = Math.min(60, tokens + (now - prev) * 0.032);
      prev = now;
      if (--tokens < 0) return ws.close(1008);
      let cmd;
      try {
        cmd = JSON.parse(data);
      } catch {
        return ws.close(1007);
      }
      if (!cmd || typeof cmd !== 'object' || typeof cmd.op !== 'string') return;
      this.command(ws, cmd);
      if (ws.member) clearTimeout(timeout);
    });
  }
  state(room, one = null) {
    const { game } = room;
    const payload = encode({
      type: 'frame',
      round: room.round,
      state: snapshot(game.s),
      events: one ? [] : game.takeEvents(),
    });
    for (const m of room.members) {
      if (!online(m) || (one && m.socket !== one)) continue;
      if (m.socket.bufferedAmount > 512 * 1024) m.socket.terminate();
      else if (m.socket.bufferedAmount < 96 * 1024 || game.s.result !== 'run') send(m.socket, payload);
    }
  }
  assist(room, m) {
    const a = room.game,
      p = a.player(m.id);
    if (!p.hp) return;
    const target = closest(
      p,
      a.standing(),
      Infinity,
      (q) => q.id !== p.id && online(room.members.find((n) => n.id === q.id))
    );
    if (target && distance(p, target) > 100)
      a.input(m.id, { op: 'move', mx: target.x - p.x, my: target.y - p.y });
    if (closest(p, a.s.mobs, 370)) for (const slot of [0, 1, 2]) a.input(m.id, { op: 'cast', slot });
  }
  tick() {
    this.frame++;
    const now = Date.now();
    for (const [code, r] of this.rooms) {
      if (r.emptyAt) {
        if (now - r.emptyAt > 120000) this.rooms.delete(code);
        continue;
      }
      if (!r.game) {
        if (this.frame % 30 === 0) {
          const left = r.members.filter((m) => !m.socket && now - m.away > 15000);
          if (left.length) {
            r.members = r.members.filter((m) => !left.includes(m));
            this.lobby(r);
          }
        }
        continue;
      }
      if (r.game.s.result !== 'run') continue;
      if (this.frame % 12 === 0)
        for (const m of r.members) if (!m.socket && now - m.away > 2000) this.assist(r, m);
      r.game.step();
      if (this.frame % 2 === 0 || r.game.s.result !== 'run') this.state(r);
    }
  }
  close() {
    for (const ws of this.wss.clients) ws.terminate();
    this.wss.close();
    this.rooms.clear();
  }
}
module.exports = { Rooms };
