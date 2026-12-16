import test from 'node:test';
import assert from 'node:assert/strict';
import {roster,fullRoster,initialState,CURRENT_POOL,STANDARD_POOL,POOLS,poolOperators,poolDrawOperators,poolProgress,poolPity,pull,operatorPortrait,poolPreviewPortrait} from './gacha.js';
import {paidDraw,exchangeSixStar,restoreState} from './economy.js';
test('the single mega pool contains only whitelisted four-to-six-star operators',()=>{
  assert.equal(POOLS.length,1);assert.equal(CURRENT_POOL,STANDARD_POOL);
  assert.equal(poolOperators(CURRENT_POOL).length,6);
  assert.equal(poolOperators(CURRENT_POOL).filter(x=>x.stars===6).length,5);
  assert.equal(poolOperators(CURRENT_POOL).filter(x=>x.stars===5).length,1);
  assert.equal(poolOperators(CURRENT_POOL).some(x=>x.stars===4),false);
  assert.equal(poolDrawOperators(CURRENT_POOL).filter(x=>x.stars===4).length,15);
  assert.equal(CURRENT_POOL.upNames.length,0);
  assert.equal(new Set(roster.map(x=>x.name)).size,roster.length);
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
  for(let i=0;i<9;i++)assert.equal(pull(fresh,()=>.9,CURRENT_POOL).stars,4);
  assert.equal(pull(fresh,()=>.9,CURRENT_POOL).stars,5);
  assert.equal(poolProgress(fresh).pulls,10);assert.equal(fresh.firstGuarantee,true);
  const state=initialState();state.pity=50;
  let values=[.01,0];assert.equal(pull(state,()=>values.shift(),CURRENT_POOL).stars,6);
  assert.equal(poolPity(state,CURRENT_POOL),0);
});
test('the mega pool issues one contract per draw and redeems any of the five six-stars',()=>{
  const state=initialState();
  assert.equal(paidDraw(state,1,()=>.9,1000)[0].contracts,1);
  state.contracts=300;
  const six=poolOperators(CURRENT_POOL).filter(x=>x.stars===6);
  const result=exchangeSixStar(state,six[4].name);
  assert.equal(result.name,'云蛛');assert.equal(state.contracts,0);
  assert.throws(()=>exchangeSixStar(state,roster.find(x=>x.stars===5).name),/六星/);
});
test('pool banner previews can use configured awakened art without changing default portraits',()=>{
  const six=poolOperators(CURRENT_POOL).filter(x=>x.stars===6);
  for(const item of six)assert.ok(item.awakenedPortrait);
  const configured=six.filter(x=>CURRENT_POOL.previewPortraits?.[x.name]==='awakened');
  assert.deepEqual(configured.map(x=>x.name).sort(),['复律','烬桢','闲凌','蔓迪','云蛛'].sort());
  for(const item of configured)assert.equal(poolPreviewPortrait(item,CURRENT_POOL),item.awakenedPortrait);
  const plain={name:'无觉醒测试',portrait:'assets/characters/test.webp'};
  assert.equal(poolPreviewPortrait(plain,{previewPortraits:{[plain.name]:'awakened'}}),operatorPortrait(plain));
  const withArt=six.find(x=>x.awakenedPortrait);
  assert.equal(poolPreviewPortrait(withArt,{previewPortraits:{[withArt.name]:'default'}}),operatorPortrait(withArt));
});
test('old two-pool saves collapse into the mega pool without leaking pity',()=>{
  const old=initialState();old.total=83;old.pity=47;old.firstGuarantee=true;
  delete old.activePoolId;delete old.poolProgress;delete old.contracts;
  const state=restoreState(old,1000);
  assert.equal(state.contracts,83);
  assert.equal(poolPity(state,CURRENT_POOL),47);
  assert.equal(poolProgress(state).pulls,83);
  state.pity=51;poolProgress(state).pity=51;poolProgress(state).withoutUp=12;
  assert.deepEqual(restoreState(JSON.parse(JSON.stringify(state)),1000),state);
});
