import {roster} from './gacha.js';
import {avatarMarkup,validPlayerName,DEBUG_PLAYER_NAME} from './player.js';
import {isAwakened,displayPortrait,selectedSkin,setSelectedSkin} from './levels.js';
import {playTone} from './audio.js';

export const LOBBY_PORTRAIT_KEY = 'gachamu-lobby-operator';

export class SettingsUI {
  constructor({getState,save,update,onDebug}) {
    Object.assign(this,{getState,save,update,onDebug});
    this.nameDialog = document.createElement('dialog');
    this.nameDialog.className = 'profile-dialog';
    this.nameDialog.setAttribute('aria-labelledby','player-name-title');
    this.nameDialog.innerHTML = `<form id="player-name-form"><h2 id="player-name-title">你想叫什么名字？</h2><label for="player-name-input">玩家名称</label><input id="player-name-input" name="player-name" required autocomplete="nickname" placeholder="3—15 个字符" autofocus><button class="profile-primary" type="submit">确认名字</button></form>`;
    this.nameDialog.addEventListener('cancel',event=>event.preventDefault());
    this.nameDialog.querySelector('input').addEventListener('input',event=>event.target.setCustomValidity(''));
    this.nameDialog.querySelector('form').addEventListener('submit',event=>{
      event.preventDefault();
      const input = this.nameDialog.querySelector('input');
      this.submitName(input,true);
    });
    this.dialog = document.createElement('dialog');
    this.dialog.className = 'profile-dialog settings-dialog';
    this.dialog.setAttribute('aria-labelledby','settings-title');
    this.dialog.innerHTML = `
      <div class="settings-heading"><h2 id="settings-title">设置</h2><button type="button" class="settings-close" aria-label="关闭设置">×</button></div>
      <div class="settings-tabs" role="tablist" aria-label="设置分类">
        <button type="button" role="tab" data-settings-tab="general" aria-selected="true">基础设置</button>
        <button type="button" role="tab" data-settings-tab="avatar" aria-selected="false">更换头像</button>
        <button type="button" role="tab" data-settings-tab="portrait" aria-selected="false">主界面立绘</button>
        <button type="button" role="tab" data-settings-tab="global-portrait" aria-selected="false">全局立绘</button>
      </div>
      <section class="settings-panel" data-settings-panel="general">
        <form id="rename-form"><label for="rename-input">玩家名称</label><div class="rename-controls"><input id="rename-input" required placeholder="3—15 个字符"><button class="profile-primary" type="submit">修改名字</button></div></form>
        <label class="sound-setting"><span>游戏音效</span><input type="checkbox" id="settings-sound"></label>
      </section>
      <section class="settings-panel" data-settings-panel="avatar" hidden>
        <p class="settings-hint">只能选择已获得的干员。</p>
        <div id="avatar-options" class="avatar-options"></div>
      </section>
      <section class="settings-panel" data-settings-panel="portrait" hidden>
        <p class="settings-hint">只能选择已获得的干员，显示在大厅左侧。</p>
        <div id="portrait-options" class="portrait-options"></div>
      </section>
      <section class="settings-panel" data-settings-panel="global-portrait" hidden>
        <p class="settings-hint">切换角色在所有界面使用的立绘；觉醒立绘需要达到满级。</p>
        <div id="global-portrait-options" class="global-portrait-options"></div>
      </section>`;
    this.dialog.querySelector('#rename-form').addEventListener('submit',event=>{event.preventDefault();this.submitName(this.dialog.querySelector('#rename-input'),false);});
    this.dialog.querySelector('#rename-input').addEventListener('input',event=>event.target.setCustomValidity(''));
    this.dialog.querySelector('.settings-close').addEventListener('click',()=>this.dialog.close());
    this.dialog.querySelector('.settings-tabs').addEventListener('click',event=>{
      const tab = event.target.closest('[data-settings-tab]');
      if (tab) this.selectTab(tab.dataset.settingsTab);
    });
    this.dialog.querySelector('#settings-sound').addEventListener('change',event=>{
      this.getState().sound = event.target.checked;this.save();this.update();
      if (event.target.checked) playTone(3,true);
    });
    this.dialog.querySelector('#avatar-options').addEventListener('click',event=>{
      const button = event.target.closest('[data-avatar-index]');
      if (!button) return;
      const item = roster[Number(button.dataset.avatarIndex)];
      if (item && !this.getState().collection[item.name]) return;
      this.getState().player.avatar = item?.name || null;
      this.save();this.update();this.renderAvatarOptions();
      this.dialog.querySelector(`[data-avatar-index="${button.dataset.avatarIndex}"]`)?.focus();
    });
    this.dialog.querySelector('#portrait-options').addEventListener('click',event=>{
      const button = event.target.closest('[data-lobby-operator]');
      if (!button) return;
      const name = button.dataset.lobbyOperator;
      if (!this.getState().collection[name]) return;
      try { localStorage.setItem(LOBBY_PORTRAIT_KEY,name); } catch {}
      this.renderPortraitOptions();
      window.dispatchEvent(new CustomEvent('lobby-portrait-change',{detail:{name}}));
      this.dialog.querySelector(`[data-lobby-operator="${name}"]`)?.focus();
    });
    this.dialog.querySelector('#global-portrait-options').addEventListener('click',event=>{
      const button = event.target.closest('[data-global-portrait-name]');
      if (!button) return;
      const name = button.dataset.globalPortraitName;
      const variant = button.dataset.globalPortraitVariant || 'default';
      const item = roster.find(entry=>entry.name===name);
      if (!item) return;
      if (variant === 'awakened' && !isAwakened(this.getState(),item)) return;
      setSelectedSkin(name,variant);
      this.renderGlobalPortraitOptions();
      this.renderPortraitOptions();
      window.dispatchEvent(new CustomEvent('global-portrait-change',{detail:{name,variant}}));
      window.dispatchEvent(new CustomEvent('lobby-portrait-change',{detail:{name}}));
      this.dialog.querySelector(`[data-global-portrait-name="${name}"][data-global-portrait-variant="${variant}"]`)?.focus();
    });
    document.body.append(this.nameDialog,this.dialog);
    document.querySelector('.settings-button').addEventListener('click',()=>this.open());
    this.observer = new MutationObserver(()=>this.ensureNamed());
    this.observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-screen']});
    const loader = document.querySelector('#page-loader');
    if (loader) this.observer.observe(loader,{attributes:true,attributeFilter:['hidden']});
    this.ensureNamed();
  }
  selectTab(name) {
    for (const button of this.dialog.querySelectorAll('[data-settings-tab]')) {
      button.setAttribute('aria-selected',String(button.dataset.settingsTab === name));
    }
    for (const panel of this.dialog.querySelectorAll('[data-settings-panel]')) {
      panel.hidden = panel.dataset.settingsPanel !== name;
    }
  }
  submitName(input,initial) {
    const name = input.value.trim();
    if (name === DEBUG_PLAYER_NAME) {
      this.nameDialog.close();this.dialog.close();input.value='';this.onDebug();return;
    }
    if (!validPlayerName(name)) {
      input.setCustomValidity('名字必须为 3—15 个字符');input.reportValidity();return;
    }
    this.getState().player.name = name;this.save();this.update();
    if (initial) this.nameDialog.close();
  }
  ensureNamed() {
    if (this.getState().player.name && this.nameDialog.open) this.nameDialog.close();
    const loader = document.querySelector('#page-loader');
    if (document.documentElement.dataset.screen !== 'menu' || (loader && !loader.hidden)) return;
    if (!this.getState().player.name && !this.nameDialog.open) {
      if (this.dialog.open) this.dialog.close();
      this.nameDialog.showModal();
    }
  }
  renderAvatarOptions() {
    const state = this.getState();
    const options = [{name:'默认头像',avatar:null,index:-1},...roster.filter(item=>state.collection[item.name]).map(item=>({name:item.name,avatar:item.name,index:roster.indexOf(item)}))];
    this.dialog.querySelector('#avatar-options').innerHTML = options.map(item=>`<button type="button" data-avatar-index="${item.index}" aria-pressed="${state.player.avatar===item.avatar}">${avatarMarkup(item.avatar)}<span>${item.name}</span></button>`).join('');
  }
  renderPortraitOptions() {
    const state = this.getState();
    const owned = roster.filter(item=>state.collection[item.name]);
    let current = '';
    try { current = localStorage.getItem(LOBBY_PORTRAIT_KEY) || ''; } catch {}
    if (current.endsWith('|awakened')) current = current.slice(0, -9);
    if (!current && owned.length) {
      current = owned[0].name;
      try { localStorage.setItem(LOBBY_PORTRAIT_KEY, current); } catch {}
    }
    const container = this.dialog.querySelector('#portrait-options');
    if (!owned.length) {
      container.innerHTML = '<p class="settings-empty">还没有已获得的干员，先去寻访结识一位吧。</p>';
      return;
    }
    container.innerHTML = owned.map(item=>`<button type="button" data-lobby-operator="${item.name}" aria-pressed="${item.name===current}"><img src="${displayPortrait(state,item)}" alt="${item.name}立绘"><span>${item.name}</span></button>`).join('');
  }
  renderGlobalPortraitOptions() {
    const state = this.getState();
    const items = roster.filter(item=>item.awakenedPortrait);
    const container = this.dialog.querySelector('#global-portrait-options');
    if (!items.length) {
      container.innerHTML = '<p class="settings-empty">当前没有拥有多套立绘的角色。</p>';
      return;
    }
    container.innerHTML = items.map(item=>{
      const unlocked = isAwakened(state,item);
      const selected = selectedSkin(item.name);
      const current = selected === 'default' ? 'default' : (selected === 'awakened' && unlocked ? 'awakened' : (unlocked && !selected ? 'awakened' : 'default'));
      const artDefault = item.portrait || 'character.webp';
      return `<article class="global-portrait-card"><b>${item.name}</b><div class="global-portrait-variants">
        <button type="button" data-global-portrait-name="${item.name}" data-global-portrait-variant="default" aria-pressed="${current==='default'}"><img src="${artDefault}" alt="${item.name}默认立绘"><span>默认</span></button>
        <button type="button" data-global-portrait-name="${item.name}" data-global-portrait-variant="awakened" aria-pressed="${current==='awakened'}" ${unlocked?'':'disabled'}><img src="${item.awakenedPortrait}" alt="${item.name}觉醒立绘"><span>觉醒${unlocked?'':' · 未解锁'}</span></button>
      </div></article>`;
    }).join('');
  }
  renderOptions() {
    this.renderAvatarOptions();
    this.renderPortraitOptions();
    this.renderGlobalPortraitOptions();
  }
  open() {
    this.dialog.querySelector('#rename-input').value = this.getState().player.name;
    this.dialog.querySelector('#settings-sound').checked = this.getState().sound;
    this.selectTab('general');
    this.renderOptions();
    this.dialog.showModal();
  }
}
