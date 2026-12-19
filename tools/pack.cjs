'use strict';
// Embed PNGs without resampling. Object URLs let the HUD reuse a single
// decoded atlas instead of putting base64 data into every icon's style.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const files = fs
  .readdirSync(path.join(root, 'assets'))
  .filter((name) => name.endsWith('.png'))
  .sort();
const images = files.map((name) => {
  const png = fs.readFileSync(path.join(root, 'assets', name));
  return 'addAtlas(' + JSON.stringify(name.slice(0, -4)) + ',"' + png.toString('base64') + '");';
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
const html = read('index.html')
  .replace(
    /<link rel="stylesheet" href="game\.css"\s*\/?>/,
    () => '<style>\n' + read('game.css') + '\n</style>'
  )
  .replace(
    /<script src="(js\/[\w.-]+\.js)"><\/script>/g,
    (_, file) => '<script>\n' + read(file) + '\n</script>'
  )
  .replace('<body>', () => '<body>\n' + load);
if (/<script src=|<link rel="stylesheet"/.test(html)) throw Error('仍有外部引用');
const output = path.resolve(process.argv[2] || path.join(root, 'dist', '风铃镇.html'));
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, html);
console.log(
  '生成 ' +
    output +
    ' · ' +
    files.length +
    ' 张图集 · ' +
    (Buffer.byteLength(html) / 1048576).toFixed(2) +
    ' MiB'
);
