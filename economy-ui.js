import { roster, CURRENT_POOL, activePool, poolOperators, poolProgress, operatorPortrait } from './gacha.js';
import { enablePanning } from './panning.js';
import { productionRate, productionDetails, collaborations, totalRate, deploy, purchase, shopOffers, drawCost, exchangeSixStar, exchangeSixStarBatch, remainingLimit } from './economy.js';
import { tokenCount } from './progression.js';

const $ = selector => document.querySelector(selector);
const number = value => value.toLocaleString('zh-CN');
export class EconomyUI {
  constructor({ getState, save, update, toast, onExchange }) {
    Object.assign(this,{getState,save,update,toast,onExchange});
    this.poolFilter = 0;
    $('#staffing-btn')?.addEventListener('click',()=>this.openStaff());
    $('#deployment-slots')?.addEventListener('click',event=>{if(event.target.closest('button'))this.openStaff();});
    $('#staff-list')?.addEventListener('change',event=>{
      const index = Number(event.target.dataset.staff);
      if (!Number.isInteger(index) || !roster[index]) return;
      const name = roster[index].name;
      if (event.target.checked && this.draft.size >= 5) { event.target.checked = false; this.toast('最多可部署 5 名干员'); return; }
      if(event.target.checked)this.draft.add(name);else this.draft.delete(name);
      $('#staff-count').textContent = `${this.draft.size} / 5`;
      this.updateStaffPreview();
    });
    $('#auto-staff-btn')?.addEventListener('click',()=>{
      this.draft = new Set(this.owned().slice(0,5).map(x=>x.name)); this.renderStaff();
    });
    $('#save-staff-btn')?.addEventListener('click',()=>{
      try { deploy(this.getState(),[...this.draft]); this.save(); this.update(); this.renderFarm(); $('#staff-dialog').close(); this.toast('编组已更新，工坊重新运转'); }
      catch(error){this.toast(error.message);}
    });
    $('#shop-offers')?.addEventListener('click',event=>{
      const exchange = event.target.closest('[data-exchange]');
      if(exchange){this.openExchange(Number(exchange.dataset.exchange));return;}
      const operator = event.target.closest('[data-purchase-operator]');
      if(operator){this.openOperatorPurchase(operator.dataset.purchaseOperator);return;}
      const button = event.target.closest('[data-purchase]');
      if(button) this.openPurchase(button.dataset.purchase);
    });
    $('#purchase-dialog')?.addEventListener('close',()=>{this.purchase=null;});
    this.contractPan = enablePanning($('#contract-offers'), { axis: 'x' });
    $('#purchase-min')?.addEventListener('click',()=>this.setQuantity(1));
    $('#purchase-max')?.addEventListener('click',()=>this.setQuantity(this.purchaseMax()));
    $('#purchase-dec')?.addEventListener('click',()=>this.setQuantity(this.quantity-1));
    $('#purchase-inc')?.addEventListener('click',()=>this.setQuantity(this.quantity+1));
    $('#purchase-confirm')?.addEventListener('click',()=>this.confirmPurchase());
    $('#confirm-exchange-btn')?.addEventListener('click',()=>{
      if(!this.exchangeName)return;
      try {
        const item=exchangeSixStar(this.getState(),this.exchangeName);
        this.exchangeName=null;this.save();this.update();this.renderShop();$('#exchange-dialog').close();
        this.onExchange(item);
      } catch(error){this.toast(error.message);}
    });
    $('#exchange-dialog')?.addEventListener('close',()=>{this.exchangeName=null;});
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
    for(const [selector,value] of [['#ticket-balance',state.tickets],['#jade-balance',state.jade],['#farm-jade',state.jade],['#ordinary-balance',state.ordinary],['#advanced-balance',state.advanced],['#shop-tickets',state.tickets],['#farm-produced',state.jadeProduced],['#farm-rate',totalRate(state)]]) set(selector,number(value));
    set('#contract-balance',number(poolProgress(state).contracts));
    const receipt=state.rewardBackfill;
    const notice = $('#reward-backfill-notice');
    if (notice) notice.hidden=!receipt?.reviewed&&!receipt?.unrecorded&&!receipt?.uncertain;
    if(notice && !notice.hidden){
      set('#reward-backfill-title',receipt.ordinary||receipt.advanced?'历史凭证奖励已补发':'历史凭证奖励已核对');
      set('#reward-backfill-details',`已核对 ${receipt.reviewed} 条抽卡记录，补发普通凭证 ${number(receipt.ordinary)}、高级凭证 ${number(receipt.advanced)}。已保存领取标记，不会重复补发。${receipt.unrecorded?`另有 ${receipt.unrecorded} 次抽卡记录未留存，无法核算。`:''}${receipt.uncertain?'部分旧记录缺少兑换顺序，按可确认的最低应得奖励补发。':''}`);
    }
    set('#farm-status', state.deployed.length ? `${state.deployed.length} 名干员正在生产` : '等待干员入驻');
    const rate = totalRate(state);
    set('#farm-next', rate ? `从零积攒 600 玉约需 ${Math.ceil(600/rate*60)} 分钟` : '部署干员后开始生产');
    for(const [count,selector] of [[1,'#single-cost'],[10,'#ten-cost']]) {
      const cost=drawCost(state,count);
      set(selector,this.costText(cost));
      $(selector)?.classList.toggle('cost-insufficient',cost.jade>state.jade);
    }
  }
  costText(cost) { return [cost.tickets?`凭证 × ${cost.tickets}`:'',cost.jade?`合成玉 × ${number(cost.jade)}`:''].filter(Boolean).join(' ＋ '); }
  owned() { const state=this.getState();return roster.filter(x=>state.collection[x.name]).sort((a,b)=>productionDetails(b.name,[],state.collection,state.breakthroughs).rate-productionDetails(a.name,[],state.collection,state.breakthroughs).rate); }
  renderFarm() {
    const state=this.getState();this.updateBalances();
    $('#deployment-slots').innerHTML=Array.from({length:5},(_,i)=>{
      const item=roster.find(x=>x.name===state.deployed[i]);
      const details=item?productionDetails(item.name,state.deployed,state.collection,state.breakthroughs):null;
      return item?`<button class="deployment-card"><span class="slot-number">工位 / 0${i+1}</span><img src="${operatorPortrait(item)}" alt=""><span class="deployed-stars">${'★'.repeat(item.stars)}</span><h3>${item.name}</h3><span class="production-level">突破 ${details.level}/5 · 加成 +${details.upgradeBonus}%${details.level===5?' · 已满突破':''}</span><strong>${details.rate}<small> 玉 / 小时</small></strong><span class="work-status">${details.bonus?`协作 +${details.bonus}% · 基础 ${details.base}`:'● 正在生产 · 点击更换'}</span></button>`:`<button class="deployment-card empty-slot"><span class="slot-number">工位 / 0${i+1}</span><span class="empty-slot-icon">＋</span><h3>等待入驻</h3><p>选择干员，接入共鸣</p></button>`;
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
    $('#staff-list').innerHTML=owned.length?owned.map(item=>{const details=productionDetails(item.name,[],state.collection,state.breakthroughs);return `<label class="staff-option"><input type="checkbox" data-staff="${roster.indexOf(item)}" ${this.draft.has(item.name)?'checked':''}><span><b>${item.name}</b><small>${'★'.repeat(item.stars)} · 基础 ${details.base} 玉 / 小时</small><small class="production-level">突破 ${details.level}/5 · 加成 +${details.upgradeBonus}% · 信物 ${tokenCount(state,item.name)}${details.level===5?' · 已满突破':''}</small><small class="staff-collaboration" data-synergy="${roster.indexOf(item)}"></small></span><strong><span data-effective-rate="${roster.indexOf(item)}">${details.rate}</span><small> 玉 / 小时</small></strong></label>`;}).join(''):'<div class="empty-state"><span>◇</span>工坊还空着<p>使用初始赠送的 20 张寻访凭证，结识第一批干员吧。</p></div>';
    this.updateStaffPreview();
  }
  updateStaffPreview() {
    const names=[...this.draft];
    $('#staff-preview-rate').textContent=number(totalRate({deployed:names,collection:this.getState().collection,breakthroughs:this.getState().breakthroughs}));
    document.querySelectorAll('[data-effective-rate]').forEach(node=>{
      const name=roster[Number(node.dataset.effectiveRate)].name;
      const details=productionDetails(name,names,this.getState().collection,this.getState().breakthroughs);
      node.textContent=details.rate;
      const note=document.querySelector(`[data-synergy="${node.dataset.effectiveRate}"]`);
      const rules=collaborations.filter(rule=>rule.members.includes(name));
      note.textContent=rules.map(rule=>`${rule.name}：与「${rule.members.find(x=>x!==name)}」同驻 +${rule.bonus}%${details.active.includes(rule)?'（已激活）':''}`).join('；');
      note.classList.toggle('is-active',details.bonus>0);
    });
  }
  beginPurchase(deal) {
    this.purchase = deal;
    this.quantity = 1;
    const isOperator = deal.kind === 'operator';
    $('#purchase-title').textContent = isOperator ? deal.item.name : deal.offer.name;
    $('#purchase-art').innerHTML = isOperator
      ? `<img class="purchase-portrait" src="${operatorPortrait(deal.item)}" alt="${deal.item.name}立绘">`
      : `<div class="shop-ticket purchase-ticket"><span class="shop-ticket-art"><span class="shop-ticket-glyph"></span><span class="shop-ticket-count">×${deal.offer.tickets || 1}</span></span></div>`;
    this.renderPurchase();
    $('#purchase-dialog').showModal();
  }
  openPurchase(id) {
    const offer = shopOffers.find(x=>x.id===id);
    if(!offer) return;
    this.beginPurchase({kind:'ticket', offer, cost:offer.cost, currency:offer.currency, icon:'▱'});
  }
  openOperatorPurchase(name) {
    const item = poolOperators().find(x=>x.name===name && x.stars===6);
    if(!item) return;
    this.beginPurchase({kind:'operator', item, cost:300, currency:'contract', icon:'▣'});
  }
  purchaseBalance() {
    if(!this.purchase) return 0;
    if(this.purchase.kind === 'operator') return poolProgress(this.getState()).contracts;
    return this.getState()[this.purchase.currency] || 0;
  }
  purchaseMax() {
    if(!this.purchase) return 1;
    const balance = this.purchaseBalance();
    const deal = this.purchase;
    const limit = deal.kind === 'ticket' ? remainingLimit(this.getState(), deal.offer) : Infinity;
    const affordable = Math.floor(balance / deal.cost);
    const cap = Math.min(affordable, limit);
    return Math.max(limit > 0 ? 1 : 0, cap);
  }
  setQuantity(value) {
    if(!this.purchase) return;
    const max = this.purchaseMax();
    if (max < 1) return;
    const next = Math.max(1, Math.min(max, Math.floor(value) || 1));
    if(next === this.quantity) return;
    this.quantity = next;
    this.renderPurchase();
  }
  renderPurchase() {
    const deal = this.purchase;
    if(!deal) return;
    const balance = this.purchaseBalance();
    const max = this.purchaseMax();
    const qty = this.quantity;
    const total = deal.cost * qty;
    const cannotAffordOne = balance < deal.cost;
    const noMore = qty >= max || cannotAffordOne || max < 1;
    $('#purchase-count').textContent = qty;
    $('#purchase-total').innerHTML = `<span class="currency-icon ${deal.currency}" aria-hidden="true">${deal.icon}</span><b>${total.toLocaleString('zh-CN')}</b>`;
    const limitNode = $('#purchase-limit');
    if (limitNode) {
      if (deal.kind === 'ticket' && deal.offer.limit) {
        limitNode.hidden = false;
        limitNode.textContent = `限购 ${remainingLimit(this.getState(), deal.offer)} 份`;
      } else {
        limitNode.hidden = true;
      }
    }
    $('#purchase-dec').disabled = qty <= 1 || cannotAffordOne;
    $('#purchase-min').disabled = qty <= 1 || cannotAffordOne;
    $('#purchase-inc').disabled = noMore;
    $('#purchase-max').disabled = noMore;
    $('#purchase-error').hidden = true;
  }
  confirmPurchase() {
    const deal = this.purchase;
    if(!deal) return;
    const total = deal.cost * this.quantity;
    if(this.purchaseBalance() < total) { $('#purchase-error').hidden = false; return; }
    try {
      if(deal.kind === 'operator') {
        const count = this.quantity;
        const acquired = exchangeSixStarBatch(this.getState(), deal.item.name, undefined, undefined, count);
        this.save(); this.update(); this.renderShop();
        $('#purchase-dialog').close();
        this.onExchange?.(acquired);
        return;
      }
      purchase(this.getState(), deal.offer.id, this.quantity);
      const count = this.quantity;
      const gained = count * (deal.offer.tickets || 1);
      this.save(); this.update(); this.renderShop();
      $('#purchase-dialog').close();
      this.toast(`已兑换 ${gained} 张寻访凭证`);
    } catch(error) { this.toast(error.message); }
  }
  renderShop() {
    const state=this.getState();this.updateBalances();
    for (const currency of ['ordinary','advanced']) {
      const offers = shopOffers.filter(offer=>offer.currency===currency).sort((a,b)=>{
        const aOut = Boolean(a.limit) && remainingLimit(state, a) <= 0;
        const bOut = Boolean(b.limit) && remainingLimit(state, b) <= 0;
        return Number(aOut) - Number(bOut);
      });
      $(`#${currency}-offers`).innerHTML = offers.map(offer=>{
        const remaining = remainingLimit(state, offer);
        const soldOut = Boolean(offer.limit) && remaining <= 0;
        const limitMarkup = offer.limit ? `<span class="shop-limit">${soldOut ? '已售罄' : `限购 ${remaining} 份`}</span>` : '';
        return `<article class="shop-card ${offer.id}${soldOut ? ' is-soldout' : ''}"><span class="shop-soldout-mask" aria-hidden="true"${soldOut ? '' : ' hidden'}></span><h3>${offer.name}</h3><div class="shop-ticket" aria-hidden="true"><span class="shop-ticket-art"><span class="shop-ticket-glyph"></span><span class="shop-ticket-count">×${offer.tickets || 1}</span></span></div>${limitMarkup}<button class="shop-buy" type="button" data-purchase="${offer.id}" ${soldOut ? 'disabled' : ''}><span class="currency-icon ${offer.currency}" aria-hidden="true">▱</span><b>${offer.cost}</b></button></article>`;
      }).join('');
    }
    const track = $('#contract-offers .contract-track');
    if (track) {
      track.innerHTML = poolOperators().filter(x=>x.stars===6).map(item=>`<article class="shop-card contract-card"><h3>${item.name}</h3><div class="shop-ticket contract-art"><img src="${operatorPortrait(item)}" alt="${item.name}立绘"></div><button class="shop-buy" type="button" data-purchase-operator="${item.name}"><span class="currency-icon contract" aria-hidden="true">▣</span><b>300</b></button></article>`).join('');
      this.contractPan?.refresh();
    }
  }
  openExchange(index) {
    const item=poolOperators().find(item=>item===roster[index] && item.stars===6);
    if(!item || poolProgress(this.getState()).contracts<300)return;
    this.exchangeName=item.name;
    $('#exchange-preview').innerHTML=this.operatorCard(item,index);
    $('#exchange-dialog').showModal();
  }
  operatorCard(item,index,mask=false) {
    const owned=Boolean(this.getState().collection[item.name]);
    const up=activePool(this.getState()).upNames.includes(item.name);
    // 图鉴里未获得的干员只显示问号剪影，不暴露名字、职业与立绘。
    if (mask && !owned) {
      return `<div class="operator-preview is-locked"><div class="mini-portrait portrait-${index%4} is-locked" aria-hidden="true"><span>？</span></div><div class="operator-info"><span>${'★'.repeat(item.stars)}</span><h3>？？？</h3><p>尚未获得</p></div></div>`;
    }
    return `<div class="operator-preview"><div class="mini-portrait portrait-${index%4}"><img src="${operatorPortrait(item)}" alt=""></div><div class="operator-info"><span>${'★'.repeat(item.stars)}</span><h3>${item.name}</h3><p>${up?'本期 UP · 概率提升':item.role} · ${owned?'已获得':'未获得'}</p></div></div>`;
  }
  openPool(filter=0) { this.poolFilter=filter;this.renderPool();$('#pool-dialog').showModal(); }
  renderPool() {
    document.querySelectorAll('[data-pool-filter]').forEach(x=>x.classList.toggle('selected',Number(x.dataset.poolFilter)===this.poolFilter));
    const pool=activePool(this.getState()),operators=poolOperators(pool);
    const six=operators.filter(x=>x.stars===6);
    const sixNote=pool.upNames.length
      ?`六星降临时有 50% 的概率与 UP「${pool.upNames[0]}」相遇。`
      :`本期共 ${six.length} 名六星，获得六星时均分概率。`;
    $('#pool-dialog .eyebrow').textContent=pool.name+' / 卡池名单';
    $('#pool-dialog .modal-description').textContent=`共 ${operators.length} 名干员。${sixNote}${pool.limited||pool.contracts?'本池每抽获得 1 份寻访数据契约，300 份可兑换本池任意六星。':'本池不发放寻访数据契约。'}`;
    $('#pool-list').innerHTML=[6,5,4,3].filter(n=>!this.poolFilter||n===this.poolFilter).map(n=>`<section class="pool-group"><h3>${'★'.repeat(n)} <small>${operators.filter(x=>x.stars===n).length} 名干员</small></h3><div>${operators.filter(x=>x.stars===n).map(item=>`<article class="pool-operator">${this.operatorCard(item,roster.indexOf(item),true)}</article>`).join('')}</div></section>`).join('');
  }
}
