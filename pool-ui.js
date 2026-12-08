import {POOLS,activePool,poolOperators,operatorPortrait} from './gacha.js';
const $=selector=>document.querySelector(selector);
const escape=value=>String(value).replace(/[&<>"]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[char]));
export class PoolUI {
  constructor({getState,save,update,openRoster}){
    Object.assign(this,{getState,save,update,openRoster});
    this.switching = false;
    document.querySelectorAll('[data-pool-step]').forEach(button=>button.addEventListener('click',()=>{
      this.switchPool(Number(button.dataset.poolStep));
    }));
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
      const portrait=operatorPortrait(item);
      const generic=portrait.endsWith('.svg')?' data-art="generic"':'';
      const badge=item.limited?'限定':pool.upNames.includes(item.name)?'UP':'六星';
      return `<figure class="pair-card pair-${index%2}" style="--i:${index}"${generic}>
        <div class="pair-frame"><img src="${portrait}" alt="${escape(item.name)}立绘"><span class="pair-badge">${badge}</span></div>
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
    const pool=activePool(this.getState()),standard=!pool.limited;
    document.querySelectorAll('[data-pool]').forEach(button=>{button.classList.toggle('selected',button.dataset.pool===pool.id);button.setAttribute('aria-pressed',String(button.dataset.pool===pool.id));});
    const banner=$('.banner');banner.innerHTML=this.bannerMarkup(pool);banner.classList.toggle('programming-banner',standard);
    const six=poolOperators(pool).filter(x=>x.stars===6);
    const previews=six.slice(0,4);
    $('#preview-grid').innerHTML=previews.map((item,i)=>`<button class="operator-preview" data-preview="${i}"><div class="mini-portrait portrait-${i}"><img src="${operatorPortrait(item)}" alt=""></div><div class="operator-info"><span>★★★★★★</span><h3>${escape(item.name)}</h3><p>${pool.upNames.includes(item.name)?'本期 UP · 概率提升':escape(item.role)}</p></div><span class="preview-arrow">↗</span></button>`).join('');
    banner.setAttribute('aria-label',pool.name);
  }
  openRules(){
    const pool=activePool(this.getState()),operators=poolOperators(pool),otherSix=operators.filter(x=>x.stars===6&&!pool.upNames.includes(x.name)).length;
    const upNames=pool.upNames.join('、');
    const upParagraph=otherSix===0
      ? `本期六星全部为 UP：<b>${upNames}</b>，获得六星时必定为其中之一${pool.upNames.length>1?'，两者均分概率':''}。`
      : `本期六星 UP：<b>${upNames}</b>。获得六星时有 <b>50%</b> 概率为 UP，其余 ${otherSix} 名六星均分剩余 50%。`;
    const standardParagraph=`连续 ${pool.upGuarantee||150} 抽未获得「${pool.upNames[0]}」后，下一次抽到六星时必为「${pool.upNames[0]}」；第 ${(pool.upGuarantee||150)+1} 抽可能仍为其他星级。抽到 UP 后未出 UP 计数归零。普通池不产出寻访数据契约，普通池六星不能在契约商店兑换。`;
    $('#rules-dialog .eyebrow').textContent=pool.name+' / 概率公示';
    $('#rules-dialog .rules-body').innerHTML=`<p>${upParagraph}</p><div class="rate-grid"><div><b>2%</b><span>★★★★★★</span></div><div><b>8%</b><span>★★★★★</span></div><div><b>50%</b><span>★★★★</span></div><div><b>40%</b><span>★★★</span></div></div><h3>六星递增保底</h3><p>本池连续 50 抽未获得六星，第 51 抽概率提升至 4%，此后每抽再提高 2 个百分点，第 99 抽必出六星。获得任意六星后重置为 2%。提升的概率按比例扣减其他星级概率。</p><h3>${pool.limited?'限定寻访数据契约':`${pool.upGuarantee||150} 抽后六星 UP 保障`}</h3><p>${pool.limited?'每次本池寻访获得 1 份本池契约，300 份可兑换池内任意六星，含本期限定。普通池不产出契约，普通池六星不能在契约商店兑换。':standardParagraph}</p><h3>首次寻访保障</h3><p>每个池首次 10 抽内必得至少一名五星或六星，单抽与十连共用本池进度，仅生效一次。两个池的六星保底、首次保障及未出 UP 次数独立，切换卡池不会重置。</p><h3>寻访与档案</h3><p>本池包含 ${operators.length} 名干员，一星、二星获取概率为 0%。普通池与限定池的六星、五星完全分开，部分四星、三星共享。优先扣寻访凭证，不足部分每抽 600 合成玉，资源共用。</p>`;
    $('#rules-dialog').showModal();
  }
}
