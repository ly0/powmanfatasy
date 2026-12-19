'use strict';
// Run in an environment with Playwright and Chrome installed. No server required.
// Use GAME_HTML to test the packed, single-file version in an empty directory.
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const file = pathToFileURL(
  path.resolve(process.env.GAME_HTML || path.join(__dirname, '..', 'index.html'))
).href;
let browser;
before(async () => {
  browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' }
  );
});
after(async () => browser?.close());
async function session(t, width = 1366, height = 768, touch = false) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    offline: true,
  });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('requestfailed', (r) => errors.push('Load failed ' + r.url().slice(0, 100)));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  page.setDefaultTimeout(5500);
  await page.goto(file);
  const ready = () =>
    page.waitForFunction(() => window.Valley?.app && document.getElementById('loading').hidden);
  await ready();
  const click = async (act) => {
    const b = page.locator('[data-act="' + act + '"]:visible').last();
    if (touch) await b.tap();
    else await b.click();
  };
  const at = async (x, y) => {
    const p = await page.evaluate(([x, y]) => Valley.app.view.screen({ x, y }), [x, y]);
    assert.ok(p.x >= 0 && p.x < width && p.y >= 0 && p.y < height, 'target outside viewport');
    if (touch) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
  };
  const state = () => page.evaluate(() => JSON.parse(Valley.app.g.snapshot()));
  return { page, ready, click, at, state };
}
test('桌面离线实玩，建造、调价、文明、兵营、点化、转职、进攻、获胜后继续', async (t) => {
  const { page, click, at, state } = await session(t);
  await click('pause');
  await click('build/hotel');
  await at(1084, 435); // the river is not a valid site
  assert.equal((await state()).buildings.length, 12);
  await at(886, 357);
  await click('rate/2');
  assert.equal((await state()).buildings.find((b) => b.kind === 'hotel').rate, 2);
  await click('civ');
  await click('research/dao');
  await click('build/temple');
  await at(850, 613);
  await click('clear');
  await click('build/barracks');
  await at(630, 607);
  await click('train/knight');
  await click('train/adept');
  await click('train/archer');
  assert.equal((await state()).buildings.find((b) => b.kind === 'barracks').queue.length, 3);
  await click('cancel/2');
  await click('clear');
  await at(707, 489);
  await click('skill/0');
  await click('ability');
  await at(707, 489);
  await click('skill/1');
  const knight = (await state()).units[0];
  assert.equal(knight.level, 2);
  assert.deepEqual(knight.skills, [0, 1]);
  await at(811, 465);
  await click('career');
  await click('retrain/dao');
  await click('skill/0');
  assert.equal((await state()).units[1].kind, 'adept');
  await click('speed');
  await click('speed');
  await click('pause');
  await page.waitForFunction(
    () => Valley.app.g.s.stats.trained === 2 && Valley.app.g.s.stats.earn >= 28,
    null,
    { timeout: 12000 }
  );
  await click('all');
  await click('attack');
  await page.waitForFunction(() => Valley.app.g.s.cleared.fang > 0, null, { timeout: 24000 });
  assert.equal((await state()).result, 'play');
  assert.equal((await state()).buildings.filter((b) => b.enemy).length, 8);
  await page.keyboard.press('m');
  assert.match(await page.locator('.atlas-count').innerText(), /攻克据点 1/);
  await click('close');
  await click('home');
});
test('浏览器独立手动存档、自动恢复、重新开局', async (t) => {
  const { page, click, at, ready, state } = await session(t, 1280, 720);
  await page.keyboard.press('1');
  await at(886, 357);
  await click('menu');
  await click('save');
  await click('close');
  await click('civ');
  await click('research/arc');
  await click('build/academy');
  await at(850, 619);
  await click('ability');
  await at(923, 496);
  assert.ok((await state()).abilityLeft > 0);
  await click('menu');
  await click('load');
  await click('confirm');
  assert.equal((await state()).main, null);
  assert.equal((await state()).buildings.length, 13);
  await click('civ');
  await click('research/tech');
  await click('build/factory');
  await at(850, 614);
  await click('ability');
  await at(1380, 441);
  assert.ok((await state()).raid > 0);
  await page.reload();
  await ready();
  assert.equal((await state()).main, 'tech');
  assert.ok((await state()).abilityLeft > 0);
  await click('menu');
  await click('restart');
  await click('confirm');
  assert.equal((await state()).buildings.length, 12);
  await click('menu');
  await click('load');
  await click('confirm');
  assert.equal((await state()).buildings.length, 13);
});
test('手机竖屏触控建造、招兵、学技能、文明面板滚动和下达进攻指令', async (t) => {
  const { click, at, state } = await session(t, 390, 844, true);
  await click('build/hotel');
  await at(638, 610);
  await click('clear');
  await at(707, 488);
  await click('skill/0');
  assert.deepEqual((await state()).units[0].skills, [0]);
  await click('clear');
  await click('civ');
  await click('research/tech');
  await click('close');
  await click('build/barracks');
  await at(875, 360);
  await click('train/gunner');
  assert.equal((await state()).buildings.find((o) => o.kind === 'barracks').queue[0].kind, 'gunner');
  await click('all');
  await click('attack');
  assert.ok((await state()).units.some((u) => u.order?.type === 'attack'));
});
test('鼠标框选、移动、滚轮缩放、小地图定位、取消', async (t) => {
  const { page, click, state } = await session(t, 1440, 900);
  const pts = await page.evaluate(() =>
    [
      { x: 660, y: 420 },
      { x: 838, y: 530 },
      { x: 840, y: 602 },
    ].map((p) => Valley.app.view.screen(p))
  );
  await page.mouse.move(pts[0].x, pts[0].y);
  await page.mouse.down();
  await page.mouse.move(pts[1].x, pts[1].y, { steps: 4 });
  await page.mouse.up();
  assert.equal(await page.locator('.member').count(), 2);
  await page.mouse.click(pts[2].x, pts[2].y, { button: 'right' });
  assert.ok((await state()).units.slice(0, 2).every((u) => u.order?.type === 'move'));
  await page.mouse.wheel(0, -350);
  await page.waitForFunction(() => Valley.app.view.cam.z > 1);
  await page.locator('#mini').click({ position: { x: 160, y: 42 } });
  assert.ok(await page.evaluate(() => Valley.app.view.cam.x > 900));
  await page.keyboard.press('Escape');
  await click('home');
  assert.equal(await page.evaluate(() => Valley.app.view.cam.z), 1);
});
test('小屏横向可滚动到研究按钮', async (t) => {
  const { click, state } = await session(t, 812, 375, true);
  await click('civ');
  await click('research/arc');
  assert.equal((await state()).main, 'arc');
});
test('世界地图能派兵出谷、跟随、开通驿站并调遣回城', async (t) => {
  const { page, click, state } = await session(t, 1440, 900);
  const mark = async (id) => {
    const box = await page.locator('#atlas-map').boundingBox();
    const [x, y] = await page.evaluate((id) => {
      const { land, sites, app } = Valley;
      const p = id === 0 ? app.g.find('hall') : sites[-id - 1];
      return [(p.x - land.x) / land.w, (p.y - land.y) / land.h];
    }, id);
    await page.mouse.click(box.x + 3 + (box.width - 6) * x, box.y + 3 + (box.height - 6) * y);
  };
  await click('speed');
  await click('speed');
  await click('all');
  await page.keyboard.press('m');
  await mark(-1);
  await click('march');
  await page.waitForFunction(() => Valley.app.g.s.marks.includes(-1), null, { timeout: 16000 });
  assert.ok(await page.evaluate(() => Valley.app.view.cam.x < 0 && Valley.app.ui.follow));
  await click('atlas');
  await mark(0);
  await click('transit/0');
  assert.ok((await state()).travel > 0);
  assert.ok(
    await page.evaluate(() => Valley.app.g.allies.every((u) => Valley.dist(u, Valley.app.g.home()) < 150))
  );
});
