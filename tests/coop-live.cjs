'use strict';
// Optional wall-clock test. Only normal inputs are sent. No debug commands,
// timer changes or changes to server-side game state are used.
const { once } = require('node:events');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { createServer } = require('../server.cjs');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

function control() {
  const { app: a, distance, roster, W, H } = Bell;
  clearInterval(window.drive);
  window.drive = setInterval(() => {
    if (!a.s || a.layer || a.s.result !== 'run') return;
    const { s } = a,
      p = a.self();
    if (!p.hp) return;
    const boss = s.mobs.find((m) => m.boss);
    const origin = boss || { x: W / 2, y: H / 2 };
    const offset = p.id * 1.6 + s.t * 0.66;
    const radius = roster[p.hero].range < 230 ? 92 : 220;
    const goal = s.wild ||
      s.players.find((m) => !m.hp) || {
        x: origin.x + radius * Math.cos(offset),
        y: origin.y + radius * Math.sin(offset),
      };
    a.command({ op: 'move', mx: (goal.x - p.x) / 84, my: (goal.y - p.y) / 84 });
    if (s.wild && distance(p, s.wild) < 148) a.command({ op: 'hire', id: s.wild.id });
    if (s.mobs.some((o) => distance(p, o) < 395)) for (const slot of [0, 1, 2]) a.cast(slot);
    if (s.shots.some((b) => b.kind === 'circle' && distance(b, p) < b.r + 5)) a.cast(3);
    if (p.offer) a.command({ op: 'pick', offer: p.offer.id, card: p.offer.cards[0] });
  }, 255);
}

test(
  '四个真实 Chrome 客户端，以正常时钟联机开局、招募、重连、击败首领与结算',
  { timeout: 26 * 60 * 1000 },
  async (t) => {
    const server = createServer({ file: ':memory:' });
    server.web.listen(0, '127.0.0.1');
    await once(server.web, 'listening');
    const url = 'http://127.0.0.1:' + server.web.address().port + '/';
    const errors = [];
    const browser = await chromium.launch({
      ...(process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' }),
      args: [
        '--disable-background-timer-throttling',
        '--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding',
      ],
    });
    t.after(async () => {
      await browser.close();
      await server.stop();
      assert.deepEqual(errors, []);
    });
    const pages = [];
    let code = '';
    for (const [i, hero] of ['poet', 'angel', 'smith', 'pilot'].entries()) {
      const phone = i === 1;
      const page = await browser.newPage({
        viewport: phone
          ? { width: 390, height: 844 }
          : { width: i === 0 ? 1366 : 960, height: i === 0 ? 768 : 625 },
        hasTouch: phone,
        isMobile: phone,
      });
      page.setDefaultTimeout(14000);
      page.on('pageerror', (e) => {
        if (errors.length < 5) {
          errors.push(e.stack);
          console.error('error', i, e.stack);
        }
      });
      await page.goto(url);
      await page.waitForFunction(() => window.Bell?.app);
      const btn = (k) =>
        page
          .locator('[data-ui="' + k + '"]:visible')
          .first()
          .click();
      await btn('tab/' + [0, 1, 2, 2][i]);
      await btn('hero/' + hero);
      await btn('party');
      await page.fill('input[name=name]', ['行舟', '晚星', '松涛', '赤羽'][i]);
      if (i) await page.fill('[name=code]', code);
      await page.locator(i ? '[value=join]' : '[value=create]').click();
      await page.waitForSelector('.lobby');
      code = await page.evaluate(() => Bell.app.room.code);
      pages.push(page);
    }
    const out = process.env.SHOTS_DIR;
    if (out) fs.mkdirSync(out, { recursive: true });
    async function shot(name, i = 0) {
      if (out) await pages[i].screenshot({ path: path.join(out, name + '.jpg'), quality: 90 });
    }
    await shot('team');
    await pages[0].click('[data-ui=start]');
    await Promise.all(
      pages.map(async (page) => {
        await page.waitForFunction(() => Bell.app.s?.players.length === 4);
        await page.evaluate(control);
      })
    );
    const begin = Date.now();
    let recovered = false,
      boss = false,
      first = false,
      wild = false;
    let lastTick = -1;
    for (;;) {
      await pages[0].waitForTimeout(5000);
      const states = await Promise.all(
        pages.map((page) =>
          page.evaluate(() => {
            const { s, layer } = Bell.app;
            return [
              s.t,
              s.kills,
              s.level,
              s.pets.length,
              layer,
              s.result,
              s.wild?.index,
              s.mobs.find((m) => m.boss)?.index,
            ];
          })
        )
      );
      const [time, kills, level, pet, , result, guest, elite] = states[0];
      assert.ok(time > lastTick || result !== 'run', '战斗时间停止同步');
      lastTick = time;
      if (!first) {
        await shot('play');
        await shot('touch', 1);
        first = true;
      }
      if (!wild && guest !== undefined) {
        await shot('wild');
        wild = true;
      }
      if (elite !== undefined && elite !== boss) {
        await shot('boss' + elite);
        boss = elite;
      }
      if (!recovered && time > 70) {
        await pages[1].reload();
        await pages[1].waitForFunction(() => window.Bell?.app?.s?.t > 68);
        await pages[1].evaluate(control);
        assert.equal(await pages[1].evaluate(() => Bell.app.self().hero), 'angel');
        recovered = true;
      }
      if (time % 30 < 5.5 || result !== 'run')
        console.log({
          wall: Math.round((Date.now() - begin) / 1000),
          time,
          kills,
          level,
          pet,
          result,
          spread: Math.max(...states.map((s) => s[0])) - Math.min(...states.map((s) => s[0])),
        });
      if (result !== 'run') break;
      assert.equal(errors.length, 0);
    }
    await Promise.all(pages.map((page) => page.waitForSelector('.score')));
    const finals = await Promise.all(
      pages.map((page) =>
        page.evaluate(() => {
          const { s } = Bell.app;
          return {
            result: s.result,
            t: s.t,
            stats: s.players.map((p) => p.stats),
            pets: s.pets.length,
            bosses: s.bosses,
            level: s.level,
          };
        })
      )
    );
    await shot('result');
    await shot('result-phone', 1);
    for (const f of finals) assert.deepEqual(f, finals[0]);
    const f = finals[0];
    console.log(f);
    assert.equal(f.result, 'win');
    assert.ok(f.t >= 1200 && f.t <= 1320);
    assert.ok(f.pets > 0 && recovered && f.stats.every((x) => x.casts > 0));
    assert.ok((Date.now() - begin) / 1000 >= f.t - 2);
    await pages[0].click('[data-ui=again]');
    await Promise.all(pages.map((page) => page.waitForSelector('.lobby')));
  }
);
