'use strict';
(() => {
  const { Arena, guests, STEP, locate, distance, closest, bounds } = Bell;
  Object.assign(Arena.prototype, {
    remote(origin, min, max) {
      for (let i = 0; i < 24; i++) {
        const a = this.random() * Math.PI * 2,
          d = min + (max - min) * this.random();
        const spot = locate(origin.x + d * Math.cos(a), origin.y + d * Math.sin(a));
        if (
          distance(spot, origin) >= min &&
          spot.x > bounds.x + 50 &&
          spot.x < bounds.right - 50 &&
          spot.y > bounds.y + 50 &&
          spot.y < bounds.bottom - 50
        )
          return spot;
      }
      return { x: origin.x + (origin.x > Bell.W / 2 ? -min : min), y: origin.y };
    },
    encounterAt(origin) {
      if (!this.reserve.length || this.s.wild) return;
      const index = this.pick(this.reserve),
        g = guests[index];
      this.s.wild = { ...this.remote(origin, 510, 895), id: this.next++, index, until: this.s.t + 110 };
      this.say('野外发现 ' + g.name + ' · 靠近招募', this.s.wild, g.id);
    },
    hire(p, id) {
      const { s } = this,
        w = s.wild;
      if (!w || w.id !== id || w.until <= s.t || distance(p, w) > 155) return false;
      const g = guests[w.index];
      s.pets.push({
        index: w.index,
        x: w.x,
        y: w.y,
        id: w.id,
        owner: p.id,
        atk: s.t,
        cast: s.t + 0.5,
        face: 1,
      });
      this.reserve.splice(this.reserve.indexOf(w.index), 1);
      p.stats.recruits++;
      this.fx('level', w, { id: w.id });
      this.say(g.name + ' 加入队伍 · ' + g.title, w, g.id);
      s.wild = null;
      return true;
    },
    companion(a, owner, leader, i) {
      const s = this.s,
        g = guests[a.index],
        panda = g.id === 'panda';
      const target = closest(leader, s.mobs, panda ? 225 : 490);
      const angle = (i + 1) * 2.4;
      const goal =
        panda && target ? target : locate(leader.x + Math.cos(angle) * 91, leader.y + Math.sin(angle) * 71);
      const d = distance(a, goal);
      a.moving = d > 15;
      if (d > 560) Object.assign(a, { x: leader.x, y: leader.y });
      else if (a.moving) this.advance(a, goal, STEP * (d > 145 ? 420 : 252));
      if (target && s.t >= a.atk && distance(a, target) < (panda ? 142 : 545)) {
        a.atk = s.t + 1.14;
        a.face = target.x > a.x ? 1 : -1;
        this.shoot(owner, a, target, panda ? 24 : 13, '#a1ffe7', { style: panda ? 'slice' : 'bolt' });
      }
      if (s.t < a.cast) return;
      if (!target && !['medic', 'bard'].includes(g.id)) return;
      a.cast = s.t + 5.8;
      switch (g.id) {
        case 'fox':
          this.link(owner, target, 5, 55, '#ff9797');
          break;
        case 'elf':
          this.beam(owner, a, target, 59, 82, '#c9ff8f');
          break;
        case 'panda':
          this.burst(owner, a, 166, 87, '#ffdc94', { stun: 1, style: 'spin' });
          break;
        case 'medic': {
          const patient = this.standing().sort((x, y) => x.hp / x.max - y.hp / y.max)[0];
          this.heal(owner, patient, 54);
          this.fx('tether', a, { tx: patient.x, ty: patient.y, color: '#73ffb5' });
          if (target) this.link(owner, target, 3, 33, '#68efcc');
          break;
        }
        case 'cloud':
          this.fx('thunder', target, { tx: target.x, ty: target.y, color: '#ffdc67' });
          this.burst(owner, target, 145, 88, '#fff194', { stun: 0.6 });
          break;
        case 'bard':
          this.fx('bloom', a, { r: 225, color: '#d99fff' });
          for (const p of this.standing()) {
            this.heal(owner, p, 12);
            this.guard(owner, p, 19);
          }
          break;
      }
    },
    drop(kind, spot, life = 28) {
      const s = this.s;
      if (s.drops.length > 80 && kind !== 'chest') return;
      s.drops.push({ id: this.next++, kind, ...locate(spot.x, spot.y), until: s.t + life });
    },
    explore() {
      const s = this.s;
      const alive = this.standing();
      if (!alive.length) return;
      if (s.wild && s.wild.until <= s.t) s.wild = null;
      if (this.encounter <= s.t && !s.final) {
        this.encounterAt(this.pick(alive));
        this.encounter = s.t + 118 + this.random() * 73;
      }
      if (this.chestAt <= s.t && !s.final) {
        this.drop('chest', this.remote(this.pick(alive), 315, 785), 94);
        this.chestAt = s.t + 39 + this.random() * 28;
      }
      for (const [i, a] of s.pets.entries()) {
        const p = this.player(a.owner);
        this.companion(a, p, p.hp ? p : closest(a, alive), i);
      }
      for (const d of s.drops) {
        if (d.until <= s.t) continue;
        const p = closest(d, alive, d.kind === 'chest' ? 84 : 146);
        if (!p) continue;
        if (d.kind === 'potion' && p.hp === p.max) continue;
        if (distance(d, p) > 49 && d.kind !== 'chest') {
          this.advance(d, p, STEP * 510);
          continue;
        }
        if (d.kind === 'crystal') {
          p.energy = Math.min(100, p.energy + 6);
          this.gain(2);
        } else if (d.kind === 'potion') this.heal(p, p, Math.ceil(p.max * 0.24));
        else {
          for (const a of alive) {
            this.heal(p, a, 52);
            a.energy = Math.min(100, a.energy + 32);
          }
          this.gain(10);
          this.say('宝箱 · 全队恢复和充能', d, 'chest');
        }
        this.fx('collect', d, { art: d.kind });
        d.until = 0;
      }
      s.drops = s.drops.filter((d) => d.until > s.t);
    },
  });
})();
