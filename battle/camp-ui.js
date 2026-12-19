'use strict';
(() => {
  const {
    $,
    btn,
    fill,
    bar,
    icon,
    esc,
    glyph,
    plans,
    rates,
    materials,
    labels,
    shortfall,
    repairCost,
    upgradeCost,
    refund,
    yields,
    buildCheck,
    grid,
    block,
    resource,
    nearestNode,
    occupies,
    distance,
    snap,
    nightAt,
    BIOMES,
    raidInfo,
    buildingArt,
    troopKinds,
    armyLimit,
    unitXP,
    ranks,
  } = Bell;
  const goods = ['coin', 'logs', 'stone'];
  const kinds = Object.keys(plans).filter((k) => k !== 'hall');
  const cmd = (action, html, cls = '', title = '') => btn('camp/' + action, html, cls, title);
  const seconds = (end, t) => Math.max(0, Math.ceil((end || 0) - t));
  const costs = (p, cost) =>
    cost
      .map((v, i) =>
        v
          ? '<span class="price ' +
            (p && p.bag[materials[i]] < v ? 'low' : '') +
            '">' +
            icon(goods[i], 19) +
            v +
            '</span>'
          : ''
      )
      .join('');
  const fullName = (k, cost) =>
    plans[k].name +
    ' · ' +
    cost
      .map((v, i) => (v ? v + labels[i] : ''))
      .filter(Boolean)
      .join(' ') +
    ' · ' +
    plans[k].info;
  const meters = (value, max) => bar(value / max, 'hp') + '<small>' + value + ' / ' + max + '</small>';
  const head = (art, title, meter = '') =>
    '<div class="camp-head">' +
    icon(art, 38) +
    '<div><b>' +
    title +
    '</b>' +
    meter +
    '</div>' +
    cmd('close', glyph('close'), 'dock-x', '收起') +
    '</div>';
  const continuous = (k) => k === 'wall' || k === 'road';
  class CampUI {
    constructor(a) {
      this.a = a;
      this.reset();
    }
    reset() {
      this.civ = undefined;
      this.walk = null;
      this.lift = 0;
      this.id = 0;
      this.plan = '';
      this.view = '';
      this.target = '';
      this.painting = null;
      this.confirm = 0;
      this.all = false;
    }
    active() {
      return !!(this.id || this.plan || this.view || this.target || this.walk);
    }
    close() {
      if (!this.active()) return false;
      this.reset();
      this.update();
      return true;
    }
    select(id) {
      this.reset();
      this.id = id;
      this.update();
    }
    mine() {
      return this.a.s.troops.filter((u) => u.owner === this.a.me);
    }
    gather(t) {
      if (!t) {
        this.a.toast('走近树木或矿石，点它采集');
        return;
      }
      if (distance(this.a.self(), t) > 275) {
        this.reset();
        this.walk = t;
        this.a.sendMove();
        return;
      }
      this.a.command({ op: 'harvest', x: t.x, y: t.y });
    }
    // Walking to a distant resource sends ordinary movement input, identical
    // to steering the stick. A competing harvest or manual movement cancels it.
    walkToNode(p) {
      const t = this.walk,
        a = this.a;
      if (!t) return;
      const valid = p.hp && resource(a.s, t.i, t.j);
      if (valid && distance(t, p) > 200) return;
      this.walk = null;
      a.sendMove();
      if (valid) this.gather(t);
    }
    order(mode, point = {}) {
      const ok = this.a.command({ op: 'order', id: this.id, all: this.all, mode, ...point });
      if (ok) this.target = '';
    }
    act(action, key) {
      const a = this.a,
        s = a.s,
        p = a.self();
      if (!s || a.layer) return;
      const b = s.buildings.find((x) => x.id === this.id);
      const u = s.troops.find((x) => x.id === this.id);
      const id = this.id;
      const send = (op, fields = {}) => a.command({ op, id, ...fields });
      if (action === 'close') return this.close();
      if (!p?.hp) return a.toast('起身后可以继续建设');
      switch (action) {
        case 'select':
          return this.select(Number(key));
        case 'plans':
        case 'roster': {
          const opening = this.view !== action;
          this.reset();
          if (opening) this.view = action;
          break;
        }
        case 'plan': {
          if (this.plan === key) return this.close();
          const lack = shortfall(p, plans[key].cost);
          if (lack) return a.toast(lack + ' · 采集资源或经营酒店');
          this.reset();
          this.plan = key;
          break;
        }
        case 'gather':
          this.gather(nearestNode(s, p, 520));
          break;
        case 'recall':
          if (send('recall')) this.reset();
          break;
        case 'craft':
          send('craft', { item: key });
          break;
        case 'price':
          send('price', { rate: Number(key) });
          break;
        case 'train':
          send('train', { kind: key });
          break;
        case 'cancel':
          send('cancel', { ticket: Number(key) });
          break;
        case 'repair':
          send('repair');
          break;
        case 'civ':
          this.civ = Number(key);
          break;
        case 'upgrade':
          if (b) send('upgrade', { level: b.lv, civ: b.lv === 1 ? this.civ : undefined });
          break;
        case 'recycle':
          if (!b) break;
          if (this.confirm <= s.t) {
            this.confirm = s.t + 4;
            break;
          }
          if (send('recycle')) this.reset();
          break;
        case 'teach':
          if (u) send('teach', { slot: Number(key), level: u.skills[Number(key)] });
          break;
        case 'auto':
          if (u) send('auto', { on: !u.auto });
          break;
        case 'use':
          send('use', { slot: Number(key) });
          break;
        case 'order':
        case 'group':
          this.all = action === 'group';
          if (key === 'post' || key === 'focus') this.target = key;
          else this.order(key);
          break;
      }
      this.update();
    }
    place(q, quiet = false) {
      const a = this.a,
        kind = this.plan,
        spot = snap(q, plans[kind].span);
      const why = buildCheck(a.s, a.self(), kind, spot);
      if (why) {
        if (!quiet) a.toast(why);
        return false;
      }
      return a.command({ op: 'build', kind, x: spot.x, y: spot.y });
    }
    extend(e) {
      const brush = this.painting;
      if (!brush || !continuous(this.plan)) return;
      const end = snap(this.a.board.world(e.clientX, e.clientY));
      const n = Math.max(Math.abs(end.i - brush.i), Math.abs(end.j - brush.j));
      if (!n) return;
      // Fill skipped squares during a quick drag. The server rechecks every block.
      for (let step = 1; step <= Math.min(10, n); step++) {
        this.place(
          Bell.blockCenter(
            Math.round(brush.i + ((end.i - brush.i) * step) / n),
            Math.round(brush.j + ((end.j - brush.j) * step) / n)
          ),
          true
        );
      }
      Object.assign(brush, end);
    }
    at(e) {
      const a = this.a,
        s = a.s,
        p = a.self(),
        board = a.board;
      const q = board.world(e.clientX, e.clientY);
      if (!p.hp) return false;
      const enemy = () => s.mobs.find((m) => distance(q, m) <= m.r + 18);
      if (e.button === 2) {
        if (this.plan || this.target) return this.close();
        if (!s.troops.some((u) => u.id === this.id)) return false;
        const m = enemy();
        this.all = false;
        if (m) this.order('focus', { target: m.id });
        else this.order('post', q);
        return true;
      }
      if (this.plan) {
        if (continuous(this.plan)) {
          this.painting = { id: e.pointerId, ...snap(q) };
          board.el.setPointerCapture(e.pointerId);
        }
        this.place(q);
        return true;
      }
      if (this.target) {
        const m = enemy();
        if (this.target === 'post') this.order('post', q);
        else if (m) this.order('focus', { target: m.id });
        else a.toast('点要集火的魔物');
        return true;
      }
      const unit = this.mine().find((u) => u.hp && distance(q, board.positions.get(u.id) || u) < 35);
      if (unit) {
        this.select(unit.id);
        return true;
      }
      if (enemy()) return false;
      const b = s.buildings.find((b) => occupies(b, q));
      if (b) {
        this.select(b.id);
        return true;
      }
      const { i, j } = grid(q),
        t = resource(s, i, j);
      if (t) {
        this.gather(t);
        return true;
      }
      if (this.active()) return this.close();
      return false;
    }
    palette(p) {
      return (
        head('hammer', '建造 · 选好后点空地') +
        '<div class="catalog">' +
        kinds
          .map((k) => {
            const { art, name, cost } = plans[k];
            return cmd(
              'plan/' + k,
              icon(art, 36) + '<div>' + name + '<small>' + costs(p, cost) + '</small></div>',
              'design',
              fullName(k, cost)
            );
          })
          .join('') +
        '</div><p>城墙挡怪 · 工坊产料 · 栈道加速过河</p>'
      );
    }
    orders(group, mode) {
      return (
        '<div class="camp-row orders">' +
        Object.entries(ranks)
          .map(([k, label]) => cmd((group ? 'group/' : 'order/') + k, label, k === mode ? 'chosen' : ''))
          .join('') +
        '</div>'
      );
    }
    roster(s, p, mine) {
      const own = s.buildings.filter((b) => b.owner === p.id && !continuous(b.kind));
      return (
        head('helm', '部队 ' + mine.length + ' 人 · 全军命令') +
        (mine.length
          ? this.orders(true) + '<div class="units">' + this.unitButtons(mine, true) + '</div>'
          : '<p>首座兵营免费训练剑士，4 秒后出营。</p>') +
        '<div class="camp-row jobs">' +
        own.map((b) => cmd('select/' + b.id, icon(buildingArt(s, b), 23) + plans[b.kind].name)).join('') +
        (!own.some((b) => b.kind === 'barracks') ? cmd('plan/barracks', '建造兵营', 'chosen') : '') +
        '</div>'
      );
    }
    unitButtons(mine, big = false) {
      return mine
        .map((u) =>
          cmd(
            'select/' + u.id,
            icon(u.kind, big ? 33 : 31) +
              (big ? '<small>' + troopKinds[u.kind].name + u.lv + '级</small>' : '') +
              (u.points ? '<em>+</em>' : ''),
            'unit ' + (!u.hp ? 'resting ' : '') + (this.id === u.id ? 'chosen' : ''),
            troopKinds[u.kind].name + ' ' + u.lv + '级 · ' + (u.points ? '可学技能' : ranks[u.mode])
          )
        )
        .join('');
    }
    hotel(b, s, admin) {
      const heal = Bell.roomHeal(b, b.rate);
      return (
        '<p>入住 ' +
        b.rooms.length +
        ' 间　' +
        seconds(Math.min(...b.rooms.map((x) => x.end)), s.t) +
        ' 秒后退房　已赚 ' +
        b.earned +
        ' 金</p>' +
        (admin
          ? '<div class="camp-row prices">' +
            rates
              .map((v, i) =>
                cmd(
                  'price/' + i,
                  v.name + '<small>' + v.stay + '秒 / ' + Bell.roomPay(b, i) + '金</small>',
                  i === b.rate ? 'chosen' : '',
                  v.name + ' · 每 3 秒治疗 ' + Bell.roomHeal(b, i) + ' 点'
                )
              )
              .join('') +
            '</div>'
          : '') +
        '<p>周围回血 +' +
        heal +
        ' / 3秒 · ' +
        (admin ? '下次入住用新房价' : '你享有 30% 分红') +
        '</p>'
      );
    }
    barracks(b, p, mine) {
      const n = mine.length + b.queue.length;
      const learner = mine.find((u) => u.points > 0);
      const learn = learner
        ? cmd(
            'select/' + learner.id,
            icon(learner.kind, 22) + troopKinds[learner.kind].name + '学技能',
            'chosen'
          )
        : '';
      return (
        '<div class="camp-row prices">' +
        Object.entries(troopKinds)
          .map(([k, d]) =>
            cmd(
              'train/' + k,
              icon(k, 28) + d.name + '<small>' + costs(p, d.cost) + '</small>',
              'train',
              '训练' + d.name + ' · ' + d.role + ' · ' + Math.ceil(d.time / (1 + 0.4 * (b.lv - 1))) + ' 秒'
            )
          )
          .join('') +
        '</div><div class="camp-row queue">' +
        n +
        '/' +
        armyLimit(b) +
        ' 兵位　' +
        learn +
        (b.queue
          .map((q, i) => {
            const txt =
              troopKinds[q.kind].name + (i === 0 ? Math.ceil(q.left / (1 + 0.4 * (b.lv - 1))) + '秒' : '');
            return q.free
              ? '<span>赠 ' + txt + '</span>'
              : cmd('cancel/' + q.id, txt + ' ×', '', '取消训练并退款');
          })
          .join('') || (learner ? '' : n >= armyLimit(b) ? '兵位已满' : '点击兵种训练')) +
        '</div>'
      );
    }
    workshop(b, s, p, admin) {
      let html = '<p>' + seconds(b.next, s.t) + ' 秒后产出 ' + costs(null, yields(b.lv)) + ' · 每 12 秒</p>';
      if (!admin) return html;
      const cd = seconds(b.patchAt, s.t);
      html +=
        '<div class="camp-row prices">' +
        cmd(
          'craft/tonic',
          '制作药剂 ' + (p.tonics?.length || 0) + '/2<small>' + costs(p, Bell.recipes.tonic) + '</small>'
        ) +
        cmd(
          'craft/patch',
          '周围抢修' + (cd ? ' ' + cd + '秒' : '') + '<small>' + costs(p, Bell.recipes.patch) + '</small>'
        ) +
        '</div><p>残血自动回复 ' +
        Bell.tonicStrength(b) +
        '% · 抢修每座 +' +
        Bell.patchStrength(b) +
        '</p>';
      return html;
    }
    branch(p, b, admin) {
      const effects = Bell.branches[b.kind];
      if (!effects || (!admin && b.lv === 1)) return '';
      const civ = b.civ ?? this.civ ?? Bell.roster[p.hero].faction;
      const choices = Bell.factions
        .map((f, i) =>
          cmd('civ/' + i, icon(f.icon, 18) + f.name, i === civ ? 'chosen' : '', '升至 2 级 · ' + effects[i])
        )
        .join('');
      const caption = icon(Bell.factions[civ].icon, 21) + Bell.factions[civ].name;
      return (
        '<div class="branch">' +
        (b.lv === 1 ? choices : caption) +
        '<small>' +
        effects[civ] +
        '</small></div>'
      );
    }
    building(s, p, b, mine) {
      const k = b.kind,
        plan = plans[k],
        admin = !b.owner || b.owner === p.id,
        owner = s.players.find((q) => q.id === b.owner);
      let html = head(
        buildingArt(s, b),
        plan.name + ' ' + b.lv + '级' + (!admin ? ' · ' + esc(owner.name) : ''),
        meters(b.hp, b.max)
      );
      if (k === 'hotel') html += this.hotel(b, s, admin);
      else if (k === 'barracks' && admin) html += this.barracks(b, p, mine);
      else if (k === 'mill') html += this.workshop(b, s, p, admin);
      else html += '<p>' + plan.info + '</p>';
      html += this.branch(p, b, admin);
      const actions = [];
      if (admin && b.lv < 3 && plan.tier)
        actions.push(cmd('upgrade', '升至 ' + (b.lv + 1) + '级 ' + costs(p, upgradeCost(b)), 'raise'));
      if (b.hp < b.max) actions.push(cmd('repair', '修理 ' + costs(p, repairCost(b)), 'fix'));
      if (admin && b.owner && !(k === 'barracks' && (mine.length || b.queue.length)))
        actions.push(
          cmd(
            'recycle',
            this.confirm > s.t ? '确认拆除' : '拆除',
            'salvage',
            '拆除返还 ' + refund(b).join(' / ')
          )
        );
      if (actions.length) html += '<div class="camp-row actions">' + actions.join('') + '</div>';
      return html;
    }
    soldier(s, u) {
      const def = troopKinds[u.kind];
      return (
        head(
          u.kind,
          def.name +
            ' ' +
            u.lv +
            '级 · ' +
            (u.lv < 5 ? '经验 ' + u.xp + '/' + unitXP(u) : '满级') +
            ' · ' +
            u.points +
            ' 技能点',
          meters(u.hp, u.max)
        ) +
        this.orders(false, u.mode) +
        def.skills
          .map((v, i) => {
            const lv = u.skills[i],
              left = seconds(u.cd[i], s.t);
            return (
              '<div class="move-row">' +
              icon(v.art, 30) +
              '<div><b>' +
              v.name +
              (lv ? ' ' + lv + '级' : '') +
              '</b><small>' +
              v.info +
              '</small></div>' +
              (u.points && lv < 3
                ? cmd('teach/' + i, lv ? '强化' : '学习', 'raise', lv ? '强化' + v.name : '学习' + v.name)
                : '') +
              (lv ? cmd('use/' + i, left ? left + '秒' : '施放', '', '施放' + v.name) : '') +
              '</div>'
            );
          })
          .join('') +
        '<div class="camp-row orders">' +
        cmd('auto', '自动施法 ' + (u.auto ? '开' : '关'), u.auto ? 'chosen' : '') +
        '<small>' +
        (u.hp ? '伤害 ' + u.damage + ' · 施法 ' + u.casts + ' 次' : seconds(u.back, s.t) + ' 秒后归队') +
        '</small></div>'
      );
    }
    hint() {
      const { s, me, touch } = this.a,
        p = this.a.self();
      if (this.walk) return '前往采集 · 移动即可取消';
      if (this.active() || p.offer || !p.hp || s.t > 65) return '';
      if (!s.buildings.some((b) => b.kind === 'hotel') && s.t < 26)
        return '先点酒店，再点空地开张 · 英雄自动普攻';
      if (!s.buildings.some((b) => b.kind === 'barracks') && s.t < 36) return '建一座兵营，4 秒后剑士出营';
      if (s.troops.some((u) => u.owner === me && u.points)) return '点带 + 的士兵学习技能';
      if (s.t < 12)
        return touch
          ? '左手移动 · 点技能自动瞄准 · 拖动指定方向'
          : 'WASD 移动 · Q / E 技能 · R 大招 · 空格闪避';
      if (s.t < 22 && !p.stats.gathered) return '点树木和石料采集 · 建工坊自动产料';
      if (s.t > 29 && s.t < 40) return '魔物即将攻城 · 建箭塔和城墙防守';
      if (s.t > 50 && s.buildings[0].lv === 1) return '点城心升级 · 增加耐久和火力';
      return '';
    }
    update() {
      const a = this.a,
        s = a.s,
        p = a.self();
      if (!s || !p) return;
      if (!a.layer) this.walkToNode(p);
      const { i, j } = grid(p),
        hall = s.buildings[0],
        mine = this.mine(),
        t = s.t;
      const zone = BIOMES[block(s.seed, i, j).biome],
        recall = seconds(p.recall, t);
      const b = s.buildings.find((v) => v.id === this.id),
        u = mine.find((v) => v.id === this.id);
      if ((this.id && !b && !u) || !p.hp) this.reset();
      fill(
        '#supplies',
        materials
          .map((k, i) => '<span title="' + labels[i] + '">' + icon(goods[i], 24) + p.bag[k] + '</span>')
          .join('') +
          (p.tonics?.length
            ? '<span title="低血量自动使用">' + icon('potion', 19) + p.tonics.length + '</span>'
            : '') +
          '<small>' +
          zone +
          ' · ' +
          (nightAt(t) > 0.5 ? '夜' : '昼') +
          '</small>'
      );
      fill(
        '#stronghold',
        cmd(
          'recall',
          icon('hall', 32) +
            '<div><b><span>城心 ' +
            Math.ceil((hall.hp / hall.max) * 100) +
            '%</span><span>' +
            (recall ? recall + '秒' : '回城') +
            '</span></b>' +
            bar(hall.hp / hall.max, hall.hp < hall.max * 0.35 ? 'blood' : 'hp') +
            '</div>',
          '',
          '回城 · H'
        ) +
          cmd(
            'select/' + hall.id,
            (s.final ? '迎击魔龙' : raidInfo(s).name + '侧来袭 · ' + seconds(s.raidAt, t) + '秒') +
              ' ' +
              glyph('right'),
            'next-raid',
            '查看城心 · 升级与修理'
          )
      );
      fill(
        '#camp-tools',
        [
          ['plan/hotel', 'hotel', '酒店', fullName('hotel', plans.hotel.cost)],
          ['plan/barracks', 'barracks', '兵营', fullName('barracks', plans.barracks.cost)],
          ['plans', 'hammer', '建造', '全部建筑 · B'],
          ['gather', 'logs', '采集', '采集附近的树木或矿石 · F'],
          ['roster', 'helm', '部队', '士兵与建筑 · V'],
        ]
          .map(([act, art, name, title]) =>
            cmd(
              act,
              icon(art, 38) + '<b>' + name + '</b>',
              this.view === act || act === 'plan/' + this.plan ? 'chosen' : '',
              title
            )
          )
          .join('')
      );
      fill('#troop-list', this.unitButtons(mine));
      const pick = this.plan && plans[this.plan];
      const instruction = this.target
        ? this.target === 'post'
          ? '点地图指定驻守地点'
          : '点魔物指定集火目标'
        : pick
          ? '<b>' +
            pick.name +
            '</b>' +
            costs(p, pick.cost) +
            ' <span>' +
            (continuous(this.plan) ? '按住拖动连建' : '点空地建造') +
            '</span>'
          : '';
      fill(
        '#placement',
        instruction ? instruction + cmd('close', continuous(this.plan) ? '完成' : '取消') : ''
      );
      let html = '';
      if (!instruction && p.hp) {
        if (this.view === 'plans') html = this.palette(p);
        if (this.view === 'roster') html = this.roster(s, p, mine);
        if (b) html = this.building(s, p, b, mine);
        if (u) html = this.soldier(s, u);
      }
      const hud = $('#hud');
      hud.classList.toggle('inspecting', !!html);
      hud.classList.toggle('planning', !!instruction);
      hud.classList.toggle('has-soldiers', !!mine.length);
      if (!$('#camp-dock button:active')) fill('#camp-dock', html);
      this.lift =
        html && innerWidth < innerHeight && innerWidth <= 760
          ? Math.max(0, innerHeight / 2 + 48 - $('#camp-dock').getBoundingClientRect().top)
          : 0;
    }
  }
  Bell.CampUI = CampUI;
})();
