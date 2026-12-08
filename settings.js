import {roster} from './gacha.js';
import {avatarMarkup,validPlayerName,DEBUG_PLAYER_NAME} from './player.js';
import {playTone} from './audio.js';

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
    this.dialog.innerHTML = `<div class="settings-heading"><h2 id="settings-title">设置</h2><button type="button" class="settings-close" aria-label="关闭设置">×</button></div><form id="rename-form"><label for="rename-input">玩家名称</label><div class="rename-controls"><input id="rename-input" required placeholder="3—15 个字符"><button class="profile-primary" type="submit">修改名字</button></div></form><label class="sound-setting"><span>游戏音效</span><input type="checkbox" id="settings-sound"></label><h3>玩家头像</h3><div id="avatar-options" class="avatar-options"></div>`;
    this.dialog.querySelector('#rename-form').addEventListener('submit',event=>{event.preventDefault();this.submitName(this.dialog.querySelector('#rename-input'),false);});
    this.dialog.querySelector('#rename-input').addEventListener('input',event=>event.target.setCustomValidity(''));
    this.dialog.querySelector('.settings-close').addEventListener('click',()=>this.dialog.close());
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
      this.save();this.update();this.renderOptions();
      this.dialog.querySelector(`[data-avatar-index="${button.dataset.avatarIndex}"]`).focus();
    });
    document.body.append(this.nameDialog,this.dialog);
    document.querySelector('.settings-button').addEventListener('click',()=>this.open());
    this.observer = new MutationObserver(()=>this.ensureNamed());
    this.observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-screen']});
    const loader = document.querySelector('#page-loader');
    if (loader) this.observer.observe(loader,{attributes:true,attributeFilter:['hidden']});
    this.ensureNamed();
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
  renderOptions() {
    const state = this.getState();
    const options = [{name:'默认头像',avatar:null,index:-1},...roster.filter(item=>state.collection[item.name]).map(item=>({name:item.name,avatar:item.name,index:roster.indexOf(item)}))];
    this.dialog.querySelector('#avatar-options').innerHTML = options.map(item=>`<button type="button" data-avatar-index="${item.index}" aria-pressed="${state.player.avatar===item.avatar}">${avatarMarkup(item.avatar)}<span>${item.name}</span></button>`).join('');
  }
  open() {
    this.dialog.querySelector('#rename-input').value = this.getState().player.name;
    this.dialog.querySelector('#settings-sound').checked = this.getState().sound;
    this.renderOptions();this.dialog.showModal();
  }
}
