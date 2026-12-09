import {operatorPortrait} from './gacha.js';
import { RecruitmentFlow, rarityLight } from './recruitment-flow.js';

export class RecruitmentSequence {
  constructor({ onFinish, onSound }) {
    this.onSound = onSound;
    this.dialog = document.createElement('dialog');
    this.dialog.id = 'recruitment-dialog';
    this.dialog.setAttribute('aria-label', '共鸣寻访揭晓');
    this.dialog.innerHTML = `
      <div class="recruit-scene" data-phase="sealed">
        <div class="recruit-grid"></div>
        <div class="seal-scene">
          <div class="seal-interior"></div><div class="seal-core"></div>
          <div class="seal-panel seal-left"><span>共鸣档案</span><i>封存中 / 待接入</i></div>
          <div class="seal-panel seal-right"><span>寻访终端</span><i>解锁新的频率</i></div>
          <div class="seal-track"></div>
          <button class="seal-handle" aria-label="从屏幕顶部向下拉开封印，也可按回车或向下键开启"><span>◇</span><i>⌄</i></button>
          <div class="seal-instruction"><span class="instruction-line"></span><h2>从屏幕最上方向下拉</h2><p>按住顶部光标，向下拉开共鸣封印</p><small>也可聚焦光标，按回车开启 · 向下键逐步拉开</small><b class="seal-progress">00%</b></div>
        </div>
        <div class="burst-scene"><div class="burst-gold"></div><div class="burst-rays"></div><div class="burst-rainbow"></div><div class="burst-ring"></div><p class="burst-caption"></p></div>
        <div class="cards-scene"><div class="cards-heading"><span>共鸣档案 / 已接入</span><h2>新的回响，等待揭晓。</h2><p>点击背面卡牌，聆听下一段旋律。</p></div><div class="card-fan"></div></div>
        <div class="reveal-scene" aria-live="polite"><div class="reveal-halo"></div><div class="reveal-art"></div><div class="reveal-detail"><div class="reveal-stars"></div><div class="reveal-identity"></div></div><div class="reveal-footer"><span class="reveal-counter"></span><button class="reveal-next">揭晓下一张 ↗</button></div></div>
        <div class="recruit-sparks" aria-hidden="true"></div>
        <header class="recruit-top"><span>昨日星河 <i>/</i> 共鸣接入</span><button class="recruit-skip">跳过动画 ↗</button></header>
        <div class="recruit-status" role="status" aria-live="polite"></div>
      </div>`;
    document.body.append(this.dialog);
    this.$ = selector => this.dialog.querySelector(selector);
    this.scene = this.$('.recruit-scene');
    this.flow = new RecruitmentFlow({
      change: flow => this.render(flow),
      finish: () => { this.releaseDrag(); this.dialog.close(); onFinish(); },
      reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    });
    this.dialog.addEventListener('cancel', event => { event.preventDefault(); this.flow.skip(); });
    // 兜底：任何方式意外关闭揭晓弹窗时，也要把这次寻访正常结算，避免卡在 busy 状态。
    this.dialog.addEventListener('close', () => {
      const phase = this.flow.phase;
      if (phase !== 'idle' && phase !== 'done') this.flow.skip();
    });
    this.$('.recruit-skip').addEventListener('click', () => this.flow.skip());
    this.$('.reveal-next').addEventListener('click', () => this.flow.reveal());
    this.$('.card-fan').addEventListener('click', event => { if (event.target.closest('.card-back')) this.flow.reveal(); });
    this.$('.seal-scene').addEventListener('pointerdown', event => this.beginDrag(event));
    this.dialog.addEventListener('pointermove', event => this.moveDrag(event));
    this.dialog.addEventListener('pointerup', () => this.releaseDrag());
    this.dialog.addEventListener('pointercancel', () => this.releaseDrag());
    this.dialog.addEventListener('lostpointercapture', () => { this.drag = null; });
    window.addEventListener('blur', () => this.releaseDrag());
    this.$('.seal-handle').addEventListener('click', event => { if (event.detail === 0) this.flow.drag(1); });
    this.$('.seal-handle').addEventListener('keydown', event => {
      if (['ArrowDown', 'End'].includes(event.key)) { event.preventDefault(); this.flow.drag(event.key === 'End' ? 1 : this.flow.progress + .15); }
    });
  }
  start(results, { revealOnly = false, source = 'draw' } = {}) {
    this.lastPhase = null;
    this.source = source;
    this.dialog.setAttribute('aria-label',source === 'exchange' ? '契约兑换干员揭晓' : '共鸣寻访揭晓');
    this.$('.recruit-top>span').innerHTML = source === 'exchange' ? '昨日星河 <i>/</i> 契约兑换' : '昨日星河 <i>/</i> 共鸣接入';
    this.$('.recruit-sparks').replaceChildren();
    this.$('.card-fan').replaceChildren();
    this.flow.start(results, { revealOnly });
    this.dialog.showModal();
    this.$(revealOnly ? '.recruit-skip' : '.seal-handle').focus({ preventScroll: true });
  }
  beginDrag(event) {
    if (this.flow.phase !== 'sealed' || !event.isPrimary || event.button !== 0) return;
    const rect = this.dialog.getBoundingClientRect();
    if (event.clientY - rect.top > Math.max(100, rect.height * .14) && !event.target.closest('.seal-handle')) return;
    event.preventDefault();
    this.drag = { id: event.pointerId, y: event.clientY, progress: this.flow.progress };
    this.dialog.setPointerCapture(event.pointerId);
    this.scene.classList.add('is-dragging');
  }
  moveDrag(event) {
    if (!this.drag || event.pointerId !== this.drag.id || this.flow.phase !== 'sealed') return;
    const travel = Math.max(1, this.dialog.clientHeight * .64);
    this.flow.drag(this.drag.progress + (event.clientY - this.drag.y) / travel);
    const rect = this.dialog.getBoundingClientRect();
    this.sparks(rect.width / 2, 28 + this.flow.progress * rect.height * .64, 3);
  }
  releaseDrag() {
    const id = this.drag?.id;
    this.drag = null;
    this.scene.classList.remove('is-dragging');
    if (id !== undefined && this.dialog.hasPointerCapture(id)) this.dialog.releasePointerCapture(id);
  }
  sparks(x, y, amount) {
    if (this.flow.reducedMotion) return;
    const container = this.$('.recruit-sparks');
    for (let i = 0; i < amount && container.childElementCount < 90; i++) {
      const spark = document.createElement('i');
      const angle = Math.random() * Math.PI * 2;
      const length = 35 + Math.random() * (amount > 5 ? 260 : 110);
      spark.style.cssText = `left:${x}px;top:${y}px;--dx:${Math.cos(angle) * length}px;--dy:${Math.sin(angle) * length + 50}px;--turn:${Math.random()*220}deg;--life:${350+Math.random()*500}ms`;
      spark.addEventListener('animationend', () => spark.remove(), { once: true });
      container.append(spark);
    }
  }
  render(flow) {
    this.scene.style.setProperty('--pull', flow.progress);
    this.scene.style.setProperty('--pull-y', `${28 + flow.progress * this.dialog.clientHeight * .64}px`);
    this.scene.style.setProperty('--light', rarityLight(flow.highest));
    this.scene.dataset.highest = flow.highest;
    this.$('.seal-progress').textContent = `${String(Math.round(flow.progress * 100)).padStart(2, '0')}%`;
    if (this.lastPhase === flow.phase) return;
    this.lastPhase = flow.phase;
    this.scene.dataset.phase = flow.phase;
    if (flow.phase === 'sealed') this.$('.recruit-status').textContent = '请从屏幕最上方向下拉开封印，也可用键盘开启。';
    if (flow.phase === 'burst') {
      this.releaseDrag();
      this.onSound(flow.highest);
      this.$('.burst-caption').textContent = `最高共鸣 · ${['','','','三星','四星','五星','六星'][flow.highest]}`;
      this.$('.recruit-status').textContent = `封印已开启，本次最高稀有度为${flow.highest}星。`;
      this.sparks(this.dialog.clientWidth / 2, this.dialog.clientHeight / 2, 70);
    }
    if (flow.phase === 'deck') {
      this.$('.card-fan').innerHTML = flow.results.map((_,i) => `<button class="card-back" style="--card-x:${i-(flow.results.length-1)/2};--card-angle:${(i-(flow.results.length-1)/2)*4.8}deg;--card-y:${Math.abs(i-(flow.results.length-1)/2)*5}px;--card-order:${i}" aria-label="揭晓第 1 张卡牌，共 ${flow.results.length} 张"><span class="card-border"></span><span class="card-back-top">共 鸣 档 案</span><span class="card-emblem">◈</span><span class="card-back-bottom">棍 母 计 划</span></button>`).join('');
      const cards = this.$('.card-fan').querySelectorAll('button');
      cards.forEach((card,i) => { card.tabIndex = i === cards.length-1 ? 0 : -1; });
      cards[cards.length-1].focus({ preventScroll: true });
      this.$('.recruit-status').textContent = `${flow.results.length} 张背面卡牌已抵达，点击揭晓第一张。`;
    }
    if (flow.phase === 'stars') {
      const item = flow.results[flow.index];
      const next = this.$('.reveal-next');
      next.disabled = true;
      this.scene.style.setProperty('--card-light', rarityLight(item.stars));
      this.$('.reveal-stars').innerHTML = Array.from({length:item.stars},(_,i)=>`<span style="--star-i:${i}">★</span>`).join('');
      this.$('.reveal-art').innerHTML = `<img src="${operatorPortrait(item)}" alt="待揭晓的干员剪影">`;
      this.$('.reveal-identity').replaceChildren();
      this.$('.reveal-counter').textContent = `${this.source === 'exchange' ? '契约兑换' : '共鸣档案'} / ${String(flow.index+1).padStart(2,'0')} — ${String(flow.results.length).padStart(2,'0')}`;
      const card = this.$('.card-fan').lastElementChild;
      if (card) card.remove();
      this.$('.recruit-status').textContent = `正在揭晓第 ${flow.index+1} 张卡牌，${item.stars}星。`;
    }
    if (flow.phase === 'revealed') {
      const item = flow.results[flow.index];
      const identity = this.$('.reveal-identity');
      const badge = document.createElement('span'); badge.className = 'reveal-badge';
      badge.textContent = item.isNew ? '初次相遇' : '再度共鸣';
      const name = document.createElement('h2'); name.textContent = item.name;
      const role = document.createElement('p'); role.textContent = item.role + (item.limited ? ' · 限定干员' : '');
      const quote = document.createElement('blockquote'); quote.textContent = `「${item.quote || '新的回响，正从你的指尖开始。'}」`;
      identity.append(badge,name,role,quote);
      this.$('.reveal-art img').alt = `${item.name}的干员立绘`;
      const next = this.$('.reveal-next');
      next.disabled = false;
      next.textContent = flow.index === flow.results.length - 1 ? (this.source === 'exchange' ? '查看兑换结果 ↗' : '查看寻访结算 ↗') : `揭晓下一张（剩余 ${flow.results.length-flow.index-1} 张）↗`;
      next.focus({ preventScroll: true });
      this.$('.recruit-status').textContent = `${item.stars}星干员，${item.name}。${flow.index === flow.results.length-1 ? (this.source === 'exchange' ? '点击按钮查看兑换结果。' : '点击按钮查看寻访结算。') : '点击揭晓下一张。'}`;
      this.onSound(item.stars);
    }
  }
}
