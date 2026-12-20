// Stateful rules for the three user-designed characters. The engine injects its
// normal damage/healing/status primitives so every reaction uses the same rules.
export function createCharacterRules(api) {
  const {allCards,battleUnits,aliveEnemies,effectiveAtk,effectiveDef,entityStatuses,
    addStatStatus,removeStatusesBySource,addCost,damageEnemy,damageUnit,healUnit,
    activateSkill,runTalentTriggers,emit,log} = api;
  const is = (card,name) => card?.name === name;
  const deployed = (state,card) => battleUnits(state).includes(card) && card.hp > 0;
  const active = (card,script) => card?.skillActive?.script === script;
  const byHp = (a,b) => Number(a.hp>=a.maxHp)-Number(b.hp>=b.maxHp) || a.hp-b.hp || a.uid.localeCompare(b.uid);
  const friends = state => battleUnits(state).filter(card=>card.hp>0);
  const highestEnemy = state => [...aliveEnemies(state)].sort((a,b)=>b.hp-a.hp)[0];
  const sourceKey = (card,script) => `active:${script}:${card.uid}`;
  const fieldCard = (state,name) => friends(state).find(card=>is(card,name));

  function setMaxHpModifier(card,key,value) {
    card.maxHpModifiers ??= {};
    if (value) card.maxHpModifiers[key]=value; else delete card.maxHpModifiers[key];
    let flat=0,pct=0;
    for(const modifier of Object.values(card.maxHpModifiers)){flat+=modifier.flat||0;pct+=modifier.pct||0;}
    const old=card.maxHp;
    card.maxHp=Math.max(1,Math.round(((card.baseMaxHp||old)+flat)*(1+pct)));
    if(card.hp>0)card.hp=Math.min(card.maxHp,card.hp+Math.max(0,card.maxHp-old));
    return card.maxHp-old;
  }
  function theme(state,card) {
    if(!is(card,'复律') || card.hp<=0)return;
    setMaxHpModifier(card,'fulv-theme',{flat:200});
    addStatStatus(card,{key:'fulv-theme-def',name:'主题曲·防御 +50%',stat:'def',mode:'pct',unitAmount:.5,maxStacks:1,turns:null,source:'talent:fulv-theme'});
    emit(state,{type:'buff',target:{unit:card.uid},name:'主题曲'});
  }
  function refreshAuras(state) {
    const units=friends(state), jinzhen=units.some(card=>is(card,'烬桢'));
    for(const card of allCards(state)) {
      setMaxHpModifier(card,'jinzhen-wish',jinzhen && units.includes(card)?{pct:.1}:null);
      if(is(card,'复律') && !entityStatuses(card).some(status=>status.key==='fulv-taunt'))
        entityStatuses(card).push({key:'fulv-taunt',name:'主题曲 / 回旋曲·优先目标',flag:'targetUp',turns:null,kind:'buff',source:'talent'});
    }
    if(state.sharedWard && !units.some(card=>card.uid===state.sharedWard.owner))state.sharedWard=null;
  }
  function loseCost(state,amount) {
    const lost=Math.min(state.cost,amount);
    state.cost-=lost;
    if(lost){log(state,`谎言：失去 ${lost} 点费用。`);emit(state,{type:'cost',amount:-lost});}
  }
  function handOperation(state,kind,card) {
    if(kind==='swap' && state.chaorenPenaltyTurn===state.turn)loseCost(state,1);
    if(is(card,'超人族'))addCost(state,3);
    const bonuses=state.handCostBonuses||{};
    if(bonuses[kind]) {addCost(state,bonuses[kind]);delete bonuses[kind];}
    if(kind==='swap')for(const source of friends(state))if(active(source,'chaorenJest')) {
      const count=source.skillActive.swaps||0;
      addCost(state,count>=3?4:2);source.skillActive.swaps=count+1;
    }
  }
  function chaorenLie(state,card) {
    const before=[...state.hand], pool=[...state.rest];
    const counts=cards=>cards.reduce((result,item)=>{result[item.cls]=(result[item.cls]||0)+1;return result;},{});
    const oldCounts=counts(before);
    state.hand=[];
    for(const outgoing of before){outgoing.cd=Math.max(0,outgoing.cooldown||0);state.rest.push(outgoing);}
    // This skill is a complete redraw, not a normal same-action exchange. Ready
    // cards are preferred; cooling reserve cards can be drawn if needed.
    const available=[...pool.filter(item=>!item.cd),...pool.filter(item=>item.cd>0)];
    for(let index=0;index<before.length;index++) {
      const ready=available.filter(item=>!item.cd);
      const choices=ready.length?ready:available.length?available:state.rest.filter(item=>!state.hand.includes(item));
      const incoming=choices[Math.min(choices.length-1,Math.floor(state.rng()*choices.length))];
      if(!incoming)break;
      const availableIndex=available.indexOf(incoming);if(availableIndex>=0)available.splice(availableIndex,1);
      const reserveIndex=state.rest.indexOf(incoming);if(reserveIndex>=0)state.rest.splice(reserveIndex,1);
      incoming.cd=0;state.hand.push(incoming);
      emit(state,{type:'recall',unit:incoming.uid,name:incoming.name,source:'谎言'});
    }
    for(const outgoing of before){runTalentTriggers(state,outgoing,'swapOut',{});handOperation(state,'swap',outgoing);}
    const nextCounts=counts(state.hand);
    const changed=Object.keys({...oldCounts,...nextCounts}).reduce((sum,cls)=>sum+Math.max(0,(oldCounts[cls]||0)-(nextCounts[cls]||0)),0);
    const gain=Math.floor(changed*1.5);addCost(state,gain);
    state.chaorenPenaltyTurn=state.turn+1;
    log(state,`谎言：更换 ${before.length} 张手牌，${changed} 张职业数量发生变化，获得 ${gain} 点费用。`);
  }
  function chaorenJest(state,card){card.skillActive.swaps=0;log(state,'谐谑：已进入部署位，换牌收益前 3 次为 2，之后为 4。');}
  function chaorenProclaim(state){state.handCostBonuses={...(state.handCostBonuses||{}),swap:2,discard:3};log(state,'宣扬：下一次换牌 +2 费用，下一次弃牌 +3 费用。');}

  function giveWard(state,card) {
    if(!deployed(state,card))return;
    state.sharedWard={owner:card.uid,amount:Math.max(400,state.sharedWard?.amount||0)};
    emit(state,{type:'shield',target:{unit:card.uid},amount:400,shared:true});
    log(state,'五度鸣奏曲：获得 400 点共享护盾，不与自身叠加。');
  }
  function beforeUnitDamage(state,unit,amount,attacker,type,options={}) {
    let remaining=amount;
    const fulv=fieldCard(state,'复律');
    if(!options.shared && fulv && fulv!==unit) {
      const shared=Math.round(remaining*.3);
      if(shared>0){theme(state,fulv);remaining-=shared;damageUnit(state,fulv,shared,attacker,type,{shared:true});}
    }
    const ward=state.sharedWard;
    if(ward && ward.amount>0 && friends(state).some(card=>card.uid===ward.owner)) {
      const absorbed=Math.min(remaining,ward.amount);ward.amount-=absorbed;remaining-=absorbed;
      if(absorbed)emit(state,{type:'shieldAbsorb',target:{unit:unit.uid},amount:absorbed,shared:true});
      if(ward.amount<=0)state.sharedWard=null;
    }
    return remaining;
  }
  function afterUnitDamage(state,unit,taken,attacker,type,options={}) {
    if(!options.shared && taken>0 && attacker?.hp>0) {
      if(active(unit,'fulvFifth')) {
        const before=attacker.hp;
        damageEnemy(state,attacker,Math.round(taken*.5),{source:'reflect',dealer:unit,damageType:'物理'});
        const reflected=before-attacker.hp;
        if(reflected>taken*.4 && state.turn-(unit.fulvWardTurn??-100)>=3 && unit.hp>0) {
          unit.fulvWardTurn=state.turn;theme(state,unit);giveWard(state,unit);
        }
      }
      const wood=entityStatuses(unit).find(status=>status.flag==='jinzhenWood');
      if(wood && attacker.hp>0)damageEnemy(state,attacker,Math.round(taken*.5),{source:'reflect',damageType:'法术'});
    }
    for(const source of friends(state))if(active(source,'fulvEnsemble'))emergency(state,source);
  }
  function redirectEnemyTarget(state,target) {
    const uid=state.fulvRedirect;
    if(!uid)return {target,cleanup:()=>{}};
    state.fulvRedirect=null;
    const source=friends(state).find(card=>card.uid===uid);
    if(!source)return {target,cleanup:()=>{}};
    const key=`fulv-redirect:${source.uid}`;
    addStatStatus(source,{key,name:'字识·本次防御 +40%',stat:'def',mode:'pct',unitAmount:.4,maxStacks:1,source:key});
    log(state,'字识：本次敌方伤害转移至复律，防御力 +40%。');
    emit(state,{type:'special',unit:source.uid,source:'字识'});
    return {target:{unit:source},cleanup:()=>removeStatusesBySource(source,key)};
  }
  function fulvResolve(state,card){addStatStatus(card,{key:'fulv-resolve-def',name:'坚毅·防御 +100%',stat:'def',mode:'pct',unitAmount:1,maxStacks:1,source:'active:fulvResolve'});}
  function fulvFifth(state,card){addStatStatus(card,{key:'fulv-fifth-def',name:'五度鸣奏曲·防御 +70%',stat:'def',mode:'pct',unitAmount:.7,maxStacks:1,source:'active:fulvFifth'});}
  function ensembleGroup(state,card){return (card.skillActive?.members||[]).map(uid=>friends(state).find(unit=>unit.uid===uid)).filter(Boolean);}
  function redistribute(state,card) {
    const group=ensembleGroup(state,card);if(group.length<2)return;
    const totalHp=group.reduce((sum,unit)=>sum+unit.hp,0), totalMax=group.reduce((sum,unit)=>sum+unit.maxHp,0);
    const goal=new Map(group.map(unit=>[unit,Math.max(1,Math.floor(totalHp*unit.maxHp/totalMax))]));
    const budget=new Map(group.map(unit=>[unit,200]));
    for(const donor of group)for(const receiver of group) {
      if(donor===receiver)continue;
      const amount=Math.floor(Math.min(donor.hp-goal.get(donor),goal.get(receiver)-receiver.hp,budget.get(donor),budget.get(receiver)));
      if(amount<=0)continue;
      donor.hp-=amount;receiver.hp+=amount;budget.set(donor,budget.get(donor)-amount);budget.set(receiver,budget.get(receiver)-amount);
      emit(state,{type:'hpTransfer',from:donor.uid,to:receiver.uid,amount});
    }
  }
  function emergency(state,card) {
    if(!active(card,'fulvEnsemble') || card.hp<=0 || card.skillActive.rescueTurn===state.turn)return;
    const low=ensembleGroup(state,card).filter(unit=>unit.hp<unit.maxHp*.5);
    if(!low.length)return;
    card.skillActive.rescueTurn=state.turn;
    for(const unit of low)healUnit(state,unit,Math.round(unit.maxHp*.25),{dealer:card,source:'移动编排'});
    redistribute(state,card);
    emit(state,{type:'ensembleRescue',unit:card.uid,turn:state.turn,targets:low.map(unit=>unit.uid)});
    log(state,'移动编排：触发本回合的紧急恢复与血量重分配。');
  }
  function fulvEnsemble(state,card) {
    const others=friends(state).filter(unit=>unit!==card).sort((a,b)=>effectiveDef(b)-effectiveDef(a)).slice(0,2);
    const group=[card,...others],source=sourceKey(card,'fulvEnsemble');
    card.skillActive.members=group.map(unit=>unit.uid);card.skillActive.rescueTurn=-1;
    for(const unit of group) {
      addStatStatus(unit,{key:source,name:'移动编排·防御 +50%',stat:'def',mode:'pct',unitAmount:.5,maxStacks:1,source});
      setMaxHpModifier(unit,source,{pct:1});
    }
    redistribute(state,card);emergency(state,card);
  }
  function protectionHit(state,attacker) {
    if(!attacker)return;
    for(const source of friends(state).filter(card=>active(card,'fulvEnsemble'))) {
      for(let hit=0;hit<3 && attacker.hp>0;hit++) {
        const previous=attacker.hp;
        damageEnemy(state,attacker,Math.round(effectiveAtk(source)*.5),{source:'counter',dealer:source,damageType:'物理'});
        const mainDamage=previous-attacker.hp;
        for(const enemy of [...aliveEnemies(state)].filter(enemy=>enemy!==attacker)) {
          const hp=enemy.hp;
          damageEnemy(state,enemy,Math.round(effectiveAtk(source)*.1),{source:'counter',dealer:source,damageType:'物理'});
          if(enemy.hp>0 && hp-enemy.hp>mainDamage*.05)
            addStatStatus(enemy,{key:'fulv-physical-break',name:'物理脆弱·防御 -250',stat:'def',mode:'flat',unitAmount:-250,maxStacks:1,source:'fulv:physical-break'});
        }
      }
    }
  }
  function fulvRecognize(state,card){state.fulvRedirect=card.uid;}

  function healingMultiplier(state,unit,ctx={}) {
    let multiplier=is(unit,'复律') ? .5 : 1;
    if(is(ctx.dealer,'烬桢') && (ctx.secondAttack || unit.hp<unit.maxHp*.5))multiplier*=1.1;
    return multiplier;
  }
  function friendlyDamageMultiplier(unit){return entityStatuses(unit).some(status=>status.flag==='jinzhenWood') ? .8 : 1;}
  function enemyDamageMultiplier(enemy,type){return type==='法术' && entityStatuses(enemy).some(status=>status.flag==='jinzhenWoodArts')?1.5:1;}
  function healTargets(state,source,amount,count,ctx={}) {
    const targets=[...friends(state)].sort(byHp).slice(0,count);
    for(const unit of targets)healUnit(state,unit,amount,{...ctx,dealer:source,source:'烬桢'});
    return targets;
  }
  function afterHeal(state,unit,healed,ctx={}) {
    const source=ctx.dealer;
    if(!is(source,'烬桢') || healed<=0)return;
    if(active(source,'jinzhenFlames') && deployed(state,source)) {
      const enemy=highestEnemy(state);
      if(enemy)damageEnemy(state,enemy,Math.round(effectiveAtk(source)*1.5),{source:'skill',dealer:source,damageType:'法术',jinzhenFlame:true});
    }
    if(ctx.splash)return;
    const eligible=ctx.secondAttack || ctx.targetWasLow;
    if(!eligible)return;
    const chance=ctx.secondAttack ? .7 : .3;
    if(state.rng()>=chance)return;
    const extra=[...friends(state)].filter(card=>card!==unit).sort(byHp);
    const count=ctx.secondAttack && state.rng()<.3?2:1;
    for(const target of extra.slice(0,count))healUnit(state,target,Math.round(healed*.2),{dealer:source,source:'医治宿愿',splash:true,secondAttack:ctx.secondAttack});
  }
  function afterEnemyDamage(state,enemy,lost,ctx={}) {
    const source=ctx.dealer;
    if(!is(source,'烬桢') || lost<=0)return;
    if(ctx.jinzhenBasic)healTargets(state,source,Math.round(lost*.5),1);
    if(!active(source,'jinzhenFlames') || ctx.flameBurst)return;
    if(source.flameTurn!==state.turn){source.flameTurn=state.turn;source.flameDamage={};source.flameBursts=new Set();}
    source.flameDamage[enemy.uid]=(source.flameDamage[enemy.uid]||0)+lost;
    if(source.flameDamage[enemy.uid]<=enemy.maxHp*.08 || source.flameBursts.has(enemy.uid))return;
    source.flameBursts.add(enemy.uid);
    if(enemy.hp>0)damageEnemy(state,enemy,Math.round(effectiveAtk(source)*2),{source:'skill',dealer:source,damageType:'法术',flameBurst:true});
    for(const other of [...aliveEnemies(state)].filter(target=>target!==enemy))
      damageEnemy(state,other,Math.round(effectiveAtk(source)),{source:'skill',dealer:source,damageType:'法术',flameBurst:true});
    log(state,'烈焰：累计损伤超过目标生命上限 8%，触发追加攻击与溅射。');
  }
  function basicAttack(state,card) {
    if(!is(card,'烬桢'))return false;
    if(!card.skillActive) {
      const enemy=aliveEnemies(state)[0];
      if(enemy){emit(state,{type:'basic',unit:card.uid,target:enemy.uid,name:card.name});damageEnemy(state,enemy,Math.round(effectiveAtk(card)*1.2),{source:'basic',dealer:card,damageType:'法术',jinzhenBasic:true});}
      return true;
    }
    const flames=active(card,'jinzhenFlames'),ember=active(card,'jinzhenEmber');
    for(let attack=0;attack<(flames?2:1);attack++) {
      healTargets(state,card,Math.round(effectiveAtk(card)*(ember?1.2:1)),ember||flames?2:1,{secondAttack:flames && attack===1});
      if(!aliveEnemies(state).length)break;
    }
    return true;
  }
  function jinzhenEmber(state,card){addStatStatus(card,{key:'jinzhen-ember-atk',name:'余烬·攻击 +10%',stat:'atk',mode:'pct',unitAmount:.1,maxStacks:1,source:'active:jinzhenEmber'});}
  function jinzhenWood(state,card) {
    const enemy=highestEnemy(state);
    if(enemy)entityStatuses(enemy).push({key:'jinzhen-wood-arts',name:'木质化·法术伤害 150%',flag:'jinzhenWoodArts',turns:1,kind:'debuff',source:'jinzhen:wood'});
    const targets=healTargets(state,card,Math.round(effectiveAtk(card)*2.5),3);
    for(const unit of targets) {
      const old=entityStatuses(unit).find(status=>status.flag==='jinzhenWood');
      if(old)old.turns=1;else entityStatuses(unit).push({key:'jinzhen-wood',name:'木质化·减伤20% / 法术反弹50%',flag:'jinzhenWood',turns:1,kind:'buff',source:'jinzhen:wood'});
    }
  }
  function jinzhenFlames(state,card){card.flameTurn=state.turn;card.flameDamage={};card.flameBursts=new Set();}
  function jinzhenAsh(state,card) {
    for(const unit of friends(state))healUnit(state,unit,Math.round(effectiveAtk(card)*.5),{dealer:card,source:'灰烬'});
    state.scheduledCharacterBuffs ??=[];
    state.scheduledCharacterBuffs.push({turn:state.turn+1,uid:card.uid,kind:'jinzhenAsh'});
  }
  function turnStart(state) {
    const future=state.scheduledCharacterBuffs||[];
    for(const scheduled of future.filter(item=>item.turn===state.turn)) {
      const card=allCards(state).find(card=>card.uid===scheduled.uid);
      if(card)addStatStatus(card,{key:'jinzhen-ash-atk',name:'灰烬·攻击 +20%',stat:'atk',mode:'pct',unitAmount:.2,maxStacks:1,turns:1,source:'chain:jinzhen-ash'});
    }
    state.scheduledCharacterBuffs=future.filter(item=>item.turn>state.turn);
    for(const card of [...friends(state)])if(card.skill?.passive?.autoActivate && !card.skillActive && !(card.skillCd>0))activateSkill(state,card.uid,{automatic:true});
    for(const card of friends(state)) {
      if(is(card,'复律'))healUnit(state,card,Math.round(card.maxHp*(.05+(active(card,'fulvResolve') ? .2 : 0))),{dealer:card,source:'回旋曲 / 坚毅'});
      if(active(card,'fulvEnsemble')){redistribute(state,card);emergency(state,card);}
    }
  }
  function skillEnd(state,card,ended) {
    if(ended.script==='fulvEnsemble') {
      const key=sourceKey(card,'fulvEnsemble');
      for(const unit of allCards(state)){removeStatusesBySource(unit,key);setMaxHpModifier(unit,key,null);}
    }
    if(is(card,'复律') && card.hp>0)theme(state,card);
  }
  return {
    setMaxHpModifier,refreshAuras,handOperation,beforeUnitDamage,afterUnitDamage,
    healingMultiplier,friendlyDamageMultiplier,enemyDamageMultiplier,afterHeal,afterEnemyDamage,
    basicAttack,turnStart,skillEnd,redirectEnemyTarget,protectionHit,
    scripts:{chaorenLie,chaorenJest,chaorenProclaim,fulvResolve,fulvFifth,fulvEnsemble,fulvRecognize,
      jinzhenEmber,jinzhenWood,jinzhenFlames,jinzhenAsh},
  };
}
