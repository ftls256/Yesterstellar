import { roster, CURRENT_POOL, activePool, poolOperators, poolProgress, operatorPortrait } from './gacha.js';
import { productionRate, productionDetails, collaborations, totalRate, deploy, purchase, shopOffers, drawCost, exchangeSixStar } from './economy.js';

const $ = selector => document.querySelector(selector);
const number = value => value.toLocaleString('zh-CN');
const workshopRewards = new Map([
  ['System.out.print()', 6000],
  ['gm[] gm={,}', 60000],
]);
export class EconomyUI {
  constructor({ getState, save, update, toast, onExchange }) {
    Object.assign(this,{getState,save,update,toast,onExchange});
    this.poolFilter = 0;
    $('#staffing-btn').addEventListener('click',()=>this.openStaff());
    const commandInput = $('#workshop-command');
    const commandStatus = $('#workshop-command-status');
    $('#workshop-command-form').addEventListener('submit', event => {
      event.preventDefault();
      const reward = workshopRewards.get(commandInput.value.trim());
      if (reward === undefined) {
        commandStatus.textContent = '指令无效。';
        return;
      }

      const state = this.getState();
      state.jade += reward;
      this.save();
      this.update();
      commandStatus.textContent = `已获得 ${number(reward)} 合成玉，当前余额 ${number(state.jade)}。`;
    });
    $('#deployment-slots').addEventListener('click',event=>{if(event.target.closest('button'))this.openStaff();});
    $('#staff-list').addEventListener('change',event=>{
      const index = Number(event.target.dataset.staff);
      if (!Number.isInteger(index) || !roster[index]) return;
      const name = roster[index].name;
      if (event.target.checked && this.draft.size >= 5) { event.target.checked = false; this.toast('最多可部署 5 名干员'); return; }
      if(event.target.checked)this.draft.add(name);else this.draft.delete(name);
      $('#staff-count').textContent = `${this.draft.size} / 5`;
      this.updateStaffPreview();
    });
    $('#auto-staff-btn').addEventListener('click',()=>{
      this.draft = new Set(this.owned().slice(0,5).map(x=>x.name)); this.renderStaff();
    });
    $('#save-staff-btn').addEventListener('click',()=>{
      try { deploy(this.getState(),[...this.draft]); this.save(); this.update(); this.renderFarm(); $('#staff-dialog').close(); this.toast('编组已更新，工坊重新运转'); }
      catch(error){this.toast(error.message);}
    });
    $('#shop-offers').addEventListener('click',event=>{
      const exchange = event.target.closest('[data-exchange]');
      if(exchange){this.openExchange(Number(exchange.dataset.exchange));return;}
      const button = event.target.closest('[data-buy]'); if(!button)return;
      try { purchase(this.getState(),button.dataset.buy,Number(button.dataset.quantity)); this.save(); this.update(); this.renderShop(); this.toast(`已兑换 ${button.dataset.quantity} 张寻访凭证`); }
      catch(error){this.toast(error.message);}
    });
    $('#confirm-exchange-btn').addEventListener('click',()=>{
      if(!this.exchangeName)return;
      try {
        const item=exchangeSixStar(this.getState(),this.exchangeName);
        this.exchangeName=null;this.save();this.update();this.renderShop();$('#exchange-dialog').close();
        this.onExchange(item);
      } catch(error){this.toast(error.message);}
    });
    $('#exchange-dialog').addEventListener('close',()=>{this.exchangeName=null;});
    document.querySelectorAll('[data-pool-filter]').forEach(button=>button.addEventListener('click',()=>{
      this.poolFilter=Number(button.dataset.poolFilter);this.renderPool();
    }));
  }
  updateBalances() {
    const state = this.getState();
    // 仅在数值变化时写 DOM，避免每秒刷新造成玻璃卡片重绘闪烁。
    const set = (selector,value) => {
      const el = $(selector);
      if (!el) return;
      const next = String(value);
      if (el.textContent !== next) el.textContent = next;
    };
    const rate = totalRate(state);
    const balances = [
      ['#ticket-balance',state.tickets],
      ['#lobby-ticket-balance',state.tickets],
      ['#jade-balance',state.jade],
      ['#lobby-jade-balance',state.jade],
      ['#farm-jade',state.jade],
      ['#ordinary-balance',state.ordinary],
      ['#advanced-balance',state.advanced],
      ['#shop-tickets',state.tickets],
      ['#farm-produced',state.jadeProduced],
      ['#farm-rate',rate],
      ['#lobby-workshop-rate',rate],
    ];
    for (const [selector,value] of balances) set(selector,number(value));
    set('#contract-balance',number(poolProgress(state).contracts));
    const receipt=state.rewardBackfill;
    $('#reward-backfill-notice').hidden=!receipt?.reviewed&&!receipt?.unrecorded&&!receipt?.uncertain;
    if(!$('#reward-backfill-notice').hidden){
      set('#reward-backfill-title',receipt.ordinary||receipt.advanced?'历史凭证奖励已补发':'历史凭证奖励已核对');
      set('#reward-backfill-details',`已核对 ${receipt.reviewed} 条抽卡记录，补发普通凭证 ${number(receipt.ordinary)}、高级凭证 ${number(receipt.advanced)}。已保存领取标记，不会重复补发。${receipt.unrecorded?`另有 ${receipt.unrecorded} 次抽卡记录未留存，无法核算。`:''}${receipt.uncertain?'部分旧记录缺少兑换顺序，按可确认的最低应得奖励补发。':''}`);
    }
    set('#farm-status', state.deployed.length ? `${state.deployed.length} 名干员正在生产` : '等待干员入驻');
    set('#farm-next', rate ? `从零积攒 600 玉约需 ${Math.ceil(600/rate*60)} 分钟` : '部署干员后开始生产');
    for(const [count,selector] of [[1,'#single-cost'],[10,'#ten-cost']]) {
      const cost=drawCost(state,count);
      set(selector,this.costText(cost));
      $(selector).classList.toggle('cost-insufficient',cost.jade>state.jade);
    }
  }
  costText(cost) { return [cost.tickets?`凭证 × ${cost.tickets}`:'',cost.jade?`合成玉 × ${number(cost.jade)}`:''].filter(Boolean).join(' ＋ '); }
  owned() { const state=this.getState();return roster.filter(x=>state.collection[x.name]).sort((a,b)=>productionDetails(b.name,[],state.collection).rate-productionDetails(a.name,[],state.collection).rate); }
  renderFarm() {
    const state=this.getState();this.updateBalances();
    $('#deployment-slots').innerHTML=Array.from({length:5},(_,i)=>{
      const item=roster.find(x=>x.name===state.deployed[i]);
      const details=item?productionDetails(item.name,state.deployed,state.collection):null;
      return item?`<button class="deployment-card"><span class="slot-number">工位 / 0${i+1}</span><img src="${operatorPortrait(item)}" alt=""><span class="deployed-stars">${'★'.repeat(item.stars)}</span><h3>${item.name}</h3><span class="production-level">产能 ${details.level}/6 · 升级 +${details.upgradeBonus}%${details.level===6?' · 已满级':''}</span><strong>${details.rate}<small> 玉 / 小时</small></strong><span class="work-status">${details.bonus?`协作 +${details.bonus}% · 基础 ${details.base}`:'● 正在生产 · 点击更换'}</span></button>`:`<button class="deployment-card empty-slot"><span class="slot-number">工位 / 0${i+1}</span><span class="empty-slot-icon">＋</span><h3>等待入驻</h3><p>选择干员，接入共鸣</p></button>`;
    }).join('');
    $('#collaboration-list').innerHTML=collaborations.map(rule=>{
      const active=rule.members.every(name=>state.deployed.includes(name));
      return `<article class="collaboration-card ${active?'is-active':''}"><div><b>${rule.name}</b><span>${active?'协作已激活':'等待共同部署'}</span></div><p>${rule.members.join(' ＋ ')}</p><strong>双方产速 +${rule.bonus}%</strong></article>`;
    }).join('');
  }
  openStaff() { this.draft=new Set(this.getState().deployed);this.renderStaff();$('#staff-dialog').showModal(); }
  renderStaff() {
    const state=this.getState(),owned=this.owned();
    $('#staff-count').textContent=`${this.draft.size} / 5`;
    $('#auto-staff-btn').disabled=!owned.length;
    $('#staff-list').innerHTML=owned.length?owned.map(item=>{const details=productionDetails(item.name,[],state.collection);return `<label class="staff-option"><input type="checkbox" data-staff="${roster.indexOf(item)}" ${this.draft.has(item.name)?'checked':''}><span><b>${item.name}</b><small>${'★'.repeat(item.stars)} · 基础 ${details.base} 玉 / 小时</small><small class="production-level">产能 ${details.level}/6 · 已获得 ${state.collection[item.name]} 次 · 升级 +${details.upgradeBonus}%${details.level===6?' · 已满级':''}</small><small class="staff-collaboration" data-synergy="${roster.indexOf(item)}"></small></span><strong><span data-effective-rate="${roster.indexOf(item)}">${details.rate}</span><small> 玉 / 小时</small></strong></label>`;}).join(''):'<div class="empty-state"><span>◇</span>工坊还空着<p>使用初始赠送的 20 张寻访凭证，结识第一批干员吧。</p></div>';
    this.updateStaffPreview();
  }
  updateStaffPreview() {
    const names=[...this.draft];
    $('#staff-preview-rate').textContent=number(totalRate({deployed:names,collection:this.getState().collection}));
    document.querySelectorAll('[data-effective-rate]').forEach(node=>{
      const name=roster[Number(node.dataset.effectiveRate)].name;
      const details=productionDetails(name,names,this.getState().collection);
      node.textContent=details.rate;
      const note=document.querySelector(`[data-synergy="${node.dataset.effectiveRate}"]`);
      const rules=collaborations.filter(rule=>rule.members.includes(name));
      note.textContent=rules.map(rule=>`${rule.name}：与「${rule.members.find(x=>x!==name)}」同驻 +${rule.bonus}%${details.active.includes(rule)?'（已激活）':''}`).join('；');
      note.classList.toggle('is-active',details.bonus>0);
    });
  }
  renderShop() {
    const state=this.getState();this.updateBalances();
    for(const offer of shopOffers) $(`#${offer.id}-offers`).innerHTML=`<article class="shop-card ${offer.id}"><span class="eyebrow">${offer.label}兑换</span><div class="shop-ticket" aria-hidden="true">▱</div><h3>寻访凭证 <small>× 1</small></h3><p>把一次机会，握在手里</p><strong>${offer.cost}<small> ${offer.label}</small></strong><div class="shop-buy-actions"><button class="solid-button" data-buy="${offer.id}" data-quantity="1" ${state[offer.currency]<offer.cost?'disabled':''}>兑换 1 张</button><button data-buy="${offer.id}" data-quantity="10" ${state[offer.currency]<offer.cost*10?'disabled':''}>兑换 10 张 · ${offer.cost*10} 凭证</button></div></article>`;
    $('#contract-offers').innerHTML=poolOperators().filter(x=>x.stars===6).map(item=>`<article class="contract-operator">${this.operatorCard(item,roster.indexOf(item))}<div class="contract-exchange-footer"><span>300 <small>寻访数据契约</small></span><button class="solid-button" data-exchange="${roster.indexOf(item)}" ${poolProgress(state).contracts<300?'disabled':''}>兑换干员</button></div></article>`).join('');
  }
  openExchange(index) {
    const item=poolOperators().find(item=>item===roster[index] && item.stars===6);
    if(!item || poolProgress(this.getState()).contracts<300)return;
    this.exchangeName=item.name;
    $('#exchange-preview').innerHTML=this.operatorCard(item,index);
    $('#exchange-dialog').showModal();
  }
  operatorCard(item,index) {
    const owned=Boolean(this.getState().collection[item.name]);
    const up=activePool(this.getState()).upNames.includes(item.name);
    return `<div class="operator-preview"><div class="mini-portrait portrait-${index%4}"><img src="${operatorPortrait(item)}" alt=""></div><div class="operator-info"><span>${'★'.repeat(item.stars)}</span><h3>${item.name}</h3><p>${up?'本期 UP · 概率提升':item.limited?'限定干员':item.role} · ${owned?'已获得':'未获得'}</p></div></div>`;
  }
  openPool(filter=0) { this.poolFilter=filter;this.renderPool();$('#pool-dialog').showModal(); }
  renderPool() {
    document.querySelectorAll('[data-pool-filter]').forEach(x=>x.classList.toggle('selected',Number(x.dataset.poolFilter)===this.poolFilter));
    const pool=activePool(this.getState()),operators=poolOperators(pool);
    const otherSix=operators.filter(x=>x.stars===6&&!pool.upNames.includes(x.name)).length;
    const sixNote=otherSix===0
      ?`六星降临时必定为本期 UP「${pool.upNames.join('、')}」，${pool.upNames.length>1?'两者均分概率':'概率提升'}。`
      :`六星降临时有 50% 的概率与 UP「${pool.upNames[0]}」相遇。`;
    $('#pool-dialog .eyebrow').textContent=pool.name+' / 卡池名单';
    $('#pool-dialog .modal-description').textContent=`共 ${operators.length} 名干员。${sixNote}${pool.limited?'本池每抽获得 1 份寻访数据契约，300 份可兑换本池任意六星。':'本池不发放寻访数据契约，池内六星不可在契约商店兑换。连续 150 抽未出 UP 后，下一次六星必为 UP。'}`;
    $('#pool-list').innerHTML=[6,5,4,3].filter(n=>!this.poolFilter||n===this.poolFilter).map(n=>`<section class="pool-group"><h3>${'★'.repeat(n)} <small>${operators.filter(x=>x.stars===n).length} 名干员</small></h3><div>${operators.filter(x=>x.stars===n).map(item=>`<article class="pool-operator">${this.operatorCard(item,roster.indexOf(item))}</article>`).join('')}</div></section>`).join('');
  }
}
