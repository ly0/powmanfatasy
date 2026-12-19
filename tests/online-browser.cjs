'use strict';
// Use a private, disposable server and separate browser profiles, never the live world.
const { chromium } = require('playwright');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server.cjs');

async function connect(browser, url, name, errors, phone = false) {
  const page = await browser.newPage(
    phone
      ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
      : { viewport: { width: 1440, height: 900 } }
  );
  page.setDefaultTimeout(10000);
  page.on('pageerror', (e) => errors.push(e.message));
  const click = async (act) => {
    const button = page.locator('[data-act="' + act + '"]:visible').last();
    if (phone) await button.tap();
    else await button.click();
  };
  const at = async (x, y) => {
    const p = await page.evaluate(({ x, y }) => Valley.app.view.screen({ x, y }), { x, y });
    if (phone) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
  };
  const state = () => page.evaluate(() => Valley.app.g.s);
  const online = () => page.waitForFunction(() => window.Valley?.app?.ui.live.connected === true);
  await page.goto(url);
  await page.waitForSelector('#enter-world');
  if (name) {
    await page.fill('input[name=name]', name);
    await page.click('#enter-world button');
    await online();
  }
  return { page, click, at, state, online };
}

test('两个浏览器加入同一世界，联机经营、互访、消息、跨设备登录及重启后重连', async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'valley-browser-'));
  const browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' }
  );
  let host;
  const errors = [];
  t.after(async () => {
    await browser.close();
    await host?.stop();
    fs.rmSync(folder, { recursive: true, force: true });
    assert.deepEqual(errors, []);
  });
  const launch = async (port) => {
    host = createServer({ file: path.join(folder, 'test.sqlite') });
    host.web.listen(port, '127.0.0.1');
    await once(host.web, 'listening');
    return host.web.address().port;
  };
  const port = await launch(0),
    url = 'http://127.0.0.1:' + port + '/town.html';
  const one = await connect(browser, url, '青云', errors);
  const two = await connect(browser, url, '星河', errors, true);
  await one.page.waitForFunction(() => Valley.app.g.s.people[2]?.online);
  assert.equal((await one.state()).uid, 1);
  assert.equal((await two.state()).uid, 2);
  assert.equal(await two.page.locator('#pause').isVisible(), false);
  await one.click('build/hotel');
  await one.at(886, 357);
  await one.click('rate/2');
  await two.page.waitForFunction(() => Valley.app.g.s.buildings.some((b) => b.kind === 'hotel'));
  const remoteInn = (await two.state()).buildings.find((b) => b.kind === 'hotel');
  assert.equal(remoteInn.owner, 1);
  assert.equal(remoteInn.earned, undefined);
  await two.click('build/barracks');
  const base = (await two.state()).buildings.find((o) => o.owner === 2 && o.kind === 'hall');
  await two.at(base.x, base.y + 158);
  await two.click('train/knight');
  for (const [client, school] of [
    [one, 'dao'],
    [two, 'arc'],
  ]) {
    await client.click('civ');
    await client.click('research/' + school);
    await client.page.waitForFunction((school) => Valley.app.g.s.main === school, school);
    await client.click('close');
  }
  await one.click('clear');
  await one.at(707, 489);
  await one.click('skill/0');
  await one.page.waitForFunction(() => Valley.app.g.allies[0].skills.includes(0));
  await one.click('members');
  const text = '在西风驿碰面 <b>集合</b>';
  await one.page.fill('[name=message]', text);
  await one.page.click('#world-chat button');
  await two.click('members');
  await two.page.locator('.post').filter({ hasText: text }).waitFor();
  assert.equal(await two.page.locator('.post').filter({ hasText: text }).locator('b').count(), 1);
  await two.click('aid/1');
  await one.page.locator('.post.event').filter({ hasText: '赠送了 50 金币' }).waitFor();
  await two.click('visit/1');
  assert.match(await two.page.locator('#dock').innerText(), /青云/);
  assert.equal(await two.page.locator('#dock [data-act=upgrade]').count(), 0);
  await one.click('identity');
  const token = await one.page.inputValue('#my-code');
  assert.equal(token.length, 32);
  await one.page.close();
  await two.page.waitForFunction(() => !Valley.app.g.s.people[1].online);
  const remote = await connect(browser, url, null, errors);
  await remote.click('recover');
  await remote.page.fill('[name=recovery]', token);
  await remote.page.click('#enter-world button');
  await remote.online();
  assert.equal((await remote.state()).uid, 1);
  await two.page.waitForFunction(() => Valley.app.g.s.stats.trained === 1);
  const before = (await remote.state()).time;
  await host.stop();
  await two.page.waitForFunction(() => !Valley.app.ui.live.connected);
  await launch(port);
  await Promise.all([two.online(), remote.online()]);
  assert.ok((await remote.state()).time >= before);
  assert.equal((await remote.state()).main, 'dao');
  assert.equal((await two.state()).main, 'arc');
  assert.equal((await remote.state()).buildings.find((b) => b.kind === 'hotel').rate, 2);
  await remote.page.reload();
  await remote.online();
  assert.deepEqual((await remote.state()).units.find((u) => u.owner === 1).skills, [0]);
  await remote.click('menu');
  await remote.click('solo');
  assert.equal((await remote.state()).main, null);
  await remote.click('menu');
  await remote.click('join');
  await remote.click('rejoin');
  await remote.online();
  assert.equal((await remote.state()).main, 'dao');
});
