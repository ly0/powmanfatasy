'use strict';
for (const part of ['rules', 'land', 'arena', 'settlement', 'troops', 'siege', 'spells', 'wild', 'tides'])
  require('../battle/' + part + '.js');
module.exports = globalThis.Bell;
