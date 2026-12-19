'use strict';
(() => {
  const { W, H, images, draw, sprites, roster, heroArt, guests, beasts, clamp, distance } = Bell;
  const TAU = Math.PI * 2;
  // The order matters most when the whole party fires on one enemy.
  const groundEffects = new Set([
    'nova',
    'bloom',
    'quake',
    'spin',
    'fire',
    'ice',
    'slice',
    'dash',
    'ray',
    'iceRay',
  ]);
  const teamColors = ['#90ffce', '#74d4ff', '#ffbd70', '#e8a0ff'];
  const nameColor = (id) => teamColors[(id - 1) % 4];
  function circle(c, x, y, r, fill, line, w = 2, ry = r, start = 0, end = TAU) {
    c.beginPath();
    c.ellipse(x, y, r, ry, 0, start, end);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (line) {
      c.strokeStyle = line;
      c.lineWidth = w;
      c.stroke();
    }
  }
  function line(c, x, y, tx, ty, color, w = 2) {
    c.strokeStyle = color;
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(tx, ty);
    c.stroke();
  }
  function label(c, x, y, text, color = '#fff7d3', size = 16, weight = 800) {
    c.font = weight + ' ' + size + 'px system-ui,"PingFang SC",sans-serif';
    c.textAlign = 'center';
    c.lineJoin = 'round';
    c.strokeStyle = '#0a152c';
    c.lineWidth = 4;
    c.strokeText(text, x, y);
    c.fillStyle = color;
    c.fillText(text, x, y);
  }
  function spark(c, x, y, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(x, y - r);
    c.lineTo(x + r * 0.23, y - r * 0.2);
    c.lineTo(x + r, y);
    c.lineTo(x + r * 0.2, y + r * 0.21);
    c.lineTo(x, y + r);
    c.lineTo(x - r * 0.2, y + r * 0.21);
    c.lineTo(x - r, y);
    c.lineTo(x - r * 0.2, y - r * 0.21);
    c.fill();
  }
  const glows = new Map();
  function glow(c, x, y, r, color) {
    let im = glows.get(color);
    if (!im) {
      im = document.createElement('canvas');
      im.width = im.height = 128;
      const a = im.getContext('2d'),
        grad = a.createRadialGradient(64, 64, 0, 64, 64, 64);
      grad.addColorStop(0, color + '98');
      grad.addColorStop(0.4, color + '35');
      grad.addColorStop(1, color + '00');
      a.fillStyle = grad;
      a.fillRect(0, 0, 128, 128);
      glows.set(color, im);
    }
    c.drawImage(im, x - r, y - r, 2 * r, 2 * r);
  }
  function sigil(c, x, y, r, color, t) {
    circle(c, x, y, r, color + '17', color + 'b0', 2);
    circle(c, x, y, r - 6, null, color + '72', 1.4);
    for (let i = 0; i < 6; i++) {
      const a = (i * TAU) / 6 + t * 0.65;
      const dx = Math.cos(a),
        dy = Math.sin(a);
      circle(c, x, y, r * 0.84, null, color + '8e', 3, r * 0.84, a, a + 0.28);
      spark(c, x + dx * r, y + dy * r, 6, color);
    }
  }
  function center(c, key, p, size, flip = false, lift = 0) {
    draw(c, key, p.x, p.y + size * sprites[key].ratio * 0.5 - lift, size, flip);
  }
  function hazard(c, b, t) {
    const color = '#ff674c';
    if (b.kind === 'circle' || b.kind === 'charge' || b.kind === 'breath') {
      const k = clamp((t - b.start) / (b.until - b.start), 0, 1);
      if (b.kind === 'circle') {
        circle(c, b.x, b.y, b.r, '#ff352731', color, 3);
        circle(c, b.x, b.y, b.r * k, '#ff583340', '#ffd77b', 2);
        circle(
          c,
          b.x,
          b.y,
          b.r * 0.89,
          null,
          '#ffd77bbb',
          2,
          b.r * 0.89,
          -Math.PI / 2,
          TAU * k - Math.PI / 2
        );
        label(c, b.x, b.y + 8, '!', '#fffbbd', 28);
      } else {
        c.lineCap = 'round';
        line(c, b.x, b.y, b.tx, b.ty, '#ff805a9c', b.r * 2 + 6);
        line(c, b.x, b.y, b.tx, b.ty, '#a627429c', b.r * 2);
        line(c, b.x, b.y, b.x + (b.tx - b.x) * k, b.y + (b.ty - b.y) * k, '#ff984aac', b.r * 2);
        line(c, b.x, b.y, b.tx, b.ty, '#fff5af', 2);
        if (b.kind === 'breath') {
          c.save();
          c.translate(b.x, b.y);
          c.rotate(Math.atan2(b.ty - b.y, b.tx - b.x));
          for (let i = 0; i < 7; i++) {
            const x = i * 135 + ((k * 350) % 135);
            line(c, x - 16, -18, x, 0, '#ffe091', 4);
            line(c, x - 16, 18, x, 0, '#ffe091', 4);
          }
          c.restore();
        }
      }
      return;
    }
    glow(c, b.x, b.y, 30, '#ff5943');
    line(c, b.x, b.y, b.x - b.vx * 0.14, b.y - b.vy * 0.14, '#ff55265c', 11);
    line(c, b.x, b.y, b.x - b.vx * 0.08, b.y - b.vy * 0.08, '#fff4b1', 3);
    circle(c, b.x, b.y, b.r, '#ff5438', '#5b1627', 2);
    circle(c, b.x, b.y, b.r * 0.6, '#fff7bf');
  }
  function field(c, z, t) {
    if (z.kind === 'return' || z.kind === 'grace') return;
    if (['relic', 'owl', 'storm', 'barrage'].includes(z.kind)) {
      if (z.kind === 'owl') {
        glow(c, z.x, z.y, 50, z.color);
        center(c, 'owl', z, 50, false, 18 + Math.sin(t * 4) * 6);
      } else {
        const key = z.kind === 'relic' ? 'blades' : z.kind === 'barrage' ? 'aim' : 'star';
        for (let i = 0; i < 3; i++)
          center(
            c,
            key,
            { x: z.x + Math.cos((i * TAU) / 3 + t * 2) * 55, y: z.y + Math.sin((i * TAU) / 3 + t * 2) * 40 },
            28
          );
      }
      return;
    }
    sigil(c, z.x, z.y, z.r, z.color, t);
    // Spell silhouettes stay distinct even when four heroes share the same
    // target. Use world space trajectories, kept inside the actual radius.
    const ring = (a, r) => ({ x: z.x + r * Math.cos(a), y: z.y + r * Math.sin(a) });
    if (z.kind === 'swords') {
      for (let i = 0; i < 8; i++) {
        const a = t * 1.8 + (i * TAU) / 8,
          progress = (t * 1.72 + i * 0.51) % 1;
        const pos = ring(a, z.r * (0.92 - 0.35 * progress));
        const ahead = ring(a - 0.52, z.r * (0.96 - 0.16 * progress));
        c.save();
        c.globalAlpha = 0.85;
        line(c, pos.x, pos.y, ahead.x, ahead.y, '#91ffe890', 3);
        c.translate(pos.x, pos.y);
        c.rotate(a + Math.PI * 0.87);
        center(c, 'blades', { x: 0, y: 0 }, 43);
        c.restore();
      }
    } else if (z.kind === 'lotus' || z.kind === 'judgment') {
      for (let i = 0; i < 9; i++) {
        const u = (t * 0.9 + i * 0.31) % 1,
          a = (i * TAU) / 9 + t * 0.2;
        const p = ring(a, z.r * (0.33 + (i % 3) * 0.25)),
          y = p.y - u * 70;
        c.save();
        c.globalAlpha = Math.sin(u * Math.PI);
        if (z.kind === 'lotus') {
          line(c, p.x - 7, y, p.x + 7, y, '#a2ffd1', 4);
          line(c, p.x, y - 7, p.x, y + 7, '#a2ffd1', 4);
        } else {
          line(c, p.x, p.y, p.x + 27, p.y - 189, '#fff3a45b', 9);
          spark(c, p.x, p.y, 17, '#fffbc2');
        }
        c.restore();
      }
    } else if (z.kind === 'rockets' || z.kind === 'inferno') {
      for (let i = 0; i < 6; i++) {
        const u = (t * 1.77 + i * 0.39) % 1,
          landing = ring(i * 2.4 + t * 0.8, z.r * (i % 2 ? 0.4 : 0.75));
        const x = landing.x + 72 * (1 - u),
          y = landing.y - 208 * (1 - u);
        line(c, x, y, x + 18, y - 53, '#ff742762', 10);
        line(c, x, y, x + 11, y - 34, '#fff982', 3);
        glow(c, x, y, 32, '#ff5c36');
        circle(c, x, y, 7, '#fff7af');
      }
    } else if (z.kind === 'gravity') {
      glow(c, z.x, z.y, z.r * 0.81, '#c666ed');
      circle(c, z.x, z.y, 28, '#1b0b3f', '#df92ff', 3);
      for (let i = 0; i < 12; i++) {
        const u = (t + i / 12) % 1,
          p = ring(i * 2.4 - t * 6, z.r * (1 - u));
        spark(c, p.x, p.y, 9, '#eaccff');
      }
    } else if (z.kind === 'blizzard') {
      for (let i = 1; i <= 17; i++) {
        const p = ring(i * 4.3 + t * 1.4, z.r * (i / 18) ** 0.5);
        spark(c, p.x, p.y, 7 + Math.cos(t * 5 + i) * 4, '#a2ebff');
      }
    }
    if (z.kind === 'dome' || z.kind === 'magnet') {
      for (let i = 0; i < 4; i++) {
        const a = t * 2.7 + (i * TAU) / 4;
        circle(c, z.x, z.y, z.r, null, '#b0ffff', 8, z.r, a, a + 0.65);
      }
    }
  }
  class Board {
    constructor(canvas, radar) {
      this.el = canvas;
      this.c = canvas.getContext('2d', { alpha: false });
      this.radar = radar.getContext('2d');
      this.cam = { x: W / 2, y: H / 2 };
      this.fx = [];
      this.time = 0;
      this.shake = 0;
      this.lastRadar = 0;
      this.positions = new Map();
      this.reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.resize();
    }
    resize() {
      this.w = innerWidth;
      this.h = innerHeight;
      const dpr = Math.min(devicePixelRatio || 1, 1.75);
      this.el.width = Math.round(this.w * dpr);
      this.el.height = Math.round(this.h * dpr);
      this.dpr = dpr;
      this.scale = clamp(Math.min(this.w / 1250, this.h / 730), 0.62, 1.45);
      if (this.w < 670 && this.h > this.w) this.scale = clamp(this.w / 625, 0.55, 0.88);
      this.ww = this.w / this.scale;
      this.hh = this.h / this.scale;
    }
    follow(p) {
      // Near the edge, show more of the playable forest. Allow extra space
      // below the hero on touch screens so the controls never cover them.
      const floor = Math.min(this.hh / 2, H / 2);
      const side = Math.min(this.ww / 2, W / 2);
      const safe = Math.max(0, Math.min(this.hh * 0.44, 248 / this.scale) - (H - Bell.bounds.bottom));
      return { x: clamp(p.x, side, W - side), y: clamp(p.y, floor, H - floor + safe) };
    }
    reset(p) {
      this.fx = [];
      this.shake = 0;
      this.positions.clear();
      this.cam = this.follow(p);
    }
    world(x, y) {
      return { x: (x - this.w / 2) / this.scale + this.cam.x, y: (y - this.h / 2) / this.scale + this.cam.y };
    }
    visible(p, pad = 140) {
      return (
        Math.abs(this.cam.x - p.x) <= this.ww / 2 + pad && Math.abs(this.cam.y - p.y) <= this.hh / 2 + pad
      );
    }
    event(e, me) {
      if (!this.visible(e, 560)) return;
      if (e.type === 'hurt' && e.id === me) this.shake = 4;
      if (e.type === 'cast' && e.slot === 2 && e.id === me) this.shake = 7;
      if (e.type === 'damage' && e.by !== me && !e.heavy) return;
      const duration =
        {
          pop: 0.38,
          cast: 0.76,
          heal: 0.79,
          damage: 0.61,
          hurt: 0.68,
          bolt: 0.18,
          claw: 0.23,
          collect: 0.32,
          dash: 0.31,
          revive: 1,
          level: 0.8,
        }[e.type] || 0.45;
      if (this.fx.length > 310) this.fx.shift();
      this.fx.push({
        ...e,
        ground: groundEffects.has(e.type),
        start: this.time,
        duration,
        seed: Math.random() * TAU,
      });
    }
    // Interpolate only the display positions. The simulation snapshot stays
    // untouched for input validation, spell targets, the HUD and the next frame.
    smooth(s, dt) {
      const factor = 1 - Math.exp(-dt * 21),
        updated = new Map();
      for (const item of [s.players, s.pets, s.mobs, s.shots]) {
        for (const a of item) {
          const old = this.positions.get(a.id),
            p = { ...a };
          if (old && distance(old, a) < 135 && !a.start) {
            p.x = old.x + (a.x - old.x) * factor;
            p.y = old.y + (a.y - old.y) * factor;
          }
          updated.set(p.id, p);
        }
      }
      this.positions = updated;
    }
    terrain(s) {
      const { c, time: t, cam, ww, hh } = this;
      c.fillStyle = '#041726';
      c.fillRect(cam.x - ww / 2 - 15, cam.y - hh / 2 - 15, ww + 30, hh + 30);
      c.imageSmoothingEnabled = false;
      c.drawImage(images.glade, 0, 0, W, H);
      if (cam.y + hh / 2 > H) {
        c.save();
        c.translate(0, H * 2);
        c.scale(1, -1);
        c.drawImage(images.glade, 0, 0, W, H);
        c.fillStyle = '#05162ad8';
        c.fillRect(0, 0, W, H);
        c.restore();
      }
      c.imageSmoothingEnabled = true;
      if (s.wave >= 8) {
        c.fillStyle = s.final ? '#57082935' : '#41205f21';
        c.fillRect(0, 0, W, H);
      }
      for (let i = 0; i < 170; i++) {
        const x = (i * 919 + 57 * Math.sin(t * 0.5 + i * 2.33)) % W,
          y = (i * 413 + 45 * Math.cos(t * 0.47 + i * 0.82)) % H;
        if (!this.visible({ x, y }, 10)) continue;
        const r = 1 + 1.4 * Math.sin(i + t * 2);
        if (r > 0) {
          glow(c, x, y, 7 * r, '#ffff7a');
          circle(c, x, y, r, '#faff98');
        }
      }
      for (const d of s.drops) {
        if (!this.visible(d) || (d.until - s.t < 2 && Math.sin(t * 14) < 0)) continue;
        glow(
          c,
          d.x,
          d.y,
          d.kind === 'chest' ? 64 : 27,
          d.kind === 'chest' ? '#ffde60' : d.kind === 'crystal' ? '#83ffff' : '#ff6469'
        );
        center(
          c,
          d.kind,
          d,
          d.kind === 'chest' ? 62 : d.kind === 'crystal' ? 15 : 24,
          false,
          Math.sin(t * 3 + d.id) * 4
        );
      }
      for (const z of s.zones) if (this.visible(z, z.r + 80)) field(c, z, t);
      // Friendly flashes stay beneath enemy telegraphs. Characters are drawn
      // above both, so the edge of a safe lane remains readable under fire.
      this.fx = this.fx.filter((e) => e.start + e.duration > this.time);
      for (const e of this.fx) if (e.ground) this.particle(e);
      for (const b of s.shots) if (b.start !== undefined) hazard(c, b, s.t);
      if (s.wild && this.visible(s.wild)) {
        const p = s.wild,
          g = guests[p.index];
        glow(c, p.x, p.y, 120, '#ffcc5e');
        sigil(c, p.x, p.y, 64, '#ffde6e', t);
        center(c, g.id, p, 80, false, 8);
        label(c, p.x, p.y - 66, g.name + ' · 可招募', '#ffec85', 18);
        label(c, p.x, p.y - 90 + Math.sin(t * 4) * 4, '!', '#ffe04b', 34);
      }
    }
    actor(a, me, s) {
      const { c, time: t } = this;
      const mob = a.index !== undefined && !a.owner,
        guest = !!a.owner;
      const dead = !mob && !guest && !a.hp;
      const key = mob ? beasts[a.index].id : guest ? guests[a.index].id : heroArt(a.hero);
      const boss = mob && a.index >= 8;
      const size = mob ? a.r * (boss ? 2.35 : 2.27) : guest ? 52 : 77;
      const h = sprites[key].ratio * size,
        x = a.x,
        y = a.y,
        own = a.id === me;
      const color = mob ? '#fa6753' : guest ? '#ffffb6' : nameColor(a.id);
      const bob =
        (!mob && a.moving) || (mob && a.stun <= s.t) ? Math.abs(Math.sin((t + 0.3 * a.id) * 10)) * 4 : 0;
      const lift = dead ? 0 : bob + (a.air > s.t ? 35 + Math.sin(t * 5) * 5 : 0);
      circle(c, x, y + h * 0.39, size * 0.41, '#0011227f', null, 1, size * 0.129);
      if (guest || !mob) {
        circle(
          c,
          x,
          y + h * 0.33,
          size * 0.51,
          own ? '#32fcbe43' : null,
          color,
          own ? 3.5 : 1.5,
          size * 0.19
        );
        if (!guest && a.guard > 0) circle(c, x, y - lift, 47, '#9bfcff1c', '#b9ffffc0', 2);
        if (!guest && a.brace > s.t) {
          const angle = Math.atan2(a.by, a.bx);
          const tx = x + a.bx * 46,
            ty = y + a.by * 46;
          for (const [width, col] of [
            [19, '#72ccffa0'],
            [4, '#fff7aa'],
          ]) {
            line(c, tx - a.by * 126, ty + a.bx * 126, tx + a.by * 126, ty - a.bx * 126, col, width);
          }
          circle(c, x, y, 110, null, '#b9ebff6a', 10, 110, angle - 0.9, angle + 0.9);
        }
      } else if (boss) {
        circle(c, x, y + h * 0.33, size * 0.52, '#fa453238', '#ff5d42', 2, size * 0.18);
        glow(c, x, y, size, '#aa2555');
      }
      if (!mob && !guest && a.air > s.t) {
        glow(c, x, y + 17, 38, '#ffd764');
        for (const i of [-1, 1])
          line(c, x + i * 20, y - 18, x + i * 17, y + 25 + 7 * Math.cos(t * 22), '#ffeaa7', 6);
      }
      if (dead) {
        c.globalAlpha = 0.38;
        center(c, key, a, size);
        c.globalAlpha = 1;
        circle(c, x, y, 40, '#481f27c0', '#ff7566', 3);
        circle(c, x, y, 40, null, '#7eff9e', 5, 40, -Math.PI / 2, (a.rescue / 2.2) * TAU - Math.PI / 2);
        center(c, 'heart', a, 36);
        label(c, x, y - 49, own ? '等待救援' : '靠近救援', '#ffe08c', 18);
        return;
      }
      if (a.inv > s.t || a.flash > s.t) glow(c, x, y, size, '#faebb9');
      center(c, key, a, size, mob ? a.face > 0 : a.face < 0, lift);
      if (mob && a.stun > s.t) {
        circle(c, x, y, size * 0.5, '#84e9ff66', '#86ddff', 1);
        spark(c, x + 16 * Math.cos(t * 9), y - h * 0.55, 8, '#fffab6');
      }
      const top = y - h * 0.58 - lift - 4;
      if ((mob && a.hp < a.max && !boss) || (!mob && !guest)) {
        const w = mob ? 32 : 65;
        c.fillStyle = '#06151d';
        c.fillRect(x - w / 2 - 1, top - 5, w + 2, 7);
        c.fillStyle = mob ? '#f85738' : color;
        c.fillRect(x - w / 2, top - 4, (w * a.hp) / a.max, 5);
        if (a.guard > 0) {
          c.fillStyle = '#c2efff';
          c.fillRect(x - w / 2, top - 5, (w * a.guard) / a.max, 3);
        }
      }
      if (!mob && !guest) {
        if (own) {
          const py = top - 13 + Math.sin(t * 4) * 2;
          c.fillStyle = '#fff392';
          c.strokeStyle = '#16293b';
          c.lineWidth = 2;
          c.beginPath();
          c.moveTo(x - 8, py - 9);
          c.lineTo(x, py);
          c.lineTo(x + 8, py - 9);
          c.closePath();
          c.fill();
          c.stroke();
        } else label(c, x, top - 10, a.name, color, 15);
      }
    }
    particle(e) {
      const { c } = this;
      const u = (this.time - e.start) / e.duration,
        k = 1 - (1 - u) ** 3;
      const { x, y, tx, ty, seed, type } = e;
      const color = e.color || '#fff097',
        r = e.r || 37;
      c.save();
      c.globalAlpha = clamp(1 - u ** 2, 0, 1);
      if (['damage', 'hurt', 'heal', 'guard'].includes(type)) {
        const text = type === 'hurt' ? '−' : type === 'damage' ? '' : '+';
        if (e.amount && (type !== 'guard' || e.amount > 28)) {
          label(
            c,
            x + Math.sin(seed) * 18,
            y - 32 - 41 * k + 13 * Math.cos(seed),
            text + e.amount,
            type === 'damage'
              ? e.heavy
                ? '#ffdf5d'
                : '#fff9de'
              : type === 'hurt'
                ? '#ff866f'
                : type === 'guard'
                  ? '#77eaff'
                  : '#85ffa0',
            e.heavy || type === 'hurt' ? 22 : 15
          );
        }
        if (type !== 'damage' || u < 0.35)
          spark(c, x, y, r * 0.46 * (1 - u), type === 'hurt' ? '#ff7962' : '#fff8cc');
      } else if (type === 'bolt' || type === 'arc' || type === 'tether' || type === 'thunder') {
        const xx = type === 'thunder' ? tx - 29 : x,
          yy = type === 'thunder' ? ty - 265 : y;
        const px = xx + (tx - xx) * k,
          py = yy + (ty - yy) * k;
        line(c, xx, yy, px, py, color + '66', 12 * (1 - u) + 1);
        if (type === 'arc' || type === 'thunder') {
          let a = xx,
            b = yy;
          for (let i = 1; i < 7; i++) {
            const dx = xx + ((px - xx) * i) / 6 + (i < 6 ? Math.sin(i * 31 + seed) * 12 : 0),
              dy = yy + ((py - yy) * i) / 6 + Math.sin(i * 1.2) * 7;
            line(c, a, b, dx, dy, '#fffcd7', 3);
            a = dx;
            b = dy;
          }
        } else line(c, xx, yy, px, py, '#fffdeb', type === 'bolt' ? 2 : 4);
        glow(c, px, py, 32, color);
        spark(c, px, py, 10, color);
      } else if (['slice', 'dash', 'ray', 'iceRay'].includes(type) && tx !== undefined) {
        const a = Math.atan2(ty - y, tx - x);
        c.translate(x, y);
        c.rotate(a);
        const length = Math.hypot(tx - x, ty - y);
        if (type === 'slice') {
          const reach = length * k;
          circle(c, 0, 0, reach, null, color + '39', 24, Math.max(1, r * 1.2), -1.7, 1.7);
          circle(c, 0, 0, reach, null, color, 9, Math.max(1, r * 1.2), -1.5, 1.5);
          circle(c, 0, 0, reach + 4, null, '#ffffed', 3, Math.max(1, r * 1.2), -1.3, 1.3);
        }
        line(c, 0, 0, length, 0, color + '37', Math.min(75, r * 1.2) * (1 - u));
        for (let i = -1; i <= 1; i++) line(c, 0, 0, length * k, i * Math.min(32, r * 0.45), color, 4);
        line(c, 0, 0, length * k, 0, '#fffff1', 6 * (1 - u) + 1);
      } else if (type === 'claw') {
        for (let i = -1; i <= 1; i++) line(c, x - 16 + i * 11, y - 14, x + 8 + i * 11, y + 11, color, 3);
      } else if (type === 'cast') {
        if (e.slot === 0 && ['mage', 'pilot', 'lotus'].includes(e.hero) && u < 0.3) {
          const q = u / 0.3,
            px = x + (tx - x) * q,
            py = y + (ty - y) * q - 96 * q * (1 - q);
          glow(c, px, py, 52, e.hero === 'mage' ? '#ff8432' : color);
          center(c, { mage: 'fire', pilot: 'shell', lotus: 'lotus' }[e.hero], { x: px, y: py }, 30);
        }
        if (e.slot === 2) label(c, x, y - 80 - u * 40, roster[e.hero].skills[2].name, '#ffed88', 24);
        circle(c, x, y, 20 + 20 * k, null, color, 3 * (1 - u) + 0.5);
      } else {
        const hue = type === 'pop' ? '#ffb456' : color;
        const radius = type === 'pop' ? 36 : type === 'level' || type === 'revive' ? 77 : r;
        if (type !== 'pop') {
          circle(c, x, y, radius * k, hue + '12', hue + 'c4', 4 * (1 - u) + 0.4);
          if (type === 'fire' || type === 'quake' || type === 'ice' || type === 'spin') {
            for (let i = 0; i < 7; i++) {
              const a = (i * TAU) / 7 + u * 2 + seed;
              if (type === 'spin')
                circle(c, x, y, radius * k * 0.88, null, '#e2fff9', 6, radius * k * 0.88, a, a + 0.45);
              else {
                const dx = x + Math.cos(a) * radius * 0.68 * k,
                  dy = y + Math.sin(a) * radius * 0.68 * k;
                line(c, dx, dy, dx - 15, dy - (1 - u) * 47, hue, 8);
                glow(c, dx, dy, radius * 0.28, hue);
              }
            }
          }
        }
        for (let i = 0; i < 10; i++) {
          const angle = (i * TAU) / 10 + seed,
            reach = radius * (i % 2 ? 0.7 : 1) * k;
          const px = x + Math.cos(angle) * reach,
            py = y + Math.sin(angle) * reach - u * 20;
          spark(c, px, py, (1 - u) * 9 + 1, i % 2 ? hue : '#fff9d4');
        }
      }
      c.restore();
    }
    pointer(p, art, color, text) {
      const { c, cam, ww, hh } = this,
        dx = p.x - cam.x,
        dy = p.y - cam.y;
      if (Math.abs(dx) < ww / 2 - 18 && Math.abs(dy) < hh / 2 - 55) return;
      // Reserve the upper and lower HUD, and fan out coincident markers.
      // Rescue and rally calls are placed before ordinary teammate portraits.
      const side = ww / 2 - 56,
        top = hh / 2 - Math.min(hh * 0.3, Math.max(145, 120 / this.scale));
      const bottom = hh / 2 - Math.min(hh * 0.33, Math.max(188, 170 / this.scale));
      const a = Math.atan2(dy, dx),
        q = Math.min(side / Math.abs(dx || 0.01), (dy < 0 ? top : bottom) / Math.abs(dy || 0.01));
      let x, y;
      for (const gap of [0, 78, -78, 156, -156, 234, -234]) {
        x = cam.x + clamp(dx * q - Math.sin(a) * gap, -side, side);
        y = cam.y + clamp(dy * q + Math.cos(a) * gap, -top, bottom);
        if (this.pointers.every((other) => Math.hypot(x - other.x, y - other.y) > 70)) break;
        if (gap === -234) return;
      }
      this.pointers.push({ x, y });
      circle(c, x, y, 25, '#051828df', color, 2);
      center(c, art, { x, y }, 33);
      c.save();
      c.translate(x, y);
      c.rotate(a);
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(27, -8);
      c.lineTo(38, 0);
      c.lineTo(27, 8);
      c.fill();
      c.restore();
      label(c, x, y + 43, text.length > 5 ? text.slice(0, 4) + '…' : text, color, 15);
    }
    directions(s, me, actor) {
      this.pointers = [];
      const mates = s.players.filter((p) => p.id !== me);
      for (const p of mates) if (!p.hp) this.pointer(p, 'heart', '#ff8774', '救援');
      for (const m of s.marks) {
        if (m.until <= s.t) continue;
        const color = m.help ? '#ff8774' : '#ffe876';
        const art = m.help ? 'heart' : 'bell';
        const pulse = (this.time * 1.25) % 1;
        circle(this.c, m.x, m.y, 39 + pulse * 79, null, color, 3);
        if (!m.help) {
          draw(this.c, art, m.x, m.y - 65 + Math.sin(this.time * 5) * 5, 37);
          label(this.c, m.x, m.y - 106, '集结', color, 17);
          this.pointer(m, art, color, '集结');
        }
      }
      if (s.wild) this.pointer(s.wild, guests[s.wild.index].id, '#ffdf70', '招募');
      for (const m of s.mobs) if (m.index >= 8) this.pointer(actor(m), beasts[m.index].id, '#ff8974', '首领');
      for (const a of mates) {
        if (a.hp && !s.marks.some((m) => m.by === a.id && distance(a, m) < 130))
          this.pointer(actor(a), heroArt(a.hero), nameColor(a.id), a.name);
      }
    }
    map(s, me) {
      const c = this.radar,
        w = c.canvas.width,
        h = c.canvas.height;
      c.clearRect(0, 0, w, h);
      c.globalAlpha = 0.78;
      c.drawImage(images.glade, 0, 0, w, h);
      c.globalAlpha = 1;
      const blip = (p, r, color, stroke = '#051420') =>
        circle(c, (p.x * w) / W, (p.y * h) / H, r, color, stroke, 2);
      c.strokeStyle = '#bce8df77';
      c.lineWidth = 1.8;
      c.strokeRect(
        ((this.cam.x - this.ww / 2) * w) / W,
        ((this.cam.y - this.hh / 2) * h) / H,
        (this.ww * w) / W,
        (this.hh * h) / H
      );
      for (const p of s.mobs) blip(p, p.index >= 8 ? 9 : 3, p.index >= 8 ? '#ff583f' : '#ef8d78');
      for (const p of s.drops) if (p.kind === 'chest') blip(p, 5, '#ffb44f');
      for (const p of s.players)
        blip(p, 7, p.hp ? nameColor(p.id) : '#93223b', p.id === me ? '#ffffff' : '#091125');
      if (s.wild) blip(s.wild, 7 + Math.sin(this.time * 6) * 2, '#ffe014', '#fff9a6');
      for (const m of s.marks) {
        const color = m.help ? '#ff8774' : '#ffe876';
        blip(m, 5, color);
        circle(c, (m.x * w) / W, (m.y * h) / H, 9 + ((this.time * 18) % 12), null, color, 3);
      }
    }
    paint(s, me, dt, aim, net = false) {
      const { c, dpr, scale } = this;
      this.time += dt;
      if (net) this.smooth(s, dt);
      const actor = (a) => (net ? this.positions.get(a.id) || a : a);
      const p = actor(s.players.find((x) => x.id === me));
      const f = 1 - Math.exp(-dt * 12);
      const focus = this.follow(p);
      this.cam.x += (focus.x - this.cam.x) * f;
      this.cam.y += (focus.y - this.cam.y) * f;
      const gap = Math.min(1, dt * 13);
      this.shake *= 1 - gap;
      const shake = this.reduce ? 0 : this.shake;
      const k = dpr * scale;
      c.setTransform(
        k,
        0,
        0,
        k,
        this.el.width / 2 - this.cam.x * k + shake * Math.sin(this.time * 120),
        this.el.height / 2 - this.cam.y * k + shake * Math.sin(this.time * 110)
      );
      c.lineCap = 'round';
      this.terrain(s);
      if (aim && p.hp) {
        const self = s.players.find((a) => a.id === me),
          spec = roster[p.hero].skills[aim.slot];
        const at = Bell.aimAt(s, self, aim.slot, aim),
          r = (spec?.r || 24) * (1 + 0.12 * (p.skills.blast || 0));
        if (spec?.mode === 'line' || aim.slot === 3) {
          line(c, self.x, self.y, at.x, at.y, '#b0ffec48', r * 2);
          line(c, self.x, self.y, at.x, at.y, '#edffddda', 3);
          if (aim.slot === 1) circle(c, at.x, at.y, r, null, '#dfffee', 2);
        } else if (spec.mode === 'facing') {
          const angle = Math.atan2(at.y - self.y, at.x - self.x);
          const x = Math.cos(angle),
            y = Math.sin(angle),
            cx = self.x + x * 46,
            cy = self.y + y * 46;
          line(c, cx - y * 126, cy + x * 126, cx + y * 126, cy - x * 126, '#aefaea', 13);
        } else {
          circle(c, at.x, at.y, r, '#b0ffec2c', '#dfffee', 2);
          if (spec.mode === 'ally') {
            line(c, self.x, self.y, at.x, at.y, '#a7ffb3', 5);
            circle(c, at.x, at.y, 46, null, '#a7ffb3', 5);
            label(c, at.x, at.y + 66, at.id === me ? '自己' : at.name, '#afffc4', 17);
          }
        }
      }
      const deck = [...s.mobs, ...s.pets, ...s.players]
        .map(actor)
        .filter((a) => this.visible(a))
        .sort(
          (a, b) =>
            Number(a.id === me) - Number(b.id === me) || Number(!!a.hero) - Number(!!b.hero) || a.y - b.y
        );
      for (const a of deck) this.actor(a, me, s);
      for (const e of this.fx) if (!e.ground) this.particle(e);
      for (const b of s.shots) if (b.start === undefined) hazard(c, actor(b), s.t);
      this.directions(s, me, actor);
      if (this.lastRadar === 0 || this.time - this.lastRadar > 0.1) {
        this.map(s, me);
        this.lastRadar = this.time;
      }
    }
  }
  Object.assign(Bell, { Board, nameColor });
})();
