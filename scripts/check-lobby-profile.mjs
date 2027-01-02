import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {initialState, roster, DEFAULT_OPERATOR} from '../gacha.js';
import {totalRate} from '../economy.js';

const {chromium} = await import(process.env.GACHAMU_PLAYWRIGHT
  ? pathToFileURL(process.env.GACHAMU_PLAYWRIGHT).href : 'playwright');
const origin = process.env.GACHAMU_TEST_URL || 'http://localhost:5173';
const browser = await chromium.launch({channel: 'msedge', headless: true});
const errors = [];
const alternate = roster.find(item => item.name !== DEFAULT_OPERATOR);
const alternateIndex = roster.indexOf(alternate);
const state = initialState();
state.player = {name: '星河旅人', avatar: DEFAULT_OPERATOR};
state.sound = false;
state.collection[alternate.name] = 1;
await mkdir('.tmp', {recursive: true});

async function makePage(options = {}, initial = state, offline = false) {
  const context = await browser.newContext({viewport: {width: 1440, height: 900}, ...options});
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(({initial, offline}) => {
    if (!localStorage.getItem('gachamu-v1')) {
      if (offline) initial.farmUpdatedAt = initial.lastLoginAt = Date.now() - 20000;
      localStorage.setItem('gachamu-v1', JSON.stringify(initial));
    }
    localStorage.setItem('gachamu-reduced-motion', '1');
  }, {initial, offline});
  return {context, page};
}
async function enter(page) {
  await page.locator('#start').click();
  await page.locator('#page-loader').waitFor({state: 'hidden'});
  await page.locator('#menu .lobby-player-identity').waitFor();
}
async function verifyProfile(page) {
  const result = await page.evaluate(() => {
    const identity = document.querySelector('.lobby-player-identity');
    const menu = document.querySelector('#menu');
    const box = identity.getBoundingClientRect();
    const area = menu.getBoundingClientRect();
    const tools = document.querySelector('.lobby-tools').getBoundingClientRect();
    const avatar = identity.querySelector('.user-avatar');
    const avatarBox = avatar.getBoundingClientRect();
    const radius = parseFloat(getComputedStyle(avatar).borderTopLeftRadius);
    const overlap = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const tiles = [...document.querySelectorAll('.lobby-tile')].map(node => node.getBoundingClientRect());
    const experienceBar = identity.querySelector('.player-experience-bar');
    const bar = experienceBar.getBoundingClientRect();
    const meta = identity.querySelector('.player-level-meta').getBoundingClientRect();
    const visual = {left: Math.min(box.left, avatarBox.left, bar.left), right: Math.max(box.right, avatarBox.right, bar.right),
      top: Math.min(box.top, avatarBox.top), bottom: Math.max(box.bottom, avatarBox.bottom, bar.bottom)};
    const brand = document.querySelector('.game-topbar .home-brand img');
    const brandBox = brand.getBoundingClientRect();
    const resources = document.querySelector('.game-topbar .top-actions').getBoundingClientRect();
    const nameNode = identity.querySelector('.player-name');
    const name = nameNode.getBoundingClientRect();
    const nameStyle = getComputedStyle(nameNode), fontSize = parseFloat(nameStyle.fontSize);
    const portrait = document.querySelector('#lobby-portrait'), portraitBox = portrait.getBoundingClientRect();
    const portraitScale = Math.min(portraitBox.width / portrait.naturalWidth, portraitBox.height / portrait.naturalHeight);
    const entrances = document.querySelector('.lobby-menu').getBoundingClientRect();
    return {insideBody: identity.parentElement === menu,
      absentFromBar: !document.querySelector('.game-topbar .player-identity'),
      top: box.top - area.top, right: area.right - visual.right,
      visible: visual.left >= 0 && visual.right <= innerWidth + .5 && visual.top >= area.top && visual.bottom <= innerHeight,
      toolsOverlap: overlap(visual, tools), tilesOverlap: tiles.some(tile => overlap(visual, tile)),
      roundedRectangle: radius > 0 && radius < Math.min(avatarBox.width, avatarBox.height) / 2,
      avatarSize: avatarBox.height, heightRatio: box.height / avatarBox.height,
      edgeAlignment: Math.abs(avatarBox.left + avatarBox.width / 2 - box.right),
      extendsVertically: avatarBox.top < box.top && avatarBox.bottom > box.bottom,
      nameClear: name.right <= avatarBox.left - 4,
      metaBelowName: meta.top >= name.bottom && meta.bottom <= box.bottom,
      metaBottomGap: box.bottom - meta.bottom,
      metaSmall: parseFloat(getComputedStyle(identity.querySelector('.player-level-meta')).fontSize) < fontSize,
      metaOrder: identity.querySelector('.player-experience').getBoundingClientRect().right <= identity.querySelector('.player-level').getBoundingClientRect().left,
      levelLarger: parseFloat(getComputedStyle(identity.querySelector('.player-level')).fontSize) > parseFloat(getComputedStyle(identity.querySelector('.player-experience')).fontSize),
      barBelowFrame: Math.abs(bar.bottom-box.bottom-5)<.75,
      barGap: bar.bottom - box.bottom,
      barClear: Math.abs(bar.left-box.left)<.75 && Math.abs(bar.width-box.width)<.75 && getComputedStyle(experienceBar).borderRadius===getComputedStyle(identity).borderRadius,
      nameCapacity: name.width / fontSize,
      nameUnclipped: nameNode.scrollWidth <= nameNode.clientWidth + 1 && nameStyle.textOverflow !== 'ellipsis',
      nameInsideFrame: name.right <= box.right - .5,
      logoVisible: brand.complete && brand.naturalWidth > 0 && brandBox.left >= 0 && brandBox.right <= innerWidth,
      logoClear: !overlap(brandBox, resources), logoOnLeft: brandBox.left <= 28,
      landscape: innerWidth >= innerHeight, viewportHeight: innerHeight,
      portraitFraction: portrait.naturalHeight * portraitScale / area.height,
      entrancesCenter: (entrances.top + entrances.height / 2 - area.top) / area.height,
      count: document.querySelectorAll('.player-identity').length};
  });
  assert.equal(result.insideBody, true);
  assert.equal(result.absentFromBar, true);
  assert.equal(result.visible, true, JSON.stringify(result));
  assert.equal(result.toolsOverlap, false, JSON.stringify(result));
  assert.equal(result.tilesOverlap, false, JSON.stringify(result));
  assert.equal(result.roundedRectangle, true);
  assert.ok(result.avatarSize >= 59, JSON.stringify(result));
  assert.ok(Math.abs(result.heightRatio - 2 / 3) < .01, JSON.stringify(result));
  assert.ok(result.edgeAlignment <= 1.5, JSON.stringify(result));
  assert.equal(result.extendsVertically, true);
  assert.equal(result.nameClear, true);
  assert.equal(result.metaBelowName, true, JSON.stringify(result));
  assert.ok(result.metaBottomGap >= 0 && result.metaBottomGap <= 2.5, JSON.stringify(result));
  assert.equal(result.metaSmall, true);
  assert.equal(result.metaOrder, true);
  assert.equal(result.levelLarger, true);
  assert.equal(result.barBelowFrame, true);
  assert.ok(Math.abs(result.barGap-5) <= .75, JSON.stringify(result));
  assert.equal(result.barClear, true);
  assert.ok(result.nameCapacity >= 9.98 && result.nameCapacity <= 15.05, JSON.stringify(result));
  assert.equal(result.nameUnclipped, true, JSON.stringify(result));
  assert.equal(result.nameInsideFrame, true, JSON.stringify(result));
  assert.equal(result.logoVisible, true);
  assert.equal(result.logoClear, true, JSON.stringify(result));
  assert.equal(result.logoOnLeft, true);
  assert.equal(result.count, 1);
  if (result.landscape) {
    assert.ok(result.portraitFraction > .85, `Portrait must retain its display area: ${JSON.stringify(result)}`);
    if (result.viewportHeight >= 375) assert.ok(result.entrancesCenter <= .55, `Entrances must not be pushed down: ${JSON.stringify(result)}`);
  }
  assert.ok(result.top >= 0 && result.top <= 24 && result.right >= 8 && result.right <= 28, JSON.stringify(result));
}
async function assertOpeningClean(page) {
  assert.equal(await page.locator('#opening .opening-footer').count(), 0);
  assert.equal(await page.locator('.lobby-player-identity').isVisible(), false);
  assert.equal(await page.locator('.game-topbar').isVisible(), false);
}
async function verifyProfileTextInteraction(page, expected) {
  const styles = await page.locator('.personalization-inline').evaluateAll(nodes => nodes.map(node => {
    const style = getComputedStyle(node);
    return {readOnly: node.readOnly, userSelect: style.userSelect, caretColor: style.caretColor, cursor: style.cursor};
  }));
  assert.equal(styles.length, 2);
  for (const style of styles) {
    assert.equal(style.readOnly, !expected);
    assert.equal(style.userSelect, expected ? 'text' : 'none');
    assert.equal(style.caretColor === 'rgba(0, 0, 0, 0)', !expected);
    assert.equal(style.cursor, expected ? 'text' : 'default');
  }
}

try {
  const {page, context} = await makePage();
  await page.goto(origin);
  await page.locator('html.page-ready').waitFor();
  await assertOpeningClean(page);
  await page.screenshot({path: '.tmp/opening-without-footer.png'});
  await enter(page);
  await verifyProfile(page);
  assert.equal(await page.locator('.lobby-player-identity .player-name').textContent(), state.player.name);
  assert.equal(await page.locator('.player-level').textContent(), 'Lv.1');
  assert.equal(await page.locator('.player-experience-bar').evaluate(node => node.value), 0);
  const zeroBar = await page.locator('.player-experience-bar').boundingBox();
  await page.screenshot({path: '.tmp/player-experience-zero.png', clip: {
    x: Math.floor(zeroBar.x), y: Math.floor(zeroBar.y+zeroBar.height-5), width: Math.ceil(zeroBar.width), height: 5,
  }});
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('gachamu-v1')).player.experience), 0);
  const reward = await page.evaluate(async () => {
    const {createBattleExperienceSettlement} = await import('./battle-player-progress.js');
    const {LEVELS} = await import('./battle-data.js');
    const settle = createBattleExperienceSettlement();
    const battle = {phase: 'won'}, stage = LEVELS.find(stage => stage.kind === '精英关');
    const result = settle(battle, stage); settle(battle, stage);
    const next = localStorage.getItem('gachamu-v1');
    window.dispatchEvent(new StorageEvent('storage', {key: 'gachamu-v1', newValue: next}));
    return {gained: result.gained, total: JSON.parse(next).player.experience};
  });
  assert.deepEqual(reward, {gained: 180, total: 180});
  assert.equal(await page.locator('.player-level').textContent(), 'Lv.2');
  assert.equal(await page.locator('.player-experience').textContent(), '80 / 150 EXP');
  assert.deepEqual(await page.locator('.player-experience-bar').evaluate(node => [node.value, node.max]), [80, 150]);
  await verifyProfile(page);
  await page.screenshot({path: '.tmp/lobby-profile-desktop.png'});
  await page.locator('.lobby-player-identity').click();
  await page.locator('#player-personalization[open]').waitFor();
  await verifyProfileTextInteraction(page, false);
  await page.locator('.personalization-gear').click();
  await verifyProfileTextInteraction(page, true);
  await page.locator('.personalization-gear').click();
  await verifyProfileTextInteraction(page, false);
  await page.locator('.personalization-close').click();
  await page.locator('#player-personalization[open]').waitFor({state:'hidden'});

  // Avatars and names are now edited and committed inside the profile, not Settings.
  const editProfile = async () => {
    await page.locator('.lobby-player-identity').click();
    await page.locator('.personalization-gear').click();
  };
  const saveProfile = async () => {
    await page.locator('.personalization-gear').click();
    await page.locator('.personalization-close').click();
    await page.locator('#player-personalization[open]').waitFor({state:'hidden'});
  };
  const chooseAvatar = async index => {
    await editProfile();
    await page.locator('.personalization-avatar').click();
    const option = page.locator(`[data-avatar-index="${index}"]`);
    await option.click();
    assert.equal(await option.getAttribute('aria-pressed'), 'true');
    assert.ok(await page.locator('.avatar-options .user-avatar').count() >= 3);
    assert.equal(await page.locator('.avatar-options .user-avatar').evaluateAll(nodes => nodes.every(node => {
      const style = getComputedStyle(node), box = node.getBoundingClientRect();
      return parseFloat(style.borderTopLeftRadius) === 10 && parseFloat(style.borderTopLeftRadius) < box.width / 2 && style.overflow === 'hidden';
    })), true, 'Every profile avatar, including the default icon, must use a rounded rectangle');
    if (index === -1) await page.screenshot({path: '.tmp/lobby-avatar-settings.png'});
    await page.locator('#personalization-avatar-panel .settings-close').click();
    await saveProfile();
  };
  await chooseAvatar(alternateIndex);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('gachamu-v1')).player.avatar), alternate.name);
  assert.equal(await page.locator('.lobby-player-identity .user-avatar-img').getAttribute('src'), alternate.avatar || 'assets/avatars/character.webp');
  await chooseAvatar(-1);
  assert.equal(await page.locator('.lobby-player-identity .default-user').count(), 1);
  await chooseAvatar(alternateIndex);

  const longName = '星河旅人'.repeat(3) + '昨日星';
  const nameWidths = [];
  for (const name of ['星河旅', '星河旅人星河旅人昨日', longName]) {
    await editProfile();
    await page.locator('.personalization-name').fill(name);
    await saveProfile();
    assert.equal(await page.locator('.lobby-player-identity .player-name').textContent(), name);
    await verifyProfile(page);
    nameWidths.push(await page.locator('.lobby-player-identity').evaluate(node => node.getBoundingClientRect().width));
  }
  assert.ok(Math.abs(nameWidths[0] - nameWidths[1]) < 1, 'Names up to ten ideographs must share the default width');
  assert.ok(nameWidths[2] - nameWidths[1] > 75, 'Fifteen ideographs must expand the nameplate instead of truncating');
  await verifyProfile(page);
  await page.screenshot({path: '.tmp/lobby-profile-long-name.png'});

  for (const [width, height] of [[1920,1080], [1280,720], [1024,600], [768,1024], [390,844], [320,568], [844,390], [667,375], [568,320]]) {
    await page.setViewportSize({width, height});
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await verifyProfile(page);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
  await page.setViewportSize({width: 1440, height: 900});
  await page.reload();
  await page.locator('html.page-ready').waitFor();
  await assertOpeningClean(page);
  await enter(page);
  assert.equal(await page.locator('.lobby-player-identity .player-name').textContent(), longName);
  assert.equal(await page.locator('.player-level').textContent(), 'Lv.2');
  assert.equal(await page.locator('.player-experience').textContent(), '80 / 150 EXP');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('gachamu-v1')).player.avatar), alternate.name);
  await verifyProfile(page);
  await page.evaluate(async () => (await import('./motion-preference.js')).setReducedMotion(false));
  await page.mouse.move(100, 200);
  await page.waitForFunction(() => parseFloat(document.querySelector('.lobby-player-identity').style.translate) > 1);
  const leftShift = await page.locator('.lobby-player-identity').evaluate(node => parseFloat(node.style.translate));
  await page.mouse.move(1340, 700);
  await page.waitForFunction(() => parseFloat(document.querySelector('.lobby-player-identity').style.translate) < -1);
  const moving = await page.locator('.lobby-player-identity').evaluate(node => {
    const box = node.getBoundingClientRect(), bar = node.querySelector('.player-experience-bar').getBoundingClientRect();
    const avatar = node.querySelector('.user-avatar').getBoundingClientRect();
    return {shift: parseFloat(node.style.translate), barOffset: bar.left - box.left,
      barGap: bar.bottom - box.bottom, avatarEdge: avatar.left + avatar.width / 2 - box.right,
      visible: avatar.right <= innerWidth && box.left >= 0};
  });
  assert.ok(leftShift > 1 && moving.shift < -1);
  assert.ok(Math.abs(moving.barOffset) <= .5 && Math.abs(moving.barGap-5) <= .75 && Math.abs(moving.avatarEdge) <= 1.5);
  assert.equal(moving.visible, true);
  await page.evaluate(async () => (await import('./motion-preference.js')).setReducedMotion(true));
  await page.waitForFunction(() => Math.abs(parseFloat(document.querySelector('.lobby-player-identity').style.translate)) < .01);
  await page.locator('[data-exit]').click();
  await page.locator('html[data-screen="opening"]').waitFor();
  await assertOpeningClean(page);
  await page.evaluate(async () => {
    const {addPlayerExperience, MAX_PLAYER_EXPERIENCE} = await import('./player-progression.js');
    const saved = JSON.parse(localStorage.getItem('gachamu-v1'));
    addPlayerExperience(saved, MAX_PLAYER_EXPERIENCE);
    const next = JSON.stringify(saved); localStorage.setItem('gachamu-v1', next);
    window.dispatchEvent(new StorageEvent('storage', {key: 'gachamu-v1', newValue: next}));
  });
  assert.equal(await page.locator('.player-level').textContent(), 'Lv.100');
  assert.equal(await page.locator('.player-experience').textContent(), '已满级');
  assert.deepEqual(await page.locator('.player-experience-bar').evaluate(node => [node.value, node.max]), [1, 1]);
  await context.close();

  const mobile = await makePage({viewport: {width: 844, height: 390}, isMobile: true, hasTouch: true});
  await mobile.page.goto(origin);
  await mobile.page.locator('html.page-ready').waitFor();
  await mobile.page.locator('#start').tap();
  await mobile.page.locator('#page-loader').waitFor({state: 'hidden'});
  const later = mobile.page.locator('[data-tilt-later]');
  if (await later.isVisible()) {await later.tap(); await mobile.page.locator('.tilt-permission-prompt').waitFor({state: 'hidden'});}
  await verifyProfile(mobile.page);
  await mobile.page.screenshot({path: '.tmp/lobby-profile-mobile.png'});
  await mobile.context.close();

  // Enter recruitment directly with a same-origin referrer so home does not settle the offline work first.
  const offlineState = initialState();
  offlineState.player = {...state.player}; offlineState.sound = false;
  offlineState.deployed = [DEFAULT_OPERATOR]; offlineState.jade = 1234;
  const minimumGain = Math.max(1, Math.floor(totalRate(offlineState) * 18000 / 3600000));
  const offline = await makePage({}, offlineState, true);
  await offline.page.goto(origin + '/recruitment.html', {referer: origin + '/'});
  await offline.page.locator('html.page-ready').waitFor();
  const saved = await offline.page.evaluate(() => JSON.parse(localStorage.getItem('gachamu-v1')));
  assert.ok(saved.jade >= offlineState.jade + minimumGain, 'Offline jade must still be credited');
  assert.ok(saved.jadeProduced >= minimumGain, 'Workshop production must still be recorded');
  const toast = await offline.page.locator('#toast').textContent();
  assert.equal(toast.includes('欢迎回来') || toast.includes('你离线了'), false, 'Offline welcome toast must be removed');
  await offline.context.close();
  assert.deepEqual(errors, []);
  console.log('通过：玩家名牌随鼠标视差、经验左侧/Lv右侧且字号更大、进度条紧贴框底、零经验数值真实、完整名称和升级同步、九档窗口及手机横屏，无页面错误。');
} finally {await browser.close();}
