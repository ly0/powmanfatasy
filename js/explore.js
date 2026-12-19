'use strict';
(() => {
  const { Game, land, sites, regions, zone, dist, homesteads, strongholds } = Valley;
  Object.assign(Game.prototype, {
    own(a) {
      return !!a && !a.enemy && !a.site && a.owner === this.s.uid;
    },
    use(id) {
      if (this.realms && this.realms[id]) this.s.uid = id;
    },
    home() {
      const hall = this.find('hall');
      return hall ? { x: hall.x, y: hall.y + 62 } : land.home;
    },
    nearestCamp(pt = this.home()) {
      let best = null,
        d = Infinity;
      for (const b of this.s.buildings)
        if (b.enemy && dist(pt, b) < d) {
          d = dist(pt, b);
          best = b;
        }
      return best;
    },
    setupWorld() {
      const s = this.s;
      s.uid ??= 1;
      s.marks ??= [];
      s.regions ??= [4];
      s.cleared ??= {};
      s.travel ??= 0;
      s.trade ??= 0;
      s.nextExplore ??= 0;
      for (const a of [...s.units, ...s.buildings]) a.owner ??= a.enemy ? 0 : s.uid;
      if (s.version === 1 || !s.open) {
        s.open = true;
        s.version = 2;
        if (s.result === 'win' || s.result === 'peace') s.result = 'play';
        const camp = this.find('camp');
        if (camp) {
          camp.key = 'fang';
          camp.rank = 1;
          camp.war = s.raid !== null;
          for (const u of this.enemies) u.base = camp.id;
        } else s.cleared.fang = s.time;
        for (const f of strongholds) this.addFort(f);
      }
    },
    addFort(f) {
      const b = this.addBuilding('fort', f.x, f.y);
      Object.assign(b, f, { hp: 610 + f.rank * 420, max: 610 + f.rank * 420 });
      const troops = ['goblin', 'rogue', 'brute', 'rogue', 'brute', 'chief', 'chief'];
      for (let i = 0; i < 3 + f.rank; i++) {
        const u = this.spawn(troops[i], f.x + ((i % 4) - 1.5) * 73, f.y + 60 + Math.floor(i / 4) * 63);
        u.base = b.id;
        u.atk += f.rank * 3;
        u.hp = u.max += f.rank * 24;
      }
      return b;
    },
    repopulate() {
      const s = this.s;
      for (const fort of strongholds) {
        const when = s.cleared[fort.key];
        if (when === undefined || s.time - when < 1800) continue;
        if (s.buildings.some((b) => dist(b, fort) < 350) || s.units.some((u) => dist(u, fort) < 510))
          continue;
        this.addFort(fort);
        delete s.cleared[fort.key];
        this.rebuild();
        this.on('frontier', { text: fort.name + ' 出现了新守军', x: fort.x, y: fort.y });
      }
    },
    explore(dt) {
      const s = this.s;
      s.travel = Math.max(0, s.travel - dt);
      if (s.nextExplore > s.time) return;
      s.nextExplore = s.time + 0.3;
      const team = this.allies;
      for (const u of team) {
        const r = zone(u.x, u.y);
        if (!s.regions.includes(r)) {
          s.regions.push(r);
          s.k += 10;
          this.notice('发现' + regions[r].name + ' · 学识 +10');
        }
      }
      for (const p of sites) {
        const unlocked = s.marks.includes(p.id);
        if (unlocked && p.kind !== 'spring') continue;
        const near = team.filter((u) => dist(p, u) < (p.kind === 'spring' ? 195 : 142));
        if (!near.length) continue;
        if (p.kind === 'spring') for (const u of near) u.hp = Math.min(u.max, u.hp + 6);
        if (unlocked) continue;
        s.marks.push(p.id);
        let reward = '';
        switch (p.kind) {
          case 'stable':
            reward = '驿路已开通';
            break;
          case 'market':
            s.trade += 3;
            reward = '房费 +3';
            break;
          case 'chest':
            s.g += 120;
            s.l += 50;
            reward = '金币 +120 · 木材 +50';
            break;
          case 'shrine':
            s.k += 30;
            for (const a of near) this.giveXP(a, 30);
            reward = '学识 +30 · 经验 +30';
            break;
          case 'portal':
            s.k += 40;
            s.g += 80;
            reward = '学识 +40 · 金币 +80';
            break;
          case 'mine':
            reward = '每 10 秒 +18 金币';
            break;
          case 'lumber':
            reward = '每 10 秒 +20 木材';
            break;
          case 'spring':
            reward = '治疗已激活';
            break;
        }
        this.effect('build', p, { r: 62 });
        this.sound('learn');
        this.notice(p.name + ' · ' + reward);
      }
    },
    transit(id, units) {
      const s = this.s;
      if (!units.length || units.some((u) => !this.own(u) || u.w))
        return this.notice('请选择要调遣的部队', true);
      const stations = [
        { id: 0, ...this.home() },
        ...sites.filter((p) => p.kind === 'stable' && s.marks.includes(p.id)),
      ];
      const target = stations.find((p) => p.id === id);
      if (!target) return this.notice('先派兵抵达，开通驿站', true);
      if (s.travel > 0) return this.notice('驿马休息中', true);
      if (!units.every((u) => stations.some((p) => dist(u, p) < 390)))
        return this.notice('选中的士兵都要在主城或已开通驿站附近', true);
      for (const [i, u] of units.entries()) {
        const p = this.nav.nearest(target.x + ((i % 5) - 2) * 36, target.y + 55 + Math.floor(i / 5) * 37);
        Object.assign(u, p, { order: null, path: null, walking: false });
        this.effect('aura', u, { color: '#b1ffdc' });
      }
      s.travel = 20;
      this.sound('ready');
      return true;
    },
    frontierError(x, y) {
      const pt = { x, y },
        s = this.s;
      if (s.online && homesteads.some((h, i) => i + 1 !== s.uid && dist(h, pt) < 440))
        return '请避开其他领主的城址';
      if (Valley.inValley(x, y) && x > 1105 && this.find('camp')) return '攻克营地后可在东岸建造';
      if (s.buildings.some((b) => b.enemy && dist(b, pt) < 350)) return '请先攻克附近的敌军据点';
      if (sites.some((p) => Math.abs(x - p.x) < 137 && Math.abs(y - p.y) < 113)) return '请避开探索地点';
      if (
        Valley.nearby(x - 200, y - 200, x + 200, y + 160).some(
          (p) => p.solid && Math.abs(x - p.x) < 68 + p.solid / 2 && Math.abs(y - p.y + 35) < 60
        )
      )
        return '请避开树木或山石';
      if (!Valley.inValley(x, y) || s.uid !== 1) {
        const nearby =
          this.allies.some((u) => dist(u, pt) < 425) ||
          this.s.buildings.some((b) => this.own(b) && dist(b, pt) < 550) ||
          sites.some((p) => p.kind === 'stable' && s.marks.includes(p.id) && dist(p, pt) < 565);
        if (!nearby) return '派兵到附近，或开通当地驿站';
      }
      return '';
    },
    claimVictory(b) {
      const s = this.s;
      s.buildings = s.buildings.filter((a) => a !== b);
      s.units = s.units.filter((a) => !a.enemy || a.base !== b.id);
      s.cleared[b.key] = s.time;
      const old = s.uid;
      const winners = new Set([
        ...(b.attackers || []),
        ...s.units.filter((a) => !a.enemy && dist(a, b) < 420).map((a) => a.owner),
      ]);
      if (!winners.size) winners.add(old);
      for (const uid of winners) {
        this.use(uid);
        const rank = b.rank || 1;
        this.mark('conquer');
        s.g += 200 * rank;
        s.l += 100 * rank;
        s.k += 40;
        s.stats.forts = (s.stats.forts || 0) + 1;
        this.notice(
          '攻克' +
            (b.name || '赤牙营地') +
            ' · 金币 +' +
            200 * rank +
            ' · 木材 +' +
            100 * rank +
            ' · 学识 +40'
        );
        this.sound('victory');
      }
      if (b.key === 'fang') {
        this.use(b.targetOwner || 1);
        s.raid = null;
      }
      this.use(old);
      this.rebuild();
    },
  });
})();
