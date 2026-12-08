import {installCheatPanel} from './cheat.js';
import {initialState,operatorPortrait,roster} from './gacha.js';
import {restoreState,settleProduction,totalRate} from './economy.js';
import {GameTopbar} from './topbar.js';
import {SettingsUI} from './settings.js';
import {syncClock,trustedNow} from './clock.js';
import {revealPage,playLoading} from './loading.js';

const operatorPreference = 'gachamu-lobby-operator';
const operatorSelect = document.querySelector('#lobby-operator-select');
const portrait = document.querySelector('#lobby-portrait');
const operatorName = document.querySelector('#lobby-operator-name');
const operatorRole = document.querySelector('#lobby-operator-role');
const ticketBalance = document.querySelector('#lobby-ticket-balance');
const workshopRate = document.querySelector('#lobby-workshop-rate');
const operatorCount = document.querySelector('#lobby-operator-count');

function renderPortrait(operator) {
  portrait.src = operatorPortrait(operator);
  portrait.alt = `${operator.name}的立绘`;
  operatorName.textContent = operator.name;
  operatorRole.textContent = operator.role;
}

let preferredOperator;
try { preferredOperator = localStorage.getItem(operatorPreference); } catch {}
const selectedOperator = roster.find(operator => operator.name === preferredOperator)
  || roster.find(operator => operator.name === '焰影棍母')
  || roster[0];
operatorSelect.replaceChildren(...roster.map(operator => new Option(operator.name,operator.name)));
operatorSelect.value = selectedOperator.name;
renderPortrait(selectedOperator);
operatorSelect.addEventListener('change',() => {
  const operator = roster.find(item => item.name === operatorSelect.value);
  if (!operator) return;
  renderPortrait(operator);
  try { localStorage.setItem(operatorPreference,operator.name); } catch {}
});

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
const topbar = new GameTopbar({getState:()=>state});
function update() {
  topbar.update();
  for (const [node,value] of [[ticketBalance,state.tickets],[workshopRate,totalRate(state)],[operatorCount,Object.keys(state.collection).length]]) {
    const text = value.toLocaleString('zh-CN');
    if (node.textContent !== text) node.textContent = text;
  }
}
const cheat = installCheatPanel({getState:()=>state,save,update,replaceState:payload=>{state=restoreState(payload.state,trustedNow() ?? 0);save();update();settings.ensureNamed();}});
const settings = new SettingsUI({getState:()=>state,save,update,onDebug:()=>cheat.open()});
document.querySelector('#cheat-dialog').addEventListener('close',()=>settings.ensureNamed());
window.addEventListener('storage',event=>{if(event.key==='gachamu-v1'){load();update();settings.ensureNamed();if(settings.dialog.open)settings.renderOptions();}});
window.addEventListener('pageshow',()=>{load();update();settings.ensureNamed();});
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
