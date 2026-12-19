'use strict';
// Pack each game's own sheets. Object URLs let the HUD reuse one decoded
// atlas per sheet instead of placing its base64 bytes inside every button.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const battle = ['champions', 'wanderers', 'monsters', 'haven'];
const common = ['icons', 'relics', 'buildings', 'props', 'actors', 'biomes', 'districts', 'civilizations'];
const town = fs
  .readdirSync(path.join(root, 'assets'))
  .filter((n) => n.endsWith('.png'))
  .map((n) => n.slice(0, -4))
  .filter((n) => !battle.includes(n) && !['nightfall', 'glade'].includes(n))
  .sort();

function pack(source, output, sheets) {
  const images = sheets.map((name) => {
    const png = fs.readFileSync(path.join(root, 'assets', name + '.png'));
    return 'addAtlas(' + JSON.stringify(name) + ',"' + png.toString('base64') + '");';
  });
  const load = [
    '<script>',
    'globalThis.valleyAssets = {};',
    'function addAtlas(name,encoded){',
    '  const s=atob(encoded), buf=new Uint8Array(s.length);',
    '  for(let i=0;i<s.length;i++)buf[i]=s.charCodeAt(i);',
    '  valleyAssets[name]=URL.createObjectURL(new Blob([buf],{type:"image/png"}));',
    '}',
    ...images,
    '</script>',
  ].join('\n');
  const html = read(source)
    .replace(
      /<link rel="stylesheet" href="([\w./-]+\.css)"\s*\/?>/g,
      (_, file) => '<style>\n' + read(file) + '\n</style>'
    )
    .replace(
      /<script src="([\w./-]+\.js)"><\/script>/g,
      (_, file) => '<script>\n' + read(file) + '\n</script>'
    )
    .replace('<body>', () => '<body>\n' + load);
  if (/<script src=|<link rel="stylesheet"/.test(html)) throw Error('仍有外部引用');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, html);
  console.log(
    '生成 ' +
      output +
      ' · ' +
      sheets.length +
      ' 张图集 · ' +
      (Buffer.byteLength(html) / 1048576).toFixed(2) +
      ' MiB'
  );
}
pack(
  'index.html',
  path.resolve(process.argv[2] || path.join(root, 'dist', '风铃镇.html')),
  battle.concat(common)
);
if (!process.argv[2]) pack('town.html', path.join(root, 'dist', '风铃镇-城镇版.html'), town);
