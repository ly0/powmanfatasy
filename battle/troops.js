'use strict';
(() => {
  const { Arena, HOME, STEP, distance, closest, shortfall, pay, credit, validPoint } = Bell;
  const troopKinds = {
    knight: {
      name: '剑士',
      role: '近战',
      hp: 320,
      range: 72,
      rate: 0.96,
      hit: 27,
      time: 4,
      cost: [45, 0, 0],
      skills: [
        { name: '旋风斩', art: 'slash', cd: 5, info: '近身横扫，击晕一圈魔物' },
        { name: '守誓', art: 'shield', cd: 9, info: '为附近英雄与同袍提供保护' },
      ],
    },
    archer: {
      name: '弓手',
      role: '远程',
      hp: 215,
      range: 326,
      rate: 0.83,
      hit: 19,
      time: 5,
      cost: [55, 8, 0],
      skills: [
        { name: '连珠箭', art: 'aim', cd: 5, info: '连续射向范围内最多四名敌人' },
        { name: '寒锋箭', art: 'ice', cd: 8, info: '冰冻一片敌人，减缓攻势' },
      ],
    },
    wizard: {
      name: '术士',
      role: '法术',
      hp: 200,
      range: 285,
      rate: 1.1,
      hit: 24,
      time: 6,
      cost: [65, 0, 6],
      skills: [
        { name: '灼星', art: 'fire', cd: 6, info: '在目标脚下引爆一团烈火' },
        { name: '春雨', art: 'heart', cd: 9, info: '治疗附近英雄和受伤的士兵' },
      ],
    },
  };
  const armyLimit = (b) => b.lv * 2 + 1 + (b.civ === 2 ? 2 : 0);
  const training = (s, u) =>
    s.buildings.find((b) => b.owner === u.owner && b.kind === 'barracks' && b.hp)?.civ;
  const unitXP = (u) => 16 + u.lv * 8;
  const ranks = { guard: '守城', follow: '跟随', post: '驻守', focus: '集火' };
  const indexed = (list, key) => typeof key === 'string' && Object.hasOwn(list, key);
  Object.assign(Arena.prototype, {
    queueTroop(b, kind, free = false) {
      b.queue.push({ id: this.next++, kind, free, left: troopKinds[kind].time });
    },
    recruit(p, b, c) {
      if (c.op === 'cancel') {
        const i = b.queue.findIndex((q) => q.id === c.ticket);
        if (i < 0 || b.queue[i].free) return this.reject('免费新兵或已完成的订单无法取消');
        const q = b.queue.splice(i, 1)[0];
        credit(p, troopKinds[q.kind].cost);
        return this.note(p, '已取消训练，退回全部费用');
      }
      if (!indexed(troopKinds, c.kind)) return this.reject('兵种无效');
      const def = troopKinds[c.kind];
      if (b.queue.length >= 4) return this.reject('训练队列已满');
      if (this.s.troops.filter((u) => u.owner === p.id).length + b.queue.length >= armyLimit(b))
        return this.reject(b.lv < 3 ? '兵位已满，升级兵营可扩编' : '兵位已满');
      const lack = shortfall(p, def.cost);
      if (lack) return this.reject(lack);
      pay(p, def.cost);
      this.queueTroop(b, c.kind);
      return this.note(p, def.name + ' 已加入队列');
    },
    deploy(p, b, q) {
      const def = troopKinds[q.kind];
      const u = {
        id: q.id,
        kind: q.kind,
        owner: p.id,
        x: b.x,
        y: b.y + 86,
        face: 1,
        moving: false,
        mode: 'guard',
        hp: def.hp,
        max: def.hp,
        lv: 1,
        xp: 0,
        points: 1,
        skills: [0, 0],
        auto: true,
        cd: [0, 0],
        atk: 0,
        damage: 0,
        casts: 0,
        slot: this.s.troops.length,
      };
      this.s.troops.push(u);
      p.stats.trained++;
      this.fx('level', u);
      this.note(p, def.name + ' 出营，点士兵可学习技能');
    },
    commandTroop(p, c) {
      const s = this.s;
      const u = s.troops.find((u) => u.id === c.id && u.owner === p.id);
      if (c.op === 'order') {
        if (!indexed(ranks, c.mode)) return this.reject('指令无效');
        const group = c.all === true ? s.troops.filter((a) => a.owner === p.id) : u ? [u] : [];
        if (!group.length) return this.reject('请先选中自己的士兵');
        if (c.mode === 'post' && (!validPoint(c) || distance(p, c) > 1050))
          return this.reject('请在英雄附近指定地点');
        if (c.mode === 'focus' && !s.mobs.some((a) => a.hp && a.id === c.target && distance(p, a) < 1050))
          return this.reject('没有可攻击的目标');
        for (const soldier of group) {
          soldier.mode = c.mode;
          soldier.post = c.mode === 'post' ? { x: c.x, y: c.y } : null;
          soldier.target = c.mode === 'focus' ? c.target : 0;
        }
        return this.note(p, (c.all ? '全军' : troopKinds[u.kind].name) + ' · ' + ranks[c.mode]);
      }
      if (!u) return this.reject('只能操作自己的士兵');
      if (c.op === 'auto' && typeof c.on === 'boolean') {
        u.auto = c.on;
        return this.note(p, u.auto ? '士兵自动施法' : '点击已学技能可手动施放');
      }
      if (![0, 1].includes(c.slot)) return this.reject('技能无效');
      const i = c.slot,
        skill = troopKinds[u.kind].skills[i];
      if (c.op === 'teach') {
        if (!u.points || u.skills[i] >= 3 || u.skills[i] !== c.level)
          return this.reject('升级士兵后可继续学习');
        u.points--;
        u.skills[i]++;
        this.fx('level', u);
        return this.note(p, '习得 ' + skill.name + ' · ' + u.skills[i] + ' 级');
      }
      if (!u.hp) return this.reject('正在休整');
      if (!u.skills[i]) return this.reject('请先学习这个技能');
      if (u.cd[i] > s.t) return this.reject('技能还在冷却中');
      const before = p.stats.damage;
      if (!this.troopCast(u, p, i)) return this.reject('范围内没有目标');
      const damage = p.stats.damage - before;
      p.stats.army += damage;
      u.damage += damage;
      return true;
    },
    trainXP(u, p, n) {
      if (u.lv >= 5) return;
      u.xp += n;
      if (u.xp >= unitXP(u)) {
        u.xp -= unitXP(u);
        u.lv++;
        u.points++;
        u.max += 50;
        u.hp = Math.min(u.max, u.hp + 80);
        this.fx('level', u);
        if (u.lv === 2) this.note(p, troopKinds[u.kind].name + ' 升级，可再学一招');
      }
    },
    troopCast(u, p, i) {
      const rank = u.skills[i],
        s = this.s;
      if (!rank || u.cd[i] > s.t || !u.hp) return false;
      const kind = u.kind + i;
      const defensive = kind === 'knight1' || kind === 'wizard1';
      const m = closest(u, s.mobs, kind === 'knight0' ? 138 : 390);
      if (!m && !defensive) return false;
      const power = 1 + (rank - 1) * 0.45;
      switch (kind) {
        case 'knight0':
          this.burst(p, u, 142, 69 * power, '#ffcf6d', { stun: 1, style: 'spin' });
          break;
        case 'knight1':
        case 'wizard1': {
          const shield = kind === 'knight1';
          const friends = this.standing().filter((q) => distance(q, u) < 280);
          const guards = s.troops.filter((q) => q.hp && distance(q, u) < 280);
          if (!shield && !friends.some((q) => q.hp < q.max) && !guards.some((q) => q.hp < q.max))
            return false;
          this.fx('bloom', u, { r: 280, color: shield ? '#ffcf6d' : '#69f5bc' });
          for (const hero of friends) {
            if (shield) this.guard(p, hero, 29 * power, 3);
            else this.heal(p, hero, 32 * power);
          }
          for (const q of guards) {
            if (shield) q.shell = s.t + 3;
            else q.hp = Math.min(q.max, q.hp + Math.round(50 * power));
          }
          break;
        }
        case 'archer0': {
          const group = s.mobs
            .filter((a) => a.hp && distance(a, u) < 395)
            .sort((a, b) => distance(a, u) - distance(b, u));
          for (const a of group.slice(0, 4)) this.shoot(p, u, a, 58 * power, '#d4fc91');
          break;
        }
        case 'archer1':
          this.burst(p, m, 140, 54 * power, '#8eddff', { stun: 1.6, slow: 2, style: 'ice' });
          break;
        case 'wizard0':
          this.burst(p, m, 154, 93 * power, '#ff925e', { style: 'fire' });
          break;
      }
      u.casts++;
      u.cd[i] = s.t + troopKinds[u.kind].skills[i].cd * (training(s, u) === 0 ? 0.75 : 1);
      this.trainXP(u, p, 2);
      return true;
    },
    wound(u, amount) {
      if (!u.hp || u.inv > this.s.t) return;
      u.hp = Math.max(0, u.hp - Math.ceil(amount * (u.shell > this.s.t ? 0.48 : 1)));
      u.inv = this.s.t + 0.36;
      if (!u.hp) {
        u.back = this.s.t + (training(this.s, u) === 1 ? 9 : 18);
        u.moving = false;
        this.fx('pop', u);
      }
    },
    soldiers() {
      const s = this.s;
      for (const u of s.troops) {
        const p = this.player(u.owner),
          k = troopKinds[u.kind];
        if (!u.hp) {
          if (u.back > s.t) continue;
          const post = s.buildings.find((b) => b.kind === 'barracks' && b.owner === u.owner) || HOME;
          u.hp = u.max;
          u.x = post.x;
          u.y = post.y + 85;
          u.inv = s.t + 2;
          this.fx('revive', u);
        }
        const focus = u.target && s.mobs.find((m) => m.id === u.target && m.hp);
        if (u.mode === 'focus' && !focus) {
          u.mode = 'follow';
          u.target = 0;
        }
        const guard = u.mode === 'guard' || (u.mode === 'follow' && !p.hp);
        const anchor = guard ? HOME : u.post || p;
        const angle = u.slot * 2.399 + p.id * 0.83;
        const radius = guard ? 138 : 78;
        const goal = { x: anchor.x + Math.cos(angle) * radius, y: anchor.y + Math.sin(angle) * radius };
        const far = distance(u, goal);
        if (!focus && far > 1150) {
          Object.assign(u, goal);
          this.fx('level', u);
        }
        const foe =
          focus ||
          closest(anchor, s.mobs, guard ? 435 : 355, (m) => m.raid) ||
          closest(anchor, s.mobs, guard ? 345 : 310);
        const target = foe && distance(u, foe) <= k.range + foe.r ? null : foe || goal;
        u.moving = !!target && distance(u, target) > 11;
        if (u.moving) this.advance(u, target, STEP * (far > 310 ? 365 : 205));
        const before = p.stats.damage;
        if (u.atk <= s.t && foe?.hp && distance(u, foe) <= k.range + foe.r) {
          u.face = foe.x > u.x ? 1 : -1;
          this.shoot(
            p,
            u,
            foe,
            k.hit * (1 + 0.2 * (u.lv - 1)),
            k === troopKinds.wizard ? '#e8a1ff' : '#fff08b',
            { style: u.kind === 'knight' ? 'slice' : 'bolt' }
          );
          u.atk = s.t + k.rate;
          this.trainXP(u, p, 1);
        }
        if (s.tick % 6 === 0 && u.auto)
          for (const i of [0, 1]) {
            if (foe || (u.kind === 'wizard' && i === 1)) this.troopCast(u, p, i);
          }
        const damage = p.stats.damage - before;
        p.stats.army += damage;
        u.damage += damage;
        if (s.tick % 120 === 0) u.hp = Math.min(u.max, u.hp + 9);
      }
    },
  });
  Object.assign(Bell, { troopKinds, armyLimit, ranks, unitXP });
})();
