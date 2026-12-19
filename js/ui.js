'use strict';
(() => {
  const {
    icon,
    displayName,
    picture,
    BUILD,
    TROOPS,
    SKILLS,
    CIV,
    buildOrder,
    quests,
    researchCosts,
    rates,
    armorRange,
    trainingSpeed,
    costUpgrade,
    repairCost,
    capacity,
    production,
    fee,
    xpNeeded,
    maxLevel,
    clamp,
  } = Valley;
  const $ = (selector) => document.querySelector(selector);
  const escaped = (value) =>
    String(value)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  const compact = (v) => (typeof v === 'number' && v >= 10000 ? Math.floor(v / 1000) / 10 + '万' : v);

  const shape = {
    pause: 'M4 3h6v18H4zM14 3h6v18h-6z',
    play: 'M5 2v20l16-10z',
    plus: 'M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z',
    minus: 'M3 10h18v4H3z',
    home: 'M1 11 12 1l11 10-2 2-2-2v11h-5v-7h-4v7H5V11l-2 2z',
    menu: 'M9 1h6l.7 3.2 2 .9 2.7-1.6 3 5-2.7 2v3l2.7 2-3 5-2.7-1.6-2 .9L15 23H9l-.7-3.2-2-.9-2.7 1.6-3-5 2.7-2v-3l-2.7-2 3-5 2.7 1.6 2-.9z M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10',
    close: 'M4 1 12 9 20 1 23 4 15 12 23 20 20 23 12 15 4 23 1 20 9 12 1 4z',
    up: 'M1 15 12 4 23 15 20 18 12 10 4 18z',
    down: 'M1 9 12 20 23 9 20 6 12 14 4 6z',
    check: 'M1 12 5 8 10 13 20 3 24 7 10 21z',
  };
  const glyph = (id) =>
    '<svg class="glyph" aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd"><path d="' +
    shape[id] +
    '"/></svg>';
  const action = (id, body, cls = '', tip = '', attrs = '') =>
    '<button class="' +
    cls +
    '" data-act="' +
    id +
    '" ' +
    (tip ? 'data-tip="' + tip + '" ' : '') +
    attrs +
    '>' +
    body +
    '</button>';
  const close = (id) => action(id, glyph('close'), 'close', '关闭  ·  Esc', 'aria-label="关闭"');
  const timeStr = (v) => String(Math.floor(v)).padStart(2, '0');
  const period = (t) => timeStr(t / 60) + ':' + timeStr(t % 60);
  // Patch text and attributes without replacing a button during a press.
  function patch(to, from) {
    if (!to.isEqualNode(from)) {
      if (to.nodeType === 3) {
        to.nodeValue = from.nodeValue;
        return;
      }
      for (const attr of [...to.attributes]) if (!from.hasAttribute(attr.name)) to.removeAttribute(attr.name);
      for (const attr of from.attributes)
        if (to.getAttribute(attr.name) !== attr.value) to.setAttribute(attr.name, attr.value);
      while (to.childNodes.length > from.childNodes.length) to.lastChild.remove();
      from.childNodes.forEach((b, i) => {
        const a = to.childNodes[i];
        if (!a) to.append(b.cloneNode(true));
        else if (a.nodeName !== b.nodeName) a.replaceWith(b.cloneNode(true));
        else patch(a, b);
      });
    }
  }
  function fill(selector, html) {
    const el = $(selector);
    if (el.lastMarkup === html) return;
    el.lastMarkup = html;
    const ref = el.cloneNode(false);
    ref.innerHTML = html;
    patch(el, ref);
  }
  const cost = (s, obj, size = 16) =>
    '<span class="price">' +
    [
      ['g', 'coin'],
      ['l', 'logs'],
      ['k', 'book'],
    ]
      .filter(([k]) => obj[k])
      .map(
        ([k, art]) =>
          '<span class="currency ' +
          (s[k] < obj[k] ? 'poor' : '') +
          '">' +
          icon(art, size) +
          obj[k] +
          '</span>'
      )
      .join('') +
    '</span>';
  const meter = (n, max, cls = '') =>
    '<div class="meter ' +
    cls +
    '"><i style="width:' +
    clamp((n / max) * 100, 0, 100).toFixed(1) +
    '%"></i></div>';
  const levels = ['', '一阶', '二阶', '三阶'];
  class Interface {
    constructor() {
      fill('#menu', glyph('menu'));
      fill(
        '#zoom',
        ['plus', 'home', 'minus']
          .map((k, i) =>
            action(
              i === 1 ? 'home' : k,
              glyph(k),
              'wood square',
              ['放大地图', '回到城镇中心', '缩小地图'][i],
              'aria-label="' + ['放大', '回城', '缩小'][i] + '"'
            )
          )
          .join('')
      );
    }
    refresh(app) {
      const { g, ui } = app,
        s = g.s;
      const minutes = Math.floor(s.time * 6) + 480;
      const me = s.people?.[s.uid],
        connected = ui.live.connected;
      fill('.town', icon('crest', 76) + '<span>' + escaped(me?.name || '风铃镇') + '</span>');
      $('#members').hidden = !s.online;
      $('#speed').hidden = $('#pause').hidden = !!s.online;
      if (s.online) {
        const live = Object.values(s.people).filter((p) => p.online).length;
        const unread = s.feed.some((e) => e.id > ui.live.read && e.uid !== s.uid);
        fill(
          '#members',
          '<i class="presence' +
            (connected ? '' : ' off') +
            '"></i>' +
            (connected ? live + ' 人在线' : '重连中') +
            (unread ? '<b class="badge">!</b>' : '')
        );
      }
      const res = (art, n, tip) =>
        '<div class="resource" data-tip="' +
        tip +
        '">' +
        icon(art, 34) +
        '<span>' +
        compact(n) +
        '</span></div>';
      fill(
        '.resources',
        res('coin', s.g, '金币 · 酒店房费、城镇税金与战利品') +
          res('logs', s.l, '木材 · 伐木场与城镇中心自动生产') +
          res('book', s.k, '学识 · 研究文明所需，接待旅客与击败敌军均可获得') +
          res('helm', g.pop + '/' + g.limit, '部队人数（含训练中） / 兵位上限，建造民居可增加兵位')
      );
      fill(
        '.clock',
        (minutes % 1440 < 360 || minutes % 1440 > 1080 ? '<span class="moon"></span>' : icon('sun', 32)) +
          '<span>第 ' +
          (1 + Math.floor(minutes / 1440)) +
          ' 天</span><time>' +
          (ui.paused ? '已暂停' : period(minutes % 1440)) +
          '</time>'
      );
      fill('#pause', glyph(ui.paused ? 'play' : 'pause'));
      $('#pause').classList.toggle('active', ui.paused);
      $('#pause').ariaLabel = ui.paused ? '继续' : '暂停';
      fill('#speed', ui.speed + '×');
      $('#speed').classList.toggle('active', ui.speed > 1);
      const area = Valley.regions[Valley.zone(app.view.cam.x, app.view.cam.y)];
      fill(
        '#world-tools',
        action(
          'atlas',
          icon('scroll', 26) + '世界地图 <kbd>M</kbd>',
          'wood atlas-button',
          area.name + ' · 点击查看世界与派兵'
        ) +
          (ui.ids.some((i) => g.own(g.get(i)) && !g.get(i).w)
            ? action('follow', ui.follow ? '停止跟随' : '跟随部队', 'wood follow-btn', '跟随选中部队 · F')
            : '')
      );
      const q = quests[s.quest];
      fill(
        '#tasks',
        '<div class="paper journal">' +
          action(
            'fold',
            icon('scroll', 29) + '城镇任务' + glyph(ui.fold ? 'down' : 'up'),
            'j-head',
            '收起或展开任务'
          ) +
          (ui.fold
            ? ''
            : q
              ? action(
                  'quest',
                  q.name + '<span class="reward">' + icon('coin', 17) + q.reward + '</span>',
                  'j-body',
                  '点击前往 · 完成后自动领取奖励'
                )
              : action('atlas', '探索地点　' + s.marks.length + '/' + Valley.sites.length, 'j-body')) +
          '</div>' +
          (s.raid !== null
            ? action(
                'camp',
                icon('swords', 21) + '敌军反击　' + period(Math.ceil(s.raid)),
                'wood raid',
                '查看敌营'
              )
            : '')
      );
      const ready = Object.keys(CIV).some((id) => !g.researchError(id));
      const focus = CIV[s.main];
      const ability =
        focus && g.find(focus.building)
          ? action(
              'ability',
              icon(focus.art, 30) + (s.abilityLeft > 0 ? Math.ceil(s.abilityLeft) + ' 秒' : focus.ability),
              'cta ability ' + s.main,
              focus.action + '  ·  R',
              s.abilityLeft > 0 ? 'disabled' : ''
            )
          : '';
      fill(
        '#actions',
        ability +
          action(
            'civ',
            icon('book', 37) + '文明发展' + (ready ? '<b class="badge">!</b>' : ''),
            'cta violet',
            '研究修仙、魔法和科技文明  ·  C'
          ) +
          action('all', icon('swords', 35) + '全选部队', 'cta', '选择所有士兵  ·  G')
      );
      const selected = ui.ids.map((id) => g.get(id)).filter(Boolean);
      let body;
      if (ui.casting) {
        const c = CIV[ui.casting];
        body =
          '<div class="wood placement cast">' +
          icon(c.art, 48) +
          '<div><strong>' +
          c.ability +
          '</strong><small>' +
          c.action +
          '</small></div>' +
          action('clear', '取消', 'soft') +
          '</div>';
      } else if (ui.build) {
        const b = BUILD[ui.build];
        body =
          '<div class="wood placement">' +
          icon(picture(s, { kind: ui.build }), 64) +
          '<div><strong>建造' +
          b.name +
          '　' +
          cost(s, b) +
          '</strong><small>点击草地放置，＋ 为推荐位置</small></div>' +
          action('clear', '取消', 'soft') +
          '</div>';
      } else if (ui.rally) {
        body =
          '<div class="wood placement">' +
          icon('flag', 44) +
          '点击地面设置集结点' +
          action('clear', '取消', 'soft') +
          '</div>';
      } else if (!selected.length) {
        const list = buildOrder.filter((k) => !BUILD[k].civ || s.civ[BUILD[k].civ]);
        body =
          '<div class="wood build-row n' +
          list.length +
          '">' +
          list
            .map((k, i) => {
              const d = BUILD[k];
              return action(
                'build/' + k,
                '<span class="hotkey">' +
                  (i + 1) +
                  '</span>' +
                  icon(picture(s, { kind: k }), 65, 'art') +
                  '<strong>' +
                  d.name +
                  '</strong>' +
                  cost(s, d),
                'tile build-tile' + (g.missing(d) ? ' short' : '') + (d.civ ? ' ' + d.civ : ''),
                d.name + ' · ' + d.desc + '  [' + (i + 1) + ']'
              );
            })
            .join('') +
          '</div>';
      } else {
        const obj = selected[0];
        body =
          '<div class="wood panel">' +
          (selected.length > 1
            ? this.group(g, selected)
            : obj.site
              ? this.site(g, obj)
              : obj.enemy
                ? this.enemy(g, obj)
                : !g.own(obj)
                  ? this.visitor(g, obj)
                  : obj.w
                    ? this.building(g, obj)
                    : this.soldier(g, obj)) +
          close('clear') +
          '</div>';
      }
      fill('#dock', body);
      if (innerWidth <= 760)
        document.documentElement.style.setProperty('--dock-height', $('#dock').offsetHeight + 'px');
      $('#modal').hidden = !ui.modal;
      if (ui.modal) fill('#modal', this.dialog(g, ui));
      else if ($('#modal').lastMarkup) fill('#modal', '');
      if (ui.modal === 'identity' && $('#my-code')) $('#my-code').value = app.live.token;
      if (ui.modal === 'atlas') Valley.drawMap($('#atlas-map'), s, app.view, ui.ids, true, ui.marker);
    }
    site(g, p) {
      const opened = g.s.marks.includes(p.id);
      return (
        '<div class="identity">' +
        icon(p.kind, 70, 'portrait') +
        '<div><strong>' +
        p.name +
        '</strong><small>' +
        (opened ? '已探索' : '派兵靠近可探索') +
        '</small></div></div>' +
        '<div class="info"><small>' +
        p.desc +
        '</small></div><div class="tools">' +
        action('march', '全军前往', 'soft') +
        (opened && p.kind === 'stable' ? action('transit/' + p.id, '驿站调遣', 'soft') : '') +
        action('atlas', '世界地图', 'link') +
        '</div>'
      );
    }
    visitor(g, o) {
      const player = g.s.people?.[o.owner];
      return (
        this.identity(g.s, o, '<small>领主 · ' + (player?.name || '远方旅人') + '</small>') +
        '<div class="info">' +
        (player?.main ? CIV[player.main].name : '尚未选择文明') +
        '<small>友方领地 · 可共同讨伐敌军</small></div><div class="tools">' +
        action('atlas', '世界地图', 'soft') +
        '</div>'
      );
    }
    atlas(g, ui) {
      const { s } = g,
        p = ui.marker;
      const group = ui.ids.filter((i) => g.own(g.get(i)) && !g.get(i).w);
      const stationed = p?.kind === 'stable' && s.marks.includes(p.id);
      const home = p?.kind === 'hall' && g.own(p);
      const picked = p?.id ? g.get(p.id) : p;
      const name = p?.id
        ? p.kind === 'hall'
          ? s.people?.[p.owner]?.name || '风铃镇'
          : displayName(s, p)
        : p
          ? Valley.regions[Valley.zone(p.x, p.y)].name
          : '点击地图选择目的地';
      const label = p?.site
        ? p.desc
        : p?.enemy
          ? '难度 ' + p.rank + ' 星 · 派兵攻克并获取战利品'
          : p
            ? '坐标 ' + Math.round(p.x) + '，' + Math.round(p.y)
            : '绿色标记为已探索地点。派兵靠近驿站可开通驿路。';
      return (
        '<div class="atlas-count">区域 ' +
        s.regions.length +
        '/9　探索 ' +
        s.marks.length +
        '/' +
        Valley.sites.length +
        '　攻克据点 ' +
        (s.stats.forts || 0) +
        '</div>' +
        '<canvas id="atlas-map" width="1200" height="750" aria-label="点击选择地点"></canvas>' +
        '<div class="travel"><div><strong>' +
        name +
        '</strong><small>' +
        label +
        '</small></div><div class="travel-buttons">' +
        (stationed || home
          ? action(
              'transit/' + (home ? 0 : p.id),
              s.travel > 0 ? '冷却 ' + Math.ceil(s.travel) + ' 秒' : '驿站调遣',
              'soft',
              '从主城或已开通驿站附近快速抵达',
              s.travel > 0 ? 'disabled' : ''
            )
          : '') +
        action('look', '查看位置', 'soft', '', picked ? '' : 'disabled') +
        action(
          'march',
          (group.length ? '派出 ' + group.length + ' 人' : '全军') + (p?.enemy ? '进攻' : '前往'),
          'soft chosen',
          '',
          picked && g.allies.length ? '' : 'disabled'
        ) +
        '</div></div>'
      );
    }
    identity(s, o, detail) {
      const name = displayName(s, o);
      return (
        '<div class="identity">' +
        icon(picture(s, o), 76, 'portrait') +
        '<div><strong>' +
        name +
        (o.enemy ? '' : ' <em>Lv.' + o.level + '</em>') +
        '</strong>' +
        '<div class="hp">' +
        meter(o.hp, o.max, o.enemy ? 'red' : '') +
        '<small>' +
        Math.ceil(o.hp) +
        ' / ' +
        o.max +
        '</small></div>' +
        detail +
        '</div></div>'
      );
    }
    building(g, b) {
      const s = g.s;
      let main = '',
        foot = '';
      if (b.kind === 'hotel') {
        const next = b.rooms.length ? Math.ceil(Math.min(...b.rooms.map((a) => a.left))) : 0;
        main =
          '<div class="info"><div class="row">入住 ' +
          b.rooms.length +
          '/' +
          capacity(b) +
          ' 间 <span class="muted">' +
          (next ? next + ' 秒后退房' : '等待旅客') +
          '</span></div>' +
          '<div class="row">' +
          rates
            .map((v, i) =>
              action(
                'rate/' + i,
                v.name + cost({ g: Infinity }, { g: fee(s, v) }),
                'soft rate' + (i === b.rate ? ' chosen' : ''),
                v.desc + '，住 ' + v.stay + ' 秒。房价从下笔订单生效'
              )
            )
            .join('') +
          '</div>' +
          '<small>累计 ' +
          b.served +
          ' 单　收入 ' +
          b.earned +
          ' 金币</small></div>';
        foot = '营业中 · 附近回血';
      } else if (b.kind === 'barracks') {
        const list = Object.entries(TROOPS).filter(([, u]) => u.g && (!u.civ || s.civ[u.civ]));
        const q = b.queue[0];
        main =
          '<div class="train"><div class="row">' +
          list
            .map(([k, u]) =>
              action(
                'train/' + k,
                icon(k, 41) + u.name + cost(s, { g: u.g }),
                'tile recruit',
                u.desc + ' · 点击训练，需 ' + (u.train / trainingSpeed(s, b)).toFixed(1) + ' 秒'
              )
            )
            .join('') +
          '</div>' +
          '<div class="row queue">' +
          (q
            ? '<span>训练 ' +
              Math.ceil(q.left / trainingSpeed(s, b)) +
              's</span>' +
              meter(TROOPS[q.kind].train - q.left, TROOPS[q.kind].train, 'gold') +
              b.queue
                .map((j, i) => action('cancel/' + i, icon(j.kind, 24), 'job', '取消训练并退回金币'))
                .join('')
            : '点击兵种训练') +
          action('rally', '集结点', 'link', '设置新兵的集合位置') +
          '</div></div>';
        foot = '队列 ' + b.queue.length + '/5';
      } else if (b.kind === 'hall') {
        main =
          '<div class="info"><div class="row">' +
          (s.main ? CIV[s.main].name + ' · ' + levels[s.civ[s.main]] : '选择文明发展方向') +
          '</div><div class="row">' +
          action('civ', icon('book', 23) + '文明发展', 'soft') +
          action('atlas', '世界地图', 'soft') +
          '</div></div>';
        foot = '兵位 +' + (3 + 2 * b.level);
      } else {
        const text = {
          house: '兵位上限 +' + b.level * 3 + '，每 10 秒收税 ' + b.level * 6 + ' 金币',
          mill: '每 5 秒生产 ' + 12 * production(s, b) + ' 木材',
          tower: '每次攻击 ' + b.level * 21 + '，射程 ' + armorRange(b),
          factory: '每 5 秒生产 ' + 10 * production(s, b) + ' 金币、' + 8 * production(s, b) + ' 木材',
          temple: '每 3 秒为附近士兵提供 ' + b.level * 3 + ' 经验，恢复 ' + b.level * 14 + ' 生命',
          academy: '每 5 秒产出 ' + b.level * 3 + ' 学识，法弹伤害 ' + b.level * 28,
        };
        const civ = BUILD[b.kind].civ;
        const buff = civ && s.civ[civ] === 3;
        main =
          '<div class="info"><small>' +
          text[b.kind] +
          '</small>' +
          (civ
            ? action(
                buff ? 'power/' + civ : 'civ',
                icon(CIV[civ].icon, 25) +
                  (buff
                    ? CIV[civ].path[2] + (s.powers[civ] > 0 ? ' ' + Math.ceil(s.powers[civ]) + 's' : '')
                    : '文明研究'),
                'soft'
              )
            : b.kind === 'tower'
              ? meter(b.hp, b.max)
              : meter(b.cycle, b.kind === 'house' ? 10 : 5, 'gold')) +
          '</div>';
        foot = b.kind === 'tower' ? '自动防御' : civ ? CIV[civ].name : '生产中';
      }
      const upgrade =
        b.level < maxLevel
          ? action(
              'upgrade',
              '升级' + cost(s, costUpgrade(b), 15),
              'soft upgrade',
              '升级至 ' + (b.level + 1) + ' 级，提升建筑效果并恢复全部耐久'
            )
          : '<small>已满级</small>';
      const tools =
        '<div class="tools">' +
        upgrade +
        '<div class="row">' +
        (b.hp < b.max ? action('repair', '修复' + cost(s, repairCost(b)), 'link') : '') +
        (b.kind === 'hall' ? '' : action('sell', '拆除', 'link', '返还基础造价的 60%')) +
        '</div></div>';
      return this.identity(s, b, '<small>' + foot + '</small>') + main + tools;
    }
    soldier(g, u) {
      const t = TROOPS[u.kind];
      const cards = t.skills
        .map((key, i) => {
          const sk = SKILLS[key],
            learned = u.skills.includes(i),
            cd = Math.ceil(u.cool[i]);
          const label = learned ? (cd > 0 ? cd + ' 秒' : '施放') : u.points ? '＋ 学习' : '需要升级';
          return action(
            'skill/' + i,
            '<span class="hotkey">' +
              (i ? 'E' : 'Q') +
              '</span>' +
              icon(sk.icon, 39) +
              '<b>' +
              sk.name +
              '</b><small>' +
              label +
              '</small>',
            'tile skill' + (!learned && u.points ? ' learn' : ''),
            sk.desc + ' · 冷却 ' + sk.cd + ' 秒',
            !learned && !u.points ? 'disabled' : ''
          );
        })
        .join('');
      return (
        this.identity(
          g.s,
          u,
          '<small>攻击 ' +
            u.atk +
            '　射程 ' +
            t.range +
            '</small><small>' +
            (u.level === 5 ? '已满级' : '经验 ' + u.xp + '/' + xpNeeded(u)) +
            '</small>'
        ) +
        '<div class="row skills">' +
        cards +
        '</div><div class="tools"><span>技能点 ' +
        u.points +
        '</span>' +
        action('auto', '自动施法 ' + (u.auto ? '开' : '关'), 'soft', '关闭后用 Q / E 手动施法') +
        '<div class="row">' +
        action('hold', u.order?.type === 'hold' ? '解除驻守' : '驻守', 'link', '驻守时只攻击射程内的敌人') +
        action('career', '转职', 'link', '拜入已建成的文明建筑，保留等级和经验') +
        '</div></div>'
      );
    }
    group(g, units) {
      const count = units.length;
      return (
        '<div class="squad"><strong>部队 × ' +
        count +
        '</strong><small>点地面移动，点敌人进攻</small></div>' +
        '<div class="roster">' +
        units
          .map((u) =>
            action(
              'pick/' + u.id,
              icon(u.kind, 35) + meter(u.hp, u.max),
              'member',
              TROOPS[u.kind].name + ' Lv.' + u.level + ' · 点击查看技能'
            )
          )
          .join('') +
        '</div>' +
        '<div class="tools">' +
        (g.nearestCamp(units[0])
          ? action(
              'attack',
              icon('swords', 21) + '进攻据点',
              'soft danger',
              '进攻最近的' + displayName(g.s, g.nearestCamp(units[0]))
            )
          : action('atlas', '探索世界', 'soft')) +
        action('retreat', '返回主城', 'soft') +
        action('hold', '原地驻守', 'link') +
        '</div>'
      );
    }
    enemy(g, o) {
      return (
        this.identity(g.s, o, '<small>' + (o.w ? (o.rank || 1) + ' 星据点' : '攻击 ' + o.atk) + '</small>') +
        '<div class="info">' +
        (o.kind === 'camp'
          ? '交战后敌军将定期反击'
          : g.s.online
            ? '可与其他领主共同讨伐'
            : '击破据点可获得战利品') +
        '<small>守军会射箭并派出援军。建议先组建部队，学习技能。</small></div>' +
        '<div class="tools">' +
        action('assault', icon('swords', 23) + '全军进攻', 'soft danger') +
        (g.s.online && o.w ? action('signal', '召集援军', 'soft') : '') +
        '</div>'
      );
    }
    civView(g) {
      const s = g.s;
      return (
        '<div class="road-intro">三系可兼修，主修决定城镇风貌与地图能力。开启新文明时，若有空位，赠送一名专属士兵。</div>' +
        '<div class="paths">' +
        Object.entries(CIV)
          .map(([id, c]) => {
            const level = s.civ[id],
              ready = !g.researchError(id);
            const lvl = level < 3 ? researchCosts[level] : null;
            const d = BUILD[c.building],
              missing = g.researchError(id);
            const owned = g.find(c.building);
            let btn = '';
            if (level === 3)
              btn = action(
                'power/' + id,
                c.path[2] + (s.powers[id] > 0 ? '　' + Math.ceil(s.powers[id]) + 's' : '　施放'),
                'decision',
                '全局能力 · 冷却 60 秒',
                s.powers[id] > 0 ? 'disabled' : ''
              );
            else if (level > 0 && missing.startsWith('需要'))
              btn = action(
                owned ? 'goto/' + owned.id : 'build/' + c.building,
                owned ? '升级' + d.name : '建造' + d.name,
                'decision',
                missing
              );
            else
              btn = action(
                'research/' + id,
                (level === 0 ? '开启文明' : '研究' + levels[level + 1]) + cost(s, lvl, 19),
                'decision',
                missing || '投入资源，立即完成研究',
                ready ? '' : 'disabled'
              );
            return (
              '<section class="path ' +
              id +
              '"><div class="landscape"><div class="path-name">' +
              icon(c.icon, 40) +
              c.name +
              '</div></div>' +
              '<div class="path-inner"><div class="specials">' +
              icon(c.building, 35) +
              d.name +
              icon(c.unit, 35) +
              TROOPS[c.unit].name +
              '</div>' +
              c.path
                .map(
                  (name, i) =>
                    '<div class="tier ' +
                    (i < level ? 'done' : i === level ? 'current' : '') +
                    '"><div><b>' +
                    (i < level ? glyph('check') : ['I', 'II', 'III'][i]) +
                    '</b><strong>' +
                    name +
                    '</strong></div><p>' +
                    c.perks[i] +
                    '</p></div>'
                )
                .join('') +
              '<p class="signature"><b>主修 · ' +
              c.ability +
              '</b>　' +
              c.action +
              '。</p>' +
              btn +
              '<div class="path-bottom">' +
              (level === 0
                ? '主修能力需建造' + d.name
                : (s.main === id
                    ? '<span>主修 · ' + c.hall + '</span>'
                    : action('main/' + id, '切换主修', 'link')) +
                  (!owned ? '' : action('goto/' + owned.id, '查看' + d.name, 'link'))) +
              '</div></div></section>'
            );
          })
          .join('') +
        '</div><div class="bank">现有 ' +
        icon('book', 24) +
        s.k +
        ' 学识　' +
        icon('coin', 21) +
        s.g +
        ' 金币 <small>城镇、旅客与战斗可提供学识</small></div>'
      );
    }
    join(ui) {
      const { pending, enabled, hasKey, invite, recover, error, count } = ui.live;
      if (!enabled)
        return (
          '<p>共享世界由服务器持续运行。在本机启动服务后，通过浏览器进入。</p><a href="http://127.0.0.1:18765/" class="soft">打开本机多人世界</a>' +
          action('solo', '继续单人游戏', 'link')
        );
      const input = recover
        ? '<label>恢复码<input name="recovery" type="password" autocomplete="off" placeholder="粘贴此世界的恢复码" maxlength="32" required></label>'
        : '<label>领主名<input name="name" autocomplete="off" placeholder="为自己取一个名字" maxlength="12" required></label>' +
          (invite
            ? '<label>邀请码<input name="invite" type="password" required autocomplete="off" placeholder="由世界管理员提供"></label>'
            : '');
      return (
        '<div class="join-scene">' +
        icon('daoHall', 74) +
        icon('arcHall', 93) +
        icon('techHall', 74) +
        '</div>' +
        '<div class="intro"><i class="presence"></i> ' +
        count +
        ' 人在线　·　共用一张地图，独立发展文明</div>' +
        (hasKey && !recover
          ? action('rejoin', '返回我的城镇', 'soft chosen continue', '', pending ? 'disabled' : '')
          : '') +
        '<form id="enter-world">' +
        input +
        (error ? '<small class="login-error" role="alert">' + escaped(error) + '</small>' : '') +
        '<button type="submit" class="soft ' +
        (hasKey && !recover ? '' : 'chosen') +
        '" ' +
        (pending ? 'disabled' : '') +
        '>' +
        (pending ? '正在进入…' : recover ? '恢复城镇' : '建立新城镇') +
        '</button></form>' +
        '<div class="join-links">' +
        action('recover', recover ? '新建领主' : '用恢复码登录', 'link') +
        action('solo', '单人游戏', 'link') +
        '</div>' +
        '<small>离线时城镇继续经营。首次进入后，请在「在线 → 我的恢复码」备份登录凭据。</small>'
      );
    }
    members(g) {
      const s = g.s,
        all = Object.entries(s.people);
      const list = all
        .map(([id, p]) => {
          const mine = Number(id) === s.uid;
          const home = s.buildings.find((b) => b.owner === Number(id) && b.kind === 'hall');
          const region = home ? Valley.regions[Valley.zone(home.x, home.y)].name : '';
          return (
            '<div class="lord">' +
            icon(p.main ? p.main + 'Hall' : 'hall', 42) +
            '<div><strong><i class="presence' +
            (p.online ? '' : ' off') +
            '"></i>' +
            escaped(p.name) +
            (mine ? '（我）' : '') +
            '</strong><small>' +
            region +
            ' · ' +
            (p.main ? CIV[p.main].name : '初始文明') +
            '</small></div>' +
            '<div class="lord-actions">' +
            action('visit/' + id, '访问', 'link') +
            (mine
              ? ''
              : action(
                  'aid/' + id,
                  '赠' + icon('coin', 16) + '50',
                  'link',
                  '赠送 50 金币',
                  s.g < 50 ? 'disabled' : ''
                )) +
            '</div></div>'
          );
        })
        .join('');
      const messages = s.feed
        .slice()
        .reverse()
        .map((m) => {
          const who = escaped(s.people[m.uid]?.name || '世界');
          return (
            '<div class="post ' +
            (m.event === 'say' ? '' : 'event') +
            '"><b>' +
            who +
            '</b>　' +
            escaped(m.text) +
            (m.x === undefined ? '' : action('pin/' + m.id, '定位', 'link')) +
            '</div>'
          );
        })
        .join('');
      return (
        '<div class="council"><section><h3>领主　' +
        all.filter(([, p]) => p.online).length +
        '/' +
        all.length +
        ' 在线</h3><div class="lords">' +
        list +
        '</div></section>' +
        '<section><h3>世界消息</h3><div class="chat-feed">' +
        messages +
        '</div><form id="world-chat"><input aria-label="发世界消息" maxlength="100" name="message" placeholder="向其他领主发消息" required autocomplete="off"><button class="soft" type="submit">发送</button></form></section></div>' +
        '<div class="join-links">' +
        action('identity', '我的恢复码', 'link') +
        action('solo', '返回单人游戏', 'link') +
        '</div>'
      );
    }
    dialog(g, ui) {
      const s = g.s;
      let title = '',
        body = '',
        closable = true,
        art = 'scroll';
      switch (ui.modal) {
        case 'join':
          title = '风铃镇 · 共享世界';
          art = 'crest';
          body = this.join(ui);
          break;
        case 'identity':
          title = '我的恢复码';
          art = 'crown';
          body =
            '<p>恢复码可以登录你的城镇。请单独保管，避免发到世界频道或分享给他人。</p><input id="my-code" readonly aria-label="我的恢复码">' +
            action('copykey', '复制恢复码', 'soft chosen') +
            action('members', '返回领主面板', 'link');
          break;
        case 'members':
          title = '共享世界';
          art = 'flag';
          body = this.members(g);
          break;
        case 'atlas':
          title = '世界地图';
          body = this.atlas(g, ui);
          break;
        case 'career': {
          const u = g.get(ui.ids[0]);
          title = TROOPS[u.kind].name + '转职';
          art = u.kind;
          body =
            '<p>保留等级、经验和生命比例。原有技能将替换，技能点全额返还。</p>' +
            Object.entries(CIV)
              .map(([id, c]) => {
                const t = TROOPS[c.unit],
                  known = s.civ[id] > 0,
                  ready = !!g.find(c.building),
                  same = u.kind === c.unit;
                const cmd = !known ? 'civ' : !ready ? 'build/' + c.building : 'retrain/' + id;
                const label = same
                  ? '当前职业'
                  : !known
                    ? '研究文明'
                    : !ready
                      ? '建造' + BUILD[c.building].name
                      : '转职 ' + cost(s, { g: 55 });
                return (
                  '<div class="career-row">' +
                  icon(c.unit, 56) +
                  '<div><b>' +
                  t.name +
                  ' · ' +
                  t.desc +
                  '</b><small>' +
                  t.skills.map((k) => SKILLS[k].name).join(' / ') +
                  '</small></div>' +
                  action(cmd, label, 'soft', '', same ? 'disabled' : '') +
                  '</div>'
                );
              })
              .join('');
          break;
        }
        case 'civ':
          title = '文明发展';
          art = 'book';
          body = this.civView(g);
          break;
        case 'menu':
          title = '游戏设置';
          art = 'gear';
          body =
            '<div class="options">' +
            action('help', icon('scroll') + '玩法指南', 'soft') +
            action('sound', ui.muted ? '音效已关' : '音效已开', 'soft') +
            (s.online
              ? action('members', '世界消息', 'soft') +
                action('identity', '我的恢复码', 'soft') +
                action('solo', '返回单人', 'soft')
              : action('save', '保存进度', 'soft') +
                action('load', '读取进度', 'soft', '读取手动保存的进度', ui.hasSave ? '' : 'disabled') +
                action('restart', '重新开局', 'soft danger') +
                action('join', '多人世界', 'soft')) +
            action('close', '继续游戏', 'soft') +
            '</div>' +
            '<p>' +
            (s.online
              ? '服务器自动保存。离线时城镇仍在经营，菜单不会暂停世界。'
              : ui.storage
                ? '本机自动保存。手动存档单独保留。'
                : '当前浏览器未允许本地保存。') +
            '</p>';
          break;
        case 'help':
          title = '玩法指南';
          body =
            '<div class="guide">' +
            [
              [
                'hotel',
                '经营',
                '选底部建筑，再点主城或我军附近的草地。酒店自动接客，退房时结算金币与学识。点酒店调整下一笔房价，升级可增加房间。',
              ],
              [
                'book',
                '文明',
                '按 C 比较三条路线。首阶解锁专属建筑和兵种，二阶需要对应建筑，三阶需要升级后的建筑。切换主修保留研究，专属建筑解锁主修能力。',
              ],
              [
                'barracks',
                '练兵',
                '点兵营再点兵种，点击队列头像可取消。民居增加兵位，上限 36。点士兵学习技能，默认自动施法，也可按 Q 或 E。升至 2 级再得 1 点。',
              ],
              [
                'swords',
                '作战',
                '单击或拖框选兵，Shift 加选，G 全选。点地面移动，点敌人进攻。击破赤牙营地可开发东岸。探索野外、进攻其他据点也可收获战利品。酒店附近可回血。',
              ],
              [
                'flag',
                '地图',
                '滚轮或双指缩放，WASD、右键拖动或单指滑动移图。按 M 在世界地图派兵，F 跟随，H 回城。部队靠近驿站后，可在驿站和主城间调遣。单人模式空格暂停，T 变速。',
              ],
            ]
              .map(
                ([image, head, copy]) =>
                  '<div>' + icon(image, 38) + '<p><b>' + head + '</b>　' + copy + '</p></div>'
              )
              .join('') +
            '</div>' +
            action('close', '知道了', 'soft');
          break;
        case 'restart':
        case 'load':
        case 'sell': {
          const sell = ui.modal === 'sell',
            load = ui.modal === 'load';
          title = sell ? '拆除建筑' : load ? '读取手动存档' : '重新开局';
          body =
            '<p>' +
            (sell
              ? '拆除后返还基础造价的 60%，退回训练费用。'
              : load
                ? '当前游戏将被手动存档替换。'
                : '当前城镇将重置，手动存档会保留。') +
            '</p><div class="row">' +
            action('close', '取消', 'soft') +
            action('confirm', title, 'soft danger') +
            '</div>';
          break;
        }
        case 'result':
          closable = false;
          title = '主城失守';
          art = 'swords';
          body =
            '<p>赤牙军攻破了城镇中心。试试驻守桥头，配合箭塔掩护远程部队。</p>' +
            '<p>接待 ' +
            s.stats.served +
            ' 位旅客 · 训练 ' +
            s.stats.trained +
            ' 人 · 击败 ' +
            s.stats.kills +
            ' 名敌军</p>' +
            action('reset', '再来一局', 'soft');
          break;
      }
      return (
        '<section class="paper window ' +
        ui.modal +
        '" role="dialog" aria-modal="true" aria-label="' +
        title +
        '"><h2>' +
        icon(art, 34) +
        title +
        '</h2>' +
        (closable ? close('close') : '') +
        body +
        '</section>'
      );
    }
  }
  Object.assign(Valley, { Interface, $, action, glyph });
})();
