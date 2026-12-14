import {writeGameSave} from './save-integrity.js';
import {GameTopbar} from './topbar.js';
import {initialState} from './gacha.js';
import {syncClock, trustedNow, isSynced} from './clock.js';
import {revealPage} from './loading.js';
import {restoreState, settleProduction} from './economy.js';
import {ProgressionUI} from './progression-ui.js';

// 启动前先对齐服务器时间。
await syncClock();

const SAVE_KEY = 'gachamu-v1';
let state = initialState();
function load() {
  try { state = restoreState(JSON.parse(localStorage.getItem(SAVE_KEY)), trustedNow() ?? 0); }
  catch { state = initialState(); }
}
let toastTimer;
function toast(message) {
  const node = document.querySelector('#toast');
  node.textContent = message;
  node.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>node.classList.remove('visible'),4500);
}
function save() {
  settleProduction(state);
  const stamp = trustedNow();
  if (stamp) state.lastLoginAt = stamp;
  try { writeGameSave(state); }
  catch { toast('浏览器存储不可用，本次进度仅在当前页面保留'); }
}
load();
const topbar = new GameTopbar({getState:()=>state});
const ui = new ProgressionUI({getState:()=>state, save, update:()=>topbar.update(), toast});
ui.renderCards();
if (!isSynced()) toast('无法校验服务器时间，离线收益会在联网后结算');
// 卡牌棋盘的两行尺寸与位置已排好后，再收起加载遮罩。
revealPage();
window.addEventListener('storage',event=>{
  if (event.key !== SAVE_KEY) return;
  load();
  topbar.update(); ui.renderCards();
  if (ui.dialog.open) ui.closeScreen();
});
window.addEventListener('pageshow',event=>{
  if (!event.persisted) return;
  load(); topbar.update(); ui.renderCards();
  if (ui.dialog.open) ui.closeScreen();
});

let lastAutosave = Date.now();
setInterval(()=>{
  const earned = settleProduction(state);
  topbar.update();
  if (earned || Date.now()-lastAutosave>=15000) { save();lastAutosave=Date.now(); }
},1000);
window.addEventListener('pagehide',save);
document.addEventListener('visibilitychange',()=>{
  const settle=()=>{settleProduction(state);save();topbar.update();};
  if(document.visibilityState==='visible')syncClock().then(settle,settle);else settle();
});
