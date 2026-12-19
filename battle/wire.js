'use strict';
(() => {
  // Named fields are convenient for simulation, ordered rows cost much less
  // for the many frequently moving enemies. The wire never includes inputs.
  const mobKeys = ['id', 'index', 'x', 'y', 'hp', 'max', 'face', 'flash', 'stun', 'slow'];
  const round = (n) => Math.round(n * 100) / 100;
  function snapshot(s) {
    const mobs = s.mobs.map((m) => mobKeys.map((k) => round(m[k])));
    return { ...s, mobs };
  }
  function restore(frame) {
    frame.mobs = frame.mobs.map((row) => {
      const m = {};
      for (let i = 0; i < mobKeys.length; i++) m[mobKeys[i]] = row[i];
      m.r = Bell.beasts[m.index].r;
      m.boss = m.index >= 8;
      return m;
    });
    return frame;
  }
  const encode = (msg) =>
    JSON.stringify(msg, (_, v) => (typeof v === 'number' && !Number.isInteger(v) ? round(v) : v));
  Object.assign(Bell, { snapshot, restore, encode });
})();
