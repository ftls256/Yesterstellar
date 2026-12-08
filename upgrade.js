import {GameTopbar} from './topbar.js';
import {initialState} from './gacha.js';
import {restoreState, settleProduction} from './economy.js';
import {ProgressionUI} from './progression-ui.js';

const SAVE_KEY = 'gachamu-v1';
let state = initialState();
function load() {
  try { state = restoreState(JSON.parse(localStorage.getItem(SAVE_KEY))); }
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
  state.lastLoginAt = Date.now();
  try { localStorage.setItem(SAVE_KEY,JSON.stringify(state)); }
  catch { toast('浏览器存储不可用，本次进度仅在当前页面保留'); }
}
load();
const topbar = new GameTopbar({getState:()=>state});
const ui = new ProgressionUI({getState:()=>state, save, update:()=>topbar.update(), toast});
ui.renderCards();
window.addEventListener('storage',event=>{
  if (event.key !== SAVE_KEY) return;
  load();
  topbar.update(); ui.renderCards();
  if (ui.dialog.open) ui.dialog.close();
});
window.addEventListener('pageshow',event=>{
  if (!event.persisted) return;
  load(); topbar.update(); ui.renderCards();
  if (ui.dialog.open) ui.dialog.close();
});

let lastAutosave = Date.now();
setInterval(()=>{
  const earned = settleProduction(state);
  topbar.update();
  if (earned || Date.now()-lastAutosave>=15000) { save();lastAutosave=Date.now(); }
},1000);
window.addEventListener('pagehide',save);
