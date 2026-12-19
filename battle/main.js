'use strict';
(() => {
  const { Arena, STEP, Board, Interface, Party, Sound, roster, guests, load, $, icon, esc } = Bell;
  function read(key) {
    try {
      return JSON.parse(localStorage.getItem('bell.' + key));
    } catch {
      return null;
    }
  }
  function store(key, value) {
    try {
      if (value === null) localStorage.removeItem('bell.' + key);
      else localStorage.setItem('bell.' + key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }
  const validSave = () => {
    const v = read('solo.v1');
    return v?.s?.result === 'run' && v.s.players?.length === 1 && Object.hasOwn(roster, v.s.players[0].hero)
      ? v
      : null;
  };
  class Game {
    constructor() {
      const prefs = read('prefs') || {};
      this.hero = Object.hasOwn(roster, prefs.hero) ? prefs.hero : 'poet';
      this.nick = prefs.nick || '旅者' + Math.floor(1000 + Math.random() * 9000);
      this.best = read('best') || { runs: 0, wins: 0, kills: 0, found: [] };
      this.canResume = !!validSave();
      this.networked = location.protocol === 'https:' || location.protocol === 'http:';
      this.joinCode = location.hash.match(/^#join=(\d{6})$/)?.[1] || '';
      this.touch = matchMedia('(pointer:coarse)').matches;
      this.room = this.s = this.local = null;
      this.layer = '';
      this.me = 1;
      this.debt = 0;
      this.keys = new Set();
      this.stick = null;
      this.drag = null;
      this.sound = new Sound(prefs.enabled !== false);
      this.board = new Board($('#arena'), $('#radar'));
      this.party = new Party(this);
      this.ui = new Interface(this);
      this.camp = this.board.camp = new Bell.CampUI(this);
      for (let i = 0; i < 17; i++) {
        const leaf = document.createElement('i');
        leaf.style.cssText =
          'left:' +
          Math.random() * 96 +
          '%;animation-duration:' +
          (10 + Math.random() * 16) +
          's;animation-delay:-' +
          Math.random() * 27 +
          's';
        $('#petals').append(leaf);
      }
      this.bind();
      this.party.discover();
      this.last = performance.now();
      this.frame = this.frame.bind(this);
      requestAnimationFrame(this.frame);
    }
    savePrefs() {
      store('prefs', { enabled: this.sound.enabled, hero: this.hero, nick: this.nick });
    }
    saveSolo() {
      if (!this.local || this.room || this.s.result !== 'run') return;
      const { s, rand, next, spawnAt, nextBoss, encounter, chestAt, reserve, rebirth } = this.local;
      this.canResume = store('solo.v1', {
        s,
        rand,
        next,
        spawnAt,
        nextBoss,
        encounter,
        chestAt,
        reserve,
        rebirth,
      });
    }
    solo(resume = false) {
      this.party.leave();
      const saved = resume && validSave();
      if (saved) this.hero = saved.s.players[0].hero;
      this.me = 1;
      this.local = new Arena(
        [{ id: 1, name: this.nick, hero: this.hero }],
        Math.floor(Math.random() * 4294967296)
      );
      if (saved) {
        Object.assign(this.local, saved);
        if (!this.local.s.buildings) this.local.initTown();
      }
      this.s = this.local.s;
      this.enter();
      this.saveSolo();
    }
    enter() {
      this.last = performance.now();
      this.debt = 0;
      this.stopMove();
      this.layer = '';
      this.ui.renderPop();
      this.stopTips();
      this.camp.reset();
      this.board.reset(this.self());
      this.scored = false;
      this.ui.begin();
      this.sound.cue('open');
      this.nextHUD = this.savedAt = 0;
    }
    self() {
      return this.s?.players.find((p) => p.id === this.me);
    }
    stopTips() {
      $('#hints').hidden = false;
      clearTimeout(this.announcement);
      $('#telegraph').hidden = true;
      $('#toast').hidden = true;
    }
    home() {
      if (this.local) {
        store('solo.v1', null);
        this.canResume = false;
      }
      this.s = this.local = this.room = null;
      this.stopMove();
      this.stopTips();
      this.show('');
      this.ui.home();
    }
    show(key) {
      this.stopMove();
      this.layer = key;
      this.ui.renderPop();
      if (key === 'pause') this.saveSolo();
      if (key === 'party' && this.joinCode) $('#entry [name=code]')?.focus();
    }
    close() {
      if (['score', 'lobby', 'recover'].includes(this.layer)) return;
      if (['select', 'share'].includes(this.layer)) this.show('lobby');
      else if (this.layer === 'party') {
        this.party.leave();
        this.show('');
      } else this.show('');
    }
    toast(text) {
      clearTimeout(this.tid);
      $('#hints').hidden = true;
      $('#toast').textContent = text;
      $('#toast').hidden = false;
      this.tid = setTimeout(() => {
        $('#toast').hidden = true;
        $('#hints').hidden = false;
      }, 2600);
    }
    banner(text, art) {
      const b = $('#telegraph');
      b.innerHTML = icon(art, 32) + '<span>' + esc(text) + '</span>';
      b.hidden = false;
      clearTimeout(this.announcement);
      this.announcement = setTimeout(() => {
        b.hidden = true;
      }, 2900);
    }
    events(list) {
      for (const e of list) {
        if (e.type === 'banner') {
          this.banner(e.text, e.art);
          this.sound.cue('banner');
          continue;
        }
        if (e.type === 'notice') {
          if (e.id === this.me) {
            if (e.focus) this.camp.select(e.focus);
            this.toast(e.text);
          }
          continue;
        }
        if (e.type === 'learn') {
          if (e.id === this.me) {
            this.toast('习得 ' + Bell.blessings[e.key][0]);
            this.sound.cue('learn');
          }
          continue;
        }
        if (!e.id || e.id === this.me) this.sound.cue(e.type);
        this.board.event(e, this.me);
      }
    }
    checkScore() {
      if (!this.s || this.s.result === 'run' || this.scored) return;
      this.scored = true;
      const s = this.s,
        b = this.best;
      if (b.lastSeed !== s.seed) {
        b.lastSeed = s.seed;
        b.runs++;
        b.wins += s.result === 'win' ? 1 : 0;
        b.kills = Math.max(b.kills, s.kills);
        for (const v of s.pets) {
          const k = guests[v.index].id;
          if (!b.found.includes(k)) b.found.push(k);
        }
        store('best', b);
      }
      if (this.local) {
        store('solo.v1', null);
        this.canResume = false;
      }
      this.stopTips();
      this.show('score');
    }
    command(c) {
      if (!this.s || this.s.result !== 'run') return false;
      if (this.room) return this.party.command(c);
      const ok = this.local.input(this.me, c);
      if (ok) {
        this.events(this.local.takeEvents());
        this.checkScore();
      } else if (this.local.reason) this.toast(this.local.reason);
      return ok;
    }
    chooseHero(hero) {
      this.hero = hero;
      this.savePrefs();
      this.ui.home();
    }
    async copy() {
      const url = this.party.inviteUrl().href;
      try {
        await navigator.clipboard.writeText(url);
        this.toast('邀请链接已复制');
      } catch {
        const field = $('#invite-link');
        if (!field) return;
        field.select();
        let ok = false;
        try {
          ok = document.execCommand('copy');
        } catch {}
        this.toast(ok ? '邀请链接已复制' : '请复制选中的链接或分享房间码');
      }
    }
    act(action) {
      const [key, arg, card] = action.split('/');
      if (key !== 'sound') {
        this.sound.unlock();
        this.sound.cue('click');
      }
      switch (key) {
        case 'camp':
          this.camp.act(arg, card);
          break;
        case 'solo':
          if (this.canResume) this.show('resume');
          else this.solo();
          break;
        case 'fresh':
          this.solo();
          break;
        case 'continue':
          this.solo(true);
          break;
        case 'exitRoom':
          this.party.leave();
          this.home();
          break;
        case 'again':
          if (this.room) this.party.command({ op: 'again' });
          else this.solo();
          break;
        case 'hero':
          this.chooseHero(arg);
          break;
        case 'tab':
          this.chooseHero(Object.values(roster).find((h) => h.faction === Number(arg)).id);
          break;
        case 'choose':
          this.chooseHero(arg);
          this.party.command({ op: 'select', hero: arg });
          this.show('lobby');
          break;
        case 'copy':
          this.copy();
          break;
        case 'start':
          this.party.command({ op: 'start' });
          break;
        case 'aid': {
          const p = this.self(),
            v = this.s.players.find((v) => v.id === Number(arg));
          if (!p?.hp || !v?.hp) break;
          const slot = roster[p.hero].skills.findIndex((k) => k.mode === 'ally');
          if (slot < 0) break;
          if (Bell.distance(p, v) > roster[p.hero].skills[slot].reach) this.toast('队友距离太远，请靠近一些');
          else if (p.cd[slot] > this.s.t) this.toast('技能还在冷却中');
          else this.command({ op: 'cast', slot, ally: v.id });
          break;
        }
        case 'hire':
          this.command({ op: 'hire', id: Number(arg) });
          break;
        case 'ping':
          this.show('');
          this.ping();
          break;
        case 'cast':
          this.cast(Number(arg));
          break;
        case 'pick':
          this.command({ op: 'pick', card, offer: Number(arg) });
          break;
        case 'sound':
          this.sound.enabled = !this.sound.enabled;
          this.sound.unlock();
          this.sound.cue('click');
          this.savePrefs();
          if (!this.s) this.ui.home();
          else this.ui.renderPop();
          break;
        case 'full':
          if (document.fullscreenElement) document.exitFullscreen();
          else if (document.documentElement.requestFullscreen)
            document.documentElement.requestFullscreen().catch(() => this.toast('当前浏览器无法开启全屏'));
          else this.toast('当前浏览器无法开启全屏');
          break;
        case 'close':
          this.close();
          break;
        case 'share':
        case 'party':
        case 'detail':
        case 'guide':
        case 'records':
        case 'select':
        case 'pause':
        case 'quit':
          this.show(key);
          break;
      }
    }
    ping(at) {
      if (!this.room || this.s?.result !== 'run') return;
      if (this.self().ping > this.s.t) {
        this.toast('请稍候再发信号');
        return;
      }
      this.command({ op: 'ping', ...at });
    }
    cast(slot, at) {
      if (this.layer || !this.s || !this.self()?.hp) return;
      const p = this.self();
      if (p.cd[slot] > this.s.t || (slot === 2 && p.energy < 100)) return;
      this.command({ op: 'cast', slot, ...at });
    }
    vector() {
      const has = (a, b) => this.keys.has(a) || this.keys.has(b);
      const dx = Number(has('d', 'arrowright')) - Number(has('a', 'arrowleft'));
      const dy = Number(has('s', 'arrowdown')) - Number(has('w', 'arrowup'));
      if (dx || dy || this.stick) this.camp.walk = null;
      const t = this.camp.walk;
      if (t) {
        const p = this.self(),
          d = Math.max(1, Bell.distance(t, p));
        return { mx: (t.x - p.x) / d, my: (t.y - p.y) / d };
      }
      return { mx: this.stick?.mx ?? dx, my: this.stick?.my ?? dy };
    }
    sendMove() {
      const v = this.vector();
      if (!v.mx && !v.my && !this.wasMoving) return;
      this.wasMoving = !!(v.mx || v.my);
      this.command({ op: 'move', ...v });
      this.nextMove = performance.now() + 165;
    }
    stopMove() {
      this.keys.clear();
      this.stick = this.drag = this.mouse = this.camp.painting = this.camp.walk = null;
      $('#stick i').style.transform = '';
      this.sendMove();
    }
    key(e) {
      if (e.target.matches('#entry input') && e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        const form = e.target.form;
        const op = form.elements.code.value.trim() ? 'join' : 'create';
        form.requestSubmit(form.querySelector('button[value=' + op + ']'));
        return;
      }
      if ((e.target.matches('input') && e.key !== 'Escape') || e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (e.type === 'keyup') {
        if (this.keys.delete(key)) this.sendMove();
        return;
      }
      if (e.repeat) return;
      if (key === 'escape') {
        if (this.drag) this.drag = null;
        else if (this.layer) this.close();
        else if (this.s && !this.camp.close()) this.show('pause');
        return;
      }
      if (this.layer || !this.s) return;
      if (['w', 'a', 's', 'd', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(key)) {
        e.preventDefault();
        this.keys.add(key);
        this.sendMove();
        return;
      }
      if (['q', 'e', 'r', ' '].includes(key)) {
        e.preventDefault();
        const slot = ['q', 'e', 'r', ' '].indexOf(key);
        this.cast(slot, slot === 3 ? null : this.mouseAim());
        return;
      }
      if (key === 'f') {
        if (this.s.wild && Bell.distance(this.self(), this.s.wild) < 155)
          this.command({ op: 'hire', id: this.s.wild.id });
        else this.camp.act('gather');
      }
      if (key === 'b') this.camp.act('plans');
      if (key === 'h') this.camp.act('recall');
      if (key === 'v') this.camp.act('roster');
      if (key === 'g') this.ping();
      const offer = this.self()?.offer;
      if (offer && ['1', '2', '3'].includes(key))
        this.command({ op: 'pick', card: offer.cards[Number(key) - 1], offer: offer.id });
    }
    mouseAim() {
      return this.mouse ? this.board.world(this.mouse.x, this.mouse.y) : null;
    }
    pointerDown(e) {
      if (!this.s || this.layer) return;
      if (e.target.id === 'radar') {
        e.preventDefault();
        const r = e.target.getBoundingClientRect();
        const { x, y, w, h } = Bell.mapWindow(this.self());
        this.ping({
          x: x + (w * (e.clientX - r.left)) / r.width,
          y: y + (h * (e.clientY - r.top)) / r.height,
        });
        return;
      }
      const skill = e.target.closest('.skill');
      if (!skill && e.target.closest('button')) return;
      if (skill) {
        e.preventDefault();
        if (this.drag) return;
        const slot = Number(skill.dataset.ui.split('/')[1]);
        this.drag = { slot, id: e.pointerId, x: e.clientX, y: e.clientY, aim: null };
        skill.setPointerCapture(e.pointerId);
        return;
      }
      if (e.target !== this.board.el && !e.target.closest('#stick')) return;
      e.preventDefault();
      if (e.target === this.board.el && this.camp.at(e)) return;
      if (e.pointerType === 'mouse') {
        this.cast(e.button === 2 ? 1 : 0, this.board.world(e.clientX, e.clientY));
        return;
      }
      if (this.stick || e.clientX > innerWidth * 0.57) {
        if (e.clientX > innerWidth * 0.57) this.cast(0, this.board.world(e.clientX, e.clientY));
        return;
      }
      const el = $('#stick');
      el.setPointerCapture(e.pointerId);
      const r = el.getBoundingClientRect(),
        home = e.target.closest('#stick');
      this.stick = {
        id: e.pointerId,
        x: home ? r.x + r.width / 2 : e.clientX,
        y: home ? r.y + r.height / 2 : e.clientY,
        mx: 0,
        my: 0,
      };
      this.pointerMove(e);
      this.sendMove();
    }
    dragAim() {
      // Keep the stick direction stable as the hero runs under a held finger.
      const p = this.self(),
        d = this.drag;
      if (!p || !d?.aim) return null;
      return { x: p.x + d.aim.dx, y: p.y + d.aim.dy, slot: d.slot };
    }
    pointerMove(e) {
      if (this.layer || !this.s) return;
      const { stick, drag } = this;
      if (drag?.id === e.pointerId) {
        const x = e.clientX - drag.x,
          y = e.clientY - drag.y;
        const p = this.self(),
          r = roster[p.hero].skills[drag.slot]?.reach || 200;
        const scale = (Math.min(1, Math.hypot(x, y) / 88) * r) / Math.max(1, Math.hypot(x, y));
        drag.aim = Math.hypot(x, y) > 12 ? { dx: x * scale, dy: y * scale } : null;
        e.preventDefault();
        return;
      }
      if (stick?.id === e.pointerId) {
        const x = e.clientX - stick.x,
          y = e.clientY - stick.y;
        const f = Math.max(39, Math.hypot(x, y));
        stick.mx = x / f;
        stick.my = y / f;
        $('#stick i').style.transform = 'translate(' + stick.mx * 31 + 'px,' + stick.my * 31 + 'px)';
        if (!this.wasMoving || this.nextMove < performance.now() + 110) this.sendMove();
        e.preventDefault();
        return;
      }
      if (this.camp.painting?.id === e.pointerId) this.camp.extend(e);
      if (e.pointerType === 'mouse')
        this.mouse = e.target === this.board.el ? { x: e.clientX, y: e.clientY } : null;
    }
    pointerUp(e) {
      if (this.camp.painting?.id === e.pointerId) this.camp.painting = null;
      if (this.drag?.id === e.pointerId) {
        if (e.type === 'pointerup') this.cast(this.drag.slot, this.dragAim());
        this.drag = null;
      }
      if (this.stick?.id === e.pointerId) {
        this.stick = null;
        $('#stick i').style.transform = '';
        this.sendMove();
      }
    }
    bind() {
      addEventListener('resize', () => this.board.resize());
      for (const key of ['keydown', 'keyup']) addEventListener(key, (e) => this.key(e));
      // A tap that places a building can reveal a different control under the
      // finger before click fires. Only activate the control originally pressed.
      const pressed = new Map();
      let released;
      document.addEventListener(
        'pointerdown',
        (e) => {
          released = undefined;
          pressed.set(e.pointerId, e.target.closest('[data-ui]')?.dataset.ui || '');
          if (pressed.size > 16) pressed.delete(pressed.keys().next().value);
          this.pointerDown(e);
        },
        { passive: false }
      );
      document.addEventListener('pointermove', (e) => this.pointerMove(e), { passive: false });
      for (const k of ['pointerup', 'pointercancel']) {
        document.addEventListener(k, (e) => {
          // WebKit can use the mouse id for the click following a touch. Pair
          // the press with its own release while both still share a pointer id.
          released = e.type === 'pointerup' ? pressed.get(e.pointerId) : undefined;
          pressed.delete(e.pointerId);
          this.pointerUp(e);
        });
      }
      document.addEventListener('contextmenu', (e) => {
        if (!e.target.matches('input')) e.preventDefault();
      });
      document.addEventListener('click', (e) => {
        const button = e.target.closest('[data-ui]');
        const source = released;
        released = undefined;
        if (e.detail && source !== undefined && source !== (button?.dataset.ui || '')) return;
        if (button && !button.disabled && (!this.layer || button.closest('#pop'))) {
          if (button.matches('.skill') && e.detail > 0) return;
          this.act(button.dataset.ui);
        } else if (e.target === $('#pop')) this.close();
      });
      document.addEventListener('submit', (e) => {
        if (e.target.id !== 'entry') return;
        e.preventDefault();
        const form = new FormData(e.target);
        const op = e.submitter?.value || 'join',
          name = form.get('name').trim(),
          code = form.get('code').trim();
        if (op === 'join' && !/^\d{6}$/.test(code)) {
          $('#entry-error').textContent = '需要六位房间码';
          return;
        }
        this.sound.unlock();
        this.party.connect({ op, name, code, invite: form.get('invite'), hero: this.hero });
      });
      addEventListener('blur', () => this.stopMove());
      document.addEventListener('visibilitychange', () => {
        if (document.hidden && this.local && !this.layer) this.show('pause');
        if (!document.hidden) {
          this.last = performance.now();
          this.nextHUD = 0;
        }
      });
      addEventListener('pagehide', () => this.saveSolo());
    }
    frame(now) {
      const dt = Math.min(0.3, Math.max(0, (now - this.last) / 1000));
      this.last = now;
      if (this.s) {
        const paused = !!this.local && !!this.layer;
        if (!paused) {
          if (this.nextMove <= now) this.sendMove();
          if (this.local && this.s.result === 'run') {
            this.debt += dt;
            while (this.debt >= STEP) {
              this.local.step();
              this.debt -= STEP;
            }
            this.events(this.local.takeEvents());
            this.checkScore();
            if (now > this.savedAt) {
              this.savedAt = now + 5000;
              this.saveSolo();
            }
          }
          if (this.s.result === 'run' && !this.layer) this.sound.music(this.s.final);
        }
        if (now >= this.nextHUD) {
          this.ui.update();
          this.camp.update();
          this.nextHUD = now + 70;
        }
        this.board.paint(this.s, this.me, paused ? 0 : dt, this.dragAim(), !!this.room);
      }
      requestAnimationFrame(this.frame);
    }
  }
  load()
    .then(() => {
      Bell.app = new Game();
    })
    .catch((e) => {
      $('#splash').textContent = '加载失败，请刷新后重试。' + e.message;
      console.error(e);
    });
})();
