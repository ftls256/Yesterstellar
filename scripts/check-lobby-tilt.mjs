import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {initialState} from '../gacha.js';

const {chromium} = await import(process.env.GACHAMU_PLAYWRIGHT
  ? pathToFileURL(process.env.GACHAMU_PLAYWRIGHT).href : 'playwright');
const browser = await chromium.launch({channel: 'msedge', headless: true});
const origin = process.env.GACHAMU_TEST_URL || 'http://localhost:5173';
const errors = [];
const save = initialState(); save.player.name = '星河旅人'; save.sound = false;

async function openLobby({ios = false, deniedFirst = false} = {}) {
  const context = await browser.newContext({viewport: {width: 844, height: 390}, isMobile: true, hasTouch: true,
    userAgent: ios
      ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
      : 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'});
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(({save, ios, deniedFirst}) => {
    localStorage.setItem('gachamu-v1', JSON.stringify(save));
    window.__tiltAngle = 90;
    window.__permissionCalls = [];
    Object.defineProperty(navigator, 'platform', {configurable: true, value: ios ? 'iPhone' : 'Linux armv8l'});
    Object.defineProperty(window, 'orientation', {configurable: true, get: () => ios ? window.__tiltAngle : 270});
    Object.defineProperty(screen.orientation, 'angle', {configurable: true, get: () => ios ? 360 - window.__tiltAngle : window.__tiltAngle});
    // Keep the sensor test viewport stable; fullscreen is covered by the opening tests.
    Element.prototype.requestFullscreen = async () => {};
    screen.orientation.lock = async () => {};
    Object.defineProperty(DeviceOrientationEvent, 'requestPermission', {configurable: true,
      value: ios ? async () => {
        window.__permissionCalls.push({gesture: navigator.userActivation.isActive});
        return deniedFirst && window.__permissionCalls.length === 1 ? 'denied' : 'granted';
      } : undefined});
    const nativeQuery = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = async descriptor => {
      if (!['accelerometer', 'gyroscope'].includes(descriptor.name)) return nativeQuery(descriptor);
      const status = new EventTarget(); status.state = 'granted'; return status;
    };
  }, {save, ios, deniedFirst});
  await page.goto(origin);
  await page.locator('html.page-ready').waitFor();
  await page.locator('#start').tap();
  await page.locator('#page-loader').waitFor({state: 'hidden'});
  await page.locator('#menu.has-parallax').waitFor();
  assert.equal(await page.evaluate(() => matchMedia('(pointer:coarse)').matches && navigator.maxTouchPoints > 0 && isSecureContext), true);
  return {context, page};
}

async function send(page, beta, gamma) {
  await page.evaluate(({beta, gamma}) => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', {beta, gamma, absolute: false})), {beta, gamma});
}
async function neutral(page) {
  await page.waitForFunction(() => {
    const layer = document.querySelector('.lobby-parallax [data-depth]');
    const matrix = new DOMMatrix(layer.style.transform || undefined);
    const portrait = document.querySelector('.lobby-stage');
    const identity = document.querySelector('.lobby-player-identity');
    return Math.abs(matrix.m41) + Math.abs(matrix.m42) < .01 && Math.abs(parseFloat(portrait.style.translate) || 0) < .01 &&
      Math.abs(parseFloat(identity.style.translate) || 0) < .01;
  });
}
async function assertTilt(page, sign) {
  await page.waitForFunction(sign => {
    const layers = [...document.querySelectorAll('.lobby-parallax [data-depth]')];
    const portrait = document.querySelector('.lobby-stage');
    const tiles = [...document.querySelectorAll('.lobby-tile')];
    const identity = document.querySelector('.lobby-player-identity');
    return layers.every(layer => new DOMMatrix(layer.style.transform || undefined).m41 * sign > 1) &&
      parseFloat(portrait.style.translate) * sign > 2 &&
      parseFloat(identity.style.translate) * sign > 1 &&
      tiles.every(tile => parseFloat(tile.style.translate) * sign > 1);
  }, sign);
}
async function exerciseSensors(page) {
  // The first sample establishes a neutral pose; subsequent samples move every layer.
  await send(page, 30, 0); await neutral(page);
  await send(page, 38, 8); await assertTilt(page, 1);
  await send(page, 22, -8); await assertTilt(page, -1);

  // Reverse landscape orientation. iOS deliberately reports a conflicting Screen angle.
  await page.evaluate(() => {window.__tiltAngle = 270; window.dispatchEvent(new Event('orientationchange')); screen.orientation.dispatchEvent(new Event('change'));});
  await neutral(page);
  await send(page, 30, 0); await neutral(page);
  await send(page, 38, 8); await assertTilt(page, -1);

  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', {configurable: true, value: true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await neutral(page);
  await send(page, 45, 14); await neutral(page);
  await page.evaluate(() => {delete document.hidden; document.dispatchEvent(new Event('visibilitychange'));});
  await send(page, 30, 0); await neutral(page);
  await send(page, 38, 8); await assertTilt(page, -1);

  await page.evaluate(async () => (await import('./motion-preference.js')).setReducedMotion(true));
  await neutral(page);
  await send(page, 45, 14); await neutral(page);
  await page.evaluate(async () => (await import('./motion-preference.js')).setReducedMotion(false));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await send(page, 30, 0); await neutral(page);
  await send(page, 38, 8); await assertTilt(page, -1);

  await page.locator('[data-exit]').tap();
  await page.locator('html[data-screen="opening"]').waitFor();
  await neutral(page);
  await send(page, 45, 14); await neutral(page);
  await page.locator('#start').tap();
  await page.locator('#page-loader').waitFor({state: 'hidden'});
  await send(page, 30, 0); await neutral(page);
  await send(page, 38, 8); await assertTilt(page, -1);
}

try {
  const android = await openLobby();
  assert.equal(await android.page.locator('.tilt-permission-prompt').isVisible(), false, 'Granted Android sensor access must not need a second prompt');
  await exerciseSensors(android.page);
  assert.equal(await android.page.evaluate(() => window.__permissionCalls.length), 0);
  await android.context.close();

  const ios = await openLobby({ios: true});
  await ios.page.locator('.tilt-permission-prompt').waitFor();
  await ios.page.locator('[data-tilt-enable]').tap();
  await ios.page.locator('.tilt-permission-prompt').waitFor({state: 'hidden'});
  assert.deepEqual(await ios.page.evaluate(() => window.__permissionCalls), [{gesture: true}], 'iOS permission must run inside the user gesture');
  await exerciseSensors(ios.page);
  assert.equal(await ios.page.evaluate(() => window.__permissionCalls.length), 1, 'Returning to lobby must retain granted access');
  await ios.context.close();

  const retry = await openLobby({ios: true, deniedFirst: true});
  await retry.page.locator('[data-tilt-enable]').tap();
  await retry.page.waitForFunction(() => document.querySelector('.tilt-permission-prompt small').textContent.includes('未获得权限'));
  await retry.page.locator('[data-exit]').tap();
  await retry.page.locator('html[data-screen="opening"]').waitFor();
  await retry.page.locator('#start').tap();
  await retry.page.locator('#page-loader').waitFor({state: 'hidden'});
  await retry.page.locator('[data-tilt-enable]').tap();
  await retry.page.waitForFunction(() => window.__permissionCalls.length === 2);
  await send(retry.page, 30, 0); await neutral(retry.page);
  await send(retry.page, 38, 8); await assertTilt(retry.page, 1);
  await retry.context.close();
  assert.deepEqual(errors, []);
  console.log('通过：陀螺仪同时驱动背景/立绘/入口/玩家名牌，Android 和 iOS 授权、横屏翻转、后台恢复、游戏内减少动态效果及重进大厅均正常。');
} finally {await browser.close();}
