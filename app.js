import {GameTopbar} from './topbar.js';
import {playTone} from './audio.js';
import { roster, initialState, sixRate, poolProgress, activePool, poolPity, poolFirstGuarantee, POOLS } from './gacha.js';
import { displayPortrait } from './levels.js';
import {roleLabelFor} from './battle-data.js';
import { RecruitmentSequence } from './recruitment.js';
import { RecruitmentConfirmation } from './recruitment-confirmation.js';
import { restoreState, settleProduction, paidDraw, drawCost } from './economy.js';
import { EconomyUI } from './economy-ui.js';
import { PoolUI } from './pool-ui.js';
import { installCheatPanel } from './cheat.js';
import { syncClock, now as clockNow, trustedNow, isSynced } from './clock.js';
import { revealPage } from './loading.js';
import { avatarMarkup } from './player.js';
// 先与时间服务器对齐，再读取存档，避免本机时钟影响离线收益。
await syncClock();
const $ = selector => document.querySelector(selector);
// 只在数值变化时写入，避免每秒定时刷新触发玻璃面板整块重绘而闪烁。
const setText = (selector,value) => {
  const el = typeof selector === 'string' ? $(selector) : selector;
  if (!el) return;
  const next = String(value);
  if (el.textContent !== next) el.textContent = next;
};
const setWidth = (selector,value) => {
  const el = $(selector);
  if (el && el.style.width !== value) el.style.width = value;
};
let state = initialState();
let showBackfill = false;
try {
  const saved = JSON.parse(localStorage.getItem('gachamu-v1'));
  state = restoreState(saved, trustedNow() ?? 0);
  showBackfill=saved?.rewardBackfill?.version!==1&&Boolean(state.rewardBackfill.ordinary||state.rewardBackfill.advanced);
} catch {}
const accent = stars => ({ 6:'#d6b56e',5:'#cc9b68',4:'#b8a4de',3:'#91b9d5' })[stars];
const stars = n => '★'.repeat(n);
let lastCount = 1;
let historyPage = 0;
const HISTORY_PAGE_SIZE = 10;
let pendingResults;
let pendingSource = 'draw';
let busy = false;
let topbar;
let economyUI;
let poolUI;
let cheatUI;
function save() {
  settleProduction(state);
  const stamp = trustedNow();
  if (stamp) state.lastLoginAt = stamp;
  try { localStorage.setItem('gachamu-v1', JSON.stringify(state)); } catch { toast('浏览器存储不可用，本次进度仅在当前页面保留'); }
}
function toast(message) {
  const dialog=document.querySelector('dialog[open]');
  if(dialog){dialog.querySelector('.dialog-toast')?.remove();const notice=document.createElement('div');notice.className='dialog-toast';notice.setAttribute('role','status');notice.textContent=message;dialog.append(notice);setTimeout(()=>notice.remove(),4500);return;}
  $('#toast').textContent = message; $('#toast').classList.add('visible'); setTimeout(() => $('#toast').classList.remove('visible'), 4500);
}
function formatDuration(ms) {
  const totalMinutes = Math.floor(ms / 60000);
  if (totalMinutes < 1) return '不到 1 分钟';
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days) return `${days} 天 ${hours} 小时`;
  if (hours) return `${hours} 小时 ${minutes} 分钟`;
  return `${minutes} 分钟`;
}
const tone = highest => playTone(highest,state.sound);
function update() {
  topbar?.update();
  economyUI?.updateBalances();
  cheatUI?.refresh();
  const pool=activePool(state),progress=poolProgress(state,pool),pity=poolPity(state,pool);
  setText('#pity-count',pity);
  setText('#six-rate',(sixRate(pity) * 100).toFixed(2) + '%');
  setWidth('#pity-bar',Math.min(100,pity / 50 * 100) + '%');
  setText('#guarantee-caption',poolFirstGuarantee(state,pool) ? '首次五星及以上保障已达成' : `本池再寻访 ${Math.max(1,10-progress.pulls)} 次内必得五星及以上`);

}
function changeView(view, hash = view === 'farm' ? '#farm' : '') {
  settleProduction(state);
  history.replaceState(null,'',location.pathname + location.search + hash);
  for (const id of ['gacha','farm']) $(`#${id}-view`).hidden = id !== view;
  document.querySelectorAll('[data-view]').forEach(button => button.classList.toggle('active',button.dataset.view === view));
  const back = document.querySelector('.game-topbar .return-home');
  if (back) {
    const farm = view === 'farm';
    back.href = farm ? 'resources.html' : './?return=1#menu';
    back.textContent = farm ? '← 返回' : '← 返回主界面';
  }

  if (view === 'farm') economyUI.renderFarm();
  update();
  window.scrollTo({top:0,behavior:'smooth'});
}
function renderHistory() {
  const visibleNames = new Set(roster.map(item => item.name));
  const historyEntries = state.history.filter(item => visibleNames.has(item.name));
  const pageCount = Math.max(1,Math.ceil(historyEntries.length / HISTORY_PAGE_SIZE));
  historyPage = Math.min(historyPage,pageCount - 1);
  const entries = historyEntries.slice(historyPage * HISTORY_PAGE_SIZE,(historyPage + 1) * HISTORY_PAGE_SIZE);
  const counts = [6,5,4,3].map(n => roster.filter(x=>x.stars===n).reduce((sum,x)=>sum+(state.collection[x.name]||0),0));
  $('#history-summary').innerHTML = `<span>累计寻访 <b>${state.total}</b> 次</span><span>本池累计 <b>${poolProgress(state,activePool(state)).pulls}</b> 次</span>${counts.map((n,i)=>`<span>${6-i} 星 <b>${n}</b></span>`).join('')}`;
  $('#history-list').innerHTML = entries.length ? entries.map(x=>`<div class="history-row" style="--accent:${accent(x.stars)}"><span class="number">#${String(x.number).padStart(3,'0')}</span><span class="stars">${stars(x.stars)}</span><strong>${x.name}<small class="history-pool">${POOLS.find(pool=>pool.id===x.poolId)?.name||'共振 · 全域'}</small></strong>${x.isNew?'<span class="new">初次相遇</span>':''}<time>${new Date(x.time).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})}</time></div>`).join('') : '<div class="empty-state"><span>◷</span>档案仍是空白<br><small>开启一次寻访，迎接第一段回响。</small></div>';
  $('#history-page-status').textContent = `第 ${historyPage + 1} / ${pageCount} 页 · 共 ${historyEntries.length} 条`;
  $('#history-prev').disabled = historyPage === 0;
  $('#history-next').disabled = historyPage >= pageCount - 1;
  $('#history-list').scrollTop = 0;
}
function openHistory() {
  const dialog = $('#history-dialog');
  if (dialog.open) return;
  historyPage = 0;
  renderHistory();
  dialog.showModal();
}
function syncLinkedView() {
  const hash = location.hash;
  if (hash === '#history') {
    if ($('#gacha-view').hidden) changeView('gacha', hash);
    openHistory();
    return;
  }
  $('#history-dialog').close();
  if (hash === '#farm') changeView('farm');
}
function applyImportedState(payload) {
  if (busy) throw new Error('寻访进行中，请稍后再导入存档');
  state = restoreState(payload.state, trustedNow() ?? 0);
  const since = state.lastLoginAt || state.farmUpdatedAt || clockNow();
  const offlineMs = Math.max(0, (trustedNow() ?? clockNow()) - since);
  const earned = settleProduction(state);
  save(); update();
  poolUI.render();
  renderHistory();
  if (!$('#farm-view').hidden) economyUI.renderFarm();
  pendingResults = null;
  closeRecruitmentResults();
  return { earned, offlineLabel: offlineMs >= 60000 ? formatDuration(offlineMs) : '' };
}
let resultOpenedAt = 0;
let lastResults = [];
let lastExchange = false;

function showResults() {
  if (!pendingResults) return;
  const results = pendingResults;
  pendingResults = null;
  const highest = Math.max(...results.map(x=>x.stars));
  const single = results.length === 1;
  lastResults = results;
  lastExchange = pendingSource === 'exchange';
  $('#result-content').innerHTML = single
    ? `<div class="single-result" style="--accent:${accent(results[0].stars)}"><div class="result-portrait"><img src="${displayPortrait(state, results[0])}" alt="干员共鸣插画"></div><div>${results[0].isNew?'<div class="single-new">初次相遇</div>':''}<div class="stars">${stars(results[0].stars)}</div><h2>${results[0].name}</h2><p>${roleLabelFor(results[0])}${results[0].limited?' · 限定干员':''}</p><p>「${results[0].quote || '新的回响，正从你的指尖开始。'}」</p></div></div>`
    : `<div class="result-grid">${results.map((x,i)=>`<article class="result-card portrait-${i%4}" style="--accent:${accent(x.stars)};--i:${i}">${x.isNew?'<span class="new-badge">初次相遇</span>':''}<img src="${displayPortrait(state, x)}" alt="干员共鸣插画"><div class="result-name"><div class="stars">${stars(x.stars)}</div><h3>${x.name}</h3><div class="result-role">${roleLabelFor(x)}${x.limited?' · 限定':''}</div></div></article>`).join('')}</div>`;
  resultOpenedAt = performance.now();
  if (!$('#result-dialog').open) $('#result-dialog').showModal();
  tone(highest);
  busy = false;
}

function openReward() {
  if (!$('#result-dialog').open || $('#reward-dialog').open) return;
  if (performance.now() - resultOpenedAt < 350) return;
  const results = lastResults;
  if (!results.length) return;
  const exchange = lastExchange;
  const sums = results.reduce((acc,item)=>{ if(item.reward) acc[item.reward.currency]=(acc[item.reward.currency]||0)+item.reward.amount; return acc; },{});
  const contracts = results.reduce((sum,item)=>sum+(item.contracts||0),0);
  const tokens = new Map();
  for (const item of results) {
    const count = Number(item.acquisitionNumber) || 0;
    if (count >= 2) tokens.set(item.name,(tokens.get(item.name)||0)+1);
  }
  const parts = [];
  for (const [name,count] of tokens) {
    parts.push(`<figure class="reward-item reward-token"><span class="reward-thumb">${avatarMarkup(name)}<b>×${count}</b></span><figcaption>${name}</figcaption></figure>`);
  }
  for (const [key,label,glyph] of [['ordinary','普通凭证','▱'],['advanced','高级凭证','▱']]) {
    if (sums[key]) parts.push(`<figure class="reward-item"><span class="reward-thumb reward-ticket${key==='advanced'?' advanced':''}">${glyph}<b>×${sums[key]}</b></span><figcaption>${label}</figcaption></figure>`);
  }
  if (contracts) parts.push(`<figure class="reward-item"><span class="reward-thumb reward-glyph">▣<b>×${contracts}</b></span><figcaption>寻访数据契约</figcaption></figure>`);
  $('#reward-grid').innerHTML = parts.map((html,index)=>html.replace('class="reward-item','style="--i:'+index+'" class="reward-item')).join('') || '<p class="reward-empty">本次没有额外奖励</p>';
  const again = $('#reward-again');
  again.hidden = exchange;
  again.textContent = `再次寻访 ${lastCount} 次`;
  $('#reward-back').textContent = exchange ? '返回商店' : '返回寻访';
  $('#reward-dialog').showModal();
}

function closeRecruitmentResults() {
  if ($('#reward-dialog').open) $('#reward-dialog').close();
  if ($('#result-dialog').open) $('#result-dialog').close();
}

function startDraw(count) {
  if (busy) return;
  let results;
  try { results = paidDraw(state,count); }
  catch(error) { save();update();toast(error.message);return; }
  busy = true;
  pendingSource = 'draw';
  lastCount = count;
  closeRecruitmentResults();
  save(); update();
  pendingResults = results;
  recruitment.start(results);
}
topbar = new GameTopbar({getState:()=>state});
const recruitment = new RecruitmentSequence({ onFinish: showResults, onSound: tone, getPortrait: item => displayPortrait(state, item) });
economyUI = new EconomyUI({getState:()=>state,save,update,toast,onExchange:item=>{
  busy=true;pendingSource='exchange';pendingResults=[item];
  recruitment.start([item],{revealOnly:true,source:'exchange'});
}});
poolUI = new PoolUI({getState:()=>state,save,update,openRoster:filter=>economyUI.openPool(filter)});
const drawConfirmation = new RecruitmentConfirmation({getState:()=>state,onConfirm:startDraw,onError:toast});
function requestDraw(count) {
  if(busy)return;
  closeRecruitmentResults();
  settleProduction(state);
  update();
  drawConfirmation.request(count);
}
document.querySelectorAll('[data-pull]').forEach(button=>button.addEventListener('click',()=>requestDraw(Number(button.dataset.pull))));
document.querySelectorAll('[data-view]').forEach(button=>button.addEventListener('click',()=>{changeView(button.dataset.view);button.closest('dialog')?.close();}));
document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>button.closest('dialog').close()));
document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('click',event=>{
  if(dialog.id==='reward-dialog') return;
  if(event.target!==dialog) return;
  // 拖拽结束在视口外松开时，浏览器会补发一个坐标越界的 click；不能当成点击遮罩关闭。
  if(event.clientX<0||event.clientY<0||event.clientX>window.innerWidth||event.clientY>window.innerHeight) return;
  const r=dialog.getBoundingClientRect();
  if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom) dialog.close();
}));
$('#history-btn').addEventListener('click',openHistory);
$('#history-dialog').addEventListener('close',event=>{
  if (location.hash === '#history' && !event.currentTarget.open) {
    history.replaceState(null,'',location.pathname + location.search);
  }
});
$('#history-prev').addEventListener('click',()=>{if(historyPage>0){historyPage--;renderHistory();}});
$('#history-next').addEventListener('click',()=>{
  if ((historyPage+1)*HISTORY_PAGE_SIZE < state.history.filter(item => roster.some(entry => entry.name === item.name)).length) {historyPage++;renderHistory();}
});
$('#rules-btn').addEventListener('click',()=>poolUI.openRules());
$('#all-roster-btn')?.addEventListener('click',()=>economyUI.openPool());
$('#result-dialog').addEventListener('click', openReward);
$('#result-dialog').addEventListener('cancel',event=>event.preventDefault());
$('#reward-back').addEventListener('click', closeRecruitmentResults);
$('#reward-dialog').addEventListener('cancel',event=>{event.preventDefault();closeRecruitmentResults();});
$('#reward-again').addEventListener('click',()=>{ requestDraw(lastCount); });
$('#farm-help-open').addEventListener('click',()=>document.querySelector('#farm-help-dialog').showModal());
poolUI.render();
const offlineJade = settleProduction(state);
save();
update();
cheatUI = installCheatPanel({ getState: () => state, save, update, onReset: () => {
  try { localStorage.removeItem('gachamu-v1'); } catch {}
  state = initialState();
  pendingResults = null;
  save(); poolUI.render(); renderHistory(); update();
  closeRecruitmentResults();
}, replaceState: applyImportedState });
if(!isSynced())toast('无法校验服务器时间，离线收益会在下次联网时结算');
else if(showBackfill)toast(`历史奖励已补发：普通凭证 +${state.rewardBackfill.ordinary}，高级凭证 +${state.rewardBackfill.advanced}${offlineJade?`；工坊产出 ${offlineJade} 合成玉`:''}`);
syncLinkedView();
// 等寻访页首屏（卡池大图、按钮、记录入口）布局完成后再收起加载遮罩。
revealPage();
let lastAutosave=Date.now();
setInterval(()=>{
  const earned=settleProduction(state);update();
  if(earned || Date.now()-lastAutosave>=15000){save();lastAutosave=Date.now();}
},1000);
window.addEventListener('pagehide',()=>{settleProduction(state);save();});
document.addEventListener('visibilitychange',()=>{
  const settle=()=>{settleProduction(state);save();update();};
  if(document.visibilityState==='visible')syncClock().then(settle,settle);else settle();
});
window.addEventListener('storage',event=>{
  if(event.key!=='gachamu-v1'||!event.newValue)return;
  refreshSavedState();
});
function refreshSavedState() {
  try { state=restoreState(JSON.parse(localStorage.getItem('gachamu-v1')), trustedNow() ?? 0);settleProduction(state);poolUI.render();update();if(!$('#farm-view').hidden)economyUI.renderFarm();if($('#history-dialog').open)renderHistory(); } catch {}
}
window.addEventListener('pageshow',event=>{if(event.persisted)refreshSavedState();});

window.addEventListener('hashchange',syncLinkedView);
