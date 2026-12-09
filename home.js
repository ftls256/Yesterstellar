import {installCheatPanel} from './cheat.js';
import {initialState,operatorPortrait,roster} from './gacha.js';
import {restoreState,settleProduction,totalRate} from './economy.js';
import {GameTopbar} from './topbar.js';
import {SettingsUI,LOBBY_PORTRAIT_KEY} from './settings.js';
import {syncClock,trustedNow} from './clock.js';
import {revealPage,playLoading} from './loading.js';

const portrait = document.querySelector('#lobby-portrait');
const operatorName = document.querySelector('#lobby-operator-name');
const operatorRole = document.querySelector('#lobby-operator-role');
const ticketBalance = document.querySelector('#lobby-ticket-balance');
const workshopRate = document.querySelector('#lobby-workshop-rate');
const operatorCount = document.querySelector('#lobby-operator-count');

// 大厅立绘只使用已获得的干员，切换入口在设置的「主界面立绘」页。
function lobbyOperator() {
  let preferred = '';
  try { preferred = localStorage.getItem(LOBBY_PORTRAIT_KEY) || ''; } catch {}
  const owned = roster.filter(item => state.collection[item.name]);
  return owned.find(item => item.name === preferred) || owned[0] || null;
}
function renderLobbyPortrait() {
  const operator = lobbyOperator();
  if (!operator) {
    portrait.src = 'character.svg';
    portrait.alt = '暂无干员立绘';
    operatorName.textContent = '尚未获得干员';
    operatorRole.textContent = '前往寻访结识第一位干员';
    return;
  }
  portrait.src = operatorPortrait(operator);
  portrait.alt = `${operator.name}的立绘`;
  operatorName.textContent = operator.name;
  operatorRole.textContent = operator.role + (operator.limited ? ' · 限定' : '');
}

await syncClock();
let state = initialState();
function load() {
  try {state = restoreState(JSON.parse(localStorage.getItem('gachamu-v1')), trustedNow() ?? 0);} catch {}
}
function save() {
  settleProduction(state);const stamp=trustedNow();if(stamp)state.lastLoginAt=stamp;
  try {localStorage.setItem('gachamu-v1',JSON.stringify(state));} catch {}
}
load();
renderLobbyPortrait();
const topbar = new GameTopbar({getState:()=>state});
function update() {
  topbar.update();
  for (const [node,value] of [[ticketBalance,state.tickets],[workshopRate,totalRate(state)],[operatorCount,Object.keys(state.collection).length]]) {
    const text = value.toLocaleString('zh-CN');
    if (node.textContent !== text) node.textContent = text;
  }
}
const cheat = installCheatPanel({getState:()=>state,save,update,
  onReset:()=>{
    try { localStorage.removeItem('gachamu-v1'); localStorage.removeItem(LOBBY_PORTRAIT_KEY); } catch {}
    state = initialState();
    save(); update(); renderLobbyPortrait();
  },
  replaceState:payload=>{state=restoreState(payload.state,trustedNow() ?? 0);save();update();renderLobbyPortrait();settings.ensureNamed();}});
const settings = new SettingsUI({getState:()=>state,save,update,onDebug:()=>cheat.open()});
document.querySelector('#cheat-dialog').addEventListener('close',()=>settings.ensureNamed());
window.addEventListener('storage',event=>{if(event.key==='gachamu-v1'){load();update();renderLobbyPortrait();settings.ensureNamed();if(settings.dialog.open)settings.renderOptions();}});
window.addEventListener('pageshow',()=>{load();update();renderLobbyPortrait();settings.ensureNamed();});
window.addEventListener('lobby-portrait-change',()=>renderLobbyPortrait());
document.addEventListener('visibilitychange',()=>{
  const settle=()=>{if(settleProduction(state))save();update();};
  if(document.visibilityState==='visible')syncClock().then(settle,settle);else settle();
});
update();
setInterval(()=>{
  if(document.documentElement.dataset.screen!=='menu') return;
  if(settleProduction(state))save();
  update();
},1000);
// 菜单、立绘与顶栏位置都就绪后再收起加载遮罩。
revealPage();
// 开屏「Touch To Start」→ 大厅之间补一段加载动画。
document.querySelector('#start')?.addEventListener('click',()=>{playLoading();});
