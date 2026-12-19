'use strict';
(() => {
  const {
    icon,
    avatar,
    glyph,
    roster,
    guests,
    beasts,
    factions,
    blessings,
    waveNames,
    distance,
    clamp,
    LIMIT,
  } = Bell;
  const $ = (s) => document.querySelector(s);
  const time = (t) => {
    const n = Math.max(0, Math.floor(t));
    return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
  };
  const esc = (v) =>
    String(v)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  const compact = (n) => (n >= 10000 ? Math.floor(n / 1000) / 10 + '万' : n);
  const btn = (act, body, cls = '', label = '', attrs = '') =>
    '<button type="button" data-ui="' +
    act +
    '" class="' +
    cls +
    '" ' +
    (label ? 'aria-label="' + label + '" title="' + label + '" ' : '') +
    attrs +
    '>' +
    body +
    '</button>';
  const fill = (id, html) => {
    const e = $(id);
    if (e.markup === html) return;
    e.markup = html;
    e.innerHTML = html;
  };
  const bar = (ratio, cls = '') =>
    '<i class="meter ' + cls + '"><i style="width:' + clamp(ratio * 100, 0, 100).toFixed(1) + '%"></i></i>';
  const nameplate = (hero) => roster[hero].name + ' · ' + roster[hero].title;
  const closeButton = () => btn('close', glyph('close'), 'tool close', '关闭');
  const submit = (op, text, cls = 'primary') =>
    '<button type="submit" name="op" value="' + op + '" class="' + cls + '">' + text + '</button>';
  const keys = ['Q', 'E', 'R', '空格'];
  const heroList = Object.values(roster);
  const skills = (h) =>
    h.skills
      .map(
        (v, i) =>
          '<div class="skill-row">' +
          icon(v.icon, 44) +
          '<div><b><kbd>' +
          keys[i] +
          '</kbd> ' +
          v.name +
          '</b><small>' +
          v.desc +
          '</small></div><em>' +
          (i === 2 ? '大招' : v.cd + ' 秒') +
          '</em></div>'
      )
      .join('');
  const mini = (key, alt = key, label = '') => btn(key, glyph(alt), 'tool', label);
  class Interface {
    constructor(app) {
      this.a = app;
      $('#splash').hidden = true;
      this.home();
    }
    home() {
      const a = this.a,
        h = roster[a.hero],
        f = factions[h.faction];
      $('#title').hidden = false;
      $('#field').hidden = true;
      $('#title').style.setProperty('--accent', f.color);
      const tabs = factions
        .map((item, i) =>
          btn(
            'tab/' + i,
            item.name,
            'tab' + (i === h.faction ? ' current' : ''),
            '',
            'aria-pressed="' + (h.faction === i) + '"'
          )
        )
        .join('');
      const list = heroList
        .filter((v) => v.faction === h.faction)
        .map((v) =>
          btn(
            'hero/' + v.id,
            avatar(v.id, 78) + '<strong>' + v.name + '</strong>',
            'portrait' + (v === h ? ' picked' : ''),
            nameplate(v.id),
            'aria-pressed="' + (v === h) + '"'
          )
        )
        .join('');
      fill(
        '#choose',
        '<div class="civ-tabs">' +
          tabs +
          '</div><div class="portraits">' +
          list +
          '</div>' +
          '<div class="selected"><span class="role">' +
          h.role +
          '</span><b>' +
          h.title +
          '</b><span class="sep"></span>' +
          btn(
            'detail',
            h.skills.map((v) => icon(v.icon, 27)).join('') + '<span>技能</span>' + glyph('right'),
            'detail',
            '查看技能'
          ) +
          '</div>'
      );
      fill(
        '#launch',
        '<div class="play-mode">' +
          (a.networked
            ? btn('party', glyph('people') + '联机组队', 'primary') +
              btn('solo', glyph('play') + '单人开战', 'secondary')
            : btn('solo', glyph('play') + '单人开战', 'primary') +
              btn('party', glyph('people') + '联机组队', 'secondary')) +
          '</div><div class="tagline">1–4 人合作生存 <i></i> 每局约 22 分钟</div>'
      );
      fill(
        '#corner',
        '<a class="link classic" href="' +
          (globalThis.valleyAssets ? '风铃镇-城镇版.html' : 'town.html') +
          '">经典城镇</a>' +
          btn('guide', glyph('help') + '玩法', 'link') +
          this.soundButton() +
          mini('full', 'full', '全屏')
      );
      const best = a.best;
      fill(
        '#record',
        (best?.runs ? btn('records', icon('crown', 26) + '战绩 · ' + best.wins + ' 胜', 'link') : '') +
          (a.canResume ? btn('continue', icon('bell', 26) + '继续上局', 'link resume') : '')
      );
    }
    soundButton() {
      return mini(
        'sound',
        this.a.sound.enabled ? 'sound' : 'mute',
        this.a.sound.enabled ? '静音' : '开启声音'
      );
    }
    party() {
      const a = this.a;
      if (!a.networked)
        return (
          '<p>单机版可直接开战。联机时请用浏览器打开同一台主机的游戏网址。</p>' +
          btn('solo', '单人开战', 'primary')
        );
      return (
        '<form id="entry" autocomplete="off"><label>你的昵称<input aria-label="昵称" name="name" placeholder="输入昵称" maxlength="12" required value="' +
        esc(a.nick) +
        '"></label>' +
        (a.invite
          ? '<label>服务器邀请码<input name="invite" type="password" required autocomplete="off"></label>'
          : '') +
        '<div class="duo">' +
        submit('create', '创建房间') +
        submit('match', '快速匹配', 'secondary') +
        '</div>' +
        '<div class="divider">或输入好友的房间码</div><div class="join-code"><input name="code" aria-label="房间码" inputmode="numeric" maxlength="6" placeholder="六位房间码" value="' +
        esc(a.joinCode) +
        '">' +
        submit('join', '加入', 'secondary') +
        '</div>' +
        '<small id="entry-error" role="alert"></small></form>'
      );
    }
    lobby() {
      const a = this.a,
        r = a.room;
      const slots = Array.from({ length: 4 }, (_, i) => {
        const p = r.players[i];
        return p
          ? '<div class="member">' +
              avatar(p.hero, 58) +
              '<div><b>' +
              esc(p.name) +
              (p.id === a.me ? '（我）' : '') +
              '</b><small>' +
              nameplate(p.hero) +
              '</small></div><em>' +
              (!p.online ? '重连中' : p.id === r.host ? '队长' : roster[p.hero].role) +
              '</em></div>'
          : '<div class="member vacant">等待加入</div>';
      }).join('');
      return (
        '<div class="room-head"><div>' +
        (r.open ? '匹配房间' : '房间码') +
        ' <strong>' +
        r.code +
        '</strong></div>' +
        btn('share', glyph('people') + '邀请好友', 'link') +
        '</div>' +
        '<div class="slots">' +
        slots +
        '</div>' +
        '<div class="duo">' +
        btn('select', '更换英雄', 'secondary') +
        (a.me === r.host
          ? btn('start', '开始战斗', 'primary')
          : btn('wait', '等待队长开战', 'primary', '', 'disabled')) +
        '</div>' +
        btn('exitRoom', '离开队伍', 'link')
      );
    }
    share() {
      const a = this.a,
        link = a.party.inviteUrl();
      const local = ['127.0.0.1', 'localhost', '[::1]'].includes(link.hostname);
      const hint = local
        ? '当前链接仅限本机。局域网组队请用 npm run lan 启动。'
        : '用手机扫码或分享链接，好友打开后点「加入」。';
      return (
        '<canvas id="room-qr" aria-label="组队二维码" hidden></canvas>' +
        '<h3>房间码　' +
        a.room.code +
        '</h3><small>' +
        hint +
        (a.invite ? ' 入队需另填服务器邀请码。' : '') +
        '</small>' +
        '<input readonly aria-label="邀请链接" id="invite-link" value="' +
        esc(link.href) +
        '">' +
        '<div class="duo">' +
        btn('close', '返回房间', 'secondary') +
        btn('copy', glyph('copy') + '复制链接', 'primary') +
        '</div>'
      );
    }
    select() {
      return factions
        .map(
          (f, i) =>
            '<h3 style="color:' +
            f.color +
            '">' +
            f.name +
            '</h3><div class="portraits">' +
            heroList
              .filter((v) => v.faction === i)
              .map((v) =>
                btn(
                  'choose/' + v.id,
                  avatar(v.id, 59) + '<strong>' + v.name + '</strong>',
                  'portrait' + (v.id === this.a.hero ? ' picked' : ''),
                  nameplate(v.id)
                )
              )
              .join('') +
            '</div>'
        )
        .join('');
    }
    stats() {
      const a = this.a,
        s = a.s;
      const rows = s.players
        .map(
          (p) =>
            '<div class="score-row">' +
            avatar(p.hero, 44) +
            '<b>' +
            esc(p.name) +
            '</b><span>' +
            compact(p.stats.damage) +
            '</span><span>' +
            compact(p.stats.heals) +
            '</span><span>' +
            compact(p.stats.blocks) +
            '</span><span>' +
            p.stats.rescues +
            '</span></div>'
        )
        .join('');
      const again = a.room
        ? a.me === a.room.host
          ? btn('again', '返回组队房间', 'primary')
          : btn('wait', '等待队长返回', 'primary', '', 'disabled')
        : btn('again', '再来一局', 'primary');
      return (
        '<div class="scores"><div class="summary"><div>' +
        time(s.t) +
        '<small>生存时间</small></div><div>' +
        s.kills +
        '<small>全队击败</small></div><div>' +
        s.pets.length +
        '<small>野外伙伴</small></div></div>' +
        '<div class="score-row titles"><b>英雄</b><span>伤害</span><span>治疗</span><span>格挡</span><span>救援</span></div>' +
        rows +
        '<div class="camp-recap">城心 ' +
        s.buildings[0].hp +
        ' / ' +
        s.buildings[0].max +
        '　攻城 ' +
        s.raids +
        ' 次<br>经营分红 ' +
        a.self().stats.income +
        '　出兵 ' +
        a.self().stats.trained +
        '　城防伤害 ' +
        compact(a.self().stats.army) +
        '</div>' +
        '<p>' +
        s.why +
        '</p><div class="duo">' +
        btn('exitRoom', '返回大厅', 'secondary') +
        again +
        '</div></div>'
      );
    }
    build() {
      const p = this.a.self(),
        s = this.a.s;
      const powers = Object.entries(p.skills)
        .map(([k, n]) => {
          const [name, art, desc] = blessings[k];
          return '<span title="' + desc + '">' + icon(art, 23) + name + ' ×' + n + '</span>';
        })
        .join('');
      const team = s.pets
        .map((v) => guests[v.index])
        .map(
          (g) => '<div>' + icon(g.id, 37) + '<span>' + g.name + '<small>' + g.desc + '</small></span></div>'
        )
        .join('');
      if (!powers && !team) return '';
      return (
        '<details class="build-review"><summary>本局强化与野外伙伴</summary><div class="buffs">' +
        powers +
        '</div><div class="company">' +
        team +
        '</div></details>'
      );
    }
    renderPop() {
      const a = this.a,
        h = roster[a.hero],
        key = a.layer;
      $('#pop').hidden = !key;
      if (!key) {
        fill('#pop', '');
        return;
      }
      let title = '',
        body = '',
        iconKey = 'bell',
        canClose = true;
      switch (key) {
        case 'party':
          title = '联机组队';
          body = this.party();
          break;
        case 'lobby':
          title = '合作守城 · ' + a.room.players.length + '/4';
          body = this.lobby();
          canClose = false;
          break;
        case 'share':
          title = '邀请好友';
          body = this.share();
          break;
        case 'select':
          title = '选择出战英雄';
          body = this.select();
          break;
        case 'detail':
          title = nameplate(a.hero);
          iconKey = Bell.heroArt(a.hero);
          body =
            '<div class="stats">' +
            h.role +
            '　生命 ' +
            h.hp +
            '　普攻 ' +
            h.damage +
            '　射程 ' +
            h.range +
            '</div>' +
            skills(h) +
            btn('solo', '单人开战', 'primary');
          break;
        case 'guide':
          title = '合作守城指南';
          iconKey = 'book';
          body =
            '<ul class="guide"><li><b>守住风铃城</b>　白天建设，入夜增援。20 分钟魔龙攻城，两分钟内击败它，城心受损可修理。</li>' +
            '<li><b>经营</b>　点酒店，再点草地开张。客人自动入住，房价影响收入和附近回血。点建筑升级、修理。酒店、兵营、箭塔和城心升 2 级时可各选一种文明。</li>' +
            '<li><b>带兵</b>　首座兵营 4 秒出剑士。点士兵学技能，可让他跟随、守城或指定目标。点部队管理全军。</li>' +
            '<li><b>野外建设</b>　点树或矿石自动走近采集，按 F 采集最近的资源。按 B 建造，拖动可连建墙或栈道。工坊自动产料，H 回城。</li>' +
            '<li><b>电脑</b>　WASD 或方向键走位，自动普攻。鼠标左键或 Q 放第一招，右键或 E 放第二招，R 放大招。空格闪避，数字 1–3 升级。</li>' +
            '<li><b>触屏</b>　左手滑动走位，右手点技能自动选敌。拖动技能瞄准，松手施放。</li>' +
            '<li><b>野外</b>　跟随金色头像寻找伙伴，靠近后点招募或按 F。宝箱自动拾取，全队受益。</li>' +
            '<li><b>救援</b>　靠近倒地队友 2 秒即可扶起。全队倒地有两次复苏机会。联机按 G 在身边集结，也可以点小地图指定位置。倒地时发信号即为求救。</li></ul>' +
            btn('close', '知道了', 'primary');
          break;
        case 'records': {
          title = '冒险战绩';
          iconKey = 'crown';
          const b = a.best;
          body =
            '<p>完成 ' +
            b.runs +
            ' 局　通关 ' +
            b.wins +
            ' 局　最佳击败 ' +
            b.kills +
            '</p>' +
            '<h3>野外伙伴图鉴　' +
            b.found.length +
            '/' +
            guests.length +
            '</h3><div class="album">' +
            guests
              .map(
                (g) =>
                  '<div class="' +
                  (b.found.includes(g.id) ? '' : 'unknown') +
                  '">' +
                  icon(g.id, 60) +
                  '<b>' +
                  g.name +
                  '</b><small>' +
                  g.title +
                  '</small></div>'
              )
              .join('') +
            '</div>';
          break;
        }
        case 'pause':
          title = a.room ? '战斗中 · 联机继续' : '战斗已暂停';
          iconKey = 'scroll';
          body =
            (a.room && h.skills.some((v) => v.mode === 'ally')
              ? '<small>点击左侧队友头像，可直接对其施放治疗或护盾。</small>'
              : '') +
            skills(h) +
            this.build() +
            '<p class="camp-tip">酒店赚金币 · 兵营出兵 · 点士兵学技能<br>点树石采集 · 点城心升级 · 点城防条回城</p>' +
            '<div class="pause-tools">' +
            this.soundButton() +
            mini('full', 'full', '全屏') +
            (a.room ? btn('ping', '集结队友', 'link') : '') +
            '</div>' +
            btn('close', '继续战斗', 'primary') +
            btn('quit', a.room ? '退出队伍' : '结束本局', 'link');
          break;
        case 'quit':
          title = '离开这局？';
          body =
            '<p>' +
            (a.room ? '剩余队友会继续战斗，离队后无法重新加入这一局。' : '本局进度会结束。') +
            '</p><div class="duo">' +
            btn('close', '继续', 'secondary') +
            btn('exitRoom', '确认离开', 'primary') +
            '</div>';
          break;
        case 'score':
          title = a.s.result === 'win' ? '守护成功' : '挑战结束';
          iconKey = a.s.result === 'win' ? 'crown' : 'shield';
          canClose = false;
          body = this.stats();
          break;
        case 'recover':
          title = '与队伍重连中';
          body = '<p>正在恢复本局战斗…</p>' + btn('exitRoom', '返回大厅', 'secondary');
          canClose = false;
          break;
        case 'resume':
          title = '发现上局进度';
          body =
            '<p>继续单人冒险，还是放弃上局重新开始？</p>' +
            btn('continue', '继续上局', 'primary') +
            btn('fresh', '重新开战', 'link');
          break;
      }
      fill(
        '#pop',
        '<section role="dialog" aria-modal="true" aria-label="' +
          title +
          '" class="panel ' +
          key +
          '"><h2>' +
          icon(iconKey, 42) +
          title +
          '</h2>' +
          (canClose ? closeButton() : '') +
          body +
          '</section>'
      );
      if (key === 'share') a.party.drawCode($('#room-qr'));
    }
    begin() {
      const a = this.a,
        h = roster[a.hero];
      $('#title').hidden = true;
      $('#field').hidden = false;
      $('#radar').title = a.room ? '点小地图标记集结地点，倒地时可求救' : '战场小地图';
      $('#radar').classList.toggle('can-mark', !!a.room);
      const skills = h.skills.concat({ name: '闪避', icon: 'dash' });
      fill(
        '#controls',
        skills
          .map((skill, i) =>
            btn(
              'cast/' + i,
              '<i class="orb">' +
                (i === 3 ? glyph('dash') : icon(skill.icon, 52)) +
                '<span class="sweep"></span><em></em></i><kbd>' +
                keys[i] +
                '</kbd><small>' +
                skill.name +
                '</small>',
              'skill s' + i,
              skill.name + ' · ' + (skill.desc || '快速移动并短暂无敌')
            )
          )
          .join('')
      );
      fill(
        '#play-tools',
        (a.room ? mini('ping', 'mark', '集结 · G') : '') +
          mini('pause', 'pause', a.room ? '战斗选项' : '暂停 · Esc')
      );
      this.bars = [...document.querySelectorAll('#controls button')].map((b) => ({
        b,
        cover: b.querySelector('.sweep'),
        label: b.querySelector('em'),
      }));
      this.update();
    }
    update() {
      const a = this.a,
        { s } = a,
        p = a.self(),
        h = roster[p.hero],
        t = s.t;
      fill(
        '#health',
        avatar(p.hero, 67, 'hero-face') +
          '<div class="health-copy"><div class="hp-name"><b>' +
          esc(a.room ? p.name : h.name) +
          '</b><em>Lv.' +
          s.level +
          '</em></div><div class="hp-meter">' +
          bar(p.hp / p.max, 'hp') +
          '<strong>' +
          p.hp +
          ' / ' +
          p.max +
          (p.guard ? ' +' + p.guard : '') +
          '</strong></div>' +
          bar(s.level >= 32 ? 1 : s.xp / s.goal, 'xp') +
          '</div>'
      );
      const boss = s.mobs.find((m) => m.index >= 8);
      fill(
        '#timing',
        '<div class="wave"><span>第 ' +
          s.wave +
          ' 波</span><b>' +
          time(t) +
          '</b><span>' +
          icon('swords', 20) +
          s.kills +
          '</span></div>' +
          (boss
            ? '<div class="boss"><b>' +
              beasts[boss.index].name +
              (s.final ? '　剩余 ' + time(Math.ceil(LIMIT - t)) : '') +
              '</b>' +
              bar(boss.hp / boss.max, 'blood') +
              '</div>'
            : '<div class="wave-text">' +
              waveNames[s.wave - 1] +
              ' <i>·</i> ' +
              (s.final ? '决战' : '魔龙 ' + time(Math.ceil(1200 - t))) +
              '</div>')
      );
      const mates = s.players.filter((m) => m.id !== a.me);
      const support = h.skills.findIndex((skill) => skill.mode === 'ally');
      fill(
        '#squad',
        '<div class="lives">' +
          icon('bell', 24) +
          ' × ' +
          s.lives +
          (a.room ? '<small>房间 ' + a.room.code + '</small>' : '') +
          '</div>' +
          mates
            .map((m) => {
              const targeted = support !== -1 && m.hp && p.hp;
              const active = targeted && p.cd[support] <= t && distance(p, m) <= h.skills[support].reach;
              const body =
                avatar(m.hero, 34) +
                '<div><b style="color:' +
                Bell.nameColor(m.id) +
                '">' +
                esc(m.name) +
                '</b>' +
                (!m.hp
                  ? '<strong>待救援</strong>'
                  : a.room.players.some((v) => v.id === m.id && v.online)
                    ? bar(m.hp / m.max)
                    : '<small>托管中</small>') +
                '</div>';
              if (targeted)
                return btn(
                  'aid/' + m.id,
                  body + '<em>' + (support === 1 && p.hero === 'ice' ? '◇' : '+') + '</em>',
                  'mate target' + (active ? ' available' : ''),
                  '给' + esc(m.name) + '施放' + h.skills[support].name
                );
              return '<div class="mate">' + body + '</div>';
            })
            .join('')
      );
      fill(
        '#squad-pets',
        s.pets
          .map(
            (v) => '<span title="' + guests[v.index].name + '">' + icon(guests[v.index].id, 32) + '</span>'
          )
          .join('')
      );
      const w = s.wild && distance(s.wild, p) < 155 ? s.wild : null;
      const recruit = w && guests[w.index];
      const near = mates.find((m) => !m.hp && distance(m, p) < 124);
      fill(
        '#interaction',
        !p.hp
          ? '<div class="revive-tip">' +
              (mates.some((q) => q.hp)
                ? '等待队友救援 · ' + Math.max(0, Math.ceil(p.down - t)) + ' 秒后起身'
                : '风铃正在复苏队伍') +
              bar(p.rescue / 2.2) +
              '</div>'
          : w
            ? btn(
                'hire/' + w.id,
                icon(recruit.id, 45) +
                  '<span>招募 ' +
                  recruit.name +
                  ' <kbd>F</kbd><small>' +
                  recruit.desc +
                  '</small></span>',
                'hire'
              )
            : near
              ? '<div class="revive-tip">正在救援 ' + esc(near.name) + bar(near.rescue / 2.2) + '</div>'
              : ''
      );
      const tip = a.camp.hint();
      fill('#hints', tip ? '<div class="how">' + tip + '</div>' : '');
      const o = p.offer;
      fill(
        '#level',
        o
          ? '<div class="level-head">升级三选一 <span></span></div><div class="cards">' +
              o.cards
                .map((key, i) => {
                  const [name, img, desc] = blessings[key];
                  return btn(
                    'pick/' + o.id + '/' + key,
                    icon(img, 36) +
                      '<span><b><kbd>' +
                      (i + 1) +
                      '</kbd>' +
                      name +
                      '</b><small>' +
                      desc +
                      '</small></span>',
                    'blessing'
                  );
                })
                .join('') +
              '</div>'
          : ''
      );
      if (o) $('#level .level-head span').textContent = Math.ceil(o.until - t) + ' 秒后自动选择';
      for (let i = 0; i < 4; i++) {
        const { b, cover, label } = this.bars[i];
        const cd = i === 2 ? 100 - p.energy : Math.max(0, p.cd[i] - t);
        const ratio = i === 2 ? cd / 100 : cd / (h.skills[i]?.cd || 2.65);
        cover.style.setProperty('--sweep', (ratio * 360).toFixed(1) + 'deg');
        label.textContent =
          cd > 0 ? (i === 2 ? Math.floor(p.energy) + '%' : cd >= 1 ? Math.ceil(cd) : cd.toFixed(1)) : '';
        b.classList.toggle('ready', cd === 0);
      }
    }
  }
  Object.assign(Bell, { Interface, $, time, esc, btn, fill, bar });
})();
