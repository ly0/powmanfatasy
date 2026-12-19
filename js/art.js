'use strict';
globalThis.Valley = globalThis.Valley || {};
(() => {
  // Source rectangles in the original PNG atlases.
  const boxes = {
    landmarks: {
      stable: [4, 6, 357, 333],
      market: [380, 31, 328, 311],
      mine: [720, 0, 363, 344],
      lumber: [1093, 9, 350, 335],
      portal: [6, 363, 355, 309],
      chest: [398, 383, 285, 288],
      spring: [722, 366, 358, 308],
      shrine: [1098, 363, 341, 318],
      barbarian: [9, 720, 354, 354],
      darkCastle: [375, 704, 332, 363],
      ironFort: [717, 716, 362, 349],
      pirate: [1089, 704, 354, 369],
    },
    biomes: {
      snowFir: [43, 6, 317, 402],
      summit: [418, 4, 414, 387],
      amethyst: [847, 6, 397, 399],
      sakura: [7, 422, 407, 399],
      spires: [416, 418, 408, 405],
      maple: [836, 429, 414, 390],
      willow: [4, 836, 414, 407],
      palms: [420, 833, 405, 408],
      mesa: [839, 882, 402, 317],
    },
    districts: {
      daoHotel: [27, 12, 369, 406],
      arcHotel: [441, 4, 374, 414],
      techHotel: [850, 10, 376, 408],
      daoBarracks: [14, 457, 405, 358],
      arcBarracks: [430, 426, 390, 389],
      techBarracks: [842, 440, 405, 375],
      daoTower: [111, 829, 234, 410],
      arcTower: [530, 819, 210, 420],
      techTower: [942, 827, 217, 412],
    },
    buildings: {
      hall: [15, 8, 453, 486],
      hotel: [531, 31, 465, 463],
      barracks: [1045, 59, 469, 434],
      mill: [16, 579, 481, 385],
      tower: [628, 512, 263, 481],
      camp: [1021, 561, 505, 429],
    },
    props: {
      oak: [10, 10, 357, 332],
      pine: [429, 11, 246, 331],
      bush: [732, 101, 321, 234],
      stone: [1101, 107, 323, 225],
      fence: [18, 467, 344, 183],
      well: [402, 372, 282, 335],
      cart: [729, 421, 344, 284],
      sign: [1140, 377, 248, 324],
      house: [7, 733, 358, 330],
      garden: [392, 750, 303, 308],
      cargo: [731, 765, 335, 293],
      flag: [1157, 736, 270, 325],
    },
    actors: {
      knight: [26, 9, 315, 334],
      archer: [381, 42, 331, 299],
      wizard: [739, 9, 341, 332],
      builder: [1134, 38, 288, 305],
      goblin: [19, 418, 317, 273],
      rogue: [369, 405, 321, 287],
      brute: [733, 387, 351, 311],
      chief: [1093, 365, 346, 335],
      girl: [26, 743, 293, 324],
      traveler: [374, 736, 314, 331],
      sheep: [761, 812, 288, 241],
      hen: [1134, 798, 239, 261],
    },
    icons: {
      crest: [15, 11, 296, 297],
      coin: [351, 55, 236, 239],
      logs: [639, 59, 274, 224],
      helm: [961, 19, 274, 289],
      sun: [22, 340, 271, 263],
      scroll: [332, 350, 262, 256],
      swords: [639, 346, 284, 263],
      hammer: [957, 339, 260, 270],
      slash: [22, 648, 262, 273],
      burst: [335, 657, 260, 264],
      fire: [641, 641, 278, 270],
      heart: [963, 674, 271, 237],
      shield: [32, 953, 249, 285],
      aim: [323, 961, 292, 274],
      ice: [651, 955, 256, 282],
      star: [958, 967, 271, 254],
    },
    civilizations: {
      temple: [56, 27, 330, 381],
      academy: [476, 7, 298, 402],
      factory: [867, 37, 350, 364],
      daoHall: [8, 429, 424, 391],
      arcHall: [430, 423, 383, 397],
      techHall: [830, 440, 420, 380],
      adept: [31, 861, 387, 357],
      witch: [452, 869, 345, 349],
      gunner: [882, 891, 336, 327],
    },
    relics: {
      blades: [80, 41, 302, 379],
      gem: [481, 54, 301, 312],
      gear: [875, 53, 321, 319],
      book: [42, 452, 340, 321],
      crown: [446, 450, 371, 301],
      shell: [910, 435, 298, 334],
      lotus: [45, 865, 358, 314],
      wand: [475, 828, 324, 378],
      rifle: [847, 852, 393, 334],
    },
  };
  const images = {},
    sprites = {};
  const loadArt = (names = ['valley', 'banners', 'grounds', ...Object.keys(boxes)], extra = {}) =>
    Promise.all(
      names.map(
        (name) =>
          new Promise((resolve, reject) => {
            const im = (images[name] = new Image());
            im.onload = () => {
              if (name === 'banners')
                document.documentElement.style.setProperty('--banners', 'url(' + im.src + ')');
              for (const [key, [x, y, w, h]] of Object.entries(boxes[name] || extra[name] || {})) {
                sprites[key] = { im, x, y, w, h, ratio: h / w };
              }
              resolve();
            };
            im.onerror = () => reject(new Error('加载失败 ' + name));
            im.src = globalThis.valleyAssets?.[name] || 'assets/' + name + '.png';
          })
      )
    );
  function icon(key, size = 24, extra = '') {
    const { im, x, y, w, h } = sprites[key];
    const sx = im.width / w,
      sy = im.height / h;
    return (
      '<i class="sprite ' +
      extra +
      '" aria-hidden="true" style="width:' +
      size +
      'px;height:' +
      size +
      'px"><i style="width:' +
      Math.min(100, (100 * w) / h) +
      '%;height:' +
      Math.min(100, (100 * h) / w) +
      '%;background-image:url(' +
      im.getAttribute('src') +
      ');background-size:' +
      sx * 100 +
      '% ' +
      sy * 100 +
      '%;background-position:' +
      (100 * x) / (im.width - w) +
      '% ' +
      (100 * y) / (im.height - h) +
      '%"></i></i>'
    );
  }
  function draw(ctx, key, x, y, width, flip = false) {
    const s = sprites[key],
      h = width * s.ratio;
    if (flip) {
      ctx.save();
      ctx.translate(x, 0);
      ctx.scale(-1, 1);
      x = 0;
    }
    ctx.drawImage(s.im, s.x, s.y, s.w, s.h, x - width * 0.5, y - h, width, h);
    if (flip) ctx.restore();
  }
  function picture(s, b) {
    const key = b.kind;
    if (b.art) return b.art;
    const main = b.owner && b.owner !== s.uid ? s.people?.[b.owner]?.main : s.main;
    return main && ['hall', 'hotel', 'barracks', 'tower'].includes(key)
      ? main + key[0].toUpperCase() + key.slice(1)
      : key;
  }
  const displayName = (s, b) => {
    const main = b.owner && b.owner !== s.uid ? s.people?.[b.owner]?.main : s.main;
    return (
      b.name ||
      (b.kind === 'hall' && main
        ? Valley.CIV[main].hall
        : Valley.BUILD[b.kind]?.name || Valley.TROOPS[b.kind]?.name)
    );
  };
  Object.assign(Valley, { images, sprites, icon, draw, loadArt, picture, displayName });
})();
