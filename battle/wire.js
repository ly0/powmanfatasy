'use strict';
(() => {
  // Named fields are convenient for simulation, ordered rows cost much less
  // for the many frequently moving enemies. The wire never includes inputs.
  const mobKeys = ['id', 'index', 'x', 'y', 'hp', 'max', 'face', 'flash', 'stun', 'slow', 'raid'];
  const tileKeys = ['id', 'kind', 'owner', 'x', 'y', 'hp', 'max', 'lv'];
  const round = (n) => Math.round(n * 100) / 100;
  function snapshot(s) {
    const mobs = s.mobs.map((m) => mobKeys.map((k) => round(m[k] || 0)));
    const buildings = s.buildings.map((b) =>
      b.kind === 'road' || b.kind === 'wall' ? tileKeys.map((k) => b[k]) : b
    );
    return { ...s, mobs, buildings };
  }
  function restore(frame) {
    frame.mobs = frame.mobs.map((row) => {
      const m = {};
      for (let i = 0; i < mobKeys.length; i++) m[mobKeys[i]] = row[i];
      m.r = Bell.beasts[m.index].r;
      m.boss = m.index >= 8;
      return m;
    });
    frame.buildings = frame.buildings.map((row) => {
      if (!Array.isArray(row)) return row;
      const b = { span: 1 };
      for (let i = 0; i < tileKeys.length; i++) b[tileKeys[i]] = row[i];
      return b;
    });
    return frame;
  }
  const encode = (msg) =>
    JSON.stringify(msg, (_, v) => (typeof v === 'number' && !Number.isInteger(v) ? round(v) : v));
  Object.assign(Bell, { snapshot, restore, encode });
})();
