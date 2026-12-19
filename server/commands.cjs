'use strict';
// WebSocket clients send intentions. Never accept a client snapshot, price,
// cooldown, ownership field, or target object as part of a game mutation.
const inside = ({ x, y }) => {
  const { land } = Valley;
  return (
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    x >= land.x &&
    x <= land.right &&
    y >= land.y &&
    y <= land.bottom
  );
};
function execute(game, c) {
  const { s } = game;
  if (!c || typeof c !== 'object') return false;
  const { kind, id, op, n, ids } = c;
  const target = Number.isSafeInteger(id) ? game.get(id) : null;
  const owned = game.own(target);
  const b = owned && target.w ? target : null;
  const unit = owned && !target.w ? target : null;
  const civ = typeof kind === 'string' && Object.hasOwn(Valley.CIV, kind);
  const pos = { x: c.x, y: c.y };
  let selected = [];
  if (ids !== undefined) {
    if (!Array.isArray(ids) || ids.length > 36 || new Set(ids).size !== ids.length) return false;
    for (const uid of ids) {
      if (!Number.isSafeInteger(uid)) return false;
      const u = game.get(uid);
      if (!game.own(u) || u.w || u.hp <= 0) return false;
      selected.push(u);
    }
  }
  switch (op) {
    case 'place':
      if (!inside(pos) || !Valley.buildOrder.includes(kind)) return false;
      if (s.buildings.filter((a) => game.own(a)).length >= 100)
        return game.notice('每位领主最多拥有 100 座建筑', true);
      return game.place(kind, Math.round(pos.x), Math.round(pos.y));
    case 'upgrade':
      return !!b && game.upgrade(b);
    case 'repair':
      return !!b && game.repair(b);
    case 'sell':
      return !!b && game.raze(b, true);
    case 'rate':
      if (b?.kind !== 'hotel' || !Number.isInteger(n) || !Valley.rates[n]) return false;
      b.rate = n;
      return true;
    case 'train':
      return !!b && typeof kind === 'string' && Object.hasOwn(Valley.TROOPS, kind) && game.train(b, kind);
    case 'cancel':
      if (b?.kind !== 'barracks' || !Number.isInteger(n) || !b.queue[n]) return false;
      game.cancel(b, n);
      return true;
    case 'rally':
      if (b?.kind !== 'barracks' || !inside(pos)) return false;
      b.rally = game.nav.nearest(pos.x, pos.y);
      return true;
    case 'research':
      return civ && game.research(kind);
    case 'main':
      if (!civ || !s.civ[kind]) return false;
      game.setMain(kind);
      return true;
    case 'power':
      return civ && game.power(kind);
    case 'invoke':
      if (!civ || (kind === 'dao' ? !unit : !inside(pos))) return false;
      return game.invoke(kind, kind === 'dao' ? unit : pos, selected);
    case 'retrain':
      return !!unit && civ && game.retrain(unit, kind);
    case 'auto':
      if (!unit || typeof c.value !== 'boolean') return false;
      unit.auto = c.value;
      return true;
    case 'learn':
      return !!unit && (n === 0 || n === 1) && game.learn(unit, n);
    case 'cast':
      return !!unit && (n === 0 || n === 1) && game.cast(unit, n);
    case 'transit':
      return Number.isInteger(n) && game.transit(n, selected);
    case 'move':
      if (!selected.length || !inside(pos)) return false;
      game.order(selected, pos);
      return true;
    case 'attack':
      if (!selected.length || !target?.enemy || target.hp <= 0) return false;
      game.order(selected, target);
      return true;
    case 'hold':
      if (!selected.length) return false;
      game.order(selected, 'hold');
      return true;
    case 'release':
      if (!unit || unit.order?.type !== 'hold') return false;
      unit.order = null;
      return true;
    default:
      return false;
  }
}
module.exports = { execute };
