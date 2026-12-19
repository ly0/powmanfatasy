'use strict';
(() => {
  const {
    W,
    H,
    CELL,
    HOME,
    block,
    blockKey,
    noise,
    distance,
    grid,
    occupies,
    plans,
    roster,
    draw,
    glow,
    label,
    circle,
    spark,
    nameColor,
    nightAt,
    buildCheck,
    snap,
  } = Bell;
  const N = 8,
    TILE = 24,
    SIZE = CELL * N;
  // Paint fixed-size patches at a coarse pixel scale. They contain only immutable terrain,
  // so chopping a tree or building a bridge never invalidates the grass underneath.
  const schemes = [
    ['#508951', '#569456', '#5c9b56', '#649f55', '#6ba657', '#72ac59', '#387152', '#a1c95e'],
    ['#827341', '#927942', '#9f8848', '#a6924d', '#b39a53', '#bfa45c', '#72543b', '#ffcc63'],
    ['#86bfc1', '#9fcdcc', '#abd6d2', '#b5dcd7', '#c1e1da', '#cde6de', '#689ca5', '#e3f4fd'],
    ['#66875c', '#738b60', '#7a975e', '#84a064', '#8da660', '#96ac6a', '#546e51', '#ffc2ba'],
    ['#2c7494', '#307f9e', '#378ca9', '#3897ae', '#409eb0', '#52adba', '#246984', '#8fddcf'],
    ['#657877', '#718584', '#7e9085', '#8b9786', '#979f8a', '#a4a590', '#596b6c', '#c5caac'],
  ];
  const rock = (t) => t.node === 'stone' || t.node === 'ore';
  function ground(c, t, x, y, seed) {
    const palette = schemes[t.biome],
      water = t.biome === 4;
    const r = (k) => noise(seed + k * 43, t.i, t.j);
    const base = Math.min(4, Math.max(1, Math.floor(t.height * 3 + t.soil * 1.5 + 1)));
    const rect = (dx, dy, w, h, col) => {
      c.fillStyle = col;
      c.fillRect(x + dx, y + dy, w, h);
    };
    rect(0, 0, TILE, TILE, palette[base]);
    // Slightly raised lips make the shores and rocky plateaus legible on a small display.
    const above = block(seed, t.i, t.j - 1),
      left = block(seed, t.i - 1, t.j);
    if (above.biome !== t.biome || Math.floor(above.height * 5) !== Math.floor(t.height * 5)) {
      rect(0, 0, 24, water ? 4 : 2, water ? '#235e77' : '#20443c30');
      rect(0, water ? 4 : 2, 24, 1, water ? '#b4ebd4' : '#fff5a329');
    }
    if (left.biome !== t.biome) {
      rect(0, 0, water ? 3 : 1, 24, water ? '#266a7b' : '#1341341f');
      if (water) rect(3, 3, 1, 21, '#83d6d3');
    }
    for (let k = 1; k <= 17; k++) {
      const u = Math.floor(r(k) * 20),
        v = Math.floor(r(k + 40) * 22);
      const darker = r(k + 60) < 0.5;
      rect(u, v, 1 + Math.floor(r(k + 6) * 4), water ? 1 : 2, palette[base + (darker ? -1 : 1)]);
      if (k % 5 === 0 && !water) rect(u + 1, v - 1, 1, 2, palette[base + 1]);
    }
    if (water) return;
    // A worn path and little flat stones radiate from the starting square.
    const dx = t.x - HOME.x,
      dy = t.y - HOME.y;
    if (Math.abs(dx) < 410 && Math.abs(dy) < 450) {
      for (let k = 1; k <= 48; k++) {
        const u = Math.floor(r(k + 100) * 21),
          v = Math.floor(r(k + 200) * 21);
        const a = dx + (u - 12) * 3,
          b = dy + (v - 12) * 3;
        const path = Math.min(
          Math.hypot(a, b) - 85,
          Math.abs(a + Math.sin(b / 63) * 8) - 24 + Math.max(0, Math.abs(b) - 254) * 0.37,
          Math.abs(b - 57 + Math.cos(a / 78) * 6) - 22 + Math.max(0, Math.abs(a) - 250) * 0.38
        );
        if (path < r(k + 550) * 22) {
          rect(u, v, 4, 3, '#bea665');
          rect(u, v, 4, 2, r(k + 310) < 0.3 ? '#c9b476' : '#c1ab6a');
          if (k % 5 === 0) {
            rect(u, v + 1, 3, 2, '#a49160');
            rect(u, v, 3, 2, '#d7c68c');
          }
        }
      }
    }
    for (let k = 1; k <= 4; k++) {
      const u = Math.floor(2 + r(k + 405) * 18),
        v = Math.floor(2 + r(k + 505) * 18);
      if (r(k + 245) > 0.31) {
        rect(u, v, 3, 1, palette[base - 1]);
        rect(u, v - 1, 1, 1, palette[6]);
        rect(u + 2, v - 2, 1, 2, palette[6]);
        rect(u + 1, v - 1, 1, 1, palette[7]);
        if (k === 1 && r(3) > 0.56) {
          const blossom = t.biome === 3 ? '#ffd4d4' : r(4) > 0.6 ? '#ffdc71' : '#fdf2bb';
          rect(u + 1, v - 3, 2, 2, blossom);
          rect(u + 4, v, 1, 1, blossom);
        }
      }
    }
  }
  function masonry(c, b) {
    const x = b.x - 36,
      y = b.y - 36;
    const block = (u, v, w, h, clr) => {
      c.fillStyle = clr;
      c.fillRect(x + u, y + v, w, h);
    };
    if (b.kind === 'road') {
      block(1, 1, 70, 70, '#5d4433');
      for (let i = 0; i < 6; i++) {
        block(3, 1 + i * 12, 66, 10, i % 2 ? '#af793f' : '#c98a4e');
        block(3, 2 + i * 12, 66, 2, '#f1be70');
        block(i % 2 ? 33 : 12, 7 + i * 12, 16, 1, '#926038');
        for (const u of [7, 60]) block(u, 5 + i * 12, 3, 3, '#594031');
      }
      return;
    }
    block(2, 26, 72, 48, '#082b3280');
    block(0, 3, 72, 64, '#344655');
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 3; i++) {
        const u = i * 24 + (j % 2) * 5,
          v = 24 + j * 13;
        block(u + 1, v, 22 - (i === 2 && j % 2 ? 5 : 0), 11, j % 2 ? '#8098a0' : '#617987');
        block(u + 1, v, 17, 2, '#b8c0ae');
      }
    block(0, 6, 72, 17, '#c1c3af');
    for (let i = 0; i < 3; i++) {
      block(i * 24, -6, 18, 21, '#435c72');
      block(i * 24, -9, 18, 14, b.lv === 3 ? '#ffd574' : '#bfc9b8');
      block(i * 24, -9, 18, 3, '#fff2bc');
    }
    if (b.lv >= 2) for (const u of [5, 60]) block(u, 18, 5, 46, b.lv === 3 ? '#dd9946' : '#4c5c73');
  }
  function buildingArt(s, b) {
    if (b.lv < 2 || !['hall', 'barracks', 'hotel', 'tower'].includes(b.kind)) return plans[b.kind].art;
    const owner = s.players.find((p) => p.id === b.owner) || s.players[0];
    return (
      ['dao', 'arc', 'tech'][b.civ ?? roster[owner.hero].faction] + b.kind[0].toUpperCase() + b.kind.slice(1)
    );
  }
  function building(c, s, b, t, selected, night) {
    const { x, y, kind } = b,
      base = plans[kind];
    if (selected) {
      c.fillStyle = '#ffec863b';
      c.strokeStyle = '#ffec86';
      c.lineWidth = 3;
      const d = CELL * b.span;
      c.fillRect(x - d / 2, y - d / 2, d, d);
      c.strokeRect(x - d / 2, y - d / 2, d, d);
      const reach =
        kind === 'hotel'
          ? 222
          : kind === 'mill'
            ? 420
            : kind === 'tower' || kind === 'hall'
              ? Bell.defenseRange(b)
              : 0;
      if (reach) circle(c, x, y, reach, '#6aeacf12', '#afffc3a8', 2);
    }
    if (kind === 'wall' || kind === 'road') masonry(c, b);
    else {
      const width = kind === 'hall' ? 156 : kind === 'tower' ? 65 : 136;
      const baseY = y + (kind === 'tower' ? 33 : 56),
        key = buildingArt(s, b);
      circle(c, x, baseY - 13, width * 0.5, '#1535306b', null, 1, width * 0.16);
      if (night > 0.1) glow(c, x, baseY, 105, '#ffc053');
      draw(c, key, x, baseY, width);
      if (kind === 'hotel') {
        for (let i = 0; i < b.rooms.length; i++) {
          const guest = b.rooms[i],
            dt = s.t - guest.start,
            wait = guest.end - s.t;
          const leaving = dt > wait,
            f = Math.min(dt, wait) / 2;
          if (f > 1) continue;
          const px = x + (i - 1) * 20 + (leaving ? 1 : -1) * (1 - f) * 90,
            py = baseY + 35 * (1 - f) + 4 * Math.sin(18 * f);
          draw(c, ['traveler', 'girl', 'builder'][(i + b.served) % 3], px, py, 33, !leaving);
        }
      }
      if (b.lv === 3) spark(c, x + width * 0.35, baseY - width * 0.69, 8 + Math.cos(t * 5) * 3, '#ffe267');
      const tag = base.name + ' ' + b.lv + '级';
      const topY = baseY - Bell.sprites[key].ratio * width - 9;
      const tagW = kind === 'tower' ? 68 : 94;
      c.fillStyle = '#0a232ddd';
      c.beginPath();
      c.roundRect(x - tagW / 2, topY - 16, tagW, 24, 7);
      c.fill();
      label(c, x, topY + 2, tag, b.owner ? nameColor(b.owner) : '#ffdf8e', kind === 'tower' ? 13 : 15);
      if (b.queue?.length) {
        const q = b.queue[0],
          progress = 1 - q.left / Bell.troopKinds[q.kind].time;
        c.fillStyle = '#112237';
        c.fillRect(x - 45, baseY - 6, 90, 9);
        c.fillStyle = '#ffd859';
        c.fillRect(x - 44, baseY - 5, 88 * progress, 7);
      }
    }
    if (b.hp < b.max) {
      const w = b.span * 39,
        at = y + (b.span === 2 ? 61 : 32);
      c.fillStyle = '#0b2028';
      c.fillRect(x - w / 2 - 1, at - 1, w + 2, 8);
      c.fillStyle = b.hp / b.max < 0.35 ? '#ff7861' : '#85f4b5';
      c.fillRect(x - w / 2, at, (w * b.hp) / b.max, 6);
      if (b.hp < b.max * 0.35) draw(c, 'fire', x + 19, y + 9 + Math.sin(t * 6) * 4, 32);
    }
  }
  class Landscape {
    constructor() {
      this.cache = new Map();
    }
    chunk(seed, i, j) {
      const id = blockKey(i, j);
      if (this.seed !== seed) {
        this.cache.clear();
        this.seed = seed;
      }
      let entry = this.cache.get(id);
      if (entry) return entry;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = TILE * N;
      const c = canvas.getContext('2d', { alpha: false });
      entry = { canvas, details: [] };
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const t = block(seed, i * N + x, j * N + y);
          ground(c, t, x * TILE, y * TILE, seed);
          if (t.node || t.biome === 4 || t.soil > 0.94) entry.details.push(t);
        }
      if (this.cache.size >= 48) this.cache.delete(this.cache.keys().next().value);
      this.cache.set(id, entry);
      return entry;
    }
    map(c, s, x, y, w, h) {
      if (!this.mini || this.mx !== x || this.my !== y || this.ms !== s.seed) {
        this.mx = x;
        this.my = y;
        this.ms = s.seed;
        const im = (this.mini = document.createElement('canvas'));
        im.width = W / CELL;
        im.height = H / CELL;
        const ink = im.getContext('2d');
        for (let i = 0; i < im.width; i++)
          for (let j = 0; j < im.height; j++) {
            const t = block(s.seed, x / CELL + i, y / CELL + j);
            ink.fillStyle = schemes[t.biome][t.node ? 6 : 2];
            ink.fillRect(i, j, 1, 1);
          }
      }
      c.drawImage(this.mini, 0, 0, w, h);
      c.fillStyle = '#0d27495c';
      c.fillRect(0, 0, w, h);
    }
    paint(board, s) {
      const { c, cam, ww, hh, time: t, camp } = board;
      const l = cam.x - ww / 2 - 128,
        r = cam.x + ww / 2 + 128,
        top = cam.y - hh / 2 - 128,
        bottom = cam.y + hh / 2 + 128;
      c.imageSmoothingEnabled = false;
      const pieces = [];
      for (let j = Math.floor(top / SIZE); j <= Math.floor(bottom / SIZE); j++)
        for (let i = Math.floor(l / SIZE); i <= Math.floor(r / SIZE); i++) {
          const patch = this.chunk(s.seed, i, j);
          c.drawImage(patch.canvas, i * SIZE, j * SIZE, SIZE + 0.45, SIZE + 0.45);
          pieces.push(patch.details);
        }
      c.imageSmoothingEnabled = true;
      const night = nightAt(s.t);
      for (const list of pieces)
        for (const a of list) {
          if (!board.visible(a, 96)) continue;
          const { x, y, soil, node } = a;
          if (a.biome === 4) {
            c.fillStyle = '#dbffff9e';
            c.fillRect(x + Math.sin(t * 1.7 + a.i) * 12, y + soil * 28 - 14, 4 + soil * 13, 2);
            continue;
          }
          if (!node) {
            if (soil > 0.974) {
              const px = x + 20 * Math.cos(t * 0.8 + a.i),
                py = y + 16 * Math.sin(t * 1.1 + a.j);
              glow(c, px, py, 15, '#ffff7a');
              spark(c, px, py, 2 + Math.sin(t * 3 + x), '#ffffac');
            } else draw(c, 'bush', x, y + 12, 29);
            continue;
          }
          if (s.cut[blockKey(a.i, a.j)] > s.t || s.buildings.some((b) => occupies(b, a))) continue;
          const width = (rock(a) ? 52 : node === 'pine' ? 64 : 82) * (soil * 0.27 + 0.88);
          circle(c, x, y + 22, width * 0.43, '#13372c66', null, 1, width * 0.135);
          draw(c, rock(a) ? 'stone' : node, x, y + 30, width, soil > 0.5);
          if (node === 'ore') {
            draw(c, 'gem', x + 5, y + 8, 26);
            spark(c, x + 18, y - 12, 7, '#ffe586');
          }
        }
      if (night > 0) {
        c.fillStyle = s.final ? '#411b4e' : '#0a214b';
        c.globalAlpha = night * 0.56;
        c.fillRect(l, top, r - l, bottom - top);
        c.globalAlpha = 1;
        glow(c, cam.x, cam.y, 288, '#ffe291');
      }
      for (const b of s.buildings) if (board.visible(b, 180)) building(c, s, b, t, b.id === camp.id, night);
    }
    soldier(board, u, me, s) {
      const { c, time: t, camp } = board,
        sel = camp.id === u.id,
        own = u.owner === me;
      const lift = u.moving ? Math.abs(Math.sin(t * 11)) * 4 : 0;
      circle(c, u.x, u.y + 18, 23, '#0a233860', sel ? '#ffef79' : nameColor(u.owner), sel ? 4 : 1.5, 9);
      if (u.shell > s.t) circle(c, u.x, u.y, 30, '#7affff29', '#f9d778', 2);
      draw(c, u.kind, u.x, u.y + 22 - lift, 47, u.face < 0);
      if (u.hp < u.max || sel) {
        c.fillStyle = '#0a2034';
        c.fillRect(u.x - 20, u.y - 34, 40, 6);
        c.fillStyle = nameColor(u.owner);
        c.fillRect(u.x - 19, u.y - 33, (38 * u.hp) / u.max, 4);
      }
      if (u.points && own) {
        circle(c, u.x + 20, u.y - 25, 11, '#f3b844', '#623518', 2);
        label(c, u.x + 20, u.y - 19, '+', '#fff9cd', 17);
      }
      if (sel) {
        label(c, u.x, u.y - 41, Bell.troopKinds[u.kind].name + ' ' + u.lv + '级', '#ffeb94', 15);
        if (u.post) {
          circle(c, u.post.x, u.post.y, 34, '#ffe87a36', '#ffe87a', 2);
          draw(c, 'flag', u.post.x, u.post.y, 36);
        }
      }
    }
    preview(board, s, me, camp) {
      const { c, cam, ww, hh } = board;
      if (camp.walk) {
        const { x, y } = camp.walk;
        c.save();
        c.setLineDash([7, 12]);
        c.lineDashOffset = -board.time * 42;
        c.lineWidth = 4;
        c.strokeStyle = '#ffe586bd';
        c.beginPath();
        c.moveTo(me.x, me.y);
        c.lineTo(x, y);
        c.stroke();
        c.restore();
        circle(c, x, y, 38, '#fff4af22', '#ffe586', 3);
        label(c, x, y - 48, '采集', '#ffe586', 17);
      }
      const kind = camp.plan;
      if (!kind) return;
      const { span } = plans[kind],
        w = span * CELL;
      const { i, j } = grid({ x: cam.x - ww / 2, y: cam.y - hh / 2 });
      c.fillStyle = '#0b253a30';
      c.fillRect(cam.x - ww / 2 - 10, cam.y - hh / 2 - 10, ww + 20, hh + 20);
      c.strokeStyle = '#fff6c141';
      c.lineWidth = 1;
      c.beginPath();
      for (let x = i * CELL; x <= cam.x + ww / 2; x += CELL) {
        c.moveTo(x, cam.y - hh / 2);
        c.lineTo(x, cam.y + hh / 2);
      }
      for (let y = j * CELL; y <= cam.y + hh / 2; y += CELL) {
        c.moveTo(cam.x - ww / 2, y);
        c.lineTo(cam.x + ww / 2, y);
      }
      c.stroke();
      circle(c, me.x, me.y, 565, null, '#a1f9d7a3', 2);
      const p = camp.a.mouseAim();
      for (const [dx, dy] of [
        [-216, 0],
        [216, 0],
        [-144, 144],
        [144, 144],
        [0, 216],
        [0, -216],
      ]) {
        const a = snap({ x: HOME.x + dx, y: HOME.y + dy }, span);
        if (
          !board.visible(a) ||
          distance(a, me) > 565 ||
          (p && distance(p, a) < w * 0.87) ||
          buildCheck(s, me, kind, a)
        )
          continue;
        c.fillStyle = '#a3ffbc22';
        c.fillRect(a.x - w / 2 + 4, a.y - w / 2 + 4, w - 8, w - 8);
        circle(c, a.x, a.y, 18, '#133a37b0', '#aaffb3', 2);
        label(c, a.x, a.y + 9, '+', '#b2ffbd', 28);
      }
      if (!p) return;
      const a = snap(p, span),
        why = buildCheck(s, me, kind, a);
      c.fillStyle = why ? '#ff383c75' : '#49ffc079';
      c.strokeStyle = why ? '#ff8660' : '#b4ffbd';
      c.lineWidth = 3;
      c.fillRect(a.x - w / 2, a.y - w / 2, w, w);
      c.strokeRect(a.x - w / 2, a.y - w / 2, w, w);
      c.globalAlpha = 0.72;
      if (kind === 'road' || kind === 'wall') masonry(c, { ...a, kind, lv: 1 });
      else draw(c, plans[kind].art, a.x, a.y + w * 0.42, kind === 'tower' ? 51 : w * 0.89);
      c.globalAlpha = 1;
      if (why) label(c, a.x, a.y + w / 2 + 24, why, '#ffb59c', 18);
    }
  }
  Object.assign(Bell, { Landscape, buildingArt });
})();
