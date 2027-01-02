import {roster, DEFAULT_OPERATOR} from './gacha.js';
import {avatarMarkup, normalizePlayerSignature, playerSignatureLength, limitPlayerSignature, validPlayerName, DEBUG_PLAYER_NAME} from './player.js';
import {playerProgress} from './player-progression.js';
import {isReducedMotion} from './motion-preference.js';

const GEAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 3-.7 2.2-2 .9-2.1-.5-2 3.4 1.5 1.7v2.6L2.2 15l2 3.4 2.1-.5 2 .9L9 21h4l.7-2.2 2-.9 2.1.5 2-3.4-1.5-1.7v-2.6l1.5-1.7-2-3.4-2.1.5-2-.9L13 3Z"/><circle cx="11" cy="12" r="3"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 12 5 5L20 6" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const editableProfile = player => ({name:player.name || '', avatar:player.avatar || null, signature:player.signature || ''});
const RIPPLE_DURATION = 500;

export class PlayerPersonalization {
  constructor({getState, save, update, rename}) {
    Object.assign(this, {getState, save, update, rename});
    this.editing = false;
    this.dialog = document.createElement('dialog');
    this.dialog.id = 'player-personalization';
    this.dialog.className = 'personalization-screen';
    this.dialog.setAttribute('aria-labelledby', 'personalization-title');
    this.dialog.innerHTML = `
      <img class="personalization-art" alt="" src="assets/player-library.webp" fetchpriority="low">
      <div class="personalization-background" aria-hidden="true"></div>
      <button type="button" class="personalization-close" aria-label="关闭玩家档案">×</button>
      <section class="personalization-card">
        <button type="button" class="personalization-avatar" aria-label="玩家头像" disabled><span class="personalization-avatar-art"></span><svg class="personalization-wrench" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4a6 6 0 0 0-7 7L2 16a3 3 0 0 0 4 4l5-5a6 6 0 0 0 7-7l-4 4-3-3Z"/></svg></button>
        <h1 id="personalization-title"><input class="personalization-name personalization-inline" type="text" aria-label="玩家名称" autocomplete="nickname" minlength="3" maxlength="15" readonly></h1>
        <input class="personalization-signature personalization-inline" type="text" aria-label="个性签名" placeholder="请输入个性签名……" maxlength="60" readonly>
        <section class="personalization-growth" aria-label="玩家等级与成长进度"><p class="personalization-level"></p><div class="personalization-progress"><span>成长进度</span><span class="personalization-exp"></span><progress aria-label="玩家升级经验"></progress></div></section>
      </section>
      <button type="button" class="personalization-gear" aria-label="编辑个人资料" aria-pressed="false" title="编辑个人资料">${GEAR}</button>`;
    this.editor = document.createElement('dialog');
    this.editor.id = 'personalization-avatar-panel';
    this.editor.className = 'profile-dialog personalization-avatar-panel';
    this.editor.setAttribute('aria-labelledby', 'avatar-panel-title');
    this.editor.innerHTML = `<div class="settings-heading"><h2 id="avatar-panel-title">头像设置</h2><button class="settings-close" type="button" aria-label="关闭头像设置">×</button></div><div id="avatar-options" class="avatar-options"></div>`;
    this.discard = document.createElement('dialog');
    this.discard.className = 'profile-dialog personalization-discard';
    this.discard.setAttribute('aria-labelledby', 'profile-discard-title');
    this.discard.innerHTML = `<h2 id="profile-discard-title">本次修改暂未保存，是否退出？</h2><div class="personalization-discard-actions"><button type="button" data-keep>继续编辑</button><button type="button" class="profile-primary" data-discard>退出</button></div>`;
    document.body.append(this.dialog, this.editor, this.discard);
    this.nameInput = this.dialog.querySelector('.personalization-name');
    this.signatureInput = this.dialog.querySelector('.personalization-signature');
    this.signatureInput.addEventListener('beforeinput', event => {
      if (!event.inputType.startsWith('insert') || event.isComposing) return;
      const text = event.inputType === 'insertLineBreak' || event.inputType === 'insertParagraph' ? '\n' : event.data ?? event.dataTransfer?.getData('text/plain');
      if (text == null) return;
      const candidate = this.signatureInput.value.slice(0, this.signatureInput.selectionStart) + text + this.signatureInput.value.slice(this.signatureInput.selectionEnd);
      if (!this.signatureFits(candidate)) event.preventDefault();
    });
    this.dialog.querySelector('.personalization-close').addEventListener('click', () => this.close());
    this.dialog.addEventListener('cancel', event => {event.preventDefault(); this.close();});
    this.dialog.querySelector('.personalization-gear').addEventListener('click', () => this.editing ? this.commit() : this.setEditing(true));
    this.dialog.querySelector('.personalization-avatar').addEventListener('click', () => this.openAvatars());
    this.editor.querySelector('.settings-close').addEventListener('click', () => this.closeAvatars());
    this.editor.addEventListener('cancel', event => {event.preventDefault(); this.closeAvatars();});
    this.discard.querySelector('[data-keep]').addEventListener('click', () => this.discard.close());
    this.discard.querySelector('[data-discard]').addEventListener('click', () => {this.discard.close(); this.exit();});
    for (const input of [this.nameInput, this.signatureInput]) {
      input.addEventListener('input', event => {
        input.setCustomValidity('');
        if (input === this.nameInput && !event.isComposing) this.limitName();
        if (input === this.signatureInput && !event.isComposing) this.limitSignature(event.inputType?.startsWith('delete'));
        this.captureDraft();
      });
      input.addEventListener('compositionend', () => {
        if (input === this.nameInput) this.limitName();
        else this.limitSignature();
        this.captureDraft();
      });
      input.addEventListener('keydown', event => {
        if (event.key === 'Enter' && input === this.nameInput && !event.isComposing) {event.preventDefault(); input.blur();}
        if (event.key === 'Escape') {event.preventDefault(); event.stopPropagation(); input.blur();}
      });
    }
    this.editor.querySelector('#avatar-options').addEventListener('click', event => {
      const button = event.target.closest('[data-avatar-index]');
      if (!button || !this.editing || this.avatarClosing) return;
      const index = Number(button.dataset.avatarIndex), item = roster[index];
      if (index !== -1 && (!item || !this.getState().collection[item.name])) return;
      this.draft.avatar = item?.name || null;
      this.render(); this.renderAvatars();
      this.editor.querySelector(`[data-avatar-index="${index}"]`)?.focus();
    });
    this.identity = document.querySelector('.lobby-player-identity');
    this.identity?.addEventListener('click', event => this.open(event));
  }
  limitName() {
    const limited = Array.from(this.nameInput.value).slice(0, 15).join('');
    if (this.nameInput.value !== limited) this.nameInput.value = limited;
  }
  signatureFits(value) {
    return !/[\r\n]/.test(value) && playerSignatureLength(value) <= 60;
  }
  limitSignature() {
    this.signatureInput.value = limitPlayerSignature(this.signatureInput.value);
    this.acceptedSignature = this.signatureInput.value;
  }
  captureDraft() {
    if (!this.editing) return;
    this.draft.name = this.nameInput.value;
    this.draft.signature = this.signatureInput.value;
  }
  hasChanges() {
    this.captureDraft();
    return this.editing && JSON.stringify(this.draft) !== JSON.stringify(this.original);
  }
  commit() {
    this.captureDraft();
    const name = this.draft.name.trim();
    if (name === DEBUG_PLAYER_NAME) {this.rename(this.nameInput); this.setEditing(false); return;}
    if (!validPlayerName(name)) {
      this.nameInput.setCustomValidity('名字必须为 3—15 个字符');
      this.nameInput.reportValidity(); return;
    }
    const avatar = this.draft.avatar;
    if (avatar && !this.getState().collection[avatar]) this.draft.avatar = this.getState().player.avatar;
    // One transaction, only here: blur, Enter and avatar selection never save.
    Object.assign(this.getState().player, {name, avatar:this.draft.avatar, signature:normalizePlayerSignature(this.draft.signature)});
    this.save(); this.update(); this.setEditing(false); this.render();
  }
  setEditing(value) {
    if (value && !this.editing) {
      this.original = editableProfile(this.getState().player);
      this.draft = {...this.original};
    }
    this.editing = value;
    this.dialog.classList.toggle('is-editing', value);
    this.nameInput.readOnly = this.signatureInput.readOnly = !value;
    this.nameInput.setCustomValidity('');
    this.dialog.querySelector('.personalization-avatar').disabled = !value;
    const gear = this.dialog.querySelector('.personalization-gear');
    gear.innerHTML = value ? CHECK : GEAR;
    gear.setAttribute('aria-pressed', String(value));
    gear.setAttribute('aria-label', value ? '保存个人资料' : '编辑个人资料');
    gear.title = value ? '保存修改' : '编辑个人资料';
    if (!value) {this.draft = null; this.original = null;}
  }
  openAvatars() {
    if (!this.editing || this.editor.open || this.avatarClosing) return;
    this.renderAvatars(); this.editor.showModal();
    this.avatarAnimation?.cancel();
    this.backdropAnimation?.cancel();
    if (!isReducedMotion()) {
      this.avatarAnimation = this.editor.animate([
        {transform:'translateX(100%)', opacity:.3}, {transform:'translateX(0)', opacity:1},
      ], {duration:250, easing:'cubic-bezier(.22,1,.36,1)'});
      this.backdropAnimation = this.editor.animate([
        {backdropFilter:'blur(0px)', backgroundColor:'rgba(6,19,19,0)'},
        {backdropFilter:'blur(3px)', backgroundColor:'rgba(6,19,19,.47)'},
      ], {duration:250, easing:'ease-in-out', pseudoElement:'::backdrop', fill:'forwards'});
    } else this.editor.classList.add('backdrop-instant');
  }
  async closeAvatars() {
    if (!this.editor.open || this.avatarClosing) return;
    this.avatarClosing = true;
    const backdrop = getComputedStyle(this.editor, '::backdrop');
    const blur = backdrop.backdropFilter, shade = backdrop.backgroundColor;
    this.avatarAnimation?.cancel();
    this.backdropAnimation?.cancel();
    if (!isReducedMotion()) {
      this.avatarAnimation = this.editor.animate([{transform:'translateX(0)',opacity:1}, {transform:'translateX(100%)',opacity:.3}],
        {duration:250, easing:'cubic-bezier(.4,0,1,1)', fill:'forwards'});
      this.backdropAnimation = this.editor.animate([
        {backdropFilter:blur, backgroundColor:shade},
        {backdropFilter:'blur(0px)', backgroundColor:'rgba(6,19,19,0)'},
      ], {duration:250, easing:'ease-in-out', pseudoElement:'::backdrop', fill:'forwards'});
      await Promise.all([this.avatarAnimation, this.backdropAnimation].map(animation => animation.finished.catch(() => {})));
    }
    this.editor.close(); this.avatarAnimation?.cancel(); this.backdropAnimation?.cancel();
    this.editor.classList.remove('backdrop-instant'); this.avatarClosing = false;
  }
  renderAvatars() {
    const state = this.getState(), selected = this.editing ? this.draft.avatar : state.player.avatar;
    const owned = roster.filter(item => state.collection[item.name]);
    const sorted = [...owned.filter(item => item.name === DEFAULT_OPERATOR), ...owned.filter(item => item.name !== DEFAULT_OPERATOR)];
    const options = sorted.map(item => ({name:item.name, avatar:item.name, index:roster.indexOf(item)}));
    options.push({name:'默认头像', avatar:null, index:-1});
    this.editor.querySelector('#avatar-options').innerHTML = options.map(item => `<button type="button" data-avatar-index="${item.index}" aria-pressed="${selected === item.avatar}">${avatarMarkup(item.avatar)}<span>${item.name}</span></button>`).join('');
  }
  render() {
    const player = this.getState().player, progress = playerProgress(player);
    const shown = this.editing ? this.draft : editableProfile(player);
    this.dialog.querySelector('h1').setAttribute('aria-label', shown.name || '玩家档案');
    this.dialog.querySelector('.personalization-avatar-art').innerHTML = avatarMarkup(shown.avatar);
    if (document.activeElement !== this.nameInput) this.nameInput.value = shown.name;
    if (document.activeElement !== this.signatureInput) {
      this.signatureInput.value = shown.signature;
      this.acceptedSignature = shown.signature;
    }
    this.dialog.querySelector('.personalization-level').textContent = `Lv.${progress.level}`;
    this.dialog.querySelector('.personalization-exp').textContent = progress.maxed ? '已满级' : `${progress.experience.toLocaleString('zh-CN')} / ${progress.required.toLocaleString('zh-CN')} EXP`;
    const bar = this.dialog.querySelector('progress');
    bar.max = progress.maxed ? 1 : progress.required;
    bar.value = progress.maxed ? 1 : progress.experience;
  }
  finishRipple() {
    for (const animation of this.ripple || []) animation.cancel();
    this.ripple = null;
    if (this.closing) {
      this.dialog.close(); this.setEditing(false);
      this.dialog.inert = this.closing = false;
    }
  }
  transition() {
    if (isReducedMotion()) {this.finishRipple(); return;}
    // A close during entry retraces the visible wave instead of jumping to full screen.
    if (this.ripple) {
      // reverse() at time zero would seek to the end before playing backwards.
      if (!this.ripple[0].currentTime) {this.finishRipple(); return;}
      for (const animation of this.ripple) animation.reverse();
      return;
    }
    const box = this.identity.getBoundingClientRect();
    const x = box.left + this.origin.x * box.width, y = box.top + this.origin.y * box.height;
    const radius = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))) + 1;
    const center = `${x}px ${y}px`;
    this.dialog.style.setProperty('--ripple-x', `${x}px`);
    this.dialog.style.setProperty('--ripple-y', `${y}px`);
    this.dialog.style.setProperty('--ripple-size', `${radius * 2}px`);
    const timing = {duration:RIPPLE_DURATION, direction:this.closing ? 'reverse' : 'normal', fill:'both'};
    const wave = {...timing, easing:'cubic-bezier(.28,.45,.35,.94)'};
    const reveal = this.dialog.animate([
      {clipPath:`circle(0px at ${center})`}, {clipPath:`circle(${radius}px at ${center})`},
    ], wave);
    const rings = this.dialog.animate([
      {transform:'translate(-50%,-50%) scale(0)', opacity:1},
      {opacity:.85, offset:.68},
      {transform:'translate(-50%,-50%) scale(1)', opacity:0},
    ], {...wave, pseudoElement:'::after'});
    // All tracks share one clock, including the stagger and its reverse.
    const appear = (selector, start, end) => this.dialog.querySelector(selector).animate([
      {opacity:0, transform:'translateY(6px)', offset:0},
      {opacity:0, transform:'translateY(6px)', offset:start, easing:'ease-out'},
      {opacity:1, transform:'translateY(0)', offset:end},
    ], timing);
    this.ripple = [reveal, rings,
      appear('.personalization-close', .06, .32), appear('.personalization-gear', .29, .61),
      appear('.personalization-avatar', .42, .74), appear('h1', .49, .81),
      appear('.personalization-signature', .56, .88), appear('.personalization-growth', .68, 1),
    ];
    reveal.onfinish = () => this.finishRipple();
  }
  open(event) {
    if (this.dialog.open || this.closing) return;
    // Keep the hit point relative to the nameplate across viewport changes.
    const box = this.identity.getBoundingClientRect();
    this.origin = event.detail ? {x:(event.clientX - box.left) / box.width, y:(event.clientY - box.top) / box.height}
      : {x:1, y:.5}; // Keyboard activation: the avatar is centered on the right edge.
    this.setEditing(false); this.render(); this.dialog.showModal();
    this.transition();
  }
  close() {
    if (!this.dialog.open || this.closing) return;
    if (this.hasChanges()) {
      if (!this.discard.open) {this.discard.showModal(); this.discard.querySelector('[data-keep]').focus();}
      return;
    }
    this.exit();
  }
  exit() {
    if (this.closing) return;
    this.dialog.inert = this.closing = true;
    this.avatarAnimation?.cancel(); this.backdropAnimation?.cancel(); this.editor.close();
    this.transition();
  }
}
