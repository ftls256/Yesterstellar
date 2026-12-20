export function unitBarsMarkup(unit, active = false) {
  const maxHp = Math.max(1, Number(unit.maxHp) || 1);
  const hp = Math.max(0, Math.min(maxHp, Number(unit.hp) || 0));
  const maxSp = Math.max(0, Math.floor(Number(unit.spMax) || 0));
  const sp = Math.max(0, Math.min(maxSp, Number(unit.sp) || 0));
  const ticks = Array.from({length:Math.max(0, maxSp-1)},(_,i)=>`<i style="left:${(i+1)/maxSp*100}%"></i>`).join('');
  return `<span class="unit-meter unit-hp" role="progressbar" aria-label="生命值" aria-valuemin="0" aria-valuemax="${maxHp}" aria-valuenow="${hp}"><span style="width:${hp/maxHp*100}%"></span></span>`
    + `<span class="unit-meter unit-sp${active?' is-active':''}${maxSp||active?'':' is-empty'}" role="progressbar" aria-label="${active?'技能发动中':'技力'}" aria-valuemin="0" aria-valuemax="${maxSp||1}" aria-valuenow="${sp}"><span style="width:${active?100:maxSp?sp/maxSp*100:0}%"></span><span class="unit-sp-ticks" aria-hidden="true">${ticks}</span></span>`;
}

export function changedHandFields(before, after) {
  const changes=[];
  for (const [uid,next] of after) {
    const old=before.get(uid);
    if (!old) continue;
    const fields=Object.keys(next).filter(key=>next[key]!==old[key]);
    if (fields.length) changes.push({uid,fields,old,next});
  }
  return changes;
}
