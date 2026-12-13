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
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch {}
}
const topbar = new GameTopbar({getState:()=>state});
const back = topbar.element.querySelector('.return-home');
if (back) { back.href = 'resources.html'; back.textContent = '← 返回'; }
topbar.update();

const shards = document.querySelector('#stardust-shards');
const balanceNode = document.querySelector('#stardust-run');

function updateBalance() {
  balanceNode.textContent = state.stardust.toLocaleString('zh-CN');
}

function spawnShard({initial = false} = {}) {
  const variant = VARIANTS[Math.floor(Math.random() * VARIANTS.length)];
  const shard = document.createElement('button');
  shard.type = 'button';
  shard.className = `stardust-shard ${variant.className}`;
  shard.textContent = variant.glyph;
  shard.setAttribute('aria-label', '采集星屑');
  shard.style.top = `${5 + Math.random() * 86}%`;
  const duration = 4.8 + Math.random() * 3.2;
  shard.style.animationDuration = `${duration}s`;
  if (initial) shard.style.animationDelay = `${-duration * (0.12 + Math.random() * 0.63)}s`;
  shard.style.setProperty('--drift-y', `${Math.round(Math.random() * 90 - 45)}px`);
  shard.style.setProperty('--spin', `${Math.round(Math.random() * 240 - 120)}deg`);
  shard.addEventListener('click', ()=>collect(shard));
  shard.addEventListener('pointerenter', ()=>collect(shard));
  shard.addEventListener('animationend', ()=>shard.remove());
  shards.append(shard);
}

function collect(shard) {
  if (shard.classList.contains('is-collected')) return;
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
  save();
  topbar.update();
  updateBalance();
  setTimeout(()=>shard.remove(), 180);
}

const playfield = document.querySelector('#stardust-playfield');
let brushPoint = null, brushRaf = 0;
if (playfield) {
  playfield.addEventListener('pointermove', event=>{
    brushPoint = {x:event.clientX, y:event.clientY};
    if (brushRaf) return;
    brushRaf = requestAnimationFrame(()=>{
      brushRaf = 0;
      if (!brushPoint) return;
      const target = document.elementFromPoint(brushPoint.x, brushPoint.y);
      const shard = target?.closest('.stardust-shard');
      if (shard) collect(shard);
    });
  }, {passive:true});
}

updateBalance();
revealPage();
setInterval(spawnShard, SPAWN_MS);
for (let i = 0; i < 30; i++) spawnShard({initial:true});
