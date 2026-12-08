import {enablePanning} from './panning.js';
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
    this.viewport = document.querySelector('#upgrade-viewport');
    this.grid = document.querySelector('#upgrade-grid');
    enablePanning(this.viewport);
    this.resizeObserver = new ResizeObserver(()=>this.updateBoard());
    this.resizeObserver.observe(this.viewport);
    this.grid.addEventListener('click', event => {
      const card = event.target.closest('[data-character]');
      if (card) this.openDetails(roster[Number(card.dataset.character)]);
    });
  }
  // 视口里大致排 5 列，整块棋盘比视口更大，靠拖动平移而不是分页。
  updateBoard(count = null) {
    if (!this.viewport) return;
    const width = this.viewport.clientWidth || 1200;
    const height = this.viewport.clientHeight || 800;
    const short = height < 520;
    const card = Math.round(Math.min(short ? 150 : 260, Math.max(short ? 112 : 150, width * (short ? 0.16 : 0.19))));
    const total = count ?? this.grid.querySelectorAll('.upgrade-card').length;
    const maxColumns = Math.max(3, Math.min(8, Math.round(width / card) + 1));
    const columns = total > 0 ? Math.max(1, Math.min(maxColumns, total)) : 1;
    this.grid.style.setProperty('--card-w', `${card}px`);
    this.grid.style.setProperty('--cols', columns);
    this.updateCentering();
  }
  // 棋盘比视口小时居中，比视口大时贴左上角，避免居中把左侧内容挤出可视区。
  updateCentering() {
    if (!this.viewport) return;
    requestAnimationFrame(() => {
      const board = this.grid.getBoundingClientRect();
      const fits = board.width <= this.viewport.clientWidth + 1 && board.height <= this.viewport.clientHeight + 1;
      this.grid.classList.toggle('is-centered', fits);
    });
  }
  renderCards() {
    const state = this.getState();
    const owned = roster.filter(item => state.collection[item.name]);
    const keep = this.viewport ? {left: this.viewport.scrollLeft, top: this.viewport.scrollTop} : null;
    this.updateBoard(owned.length);
    this.grid.classList.toggle('is-empty', !owned.length);
    this.grid.innerHTML = owned.length
      ? owned.map(item => `<button class="upgrade-card" data-character="${roster.indexOf(item)}"><img src="${operatorPortrait(item)}" alt="${item.name}" draggable="false"><span class="character-stars">${'★'.repeat(item.stars)}</span><strong>${item.name}</strong><span class="breakthrough-badge" aria-label="突破 ${breakthroughCount(state,item.name)} 次">${breakthroughCount(state,item.name)}</span></button>`).join('')
      : '<div class="upgrade-empty">尚未获得角色<p><a href="recruitment.html">前往寻访 ↗</a></p></div>';
    this.updateCentering();
    if (keep && this.viewport) {
      this.viewport.scrollLeft = keep.left;
      this.viewport.scrollTop = keep.top;
    }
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
