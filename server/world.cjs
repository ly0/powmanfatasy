'use strict';
const { randomBytes, createHash } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
for (const f of ['world', 'terrain', 'data', 'game', 'combat', 'explore']) require('../js/' + f + '.js');
const { execute } = require('./commands.cjs');
const { Game, homesteads, zone } = Valley;
const privateKeys = [
  'g',
  'l',
  'k',
  'stats',
  'done',
  'quest',
  'powers',
  'civ',
  'main',
  'overdrive',
  'abilityLeft',
  'raid',
  'wave',
  'marks',
  'regions',
  'travel',
  'trade',
  'nextExplore',
];
const initialState = (s) => structuredClone(Object.fromEntries(privateKeys.map((k) => [k, s[k]])));
const digest = (key) => createHash('sha256').update(key).digest('hex');
const STEP = 1 / 30;
// The simulation is synchronous. While a building, unit or player command is
// active, the same economy rules as offline read and write that owner's ledger.
function attach(game, realms) {
  const s = game.s;
  game.realms = realms;
  s.online = true;
  for (const key of privateKeys) {
    Object.defineProperty(s, key, {
      configurable: true,
      enumerable: false,
      get() {
        return realms[this.uid][key];
      },
      set(value) {
        realms[this.uid][key] = value;
      },
    });
  }
}
class World {
  constructor(file) {
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const db = (this.db = new DatabaseSync(file));
    db.exec(
      'PRAGMA busy_timeout = 2000; PRAGMA locking_mode = EXCLUSIVE; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; CREATE TABLE IF NOT EXISTS world (id INTEGER PRIMARY KEY, data TEXT NOT NULL);'
    );
    this.write = db.prepare(
      'INSERT INTO world (id,data) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data'
    );
    const row = db.prepare('SELECT data FROM world WHERE id=1').get();
    const saved = row ? JSON.parse(row.data) : null;
    if (saved && saved.schema !== 1) throw Error('世界存档版本不匹配');
    const fresh = new Game();
    this.template = initialState(fresh.s);
    this.accounts = saved?.accounts || [];
    this.feed = saved?.feed || [];
    this.serial = saved?.serial || 0;
    this.game = saved ? new Game(saved.state) : fresh;
    attach(this.game, saved?.realms || { 1: structuredClone(this.template) });
    this.online = new Map();
    this.emit = () => {};
    this.game.on = (event, data) => this.emit(this.game.s.uid, event, data);
    this.nextRebuild = 0;
  }
  save() {
    const { s: state, realms } = this.game;
    this.write.run(
      JSON.stringify({
        schema: 1,
        state,
        realms,
        accounts: this.accounts,
        feed: this.feed,
        serial: this.serial,
      })
    );
  }
  close() {
    this.save();
    this.db.close();
  }
  join({ token, name, invite }, requiredInvite) {
    if (token !== undefined) {
      if (typeof token === 'string' && /^[A-Za-z0-9_-]{32}$/.test(token)) {
        const account = this.accounts.find((a) => a.key === digest(token));
        if (account) return { uid: account.uid };
      }
      return { error: '恢复码无效，请检查是否为本世界的恢复码' };
    }
    if (requiredInvite && invite !== requiredInvite) return { error: '请填写正确的世界邀请码' };
    name = typeof name === 'string' ? name.trim().normalize('NFC') : '';
    if (!/^[\p{L}\p{N}_]{1,12}$/u.test(name))
      return { error: '领主名需要 1 至 12 个汉字、字母、数字或下划线' };
    if (this.accounts.some((a) => a.name.toLowerCase() === name.toLowerCase()))
      return { error: '已有同名领主。原领主可用恢复码登录' };
    const uid = this.accounts.length + 1;
    const lot = homesteads[uid - 1];
    if (!lot) return { error: '本世界所有城址均已有人定居' };
    const key = randomBytes(24).toString('base64url');
    const g = this.game;
    if (uid > 1) {
      const { x, y } = lot;
      g.realms[uid] = { ...structuredClone(this.template), regions: [zone(x, y)] };
      g.use(uid);
      g.addBuilding('hall', x, y);
      g.addBuilding('house', x - 190, y - 5);
      g.addBuilding('mill', x - 195, y + 206);
      g.rebuild();
      g.spawn('knight', x + 73, y + 85);
      g.spawn('archer', x + 177, y + 63);
    }
    this.accounts.push({ uid, name, key: digest(key) });
    this.post(uid, '在' + Valley.regions[zone(lot.x, lot.y)].name + '建立了城镇', 'settled', lot);
    this.save();
    return { uid, token: key };
  }
  post(uid, text, event, point) {
    const entry = { id: ++this.serial, uid, text, event, time: Math.floor(this.game.s.time) };
    if (point) {
      entry.x = Math.round(point.x);
      entry.y = Math.round(point.y);
    }
    this.feed.push(entry);
    if (this.feed.length > 50) this.feed.shift();
  }
  people() {
    return Object.fromEntries(
      this.accounts.map((a) => [
        a.uid,
        { name: a.name, main: this.game.realms[a.uid].main, online: this.online.has(a.uid) },
      ])
    );
  }
  command(uid, c) {
    const { game: g } = this;
    if (!g.realms[uid] || !this.accounts[uid - 1] || !c) return false;
    g.use(uid);
    if (c.op === 'aid') {
      if (!Number.isInteger(c.id) || c.id === uid) return false;
      const dest = this.accounts[c.id - 1];
      if (!dest) return false;
      if (!g.pay({ g: 50 })) return false;
      g.realms[c.id].g += 50;
      this.post(uid, '向 ' + dest.name + ' 赠送了 50 金币', 'aid');
      this.emit(c.id, 'notice', { msg: this.accounts[uid - 1].name + ' 赠送了 50 金币' });
      return true;
    }
    if (c.op === 'say') {
      if (typeof c.text !== 'string') return false;
      const text = c.text.replace(/[\p{Cc}\p{Cf}]/gu, '').trim();
      if (!text || Array.from(text).length > 100) return false;
      this.post(uid, text, 'say');
      return true;
    }
    if (c.op === 'signal') {
      const target = Number.isSafeInteger(c.id) && g.get(c.id);
      if (!target?.enemy || !target.w) return false;
      this.post(
        uid,
        '召集援军，一同讨伐' + (target.name || Valley.BUILD[target.kind].name),
        'signal',
        target
      );
      return true;
    }
    return execute(g, c);
  }
  tick() {
    if (!this.accounts.length) return;
    const g = this.game;
    g.tick(STEP);
    if (g.s.time >= this.nextRebuild) {
      this.nextRebuild = g.s.time + 10;
      g.repopulate();
    }
  }
}
module.exports = { World, STEP };
