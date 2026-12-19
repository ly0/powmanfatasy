'use strict';
// Only the owner gets their economy, queues, destinations and learned skills.
// A reliable, ordered connection can be updated by id between full snapshots.
const groups = ['buildings', 'units', 'guests'];
function publicObject(o, group, own) {
  const { id, kind, owner, x, y } = o;
  const base = { id, kind, owner, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  if (group === 'guests') return { ...base, skin: o.skin, face: o.face, walking: o.walking };
  if (group === 'buildings' && own) return o;
  Object.assign(base, { enemy: o.enemy, hp: o.hp, max: o.max, level: o.level, atk: o.atk });
  if (group === 'buildings') {
    return { ...base, w: o.w, foot: o.foot, art: o.art, name: o.name, rank: o.rank, key: o.key, war: o.war };
  }
  Object.assign(base, {
    face: o.face,
    walking: o.walking,
    ice: o.ice,
    guard: o.guard,
    rapid: o.rapid,
    weaken: o.weaken,
  });
  if (own)
    Object.assign(base, {
      skills: o.skills,
      cool: o.cool,
      points: o.points,
      auto: o.auto,
      xp: o.xp,
      order: o.order,
      path: o.path,
    });
  return base;
}
function frame(world, peer, full = false) {
  const { game: g } = world,
    { s } = g,
    { uid } = peer;
  const state = {
    ...g.realms[uid],
    time: s.time,
    uid,
    online: true,
    version: s.version,
    result: s.result,
    open: true,
    stage: s.stage,
    cleared: s.cleared,
    revision: g.nav.revision,
  };
  const people = world.people(),
    roster = JSON.stringify(people);
  if (full || peer.roster !== roster) {
    state.people = people;
    peer.roster = roster;
  }
  if (full || peer.serial !== world.serial) {
    state.feed = world.feed;
    peer.serial = world.serial;
  }
  const old = full ? new Map() : peer.cache,
    cache = new Map();
  for (const key of groups) {
    const changed = [];
    for (const o of s[key]) {
      const obj = publicObject(o, key, o.owner === uid);
      const now = JSON.stringify(obj);
      if (now !== old.get(o.id)) changed.push(obj);
      cache.set(o.id, now);
    }
    if (changed.length || full) state[key] = changed;
  }
  const removed = [];
  for (const id of old.keys()) if (!cache.has(id)) removed.push(id);
  peer.cache = cache;
  return {
    type: full ? 'welcome' : 'state',
    state,
    removed,
    events: peer.events.splice(0),
    acks: peer.acks.splice(0),
  };
}
module.exports = { frame };
