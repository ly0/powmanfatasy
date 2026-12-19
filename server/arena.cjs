'use strict';
for (const part of ['rules', 'arena', 'spells', 'wild', 'tides']) require('../battle/' + part + '.js');
module.exports = globalThis.Bell;
