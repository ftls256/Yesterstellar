export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

export function skillButtons(skills = [], {attribute = 'data-skill', selected = -1} = {}) {
  return Array.from({length:3}, (_, index) => {
    const skill = skills[index];
    return `<button type="button" ${attribute}="${index}" aria-pressed="${!!skill && selected === index}" ${skill ? '' : 'disabled'}>${escapeHtml(skill?.name || '-')}</button>`;
  }).join('');
}

export function skillDescription(skill) {
  if (!skill) return '';
  const meta = [skill.kind === 'resident' ? '驻场技能' : '瞬发技能'];
  if (skill.spCost) meta.push(`技力 ${skill.initialSp || 0} / ${skill.spCost}`);
  if (skill.spMode) meta.push(skill.spMode === 'passive' ? '被动 · 自动开启' : skill.spMode === 'hit' ? '受击回复' : '自动回复');
  if (skill.duration) meta.push(`持续 ${skill.duration} 回合`);
  if (skill.cooldown) meta.push(`冷却 ${skill.cooldown} 回合`);
  return `<article class="dossier-skill"><h4>${escapeHtml(skill.name)}</h4><small>${escapeHtml(meta.join(' · '))}</small><p>${escapeHtml(skill.text || '暂无技能介绍')}</p></article>`;
}

export function dossierMarkup(item) {
  const rows = [['等级',item.level || 1],['费用',item.cost],['攻击',item.atk],['防御',item.def],['法抗',item.res],['再部署',`${item.cooldown} 回合`]];
  return `<div class="dossier-top"><div class="dossier-art"><img src="${escapeHtml(item.portrait)}" alt="${escapeHtml(item.name)}立绘" draggable="false"></div><div class="dossier-summary"><div class="dossier-stars">${'★'.repeat(item.stars)}</div><h2>${escapeHtml(item.name)}</h2><p>${escapeHtml(item.cls)} · ${escapeHtml(item.branch)}</p><div class="dossier-health"><i></i></div><small>${item.maxHp} / ${item.maxHp}</small><table>${rows.map(([label,value])=>`<tr><th>${label}</th><td>${escapeHtml(value)}</td></tr>`).join('')}</table></div></div><div class="dossier-body"><h3>技能</h3>${(item.skills || []).map(skillDescription).join('') || '<p>暂无技能</p>'}${item.chain ? `<h3>连携</h3><h4>${escapeHtml(item.chain.name)}</h4><p>${escapeHtml(item.chain.text)}</p>` : ''}<h3>天赋</h3>${(item.talents || []).map(t=>`<h4>${escapeHtml(t.name)}</h4><p>${escapeHtml(t.desc)}</p>`).join('') || '<p>暂无天赋</p>'}</div>`;
}

const artBounds = new Map();
// 按不透明内容适配，透明画布留白不再把人物挤成小方框。
export function fitDossierArt(container) {
  const frame = container.querySelector('.dossier-art');
  const img = frame?.querySelector('img');
  if (!img) return;
  const fit = ()=>{
    if (!img.isConnected || !img.naturalWidth) return;
    let bounds = artBounds.get(img.src);
    if (!bounds) {
      bounds = {x:0,y:0,w:1,h:1};
      try {
        const canvas = document.createElement('canvas');canvas.width=200;canvas.height=200;
        const ctx = canvas.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(img,0,0,200,200);
        const data = ctx.getImageData(0,0,200,200).data;
        let left=200,top=200,right=-1,bottom=-1;
        for(let y=0;y<200;y++) for(let x=0;x<200;x++) if(data[(y*200+x)*4+3]>18){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
        if(right>=left && bottom>=top) bounds={x:left/200,y:top/200,w:(right-left+1)/200,h:(bottom-top+1)/200};
      } catch {}
      artBounds.set(img.src,bounds);
    }
    const scale = Math.min(frame.clientWidth/(img.naturalWidth*bounds.w),frame.clientHeight/(img.naturalHeight*bounds.h))*.96;
    const width=img.naturalWidth*scale,height=img.naturalHeight*scale;
    Object.assign(img.style,{width:width+'px',height:height+'px',left:(frame.clientWidth/2-(bounds.x+bounds.w/2)*width)+'px',top:(frame.clientHeight/2-(bounds.y+bounds.h/2)*height)+'px'});
  };
  if(img.complete)fit();else img.addEventListener('load',fit,{once:true});
}
