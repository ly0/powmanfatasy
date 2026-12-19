'use strict';
(() => {
  const { STEP, LIMIT, W, H, roster, distance, locate, closest } = Bell;
  const blessings = {
    edge: ['剑心', 'blades', '全部伤害提高 15%', 6],
    body: ['金身', 'shield', '生命上限 +60，立即回复 90', 5],
    speed: ['乘风', 'lotus', '移速 +8%，闪避冷却缩短 12%', 3],
    sword: ['御剑', 'swords', '每 4 秒自动射出穿透飞剑', 4],
    frost: ['霜印', 'ice', '普攻附带减速，额外造成 12% 伤害', 3],
    rush: ['回响', 'gem', '两个小技能的冷却缩短 8%', 4],
    light: ['余辉', 'heart', '每 5 秒恢复 15 点生命', 4],
    meteor: ['火种', 'fire', '每 6 秒引爆敌人脚下的火焰', 4],
    charge: ['超载', 'gear', '大招充能速度提高 25%', 3],
    fast: ['连射', 'rifle', '普攻速度提高 18%', 5],
    blast: ['扩散', 'shell', '范围技能覆盖半径增加 12%', 3],
    spark: ['脉冲', 'burst', '闪避时在落点释放冲击波', 3],
  };
  const blessingKeys = Object.keys(blessings);
  class Arena {
    constructor(members = [{ id: 1, name: '旅人', hero: 'poet' }], seed = Date.now()) {
      if (
        !Array.isArray(members) ||
        members.length < 1 ||
        members.length > 4 ||
        new Set(members.map((p) => p.id)).size !== members.length ||
        members.some((p) => !Object.hasOwn(roster, p.hero) || !Number.isSafeInteger(p.id))
      )
        throw Error('队伍无效');
      this.s = {
        tick: 0,
        t: 0,
        seed: seed >>> 0,
        wave: 1,
        result: 'run',
        why: '',
        level: 1,
        xp: 0,
        goal: 12,
        lives: 2,
        kills: 0,
        players: [],
        pets: [],
        mobs: [],
        shots: [],
        zones: [],
        drops: [],
        wild: null,
        marks: [],
        bosses: 0,
        final: false,
      };
      this.rand = this.s.seed;
      this.next = 100;
      this.events = [];
      this.controls = new Map();
      this.capture = true;
      this.spawnAt = 1.6;
      this.nextBoss = 0;
      this.encounter = 18 + this.random() * 12;
      this.chestAt = 4;
      this.reserve = Bell.guests.map((_, i) => i);
      this.rebirth = 0;
      for (const [i, { id, name, hero }] of members.entries()) {
        const h = roster[hero];
        const p = {
          id,
          name,
          hero,
          x: W / 2 + (i - (members.length - 1) / 2) * 68,
          y: H / 2,
          face: 1,
          moving: false,
          hp: h.hp,
          max: h.hp,
          guard: 0,
          guardEnd: 0,
          cd: [0, 0, 0, 0],
          energy: 55,
          atk: 0,
          hurt: -10,
          inv: 0,
          air: 0,
          down: 0,
          rescue: 0,
          skills: {},
          offer: null,
          stats: { kills: 0, damage: 0, heals: 0, blocks: 0, rescues: 0, casts: 0, recruits: 0, downs: 0 },
        };
        this.s.players.push(p);
        this.controls.set(id, { mx: 0, my: 0, until: 0 });
      }
      this.initTown();
      this.opening();
    }
    random() {
      this.rand = (Math.imul(this.rand, 1664525) + 1013904223) >>> 0;
      return this.rand / 4294967296;
    }
    pick(list) {
      return list[Math.floor(this.random() * list.length)];
    }
    fx(type, p, data = {}) {
      if (this.capture && this.events.length < 260)
        this.events.push({ type, x: Math.round(p.x), y: Math.round(p.y), ...data });
    }
    takeEvents() {
      return this.events.splice(0);
    }
    say(text, p, art = 'bell') {
      this.fx('banner', p || this.s.players[0], { text, art });
    }
    player(id) {
      return this.s.players.find((p) => p.id === id);
    }
    standing() {
      return this.s.players.filter((p) => p.hp > 0);
    }
    // Commands contain intent only. Even the local player goes through all
    // target, cooldown, card and encounter checks used by the server.
    input(id, c) {
      this.reason = '';
      const s = this.s,
        p = this.player(id);
      if (!p || s.result !== 'run' || !c || typeof c !== 'object') return false;
      if (c.op === 'move') {
        if (!Number.isFinite(c.mx) || !Number.isFinite(c.my)) return false;
        const speed = Math.max(1, Math.hypot(c.mx, c.my));
        this.controls.set(id, { mx: c.mx / speed, my: c.my / speed, until: s.t + 0.65 });
        return true;
      }
      if (c.op === 'pick') return this.learn(p, c.card, c.offer);
      if (c.op === 'ping') {
        if (p.ping > s.t) return false;
        const hasPoint = c.x !== undefined || c.y !== undefined;
        if (hasPoint && (!Number.isFinite(c.x) || !Number.isFinite(c.y))) return false;
        const place = p.hp && hasPoint ? locate(c.x, c.y) : p;
        p.ping = s.t + 3;
        s.marks = s.marks.filter((m) => m.by !== p.id);
        s.marks.push({ id: this.next++, x: place.x, y: place.y, by: p.id, help: !p.hp, until: s.t + 6 });
        this.say(p.name + (p.hp ? ' 在此集结' : ' 请求救援'), place, p.hp ? 'bell' : 'heart');
        return true;
      }
      if (!p.hp) return false;
      if (Bell.townOps.has(c.op)) return this.townInput(p, c);
      if (c.op === 'hire') return this.hire(p, c.id);
      if (c.op !== 'cast' || !Number.isInteger(c.slot) || c.slot < 0 || c.slot > 3) return false;
      if (c.ally !== undefined) {
        const spec = roster[p.hero].skills[c.slot],
          ally = this.player(c.ally);
        if (spec?.mode !== 'ally' || !ally?.hp || distance(p, ally) > spec.reach) return false;
        return this.cast(p, c.slot, ally);
      }
      if (c.x !== undefined || c.y !== undefined) {
        if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) return false;
        return this.cast(p, c.slot, locate(c.x, c.y));
      }
      return this.cast(p, c.slot);
    }
    move(p, dx, dy) {
      const q = locate(p.x + dx, p.y + dy);
      if (Math.abs(dx) > 0.02) p.face = Math.sign(dx);
      p.x = q.x;
      p.y = q.y;
    }
    advance(p, to, length) {
      const d = distance(p, to);
      if (!d) return;
      const k = Math.min(length / d, 1);
      this.move(p, (to.x - p.x) * k, (to.y - p.y) * k);
    }
    gain(amount) {
      const s = this.s;
      if (s.level >= 32) return;
      s.xp += amount;
      if (s.xp < s.goal) return;
      s.xp -= s.goal;
      s.level++;
      s.goal = 28 + s.level * 9;
      for (const p of s.players) {
        if (p.offer) this.learn(p, p.offer.cards[0], p.offer.id);
        const choices = blessingKeys.filter((k) => (p.skills[k] || 0) < blessings[k][3]);
        const cards = [];
        while (cards.length < 3 && choices.length)
          cards.push(...choices.splice(Math.floor(this.random() * choices.length), 1));
        if (cards.length) p.offer = { id: this.next++, cards, until: s.t + 12 };
        if (p.hp) this.heal(p, p, 32);
        this.fx('level', p, { id: p.id });
      }
    }
    learn(p, key, offer) {
      if (!p.offer || offer !== p.offer.id || !p.offer.cards.includes(key)) return false;
      p.skills[key] = (p.skills[key] || 0) + 1;
      if (key === 'body') {
        p.max += 60;
        if (p.hp) this.heal(p, p, 90);
      }
      p.offer = null;
      this.fx('learn', p, { id: p.id, key });
      return true;
    }
    guard(source, p, amount, duration = 5) {
      if (!p.hp) return;
      p.guard = Math.min(Math.round(p.max * 0.65), p.guard + Math.round(amount));
      p.guardEnd = this.s.t + duration;
      p.protector = source.id;
      this.fx('guard', p, { amount: Math.round(amount) });
    }
    heal(source, p, amount) {
      if (!p.hp) return 0;
      const n = Math.max(0, Math.min(p.max - p.hp, Math.round(amount)));
      p.hp += n;
      if (n) {
        source.stats.heals += n;
        this.fx('heal', p, { amount: n });
      }
      return n;
    }
    revive(p, source, percent = 0.6) {
      if (p.hp) return;
      const hp = Math.ceil(p.max * percent);
      p.down = p.rescue = 0;
      p.hp = hp;
      this.s.marks = this.s.marks.filter((m) => !m.help || m.by !== p.id);
      p.inv = this.s.t + 3.5;
      p.energy = Math.min(100, p.energy + 35);
      p.cd[3] = 0;
      if (source && source !== p) {
        source.stats.rescues++;
        source.stats.heals += hp;
      }
      this.fx('revive', p, { amount: hp });
    }
    hurt(p, amount, origin) {
      const s = this.s;
      if (!p.hp || p.inv > s.t || p.air > s.t || p.hitLock > s.t) return;
      const h = roster[p.hero];
      if (p.brace > s.t && origin) {
        const d = (origin.x - p.x) * p.bx + (origin.y - p.y) * p.by;
        if (d >= 0) {
          p.stats.blocks += amount;
          return;
        }
      }
      let n = Math.max(1, Math.round(amount * (h.role === '守护' ? 0.77 : 1) * (p.shell > s.t ? 0.55 : 1)));
      const absorbed = Math.min(n, p.guard);
      if (absorbed) {
        p.guard -= absorbed;
        n -= absorbed;
        (this.player(p.protector) || p).stats.blocks += absorbed;
      }
      p.hitLock = s.t + 0.24;
      p.energy = Math.min(100, p.energy + 3);
      if (!n) return;
      p.hp = Math.max(0, p.hp - n);
      p.hurt = s.t;
      this.fx('hurt', p, { amount: n, id: p.id });
      if (p.hp) return;
      p.down = s.t + 22;
      p.stats.downs++;
      p.moving = false;
      s.marks = s.marks.filter((m) => m.by !== p.id);
      p.ping = 0;
      p.brace = p.shell = 0;
      this.say(p.name + ' 倒地了 · 靠近救援', p, 'heart');
    }
    fighters() {
      const s = this.s;
      for (const p of s.players) {
        const h = roster[p.hero],
          k = p.skills;
        this.drink(p);
        if (p.offer?.until <= s.t) this.learn(p, p.offer.cards[0], p.offer.id);
        if (p.guardEnd < s.t) p.guard = 0;
        if (!p.hp) {
          const ally = closest(p, s.players, 124);
          if (ally) p.rescue += STEP;
          else p.rescue = Math.max(0, p.rescue - STEP * 0.5);
          if (p.rescue >= 2.2 || (p.down <= s.t && this.standing().length)) this.revive(p, ally);
          continue;
        }
        const ctrl = this.controls.get(p.id);
        const d = h.speed * (1 + (k.speed || 0) * 0.08) * (p.air > s.t ? 1.35 : 1) * STEP;
        p.moving = ctrl.until >= s.t && Math.hypot(ctrl.mx, ctrl.my) > 0.01;
        if (p.moving) {
          const speed = d * this.movement(p);
          this.move(p, speed * ctrl.mx, speed * ctrl.my);
        }
        p.energy = Math.min(100, p.energy + STEP * 2.55 * (1 + (k.charge || 0) * 0.25));
        if (p.atk <= s.t) {
          const target = closest(p, s.mobs, h.range + 24);
          if (target) {
            p.atk = s.t + h.rate / (1 + 0.18 * (k.fast || 0));
            this.basic(p, target);
          }
        }
        if (s.tick % 150 === 0) this.heal(p, p, Math.round(p.max * 0.021) + (k.light || 0) * 15);
        if (s.tick % 120 === 0 && k.sword) this.autoSpell(p, 'sword', k.sword);
        if (s.tick % 180 === 0 && k.meteor) this.autoSpell(p, 'meteor', k.meteor);
      }
    }
    finish(result, why) {
      if (this.s.result !== 'run') return;
      this.s.result = result;
      this.s.why = why;
      this.fx(result, this.s.players[0]);
    }
    step() {
      const s = this.s;
      if (s.result !== 'run') return;
      s.t = ++s.tick * STEP;
      if (s.tick % 30 === 0) s.marks = s.marks.filter((a) => a.until > s.t);
      this.direct();
      this.fighters();
      this.explore();
      this.fields();
      this.settlement();
      this.enemies();
      this.projectiles();
      s.mobs = s.mobs.filter((a) => a.hp > 0);
      if (s.result !== 'run') return;
      if (!this.standing().length) {
        if (!s.lives) return this.finish('loss', '全队倒下，守护风铃已用尽');
        if (!this.rebirth) this.rebirth = s.t + 2;
        if (this.rebirth <= s.t) {
          s.lives--;
          this.rebirth = 0;
          for (const p of s.players) {
            this.revive(p, null, 0.85);
            this.burst(p, p, 260, 160, '#ffdf77', { stun: 2, push: 180 });
          }
          this.say('守护风铃响起 · 全队复苏');
        }
      } else this.rebirth = 0;
      if (s.t >= LIMIT) this.finish('loss', '魔龙未被击退，魔潮吞没了山谷');
    }
  }
  Object.assign(Bell, { Arena, blessings, blessingKeys });
})();
