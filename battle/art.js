'use strict';
(() => {
  const { images, loadArt, icon, draw, sprites } = Valley;
  const sheets = {
    champions: {
      poet: [0, 0, 388, 360],
      sage: [389, 0, 317, 360],
      lotusHero: [714, 10, 371, 350],
      monk: [1090, 24, 349, 336],
      mage: [0, 363, 359, 344],
      angel: [360, 363, 333, 344],
      iceHero: [694, 362, 386, 345],
      storm: [1083, 363, 365, 344],
      rifleHero: [0, 718, 382, 361],
      walker: [383, 716, 334, 362],
      smith: [719, 714, 357, 366],
      pilot: [1083, 716, 365, 365],
    },
    monsters: {
      slime: [38, 70, 297, 255],
      bat: [359, 71, 358, 240],
      cap: [744, 54, 307, 271],
      bow: [1083, 36, 343, 295],
      shade: [15, 385, 329, 297],
      boar: [375, 379, 324, 290],
      rock: [719, 368, 345, 311],
      wolf: [1093, 367, 355, 305],
      king: [0, 699, 360, 361],
      darkKnight: [360, 705, 359, 357],
      dragon: [719, 699, 351, 357],
      eclipse: [1070, 701, 378, 361],
    },
    wanderers: {
      fox: [0, 0, 360, 349],
      elf: [365, 5, 340, 346],
      panda: [721, 9, 348, 337],
      medic: [1074, 6, 360, 347],
      cloud: [5, 356, 356, 360],
      bard: [362, 365, 353, 343],
      owl: [727, 398, 342, 274],
      deer: [1070, 351, 365, 354],
      crystal: [69, 749, 223, 313],
      potion: [397, 773, 278, 277],
      bell: [729, 720, 347, 366],
      chest: [1083, 749, 354, 308],
    },
  };
  const heroArt = (key) => (['ice', 'rifle', 'lotus'].includes(key) ? key + 'Hero' : key);
  const load = async () => {
    await loadArt(
      [
        'haven',
        'icons',
        'relics',
        'buildings',
        'props',
        'actors',
        'biomes',
        'districts',
        'civilizations',
        ...Object.keys(sheets),
      ],
      sheets
    );
    document.documentElement.style.setProperty('--night', 'url("' + images.haven.src + '")');
  };
  const paths = {
    play: 'M6 3L21 12 6 21Z',
    sound: 'M3 9H7L12 4V20L7 15H3Z M15 9Q18 12 15 15M18 6Q24 12 18 18',
    mute: 'M3 9H7L12 4V20L7 15H3Z M16 10L21 15 M21 10L16 15',
    full: 'M4 9V4H9 M15 4H20V9 M4 15V20H9 M15 20H20V15',
    back: 'M15 5L8 12 15 19',
    close: 'M6 6L18 18 M6 18L18 6',
    people:
      'M15 20V18A6 5 0 0 0 3 18V20 M9 10A3 3 0 1 0 9 4A3 3 0 1 0 9 10M16 4A3 3 0 0 1 16 10 M21 20V18Q21 14 17 14',
    help: 'M9 9C9 4 16 5 15 9Q15 10 12 12V14 M12 17V17.1 M22 12A10 10 0 1 0 2 12A10 10 0 1 0 22 12',
    pause: 'M7 5V19M16 5V19',
    more: 'M6 4L14 12 6 20M15 4L23 12 15 20',
    dash: 'M4 6H12L7 1M7 23L15 12H9L17 2H22L15 9H21Z',
    right: 'M9 5L16 12 9 19',
    copy: 'M8 8H20V20H8Z M4 15V4H15',
    mark: 'M20 10C20 15 12 22 12 22S4 15 4 10A8 8 0 0 1 20 10M15 10A3 3 0 1 0 9 10A3 3 0 1 0 15 10',
  };
  const glyph = (key) =>
    '<svg class="ico ' +
    key +
    '" aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2" fill="' +
    (key === 'play' ? 'currentColor' : 'none') +
    '" stroke-linejoin="round" stroke-linecap="round"><path d="' +
    paths[key] +
    '"/></svg>';
  const avatar = (h, size, extra = '') => icon(heroArt(h), size, extra);
  Object.assign(Bell, { images, load, icon, sprites, draw, avatar, heroArt, glyph });
})();
