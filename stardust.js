import {writeGameSave} from './save-integrity.js';
import {GameTopbar} from './topbar.js';
import {initialState} from './gacha.js';
import {restoreState, settleProduction} from './economy.js';
import {syncClock, trustedNow} from './clock.js';
import {revealPage} from './loading.js';

const SAVE_KEY = 'gachamu-v1';
const SPAWN_MS = 133;
const VARIANTS = [
  {glyph:'✦', className:'variant-1'},
  {glyph:'✧', className:'variant-2'},
  {glyph:'✶', className:'variant-3'},
  {glyph:'✸', className:'variant-4'},
  {glyph:'❈', className:'variant-5'},
];

await syncClock();
let state = initialState();
try {
  state = restoreState(JSON.parse(localStorage.getItem(SAVE_KEY)), trustedNow() ?? 0);
} catch {}
function save() {
  settleProduction(state);
  const stamp = trustedNow();
  if (stamp) state.lastLoginAt = stamp;
  try { writeGameSave(state); } catch {}
}
const topbar = new GameTopbar({getState:()=>state});
const back = topbar.element.querySelector('.return-home');
if (back) { back.href = 'resources.html'; back.textContent = '← 返回'; }
topbar.update();

const shards = document.querySelector('#stardust-shards');
const balanceNode = document.querySelector('#stardust-run');

let roundGain = 0;

function updateBalance() {
  balanceNode.textContent = roundGain.toLocaleString('zh-CN');
}

function spawnShard({progress = 0} = {}) {
  const variant = VARIANTS[Math.floor(Math.random() * VARIANTS.length)];
  const shard = document.createElement('button');
  shard.type = 'button';
  shard.className = `stardust-shard ${variant.className}`;
  shard.textContent = variant.glyph;
  shard.setAttribute('aria-label', '采集星屑');
  shard.style.top = `${5 + Math.random() * 86}%`;
  const duration = 4.8 + Math.random() * 3.2;
  shard.style.animationDuration = `${duration}s`;
  if (progress) shard.style.animationDelay = `${-duration * progress}s`;
  shard.style.setProperty('--drift-y', `${Math.round(Math.random() * 90 - 45)}px`);
  shard.style.setProperty('--spin', `${Math.round(Math.random() * 240 - 120)}deg`);
  shard.addEventListener('click', ()=>collect(shard));
  shard.addEventListener('pointerenter', ()=>collect(shard));
  shard.addEventListener('animationend', ()=>shard.remove());
  shards.append(shard);
}

function collect(shard) {
  if (document.hidden || suspended || shard.classList.contains('is-collected')) return;
  // Keep the collected shard at its current position when drift is removed.
  shard.style.transform = getComputedStyle(shard).transform;
  const field = document.querySelector('#stardust-playfield');
  if (field) {
    const rect = shard.getBoundingClientRect();
    const fieldRect = field.getBoundingClientRect();
    const ring = document.createElement('span');
    ring.className = 'stardust-ring';
    ring.style.left = `${rect.left - fieldRect.left + rect.width / 2}px`;
    ring.style.top = `${rect.top - fieldRect.top + rect.height / 2}px`;
    ring.style.setProperty('--ring-color', getComputedStyle(shard).color);
    ring.addEventListener('animationend', ()=>ring.remove(), {once:true});
    field.append(ring);
  }
  shard.classList.add('is-collected');
  const gain = Math.floor((100 + Math.floor(Math.random() * 301)) * 0.33);
  state.stardust += gain;
  roundGain += gain;
  save();
  topbar.update();
  updateBalance();
  setTimeout(()=>shard.remove(), 180);
}

const playfield = document.querySelector('#stardust-playfield');
const touchPoints = new Map();
let hoverPoint = null, brushRaf = 0;
function flushBrush() {
  brushRaf = 0;
  const points = [];
  if (hoverPoint) points.push(hoverPoint);
  for (const point of touchPoints.values()) points.push(point);
  hoverPoint = null;
  for (const point of points) {
    const target = document.elementFromPoint(point.x, point.y);
    const shard = target?.closest('.stardust-shard');
    if (shard) collect(shard);
  }
}
function queueBrush() {
  if (!brushRaf) brushRaf = requestAnimationFrame(flushBrush);
}
if (playfield) {
  playfield.addEventListener('pointerdown', event=>{
    if (event.pointerType === 'mouse') return;
    touchPoints.set(event.pointerId, {x:event.clientX, y:event.clientY});
    queueBrush();
  }, {passive:true});
  playfield.addEventListener('pointermove', event=>{
    if (event.pointerType === 'mouse') hoverPoint = {x:event.clientX, y:event.clientY};
    else touchPoints.set(event.pointerId, {x:event.clientX, y:event.clientY});
    queueBrush();
  }, {passive:true});
  const release = event => touchPoints.delete(event.pointerId);
  playfield.addEventListener('pointerup', release);
  playfield.addEventListener('pointercancel', release);
  playfield.addEventListener('pointerleave', event=>{
    if (event.pointerType === 'mouse') hoverPoint = null;
  });
}

updateBalance();
revealPage();
let spawnTimer = 0;
let suspended = false;
const pausedAnimations = new Map();
function scheduleSpawn() {
  if (document.hidden || suspended || spawnTimer) return;
  // One future spawn, never replay background timer ticks.
  spawnTimer = setTimeout(() => {
    spawnTimer = 0;
    if (document.hidden || suspended) return;
    spawnShard();
    scheduleSpawn();
  }, SPAWN_MS * (.8 + Math.random() * .4));
}
function pauseField() {
  if (suspended) return;
  suspended = true;
  clearTimeout(spawnTimer);
  spawnTimer = 0;
  touchPoints.clear();
  hoverPoint = null;
  cancelAnimationFrame(brushRaf);
  brushRaf = 0;
  for (const animation of playfield.getAnimations({subtree:true})) {
    if (animation.playState !== 'running') continue;
    pausedAnimations.set(animation, animation.currentTime);
    animation.pause();
  }
}
function resumeField() {
  if (document.hidden) return;
  for (const [animation, time] of pausedAnimations) {
    if (!animation.effect?.target?.isConnected) continue;
    animation.currentTime = time;
    animation.play();
  }
  pausedAnimations.clear();
  suspended = false;
  scheduleSpawn();
}
document.addEventListener('visibilitychange', () => document.hidden ? pauseField() : resumeField());
window.addEventListener('pagehide', pauseField);
window.addEventListener('pageshow', resumeField);
// Stratified phases spread the opening wave across the whole field.
for (let i = 0; i < 30; i++) spawnShard({progress:(i + Math.random()) / 30});
if (document.hidden) pauseField(); else scheduleSpawn();
