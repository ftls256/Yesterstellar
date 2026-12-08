import { roster, initialState, sixRate, resetProgress, poolProgress, activePool, poolPity, poolFirstGuarantee, operatorPortrait, POOLS } from './gacha.js';
import { RecruitmentSequence } from './recruitment.js';
import { restoreState, settleProduction, paidDraw, drawCost } from './economy.js';
import { EconomyUI } from './economy-ui.js';
import { PoolUI } from './pool-ui.js';
import { installCheatPanel } from './cheat.js';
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
const viewTitles = {
  gacha: ['干员寻访', '在回声尽头，与你相遇'],
  collection: ['棍母图鉴', '所有相遇，都被珍藏'],
  history: ['寻访记录', '来路有迹，回声可循'],
  farm: ['共鸣工坊', '让余响，凝成下一次相遇'],
  shop: ['凭证商店', '把回响，换成新的可能'],
};
const lobbyOperatorPreference = 'gachamu-lobby-operator';
let state = initialState();
let showBackfill = false;
try {
  const saved = JSON.parse(localStorage.getItem('gachamu-v1'));
  state = restoreState(saved);
  showBackfill=saved?.rewardBackfill?.version!==1&&Boolean(state.rewardBackfill.ordinary||state.rewardBackfill.advanced);
} catch {}
const accent = stars => ({ 6:'#d6b56e',5:'#cc9b68',4:'#b8a4de',3:'#91b9d5' })[stars];
const stars = n => '★'.repeat(n);
let activeFilter = 0;
let lastCount = 1;
let pendingResults;
let pendingSource = 'draw';
let busy = false;
let audioContext;
let economyUI;
let poolUI;
let cheatUI;
function initLobbyPortrait() {
  const select = $('#lobby-operator-select');
  const portrait = $('#lobby-portrait');
  let savedName;
  try { savedName = localStorage.getItem(lobbyOperatorPreference); } catch {}
  const defaultOperator = roster.find(operator => operator.name === '焰影棍母') || roster[0];
  const selectedOperator = roster.find(operator => operator.name === savedName) || defaultOperator;

  function render(operator) {
    portrait.src = operatorPortrait(operator);
    portrait.alt = `${operator.name}的立绘`;
    setText('#lobby-operator-name', operator.name);
    setText('#lobby-operator-role', operator.role);
  }

  select.replaceChildren(...roster.map(operator => new Option(operator.name, operator.name)));
  select.value = selectedOperator.name;
  render(selectedOperator);
  select.addEventListener('change', () => {
    const operator = roster.find(item => item.name === select.value);
    if (!operator) return;
    render(operator);
    try { localStorage.setItem(lobbyOperatorPreference, operator.name); } catch {}
  });
}
function save() {
  state.lastLoginAt = Date.now();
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
function tone(highest) {
  if (!state.sound) return;
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    audioContext.resume();
    const notes = highest === 6 ? [261.63,329.63,392,523.25,659.25] : [261.63,329.63,392];
    notes.forEach((frequency,i) => {
      const osc = audioContext.createOscillator(); const gain = audioContext.createGain();
      osc.type = 'sine'; osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0,audioContext.currentTime + i * .12);
      gain.gain.linearRampToValueAtTime(.08,audioContext.currentTime + i * .12 + .02);
      gain.gain.exponentialRampToValueAtTime(.001,audioContext.currentTime + i * .12 + .7);
      osc.connect(gain); gain.connect(audioContext.destination);
      osc.start(audioContext.currentTime + i * .12); osc.stop(audioContext.currentTime + i * .12 + .8);
    });
  } catch {}
}
function update() {
  economyUI?.updateBalances();
  cheatUI?.refresh();
  const pool=activePool(state),progress=poolProgress(state,pool),pity=poolPity(state,pool);
  setText('#pool-draws',progress.pulls.toLocaleString('zh-CN'));
  setText('#up-misses',(progress.withoutUpExact?'':'≥ ')+progress.withoutUp.toLocaleString('zh-CN'));
  setText('#up-counter-note',progress.withoutUpExact?'次 · 抽到 UP 后归零':'次 · 旧记录仅能核实此下限');
  setText('#pool-contracts',progress.contracts.toLocaleString('zh-CN'));
  setText('#pity-count',pity);
  setText('#six-rate',(sixRate(pity) * 100).toFixed(2) + '%');
  setWidth('#pity-bar',Math.min(100,pity / 50 * 100) + '%');
  setText('#guarantee-caption',poolFirstGuarantee(state,pool) ? '首次五星及以上保障已达成' : `本池再寻访 ${Math.max(1,10-progress.pulls)} 次内必得五星及以上`);
  const standardUp=pool.upNames[0]||'本期 UP';
  setText('#standard-up-note',progress.withoutUp>=150?`UP 保障已激活：下一次获得六星时必为「${standardUp}」。`:`再累计 ${Math.max(0,150-progress.withoutUp)} 次未出 UP 后，下一次获得六星必为「${standardUp}」。`);
  const operatorCount = Object.keys(state.collection).length;
  setText('#nav-count',String(operatorCount).padStart(2,'0'));
  setText('#lobby-operator-count',operatorCount.toLocaleString('zh-CN'));
  setText('#sound-btn',state.sound ? '♪' : '♩');
  const soundTitle = state.sound ? '关闭音效' : '开启音效';
  const soundBtn = $('#sound-btn');
  if (soundBtn.title !== soundTitle) soundBtn.title = soundTitle;
  if (soundBtn.getAttribute('aria-label') !== soundTitle) soundBtn.setAttribute('aria-label', soundTitle);
  if (soundBtn.getAttribute('aria-pressed') !== String(state.sound)) soundBtn.setAttribute('aria-pressed', String(state.sound));
}
function changeView(view) {
  const inLobby = view === 'lobby';
  settleProduction(state);
  $('#lobby-view').hidden = !inLobby;
  $('#game-sidebar').hidden = inLobby;
  $('#game-shell').hidden = inLobby;
  for (const id of Object.keys(viewTitles)) $(`#${id}-view`).hidden = id !== view;
  document.querySelectorAll('[data-view]').forEach(button => {
    const active = button.dataset.view === view;
    button.classList.toggle('active', active);
    if (button.classList.contains('nav-item')) {
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
  });
  if (!inLobby) {
    const [name, title] = viewTitles[view];
    $('#page-name').textContent = name;
    $('#page-title').innerHTML = `${title}<span class="heading-dot">.</span>`;
  }
  if (view === 'collection') renderCollection();
  if (view === 'history') renderHistory();
  if (view === 'farm') economyUI.renderFarm();
  if (view === 'shop') economyUI.renderShop();
  update();
  $(inLobby ? '#lobby-title' : '#page-title').focus({preventScroll:true});
  const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  window.scrollTo({top:0,behavior});
}
function renderCollection() {
  $('#collection-summary').textContent = `已收集 ${Object.keys(state.collection).length} / ${roster.length} 名干员 · 累计寻访 ${state.total} 次`;
  const entries = roster.filter(item => !activeFilter || item.stars === activeFilter);
  $('#collection-grid').innerHTML = entries.length ? entries.map((item,i) => `<article class="collection-card ${state.collection[item.name]?'':'locked'}" style="--accent:${accent(item.stars)}"><div class="collection-portrait portrait-${i%4}"><img src="${operatorPortrait(item)}" alt="${item.name}的共鸣档案插画"></div><span class="owned">${state.collection[item.name]?`已获得 × ${state.collection[item.name]}`:'尚未相遇'}${item.limited?' · 限定':''}</span><div class="stars">${stars(item.stars)}</div><h3>${item.name}</h3><p>${item.role}</p></article>`).join('') : '<div class="empty-state"><span>◇</span>这一层档案，尚未被点亮<br><small>一星与二星不加入本期卡池，获取概率为 0%。</small></div>';
}
function renderHistory() {
  const counts = [6,5,4,3].map(n => roster.filter(x=>x.stars===n).reduce((sum,x)=>sum+(state.collection[x.name]||0),0));
  $('#history-summary').innerHTML = `<span>累计寻访 <b>${state.total}</b> 次</span>${counts.map((n,i)=>`<span>${6-i} 星 <b>${n}</b></span>`).join('')}`;
  $('#history-list').innerHTML = state.history.length ? state.history.map(x=>`<div class="history-row" style="--accent:${accent(x.stars)}"><span class="number">#${String(x.number).padStart(3,'0')}</span><span class="stars">${stars(x.stars)}</span><strong>${x.name}<small class="history-pool">${POOLS.find(pool=>pool.id===x.poolId)?.name||'对位 · 编译'}</small></strong>${x.isNew?'<span class="new">初次相遇</span>':''}<time>${new Date(x.time).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})}</time></div>`).join('') : '<div class="empty-state"><span>◷</span>档案仍是空白<br><small>开启一次寻访，迎接第一段回响。</small></div>';
}
function applyImportedState(payload) {
  if (busy) throw new Error('寻访进行中，请稍后再导入存档');
  state = restoreState(payload.state);
  const since = state.lastLoginAt || state.farmUpdatedAt || Date.now();
  const offlineMs = Math.max(0, Date.now() - since);
  const earned = settleProduction(state);
  save(); update();
  poolUI.render();
  renderCollection(); renderHistory();
  if (!$('#farm-view').hidden) economyUI.renderFarm();
  if (!$('#shop-view').hidden) economyUI.renderShop();
  pendingResults = null;
  if ($('#result-dialog').open) $('#result-dialog').close();
  return { earned, offlineLabel: offlineMs >= 60000 ? formatDuration(offlineMs) : '' };
}
function showResults() {
  if (!pendingResults) return;
  const results = pendingResults;
  pendingResults = null;
  const highest = Math.max(...results.map(x=>x.stars));
  const single = results.length === 1;
  const exchange = pendingSource === 'exchange';
  $('#result-content').innerHTML = `<div class="result-heading">共鸣已接通<strong>${single?'初次聆听，新的回响':'十次寻访 · 共鸣档案'}</strong>本次获得 ${results.filter(x=>x.isNew).length} 名新干员</div>` + (single ? `<div class="single-result" style="--accent:${accent(results[0].stars)}"><div class="result-portrait"><img src="${operatorPortrait(results[0])}" alt="干员共鸣插画"></div><div>${results[0].isNew?'<div class="single-new">初次相遇</div>':''}<div class="stars">${stars(results[0].stars)}</div><h2>${results[0].name}</h2><p>${results[0].role}${results[0].limited?' · 限定干员':''}</p><p>「${results[0].quote || '新的回响，正从你的指尖开始。'}」</p></div></div>` : `<div class="result-grid">${results.map((x,i)=>`<article class="result-card portrait-${i%4}" style="--accent:${accent(x.stars)};--i:${i}">${x.isNew?'<span class="new-badge">初次相遇</span>':''}<img src="${operatorPortrait(x)}" alt="干员共鸣插画"><div class="result-name"><div class="stars">${stars(x.stars)}</div><h3>${x.name}</h3><div class="result-role">${x.role}${x.limited?' · 限定':''}</div></div></article>`).join('')}</div>`);
  $('#again-btn').textContent = `再次寻访${single?'一次':'十次'} ↗`;
  const rewards=results.reduce((sum,item)=>{if(item.reward)sum[item.reward.currency]+=item.reward.amount;return sum;},{ordinary:0,advanced:0});
  if(rewards.ordinary||rewards.advanced){const notice=document.createElement('p');notice.className='converted-rewards';notice.textContent=`获得干员奖励：${[rewards.ordinary?`普通凭证 +${rewards.ordinary}`:'',rewards.advanced?`高级凭证 +${rewards.advanced}`:''].filter(Boolean).join(' · ')}`;$('#result-content').append(notice);}
  const contracts=results.reduce((sum,item)=>sum+(item.contracts||0),0);
  const upgrades=results.filter(item=>item.acquisitionNumber>=2&&item.acquisitionNumber<=6);
  if(upgrades.length){const notice=document.createElement('p');notice.className='converted-rewards';notice.textContent='工坊产能提升：'+upgrades.map(item=>`${item.name} → ${item.acquisitionNumber}/6（升级 +${(item.acquisitionNumber-1)*5}%）`).join('；');$('#result-content').append(notice);}
  if(contracts){const notice=document.createElement('p');notice.className='converted-rewards';notice.textContent=`本次限定寻访获得 ${contracts} 份寻访数据契约 · 300 份可兑换本池任意六星`;$('#result-content').append(notice);}
  $('#again-btn').textContent += `（${economyUI.costText(drawCost(state,lastCount))}）`;
  $('#again-btn').hidden = exchange;
  $('#result-dialog .result-actions [data-close]').textContent = exchange ? '返回商店' : '返回寻访';
  if(exchange){
    const heading=$('#result-content .result-heading');
    heading.replaceChildren();
    const title=document.createElement('strong');title.textContent='兑换成功 · 新的回响';
    heading.append('契约兑换已完成',title,'已消耗 300 份本池寻访数据契约');
  }
  $('#result-dialog').showModal();
  tone(highest);
  busy = false;
}
function startDraw(count) {
  if (busy) return;
  let results;
  try { results = paidDraw(state,count); }
  catch(error) { save();update();toast(error.message);return; }
  busy = true;
  pendingSource = 'draw';
  lastCount = count;
  if ($('#result-dialog').open) $('#result-dialog').close();
  save(); update();
  pendingResults = results;
  recruitment.start(results);
}
const recruitment = new RecruitmentSequence({ onFinish: showResults, onSound: tone });
economyUI = new EconomyUI({getState:()=>state,save,update,toast,onExchange:item=>{
  busy=true;pendingSource='exchange';pendingResults=[item];
  recruitment.start([item],{revealOnly:true,source:'exchange'});
}});
poolUI = new PoolUI({getState:()=>state,save,update,openRoster:filter=>economyUI.openPool(filter)});
initLobbyPortrait();
document.querySelectorAll('[data-pull]').forEach(button=>button.addEventListener('click',()=>startDraw(Number(button.dataset.pull))));
document.querySelectorAll('[data-view]').forEach(button=>button.addEventListener('click',()=>changeView(button.dataset.view)));
document.querySelectorAll('[data-lobby-view]').forEach(button => button.addEventListener('click', () => changeView(button.dataset.lobbyView)));
document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>button.closest('dialog').close()));
document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();}}));
document.querySelectorAll('[data-filter]').forEach(button=>button.addEventListener('click',()=>{activeFilter=Number(button.dataset.filter);document.querySelectorAll('[data-filter]').forEach(x=>x.classList.toggle('selected',x===button));renderCollection();}));
$('#rules-btn').addEventListener('click',()=>poolUI.openRules());
$('#all-roster-btn').addEventListener('click',()=>economyUI.openPool());
$('#contract-shop-btn').addEventListener('click',()=>{changeView('shop');$('#contract-shop-title').scrollIntoView({behavior:'smooth',block:'start'});});
$('#again-btn').addEventListener('click',()=>startDraw(lastCount));
$('#reset-records-btn').addEventListener('click',()=>{
  if (busy) return;
  $('#reset-form').reset();
  $('#reset-form .reset-confirm').textContent = '确认清空记录';
  $('#reset-dialog').showModal();
});
$('#reset-form').addEventListener('change',()=>{
  const mode = new FormData($('#reset-form')).get('reset-mode');
  $('#reset-form .reset-confirm').textContent = mode === 'all' ? '确认全部重新开始' : '确认清空记录';
});
$('#reset-form').addEventListener('submit',event=>{
  event.preventDefault();
  if (busy) return;
  const mode = new FormData(event.currentTarget).get('reset-mode');
  state = resetProgress(state, mode);
  poolUI.render();
  save(); update(); renderHistory(); renderCollection();
  pendingResults = null;
  $('#result-content').replaceChildren();
  $('#reset-dialog').close();
  toast(mode === 'all' ? '档案已归零，回声重新开始' : '记录已清空，收藏与保底仍在');
});
$('#sound-btn').addEventListener('click',()=>{state.sound=!state.sound;save();update();if(state.sound)tone(3);toast(state.sound?'寻访音效已开启':'寻访音效已关闭');});
poolUI.render();
const lastSeen = state.lastLoginAt || state.farmUpdatedAt || Date.now();
const offlineJade = settleProduction(state);
const offlineMs = Math.max(0, Date.now() - lastSeen);
save();
update();
cheatUI = installCheatPanel({ getState: () => state, save, update, replaceState: applyImportedState });
if(showBackfill)toast(`历史奖励已补发：普通凭证 +${state.rewardBackfill.ordinary}，高级凭证 +${state.rewardBackfill.advanced}${offlineJade?`；工坊产出 ${offlineJade} 合成玉`:''}`);
else if(offlineJade)toast(`欢迎回来。你离线了 ${formatDuration(offlineMs)}，工坊产出 ${offlineJade.toLocaleString('zh-CN')} 合成玉`);
let lastAutosave=Date.now();
setInterval(()=>{
  const earned=settleProduction(state);update();
  if(earned || Date.now()-lastAutosave>=15000){save();lastAutosave=Date.now();}
},1000);
window.addEventListener('pagehide',()=>{settleProduction(state);save();});
document.addEventListener('visibilitychange',()=>{settleProduction(state);save();update();});
window.addEventListener('storage',event=>{
  if(event.key!=='gachamu-v1'||!event.newValue)return;
  try{state=restoreState(JSON.parse(event.newValue));settleProduction(state);poolUI.render();update();if(!$('#farm-view').hidden)economyUI.renderFarm();if(!$('#shop-view').hidden)economyUI.renderShop();}catch{}
});
