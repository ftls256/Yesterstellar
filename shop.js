import {enableHorizontalDrag} from './horizontal-drag.js';
import {GameTopbar} from './topbar.js';
import {playTone} from './audio.js';
import {initialState, operatorPortrait} from './gacha.js';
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
let acquired;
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
const sequence = new RecruitmentSequence({
  onSound:highest=>playTone(highest,state.sound),
  onFinish:()=>{
    const item = acquired;
    document.querySelector('#result-content').innerHTML = `<div class="result-heading">契约兑换已完成<strong>兑换成功 · 新的回响</strong>已消耗 300 份本池寻访数据契约</div><div class="single-result"><div class="result-portrait"><img src="${operatorPortrait(item)}" alt="${item.name}"></div><div><div class="stars">${'★'.repeat(item.stars)}</div><h2>${item.name}</h2><p>${item.role}</p><p>获得奖励 · ${item.reward.amount} 张${item.reward.currency==='ordinary'?'普通':'高级'}凭证</p></div></div>`;
    document.querySelector('#result-dialog').showModal();
    busy = false;
  },
});
const economyUI = new EconomyUI({getState:()=>state, save, update, toast, onExchange:item=>{
  busy = true;
  acquired = item;
  tokens.renderExchange();
  sequence.start([item],{revealOnly:true,source:'exchange'});
}});
const tokens = new TokenExchangeUI({getState:()=>state, save, update, toast});
function render() { topbar.update(); economyUI.renderShop(); tokens.renderExchange(); }
render();
if (!isSynced()) toast('无法校验服务器时间，离线收益会在联网后结算');
enableHorizontalDrag(document.querySelector('#contract-offers'));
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
