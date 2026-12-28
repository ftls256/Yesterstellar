import {isReducedMotion} from './motion-preference.js';
import { GameTopbar } from './topbar.js';
import {createBattleExperienceSettlement} from './battle-player-progress.js';
import { initialState } from './gacha.js';
import { operatorPortrait, battleRoster } from './gacha.js';
import { romanBreakthrough } from './levels.js';
import { revealPage, blackTransition } from './loading.js';
import {buildDeck, buildProfile, ENEMY_TYPES, LEVELS} from './battle-data.js';
import {createBattleEnvironment} from './battle-environment.js';
import {dossierMarkup, skillButtons, fitDossierArt} from './operator-dossier.js';
import {unitBarsMarkup, changedHandFields} from './battle-ui.js';
import {createBattle, playCard, swapCard, discardCards, endTurn, finishOverflow, HAND_LIMIT,
  chainReady, chainCandidates, triggerChain, swapCandidates, activateSkill, closeActiveSkill, specialDeployReady, skillReady, retreatCard,
  resolvePendingRecall, skipPendingRecall,
  debugAddPlay, debugAddSwap, debugAddCost, debugRecallRest, debugRecallField, debugSetSkill,
  entityStatuses, effectiveAtk, effectiveDef, effectiveRes, effectiveCost, playCost,
  battleUnits, allCards, isStandbyCard, consumesPlayAction,
  MARK_NAMES, CHAIN_POINT_CAP} from './battle-engine.js';

const STORAGE_KEY = 'gachamu-v1';
const DECK_STORAGE_KEY = 'yesterstellar-battle-deck-v1';
const SKILL_STORAGE_KEY = 'yesterstellar-battle-skills-v1';
const settlePlayerExperience = createBattleExperienceSettlement();

const resourceState = initialState();
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
  for (const key of ['tickets', 'jade', 'stardust']) {
    if (Number.isFinite(saved?.[key])) resourceState[key] = Math.max(0, saved[key]);
  }
} catch {}
const topbar = new GameTopbar({getState: () => resourceState});
const battleReturnLink = topbar.element.querySelector('.return-home');
new ResizeObserver(() => {
  document.body.style.setProperty('--battle-topbar-height', topbar.element.offsetHeight + 'px');
}).observe(topbar.element);

const stage = document.querySelector('#battle-stage');
const standbyPanel = document.createElement('aside');
standbyPanel.id='standby-deployments';standbyPanel.className='battle-hud standby-deployments';standbyPanel.hidden=true;
standbyPanel.setAttribute('aria-label','不占部署位的待机单位');stage.append(standbyPanel);
const sharedShieldHud=document.createElement('span');sharedShieldHud.id='shared-shield';sharedShieldHud.hidden=true;
sharedShieldHud.setAttribute('aria-live','polite');document.querySelector('.battlefield-status').append(sharedShieldHud);
const battleFrame = document.querySelector('.battle-frame');
const canvas = document.querySelector('#battle-canvas');
const stageLoading = document.querySelector('#stage-loading');
const hand = document.querySelector('#hand');
const handNote = document.querySelector('#hand-note');
const reserveList = document.querySelector('#reserve-list');
const reserveCount = document.querySelector('#reserve-count');
const deployCount = document.querySelector('#deploy-count');
const enemyCount = document.querySelector('#enemy-count');
const chainHud = document.querySelector('#chain-hud');
const stageBadge = document.querySelector('#stage-badge');
const openPrepButton = document.querySelector('#open-prep');
const debugToggle = document.querySelector('#debug-toggle');
const debugPanel = document.querySelector('#debug-panel');
const debugClose = document.querySelector('#debug-close');
const debugRestList = document.querySelector('#debug-rest-list');
const debugFieldList = document.querySelector('#debug-field-list');
const debugSkillList = document.querySelector('#debug-skill-list');
const debugCostText = document.querySelector('#debug-cost');
const debugPlayCount = document.querySelector('#debug-play-count');
const debugSwapCount = document.querySelector('#debug-swap-count');
const debugCostAmount = document.querySelector('#debug-cost-amount');
const resetButton = document.querySelector('#reset-battle');
const releaseButton = document.querySelector('#release-card');
const swapButton = document.querySelector('#swap-card');
const previewDialog = document.querySelector('#operator-inspector');
const previewArt = document.querySelector('#preview-art');
const previewName = document.querySelector('#preview-name');
const previewStars = document.querySelector('#preview-stars');
const previewRole = document.querySelector('#preview-role');
const previewStats = document.querySelector('#preview-stats');
const previewSkillName = document.querySelector('#preview-skill-name');
const previewSkillMeta = document.querySelector('#preview-skill-meta');
const previewSkillText = document.querySelector('#preview-skill-text');
const previewSkillActions = document.querySelector('#preview-skill-actions');
const previewChain = document.querySelector('#preview-chain');
const previewTalents = document.querySelector('#preview-talents');
const previewHealthFill = document.querySelector('#preview-health-fill');
const previewHealthText = document.querySelector('#preview-health-text');
let previewHideTimer = 0;
const prepScreen = document.querySelector('#battle-prep');
const battleResult = document.querySelector('#battle-result');
const battleResultTitle = document.querySelector('#result-title');
const prepGrid = document.querySelector('#prep-grid');
const prepCount = document.querySelector('#prep-count');
const prepOpeningLimit = document.querySelector('#prep-opening-limit');
const prepDeckCount = document.querySelector('#prep-deck-count');
const prepOwned = document.querySelector('#prep-owned');
const prepStart = document.querySelector('#prep-start');
const prepDossier = document.querySelector('#prep-dossier');
const prepSkillButtons = document.querySelector('#prep-skill-buttons');
new ResizeObserver(()=>fitDossierArt(prepDossier)).observe(prepDossier);
let prepSelectedName = null;
let prepTeam = null;
const prepTeamSlots = {opening:Array(7).fill(null),reserve:Array(7).fill(null)};
let prepTeamAnimation = null;
const recallPicker = document.querySelector('#recall-picker');
const recallPickerList = document.querySelector('#recall-picker-list');
const recallPickerSkip = document.querySelector('#recall-picker-skip');

// ---------------------------------------------------------------------------
// 卡组：优先使用存档中已获得的干员，没有档案时退回演示卡组。
// ---------------------------------------------------------------------------
function readCollection() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    return saved && typeof saved.collection === 'object' && saved.collection ? saved.collection : {};
  } catch {
    return {};
  }
}

function readProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    return {levels: saved?.levels || {}, breakthroughs: saved?.breakthroughs || {}};
  } catch {
    return {};
  }
}
function loadSavedDeckNames() {
  try {
    const saved = JSON.parse(localStorage.getItem(DECK_STORAGE_KEY) || 'null');
    if (!Array.isArray(saved)) return null;
    const names = [];
    for (const name of saved) {
      if (typeof name !== 'string' || names.includes(name)) continue;
      if (battleRoster.some(item => item.name === name)) names.push(name);
    }
    return names.length <= 14 ? names : null;
  } catch {
    return null;
  }
}
function saveDeckSelection(names) {
  try { localStorage.setItem(DECK_STORAGE_KEY, JSON.stringify(names)); } catch {}
}
function loadSkillMemory() {
  try {
    const saved = JSON.parse(localStorage.getItem(SKILL_STORAGE_KEY) || '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch { return {}; }
}
function saveSkillMemory(name, index) {
  const memory = loadSkillMemory();
  memory[name] = index;
  try { localStorage.setItem(SKILL_STORAGE_KEY, JSON.stringify(memory)); } catch {}
}
let collection = readCollection();
let progress = readProgress();
let rosterProfiles = battleRoster.map((item, index) => buildProfile(item, index, progress));
const skillMemory = loadSkillMemory();
let prepSkills = new Map(rosterProfiles.map(item => {
  const remembered = skillMemory[item.name];
  const valid = item.skills?.length && Number.isInteger(remembered) && remembered >= 0 && remembered < item.skills.length;
  return [item.name, valid ? remembered : (Number.isInteger(item.carried) ? item.carried : 0)];
}));
const savedDeckNames = loadSavedDeckNames();
let selectedDeckNames = (savedDeckNames || buildDeck(collection, progress).map(item => item.name)).filter(name => collection[name] > 0);
let deck = buildDeck(collection, progress, selectedDeckNames);
function enemiesForLevel(levelId) {
  const level = LEVELS.find(item => item.id === levelId) || LEVELS[0];
  return level.enemies.map(name => ENEMY_TYPES[name]).filter(Boolean);
}
// 官方战斗配置：开局费用 4、保护目标 6000。
const BATTLE_CONFIG = {startCost: 4, protectionHp: 6000};
const requestedStage = new URLSearchParams(location.search).get('stage');
let currentLevelId = LEVELS.some(level => level.id === requestedStage) ? requestedStage : LEVELS[0].id;
let prepLevelId = currentLevelId;
applyPrepSetupToDeck();
let battle = createBattle(deck, {...BATTLE_CONFIG, enemies: enemiesForLevel(currentLevelId)});
let debugOpen = false;
let chainMode = null;
let selectedIndex = -1;
let renderedHandBattle = null;
let handVisualCache = new Map();
const pendingHandFlashes = new Map();
let overflowSelection = new Set();
let busy = false;
let battleGeneration = 0;
let suppressClickUntil = 0;
let handFolded = false;
let handDragging = false;
let unitDrag = null;
let reserveBeforeDrag = null;
let prepOpen = false;
let openingSelection = new Set(deck.slice(0, HAND_LIMIT).map(item => item.name));
let cameraShift = 0;
let cameraLift = 0;
let renderedWidth = 0;
let renderedHeight = 0;
let expandedSlotWidth = 104;
let expandedSlotGap = 12;
function syncDragReserve() {
  const panel = document.querySelector('.reserve-panel');
  document.querySelector('#reserve-toggle').setAttribute('aria-expanded', String(!panel.classList.contains('is-collapsed')));
}
let inspectedCard = null;
let foldAnimation = 0;
let foldCopies = [];
function measureHandSpace() {
  if (document.body.classList.contains('hand-folded')) return;
  expandedSlotWidth = hand.querySelector('.hand-slot[data-index]')?.offsetWidth || expandedSlotWidth;
  expandedSlotGap = parseFloat(getComputedStyle(hand).columnGap) || 12;
  const bar = document.querySelector('.hand-bar').getBoundingClientRect();
  const frame = battleFrame.getBoundingClientRect();
  document.body.style.setProperty('--hand-clearance', Math.ceil(frame.bottom - bar.top + 8) + 'px');
  const controls = document.querySelector('.hand-head').getBoundingClientRect();
  document.body.style.setProperty('--battle-action-clearance', Math.ceil(frame.bottom - controls.top + 8) + 'px');
}
function alignBattleOverlays() {
  // Reserve horizontal space for at most seven cards, including during overflow.
  if (!previewDialog.hidden) {
    const frame = battleFrame.getBoundingClientRect();
    const count = Math.min(HAND_LIMIT, battle.hand.length);
    const handLeft = document.querySelector('.hand-bar').getBoundingClientRect().left - frame.left;
    const cardsRight = handLeft + 8 + count*expandedSlotWidth + Math.max(0,count-1)*expandedSlotGap + 18;
    const available = Math.max(150,frame.width - cardsRight - 20);
    const width = Math.min(410,frame.width*.33,available);
    previewDialog.style.setProperty('--inspector-width',width+'px');
    const commandBottom = document.querySelector('#battle-command').getBoundingClientRect().bottom;
    const costTop = document.querySelector('.battle-cost-panel').getBoundingClientRect().top;
    previewDialog.style.setProperty('--inspector-top',Math.ceil(commandBottom-frame.top+8)+'px');
    previewDialog.style.setProperty('--inspector-bottom',Math.ceil(frame.bottom-costTop+8)+'px');
    previewDialog.classList.toggle('is-compact',width<300 || frame.height<520);
    const info = previewDialog.querySelector('.preview-body');
    const art = previewDialog.querySelector('.preview-art');
    for (const node of [info, art]) {
      if (!node) continue;
      node.style.left = '';
      node.style.top = '';
      node.style.width = '';
      node.style.height = '';
    }
  }
}
function fitCardNames(container = hand) {
  for (const name of container.querySelectorAll('.hand-name')) {
    name.style.fontSize = '';
    const baseSize = parseFloat(getComputedStyle(name).fontSize);
    if (name.scrollWidth > name.clientWidth && name.clientWidth > 0) {
      name.style.fontSize = (baseSize * name.clientWidth / name.scrollWidth) + 'px';
    }
  }
}
function animateHandFold(folded) {
  const remaining=new Set(battle.hand.map(card=>card.uid));
  const cards = [...hand.querySelectorAll('.hand-slot:not(.drag-source)')].filter(card=>remaining.has(card.dataset.uid));
  const measure = el => { const r = el.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight; return {left:r.left+(r.width-w)/2, top:r.top+(r.height-h)/2, width:w, height:h}; };
  const before = cards.map(measure);
  const nameSizes = cards.map(el => getComputedStyle(el.querySelector('.hand-name')).fontSize);
  foldCopies.forEach(copy => copy.remove());
  foldCopies = [];
  document.body.classList.toggle('hand-folded', folded);
  fitCardNames();
  if (isReducedMotion()) {
    document.body.classList.remove('hand-transition');
    return;
  }
  // Resize the card box instead of scaling its fixed-size labels and badges.
  const generation = ++foldAnimation;
  document.body.classList.add('hand-transition');
  const animations = cards.map((el, i) => {
    const from = before[i], to = measure(el);
    const copy = el.cloneNode(true);
    copy.classList.add('fold-card');
    copy.removeAttribute('data-index');
    copy.setAttribute('aria-hidden', 'true');
    copy.inert = true;
    Object.assign(copy.style, {left:from.left+'px', top:from.top+'px', width:from.width+'px', height:from.height+'px'});
    document.body.append(copy);
    foldCopies.push(copy);
    const timing = {duration:360,delay:i*12,easing:'cubic-bezier(.22,.75,.25,1)',fill:'forwards'};
    const nameAnimation = copy.querySelector('.hand-name').animate([
      {fontSize:nameSizes[i]},
      {fontSize:getComputedStyle(el.querySelector('.hand-name')).fontSize}
    ], timing);
    const animation = copy.animate([
      {transform:'translate(0,0)',width:from.width+'px',height:from.height+'px',opacity:1},
      {transform:'translate('+(to.left-from.left)+'px,'+(to.top-from.top)+'px)',width:to.width+'px',height:to.height+'px',opacity:1}
    ], timing);
    return Promise.all([animation.finished, nameAnimation.finished]).catch(()=>{});
  });
  Promise.all(animations).then(() => {
    if (generation !== foldAnimation) return;
    // Reveal real cards and remove every animation copy in the same paint.
    document.body.classList.remove('hand-transition');
    foldCopies.forEach(copy => copy.remove());
    foldCopies = [];
  });
}
function syncHandFold() {
  if (handDragging && chainMode) {
    const card = hand.querySelector('.chain-decline,.is-chain-pick:not(.drag-source)');
    if (card) {
      const shift = new DOMMatrix(getComputedStyle(hand).transform).m42;
      const top = card.getBoundingClientRect().top-shift;
      const offset = battleFrame.getBoundingClientRect().bottom-card.offsetHeight/2-top;
      hand.style.setProperty('--chain-peek-offset',Math.max(0,offset)+'px');
    }
  }
  document.body.classList.toggle('chain-dragging',handDragging && !!chainMode);
  document.body.classList.toggle('card-dragging', handDragging);
  const panel = document.querySelector('.reserve-panel');
  if (handDragging && reserveBeforeDrag === null) {
    reserveBeforeDrag = panel.classList.contains('is-collapsed');
    panel.classList.add('is-collapsed');
  } else if (!handDragging && reserveBeforeDrag !== null) {
    panel.classList.toggle('is-collapsed', reserveBeforeDrag);
    reserveBeforeDrag = null;
  }
  syncDragReserve();
  const folded = (handDragging && !chainMode) || handFolded;
  if (document.body.classList.contains('hand-folded') !== folded) {
    measureHandSpace();
    animateHandFold(folded);
    if (!folded) measureHandSpace();
  }
  document.querySelector('#hand-toggle').setAttribute('aria-expanded', String(!folded));
  if (busy && !previewDialog.hidden) {
    previewDialog.classList.remove('is-open');
    previewDialog.hidden = true;
  }
}
document.querySelector('#hand-toggle').addEventListener('click', () => {
  if(busy || handDragging || chainMode) return;
  handFolded = !handFolded; syncHandFold();
});
document.querySelector('#reserve-toggle').addEventListener('click', event => {
  if (handDragging) return;
  const collapsed = document.querySelector('.reserve-panel').classList.toggle('is-collapsed');
  event.currentTarget.setAttribute('aria-expanded', String(!collapsed));
});
const escape = value => String(value ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------
// 战斗特效层：技能横幅、闪光、冲击波、协同攻击射线、UI 脉冲
// ---------------------------------------------------------------------------
const fxLayer = document.createElement('div');
fxLayer.className = 'fx-layer';
fxLayer.setAttribute('aria-hidden', 'true');
stage.append(fxLayer);
const fxReduced = () => isReducedMotion();
function fxBanner(text, subtitle = '', tone = 'skill', hold = 950) {
  if (fxReduced()) { updateHint(text); return; }
  const node = document.createElement('div');
  node.className = 'fx-banner is-' + tone;
  node.innerHTML = '<small>' + escape(subtitle) + '</small><strong>' + escape(text) + '</strong>';
  fxLayer.append(node);
  requestAnimationFrame(() => node.classList.add('is-in'));
  setTimeout(() => node.classList.add('is-out'), hold);
  setTimeout(() => node.remove(), hold + 420);
}
function fxFlash(tone = 'skill') {
  if (fxReduced()) return;
  const node = document.createElement('div');
  node.className = 'fx-flash is-' + tone;
  fxLayer.append(node);
  setTimeout(() => node.remove(), 720);
}
function fxShake() {
  if (fxReduced()) return;
  battleFrame.classList.remove('fx-shake');
  void battleFrame.offsetWidth;
  battleFrame.classList.add('fx-shake');
  setTimeout(() => battleFrame.classList.remove('fx-shake'), 380);
}
function fxPulse(selector) {
  document.querySelectorAll(selector).forEach(node => {
    if (node.closest('.hand-bar')) return;
    node.classList.remove('fx-pulse');
    void node.offsetWidth;
    node.classList.add('fx-pulse');
    setTimeout(() => node.classList.remove('fx-pulse'), 920);
  });
}
function fxRipple(x, y, tone = 'hit') {
  if (fxReduced()) return;
  const node = document.createElement('span');
  node.className = 'fx-ripple is-' + tone;
  node.style.left = x + 'px';
  node.style.top = y + 'px';
  fxLayer.append(node);
  setTimeout(() => node.remove(), 640);
}
function fxBeam(from, to, tone = 'skill') {
  if (fxReduced() || !from || !to) return;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.max(1, Math.hypot(dx, dy));
  const angle = Math.atan2(dy, dx) * 180 / Math.PI;
  const node = document.createElement('span');
  node.className = 'fx-beam is-' + tone;
  Object.assign(node.style, {left: from.x + 'px', top: from.y + 'px', width: length + 'px', transform: 'rotate(' + angle + 'deg)'});
  node.innerHTML = '<i></i>';
  fxLayer.append(node);
  setTimeout(() => node.remove(), 440);
}
function fxProjected(point, height = 1.5) {
  if (!point || !camera || !THREE) return null;
  const v = new THREE.Vector3(point.x, height, point.z).project(camera);
  return {x: (v.x * .5 + .5) * stage.clientWidth, y: (-v.y * .5 + .5) * stage.clientHeight};
}
function fxEnemyPoint(uid) {
  const index = battle.enemies.findIndex(enemy => enemy.uid === uid);
  return index >= 0 ? fxProjected(enemies[index]?.position, 1.35) : null;
}
function fxUnitPoint(uid) {
  const index = battle.battle.findIndex(unit => unit?.uid === uid);
  if (index < 0) return null;
  return fxProjected(unitPositions[index] || fallbackSpots[index], 1.45);
}
function fxHandSource(uid) {
  const unit = fxUnitPoint(uid);
  if (unit) return unit;
  const rect = document.querySelector('.hand-bar').getBoundingClientRect();
  const stageRect = stage.getBoundingClientRect();
  return {x: stageRect.width / 2, y: Math.max(30, rect.top - stageRect.top - 12)};
}
function fxEnemyShake(uid) {
  const mesh = enemies[battle.enemies.findIndex(enemy => enemy.uid === uid)];
  if (mesh?.userData) mesh.userData.shake = .32;
}
function fxFloatText(text, rect, tone = 'cost') {
  if (!rect || fxReduced()) return;
  const node = document.createElement('div');
  node.className = 'fx-float is-' + tone;
  node.textContent = text;
  node.style.left = (rect.left + rect.width / 2) + 'px';
  node.style.top = (rect.top + Math.min(20, rect.height / 2)) + 'px';
  document.body.append(node);
  setTimeout(() => node.remove(), 1100);
}
function fxValuePop(selector) {
  document.querySelectorAll(selector).forEach(node => {
    node.classList.remove('fx-value-pop');
    void node.offsetWidth;
    node.classList.add('fx-value-pop');
    setTimeout(() => node.classList.remove('fx-value-pop'), 850);
  });
}
function fxCostDelta(amount) {
  const panel = document.querySelector('.battle-cost-panel');
  if (!panel) return;
  fxPulse('.battle-cost-panel');
  fxValuePop('#battle-cost');
  fxFloatText((amount > 0 ? '+' : '') + amount + ' 费用', panel.getBoundingClientRect(), amount >= 0 ? 'cost' : 'cost-minus');
}
function fxChainDelta(text) {
  const node = document.querySelector('#chain-hud');
  const rect = node && !node.hidden ? node.getBoundingClientRect() : null;
  if (rect) fxFloatText(text, rect, 'chain');
  fxPulse('#chain-hud');
}
function fxUnitLabel(uid) {
  return document.querySelector('#unit-labels [data-uid="' + uid + '"],#standby-deployments [data-uid="' + uid + '"]');
}
function fxUnitDelta(uid, text, tone = 'sp') {
  const label = fxUnitLabel(uid);
  if (!label) return;
  fxFloatText(text, label.getBoundingClientRect(), tone);
  fxPulse('#unit-labels [data-uid="' + uid + '"]');
}
function fxCardElement(uid, zone) {
  return zone === 'reserve'
    ? document.querySelector('#reserve-list [data-rest="' + uid + '"]')
    : document.querySelector('#hand [data-uid="' + uid + '"]');
}
// 从源位置飞入目标区域；用于后备区→手牌、手牌→后备区、场上→后备区。
function fxFlyCard(uid, fromRect, zone = 'hand') {
  if (fxReduced()) return Promise.resolve();
  const dest = fxCardElement(uid, zone);
  if (!dest) return Promise.resolve();
  let toRect = dest.getBoundingClientRect();
  if (!toRect.width || !toRect.height) {
    const panel = document.querySelector(zone === 'reserve' ? '.reserve-panel' : '.hand-bar');
    if (panel) toRect = panel.getBoundingClientRect();
  }
  if (!fromRect || !fromRect.width) fromRect = toRect;
  const clone = dest.cloneNode(true);
  clone.querySelectorAll('[data-index],[data-uid],[data-rest]').forEach(el => {
    el.removeAttribute('data-index');
    el.removeAttribute('data-uid');
    el.removeAttribute('data-rest');
    el.setAttribute('aria-hidden', 'true');
  });
  clone.classList.add('fx-fly-card');
  Object.assign(clone.style, {
    position: 'fixed', left: fromRect.left + 'px', top: fromRect.top + 'px',
    width: fromRect.width + 'px', height: fromRect.height + 'px',
    margin: '0', transform: 'none', zIndex: '120', pointerEvents: 'none', opacity: '1', visibility: 'visible',
  });
  document.body.append(clone);
  const visibility = dest.style.visibility;
  dest.style.visibility = 'hidden';
  const animation = clone.animate([
    {left: fromRect.left + 'px', top: fromRect.top + 'px', width: fromRect.width + 'px', height: fromRect.height + 'px', opacity: .9},
    {left: toRect.left + 'px', top: toRect.top + 'px', width: toRect.width + 'px', height: toRect.height + 'px', opacity: 1},
  ], {duration: 440, easing: 'cubic-bezier(.22,.75,.25,1)', fill: 'forwards'});
  return Promise.race([animation.finished.catch(() => {}), wait(540)]).then(() => {
    clone.remove();
    dest.style.visibility = visibility;
  });
}
const endButton = document.querySelector('#end-turn');
let toastEl, toastTimer;
// 旧的常驻提示大框已删除，只在出错/事件时短暂浮现一条小提示。
function updateHint(message) {
  if (!message) return;
  clearTimeout(toastTimer);
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'battle-toast';
    toastEl.setAttribute('role', 'status');
    battleFrame.append(toastEl);
  }
  toastEl.textContent = message;
  toastEl.classList.add('is-visible');
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 2200);
}
const isResidentCard = card => card?.skill?.kind === 'resident' || card?.basic === true;
function playableMode(card) {
  if (!card || battle.phase !== 'player' || chainMode) return null;
  if (battle.cost < playCost(card)) return null;
  if (isResidentCard(card) && !isStandbyCard(card) && !battle.battle.some(unit => !unit)) return null;
  if (specialDeployReady(battle, card)) return 'special';
  return (battle.actions.play || 0) > 0 || !consumesPlayAction(card) ? 'normal' : null;
}
function flashHandChanges(changes) {
  if (fxReduced()) {pendingHandFlashes.clear();return;}
  for(const change of changes) {
    const queued=pendingHandFlashes.get(change.uid);
    pendingHandFlashes.set(change.uid,queued ? {...change,old:queued.old,fields:[...new Set([...queued.fields,...change.fields])]} : change);
  }
  if(document.body.classList.contains('chain-exiting') || document.body.classList.contains('ordinary-hand-entering')) {
    for(const change of pendingHandFlashes.values()) {
      if(change.fields.includes('cost')) {
        const badge=hand.querySelector('[data-uid="'+change.uid+'"] .deployment-cost');
        if(badge)badge.textContent=String(change.old.cost);
      }
    }
    return;
  }
  const batch=[...pendingHandFlashes.values()];pendingHandFlashes.clear();
  if(!batch.length)return;
  const start=document.timeline.currentTime;
  for (const change of batch) {
    const card=hand.querySelector('[data-uid="'+change.uid+'"]');
    if(!card)continue;
    const targets=[];
    if(change.fields.includes('cost')) {
      const badge=card.querySelector('.deployment-cost');
      badge.textContent=String(change.old.cost);
      targets.push(badge);
      setTimeout(()=>{
        const current=battle.hand.find(item=>item.uid===change.uid);
        if(current && badge.isConnected) {
          // Keep the flash overlay while swapping the number at peak brightness.
          const text=badge.firstChild;
          if(text?.nodeType===Node.TEXT_NODE)text.nodeValue=String(playCost(current));
        }
      },150);
    }
    if(change.fields.some(field=>field!=='cost'))targets.push(card.querySelector('.hand-art'));
    for(const target of targets) {
      const flash=document.createElement('span');flash.className='hand-change-flash';flash.setAttribute('aria-hidden','true');
      target.append(flash);
      const animation=flash.animate([{opacity:0},{opacity:.96,offset:.4},{opacity:0}],{duration:380,easing:'ease-out'});
      if(start!==null)animation.startTime=start;
      animation.finished.catch(()=>{}).finally(()=>flash.remove());
    }
  }
}
function renderHand() {
  if (renderedHandBattle!==battle) {handVisualCache=new Map();pendingHandFlashes.clear();renderedHandBattle=battle;}
  const nextVisuals=new Map(battle.hand.map(item=>[item.uid,{
    cost:playCost(item),atk:effectiveAtk(item),def:effectiveDef(item),res:effectiveRes(item),
    hp:item.hp,level:item.level,breakthrough:item.breakthrough
  }]));
  const changes=changedHandFields(handVisualCache,nextVisuals);
  const handFocus = !!chainMode && (chainMode.hand?.length || 0) > 0;
  const cards = battle.hand.map((item,index) => {
    const instantChain = item.skill?.kind === 'instant' && item.chain ? chainReady(battle, item).ready : false;
    const mode = playableMode(item);
    const chainPick = !!chainMode && chainMode.hand.includes(item.uid);
    const chainRetreat = handFocus && !chainPick;
    const locked = !chainPick && !mode;
    const classes = [
      'hand-slot',
      (index===selectedIndex || overflowSelection.has(item.uid)) ? 'is-selected' : '',
      chainRetreat ? 'is-chain-retreat' : '',
      locked ? 'is-unplayable' : '',
      mode === 'special' ? 'is-special-playable' : '',
      instantChain ? 'is-chain-ready' : '',
      chainPick ? 'is-chain-pick' : '',
    ].filter(Boolean).join(' ');
    const price = playCost(item);
    const priceBadge = '<span class="deployment-cost' + (price !== item.cost ? ' is-modified' : '') + '" aria-label="部署费用 '+price+'">'+price+'</span>';
    const kind = item.skill?.kind === 'resident' ? 'resident' : 'instant';
    const kindBadge = item.basic ? '' : '<span class="hand-skill-type is-' + kind + '">' + (kind === 'resident' ? (item.skill?.passive?.autoActivate ? '被动' : '驻场') : '瞬发') + ((item.skillCd || 0) > 0 ? ' CD' + item.skillCd : '') + '</span>';
    return '<button type="button" class="'+classes+'" data-index="'+index+'" data-uid="'+escape(item.uid)+'" style="--i:'+index+'" aria-label="选择'+escape(item.name)+'" aria-pressed="'+(index===selectedIndex || overflowSelection.has(item.uid))+'"><span class="hand-card"><span class="hand-art"><img src="'+escape(item.portrait)+'" alt="" draggable="false"></span>'+priceBadge+'<span class="hand-class">'+escape(item.cls)+' · '+escape(item.branch)+'</span>'+kindBadge+'<span class="hand-meta"><span class="hand-stars">'+'★'.repeat(item.stars)+'</span><span class="hand-name">'+escape(item.name)+'</span></span><span class="hand-breakthrough">'+romanBreakthrough(item.breakthrough)+'</span><span class="hand-level"><i>Lv.</i><b>'+Number(item.level||1)+'</b></span></span></button>';
  }).join('');
  const decline = chainMode
    ? '<button type="button" class="hand-slot chain-decline" data-chain-decline aria-label="不出连携技"><span class="hand-card"><span class="chain-decline-inner"><b>不出</b></span></span></button>'
    : '';
  const template=document.createElement('template');
  template.innerHTML=(decline + cards) || '<p class="hand-empty">暂无手牌</p>';
  const existing=new Map([...hand.children].map(el=>[el.dataset.uid || (el.hasAttribute('data-chain-decline')?'decline':''),el]));
  const nodes=[...template.content.children].map(fresh=>{
    const key=fresh.dataset.uid || (fresh.hasAttribute('data-chain-decline')?'decline':'');
    const old=existing.get(key);
    if (!old || !key) return fresh;
    old.className=fresh.className;
    for (const attr of fresh.attributes) if(attr.name!=='class')old.setAttribute(attr.name,attr.value);
    for(const selector of ['.deployment-cost','.hand-class','.hand-skill-type','.hand-stars','.hand-name','.hand-breakthrough','.hand-level b']) {
      const from=fresh.querySelector(selector),to=old.querySelector(selector);
      if(from&&to){
        if(to.textContent!==from.textContent)to.textContent=from.textContent;
        for(const attr of from.attributes)to.setAttribute(attr.name,attr.value);
      }
    }
    const from=fresh.querySelector('img'),to=old.querySelector('img');
    if(from&&to&&from.getAttribute('src')!==to.getAttribute('src'))to.src=from.getAttribute('src');
    return old;
  });
  // Keep unchanged nodes attached: detach/reinsert cancels CSS state transitions.
  const keep=new Set(nodes);
  for(const child of [...hand.childNodes])if(!keep.has(child))child.remove();
  let anchor=hand.firstChild;
  for(const node of nodes) {
    if(node===anchor)anchor=anchor.nextSibling;
    else hand.insertBefore(node,anchor);
  }
  hand.querySelectorAll('[data-index]').forEach(el=>{el.onclick=()=>selectCard(Number(el.dataset.index));});
  handVisualCache=nextVisuals;
  flashHandChanges(changes);
  fitCardNames();
  handNote.textContent = battle.hand.length+' / '+(battle.handLimit ?? HAND_LIMIT)+' · 出牌 '+Number(battle.actions.play||0)+' · 换牌 '+Number(battle.actions.swap||0);
}
function toggleOverflow(uid) {
  if (!uid) return;
  if (overflowSelection.has(uid)) overflowSelection.delete(uid); else overflowSelection.add(uid);
  const needed = battle.hand.length - (battle.handLimit ?? HAND_LIMIT);
  if (overflowSelection.size >= needed) {
    const ids = [...overflowSelection];
    overflowSelection.clear();
    settle(() => finishOverflow(battle, ids));
    return;
  }
  renderHand();updateHud();updateHint();
}
function selectCard(index) {
  if(busy || performance.now() < suppressClickUntil || ['won','lost'].includes(battle.phase)) return;
  if(battle.phase==='overflow') {
    const item=battle.hand[index];
    if(item)toggleOverflow(item.uid);
    return;
  }
  selectedIndex=selectedIndex===index?-1:index;
  openPreview(battle.hand[index === selectedIndex ? index : -1]);
  if (selectedIndex >= 0 && matchMedia('(pointer:coarse)').matches) updateHint('点按战场空位或「部署」出牌');
  renderHand();updateHud();updateHint();
}
function renderStandby() {
  const units=battle.standby||[];standbyPanel.hidden=!units.length;
  standbyPanel.innerHTML=units.length?'<header>待机 · 不占部署位</header>'+units.map(unit=>{
    const ready=skillReady(battle,unit),chainPick=!!chainMode && chainMode.field.includes(unit.uid);
    const avatar=battleRoster.find(item=>item.name===unit.name)?.avatar||unit.portrait;
    const text=chainPick?'点击发动连携':ready.ready?'可开启技能':ready.reasons[0]||'待机中';
    return '<button type="button" class="standby-unit'+(chainPick?' is-chain-pick':'')+'" data-standby="'+escape(unit.uid)+'" data-uid="'+escape(unit.uid)+'" aria-label="查看'+escape(unit.name)+'待机单位">'
      +'<img src="'+escape(avatar)+'" alt="" draggable="false"><span class="standby-copy"><b>'+escape(unit.name)+'</b><small>'+escape(text)+'</small>'
      +unitBarsMarkup(unit,false)+'</span></button>';
  }).join(''):'';
  standbyPanel.querySelectorAll('[data-standby]').forEach(button=>button.addEventListener('click',()=>{
    if(busy)return;
    const card=(battle.standby||[]).find(unit=>unit.uid===button.dataset.standby);if(!card)return;
    if(chainMode && chainMode.field.includes(card.uid))activateChain(card.uid);else openPreview(card);
  }));
}
function updateHud() {
  syncHandFold();
  sharedShieldHud.hidden=!(battle.sharedWard?.amount>0);
  sharedShieldHud.textContent=battle.sharedWard?.amount>0?'共享护盾 '+battle.sharedWard.amount:'';
  const statusHud=document.querySelector('.battlefield-status');
  standbyPanel.style.top=(statusHud.offsetTop+statusHud.offsetHeight+8)+'px';
  deployCount.textContent=String(battle.battle.filter(Boolean).length)+' / 4';
  enemyCount.textContent=battle.enemies.filter(e=>e.hp>0).length + ' / ' + battle.enemies.length;
  document.querySelector('#battle-cost').textContent=battle.cost;
  document.querySelector('#protection-hp').textContent=battle.protection.hp+' / '+battle.protection.maxHp;
  const coolingCount = battle.rest.filter(item => (item.cd || 0) > 0).length;
  reserveCount.textContent = coolingCount ? `${battle.rest.length} · 冷却 ${coolingCount}` : String(battle.rest.length);
  const chainPoints=document.querySelector('#chain-points');
  const chainCount=document.querySelector('#chain-count');
  const chainMarks=document.querySelector('#chain-marks');
  if (chainPoints) chainPoints.textContent=String(battle.chainPoints);
  if (chainCount) chainCount.textContent=String(battle.chainCount);
  if (chainMarks) {
    const marks = MARK_NAMES.filter(mark => (battle.marks[mark]||0) > 0);
    chainMarks.innerHTML = marks.map(mark =>
      '<span class="mark-chip is-on" data-mark="'+mark+'">'+escape(mark)+' '+battle.marks[mark]+'</span>').join('');
  }
  if (chainHud) chainHud.hidden = !(battle.chainPoints > 0 || battle.chainCount > 0 || MARK_NAMES.some(mark => (battle.marks[mark]||0) > 0));
  const over=['won','lost'].includes(battle.phase);
  endButton.disabled=busy||over||battle.phase!=='player'||!!chainMode;
  resetButton.disabled=busy||!!chainMode;
  if (openPrepButton) openPrepButton.disabled=busy||!!chainMode;
  if (debugToggle) debugToggle.disabled=busy||!!chainMode;
  const selected=battle.hand[selectedIndex];
  const selectedMode=selected ? playableMode(selected) : null;
  const selectedKind=isResidentCard(selected) ? 'resident' : 'instant';
  const specialReady=!!selected && specialDeployReady(battle, selected);
  releaseButton.disabled=busy||over||!selected||!selectedMode;
  swapButton.disabled=busy||over||!selected||(battle.actions.swap||0)<=0||!!chainMode||swapCandidates(battle,selected).length===0;
  releaseButton.textContent=selected?(specialReady?'特殊部署':(selectedKind==='resident'?'部署':'打出')):'部署';
  if (stageBadge) {
    const level=LEVELS.find(item=>item.id===currentLevelId);
    if (level) stageBadge.textContent=level.kind+' · '+level.name;
  }
  if (debugOpen) updateDebugHeader();
}
function renderReserve() {
  reserveList.innerHTML=battle.rest.map(item=>{
    const cooling = (item.cd || 0) > 0;
    const cdBadge = cooling ? '<span class="reserve-cd">还需 '+item.cd+' 回合</span>' : '';
    const coolingBadge = cooling ? '<span class="reserve-cooldown"><b>'+item.cd+'</b><small>冷却</small></span>' : '';
    return '<button type="button" class="reserve-card'+(cooling ? ' is-cooling' : '')+'" data-rest="'+item.uid+'"><span class="reserve-thumb"><img src="'+escape(item.portrait)+'" alt="" draggable="false"></span><span class="reserve-meta"><b>'+escape(item.name)+'</b><small>'+escape(item.cls)+' · '+escape(item.branch)+'</small>'+cdBadge+'</span>'+coolingBadge+'</button>';
  }).join('') || '<p class="reserve-empty">暂无</p>';
  reserveList.querySelectorAll('[data-rest]').forEach(el=>el.addEventListener('click',()=>openPreview(battle.rest.find(c=>c.uid===el.dataset.rest))));
}
// ---------------------------------------------------------------------------
// 连携选择流程：打出牌后自动弹出；瞬发角色在手中拖出，驻场角色在场上点角色。
// ---------------------------------------------------------------------------
function syncChainFocus() {
  for (const card of deployedCards) {
    card.chainFocus = !!chainMode && chainMode.field.includes(card.item.uid);
  }
}
let chainExitGeneration = 0;
let chainExitCopies = [];
let ordinaryExitCopies = [];
function clearOrdinaryExit() {
  ordinaryExitCopies.forEach(copy=>copy.remove());ordinaryExitCopies=[];
  document.body.classList.remove('chain-entering');
}
function animateOrdinaryDeparture() {
  clearOrdinaryExit();
  if (isReducedMotion()) return Promise.resolve();
  const dock=hand.getBoundingClientRect();
  const cards=[...hand.querySelectorAll('.hand-slot:not(.drag-source)')].filter(card=>{
    const rect=card.getBoundingClientRect();
    return rect.width && rect.right>dock.left && rect.left<dock.right;
  });
  const animations=cards.map((card,index)=>{
    const rect=card.getBoundingClientRect();
    const innerTransform=getComputedStyle(card.querySelector('.hand-card')).transform;
    const copy=card.cloneNode(true);copy.classList.add('ordinary-exit-copy');
    copy.removeAttribute('data-index');copy.setAttribute('aria-hidden','true');copy.inert=true;
    Object.assign(copy.style,{left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px'});
    Object.assign(copy.querySelector('.hand-card').style,{transform:innerTransform,transition:'none'});
    document.body.append(copy);ordinaryExitCopies.push(copy);
    return copy.animate([
      {translate:'0px 0px',opacity:1},
      {translate:'0px '+Math.max(100,innerHeight-rect.top+24)+'px',opacity:0}
    ],{duration:300,delay:index*25,easing:'cubic-bezier(.4,0,.8,.3)',fill:'forwards'}).finished.catch(()=>{});
  });
  return Promise.all(animations);
}
function animateOrdinaryEntrance() {
  if (isReducedMotion()) return;
  document.body.classList.add('ordinary-hand-entering');
  const animations=[...hand.querySelectorAll('.hand-slot')].map((card,index)=>{
    const distance=Math.max(90,innerHeight-card.getBoundingClientRect().top+24);
    return card.animate([{translate:'0px '+distance+'px',opacity:0},{translate:'0px 0px',opacity:1}],
      {duration:420,delay:index*25,easing:'cubic-bezier(.22,.75,.25,1)',fill:'backwards'});
  });
  Promise.all(animations.map(animation=>animation.finished.catch(()=>{}))).then(()=>{
    document.body.classList.remove('ordinary-hand-entering');
    flashHandChanges([]);
  });
}
function animateChainEntrance() {
  if (isReducedMotion()) return;
  const cards = hand.querySelectorAll('.chain-decline,.is-chain-pick');
  cards.forEach((card,index)=>card.animate([
    {translate:'0px 85px',opacity:0},
    {translate:'0px 0px',opacity:1}
  ],{duration:440,delay:index*65,easing:'cubic-bezier(.22,.75,.25,1)',fill:'backwards'}));
}
function animateChainExit() {
  const generation = ++chainExitGeneration;
  chainExitCopies.forEach(copy=>copy.remove());
  chainExitCopies=[];
  clearOrdinaryExit();
  document.body.classList.remove('chain-exiting');
  if (isReducedMotion()) return;
  document.body.classList.add('chain-exiting');
  const animations=[...hand.querySelectorAll('.chain-decline,.is-chain-pick:not(.drag-source)')].map((card,index)=>{
    const rect=card.getBoundingClientRect();
    const copy=card.cloneNode(true);
    copy.classList.add('chain-exit-copy');copy.removeAttribute('data-index');
    copy.setAttribute('aria-hidden','true');copy.inert=true;
    Object.assign(copy.style,{position:'fixed',left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px'});
    copy.querySelector('.hand-card').style.transform='none';
    document.body.append(copy);chainExitCopies.push(copy);
    return copy.animate([{translate:'0px 0px',opacity:1},{translate:'0px '+Math.max(100,innerHeight-rect.top+24)+'px',opacity:0}],
      {duration:300,delay:index*45,easing:'cubic-bezier(.4,0,.8,.3)',fill:'forwards'}).finished.catch(()=>{});
  });
  Promise.all(animations).then(()=>{
    if(generation!==chainExitGeneration)return;
    chainExitCopies.forEach(copy=>copy.remove());chainExitCopies=[];
    document.body.classList.remove('chain-exiting');
    animateOrdinaryEntrance();
  });
}
function closeChainMode() {
  if (!chainMode) return;
  animateChainExit();
  chainMode = null;
  document.body.classList.remove('chain-mode', 'chain-hand-focus','chain-dragging');
  syncChainFocus();
  renderHand();
  renderMarkers();
  updateHud();
}
function openChainWindow() {
  if (busy || prepOpen || battle.phase !== 'player') return false;
  const candidates = chainCandidates(battle);
  if (!candidates.hand.length && !candidates.field.length) {
    closeChainMode();
    return false;
  }
  selectedIndex = -1;
  overflowSelection.clear();
  const departure=animateOrdinaryDeparture();
  chainMode = {hand: candidates.hand.map(card => card.uid), field: candidates.field.map(card => card.uid)};
  const enteringMode=chainMode;
  ++chainExitGeneration;
  chainExitCopies.forEach(copy=>copy.remove());chainExitCopies=[];
  document.body.classList.remove('chain-exiting');
  if (!isReducedMotion()) document.body.classList.add('chain-entering');
  handFolded = false;
  hand.scrollLeft = 0;
  document.body.classList.add('chain-mode');
  document.body.classList.toggle('chain-hand-focus', chainMode.hand.length > 0);
  closeDebug();
  syncChainFocus();
  renderHand();
  renderMarkers();
  updateHud();
  departure.then(()=>{
    if(chainMode!==enteringMode)return;
    clearOrdinaryExit();
    animateChainEntrance();
  });
  return true;
}
function skipChainMode() {
  if (!chainMode) return;
  closeChainMode();
}
function activateChain(uid) {
  if (!chainMode) return;
  const fromField = chainMode.field.includes(uid);
  if (!chainMode.hand.includes(uid) && !fromField) return;
  closeChainMode();
  if (fromField) {
    const card = battleUnits(battle).find(unit => unit.uid === uid);
    if (card) openPreview(card);
  }
  settle(() => triggerChain(battle, uid), {keepPreview: fromField});
}

function openRecallPicker() {
  const pending = battle.pendingRecall;
  if (!pending) return;
  const cards = pending.uids.map(uid => battle.rest.find(card => card.uid === uid)).filter(Boolean);
  if (!cards.length) {
    skipPendingRecall(battle);
    return;
  }
  recallPickerList.innerHTML = cards.map(card => '<button type="button" class="recall-pick" data-recall-pick="' + escape(card.uid) + '"><span class="recall-pick-art"><img src="' + escape(card.portrait) + '" alt="" draggable="false"></span><span class="recall-pick-info"><b>' + escape(card.name) + '</b><small>' + escape(card.cls) + ' · ' + escape(card.branch) + '</small></span></button>').join('');
  recallPicker.hidden = false;
  recallPickerList.querySelector(`[data-recall-pick]`)?.focus({preventScroll:true});
}
function closeRecallPicker() {
  recallPicker.hidden = true;
  recallPickerList.innerHTML = '';
}
async function handleRecallPick(uid) {
  if (!battle.pendingRecall) return;
  closeRecallPicker();
  const result = resolvePendingRecall(battle, uid);
  if (!result.ok) { updateHint(result.error || '当前无法召回'); return; }
  await settle(() => ({ok: true}));
  if (battle.phase === 'player' && !battle.pendingRecall) openChainWindow();
}
function skipRecallPick() {
  if (!battle.pendingRecall) return;
  closeRecallPicker();
  skipPendingRecall(battle);
  if (battle.phase === 'player') openChainWindow();
}
// ---------------------------------------------------------------------------
// 战前整备：最多从 14 名随行干员中选出 7 名进入首发手牌；编队不足 7 人时按实际人数首发。
// ---------------------------------------------------------------------------
function ownedCharacterCount() {
  return rosterProfiles.filter(item => (collection[item.name] || 0) > 0).length;
}
function refreshPrepData() {
  collection = readCollection();
  progress = readProgress();
  rosterProfiles = battleRoster.map((item, index) => buildProfile(item, index, progress));
  for (const item of rosterProfiles) {
    if (!prepSkills.has(item.name)) prepSkills.set(item.name, Number.isInteger(item.carried) ? item.carried : 0);
  }
  selectedDeckNames = selectedDeckNames.filter(name => collection[name] > 0 && battleRoster.some(item => item.name === name));
  deck = buildDeck(collection, progress, selectedDeckNames);
  const valid = new Set(deck.map(item => item.name));
  for (const name of [...openingSelection]) {
    if (!valid.has(name)) openingSelection.delete(name);
  }
  applyPrepSetupToDeck();
}
function requiredOpeningCount() {
  return Math.min(HAND_LIMIT, deck.length);
}
function recommendedOpening() {
  const picks = [];
  for (const cls of ['重装', '突击', '先锋', '辅助', '特种']) {
    const item = deck.find(entry => entry.cls === cls && !picks.includes(entry.name));
    if (item) picks.push(item.name);
  }
  for (const item of deck) {
    if (picks.length >= HAND_LIMIT) break;
    if (!picks.includes(item.name)) picks.push(item.name);
  }
  return picks.slice(0, HAND_LIMIT);
}
function syncDeckSelection() {
  deck = buildDeck(collection, progress, selectedDeckNames);
  selectedDeckNames = deck.map(item => item.name);
  const valid = new Set(selectedDeckNames);
  for (const name of [...openingSelection]) {
    if (!valid.has(name)) openingSelection.delete(name);
  }
}
function renderPrep() {
  const list = rosterProfiles.filter(item => collection[item.name] > 0);
  if (!list.some(item => item.name === prepSelectedName)) prepSelectedName = list[0]?.name || null;
  const requiredOpening = requiredOpeningCount();
  prepCount.textContent = String(openingSelection.size);
  prepOpeningLimit.textContent = String(requiredOpening);
  prepDeckCount.textContent = String(deck.length);
  prepOwned.textContent = String(list.length);
  prepStart.disabled = !deck.length || openingSelection.size !== requiredOpening;
  prepStart.textContent = '开始战斗';
  document.querySelector('#prep-start-note').textContent = !deck.length
    ? '请至少选择 1 名随行干员'
    : openingSelection.size < requiredOpening ? `请选择 ${requiredOpening} 名首发干员` : '';
  const level = LEVELS.find(item => item.id === prepLevelId) || LEVELS[0];
  document.querySelector('#prep-stage-name').textContent = `1-${LEVELS.indexOf(level)+1} / ${level.name}`;
  const scroll = prepGrid.scrollTop;
  reconcilePrepSlots();
  prepGrid.innerHTML = list.map(item => {
    const inDeck = selectedDeckNames.includes(item.name);
    const opening = openingSelection.has(item.name);
    const badge = inDeck ? `<span class="prep-assigned-mask"><span class="prep-assigned-label"><span>${opening?'首':'后'}</span><span>${opening?'发':'备'}</span></span><span class="prep-assigned-circle">${opening?'<span>✓</span>':''}</span></span>` : '';
    return `<div class="prep-card ${inDeck?'is-on':''} ${item.name===prepSelectedName?'is-inspected':''}"><button type="button" class="prep-pick" data-prep="${escape(item.name)}" aria-pressed="${item.name===prepSelectedName}"><span class="prep-art"><img src="${escape(item.portrait)}" alt="" draggable="false"></span><span class="prep-info"><b>${escape(item.name)}</b><small>${escape(item.cls)} · ${escape(item.branch)} · ${item.cost} 费</small><span class="prep-stars">${'★'.repeat(item.stars)}</span></span>${badge}</button></div>`;
  }).join('') || '<p class="prep-empty">尚未获得角色，请先前往寻访。</p>';
  prepGrid.scrollTop = scroll;
  renderPrepDetails();
  renderPrepSlots();
}
function renderPrepDetails() {
  const item = rosterProfiles.find(item => item.name === prepSelectedName);
  if (!item) {
    prepDossier.innerHTML = '<p class="prep-empty">选择一名干员查看档案</p>';
    prepSkillButtons.innerHTML = skillButtons([]);
    return;
  }
  const previous = prepDossier.dataset.character;
  const scroll = previous === item.name ? prepDossier.scrollTop : 0;
  prepDossier.dataset.character = item.name;
  prepDossier.innerHTML = dossierMarkup(item);
  fitDossierArt(prepDossier);
  prepDossier.scrollTop = scroll;
  const chosen = item.skills?.length ? (prepSkills.get(item.name) ?? item.carried ?? 0) : -1;
  prepSkillButtons.innerHTML = skillButtons(item.skills,{attribute:'data-prep-skill',selected:chosen});
}
function reconcilePrepSlots() {
  for (const team of ['opening','reserve']) {
    const names = selectedDeckNames.filter(name => openingSelection.has(name) === (team === 'opening'));
    const slots = prepTeamSlots[team];
    for (let i=0;i<7;i++) if (!names.includes(slots[i])) slots[i]=null;
    for (const name of names) if (!slots.includes(name)) {
      const empty = slots.indexOf(null);
      if (empty >= 0) slots[empty]=name;
    }
  }
}
function renderPrepSlots() {
  if (!prepTeam) return;
  document.querySelector('#prep-team-popup').setAttribute('aria-label',prepTeam==='opening'?'首发编队':'后备编队');
  document.querySelector('#prep-team-slots').innerHTML = prepTeamSlots[prepTeam].map((name,index)=>{
    const item = rosterProfiles.find(item=>item.name===name);
    return item ? `<div class="prep-team-slot is-filled"><button type="button" data-team-inspect="${escape(item.name)}" aria-label="查看${escape(item.name)}"><img src="${escape(item.portrait)}" alt="" draggable="false"><span>${escape(item.name)}</span></button><button type="button" class="prep-team-remove" data-team-remove="${index}" aria-label="移出${escape(item.name)}">×</button></div>` : `<div class="prep-team-slot"><button type="button" data-team-add="${index}" aria-label="将选中角色加入${prepTeam==='opening'?'首发':'后备'}第${index+1}位">+</button></div>`;
  }).join('');
}
function togglePrepTeam(team) {
  const popup = document.querySelector('#prep-team-popup');
  const closing = prepTeam === team;
  const from = getComputedStyle(popup);
  const start = {opacity:popup.hidden?0:Number(from.opacity),transform:popup.hidden?'translateY(24px)':from.transform};
  prepTeamAnimation?.cancel();
  prepTeam = closing ? null : team;
  for (const button of document.querySelectorAll('[data-prep-team]')) button.setAttribute('aria-expanded',String(button.dataset.prepTeam===prepTeam));
  if (!closing) { renderPrepSlots();popup.hidden=false;popup.inert=false; }
  else popup.inert=true;
  if (isReducedMotion()) {popup.hidden=closing;return;}
  const animation = popup.animate([start,{opacity:closing?0:1,transform:closing?'translateY(24px)':'translateY(0)'}],{duration:300,easing:'cubic-bezier(.22,.75,.25,1)',fill:'forwards'});
  prepTeamAnimation=animation;
  animation.finished.catch(()=>{}).then(()=>{if(prepTeamAnimation!==animation)return;popup.hidden=closing;animation.cancel();prepTeamAnimation=null;});
}
function commitPrepSlots() {
  selectedDeckNames = [...prepTeamSlots.opening,...prepTeamSlots.reserve].filter(Boolean);
  openingSelection = new Set(prepTeamSlots.opening.filter(Boolean));
  syncDeckSelection();
  saveDeckSelection(selectedDeckNames);
  renderPrep();
}
function openPrep(covered = false) {
  if (busy) return;
  if (!covered && document.documentElement.classList.contains('page-ready')) { blackTransition(()=>openPrep(true)); return; }
  handDragging = false;
  if (chainMode) closeChainMode();
  closeDebug();
  openPreview(null);
  refreshPrepData();
  prepOpen = true;
  syncBattleReturnLink();
  prepScreen.hidden = false;
  document.body.classList.add('prep-open');
  renderPrep();
}
function closePrep() {
  prepOpen = false;
  syncBattleReturnLink();
  prepScreen.hidden = true;
  document.body.classList.remove('prep-open');
}
function syncBattleReturnLink() {
  if (!battleReturnLink) return;
  battleReturnLink.textContent = prepOpen ? '关卡列表' : '放弃作战';
  battleReturnLink.href = prepOpen ? 'stages.html' : '#abandon';
}
function showBattleResult(phase) {
  battle.pendingRecall = null;
  closeDebug();
  closeRecallPicker();
  if (chainMode) closeChainMode();
  openPreview(null);
  battleResultTitle.textContent = phase === 'won' ? '胜利' : '失败';
  const experienceReward = document.querySelector('#player-experience-reward');
  experienceReward.hidden = true;
  experienceReward.classList.remove('is-error');
  if (phase === 'won') {
    try {
      const progress = settlePlayerExperience(battle, LEVELS.find(level => level.id === currentLevelId));
      if (progress) {
        experienceReward.textContent = progress.gained
          ? `玩家经验 +${progress.gained}${progress.levelsGained ? ` · Lv.${progress.previousLevel} → Lv.${progress.level}` : ''}`
          : `Lv.${progress.level} · 玩家等级已满`;
        experienceReward.hidden = false;
      }
    } catch {
      experienceReward.textContent = '玩家经验保存失败，请检查浏览器存储';
      experienceReward.classList.add('is-error');
      experienceReward.hidden = false;
    }
  }
  battleResult.hidden = false;
  if (battleReturnLink) {
    battleReturnLink.textContent = '关卡列表';
    battleReturnLink.href = 'stages.html';
  }
}
function applyPrepSetupToDeck() {
  for (const item of deck) {
    const chosen = prepSkills.get(item.name);
    const skills = item.skills?.length ? item.skills : [item.skill].filter(Boolean);
    if (Number.isInteger(chosen) && skills[chosen]) {
      item.skill = skills[chosen];
      item.carried = chosen;
    }
  }
}
function startFromPrep(covered = false) {
  if (!deck.length || openingSelection.size !== requiredOpeningCount()) return;
  if (covered !== true) { blackTransition(()=>startFromPrep(true)); return; }
  applyPrepSetupToDeck();
  const front = deck.filter(item => openingSelection.has(item.name));
  const back = deck.filter(item => !openingSelection.has(item.name));
  deck.splice(0, deck.length, ...front, ...back);
  selectedDeckNames = deck.map(item => item.name);
  openingSelection = new Set(deck.slice(0, HAND_LIMIT).map(item => item.name));
  saveDeckSelection(selectedDeckNames);
  clearDeployedUnits();
  currentLevelId = prepLevelId;
  syncEnvironment();
  battle = createBattle(deck, {...BATTLE_CONFIG, enemies: enemiesForLevel(currentLevelId)});
  selectedIndex = -1;
  overflowSelection.clear();
  openPreview(null);
  handFolded = false;
  handDragging = false;
  closePrep();
  renderBattle();
  if (threeReady) {
    syncEnemies();
    updateHud();
  }
  if (debugOpen) renderDebugPanel();
}
prepGrid.addEventListener('click', event => {
  const button = event.target.closest('[data-prep]');
  if (!button) return;
  prepSelectedName = button.dataset.prep;
  document.querySelector('#prep-message').textContent = '';
  renderPrep();
});
prepSkillButtons.addEventListener('click', event => {
  const button = event.target.closest('[data-prep-skill]');
  const item = rosterProfiles.find(item => item.name === prepSelectedName);
  const index = Number(button?.dataset.prepSkill);
  if (!button || !item?.skills?.[index]) return;
  prepSkills.set(item.name,index);
  saveSkillMemory(item.name,index);
  applyPrepSetupToDeck();
  renderPrepDetails();
});
for (const button of document.querySelectorAll('[data-prep-team]')) button.addEventListener('click',()=>togglePrepTeam(button.dataset.prepTeam));
document.querySelector('#prep-team-slots').addEventListener('click',event=>{
  if (!prepTeam) return;
  const inspect = event.target.closest('[data-team-inspect]');
  if (inspect) {prepSelectedName=inspect.dataset.teamInspect;renderPrep();return;}
  const remove = event.target.closest('[data-team-remove]');
  if (remove) {prepTeamSlots[prepTeam][Number(remove.dataset.teamRemove)]=null;commitPrepSlots();return;}
  const add = event.target.closest('[data-team-add]');
  if (!add || !prepSelectedName) return;
  for (const team of ['opening','reserve']) for (let i=0;i<7;i++) if (prepTeamSlots[team][i]===prepSelectedName) prepTeamSlots[team][i]=null;
  prepTeamSlots[prepTeam][Number(add.dataset.teamAdd)] = prepSelectedName;
  document.querySelector('#prep-message').textContent='';
  commitPrepSlots();
});
document.querySelector('#prep-auto').addEventListener('click', () => {
  // 在已获得角色中补全编队，再推荐兼顾各职业的首发。
  const available = rosterProfiles.filter(item => collection[item.name] > 0);
  for (const item of available) if (selectedDeckNames.length < 14 && !selectedDeckNames.includes(item.name)) selectedDeckNames.push(item.name);
  syncDeckSelection();
  openingSelection = new Set(recommendedOpening());
  if (selectedDeckNames.length) saveDeckSelection(selectedDeckNames);
  renderPrep();
});
document.querySelector('#prep-clear').addEventListener('click', () => {
  selectedDeckNames = [];
  openingSelection.clear();
  syncDeckSelection();
  renderPrep();
});
prepStart.addEventListener('click', ()=>startFromPrep());
// ---------------------------------------------------------------------------
// 调试功能菜单（战斗演武场测试用）
// ---------------------------------------------------------------------------
function updateDebugHeader() {
  if (debugCostText) debugCostText.textContent = String(battle.cost);
  if (debugPlayCount) debugPlayCount.textContent = String(battle.actions.play || 0);
  if (debugSwapCount) debugSwapCount.textContent = String(battle.actions.swap || 0);
}
function skillKindText(skill) {
  return skill?.kind === 'resident' ? '驻场' : '瞬发';
}
function renderDebugPanel() {
  if (!debugPanel || !debugOpen) return;
  updateDebugHeader();
  if (debugRestList) {
    debugRestList.innerHTML = battle.rest.length ? battle.rest.map(card =>
      '<div class="debug-row"><span><b>' + escape(card.name) + '</b><small>' + escape(card.cls + ' · ' + card.branch) + ' · 冷却 ' + (card.cd || 0) + ' · ' + skillKindText(card.skill) + '</small></span>'
      + '<button type="button" data-debug-recall-rest="' + escape(card.uid) + '">召回</button></div>').join('') : '<p class="debug-empty">后备区没有角色</p>';
  }
  if (debugFieldList) {
    const field = battleUnits(battle);
    debugFieldList.innerHTML = field.length ? field.map(card =>
      '<div class="debug-row"><span><b>' + escape(card.name) + '</b><small>技力 ' + (card.sp || 0) + '/' + (card.spMax || 0) + ' · ' + skillKindText(card.skill) + '</small></span>'
      + '<button type="button" data-debug-recall-field="' + escape(card.uid) + '">召回</button></div>').join('') : '<p class="debug-empty">场上没有角色</p>';
  }
  if (debugSkillList) {
    const cards = allCards(battle);
    debugSkillList.innerHTML = cards.map(card => {
      const zone = (battle.standby||[]).includes(card) ? '待机区' : battle.battle.includes(card) ? '场上' : battle.rest.includes(card) ? '后备区' : '手牌区';
      const skills = card.skills?.length ? card.skills : [card.skill].filter(Boolean);
      const carried = Number.isInteger(card.carried) ? card.carried : 0;
      const options = skills.map((skill, index) =>
        '<option value="' + index + '"' + (index === carried ? ' selected' : '') + '>' + escape(skill.name + '（' + skillKindText(skill) + '）') + '</option>').join('');
      return '<div class="debug-skill-row"><span><b>' + escape(card.name) + '</b><small>' + zone + ' · 当前' + skillKindText(card.skill) + '</small></span><select data-debug-skill="' + escape(card.uid) + '" aria-label="切换' + escape(card.name) + '的技能">' + options + '</select></div>';
    }).join('');
  }
}
function closeDebug() {
  debugOpen = false;
  if (debugPanel) debugPanel.hidden = true;
  if (debugToggle) debugToggle.setAttribute('aria-expanded', 'false');
}
function openDebug() {
  if (busy || chainMode) return;
  debugOpen = true;
  if (!previewDialog.hidden) openPreview(null);
  if (debugPanel) debugPanel.hidden = false;
  if (debugToggle) debugToggle.setAttribute('aria-expanded', 'true');
  renderDebugPanel();
}
if (debugToggle) {
  debugToggle.addEventListener('click', () => {
    if (debugOpen) closeDebug(); else openDebug();
  });
}
if (debugClose) debugClose.addEventListener('click', closeDebug);
if (debugRestList) {
  debugRestList.addEventListener('click', event => {
    const button = event.target.closest('[data-debug-recall-rest]');
    if (!button) return;
    settle(() => debugRecallRest(battle, button.dataset.debugRecallRest));
  });
}
if (debugFieldList) {
  debugFieldList.addEventListener('click', event => {
    const button = event.target.closest('[data-debug-recall-field]');
    if (!button) return;
    settle(() => debugRecallField(battle, button.dataset.debugRecallField));
  });
}
if (debugSkillList) {
  debugSkillList.addEventListener('change', event => {
    const select = event.target.closest('[data-debug-skill]');
    if (!select) return;
    settle(() => debugSetSkill(battle, select.dataset.debugSkill, Number(select.value)));
  });
}
document.querySelector('#debug-add-play')?.addEventListener('click', () => settle(() => debugAddPlay(battle, 1)));
document.querySelector('#debug-add-play-5')?.addEventListener('click', () => settle(() => debugAddPlay(battle, 5)));
document.querySelector('#debug-add-swap')?.addEventListener('click', () => settle(() => debugAddSwap(battle, 1)));
document.querySelector('#debug-add-cost')?.addEventListener('click', () => {
  const amount = Number(debugCostAmount?.value || 0);
  if (!Number.isFinite(amount) || amount === 0) { updateHint('请输入有效的费用数量'); return; }
  settle(() => debugAddCost(battle, amount));
});
if (openPrepButton) openPrepButton.addEventListener('click', () => { closeDebug(); openPrep(); });
if (battleReturnLink) {
  battleReturnLink.addEventListener('click', event => {
    if (prepOpen) return;
    event.preventDefault();
    if (busy || ['won','lost'].includes(battle.phase)) return;
    battle.phase = 'lost';
    battle.pendingRecall = null;
    closeDebug();
    closeRecallPicker();
    if (chainMode) closeChainMode();
    renderBattle();
    showBattleResult('lost');
  });
}

function statusSummary(entity) {
  const parts = [];
  if (entity.skillActive) parts.push('技能持续 ' + entity.skillActive.turns + ' 回合');
  for (const status of entityStatuses(entity)) {
    const label = status.name + (status.turns != null ? `（${status.turns} 回合）` : '');
    if (status.flag === 'reflect') parts.push('反弹伤害');
    else parts.push(label);
  }
  return parts.join(' · ');
}
function renderPreviewData(item) {
  const rows = [
    ['费用', effectiveCost(item)],
    ['攻击', Math.round(effectiveAtk(item))],
    ['防御', Math.round(effectiveDef(item))],
    ['法抗', Math.round(effectiveRes(item))],
    ['再部署', `${item.cooldown} 回合`],
  ];
  if ((item.cd || 0) > 0 && battle.rest.includes(item)) rows.push(['当前冷却', `${item.cd} 回合`]);
  previewStats.innerHTML = '<tbody>' + rows.map(([label, value]) => `<tr><th>${label}</th><td>${value}</td></tr>`).join('') + '</tbody>';
}
function skillKindLabel(skill) {
  return skill?.kind === 'resident' ? '驻场' : '瞬发';
}
function renderPreviewSkills(item) {
  const current = item.skill;
  const deployed = battleUnits(battle).includes(item);
  previewSkillName.textContent = current?.name || (item.basic ? '基础单位' : '—');
  const meta = [];
  if (current) meta.push(skillKindLabel(current));
  if (current?.kind === 'resident') {
    if (current.passive?.autoActivate) meta.push('被动 · 自动开启');
    else if (deployed) meta.push(`技力 ${item.sp || 0}/${item.spMax || 0}`);
    if ((battle.standby||[]).includes(item)) meta.push('待机 · 不占部署位');
    if (current.spMode === 'hit') meta.push('受击回复');
  }
  if (item.skillActive) meta.push(`持续 ${item.skillActive.turns} 回合`);
  if ((item.skillCd || 0) > 0) meta.push(`冷却 ${item.skillCd}`);
  previewSkillMeta.textContent = meta.join(' · ');
  previewSkillText.textContent = current?.text || '';
  let actionsHtml = '';
  if (current?.kind === 'resident' && deployed) {
    if (item.skillActive) {
      actionsHtml += item.skillActive.manualClose
        ? '<button type="button" class="preview-activate" data-skill-close>关闭 ' + escape(current.name) + '</button>'
        : '<button type="button" class="preview-activate" disabled>技能持续中</button>';
    } else {
      const ready = skillReady(battle, item);
      actionsHtml += '<button type="button" class="preview-activate" data-skill-activate ' + (ready.ready ? '' : 'disabled') + '>' + escape(ready.ready ? `开启 ${current.name}` : (ready.reasons[0] || '技能未就绪')) + '</button>';
    }
  }
  if (deployed) actionsHtml += '<button type="button" class="preview-retreat" data-retreat>撤退</button>';
  if (previewSkillActions) previewSkillActions.innerHTML = actionsHtml;
}
function renderPreviewChain(item) {
  const chain = item.chain;
  if (!chain) { previewChain.innerHTML = ''; return; }
  const ready = chainReady(battle, item);
  previewChain.innerHTML = '<article class="chain-card' + (ready.ready ? ' is-ready' : '') + '">'
    + '<h4>' + escape(chain.name) + '</h4>'
    + '<p class="chain-text">' + escape(chain.text) + '</p>'
    + '</article>';
}
function renderPreviewTalents(item) {
  previewTalents.innerHTML = (item.talents || []).map(talent => `<article class="preview-talent"><h4>${escape(talent.name)}</h4><p>${escape(talent.desc)}</p></article>`).join('');
}
function updatePreviewHealth(item) {
  const max = Number(item.maxHp) || 0;
  const raw = Number(item.hp);
  const hp = Number.isFinite(raw) ? Math.max(0, Math.min(max, raw)) : max;
  previewHealthFill.style.width = `${max ? Math.round(hp / max * 100) : 0}%`;
  previewHealthText.textContent = `${hp} / ${max}`;
}
function renderPreview(item) {
  previewName.textContent = item.name;
  previewDialog.classList.toggle('is-template', !!item.basic);
  previewStars.textContent = '★'.repeat(item.stars);
  previewRole.textContent = item.cls + ' · ' + item.branch;
  renderPreviewData(item);
  renderPreviewSkills(item);
  renderPreviewTalents(item);
  renderPreviewChain(item);
  updatePreviewHealth(item);
}
function openPreview(item) {
  clearTimeout(previewHideTimer);
  if (busy) item = null;
  inspectedCard = item || null;
  if (!item) {
    previewDialog.classList.remove('is-open');
    previewHideTimer = setTimeout(() => {
      if (!inspectedCard) previewDialog.hidden = true;
    }, 380);
    return;
  }
  previewArt.src = item.portrait || operatorPortrait(item);
  previewArt.alt = item.name + '立绘';
  previewDialog.hidden = false;
  renderPreview(item);
  requestAnimationFrame(() => {
    if (inspectedCard === item) previewDialog.classList.add('is-open');
  });
}
previewDialog.addEventListener('click', event => {
  if (event.target.closest('[data-preview-close]')) { closePreview(); return; }
  const activate = event.target.closest('[data-skill-activate]');
  if (activate && inspectedCard) {
    settle(() => activateSkill(battle, inspectedCard.uid), {keepPreview: true});
    return;
  }
  const closeSkill = event.target.closest('[data-skill-close]');
  if (closeSkill && inspectedCard) {
    settle(() => closeActiveSkill(battle, inspectedCard.uid), {keepPreview: true});
    return;
  }
  const retreat = event.target.closest('[data-retreat]');
  if (retreat && inspectedCard) {
    settle(() => retreatCard(battle, inspectedCard.uid), {keepPreview: true});
  }
});
function closePreview() {
  openPreview(null);selectedIndex=-1;renderHand();updateHud();updateHint();
}
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || handDragging || handReturning) return;
  if (!previewDialog.hidden) { closePreview(); return; }
  if (chainMode) skipChainMode();
});
function addScrollInertia(node) {
  if (!node) return;
  let velocity = 0, raf = 0, last = 0;
  const step = now => {
    const dt = Math.min(32, now - last);
    last = now;
    node.scrollTop += velocity * dt / 16;
    velocity *= Math.pow(.86,dt/16);
    const max=Math.max(0,node.scrollHeight-node.clientHeight);
    if ((node.scrollTop<=0 && velocity<0) || (node.scrollTop>=max && velocity>0)) velocity=0;
    if (Math.abs(velocity) > .2) raf = requestAnimationFrame(step);
    else raf = 0;
  };
  node.addEventListener('wheel', event => {
    if (node.scrollHeight <= node.clientHeight) return;
    event.preventDefault();
    const unit=event.deltaMode===1 ? 16 : event.deltaMode===2 ? node.clientHeight : 1;
    velocity = Math.max(-30,Math.min(30,velocity+event.deltaY*unit*.14));
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); }
  }, {passive:false});
}
addScrollInertia(document.querySelector('.preview-body'));
function snapshotCardRects() {
  const map = new Map();
  document.querySelectorAll('#hand [data-uid]').forEach(el => map.set(el.dataset.uid, el.getBoundingClientRect()));
  document.querySelectorAll('#reserve-list [data-rest]').forEach(el => map.set(el.dataset.rest, el.getBoundingClientRect()));
  document.querySelectorAll('#unit-labels [data-uid]').forEach(el => map.set(el.dataset.uid, el.getBoundingClientRect()));
  return map;
}
function renderBattle() {
  renderHand(); renderReserve(); updateHud(); updateHint(); renderMarkers();
  if (inspectedCard) { updatePreviewHealth(inspectedCard); renderPreview(inspectedCard); }
}
async function settle(operation, {keepPreview = false} = {}) {
  if(busy)return;
  const rects = snapshotCardRects();
  busy=true;
  const keepInspected = keepPreview ? inspectedCard : null;
  let offerChain = false;
  try {
    updateHint();
    const result=operation();
    if(!result?.ok){updateHint(result?.error||'当前无法执行该操作');return;}
    selectedIndex=-1;overflowSelection.clear();
    if (!keepPreview) openPreview(null);
    renderHand();renderReserve();
    if (threeReady) syncEnemies();
    renderMarkers();
    updateHud();
    const pending = battle.events.splice(0);
    offerChain = battle.phase === 'player' && pending.some(event => (event.type === 'play' && !event.special) || event.type === 'chain');
    if (threeReady) {
      // 动画只负责表现，绝不能让三维资源的等待阻塞整个战斗流程。
      await Promise.race([syncUnits(), wait(2400)]);
      await Promise.race([animateEvents(pending, {rects}), wait(7000)]);
    }
    renderBattle();
    if(battle.phase==='overflow')updateHint('手牌超限，点击或拖到后备区选择弃置');
    if(['won','lost'].includes(battle.phase)) {
      showBattleResult(battle.phase);
    }
  } catch(error) {
    console.error(error);
    try { renderBattle(); } catch {}
    updateHint('战场显示更新失败，请重置战场后重试');
  } finally {
    busy=false;
    handDragging=false;
    try { updateHud(); } catch {}
    if (debugOpen) { try { renderDebugPanel(); } catch {} }
    if (battle.pendingRecall) {
      try { openRecallPicker(); } catch {}
    } else if (offerChain) {
      try { openChainWindow(); } catch {}
    }
    if (keepInspected) openPreview(keepInspected);
  }
}
endButton.addEventListener('click',()=>{ if(chainMode)return; settle(()=>endTurn(battle)); });
releaseButton.addEventListener('click',()=>{
  if(chainMode)return;
  const card=battle.hand[selectedIndex];
  if(!card)return;
  settle(()=>deployHandCard(card,null));
});
swapButton.addEventListener('click',()=>{
  if(chainMode)return;
  const card=battle.hand[selectedIndex];
  if(!card)return;
  settle(()=>swapCard(battle,card.uid));
});

// ---------------------------------------------------------------------------
// 三维战场
// ---------------------------------------------------------------------------
let THREE = null;
let renderer = null;
let environment = null;
let environmentAway = false, environmentStamp = 0;
const compactEnvironment = matchMedia('(pointer:coarse)').matches || innerWidth <= 900;
function pauseEnvironment() {
  environmentAway=true;
  stage.dataset.environmentPlaying='false';
}
window.addEventListener('pagehide',pauseEnvironment);
window.addEventListener('pageshow',()=>{environmentAway=false;lastFrame=performance.now();});
document.addEventListener('visibilitychange',()=>{
  lastFrame=performance.now();
  if(document.hidden)stage.dataset.environmentPlaying='false';
});
let scene = null;
let camera = null;
let raycaster = null;
const pointer = { x: 0, y: 0 };
let groundPlane = null;
let threeReady = false;
let enemies = [];
let enemiesSignature = '';
const ENEMY_SPOTS = [
  {x:-3.4,z:-3.2},{x:3.4,z:-3.2},{x:-2.1,z:-4.5},{x:2.1,z:-4.5},
  {x:-4.2,z:-4.4},{x:4.2,z:-4.4},{x:-1.1,z:-5.6},{x:1.1,z:-5.6},
];
let deployedCards = [];
let tweens = [];
// 自由部署：角色落在玩家拖放的位置，仍沿用引擎的 4 个战斗位做上限控制。
const fallbackSpots = [{x:-3,z:1.4},{x:-.9,z:.5},{x:1.2,z:1.4},{x:3.3,z:.5}];
const unitPositions = [null, null, null, null];
let dropPreviewRing = null;
const textureCache = new Map();
let lastFrame = 0;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error); else resolve(img);
    };
    const timer = setTimeout(() => finish(new Error(`立绘加载超时：${src}`)), 1800);
    img.onload = () => finish(null);
    img.onerror = () => finish(new Error(`立绘加载失败：${src}`));
    img.src = src;
  });
}

async function cardTexture(item) {
  if (textureCache.has(item.name)) return textureCache.get(item.name);
  const W = 560;
  const H = 800;
  const node = document.createElement('canvas');
  node.width = W;
  node.height = H;
  const ctx = node.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#2f4d46');
  bg.addColorStop(0.55, '#172b28');
  bg.addColorStop(1, '#0c1917');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  try {
    const img = await loadImage(item.portrait || operatorPortrait(item));
    const frameX = 28;
    const frameY = 28;
    const frameW = W - 56;
    const frameH = 600;
    const scale = Math.max(frameW / img.width, frameH / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(frameX, frameY, frameW, frameH);
    ctx.clip();
    ctx.drawImage(img, frameX + (frameW - drawW) / 2, frameY + (frameH - drawH) / 2, drawW, drawH);
    ctx.restore();
  } catch {
    // 立绘缺失时保留纯色卡面。
  }

  const shade = ctx.createLinearGradient(0, H * 0.52, 0, H);
  shade.addColorStop(0, 'rgba(6,15,14,0)');
  shade.addColorStop(1, 'rgba(6,15,14,.97)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(219,244,156,.85)';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, W - 10, H - 10);
  ctx.strokeStyle = 'rgba(219,244,156,.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, W - 48, H - 48);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#dbf49c';
  ctx.font = '600 30px "Noto Sans SC","Microsoft YaHei",serif';
  ctx.fillText('★'.repeat(item.stars), W / 2, H - 118);
  ctx.fillStyle = '#f2f7e6';
  ctx.font = '600 40px "Noto Sans SC","Microsoft YaHei",sans-serif';
  ctx.fillText(item.name, W / 2, H - 66);
  ctx.fillStyle = 'rgba(210,226,200,.72)';
  ctx.font = '400 22px "Noto Sans SC","Microsoft YaHei",sans-serif';
  ctx.fillText(item.role || '', W / 2, H - 28);
  ctx.fillStyle = '#dbf49c';
  ctx.beginPath();
  ctx.moveTo(W - 82, 12);
  ctx.lineTo(W - 12, 12);
  ctx.lineTo(W - 12, 76);
  ctx.lineTo(W - 47, 96);
  ctx.lineTo(W - 82, 76);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#142723';
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(item.cost), W - 47, 66);

  const texture = new THREE.CanvasTexture(node);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  textureCache.set(item.name, texture);
  return texture;
}

function buildCardGroup(texture) {
  const group = new THREE.Group();
  const back = new THREE.Mesh(
    new THREE.BoxGeometry(1.44, 2.04, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x12201e, roughness: 0.42, metalness: 0.62 })
  );
  back.castShadow = true;
  group.add(back);

  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(1.36, 1.96),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false })
  );
  face.position.z = 0.041;
  group.add(face);

  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.58, 2.18),
    new THREE.MeshBasicMaterial({
      color: 0xdbf49c,
      transparent: true,
      opacity: 0.12,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false
    })
  );
  glow.position.z = -0.045;
  group.add(glow);

  return group;
}

function makeEnemy(x, z, scale, phase) {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x24403b,
    emissive: 0x0a1c19,
    roughness: 0.45,
    metalness: 0.55,
    flatShading: true
  });
  const spikeMat = new THREE.MeshStandardMaterial({
    color: 0x37564e,
    roughness: 0.34,
    metalness: 0.68,
    flatShading: true
  });

  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.78, 0), bodyMat);
  body.position.y = 1.35;
  body.castShadow = true;
  group.add(body);

  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 7; i += 1) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.64, 4), spikeMat);
    const angle = (i / 7) * Math.PI * 2;
    const dir = new THREE.Vector3(Math.cos(angle), 0.25, Math.sin(angle)).normalize();
    spike.quaternion.setFromUnitVectors(up, dir);
    spike.position.copy(dir).multiplyScalar(0.86);
    spike.position.y += 1.35;
    group.add(spike);
  }

  const eye = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xff7a4d })
  );
  eye.position.set(0, 1.46, 0.78);
  group.add(eye);

  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.9, 1.06, 32),
    new THREE.MeshBasicMaterial({
      color: 0xff7a4d,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.03;
  group.add(halo);

  group.position.set(x, 0, z);
  group.scale.setScalar(scale);
  group.userData = { phase, body, eye, halo, baseX: x, baseZ: z, shake: 0 };
  scene.add(group);
  return group;
}

function clearEnemyMeshes() {
  for (const mesh of enemies) {
    scene?.remove(mesh);
    disposeGroup(mesh);
  }
  enemies = [];
  enemiesSignature = '';
}

// 根据当前战斗的敌人列表同步 3D 敌人模型（支持增援/召唤与新关卡）。
function syncEnemies() {
  if (!scene) return;
  const signature = battle.enemies.map(enemy => enemy.uid + ':' + enemy.name).join('|');
  if (signature !== enemiesSignature) {
    clearEnemyMeshes();
    enemiesSignature = signature;
    let nonBoss = 0;
    battle.enemies.forEach((enemy, index) => {
      let spot;
      if (enemy.kind === '领袖') {
        spot = {x: 0, z: -5.5, scale: 1.45};
      } else {
        const base = ENEMY_SPOTS[nonBoss % ENEMY_SPOTS.length];
        nonBoss += 1;
        spot = {x: base.x, z: base.z, scale: enemy.kind === '精英' ? 1.15 : 0.95};
      }
      const mesh = makeEnemy(spot.x, spot.z, spot.scale, index * 1.7);
      mesh.userData.uid = enemy.uid;
      mesh.userData.enemyName = enemy.name;
      enemies.push(mesh);
    });
  }
  enemies.forEach((mesh, index) => {
    const enemy = battle.enemies[index];
    if (enemy) mesh.visible = enemy.hp > 0;
  });
  renderMarkers();
}

function syncEnvironment() {
  if (!environment) return;
  const level=LEVELS.find(level=>level.id===currentLevelId) || LEVELS[0];
  environment.setLevel(level);
  const info=environment.stats;
  stage.dataset.environment=info.id;stage.dataset.environmentFamily=info.family;
  stage.dataset.environmentInstances=String(info.instances);
  stage.dataset.environmentBatches=String(info.staticBatches);
  canvas.setAttribute('aria-label',`${level.name} · ${info.name} · 三维战斗场景`);
  stage.dataset.environmentQuality=compactEnvironment?'compact':'full';
  environmentStamp=0;
}
function initScene() {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !compactEnvironment, alpha: false, powerPreference:'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, compactEnvironment ? 1.25 : 1.75));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  scene = new THREE.Scene();
  // Lighting, ground and atmospheric depth belong to the selected environment.

  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
  camera.position.set(0, 7.4, 11.8);
  camera.lookAt(0, 0.9, -1.5);

  raycaster = new THREE.Raycaster();
  groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  environment = createBattleEnvironment(THREE, scene, {compact:compactEnvironment});
  syncEnvironment();

  createBattleObjects();
  syncEnemies();
  renderMarkers();
  resizeRenderer();

  lastFrame = performance.now();
  requestAnimationFrame(animate);
}

function resizeRenderer() {
  if (!renderer || !camera) return;
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  if (!width || !height || (width === renderedWidth && height === renderedHeight)) return;
  renderedWidth = width;
  renderedHeight = height;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.fov = camera.aspect < 1 ? Math.min(85, 42 / camera.aspect) : 42;
  camera.updateProjectionMatrix();
}

async function deployCard(item, index, point) {
  const generation = battleGeneration;
  let texture;
  try {
    texture = await cardTexture(item);
  } catch {
    return;
  }
  if (generation !== battleGeneration) return;

  const group = buildCardGroup(texture);
  const skillGlow = group.children[2];
  const chainGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.84, 2.44),
    new THREE.MeshBasicMaterial({
      color: 0x8fe3ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    })
  );
  chainGlow.position.z = -0.08;
  chainGlow.visible = false;
  group.add(chainGlow);
  const baseYaw = Math.atan2(camera.position.x - point.x, camera.position.z - point.z);
  group.position.set(point.x, 2.9, point.z);
  group.scale.setScalar(0.3);
  group.rotation.set(0.36, baseYaw + Math.PI * 1.35, 0.18);
  scene.add(group);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.72, 48),
    new THREE.MeshBasicMaterial({
      color: 0xdbf49c,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(point.x, 0.03, point.z);
  scene.add(ring);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.82, 2.7, 24, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xbff7d8,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  beam.position.set(point.x, 1.35, point.z);
  scene.add(beam);

  const mark = new THREE.Mesh(
    new THREE.RingGeometry(0.56, 0.64, 40),
    new THREE.MeshBasicMaterial({
      color: 0xdbf49c,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  mark.rotation.x = -Math.PI / 2;
  mark.position.set(point.x, 0.025, point.z);
  scene.add(mark);

  const card = {
    group,
    mark,
    item,
    index,
    baseYaw,
    baseZ: point.z,
    skillGlow,
    chainGlow,
    chainFocus: false,
    chainLift: 0,
    landed: false,
    phase: Math.random() * Math.PI * 2
  };
  deployedCards.push(card);
  tweens.push({
    card,
    ring,
    beam,
    t: 0,
    duration: 0.78,
    fromY: 2.9,
    fromRotationY: group.rotation.y
  });
}

function disposeGroup(group) {
  group.traverse(node => {
    if (node.geometry) node.geometry.dispose();
    if (node.material) {
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) material.dispose();
    }
  });
}

function clearDeployedUnits() {
  battleGeneration++;
  for(const card of deployedCards){scene?.remove(card.group,card.mark);disposeGroup(card.group);disposeGroup(card.mark);}
  for(const tween of tweens){scene?.remove(tween.ring,tween.beam);disposeGroup(tween.ring);disposeGroup(tween.beam);}
  deployedCards=[];tweens=[];
  unitPositions.fill(null);
  enemies.forEach(e=>e.visible=true);
}
function resetBattle() {
  if(busy)return;
  if (chainMode) closeChainMode();
  clearDeployedUnits();
  battle = createBattle(deck, {...BATTLE_CONFIG, enemies: enemiesForLevel(currentLevelId)});
  selectedIndex = -1;
  overflowSelection.clear();
  openPreview(null);
  handFolded = false;
  handDragging = false;
  renderBattle();
  if (threeReady) {
    syncEnemies();
    updateHud();
  }
}
function animate(now) {
  requestAnimationFrame(animate);
  if (!renderer || !scene || !camera) return;
  const delta = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  const elapsed = now / 1000;
  const environmentActive=!document.hidden && !environmentAway && !prepOpen && battleResult.hidden;
  const reduced=isReducedMotion();
  environment?.update(delta,{active:environmentActive,reducedMotion:reduced});
  stage.dataset.environmentPlaying=String(environmentActive && !reduced);
  if(now-environmentStamp>750 || !environmentStamp) {
    const info=environment?.stats;
    if(info)stage.dataset.environmentTime=info.elapsed.toFixed(3);
    stage.dataset.sceneDrawCalls=String(renderer.info.render.calls);
    stage.dataset.sceneTriangles=String(renderer.info.render.triangles);
    environmentStamp=now;
  }
  // The prep screen covers the renderer; background tabs must not spend GPU work.
  if(document.hidden || environmentAway || prepOpen)return;
  resizeRenderer();

  // 相机随鼠标轻微视差。
  camera.position.x += ((reduced ? 0 : pointer.x) * 0.9 - camera.position.x) * Math.min(1, delta * 2.2);
  camera.position.y += (7.4 + (reduced ? 0 : pointer.y) * 0.35 - camera.position.y) * Math.min(1, delta * 2.2);
  // 手牌展开时把战场抬到牌面上方；收牌后平滑回到全屏构图。
  const targetLift = document.body.classList.contains('hand-folded') ? 0 : .38;
  cameraLift += (targetLift - cameraLift) * Math.min(1, delta * 7);
  const reserveVisible = !document.querySelector('.reserve-panel').classList.contains('is-collapsed');
  const targetShift = handDragging ? Math.min(2.4, camera.aspect * 1.6)
    : previewDialog.hidden && reserveVisible ? -Math.min(1.25, camera.aspect * .9) : 0;
  cameraShift += (targetShift - cameraShift) * Math.min(1, delta * 7);
  camera.lookAt(cameraShift, 0.9 - cameraLift, -1.5);
  camera.updateMatrixWorld();

  scene.children.forEach(child => {
    if (!child.userData || !child.userData.body) return;
    const { phase, body, eye, halo } = child.userData;
    child.position.y = Math.sin(elapsed * 0.9 + phase) * 0.12;
    child.rotation.y = Math.sin(elapsed * 0.26 + phase) * 0.5;
    body.rotation.y += delta * 0.35;
    eye.scale.setScalar(1 + Math.sin(elapsed * 2.2 + phase) * 0.18);
    halo.material.opacity = 0.16 + Math.abs(Math.sin(elapsed * 1.4 + phase)) * 0.1;
    if (child.userData.shake > 0) {
      child.userData.shake = Math.max(0, child.userData.shake - delta);
      child.position.x = (child.userData.baseX ?? child.position.x) + Math.sin(elapsed * 64) * 0.16 * (child.userData.shake / .32);
    } else if (child.userData.baseX != null) {
      child.position.x = child.userData.baseX;
    }
  });

  for (let i = tweens.length - 1; i >= 0; i -= 1) {
    const tween = tweens[i];
    tween.t += delta / tween.duration;
    const progress = Math.min(1, tween.t);
    const eased = 1 - (1 - progress) ** 3;
    const { card } = tween;
    card.group.position.y = 2.9 + (1.06 - 2.9) * eased;
    card.group.scale.setScalar(0.3 + 0.7 * eased);
    card.group.rotation.y = tween.fromRotationY + (card.baseYaw - tween.fromRotationY) * eased;
    card.group.rotation.x = 0.36 * (1 - eased);
    tween.ring.scale.setScalar(1 + eased * 2.8);
    tween.ring.material.opacity = 0.9 * (1 - eased);
    tween.beam.material.opacity = 0.16 * (1 - eased * 0.82);
    if (progress >= 1) {
      card.landed = true;
      scene.remove(tween.ring);
      scene.remove(tween.beam);
      disposeGroup(tween.ring);
      disposeGroup(tween.beam);
      tweens.splice(i, 1);
      updateHud();
    }
  }

  for (const card of deployedCards) {
    if (!card.landed) continue;
    const targetLift = card.chainFocus ? 1 : 0;
    card.chainLift += (targetLift - (card.chainLift || 0)) * Math.min(1, delta * 6);
    const lift = card.chainLift || 0;
    card.dragLift = (card.dragLift || 0) + ((card.dragging ? 1 : 0) - (card.dragLift || 0)) * Math.min(1, delta * 8);
    const dragLift = card.dragLift || 0;
    const normalYaw = card.baseYaw + pointer.x * 0.62;
    const targetYaw = normalYaw + (card.baseYaw - normalYaw) * lift;
    const targetPitch = pointer.y * 0.2 * (1 - lift);
    card.group.rotation.y += (targetYaw - card.group.rotation.y) * Math.min(1, delta * 6.5);
    card.group.rotation.x += (targetPitch - card.group.rotation.x) * Math.min(1, delta * 6.5);
    card.group.position.y = 1.06 + Math.sin(elapsed * 1.15 + card.phase) * 0.035 * (1 - lift) + lift * 1.38 + dragLift * 0.32;
    card.group.position.z = card.baseZ + lift * 0.82;
    card.group.scale.setScalar(1 + lift * 0.18 + dragLift * 0.04);
    const readyNow = card.item.skill?.kind === 'resident' && skillReady(battle, card.item).ready;
    const chainNow = card.item.skill?.kind === 'resident' && card.item.chain && chainReady(battle, card.item).ready;
    if (card.skillGlow?.material) {
      card.skillGlow.material.color.setHex(readyNow ? 0xffd66e : 0xdbf49c);
      card.skillGlow.material.opacity = readyNow ? 0.28 + Math.abs(Math.sin(elapsed * 2.8 + card.phase)) * 0.2 : 0.12;
    }
    if (card.chainGlow?.material) {
      card.chainGlow.visible = !!(chainNow || card.chainFocus);
      if (card.chainGlow.visible) {
        card.chainGlow.material.opacity = (chainNow ? 0.22 : 0.1) + (card.chainFocus ? 0.18 : 0) + Math.abs(Math.sin(elapsed * 2.2 + card.phase)) * 0.12;
      }
    }
  }

  projectMarkers();
  alignBattleOverlays();
  if (handDragging && pointerDrag) highlightDropSlot(pointerDrag.x, pointerDrag.y);
  renderer.render(scene, camera);
}

function deployHandCard(card, point) {
  const options = specialDeployReady(battle, card) ? {special:true} : {};
  if (!isResidentCard(card)) return playCard(battle, card.uid, 0, options);
  if (isStandbyCard(card)) return playCard(battle,card.uid,-1,options);
  const slot = battle.battle.findIndex(unit => !unit);
  if (slot < 0) return {ok:false, error:'场上最多同时部署 4 名角色'};
  if (point) unitPositions[slot] = {x:point.x, z:point.z};
  const result = playCard(battle, card.uid, slot, options);
  if (!result.ok) unitPositions[slot] = null;
  return result;
}
function deployAt(point) {
  if(busy||chainMode||battle.phase!=='player')return;
  const card=battle.hand[selectedIndex];
  if(!card){updateHint('先从下方选择一张手牌');return;}
  settle(()=>deployHandCard(card, point));
}
canvas.addEventListener('pointermove', event => {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
});
canvas.addEventListener('pointerleave', () => {
  pointer.x = 0;
  pointer.y = 0;
});
function beginUnitDrag(card, event) {
  if (!card?.group || event.button !== 0) return;
  unitDrag = {
    id: event.pointerId,
    card,
    startX: event.clientX,
    startY: event.clientY,
    moved: false,
  };
  try { canvas.setPointerCapture(event.pointerId); } catch {}
  event.preventDefault();
}
function moveUnitDrag(event) {
  if (!unitDrag || unitDrag.id !== event.pointerId) return;
  const drag = unitDrag;
  if (!drag.moved) {
    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 7) return;
    drag.moved = true;
    drag.card.dragging = true;
    canvas.classList.add('is-dragging-unit');
  }
  const point = battlefieldPointAt(event.clientX, event.clientY, event.pointerType !== 'mouse');
  if (!point) return;
  const { card } = drag;
  card.group.position.x = point.x;
  card.group.position.z = point.z;
  card.baseZ = point.z;
  card.baseYaw = Math.atan2(camera.position.x - point.x, camera.position.z - point.z);
  if (card.mark) { card.mark.position.x = point.x; card.mark.position.z = point.z; }
  unitPositions[card.index] = {x: point.x, z: point.z};
}
function endUnitDrag(event, cancelled = false) {
  if (!unitDrag || unitDrag.id !== event.pointerId) return;
  const drag = unitDrag;
  unitDrag = null;
  drag.card.dragging = false;
  canvas.classList.remove('is-dragging-unit');
  try { if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId); } catch {}
  if (!drag.moved && !cancelled) openPreview(drag.card.item);
}
window.addEventListener('pointermove', moveUnitDrag);
window.addEventListener('pointerup', event => endUnitDrag(event));
window.addEventListener('pointercancel', event => endUnitDrag(event, true));

canvas.addEventListener('pointerdown', event => {
  if (!threeReady || prepOpen || busy) return;
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  // 直接点击场上的角色模型也可以打开角色详情（开启技能 / 撤退）。
  const hits = deployedCards.length ? raycaster.intersectObjects(deployedCards.map(card => card.group), true) : [];
  if (hits.length) {
    const card = deployedCards.find(entry => {
      let node = hits[0].object;
      while (node) {
        if (node === entry.group) return true;
        node = node.parent;
      }
      return false;
    });
    if (card) {
      if (chainMode) {
        if (chainMode.field.includes(card.item.uid)) activateChain(card.item.uid);
        else openPreview(card.item);
      } else {
        beginUnitDrag(card, event);
      }
      return;
    }
  }
  if (chainMode) return;
  const point = battlefieldPointAt(event.clientX, event.clientY, event.pointerType !== 'mouse');
  if (!point && event.pointerType === 'mouse') {
    updateHint('只能部署在光阵范围内');
    return;
  }
  // 触屏点按战场任意位置都能出牌：有落点就落在该处，没有落点则自动选择部署位。
  deployAt(point);
});

resetButton.addEventListener('click', resetBattle);

const labels=document.querySelector('#unit-labels');
const castingUnits = new Set();
let protectionMesh;
function createBattleObjects(){
  dropPreviewRing=new THREE.Mesh(new THREE.RingGeometry(.68,.82,48),new THREE.MeshBasicMaterial({color:0xdbf49c,transparent:true,opacity:.9,side:THREE.DoubleSide}));
  dropPreviewRing.rotation.x=-Math.PI/2;dropPreviewRing.position.y=.04;dropPreviewRing.visible=false;scene.add(dropPreviewRing);
  protectionMesh=new THREE.Mesh(new THREE.OctahedronGeometry(.7),new THREE.MeshStandardMaterial({color:0xdbf49c,emissive:0x43684d,metalness:.7,roughness:.2}));
  protectionMesh.position.set(-5.2,1,1);scene.add(protectionMesh);
}
function renderMarkers(){
  renderStandby();
  if(!labels)return;
  labels.innerHTML=battle.battle.map((unit,i)=>{
    if(!unit)return '';
    const statuses = statusSummary(unit);
    const chainNow = unit.skill?.kind === 'resident' && unit.chain ? chainReady(battle, unit).ready : false;
    const ready = unit.skill?.kind === 'resident' ? skillReady(battle, unit).ready : false;
    const chainPick = !!chainMode && chainMode.field.includes(unit.uid);
    const classes = ['unit-label','deployed-label', ready?'is-skill-ready':'', chainNow?'is-chain-ready':'', chainPick?'is-chain-pick':''].filter(Boolean).join(' ');
    return '<button class="'+classes+'" data-marker="unit-'+i+'" data-unit="'+i+'" data-uid="'+escape(unit.uid)+'" aria-label="查看'+escape(unit.name)+'" title="'+escape(unit.name)+(statuses?' · '+escape(statuses):'')+'">'
      +unitBarsMarkup(unit,castingUnits.has(unit.uid) || (unit.skillActive?.turns||0)>0)
      +'</button>';
  }).join('')
    +battle.enemies.map((e,i)=>{
      const debuffs = statusSummary(e);
      return '<span class="unit-label enemy-label" data-marker="enemy-'+i+'" '+(e.hp<=0?'hidden':'')+'>'+escape(e.name)+'<br>'+e.hp+'/'+e.maxHp
        +(debuffs?'<br><span class="label-status">'+escape(debuffs)+'</span>':'')
        +'</span>';
    }).join('')
    +'<span class="unit-label protection-label" data-marker="protection">保护目标<br>'+battle.protection.hp+'/'+battle.protection.maxHp+'</span>';
  labels.querySelectorAll('[data-unit]').forEach(el=>el.addEventListener('click',()=>{
    if(busy)return;
    const unit=battle.battle[Number(el.dataset.unit)];
    if(!unit)return;
    if(chainMode && chainMode.field.includes(unit.uid)) {
      activateChain(unit.uid);
      return;
    }
    openPreview(unit);
  }));
  projectMarkers();
}
function markerPoint(key){
  if(key==='protection')return protectionMesh?.position;
  if(key.startsWith('enemy-'))return enemies[Number(key.slice(6))]?.position;
  if(key.startsWith('unit-')){
    const i=Number(key.slice(5));
    return unitPositions[i]||fallbackSpots[i];
  }
}
function projectMarkers(){
  if(!camera)return;
  labels.querySelectorAll('[data-marker]').forEach(el=>{
    const point=markerPoint(el.dataset.marker);if(!point)return;
    const v=new THREE.Vector3(point.x,0.2,point.z).project(camera);
    el.style.left=(v.x*.5+.5)*stage.clientWidth+'px';el.style.top=(-v.y*.5+.5)*stage.clientHeight+'px';
  });
}
async function syncUnits(){
  if(!threeReady)return;
  syncEnemies();
  for(const c of [...deployedCards])if(!battle.battle.some(u=>u?.uid===c.item.uid)){
    for(const tween of [...tweens]) if(tween.card === c) {
      scene.remove(tween.ring,tween.beam);disposeGroup(tween.ring);disposeGroup(tween.beam);tweens.splice(tweens.indexOf(tween),1);
    }
    if(!battle.battle[c.index])unitPositions[c.index]=null;
    scene.remove(c.group,c.mark);disposeGroup(c.group);disposeGroup(c.mark);deployedCards.splice(deployedCards.indexOf(c),1);
  }
  let added = false;
  for(let i=0;i<battle.battle.length;i++){
    const unit=battle.battle[i];
    if(unit&&!deployedCards.some(c=>c.item.uid===unit.uid)){
      await deployCard(unit,i,unitPositions[i]||fallbackSpots[i]);
      added = true;
    }
  }
  if(added) await wait(820);
}
function eventPosition(target){
  if(target?.protection)return protectionMesh?.position;
  if(target?.enemy)return enemies[battle.enemies.findIndex(e=>e.uid===target.enemy)]?.position;
  if(target?.unit){
    const i=battle.battle.findIndex(c=>c?.uid===target.unit);
    return i>=0 ? (unitPositions[i]||fallbackSpots[i]) : null;
  }
}
function fxEnemyPointByUid(uid) {
  const mesh = enemies[battle.enemies.findIndex(enemy => enemy.uid === uid)];
  if (!mesh || !camera) return null;
  const v = new THREE.Vector3(mesh.position.x, 1.45, mesh.position.z).project(camera);
  return {x: (v.x * .5 + .5) * stage.clientWidth, y: (-v.y * .5 + .5) * stage.clientHeight};
}
function fxTargetScreen(target, rects) {
  const point = eventPosition(target);
  if (point && camera) {
    const v = new THREE.Vector3(point.x, 1.25, point.z).project(camera);
    return {x: (v.x * .5 + .5) * stage.clientWidth, y: (-v.y * .5 + .5) * stage.clientHeight};
  }
  // 目标被本次攻击击倒时，三维引用已被移除；用回合开始时的标签位置兜底。
  if (target?.unit && rects) {
    const rect = rects.get(target.unit);
    if (rect && rect.width) return {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2};
  }
  return null;
}
function cardNameByUid(uid) {
  return allCards(battle).find(card => card.uid === uid)?.name || '角色';
}
async function animateEvents(events, {rects = new Map()} = {}) {
  for (const e of events) {
    // Hand changes already flash together immediately after the state update.
    if (e.type==='costMod' || e.type==='handBuff' || (e.type==='buff' && e.target==='hand')) continue;
    if (e.type === 'hit' || e.type === 'heal') {
      const point = eventPosition(e.target);
      if (point && camera) {
        const v = new THREE.Vector3(point.x, 2, point.z).project(camera);
        const x = (v.x * .5 + .5) * stage.clientWidth;
        const y = (-v.y * .5 + .5) * stage.clientHeight;
        const n = document.createElement('span');
        n.className = 'combat-number ' + (e.type === 'heal' ? 'heal' : '');
        n.textContent = (e.type === 'heal' ? '+' : '−') + e.amount;
        n.style.left = x + 'px';
        n.style.top = y + 'px';
        stage.append(n);
        setTimeout(() => n.remove(), 850);
        if (e.type === 'hit') fxRipple(x, y, e.target?.protection ? 'guard' : 'hit');
      }
      await wait(e.type === 'hit' ? 150 : 120);
    } else if (e.type === 'phase') {
      updateHint('敌方行动');
      fxShake();
      await wait(300);
    } else if (e.type === 'skill') {
      castingUnits.add(e.unit);
      renderMarkers();
      const subtitle = e.kind === 'resident' ? '驻场技能开启' : '瞬发技能发动';
      fxBanner(e.name, subtitle, 'skill', 1000);
      fxFlash('skill');

      fxPulse('.hand-bar');
      updateHint(subtitle + ' · ' + e.name);
      await wait(470);
      castingUnits.delete(e.unit);
      renderMarkers();
    } else if (e.type === 'auto') {
      fxBanner(e.name, '技力技能', 'skill', 850);
      fxFlash('skill');

      fxPulse('.chain-hud');
      updateHint(e.name);
      await wait(390);
    } else if (e.type === 'chain') {
      fxBanner(e.name, '连携技', 'chain', 1000);
      fxFlash('chain');

      fxPulse('.chain-hud');
      updateHint('连携技 · ' + e.name);
      await wait(450);
    } else if (e.type === 'special') {
      fxBanner('乐理直觉', '技能触发特殊效果', 'special', 800);
      fxPulse('.hand-bar');
      fxPulse('.battle-cost-panel');
      updateHint('乐理直觉：触发一次性部署回费效果');
      await wait(280);
    } else if (e.type === 'coStrike') {
      const from = fxHandSource(e.unit);
      const to = fxEnemyPoint(e.target);
      fxBeam(from, to, 'attack');
      if (to) fxRipple(to.x, to.y, 'attack');
      fxEnemyShake(e.target);
      fxShake();
      updateHint('协同攻击 ' + e.hit + '/' + e.total);
      await wait(190);
    } else if (e.type === 'statusCopy') {
      fxBanner('异常效果扩散', '平行五度', 'status', 780);
      const to = fxEnemyPoint(e.target);
      if (to) fxRipple(to.x, to.y, 'status');
      await wait(270);
    } else if (e.type === 'enemySkill') {
      fxBanner(e.name, '敌方技能', 'enemy', 900);
      fxFlash('enemy');
      fxShake();
      if (e.enemy) fxEnemyShake(e.enemy);
      updateHint('敌方技能 · ' + e.name);
      await wait(360);
    } else if (e.type === 'enemyAttack') {
      // 敌方每次单体 / 群体 / 溅射攻击都从敌人模型射向目标，目标处产生受击涟漪。
      const from = fxEnemyPointByUid(e.enemy);
      const targets = e.targets?.length ? e.targets : [{protection: true}];
      for (const target of targets) {
        const to = fxTargetScreen(target, rects);
        if (from && to) {
          fxBeam(from, to, 'enemy');
          fxRipple(to.x, to.y, 'enemy');
        }
      }
      fxFlash('enemy');
      fxShake();
      if (e.enemy) fxEnemyShake(e.enemy);
      await wait(150);
    } else if (e.type === 'basic') {
      const from = fxUnitPoint(e.unit);
      const to = fxEnemyPoint(e.target);
      fxBeam(from, to, 'basic');
      if (to) fxRipple(to.x, to.y, 'basic');
      fxEnemyShake(e.target);
      await wait(150);
    } else if (e.type === 'summon') {
      fxBanner('增援', e.name, 'enemy', 850);
      fxFlash('enemy');
      fxPulse('.battlefield-status');
      await wait(260);
    } else if (e.type === 'recall') {
      const fallback = document.querySelector('.reserve-panel')?.getBoundingClientRect() || null;
      let source = rects.get(e.unit) || fallback;
      if (source && !source.width && fallback) source = fallback;

      await fxFlyCard(e.unit, source, 'hand');
      updateHint((e.source === 'debug' ? '调试召回：' : '召回：') + (e.name || cardNameByUid(e.unit)) + ' 进入手牌区');
      fxPulse('#hand');
      await wait(110);
    } else if (e.type === 'toRest') {
      const source = rects.get(e.unit) || null;
      await fxFlyCard(e.unit, source, 'reserve');
      updateHint(e.name + ' 进入后备区');
      fxPulse('.hand-bar');
      await wait(110);
    } else if (e.type === 'retreat') {
      const source = rects.get(e.unit) || null;
      fxBanner('撤退', e.name, 'chain', 700);
      await fxFlyCard(e.unit, source, 'reserve');
      await wait(150);
    } else if (e.type === 'defeat') {
      const source = rects.get(e.unit) || null;
      fxBanner('倒下', cardNameByUid(e.unit), 'enemy', 700);
      await fxFlyCard(e.unit, source, 'reserve');
      await wait(150);
    } else if (e.type === 'bounce') {
      fxBanner('回到手牌', e.name, 'chain', 800);

      fxPulse('#hand');
      await wait(220);
    } else if (e.type === 'deployEffect') {
      fxBanner('部署回费 +' + (e.amount || 0), e.kind === 'talent1Gain' ? '乐理直觉' : '声部法则', 'cost', 780);
      fxCostDelta(e.amount || 0);
      await wait(220);
    } else if (e.type === 'cost') {
      fxCostDelta(e.amount || 0);
      if (e.debug) updateHint('调试：费用 ' + (e.amount > 0 ? '+' : '') + e.amount);
      await wait(140);
    } else if (e.type === 'costSet') {
      fxPulse('.battle-cost-panel');
      fxValuePop('#battle-cost');
      updateHint('部署费用变为 ' + e.amount);
      await wait(120);
    } else if (e.type === 'costMod') {
      const cardEl = document.querySelector('#hand [data-uid="' + e.unit + '"]');
      if (cardEl) {
        fxPulse('#hand [data-uid="' + e.unit + '"]');
        const name = cardNameByUid(e.unit);
        fxFloatText('手牌费用 ' + (e.amount > 0 ? '+' : '') + e.amount + ' · ' + name, cardEl.getBoundingClientRect(), 'cost');
      }
      updateHint('手牌部署费用 ' + (e.amount > 0 ? '+' : '') + e.amount + '。');
      await wait(130);
    } else if (e.type === 'points') {
      fxChainDelta('连携点 +' + e.amount);
      updateHint('连携点 +' + e.amount);
      await wait(140);
    } else if (e.type === 'mark') {
      fxChainDelta('「' + e.mark + '」+ ' + e.amount);
      updateHint('获得「' + e.mark + '」标记 +' + e.amount);
      await wait(150);
    } else if (e.type === 'sp') {
      const uid = e.target?.unit;
      if (uid) {
        fxUnitDelta(uid, '技力 +' + (e.amount || 1), 'sp');
        updateHint('技力 +' + (e.amount || 1));
      }
      await wait(100);
    } else if (e.type === 'handBuff') {
      (e.targets || []).forEach(uid => fxPulse('#hand [data-uid="' + uid + '"]'));
      const handBar = document.querySelector('.hand-bar');
      if (handBar) fxFloatText(e.label || '手牌强化', handBar.getBoundingClientRect(), 'skill');
      await wait(180);
    } else if (e.type === 'enemyDown') {
      const mesh = enemies[battle.enemies.findIndex(x => x.uid === e.enemy)];
      if (mesh) mesh.visible = false;
      const dead = battle.enemies.find(x => x.uid === e.enemy);
      fxBanner('击破', dead?.name || '', 'kill', 650);
      fxFlash('kill');
      fxShake();
      await wait(180);
    } else if (e.type === 'action') {
      updateHint((e.play ? '获得 ' + e.play + ' 次额外出牌机会' : '获得额外换牌机会'));
      await wait(110);
    } else if (e.type === 'play') {
      fxPulse('.hand-bar');
      await wait(70);
    } else if (e.type === 'buff' || e.type === 'debuff') {
      if (e.target?.unit) fxUnitDelta(e.target.unit, e.name || '状态变化', 'status');
      else fxPulse('.hand-bar');
      if (e.name) updateHint(e.name);
      await wait(80);
    } else if (e.type === 'carry') {
      fxBanner(e.name, '技能切换', 'special', 800);
      fxPulse('.hand-bar');
      await wait(240);
    } else if (e.type === 'debug') {
      updateDebugHeader();
      await wait(40);
    }
  }
  battle.enemies.forEach((e, i) => { if (enemies[i]) enemies[i].visible = e.hp > 0; });
}

async function boot3D() {
  try {
    THREE = await import('three');
    initScene();
    threeReady = true;
    updateHud();
    syncUnits();
    stageLoading.classList.add('is-done');
  } catch (error) {
    console.error(error);
    stageLoading.textContent = '三维引擎加载失败 · 请检查网络后刷新页面';
    stageLoading.classList.add('is-error');
  }
}

renderHand();
renderReserve();
measureHandSpace();
new ResizeObserver(measureHandSpace).observe(document.querySelector('.hand-head'));
window.addEventListener('resize', () => { measureHandSpace(); fitCardNames(); });
updateHud();
updateHint();
recallPickerList.addEventListener('click', event => {
  const button = event.target.closest('[data-recall-pick]');
  if (button) handleRecallPick(button.dataset.recallPick);
});
recallPickerSkip.addEventListener('click', skipRecallPick);
recallPicker.addEventListener('click', event => {
  if (event.target === recallPicker) skipRecallPick();
});
openPrep();
revealPage();
boot3D();

// Dragging uses the same slot validation as click deployment.
let pointerDrag = null;
let handReturning = false;
window.addEventListener('blur', () => {
  if (pointerDrag) finishDrag({pointerId:pointerDrag.id}, true);
});
async function returnDraggedCard(drag) {
  handReturning = true;
  let flying = null;
  try {
    if (!drag.ghost) return;
    const ghostRect = drag.ghost.getBoundingClientRect();
    const width = drag.ghost.offsetWidth;
    const height = drag.ghost.offsetHeight;
    const from = {left:ghostRect.left + (ghostRect.width - width) / 2, top:ghostRect.top + (ghostRect.height - height) / 2, width, height};
    flying = drag.ghost.cloneNode(true);
    flying.classList.remove('drag-card');
    flying.classList.add('fold-card');
    flying.removeAttribute('data-index');
    flying.style.transform = '';
    flying.setAttribute('aria-hidden', 'true');
    flying.inert = true;
    Object.assign(flying.style, {left:from.left+'px', top:from.top+'px', width:from.width+'px', height:from.height+'px'});
    document.body.append(flying);
    fitCardNames(flying);
    drag.ghost.remove();
    drag.ghost = null;
    endButton.disabled = true;
    syncHandFold();
    // 动画等待必须有超时：标签页失焦/后台时 rAF 可能不触发，不能让手牌区永久锁死。
    await Promise.race([new Promise(requestAnimationFrame), wait(100)]);
    const rect = drag.el.getBoundingClientRect();
    const shift = chainMode ? new DOMMatrix(getComputedStyle(hand).transform).m42 : 0;
    const to = {left:rect.left,top:rect.top-shift,width:rect.width,height:rect.height};
    const duration = isReducedMotion() ? 0 : 520;
    const dx = to.left - from.left;
    const dy = to.top - from.top;
    if (duration > 0) {
      const animation = flying.animate([
        {transform:'translate(0,0) rotate(0deg)',width:from.width+'px',height:from.height+'px',opacity:1,offset:0},
        {transform:'translate('+(dx*.5)+'px,'+(dy*.5-36)+'px) rotate(-3deg)',width:(from.width+to.width)/2+'px',height:(from.height+to.height)/2+'px',opacity:1,offset:.6},
        {transform:'translate('+dx+'px,'+dy+'px) rotate(0deg)',width:to.width+'px',height:to.height+'px',opacity:1,offset:1}
      ], {duration,easing:'cubic-bezier(.22,.75,.25,1)',fill:'forwards'});
      await Promise.race([animation.finished.catch(() => {}), wait(duration + 160)]);
    }
  } catch (error) {
    console.warn('手牌返回动画已跳过', error);
  } finally {
    drag.el?.classList.remove('drag-source');
    flying?.remove();
    handReturning = false;
    try { updateHud(); } catch {}
  }
}
hand.addEventListener('click', event => {
  if (event.target.closest('[data-chain-decline]')) skipChainMode();
});
hand.addEventListener('pointerdown', event => {
  const el = event.target.closest('[data-index]');
  if (!el || event.button !== 0 || busy || prepOpen || handReturning || pointerDrag || !['player','overflow'].includes(battle.phase)) return;
  const index = Number(el.dataset.index);
  if (chainMode) {
    const card = battle.hand[index];
    if (!card || !chainMode.hand.includes(card.uid)) return;
  }
  pointerDrag = {id:event.pointerId, pointerType:event.pointerType, index, x:event.clientX, y:event.clientY, startX:event.clientX, startY:event.clientY, startScroll:hand.scrollLeft, scrolling:false, el, ghost:null};
});
document.addEventListener('pointermove', event => {
  if (!pointerDrag || pointerDrag.id !== event.pointerId) return;
  const drag = pointerDrag;
  // 指针抬起事件丢失时（例如在窗口外松开鼠标），下一次移动自动结束拖拽。
  if (drag.ghost && event.buttons === 0) {
    finishDrag({pointerId:event.pointerId, clientX:event.clientX, clientY:event.clientY}, true);
    return;
  }
  if (!drag.ghost) {
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.hypot(dx, dy) < 10) return;
    // 手牌区内纯横向滑动用于翻牌；明显向上或离开手牌区都按“拖到战场”处理。
    if (event.pointerType !== 'mouse' && !drag.scrolling) {
      const handTop = document.querySelector('.hand-bar').getBoundingClientRect().top;
      const insideHand = event.clientY > handTop;
      const horizontal = Math.abs(dx) > 14 && Math.abs(dy) < Math.abs(dx) * 0.45;
      if (insideHand && horizontal) drag.scrolling = true;
    }
    if (drag.scrolling) {
      event.preventDefault();
      hand.scrollLeft = drag.startScroll - dx;
      return;
    }
    if (!threeReady) return;
  }
  event.preventDefault();
  if (!drag.ghost) {
    hand.querySelectorAll('.hand-slot').forEach(card=>card.getAnimations().forEach(animation=>animation.cancel()));
    drag.ghost = drag.el.cloneNode(true);
    drag.ghost.classList.add('drag-card');
    if (!chainMode && battle.hand[drag.index]?.skill?.kind === 'instant' && playableMode(battle.hand[drag.index])) drag.ghost.classList.add('instant-drag');
    drag.ghost.removeAttribute('data-index');
    drag.ghost.style.position = 'fixed';
    drag.ghost.style.left = '0';
    drag.ghost.style.top = '0';
    drag.ghost.style.width = drag.el.offsetWidth + 'px';
    drag.ghost.style.height = drag.el.offsetHeight + 'px';
    drag.ghost.style.transition = 'none';
    drag.ghost.style.transform='translate3d('+event.clientX+'px,'+event.clientY+'px,0) translate(-50%,-70%) rotate(4deg)';
    document.body.append(drag.ghost);
    drag.el.classList.add('drag-source');
    if (!chainMode) openPreview(battle.hand[drag.index]);
    handDragging = true;
    syncHandFold();
    // 触屏拖拽时手牌会折叠并隐藏源卡，指针捕获会随之失效；只在鼠标下使用捕获。
    if (drag.pointerType === 'mouse') {
      try {
        drag.el.setPointerCapture(event.pointerId);
        drag.el.addEventListener('lostpointercapture', () => {
          if (pointerDrag && pointerDrag.id === drag.id) {
            finishDrag({pointerId:drag.id, clientX:drag.x, clientY:drag.y}, true);
          }
        }, {once:true});
      } catch {}
    }
  }
  drag.x = event.clientX; drag.y = event.clientY;
  // 用 transform 跟随指针，走 GPU 合成，比逐帧改 left/top 顺滑。
  drag.ghost.style.transform='translate3d('+event.clientX+'px,'+event.clientY+'px,0) translate(-50%,-70%) rotate(4deg)';
}, {passive:false});
function battlefieldPointAt(x, y, clamp = false) {
  if (!threeReady || !raycaster || !camera) return null;
  const rect = canvas.getBoundingClientRect();
  if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;
  raycaster.setFromCamera({x:(x-rect.left)/rect.width*2-1,y:-(y-rect.top)/rect.height*2+1}, camera);
  const point = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(groundPlane, point)) return null;
  if (!clamp) {
    if (Math.hypot(point.x, point.z) > 7 || point.z > 4.8) return null;
    return point;
  }
  // 手机点按超出可部署区域时吸附到中央区域；周围建筑只负责场景布置。
  const radius = Math.hypot(point.x, point.z);
  const maxRadius = 6.6;
  if (radius > maxRadius) {
    const scale = maxRadius / radius;
    point.x *= scale;
    point.z *= scale;
  }
  if (point.z > 4.4) point.z = 4.4;
  return point;
}
function dropZoneAt(x, y) {
  const target = document.elementFromPoint(x, y);
  return {
    reserve: !!target?.closest('.reserve-panel'),
    cost: !!target?.closest('.battle-cost-panel'),
    blockedUi: !!target?.closest('#operator-inspector,.hand-bar,.battlefield-status,#battle-command,.battle-toast,#debug-panel,#chain-prompt')
  };
}
function highlightDropSlot(x, y) {
  if (chainMode) { clearDropHighlight(); return; }
  const card = battle.hand[pointerDrag?.index];
  const zone = dropZoneAt(x, y);
  const reservePanel = document.querySelector('.reserve-panel');
  const costPanel = document.querySelector('.battle-cost-panel');
  const canAct = !!card && (battle.phase === 'player' || battle.phase === 'overflow');
  const canSwap = canAct && battle.phase === 'player' && (battle.actions.swap || 0) > 0
    && swapCandidates(battle, card).length > 0;
  reservePanel.classList.toggle('is-drop-ready', zone.reserve && canAct);
  reservePanel.classList.toggle('is-drop-blocked', zone.reserve && !canAct);
  costPanel.classList.toggle('is-drop-ready', zone.cost && canSwap);
  costPanel.classList.toggle('is-drop-blocked', zone.cost && !canSwap);
  if (card.skill?.kind === 'instant') {
    // 瞬发牌松手即出，不需要地面目标环；用拖拽牌的绿色光环提示可出。
    if (dropPreviewRing) dropPreviewRing.visible = false;
    return;
  }
  if (!dropPreviewRing) return;
  const point = canAct && !zone.reserve && !zone.cost && !zone.blockedUi ? battlefieldPointAt(x, y, pointerDrag?.pointerType !== 'mouse') : null;
  if (!point) { dropPreviewRing.visible = false; return; }
  const canDeploy = battle.phase === 'player'
    && ((battle.actions.play || 0) > 0 || !consumesPlayAction(card) || specialDeployReady(battle, card))
    && battle.cost >= playCost(card)
    && (card.skill?.kind !== 'resident' || isStandbyCard(card) || battle.battle.some(unit => !unit));
  dropPreviewRing.visible = true;
  dropPreviewRing.position.set(point.x, .04, point.z);
  dropPreviewRing.material.color.setHex(canDeploy ? 0xdcff91 : 0xff786c);
  dropPreviewRing.material.opacity = .95;
}
function clearDropHighlight() {
  for (const panel of document.querySelectorAll('.reserve-panel,.battle-cost-panel')) panel.classList.remove('is-drop-ready','is-drop-blocked');
  if (dropPreviewRing) dropPreviewRing.visible = false;
}
// 拖回手牌区或屏幕底部视为取消：卡牌回到手牌，不消耗费用也不打出。
function inHandZone(x, y) {
  const frame = battleFrame.getBoundingClientRect();
  if (y >= frame.bottom - 72) return true;
  const bar = document.querySelector('.hand-bar').getBoundingClientRect();
  return x >= bar.left - 10 && x <= bar.right + 10 && y >= bar.top - 10 && y <= bar.bottom + 10;
}
function finishDrag(event, cancelled = false) {
  if (!pointerDrag || pointerDrag.id !== event.pointerId) return;
  const drag = pointerDrag;
  pointerDrag = null;
  if (!drag.ghost) {
    if (drag.scrolling) suppressClickUntil = performance.now() + 350;
    return;
  }
  const card = battle.hand[drag.index];
  const zone = cancelled ? {reserve:false, cost:false, blockedUi:false} : dropZoneAt(event.clientX, event.clientY);
  const overHand = !cancelled && inHandZone(event.clientX, event.clientY);
  const point = !cancelled && !zone.reserve && !zone.cost && !zone.blockedUi && !overHand
    ? battlefieldPointAt(event.clientX, event.clientY, event.pointerType !== 'mouse') : null;
  const fieldRect = canvas.getBoundingClientRect();
  const onField = !cancelled && event.clientX >= fieldRect.left && event.clientX <= fieldRect.right
    && event.clientY >= fieldRect.top && event.clientY <= fieldRect.bottom;
  clearDropHighlight();
  handDragging = false;
  openPreview(null);
  try { if (drag.el.isConnected && drag.el.hasPointerCapture(event.pointerId)) drag.el.releasePointerCapture(event.pointerId); } catch {}
  suppressClickUntil = performance.now() + 600;

  if (cancelled) { returnDraggedCard(drag); return; }

  if (chainMode) {
    if (!card || !chainMode.hand.includes(card.uid) || overHand) {
      returnDraggedCard(drag);
      return;
    }
    drag.ghost.remove();
    drag.el.classList.remove('drag-source');
    activateChain(card.uid);
    return;
  }

  if (battle.phase === 'overflow' && zone.reserve && card) {
    drag.ghost.remove();
    drag.el.classList.remove('drag-source');
    toggleOverflow(card.uid);
    return;
  }

  let action = null;
  let hint = '';
  if (!card) hint = '这张牌已不在手牌区';
  else if (zone.reserve) action = () => discardCards(battle, [card.uid]);
  else if (zone.cost) action = () => swapCard(battle, card.uid);
  else if (battle.phase === 'player' && card.skill?.kind === 'instant') {
    // 瞬发牌不需要拖到某个点位：拖出后松手即出牌，触发技能并进入后备区。
    if (playableMode(card)) action = () => deployHandCard(card, null);
    else hint = '当前无法出牌';
  } else if (point) action = () => deployHandCard(card, point);
  else if (overHand) hint = '';
  else if (onField && event.pointerType !== 'mouse' && battle.phase === 'player') action = () => deployHandCard(card, null);
  else hint = '无法部署';

  if (action) {
    drag.ghost.remove();
    drag.el.classList.remove('drag-source');
    settle(action);
    return;
  }
  if (hint) updateHint(hint);
  returnDraggedCard(drag);
}
document.addEventListener('pointerup',event=>finishDrag(event));
document.addEventListener('pointercancel',event=>finishDrag(event,true));
// 捕获阶段兜底：即使指针捕获失效，也能在窗口任意位置结束拖拽。
window.addEventListener('pointerup',event=>finishDrag(event),true);
window.addEventListener('pointercancel',event=>finishDrag(event,true),true);

// Explicit paging keeps every hand card reachable while touch dragging stays precise.
document.querySelectorAll('[data-hand-scroll]').forEach(button => {
  button.addEventListener('click', () => {
    if (busy || handDragging || handReturning) return;
    hand.scrollBy({left:Number(button.dataset.handScroll)*Math.max(80, hand.clientWidth*.75),behavior:'smooth'});
  });
});
