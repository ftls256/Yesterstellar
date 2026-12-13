import {enablePanning} from './panning.js';
import {roster, operatorPortrait} from './gacha.js';
import {avatarMarkup} from './player.js';
import {MAX_BREAKTHROUGHS, breakthroughCount, tokenCount, breakthrough, tokenExchangePlan, exchangeAllTokens} from './progression.js';

const STAR_PATH = 'M12 2.1l2.98 6.24 6.82.85-4.98 4.7 1.31 6.74L12 17.28l-6.13 3.35 1.31-6.74-4.98-4.7 6.82-.85z';
const starsMarkup = count => `<div class="detail-stars" aria-label="${count} 星">${Array.from({length:count},()=>`<svg class="star-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="${STAR_PATH}"/></svg>`).join('')}</div>`;

const ZOOM_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.3"/><path d="M15.2 15.2 21 21"/><path d="M8 10.5h5M10.5 8v5"/></svg>';
const SHIRT_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3 4.8 5.2 3 9l3 1.8.9-.6V21h10.2V10.2l.9.6L21 9l-1.8-3.8L15 3a4.2 4.2 0 0 1-6 0Z"/></svg>';
const CHEVRON_LEFT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5-7 7 7 7"/></svg>';
const CHEVRON_RIGHT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 5 7 7-7 7"/></svg>';
const artworksFor = item => {
  const list = [{key:'default',label:'默认',src:operatorPortrait(item)}];
  if (item.awakenedPortrait) list.push({key:'awakened',label:'觉醒',src:item.awakenedPortrait});
  return list;
};

export class ProgressionUI {
  constructor({getState, save, update, toast}) {
    Object.assign(this, {getState, save, update, toast});
    this.dialog = document.createElement('dialog');
    this.dialog.className = 'character-screen';
    document.body.append(this.dialog);
    this.listFade = document.createElement('div');
    this.listFade.className = 'screen-list-fade';
    document.body.append(this.listFade);
    this.dialog.addEventListener('cancel', event=>{ event.preventDefault(); if (this.mode === 'detail') this.closeScreen(); });
    this.dialog.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.action === 'close') this.closeScreen();
      if (button.dataset.action === 'details') this.openDetails(this.selected);
      if (button.dataset.action === 'breakthrough') this.openBreakthrough();
      if (button.dataset.action === 'gallery') this.openGallery();
      if (button.dataset.action === 'gallery-prev') this.stepGallery(-1);
      if (button.dataset.action === 'gallery-next') this.stepGallery(1);
      if (button.dataset.action === 'gallery-immersive') this.openImmersive(this.galleryArtworks?.[this.galleryIndex]);
      if (button.dataset.action === 'exit-immersive') this.openGallery(this.galleryIndex);
      if (button.dataset.action === 'confirm') {
        try {
          breakthrough(this.getState(), this.selected.name);
          const count = breakthroughCount(this.getState(), this.selected.name);
          this.save(); this.update(); this.renderCards();
          this.refreshBreakthrough(count - 1);
        } catch(error) { this.toast(error.message); }
      }
    });
    this.viewport = document.querySelector('#upgrade-viewport');
    this.grid = document.querySelector('#upgrade-grid');
    this.panning = enablePanning(this.viewport, { axis: 'x' });
    window.addEventListener('resize', ()=>{ if (this.dialog.open && this.mode === 'gallery') this.layoutGallery(false); });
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
  // 卡牌不足一屏时也保持左对齐。
  updateCentering() {
    this.grid.classList.remove('is-centered');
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

  setContent(content, {fade=false}={}) {
    const wasOpen = this.dialog.open;
    this.dialog.innerHTML = `<div class="screen-black${fade ? '' : ' is-clear'}"></div>${content}`;
    this.fitArt();
    if (!wasOpen) {
      this.listFade.classList.add('is-active');
      clearTimeout(this.openTimer);
      this.openTimer = setTimeout(()=>{
        this.dialog.showModal();
        requestAnimationFrame(()=>{
          this.listFade.classList.remove('is-active');
          if (fade) this.dialog.querySelector('.screen-black')?.classList.add('is-clear');
        });
      }, 110);
    } else if (fade) {
      requestAnimationFrame(()=>this.dialog.querySelector('.screen-black')?.classList.add('is-clear'));
    }
  }
  changeContent(content, done) {
    if (!this.dialog.open) { this.setContent(content, {fade:true}); requestAnimationFrame(()=>done?.()); return; }
    const black = this.dialog.querySelector('.screen-black');
    if (!black) { this.setContent(content, {fade:true}); requestAnimationFrame(()=>done?.()); return; }
    black.classList.remove('is-clear');
    clearTimeout(this.pageTimer);
    this.pageTimer = setTimeout(()=>{
      if (!this.dialog.open) return;
      this.setContent(content, {fade:true});
      requestAnimationFrame(()=>done?.());
    }, 130);
  }
  fitArt() {
    requestAnimationFrame(()=>{
      const art = this.dialog.querySelector('.character-art');
      const img = art?.querySelector('.upgrade-detail-art');
      if (!art || !img) return;
      const apply = ()=>{
        if (!img.naturalWidth || !img.naturalHeight) return;
        art.classList.toggle('is-narrow', img.naturalWidth / img.naturalHeight < .85);
      };
      if (img.complete) apply();
      else img.addEventListener('load', apply, {once:true});
    });
  }
  closeScreen() {
    const black = this.dialog.querySelector('.screen-black');
    if (black) black.classList.remove('is-clear');
    this.listFade.classList.add('is-active');
    clearTimeout(this.closeTimer);
    this.closeTimer = setTimeout(()=>{
      if (this.dialog.open) this.dialog.close();
      requestAnimationFrame(()=>this.listFade.classList.remove('is-active'));
    }, 200);
  }
  detailMarkup(item) {
    const count = breakthroughCount(this.getState(),item.name);
    return `<button class="character-close" data-action="close" aria-label="返回卡牌提升">×</button>
      <div class="character-layout">
        <div class="character-art"><img class="upgrade-detail-art" src="${operatorPortrait(item)}" alt="${item.name}" draggable="false"></div>
        <div class="character-shade"></div>
        <div class="character-info">${starsMarkup(item.stars)}<h2>${item.name}</h2><p class="english-name">${item.englishName || item.role}</p><div class="character-meta"><div class="meta-stat level-stat"><span>等级</span><strong>1</strong><i class="meta-plus" aria-hidden="true">+</i></div><button class="meta-stat breakthrough-entry" data-action="breakthrough" ${count >= 5 ? 'disabled aria-disabled="true"' : ''}><span>突破</span><strong>${count}</strong><i class="meta-plus${count >= 5 ? ' is-disabled' : ''}" aria-hidden="true">+</i></button></div><h3>技能</h3><div class="skill-slots"><div aria-label="技能空位一"></div><div aria-label="技能空位二"></div><div aria-label="技能空位三"></div></div></div>
        <button class="art-zoom" data-action="gallery" aria-label="预览角色立绘">${SHIRT_ICON}</button>
      </div>`;
  }
  openDetails(item) {
    if (!item || !this.getState().collection[item.name]) return;
    this.selected = item;
    this.mode = 'detail';
    const markup = this.detailMarkup(item);
    if (this.dialog.open) this.changeContent(markup);
    else this.setContent(markup, {fade:true});
  }
  breakthroughMarkup(justCompleted = null) {
    const state = this.getState(), item = this.selected;
    const count = breakthroughCount(state,item.name), tokens = tokenCount(state,item.name);
    const disabled = count === 5 || tokens < 1;
    const label = count === 5 ? '已满突破' : tokens < 1 ? '信物不足' : '消耗 1 枚信物 · 突破';
    return `<button class="page-back" data-action="details">←返回</button>
      <div class="character-layout breakthrough-layout">
        <div class="character-art"><img class="upgrade-detail-art" src="${operatorPortrait(item)}" alt="${item.name}" draggable="false"></div>
        <div class="character-shade"></div>
        <div class="breakthrough-head">${starsMarkup(item.stars)}<h2>${item.name}</h2><p class="english-name">${item.englishName || item.role}</p></div>
        <div class="breakthrough-token"><span class="token-thumb">${avatarMarkup(item.name)}</span><div><strong>角色信物</strong><small>持有 ${tokens} 枚</small></div></div>
        <div class="breakthrough-actions"><div class="breakthrough-steps" aria-label="已突破 ${count} 次">${Array.from({length:5},(_,i)=>`<span class="${i<count?'complete':''}${i===justCompleted?' just-completed':''}">${i+1}</span>`).join('')}</div><button class="solid-button" data-action="confirm" ${disabled?'disabled':''}>${label}</button></div>
        ${count === 5 ? '<div class="breakthrough-flash" aria-hidden="true"></div><div class="breakthrough-max" aria-hidden="true">MAX</div><p class="breakthrough-max-note">角色「' + item.name + '」已到达满突破</p>' : ''}
      </div>`;
  }
  openBreakthrough() {
    if (!this.selected) return;
    this.mode = 'breakthrough';
    const count = breakthroughCount(this.getState(), this.selected.name);
    this.changeContent(this.breakthroughMarkup());
    if (count >= 5) this.queueMaxAnimation();
  }
  refreshBreakthrough(justCompleted = null) {
    if (!this.selected) return;
    this.mode = 'breakthrough';
    const count = breakthroughCount(this.getState(), this.selected.name);
    this.setContent(this.breakthroughMarkup(justCompleted), {fade:false});
    if (count >= 5) this.queueMaxAnimation();
  }
  queueMaxAnimation() {
    clearTimeout(this.maxTimer);
    this.maxTimer = setTimeout(()=>this.playMaxAnimation(), 480);
  }
  playMaxAnimation() {
    if (!this.dialog.open) return;
    const token = this.dialog.querySelector('.breakthrough-token');
    const actions = this.dialog.querySelector('.breakthrough-actions');
    const flash = this.dialog.querySelector('.breakthrough-flash');
    const max = this.dialog.querySelector('.breakthrough-max');
    const note = this.dialog.querySelector('.breakthrough-max-note');
    if (!token || !actions || !flash || !max || !note) return;
    const english = this.dialog.querySelector('.breakthrough-head .english-name');
    if (english) {
      const top = english.getBoundingClientRect().bottom;
      const bottom = note.getBoundingClientRect().top;
      max.style.top = `${Math.round(top + (bottom - top) / 2) - 30}px`;
    }
    token.classList.add('is-cleared');
    actions.classList.add('is-cleared');
    clearTimeout(this.flashTimer);
    clearTimeout(this.maxTimer);
    clearTimeout(this.noteTimer);
    this.flashTimer = setTimeout(()=>flash.classList.add('is-active'), 320);
    this.maxTimer = setTimeout(()=>max.classList.add('is-entered'), 430);
    this.noteTimer = setTimeout(()=>note.classList.add('is-visible'), 1600);
  }
  galleryMarkup() {
    const item = this.selected;
    const count = this.galleryArtworks.length;
    const slides = this.galleryArtworks.map((artwork,index)=>`<img class="gallery-image" data-gallery-slide="${index}" src="${artwork.src}" alt="${item.name} · ${artwork.label}" draggable="false">`).join('');
    return `<button class="page-back" data-action="details">←返回</button>
      <h2 class="gallery-title">${item.name}（${this.galleryArtworks[this.galleryIndex].label}）</h2>
      <div class="gallery-stage"><div class="gallery-track">${slides}</div><div class="gallery-mask left" aria-hidden="true"></div><div class="gallery-mask right" aria-hidden="true"></div></div>
      <button class="gallery-arrow prev" data-action="gallery-prev" aria-label="上一张立绘" ${this.galleryIndex <= 0 ? 'disabled' : ''}>${CHEVRON_LEFT}</button>
      <button class="gallery-arrow next" data-action="gallery-next" aria-label="下一张立绘" ${this.galleryIndex >= count - 1 ? 'disabled' : ''}>${CHEVRON_RIGHT}</button>
      <button class="art-zoom" data-action="gallery-immersive" aria-label="放大欣赏立绘">${ZOOM_ICON}</button>`;
  }
  openGallery(index = 0) {
    if (!this.selected) return;
    this.galleryArtworks = artworksFor(this.selected);
    this.galleryIndex = Math.max(0, Math.min(this.galleryArtworks.length - 1, index));
    this.mode = 'gallery';
    const markup = this.galleryMarkup();
    if (this.dialog.open) this.changeContent(markup, ()=>this.layoutGallery(false));
    else {
      this.setContent(markup, {fade:true});
      setTimeout(()=>{ if (this.mode === 'gallery') this.layoutGallery(false); }, 180);
    }
  }
  layoutGallery(animate = true) {
    const stage = this.dialog.querySelector('.gallery-stage');
    const track = this.dialog.querySelector('.gallery-track');
    const images = [...(track?.querySelectorAll('.gallery-image') || [])];
    const target = images[this.galleryIndex];
    if (!stage || !track || !target) return;
    const peek = Math.max(18, Math.min(64, stage.clientWidth * .045));
    const gap = Math.max(16, stage.clientWidth / 2 - target.offsetWidth / 2 - peek);
    track.style.columnGap = `${Math.round(gap)}px`;
    const offset = stage.clientWidth / 2 - (target.offsetLeft + target.offsetWidth / 2);
    if (!animate) track.style.transition = 'none';
    track.style.transform = `translateX(${offset}px)`;
    if (!animate) requestAnimationFrame(()=>{ track.style.transition = ''; });
    images.forEach(img=>{
      if (!img.complete) img.addEventListener('load', ()=>{ if (this.mode === 'gallery') this.layoutGallery(false); }, {once:true});
    });
    this.updateGalleryChrome();
  }
  updateGalleryChrome() {
    const item = this.selected;
    const artwork = this.galleryArtworks[this.galleryIndex];
    const title = this.dialog.querySelector('.gallery-title');
    if (title) title.textContent = `${item.name}（${artwork.label}）`;
    const prev = this.dialog.querySelector('.gallery-arrow.prev');
    const next = this.dialog.querySelector('.gallery-arrow.next');
    if (prev) prev.disabled = this.galleryIndex <= 0;
    if (next) next.disabled = this.galleryIndex >= this.galleryArtworks.length - 1;
  }
  stepGallery(delta) {
    if (!this.galleryArtworks || this.galleryArtworks.length < 2) return;
    const next = this.galleryIndex + delta;
    if (next < 0 || next >= this.galleryArtworks.length) return;
    this.galleryIndex = next;
    this.mode = 'gallery';
    this.layoutGallery(true);
  }
  immersiveMarkup(artwork = null) {
    const item = this.selected;
    const art = artwork || {src:operatorPortrait(item),label:'默认'};
    return `<button class="page-back immersive-back" data-action="exit-immersive">←返回</button>
      <div class="immersive-stage"><img class="immersive-art" src="${art.src}" alt="${item.name} · ${art.label}" draggable="false"></div>`;
  }
  openImmersive(artwork = null) {
    if (!this.selected) return;
    this.mode = 'immersive';
    this.changeContent(this.immersiveMarkup(artwork), ()=>this.initImmersive());
  }
  initImmersive() {
    const stage = this.dialog.querySelector('.immersive-stage');
    const img = this.dialog.querySelector('.immersive-art');
    if (!stage || !img) return;
    this.zoom = {scale:1,x:0,y:0};
    this.applyImmersive(false);
    const pointers = new Map();
    let drag = null, pinch = null;
    const distance = ()=>{
      const points = [...pointers.values()];
      return Math.hypot(points[0].x-points[1].x, points[0].y-points[1].y);
    };
    stage.addEventListener('pointerdown', event=>{
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
      try { stage.setPointerCapture(event.pointerId); } catch {}
      img.classList.add('is-dragging');
      if (pointers.size === 1) {
        drag = {id:event.pointerId,x:event.clientX,y:event.clientY,ox:this.zoom.x,oy:this.zoom.y};
      } else if (pointers.size === 2) {
        drag = null;
        pinch = {distance:Math.max(1,distance()),scale:this.zoom.scale};
      }
      event.preventDefault();
    });
    stage.addEventListener('pointermove', event=>{
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
      if (pinch && pointers.size >= 2) {
        this.zoom.scale = Math.min(4, Math.max(1, pinch.scale * distance() / pinch.distance));
        this.clampImmersive(false);
        return;
      }
      if (drag && event.pointerId === drag.id) {
        this.zoom.x = drag.ox + (event.clientX - drag.x);
        this.zoom.y = drag.oy + (event.clientY - drag.y);
        this.applyImmersive(false);
      }
    });
    const finish = event=>{
      if (!pointers.has(event.pointerId)) return;
      pointers.delete(event.pointerId);
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 1) {
        const [id, point] = pointers.entries().next().value;
        drag = {id,x:point.x,y:point.y,ox:this.zoom.x,oy:this.zoom.y};
      } else if (pointers.size === 0) {
        drag = null;
        img.classList.remove('is-dragging');
        this.clampImmersive(true);
      } else {
        drag = null;
      }
    };
    stage.addEventListener('pointerup', finish);
    stage.addEventListener('pointercancel', finish);
    stage.addEventListener('wheel', event=>{
      event.preventDefault();
      this.zoom.scale = Math.min(4, Math.max(1, this.zoom.scale * Math.exp(-event.deltaY * 0.0018)));
      this.clampImmersive(true);
    }, {passive:false});
  }
  applyImmersive(animate=true) {
    const img = this.dialog.querySelector('.immersive-art');
    if (!img) return;
    img.style.transition = animate ? 'transform .24s cubic-bezier(.22,.75,.25,1)' : 'none';
    img.style.transform = `translate(-50%,-50%) translate(${this.zoom.x}px, ${this.zoom.y}px) scale(${this.zoom.scale})`;
  }
  clampImmersive(animate=true) {
    const img = this.dialog.querySelector('.immersive-art');
    if (!img) return;
    const width = img.offsetWidth * this.zoom.scale;
    const height = img.offsetHeight * this.zoom.scale;
    const maxX = Math.max(0, (width - window.innerWidth) / 2);
    const maxY = Math.max(0, (height - window.innerHeight) / 2);
    this.zoom.x = Math.max(-maxX, Math.min(maxX, this.zoom.x));
    this.zoom.y = Math.max(-maxY, Math.min(maxY, this.zoom.y));
    this.applyImmersive(animate);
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
