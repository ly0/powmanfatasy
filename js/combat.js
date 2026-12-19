'use strict';
(() => {
  const { Game, TROOPS, SKILLS, dist, cell, armorRange, centerOf } = Valley;
  const gap = (a, b) =>
    b.w
      ? Math.hypot(
          Math.max(0, Math.abs(a.x - b.x) - b.w * 0.42),
          Math.max(0, Math.abs(a.y - b.y + b.foot / 2) - b.foot / 2)
        )
      : dist(a, b);
  const nearest = (a, arr, reach = Infinity) => {
    let best = null;
    for (const b of arr) {
      if (b.hp <= 0 || (!b.w && (Math.abs(a.x - b.x) >= reach || Math.abs(a.y - b.y) >= reach))) continue;
      const d = gap(a, b);
      if (d < reach) {
        best = b;
        reach = d;
      }
    }
    return best;
  };
  Object.assign(Game.prototype, {
    makeCamp() {
      const s = this.s;
      s.result = 'play';
      s.wave = 0;
      s.raid = null;
      const camp = this.addBuilding('camp', 1370, 408);
      camp.hp = camp.max = Math.floor(camp.max * (1 + (s.stage - 1) * 0.6));
      this.rebuild();
      this.spawn('goblin', 1230, 500);
      this.spawn('rogue', 1302, 458);
      this.spawn('brute', 1410, 495);
      this.spawn('goblin', 1348, 575);
      if (s.stage > 1) this.spawn('chief', 1355, 457);
      for (let i = 0; i < Math.min(8, s.stage - 1); i++)
        this.spawn(i % 2 ? 'brute' : 'rogue', 1470 - (i % 3) * 54, 565 + Math.floor(i / 3) * 45);
    },
    startWar(target) {
      const camp = target.w ? target : this.get(target.base);
      if (!camp?.enemy) return;
      camp.attackers ??= [];
      if (!camp.attackers.includes(this.s.uid)) camp.attackers.push(this.s.uid);
      if (camp.war) return;
      camp.war = true;
      camp.targetOwner = this.s.uid;
      if (camp.kind === 'camp') {
        this.s.raid = 70;
        this.notice('赤牙军已警觉，70 秒后派兵反击', true);
      }
    },
    sendWave() {
      const s = this.s;
      s.raid = 65;
      s.wave++;
      for (let i = 0; i < Math.min(9, 2 + s.wave); i++) {
        const kind =
          i === 0 && s.wave % 3 === 0 ? 'chief' : i % 4 === 3 ? 'brute' : i % 3 === 1 ? 'rogue' : 'goblin';
        const u = this.spawn(kind, 1340 + 45 * (i % 3), 458 + ((i / 3) | 0) * 50, true);
        u.base = this.find('camp')?.id;
        u.targetOwner = s.uid;
      }
      this.notice('第 ' + s.wave + ' 波敌军正向主城进发', true);
      this.sound('alarm');
    },
    guardCamp(camp, dt) {
      if (camp.hp <= camp.max * 0.62 && !camp.reinforced) {
        camp.reinforced = true;
        this.spawn('chief', camp.x, camp.y + 16).base = camp.id;
        this.spawn('rogue', camp.x + 72, camp.y + 28).base = camp.id;
        this.notice('黑甲领主出战，优先清理援军', true);
      }
      camp.cd -= dt;
      if (camp.cd > 0) return;
      const target = nearest(
        camp,
        this.s.units.filter((a) => !a.enemy),
        282
      );
      if (!target) return;
      camp.cd = 1.38;
      this.hit(camp, target, 17 + (camp.rank || 1) * 3, 'arrow');
    },
    order(units, goal) {
      const count = units.length,
        cols = Math.ceil(Math.sqrt(count));
      units.forEach((u, i) => {
        if (u.enemy) return;
        if (goal === 'hold') u.order = { type: 'hold' };
        else if (goal.enemy) u.order = { type: 'attack', id: goal.id };
        else {
          const first = Math.floor(i / cols) * cols,
            dx = (i - first - (Math.min(count - first, cols) - 1) / 2) * 43;
          const dy = (Math.floor(i / cols) - (Math.ceil(count / cols) - 1) / 2) * 43;
          u.order = { type: 'move', ...this.nav.nearest(goal.x + dx, goal.y + dy) };
        }
        u.path = null;
      });
    },
    walk(u, target, speed, dt) {
      const goal = target.w ? { x: target.x, y: target.y + 16 } : target;
      if (!u.path || !u.goal || dist(u.goal, goal) > 18 || !u.path.length) {
        u.path = this.nav.route(u, goal);
        u.goal = { x: goal.x, y: goal.y };
      }
      if (!u.path.length) {
        u.walking = false;
        return true;
      }
      let rest = speed * dt;
      while (u.path.length && rest > 0) {
        const p = u.path[0],
          d = dist(u, p);
        if (Math.abs(p.x - u.x) > 2) u.face = Math.sign(p.x - u.x);
        if (d <= rest) {
          u.x = p.x;
          u.y = p.y;
          u.path.shift();
          rest -= d;
        } else {
          u.x += ((p.x - u.x) * rest) / d;
          u.y += ((p.y - u.y) * rest) / d;
          rest = 0;
        }
      }
      u.walking = !!u.path.length;
      return !u.walking;
    },
    separate(dt) {
      // Resolve crowding without pushing units into the river or through walls.
      const units = this.s.units,
        grid = this.nav.grid;
      const shift = (u, dx, dy) => {
        if (!grid[cell(u.x + dx, u.y + dy)]) {
          u.x += dx;
          u.y += dy;
          if (u.path?.[0] && !this.nav.clear(u, u.path[0])) u.path = null;
        }
      };
      for (let i = 0; i < units.length; i++)
        for (let j = 0; j < i; j++) {
          const a = units[i],
            b = units[j];
          if (Math.abs(a.x - b.x) > 36 || Math.abs(a.y - b.y) > 33) continue;
          const radius = a.walking || b.walking ? 18 : 34;
          const d = dist(a, b);
          if (d >= radius) continue;
          const push = Math.min(0.45, dt * 5) * (radius - d);
          const dx = d > 0 ? (push * (a.x - b.x)) / d : push,
            dy = d > 0 ? (push * (a.y - b.y)) / d : 0;
          shift(a, dx, dy);
          shift(b, -dx, -dy);
        }
    },
    defend(b, dt) {
      b.cd -= dt * (this.s.overdrive > 0 ? 2 : 1);
      if (b.cd > 0) return;
      const p = centerOf(b),
        target = nearest(p, this.enemies, armorRange(b));
      if (!target) return;
      b.cd = b.kind === 'academy' ? 1.75 : 1.25;
      this.hit(
        b,
        target,
        (b.kind === 'academy' ? 28 : b.kind === 'hall' ? 14 : 21) * b.level,
        b.kind === 'academy' ? 'magic' : 'arrow'
      );
    },
    target(u, targets) {
      const t = TROOPS[u.kind],
        order = u.order;
      const hostile = u.enemy ? targets.players : targets.guards;
      if (order?.type === 'hold') return nearest(u, hostile, t.range + 1);
      if (order?.type === 'attack') {
        const requested = this.get(order.id);
        if (requested?.hp > 0) {
          if (!requested.w) return requested;
          return nearest(u, hostile, Math.max(135, t.range + 16)) || requested;
        }
        u.order = null;
      }
      if (u.enemy) {
        if (u.raid) {
          return (
            nearest(u, hostile, 216) ||
            nearest(
              u,
              this.s.buildings.filter((b) => this.own(b)),
              156
            ) ||
            this.find('hall')
          );
        }
        if (dist(u, u.home) > 320) return null;
        return nearest(u, hostile, 204);
      }
      return nearest(u, hostile, Math.max(150, t.range + 30)) || nearest(u, targets.forts, t.range + 8);
    },
    fight(u, dt, targets) {
      const t = TROOPS[u.kind];
      u.walking = false;
      for (const k of ['ice', 'rapid', 'weaken', 'guard']) u[k] = Math.max(0, u[k] - dt);
      for (let i = 0; i < 2; i++) u.cool[i] = Math.max(0, u.cool[i] - dt);
      if (u.ice > 0) return;
      u.cd -= dt * (u.rapid > 0 ? 2.5 : 1) * (!u.enemy && this.s.overdrive > 0 ? 2 : 1);
      if (u.order?.type === 'move') {
        if (this.walk(u, u.order, t.spd * (Valley.inValley(u.x, u.y) ? 1 : 2.2), dt)) u.order = null;
        return;
      }
      const target = this.target(u, targets);
      if (!target) {
        if (u.enemy && !u.raid && dist(u, u.home) > 8) this.walk(u, u.home, t.spd, dt);
        return;
      }
      if (gap(u, target) > t.range) {
        if (u.order?.type !== 'hold')
          this.walk(
            u,
            target,
            t.spd * (!u.enemy && gap(u, target) > 375 && !Valley.inValley(u.x, u.y) ? 2.2 : 1),
            dt
          );
        return;
      }
      if (Math.abs(target.x - u.x) > 1) u.face = Math.sign(target.x - u.x);
      if (!u.enemy && u.auto) {
        for (const i of u.skills) {
          if (u.cool[i] > 0) continue;
          const key = t.skills[i];
          if (key === 'guard' && u.hp > u.max * 0.78) continue;
          if (key === 'heal' && !this.allies.some((a) => dist(a, u) <= 180 && a.hp < a.max * 0.8)) continue;
          this.cast(u, i, target);
          if (target.hp <= 0) return;
        }
      }
      if (u.cd <= 0) {
        u.cd = t.rate;
        const fx =
          { archer: 'arrow', rogue: 'arrow', witch: 'magic', gunner: 'bullet', adept: 'jade' }[u.kind] ||
          'cut';
        this.hit(u, target, u.atk, fx);
      }
    },
    cast(u, i, autoTarget) {
      if (!u || u.enemy || !u.skills?.includes(i) || u.cool[i] > 0 || u.ice > 0) return false;
      const t = TROOPS[u.kind],
        key = t.skills[i],
        skill = SKILLS[key];
      const target =
        autoTarget ||
        nearest(u, this.enemies, t.range + 2) ||
        nearest(
          u,
          this.s.buildings.filter((b) => b.enemy),
          t.range + 2
        );
      if (key === 'guard') {
        u.guard = 4;
        u.hp = Math.min(u.max, u.hp + u.max * 0.3);
        this.effect('heal', u);
      } else if (key === 'rapid') {
        u.rapid = 5;
        u.cd = 0;
        this.effect('aura', u, { color: '#ffb746' });
      } else if (key === 'heal') {
        for (const a of this.allies)
          if (dist(a, u) <= 180) {
            a.hp = Math.min(a.max, a.hp + a.max * 0.35);
            this.effect('heal', a);
          }
      } else {
        if (!target) return this.notice('射程内没有敌人，靠近后再施放', true);
        if (key === 'snipe') target.weaken = 6;
        const scale = { slash: 2.6, burst: 3.2, snipe: 2.5, blades: 2.8, fire: 3.6, ice: 1.6, shell: 3.5 }[
          key
        ];
        const aoe = { slash: 86, blades: 108, fire: 115, ice: 120, shell: 98 }[key];
        const at = key === 'slash' ? u : centerOf(target);
        const color = { blades: '#6bffe6', ice: '#9be9ff', shell: '#ffc74c' }[key] || '#ff8541';
        if (aoe) this.effect('pulse', at, { r: aoe, color });
        const victims = aoe
          ? [target, ...this.enemies.filter((v) => v !== target && dist(at, v) <= aoe)]
          : [target];
        for (const v of victims) {
          if (key === 'ice' && !v.w) v.ice = 3;
          this.hit(u, v, u.atk * scale, key, true);
        }
      }
      u.cool[i] = skill.cd * (this.s.civ.arc >= 2 ? 0.7 : 1);
      this.float(u, skill.name, '#fff5ae');
      this.sound('spell');
      return true;
    },
    hit(a, b, power, fx, big = false) {
      if (b.hp <= 0) return;
      if ((!a || !a.enemy) && b.enemy) this.startWar(b);
      const amount = Math.max(1, Math.round(power * (b.guard > 0 ? 0.3 : 1) * (b.weaken > 0 ? 1.45 : 1)));
      b.hp = Math.max(0, b.hp - amount);
      if (a) {
        this.effect('attack', a, {
          source: a.id,
          target: b.id,
          fx,
          toX: b.x,
          toY: b.y - (b.w ? b.foot * 0.68 : 19),
          y: a.y - (a.w ? a.w * 0.6 : 22),
        });
      }
      this.effect('damage', b, {
        offset: b.w ? b.foot : 28,
        text: '−' + amount,
        big,
        color: b.enemy ? '#fff6cd' : '#ff9a82',
        delay: fx === 'cut' ? 0 : 0.14,
      });
      if (b.hp <= 0) {
        this.effect('build', b, { r: b.w ? 72 : 22 });
        if (b.enemy && !b.w) {
          this.s.stats.kills++;
          this.s.g += 24;
          this.s.k += 5;
          this.mark('kill');
          for (const u of this.allies) if (u === a || dist(u, b) < 260) this.giveXP(u, u === a ? 23 : 13);
          this.float(b, '+24');
        } else if (!b.enemy && !b.w) {
          const before = this.s.uid;
          this.use(b.owner);
          this.notice(TROOPS[b.kind].name + '阵亡', true);
          this.use(before);
        }
      }
    },
    cleanup() {
      const s = this.s;
      if (s.units.some((u) => u.hp <= 0)) s.units = s.units.filter((u) => u.hp > 0);
      for (const b of s.buildings) {
        if (b.hp > 0) continue;
        this.use(b.owner || b.targetOwner || 1);
        if (b.kind === 'hall') {
          if (s.online) {
            b.hp = b.max;
            s.units = s.units.filter((u) => !u.raid || u.targetOwner !== b.owner);
            s.raid = null;
            const camp = this.find('camp');
            if (camp) camp.war = false;
            this.notice('主城失守，援军已重建城防', true);
            continue;
          }
          s.result = 'loss';
          this.sound('alarm');
          return;
        }
        if (b.enemy) {
          this.claimVictory(b);
          continue;
        }
        this.notice(Valley.BUILD[b.kind].name + '被摧毁', true);
        this.raze(b);
      }
    },
  });
  Object.assign(Valley, { gap });
})();
