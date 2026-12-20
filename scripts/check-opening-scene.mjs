import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {initialState} from '../gacha.js';

const {chromium} = await import(process.env.GACHAMU_PLAYWRIGHT
  ? pathToFileURL(process.env.GACHAMU_PLAYWRIGHT).href : 'playwright');
const origin = process.env.GACHAMU_TEST_URL || 'http://localhost:5173';
const browser = await chromium.launch({channel: 'msedge', headless: true});
const errors = [], failedAssets = [], roadSamples = [];
const state = initialState(); state.player.name = '星河旅人'; state.sound = false;
await mkdir('.tmp', {recursive: true});

async function open(options = {}, noWebgl = false) {
  const context = await browser.newContext({viewport: {width: 1440, height: 900}, ...options});
  const reduced = options.reducedMotion === 'reduce';
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400 && /opening|home|index/.test(response.url())) failedAssets.push(response.url());
  });
  await page.addInitScript(({save, noWebgl, reduced}) => {
    localStorage.setItem('gachamu-v1', JSON.stringify(save));
    localStorage.setItem('gachamu-reduced-motion', reduced ? '1' : '0');
    if (noWebgl) {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, ...args) {
        return type === 'webgl' ? null : getContext.call(this, type, ...args);
      };
    }
  }, {save: state, noWebgl, reduced});
  await page.goto(origin);
  await page.locator('html.page-ready').waitFor();
  return {context, page};
}
async function playing(page, expected) {
  try {
    await page.waitForFunction(expected => document.querySelector('#opening').dataset.playing === String(expected), expected, {timeout: 5000});
  } catch (error) {
    console.error('Opening state:', await page.evaluate(() => ({
      playing: document.querySelector('#opening').dataset.playing,
      screen: document.documentElement.dataset.screen,
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      hidden: document.hidden,
      animation: getComputedStyle(document.querySelector('.opening-street-camera')).animationName,
    })), 'Page errors:', errors);
    throw error;
  }
}
async function assertFits(page) {
  const result = await page.evaluate(() => {
    const opening = document.querySelector('#opening').getBoundingClientRect();
    const title = document.querySelector('.opening-logo').getBoundingClientRect();
    const start = document.querySelector('#start').getBoundingClientRect();
    const within = box => box.left >= -.5 && box.top >= -.5 && box.right <= innerWidth + .5 && box.bottom <= innerHeight + .5;
    const overlap = !(title.right <= start.left || title.left >= start.right || title.bottom <= start.top || title.top >= start.bottom);
    return {title: within(title), start: within(start), footerAbsent: !document.querySelector('.opening-footer'), overlap,
      full: Math.abs(opening.width - innerWidth) < 1 && Math.abs(opening.height - innerHeight) < 1,
      overflow: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight};
  });
  assert.deepEqual(result, {title: true, start: true, footerAbsent: true, overlap: false, full: true, overflow: false});
}
async function assertRoadRain(page) {
  const result = await page.evaluate(() => {
    const camera = document.querySelector('.opening-street-camera');
    const plane = document.querySelector('.opening-rain-impacts');
    const rect = camera.getBoundingClientRect();
    const scaleX = rect.width / camera.clientWidth, scaleY = rect.height / camera.clientHeight;
    const shiftX = parseFloat(plane.style.getPropertyValue('--street-shift-x')) || 0;
    const shiftY = parseFloat(plane.style.getPropertyValue('--street-shift-y')) || 0;
    const bands = {far: [], mid: [], near: []}, footprints = [];
    let error = 0;
    for (const node of plane.children) {
      if (node.hidden) continue;
      footprints.push({x: Number(node.dataset.sourceX), y: Number(node.dataset.sourceY),
        rx: Number(node.dataset.sourceRadiusX), ry: Number(node.dataset.sourceRadiusY)});
      const point = node.getBoundingClientRect();
      const depth = parseFloat(node.style.getPropertyValue('--impact-depth'));
      const expectedX = rect.left + (parseFloat(node.style.left) + shiftX * depth) * scaleX;
      const expectedY = rect.top + (parseFloat(node.style.top) + shiftY * depth) * scaleY;
      error = Math.max(error, Math.abs(point.left - expectedX), Math.abs(point.top - expectedY));
      if (point.left >= 0 && point.left <= innerWidth && point.top >= 0 && point.top <= innerHeight) bands[node.dataset.band].push(point.top / innerHeight);
    }
    const mean = list => list.reduce((sum, value) => sum + value, 0) / list.length;
    return {counts: Object.values(bands).map(list => list.length), far: mean(bands.far), near: mean(bands.near), error,
      anchored: plane.parentElement === camera, footprints};
  });
  const {footprints, ...summary} = result;
  roadSamples.push(...footprints);
  assert.equal(result.anchored, true, 'Ground rain must share the street picture plane');
  assert.ok(result.counts.every(count => count >= 4), `Every road depth must have visible rain: ${JSON.stringify(summary)}`);
  assert.ok(result.far < result.near - .025, 'Rain must extend across the actual visible road depth');
  assert.ok(result.error < 1.5, `Rain must track the street projection: ${JSON.stringify(summary)}`);
}
async function assertAirRain(page) {
  const result = await page.evaluate(() => {
    const air = document.querySelector('.opening-rain-atmosphere');
    const camera = document.querySelector('.opening-street-camera');
    const shape = document.querySelector('.opening-air-rain-cutout');
    const plane = document.querySelector('.opening-rain-impacts');
    const width = camera.clientWidth, height = camera.clientHeight;
    const cameraBox = camera.getBoundingClientRect(), airBox = air.getBoundingClientRect();
    const inside = (x, y) => shape.isPointInFill(new DOMPoint(x, y));
    const shiftX = parseFloat(plane.style.getPropertyValue('--street-shift-x')) || 0;
    const shiftY = parseFloat(plane.style.getPropertyValue('--street-shift-y')) || 0;
    let roadLeaks = 0;
    for (const impact of plane.children) {
      if (impact.hidden) continue;
      const depth = parseFloat(impact.style.getPropertyValue('--impact-depth'));
      const x = parseFloat(impact.style.left) + shiftX * depth, y = parseFloat(impact.style.top) + shiftY * depth;
      if (x < 0 || x > width || y < 0 || y > height) continue;
      if (inside(x, y)) roadLeaks++;
    }
    return {count: air.childElementCount,
      spansCamera: Math.abs(airBox.width - cameraBox.width) < 1 && Math.abs(airBox.height - cameraBox.height) < 1,
      topLeft: inside(width * .15, height * .15), topRight: inside(width * .85, height * .15),
      roadLeaks, splashOutsideRoadLayer: air.querySelectorAll('.opening-rain-impact,.opening-rain-ripple,.opening-rain-spray').length,
      ignoresPointer: getComputedStyle(air).pointerEvents === 'none'};
  });
  assert.ok(result.count >= 48, JSON.stringify(result));
  assert.equal(result.spansCamera, true);
  assert.equal(result.topLeft, true, JSON.stringify(result));
  assert.equal(result.topRight, true, JSON.stringify(result));
  assert.equal(result.roadLeaks, 0, JSON.stringify(result));
  assert.equal(result.splashOutsideRoadLayer, 0);
  assert.equal(result.ignoresPointer, true);
}
async function assertPaused(page) {
  assert.equal(await page.locator('.opening-street-camera').evaluate(node => getComputedStyle(node).animationPlayState), 'paused');
  assert.equal(await page.locator('.opening-rain-air-drop, .opening-rain-drop, .opening-rain-ripple, .opening-rain-strike, .opening-rain-spray').evaluateAll(nodes => nodes.every(node =>
    getComputedStyle(node).animationPlayState === 'paused')), true);
  assert.equal(await page.locator('.opening-rain-impact').evaluateAll(nodes => nodes.every(node =>
    getComputedStyle(node, '::before').animationPlayState === 'paused')), true);
}

try {
  const {page, context} = await open();
  await playing(page, true);
  assert.equal(await page.locator('.game-topbar').isVisible(), false);
  assert.equal(await page.locator('#menu').isVisible(), false);
  assert.equal(await page.getByRole('heading', {name: '昨日星河 YesterStellar'}).count(), 1);
  assert.equal(await page.locator('.opening-wordmark').evaluate(node => node.complete && node.naturalWidth === 740 && node.naturalHeight === 260), true);
  assert.equal(await page.locator('.opening-wordmark').evaluate(async node => (await (await fetch(node.src)).text()).includes('title-reflection')), false);
  assert.equal(await page.locator('.opening-emblem, .opening-tagline, .opening-corner').count(), 0);
  assert.equal(await page.locator('#opening').textContent().then(text => text.includes('于昨日尽头')), false);
  assert.equal(await page.locator('.opening-street-image').evaluate(node => node.complete && node.naturalWidth === 1536), true);
  await page.locator('.opening-street-mesh').waitFor();
  const camera = page.locator('.opening-street-camera');
  const before = await camera.evaluate(node => getComputedStyle(node).transform);
  await page.waitForTimeout(500);
  assert.notEqual(await camera.evaluate(node => getComputedStyle(node).transform), before, 'Street camera must move');
  assert.equal(await page.locator('.opening-street-camera, .opening-mist').evaluateAll(nodes => nodes.every(node => {
    const animation = node.getAnimations()[0];
    const keyframes = animation.effect.getKeyframes();
    return animation.effect.getTiming().iterations === Infinity && keyframes[0].transform === keyframes.at(-1).transform;
  })), true, 'Camera and mist loops must meet at identical endpoints');
  assert.equal(await camera.evaluate(node => node.getAnimations()[0].effect.getTiming().duration), 20000);
  const titleBefore = await page.locator('.opening-logo').boundingBox();
  await page.mouse.move(144, 225);
  await page.waitForTimeout(180);
  const leftView = await page.locator('.opening-street-parallax').evaluate(node => new DOMMatrix(getComputedStyle(node).transform).m41);
  await assertRoadRain(page);
  await page.mouse.move(1296, 675);
  await page.waitForTimeout(180);
  const rightView = await page.locator('.opening-street-parallax').evaluate(node => new DOMMatrix(getComputedStyle(node).transform).m41);
  assert.equal(leftView, 0, 'Mouse movement must not shift the opening background');
  assert.equal(rightView, 0, 'Opening must retain automatic motion without mouse parallax');
  assert.deepEqual(await page.locator('.opening-logo').boundingBox(), titleBefore, 'Title must remain readable and stationary');
  await assertRoadRain(page);
  await page.mouse.move(720, 450);
  const rain = page.locator('.opening-rain');
  await assertAirRain(page);
  const airDrop = page.locator('.opening-rain-air-drop').first();
  const airBefore = await airDrop.evaluate(node => getComputedStyle(node).transform);
  await page.waitForTimeout(120);
  assert.notEqual(await airDrop.evaluate(node => getComputedStyle(node).transform), airBefore, 'Air rain must fall across the scene');
  assert.ok(await page.locator('.opening-rain-drop').count() >= 58);
  assert.ok(await page.locator('.opening-rain-impact.is-far').count() >= 24);
  assert.ok(await page.locator('.opening-rain-impact.is-mid').count() >= 12);
  assert.ok(await page.locator('.opening-rain-impact.is-near').count() >= 8);
  assert.equal(await page.locator('.opening-street-image').getAttribute('src'), 'assets/opening-street-daylight.webp');
  assert.equal(await rain.evaluate(node => getComputedStyle(node).pointerEvents), 'none');
  assert.equal(await rain.evaluate(node => node.closest('.opening-scene').getAttribute('aria-hidden')), 'true');
  assert.equal(await page.locator('.opening-rain-drop').count(), await page.locator('.opening-rain-impact').count());
  const drop = page.locator('.opening-rain-impact:not([hidden]) .opening-rain-drop').first();
  await page.waitForFunction(() => {
    const node = document.querySelector('.opening-rain-impact:not([hidden]) .opening-rain-drop');
    const progress = node?.getAnimations()[0]?.effect.getComputedTiming().progress;
    return progress > .08 && progress < .5;
  });
  const rainBefore = await drop.evaluate(node => getComputedStyle(node).transform);
  await page.waitForTimeout(150);
  assert.notEqual(await drop.evaluate(node => getComputedStyle(node).transform), rainBefore, 'Rain must fall');
  assert.equal(await page.locator('.opening-rain-drop, .opening-rain-ripple, .opening-rain-strike, .opening-rain-spray').evaluateAll(nodes => nodes.filter(node => !node.closest('[hidden]')).every(node =>
    getComputedStyle(node).animationPlayState === 'running' && node.getAnimations()[0].effect.getTiming().iterations === Infinity)), true);
  assert.equal(await page.locator('#start').evaluate(node => {
    const box = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
  }), true, 'Rain must stay behind the enter button');
  await assertFits(page);
  const impactPhases = await page.evaluate(() => {
    const original = document.querySelectorAll('.opening-rain-impact.is-near')[3];
    const probe = original.cloneNode(true);
    original.after(probe);
    getComputedStyle(probe.querySelector('.opening-rain-strike')).opacity;
    const animations = probe.getAnimations({subtree: true});
    const sample = progress => {
      for (const animation of animations) {
        animation.pause();
        const timing = animation.effect.getTiming();
        animation.effect.updateTiming({delay: 0});
        animation.currentTime = timing.duration * progress;
      }
      const strike = probe.querySelector('.opening-rain-strike');
      const ring = probe.querySelector('.opening-rain-ripple');
      const echo = probe.querySelector('.is-echo');
      const spray = probe.querySelector('.opening-rain-spray');
      const ground = probe.getBoundingClientRect();
      const strikeBox = strike.getBoundingClientRect();
      return {flightBottom: strikeBox.bottom - ground.top,
        tipXError: strikeBox.left + strikeBox.width / 2 - ground.left,
        ring: Number(getComputedStyle(ring).opacity), echo: Number(getComputedStyle(echo).opacity),
        flash: Number(getComputedStyle(probe, '::before').opacity),
        spray: Number(getComputedStyle(spray).opacity), sprayTop: spray.getBoundingClientRect().top - ground.top};
    };
    const result = {flight: sample(.35), hit: sample(.72), spread: sample(.84)};
    probe.remove();
    return result;
  });
  assert.ok(impactPhases.flight.flightBottom < -100, 'The droplet must start above its impact point');
  assert.equal(impactPhases.flight.ring, 0);
  assert.equal(impactPhases.flight.flash, 0);
  assert.equal(impactPhases.flight.spray, 0);
  assert.ok(Math.abs(impactPhases.hit.flightBottom) < 1 && Math.abs(impactPhases.hit.tipXError) < 1, 'Droplet tip and splash must meet at the exact same ground point');
  assert.ok(impactPhases.hit.ring > .6 && impactPhases.hit.flash > .6 && impactPhases.hit.spray > .7);
  assert.ok(impactPhases.spread.echo > .1 && impactPhases.spread.sprayTop < -3, 'Impact must send droplets upward and expand a second ring');
  await page.waitForFunction(() => document.querySelector('#opening').dataset.logoState === 'complete');
  await page.screenshot({path: '.tmp/opening-street-desktop.png'});

  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', {configurable: true, value: true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await playing(page, false); await assertPaused(page);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.screenshot({path: '.tmp/air-rain-visible.png'});
  await page.locator('.opening-rain-atmosphere').evaluate(node => {node.style.visibility = 'hidden';});
  await page.screenshot({path: '.tmp/air-rain-hidden.png'});
  const projection = await page.evaluate(() => {
    const camera = document.querySelector('.opening-street-camera'), image = document.querySelector('.opening-street-image');
    const rect = camera.getBoundingClientRect(), scale = Math.max(camera.clientWidth / image.naturalWidth, camera.clientHeight / image.naturalHeight);
    const drawWidth = image.naturalWidth * scale, drawHeight = image.naturalHeight * scale;
    return {left: rect.left, top: rect.top, scaleX: rect.width / camera.clientWidth, scaleY: rect.height / camera.clientHeight,
      drawWidth, drawHeight, offsetX: (camera.clientWidth - drawWidth) * .5, offsetY: (camera.clientHeight - drawHeight) * .55};
  });
  await writeFile('.tmp/air-rain-projection.json', JSON.stringify(projection));
  await page.locator('.opening-rain-atmosphere').evaluate(node => node.style.removeProperty('visibility'));
  await page.evaluate(() => {delete document.hidden; document.dispatchEvent(new Event('visibilitychange'));});
  await playing(page, true);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await playing(page, false);
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await playing(page, true);

  await page.evaluate(async () => (await import('./motion-preference.js')).setReducedMotion(true));
  await playing(page, false);
  assert.equal(await camera.evaluate(node => getComputedStyle(node).animationName), 'none');
  assert.equal(await rain.isVisible(), false);
  assert.equal(await page.locator('.opening-rain-atmosphere').isVisible(), false);
  assert.equal(await page.locator('.opening-rain-impacts').isVisible(), false);
  assert.equal(await page.locator('.opening-street-parallax').evaluate(node => getComputedStyle(node).transform), 'none');
  await page.evaluate(async () => (await import('./motion-preference.js')).setReducedMotion(false));
  await playing(page, true);
  for (const [width, height] of [[1920,1080], [1280,720], [1024,600], [768,1024], [390,844], [320,568], [844,390], [667,375], [568,320]]) {
    await page.setViewportSize({width, height});
    // Adjacent sizes can share the capped drop count; wait for geometry updates too.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.waitForFunction(() => {
      const opening = document.querySelector('#opening');
      const count = Math.max(58, Math.min(138, Math.round(opening.clientWidth * opening.clientHeight / 10000)));
      return document.querySelectorAll('.opening-rain-drop').length === count;
    });
    assert.equal(await page.locator('.opening-rain-drops').count(), 1);
    await assertFits(page);
    await assertRoadRain(page);
    await assertAirRain(page);
  }
  await page.setViewportSize({width: 1440, height: 900});
  await page.locator('#start').focus();
  await page.keyboard.press('Enter');
  await page.locator('#page-loader').waitFor({state: 'hidden'});
  await playing(page, false); await assertPaused(page);
  assert.equal(await page.locator('#menu').isVisible(), true);
  assert.equal(await page.locator('.game-topbar').isVisible(), true);
  await page.locator('#menu.has-parallax').waitFor();
  const lobbyMotion = () => page.locator('.lobby-parallax [data-depth], .lobby-stage, .lobby-tile').evaluateAll(nodes =>
    nodes.map(node => ({transform: node.style.transform, translate: node.style.translate})));
  const lobbyBefore = await lobbyMotion();
  await page.mouse.move(100, 200);
  await page.waitForTimeout(180);
  const lobbyLeft = await lobbyMotion();
  await page.mouse.move(1340, 700);
  await page.waitForTimeout(240);
  const lobbyRight = await lobbyMotion();
  assert.notDeepEqual(lobbyLeft, lobbyBefore, 'Lobby must respond to mouse movement');
  assert.notDeepEqual(lobbyRight, lobbyLeft, 'Lobby must follow changes in mouse direction');
  assert.ok(lobbyRight.every((value, index) => JSON.stringify(value) !== JSON.stringify(lobbyBefore[index])),
    'Lobby background, portrait and buttons must all retain parallax');
  await page.locator('[data-exit]').click();
  await page.locator('html[data-screen="opening"]').waitFor();
  await playing(page, true);
  assert.equal(await page.locator('.opening-street-mesh').count(), 1);

  // Context loss must keep the opening usable with the original image.
  await page.locator('.opening-street-mesh').evaluate(node => node.getContext('webgl').getExtension('WEBGL_lose_context').loseContext());
  await page.waitForFunction(() => !document.querySelector('.opening-street-mesh'));
  assert.equal(await page.locator('.opening-street-image').evaluate(node => getComputedStyle(node).visibility), 'visible');
  await context.close();

  const fallback = await open({}, true);
  await playing(fallback.page, true);
  assert.equal(await fallback.page.locator('.opening-street-mesh').count(), 0);
  assert.equal(await fallback.page.locator('.opening-street-image').isVisible(), true);
  await fallback.page.mouse.move(1250, 450);
  await fallback.page.waitForTimeout(180);
  assert.equal(await fallback.page.locator('#opening').evaluate(node => parseFloat(node.style.getPropertyValue('--opening-parallax-x'))), 0);
  await assertRoadRain(fallback.page);
  await assertAirRain(fallback.page);
  await fallback.context.close();
  const reduced = await open({reducedMotion: 'reduce'});
  await playing(reduced.page, false);
  assert.equal(await reduced.page.locator('.opening-street-camera').evaluate(node => getComputedStyle(node).animationName), 'none');
  await reduced.context.close();

  const mobile = await open({viewport: {width: 844, height: 390}, isMobile: true, hasTouch: true});
  await playing(mobile.page, true);
  await assertFits(mobile.page);
  await assertRoadRain(mobile.page);
  await assertAirRain(mobile.page);
  await mobile.page.locator('#opening').dispatchEvent('pointermove', {pointerType: 'touch', clientX: 760, clientY: 220, pressure: .5});
  await mobile.page.waitForFunction(() => parseFloat(document.querySelector('#opening').style.getPropertyValue('--opening-parallax-x')) < -12);
  await mobile.page.screenshot({path: '.tmp/opening-street-mobile.png'});
  // The existing mobile first gesture may enter fullscreen; it must still enter the game.
  await mobile.page.locator('#start').tap();
  await mobile.page.locator('#page-loader').waitFor({state: 'hidden'});
  await playing(mobile.page, false);
  assert.equal(await mobile.page.locator('#menu').isVisible(), true);
  await mobile.context.close();
  await writeFile('.tmp/opening-road-samples.json', JSON.stringify(roadSamples));
  assert.deepEqual(errors, []);
  assert.deepEqual(failedAssets, []);
  console.log('通过：全屏空中雨幕覆盖、路面裁切随景深同步、仅路面生成水花与涟漪、冻结截图可见性、后台暂停、游戏内减少动态效果、九档视口、触屏与无 WebGL 回退，无页面错误。');
} finally { await browser.close(); }
