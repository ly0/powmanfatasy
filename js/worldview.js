'use strict';
(() => {
  const { land, regions, divideX, divideY, water, trails, bridges, pools, images, draw, sites, foliage } =
    Valley;
  const tiles = new Map(),
    patterns = [],
    tileSize = 512;
  const atlasScale = 1200 / land.w;
  let atlas;
  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  function path(c, points, fill, stroke, width = 1) {
    c.beginPath();
    c.moveTo(...points[0]);
    for (let i = 1; i < points.length; i++) c.lineTo(...points[i]);
    if (fill) {
      c.closePath();
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.lineWidth = width;
      c.strokeStyle = stroke;
      c.stroke();
    }
  }
  function paint(c, x, y, w, h, mini) {
    if (!mini && !patterns.length) {
      for (let i = 0; i < 9; i++) {
        const t = canvas(336, 336);
        t.getContext('2d').drawImage(
          images.grounds,
          418 * (i % 3) + 5,
          Math.floor(i / 3) * 418 + 5,
          408,
          408,
          0,
          0,
          336,
          336
        );
        patterns.push(c.createPattern(t, 'repeat'));
      }
    }
    c.lineJoin = c.lineCap = 'round';
    // Paint the wavy band boundaries in map coordinates so adjacent chunks join.
    for (let row = 0; row < 3; row++) {
      const top = [],
        bottom = [];
      for (let x0 = x - 16; x0 <= x + w + 32; x0 += 16) {
        top.push([x0, row ? divideY(x0, row - 1) : land.y - 1024]);
        bottom.push([x0, row === 2 ? land.bottom + 1024 : divideY(x0, row)]);
      }
      c.save();
      path(c, top.concat(bottom.reverse()));
      c.closePath();
      c.clip();
      for (let col = 0; col < 3; col++) {
        const left = [],
          right = [];
        for (let y0 = y - 16; y0 <= y + h + 32; y0 += 16) {
          left.push([col ? divideX(y0, col - 1) : land.x - 1024, y0]);
          right.push([col === 2 ? land.right + 1024 : divideX(y0, col), y0]);
        }
        const i = row * 3 + col;
        path(c, left.concat(right.reverse()), mini ? regions[i].color : patterns[i]);
      }
      c.restore();
    }
    for (const road of trails) {
      path(c, road, null, '#915d30b5', 43);
      path(c, road, null, '#f4c784', 38);
      if (!mini) {
        path(c, road, null, '#f8d398', 25);
        c.setLineDash([2, 23, 4, 51, 2, 12]);
        path(c, road, null, '#9e65387a', 4);
        c.setLineDash([]);
      }
    }
    const pond = (fill, edge, width) => {
      for (const [cx, cy, rx, ry] of pools) {
        if (cx + rx < x - 12 || cx - rx > x + w + 12 || cy + ry < y - 12 || cy - ry > y + h + 12) continue;
        c.beginPath();
        c.ellipse(cx, cy, rx, ry, 0, 0, 2 * Math.PI);
        c.fillStyle = fill;
        c.fill();
        c.strokeStyle = edge;
        c.lineWidth = width;
        c.stroke();
      }
      if (x > 1600 || x + w < 750) return;
      for (const [from, to] of [
        [land.y - 10, 0],
        [992, land.bottom + 10],
      ]) {
        if (to < y || from > y + h) continue;
        const left = [],
          right = [];
        for (let i = from; i <= to; i += 8) {
          const [a, b] = water(i);
          left.push([a, i]);
          right.push([b, i]);
        }
        const [a, b] = water(to);
        left.push([a, to]);
        right.push([b, to]);
        path(c, left.concat(right.reverse()), fill, edge, width);
      }
    };
    pond('#2badaa', '#845a35', 19);
    pond('#009696', '#72e3cb', 9);
    for (const yy of bridges) {
      const [a, b] = water(yy);
      c.fillStyle = '#57301b';
      c.fillRect(a - 19, yy - 32, b - a + 38, 64);
      for (let i = a - 16; i < b + 12; i += 13) {
        c.fillStyle = '#e8ac62';
        c.fillRect(i, yy - 27, 12, 54);
        c.fillStyle = '#ffd694';
        c.fillRect(i + 1, yy - 23, 4, 47);
      }
      for (const side of [-1, 1]) {
        const ty = yy + side * 29;
        c.fillStyle = '#a56239';
        c.fillRect(a - 20, ty - 3, b - a + 40, 7);
        for (const tx of [a - 14, b + 12]) {
          c.fillStyle = '#4f3019';
          c.fillRect(tx - 7, ty - 10, 15, 18);
          c.fillStyle = '#ffd48d';
          c.fillRect(tx - 5, ty - 9, 11, 9);
        }
      }
    }
    c.drawImage(images.valley, 0, 0, 1586, 992);
    // The northern pass connects the valley's tree line to the imperial road.
    path(
      c,
      [
        [780, -4],
        [758, 144],
      ],
      null,
      '#a37639',
      41
    );
    path(
      c,
      [
        [780, -4],
        [758, 144],
      ],
      null,
      '#f4c784',
      34
    );
    for (let i = 0; i < 9; i++) {
      c.fillStyle = '#c68a51';
      c.fillRect(771 - i * 2 + (i % 3) * 6, i * 16, 4, 2);
    }
    for (const side of [-1, 1])
      for (let i = 0; i < 4; i++)
        draw(c, i === 3 ? 'bush' : 'pine', 778 - i * 6 + side * 55, 26 + i * 39, i === 3 ? 55 : 75);
    if (!mini) {
      // A patterned fringe of trees hides the limits of the original illustration.
      for (let i = 1; i < 26; i++) {
        const xx = 61 * i;
        if (Math.abs(xx - 780) > 58 && Math.abs(xx - 1185) > 119)
          draw(c, i % 3 ? 'oak' : 'pine', xx, 36 + Math.sin(i) * 23, 104);
        if (Math.abs(xx - 502) > 64 && Math.abs(xx - 1060) > 117)
          draw(c, i % 2 ? 'oak' : 'pine', xx, 1047 + Math.sin(i) * 34, 100);
      }
      for (let i = 0; i <= 15; i++) {
        const yy = i * 65;
        if (Math.abs(yy - 511) > 84)
          for (const xx of [0, 1586]) draw(c, i % 2 ? 'oak' : 'pine', xx + Math.cos(i) * 20, yy, 119);
      }
    }
  }
  function ground(c, a, b) {
    for (let iy = Math.floor(a.y / tileSize); iy <= Math.floor(b.y / tileSize); iy++)
      for (let ix = Math.floor(a.x / tileSize); ix <= Math.floor(b.x / tileSize); ix++) {
        const key = ix + ',' + iy,
          x = ix * tileSize,
          y = iy * tileSize;
        let t = tiles.get(key);
        if (!t) {
          t = canvas(tileSize, tileSize);
          const tc = t.getContext('2d', { alpha: false });
          tc.translate(-x, -y);
          paint(tc, x, y, tileSize, tileSize, false);
        } else tiles.delete(key);
        tiles.set(key, t);
        if (tiles.size > 92) tiles.delete(tiles.keys().next().value);
        c.drawImage(t, x, y);
      }
  }
  function atlasBase() {
    if (atlas) return atlas;
    atlas = canvas(1200, 750);
    const c = atlas.getContext('2d');
    c.scale(atlasScale, atlasScale);
    c.translate(-land.x, -land.y);
    paint(c, land.x, land.y, land.w, land.h, true);
    for (const tree of foliage) if (tree.solid) draw(c, tree.kind, tree.x, tree.y, tree.w * 1.22);
    return atlas;
  }
  const pixel = (p, w, h) => ({ x: ((p.x - land.x) * w) / land.w, y: ((p.y - land.y) * h) / land.h });
  const toWorld = (x, y) => ({ x: land.x + x * land.w, y: land.y + y * land.h });
  function outlineText(c, text, x, y, size, fill = '#fff9d9') {
    c.font = '900 ' + size + 'px system-ui,sans-serif';
    c.textAlign = 'center';
    c.lineWidth = 4;
    c.lineJoin = 'round';
    c.strokeStyle = '#372b22';
    c.strokeText(text, x, y);
    c.fillStyle = fill;
    c.fillText(text, x, y);
  }
  function drawMap(canvas, s, view, ids, large = false, marker = null) {
    const c = canvas.getContext('2d'),
      w = canvas.width,
      h = canvas.height;
    c.drawImage(atlasBase(), 0, 0, w, h);
    c.fillStyle = '#26200d19';
    c.fillRect(0, 0, w, h);
    if (large) {
      for (const r of regions) {
        const x = (((r.id % 3) + 0.5) * w) / 3,
          y = ((Math.floor(r.id / 3) + 0.15) * h) / 3;
        outlineText(c, r.name, x, y, 24);
      }
    }
    for (const p of sites) {
      const { x, y } = pixel(p, w, h),
        owned = s.marks?.includes(p.id);
      if (!large && p.kind !== 'stable' && !owned) continue;
      if (large) {
        if (owned) {
          c.fillStyle = '#a3ff99';
          c.beginPath();
          c.arc(x, y, 15, 0, Math.PI * 2);
          c.fill();
        }
        draw(c, p.kind, x, y + 12, 25);
        if (p.kind === 'stable') outlineText(c, p.name, x, y + 25, 13, owned ? '#caffad' : '#fffbda');
      } else {
        c.fillStyle = owned ? '#51f5ca' : '#fff5be';
        c.fillRect(x - 2, y - 2, 5, 5);
      }
    }
    for (const a of [...s.buildings, ...s.units]) {
      if (a.enemy && !a.w && !large) continue;
      const { x, y } = pixel(a, w, h),
        own = a.owner === s.uid;
      const big = a.kind === 'hall' || (a.enemy && a.w);
      if (big && large) {
        draw(c, a.art || a.kind, x, y + 13, 36);
        if (a.kind === 'hall')
          outlineText(c, s.people?.[a.owner]?.name || '风铃镇', x, y + 29, 14, own ? '#beefff' : '#90ffd3');
        continue;
      }
      const size = big ? 11 : large ? 7 : 5;
      c.fillStyle = ids.includes(a.id) ? '#ffdc5d' : a.enemy ? '#ff4d37' : own ? '#4d9bff' : '#37ebc7';
      c.strokeStyle = '#2a251a';
      c.lineWidth = 1.5;
      if (a.w) {
        c.fillRect(x - size / 2, y - size / 2, size, size);
        c.strokeRect(x - size / 2, y - size / 2, size, size);
      } else {
        c.beginPath();
        c.arc(x, y, size * 0.58, 0, Math.PI * 2);
        c.fill();
        c.stroke();
      }
    }
    const o = pixel(view.world(0, 0), w, h);
    const rect = [o.x, o.y, (view.w / view.scale / land.w) * w, (view.h / view.scale / land.h) * h];
    c.strokeStyle = '#26190489';
    c.lineWidth = 4;
    c.strokeRect(...rect);
    c.strokeStyle = '#fff';
    c.lineWidth = 2;
    c.strokeRect(...rect);
    if (marker) {
      const p = pixel(marker, w, h);
      c.strokeStyle = '#ffe046';
      c.lineWidth = 4;
      c.beginPath();
      c.arc(p.x, p.y, large ? 20 : 7, 0, Math.PI * 2);
      c.stroke();
    }
  }
  Object.assign(Valley, { ground, drawMap, toWorld, outlineText });
})();
