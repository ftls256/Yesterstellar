import { GameTopbar } from './topbar.js';
import { initialState } from './gacha.js';
import { operatorPortrait, roster } from './gacha.js';
import { romanBreakthrough } from './levels.js';
import { revealPage } from './loading.js';
import {buildDeck} from './battle-data.js';
import {createBattle, playCard, swapCard, discardCards, endTurn, finishOverflow, HAND_LIMIT} from './battle-engine.js';

const STORAGE_KEY = 'gachamu-v1';

const resourceState = initialState();
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
  for (const key of ['tickets', 'jade', 'stardust']) {
    if (Number.isFinite(saved?.[key])) resourceState[key] = Math.max(0, saved[key]);
  }
} catch {}
const topbar = new GameTopbar({getState: () => resourceState});
new ResizeObserver(() => {
  document.body.style.setProperty('--battle-topbar-height', topbar.element.offsetHeight + 'px');
}).observe(topbar.element);

const stage = document.querySelector('#battle-stage');
const battleFrame = document.querySelector('.battle-frame');
const canvas = document.querySelector('#battle-canvas');
const stageLoading = document.querySelector('#stage-loading');
const hand = document.querySelector('#hand');
const handNote = document.querySelector('#hand-note');
const reserveList = document.querySelector('#reserve-list');
const reserveCount = document.querySelector('#reserve-count');
const deployCount = document.querySelector('#deploy-count');
const enemyCount = document.querySelector('#enemy-count');
const resetButton = document.querySelector('#reset-battle');
const releaseButton = document.querySelector('#release-card');
const swapButton = document.querySelector('#swap-card');
const previewDialog = document.querySelector('#operator-inspector');
const previewArt = document.querySelector('#preview-art');
const previewName = document.querySelector('#preview-name');
const previewStars = document.querySelector('#preview-stars');
const previewRole = document.querySelector('#preview-role');
const previewStats = document.querySelector('#preview-stats');
const previewSkillText = document.querySelector('#preview-skill-text');
const previewTalents = document.querySelector('#preview-talents');
const previewHealthFill = document.querySelector('#preview-health-fill');
const previewHealthText = document.querySelector('#preview-health-text');
const previewTabs = [...document.querySelectorAll('[data-preview-tab]')];
const previewPanels = [...document.querySelectorAll('[data-preview-panel]')];
let previewHideTimer = 0;
let previewTabName = 'data';
const prepScreen = document.querySelector('#battle-prep');
const prepGrid = document.querySelector('#prep-grid');
const prepCount = document.querySelector('#prep-count');
const prepRest = document.querySelector('#prep-rest');
const prepNote = document.querySelector('#prep-note');
const prepStart = document.querySelector('#prep-start');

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

const deck = buildDeck(readCollection(), readProgress());
function readProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    return {levels: saved?.levels || {}, breakthroughs: saved?.breakthroughs || {}};
  } catch {
    return {};
  }
}
let battle = createBattle(deck);
let selectedIndex = -1;
let overflowSelection = new Set();
let busy = false;
let battleGeneration = 0;
let suppressClickUntil = 0;
let handFolded = false;
let handDragging = false;
let reserveBeforeDrag = null;
let prepOpen = false;
let openingSelection = new Set([0, 1, 2, 3, 4, 5, 6]);
let cameraShift = 0;
let cameraLift = 0;
let renderedWidth = 0;
let renderedHeight = 0;
function syncDragReserve() {
  const panel = document.querySelector('.reserve-panel');
  document.querySelector('#reserve-toggle').setAttribute('aria-expanded', String(!panel.classList.contains('is-collapsed')));
}
let inspectedCard = null;
let foldAnimation = 0;
let foldCopies = [];
function measureHandSpace() {
  if (document.body.classList.contains('hand-folded')) return;
  const bar = document.querySelector('.hand-bar').getBoundingClientRect();
  const frame = battleFrame.getBoundingClientRect();
  document.body.style.setProperty('--hand-clearance', Math.ceil(frame.bottom - bar.top + 8) + 'px');
  const controls = document.querySelector('.hand-head').getBoundingClientRect();
  document.body.style.setProperty('--battle-action-clearance', Math.ceil(frame.bottom - controls.top + 8) + 'px');
}
function alignBattleOverlays() {
  // 档案面板的位置完全交给 CSS，避免窗口尺寸变化后残留内联尺寸。
  if (!previewDialog.hidden) {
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
  const cards = [...hand.querySelectorAll('.hand-slot:not(.drag-source)')];
  const measure = el => { const r = el.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight; return {left:r.left+(r.width-w)/2, top:r.top+(r.height-h)/2, width:w, height:h}; };
  const before = cards.map(measure);
  const nameSizes = cards.map(el => getComputedStyle(el.querySelector('.hand-name')).fontSize);
  foldCopies.forEach(copy => copy.remove());
  foldCopies = [];
  document.body.classList.toggle('hand-folded', folded);
  fitCardNames();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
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
  const folded = busy || handDragging || handFolded;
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
  if(busy || handDragging) return;
  handFolded = !handFolded; syncHandFold();
});
document.querySelector('#reserve-toggle').addEventListener('click', event => {
  if (handDragging) return;
  const collapsed = document.querySelector('.reserve-panel').classList.toggle('is-collapsed');
  event.currentTarget.setAttribute('aria-expanded', String(!collapsed));
});
const escape = value => String(value ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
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
function renderHand() {
  hand.innerHTML = battle.hand.map((item,index) => '<button type="button" class="hand-slot'+(index===selectedIndex || overflowSelection.has(item.uid)?' is-selected':'')+'" data-index="'+index+'" style="--i:'+index+'" aria-label="选择'+escape(item.name)+'" aria-pressed="'+(index===selectedIndex || overflowSelection.has(item.uid))+'"><span class="hand-card"><span class="hand-art"><img src="'+escape(item.portrait)+'" alt="" draggable="false"></span><span class="deployment-cost" aria-label="部署费用 '+item.cost+'">'+item.cost+'</span><span class="hand-class">'+escape(item.cls)+'</span><span class="hand-meta"><span class="hand-stars">'+'★'.repeat(item.stars)+'</span><span class="hand-name">'+escape(item.name)+'</span></span><span class="hand-breakthrough">'+romanBreakthrough(item.breakthrough)+'</span><span class="hand-level"><i>Lv.</i><b>'+Number(item.level||1)+'</b></span></span></button>').join('') || '<p class="hand-empty">暂无手牌 · 使用特种召回休整区角色</p>';
  hand.querySelectorAll('[data-index]').forEach(el=>el.addEventListener('click',()=>selectCard(Number(el.dataset.index))));
  fitCardNames();
  handNote.textContent = battle.hand.length+' / '+HAND_LIMIT+' · 出牌 '+Number(battle.actions.play)+' · 换牌 '+Number(battle.actions.swap);
}
function toggleOverflow(uid) {
  if (!uid) return;
  if (overflowSelection.has(uid)) overflowSelection.delete(uid); else overflowSelection.add(uid);
  const needed = battle.hand.length - HAND_LIMIT;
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
  renderHand();updateHud();updateHint();
}
function updateHud() {
  syncHandFold();
  deployCount.textContent=String(battle.battle.filter(Boolean).length)+' / 4';
  enemyCount.textContent=battle.enemies.filter(e=>e.hp>0).length + ' / ' + battle.enemies.length;
  document.querySelector('#battle-cost').textContent=battle.cost;
  document.querySelector('#protection-hp').textContent=battle.protection.hp+' / '+battle.protection.maxHp;
  reserveCount.textContent=String(battle.rest.length);
  const over=['won','lost'].includes(battle.phase);
  endButton.disabled=!threeReady||busy||over||battle.phase!=='player';
  resetButton.disabled=busy;
  const selected=battle.hand[selectedIndex];
  releaseButton.disabled=busy||over||!selected||!battle.actions.play||!threeReady;
  swapButton.disabled=busy||over||!selected||!battle.actions.swap;
  releaseButton.textContent=selected?.type==='瞬发'?'释放':'部署';
}
function renderReserve() {
  reserveList.innerHTML=battle.rest.map(item=>'<button type="button" class="reserve-card" data-rest="'+item.uid+'"><span class="reserve-thumb"><img src="'+escape(item.portrait)+'" alt="" draggable="false"></span><span class="reserve-meta"><b>'+escape(item.name)+'</b></span></button>').join('') || '<p class="reserve-empty">暂无休整角色</p>';
  reserveList.querySelectorAll('[data-rest]').forEach(el=>el.addEventListener('click',()=>openPreview(battle.rest.find(c=>c.uid===el.dataset.rest))));
}
// ---------------------------------------------------------------------------
// 战前整备：从 14 名随行干员中选出 7 名进入首发手牌。
// ---------------------------------------------------------------------------
function recommendedOpening() {
  const picks = [];
  for (const cls of ['重装', '突击', '先锋', '辅助', '特种']) {
    const index = deck.findIndex((item, i) => item.cls === cls && !picks.includes(i));
    if (index >= 0) picks.push(index);
  }
  for (let i = 0; i < deck.length && picks.length < HAND_LIMIT; i += 1) {
    if (!picks.includes(i)) picks.push(i);
  }
  return picks.slice(0, HAND_LIMIT);
}
function renderPrep() {
  prepCount.textContent = String(openingSelection.size);
  prepRest.textContent = String(deck.length - openingSelection.size);
  prepStart.disabled = openingSelection.size !== HAND_LIMIT;
  prepStart.textContent = openingSelection.size === HAND_LIMIT
    ? '进入战场'
    : '还需选择 ' + (HAND_LIMIT - openingSelection.size) + ' 名';
  prepGrid.innerHTML = deck.map((item, index) => {
    const on = openingSelection.has(index);
    return '<button type="button" class="prep-card' + (on ? ' is-on' : '') + '" data-prep="' + index + '" aria-pressed="' + on + '">'
      + '<span class="prep-art"><img src="' + escape(item.portrait) + '" alt="" draggable="false"></span>'
      + '<span class="prep-info"><b>' + escape(item.name) + '</b><small>' + item.cls + ' · ' + item.type + ' · ' + item.cost + ' 费</small><span class="prep-stars">' + '★'.repeat(item.stars) + '</span></span>'
      + '<span class="prep-check" aria-hidden="true">' + (on ? '✓' : '') + '</span></button>';
  }).join('');
}
function openPrep() {
  if (busy) return;
  handDragging = false;
  // 牌组顺序固定为「首发 7 人 + 休整 7 人」，直接沿用当前编组。
  openingSelection = new Set(deck.slice(0, HAND_LIMIT).map((item, index) => index));
  prepOpen = true;
  prepScreen.hidden = false;
  document.body.classList.add('prep-open');
  prepNote.textContent = '职业搭配建议：重装承伤、突击输出、先锋回费、辅助治疗、特种调度。整备会重新开始本场战斗。';
  renderPrep();
}
function closePrep() {
  prepOpen = false;
  prepScreen.hidden = true;
  document.body.classList.remove('prep-open');
}
function startFromPrep() {
  if (openingSelection.size !== HAND_LIMIT) return;
  const front = [...openingSelection].sort((a, b) => a - b).map(index => deck[index]);
  const back = deck.filter((item, index) => !openingSelection.has(index));
  deck.splice(0, deck.length, ...front, ...back);
  clearDeployedUnits();
  battle = createBattle(deck);
  selectedIndex = -1;
  overflowSelection.clear();
  openPreview(null);
  handFolded = false;
  handDragging = false;
  closePrep();
  renderBattle();
}
prepGrid.addEventListener('click', event => {
  const button = event.target.closest('[data-prep]');
  if (!button) return;
  const index = Number(button.dataset.prep);
  if (openingSelection.has(index)) {
    openingSelection.delete(index);
  } else if (openingSelection.size >= HAND_LIMIT) {
    prepNote.textContent = '首发已满 7 名，先取消一名再选择其他干员。';
    return;
  } else {
    openingSelection.add(index);
  }
  renderPrep();
});
document.querySelector('#prep-auto').addEventListener('click', () => {
  openingSelection = new Set(recommendedOpening());
  renderPrep();
});
document.querySelector('#prep-clear').addEventListener('click', () => {
  openingSelection.clear();
  renderPrep();
});
prepStart.addEventListener('click', startFromPrep);
document.querySelector('#prep-close').addEventListener('click', closePrep);
function setPreviewTab(tab) {
  previewTabName = tab;
  previewTabs.forEach(button => {
    const active = button.dataset.previewTab === tab;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', String(active));
  });
  previewPanels.forEach(panel => panel.classList.toggle('is-active', panel.dataset.previewPanel === tab));
}
function renderPreviewData(item) {
  const rows = [
    ['费用', item.cost],
    ['攻击', item.atk],
    ['防御', item.def],
    ['技力需求', item.spMax ? item.spMax : '—'],
    ['再部署冷却', `${item.cooldown} 回合`],
  ];
  previewStats.innerHTML = '<tbody>' + rows.map(([label, value]) => `<tr><th>${label}</th><td>${value}</td></tr>`).join('') + '</tbody>';
}
function renderPreviewSkills(item) {
  const skills = item.skills?.length ? item.skills : [item.skill];
  const current = skills[0] || item.skill;
  if (current) item.skill = current;
  previewSkillText.textContent = current ? `${current.name}：${current.text}` : '';
}
function renderPreviewTalents(item) {
  previewTalents.innerHTML = (item.talents || []).map(talent => `<article class="preview-talent"><h4>${escape(talent.name)}</h4><p>${escape(talent.desc)}</p></article>`).join('');
}
function updatePreviewHealth(item) {
  const max = Number(item.maxHp) || 0;
  const raw = Number(item.hp);
  const hp = Number.isFinite(raw) ? Math.max(0, Math.min(max, raw)) : max;
  previewHealthFill.style.height = `${max ? Math.round(hp / max * 100) : 0}%`;
  previewHealthText.textContent = `${hp} / ${max}`;
}
function renderPreview(item) {
  previewName.textContent = item.name;
  previewStars.textContent = '★'.repeat(item.stars);
  previewRole.textContent = item.cls + ' · ' + item.type;
  renderPreviewData(item);
  renderPreviewSkills(item);
  renderPreviewTalents(item);
  updatePreviewHealth(item);
  setPreviewTab(previewTabName);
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
  const operator = roster.find(entry => entry.name === item.name) || item;
  previewArt.src = operatorPortrait(operator);
  previewArt.alt = item.name + '立绘';
  previewTabName = 'data';
  previewDialog.hidden = false;
  renderPreview(item);
  requestAnimationFrame(() => {
    if (inspectedCard === item) previewDialog.classList.add('is-open');
  });
}
previewDialog.addEventListener('click', event => {
  if (event.target.closest('[data-preview-close]')) { closePreview(); return; }
  const tab = event.target.closest('[data-preview-tab]');
  if (tab) setPreviewTab(tab.dataset.previewTab);
});
function closePreview() {
  openPreview(null);selectedIndex=-1;renderHand();updateHud();updateHint();
}
document.addEventListener('keydown', event => { if(event.key === 'Escape' && !handDragging && !handReturning)closePreview(); });
function addScrollInertia(node) {
  if (!node) return;
  let velocity = 0, raf = 0, last = 0;
  const step = now => {
    const dt = Math.min(32, now - last);
    last = now;
    node.scrollTop += velocity * dt / 16;
    velocity *= .92;
    if (Math.abs(velocity) > .5) raf = requestAnimationFrame(step);
    else raf = 0;
  };
  node.addEventListener('wheel', event => {
    if (node.scrollHeight <= node.clientHeight) return;
    event.preventDefault();
    velocity += event.deltaY;
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); }
  }, {passive:false});
}
addScrollInertia(document.querySelector('[data-preview-panel="skills"]'));
addScrollInertia(document.querySelector('[data-preview-panel="talents"]'));
function renderBattle() {
  renderHand(); renderReserve(); updateHud(); updateHint(); renderMarkers();
  if (inspectedCard) updatePreviewHealth(inspectedCard);
}
async function settle(operation) {
  if(busy || !threeReady)return;
  busy=true;updateHud();updateHint();
  try {
    const result=operation();
    if(!result.ok){updateHint(result.error);return;}
    selectedIndex=-1;overflowSelection.clear();
    openPreview(null);
    renderHand();renderReserve();
    await syncUnits();
    await animateEvents(battle.events.splice(0));
    renderBattle();
    if(battle.phase==='overflow')updateHint('手牌超限，点击或拖到后备区选择弃置');
    if(['won','lost'].includes(battle.phase)) {
      document.querySelector('#result-title').textContent=battle.phase==='won'?'战斗胜利':'战斗失败';
      document.querySelector('#result-description').textContent=battle.phase==='won'?'敌方已全灭 · 第 '+battle.turn+' 回合':'保护目标已被击败';
      document.querySelector('#result-dialog').showModal();
    }
  } catch(error) {
    console.error(error);
    renderBattle();
    updateHint('战场显示更新失败，请重置战场后重试');
  } finally {busy=false;updateHud();}
}
endButton.addEventListener('click',()=>settle(()=>endTurn(battle)));
releaseButton.addEventListener('click',()=>{
  const card=battle.hand[selectedIndex];
  if(!card)return;
  const result=deployHandCard(card,null);
  if(!result.ok){updateHint(result.error);return;}
  settle(()=>result);
});
swapButton.addEventListener('click',()=>{
  const card=battle.hand[selectedIndex];
  if(!card)return;
  settle(()=>swapCard(battle,card.uid));
});

document.querySelector('#result-retry').addEventListener('click',()=>{document.querySelector('#result-dialog').close();resetBattle();});

// ---------------------------------------------------------------------------
// 三维战场
// ---------------------------------------------------------------------------
let THREE = null;
let renderer = null;
let scene = null;
let camera = null;
let raycaster = null;
const pointer = { x: 0, y: 0 };
let groundPlane = null;
let threeReady = false;
let enemies = [];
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
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`立绘加载失败：${src}`));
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
    const img = await loadImage(operatorPortrait(item));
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
  group.userData = { phase, body, eye, halo };
  scene.add(group);
  return group;
}

function initScene() {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0a1716, 0.022);

  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
  camera.position.set(0, 7.4, 11.8);
  camera.lookAt(0, 0.9, -1.5);

  raycaster = new THREE.Raycaster();
  groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  scene.add(new THREE.HemisphereLight(0xa6d6c2, 0x07110f, 1.25));

  const key = new THREE.DirectionalLight(0xf1ffd0, 2.1);
  key.position.set(6, 12, 7);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -14;
  key.shadow.camera.right = 14;
  key.shadow.camera.top = 14;
  key.shadow.camera.bottom = -14;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 42;
  key.shadow.bias = -0.0006;
  scene.add(key);

  const rim = new THREE.PointLight(0x59ffcf, 55, 28);
  rim.position.set(-2, 4.2, -5);
  scene.add(rim);

  const warm = new THREE.PointLight(0xff9460, 34, 22);
  warm.position.set(5.4, 2.4, -6);
  scene.add(warm);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(30, 64),
    new THREE.MeshStandardMaterial({ color: 0x0e211f, roughness: 0.95, metalness: 0.12 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(46, 46, 0x4e7a63, 0x24413a);
  grid.position.y = 0.012;
  for (const material of (Array.isArray(grid.material) ? grid.material : [grid.material])) {
    material.transparent = true;
    material.opacity = 0.3;
  }
  scene.add(grid);

  const arena = new THREE.Mesh(
    new THREE.RingGeometry(7.4, 7.54, 96),
    new THREE.MeshBasicMaterial({
      color: 0xdbf49c,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  arena.rotation.x = -Math.PI / 2;
  arena.position.y = 0.02;
  scene.add(arena);

  const starPositions = new Float32Array(240 * 3);
  for (let i = 0; i < 240; i += 1) {
    starPositions[i * 3] = (Math.random() - 0.5) * 44;
    starPositions[i * 3 + 1] = 1.5 + Math.random() * 13;
    starPositions[i * 3 + 2] = (Math.random() - 0.5) * 44;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  scene.add(new THREE.Points(starGeometry, new THREE.PointsMaterial({
    color: 0xbfe3c8,
    size: 0.09,
    transparent: true,
    opacity: 0.55,
    depthWrite: false
  })));

  enemies = [
    makeEnemy(-3.6, -3.4, 1.15, 0),
    makeEnemy(3.4, -4.4, 0.9, 1.7),
    makeEnemy(0.4, -6.5, 1.32, 3.2)
  ];
  enemyCount.textContent = battle.enemies.filter(e=>e.hp>0).length + ' / ' + battle.enemies.length;

  createBattleObjects();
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
  clearDeployedUnits();
  battle=createBattle(deck);selectedIndex=-1;overflowSelection.clear();
  openPreview(null);
  handFolded=false;handDragging=false;
  renderBattle();
}
function animate(now) {
  requestAnimationFrame(animate);
  if (!renderer || !scene || !camera) return;
  const delta = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  const elapsed = now / 1000;
  resizeRenderer();

  // 相机随鼠标轻微视差。
  camera.position.x += (pointer.x * 0.9 - camera.position.x) * Math.min(1, delta * 2.2);
  camera.position.y += (7.4 + pointer.y * 0.35 - camera.position.y) * Math.min(1, delta * 2.2);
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
    const targetYaw = card.baseYaw + pointer.x * 0.62;
    const targetPitch = pointer.y * 0.2;
    card.group.rotation.y += (targetYaw - card.group.rotation.y) * Math.min(1, delta * 6.5);
    card.group.rotation.x += (targetPitch - card.group.rotation.x) * Math.min(1, delta * 6.5);
    card.group.position.y = 1.06 + Math.sin(elapsed * 1.15 + card.phase) * 0.035;
  }

  projectMarkers();
  alignBattleOverlays();
  if (handDragging && pointerDrag) highlightDropSlot(pointerDrag.x, pointerDrag.y);
  renderer.render(scene, camera);
}

function deployHandCard(card, point) {
  if (card.type === '瞬发') return playCard(battle, card.uid);
  const slot = battle.battle.findIndex(unit => !unit);
  if (slot < 0) return {ok:false, error:'场上最多同时部署 4 名角色'};
  if (point) unitPositions[slot] = {x:point.x, z:point.z};
  const result = playCard(battle, card.uid, slot);
  if (!result.ok) unitPositions[slot] = null;
  return result;
}
function deployAt(point) {
  if(busy||battle.phase!=='player')return;
  const card=battle.hand[selectedIndex];
  if(!card){updateHint('先从下方选择一张手牌');return;}
  const result=deployHandCard(card, point);
  if(!result.ok){updateHint(result.error);return;}
  settle(()=>result);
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
canvas.addEventListener('pointerdown', event => {
  if (!threeReady || prepOpen) return;
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const point = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(groundPlane, point)) return;
  if (Math.hypot(point.x, point.z) > 7 || point.z > 4.8) {
    updateHint('只能部署在光阵范围内');
    return;
  }
  deployAt(point);
});

resetButton.addEventListener('click', resetBattle);

const labels=document.querySelector('#unit-labels');
let protectionMesh;
function createBattleObjects(){
  dropPreviewRing=new THREE.Mesh(new THREE.RingGeometry(.68,.82,48),new THREE.MeshBasicMaterial({color:0xdbf49c,transparent:true,opacity:.9,side:THREE.DoubleSide}));
  dropPreviewRing.rotation.x=-Math.PI/2;dropPreviewRing.position.y=.04;dropPreviewRing.visible=false;scene.add(dropPreviewRing);
  protectionMesh=new THREE.Mesh(new THREE.OctahedronGeometry(.7),new THREE.MeshStandardMaterial({color:0xdbf49c,emissive:0x43684d,metalness:.7,roughness:.2}));
  protectionMesh.position.set(-5.2,1,1);scene.add(protectionMesh);
}
function renderMarkers(){
  if(!labels)return;
  labels.innerHTML=battle.battle.map((unit,i)=>{
    if(!unit)return '';
    return '<button class="unit-label deployed-label" data-marker="unit-'+i+'" data-unit="'+i+'">'+escape(unit.name)+'<br>生命 '+unit.hp+'/'+unit.maxHp+' · 技力 '+unit.sp+'/'+unit.spMax+'</button>';
  }).join('')
    +battle.enemies.map((e,i)=>'<span class="unit-label enemy-label" data-marker="enemy-'+i+'" '+(e.hp<=0?'hidden':'')+'>'+escape(e.name)+'<br>'+e.hp+'/'+e.maxHp+'</span>').join('')
    +'<span class="unit-label protection-label" data-marker="protection">保护目标<br>'+battle.protection.hp+'/'+battle.protection.maxHp+'</span>';
  labels.querySelectorAll('[data-unit]').forEach(el=>el.addEventListener('click',()=>{
    if(busy)return;
    const unit=battle.battle[Number(el.dataset.unit)];
    if(unit)openPreview(unit);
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
async function animateEvents(events){
  for(const e of events){
    if(e.type==='hit'||e.type==='heal'){
      const point=eventPosition(e.target);
      if(point&&camera){
        const v=new THREE.Vector3(point.x,2,point.z).project(camera);
        const n=document.createElement('span');n.className='combat-number '+(e.type==='heal'?'heal':'');
        n.textContent=(e.type==='heal'?'+':'−')+e.amount;n.style.left=(v.x*.5+.5)*stage.clientWidth+'px';n.style.top=(-v.y*.5+.5)*stage.clientHeight+'px';
        stage.append(n);setTimeout(()=>n.remove(),850);
      }
      await wait(170);
    }else if(e.type==='phase'){updateHint('敌方行动');await wait(350);}
    else if(e.type==='auto'||e.type==='skill'){updateHint(e.name);await wait(240);}
    else if(e.type==='enemyDown'){const mesh=enemies[battle.enemies.findIndex(x=>x.uid===e.enemy)];if(mesh)mesh.visible=false;}
  }
  battle.enemies.forEach((e,i)=>{if(enemies[i])enemies[i].visible=e.hp>0;});
}

async function boot3D() {
  try {
    THREE = await import('three');
    initScene();
    threeReady = true;
    updateHud();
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
  const ghostRect = drag.ghost.getBoundingClientRect();
  const width = drag.ghost.offsetWidth;
  const height = drag.ghost.offsetHeight;
  const from = {left:ghostRect.left + (ghostRect.width - width) / 2, top:ghostRect.top + (ghostRect.height - height) / 2, width, height};
  const flying = drag.ghost.cloneNode(true);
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
  document.querySelector('.hand-bar').inert = true;
  endButton.disabled = true;
  syncHandFold();
  try {
    // The original remains hidden while the other cards unfold into their final slots.
    await new Promise(requestAnimationFrame);
    const to = drag.el.getBoundingClientRect();
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 520;
    const dx = to.left - from.left;
    const dy = to.top - from.top;
    await flying.animate([
      {transform:'translate(0,0) rotate(0deg)',width:from.width+'px',height:from.height+'px',opacity:1,offset:0},
      {transform:'translate('+(dx*.5)+'px,'+(dy*.5-36)+'px) rotate(-3deg)',width:(from.width+to.width)/2+'px',height:(from.height+to.height)/2+'px',opacity:1,offset:.6},
      {transform:'translate('+dx+'px,'+dy+'px) rotate(0deg)',width:to.width+'px',height:to.height+'px',opacity:1,offset:1}
    ], {duration,easing:'cubic-bezier(.22,.75,.25,1)',fill:'forwards'}).finished;
  } finally {
    // One paint swaps the flying card for its original, avoiding a duplicate or flash.
    drag.el.classList.remove('drag-source');
    flying.remove();
    handReturning = false;
    document.querySelector('.hand-bar').inert = false;
    updateHud();
  }
}
hand.addEventListener('pointerdown', event => {
  const el = event.target.closest('[data-index]');
  if (!el || event.button !== 0 || busy || prepOpen || handReturning || !['player','overflow'].includes(battle.phase)) return;
  pointerDrag = {id:event.pointerId, index:Number(el.dataset.index), x:event.clientX, y:event.clientY, startX:event.clientX, startY:event.clientY, startScroll:hand.scrollLeft, scrolling:false, el, ghost:null};
});
document.addEventListener('pointermove', event => {
  if (!pointerDrag || pointerDrag.id !== event.pointerId) return;
  const drag = pointerDrag;
  if (!drag.ghost) {
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    // 横向滑动优先翻看手牌，避免一碰卡牌就被当成拖拽部署。
    if (!drag.scrolling && event.pointerType !== 'mouse' && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      drag.scrolling = true;
    }
    if (drag.scrolling) {
      event.preventDefault();
      hand.scrollLeft = drag.startScroll - dx;
      return;
    }
    if (Math.hypot(dx, dy) < 10) return;
    if (!threeReady) return;
  }
  event.preventDefault();
  if (!drag.ghost) {
    drag.ghost = drag.el.cloneNode(true);
    drag.ghost.classList.add('drag-card');
    drag.ghost.removeAttribute('data-index');
    drag.ghost.style.position = 'fixed';
    drag.ghost.style.left = '0';
    drag.ghost.style.top = '0';
    drag.ghost.style.width = drag.el.offsetWidth + 'px';
    drag.ghost.style.height = drag.el.offsetHeight + 'px';
    document.body.append(drag.ghost);
    drag.el.classList.add('drag-source');
    openPreview(battle.hand[drag.index]);
    handDragging = true;
    syncHandFold();
    drag.el.setPointerCapture(event.pointerId);
  }
  drag.x = event.clientX; drag.y = event.clientY;
  // 用 transform 跟随指针，走 GPU 合成，比逐帧改 left/top 顺滑。
  drag.ghost.style.transform='translate3d('+event.clientX+'px,'+event.clientY+'px,0) translate(-50%,-70%) rotate(4deg)';
}, {passive:false});
function battlefieldPointAt(x, y) {
  if (!threeReady || !raycaster || !camera) return null;
  const rect = canvas.getBoundingClientRect();
  if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;
  raycaster.setFromCamera({x:(x-rect.left)/rect.width*2-1,y:-(y-rect.top)/rect.height*2+1}, camera);
  const point = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(groundPlane, point)) return null;
  if (Math.hypot(point.x, point.z) > 7 || point.z > 4.8) return null;
  return point;
}
function dropZoneAt(x, y) {
  const target = document.elementFromPoint(x, y);
  return {
    reserve: !!target?.closest('.reserve-panel'),
    cost: !!target?.closest('.battle-cost-panel'),
    blockedUi: !!target?.closest('#operator-inspector,.hand-bar,.battlefield-status,#battle-command,.battle-toast')
  };
}
function highlightDropSlot(x, y) {
  const card = battle.hand[pointerDrag?.index];
  const zone = dropZoneAt(x, y);
  const reservePanel = document.querySelector('.reserve-panel');
  const costPanel = document.querySelector('.battle-cost-panel');
  const canAct = !!card && (battle.phase === 'player' || battle.phase === 'overflow');
  const canSwap = canAct && battle.phase === 'player' && !!battle.actions.swap
    && battle.rest.some(item => item.cls === card.cls && (item.cd || 0) === 0);
  reservePanel.classList.toggle('is-drop-ready', zone.reserve && canAct);
  reservePanel.classList.toggle('is-drop-blocked', zone.reserve && !canAct);
  costPanel.classList.toggle('is-drop-ready', zone.cost && canSwap);
  costPanel.classList.toggle('is-drop-blocked', zone.cost && !canSwap);
  if (!dropPreviewRing) return;
  const point = canAct && !zone.reserve && !zone.cost && !zone.blockedUi ? battlefieldPointAt(x, y) : null;
  if (!point) { dropPreviewRing.visible = false; return; }
  const canDeploy = battle.phase === 'player' && battle.actions.play && battle.cost >= card.cost
    && (card.type === '瞬发' || battle.battle.some(unit => !unit));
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
  const zone = dropZoneAt(event.clientX, event.clientY);
  const overHand = !cancelled && inHandZone(event.clientX, event.clientY);
  const point = !cancelled && !zone.reserve && !zone.cost && !zone.blockedUi && !overHand
    ? battlefieldPointAt(event.clientX, event.clientY) : null;
  clearDropHighlight();
  handDragging = false;
  openPreview(null);
  if (drag.el.hasPointerCapture(event.pointerId)) drag.el.releasePointerCapture(event.pointerId);
  suppressClickUntil = performance.now() + 600;

  if (cancelled) { returnDraggedCard(drag); return; }

  if (battle.phase === 'overflow' && zone.reserve && card) {
    drag.ghost.remove();
    drag.el.classList.remove('drag-source');
    toggleOverflow(card.uid);
    return;
  }

  let result = null;
  let hint = '';
  if (!card) hint = '这张牌已不在手牌区';
  else if (zone.reserve) result = discardCards(battle, [card.uid]);
  else if (zone.cost) result = swapCard(battle, card.uid);
  else if (point) result = deployHandCard(card, point);
  else if (overHand) hint = '';
  else hint = '拖到战场部署 · 后备区弃牌 · 费用框换牌';

  if (result?.ok) {
    drag.ghost.remove();
    drag.el.classList.remove('drag-source');
    settle(() => result);
    return;
  }
  if (result) updateHint(result.error);
  else if (hint) updateHint(hint);
  returnDraggedCard(drag);
}
document.addEventListener('pointerup',event=>finishDrag(event));
document.addEventListener('pointercancel',event=>finishDrag(event,true));

// Explicit paging keeps every hand card reachable while touch dragging stays precise.
document.querySelectorAll('[data-hand-scroll]').forEach(button => {
  button.addEventListener('click', () => {
    if (busy || handDragging || handReturning) return;
    hand.scrollBy({left:Number(button.dataset.handScroll)*Math.max(80, hand.clientWidth*.75),behavior:'smooth'});
  });
});
