'use strict';
(() => {
  const { Arena, roster, closest, distance, ray, locate, segment } = Bell;
  const point = (p) => ({ x: p.x, y: p.y });
  const towards = (a, b, d) => {
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    return locate(a.x + Math.cos(angle) * d, a.y + Math.sin(angle) * d);
  };
  // The touch preview and the authoritative cast use the same targeting rules.
  function aimAt(s, p, slot, target = null) {
    if (slot === 3) return towards(p, target, 165);
    const spec = roster[p.hero].skills[slot];
    if (!spec || spec.mode === 'self') return point(p);
    if (spec.mode === 'ally') {
      const team = s.players.filter((a) => a.hp && distance(p, a) <= spec.reach);
      if (team.includes(target)) return target;
      return (
        (target && closest(target, team, 150)) ||
        team.sort((a, b) => a.hp / a.max - b.hp / b.max || distance(p, a) - distance(p, b))[0] ||
        p
      );
    }
    const foe = closest(p, s.mobs, spec.reach + 150);
    const at = target || foe || { x: p.x + 150 * p.face, y: p.y };
    if (spec.mode === 'facing' || (spec.mode === 'line' && slot === 0))
      return towards(p, at, spec.reach || 200);
    if (spec.mode === 'line') return ray(p, at, spec.reach);
    return ray(p, closest(at, s.mobs, 54) || at, spec.reach);
  }
  Bell.aimAt = aimAt;
  Object.assign(Arena.prototype, {
    amount(p, n) {
      return n * (1 + 0.055 * (this.s.level - 1) + 0.15 * (p.skills.edge || 0));
    },
    hit(p, m, power, opts = {}) {
      if (!m.hp || !m.monster || this.s.result !== 'run') return;
      const s = this.s;
      const n = Math.min(m.hp, Math.round(this.amount(p, power)));
      m.hp -= n;
      p.stats.damage += n;
      m.flash = s.t + 0.115;
      if (opts.stun) m.stun = Math.max(m.stun, s.t + opts.stun * (m.boss ? 0.12 : 1));
      if (opts.slow) m.slow = s.t + opts.slow;
      if (opts.taunt) {
        m.taunt = p.id;
        m.until = s.t + opts.taunt;
      }
      if (opts.push && !m.boss) this.moveAway(m, opts.center || p, opts.push);
      this.fx('damage', m, { amount: n, heavy: power > 95, by: p.id });
      if (!m.hp) this.defeated(p, m);
    },
    moveAway(m, point, length) {
      const d = distance(point, m) || 1,
        step = length >= 0 ? length : Math.max(-d, length);
      this.move(m, ((m.x - point.x) / d) * step, ((m.y - point.y) / d) * step);
    },
    burst(p, at, r, power, color, opts = {}) {
      this.fx(opts.style || 'nova', at, { r: Math.round(r), color });
      for (const m of this.s.mobs) {
        if (m.hp && distance(m, at) <= r + m.r) this.hit(p, m, power, { center: at, ...opts });
      }
    },
    beam(p, a, b, r, power, color, opts = {}) {
      this.fx(opts.style || 'ray', a, { tx: Math.round(b.x), ty: Math.round(b.y), r, color });
      for (const m of this.s.mobs) if (m.hp && segment(m, a, b) < r + m.r) this.hit(p, m, power, opts);
    },
    shoot(p, a, b, power, color, opts = {}) {
      if (!b?.hp) return;
      this.fx(opts.style || 'bolt', a, { tx: Math.round(b.x), ty: Math.round(b.y), color });
      this.hit(p, b, power, opts);
    },
    link(p, at, n, power, color) {
      let last = at;
      const seen = new Set();
      for (let i = 0; i < n; i++) {
        const m = closest(last, this.s.mobs, i ? 227 : 144, (v) => !seen.has(v.id));
        if (!m) break;
        seen.add(m.id);
        this.shoot(p, last, m, power, color, { style: 'arc', stun: 0.32 });
        last = m;
      }
    },
    field(p, kind, at, r, color, duration, interval, power, more = {}) {
      const s = this.s;
      s.zones.push({
        id: this.next++,
        owner: p.id,
        kind,
        x: at.x,
        y: at.y,
        r: Math.round(r),
        color,
        until: s.t + duration,
        next: s.t + 0.05,
        interval,
        power,
        ...more,
      });
    },
    dash(p, target) {
      const ctrl = this.controls.get(p.id);
      if (!target && p.moving) target = { x: p.x + ctrl.mx * 400, y: p.y + ctrl.my * 400 };
      if (!target) target = { x: p.x + p.face * 200, y: p.y };
      const start = point(p);
      Object.assign(p, aimAt(this.s, p, 3, target));
      p.inv = this.s.t + 0.45;
      p.cd[3] = this.s.t + 2.65 * (1 - 0.12 * (p.skills.speed || 0));
      this.fx('dash', start, { tx: p.x, ty: p.y, color: roster[p.hero].color });
      if (p.skills.spark) this.burst(p, p, 138, 80 * p.skills.spark, '#f8cd75', { push: 52 });
    },
    basic(p, m) {
      const h = roster[p.hero],
        power = h.damage * (1 + 0.12 * (p.skills.frost || 0));
      const opts = p.skills.frost ? { slow: 1.3 } : {};
      p.face = m.x > p.x ? 1 : -1;
      if (h.range < 220) {
        this.beam(p, p, towards(p, m, h.range), 58, power, h.color, { ...opts, style: 'slice' });
      } else if (p.hero === 'pilot') {
        this.fx('bolt', p, { tx: m.x, ty: m.y, color: '#ffa255' });
        this.burst(p, m, 65, power, '#ffa255', opts);
      } else this.shoot(p, p, m, power, h.color, opts);
    },
    autoSpell(p, key, level) {
      const m = closest(p, this.s.mobs, 540);
      if (!m) return;
      if (key === 'sword') this.beam(p, p, towards(p, m, 540), 45, 58 * level, '#86ffd3');
      else this.burst(p, m, 115, 85 * level, '#ff975a', { style: 'fire' });
    },
    cast(p, slot, target = null) {
      const s = this.s,
        t = s.t;
      if (!p.hp || p.cd[slot] > t || (slot === 2 && p.energy < 100)) return false;
      if (slot === 3) {
        this.dash(p, target);
        return true;
      }
      const h = roster[p.hero],
        spec = h.skills[slot],
        at = aimAt(s, p, slot, target);
      const r = spec.r * (1 + 0.12 * (p.skills.blast || 0)),
        color = h.color;
      p.stats.casts++;
      if (slot === 2) p.energy = 0;
      else {
        p.cd[slot] = t + spec.cd * (1 - 0.08 * (p.skills.rush || 0));
        p.energy = Math.min(100, p.energy + 3 * (1 + 0.25 * (p.skills.charge || 0)));
      }
      if (Math.abs(at.x - p.x) > 5) p.face = Math.sign(at.x - p.x);
      this.fx('cast', p, { id: p.id, slot, hero: p.hero, color, tx: Math.round(at.x), ty: Math.round(at.y) });
      const line = (n, opts = {}) => this.beam(p, p, at, r, n, color, opts);
      const attack = (n, opts = {}, c = color) => this.burst(p, at, r, n, c, opts);
      const zone = (kind, sec, interval, n, extra = {}, c = color) =>
        this.field(p, kind, at, r, c, sec, interval, n, extra);
      const nearby = (radius) => s.players.filter((a) => a.hp && distance(p, a) <= radius);
      switch (p.hero + slot) {
        case 'poet0':
          line(136, { push: 32, style: 'slice' });
          break;
        case 'poet1':
          line(152, { style: 'dash' });
          Object.assign(p, point(at));
          p.inv = t + 1;
          attack(65, { push: 70, style: 'spin' });
          break;
        case 'poet2':
          zone('swords', 4.5, 0.39, 71, { stun: 0.24 });
          this.heal(p, p, 110);
          p.inv = t + 1.6;
          break;
        case 'sage0':
          line(97, { style: 'slice' });
          zone('return', 0.55, 1, 105, { next: t + 0.38, from: point(at) });
          break;
        case 'sage1':
          attack(95, { stun: 1.5 });
          zone('poison', 5, 0.6, 42, {}, '#79f389');
          break;
        case 'sage2':
          zone('relic', 7, 0.32, 62, { follow: true, shots: 3 });
          break;
        case 'lotus0':
          attack(157, { stun: 1.45 }, '#ff9bbb');
          break;
        case 'lotus1':
          zone('lotus', 5, 0.7, 41, { heal: 22 }, '#6cffbc');
          break;
        case 'lotus2':
          for (const a of s.players) {
            this.heal(p, a, 145);
            this.guard(p, a, 88);
          }
          attack(520, { stun: 2, push: 57, style: 'bloom' }, '#ff96bb');
          break;
        case 'monk0':
          line(162, { stun: 1.3, push: 42 });
          break;
        case 'monk1':
          this.guard(p, p, 125);
          p.shell = t + 3;
          attack(122, { taunt: 4 });
          zone('counter', 4, 0.5, 45, { follow: true });
          break;
        case 'monk2':
          for (const a of nearby(490)) a.shell = t + 6;
          zone('quake', 5, 0.52, 86, { follow: true, stun: 0.42 }, '#ffd457');
          break;
        case 'mage0':
          attack(181, { style: 'fire' }, '#ff8d47');
          break;
        case 'mage1':
          attack(168, { stun: 2.7, style: 'ice' }, '#8deaff');
          break;
        case 'mage2':
          zone('inferno', 5, 0.39, 88, {}, '#ff8749');
          break;
        case 'angel0':
          zone('grace', 2.7, 0.45, 31, { buddy: at.id, heal: 19 }, '#fff497');
          break;
        case 'angel1':
          p.air = t + 1.3;
          attack(190, { push: 115, stun: 0.75, style: 'bloom' }, '#fcda78');
          break;
        case 'angel2':
          for (const a of s.players) {
            if (!a.hp) this.revive(a, p, 0.75);
            else {
              this.heal(p, a, 140);
              this.guard(p, a, 80);
            }
          }
          zone('judgment', 4, 0.52, 87, { follow: true }, '#ffea8b');
          break;
        case 'ice0':
          line(163, { stun: 1.8, style: 'iceRay' });
          break;
        case 'ice1':
          for (const a of s.players) if (distance(a, at) < r) this.guard(p, a, 92);
          zone('dome', 4.2, 0.75, 51, { buddy: at.id, slow: 2 }, '#6edfff');
          break;
        case 'ice2':
          zone('blizzard', 6, 0.48, 69, { follow: true, stun: 0.72 }, '#83deff');
          break;
        case 'storm0':
          this.link(p, at, 7, 155, '#ffff96');
          break;
        case 'storm1':
          zone('gravity', 3.6, 0.4, 38, { push: -47, slow: 1 });
          break;
        case 'storm2':
          zone('storm', 5, 0.35, 84, { shots: 5, follow: true }, '#ffe875');
          break;
        case 'rifle0':
          line(177);
          break;
        case 'rifle1':
          zone('owl', 7, 0.42, 36);
          break;
        case 'rifle2':
          zone('barrage', 5, 0.19, 55, { shots: 3, follow: true });
          break;
        case 'walker0':
          line(146, { push: 76, stun: 1.55 });
          break;
        case 'walker1':
          attack(90, { push: 77 });
          zone('magnet', 4.5, 0.6, 37, { follow: true });
          break;
        case 'walker2':
          zone('gravity', 2, 0.28, 46, { follow: true, push: -68, slow: 1.1 });
          zone('impact', 2.5, 3, 525, { follow: true, next: t + 2, stun: 2 });
          break;
        case 'smith0':
          line(196, { stun: 1.6, style: 'slice' });
          break;
        case 'smith1': {
          const angle = Math.atan2(at.y - p.y, at.x - p.x);
          p.bx = Math.cos(angle);
          p.by = Math.sin(angle);
          p.brace = t + 4;
          for (const a of nearby(300)) this.guard(p, a, 85);
          this.burst(p, p, 205, 175, '#ffcf67', { taunt: 4, style: 'spin' });
          break;
        }
        case 'smith2':
          this.guard(p, p, 200);
          zone('quake', 3, 0.57, 151, { stun: 0.84, follow: true });
          break;
        case 'pilot0':
          zone('rockets', 0.52, 0.175, 65, { push: 12 }, '#ff8f47');
          break;
        case 'pilot1':
          line(95, { style: 'dash' });
          Object.assign(p, point(at));
          p.air = t + 2;
          attack(128, { push: 80, style: 'fire' }, '#ff9653');
          break;
        case 'pilot2':
          p.air = t + 4;
          zone('rockets', 4, 0.22, 61, {}, '#ff8f47');
          break;
      }
      return true;
    },
    fields() {
      const s = this.s;
      if (!s.zones.length) return;
      s.zones = s.zones.filter((z) => z.until >= s.t);
      for (const z of s.zones) {
        const p = this.player(z.owner);
        const buddy = z.buddy && this.player(z.buddy);
        if (z.follow) Object.assign(z, point(p));
        if (buddy?.hp) Object.assign(z, point(buddy));
        if (s.t < z.next) continue;
        z.next += z.interval;
        const { kind, color, r, power } = z;
        if (kind === 'return') {
          this.beam(p, z.from, p, r, power, color, { style: 'slice' });
          continue;
        }
        if (kind === 'grace') {
          if (!p.hp) continue;
          const friend = buddy?.hp && distance(p, buddy) < 840 ? buddy : p;
          this.fx('tether', p, { tx: friend.x, ty: friend.y, color });
          const healed = this.heal(p, friend, z.heal);
          if (z.heal > healed) this.guard(p, friend, z.heal - healed, 4.2);
          this.burst(p, closest(friend, s.mobs, 420) || friend, r, power, color);
          continue;
        }
        if (z.shots || kind === 'owl') {
          const near = s.mobs
            .filter((m) => m.hp && distance(m, z) < r + m.r)
            .sort((a, b) => distance(a, z) - distance(b, z));
          for (const m of near.slice(0, z.shots || 1))
            this.shoot(p, z, m, power, color, {
              style: kind === 'storm' ? 'thunder' : kind === 'relic' ? 'iceRay' : 'bolt',
            });
          continue;
        }
        if (kind === 'lotus') for (const a of s.players) if (distance(a, z) < r) this.heal(p, a, z.heal);
        const style =
          {
            blizzard: 'ice',
            inferno: 'fire',
            rockets: 'fire',
            swords: 'spin',
            judgment: 'bloom',
            quake: 'quake',
          }[kind] || 'nova';
        this.burst(p, z, r, power, color, { style, push: z.push, stun: z.stun, slow: z.slow });
      }
    },
  });
})();
