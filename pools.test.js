import test from 'node:test';
import assert from 'node:assert/strict';
import {roster,initialState,CURRENT_POOL,STANDARD_POOL,POOLS,poolOperators,poolProgress,poolPity,pull} from './gacha.js';
import {paidDraw,exchangeSixStar,restoreState} from './economy.js';
test('the single mega pool contains every operator and five six-stars',()=>{
  assert.equal(POOLS.length,1);assert.equal(CURRENT_POOL,STANDARD_POOL);
  assert.equal(poolOperators(CURRENT_POOL).length,roster.length);
  assert.equal(CURRENT_POOL.operatorNames.length,roster.length);
  assert.equal(poolOperators(CURRENT_POOL).filter(x=>x.stars===6).length,5);
  assert.equal(CURRENT_POOL.upNames.length,0);
  assert.equal(new Set(roster.map(x=>x.name)).size,roster.length);
  for(const rarity of [3,4,5])assert.ok(poolOperators(CURRENT_POOL).some(x=>x.stars===rarity));
});
test('six-stars split evenly across all five operators',()=>{
  const six=poolOperators(CURRENT_POOL).filter(x=>x.stars===6);
  assert.equal(six.length,5);
  for(let i=0;i<5;i++){
    const state=initialState();state.pity=98;
    const values=[0,(i+.5)/5];
    assert.equal(pull(state,()=>values.shift(),CURRENT_POOL).name,six[i].name);
    assert.equal(state.pity,0);
  }
});
test('the first ten pulls guarantee a five-star and pity resets on any six-star',()=>{
  const fresh=initialState();
  for(let i=0;i<9;i++)assert.equal(pull(fresh,()=>.9,CURRENT_POOL).stars,3);
  assert.equal(pull(fresh,()=>.9,CURRENT_POOL).stars,5);
  assert.equal(poolProgress(fresh).pulls,10);assert.equal(fresh.firstGuarantee,true);
  const state=initialState();state.pity=50;
  let values=[.01,0];assert.equal(pull(state,()=>values.shift(),CURRENT_POOL).stars,6);
  assert.equal(poolPity(state,CURRENT_POOL),0);
});
test('the mega pool issues one contract per draw and redeems any of the five six-stars',()=>{
  const state=initialState();
  assert.equal(paidDraw(state,1,()=>.9,1000)[0].contracts,1);
  poolProgress(state).contracts=300;
  const six=poolOperators(CURRENT_POOL).filter(x=>x.stars===6);
  const result=exchangeSixStar(state,six[4].name);
  assert.equal(result.name,'云蛛');assert.equal(poolProgress(state).contracts,0);
  assert.throws(()=>exchangeSixStar(state,roster.find(x=>x.stars===5).name),/本卡池/);
});
test('old two-pool saves collapse into the mega pool without leaking pity',()=>{
  const old=initialState();old.total=83;old.pity=47;old.firstGuarantee=true;
  delete old.activePoolId;delete old.poolProgress;
  const state=restoreState(old,1000);
  assert.equal(poolProgress(state).contracts,83);
  assert.equal(poolPity(state,CURRENT_POOL),47);
  assert.equal(poolProgress(state).pulls,83);
  state.pity=51;poolProgress(state).pity=51;poolProgress(state).withoutUp=12;
  assert.deepEqual(restoreState(JSON.parse(JSON.stringify(state)),1000),state);
});
