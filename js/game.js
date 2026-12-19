'use strict';
(() => {
  const { Navigation, dist, terrain, props, BUILD, TROOPS, CIV, quests, researchCosts, rates } = Valley;
  const VERSION = 2,
    maxLevel = 3,
    abilityCD = 35;
  const centerOf = (o) => ({ x: o.x, y: o.y - (o.w ? o.foot * 0.5 : 0) });
  const costUpgrade = (b) => ({
    g: b.level * (BUILD[b.kind].g || 180),
    l: b.level * (BUILD[b.kind].l || 75),
  });
  const repairCost = (b) => ({ g: Math.ceil((b.max - b.hp) / 6) });
  const capacity = (b) => 2 + b.level;
  const armorRange = (b) =>
    b.kind === 'hall'
      ? 175
      : b.kind === 'temple'
        ? 175 + b.level * 25
        : b.kind === 'hotel'
          ? 155
          : 192 + b.level * 23;
  const fee = (s, r) => Math.round(r.fee * (s.civ.dao >= 2 ? 1.5 : 1)) + (s.trade || 0);
  const production = (s, b) => b.level * (s.civ.tech >= 2 ? 2 : 1);
  const trainingSpeed = (s, b) => (1 + (b.level - 1) * 0.35) * (s.civ.tech >= 2 ? 2 : 1);
  const xpNeeded = (u) => u.level * 30;

  class Game {
    constructor(saved) {
      this.nav = new Navigation();
      this.on = () => {};
      if (saved) {
        if (
          ![1, VERSION].includes(saved.version) ||
          !Array.isArray(saved.units) ||
          !saved.buildings?.some((b) => b.kind === 'hall')
        )
          throw Error('存档版本不匹配');
        this.s = saved;
      } else {
        this.s = {
          version: VERSION,
          uid: 1,
          next: 1,
          time: 0,
          g: 680,
          l: 320,
          k: 40,
          buildings: [],
          units: [],
          guests: [],
          civ: { dao: 0, arc: 0, tech: 0 },
          main: null,
          powers: { dao: 0, arc: 0, tech: 0 },
          overdrive: 0,
          abilityLeft: 0,
          stats: { earn: 0, served: 0, kills: 0, trained: 0 },
          done: {},
          quest: 0,
          stage: 1,
          raid: null,
          wave: 0,
          result: 'play',
        };
        this.addBuilding('hall', 634, 426);
        this.addBuilding('house', 326, 392);
        this.addBuilding('mill', 276, 683);
        this.rebuild();
        this.spawn('knight', 707, 511);
        this.spawn('archer', 811, 489);
        this.makeCamp();
      }
      this.setupWorld();
      this.rebuild();
    }
    snapshot() {
      return JSON.stringify(this.s);
    }
    get(id) {
      if (id < 0) return Valley.sites[-id - 1];
      return this.s.units.find((a) => a.id === id) || this.s.buildings.find((a) => a.id === id);
    }
    find(kind) {
      return this.s.buildings.find((a) => a.kind === kind && (a.enemy || this.own(a)));
    }
    get allies() {
      return this.s.units.filter((a) => this.own(a) && a.hp > 0);
    }
    get enemies() {
      return this.s.units.filter((a) => a.enemy && a.hp > 0);
    }
    get queued() {
      return this.s.buildings.reduce((v, b) => v + (this.own(b) ? b.queue?.length || 0 : 0), 0);
    }
    get limit() {
      return Math.min(
        36,
        this.s.buildings.reduce(
          (v, b) =>
            v +
            (!this.own(b) ? 0 : b.kind === 'hall' ? 3 + 2 * b.level : b.kind === 'house' ? 3 * b.level : 0),
          0
        )
      );
    }
    get pop() {
      return this.allies.length + this.queued;
    }
    notice(msg, bad = false) {
      this.on('notice', { msg, bad });
      return false;
    }
    effect(kind, obj, data = {}) {
      this.on('effect', { kind, x: obj.x, y: obj.y, ...data });
    }
    float(obj, text, color = '#ffe460') {
      this.effect('text', obj, { text, color, offset: obj.w ? obj.w * 0.63 : 52 });
    }
    sound(key) {
      this.on('sound', key);
    }
    mark(key) {
      const s = this.s;
      s.done[key] = true;
      let gold = 0;
      while (s.quest < quests.length && s.done[quests[s.quest].key]) gold += quests[s.quest++].reward;
      if (gold) {
        s.g += gold;
        this.on('reward', gold);
      }
    }
    missing(cost) {
      const s = this.s;
      return s.g < (cost.g || 0)
        ? '金币不足'
        : s.l < (cost.l || 0)
          ? '木材不足'
          : s.k < (cost.k || 0)
            ? '学识不足'
            : '';
    }
    pay(cost) {
      const e = this.missing(cost);
      if (e) return this.notice(e, true);
      this.s.g -= cost.g || 0;
      this.s.l -= cost.l || 0;
      this.s.k -= cost.k || 0;
      return true;
    }
    addBuilding(kind, x, y) {
      const d = BUILD[kind];
      const b = {
        id: this.s.next++,
        kind,
        x,
        y,
        w: d.w,
        foot: d.foot,
        hp: d.hp,
        max: d.hp,
        level: 1,
        enemy: kind === 'camp' || kind === 'fort',
        owner: kind === 'camp' || kind === 'fort' ? 0 : this.s.uid,
        cycle: 0,
        cd: 0,
      };
      if (kind === 'hotel') Object.assign(b, { rate: 1, rooms: [], arrival: 1, served: 0, earned: 0 });
      if (kind === 'barracks') b.queue = [];
      this.s.buildings.push(b);
      return b;
    }
    rebuild() {
      this.nav.refresh(this.s.buildings);
      for (const u of [...this.s.units, ...this.s.guests]) {
        Object.assign(u, this.nav.nearest(u.x, u.y));
        u.path = null;
      }
    }
    siteError(kind, x, y) {
      const d = BUILD[kind];
      if (!d?.g) return '这里不能建造';
      if (d.civ && !this.s.civ[d.civ]) return '需要先研究' + CIV[d.civ].name;
      const err = this.frontierError(x, y);
      if (err) return err;
      const w = d.w * 0.46;
      for (const dx of [-w, -w * 0.5, 0, w * 0.5, w]) {
        for (const dy of [1, -d.foot * 0.25, -d.foot * 0.55, -d.foot * 0.8, -d.foot]) {
          const t = terrain(x + dx, y + dy);
          if (t !== 'grass')
            return t === 'road' ? '请避开道路' : t === 'forest' ? '请避开树林' : '请避开河流和桥梁';
        }
      }
      for (const b of this.s.buildings) {
        if (Math.abs(b.x - x) < (b.w + d.w) * 0.46 + 10 && y > b.y - b.foot - 40 && b.y > y - d.foot - 40)
          return '离其他建筑太近';
      }
      for (const p of props) {
        if (p.solid && Math.abs(x - p.x) < w + p.solid / 2 && y > p.y - 30 && p.y > y - d.foot - 15)
          return '请避开树木和设施';
      }
      return this.missing(d);
    }
    plots(kind) {
      // Suggestions leave a lane between consecutive rows. Free placement
      // remains available on any footprint that passes siteError.
      const sites = [
        [886, 409],
        [630, 658],
        [850, 662],
        [586, 267],
        [756, 277],
        [328, 866],
        [651, 824],
        [820, 809],
        [960, 650],
        [265, 552],
        [1274, 415],
        [1430, 435],
        [1320, 629],
        [1460, 661],
        [1285, 859],
      ];
      const hall = this.find('hall');
      if (hall && this.s.uid !== 1)
        sites.push(
          ...[
            [197, -2],
            [-199, 207],
            [0, 209],
            [190, 208],
            [215, -155],
          ].map(([x, y]) => [x + hall.x, y + hall.y])
        );
      for (const p of Valley.sites)
        if (p.kind === 'stable' && this.s.marks.includes(p.id))
          sites.push([p.x + 227, p.y], [p.x - 225, p.y], [p.x, p.y + 222]);
      const dy = BUILD[kind].foot * 0.66;
      return sites.filter(([x, y]) => !this.siteError(kind, x, y)).map(([x, y]) => ({ x, y: y - dy }));
    }
    snap(kind, x, y) {
      const error = this.siteError(kind, x, y);
      if (error && terrain(x, y) === 'grass' && !this.missing(BUILD[kind])) {
        for (const offset of [8, 16, 24, 32]) {
          for (const [dx, dy] of [
            [0, 1],
            [1, 0],
            [0, -1],
            [-1, 0],
            [0.7, 0.7],
            [-0.7, 0.7],
            [-0.7, -0.7],
            [0.7, -0.7],
          ]) {
            const nx = x + Math.round(offset * dx),
              ny = y + Math.round(offset * dy);
            if (!this.siteError(kind, nx, ny)) return { x: nx, y: ny, error: '' };
          }
        }
      }
      return { x, y, error };
    }
    place(kind, x, y) {
      const err = this.siteError(kind, x, y);
      if (err) return this.notice(err, true);
      if (!this.pay(BUILD[kind])) return false;
      const b = this.addBuilding(kind, x, y);
      this.rebuild();
      if (kind === 'hotel') this.checkIn(b, 0);
      this.effect('build', b, { r: b.w * 0.52 });
      this.sound('build');
      this.mark(BUILD[kind].civ ? 'special' : kind);
      return b;
    }
    upgrade(b) {
      if (!b || b.enemy || b.level >= maxLevel || !this.pay(costUpgrade(b))) return false;
      b.level++;
      b.max += Math.floor(BUILD[b.kind].hp * 0.5);
      b.hp = b.max;
      this.sound('build');
      this.effect('build', b, { r: b.w * 0.55 });
      this.float(b, '升级完成');
      return true;
    }
    repair(b) {
      if (!b || b.enemy || b.hp >= b.max || !this.pay(repairCost(b))) return false;
      b.hp = b.max;
      this.float(b, '已修复', '#a0ffbc');
      return true;
    }
    raze(b, salvage = false) {
      if (!b || b.enemy || b.kind === 'hall') return false;
      if (salvage) {
        const d = BUILD[b.kind];
        this.s.g += Math.floor(d.g * 0.6);
        this.s.l += Math.floor(d.l * 0.6);
        b.queue?.forEach((job) => (this.s.g += TROOPS[job.kind].g));
      }
      this.s.guests = this.s.guests.filter((g) => g.hotel !== b.id);
      this.s.buildings = this.s.buildings.filter((a) => a !== b);
      this.effect('build', b, { r: b.w * 0.5 });
      this.rebuild();
      return true;
    }
    researchError(id) {
      const n = this.s.civ[id];
      if (n === 3) return '已达到最高阶';
      const type = CIV[id].building;
      if (n > 0 && !this.s.buildings.some((b) => this.own(b) && b.kind === type && b.level >= n))
        return '需要 ' + (n === 2 ? '2 级' : '') + BUILD[type].name;
      return this.missing(researchCosts[n]);
    }
    research(id) {
      const err = this.researchError(id);
      if (err) return this.notice(err, true);
      const s = this.s,
        n = s.civ[id],
        path = CIV[id];
      if (!this.pay(researchCosts[n])) return false;
      s.civ[id]++;
      if (!s.main) this.setMain(id);
      if (n === 0) {
        this.mark('research');
        if (this.pop < this.limit) {
          const u = this.spawn(path.unit, this.home().x - 13, this.home().y + 6);
          this.effect('build', u, { r: 40 });
          this.notice(path.name + '已开启，' + TROOPS[u.kind].name + '加入了部队');
        } else this.notice('兵位已满，可在兵营训练' + TROOPS[path.unit].name);
      }
      if (n === 1) this.mark('second');
      this.sound('learn');
      return true;
    }
    setMain(id) {
      if (!this.s.civ[id]) return;
      this.s.main = id;
      this.effect('build', this.find('hall'), { r: 112 });
    }
    // The three capital abilities share a cooldown even if the player switches
    // their primary civilization. Research, troops and buildings are retained.
    invoke(id, point, selected) {
      const s = this.s,
        c = CIV[id];
      if (id !== s.main || !this.find(c.building))
        return this.notice('需要' + c.name + '与' + BUILD[c.building].name, true);
      if (s.abilityLeft > 0) return this.notice('能力尚未冷却', true);
      if (id === 'dao') {
        const unit = this.allies.find((a) => a.id === point.id);
        if (!unit) return this.notice('请选择一名己方士兵', true);
        if (unit.level === 5 && unit.hp === unit.max) return this.notice('这名士兵已满级且生命充足', true);
        this.giveXP(unit, xpNeeded(unit) - unit.xp);
        unit.hp = unit.max;
        this.effect('heal', unit);
      } else if (id === 'arc') {
        const team = selected.length ? selected : this.allies;
        if (!team.length) return this.notice('请先训练士兵', true);
        const target = this.nav.nearest(point.x, point.y);
        if (dist(target, point) > 28) return this.notice('请在可通行的地面开启星门', true);
        for (const [i, u] of team.entries()) {
          this.effect('aura', u, { color: '#da9aff' });
          const dx = Math.cos(i * 2.4) * Math.sqrt(i) * 30,
            dy = Math.sin(i * 2.4) * Math.sqrt(i) * 30;
          Object.assign(u, this.nav.nearest(target.x + dx, target.y + dy), {
            order: null,
            path: null,
            walking: false,
            guard: 2,
          });
          this.effect('aura', u, { color: '#da9aff' });
        }
      } else {
        const victims = [...this.enemies, ...s.buildings.filter((b) => b.enemy)].filter(
          (a) => Valley.gap(point, a) < 115
        );
        if (!victims.length) return this.notice('炮击范围内没有敌人', true);
        for (const v of victims) this.hit(null, v, 180, 'shell', true);
        this.effect('pulse', point, { color: '#ff7d29', r: 115 });
        this.effect('build', point, { r: 90 });
      }
      s.abilityLeft = abilityCD;
      this.sound('spell');
      this.cleanup();
      return true;
    }
    power(id) {
      const s = this.s;
      if (s.civ[id] < 3 || s.powers[id] > 0) return false;
      if (id === 'dao') {
        if (!this.allies.length) return this.notice('还没有士兵', true);
        for (const u of this.allies) {
          u.hp = u.max;
          u.guard = 12;
          this.effect('heal', u);
        }
      } else if (id === 'arc') {
        const allies = this.allies,
          camp = this.find('camp');
        const affected = this.enemies.filter(
          (a) => allies.some((u) => dist(a, u) < 600) || !a.base || a.base === camp?.id
        );
        if (!affected.length) return this.notice('我军附近没有敌人', true);
        for (const u of affected) {
          u.ice = 10;
          this.hit(null, u, 90, 'ice');
        }
      } else {
        s.overdrive = 18;
        for (const b of s.buildings)
          if (this.own(b)) {
            b.hp = b.max;
            this.effect('heal', b);
          }
      }
      s.powers[id] = 60;
      this.sound('spell');
      this.notice('已施展' + CIV[id].path[2]);
      return true;
    }
    spawn(kind, x, y, raid = false) {
      const s = this.s,
        t = TROOPS[kind],
        enemy = !t.g;
      const bonus = enemy ? 1 + (s.stage - 1) * 0.45 : 1;
      const max = Math.round(t.hp * bonus);
      const u = {
        id: s.next++,
        kind,
        ...this.nav.nearest(x, y),
        enemy,
        owner: enemy ? 0 : s.uid,
        max,
        hp: max,
        face: enemy ? -1 : 1,
        level: 1,
        atk: Math.round(t.atk * bonus),
        xp: 0,
        points: enemy ? 0 : 1,
        auto: true,
        skills: [],
        cool: [0, 0],
        cd: 0,
        ice: 0,
        guard: 0,
        weaken: 0,
        rapid: 0,
        order: raid ? { type: 'raid' } : null,
        home: { x, y },
        path: null,
        walking: false,
        raid,
      };
      s.units.push(u);
      return u;
    }
    train(b, kind) {
      const t = TROOPS[kind];
      if (b?.kind !== 'barracks' || !t?.g || (t.civ && !this.s.civ[t.civ])) return false;
      if (this.pop >= this.limit) return this.notice('兵位已满，请升级或建造民居', true);
      if (b.queue.length >= 5) return this.notice('训练队列已满', true);
      if (!this.pay({ g: t.g })) return false;
      b.queue.push({ kind, left: t.train });
      this.sound('hire');
      return true;
    }
    cancel(b, i) {
      if (!b?.queue?.[i]) return;
      this.s.g += TROOPS[b.queue.splice(i, 1)[0].kind].g;
      this.sound('coin');
    }
    learn(u, i) {
      if (!u || u.enemy || !u.points || u.skills.includes(i) || !(i === 0 || i === 1)) return false;
      u.skills.push(i);
      u.points--;
      this.float(u, '习得' + Valley.SKILLS[TROOPS[u.kind].skills[i]].name, '#fff39b');
      this.effect('heal', u);
      this.mark('learn');
      this.sound('learn');
      return true;
    }
    // Each soldier may apprentice at a school the town has built. Health
    // percentage, earned levels and experience remain with that soldier.
    retrain(u, id) {
      const civ = CIV[id],
        t = TROOPS[civ?.unit];
      if (!t || !u || u.enemy || u.w || u.kind === civ.unit || !this.s.civ[id]) return false;
      if (!this.find(civ.building)) return this.notice('请先建造' + BUILD[civ.building].name, true);
      if (!this.pay({ g: 55 })) return false;
      const max = t.hp + (u.level - 1) * 25;
      Object.assign(u, {
        kind: civ.unit,
        atk: t.atk + (u.level - 1) * 5,
        max,
        hp: Math.ceil((u.hp * max) / u.max),
        skills: [],
        points: u.level > 1 ? 2 : 1,
        guard: 0,
        rapid: 0,
        order: null,
        path: null,
        walking: false,
      });
      this.effect('heal', u);
      this.float(u, '转职为' + t.name);
      this.sound('learn');
      return true;
    }
    giveXP(u, n) {
      if (!u || u.enemy || u.w || u.level >= 5) return;
      u.xp += n;
      if (u.xp >= xpNeeded(u)) {
        u.xp -= xpNeeded(u);
        u.level++;
        u.max += 25;
        u.atk += 5;
        u.hp = Math.min(u.max, u.hp + 45);
        if (u.level === 2) u.points++;
        this.effect('heal', u);
        this.float(u, '升至 ' + u.level + ' 级');
      }
    }
    checkIn(b, i) {
      const r = rates[b.rate];
      b.rooms.push({ duration: r.stay, left: r.stay, fee: fee(this.s, r), skin: i });
    }
    guest(b, leaving, skin) {
      const x = b.x + (b.id % 2 ? 8 : -9);
      const atGate = this.nav.nearest(x, b.y + 12);
      const road = Valley.inValley(b.x, b.y)
        ? this.nav.nearest(440 + ((this.s.next * 137) % 470), 494)
        : this.nav.nearest(b.x + (this.s.next % 2 ? 153 : -153), b.y + 125);
      this.s.guests.push({
        id: this.s.next++,
        hotel: b.id,
        owner: b.owner,
        skin,
        leaving,
        ...(leaving ? atGate : road),
        dest: leaving ? road : atGate,
        life: 0,
      });
    }
    inn(b, dt) {
      const s = this.s;
      b.arrival -= dt;
      for (const room of b.rooms) {
        room.left -= dt;
        if (room.left > 0) continue;
        b.served++;
        b.earned += room.fee;
        s.stats.served++;
        s.stats.earn += room.fee;
        s.g += room.fee;
        s.k += s.civ.arc >= 2 ? 5 : 2;
        this.guest(b, true, room.skin);
        this.float(b, '+' + room.fee + ' 金币');
        this.sound('coin');
        this.mark('checkout');
      }
      b.rooms = b.rooms.filter((r) => r.left > 0);
      if (
        b.arrival <= 0 &&
        b.rooms.length + s.guests.filter((g) => g.hotel === b.id && !g.leaving).length < capacity(b)
      ) {
        b.arrival = rates[b.rate].interval / (1 + 0.4 * (b.level - 1));
        this.guest(b, false, s.next % 3);
      }
    }
    operate(b, dt) {
      const s = this.s;
      b.cycle += dt;
      if (b.kind === 'hotel') this.inn(b, dt);
      if (b.kind === 'barracks' && b.queue.length) {
        const first = b.queue[0];
        first.left -= dt * trainingSpeed(s, b);
        if (first.left <= 0) {
          b.queue.shift();
          const u = this.spawn(first.kind, b.x, b.y + 20);
          const goal = b.rally || { x: b.x + ((s.stats.trained % 3) - 1) * 50, y: b.y + 63 };
          this.order([u], goal);
          this.effect('build', u, { r: 29 });
          this.float(u, TROOPS[u.kind].name + '出营');
          this.sound('ready');
          s.stats.trained++;
          this.mark('hire');
        }
      }
      const period = b.kind === 'house' ? 10 : b.kind === 'temple' ? 3 : 5;
      if (b.cycle >= period) {
        b.cycle -= period;
        switch (b.kind) {
          case 'hall':
            if (Math.floor(s.time / 5) % 2 === 0)
              for (const mark of s.marks) {
                const kind = Valley.sites[-mark - 1].kind;
                if (kind === 'mine') s.g += 18;
                if (kind === 'lumber') s.l += 20;
              }
            s.k += b.level;
            s.g += 6 * b.level;
            s.l += 3 * b.level;
            break;
          case 'house':
            s.g += 6 * b.level;
            break;
          case 'mill':
            s.l += 12 * production(s, b);
            break;
          case 'factory':
            s.g += 10 * production(s, b);
            s.l += 8 * production(s, b);
            break;
          case 'academy':
            s.k += 3 * b.level;
            break;
          case 'temple':
            for (const u of this.allies)
              if (dist(centerOf(b), u) < armorRange(b)) {
                this.giveXP(u, b.level * 3);
                u.hp = Math.min(u.max, u.hp + b.level * 14);
              }
        }
      }
      if (['hall', 'academy', 'tower'].includes(b.kind)) this.defend(b, dt);
    }
    tick(dt) {
      const s = this.s;
      if (s.result !== 'play' && s.result !== 'peace') return;
      s.time += dt;
      const original = s.uid;
      for (const uid of this.realms ? Object.keys(this.realms) : [original]) {
        this.use(Number(uid));
        this.explore(dt);
        s.abilityLeft = Math.max(0, (s.abilityLeft || 0) - dt);
        for (const k of Object.keys(s.powers)) s.powers[k] = Math.max(0, s.powers[k] - dt);
        s.overdrive = Math.max(0, s.overdrive - dt);
        if (s.raid !== null && (s.raid -= dt) <= 0) this.sendWave();
      }
      for (const b of s.buildings) {
        this.use(b.owner || b.targetOwner || 1);
        if (!b.enemy && b.hp > 0) this.operate(b, dt);
        if (b.enemy && b.hp > 0 && b.war) this.guardCamp(b, dt);
        if (b.weaken > 0) b.weaken -= dt;
      }
      for (const guest of s.guests) {
        this.use(guest.owner);
        guest.life += dt;
        if (this.walk(guest, guest.dest, 83, dt) || guest.life > 24) {
          const hotel = this.get(guest.hotel);
          if (!guest.leaving && hotel) this.checkIn(hotel, guest.skin);
          guest.done = true;
        }
      }
      if (s.guests.length) s.guests = s.guests.filter((g) => !g.done);
      // Build the candidate lists once per step. Combat mutates the same
      // objects and nearest() ignores units defeated earlier in this step.
      const targets = {
        players: s.units.filter((u) => !u.enemy),
        guards: this.enemies,
        forts: s.buildings.filter((b) => b.enemy),
      };
      for (const u of s.units) {
        if (u.hp <= 0) continue;
        this.use(u.owner || u.targetOwner || 1);
        if (!u.enemy && u.hp < u.max) {
          const inn = s.buildings.find((b) => b.kind === 'hotel' && dist(centerOf(b), u) < armorRange(b));
          u.hp = Math.min(u.max, u.hp + dt * ((inn ? inn.level * 7 : 0) + (s.civ.dao >= 2 ? 2 : 0)));
        }
        this.fight(u, dt, targets);
      }
      this.separate(dt);
      this.cleanup();
      this.use(original);
    }
  }
  Object.assign(Valley, {
    Game,
    centerOf,
    costUpgrade,
    repairCost,
    capacity,
    armorRange,
    production,
    fee,
    trainingSpeed,
    xpNeeded,
    maxLevel,
    abilityCD,
  });
})();
