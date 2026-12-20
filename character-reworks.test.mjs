import test from 'node:test';
import assert from 'node:assert/strict';
import {battleRoster, roster, CURRENT_POOL, DEFAULT_OPERATOR, initialState, pull} from './gacha.js';
import {restoreState,productionRate} from './economy.js';
import {buildProfile} from './battle-data.js';
import {createBattle,playCard,swapCard,discardCards,activateSkill,endTurn,retreatCard,triggerChain,chainReady,
  battleUnits,allCards,targetableUnits,effectiveAtk,effectiveDef,playCost,skillReady,finishOverflow,closeActiveSkill,debugSetSkill} from './battle-engine.js';

function character(name,index=0){
  const item=battleRoster.find(item=>item.name===name);
  const profile=buildProfile(item,battleRoster.indexOf(item),{});
  profile.carried=index;profile.skill=profile.skills[index];return profile;
}
function basic(name='基础',cls='先锋',stats={}){
  return {name,stars:4,cls,branch:'执旗手',basic:true,template:true,cost:0,maxHp:1000,atk:0,def:0,res:0,cooldown:0,skills:[],talents:[],...stats};
}
function enemy(stats={}){
  return {name:'训练桩',kind:'普通',maxHp:100000,atk:0,def:0,res:0,
    attacks:[{style:'single',target:'taunt',mult:1,damageType:'物理'}],...stats};
}
function arena(profiles=[],foes=[enemy()],rng=()=>.99){
  const deck=[...profiles];while(deck.length<14)deck.push(basic(`基础${deck.length}`));
  return createBattle(deck,{enemies:foes,startCost:10,protectionHp:6000,rng});
}
function deploy(state,name,slot=0){
  const card=state.hand.find(card=>card.name===name);assert.ok(card,`Missing ${name}`);
  state.cost=10;state.actions.play=10;
  assert.equal(playCard(state,card.uid,slot).ok,true);return card;
}
function cast(state,card){card.sp=card.spMax;assert.equal(activateSkill(state,card.uid).ok,true);}
function next(state,count=1){for(let i=0;i<count;i++){assert.equal(endTurn(state).ok,true);assert.equal(state.phase,'player');}}
function uniqueZones(state){const cards=allCards(state);assert.equal(cards.length,14);assert.equal(new Set(cards.map(card=>card.uid)).size,14);}

test('exact new attributes and active roster/pool entries',()=>{
  for(const [name,expected] of [
    ['超人族',['先锋','策士',990,175,390,0,3]],
    ['复律',['重装','铁卫',1850,500,330,0,7]],
    ['烬桢',['辅助','护佑者',1080,150,330,0,5]],
  ]){const card=character(name);assert.deepEqual([card.cls,card.branch,card.maxHp,card.def,card.atk,card.res,card.cost],expected);}
  assert.ok(roster.some(card=>card.name==='超人族'));
  assert.ok(CURRENT_POOL.operatorNames.includes('超人族'));
  assert.equal(character('超人族').skills.length,2);
});

test('normal five-star draw can acquire the new character and records ownership/history',()=>{
  const state=initialState(),rolls=[.05,.99];const result=pull(state,()=>rolls.shift()??.99,CURRENT_POOL);
  assert.equal(result.name,'超人族');assert.equal(result.stars,5);assert.equal(result.isNew,true);assert.equal(state.collection['超人族'],1);assert.equal(state.history[0].name,'超人族');
});

test('standby deployment costs mana but neither a play action nor a combat slot',()=>{
  const state=arena([character('超人族',1),basic('甲'),basic('乙'),basic('丙'),basic('丁')]);
  for(const [slot,name] of ['甲','乙','丙','丁'].entries())deploy(state,name,slot);
  const card=state.hand.find(card=>card.name==='超人族');state.actions.play=0;state.cost=3;
  assert.equal(playCard(state,card.uid,-1).ok,true);
  assert.equal(state.cost,0);assert.equal(state.actions.play,0);assert.equal(state.battle.filter(Boolean).length,4);
  assert.ok(state.standby.includes(card));assert.ok(!targetableUnits(state).includes(card));
  next(state,4);assert.equal(card.sp,4);assert.equal(state.enemies[0].hp,state.enemies[0].maxHp);
  assert.equal(skillReady(state,card).ready,false);assert.equal(activateSkill(state,card.uid).ok,false);assert.equal(card.sp,4);
  assert.equal(retreatCard(state,state.battle[0].uid).ok,true);cast(state,card);
  assert.ok(state.battle.includes(card));assert.equal(state.standby.length,0);
  next(state,3);assert.ok(state.standby.includes(card));assert.ok(!state.battle.includes(card));uniqueZones(state);
});

test('arrogance refunds only the discarded character; swapping it also counts',()=>{
  const state=arena([character('超人族',0)]);state.cost=0;
  assert.equal(discardCards(state,[state.hand[0].uid]).ok,true);assert.equal(state.cost,3);uniqueZones(state);
  const swap=arena([character('超人族',0)]);swap.cost=0;
  assert.equal(swapCard(swap,swap.hand[0].uid).ok,true);assert.equal(swap.cost,3);uniqueZones(swap);
});

test('overflow discard triggers arrogance exactly once',()=>{
  const state=arena([character('超人族',0)]);const card=state.hand[0];state.cost=0;
  state.hand.push(state.rest.shift());state.phase='overflow';state.overflow=true;
  assert.equal(finishOverflow(state,[card.uid]).ok,true);
  assert.equal(state.events.filter(event=>event.type==='cost' && event.amount===3).length,1);uniqueZones(state);
});

test('lie replaces the remaining whole hand, counts class changes once and floors 1.5',()=>{
  for(const changed of [0,1,4]){
    const before=Array.from({length:6},(_,i)=>basic(`旧${i}`,'先锋'));
    const after=Array.from({length:7},(_,i)=>basic(`新${i}`,i<changed?'重装':'先锋'));
    const state=createBattle([character('超人族',0),...before,...after],{enemies:[enemy()],startCost:3,rng:()=>0});
    const uid=state.hand[0].uid;assert.equal(playCard(state,uid).ok,true);
    assert.equal(state.hand.length,6);assert.ok(state.hand.every(card=>card.name.startsWith('新')));
    assert.equal(state.cost,Math.floor(changed*1.5));assert.equal(state.chaorenPenaltyTurn,2);uniqueZones(state);
    next(state);const previous=state.cost;assert.equal(swapCard(state,state.hand[0].uid).ok,true);
    assert.equal(state.cost,Math.max(0,previous-1));
  }
});

test('jest pays 2 for each of the first three swaps, then 4',()=>{
  const state=arena([character('超人族',1)]);const card=deploy(state,'超人族',-1);cast(state,card);
  state.actions.swap=5;
  for(const expected of [2,2,2,4]){state.cost=0;assert.equal(swapCard(state,state.hand[0].uid).ok,true);assert.equal(state.cost,expected);}
  assert.equal(card.skillActive.swaps,4);uniqueZones(state);
});

test('proclamation consumes either mark and grants two separate one-shot refunds',()=>{
  const state=arena([character('超人族',1)]),card=deploy(state,'超人族',-1);
  state.marks.迅捷=1;state.cost=0;
  assert.equal(triggerChain(state,card.uid).ok,true);
  assert.equal(state.marks.迅捷,0);assert.equal(state.marks.灵巧,1);assert.equal(state.marks.战术,1);assert.equal(state.chainPoints,1);
  assert.equal(swapCard(state,state.hand[0].uid).ok,true);assert.equal(state.cost,2);
  assert.equal(discardCards(state,[state.hand[0].uid]).ok,true);assert.equal(state.cost,5);
  assert.equal(discardCards(state,[state.hand[0].uid]).ok,true);assert.equal(state.cost,5);
});

test('resolve automatically cycles, discounts deployment and theme stays one layer',()=>{
  const state=arena([character('复律',0)]),card=state.hand[0];assert.equal(playCost(card),3);
  deploy(state,'复律');assert.equal(card.spMax,0);assert.equal(card.skillActive.script,'fulvResolve');assert.equal(effectiveDef(card),1000);
  assert.equal(activateSkill(state,card.uid).ok,false);
  next(state,3);assert.equal(card.skillActive,null);assert.equal(card.maxHp,2050);assert.equal(effectiveDef(card),750);assert.equal(card.skillCd,3);
  next(state,3);assert.equal(card.skillActive.script,'fulvResolve');assert.equal(effectiveDef(card),1250);
  next(state,3);assert.equal(card.maxHp,2050);assert.equal(effectiveDef(card),750);
});

test('theme halves healing received',()=>{
  const healer=basic('治疗牌');healer.basic=false;healer.skill={name:'测试治疗',kind:'instant',effect:{type:'heal',target:'lowest',amount:100}};healer.skills=[healer.skill];
  const state=arena([character('复律',1),healer]),card=deploy(state,'复律');card.hp=1000;
  deploy(state,'治疗牌');assert.equal(card.hp,1050);
});

test('rondo splits 30% of ally damage once and immediately triggers the single theme layer',()=>{
  const foe=enemy({atk:100,attacks:[{style:'randomOther',mult:1,damageType:'法术'}]});
  const state=arena([character('复律',1),basic('盟友')],[foe]),card=deploy(state,'复律'),ally=deploy(state,'盟友',1);
  state.events=[];next(state);
  const hits=state.events.filter(event=>event.type==='hit' && event.target.unit);
  assert.deepEqual(hits.map(event=>event.amount).sort((a,b)=>a-b),[30,70]);
  assert.equal(ally.hp,930);assert.equal(card.maxHp,2050);assert.equal(effectiveDef(card),750);
});

test('fifth reflects and refreshes a nonstacking 400 pool only once per three turns',()=>{
  const state=arena([character('复律',1)],[enemy({atk:1000})]),card=deploy(state,'复律');cast(state,card);
  assert.equal(effectiveDef(card),850);next(state);assert.equal(state.sharedWard.amount,400);assert.equal(card.maxHp,2050);
  next(state);assert.equal(state.sharedWard,null);
  next(state);assert.equal(state.sharedWard,null);
  next(state);assert.equal(state.sharedWard.amount,400);assert.equal(card.maxHp,2050);
});

test('ensemble selects two highest defenses and HP transfers stay bounded/conserved',()=>{
  const state=arena([character('复律',2),basic('低防','先锋',{def:100}),basic('中防','重装',{def:300}),basic('高防','重装',{def:400})]);
  const card=deploy(state,'复律'),low=deploy(state,'低防',1),middle=deploy(state,'中防',2),high=deploy(state,'高防',3);cast(state,card);
  assert.deepEqual(new Set(card.skillActive.members),new Set([card.uid,middle.uid,high.uid]));
  assert.equal(low.maxHp,1000);assert.equal(middle.maxHp,2000);assert.equal(high.maxHp,2000);assert.equal(card.maxHp,3700);
  card.hp=2000;middle.hp=1100;high.hp=1800;const total=card.hp+middle.hp+high.hp;state.events=[];next(state);
  assert.equal(card.hp+middle.hp+high.hp,total+93);
  const changes=new Map();for(const event of state.events.filter(event=>event.type==='hpTransfer')){
    changes.set(event.from,(changes.get(event.from)||0)-event.amount);changes.set(event.to,(changes.get(event.to)||0)+event.amount);
  }
  assert.ok([...changes.values()].every(amount=>Math.abs(amount)<=200));
});

test('protection counter has three main hits, splash and a single flat 250 defense break',()=>{
  const foes=[enemy({name:'攻击者',atk:100,attacks:[{style:'single',target:'protection',mult:1}]}),enemy({name:'旁敌',def:40})];
  const state=arena([character('复律',2)],foes),card=deploy(state,'复律');cast(state,card);state.events=[];next(state);
  assert.equal(state.protection.hp,5900);
  assert.equal(state.events.filter(event=>event.type==='hit' && event.target.enemy===state.enemies[0].uid && event.amount===165).length,3);
  const statuses=state.enemies[1].statuses.filter(status=>status.key==='fulv-physical-break');
  assert.equal(statuses.length,1);assert.equal(statuses[0].amount,-250);assert.equal(effectiveDef(state.enemies[1]),0);
});

test('recognition redirects before mitigation, gives defense for only that hit and generates marks',()=>{
  const state=arena([character('复律',1),basic('伤员')],[enemy({atk:400,attacks:[{style:'single',target:'protection',mult:1}]})]);
  const card=deploy(state,'复律'),ally=deploy(state,'伤员',1);ally.hp=400;state.marks.坚守=1;
  assert.equal(triggerChain(state,card.uid).ok,true);assert.equal(state.marks.坚守,0);assert.equal(state.marks.治愈,1);state.events=[];
  next(state);assert.equal(state.protection.hp,6000);assert.equal(state.fulvRedirect,null);
  assert.ok(state.events.some(event=>event.type==='hit' && event.target.unit===card.uid && event.amount===50));assert.equal(effectiveDef(card),500);
});

test('wish aura is deployed-only and cleans up after retreat',()=>{
  const state=arena([character('烬桢',1),basic('盟友')]),ally=deploy(state,'盟友',0),card=deploy(state,'烬桢',1);
  assert.equal(ally.maxHp,1100);assert.equal(card.maxHp,1188);assert.equal(state.hand[0].maxHp,1000);
  assert.equal(retreatCard(state,card.uid).ok,true);assert.equal(ally.maxHp,1000);
});

test('arcana uses arts damage and heals lowest current HP, boosting only below half',()=>{
  for(const [hp,expected] of [[100,318],[550,748],[549,767]]){
    const state=arena([character('烬桢',1),basic('伤员')],[enemy({def:10000})]);
    deploy(state,'烬桢');const ally=deploy(state,'伤员',1);ally.hp=hp;next(state);
    assert.equal(state.enemies[0].hp,100000-396);assert.equal(ally.hp,expected);
  }
});

test('wish splash uses another ally without recursively splashing',()=>{
  const state=arena([character('烬桢',1),basic('伤员'),basic('额外盟友')],[enemy()],()=>0);
  deploy(state,'烬桢');const low=deploy(state,'伤员',1),extra=deploy(state,'额外盟友',2);low.hp=100;extra.hp=700;next(state);
  assert.equal(low.hp,318);assert.equal(extra.hp,744);
});

test('ember auto-activates, buffs attack and heals two targets instead of attacking',()=>{
  const state=arena([character('烬桢',0),basic('甲'),basic('乙')]);const card=deploy(state,'烬桢'),a=deploy(state,'甲',1),b=deploy(state,'乙',2);
  assert.equal(card.skillActive.script,'jinzhenEmber');assert.ok(Math.abs(effectiveAtk(card)-363)<1e-8);a.hp=b.hp=100;next(state);
  assert.equal(a.hp,580);assert.equal(b.hp,580);assert.equal(state.enemies[0].hp,100000);
});

test('wood heals three, grants one-turn reduction/reflection and amplifies highest-HP enemy arts',()=>{
  const state=arena([character('烬桢',1),basic('甲'),basic('乙'),basic('丙')],[enemy({name:'低血敌',maxHp:5000}),enemy({name:'高血敌',maxHp:6000,atk:100})]);
  const card=deploy(state,'烬桢'),a=deploy(state,'甲',1),b=deploy(state,'乙',2),c=deploy(state,'丙',3);a.hp=100;b.hp=200;c.hp=300;cast(state,card);
  assert.ok([a,b,c].every(unit=>unit.statuses.some(status=>status.flag==='jinzhenWood')));
  assert.ok(state.enemies[1].statuses.some(status=>status.flag==='jinzhenWoodArts'));
  a.hp=500;a.statuses.push({flag:'targetUp'});state.events=[];next(state);
  assert.ok(state.events.some(event=>event.type==='hit' && event.target.unit===a.uid && event.amount===80));
  assert.ok(state.events.some(event=>event.type==='hit' && event.target.enemy===state.enemies[1].uid && event.amount===60));
  assert.ok([a,b,c].every(unit=>!unit.statuses.some(status=>status.flag==='jinzhenWood')));
});

test('flames heals twice with two targets and damages enemies for each successful heal',()=>{
  const state=arena([character('烬桢',2),basic('甲'),basic('乙')],[enemy(),enemy({name:'另一敌'})]);
  const card=deploy(state,'烬桢'),a=deploy(state,'甲',1),b=deploy(state,'乙',2);a.hp=b.hp=100;cast(state,card);state.events=[];next(state);
  assert.equal(a.hp,826);assert.equal(b.hp,826);
  assert.equal(state.events.filter(event=>event.type==='hit' && event.target.enemy && event.amount===495).length,4);
});

test('flame eight-percent follow-up is once per enemy per turn and cannot recurse',()=>{
  const state=arena([character('烬桢',2),basic('甲'),basic('乙')],[enemy({maxHp:5000}),enemy({name:'另一敌',maxHp:5000})]);
  const card=deploy(state,'烬桢'),a=deploy(state,'甲',1),b=deploy(state,'乙',2);a.hp=b.hp=100;cast(state,card);state.events=[];next(state);
  assert.equal(state.events.filter(event=>event.type==='hit' && event.target.enemy && event.amount===660).length,2);
  assert.equal(card.flameBursts.size,2);assert.ok(state.log.length<=60);
});

test('ash spends healing mark, heals all allies, and buffs only the next turn',()=>{
  const state=arena([character('烬桢',1),basic('甲'),basic('乙')]);const card=deploy(state,'烬桢'),a=deploy(state,'甲',1),b=deploy(state,'乙',2);
  state.marks.治愈=1;assert.equal(chainReady(state,card).ready,false);
  a.hp=b.hp=100;assert.equal(triggerChain(state,card.uid).ok,true);assert.equal(a.hp,282);assert.equal(b.hp,282);
  assert.equal(state.marks.治愈,0);assert.equal(state.marks.灵巧,1);assert.equal(effectiveAtk(card),330);
  next(state);assert.equal(effectiveAtk(card),396);next(state);assert.equal(effectiveAtk(card),330);
});

test('rondo and resolve regeneration pass through reduced healing reception',()=>{
  for(const [skill,expected] of [[1,847],[0,1032]]){
    const state=arena([character('复律',skill)]),card=deploy(state,'复律');card.hp=800;next(state);assert.equal(card.hp,expected);
  }
});

test('ensemble emergency healing is limited to one event per round',()=>{
  const state=arena([character('复律',2),basic('甲'),basic('乙')],[enemy({atk:100,attacks:[{style:'single',mult:1},{style:'single',mult:1}]})]);
  const card=deploy(state,'复律'),a=deploy(state,'甲',1);deploy(state,'乙',2);cast(state,card);a.hp=100;state.events=[];next(state);
  assert.equal(state.events.filter(event=>event.type==='ensembleRescue' && event.turn===1).length,1);
});

test('the shared shield is one pool for the ally damage and the transferred portion',()=>{
  const state=arena([character('复律',1),basic('盟友')],[enemy({atk:1000})]),card=deploy(state,'复律'),ally=deploy(state,'盟友',1);cast(state,card);next(state);
  assert.equal(state.sharedWard.amount,400);state.enemies[0].atk=100;state.enemies[0].attacks=[{style:'randomOther',mult:1,damageType:'法术'}];state.events=[];next(state);
  assert.equal(ally.hp,1000);assert.equal(state.sharedWard.amount,300);
  assert.deepEqual(state.events.filter(event=>event.type==='shieldAbsorb' && event.shared).map(event=>event.amount).sort((a,b)=>a-b),[30,70]);
});

test('flames second heal enhances healthy targets and has 70 percent splash with a 30 percent extra target',()=>{
  for(const [roll,splashCount] of [[.6,2],[.2,4]]){
    const state=arena([character('烬桢',2),basic('甲','先锋',{maxHp:5000}),basic('乙','先锋',{maxHp:5000}),basic('丙','先锋',{maxHp:5000})],[enemy()],()=>roll);
    const card=deploy(state,'烬桢');const units=['甲','乙','丙'].map((name,index)=>deploy(state,name,index+1));units.forEach(unit=>{unit.hp=3000;});cast(state,card);state.events=[];next(state);
    assert.equal(state.events.filter(event=>event.type==='heal' && event.amount===330).length,2);
    assert.equal(state.events.filter(event=>event.type==='heal' && event.amount===363).length,2);
    assert.equal(state.events.filter(event=>event.type==='heal' && event.amount===80).length,splashCount);
  }
});

test('a standby unit can retreat without creating an invalid combat-slot property',()=>{
  const state=arena([character('超人族',1)]),card=deploy(state,'超人族',-1);assert.equal(retreatCard(state,card.uid).ok,true);
  assert.equal(state.standby.length,0);assert.ok(state.rest.includes(card));assert.equal(state.battle[-1],undefined);uniqueZones(state);
});

test('normal defender chains provide the new steadfast resource',()=>{
  const state=arena([character(DEFAULT_OPERATOR,1),basic('盟友')]),card=deploy(state,DEFAULT_OPERATOR);const ally=deploy(state,'盟友',1);ally.hp=500;
  state.chainPoints=3;state.cost=10;state.marks.战术=1;state.marks.坚守=0;assert.equal(triggerChain(state,card.uid).ok,true);assert.equal(state.marks.坚守,1);
});

test('new character ownership, training, avatar and awakening portrait survive restore',()=>{
  const saved=initialState();saved.collection['超人族']=2;saved.collection['复律']=1;saved.collection['烬桢']=1;
  saved.levels['超人族']=80;saved.player={name:'星河旅人',avatar:'超人族',experience:180};
  const restored=restoreState(saved,100000);assert.equal(restored.collection['超人族'],2);assert.equal(restored.levels['超人族'],80);assert.equal(restored.player.avatar,'超人族');
  const item=battleRoster.find(item=>item.name==='超人族');const profile=buildProfile(item,battleRoster.indexOf(item),restored);
  assert.equal(profile.portrait,'assets/characters/chaorenzu_awakened.webp');assert.equal(restored.player.experience,180);
});

test('new roster entry preserves old production indices and has an explicit production base',()=>{
  assert.equal(productionRate('芯片微光'),510);assert.equal(productionRate('超人族'),500);
});

test('debug skill changes leave no instant card stuck in standby and auto-start passives',()=>{
  const state=arena([character('超人族',1),character('复律',1)]),chao=deploy(state,'超人族',-1);
  assert.equal(debugSetSkill(state,chao.uid,0).ok,true);assert.ok(state.hand.includes(chao));assert.equal(state.standby.length,0);uniqueZones(state);
  const fulv=deploy(state,'复律',0);assert.equal(debugSetSkill(state,fulv.uid,0).ok,true);assert.equal(fulv.skillActive.script,'fulvResolve');
});

test('new max-HP effects coexist with old Xianling loop without erasing modifiers',()=>{
  const state=arena([character('复律',2),character('闲凌',1),character('烬桢',1)]);
  const fulv=deploy(state,'复律'),xian=deploy(state,'闲凌',1);deploy(state,'烬桢',2);cast(state,fulv);assert.equal(xian.maxHp,1785);
  cast(state,xian);assert.equal(xian.maxHp,3910);assert.equal(closeActiveSkill(state,xian.uid).ok,true);assert.equal(xian.maxHp,1785);
});
