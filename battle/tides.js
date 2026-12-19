'use strict';
(() => {
  const { Arena, STEP, FINALE, beasts, locate, distance, closest, segment } = Bell;
  const TAU = Math.PI * 2;
  const elites = [
    [240, 8],
    [540, 9],
    [840, 10],
    [1080, 9],
    [1080, 10],
  ];
  const waves = [
    [0, 0, 1],
    [0, 0, 1, 2],
    [0, 1, 2, 3],
    [0, 1, 2, 3, 4],
    [0, 1, 2, 3, 5],
    [0, 1, 3, 4, 5, 6],
    [1, 2, 3, 4, 5, 6, 7],
    [0, 1, 1, 3, 4, 5, 7],
    [0, 1, 3, 4, 5, 6, 7],
    [0, 1, 3, 4, 5, 6, 6, 7, 7],
    [1, 2, 3, 4, 7],
  ];
  const waveNames = [
    '林间低语',
    '菌群来袭',
    '古道伏兵',
    '迷雾咒影',
    '铁甲冲锋',
    '岩石苏醒',
    '北境霜狼',
    '暗夜突袭',
    '裂隙暴走',
    '最后防线',
    '蚀月降临',
  ];
  const direct = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
  const offset = (p, r, angle) => locate(p.x + Math.cos(angle) * r, p.y + Math.sin(angle) * r);
  Object.assign(Arena.prototype, {
    opening() {
      for (let i = 0; i < 7; i++) {
        const p = this.s.players[i % this.s.players.length];
        this.spawn(i % 4 === 1 ? 1 : 0, offset(p, 168 + this.random() * 204, (i * TAU) / 7));
      }
    },
    spawn(index, at) {
      const s = this.s,
        def = beasts[index],
        boss = index >= 8,
        others = s.players.length - 1;
      const base = boss ? [7800, 17800, 27500, 85300][index - 8] : def.hp;
      const hp = Math.round(base * (boss ? 1 + others * 0.83 : (1 + s.t / 264) * (1 + others * 0.3)));
      const m = {
        id: this.next++,
        monster: true,
        index,
        boss,
        hp,
        max: hp,
        x: at.x,
        y: at.y,
        face: 1,
        r: def.r,
        atk: s.t + (boss ? 1 : 0.55),
        stun: 0,
        slow: 0,
        stage: 0,
        pattern: 0,
        flash: 0,
        power: Math.round(def.damage * (1 + s.t / 1875)),
        speed: def.speed * (1 + s.t / 3850),
      };
      s.mobs.push(m);
      return m;
    },
    direct() {
      const s = this.s,
        alive = this.standing();
      if (!alive.length) return;
      const wave = Math.floor(s.t / 120) + 1;
      if (wave > s.wave && wave <= 11) {
        s.wave = wave;
        if (wave < 11) this.say('第 ' + wave + ' 波 · ' + waveNames[wave - 1], alive[0], 'swords');
      }
      if (s.t >= FINALE && !s.final) {
        s.final = true;
        // A clean arena and one last recovery make the final pattern legible.
        s.mobs = [];
        s.shots = [];
        for (const p of s.players) {
          if (!p.hp) this.revive(p, null, 0.8);
          this.heal(p, p, p.max);
          p.energy = 100;
        }
        this.rallyForDragon();
        const dragon = this.spawn(11, this.remote(Bell.HOME, 315, 379));
        this.say('最终首领 · 蚀月魔龙', dragon, 'eclipse');
        this.spawnAt = s.t + 5;
      }
      while (this.nextBoss < elites.length && s.t >= elites[this.nextBoss][0]) {
        const index = elites[this.nextBoss++][1];
        const monster = this.spawn(index, this.remote(Bell.HOME, 325, 435));
        this.say('首领出没 · ' + beasts[index].name, monster, beasts[index].id);
      }
      this.raid();
      if (s.t < this.spawnAt) return;
      const others = s.players.length - 1;
      this.spawnAt = s.t + (s.final ? 5 : 1.81 - 0.052 * s.wave);
      const count = s.final ? 2 + others : Math.floor(2.25 + 0.28 * s.wave + others * 0.77 + this.random());
      for (let i = 0; i < count && s.mobs.length < 52 + others * 12; i++) {
        const p = this.pick(alive);
        this.spawn(this.pick(waves[s.wave - 1]), this.remote(p, 372, 605));
      }
    },
    defeated(p, m) {
      const s = this.s;
      s.kills++;
      p.stats.kills++;
      this.fx('pop', m, { index: m.index });
      if (m.index === 11) {
        s.bosses++;
        return this.finish('win', '魔龙陨落，天光再临');
      }
      if (m.boss) {
        s.bosses++;
        for (const u of s.players) {
          Bell.credit(u, [55, 24, 16]);
          if (!u.hp) this.revive(u, p);
          else this.heal(p, u, 105);
          u.energy = Math.min(100, u.energy + 45);
        }
        s.shots = s.shots.filter((b) => b.from !== m.id);
        this.gain(32);
        this.drop('chest', m, 55);
        this.say('击败 ' + beasts[m.index].name + ' · 全队恢复', m, 'crown');
      } else {
        this.gain(1 / (1 + (s.players.length - 1) * 0.26));
        const rnd = this.random();
        if (rnd < 0.042) this.drop('potion', m);
        else if (rnd < 0.22) this.drop('crystal', m);
      }
    },
    missile(m, angle, speed, dmg = m.power, kind = 'orb') {
      const s = this.s;
      s.shots.push({
        kind,
        id: this.next++,
        from: m.id,
        x: m.x,
        y: m.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        r: kind === 'arrow' ? 7 : 11,
        until: s.t + 4.6,
        dmg,
      });
    },
    warn(m, at, r, delay, dmg = m.power, kind = 'circle', to = null) {
      const s = this.s;
      s.shots.push({
        kind,
        id: this.next++,
        from: m.id,
        x: at.x,
        y: at.y,
        tx: to?.x,
        ty: to?.y,
        r,
        start: s.t,
        until: s.t + delay,
        dmg,
      });
    },
    // A long wind-up and fixed lanes leave room for a single dodge. The
    // player can also stay behind a shield while the dragon breathes.
    breath(m, p, bands) {
      const a = direct(m, p),
        dx = Math.cos(a),
        dy = Math.sin(a);
      for (const i of bands) {
        const start = { x: m.x - i * dy * 188, y: m.y + i * dx * 188 };
        const end = { x: start.x + dx * 960, y: start.y + dy * 960 };
        this.warn(m, start, 52, 1.65, Math.round(m.power * 1.18), 'breath', end);
      }
      m.wait = this.s.t + 1.64;
    },
    bossTurn(m, p) {
      const s = this.s,
        a = direct(m, p),
        last = m.index === 11;
      const stage = m.hp < 0.31 * m.max ? 2 : m.hp < 0.66 * m.max ? 1 : 0;
      if (stage > m.stage) {
        m.stage = stage;
        if (last) {
          this.say(stage === 1 ? '魔龙展翼 · 留意冲锋路径' : '魔龙狂怒 · 躲开红圈', m, 'eclipse');
          for (const u of this.standing()) this.warn(m, u, 145, 1.4);
        }
      }
      const n = m.pattern++,
        attack = (n + (m.index - 8)) % 4;
      m.atk = s.t + (last ? 2.5 : 3.25) - 0.34 * stage;
      if (last && n % 5 === 1) {
        this.breath(m, p, stage === 0 ? [0] : [-1, 0, 1]);
      } else if (m.index === 10 && attack === 2) {
        this.breath(m, p, [-1, 0, 1]);
      } else if (m.index === 8 && attack === 3) {
        for (let i = 0; i < 6; i++) this.warn(m, offset(p, 152, a + (i * TAU) / 6), 72, 1.55);
      } else if (attack === 0) {
        const count = (last ? 14 : 8) + stage * 3;
        for (let i = 0; i < count; i++)
          this.missile(m, a + (i * TAU) / count, 142 + stage * 20, Math.round(m.power * 0.71));
      } else if (attack === 1) {
        for (const u of this.standing()) {
          this.warn(m, u, 105 + stage * 17, 1.32);
          if (last || stage === 2) this.warn(m, offset(u, 178, a + 0.9), 91, 1.55);
        }
      } else if (attack === 2) {
        const to = offset(m, Math.min(620, distance(m, p) + 88), a);
        this.warn(m, m, m.r * 0.91, 1.12, m.power, 'charge', to);
        m.wait = s.t + 1.11;
      } else {
        this.warn(m, m, 185 + stage * 29, 1.34, Math.round(m.power * 1.1));
        for (let i = -2; i <= 2; i++) this.missile(m, a + i * 0.36, 221, Math.round(m.power * 0.72));
      }
    },
    enemies() {
      const s = this.s,
        team = this.standing();
      if (!team.length) return;
      const mobs = s.mobs;
      for (let i = 0; i < mobs.length; i++) {
        const m = mobs[i];
        if (!m.hp || m.stun > s.t || m.wait > s.t) continue;
        const forced = m.until > s.t && this.player(m.taunt);
        const chase = closest(m, team);
        const p = forced?.hp
          ? forced
          : m.boss && (!chase || distance(m, Bell.HOME) > 550 || distance(chase, Bell.HOME) > 620)
            ? s.buildings[0]
            : chase;
        if (!p) continue;
        const d = distance(m, p);
        const step = m.speed * STEP * (m.slow > s.t ? 0.46 : 1);
        const wall = !m.boss && this.wallHit(m, m.r);
        if ((m.raid && !forced?.hp) || wall) {
          m.face = Bell.HOME.x < m.x ? -1 : 1;
          this.assault(m, step);
          continue;
        }
        const guard = !m.boss && closest(m, s.troops, m.r + 31);
        if (guard && !forced?.hp && distance(m, guard) < d) {
          if (m.atk <= s.t) {
            this.wound(guard, m.power);
            this.fx('claw', guard, { color: '#ff674d' });
            m.atk = s.t + 1.15;
          }
          continue;
        }
        if (!m.boss && d > 1120) {
          Object.assign(m, this.remote(p, 490, 675));
          continue;
        }
        m.face = p.x < m.x ? -1 : 1;
        const ranged = m.index === 3 || m.index === 4;
        const reach = ranged ? 370 : m.r + 19;
        if (d > reach) this.advance(m, p, step);
        if (m.boss && !(m.bomb > s.t)) {
          m.bomb = s.t + (m.index === 11 ? 9 : 13);
          this.warn(m, Bell.HOME, 116, 2, Math.round(m.power * 1.6));
        }
        if (m.atk <= s.t) {
          if (m.boss && d < 710) this.bossTurn(m, p);
          else if (m.index === 5 && d > 95 && d < 310) {
            this.warn(m, m, 33, 0.95, m.power, 'charge', offset(m, d + 52, direct(m, p)));
            m.wait = s.t + 0.94;
            m.atk = s.t + 3.8;
          } else if (ranged && d <= reach) {
            if (m.index === 3) this.missile(m, direct(m, p), 229, m.power, 'arrow');
            else this.warn(m, p, 83, 1.35);
            m.atk = s.t + 2.45;
          } else if (!m.boss && d <= reach + 2) {
            if (m.index === 6) this.warn(m, m, 104, 0.91);
            else {
              this.hurt(p, m.power, m);
              this.fx('claw', p, { color: '#ff674d' });
              if (p.shell > s.t && p.hero === 'monk') this.hit(p, m, 42);
            }
            m.atk = s.t + 1.15;
          }
        }
        // Short collision impulses prevent a crowd from piling up at one pixel.
        for (let j = 0; j < i; j++) {
          const b = mobs[j];
          if (!b.hp || Math.abs(m.x - b.x) > m.r + b.r || Math.abs(m.y - b.y) > m.r + b.r) continue;
          const len = distance(m, b) || 1,
            over = (m.r + b.r) * 0.81 - len;
          if (over <= 0) continue;
          const dx = (m.x - b.x) / len,
            dy = (m.y - b.y) / len;
          if (!m.boss) this.move(m, dx * over * 0.32, dy * over * 0.32);
          if (!b.boss) this.move(b, -dx * over * 0.32, -dy * over * 0.32);
        }
      }
    },
    intercepted(b) {
      const { s } = this;
      for (const z of s.zones)
        if ((z.kind === 'dome' || z.kind === 'magnet') && distance(z, b) < z.r) {
          this.player(z.owner).stats.blocks += b.dmg;
          return true;
        }
      for (const p of s.players) {
        if (!p.hp || !(p.brace > s.t)) continue;
        const along = (b.x - p.x) * p.bx + (b.y - p.y) * p.by;
        const across = (b.y - p.y) * p.bx - (b.x - p.x) * p.by;
        if (along >= 16 && along < 72 && Math.abs(across) < 126) {
          p.stats.blocks += b.dmg;
          return true;
        }
      }
      return false;
    },
    projectiles() {
      const s = this.s;
      if (!s.shots.length) return;
      s.shots = s.shots.filter((b) => {
        if (b.kind === 'breath') {
          if (b.until > s.t) return true;
          const source = s.mobs.find((m) => m.id === b.from && m.hp);
          if (!source) return false;
          const end = { x: b.tx, y: b.ty };
          this.strikeArea(b, end);
          const shield = s.players.find(
            (p) =>
              p.hp && p.brace > s.t && segment(p, b, end) < 126 && (b.x - p.x) * p.bx + (b.y - p.y) * p.by > 0
          );
          for (const p of s.players) {
            if (!p.hp || segment(p, b, end) > b.r + 10) continue;
            const zone = s.zones.find((z) => ['magnet', 'dome'].includes(z.kind) && distance(p, z) <= z.r);
            const block = zone
              ? this.player(zone.owner)
              : shield && distance(shield, b) <= distance(p, b) + 40
                ? shield
                : null;
            if (block) block.stats.blocks += b.dmg;
            else this.hurt(p, b.dmg, source);
          }
          this.fx('ray', b, {
            tx: b.tx,
            ty: b.ty,
            color: source.index === 10 ? '#a3d7ff' : '#ff5147',
            r: 95,
          });
          return false;
        }
        if (b.kind === 'circle' || b.kind === 'charge') {
          if (b.until > s.t) return true;
          const source = s.mobs.find((m) => m.id === b.from);
          if (!source?.hp || source.stun > s.t) return false;
          const dash = b.kind === 'charge',
            end = dash ? { x: b.tx, y: b.ty } : b;
          this.strikeArea(b, dash ? end : null);
          for (const p of s.players)
            if (p.hp && (dash ? segment(p, b, end) : distance(p, b)) < b.r + 10) this.hurt(p, b.dmg, source);
          if (dash) Object.assign(source, end);
          this.fx(dash ? 'dash' : 'quake', b, { color: '#ff6244', r: b.r, tx: b.tx, ty: b.ty });
          return false;
        }
        if (b.until <= s.t) return false;
        b.x += b.vx * STEP;
        b.y += b.vy * STEP;
        if (this.intercepted(b)) {
          this.fx('guard', b);
          return false;
        }
        const wall = this.wallHit(b, b.r);
        if (wall) {
          this.breakBuilding(wall, b.dmg);
          return false;
        }
        const soldier = closest(b, s.troops, b.r + 12);
        if (soldier) {
          this.wound(soldier, b.dmg);
          return false;
        }
        const target = closest(b, s.players, b.r + 16);
        if (!target || target.air > s.t || target.inv > s.t) return true;
        this.hurt(target, b.dmg, b);
        return false;
      });
    },
  });
  Bell.waveNames = waveNames;
})();
