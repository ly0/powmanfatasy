#!/bin/sh
# Package the committed game only. The developer's .data, .env, tests' live
# databases and working node_modules must never end up in a shared server.
set -eu
cd "$(dirname "$0")/.."
mkdir -p dist
tmp=$(mktemp -d "$PWD/dist/lan.XXXXXXXX")
trap 'rm -rf "$tmp"' EXIT
trap 'exit 1' HUP INT TERM
game="$tmp/Fengling-PvE"
mkdir "$game"
git archive --format=tar HEAD >"$tmp/tree.tar"
tar -xf "$tmp/tree.tar" -C "$game"
(
  cd "$game"
  npm ci --ignore-scripts --omit=dev --no-fund --no-audit
  # The published QR generator has an MIT notice in the source header, but
  # no separate license file. Supply that notice with the MIT terms.
  node <<'JS'
const fs = require('node:fs');
const license = 'node_modules/qrcode-generator/LICENSE';
if (!fs.existsSync(license)) {
  const source = fs.readFileSync(require.resolve('qrcode-generator'), 'utf8');
  const attribution = source.match(/Copyright \(c\) [^\r\n]+/);
  const terms = fs.readFileSync('node_modules/ws/LICENSE','utf8');
  const start = terms.indexOf('Permission is hereby granted,');
  if (!attribution || !source.includes('MIT license') || start < 0) throw Error('请检查依赖的授权说明');
  fs.writeFileSync(license, attribution[0] + '\n\n' + terms.slice(start));
}
JS
  cat > start.command <<'MAC'
#!/bin/sh
cd "$(dirname "$0")" || exit 1
exec node server.cjs --lan
MAC
  chmod 755 start.command
  printf '%s\r\n' '@echo off' 'cd /d "%~dp0"' 'node server.cjs --lan' 'if errorlevel 1 pause' > start.cmd
  # macOS zip can omit the UTF-8 filename flag. Keep the path portable.
  cat > START-HERE.txt <<'GUIDE'
风铃镇 · 魔潮守城

单人可直接打开 index.html，保留同目录里的文件。
联机只需主机安装 Node.js 24 或更高版本。请在可信局域网内使用。
macOS 运行 start.command，Windows 运行 start.cmd。
也可以在解压目录的终端运行 node server.cjs --lan。
主机浏览器打开 http://127.0.0.1:18765/，选英雄，点「联机组队」创建房间。
点「邀请好友」，让同一网络的朋友扫码入队，或发邀请链接。队长点「开始战斗」。
同一局最多 4 人，保持主机终端打开。Ctrl+C 关闭服务会结束所有战斗房间。

点「酒店」再点空地就能开业。建好兵营 4 秒出剑士，点士兵学技能。
点「建造」可选箭塔、城墙、工坊和栈道。点树木或石块采集，点建筑升级或修理。
英雄自动普攻。WASD 移动，Q / E 放技能，R 大招，空格闪避，H 回城。
手机左摇杆移动，点技能自动选敌，拖动技能瞄准。守住城心，在 22 分钟前击败魔龙。

经典城镇使用独立存档，点首页右上「经典城镇」进入。
新运行生成的 .data 是私人存档，请勿随游戏转发。详细说明见 README.md。
GUIDE
)
(cd "$tmp" && zip -qr game.zip Fengling-PvE)
mv "$tmp/game.zip" dist/风铃镇-联机版.zip
printf '已打包提交 %s 到 dist/风铃镇-联机版.zip\n' "$(git rev-parse --short HEAD)"
