import {avatarMarkup} from './player.js';
import {checkSaveIntegrity, checkStateIntegrity, subscribeIntegrity} from './save-integrity.js';
export class GameTopbar {
  constructor({getState}) {
    this.getState = getState;
    this.home = document.documentElement.dataset.page === 'home';
    this.isRecruitment = document.body.classList.contains('recruitment-page');
    this.isShop = document.body.classList.contains('shop-page');
    this.element = document.createElement('header');
    this.element.className = 'topbar game-topbar';
    this.element.setAttribute('aria-label','游戏顶栏');
    this.element.innerHTML = `<a class="return-home" href="./#menu">← 返回主界面</a><div class="top-actions"><a class="resource resource-link" href="shop.html"><span class="currency-icon ordinary" aria-hidden="true">▱</span><span class="resource-name">普通凭证</span><b id="top-ordinary">0</b></a><a class="resource resource-link" href="shop.html"><span class="currency-icon advanced" aria-hidden="true">▱</span><span class="resource-name">高级凭证</span><b id="top-advanced">0</b></a><a class="resource resource-link" href="shop.html"><span class="currency-icon contract" aria-hidden="true">▣</span><span class="resource-name">寻访数据契约</span><b id="top-contracts">0</b></a><a class="resource resource-link" href="shop.html"><span class="ticket-icon" aria-hidden="true"></span><span class="resource-name">寻访凭证</span><b id="ticket-balance">0</b></a><a class="resource resource-link" href="stardust.html"><span class="currency-icon stardust" aria-hidden="true">✦</span><span class="resource-name">星屑币</span><b id="stardust-balance">0</b><span class="resource-plus" aria-hidden="true">+</span></a><a class="resource source resource-link" href="recruitment.html#farm"><span>◇</span><span class="resource-name">合成玉</span><b id="jade-balance">0</b><span class="resource-plus" aria-hidden="true">+</span></a></div>`;
    if (!this.isRecruitment) this.element.querySelector('#ticket-balance')?.closest('.resource')?.remove();
    if (!this.isShop) {
      for (const id of ['top-ordinary','top-advanced','top-contracts']) {
        this.element.querySelector(`#${id}`)?.closest('.resource')?.remove();
      }
    }
    const previous = document.querySelector('.topbar');
    if (previous) previous.replaceWith(this.element);
    else document.body.prepend(this.element);
    if (this.home) {
      this.element.querySelector('.return-home').remove();
      this.identity = document.createElement('div');
      this.identity.className = 'player-identity';
      this.element.prepend(this.identity);
    }
    subscribeIntegrity(flagged => {
      if (flagged) this.getState().cheated = true;
      this.element.classList.toggle('is-cheated',flagged);
    });
    this.update();
  }
  update() {
    const state = this.getState();
    if (checkSaveIntegrity() || checkStateIntegrity(state)) state.cheated = true;
    this.element.classList.toggle('is-cheated', state.cheated === true);
    for (const [id,value] of [['ticket-balance',state.tickets],['jade-balance',state.jade],['stardust-balance',state.stardust],['top-ordinary',state.ordinary],['top-advanced',state.advanced],['top-contracts',state.contracts]]) {
      const node = this.element.querySelector(`#${id}`);
      if (!node) continue;
      const text = value.toLocaleString('zh-CN');
      if (node.textContent !== text) node.textContent = text;
    }
    if (this.home) {
      const player = state.player || {name:'',avatar:null};
      const signature = JSON.stringify(player);
      if (this.identity.dataset.player !== signature) {
        this.identity.dataset.player = signature;
        this.identity.innerHTML = avatarMarkup(player.avatar) + '<span class="player-name"></span>';
        this.identity.querySelector('.player-name').textContent = player.name || '新玩家';
      }
    }
  }
}
