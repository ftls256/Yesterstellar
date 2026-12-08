import {enableHorizontalDrag} from './horizontal-drag.js';
import {roster, operatorPortrait} from './gacha.js';
import {breakthroughCount, tokenCount, breakthrough, tokenExchangePlan, exchangeAllTokens} from './progression.js';

export class ProgressionUI {
  constructor({getState, save, update, toast}) {
    Object.assign(this, {getState, save, update, toast});
    this.dialog = document.createElement('dialog');
    this.dialog.className = 'character-dialog';
    document.body.append(this.dialog);
    this.dialog.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.action === 'close') this.dialog.close();
      if (button.dataset.action === 'details') this.openDetails(this.selected);
      if (button.dataset.action === 'breakthrough') this.openBreakthrough();
      if (button.dataset.action === 'confirm') {
        try {
          breakthrough(this.getState(), this.selected.name);
          this.save(); this.update(); this.renderCards(); this.openBreakthrough();
        } catch(error) { this.toast(error.message); }
      }
    });
    this.grid = document.querySelector('#upgrade-grid');
    enableHorizontalDrag(this.grid);
    this.grid.addEventListener('scroll',()=>this.updatePagination(),{passive:true});
    document.querySelector('#upgrade-prev').addEventListener('click',()=>this.movePage(-1));
    document.querySelector('#upgrade-next').addEventListener('click',()=>this.movePage(1));
    this.grid.addEventListener('keydown',event=>{
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();this.movePage(event.key==='ArrowRight'?1:-1);
      }
    });
    this.resizeObserver = new ResizeObserver(()=>{
      this.grid.scrollLeft = (this.page || 0) * this.grid.clientWidth;this.updatePagination();
    });
    this.resizeObserver.observe(this.grid);
    document.querySelector('#upgrade-grid').addEventListener('click', event => {
      const card = event.target.closest('[data-character]');
      if (card) this.openDetails(roster[Number(card.dataset.character)]);
    });
  }
  renderCards() {
    const state = this.getState();
    const owned = roster.filter(item => state.collection[item.name]);
    const page = this.page || 0;
    const pages = [];
    for (let i=0;i<owned.length;i+=10) {
      pages.push(`<div class="upgrade-card-page">${owned.slice(i,i+10).map(item=>`<button class="upgrade-card" data-character="${roster.indexOf(item)}"><img src="${operatorPortrait(item)}" alt="${item.name}" draggable="false"><span class="character-stars">${'★'.repeat(item.stars)}</span><strong>${item.name}</strong><span class="breakthrough-badge" aria-label="突破 ${breakthroughCount(state,item.name)} 次">${breakthroughCount(state,item.name)}</span></button>`).join('')}</div>`);
    }
    this.grid.innerHTML = pages.length ? pages.join('') : '<div class="upgrade-card-page empty-page"><div class="empty-state">尚未获得角色<p><a href="recruitment.html">前往寻访 ↗</a></p></div></div>';
    this.pageCount = Math.max(1,pages.length);
    this.page = Math.min(page,this.pageCount-1);
    this.grid.scrollLeft = this.page*this.grid.clientWidth;
    this.updatePagination();
  }
  movePage(direction) {
    const page = Math.max(0,Math.min(this.pageCount-1,(this.page || 0)+direction));
    this.grid.scrollTo({left:page*this.grid.clientWidth,behavior:'smooth'});
  }
  updatePagination() {
    if (!this.pageCount) return;
    this.page = Math.round(this.grid.scrollLeft / Math.max(1,this.grid.clientWidth));
    document.querySelector('#upgrade-page-status').textContent = `${this.page+1} / ${this.pageCount}`;
    document.querySelector('#upgrade-prev').disabled = this.page === 0;
    document.querySelector('#upgrade-next').disabled = this.page >= this.pageCount-1;
  }

  frame(content) {
    this.dialog.innerHTML = `<button class="character-close" data-action="close" aria-label="关闭角色详情">×</button>${content}`;
    if (!this.dialog.open) this.dialog.showModal();
  }
  openDetails(item) {
    if (!item || !this.getState().collection[item.name]) return;
    this.selected = item;
    this.frame(`<div class="character-layout"><img class="upgrade-detail-art" src="${operatorPortrait(item)}" alt="${item.name}"><div class="character-info"><span>${'★'.repeat(item.stars)}</span><h2>${item.name}</h2><p class="english-name">${item.englishName}</p><div class="character-level">等级 <strong>1</strong></div><button class="breakthrough-entry" data-action="breakthrough">突破 <b>${breakthroughCount(this.getState(),item.name)} / 5</b><span>↗</span></button><h3>技能</h3><div class="skill-slots"><div aria-label="技能空位一"></div><div aria-label="技能空位二"></div><div aria-label="技能空位三"></div></div></div></div>`);
  }
  openBreakthrough() {
    const state = this.getState(), item = this.selected;
    const count = breakthroughCount(state,item.name), tokens = tokenCount(state,item.name);
    this.frame(`<div class="breakthrough-panel"><button class="text-button" data-action="details">← 角色详情</button><h2>${item.name} · 突破</h2><div class="breakthrough-steps" aria-label="已突破 ${count} 次">${Array.from({length:5},(_,i)=>`<span class="${i<count?'complete':''}">${i+1}</span>`).join('')}</div><p>当前突破 ${count} / 5</p><p>持有角色信物 <strong>${tokens}</strong> 枚</p><p>每次突破消耗 1 枚同名角色信物。</p><button class="solid-button" data-action="confirm" ${count===5||tokens<1?'disabled':''}>${count===5?'已满突破':tokens<1?'信物不足':'消耗 1 枚信物 · 突破'}</button></div>`);
  }
}

export class TokenExchangeUI {
  constructor({getState, save, update, toast}) {
    Object.assign(this, {getState, save, update, toast});
    this.dialog = document.createElement('dialog');
    this.dialog.className = 'token-confirm-dialog';
    this.dialog.setAttribute('aria-label','确认批量兑换信物');
    document.body.append(this.dialog);
    document.querySelector('#token-exchange-list').addEventListener('click',event=>{
      if (event.target.closest('[data-token-preview]')) this.openPreview();
    });
    this.dialog.addEventListener('click',event=>{
      if (event.target.closest('[data-cancel-tokens]')) this.dialog.close();
      if (!event.target.closest('[data-confirm-tokens]')) return;
      try {
        const totals = exchangeAllTokens(this.getState(),roster,this.pendingPlan);
        this.save(); this.update(); this.dialog.close(); this.renderExchange();
        this.toast(`已全部兑换，获得普通凭证 ${totals.ordinary} 张、高级凭证 ${totals.advanced} 张`);
      } catch(error) {
        this.dialog.close(); this.renderExchange(); this.toast(error.message);
      }
    });
  }
  summary(plan) {
    const totals = {ordinary:0,advanced:0,quantity:0};
    for (const entry of plan) { totals[entry.currency] += entry.amount; totals.quantity += entry.quantity; }
    return `共 ${totals.quantity} 枚信物，可兑换普通凭证 ${totals.ordinary} 张、高级凭证 ${totals.advanced} 张`;
  }
  openPreview() {
    this.pendingPlan = tokenExchangePlan(this.getState(),roster);
    if (!this.pendingPlan.length) {this.renderExchange();this.toast('暂无可兑换的信物');return;}
    this.dialog.innerHTML = `<div class="dialog-heading"><h2>确认批量兑换信物</h2><button class="close-button" data-cancel-tokens aria-label="取消兑换">×</button></div><div class="token-preview-list">${this.pendingPlan.map(entry=>`<article class="token-exchange-row"><div><strong>${entry.name}</strong><p>${'★'.repeat(entry.stars)} · 信物 × ${entry.quantity}</p></div><b>${entry.amount} ${entry.currency==='ordinary'?'普通':'高级'}凭证</b></article>`).join('')}</div><p class="token-preview-summary">${this.summary(this.pendingPlan)}</p><div class="reset-actions"><button class="text-button" data-cancel-tokens>取消</button><button class="solid-button" data-confirm-tokens>确认全部兑换</button></div>`;
    this.dialog.showModal();
  }
  renderExchange() {
    const plan = tokenExchangePlan(this.getState(),roster);
    const openButton = document.querySelector('#token-exchange-open');
    if (openButton) openButton.disabled = !plan.length;
    document.querySelector('#token-exchange-list').innerHTML = `<p>${plan.length?this.summary(plan):'暂无可兑换的信物，角色突破达到 5 次后可兑换其多余信物。'}</p><button class="solid-button" data-token-preview ${plan.length?'':'disabled'}>批量兑换信物</button>`;
  }
}
