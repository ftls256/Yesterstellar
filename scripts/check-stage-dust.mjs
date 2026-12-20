import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {initialState} from '../gacha.js';

const {chromium} = await import(process.env.GACHAMU_PLAYWRIGHT
  ? pathToFileURL(process.env.GACHAMU_PLAYWRIGHT).href : 'playwright');
const origin = process.env.GACHAMU_TEST_URL || 'http://localhost:5173';
const browser = await chromium.launch({channel: 'msedge', headless: true});
const errors = [];
const state = initialState();
state.player.name = '星河旅人';
state.sound = false;

async function assertNoHomeDust(page) {
  assert.equal(await page.locator('.stage-dust, .lobby-particles').count(), 0, 'Home must have no particle layer');
}
async function openStages(options = {}) {
  const context = await browser.newContext({viewport: {width: 1440, height: 900}, ...options});
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(save => localStorage.setItem('gachamu-v1', JSON.stringify(save)), state);
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      const layer = document.querySelector('.stage-dust');
      if (!layer?.childElementCount) return;
      const key = layer.dataset.active === 'true' ? '__dustEntry' : '__dustPreload';
      if (window[key]) return;
      const motes = [...layer.children];
      window[key] = {
        ready: document.documentElement.classList.contains('page-ready'),
        opacity: Number(getComputedStyle(layer).opacity),
        transition: getComputedStyle(layer).transitionDuration,
        count: motes.length,
        visible: motes.filter(node => Number(getComputedStyle(node).opacity) >= .29).length,
      };
    });
    observer.observe(document, {subtree: true, childList: true, attributes: true,
      attributeFilter: ['data-active', 'class']});
  });
  await page.goto(origin);
  await page.locator('html.page-ready').waitFor();
  await assertNoHomeDust(page);
  await page.locator('#start').click();
  await page.locator('#page-loader').waitFor({state: 'hidden'});
  await assertNoHomeDust(page);
  const tiltLater = page.locator('[data-tilt-later]');
  if (await tiltLater.isVisible()) {
    await tiltLater.click();
    await page.locator('.tilt-permission-prompt').waitFor({state: 'hidden'});
  }
  await page.locator('.lobby-tile-primary').click();
  await page.waitForURL('**/stages.html');
  await page.locator('html.page-ready').waitFor();
  return {context, page};
}
async function active(page, value) {
  await page.waitForFunction(expected =>
    document.querySelector('.stage-dust')?.dataset.active === String(expected), value);
}
async function playState(page) {
  return page.locator('.stage-dust-mote').first().evaluate(node => getComputedStyle(node).animationPlayState);
}
async function assertLayers(page) {
  assert.equal(await page.evaluate(() => {
    const layer = document.querySelector('.stage-dust');
    const route = document.querySelector('#stage-route');
    const map = document.querySelector('#stage-map');
    return layer.parentElement === map && route.parentElement === map &&
      map.firstElementChild === route && Number(getComputedStyle(layer).zIndex) < Number(getComputedStyle(route).zIndex) &&
      getComputedStyle(map).isolation === 'isolate';
  }), true, 'Dust must stay behind nodes without replacing the panned first child');
}

try {
  const {page, context} = await openStages();
  await active(page, true);
  const initialDust = await page.evaluate(() => ({preload: window.__dustPreload, entry: window.__dustEntry}));
  assert.equal(initialDust.preload.ready, false, 'Dust must be populated before the loading screen finishes');
  for (const snapshot of [initialDust.preload, initialDust.entry]) {
    assert.ok(snapshot.count >= 48);
    assert.equal(snapshot.opacity, 1, 'Dust layer must be visible immediately');
    assert.equal(snapshot.transition, '0s', 'Dust must not wait for a fade-in');
    assert.equal(snapshot.visible, snapshot.count, 'Every mote must start in its visible animation phase');
  }
  assert.equal(await page.locator('.stage-dust').count(), 1);
  assert.equal(await page.locator('.lobby-particles, .lobby-particle-star').count(), 0);
  assert.equal(await playState(page), 'running');
  assert.equal(await page.locator('.stage-dust').getAttribute('aria-hidden'), 'true');
  assert.equal(await page.locator('.stage-dust').evaluate(node => getComputedStyle(node).pointerEvents), 'none');
  await assertLayers(page);
  assert.equal(await page.locator('.stage-dust-mote').evaluateAll(nodes => nodes.every(node => {
    const size = parseFloat(node.style.getPropertyValue('--dust-size'));
    return size >= 1.8 && size <= 8 && getComputedStyle(node, '::before').boxShadow === 'none';
  })), true, 'Dust must use small soft flecks, without glowing star shapes');
  const first = page.locator('.stage-dust-mote').first();
  const before = await first.evaluate(node => getComputedStyle(node).transform);
  await page.waitForTimeout(350);
  assert.notEqual(await first.evaluate(node => getComputedStyle(node).transform), before, 'Dust must drift');
  for (const selector of ['.stage-node', '.return-home']) {
    assert.equal(await page.locator(selector).first().evaluate(node => {
      const box = node.getBoundingClientRect();
      return node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    }), true, `${selector} must remain clickable`);
  }

  // Drag the route, not the decorative dust. Verify the dust viewport stays still.
  const map = page.locator('#stage-map');
  const bounds = await map.boundingBox();
  const dustBounds = await page.locator('.stage-dust').boundingBox();
  await page.mouse.move(bounds.x + bounds.width * .8, bounds.y + bounds.height * .88);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * .35, bounds.y + bounds.height * .88, {steps: 15});
  await page.mouse.up();
  await page.waitForFunction(() => new DOMMatrix(getComputedStyle(document.querySelector('#stage-route')).transform).m41 < -100);
  assert.deepEqual(await page.locator('.stage-dust').boundingBox(), dustBounds);
  await map.focus();
  const previousOffset = await page.locator('#stage-route').evaluate(node => new DOMMatrix(getComputedStyle(node).transform).m41);
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(offset => new DOMMatrix(getComputedStyle(document.querySelector('#stage-route')).transform).m41 > offset + 20, previousOffset);

  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', {configurable: true, value: true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await active(page, false);
  assert.equal(await playState(page), 'paused');
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await active(page, true);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await active(page, false);
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await active(page, true);

  await page.emulateMedia({reducedMotion: 'reduce'});
  await active(page, false);
  assert.equal(await page.locator('.stage-dust').isVisible(), false);
  assert.equal(await first.evaluate(node => getComputedStyle(node).animationName), 'none');
  await page.emulateMedia({reducedMotion: 'no-preference'});
  await active(page, true);
  for (const [width, height] of [[1920,1080], [1280,720], [390,844], [320,568], [844,390]]) {
    await page.setViewportSize({width, height});
    await page.waitForFunction(() => {
      const map = document.querySelector('#stage-map');
      const expected = Math.max(48, Math.min(144, Math.round(map.clientWidth * map.clientHeight / 10000)));
      return document.querySelectorAll('.stage-dust-mote').length === expected;
    });
    assert.equal(await page.locator('.stage-dust').count(), 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await assertLayers(page);
  }
  await page.setViewportSize({width: 1920, height: 1080});
  await page.waitForFunction(() => Math.abs(new DOMMatrix(getComputedStyle(document.querySelector('#stage-route')).transform).m41) < 1);
  await page.setViewportSize({width: 1440, height: 900});
  await mkdir('.tmp', {recursive: true});
  await page.screenshot({path: '.tmp/stage-dust-desktop.png'});

  // A real node click must still open its battle, and return must not duplicate dust.
  const destination = await page.locator('.stage-node').first().getAttribute('href');
  await page.locator('.stage-node').first().click();
  await page.waitForURL(url => url.pathname.endsWith('/battle.html'));
  assert.equal(new URL(page.url()).search, new URL(destination, origin).search);
  await page.goBack();
  await page.locator('html[data-page="stages"].page-ready').waitFor();
  await active(page, true);
  assert.equal(await page.locator('.stage-dust').count(), 1);
  await page.locator('.return-home').click();
  await page.locator('html[data-page="home"].page-ready').waitFor();
  await assertNoHomeDust(page);
  await page.locator('.lobby-tile-primary').click();
  await page.locator('html[data-page="stages"].page-ready').waitFor();
  await active(page, true);
  assert.equal(await page.locator('.stage-dust').count(), 1);
  await context.close();

  const reduced = await openStages({reducedMotion: 'reduce'});
  await active(reduced.page, false);
  assert.equal(await reduced.page.locator('.stage-dust-mote').count(), 0);
  await reduced.page.emulateMedia({reducedMotion: 'no-preference'});
  await active(reduced.page, true);
  assert.ok(await reduced.page.locator('.stage-dust-mote').count() >= 48);
  await reduced.context.close();

  const mobile = await openStages({viewport: {width: 844, height: 390}, isMobile: true, hasTouch: true});
  await active(mobile.page, true);
  await assertLayers(mobile.page);
  assert.equal(await mobile.page.locator('.stage-dust-mote').count(), 48);
  await mobile.page.screenshot({path: '.tmp/stage-dust-mobile.png'});
  await mobile.context.close();
  assert.deepEqual(errors, []);
  console.log('通过：主界面无粒子、选关尘埃形态与漂浮、节点下方层级、地图拖动和键盘平移、真实选关及返回、后台暂停、减少动画设置、五档视口和触屏横屏，无页面错误。');
} finally {
  await browser.close();
}
