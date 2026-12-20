import {initialState} from './gacha.js';
import {restoreState} from './economy.js';
import {GameTopbar} from './topbar.js';
import {LEVELS} from './battle-data.js';
import {enablePanning} from './panning.js';
import {revealPage} from './loading.js';
import {escapeHtml} from './operator-dossier.js';
import {installStageDust} from './stage-dust.js';

let state = initialState();
function load() {
  try { state = restoreState(JSON.parse(localStorage.getItem('gachamu-v1')),Date.now()); } catch {}
}
load();
const topbar = new GameTopbar({getState:()=>state});
const route = document.querySelector('#stage-route');
const positions = LEVELS.map((_,i)=>({x:140+i*290,y:[52,37,58,40,61,45][i%6]}));
route.style.width = `${positions.at(-1).x+200}px`;
route.innerHTML = `<svg class="stage-connections" viewBox="0 0 ${positions.at(-1).x+200} 100" preserveAspectRatio="none" aria-hidden="true">${positions.slice(1).map((point,i)=>`<line x1="${positions[i].x}" y1="${positions[i].y}" x2="${point.x}" y2="${point.y}"/>`).join('')}</svg>` + LEVELS.map((level,i)=>`<a class="stage-node ${level.kind==='Boss关'?'is-boss':''}" href="battle.html?stage=${encodeURIComponent(level.id)}" style="left:${positions[i].x}px;top:${positions[i].y}%"><span class="stage-node-number">1-${i+1}</span><b>${escapeHtml(level.name)}</b><small>${escapeHtml(level.kind)}</small></a>`).join('');
enablePanning(document.querySelector('#stage-map'),{axis:'x'});
installStageDust(document.querySelector('#stage-map'));
document.querySelector('#stage-map').addEventListener('dragstart',event=>event.preventDefault());
window.addEventListener('pageshow',()=>{load();topbar.update();});
window.addEventListener('storage',()=>{load();topbar.update();});
revealPage();
