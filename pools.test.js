import test from 'node:test';
import assert from 'node:assert/strict';
import {roster,initialState,CURRENT_POOL,STANDARD_POOL,POOLS,poolOperators,poolProgress,poolPity,poolFirstGuarantee,pull} from './gacha.js';
import {paidDraw,exchangeSixStar,restoreState} from './economy.js';
test('pool high rarities are disjoint, low rarities overlap, and every listed operator is valid',()=>{
  const limited=poolOperators(CURRENT_POOL),normal=poolOperators(STANDARD_POOL);
  for(const stars of [6,5])assert.equal(normal.filter(x=>x.stars===stars&&limited.includes(x)).length,0);
  for(const stars of [4,3])assert.ok(normal.some(x=>x.stars===stars&&limited.includes(x)));
  assert.equal(limited.find(x=>x.name==='袁茗茏').stars,6);
  assert.equal(normal.filter(x=>x.name==='袁茗茏').length,0);
  for(const pool of POOLS)assert.equal(poolOperators(pool).length,pool.operatorNames.length);
  assert.equal(new Set(roster.map(x=>x.name)).size,roster.length);
});
test('after 150 misses low rarity can still occur, then the next six-star is forced to the UP',()=>{
  const state=initialState();state.activePoolId=STANDARD_POOL.id;
  const progress=poolProgress(state,STANDARD_POOL);Object.assign(progress,{pulls:150,withoutUp:150,firstGuarantee:true});
  assert.equal(paidDraw(state,1,()=>.9,1000)[0].stars,3);
  assert.equal(progress.withoutUp,151);assert.equal(progress.contracts,0);
  let values=[0,.99,.99];const up=paidDraw(state,1,()=>values.shift(),1000)[0];
  assert.equal(up.name,'这是我第二次编曲');assert.equal(up.contracts,0);assert.equal(progress.withoutUp,0);
  values=[0,.99,0];assert.notEqual(paidDraw(state,1,()=>values.shift(),1000)[0].name,'这是我第二次编曲');
  assert.equal(progress.withoutUp,1);assert.equal(poolProgress(state).contracts,0);
});
test('the 150th pull is still a regular roll, while later six-stars activate UP protection',()=>{
  const state=initialState(),progress=poolProgress(state,STANDARD_POOL);
  progress.withoutUp=149;progress.pulls=149;
  let values=[0,.99,0];assert.notEqual(pull(state,()=>values.shift(),STANDARD_POOL).name,'这是我第二次编曲');
  assert.equal(progress.withoutUp,150);
  assert.equal(pull(state,()=>0,STANDARD_POOL).name,'这是我第二次编曲');
});
test('normal and limited pools keep separate six-star pity and first-ten guarantees',()=>{
  const state=initialState();state.pity=49;
  const normal=poolProgress(state,STANDARD_POOL);normal.pity=50;
  let values=[.03,0];assert.equal(pull(state,()=>values.shift(),STANDARD_POOL).stars,6);
  assert.equal(poolPity(state,STANDARD_POOL),0);assert.equal(state.pity,49);
  assert.equal(poolFirstGuarantee(state,STANDARD_POOL),true);assert.equal(state.firstGuarantee,false);
  const fresh=initialState();
  for(let i=0;i<9;i++)assert.equal(pull(fresh,()=>.9,STANDARD_POOL).stars,3);
  assert.equal(pull(fresh,()=>.9,STANDARD_POOL).stars,5);
  assert.equal(poolProgress(fresh).pulls,0);assert.equal(fresh.firstGuarantee,false);
});
test('normal six-stars cannot be redeemed even with ample limited contracts',()=>{
  const state=initialState();poolProgress(state).contracts=10000;
  for(const item of poolOperators(STANDARD_POOL).filter(x=>x.stars===6)){
    assert.throws(()=>exchangeSixStar(state,item.name),/本卡池/);
    assert.throws(()=>exchangeSixStar(state,item.name,STANDARD_POOL),/只有限定/);
  }
  assert.equal(poolProgress(state).contracts,10000);
});
test('old limited progress migrates without leaking draws, contracts, or pity into the new pool',()=>{
  const old=initialState();old.total=83;old.pity=47;old.firstGuarantee=true;
  delete old.activePoolId;delete old.poolProgress;
  const state=restoreState(old,1000);assert.equal(poolProgress(state).contracts,83);
  assert.equal(poolPity(state,CURRENT_POOL),47);assert.equal(poolFirstGuarantee(state,CURRENT_POOL),true);
  assert.equal(poolProgress(state,STANDARD_POOL).pulls,0);assert.equal(poolPity(state,STANDARD_POOL),0);
  state.activePoolId=STANDARD_POOL.id;poolProgress(state,STANDARD_POOL).withoutUp=151;
  assert.deepEqual(restoreState(JSON.parse(JSON.stringify(state)),1000),state);
});
