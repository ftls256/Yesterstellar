import {installCheatPanel} from './cheat.js';
import {initialState} from './gacha.js';
import {restoreState,settleProduction} from './economy.js';
import {GameTopbar} from './topbar.js';
import {SettingsUI} from './settings.js';
import {syncClock, trustedNow} from './clock.js';
import {revealPage} from './loading.js';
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
const cheat = installCheatPanel({getState:()=>state,save,update:()=>topbar.update(),replaceState:payload=>{state=restoreState(payload.state,trustedNow() ?? 0);save();topbar.update();settings.ensureNamed();}});
const settings = new SettingsUI({getState:()=>state,save,update:()=>topbar.update(),onDebug:()=>cheat.open()});
document.querySelector('#cheat-dialog').addEventListener('close',()=>settings.ensureNamed());
window.addEventListener('storage',event=>{if(event.key==='gachamu-v1'){load();topbar.update();settings.ensureNamed();if(settings.dialog.open)settings.renderOptions();}});
window.addEventListener('pageshow',()=>{load();topbar.update();settings.ensureNamed();});
document.addEventListener('visibilitychange',()=>{
  const settle=()=>{if(settleProduction(state))save();topbar.update();};
  if(document.visibilityState==='visible')syncClock().then(settle,settle);else settle();
});
setInterval(()=>{
  if(document.documentElement.dataset.screen!=='menu') return;
  if(settleProduction(state))save();
  topbar.update();
},1000);
// 菜单、立绘与顶栏位置都就绪后再收起加载遮罩。
revealPage();
