'use strict';
(() => {
  const {
    W,
    H,
    clamp,
    dist,
    banks,
    centerOf,
    props,
    BUILD,
    TROOPS,
    CIV,
    armorRange,
    images,
    sprites,
    draw,
    picture,
    displayName,
  } = Valley;
  const TAU = Math.PI * 2;
  function oval(c, x, y, rx, ry, fill, stroke, width = 2) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, TAU);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = width;
      c.stroke();
    }
  }
  function label(c, x, y, text, size, color) {
    c.font = '900 ' + size + 'px system-ui, sans-serif';
    c.textAlign = 'center';
    c.lineJoin = 'round';
    c.strokeStyle = '#2b1b15';
    c.lineWidth = Math.max(3, size / 4);
    c.strokeText(text, x, y);
    c.fillStyle = color;
    c.fillText(text, x, y);
  }
  function line(c, x, y, tx, ty, color, w = 1) {
    c.strokeStyle = color;
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(tx, ty);
    c.stroke();
  }
  const walkCycle = (t, i) => (t + i * 5) % 9;
  const inhabitants = [
    ['girl', 383, 461, 44, 51, 15],
    ['builder', 395, 633, 42, 18, 35],
    ['traveler', 527, 540, 46, 39, 15],
    ['sheep', 337, 717, 43, 37, 9],
    ['sheep', 237, 726, 40, 30, 7],
    ['hen', 410, 351, 23, 15, 7],
    ['hen', 451, 391, 25, 21, 11],
    ['hen', 576, 469, 26, 18, 10],
    ['hen', 927, 542, 25, 34, 15],
  ];
  // Cosmetic movement is evaluated separately from the fixed-step simulation.
  function locals(t) {
    return inhabitants.map(([kind, x, y, w, dx, dy], i) => {
      const phase = walkCycle(t * 0.7, i),
        dir = phase > 4.5 ? -1 : 1;
      const a = clamp((phase % 4.5) / 2, 0, 1),
        m = dir * (a * 2 - 1);
      return { kind, x: x + dx * m, y: y + dy * m, w, walking: a < 1, face: dir, local: true };
    });
  }
  class View {
    constructor(canvas, map) {
      this.canvas = canvas;
      this.c = canvas.getContext('2d', { alpha: false });
      this.map = map;
      this.mc = map.getContext('2d');
      this.effects = [];
      this.cam = { x: 681, y: 485, z: 1 };
      this.resize();
    }
    resize() {
      this.w = innerWidth;
      this.h = innerHeight;
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      document.documentElement.style.setProperty(
        '--hud',
        Math.max(0.61, Math.min(1, innerWidth / 1220, innerHeight / 705))
      );
      this.canvas.width = Math.round(this.w * this.dpr);
      this.canvas.height = Math.round(this.h * this.dpr);
      this.freePan = false;
      if (this.w < 700 && this.cam.z === 1 && this.cam.x === W / 2) this.cam.x = 673;
      this.clampCam();
    }
    clampCam() {
      const cam = this.cam;
      cam.z = clamp(cam.z, 1, 2.6);
      this.scale = Math.max(this.w / W, this.h / H) * cam.z;
      const dx = Math.min(W / 2, this.w / 2 / this.scale),
        dy = Math.min(H / 2, this.h / 2 / this.scale);
      const top = this.freePan ? Math.min(175, 120 / this.scale) : 0;
      const bottom = this.freePan ? Math.min(275, (this.w < 761 ? 267 : 176) / this.scale) : 0;
      cam.x = clamp(cam.x, dx, W - dx);
      cam.y = clamp(cam.y, dy - top, H - dy + bottom);
    }
    zoom(f, x = this.w / 2, y = this.h / 2) {
      const old = this.world(x, y);
      this.cam.z = clamp(this.cam.z * f, 1, 2.6);
      this.clampCam();
      const updated = this.world(x, y);
      this.cam.x += old.x - updated.x;
      this.cam.y += old.y - updated.y;
      this.clampCam();
    }
    focus(p) {
      this.freePan = false;
      this.cam.x = p.x;
      this.cam.y = p.y;
      this.clampCam();
    }
    pan(dx, dy) {
      if (!dx && !dy) return;
      this.freePan = true;
      this.cam.x += dx / this.scale;
      this.cam.y += dy / this.scale;
      this.clampCam();
    }
    world(x, y) {
      return {
        x: this.cam.x + (x - this.w * 0.5) / this.scale,
        y: this.cam.y + (y - this.h * 0.5) / this.scale,
      };
    }
    screen(p) {
      return {
        x: (p.x - this.cam.x) * this.scale + this.w * 0.5,
        y: (p.y - this.cam.y) * this.scale + this.h * 0.5,
      };
    }
    pick(g, p) {
      let best = null,
        d = Infinity;
      for (const u of g.s.units) {
        const r = TROOPS[u.kind].size;
        const n = Math.hypot(p.x - u.x, (p.y - u.y + 21) * 0.88);
        if (n < Math.max(21 / this.scale, r * 0.58) && n < d) {
          best = u;
          d = n;
        }
      }
      if (best) return best;
      return g.s.buildings
        .slice()
        .sort((a, b) => b.y - a.y)
        .find((b) => {
          const height = b.w * sprites[picture(g.s, b)].ratio;
          return (
            p.y >= b.y - height &&
            p.y < b.y + 9 &&
            Math.abs(p.x - b.x) < b.w * (p.y < b.y - height * 0.75 ? 0.33 : 0.49)
          );
        });
    }
    effect(f) {
      f.time = -(f.delay || 0);
      f.life =
        {
          attack: 0.27,
          build: 0.58,
          damage: 0.68,
          text: 1.45,
          move: 0.62,
          pulse: 0.5,
          heal: 0.83,
          aura: 0.9,
        }[f.kind] || 0.6;
      this.effects.push(f);
    }
    base(g, t) {
      const c = this.c;
      const a = this.world(0, 0),
        b = this.world(this.w, this.h);
      if (a.y < 0 || b.y > H) {
        c.fillStyle = '#173828';
        c.fillRect(0, -180, W, H + 480);
      }
      c.drawImage(images.valley, 0, 0, W, H);
      // Extend forest beyond the playable map while panning to edge plots.
      if (a.y < 0 || b.y > H) {
        const above = a.y < 0,
          edge = above ? 0 : H;
        for (let j = 0; j < 6; j++)
          for (let i = 0; i < 20; i++) {
            const yy = above ? 30 - (5 - j) * 59 : edge + 86 + j * 59;
            const xx = (i - 0.4) * 90 + (j % 2) * 48 + Math.cos(i * 4 + j) * 12;
            draw(c, (i + j) % 3 ? 'oak' : 'pine', xx, yy + Math.sin(i * 13 + j) * 14, 115);
          }
        const shade = c.createLinearGradient(0, above ? 36 : H - 85, 0, above ? -108 : H + 170);
        shade.addColorStop(0, '#09261c00');
        shade.addColorStop(1, '#041813d9');
        c.fillStyle = shade;
        c.fillRect(0, above ? -180 : H - 85, W, above ? 218 : 385);
      }
      // Reflected light on the stream.
      for (let i = 0; i < 112; i++) {
        const y = (i * 127 + t * (15 + (i % 5))) % H;
        if (y > 450 && y < 545) continue;
        const [l, r] = banks(y);
        const x = l + 24 + (r - l - 48) * ((i * 0.414) % 1),
          alpha = Math.sin(i * 4 + t * 3);
        if (alpha <= 0) continue;
        c.fillStyle = 'rgba(196,255,246,' + alpha * 0.65 + ')';
        c.fillRect(x, y, 5 + (i % 6), 2);
        if (i % 5 === 0) c.fillRect(x + 3, y - 3, 2, 8);
      }
      for (const b of g.s.buildings) {
        const w = b.w;
        const brown = b.enemy ? '#9a621e69' : '#ae812447';
        oval(c, b.x, b.y - 10, w * 0.61, w * 0.166, brown);
        oval(c, b.x, b.y - 7, w * 0.51, w * 0.117, '#49331256');
        const n = b.kind === 'hall' ? 5 : 2;
        for (let j = 0; j < n; j++) {
          const x = b.x + (j % 2 ? 3 : -4),
            y = b.y + 8 + j * 9;
          for (let i = -1; i < 2; i++) {
            c.fillStyle = '#94623277';
            c.fillRect(x + 16 * i, y + 1, 13, 7);
            c.fillStyle = i === 0 ? '#e0b67ae6' : '#efc78ace';
            c.fillRect(x + 16 * i, y, 13, 6);
          }
        }
      }
    }
    ring(obj, color = '#fff0a7') {
      const c = this.c,
        w = obj.w ? obj.w * 0.61 : 27;
      oval(c, obj.x, obj.y - (obj.w ? 11 : 2), w, w * 0.36, '#ffffbb33', '#42312294', 5);
      oval(c, obj.x, obj.y - (obj.w ? 11 : 2), w, w * 0.36, null, color, 3);
    }
    smoke(x, y, t, size = 1) {
      for (let i = 0; i < 6; i++) {
        const f = (t * 0.39 + i / 6) % 1;
        const w = Math.floor(5 + f * 13) * size;
        const a = x + Math.sin(t * 1.7 + i) * f * 6 + f * f * 21;
        const b = y - 62 * f * size;
        this.c.fillStyle = 'rgba(255,244,218,' + (0.65 - f * 0.65) + ')';
        this.c.fillRect(a - w * 0.5, b, w, w * 0.64);
        this.c.fillRect(a - w * 0.28, b - w * 0.16, w * 0.56, w);
      }
    }
    building(b, s, t, selected, hover) {
      const c = this.c,
        key = picture(s, b),
        h = sprites[key].ratio * b.w;
      if (selected || hover) this.ring(b, b.enemy ? '#ff8053' : selected ? '#91fcff' : '#fff5ac');
      if (b.kind === 'house') this.smoke(b.x - 29, b.y - h + 5, t, 0.8);
      if (key === 'hotel' || key === 'techHotel') this.smoke(b.x + 37, b.y - h, t, 0.9);
      if (b.kind === 'factory' || key === 'techHall') this.smoke(b.x - 30, b.y - h + 15, t, 1.3);
      if (key === 'camp') this.smoke(b.x + 49, b.y - h + 49, t, 1.15);
      if (hover) c.filter = 'brightness(1.12)';
      draw(c, key, b.x, b.y, b.w);
      c.filter = 'none';
      if (key === 'academy' || key === 'arcHall' || key === 'temple' || key === 'daoHall') {
        c.fillStyle = key === 'academy' || key === 'arcHall' ? '#ffd3ff' : '#b9fff1';
        for (let i = 0; i < 11; i++) {
          const f = (i * 0.39 + t * 0.28) % 1;
          c.globalAlpha = Math.sin(Math.PI * f);
          c.fillRect(b.x + Math.sin(i * 5 + t * 0.4) * b.w * 0.48, b.y - f * h, 4, 4);
        }
        c.globalAlpha = 1;
      }
      if (b.level > 1)
        for (let i = 1; i < b.level; i++) draw(c, 'star', b.x + b.w * 0.39 + (i - 2) * 18, b.y - 4, 20);
    }
    actor(a, t, selected, hover) {
      const c = this.c,
        isUnit = !!TROOPS[a.kind];
      const width = isUnit ? TROOPS[a.kind].size : a.w;
      const phase = t * (a.walking ? 15 : 3) + (a.id || a.x);
      const lift = a.walking ? Math.abs(Math.sin(phase)) * 4 : Math.sin(phase) * 0.8;
      oval(c, a.x, a.y - 1, width * 0.43, width * 0.14, '#28311854');
      if (selected || hover) this.ring(a, a.enemy ? '#ff6746' : selected ? '#8cfeff' : '#ffff91');
      const swing = this.effects.find((e) => e.kind === 'attack' && e.source === a.id);
      const leap = swing ? Math.sin((Math.PI * swing.time) / swing.life) : 0;
      c.save();
      c.translate(a.x + a.face * leap * 7, a.y - lift);
      c.rotate(a.walking ? Math.sin(phase) * 0.06 : a.face * leap * 0.15);
      if (a.ice > 0) c.filter = 'brightness(1.35) saturate(.5)';
      else if (hover) c.filter = 'brightness(1.18)';
      draw(c, a.kind, 0, 0, width, a.face < 0);
      c.restore();
      if (a.guard > 0 || a.ice > 0 || a.rapid > 0) {
        const color = a.ice > 0 ? '#68e2ff' : a.guard > 0 ? '#8abaff' : '#ffb74d';
        oval(c, a.x, a.y - 22, 33, 34, color + '44', color, 2);
      }
      if (a.weaken > 0) draw(c, 'aim', a.x + 22, a.y - 24, 19);
    }
    status(obj, s, selected, hover) {
      const c = this.c;
      const h = obj.w
        ? obj.w * sprites[picture(s, obj)].ratio
        : TROOPS[obj.kind].size * sprites[obj.kind].ratio;
      const y = Math.round(obj.y - h - 12);
      if (!obj.w || obj.hp < obj.max || selected || hover) {
        const width = obj.w ? 82 : 42,
          x = Math.round(obj.x - width / 2);
        c.fillStyle = '#2b201a';
        c.fillRect(x - 2, y, width + 4, 8);
        c.fillStyle = '#6a4535';
        c.fillRect(x, y + 2, width, 4);
        c.fillStyle = obj.enemy ? '#ff5452' : '#64eb68';
        c.fillRect(x, y + 2, Math.max(0, (width * obj.hp) / obj.max), 4);
        c.fillStyle = '#fff9';
        c.fillRect(x, y + 2, (width * obj.hp) / obj.max, 1);
        if (selected && !obj.w) {
          c.beginPath();
          c.moveTo(obj.x - 7, y - 14);
          c.lineTo(obj.x + 7, y - 14);
          c.lineTo(obj.x, y - 5);
          c.closePath();
          c.fillStyle = '#fff693';
          c.fill();
          c.strokeStyle = '#493415';
          c.lineWidth = 2;
          c.stroke();
        }
      }
      if (obj.queue?.length) {
        const job = obj.queue[0],
          p = 1 - job.left / TROOPS[job.kind].train;
        c.fillStyle = '#402616';
        c.fillRect(obj.x - 43, y + 10, 86, 9);
        c.fillStyle = '#ffd464';
        c.fillRect(obj.x - 41, y + 12, p * 82, 5);
      }
      if (hover) label(c, obj.x, y - 10, displayName(s, obj), 17, '#fff6c8');
    }
    range(b) {
      const p = centerOf(b),
        c = this.c;
      if (!['tower', 'academy', 'hall', 'hotel', 'temple'].includes(b.kind)) return;
      const r = armorRange(b);
      c.setLineDash([6, 8]);
      oval(c, p.x, p.y, r, r, '#b4ffef16', '#fff7bbad', 2);
      c.setLineDash([]);
    }
    orders(g, ids) {
      const c = this.c;
      for (const id of ids) {
        const a = g.get(id);
        if (!a || a.enemy) continue;
        if (a.rally) {
          draw(c, 'flag', a.rally.x, a.rally.y, 30);
          continue;
        }
        const o = a.order;
        if (!o || o.type === 'hold') continue;
        const b = o.type === 'attack' ? g.get(o.id) : o;
        if (!b) continue;
        c.setLineDash([6, 7]);
        let p = a;
        for (const q of a.path?.length ? a.path : [b]) {
          line(c, p.x, p.y, q.x, q.y, o.type === 'move' ? '#fffbd4b5' : '#ff7755a3', 2);
          p = q;
        }
        c.setLineDash([]);
      }
    }
    preview(build, t, s) {
      const c = this.c,
        { x, y, kind, error } = build,
        d = BUILD[kind],
        col = error ? '#ff7760' : '#9dffcf';
      c.save();
      c.strokeStyle = '#fffad85e';
      c.lineWidth = 1;
      for (let i = -5; i <= 5; i++) {
        line(c, x + i * 28, y - 168, x + i * 28, y + 84, '#fffad86b');
        line(c, x - 140, y - 56 + i * 28, x + 140, y - 56 + i * 28, '#fffad86b');
      }
      c.fillStyle = error ? '#de362691' : '#12bb8291';
      c.fillRect(x - d.w / 2, y - d.foot, d.w, d.foot);
      c.strokeStyle = col;
      c.lineWidth = 3;
      c.strokeRect(x - d.w / 2, y - d.foot, d.w, d.foot);
      c.globalAlpha = 0.76;
      draw(c, picture(s, build), x, y - 3 + Math.sin(t * 5) * 2, d.w);
      c.globalAlpha = 1;
      label(c, x, y + 26, error || '点击建造', 17, col);
      c.restore();
    }
    sites(ui) {
      const c = this.c;
      for (const p of ui.plots) {
        if (ui.preview && dist({ x: ui.preview.x, y: ui.preview.y - 45 }, p) < 86) continue;
        oval(c, p.x, p.y, 21, 21, '#274f37c7', '#fff7c2', 2.5);
        line(c, p.x - 10, p.y, p.x + 10, p.y, '#fff7c2', 5);
        line(c, p.x, p.y - 10, p.x, p.y + 10, '#fff7c2', 5);
      }
    }
    showEffect(e) {
      const c = this.c,
        { kind, x, y } = e,
        f = e.time / e.life;
      if (f < 0) return;
      c.save();
      c.globalAlpha = Math.min(1, (1 - f) * 3);
      switch (kind) {
        case 'damage':
        case 'text':
          label(c, x, y - e.offset - f * 44, e.text, e.big ? 23 : kind === 'text' ? 19 : 16, e.color);
          break;
        case 'move':
          oval(c, x, y, 12 + f * 22, 5 + f * 9, null, e.color, 4 - f * 3);
          break;
        case 'aura':
        case 'pulse':
          oval(c, x, y - 8, e.r ? e.r * f : 38, e.r ? e.r * 0.78 * f : 22, e.color + '3a', e.color, 4);
          break;
        case 'build':
        case 'heal':
          for (let i = 0; i < 13; i++) {
            const a = i * 2.4,
              r = (0.2 + 0.8 * f) * (e.r || 35);
            c.fillStyle = kind === 'heal' ? '#bcff87' : i % 2 ? '#fff5af' : '#e7b270';
            c.fillRect(
              x + Math.sin(a) * r,
              y + Math.cos(a) * r * 0.4 - f * (kind === 'heal' ? 66 : 22),
              7,
              7
            );
          }
          break;
        case 'attack': {
          const tx = e.toX,
            ty = e.toY;
          const color =
            {
              magic: '#ca7aff',
              ice: '#88f3ff',
              blades: '#73ffea',
              jade: '#60ffd4',
              cut: '#fff6cf',
              arrow: '#f0d492',
            }[e.fx] || '#ffac45';
          const k = Math.min(1, f * 1.65);
          if (e.fx === 'cut' || e.fx === 'slash') {
            const dir = x > tx ? -1 : 1;
            c.beginPath();
            c.arc(
              x,
              y,
              dist({ x, y }, { x: tx, y: ty }) * 0.79,
              (dir === 1 ? 0 : Math.PI) - 1 + f,
              (dir === 1 ? 0 : Math.PI) + 1 + f
            );
            c.strokeStyle = color;
            c.lineWidth = 6 * (1 - f);
            c.stroke();
          } else {
            const xx = x + (tx - x) * k,
              yy = y + (ty - y) * k - Math.sin(k * Math.PI) * 19;
            line(c, xx, yy, xx + (x - tx) * 0.14, yy + (y - ty) * 0.14, color, 4);
            oval(c, xx, yy, 5, 5, '#fff9dc', color);
          }
          if (f > 0.57)
            for (let i = 0; i < 6; i++) {
              const a = (i * Math.PI) / 3,
                r = 5 + 50 * (f - 0.57);
              line(
                c,
                tx + r * Math.sin(a),
                ty + r * Math.cos(a),
                tx + 1.55 * r * Math.sin(a),
                ty + 1.55 * r * Math.cos(a),
                color,
                3
              );
            }
          break;
        }
      }
      c.restore();
    }
    render(game, ui, dt) {
      const c = this.c,
        s = game.s,
        t = s.time,
        k = this.scale * this.dpr,
        { x, y } = this.cam;
      c.setTransform(k, 0, 0, k, this.canvas.width / 2 - x * k, this.canvas.height / 2 - y * k);
      c.imageSmoothingEnabled = true;
      this.base(game, t);
      this.effects = this.effects.filter((e) => (e.time += dt) < e.life);
      if (ui.ids.length === 1) {
        const b = game.get(ui.ids[0]);
        if (b?.w) this.range(b);
      }
      if (ui.preview) this.range({ ...ui.preview, foot: BUILD[ui.preview.kind].foot });
      this.orders(game, ui.ids);
      const guests = s.guests.map((a) => ({
        ...a,
        kind: ['traveler', 'girl', 'builder'][a.skin],
        local: true,
        w: 39,
      }));
      const deck = [...props, ...s.buildings, ...locals(t), ...guests, ...s.units];
      deck.sort((a, b) => a.y - b.y);
      for (const a of deck) {
        const selected = ui.ids.includes(a.id),
          hover = ui.hover === a.id;
        if (a.local || TROOPS[a.kind]) this.actor(a, t, selected, hover);
        else if (a.id) this.building(a, s, t, selected, hover);
        else {
          oval(c, a.x, a.y - 3, a.w * 0.41, a.w * 0.093, '#43361444');
          draw(c, a.kind, a.x, a.y, a.w);
        }
      }
      // Daylight changes gradually. Status indicators stay bright at dusk.
      const darkness = clamp(-Math.sin((s.time / 240 + 8 / 24) * TAU), 0, 1);
      if (darkness > 0) {
        c.fillStyle = 'rgba(31,34,102,' + darkness * 0.37 + ')';
        c.fillRect(0, 0, W, H);
        for (const b of s.buildings) {
          const glow = c.createRadialGradient(b.x, b.y - 21, 1, b.x, b.y - 21, b.w * 0.73);
          glow.addColorStop(0, 'rgba(255,195,77,' + darkness * 0.31 + ')');
          glow.addColorStop(1, '#ffb92800');
          c.fillStyle = glow;
          c.fillRect(b.x - b.w, b.y - b.w, b.w * 2, b.w * 2);
        }
      }
      for (let i = 0; i < 58; i++) {
        const px = (i * 173 + t * 10) % W,
          py = (i * 113 + t * 5 + Math.sin(i + t) * 9) % H;
        c.fillStyle = 'rgba(255,255,173,' + clamp(Math.sin(i + t * 1.4) * 0.84, 0, 1) + ')';
        c.fillRect(px, py, 3, 3);
      }
      for (const a of [...s.buildings, ...s.units])
        this.status(a, s, ui.ids.includes(a.id), ui.hover === a.id);
      for (const e of this.effects) this.showEffect(e);
      if (ui.casting && ui.aimAt) {
        const color = CIV[ui.casting].color,
          pt = ui.aimAt;
        const radius = ui.casting === 'tech' ? 115 : ui.casting === 'dao' ? 28 : 55;
        oval(c, pt.x, pt.y, radius, radius, color + '45', color, 3);
        line(c, pt.x - 10, pt.y, pt.x + 10, pt.y, '#fff', 2);
        line(c, pt.x, pt.y - 10, pt.x, pt.y + 10, '#fff', 2);
      }
      if (ui.build && ui.plots) this.sites(ui);
      if (ui.preview) this.preview(ui.preview, t, s);
      if (ui.drag?.box) {
        const b = ui.drag,
          rect = [b.start.x, b.start.y, b.end.x - b.start.x, b.end.y - b.start.y];
        c.fillStyle = '#90ffdb3a';
        c.fillRect(...rect);
        c.strokeStyle = '#dbfff1';
        c.lineWidth = 1.6 / this.scale;
        c.strokeRect(...rect);
      }
      if (!this.lastMap || performance.now() - this.lastMap > 100) {
        this.mini(s, ui.ids);
        this.lastMap = performance.now();
      }
    }
    mini(s, ids) {
      const c = this.mc,
        w = this.map.width,
        h = this.map.height;
      c.drawImage(images.valley, 0, 0, w, h);
      c.fillStyle = '#2c270d26';
      c.fillRect(0, 0, w, h);
      for (const a of [...s.buildings, ...s.units]) {
        const size = a.w ? 17 : 10,
          x = (a.x / W) * w,
          y = ((a.y - (a.foot || 0) * 0.4) / H) * h;
        c.fillStyle = ids.includes(a.id) ? '#fff584' : a.enemy ? '#ff4931' : '#529cff';
        c.strokeStyle = '#2e2217';
        c.lineWidth = 2;
        if (a.w) {
          c.fillRect(x - size / 2, y - size / 2, size, size);
          c.strokeRect(x - size / 2, y - size / 2, size, size);
        } else oval(c, x, y, 5, 5, c.fillStyle, c.strokeStyle);
      }
      const origin = this.world(0, 0);
      c.strokeStyle = '#fffbdc';
      c.lineWidth = 3;
      c.strokeRect(
        (origin.x / W) * w + 1,
        (origin.y / H) * h + 1,
        (this.w / this.scale / W) * w - 2,
        (this.h / this.scale / H) * h - 2
      );
    }
  }
  Valley.View = View;
})();
