'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
function privateAddress(ip) {
  return (
    ip === '::1' || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(ip?.replace(/^::ffff:/, ''))
  );
}
function lanAddresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => !i.internal && i.family === 'IPv4' && privateAddress(i.address))
    .map((i) => i.address);
}
const { WebSocketServer, WebSocket } = require('ws');
const { Rooms } = require('./server/rooms.cjs');
const { World, STEP } = require('./server/world.cjs');
const { frame, prepare } = require('./server/sync.cjs');
const files = new Map();
for (const file of [
  'index.html',
  'town.html',
  'game.css',
  'battle/main.css',
  'battle/camp.css',
  ...['js', 'battle', 'assets'].flatMap((dir) =>
    fs
      .readdirSync(path.join(__dirname, dir))
      .filter((f) => (dir === 'assets' ? f.endsWith('.png') : f.endsWith('.js')))
      .map((f) => dir + '/' + f)
  ),
]) {
  const filePath = path.join(__dirname, file);
  files.set('/' + file, filePath);
}
files.set('/', files.get('/index.html'));
files.set('/room-qr.js', require.resolve('qrcode-generator'));
const types = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.png': 'image/png',
};
const send = (ws, m) => {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
};
const reject = (ws, error) => {
  send(ws, { type: 'error', error });
  ws.close(1008);
};
function createServer({ file = path.join(__dirname, '.data/world.sqlite'), invite = '', lan = false } = {}) {
  const world = new World(file);
  const parties = new Rooms(invite);
  const web = http.createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; connect-src 'self'; img-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'"
    );
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405);
      return res.end();
    }
    const url = req.url.split('?')[0];
    if (url === '/health') {
      // Only suggest a LAN address to a local host using the LAN launcher.
      const peer = req.socket.remoteAddress?.replace(/^::ffff:/, '');
      const local = peer === '::1' || peer?.startsWith('127.');
      const addr = web.address();
      const ip = lan && local && addr.address === '0.0.0.0' && lanAddresses()[0];
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(
        JSON.stringify({
          status: 'ok',
          parties: parties.rooms.size,
          partySize: 4,
          lanHost: ip ? ip + ':' + addr.port : undefined,
          online: world.online.size,
          settlers: world.accounts.length,
          capacity: Valley.homesteads.length,
          invite: !!invite,
        })
      );
    }
    if (url === '/favicon.ico') {
      res.writeHead(204);
      return res.end();
    }
    const p = files.get(url);
    if (!p) {
      res.writeHead(404);
      return res.end();
    }
    fs.stat(p, (err, stat) => {
      if (err) {
        res.writeHead(404);
        return res.end();
      }
      const etag = '"' + stat.size + '-' + Math.trunc(stat.mtimeMs) + '"';
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('ETag', etag);
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304);
        return res.end();
      }
      res.writeHead(200, { 'Content-Type': types[path.extname(p)], 'Content-Length': stat.size });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(p)
        .on('error', () => res.destroy())
        .pipe(res);
    });
  });
  if (lan)
    web.prependListener('connection', (socket) => {
      if (!privateAddress(socket.remoteAddress)) socket.destroy();
    });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false });
  web.on('upgrade', (req, socket, head) => {
    const { origin, host } = req.headers;
    if (
      (req.url !== '/world' && req.url !== '/party') ||
      wss.clients.size + parties.wss.clients.size >= 100 ||
      (origin && origin !== 'http://' + host && origin !== 'https://' + host)
    )
      return socket.destroy();
    const service = req.url === '/party' ? parties.wss : wss;
    service.handleUpgrade(req, socket, head, (ws) => service.emit('connection', ws, req));
  });
  world.emit = (uid, event, data) => {
    if (event === 'frontier') {
      world.post(0, data.text, 'frontier', data);
      return;
    }
    for (const ws of wss.clients) {
      if (!ws.uid || ws.events.length >= 90) continue;
      if (ws.uid === uid || (event === 'effect' && data.kind !== 'text')) ws.events.push([event, data]);
    }
  };
  let dirty = false;
  function disconnect(ws) {
    if (!ws.uid) return;
    const left = world.online.get(ws.uid) - 1;
    if (left > 0) world.online.set(ws.uid, left);
    else world.online.delete(ws.uid);
    ws.uid = 0;
  }
  wss.on('connection', (ws) => {
    ws.events = [];
    ws.acks = [];
    ws.alive = true;
    const timer = setTimeout(() => {
      if (!ws.uid) ws.terminate();
    }, 10000);
    ws.on('pong', () => {
      ws.alive = true;
    });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => {
      clearTimeout(timer);
      disconnect(ws);
    });
    let tokens = 35,
      last = performance.now(),
      lastSocial = -Infinity;
    ws.on('message', (raw, isBinary) => {
      if (isBinary || ws.readyState !== WebSocket.OPEN) return ws.close(1003);
      const now = performance.now();
      tokens = Math.min(35, tokens + (now - last) * 0.015);
      last = now;
      if (--tokens < 0) return reject(ws, '操作过快，请稍后再试');
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return reject(ws, '指令格式无效');
      }
      if (!msg || typeof msg !== 'object') return reject(ws, '指令格式无效');
      if (!ws.uid) {
        if (msg.type !== 'hello') return reject(ws, '请先登录');
        const user = world.join(msg, invite);
        if (user.error) return reject(ws, user.error);
        clearTimeout(timer);
        ws.uid = user.uid;
        world.online.set(ws.uid, (world.online.get(ws.uid) || 0) + 1);
        send(ws, { ...frame(world, ws, true), token: user.token });
        return;
      }
      if (msg.type !== 'cmd' || !Number.isSafeInteger(msg.seq) || msg.seq < 1 || msg.seq <= (ws.seq || 0))
        return;
      ws.seq = msg.seq;
      let result = false;
      const social = ['say', 'aid', 'signal'].includes(msg.op);
      const before = ws.events.length;
      if (social && now - lastSocial < 700) ws.events.push(['notice', { msg: '请稍后再发送', bad: true }]);
      else {
        if (social) lastSocial = now;
        result = world.command(ws.uid, msg);
      }
      if (result) dirty = true;
      else if (before === ws.events.length)
        ws.events.push(['notice', { msg: '指令无效或目标已改变', bad: true }]);
      ws.acks.push({ seq: msg.seq, ok: !!result, id: result?.id });
    });
  });
  let last = performance.now(),
    debt = 0,
    lastSave = last,
    lastFrame = last;
  const loop = setInterval(() => {
    const now = performance.now();
    debt += Math.min(1, (now - last) / 1000);
    last = now;
    while (debt >= STEP) {
      world.tick();
      parties.tick();
      debt -= STEP;
    }
    if (now - lastFrame < 95) return;
    lastFrame = now;
    if (dirty || (world.accounts.length && now - lastSave > 5000)) {
      world.save();
      lastSave = now;
      dirty = false;
    }
    let batch;
    for (const ws of wss.clients) {
      if (!ws.uid || ws.readyState !== WebSocket.OPEN) continue;
      if (ws.bufferedAmount > 1024 * 1024) {
        ws.terminate();
        continue;
      }
      if (ws.bufferedAmount < 128 * 1024) send(ws, frame(world, ws, false, (batch ??= prepare(world))));
    }
  }, 16);
  const heartbeat = setInterval(() => {
    for (const ws of [...wss.clients, ...parties.wss.clients]) {
      if (!ws.alive) {
        ws.terminate();
        continue;
      }
      ws.alive = false;
      ws.ping();
    }
  }, 15000);
  let stopping;
  function stop() {
    if (stopping) return stopping;
    clearInterval(loop);
    clearInterval(heartbeat);
    for (const ws of wss.clients) ws.terminate();
    wss.close();
    parties.close();
    world.close();
    stopping = new Promise((resolve) => web.close(resolve));
    return stopping;
  }
  return { web, world, wss, parties, stop };
}
module.exports = { createServer };
if (require.main === module) {
  const lan = process.argv.includes('--lan');
  const port = Number(process.env.PORT || 18765),
    host = process.env.HOST || (lan ? '0.0.0.0' : '127.0.0.1');
  const server = createServer({ file: process.env.WORLD_FILE, invite: process.env.WORLD_INVITE, lan });
  server.web.on('error', (e) => {
    console.error('世界服务启动失败', e.message);
    server.stop();
    process.exitCode = 1;
  });
  server.web.listen(port, host, () => {
    const ips = lan && host === '0.0.0.0' ? ['127.0.0.1', ...lanAddresses()] : [host];
    for (const ip of ips) console.log('风铃镇 · 魔潮守城  http://' + ip + ':' + server.web.address().port);
  });
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => server.stop());
}
