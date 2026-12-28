import {roster,operatorPortrait,DEFAULT_OPERATOR} from './gacha.js';
import {validPlayerName,DEBUG_PLAYER_NAME} from './player.js';
import {PlayerPersonalization} from './player-personalization.js';
import {isAwakened} from './levels.js';
import {playTone,setMusicEnabled,getMusicEnabled,getMusicVolume,setMusicVolume} from './audio.js';
import {isReducedMotion, setReducedMotion} from './motion-preference.js';

export const LOBBY_PORTRAIT_KEY = 'gachamu-lobby-operator';

function withDefaultOperatorFirst(list) {
  const starter = list.find(item => item.name === DEFAULT_OPERATOR);
  return starter ? [starter, ...list.filter(item => item !== starter)] : list;
}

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
        <button type="button" role="tab" data-settings-tab="portrait" aria-selected="false">主界面立绘</button>
      </div>
      <section class="settings-panel" data-settings-panel="general">
        <label class="sound-setting"><span>游戏音效</span><input type="checkbox" id="settings-sound"></label>
        <label class="sound-setting music-setting"><span>背景音乐</span><input type="checkbox" id="settings-music" checked></label>
        <label class="music-volume-setting" for="settings-music-volume"><span>音乐音量</span><input type="range" id="settings-music-volume" min="0" max="100" step="1"><output id="settings-music-volume-value" for="settings-music-volume"></output></label>
        <label class="sound-setting motion-setting"><span>减少动态效果</span><input type="checkbox" id="settings-motion"></label>
      </section>
      <section class="settings-panel" data-settings-panel="portrait" hidden>
        <div id="portrait-options" class="portrait-options"></div>
      </section>`;
    this.dialog.querySelector('.settings-close').addEventListener('click',()=>this.dialog.close());
    this.dialog.querySelector('.settings-tabs').addEventListener('click',event=>{
      const tab = event.target.closest('[data-settings-tab]');
      if (tab) this.selectTab(tab.dataset.settingsTab);
    });
    this.dialog.querySelector('#settings-sound').addEventListener('change',event=>{
      this.getState().sound = event.target.checked;this.save();this.update();
      if (event.target.checked) playTone(3,true);
    });
    this.dialog.querySelector('#settings-music').addEventListener('change',event=>{
      setMusicEnabled(event.target.checked);
    });
    this.dialog.querySelector('#settings-music-volume').addEventListener('input',event=>{
      setMusicVolume(Number(event.target.value)/100);
      this.dialog.querySelector('#settings-music-volume-value').textContent=event.target.value+'%';
    });
    this.dialog.querySelector('#settings-motion').addEventListener('change',event=>{
      setReducedMotion(event.target.checked);
    });
    this.dialog.querySelector('#portrait-options').addEventListener('click',event=>{
      const button = event.target.closest('[data-lobby-operator]');
      if (!button) return;
      const name = button.dataset.lobbyOperator;
      if (!this.getState().collection[name]) return;
      const item = roster.find(item=>item.name===name);
      const variant = button.dataset.lobbyVariant || 'default';
      if (variant === 'awakened' && !isAwakened(this.getState(),item)) return;
      const key = variant === 'awakened' ? `${name}|awakened` : name;
      try { localStorage.setItem(LOBBY_PORTRAIT_KEY,key); } catch {}
      this.renderPortraitOptions();
      window.dispatchEvent(new CustomEvent('lobby-portrait-change',{detail:{name}}));
      this.dialog.querySelector(`[data-lobby-operator="${name}"][data-lobby-variant="${variant}"]`)?.focus();
    });
    document.body.append(this.nameDialog,this.dialog);
    this.personalization = new PlayerPersonalization({getState,save,update,rename:input=>this.submitName(input,false)});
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
      this.nameDialog.close();this.dialog.close();
      this.personalization.editor.close();this.personalization.dialog.close();
      input.value='';this.onDebug();return;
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
  renderPortraitOptions() {
    const state = this.getState();
    const owned = withDefaultOperatorFirst(roster.filter(item=>state.collection[item.name]));
    let current = '';
    try { current = localStorage.getItem(LOBBY_PORTRAIT_KEY) || ''; } catch {}
    if (!current && owned.length) {
      current = owned[0].name;
      try { localStorage.setItem(LOBBY_PORTRAIT_KEY, current); } catch {}
    }
    const container = this.dialog.querySelector('#portrait-options');
    if (!owned.length) {
      container.innerHTML = '<p class="settings-empty">还没有已获得的干员，先去寻访结识一位吧。</p>';
      return;
    }
    container.innerHTML = owned.flatMap(item=>{
      const variants = [{key:item.name,variant:'default',src:operatorPortrait(item)}];
      if (isAwakened(state,item)) variants.push({key:`${item.name}|awakened`,variant:'awakened',src:item.awakenedPortrait});
      return variants.map(art=>`<button type="button" data-lobby-operator="${item.name}" data-lobby-variant="${art.variant}" aria-pressed="${art.key===current}"><img src="${art.src}" alt="${item.name}立绘"><span>${item.name}</span></button>`);
    }).join('');
  }
  renderOptions() {
    this.renderPortraitOptions();
    if (this.personalization.dialog.open) this.personalization.render();
    if (this.personalization.editor.open) this.personalization.renderAvatars();
  }
  open() {
    this.dialog.querySelector('#settings-sound').checked = this.getState().sound;
    this.dialog.querySelector('#settings-music').checked = getMusicEnabled();
    const volume=Math.round(getMusicVolume()*100);
    this.dialog.querySelector('#settings-music-volume').value=String(volume);
    this.dialog.querySelector('#settings-music-volume-value').textContent=volume+'%';
    this.dialog.querySelector('#settings-motion').checked = isReducedMotion();
    this.selectTab('general');
    this.renderOptions();
    this.dialog.showModal();
  }
}
