import {GameTopbar} from './topbar.js';
import {playTone} from './audio.js';
import {initialState} from './gacha.js';
import {avatarMarkup} from './player.js';
import {displayPortrait} from './levels.js';
import {restoreState, settleProduction} from './economy.js';
import {EconomyUI} from './economy-ui.js';
import {TokenExchangeUI} from './progression-ui.js';
import {RecruitmentSequence} from './recruitment.js';
import {installCheatPanel} from './cheat.js';
import {syncClock, trustedNow, isSynced} from './clock.js';
import {revealPage} from './loading.js';

// 启动前先对齐服务器时间。
await syncClock();

const SAVE_KEY = 'gachamu-v1';
let state = initialState();
let busy = false;
let acquired = [];
let cheatUI;
function load() {
  try { state = restoreState(JSON.parse(localStorage.getItem(SAVE_KEY)), trustedNow() ?? 0); }
  catch { state = initialState(); }
}
function toast(message) {
  const node = document.querySelector('#toast');
  node.textContent = message; node.classList.add('visible');
  setTimeout(()=>node.classList.remove('visible'),4500);
}
function save() {
  settleProduction(state);
  const stamp = trustedNow();
  if (stamp) state.lastLoginAt = stamp;
  try { localStorage.setItem(SAVE_KEY,JSON.stringify(state)); }
  catch { toast('浏览器存储不可用，本次进度仅在当前页面保留'); }
}
function update() { topbar.update(); economyUI.updateBalances(); cheatUI?.refresh(); }
load();
const topbar = new GameTopbar({getState:()=>state});
function showContractReward(items) {
  const tokens = new Map();
  for (const item of items) {
    const count = Number(item.acquisitionNumber) || 0;
    if (count >= 2) tokens.set(item.name,(tokens.get(item.name)||0)+1);
  }
  const sums = items.reduce((acc,item)=>{ if(item.reward) acc[item.reward.currency]=(acc[item.reward.currency]||0)+item.reward.amount; return acc; },{});
  const parts = [];
  for (const [name,count] of tokens) parts.push(`<figure class="reward-item reward-token"><span class="reward-thumb">${avatarMarkup(name)}<b>×${count}</b></span><figcaption>${name}</figcaption></figure>`);
  for (const [key,label,glyph] of [['ordinary','普通凭证','▱'],['advanced','高级凭证','▱']]) {
    if (sums[key]) parts.push(`<figure class="reward-item"><span class="reward-thumb reward-ticket${key==='advanced'?' advanced':''}">${glyph}<b>×${sums[key]}</b></span><figcaption>${label}</figcaption></figure>`);
  }
  document.querySelector('#reward-grid').innerHTML = parts.map((html,index)=>html.replace('class="reward-item','style="--i:'+index+'" class="reward-item')).join('') || '<p class="reward-empty">本次没有额外奖励</p>';
  document.querySelector('#reward-title').textContent = '本次寻访获得：';
  document.querySelector('#reward-back').textContent = '返回商店';
  document.querySelector('#reward-dialog').showModal();
}
const sequence = new RecruitmentSequence({
  getPortrait: item => displayPortrait(state, item),
  onSound:highest=>playTone(highest,state.sound),
  onFinish:()=>{ showContractReward(acquired); busy=false; },
});
const economyUI = new EconomyUI({getState:()=>state, save, update, toast, onExchange:items=>{
  const list = Array.isArray(items) ? items : [items];
  busy = true;
  acquired = list;
  tokens.renderExchange();
  sequence.start(list,{revealOnly:true,source:'exchange'});
}});
const tokens = new TokenExchangeUI({getState:()=>state, save, update, toast});
function render() { topbar.update(); economyUI.renderShop(); tokens.renderExchange(); }
render();
if (!isSynced()) toast('无法校验服务器时间，离线收益会在联网后结算');
save();
// 商店侧栏、商品卡片与底栏位置都排好后，再收起加载遮罩。
revealPage();
cheatUI = installCheatPanel({getState:()=>state, save, update, replaceState:payload=>{
  if (busy) throw new Error('角色揭晓进行中，请稍后再导入存档');
  state = restoreState(payload.state, trustedNow() ?? 0);save();update();render();
}, onReset:()=>{
  try { localStorage.removeItem(SAVE_KEY); } catch {}
  state = initialState();
  save(); update(); render();
  document.querySelectorAll('dialog[open]').forEach(dialog=>{if(dialog.id!=='cheat-dialog')dialog.close();});
}});
document.querySelector('#reward-back').addEventListener('click',()=>document.querySelector('#reward-dialog').close());
document.querySelector('#reward-dialog').addEventListener('cancel',event=>{event.preventDefault();document.querySelector('#reward-dialog').close();});
document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>button.closest('dialog').close()));
window.addEventListener('storage',event=>{
  if (event.key !== SAVE_KEY) return;
  load(); render();
  document.querySelector('#exchange-dialog').close();
});
window.addEventListener('pageshow',event=>{if(event.persisted){load();render();}});
window.addEventListener('pagehide',save);
document.addEventListener('visibilitychange',()=>{
  const settle=()=>{settleProduction(state);save();update();};
  if(document.visibilityState==='visible')syncClock().then(settle,settle);else settle();
});
let lastAutosave = Date.now();
setInterval(()=>{
  const earned = settleProduction(state);update();
  if (earned || Date.now()-lastAutosave>=15000) {save();lastAutosave=Date.now();}
},1000);

function selectDepartment(id) {
  for (const department of ['ordinary','advanced','contract']) {
    document.querySelector(`#${department}-department`).hidden = department !== id;
  }
  document.querySelectorAll('[data-shop-tab]').forEach(button=>{
    button.classList.toggle('selected',button.dataset.shopTab===id);
    button.setAttribute('aria-pressed',String(button.dataset.shopTab===id));
  });
}
document.querySelectorAll('[data-shop-tab]').forEach(button=>button.addEventListener('click',()=>selectDepartment(button.dataset.shopTab)));
document.querySelector('#token-exchange-open').addEventListener('click',()=>tokens.openPreview());
document.querySelector('#shop-help-open').addEventListener('click',()=>document.querySelector('#shop-help-dialog').showModal());
selectDepartment(location.hash==='#contract-shop-title'?'contract':'ordinary');
