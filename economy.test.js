import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState, roster, pull, resetProgress, CURRENT_POOL, STANDARD_POOL, poolProgress, poolOperators } from './gacha.js';
import { restoreState, settleProduction, productionRate, productionDetails, collaborations, totalRate, deploy, paidDraw, drawCost, purchase, exchangeSixStar, shopOffers } from './economy.js';

test('initial gift is finite, paid draws use it, and insufficient resources cannot roll',()=>{
  const state=initialState();
  assert.equal(state.tickets,20);
  paidDraw(state,10,()=>.9,1000); paidDraw(state,10,()=>.9,1000);
  assert.equal(state.tickets,0);assert.equal(state.total,20);
  const snapshot=JSON.stringify(state);
  assert.throws(()=>paidDraw(state,1,()=>{throw new Error('must not roll');},1000),/资源不足/);
  assert.equal(JSON.stringify(state),snapshot);
  assert.equal(restoreState(JSON.parse(snapshot),1000).tickets,0);
});
test('single and ten draw costs combine tickets and jade without negative balances',()=>{
  const state=initialState(); state.tickets=3;state.jade=4200;
  assert.deepEqual(drawCost(state,10),{tickets:3,jade:4200});
  assert.equal(paidDraw(state,10,()=>.9,1000).length,10);
  assert.equal(state.tickets,0);assert.equal(state.jade,0);
  state.jade=599;assert.throws(()=>paidDraw(state,1,()=>.9,1000),/还需 1/);
  assert.equal(state.jade,599);state.jade=600;paidDraw(state,1,()=>.9,1000);assert.equal(state.jade,0);
  state.jade=6000;paidDraw(state,10,()=>.9,1000);assert.equal(state.jade,0);
});
test('every acquisition grants exactly the correct first, second-to-sixth, or seventh-plus reward',()=>{
  for (const [stars,roll,repeat,extra,currency] of [[3,.9,5,5,'ordinary'],[4,.3,30,30,'ordinary'],[5,.05,5,8,'advanced'],[6,0,10,15,'advanced']]) {
    const state=initialState();
    for(let count=1;count<=8;count++) {
      const result=pull(state,()=>roll);
      assert.deepEqual(result.reward,count===1?{currency:'advanced',amount:1}:{currency,amount:count<=6?repeat:extra});
      assert.equal(result.isNew,count===1);
      const duplicates=Math.min(5,count-1)*repeat+Math.max(0,count-6)*extra;
      assert.equal(state.advanced,1+(currency==='advanced'?duplicates:0));
      assert.equal(state.ordinary,currency==='ordinary'?duplicates:0);
      assert.equal(Object.values(state.collection)[0],count);
    }
    assert.equal(state.total,8);assert.equal(state.history[0].stars,stars);
  }
});
test('legacy saves migrate once, keep pity and collection, and backfill excess copies',()=>{
  const common=roster.find(x=>x.stars===3).name,rare=roster[0].name;
  const legacy={total:17,pity:9,firstGuarantee:true,collection:{[common]:9,[rare]:8},history:[],sound:false};
  const state=restoreState(legacy,1000);
  assert.equal(state.tickets,20);assert.equal(state.ordinary,40);assert.equal(state.advanced,82);
  assert.equal(state.pity,9);assert.deepEqual(state.collection,legacy.collection);
  state.tickets=0;
  assert.deepEqual(restoreState(JSON.parse(JSON.stringify(state)),1000),state);
});
test('workshop permits only five distinct owned operators and gives each a different rate',()=>{
  const state=initialState();
  for(const item of roster.slice(0,6))state.collection[item.name]=1;
  assert.equal(new Set(roster.map(item=>productionRate(item.name))).size,roster.length);
  assert.throws(()=>deploy(state,[roster[7].name],1000));
  assert.throws(()=>deploy(state,[roster[0].name,roster[0].name],1000));
  assert.throws(()=>deploy(state,roster.slice(0,6).map(x=>x.name),1000));
  deploy(state,roster.slice(0,5).map(x=>x.name),1000);assert.equal(state.deployed.length,5);
});
test('production includes offline time, carries fractions, and does not duplicate on reload or clock rollback',()=>{
  let state=initialState(); const name=roster[0].name;state.collection[name]=1;
  deploy(state,[name],1000); const rate=productionRate(name);
  settleProduction(state,1000+1800000);assert.equal(state.jade,rate/2);
  state=restoreState(JSON.parse(JSON.stringify(state)),1801000);
  assert.equal(settleProduction(state,1801000),0);
  assert.equal(settleProduction(state,1000),0);
  settleProduction(state,3601000);assert.equal(state.jade,rate);
  settleProduction(state,3601001);assert.ok(state.jadeRemainder>0);
  const remainder=state.jadeRemainder;
  state=restoreState(JSON.parse(JSON.stringify(state)),3601001);assert.equal(state.jadeRemainder,remainder);
  settleProduction(state,7201000);assert.equal(state.jade,rate*2);
});
test('changing or removing a team settles the prior production rate first',()=>{
  const state=initialState();for(const x of roster.slice(0,2))state.collection[x.name]=1;
  deploy(state,[roster[0].name],1000);
  deploy(state,[roster[1].name],3601000);
  assert.equal(state.jade,productionRate(roster[0].name));
  deploy(state,[],7201000);
  assert.equal(state.jade,productionRate(roster[0].name)+productionRate(roster[1].name));
  const balance=state.jade;settleProduction(state,10801000);assert.equal(state.jade,balance);assert.equal(totalRate(state),0);
});
test('shop deducts only the selected currency and rejects invalid or unaffordable exchanges',()=>{
  const state=initialState();state.ordinary=shopOffers.find(x=>x.id==='ordinary').cost*10;state.advanced=10;
  purchase(state,'ordinary',10);assert.equal(state.ordinary,0);assert.equal(state.tickets,30);
  purchase(state,'advanced');assert.equal(state.advanced,0);assert.equal(state.tickets,31);
  const snapshot=JSON.stringify(state);
  assert.throws(()=>purchase(state,'advanced'));assert.equal(JSON.stringify(state),snapshot);
  for(const count of [0,-1,1.5,11])assert.throws(()=>purchase(state,'ordinary',count));
});
test('each rarity has a clear production advantage even over the lower rarity with maximum collaboration',()=>{
  assert.equal(productionRate('棍木'),101);
  for(const stars of [4,5,6]){
    const higher=roster.filter(x=>x.stars===stars).map(x=>productionRate(x.name));
    const lower=roster.filter(x=>x.stars===stars-1).map(x=>productionRate(x.name));
    assert.ok(Math.min(...higher)>Math.floor(Math.max(...lower)*1.25));
  }
  assert.equal(productionRate('这是我第二次编曲'),1800);
  for(const item of roster.filter(x=>x.name!=='这是我第二次编曲'))assert.ok(1800>Math.floor(productionRate(item.name)*1.25*1.25));
});
test('collaboration requires both distinct members deployed, adds only to their own production and supports multiple pairs',()=>{
  for(const rule of collaborations){
    const [a,b]=rule.members;
    assert.ok(roster.some(x=>x.name===a));assert.ok(roster.some(x=>x.name===b));
    assert.equal(productionDetails(a,[a]).bonus,0);assert.equal(productionDetails(a,[b]).bonus,0);
    assert.equal(productionDetails(a,[a,b]).bonus,rule.bonus);
    assert.equal(totalRate({deployed:[a,b]}),Math.floor(productionRate(a)*(100+rule.bonus)/100)+Math.floor(productionRate(b)*(100+rule.bonus)/100));
  }
  const names=[...collaborations[0].members,...collaborations[1].members,'滚木'];
  assert.equal(productionDetails('滚木',names).bonus,0);
  assert.equal(totalRate({deployed:names}),names.reduce((sum,name)=>sum+productionDetails(name,names).rate,0));
});
test('offline collaboration earnings settle at the old team rate before removing a partner',()=>{
  const state=initialState(),members=collaborations[0].members;
  for(const name of members)state.collection[name]=1;
  deploy(state,members,1000);const combined=totalRate(state);
  settleProduction(state,3601000);assert.equal(state.jade,combined);
  const restored=restoreState(JSON.parse(JSON.stringify(state)),3601000);
  deploy(restored,[members[0]],7201000);assert.equal(restored.jade,combined*2);
  assert.equal(totalRate(restored),1800);
  settleProduction(restored,10801000);assert.equal(restored.jade,combined*2+1800);
});
test('history reset keeps all resources and deployment, full reset removes them and restores the starting gift',()=>{
  const state=initialState();state.jade=1000;state.tickets=1;state.ordinary=20;state.advanced=5;state.sound=false;
  state.collection[roster[0].name]=8;state.deployed=[roster[0].name];
  assert.deepEqual(resetProgress(state,'history'),{...state,history:[]});
  assert.deepEqual(resetProgress(state,'all'),{...initialState(),sound:false});
});
test('limited singles and ten-pulls issue one contract per successful draw, never per failed payment',()=>{
  const state=initialState();
  assert.equal(paidDraw(state,1,()=>.9,1000)[0].contracts,1);
  paidDraw(state,10,()=>.9,1000);
  assert.equal(poolProgress(state).contracts,11);assert.equal(poolProgress(state).pulls,11);
  state.tickets=0;
  assert.throws(()=>paidDraw(state,10,()=>.9,1000),/资源不足/);
  assert.equal(poolProgress(state).contracts,11);assert.equal(poolProgress(state).pulls,11);
});
test('standard pools never award contracts and have independent draw and UP counters',()=>{
  const state=initialState();
  const standard={...CURRENT_POOL,id:'standard',limited:false,upNames:[],operatorNames:roster.filter(x=>!x.limited).map(x=>x.name)};
  paidDraw(state,10,()=>.9,1000,standard);
  assert.equal(poolProgress(state,standard).contracts,0);assert.equal(poolProgress(state,standard).pulls,10);
  assert.equal(poolProgress(state).pulls,0);
  paidDraw(state,1,()=>.9,1000);assert.equal(poolProgress(state).contracts,1);
  assert.throws(()=>exchangeSixStar(state,'棍母',standard),/只有限定/);
});
test('only drawing the pool UP resets misses; other six-stars reset six-star pity alone',()=>{
  const state=initialState(),progress=poolProgress(state,STANDARD_POOL);
  paidDraw(state,1,()=>.9,1000,STANDARD_POOL);
  let values=[0,.9,0];paidDraw(state,1,()=>values.shift(),1000,STANDARD_POOL);
  assert.equal(progress.pity,0);assert.equal(progress.withoutUp,2);
  paidDraw(state,1,()=>0,1000,STANDARD_POOL);
  assert.equal(progress.withoutUp,0);assert.equal(progress.pulls,3);
  paidDraw(state,1,()=>.9,1000,STANDARD_POOL);assert.equal(progress.withoutUp,1);
});
test('a ten-pull resets at each UP then counts only the draws after the latest UP',()=>{
  const state=initialState();poolProgress(state).withoutUp=19;
  const values=[.9,0, 0,0, .9,0, .9,0, 0,0, .9,0, .9,0, .9,0, .9,0, .9,0];
  paidDraw(state,10,()=>values.shift(),1000);
  assert.equal(poolProgress(state).withoutUp,5);assert.equal(poolProgress(state).contracts,10);
});
test('300 pool contracts can redeem any of its seven six-stars without changing draw guarantees',()=>{
  for(const item of poolOperators(CURRENT_POOL).filter(x=>x.stars===6)){
    const state=initialState();state.pity=49;state.total=50;
    Object.assign(poolProgress(state),{contracts:300,withoutUp:50,pulls:50});
    const result=exchangeSixStar(state,item.name);
    assert.equal(result.name,item.name);assert.equal(state.collection[item.name],1);
    assert.equal(poolProgress(state).contracts,0);assert.equal(poolProgress(state).exchanges,1);
    assert.equal(poolProgress(state).withoutUp,50);assert.equal(poolProgress(state).pulls,50);
    assert.equal(state.pity,49);assert.equal(state.total,50);assert.equal(state.firstGuarantee,false);
    assert.equal(state.history.length,0);
  }
});
test('redemptions reject insufficient funds, other pools and non-six-stars; excess copies still convert',()=>{
  const state=initialState();poolProgress(state).contracts=299;
  const snapshot=JSON.stringify(state);
  assert.throws(()=>exchangeSixStar(state,'袁茗茏'),/不足/);assert.equal(JSON.stringify(state),snapshot);
  assert.throws(()=>exchangeSixStar(state,roster.find(x=>x.stars===5).name),/本卡池/);
  const other={...CURRENT_POOL,id:'other-limited',operatorNames:['袁茗茏'],upNames:['袁茗茏']};
  assert.throws(()=>exchangeSixStar(state,'袁茗茏',other),/不足/);
  poolProgress(state).contracts=600;state.collection['袁茗茏']=6;
  exchangeSixStar(state,'袁茗茏');exchangeSixStar(state,'袁茗茏');
  assert.equal(state.collection['袁茗茏'],8);assert.equal(state.advanced,30);assert.equal(poolProgress(state).contracts,0);
  assert.equal(poolProgress(state,other).contracts,0);
});
test('old limited draws are backfilled once and latest known UP restores its counter',()=>{
  const upName=CURRENT_POOL.upNames[0];
  const legacy={total:500,pity:4,firstGuarantee:true,collection:{[upName]:1},history:[{name:'棍木'},{name:upName}]};
  const state=restoreState(legacy,1000);
  assert.equal(poolProgress(state).contracts,500);assert.equal(poolProgress(state).withoutUp,1);
  exchangeSixStar(state,upName);
  const restored=restoreState(JSON.parse(JSON.stringify(state)),1000);
  assert.equal(poolProgress(restored).contracts,200);assert.equal(poolProgress(restored).withoutUp,1);
  legacy.history=[{name:'棍木'}];
  const partial=restoreState(legacy,1000);assert.equal(poolProgress(partial).withoutUpExact,false);
  pull(partial,()=>0);assert.equal(poolProgress(partial).withoutUpExact,true);assert.equal(poolProgress(partial).withoutUp,0);
});

test('contract redemption follows the same cumulative acquisition tiers and awards only once',()=>{
  for(const [previous,expected] of [[0,1],[1,10],[5,10],[6,15],[9,15]]) {
    const state=initialState();state.collection['袁茗茏']=previous;poolProgress(state).contracts=300;
    const result=exchangeSixStar(state,'袁茗茏');
    assert.deepEqual(result.reward,{currency:'advanced',amount:expected});
    assert.equal(state.advanced,expected);assert.equal(state.collection['袁茗茏'],previous+1);
    const snapshot=JSON.stringify(state);
    assert.throws(()=>exchangeSixStar(state,'袁茗茏'),/不足/);assert.equal(JSON.stringify(state),snapshot);
    assert.equal(restoreState(JSON.parse(snapshot),1000).advanced,expected);
  }
});
test('ten-pulls cross the sixth-copy boundary sequentially and keep all rewards',()=>{
  const state=initialState();const name=poolOperators(CURRENT_POOL).find(x=>x.stars===5).name;
  state.collection[name]=4;state.firstGuarantee=true;
  const values=Array.from({length:10},()=>[.05,0]).flat();
  const results=paidDraw(state,10,()=>values.shift(),1000);
  assert.deepEqual(results.map(x=>x.reward.amount),[5,5,8,8,8,8,8,8,8,8]);
  assert.equal(state.advanced,74);assert.equal(state.collection[name],14);
});
test('duplicate acquisitions upgrade production from levels one to six and stop at the cap',()=>{
  const name='这是我第二次编曲';
  const rates=[1800,1890,1980,2070,2160,2250,2250,2250];
  for(let i=0;i<rates.length;i++){
    const details=productionDetails(name,[name],{[name]:i+1});
    assert.equal(details.level,Math.min(i+1,6));assert.equal(details.rate,rates[i]);
  }
  const common=roster.find(x=>x.stars===4).name;
  assert.equal(productionDetails(common,[],{[common]:2}).rate,231);
  assert.equal(productionDetails(common,[],{[common]:6}).rate,275);
});
test('upgrades multiply collaboration, survive reload, and preserve limited operator supremacy',()=>{
  const state=initialState();for(const item of roster)state.collection[item.name]=6;
  state.deployed=collaborations[0].members;
  assert.equal(productionDetails(state.deployed[0],state.deployed,state.collection).rate,2587);
  assert.equal(totalRate(restoreState(JSON.parse(JSON.stringify(state)),1000)),totalRate(state));
  for(const item of roster.filter(x=>x.name!=='这是我第二次编曲'))assert.ok(Math.floor(productionRate(item.name)*1.25*1.25)<1800);
});
test('drawing or redeeming an active operator settles previous income before applying the upgrade',()=>{
  const name='袁茗茏';
  for(const source of ['draw','exchange']){
    const state=initialState();state.collection[name]=5;
    deploy(state,[name],1000);poolProgress(state).contracts=300;
    if(source==='draw'){const rolls=[0,.75];paidDraw(state,1,()=>rolls.shift(),3601000);}
    else exchangeSixStar(state,name,CURRENT_POOL,3601000);
    assert.equal(state.jade,1128);assert.equal(totalRate(state),1175);
    settleProduction(state,7201000);assert.equal(state.jade,2303);
    assert.equal(state.collection[name],6);
  }
});
