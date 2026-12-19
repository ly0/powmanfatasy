'use strict';
const { chromium } = require('playwright');
const jsQR = require('jsqr');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { once } = require('node:events');
const { createServer } = require('../server.cjs');

let browser;
before(async () => {
  browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' }
  );
});
after(async () => browser?.close());
const file = pathToFileURL(
  path.resolve(process.env.GAME_HTML || path.join(__dirname, '..', 'index.html'))
).href;
async function open(t, phone = false, url = file) {
  const page = await browser.newPage({
    viewport: phone ? { width: 390, height: 844 } : { width: 1366, height: 768 },
    hasTouch: phone,
    isMobile: phone,
    offline: url.startsWith('file:'),
  });
  const errors = [];
  page.on('pageerror', (e) => {
    if (errors.length < 3) errors.push(e.message);
  });
  page.on('requestfailed', (r) => {
    if (errors.length < 3) errors.push(r.url().slice(0, 80));
  });
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  page.setDefaultTimeout(12000);
  await page.goto(url);
  const ready = () =>
    page.waitForFunction(() => window.Bell?.app && document.getElementById('splash').hidden);
  await ready();
  const btn = (key) => page.locator('[data-ui="' + key + '"]:visible').first();
  const act = (key) => (phone ? btn(key).tap() : btn(key).click());
  const wait = (fn) => page.waitForFunction(fn);
  const player = () => page.evaluate(() => Bell.app.self());
  return { page, wait, player, btn, act, ready };
}

test('单机选人、键鼠移动和施法、闪避、三选一、暂停、刷新接续与结算', async (t) => {
  const { page, player, act, wait, ready } = await open(t);
  for (const [i, hero] of ['lotus', 'ice', 'rifle'].entries()) {
    await act('tab/' + i);
    assert.equal(await page.locator('.portrait').count(), 4);
    await act('hero/' + hero);
    await act('detail');
    assert.equal(await page.locator('.skill-row').count(), 3);
    await act('close');
  }
  await act('solo');
  await page.waitForSelector('#arena');
  const p = await player();
  await page.keyboard.down('d');
  await wait(() => Bell.app.self().x > Bell.W / 2 + 38);
  await page.keyboard.up('d');
  assert.equal((await player()).hero, 'rifle');
  assert.ok((await player()).x > p.x);
  await page.mouse.click(830, 245);
  await page.mouse.click(830, 245, { button: 'right' });
  assert.equal((await player()).stats.casts, 2);
  await page.keyboard.press('Space');
  assert.ok((await player()).cd[3] > 0);
  await wait(() => Bell.app.self().offer);
  const choice = (await player()).offer.cards[1];
  await page.keyboard.press('2');
  assert.equal((await player()).skills[choice], 1);
  await page.keyboard.press('Escape');
  const time = await page.evaluate(() => Bell.app.s.t);
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => Bell.app.s.t), time);
  await page.reload();
  await ready();
  await act('continue');
  assert.ok((await page.evaluate(() => Bell.app.s.t)) >= time);
  assert.equal((await player()).skills[choice], 1);
  // Isolate the direct, between-ticks finishing hit in a local fixture.
  await page.evaluate(() => {
    const a = Bell.app.local,
      p = a.player(1);
    a.s.mobs = [];
    a.spawnAt = 1e6;
    p.atk = 1e6;
    p.cd[0] = 0;
    const boss = a.spawn(11, { x: p.x + 112, y: p.y });
    boss.hp = 1;
  });
  await page.mouse.click(895, 384);
  await page.waitForSelector('.score');
  assert.match(await page.innerText('.score'), /守护成功/);
  await act('again');
  await wait(() => Bell.app.s.t < 3 && Bell.app.s.result === 'run');
  await act('pause');
  await act('quit');
  await act('exitRoom');
  assert.equal(await page.locator('#title').isVisible(), true);
  await act('records');
  assert.match(await page.innerText('.records'), /通关 1 局/);
});

test('野外真实移动靠近，点招募加入队伍，伙伴跟随并独立施法', async (t) => {
  const { page, wait, act } = await open(t);
  await act('solo');
  await page.evaluate(() => {
    Bell.app.local.encounter = 0;
  });
  await wait(() => !!Bell.app.s.wild);
  assert.equal(await page.locator('.hire').count(), 0);
  for (const axis of ['x', 'y']) {
    const d = await page.evaluate((k) => Bell.app.s.wild[k] - Bell.app.self()[k], axis);
    if (Math.abs(d) < 65) continue;
    const key = axis === 'x' ? (d > 0 ? 'd' : 'a') : d > 0 ? 's' : 'w';
    await page.keyboard.down(key);
    await page.waitForFunction((k) => Math.abs(Bell.app.s.wild[k] - Bell.app.self()[k]) < 52, axis);
    await page.keyboard.up(key);
  }
  await page.locator('.hire').click();
  await wait(() => Bell.app.s.pets.length === 1);
  assert.equal(await page.evaluate(() => Bell.app.s.wild), null);
  await page.keyboard.down('s');
  await page.waitForTimeout(920);
  await page.keyboard.up('s');
  await wait(() => Bell.app.s.pets[0].cast > Bell.app.s.t + 1);
  assert.equal(await page.locator('#squad-pets .sprite').count(), 1);
});

test('手机触控移动与拖动施法同时生效，竖屏、横屏控件可点且不遮血条', async (t) => {
  const { page, player, act, btn, wait } = await open(t, true);
  await act('tab/1');
  await act('hero/angel');
  await act('solo');
  await page.waitForSelector('#stick');
  const session = await page.context().newCDPSession(page);
  const touches = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
  const at = async (locator, id) => {
    const b = await locator.boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, id };
  };
  const stick = await at(page.locator('#stick'), 1),
    skill = await at(btn('cast/1'), 2);
  const moving = { ...stick, x: stick.x + 41 };
  await touches('touchStart', [stick]);
  await touches('touchMove', [moving]);
  await touches('touchStart', [moving, skill]);
  await touches('touchMove', [moving, { ...skill, x: skill.x - 75, y: skill.y - 76 }]);
  await wait(() => !!Bell.app.drag?.aim);
  const motion = await page.evaluate(() => {
    const a = Bell.app;
    return { x: a.self().x, dir: a.dragAim().x - a.self().x };
  });
  await page.waitForFunction((x) => Bell.app.self().x > x + 52, motion.x);
  const held = await page.evaluate(() => Bell.app.dragAim().x - Bell.app.self().x);
  assert.ok(motion.dir < 0 && Math.abs(held - motion.dir) < 0.01);
  await touches('touchEnd', [{ ...skill, x: skill.x - 75, y: skill.y - 76 }]);
  await wait(() => Bell.app.self().stats.casts === 1 && Bell.app.self().x > Bell.W / 2 + 20);
  await touches('touchEnd', []);
  await act('cast/0');
  assert.equal((await player()).stats.casts, 2);
  for (const [width, height] of [
    [390, 844],
    [360, 640],
    [320, 568],
    [844, 390],
    [667, 375],
  ]) {
    await page.setViewportSize({ width, height });
    const ui = await page.evaluate(() => {
      const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
      const timer = rect('.wave'),
        hp = rect('#health');
      const ok = ['#stick', '.s0', '.s1', '.s2', '.s3', '#health', '.wave'].every((selector) => {
        const b = rect(selector);
        return (
          b.width > 0 && b.x >= -1 && b.right <= innerWidth + 1 && b.top >= -1 && b.bottom <= innerHeight + 1
        );
      });
      return ok && timer.x >= hp.right;
    });
    assert.ok(ui, width + 'x' + height);
  }
  await act('pause');
  assert.equal(await page.locator('.panel.pause').isVisible(), true);
  await act('close');
  await wait(() => !Bell.app.layer);
});

test('电脑建房，解码二维码，手机用邀请链接加入、更换英雄、重连并接收同一份结算', async (t) => {
  const host = createServer({ file: ':memory:', invite: 'summer' });
  host.web.listen(0, '127.0.0.1');
  await once(host.web, 'listening');
  t.after(() => host.stop());
  const url = 'http://127.0.0.1:' + host.web.address().port + '/';
  const a = await open(t, false, url);
  await a.act('tab/1');
  await a.act('hero/mage');
  await a.act('party');
  await a.page.fill('[name=name]', '露水');
  await a.page.fill('[name=invite]', 'wrong');
  await a.page.click('[value=create]');
  await a.page.locator('#entry-error').filter({ hasText: '邀请码' }).waitFor();
  await a.page.fill('[name=invite]', 'summer');
  await a.page.click('[value=create]');
  await a.page.waitForSelector('.room-head');
  const code = await a.page.evaluate(() => Bell.app.room.code);
  await a.act('share');
  const canvas = a.page.locator('#room-qr');
  await canvas.waitFor();
  const { data, size } = await canvas.evaluate((c) => ({
    data: Array.from(c.getContext('2d').getImageData(0, 0, c.width, c.height).data),
    size: c.width,
  }));
  const decoded = jsQR(Uint8ClampedArray.from(data), size, size);
  assert.equal(decoded.data, url + '#join=' + code);
  assert.equal(await a.page.inputValue('#invite-link'), decoded.data);
  await a.act('copy');
  await a.page.waitForSelector('#toast:visible');
  await a.act('close');
  const b = await open(t, true, decoded.data);
  await b.page.fill('[name=name]', '甲');
  await b.page.fill('[name=invite]', 'summer');
  assert.equal(await b.page.inputValue('[name=code]'), code);
  await b.page.tap('[value=join]');
  await b.act('select');
  await b.act('choose/angel');
  await a.wait(() => Bell.app.room.players[1]?.hero === 'angel');
  assert.equal(await b.btn('start').count(), 0);
  await a.act('start');
  await b.wait(() => Bell.app.s?.t > 0.1);
  const radar = await b.page.locator('#radar').boundingBox();
  await b.page.touchscreen.tap(radar.x + radar.width * 0.85, radar.y + radar.height * 0.8);
  await a.wait(() => Bell.app.s.marks[0]?.by === 2 && Bell.app.s.marks[0].x > Bell.W * 0.8);
  assert.equal((await b.player()).stats.casts, 0);
  host.parties.rooms.get(code).game.player(1).hp -= 100;
  await b.act('aid/1');
  await a.wait(() => Bell.app.s.players[1].stats.heals > 0);
  assert.equal(await b.page.evaluate(() => Bell.app.s.zones.find((z) => z.kind === 'grace').buddy), 1);
  const previous = await a.page.evaluate(() => Bell.app.s.t);
  await b.page.reload();
  await b.ready();
  await b.wait(() => Bell.app.s?.players[1].hero === 'angel');
  assert.equal((await b.player()).stats.casts, 1);
  assert.ok((await b.page.evaluate(() => Bell.app.s.t)) >= previous);
  const round = host.parties.rooms.get(code).game;
  round.hurt(round.player(2), 1e4);
  await b.wait(() => Bell.app.self().hp === 0);
  await b.act('ping');
  await a.wait(() => Bell.app.s.marks[0]?.help && Bell.app.s.marks[0].by === 2);
  await a.wait(() => Bell.app.self().stats.rescues === 1);
  await b.wait(() => Bell.app.self().hp > 0 && !Bell.app.s.marks.length);
  for (const p of round.s.players) p.atk = 1e6;
  round.s.mobs = [];
  round.spawnAt = 1e6;
  const boss = round.spawn(11, { x: round.player(1).x + 80, y: round.player(1).y });
  boss.hp = 1;
  await a.act('cast/0');
  for (const c of [a, b]) {
    await c.page.waitForSelector('.score');
    assert.match(await c.page.innerText('.score'), /守护成功/);
  }
  await a.act('again');
  await b.page.waitForSelector('.lobby');
  await b.act('exitRoom');
  await a.wait(() => Bell.app.room.players.length === 1);
  await a.act('exitRoom');
  assert.equal(await a.page.locator('#title').isVisible(), true);
});

test('逐个绘制 12 名英雄的技能、全部野外伙伴、三段龙息与结算前的界面', async (t) => {
  const { page } = await open(t);
  const report = await page.evaluate(() => {
    const { app, roster, guests, heroArt, sprites } = Bell;
    const seen = [];
    for (const h of Object.values(roster)) {
      app.hero = h.id;
      app.solo();
      const a = app.local,
        p = a.player(1),
        s = a.s;
      const foe = a.spawn(11, { x: p.x + 166, y: p.y + 90 });
      foe.atk = 1000;
      s.mobs = [foe];
      for (let i = 0; i < guests.length; i++) {
        a.encounterAt(p);
        s.wild.x = p.x;
        s.wild.y = p.y;
        app.command({ op: 'hire', id: s.wild.id });
      }
      p.energy = 100;
      a.breath(foe, p, [-1, 0, 1]);
      for (const slot of [0, 1, 2]) app.cast(slot);
      for (let frame = 0; frame < 12; frame++) {
        for (let i = 0; i < 5; i++) a.step();
        app.events(a.takeEvents());
        app.board.paint(s, p.id, 1 / 6, { slot: frame % 4, x: p.x + 255, y: p.y - 40 }, frame % 2 === 0);
        app.ui.update();
      }
      if (s.pets.length !== 6 || !sprites[heroArt(p.hero)] || p.stats.casts !== 3) throw Error(h.name);
      seen.push(p.hero);
    }
    return seen;
  });
  assert.equal(report.length, 12);
});
