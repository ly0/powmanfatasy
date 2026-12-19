'use strict';
(() => {
  const { Arena, HOME, CELL, noise, distance, closest, segment, plans, credit, nightAt, clamp } = Bell;
  const directions = ['东', '东南', '南', '西南', '西', '西北', '北', '东北'];
  function raidInfo(s) {
    const i = Math.floor(noise(s.seed, s.raids, 129) * 8);
    return { name: directions[i], angle: (Math.PI * i) / 4 };
  }
  function inFootprint(p, b, reach) {
    const dx = Math.max(0, Math.abs(p.x - b.x) - b.span * CELL * 0.5);
    const dy = Math.max(0, Math.abs(p.y - b.y) - b.span * CELL * 0.5);
    return dx * dx + dy * dy <= reach * reach;
  }
  Object.assign(Arena.prototype, {
    raid() {
      const s = this.s;
      if (s.raidAt > s.t || s.final) return;
      const { name, angle } = raidInfo(s),
        night = nightAt(s.t) > 0.5;
      const count = 3 + Math.floor(s.wave * 0.38) + (s.players.length - 1) + (night ? 2 : 0);
      const types = s.wave < 3 ? [0, 1, 2] : s.wave < 6 ? [1, 2, 5] : [2, 5, 7, 6];
      for (let i = 0; i < count; i++) {
        const a = angle + ((i % 5) - 2) * 0.13,
          r = 654 + Math.floor(i / 5) * 88;
        const m = this.spawn(types[(i + s.raids) % types.length], {
          x: HOME.x + Math.cos(a) * r,
          y: HOME.y + Math.sin(a) * r,
        });
        m.raid = 1;
      }
      s.raids++;
      s.raidAt = s.t + (night ? 23 : 36) - Math.min(6, s.wave * 0.6);
      this.say(name + '侧来袭 · ' + count + ' 只魔物攻城', HOME, 'shield');
    },
    breakBuilding(b, n) {
      const s = this.s;
      if (b.hp <= 0 || b.kind === 'road' || b.lock > s.t || s.result !== 'run') return;
      b.lock = s.t + 0.28;
      b.hp = Math.max(0, b.hp - n);
      this.fx('hurt', b, { amount: n, id: -1 });
      if (b.kind === 'hall' && b.hp > 0 && !(b.alert > s.t)) {
        b.alert = s.t + 15;
        this.say('风铃城遇袭 · 点击城心血条回防', b, 'hall');
      }
      if (b.hp) return;
      if (b.kind === 'hall') return this.finish('loss', '风铃城失守。升级城心，布置城墙并派兵回防');
      const p = this.player(b.owner);
      if (b.queue) for (const q of b.queue) if (!q.free) credit(p, Bell.troopKinds[q.kind].cost);
      this.note(p, plans[b.kind].name + ' 被摧毁，可重新建造');
      this.fx('pop', b);
      s.buildings = s.buildings.filter((a) => a !== b);
    },
    // March on the keep. A wall actually breaks the advance instead of
    // redirecting the wave around the base whenever a hero runs away.
    assault(m, step) {
      const s = this.s;
      const guard = closest(m, s.troops, m.r + 32);
      const struck = s.buildings.find((b) => b.kind !== 'road' && b.hp > 0 && inFootprint(m, b, m.r + 3));
      const target = guard || struck;
      if (!target) return this.advance(m, HOME, step);
      if (m.atk <= s.t) {
        m.atk = s.t + 1.28;
        if (guard) this.wound(guard, m.power);
        else this.breakBuilding(struck, m.power);
        this.fx('claw', target, { color: '#ff674d' });
      }
    },
    wallHit(m, r) {
      return this.s.buildings.find((b) => b.kind === 'wall' && b.hp && inFootprint(m, b, r));
    },
    strikeArea(b, end) {
      const close = (p) => (end ? segment(p, b, end) : distance(b, p));
      for (const u of this.s.troops) if (u.hp && close(u) < b.r + 10) this.wound(u, b.dmg);
      for (const a of this.s.buildings)
        if (close(a) < b.r + a.span * 24) this.breakBuilding(a, Math.ceil(b.dmg * 0.7));
    },
    movement(p) {
      // A path speeds up crossing a marsh. Heroes can still wade out when
      // the team runs out of timber.
      const s = this.s,
        i = Math.floor(p.x / CELL),
        j = Math.floor(p.y / CELL);
      const region = Bell.block(s.seed, i, j);
      const road = s.buildings.some((b) => b.kind === 'road' && b.x === region.x && b.y === region.y);
      return road ? 1.38 : region.biome === 4 ? 0.68 : 1;
    },
    rallyForDragon() {
      const s = this.s;
      for (const p of s.players) {
        if (distance(p, HOME) > 590) {
          p.x = HOME.x + (p.id - 1) * 58;
          p.y = HOME.y + CELL * 2;
          this.fx('level', p);
        }
        p.recall = 0;
      }
      const hall = s.buildings[0];
      hall.hp = clamp(hall.hp + Math.round(hall.max * 0.18), 1, hall.max);
    },
  });
  Object.assign(Bell, { raidInfo, inFootprint });
})();
