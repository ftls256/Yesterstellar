import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState, pull, sixRate, roster, resetProgress, POOLS, poolOperators } from './gacha.js';
test('six-star pity boundaries match the 50 / 99 pull rule', () => {
  assert.equal(sixRate(0),.02); assert.equal(sixRate(49),.02); assert.equal(sixRate(50),.04); assert.equal(sixRate(98),1);
  const state=initialState(); state.pity=98;
  assert.equal(pull(state,()=>.9999).stars,6); assert.equal(state.pity,0);
});
test('only the first ten pulls guarantee five stars, across singles and batches',()=>{
  const state=initialState();
  for(let i=0;i<9;i++) assert.equal(pull(state,()=>.99).stars,3);
  assert.equal(pull(state,()=>.99).stars,5);
  assert.equal(pull(state,()=>.99).stars,3);
  assert.equal(state.firstGuarantee,true);
});
test('early high rarity satisfies the first-ten guarantee',()=>{
  const state=initialState(); pull(state,()=>.03);
  for(let i=0;i<9;i++) assert.equal(pull(state,()=>.99).stars,3);
});
test('dual six-star UP split evenly within the limited pool',()=>{
  const state=initialState(); let values=[0,.4999];
  const first=pull(state,()=>values.shift());assert.equal(first.name,'焰影棍母');assert.ok(!first.limited);
  values=[0,.5];const second=pull(state,()=>values.shift());assert.equal(second.name,'袁茗茏');assert.equal(second.limited,true);
});
test('new acquisitions, duplicates, total history and rarity exclusions',()=>{
  const state=initialState();
  assert.equal(pull(state,()=>.99).isNew,true);
  assert.equal(pull(state,()=>.99).isNew,false);
  assert.equal(state.total,2); assert.equal(state.history[0].number,2);
  for(let i=0;i<5000;i++) assert.ok(pull(state).stars>=3);
  assert.equal(state.history.length,300);
  assert.equal(Object.values(state.collection).reduce((a,b)=>a+b),state.total);
  assert.equal(roster.filter(x=>x.limited).length,2);
});
test('every three-to-five-star operator can be drawn, without duplicate names',()=>{
  assert.equal(new Set(roster.map(x=>x.name)).size,roster.length);
  for(const pool of POOLS) for(const rarity of [3,4,5]) {
    const candidates=poolOperators(pool).filter(x=>x.stars===rarity);
    assert.ok(candidates.length>0);
    for(let i=0;i<candidates.length;i++) {
      const rolls=[{3:.9,4:.3,5:.05}[rarity],(i+.5)/candidates.length];
      const result=pull(initialState(),()=>rolls.shift(),pool);
      assert.equal(result.name,candidates[i].name);
      assert.equal(result.stars,rarity);
    }
  }
});
test('clearing history preserves collection, pity and used first-ten guarantee',()=>{
  const state=initialState(); state.sound=false;
  pull(state,()=>.03);
  for(let i=0;i<8;i++) pull(state,()=>.99);
  const snapshot=JSON.stringify(state);
  const cleared=resetProgress(state,'history');
  assert.equal(cleared.history.length,0);
  assert.equal(cleared.total,9); assert.equal(cleared.pity,9);
  assert.deepEqual(cleared.collection,state.collection);
  assert.equal(cleared.firstGuarantee,true); assert.equal(cleared.sound,false);
  assert.equal(JSON.stringify(state),snapshot);
  assert.equal(pull(cleared,()=>.99).stars,3);
  assert.equal(cleared.history[0].number,10);
});
test('full reset restores fresh draw guarantees while retaining the sound preference',()=>{
  const state=initialState(); state.sound=false;
  for(let i=0;i<60;i++) pull(state,()=>.99);
  const reset=JSON.parse(JSON.stringify(resetProgress(state,'all')));
  assert.deepEqual(reset,{...initialState(),sound:false});
  for(let i=0;i<9;i++) assert.equal(pull(reset,()=>.99).stars,3);
  assert.equal(pull(reset,()=>.99).stars,5);
  assert.throws(()=>resetProgress(state,'typo'));
});
