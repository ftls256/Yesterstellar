import {POOLS,activePool,poolOperators,poolPreviewPortrait} from './gacha.js';
import {displayPortrait} from './levels.js';
const $=selector=>document.querySelector(selector);
const escape=value=>String(value).replace(/[&<>"]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[char]));
export class PoolUI {
  constructor({getState,save,update,openRoster}){
    Object.assign(this,{getState,save,update,openRoster});
    this.switching = false;
    document.querySelectorAll('[data-pool-step]').forEach(button=>button.addEventListener('click',()=>{
      this.switchPool(Number(button.dataset.poolStep));
    }));
    if (POOLS.length < 2) document.querySelectorAll('[data-pool-step]').forEach(button=>button.hidden = true);
    $('#preview-grid').addEventListener('click',event=>{if(event.target.closest('[data-preview]'))this.openRoster(6);});
  }
  advancePool(step) {
    const current = POOLS.findIndex(pool=>pool.id===activePool(this.getState()).id);
    const next = (current+step+POOLS.length)%POOLS.length;
    this.getState().activePoolId=POOLS[next].id;this.save();this.render();this.update();
  }
  // 切池：旧卡池整体向一侧滑出，新卡池从另一侧滑入。
  switchPool(step) {
    if (!step || this.switching) return;
    const banner = $('.banner');
    const stage = banner?.parentElement;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!banner || !stage || reduce) { this.advancePool(step); return; }
    this.switching = true;
    const direction = step > 0 ? 1 : -1;
    const stageRect = stage.getBoundingClientRect();
    const rect = banner.getBoundingClientRect();
    const ghost = banner.cloneNode(true);
    ghost.classList.add('banner-ghost');
    Object.assign(ghost.style, {
      position: 'absolute',
      left: `${rect.left - stageRect.left}px`,
      top: `${rect.top - stageRect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      margin: '0',
      zIndex: '4',
      pointerEvents: 'none',
    });
    stage.append(ghost);
    this.advancePool(step);
    banner.style.transform = `translateX(${direction * 18}%)`;
    banner.style.opacity = '0';
    const timing = { duration: 360, easing: 'cubic-bezier(.22,.75,.25,1)' };
    const out = ghost.animate(
      [{ transform: 'translateX(0)', opacity: 1 }, { transform: `translateX(${-direction * 18}%)`, opacity: 0 }],
      { ...timing, fill: 'forwards' }
    );
    const enter = banner.animate(
      [{ transform: `translateX(${direction * 18}%)`, opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }],
      timing
    );
    Promise.allSettled([out.finished, enter.finished]).then(() => {
      ghost.remove();
      banner.style.transform = '';
      banner.style.opacity = '';
      this.switching = false;
    });
  }
  bannerMarkup(pool){
    const banner=pool.banner||{};
    const six=poolOperators(pool).filter(x=>x.stars===6);
    const ups=pool.upNames.map(name=>six.find(x=>x.name===name)).filter(Boolean);
    const art=[...ups,...six.filter(x=>!pool.upNames.includes(x.name))];
    const cards=art.map((item,index)=>{
      const portrait=poolPreviewPortrait(item,pool);
      const generic=portrait.endsWith('character.webp')?' data-art="generic"':'';
      const badge=pool.upNames.includes(item.name)?'UP':'';
      const badgeMarkup=badge?`<span class="pair-badge">${badge}</span>`:'';
      return `<figure class="pair-card pair-${index%2}" style="--i:${index}"${generic}>
        <div class="pair-frame"><img src="${portrait}" alt="${escape(item.name)}立绘">${badgeMarkup}</div>
        <figcaption><span class="pair-stars">★★★★★★</span><strong>${escape(item.name)}</strong><small>${escape(item.role)}</small></figcaption>
      </figure>`;
    }).join('');
    const backdrop = banner.background
      ? `<div class="banner-bg" style="background-image:url('${escape(banner.background)}')"></div><div class="banner-shade" aria-hidden="true"></div>`
      : '';
    return `${backdrop}<div class="banner-grid"></div>
      <div class="banner-top"><span class="pill"><span></span> ${banner.pill||pool.name}</span><span class="banner-no">${banner.no||''}</span></div>
      <div class="hero-copy"><div class="hero-kicker"><span></span> ${banner.kicker||''}</div><h2>${banner.title?.join(' · ')||pool.name}<span class="title-square">▰</span></h2><div class="hero-line"></div><p>${banner.description||''}</p><div class="limited-caption"><span>${banner.caption||''}</span><b>★★★★★★</b></div><div class="up-label"><strong>${banner.upRate??50}<small>%</small></strong><span>${banner.upNote||''}</span><i>↑</i></div></div>
      <div class="character-art pair">${cards}</div>
      <div class="art-coordinate">${banner.coordinate||''}</div>
      <div class="banner-bottom"><span>${banner.footer||pool.name}</span><span>${banner.tagline||''}</span></div>`;
  }
  render(){
    const pool=activePool(this.getState());
    document.querySelectorAll('[data-pool]').forEach(button=>{button.classList.toggle('selected',button.dataset.pool===pool.id);button.setAttribute('aria-pressed',String(button.dataset.pool===pool.id));});
    const banner=$('.banner');banner.innerHTML=this.bannerMarkup(pool);
    banner.classList.toggle('programming-banner',pool.theme==='programming');
    banner.classList.toggle('resonance-banner',pool.theme==='resonance');
    const six=poolOperators(pool).filter(x=>x.stars===6);
    const previews=six.slice(0,5);
    $('#preview-grid').innerHTML=previews.map((item,i)=>`<button class="operator-preview" data-preview="${i}"><div class="mini-portrait portrait-${i}"><img src="${displayPortrait(this.getState(), item)}" alt=""></div><div class="operator-info"><span>★★★★★★</span><h3>${escape(item.name)}</h3><p>${escape(item.role)} · 六星均分概率</p></div><span class="preview-arrow">↗</span></button>`).join('');
    banner.setAttribute('aria-label',pool.name);
  }
  openRules(){
    const pool=activePool(this.getState()),operators=poolOperators(pool),six=operators.filter(x=>x.stars===6);
    const sixNames=six.map(x=>x.name).join('、');
    const contractParagraph=pool.contracts
      ? `每次寻访获得 1 份寻访数据契约（全卡池通用），300 份可兑换池内任意六星（${sixNames}）。`
      : '本池不产出寻访数据契约。';
    $('#rules-dialog .eyebrow').textContent=pool.name+' / 概率公示';
    $('#rules-dialog .rules-body').innerHTML=`<p>本期六星共 <b>${six.length}</b> 名：<b>${sixNames}</b>。获得六星时，${six.length} 名六星均分概率，各 <b>${Math.round(100/six.length)}%</b>。</p><div class="rate-grid"><div><b>2%</b><span>★★★★★★</span></div><div><b>8%</b><span>★★★★★</span></div><div><b>90%</b><span>★★★★</span></div></div><h3>六星递增保底</h3><p>本池连续 50 抽未获得六星，第 51 抽概率提升至 4%，此后每抽再提高 2 个百分点，第 99 抽必出六星。获得任意六星后重置为 2%。提升的概率按比例扣减其他星级概率。</p><h3>寻访数据契约</h3><p>${contractParagraph}</p><h3>首次寻访保障</h3><p>本池首次 10 抽内必得至少一名五星或六星，单抽与十连共用本池进度，仅生效一次。</p><h3>寻访与档案</h3><p>本池包含 ${operators.length} 名干员，三星获取概率为 0%。四星基础模板也会参与抽取，但不展示在名单中。同星级干员等概率出现。优先扣寻访凭证，不足部分每抽 600 合成玉，资源共用。</p>`;
    $('#rules-dialog').showModal();
  }
}
