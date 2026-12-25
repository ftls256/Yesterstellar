import {isReducedMotion} from './motion-preference.js';
import {battleRoster} from './gacha.js';
import {buildProfile,roleLabelFor} from './battle-data.js';
import {skillButtons, skillDescription} from './operator-dossier.js';
import {enablePanning} from './panning.js';
import {roster, operatorPortrait} from './gacha.js';
import {avatarMarkup} from './player.js';
import {MAX_BREAKTHROUGHS, breakthroughCount, tokenCount, breakthrough, tokenExchangePlan, exchangeAllTokens} from './progression.js';
import {maxLevelFor, levelFor, levelUpCost, isMaxLevel, isAwakened, displayPortrait, selectedSkin, setSelectedSkin, romanBreakthrough} from './levels.js';

const STAR_PATH = 'M12 2.1l2.98 6.24 6.82.85-4.98 4.7 1.31 6.74L12 17.28l-6.13 3.35 1.31-6.74-4.98-4.7 6.82-.85z';
const starsMarkup = count => `<div class="detail-stars" aria-label="${count} 星">${Array.from({length:count},()=>`<svg class="star-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="${STAR_PATH}"/></svg>`).join('')}</div>`;

const ZOOM_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.3"/><path d="M15.2 15.2 21 21"/><path d="M8 10.5h5M10.5 8v5"/></svg>';
const SHIRT_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3 4.8 5.2 3 9l3 1.8.9-.6V21h10.2V10.2l.9.6L21 9l-1.8-3.8L15 3a4.2 4.2 0 0 1-6 0Z"/></svg>';
const CHEVRON_LEFT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5-7 7 7 7"/></svg>';
const CHEVRON_RIGHT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 5 7 7-7 7"/></svg>';
const PAGE_TRANSITION_MS = 167;
const artworksFor = (item, state) => {
  const list = [{key:'default',label:'默认',src:operatorPortrait(item)}];
  if (item.awakenedPortrait && isAwakened(state,item)) list.push({key:'awakened',label:'觉醒',src:item.awakenedPortrait});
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
    this.dialog.addEventListener('cancel', event=>event.preventDefault());
    // The character detail flow (detail, gallery, levels, breakthrough) must not
    // be dismissed with Escape. Capture Escape before the browser's dialog
    // cancellation so it stays locked on every nested screen.
    document.addEventListener('keydown', event=>{
      if (event.key === 'Escape' && this.dialog.open) {
        event.preventDefault();
        event.stopPropagation();
      }
    }, true);
    this.dialog.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-detail-skill')) this.toggleDetailSkill(Number(button.dataset.detailSkill));
      if (button.dataset.action === 'close') this.closeScreen();
      if (button.dataset.action === 'details') this.openDetails(this.selected);
      if (button.dataset.action === 'breakthrough') this.openBreakthrough();
      if (button.dataset.action === 'levels') this.openLevel();
      if (button.dataset.action === 'level-confirm') this.confirmLevel();
      if (button.dataset.action === 'gallery') this.openGallery();
      if (button.dataset.action === 'gallery-prev') this.stepGallery(-1);
      if (button.dataset.action === 'gallery-next') this.stepGallery(1);
      if (button.dataset.action === 'gallery-immersive') this.openImmersive(this.galleryArtworks?.[this.galleryIndex]);
      if (button.dataset.action === 'gallery-set') this.setGalleryPortrait();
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
        return `<button class="upgrade-card" data-character="${roster.indexOf(item)}">${canBreak?'<span class="upgrade-dot" aria-label="可突破"></span>':''}<span class="card-class-label" aria-label="职业：${roleLabelFor(item)}">${roleLabelFor(item)}</span><img src="${displayPortrait(state,item)}" alt="${item.name}" draggable="false"><span class="character-stars">${'★'.repeat(item.stars)}</span><strong>${item.name}</strong><span class="card-level"><i>Lv.</i><b>${levelFor(state,item)}</b></span><span class="breakthrough-badge" aria-label="突破 ${breakthroughCount(state,item.name)} 次">${romanBreakthrough(breakthroughCount(state,item.name))}</span></button>`;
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
      }, PAGE_TRANSITION_MS);
    } else if (fade) {
      void this.dialog.querySelector('.screen-black')?.offsetWidth;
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
    }, PAGE_TRANSITION_MS);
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
    }, PAGE_TRANSITION_MS);
  }
  detailMarkup(item) {
    const count = breakthroughCount(this.getState(),item.name);
    const level = levelFor(this.getState(),item);
    const max = maxLevelFor(item);
    const profile = buildProfile(item, Math.max(0,battleRoster.findIndex(entry=>entry.name===item.name)),this.getState());
    this.detailSkills = profile.skills;
    return `<button class="character-close" data-action="close" aria-label="返回卡牌提升">×</button>
      <div class="character-layout">
        <div class="character-art"><img class="upgrade-detail-art" src="${displayPortrait(this.getState(),item)}" alt="${item.name}" draggable="false"></div>
        <div class="character-shade"></div>
        <div class="character-info"><div class="detail-overview"><div class="detail-identity">${starsMarkup(item.stars)}<h2>${item.name}</h2><p class="english-name">${item.englishName || item.role}</p></div><div class="character-meta"><button class="meta-stat level-stat" data-action="levels" ${level >= max ? 'disabled aria-disabled="true"' : ''}><span>等级</span><strong>${level}</strong><i class="meta-plus${level >= max ? ' is-disabled' : ''}" aria-hidden="true">+</i></button><button class="meta-stat breakthrough-entry" data-action="breakthrough" ${count >= 5 ? 'disabled aria-disabled="true"' : ''}><span>突破</span><strong>${romanBreakthrough(count)}</strong><i class="meta-plus${count >= 5 ? ' is-disabled' : ''}" aria-hidden="true">+</i></button></div><h3>技能</h3><div class="operator-skill-buttons">${skillButtons(profile.skills,{attribute:'data-detail-skill'})}</div></div><section class="detail-skill-panel" aria-live="polite" aria-label="技能介绍" inert><div class="detail-skill-content"></div></section></div>
        <button class="art-zoom" data-action="gallery" aria-label="预览角色立绘">${SHIRT_ICON}</button>
      </div>`;
  }
  openDetails(item) {
    if (!item || !this.getState().collection[item.name]) return;
    this.selected = item;
    this.mode = 'detail';
    this.detailSkillIndex = -1;
    const markup = this.detailMarkup(item);
    if (this.dialog.open) this.changeContent(markup);
    else this.setContent(markup, {fade:true});
  }
  toggleDetailSkill(index) {
    if (this.mode !== 'detail' || !this.detailSkills?.[index]) return;
    const layout = this.dialog.querySelector('.character-layout');
    const overview = layout?.querySelector('.detail-overview');
    const meta = layout?.querySelector('.character-meta');
    const wardrobe = layout?.querySelector('.art-zoom');
    const panel = layout?.querySelector('.detail-skill-panel');
    if (!overview || !panel) return;
    const wasOpen = layout.classList.contains('is-skill-open');
    const open = this.detailSkillIndex !== index;
    this.detailSkillIndex = open ? index : -1;
    for (const button of layout.querySelectorAll('[data-detail-skill]')) button.setAttribute('aria-pressed',String(Number(button.dataset.detailSkill) === this.detailSkillIndex));
    const content = panel.querySelector('.detail-skill-content');
    if (open) content.innerHTML = skillDescription(this.detailSkills[index]);
    panel.inert = !open;
    meta.inert = open;
    wardrobe.inert = open;
    if (wasOpen === open) {
      if (!isReducedMotion()) content.animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}],{duration:220,easing:'ease-out'});
      return;
    }
    const reduce = isReducedMotion();
    const moving = [layout.querySelector('.detail-identity'),overview.querySelector('h3'),overview.querySelector('.operator-skill-buttons')];
    const before = moving.map(node=>node.getBoundingClientRect());
    const metaRect = meta.getBoundingClientRect();
    for (const node of moving) for (const animation of node.getAnimations()) animation.cancel();
    layout.classList.toggle('is-skill-open',open);
    const after = moving.map(node=>node.getBoundingClientRect());
    const info = layout.querySelector('.character-info');
    info.style.setProperty('--skill-panel-top',`${overview.offsetTop+overview.offsetHeight+12}px`);
    if (reduce) return;
    moving.forEach((node,i)=>node.animate([{transform:`translate(${before[i].x-after[i].x}px,${before[i].y-after[i].y}px)`},{transform:'translate(0,0)'}],{duration:650,easing:'cubic-bezier(.76,0,.24,1)'}));
    this.dialog.querySelectorAll('.detail-meta-ghost').forEach(node=>node.remove());
    if (open) {
      const ghost = meta.cloneNode(true);
      ghost.inert = true;
      ghost.classList.add('detail-meta-ghost');
      Object.assign(ghost.style,{position:'fixed',left:metaRect.x+'px',top:metaRect.y+'px',width:metaRect.width+'px',height:metaRect.height+'px',margin:'0',zIndex:'5',pointerEvents:'none'});
      ghost.style.setProperty('width',metaRect.width+'px','important');
      ghost.style.setProperty('height',metaRect.height+'px','important');
      ghost.setAttribute('aria-hidden','true');
      this.dialog.append(ghost);
      const exit = ghost.animate([{transform:'translateY(0)',opacity:1},{transform:'translateY(-110vh)',opacity:0}],{duration:430,easing:'cubic-bezier(.32,0,.67,0)',fill:'forwards'});
      exit.finished.catch(()=>{}).then(()=>ghost.remove());
    } else {
      meta.animate([{transform:'translateY(-110vh)',opacity:0},{transform:'translateY(0)',opacity:1}],{duration:500,easing:'cubic-bezier(.76,0,.24,1)'});
    }
    for (const animation of wardrobe.getAnimations()) animation.cancel();
    wardrobe.animate(open ? [{transform:'translateX(0)',opacity:1},{transform:'translateX(-150px)',opacity:0}] : [{transform:'translateX(-150px)',opacity:0},{transform:'translateX(0)',opacity:1}],{duration:430,easing:open?'cubic-bezier(.32,0,.67,0)':'cubic-bezier(.33,1,.68,1)'});
  }
  breakthroughMarkup(justCompleted = null) {
    const state = this.getState(), item = this.selected;
    const count = breakthroughCount(state,item.name), tokens = tokenCount(state,item.name);
    const disabled = count === 5 || tokens < 1;
    const label = count === 5 ? '已满突破' : tokens < 1 ? '信物不足' : '消耗 1 枚信物 · 突破';
    return `<button class="page-back" data-action="details">←返回</button>
      <div class="character-layout breakthrough-layout">
        <div class="character-art"><img class="upgrade-detail-art" src="${displayPortrait(this.getState(),item)}" alt="${item.name}" draggable="false"></div>
        <div class="character-shade"></div>
        <div class="breakthrough-head">${starsMarkup(item.stars)}<h2>${item.name}</h2><p class="english-name">${item.englishName || item.role}</p></div>
        <div class="breakthrough-token"><span class="token-thumb">${avatarMarkup(item.name)}</span><div><strong>角色信物</strong><small>持有 ${tokens} 枚</small></div></div>
        <div class="breakthrough-actions"><div class="breakthrough-steps" aria-label="已突破 ${count} 次">${Array.from({length:5},(_,i)=>`<span class="${i<count?'complete':''}${i===justCompleted?' just-completed':''}">${romanBreakthrough(i+1)}</span>`).join('')}</div><button class="solid-button" data-action="confirm" ${disabled?'disabled':''}>${label}</button></div>
        ${count === 5 ? '<div class="breakthrough-flash" aria-hidden="true"></div><div class="breakthrough-max" aria-hidden="true">MAX</div><p class="breakthrough-max-note">角色「' + item.name + '」已到达满突破</p>' : ''}
      </div>`;
  }
  openBreakthrough() {
    if (!this.selected) return;
    this.mode = 'breakthrough';
    const count = breakthroughCount(this.getState(), this.selected.name);
    this.changeContent(this.breakthroughMarkup(),()=>{ if (count >= 5) this.queueMaxAnimation(); });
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
  levelMarkup() {
    const state = this.getState(), item = this.selected;
    const level = levelFor(state,item), max = maxLevelFor(item), maxed = level >= max;
    const options = Array.from({length:max - level + 1}, (_,i)=>max - i);
    return `<button class="page-back" data-action="details">←返回</button>
      <div class="character-layout level-layout${maxed ? ' is-max' : ''}">
        <div class="character-art"><img class="upgrade-detail-art level-art" src="${displayPortrait(state,item)}" alt="${item.name}" draggable="false"><span class="level-art-flash" aria-hidden="true"></span></div>
        <div class="character-shade"></div>
        <div class="level-head">${starsMarkup(item.stars)}<h2>${item.name}</h2><p class="english-name">${item.englishName || item.role}</p></div>
        <div class="level-wallet"><span class="level-coin" aria-hidden="true">✦</span><b id="level-wallet">${state.stardust.toLocaleString('zh-CN')}</b></div>
        <div class="level-picker-shell" id="level-picker-shell">
          <div class="level-picker-mask top" aria-hidden="true"></div>
          <div class="level-picker" id="level-picker" tabindex="0" aria-label="选择目标等级">
            ${options.map(l=>`<button type="button" class="level-option${l===level?' is-selected':''}" data-level="${l}" aria-pressed="${l===level}">${l}</button>`).join('')}
          </div>
          <div class="level-picker-mask bottom" aria-hidden="true"></div>
        </div>
        <div class="level-actions">
          <div class="level-cost"><span aria-hidden="true">✦</span><b id="level-cost">0</b></div>
          <div class="level-action-row"><p class="level-shortfall" id="level-shortfall" hidden></p><button class="solid-button" id="level-confirm" data-action="level-confirm" disabled>当前等级</button></div>
        </div>
        <div class="breakthrough-flash level-flash" aria-hidden="true"></div>
        <div class="level-right-flash" aria-hidden="true"></div>
        <div class="breakthrough-max level-max${maxed ? ' is-entered' : ''}" aria-hidden="true">MAX</div>
        <p class="breakthrough-max-note level-max-note${maxed ? ' is-visible' : ''}">角色「${item.name}」已满级</p>
      </div>`;
  }
  openLevel() {
    if (!this.selected) return;
    this.mode = 'level';
    this.levelTarget = levelFor(this.getState(), this.selected);
    const markup = this.levelMarkup();
    if (this.dialog.open) this.changeContent(markup, ()=>this.initLevelPicker());
    else { this.setContent(markup, {fade:true}); setTimeout(()=>{ if (this.mode === 'level') this.initLevelPicker(); }, 520); }
  }
  initLevelPicker() {
    const picker = this.dialog.querySelector('#level-picker');
    const shell = this.dialog.querySelector('#level-picker-shell');
    if (!picker || !shell) return;
    this.levelOptions = [...picker.querySelectorAll('.level-option')];
    this.levelTarget = levelFor(this.getState(), this.selected);
    this.levelWheelIndex = Math.max(0, this.levelOptions.findIndex(option=>Number(option.dataset.level) === this.levelTarget));
    this.levelAnimating = false;
    const positionFor = option => option.offsetTop - picker.clientHeight / 2 + option.offsetHeight / 2;
    requestAnimationFrame(()=>{
      const itemHeight = this.levelOptions[0]?.offsetHeight || 52;
      const pad = Math.max(0, (picker.clientHeight - itemHeight) / 2);
      picker.style.paddingTop = `${pad}px`;
      picker.style.paddingBottom = `${pad}px`;
      const current = this.levelOptions[this.levelWheelIndex];
      if (current) picker.scrollTop = positionFor(current);
      this.updateLevelChrome();
    });
    picker.addEventListener('click', event=>{
      const option = event.target.closest('.level-option');
      if (!option) return;
      this.selectLevel(Number(option.dataset.level), true);
    });
    picker.addEventListener('wheel', event=>{
      event.preventDefault();
      if (!this.levelOptions?.length) return;
      const direction = Math.sign(event.deltaY);
      if (!direction) return;
      const next = Math.max(0, Math.min(this.levelOptions.length - 1, this.levelWheelIndex + direction));
      if (next === this.levelWheelIndex) return;
      this.levelWheelIndex = next;
      this.animateLevelScroll(next);
    }, {passive:false});
    picker.addEventListener('scroll', ()=>{
      shell.classList.add('is-scrolling');
      clearTimeout(this.levelScrollTimer);
      this.levelScrollTimer = setTimeout(()=>shell.classList.remove('is-scrolling'), 260);
      cancelAnimationFrame(this.levelScrollRaf);
      this.levelScrollRaf = requestAnimationFrame(()=>{
        const center = picker.scrollTop + picker.clientHeight / 2;
        let nearest = null, nearestIndex = -1, distance = Infinity;
        this.levelOptions.forEach((option,index)=>{
          const optionCenter = option.offsetTop + option.offsetHeight / 2;
          const delta = Math.abs(optionCenter - center);
          if (delta < distance) { distance = delta; nearest = option; nearestIndex = index; }
        });
        if (!nearest) return;
        this.levelTarget = Number(nearest.dataset.level);
        if (!this.levelAnimating) this.levelWheelIndex = nearestIndex;
        this.updateLevelChrome();
      });
    });
    picker.addEventListener('scrollend', ()=>{
      if (this.levelAnimating) return;
      const option = this.levelOptions.find(entry=>Number(entry.dataset.level) === this.levelTarget);
      if (option) this.animateLevelScroll(this.levelOptions.indexOf(option));
    });
  }
  animateLevelScroll(index) {
    const picker = this.dialog.querySelector('#level-picker');
    const option = this.levelOptions?.[index];
    if (!picker || !option) return;
    cancelAnimationFrame(this.levelAnimRaf);
    const from = picker.scrollTop;
    const to = option.offsetTop - picker.clientHeight / 2 + option.offsetHeight / 2;
    if (Math.abs(to - from) < .5) {
      picker.scrollTop = to;
      this.levelAnimating = false;
      this.levelWheelIndex = index;
      return;
    }
    this.levelAnimating = true;
    const started = performance.now(), duration = 180;
    const step = now=>{
      const progress = Math.min(1, (now - started) / duration);
      const eased = progress < .5 ? 2 * progress * progress : 1 - ((-2 * progress + 2) ** 2) / 2;
      picker.scrollTop = from + (to - from) * eased;
      if (progress < 1) this.levelAnimRaf = requestAnimationFrame(step);
      else { this.levelAnimating = false; this.levelWheelIndex = index; }
    };
    this.levelAnimRaf = requestAnimationFrame(step);
  }
  selectLevel(level, scroll=false) {
    if (!Number.isInteger(level)) return;
    this.levelTarget = level;
    const index = this.levelOptions ? this.levelOptions.findIndex(option=>Number(option.dataset.level) === level) : -1;
    if (index >= 0) this.levelWheelIndex = index;
    if (scroll && index >= 0) this.animateLevelScroll(index);
    this.updateLevelChrome();
  }
  updateLevelChrome() {
    const state = this.getState(), item = this.selected;
    if (!item) return;
    const current = levelFor(state,item);
    const target = this.levelTarget ?? current;
    const balance = state.stardust;
    const cost = levelUpCost(item.stars, current, target);
    const affordable = cost <= balance;
    const wallet = this.dialog.querySelector('#level-wallet');
    const costNode = this.dialog.querySelector('#level-cost');
    const shortfall = this.dialog.querySelector('#level-shortfall');
    const confirm = this.dialog.querySelector('#level-confirm');
    if (wallet) wallet.textContent = balance.toLocaleString('zh-CN');
    if (costNode) costNode.textContent = cost.toLocaleString('zh-CN');
    if (shortfall) {
      const missing = Math.max(0, cost - balance);
      shortfall.hidden = missing === 0 || target === current;
      shortfall.textContent = missing > 0 ? `仍需要 ${missing.toLocaleString('zh-CN')} 星辰币` : '';
    }
    if (confirm) {
      confirm.disabled = target <= current || !affordable;
      confirm.textContent = target <= current ? '当前等级' : affordable ? '升级' : '星辰币不足';
    }
    for (const option of this.levelOptions || []) {
      const level = Number(option.dataset.level);
      const optionCost = levelUpCost(item.stars, current, level);
      option.classList.toggle('is-unaffordable', optionCost > balance);
      option.classList.toggle('is-selected', level === target);
      option.setAttribute('aria-pressed', String(level === target));
    }
  }
  rollLevelBalance(from, to) {
    const node = this.dialog.querySelector('#level-wallet');
    if (!node) return;
    const started = performance.now(), duration = 1000;
    const step = now=>{
      const progress = Math.min(1, (now - started) / duration);
      const eased = progress < .5 ? 2 * progress * progress : 1 - ((-2 * progress + 2) ** 2) / 2;
      node.textContent = Math.round(from + (to - from) * eased).toLocaleString('zh-CN');
      if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  confirmLevel() {
    if (this.mode !== 'level' || !this.selected) return;
    const state = this.getState(), item = this.selected;
    const current = levelFor(state,item);
    const target = Math.max(current, this.levelTarget ?? current);
    const cost = levelUpCost(item.stars, current, target);
    if (target <= current) return;
    if (state.stardust < cost) { this.toast('星屑币不足'); return; }
    const before = state.stardust;
    state.stardust -= cost;
    state.levels ??= {};
    state.levels[item.name] = target;
    this.save();
    const max = maxLevelFor(item);
    const fireFlash = ()=>{
      const flash = this.dialog.querySelector('.level-right-flash');
      if (!flash) return;
      flash.classList.remove('is-active');
      void flash.offsetWidth;
      flash.classList.add('is-active');
    };
    this.renderCards();
    if (target >= max) {
      this.update();
      fireFlash();
      this.rollLevelBalance(before, state.stardust);
      this.playLevelMax();
      return;
    }
    this.setContent(this.levelMarkup(), {fade:false});
    this.initLevelPicker();
    fireFlash();
    this.rollLevelBalance(before, state.stardust);
    this.update();
  }
  finishLevelFlash(flash, art, portrait) {
    if (!flash) return;
    const preload = portrait ? new Promise(resolve=>{
      const img = new Image();
      const done = ()=>{ img.onload = img.onerror = null; resolve(); };
      img.onload = done;
      img.onerror = done;
      img.src = portrait;
      if (img.complete) done();
    }) : Promise.resolve();
    flash.classList.remove('is-active', 'is-fading');
    void flash.offsetWidth;
    flash.classList.add('is-active');
    const covered = new Promise(resolve=>flash.addEventListener('animationend', resolve, {once:true}));
    Promise.all([covered, preload]).then(async()=>{
      if (this.mode !== 'level' || !this.dialog.open) return;
      if (art && portrait) {
        art.src = portrait;
        await new Promise(resolve=>{
          if (art.complete && art.naturalWidth) { resolve(); return; }
          art.addEventListener('load', resolve, {once:true});
          art.addEventListener('error', resolve, {once:true});
        });
        try { if (typeof art.decode === 'function') await art.decode(); } catch {}
      }
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      if (this.mode !== 'level' || !this.dialog.open) return;
      flash.classList.add('is-fading');
    });
  }
  playLevelMax() {
    if (!this.dialog.open || this.mode !== 'level') return;
    const layout = this.dialog.querySelector('.level-layout');
    const art = this.dialog.querySelector('.level-art');
    const flash = this.dialog.querySelector('.level-art-flash');
    const max = this.dialog.querySelector('.level-max');
    const note = this.dialog.querySelector('.level-max-note');
    if (!layout || !max || !note) return;
    layout.classList.add('is-max');
    if (this.selected.awakenedPortrait) {
      setSelectedSkin(this.selected.name, 'awakened');
      this.renderCards();
    }
    if (flash) {
      this.finishLevelFlash(flash, art, this.selected.awakenedPortrait);
    } else if (art && this.selected.awakenedPortrait) {
      art.src = this.selected.awakenedPortrait;
    }
    const english = this.dialog.querySelector('.level-head .english-name');
    if (english) {
      const top = english.getBoundingClientRect().bottom;
      const bottom = note.getBoundingClientRect().top;
      max.style.top = `${Math.round(top + (bottom - top) / 2) - 30}px`;
    }
    setTimeout(()=>max.classList.add('is-entered'), 520);
    setTimeout(()=>note.classList.add('is-visible'), 1800);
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
      <button class="art-zoom" data-action="gallery-immersive" aria-label="放大欣赏立绘">${ZOOM_ICON}</button>
      <button class="gallery-set" data-action="gallery-set">${this.gallerySelectionState() ? '当前穿着' : '设定'}</button>`;
  }
  openGallery(index = null) {
    if (!this.selected) return;
    this.galleryArtworks = artworksFor(this.selected, this.getState());
    if (index == null) {
      const selected = selectedSkin(this.selected.name);
      index = selected === 'default' ? 0 : Math.max(0, this.galleryArtworks.length - 1);
    }
    this.galleryIndex = Math.max(0, Math.min(this.galleryArtworks.length - 1, index));
    this.mode = 'gallery';
    const markup = this.galleryMarkup();
    if (this.dialog.open) this.changeContent(markup, ()=>this.layoutGallery(false));
    else {
      this.setContent(markup, {fade:true});
      setTimeout(()=>{ if (this.mode === 'gallery') this.layoutGallery(false); }, 520);
    }
  }
  layoutGallery(animate = true) {
    const stage = this.dialog.querySelector('.gallery-stage');
    const track = this.dialog.querySelector('.gallery-track');
    const images = [...(track?.querySelectorAll('.gallery-image') || [])];
    const target = images[this.galleryIndex];
    if (!stage || !track || !target) return;
    const peek = Math.max(18, Math.min(64, stage.clientWidth * .045));
    const gap = Math.round(Math.max(16, stage.clientWidth / 2 - target.offsetWidth / 2 - peek));
    track.style.columnGap = `${gap}px`;
    // Compute from the final gap instead of offsetLeft, which still reports the
    // pre-transition gap while the gap is animating.
    let beforeWidth = 0;
    for (let i = 0; i < images.indexOf(target); i++) beforeWidth += images[i].offsetWidth + gap;
    const offset = stage.clientWidth / 2 - (beforeWidth + target.offsetWidth / 2);
    if (!animate) track.style.transition = 'none';
    track.style.transform = `translateX(${offset}px)`;
    if (!animate) requestAnimationFrame(()=>{ track.style.transition = ''; });
    images.forEach(img=>{
      if (!img.complete) img.addEventListener('load', ()=>{ if (this.mode === 'gallery') this.layoutGallery(false); }, {once:true});
    });
    this.updateGalleryChrome();
  }
  gallerySelectionKey() {
    const artwork = this.galleryArtworks?.[this.galleryIndex];
    if (!artwork || !this.selected) return '';
    return artwork.key === 'awakened' ? `${this.selected.name}|awakened` : this.selected.name;
  }
  gallerySelectionState() {
    try {
      const artwork = this.galleryArtworks?.[this.galleryIndex];
      if (!artwork || !this.selected) return false;
      const current = selectedSkin(this.selected.name);
      if (!current) { setSelectedSkin(this.selected.name, artwork.key); return true; }
      return current === artwork.key;
    } catch { return false; }
  }
  setGalleryPortrait() {
    if (!this.selected) return;
    const artwork = this.galleryArtworks?.[this.galleryIndex];
    if (!artwork) return;
    setSelectedSkin(this.selected.name, artwork.key);
    this.updateGalleryChrome();
    this.renderCards();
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
    const setButton = this.dialog.querySelector('.gallery-set');
    if (setButton) {
      const current = this.gallerySelectionState();
      setButton.disabled = current;
      setButton.textContent = current ? '当前穿着' : '设定';
    }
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
