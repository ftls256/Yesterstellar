import {enablePanning} from './panning.js';
import {roster, operatorPortrait} from './gacha.js';
import {MAX_BREAKTHROUGHS, breakthroughCount, tokenCount, breakthrough, tokenExchangePlan, exchangeAllTokens} from './progression.js';

const STAR_PATH = 'M12 2.1l2.98 6.24 6.82.85-4.98 4.7 1.31 6.74L12 17.28l-6.13 3.35 1.31-6.74-4.98-4.7 6.82-.85z';
const starsMarkup = count => `<div class="detail-stars" aria-label="${count} 星">${Array.from({length:count},()=>`<svg class="star-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="${STAR_PATH}"/></svg>`).join('')}</div>`;

export class ProgressionUI {
  constructor({getState, save, update, toast}) {
    Object.assign(this, {getState, save, update, toast});
    this.dialog = document.createElement('dialog');
    this.dialog.className = 'character-screen';
    document.body.append(this.dialog);
    this.dialog.addEventListener('cancel', event=>{ event.preventDefault(); this.closeScreen(); });
    this.dialog.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.action === 'close') this.closeScreen();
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
    this.panning = enablePanning(this.viewport, { axis: 'x' });
    this.resizeObserver = new ResizeObserver(()=>this.updateBoard());
    this.resizeObserver.observe(this.viewport);
    this.grid.addEventListener('click', event => {
      const card = event.target.closest('[data-character]');
      if (card) this.openDetails(roster[Number(card.dataset.character)]);
    });
  }
  // 固定两行铺满视口高度，卡宽按 5:7 推出；横向滚动查看后面的卡。
  updateBoard() {
    if (!this.viewport) return;
    const styles = getComputedStyle(this.grid);
    const gap = parseFloat(styles.columnGap) || 14;
    const padding = (parseFloat(styles.paddingTop) || 0) + (parseFloat(styles.paddingBottom) || 0);
    const height = this.viewport.clientHeight || 800;
    const rowHeight = Math.max(120, (height - padding - gap) / 2);
    const card = Math.round(Math.min(360, Math.max(110, rowHeight * 5 / 7)));
    this.grid.style.setProperty('--card-w', `${card}px`);
    this.updateCentering();
  }
  // 只有卡牌少到撑不满宽度时才需要居中。
  updateCentering() {
    if (!this.viewport) return;
    requestAnimationFrame(() => {
      const board = this.grid.getBoundingClientRect();
      this.grid.classList.toggle('is-centered', board.width <= this.viewport.clientWidth + 1);
    });
  }
  renderCards() {
    const state = this.getState();
    const owned = roster.filter(item => state.collection[item.name]);
    const keep = this.panning?.getOffset() ?? 0;
    this.updateBoard();
    this.grid.classList.toggle('is-empty', !owned.length);
    this.grid.innerHTML = owned.length
      ? owned.map(item => {
        const canBreak = breakthroughCount(state,item.name) < MAX_BREAKTHROUGHS && tokenCount(state,item.name) > 0;
        return `<button class="upgrade-card" data-character="${roster.indexOf(item)}">${canBreak?'<span class="upgrade-dot" aria-label="可突破" title="可突破"></span>':''}<img src="${operatorPortrait(item)}" alt="${item.name}" draggable="false"><span class="character-stars">${'★'.repeat(item.stars)}</span><strong>${item.name}</strong><span class="breakthrough-badge" aria-label="突破 ${breakthroughCount(state,item.name)} 次">${breakthroughCount(state,item.name)}</span></button>`;
      }).join('')
      : '<div class="upgrade-empty">尚未获得角色<p><a href="recruitment.html">前往寻访 ↗</a></p></div>';
    this.updateCentering();
    this.panning?.setOffset(keep);
  }

  frame(content, {fade=false}={}) {
    const wasOpen = this.dialog.open;
    this.dialog.innerHTML = `<div class="screen-black${fade && !wasOpen ? '' : ' is-clear'}"></div><button class="character-close" data-action="close" aria-label="返回卡牌提升">×</button>${content}`;
    if (!wasOpen) {
      this.dialog.showModal();
      if (fade) requestAnimationFrame(()=>this.dialog.querySelector('.screen-black')?.classList.add('is-clear'));
    }
  }
  closeScreen() {
    const black = this.dialog.querySelector('.screen-black');
    if (black) black.classList.remove('is-clear');
    clearTimeout(this.closeTimer);
    this.closeTimer = setTimeout(()=>{ if (this.dialog.open) this.dialog.close(); }, 340);
  }
  openDetails(item) {
    if (!item || !this.getState().collection[item.name]) return;
    this.selected = item;
    this.frame(`<div class="character-layout"><img class="upgrade-detail-art" src="${operatorPortrait(item)}" alt="${item.name}"><div class="character-info">${starsMarkup(item.stars)}<h2>${item.name}</h2><p class="english-name">${item.englishName || item.role}</p><div class="character-level">等级 <strong>1</strong></div><button class="breakthrough-entry" data-action="breakthrough">突破 <b>${breakthroughCount(this.getState(),item.name)} / 5</b><span>↗</span></button><h3>技能</h3><div class="skill-slots"><div aria-label="技能空位一"></div><div aria-label="技能空位二"></div><div aria-label="技能空位三"></div></div></div></div>`, {fade:true});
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
