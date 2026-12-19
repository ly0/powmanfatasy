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

async function screenPoint(page, x, y) {
  return page.evaluate(
    ([x, y]) => {
      const { board } = Bell.app;
      return [
        innerWidth / 2 + (Bell.HOME.x + x - board.cam.x) * board.scale,
        innerHeight / 2 + (Bell.HOME.y + y - board.cam.y) * board.scale,
      ];
    },
    [x, y]
  );
}

async function place(page, kind, x, y, phone = false) {
  const hotbar = page.locator('#camp-tools [data-ui="camp/plan/' + kind + '"]');
  const at = await screenPoint(page, x, y);
  if (phone) {
    await hotbar.tap();
    await page.touchscreen.tap(...at);
  } else {
    await hotbar.click();
    await page.mouse.click(...at);
  }
  await page.waitForFunction(
    (k) => Bell.app.s.buildings.some((b) => b.kind === k && b.owner === Bell.app.me),
    kind
  );
}

for (const phone of [false, true]) {
  test(
    (phone ? '触屏' : '鼠标') + '开酒店调价、从兵营出兵、点地图上的剑士学习和施法、指挥驻守、采集及读档',
    async (t) => {
      const { page, act, wait, player, ready } = await open(t, phone);
      await act('solo');
      await place(page, 'hotel', -216, 0, phone);
      await act('camp/price/0');
      await act('camp/civ/2');
      await act('camp/upgrade');
      await wait(() => Bell.app.s.buildings[1].rooms.length === 2);
      await place(page, 'barracks', 216, 0, phone);
      await act('camp/train/archer');
      await wait(() => Bell.app.s.buildings[2].queue.length === 2);
      const ticket = await page.evaluate(() => Bell.app.s.buildings[2].queue[1].id);
      await act('camp/cancel/' + ticket);
      await act('camp/train/archer');
      await act('camp/close');
      await act('camp/gather');
      assert.equal((await player()).stats.gathered, 1);
      if (!phone) {
        await page.keyboard.press('b');
        await act('camp/plan/wall');
        const [x, y] = await screenPoint(page, -108, -108),
          [end] = await screenPoint(page, 108, -108);
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(end, y, { steps: 3 });
        await page.mouse.up();
        await page.keyboard.press('Escape');
        assert.equal(
          await page.evaluate(() => Bell.app.s.buildings.filter((b) => b.kind === 'wall').length),
          4
        );
      }
      await wait(() => Bell.app.s.troops.length === 1);
      const at = await page.evaluate(() => {
        const a = Bell.app,
          u = a.s.troops[0];
        return [
          innerWidth / 2 + (u.x - a.board.cam.x) * a.board.scale,
          innerHeight / 2 + (u.y - a.board.cam.y) * a.board.scale,
        ];
      });
      if (phone) await page.touchscreen.tap(...at);
      else await page.mouse.click(...at);
      await wait(() => Bell.app.camp.id === Bell.app.s.troops[0].id);
      await act('camp/auto');
      await act('camp/teach/1');
      await act('camp/use/1');
      await act('camp/order/follow');
      await act('camp/order/post');
      const point = await screenPoint(page, 75, 179);
      if (phone) await page.touchscreen.tap(...point);
      else await page.mouse.click(...point);
      await wait(() => Bell.app.s.troops[0].mode === 'post');
      await act('camp/close');
      assert.equal((await player()).stats.casts, 0);
      await act('pause');
      await page.reload();
      await ready();
      await act('continue');
      await wait(() => Bell.app.s.troops.length === 2 && Bell.app.self().stats.income >= 33);
      const state = await page.evaluate(() => Bell.app.s);
      const [unit, archer] = state.troops;
      assert.equal(state.buildings[1].rate, 0);
      assert.equal(state.buildings[1].lv, 2);
      assert.equal(state.buildings[1].civ, 2);
      assert.equal(state.buildings[2].queue.length, 0);
      assert.equal(unit.mode, 'post');
      assert.equal(unit.casts, 1);
      assert.deepEqual(unit.skills, [0, 1]);
      assert.equal(archer.kind, 'archer');
      assert.deepEqual(archer.skills, [0, 0]);
      assert.equal(Object.keys(state.cut).length, 1);
      await act('camp/roster');
      await act('camp/group/follow');
      await wait(() => Bell.app.s.troops.every((u) => u.mode === 'follow'));
    }
  );
}

test('鼠标开局后切到触控，兼容 WebKit 合成的点击并防止误触新按钮', async (t) => {
  const { page, btn } = await open(t, true);
  await btn('solo').click();
  await page.waitForSelector('#camp-tools button');
  const tap = (down, click) =>
    page.evaluate(
      ([down, click]) => {
        const item = (k) => document.querySelector('#camp-tools [data-ui="camp/plan/' + k + '"]');
        // Mobile WebKit can issue touch down/up on id 0 and a compatibility click on mouse id 1.
        for (const type of ['pointerdown', 'pointerup']) {
          item(down).dispatchEvent(
            new PointerEvent(type, { bubbles: true, pointerId: 0, pointerType: 'touch' })
          );
        }
        item(click).dispatchEvent(
          new PointerEvent('click', { bubbles: true, pointerId: 1, pointerType: 'mouse', detail: 1 })
        );
        return Bell.app.camp.plan;
      },
      [down, click]
    );
  assert.equal(await tap('hotel', 'hotel'), 'hotel');
  assert.equal(await tap('hotel', 'barracks'), 'hotel');
  assert.equal(await tap('barracks', 'barracks'), 'barracks');
});

test('小屏从酒店切到兵营，贴近城防按钮的落点不会触发二次点击', async (t) => {
  const { page, act, wait } = await open(t, true);
  for (const [width, height] of [
    [360, 640],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    if (width === 360) await act('solo');
    else {
      await act('pause');
      await act('quit');
      await act('exitRoom');
      await act('solo');
    }
    await place(page, 'hotel', -216, 0, true);
    await act('camp/price/0');
    await page.waitForTimeout(300);
    await act('camp/plan/barracks');
    const rect = await page.locator('#stronghold .next-raid').boundingBox();
    const x = rect.x + rect.width / 2,
      y = rect.y + rect.height / 2;
    assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x, y).id, [x, y]), 'arena');
    await page.touchscreen.tap(x, y);
    await wait(() => Bell.app.s.buildings[2]?.kind === 'barracks');
    await act('camp/train/archer');
    await wait(() => Bell.app.s.buildings[2].queue.length === 2);
    assert.ok(!(await page.evaluate(() => Bell.app.self().recall)));
    await act('camp/close');
  }
});

test('触屏放置工坊、制作药剂，管理面板上仍能施放英雄技能', async (t) => {
  const { page, act, wait, player } = await open(t, true);
  await act('solo');
  await act('camp/plans');
  await act('camp/plan/mill');
  await page.touchscreen.tap(...(await screenPoint(page, -144, 144)));
  await act('camp/craft/tonic');
  assert.deepEqual((await player()).tonics, [25]);
  assert.equal((await player()).bag.gold, 330 - 80 - 32);
  await act('cast/0');
  await wait(() => Bell.app.self().stats.casts === 1);
  assert.equal(await page.locator('#camp-dock').isVisible(), true);
  await act('camp/upgrade');
  await act('camp/craft/tonic');
  assert.deepEqual((await player()).tonics, [25, 30]);
  await act('camp/close');
});
test('点远处的树自动走近采集，手动移动可打断，回城键恢复出生位置', async (t) => {
  const { page, act, wait, player } = await open(t);
  await act('solo');
  const p = await player();
  const tree = await screenPoint(page, -396, 36);
  await page.mouse.click(...tree);
  await wait(() => !!Bell.app.camp.walk);
  await page.keyboard.down('s');
  await wait(() => Bell.app.camp.walk === null);
  await page.keyboard.up('s');
  assert.equal((await player()).stats.gathered, 0);
  await page.mouse.click(...(await screenPoint(page, -396, 36)));
  await wait(() => Bell.app.self().stats.gathered === 1);
  assert.equal((await player()).bag.wood, p.bag.wood + 24);
  assert.equal((await player()).stats.casts, 0);
  assert.ok((await player()).x < p.x - 100);
  await page.keyboard.press('h');
  assert.equal((await player()).x, p.x);
  assert.equal((await player()).y, p.y);
});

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
    a.s.buildings[0].atk = 1e6;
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
      const ok = [
        '#stick',
        '.s0',
        '.s1',
        '.s2',
        '.s3',
        '#health',
        '.wave',
        '#camp-tools',
        '#stronghold .next-raid',
        '#supplies',
      ].every((selector) => {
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
  await place(a.page, 'hotel', -216, 0);
  await a.act('camp/price/2');
  await a.act('camp/close');
  await place(b.page, 'barracks', 216, 0, true);
  await b.act('camp/train/wizard');
  await a.wait(() => Bell.app.s.troops[0]?.owner === 2);
  await b.page.locator('#camp-dock .queue button', { hasText: '剑士学技能' }).tap();
  await b.act('camp/teach/0');
  await a.wait(() => Bell.app.s.troops[0].skills[0] === 1);
  await b.act('camp/close');
  await b.page.locator('#troop-list .unit').first().tap();
  await b.wait(() => Bell.app.camp.id === Bell.app.s.troops[0].id);
  const previous = await a.page.evaluate(() => Bell.app.s.t);
  await b.page.reload();
  await b.ready();
  await b.wait(() => Bell.app.s?.players[1].hero === 'angel');
  assert.equal((await b.player()).stats.casts, 1);
  assert.ok((await b.page.evaluate(() => Bell.app.s.t)) >= previous);
  await b.wait(() => Bell.app.s.buildings[1].rate === 2 && Bell.app.s.troops[0].skills[0] === 1);
  const round = host.parties.rooms.get(code).game;
  round.hurt(round.player(2), 1e4);
  await b.wait(() => Bell.app.self().hp === 0);
  await b.act('ping');
  await a.wait(() => Bell.app.s.marks[0]?.help && Bell.app.s.marks[0].by === 2);
  await a.wait(() => Bell.app.self().stats.rescues === 1);
  await b.wait(() => Bell.app.self().hp > 0 && !Bell.app.s.marks.length);
  // Isolate a manual finishing hit. Automatic garrison fire and active fields
  // can otherwise kill this one-HP fixture before the browser clicks.
  for (const p of round.s.players) p.atk = 1e6;
  for (const b of round.s.buildings) b.atk = 1e6;
  for (const u of round.s.troops) {
    u.atk = 1e6;
    u.auto = false;
  }
  round.s.zones = [];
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
