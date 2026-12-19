'use strict';
(() => {
  const { Game, View, Interface, loadArt, $, BUILD, CIV, buildOrder, quests, clamp, dist } = Valley;
  const KEY = 'powman.valley.v1.';
  const read = (key) => {
    try {
      return localStorage.getItem(KEY + key);
    } catch {
      return null;
    }
  };
  const write = (key, val) => {
    try {
      localStorage.setItem(KEY + key, val);
      return true;
    } catch {
      return false;
    }
  };
  const STEP = 1 / 30;
  class AudioFX {
    unlock() {
      try {
        if (!this.c) this.c = new AudioContext();
        if (this.c.state === 'suspended') this.c.resume().catch(() => {});
      } catch {}
    }
    play(key) {
      const c = this.c;
      if (!c || c.state !== 'running') return;
      const notes = {
        click: [460],
        coin: [988, 1319],
        build: [175, 220, 330],
        ready: [392, 523, 784],
        order: [540, 420],
        hire: [240, 360],
        learn: [523, 660, 784, 1047],
        spell: [659, 988, 1318],
        alarm: [220, 165, 147],
        victory: [523, 659, 784, 1046, 784, 1046],
        select: [660],
      }[key] || [392];
      notes.forEach((n, i) => {
        const node = c.createOscillator(),
          gain = c.createGain(),
          t = c.currentTime + i * 0.071;
        node.type = 'triangle';
        node.frequency.value = n;
        node.connect(gain);
        gain.connect(c.destination);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.075, t + 0.009);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.155);
        node.start(t);
        node.stop(t + 0.16);
      });
    }
  }

  class App {
    constructor() {
      this.ui = {
        ids: [],
        hover: 0,
        modal: '',
        build: '',
        preview: null,
        rally: 0,
        speed: 1,
        paused: false,
        fold: false,
        muted: read('mute') === 'yes',
        storage: write('storage', 'ok'),
        hasSave: !!read('manual'),
      };
      this.view = new View($('#world'), $('#mini'));
      this.hud = new Interface();
      this.keys = new Set();
      this.audio = new AudioFX();
      this.restore('auto');
      this.events();
      this.live = new Valley.Live(this);
      this.refresh();
      this.last = performance.now();
      this.debt = 0;
      this.nextHud = 0;
      this.nextSave = this.last + 5000;
      requestAnimationFrame((t) => this.frame(t));
    }
    restore(slot) {
      let game;
      try {
        game = new Game(slot && JSON.parse(read(slot)));
      } catch {
        if (slot === 'manual') {
          this.toast('存档损坏，保留当前游戏', true);
          return;
        }
        game = new Game();
      }
      this.g = game;
      game.on = (event, data) => {
        if (event === 'sound') this.sfx(data);
        if (event === 'effect') this.view.effect(data);
        if (event === 'notice') this.toast(data.msg, data.bad);
        if (event === 'reward') this.toast('任务完成　+' + data + ' 金币');
      };
      this.clear();
      this.modal('');
      this.view.effects.length = 0;
      this.view.cam.z = 1;
      this.centerHome();
      this.ui.speed = 1;
      this.ui.paused = false;
    }
    centerHome() {
      this.ui.follow = false;
      this.view.cam.z = 1;
      this.view.focus(this.g.s.uid === 1 ? { x: this.view.w < 761 ? 673 : 793, y: 496 } : this.g.home());
    }
    save(manual = false) {
      if (this.g.s.online) return;
      const ok = write(manual ? 'manual' : 'auto', this.g.snapshot());
      if (manual) {
        this.ui.hasSave = ok || this.ui.hasSave;
        this.toast(ok ? '进度已保存' : '此浏览器无法保存进度', !ok);
      }
      this.ui.storage = ok;
    }
    toast(message, bad = false) {
      const d = document.createElement('div'),
        parent = $('#messages');
      if (parent.lastElementChild?.textContent === message) return;
      d.className = 'toast' + (bad ? ' bad' : '');
      d.textContent = message;
      if (parent.childElementCount >= 1) parent.firstChild.remove();
      parent.appendChild(d);
      setTimeout(() => d.remove(), 2350);
    }
    sfx(k) {
      if (!this.ui.muted) this.audio.play(k);
    }
    frame(t) {
      const dt = Math.max(0, Math.min(0.15, (t - this.last) / 1000));
      this.last = t;
      const { ui, g, view } = this;
      if (!document.hidden) {
        if (!ui.modal) {
          const held = (a, b) => Number(this.keys.has(a)) - Number(this.keys.has(b));
          view.pan(held('d', 'a') * dt * 540, held('s', 'w') * dt * 540);
        }
        if (g.s.online) this.live.animate(t);
        else if (!ui.paused && !ui.modal) {
          this.debt += dt * ui.speed;
          while (this.debt >= STEP) {
            g.tick(STEP);
            this.debt -= STEP;
          }
        }
        if (t >= this.nextHud && (!ui.modal || g.s.online)) {
          this.refresh();
          this.nextHud = t + 120;
        }
        if (this.pointer && !ui.modal && !ui.drag) this.aim(this.pointer);
        if (ui.follow && !ui.modal) {
          const leader = g.get(ui.ids[0]);
          if (view.freePan || !g.own(leader) || leader.w) ui.follow = false;
          else view.focus(leader);
        }
        if (!ui.modal || this.redraw) {
          const elapsed = Math.min(1, (t - (this.drawnAt ?? t)) / 1000);
          view.render(g, ui, g.s.online ? elapsed : ui.modal ? 0 : dt);
          this.drawnAt = t;
          this.redraw = false;
        }
        if (t >= this.nextSave) {
          this.save();
          this.nextSave = t + 5000;
        }
      }
      requestAnimationFrame((now) => this.frame(now));
    }
    refresh() {
      this.redraw = true;
      const { ui, g } = this;
      ui.ids = ui.ids.filter((id) => g.get(id));
      if (ui.rally && !g.get(ui.rally)) ui.rally = 0;
      if (ui.casting && (ui.casting !== g.s.main || !g.find(CIV[ui.casting].building))) ui.casting = '';
      if (ui.build && ui.siteRevision !== g.nav.revision) {
        ui.plots = g.plots(ui.build);
        ui.siteRevision = g.nav.revision;
        ui.preview = null;
      }
      if (['career', 'sell'].includes(ui.modal) && !ui.ids.length) this.modal('');
      if (g.s.result === 'loss' && !['result', 'join'].includes(ui.modal)) this.modal('result');
      this.hud.refresh(this);
    }
    clear() {
      Object.assign(this.ui, {
        ids: [],
        build: '',
        preview: null,
        rally: 0,
        drag: null,
        follow: false,
        hover: 0,
        casting: '',
        aimAt: null,
      });
      $('#tooltip').hidden = true;
    }
    modal(name) {
      this.ui.modal = name;
      this.ui.hover = 0;
      this.ui.aimAt = null;
      this.ui.preview = null;
      this.keys.clear();
      this.pointer = null;
      $('#tooltip').hidden = true;
    }
    select(objects, focus = false) {
      this.clear();
      this.ui.ids = objects.map((o) => o.id);
      if (focus && objects.length) this.view.focus(objects[0]);
      this.sfx('select');
      this.refresh();
    }
    startBuild(kind) {
      const { g, ui } = this,
        d = BUILD[kind];
      this.modal('');
      this.clear();
      if (!d?.g || (d.civ && !g.s.civ[d.civ])) return;
      if (g.missing(d)) return this.toast(g.missing(d), true);
      ui.build = kind;
      ui.siteRevision = -1;
    }
    aim(p) {
      const { view, g, ui } = this;
      const point = view.world(p.x, p.y);
      if (ui.build) {
        const anchor = ui.plots?.find((p) => dist(p, point) < 29) || point;
        const x = Math.round(anchor.x),
          y = Math.round(anchor.y + BUILD[ui.build].foot * 0.66);
        if (ui.preview?.px !== x || ui.preview?.py !== y) {
          const pos = g.snap(ui.build, x, y);
          ui.preview = { kind: ui.build, px: x, py: y, ...pos };
        }
      }
      ui.aimAt = ui.casting ? point : null;
      const obj = ui.build || ui.rally ? null : view.pick(g, point);
      ui.hover = obj?.id || 0;
      view.canvas.style.cursor =
        ui.build || ui.rally || ui.casting
          ? 'crosshair'
          : obj
            ? 'pointer'
            : ui.ids.length
              ? 'crosshair'
              : 'default';
    }
    command(units, target) {
      if (!units.length) return this.toast('先在兵营训练士兵', true);
      if (this.g.s.online) {
        if (!this.live.order(units, target)) return;
      } else this.g.order(units, target);
      if (target !== 'hold')
        this.view.effect({
          kind: 'move',
          x: target.x,
          y: target.y,
          color: target.enemy ? '#ff6746' : '#fff6a5',
        });
      this.sfx('order');
    }
    point(p, right = false, shift = false) {
      const { g, ui, view } = this,
        loc = view.world(p.x, p.y);
      if (ui.casting) {
        const team = g.allies.filter((a) => ui.ids.includes(a.id));
        const target = ui.casting === 'dao' ? view.pick(g, loc) || loc : loc;
        if (
          right ||
          (g.s.online
            ? this.live.send({
                op: 'invoke',
                kind: ui.casting,
                id: target.id,
                ...loc,
                ids: team.map((a) => a.id),
              })
            : g.invoke(ui.casting, target, team))
        ) {
          ui.casting = '';
          ui.aimAt = null;
        }
        return;
      }
      if (ui.build) {
        if (right) {
          this.clear();
          return;
        }
        this.aim(p);
        const { kind, x, y } = ui.preview;
        if (g.s.online) {
          if (ui.preview.error) return this.toast(ui.preview.error, true);
          this.live.send({ op: 'place', kind, x, y }, (ack) => {
            const placed = g.get(ack.id);
            if (!shift && placed && ui.build === kind) this.select([placed]);
          });
          return;
        }
        const b = g.place(kind, x, y);
        if (b && !shift) this.select([b]);
        return;
      }
      if (ui.rally) {
        const b = g.get(ui.rally);
        if (!right && b) {
          if (g.s.online) this.live.send({ op: 'rally', id: b.id, ...loc });
          else b.rally = g.nav.nearest(loc.x, loc.y);
        }
        ui.rally = 0;
        return;
      }
      const obj = view.pick(g, loc),
        units = ui.ids.map((id) => g.get(id)).filter((o) => g.own(o) && !o.w);
      if (units.length && (right || !obj || obj.enemy || obj.site)) {
        this.command(units, obj?.enemy ? obj : obj?.site ? { x: obj.x, y: obj.y + 37 } : loc);
        return;
      }
      if (!obj || right) {
        this.clear();
        return;
      }
      if (shift && g.own(obj) && !obj.w)
        this.select(units.includes(obj) ? units.filter((u) => u !== obj) : units.concat(obj));
      else this.select([obj]);
    }
    quest() {
      const g = this.g,
        q = quests[g.s.quest];
      switch (q?.key) {
        case 'hotel':
        case 'barracks':
          this.startBuild(q.key);
          break;
        case 'checkout':
          if (g.find('hotel')) {
            this.select([g.find('hotel')], true);
            this.toast('等候旅客退房，房费自动入账');
          } else this.startBuild('hotel');
          break;
        case 'hire':
          g.find('barracks') ? this.select([g.find('barracks')], true) : this.startBuild('barracks');
          break;
        case 'learn': {
          const u = g.allies.find((u) => u.points);
          if (u) this.select([u], true);
          else this.toast('在兵营招募一名士兵');
          break;
        }
        case 'special':
          this.startBuild(CIV[g.s.main].building);
          break;
        case 'conquer':
          if (g.nearestCamp()) this.select([g.nearestCamp()], true);
          break;
        default:
          this.modal('civ');
      }
    }
    act(command) {
      const { ui, g, view } = this,
        s = g.s;
      const [key, id] = command.split('/'),
        n = Number(id);
      const obj = g.get(ui.ids[0]),
        units = ui.ids.map((i) => g.get(i)).filter((o) => g.own(o) && !o.w);
      // A unit or building can disappear between pointer down and pointer up.
      if (!obj && ['career', 'auto', 'hold', 'rate', 'rally', 'assault', 'sell'].includes(key)) {
        this.refresh();
        return;
      }
      $('#tooltip').hidden = true;
      this.sfx('click');
      if (this.live.action(key, id, obj, units)) return;
      switch (key) {
        case 'home':
          this.centerHome();
          break;
        case 'plus':
        case 'minus':
          view.zoom(key === 'plus' ? 1.23 : 1 / 1.23);
          break;
        case 'pause':
          ui.paused = !ui.paused;
          break;
        case 'speed':
          ui.speed = (ui.speed % 3) + 1;
          break;
        case 'menu':
        case 'civ':
        case 'help':
        case 'sell':
        case 'restart':
        case 'load':
        case 'career':
          this.modal(key);
          break;
        case 'retrain':
          if (g.retrain(obj, id)) this.modal('');
          break;
        case 'close':
          if (ui.modal === 'join') this.live.leave();
          else if (ui.modal !== 'result') this.modal('');
          break;
        case 'clear':
          this.clear();
          break;
        case 'reset':
          this.restore();
          this.save();
          break;
        case 'save':
          this.save(true);
          break;
        case 'sound':
          ui.muted = !ui.muted;
          write('mute', ui.muted ? 'yes' : 'no');
          break;
        case 'confirm':
          if (ui.modal === 'sell') {
            g.raze(obj, true);
            this.clear();
          } else if (ui.modal === 'load') this.restore('manual');
          else if (ui.modal === 'restart') this.restore();
          this.modal('');
          this.save();
          break;
        case 'research':
          g.research(id);
          break;
        case 'main':
          g.setMain(id);
          this.toast('主修已切换为' + CIV[id].name);
          break;
        case 'ability':
          if (s.main && g.find(CIV[s.main].building) && !(s.abilityLeft > 0)) {
            ui.build = '';
            ui.rally = 0;
            ui.preview = null;
            ui.casting = ui.casting ? '' : s.main;
          }
          break;
        case 'power':
          if (g.power(id)) this.modal('');
          break;
        case 'goto':
          if (!g.get(n)) break;
          this.modal('');
          this.select([g.get(n)], true);
          break;
        case 'all':
          if (g.allies.length) {
            this.select(g.allies);
            const visible = g.allies.some((u) => {
              const p = view.screen(u);
              return p.x > 0 && p.x < view.w && p.y > 75 && p.y < view.h - 100;
            });
            if (!visible) view.focus(g.allies[0]);
          } else if (g.find('barracks')) this.select([g.find('barracks')], true);
          else this.startBuild('barracks');
          break;
        case 'attack':
          if (g.nearestCamp(units[0])) {
            const target = g.nearestCamp(units[0]);
            this.command(units, target);
            ui.follow = false;
            view.focus({ x: target.x - 110, y: target.y + 58 });
          }
          break;
        case 'assault':
          if (g.allies.length) this.select(g.allies);
          this.command(g.allies, obj);
          break;
        case 'retreat':
          this.command(units, g.home());
          this.centerHome();
          break;
        case 'hold':
          if (units.length === 1 && obj.order?.type === 'hold') obj.order = null;
          else this.command(units, 'hold');
          break;
        case 'pick':
          if (g.get(n)) this.select([g.get(n)], true);
          break;
        case 'camp':
          if (g.find('camp')) this.select([g.find('camp')], true);
          break;
        case 'quest':
          this.quest();
          break;
        case 'fold':
          ui.fold = !ui.fold;
          break;
        case 'build':
          this.startBuild(id);
          break;
        case 'upgrade':
          g.upgrade(obj);
          break;
        case 'repair':
          g.repair(obj);
          break;
        case 'rate':
          obj.rate = n;
          break;
        case 'rally':
          ui.rally = obj.id;
          break;
        case 'train':
          g.train(obj, id);
          break;
        case 'cancel':
          g.cancel(obj, n);
          break;
        case 'skill':
          if (obj?.skills?.includes(n)) g.cast(obj, n);
          else if (obj?.skills) g.learn(obj, n);
          break;
        case 'auto':
          obj.auto = !obj.auto;
          break;
        case 'atlas':
          ui.marker = obj && (obj.site || obj.enemy || obj.kind === 'hall') ? obj : null;
          this.modal('atlas');
          break;
        case 'look': {
          const target = ui.marker;
          if (!target) break;
          this.modal('');
          ui.follow = false;
          view.focus(target);
          if (target.id && !units.length && g.get(target.id)) this.select([g.get(target.id)]);
          break;
        }
        case 'march': {
          const target = ui.modal === 'atlas' ? ui.marker : obj;
          if (!target) break;
          const group = units.length ? units : g.allies;
          this.modal('');
          this.select(group);
          this.command(group, target.enemy ? target : { x: target.x, y: target.y + (target.id ? 40 : 0) });
          if (group.length) {
            view.focus(group[0]);
            ui.follow = true;
          }
          break;
        }
        case 'transit': {
          const group = units.length ? units : g.allies;
          if (g.transit(n, group)) {
            this.modal('');
            this.select(group, true);
          }
          break;
        }
        case 'follow':
          if (units.length) {
            ui.follow = !ui.follow;
            if (ui.follow) view.focus(units[0]);
          }
          break;
      }
      this.refresh();
    }
    hotkey(e) {
      const ui = this.ui,
        key = e.key.toLowerCase();
      if (e.target.matches?.('input,textarea,[contenteditable]') && key !== 'escape') return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.key === 'Tab') return;
      if (key === 'escape') {
        this.act(ui.modal ? 'close' : ui.build || ui.rally || ui.ids.length || ui.casting ? 'clear' : 'menu');
        return;
      }
      if (ui.modal) {
        if ((key === 'c' && ui.modal === 'civ') || (key === 'm' && ui.modal === 'atlas')) this.act('close');
        return;
      }
      this.keys.add(key);
      const cmd = {
        ' ': 'pause',
        t: 'speed',
        c: 'civ',
        g: 'all',
        h: 'home',
        m: 'atlas',
        f: 'follow',
        r: 'ability',
        '+': 'plus',
        '=': 'plus',
        '-': 'minus',
        q: 'skill/0',
        e: 'skill/1',
        '?': 'help',
      }[key];
      if (cmd) {
        e.preventDefault();
        this.act(cmd);
      }
      const list = buildOrder.filter((k) => !BUILD[k].civ || this.g.s.civ[BUILD[k].civ]);
      if (/^[1-8]$/.test(key) && list[Number(key) - 1]) this.act('build/' + list[Number(key) - 1]);
    }
    events() {
      const { view, ui } = this,
        c = view.canvas,
        mini = view.map,
        tip = $('#tooltip');
      const points = new Map();
      const xy = (e) => ({ x: e.clientX, y: e.clientY });
      window.addEventListener('resize', () => {
        view.resize();
        tip.hidden = true;
        this.refresh();
      });
      window.addEventListener('pagehide', () => this.save());
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.save();
        this.last = performance.now();
      });
      window.addEventListener('blur', () => {
        this.keys.clear();
        this.pointer = null;
        ui.drag = null;
        points.clear();
      });
      document.addEventListener('keydown', (e) => this.hotkey(e));
      document.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
      document.addEventListener('pointerdown', () => this.audio.unlock(), { once: true });
      document.addEventListener('click', (e) => {
        if (e.target.id === 'atlas-map') {
          const r = e.target.getBoundingClientRect();
          const p = Valley.toWorld((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
          const markers = [
            ...Valley.sites,
            ...this.g.s.buildings.filter((b) => b.enemy || b.kind === 'hall'),
          ];
          ui.marker =
            markers
              .filter((a) => dist(a, p) < Math.max(146, (Valley.land.w * 13) / r.width))
              .sort((a, b) => dist(a, p) - dist(b, p))[0] || p;
          this.refresh();
          return;
        }
        const b = e.target.closest('[data-act]');
        if (b && !b.disabled && (!ui.modal || b.closest('#modal'))) this.act(b.dataset.act);
        else if (e.target === $('#modal')) this.act('close');
      });
      document.addEventListener('pointermove', (e) => {
        const el = e.target.closest('[data-tip]');
        if (!el || e.pointerType === 'touch' || el.disabled) {
          tip.hidden = true;
          return;
        }
        tip.hidden = false;
        tip.textContent = el.dataset.tip;
        tip.style.left = clamp(e.clientX + 13, 8, innerWidth - tip.offsetWidth - 10) + 'px';
        tip.style.top =
          (e.clientY > innerHeight * 0.54 ? e.clientY - tip.offsetHeight - 16 : e.clientY + 20) + 'px';
      });
      document.addEventListener('contextmenu', (e) => e.preventDefault());
      c.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          view.zoom(Math.exp(-e.deltaY * 0.0017), e.clientX, e.clientY);
        },
        { passive: false }
      );
      c.addEventListener('pointerdown', (e) => {
        if (ui.modal) return;
        const p = xy(e);
        points.set(e.pointerId, p);
        c.setPointerCapture(e.pointerId);
        if (points.size > 1) {
          ui.drag = null;
          return;
        }
        ui.drag = {
          from: p,
          last: p,
          start: view.world(p.x, p.y),
          pan: e.button !== 0 || e.pointerType === 'touch' || !!ui.build,
          right: e.button === 2,
        };
      });
      c.addEventListener('pointermove', (e) => {
        const p = xy(e);
        if (points.size >= 2 && points.has(e.pointerId)) {
          const before = dist(...points.values());
          points.set(e.pointerId, p);
          const [a, b] = points.values();
          if (before > 5) view.zoom(dist(a, b) / before, (a.x + b.x) / 2, (a.y + b.y) / 2);
          return;
        }
        if (points.has(e.pointerId)) points.set(e.pointerId, p);
        const d = ui.drag;
        if (d) {
          if (dist(d.from, p) > 6) d.moved = true;
          if (d.moved && d.pan) view.pan(d.last.x - p.x, d.last.y - p.y);
          else if (d.moved) {
            d.box = true;
            d.end = view.world(p.x, p.y);
          }
          d.last = p;
        } else if (e.pointerType !== 'touch') this.pointer = p;
      });
      c.addEventListener('pointerleave', () => {
        this.pointer = null;
        ui.hover = 0;
        ui.preview = null;
        ui.aimAt = null;
      });
      c.addEventListener('pointerup', (e) => {
        points.delete(e.pointerId);
        const d = ui.drag;
        ui.drag = null;
        if (!d || ui.modal) return;
        if (d.box) {
          const a = d.start,
            b = d.end;
          const units = this.g.allies.filter(
            (u) => (u.x - a.x) * (u.x - b.x) <= 0 && (u.y - 19 - a.y) * (u.y - 19 - b.y) <= 0
          );
          if (e.shiftKey)
            for (const u of this.g.allies) if (ui.ids.includes(u.id) && !units.includes(u)) units.push(u);
          this.select(units);
        } else if (!d.moved) this.point(xy(e), d.right, e.shiftKey);
        this.refresh();
      });
      c.addEventListener('pointercancel', (e) => {
        points.delete(e.pointerId);
        ui.drag = null;
      });
      const jump = (e) => {
        const r = mini.getBoundingClientRect();
        ui.follow = false;
        view.focus(Valley.toWorld((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height));
      };
      mini.addEventListener('pointerdown', (e) => {
        mini.setPointerCapture(e.pointerId);
        jump(e);
      });
      mini.addEventListener('pointermove', (e) => {
        if (mini.hasPointerCapture(e.pointerId)) jump(e);
      });
    }
  }
  loadArt()
    .then(() => {
      Valley.app = new App();
      $('#loading').hidden = true;
    })
    .catch((error) => {
      $('#loading').textContent = error.message;
      console.error(error);
    });
})();
