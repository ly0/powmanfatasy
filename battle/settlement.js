'use strict';
(() => {
  const { Arena, HOME, CELL, blockKey, block, resource, grid, snap, distance, closest, STEP, bounds } = Bell;
  // Prices use one order throughout the simulation and the HUD.
  const materials = ['gold', 'wood', 'stone'];
  const labels = ['金币', '木材', '石料'];
  const plans = {
    hall: {
      name: '风铃城',
      art: 'hall',
      span: 2,
      limit: 1,
      hp: 3200,
      cost: [0, 0, 0],
      tier: [160, 48, 28],
      info: '全队守护的城心。升级增加耐久和守城火力',
    },
    hotel: {
      name: '酒店',
      art: 'hotel',
      span: 2,
      limit: 2,
      hp: 610,
      cost: [80, 30, 0],
      tier: [85, 24, 10],
      info: '自动接客，退房分红，附近英雄与士兵回血',
    },
    barracks: {
      name: '兵营',
      art: 'barracks',
      span: 2,
      limit: 1,
      hp: 830,
      cost: [100, 34, 10],
      tier: [105, 35, 16],
      info: '首座送一名剑士。升级扩编并加快训练',
    },
    tower: {
      name: '箭塔',
      art: 'tower',
      span: 1,
      limit: 3,
      hp: 520,
      cost: [65, 18, 12],
      tier: [85, 18, 18],
      info: '自动射击来敌，优先迎击攻城魔物',
    },
    wall: {
      name: '城墙',
      art: 'shield',
      span: 1,
      limit: 36,
      hp: 530,
      cost: [0, 3, 4],
      tier: [10, 3, 5],
      info: '连排搭建，拦截魔物和飞弹，友军可通行',
    },
    mill: {
      name: '工坊',
      art: 'mill',
      span: 2,
      limit: 2,
      hp: 525,
      cost: [80, 22, 14],
      tier: [80, 24, 12],
      info: '自动产木石，可制作药剂和集体抢修',
    },
    road: {
      name: '栈道',
      art: 'logs',
      span: 1,
      limit: 48,
      hp: 180,
      cost: [0, 2, 0],
      info: '在水上搭桥或铺设道路，加速通行',
    },
  };
  const rates = [
    { name: '惠民', stay: 6, pay: 11, heal: 17 },
    { name: '舒适', stay: 10, pay: 22, heal: 11 },
    { name: '豪华', stay: 16, pay: 42, heal: 7 },
  ];
  // Each building can specialize independently. An upgrade without a choice
  // uses the builder's hero so a player who just wants to fight can upgrade in one tap.
  const defense = ['伤害 +30%', '冰箭减速 1.6 秒', '射程 +95'];
  const branches = {
    hall: defense,
    tower: defense,
    hotel: ['附近治疗 +50%', '每次回能 +4', '房费 +25%'],
    barracks: ['战技冷却 −25%', '休整缩短到 9 秒', '额外 2 个兵位'],
  };
  const roomPay = (b, rate) => Math.ceil(rates[rate].pay * (b.civ === 2 ? 1.25 : 1));
  const roomHeal = (b, rate) => Math.round(rates[rate].heal * b.lv * (b.civ === 0 ? 1.5 : 1));
  const defenseRange = (b) =>
    (b.kind === 'hall' ? 295 + 30 * b.lv : 315 + 55 * b.lv) + (b.civ === 2 ? 95 : 0);
  const recipes = { tonic: [32, 8, 0], patch: [45, 14, 10] };
  const tonicStrength = (b) => 20 + b.lv * 5;
  const patchStrength = (b) => 90 + b.lv * 80;
  const townOps = new Set([
    'craft',
    'build',
    'price',
    'upgrade',
    'repair',
    'recycle',
    'harvest',
    'recall',
    'train',
    'cancel',
    'teach',
    'order',
    'auto',
    'use',
  ]);
  const validPoint = (c) =>
    Number.isFinite(c.x) &&
    Number.isFinite(c.y) &&
    c.x >= bounds.x &&
    c.x <= bounds.right &&
    c.y >= bounds.y &&
    c.y <= bounds.bottom;
  function shortfall(p, cost) {
    const i = materials.findIndex((k, i) => p.bag[k] < cost[i]);
    return i === -1 ? '' : labels[i] + '还差 ' + (cost[i] - p.bag[materials[i]]);
  }
  const pay = (p, cost) =>
    materials.forEach((key, i) => {
      p.bag[key] -= cost[i];
    });
  function buildCheck(s, p, kind, point) {
    if (typeof kind !== 'string' || kind === 'hall' || !Object.hasOwn(plans, kind) || !validPoint(point))
      return '无效建筑位置';
    const spec = plans[kind],
      spot = snap(point, spec.span);
    if (!validPoint(spot) || distance(spot, p) > 565) return '离英雄太远，请靠近后建造';
    if (s.buildings.filter((b) => b.owner === p.id && b.kind === kind).length >= spec.limit)
      return spec.name + '已达上限';
    const lack = shortfall(p, spec.cost);
    if (lack) return lack;
    if (
      s.buildings.some(
        (b) => Math.max(Math.abs(spot.x - b.x), Math.abs(spot.y - b.y)) < ((spot.span + b.span) * CELL) / 2
      )
    )
      return '这里已有建筑';
    for (let i = spot.i; i < spot.i + spot.span; i++)
      for (let j = spot.j; j < spot.j + spot.span; j++) {
        const ground = block(s.seed, i, j);
        if (ground.biome === 4 && kind !== 'road') return '浅滩上只能搭栈道';
        if (ground.node && !(s.cut[blockKey(i, j)] > s.t)) return '先采集这里的树木或矿石';
      }
    return '';
  }
  function makeBuilding(id, kind, owner, point) {
    const { span, hp } = plans[kind];
    const { x, y } = snap(point, span);
    return { id, kind, owner, x, y, hp, max: hp, lv: 1, span };
  }
  const upgradeCost = (b) => plans[b.kind].tier?.map((n) => n * b.lv);
  const repairCost = (b) => [
    Math.min(30, Math.ceil((b.max - b.hp) / 20)),
    Math.min(12, Math.ceil((b.max - b.hp) / 45)),
    0,
  ];
  const refund = (b) => plans[b.kind].cost.map((n) => Math.floor(n * 0.6));
  const blockValue = (node) => (node === 'ore' ? [25, 0, 20] : node === 'stone' ? [0, 0, 18] : [0, 24, 0]);
  const yields = (lv) => [0, 6 * lv, 4 * lv];
  const credit = (p, cost) =>
    materials.forEach((key, i) => {
      p.bag[key] += cost[i];
    });
  Object.assign(Arena.prototype, {
    initTown() {
      const s = this.s;
      const hall = makeBuilding(this.next++, 'hall', 0, HOME);
      hall.max += 600 * (s.players.length - 1);
      hall.hp = hall.max;
      s.buildings = [hall];
      s.troops = [];
      s.cut = {};
      s.raidAt = s.t + 40;
      s.raids = 0;
      for (const p of s.players) {
        p.bag = { gold: 330, wood: 154, stone: 64 };
        Object.assign(p.stats, { income: 0, trained: 0, built: 0, gathered: 0, repairs: 0, army: 0 });
      }
    },
    reject(reason) {
      this.reason = reason;
      return false;
    },
    note(p, text, focus = 0) {
      this.fx('notice', p, { id: p.id, text, focus });
      return true;
    },
    townInput(p, c) {
      const s = this.s;
      if (c.op === 'build') return this.construct(p, c);
      if (c.op === 'harvest') return this.gather(p, c);
      if (c.op === 'recall') {
        if (p.recall > s.t) return this.reject('回城冷却中');
        const prev = { x: p.x, y: p.y };
        p.x = HOME.x + (p.id - 1) * 50;
        p.y = HOME.y + CELL * 2;
        p.recall = s.t + 14;
        p.inv = Math.max(p.inv, s.t + 1);
        this.fx('bloom', prev, { r: 112, color: '#72f4cf' });
        this.fx('level', p, { id: p.id });
        return this.note(p, '已回到风铃城');
      }
      if (['order', 'teach', 'auto', 'use'].includes(c.op)) return this.commandTroop(p, c);
      const b = s.buildings.find((b) => b.id === c.id && b.hp > 0);
      if (!b) return this.reject('没有找到这座建筑');
      if (c.op === 'repair') {
        if (b.hp >= b.max) return this.reject('耐久已满');
        if (distance(p, b) > 570) return this.reject('请靠近建筑再修理');
        if (p.fixAt > s.t) return this.reject('稍等片刻再修理');
        const cost = repairCost(b),
          lack = shortfall(p, cost);
        if (lack) return this.reject(lack);
        pay(p, cost);
        p.fixAt = s.t + 2;
        const n = Math.min(600, b.max - b.hp);
        b.hp += n;
        p.stats.repairs += n;
        this.fx('heal', b, { amount: n });
        return this.note(p, plans[b.kind].name + ' 耐久 +' + n);
      }
      if (b.owner !== p.id && b.kind !== 'hall') return this.reject('只能管理自己的建筑');
      if (c.op === 'craft' && b.kind === 'mill') return this.craft(p, b, c.item);
      if (c.op === 'upgrade') {
        const cost = upgradeCost(b);
        if (!cost || b.lv >= 3 || b.lv !== c.level) return this.reject('建筑等级已改变');
        const lack = shortfall(p, cost);
        if (lack) return this.reject(lack);
        if (branches[b.kind] && b.lv === 1) {
          const civ = c.civ === undefined ? Bell.roster[p.hero].faction : c.civ;
          if (!Number.isInteger(civ) || !Bell.factions[civ]) return this.reject('请选择文明');
          b.civ = civ;
        } else if (c.civ !== undefined && c.civ !== b.civ) return this.reject('已升级的建筑不能更换文明');
        pay(p, cost);
        b.lv++;
        const extra = Math.round(plans[b.kind].hp * 0.65);
        b.hp += extra;
        b.max += extra;
        this.fx('level', b);
        if (b.kind === 'hall') this.say(p.name + ' 将风铃城升到 ' + b.lv + ' 级', b, 'hall');
        if (b.kind === 'hotel') b.rooms.push(this.book(b));
        return this.note(p, plans[b.kind].name + ' 升到 ' + b.lv + ' 级');
      }
      if (c.op === 'recycle') {
        if (!b.owner) return this.reject('不能拆除城心');
        if (b.queue?.length) return this.reject('请先完成或取消训练');
        if (b.kind === 'barracks' && s.troops.some((u) => u.owner === p.id))
          return this.reject('兵营驻有士兵，不能拆除');
        credit(p, refund(b));
        s.buildings = s.buildings.filter((a) => a !== b);
        this.fx('pop', b);
        return this.note(p, '拆除成功，返还部分建材和金币');
      }
      if (c.op === 'price' && b.kind === 'hotel' && Number.isInteger(c.rate) && rates[c.rate]) {
        b.rate = c.rate;
        return this.note(p, '下次入住采用' + rates[c.rate].name + '房价');
      }
      if (b.kind === 'barracks' && ['train', 'cancel'].includes(c.op)) return this.recruit(p, b, c);
      return this.reject('无效的建筑操作');
    },
    craft(p, b, item) {
      const s = this.s;
      if (typeof item !== 'string' || !Object.hasOwn(recipes, item)) return this.reject('无效配方');
      const cost = recipes[item],
        lack = shortfall(p, cost);
      if (lack) return this.reject(lack);
      if (item === 'tonic') {
        if (p.tonics?.length >= 2) return this.reject('背包里已有两瓶药剂');
        pay(p, cost);
        (p.tonics ??= []).push(tonicStrength(b));
        return this.note(p, '制成药剂，生命低于 35% 时自动使用');
      }
      if (b.patchAt > s.t) return this.reject('抢修冷却中');
      const targets = s.buildings.filter((x) => x.hp > 0 && x.hp < x.max && distance(x, b) <= 420);
      if (!targets.length) return this.reject('附近没有受损建筑');
      pay(p, cost);
      b.patchAt = s.t + 30;
      for (const other of targets) {
        const n = Math.min(other.max - other.hp, patchStrength(b));
        other.hp += n;
        p.stats.repairs += n;
        this.fx('heal', other, { amount: n });
      }
      this.fx('bloom', b, { r: 420, color: '#72f4cf' });
      return this.note(p, '工坊抢修了 ' + targets.length + ' 座建筑');
    },
    drink(p) {
      const s = this.s;
      if (p.tonics?.length && p.hp && p.hp < p.max * 0.35 && !(p.tonicAt > s.t)) {
        const restored = this.heal(p, p, (p.max * p.tonics.shift()) / 100);
        p.tonicAt = s.t + 18;
        this.note(p, '使用药剂 · 生命 +' + restored);
      }
    },
    construct(p, c) {
      const s = this.s,
        reason = buildCheck(s, p, c.kind, c);
      if (reason) return this.reject(reason);
      const b = makeBuilding(this.next++, c.kind, p.id, c);
      pay(p, plans[c.kind].cost);
      p.stats.built++;
      s.buildings.push(b);
      let msg = plans[c.kind].name + ' 已建成';
      if (b.kind === 'hotel') {
        b.rate = 1;
        b.served = 0;
        b.earned = 0;
        b.rooms = [this.book(b)];
        msg = '酒店开张，首位旅客正在入住';
      } else if (b.kind === 'barracks') {
        b.queue = [];
        if (!p.mustered) {
          p.mustered = true;
          this.queueTroop(b, 'knight', true);
          msg = '兵营就绪，首名剑士免费训练中';
        }
      } else if (b.kind === 'mill') b.next = s.t + 12;
      this.fx('level', b);
      return this.note(p, msg, ['road', 'wall'].includes(b.kind) ? 0 : b.id);
    },
    gather(p, c) {
      const s = this.s;
      if (!validPoint(c) || distance(c, p) > 310) return this.reject('请靠近树木或矿石再采集');
      const { i, j } = grid(c),
        t = resource(s, i, j);
      if (!t || distance(t, p) > 275) return this.reject(t ? '离资源太远，请靠近' : '这里没有可采集的资源');
      if (p.gatherAt > s.t) return this.reject('正在采集');
      p.gatherAt = s.t + 0.36;
      s.cut[blockKey(i, j)] = s.t + 80;
      const amount = blockValue(t.node);
      credit(p, amount);
      p.stats.gathered++;
      this.fx('pop', t);
      this.fx('loot', t, { amount: amount[1] || amount[2], art: amount[1] ? 'logs' : 'stone' });
      return this.note(
        p,
        amount
          .map((n, i) => (n ? labels[i] + ' +' + n : ''))
          .filter(Boolean)
          .join('　')
      );
    },
    book(b) {
      const r = rates[b.rate];
      return { start: this.s.t, end: this.s.t + r.stay, rate: b.rate, pay: roomPay(b, b.rate) };
    },
    business(b, p) {
      const s = this.s;
      if (b.kind === 'hotel') {
        for (let i = 0; i < b.rooms.length; i++) {
          const guest = b.rooms[i];
          if (guest.end > s.t) continue;
          const n = guest.pay ?? rates[guest.rate].pay;
          b.served++;
          b.earned += n;
          for (const u of s.players) {
            const share = u === p ? n : Math.floor(n * 0.3);
            u.bag.gold += share;
            u.stats.income += share;
          }
          b.rooms[i] = this.book(b);
          this.fx('loot', b, { amount: n, art: 'coin' });
        }
        if (s.tick % 90 === 0) {
          const value = roomHeal(b, b.rate);
          for (const u of this.standing())
            if (distance(b, u) < 222) {
              this.heal(p, u, value);
              if (b.civ === 1) u.energy = Math.min(100, u.energy + 4);
            }
          for (const u of s.troops) if (u.hp && distance(b, u) < 222) u.hp = Math.min(u.max, u.hp + value);
        }
      }
      if (b.kind === 'mill' && b.next <= s.t) {
        b.next = s.t + 12;
        credit(p, yields(b.lv));
        this.fx('loot', b, { amount: 6 * b.lv, art: 'logs' });
      }
    },
    settlement() {
      const s = this.s;
      if (s.tick % 30 === 0) {
        for (const key of Object.keys(s.cut)) if (s.cut[key] <= s.t) delete s.cut[key];
        if (s.tick % 450 === 0)
          for (const p of s.players) {
            p.bag.gold += 5;
            p.bag.wood += 3;
            p.bag.stone += 2;
          }
      }
      for (const b of s.buildings) {
        if (!b.hp) continue;
        const p = this.player(b.owner) || s.players[0];
        if (b.kind === 'barracks' && b.queue.length) {
          const q = b.queue[0];
          q.left -= STEP * (1 + (b.lv - 1) * 0.4);
          if (q.left <= 0) this.deploy(p, b, b.queue.shift());
        }
        if (b.kind === 'tower' || b.kind === 'hall') this.sentry(b, p);
        if (s.tick % 6 === 0) this.business(b, p);
      }
      this.soldiers();
    },
    sentry(b, p) {
      if (b.atk > this.s.t) return;
      const hall = b.kind === 'hall';
      const range = defenseRange(b);
      const list = this.s.mobs;
      const m = closest(b, list, range, (m) => m.raid) || closest(b, list, range);
      b.atk = this.s.t + (m ? (hall ? 1.15 : 0.95) : 0.22);
      if (!m) return;
      const n = (hall ? 18 + 8 * b.lv : 24 + 13 * b.lv) * (b.civ === 0 ? 1.3 : 1);
      const before = p.stats.damage;
      this.shoot(p, b, m, n, Bell.factions[b.civ]?.color || '#ffcf72', {
        style: 'bolt',
        slow: b.civ === 1 ? 1.6 : 0,
      });
      p.stats.army += p.stats.damage - before;
    },
  });
  Object.assign(Bell, {
    plans,
    rates,
    branches,
    recipes,
    tonicStrength,
    patchStrength,
    roomPay,
    roomHeal,
    defenseRange,
    materials,
    labels,
    townOps,
    shortfall,
    pay,
    credit,
    validPoint,
    buildCheck,
    upgradeCost,
    repairCost,
    refund,
    blockValue,
    yields,
  });
})();
