import {installCheatPanel} from './cheat.js';
import {initialState,roster,operatorPortrait} from './gacha.js';
import {restoreState,settleProduction} from './economy.js';
import {isAwakened} from './levels.js';
import {GameTopbar} from './topbar.js';
import {SettingsUI,LOBBY_PORTRAIT_KEY} from './settings.js';
import {syncClock,trustedNow} from './clock.js';
import {revealPage,playLoading} from './loading.js';
import {installLobbyParallax} from './lobby-parallax.js';

installLobbyParallax(document.querySelector('#menu'));

const portrait = document.querySelector('#lobby-portrait');
const ticketBalance = document.querySelector('#lobby-ticket-balance');
const operatorCount = document.querySelector('#lobby-operator-count');

// 大厅立绘只使用已获得的干员，切换入口在设置的「主界面立绘」页。
function lobbyOperator() {
  let preferred = '';
  try { preferred = localStorage.getItem(LOBBY_PORTRAIT_KEY) || ''; } catch {}
  const awakened = preferred.endsWith('|awakened');
  if (awakened) preferred = preferred.slice(0,-9);
  const owned = roster.filter(item => state.collection[item.name]);
  const operator = owned.find(item => item.name === preferred) || owned[0] || null;
  if (!operator) return null;
  if (preferred !== operator.name) {
    try { localStorage.setItem(LOBBY_PORTRAIT_KEY, operator.name); } catch {}
  }
  return operator;
}
function renderLobbyPortrait() {
  const operator = lobbyOperator();
  if (!operator) {
    portrait.src = 'character.webp';
    portrait.alt = '暂无干员立绘';
    return;
  }
  let chosen = '';
  try { chosen = localStorage.getItem(LOBBY_PORTRAIT_KEY) || ''; } catch {}
  portrait.src = chosen === `${operator.name}|awakened` && isAwakened(state,operator) ? operator.awakenedPortrait : operatorPortrait(operator);
  portrait.alt = `${operator.name}的立绘`;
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
  for (const [node,value] of [[ticketBalance,state.tickets],[operatorCount,roster.filter(item => state.collection[item.name]).length]]) {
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
window.addEventListener('storage',event=>{if(event.key==='gachamu-lobby-operator') renderLobbyPortrait();if(event.key==='gachamu-v1'){load();update();renderLobbyPortrait();settings.ensureNamed();if(settings.dialog.open)settings.renderOptions();}});
window.addEventListener('pageshow',()=>{load();update();renderLobbyPortrait();settings.ensureNamed();});
window.addEventListener('lobby-portrait-change',()=>renderLobbyPortrait());
window.addEventListener('global-portrait-change',()=>renderLobbyPortrait());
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
window.__startTransition = enter=>{
  document.documentElement.classList.add('is-entering');
  save();
  playLoading({duration:760, onCovered:enter});
};
