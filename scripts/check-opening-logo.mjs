import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {initialState, DEFAULT_OPERATOR} from '../gacha.js';
const {chromium} = await import(process.env.GACHAMU_PLAYWRIGHT
  ? pathToFileURL(process.env.GACHAMU_PLAYWRIGHT).href : 'playwright');
const browser = await chromium.launch({channel: 'msedge', headless: true});
const origin = process.env.GACHAMU_TEST_URL || 'http://localhost:5173';
const errors = [];
const save = initialState(); save.player = {name: '星河旅人', avatar: DEFAULT_OPERATOR, experience: 180}; save.sound = false;
await mkdir('.tmp/opening-logo-frames', {recursive: true});
async function open({reduced = false, mobile = false} = {}) {
  const context = await browser.newContext(mobile
    ? {viewport: {width:844,height:390}, isMobile:true, hasTouch:true}
    : {viewport: {width:1440,height:900}});
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(({save,reduced}) => {
    localStorage.setItem('gachamu-v1', JSON.stringify(save));
    localStorage.setItem('gachamu-reduced-motion', reduced ? '1' : '0');
    window.__logoTrace = [];
    new MutationObserver(() => {
      const opening = document.querySelector('#opening');
      if (opening?.dataset.logoState !== 'drawing') return;
      const entry = Number(opening.dataset.logoEntries);
      if (window.__logoTrace.some(record => record.entry === entry)) return;
      window.__logoTrace.push({entry,
        hidden: [...opening.querySelectorAll('.opening-logo-brush')].filter(node => Number(getComputedStyle(node).opacity) === 0).length,
        titleOpacity: Number(getComputedStyle(opening.querySelector('.opening-wordmark')).opacity)});
    }).observe(document, {subtree:true, attributes:true, attributeFilter:['data-logo-state','data-logo-entries']});
  }, {save,reduced});
  await page.goto(origin);
  await page.locator('html.page-ready').waitFor();
  return {context,page};
}
async function drawing(page, entry) {
  await page.waitForFunction(entry => {
    const opening = document.querySelector('#opening');
    return opening.dataset.logoState === 'drawing' && Number(opening.dataset.logoEntries) === entry;
  }, entry, {timeout:5000});
}
async function complete(page) {
  await page.waitForFunction(() => document.querySelector('#opening').dataset.logoState === 'complete', null, {timeout:7000});
  assert.equal(await page.locator('.opening-logo-brush').evaluateAll(nodes => nodes.every(node =>
    Number(getComputedStyle(node).opacity) === 1 && Math.abs(parseFloat(getComputedStyle(node).strokeDashoffset)) < .001)), true);
  assert.equal(await page.locator('.opening-wordmark').evaluate(node => Number(getComputedStyle(node).opacity)), 1);
}
async function ambient(page) {
  const result = await page.locator('.opening-wordmark-stage').evaluate(node => {
    const loops = node.getAnimations({subtree:true}).filter(animation => animation.effect.getTiming().iterations === Infinity);
    return {count: loops.length, running: loops.every(animation => animation.playState === 'running'),
      visible: getComputedStyle(node.querySelector('.opening-logo-ambient')).display !== 'none'};
  });
  assert.ok(result.count >= 28 && result.running && result.visible, JSON.stringify(result));
}
async function clockPivot(page) {
  const result = await page.locator('.opening-logo-ambient').evaluate(layer => {
    const hands = [...layer.querySelectorAll('path[stroke="#e6f9cf"]')];
    const hub = layer.querySelector('circle');
    const center = new DOMPoint(hub.cx.baseVal.value, hub.cy.baseVal.value).matrixTransform(hub.getScreenCTM());
    let maxError = 0;
    const samples = [0, 15000, 30000, 45000, 60000, 120000, 180000, 240000, 1140000, 86415000];
    hands.forEach((hand, index) => {
      const animation = hand.getAnimations()[0];
      const duration = animation.effect.getTiming().duration;
      const previous = animation.currentTime;
      animation.pause();
      for (const time of samples) {
        animation.currentTime = time;
        const start = hand.getPointAtLength(0).matrixTransform(hand.getScreenCTM());
        const end = hand.getPointAtLength(hand.getTotalLength()).matrixTransform(hand.getScreenCTM());
        const [dx, dy] = index ? [36, -11] : [-28, -19];
        const angle = time / duration * 2 * Math.PI;
        const expected = new DOMPoint(194 + dx * Math.cos(angle) - dy * Math.sin(angle),
          86 + dx * Math.sin(angle) + dy * Math.cos(angle)).matrixTransform(layer.ownerSVGElement.getScreenCTM());
        maxError = Math.max(maxError, Math.hypot(start.x-center.x, start.y-center.y),
          Math.hypot(end.x-expected.x, end.y-expected.y));
      }
      animation.currentTime = previous;
      animation.play();
    });
    return {count: hands.length, maxError};
  });
  assert.equal(result.count, 2);
  assert.ok(result.maxError < .05, `Clock hand pivot/position error: ${JSON.stringify(result)}`);
}
async function enter(page) {
  await page.locator('#start').click();
  await page.locator('#page-loader').waitFor({state:'hidden'});
  assert.equal(await page.locator('#opening').getAttribute('data-logo-state'), 'pending');
  assert.equal(await page.locator('.home-brand img').getAttribute('src'), 'assets/opening-wordmark.svg');
  assert.equal(await page.locator('.home-brand').evaluate(node => node.getAnimations({subtree:true}).length), 0);
  assert.equal(await page.locator('.opening-wordmark-stage').evaluate(node => node.getAnimations({subtree:true}).length), 0);
}
async function exit(page) {
  await page.locator('[data-exit]').click();
  await page.locator('html[data-screen="opening"]').waitFor();
}
try {
  const {page,context} = await open();
  await drawing(page,1);
  const initial = await page.evaluate(() => window.__logoTrace[0]);
  assert.ok(initial.hidden >= 10 && initial.titleOpacity < .1, JSON.stringify(initial));
  await page.waitForFunction(() => [...document.querySelectorAll('.opening-logo-brush')].some(node => {
    const style = getComputedStyle(node), offset = parseFloat(style.strokeDashoffset);
    return Number(style.opacity) > .5 && offset > .02 && offset < .98;
  }));
  assert.equal(await page.locator('.opening-logo-accents #opening-entry-star-river path').evaluateAll(nodes => nodes.every(node =>
    node.getAttribute('mask')?.startsWith('url(#opening-entry-brush-'))), true, 'Star trails must be drawn by stroke masks, not just faded as one image');
  await complete(page);
  await ambient(page);
  await clockPivot(page);
  const sampleAmbient = () => page.locator('.opening-wordmark-stage').evaluate(node => node.getAnimations({subtree:true}).map(animation => animation.currentTime));
  const idleBefore = await sampleAmbient();
  await page.waitForTimeout(180);
  const idleAfter = await sampleAmbient();
  assert.ok(idleAfter.every((time,index) => time > idleBefore[index]), 'Ambient effects must keep advancing after entry');
  await page.evaluate(() => {
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const pausedIdle = await sampleAmbient();
  await page.waitForTimeout(180);
  assert.deepEqual(await sampleAmbient(), pausedIdle, 'Ambient effects must pause while backgrounded');
  await page.evaluate(() => {delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});
  await ambient(page);
  await page.screenshot({path:'.tmp/opening-logo-complete.png'});
  const staticSvg = await (await page.request.get(origin+'/assets/opening-wordmark.svg')).text();
  assert.equal(staticSvg.includes('<animate'), false, 'The shared topbar asset must stay static');
  await enter(page);
  await exit(page); await drawing(page,2);
  await enter(page); // Cancel mid-draw; a stale completion must not affect the lobby.
  await page.waitForTimeout(180);
  assert.equal(await page.locator('#opening').getAttribute('data-logo-state'), 'pending');
  await exit(page); await drawing(page,3);

  // Pause and seek only the opening's animations to export a readable review GIF.
  const bounds = await page.locator('.opening-logo').boundingBox();
  const clip = {x:Math.floor(bounds.x-14), y:Math.floor(bounds.y-14), width:Math.ceil(bounds.width+28), height:Math.ceil(bounds.height+28)};
  await page.evaluate(() => {
    const opening = document.querySelector('#opening');
    window.__logoPreview = [...opening.querySelector('.opening-wordmark-stage').getAnimations({subtree:true}),
      ...opening.querySelector('.opening-logo small').getAnimations()];
    for (const animation of window.__logoPreview) animation.pause();
  });
  for (let frame=0; frame<19; frame++) {
    await page.evaluate(time => {for (const animation of window.__logoPreview) animation.currentTime = time;}, frame*140);
    await page.screenshot({path:`.tmp/opening-logo-frames/${String(frame).padStart(2,'0')}.png`, clip});
  }
  await page.evaluate(() => {for (const animation of window.__logoPreview) animation.finish();});
  await complete(page);
  await page.screenshot({path:'.tmp/opening-logo-frames/19.png',clip});
  await enter(page); await exit(page); await drawing(page,4);
  await page.waitForTimeout(220);
  await page.evaluate(() => {
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => document.querySelector('.opening-wordmark-stage').getAnimations({subtree:true})
    .every(animation => ['paused','finished'].includes(animation.playState)));
  const before = await page.locator('.opening-wordmark-stage').evaluate(node => node.getAnimations({subtree:true}).map(animation=>animation.currentTime));
  await page.waitForTimeout(160);
  const after = await page.locator('.opening-wordmark-stage').evaluate(node => node.getAnimations({subtree:true}).map(animation=>animation.currentTime));
  assert.deepEqual(after,before, 'Logo drawing must pause while backgrounded');
  await page.evaluate(() => {delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});
  await complete(page);
  assert.equal(await page.locator('#opening').getAttribute('data-logo-entries'),'4');
  await page.evaluate(() => {window.dispatchEvent(new Event('pagehide'));window.dispatchEvent(new Event('pageshow'));});
  await drawing(page,5);
  await page.evaluate(async () => (await import('./motion-preference.js')).setReducedMotion(true));
  await complete(page);
  assert.equal(await page.locator('.opening-wordmark-stage').evaluate(node=>node.getAnimations({subtree:true}).length),0);
  await page.evaluate(async () => (await import('./motion-preference.js')).setReducedMotion(false));
  assert.equal(await page.locator('#opening').getAttribute('data-logo-state'),'complete');
  await ambient(page);
  await enter(page); await exit(page); await drawing(page,6);
  await complete(page);
  await context.close();

  const reduced = await open({reduced:true});
  await complete(reduced.page);
  assert.equal(await reduced.page.evaluate(()=>window.__logoTrace.length),0);
  await reduced.context.close();
  const mobile = await open({mobile:true});
  await drawing(mobile.page,1);
  await mobile.page.locator('#start').tap();
  await mobile.page.locator('#page-loader').waitFor({state:'hidden'});
  assert.equal(await mobile.page.locator('#menu').isVisible(),true,'The decorative animation must not block touch entry');
  assert.deepEqual(errors,[]);
  await mobile.context.close();
  console.log('通过：入场描绘、常态独立循环、后台暂停恢复、退出取消和重进重播、减少动态效果开关、静态顶栏、触屏进入，无页面错误。');
} finally {await browser.close();}
