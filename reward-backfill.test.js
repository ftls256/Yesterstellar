import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,roster,fullRoster,acquisitionReward,acquireOperator,CURRENT_POOL} from './gacha.js';
import {restoreState} from './economy.js';

function oldAccount(specs){
  const state=initialState();delete state.rewardBackfill;state.ordinary=12;state.advanced=3;
  for(const [stars,count,reward] of specs){
    const item=fullRoster.find(x=>x.stars===stars);state.collection[item.name]=count;
    for(let i=1;i<=count;i++)state.history.unshift({name:item.name,stars,number:++state.total,isNew:i===1,reward:reward(i)});
  }
  return state;
}
test('old draws receive only missing rewards, retaining existing balances and overpaid old rewards',()=>{
  const saved=oldAccount([
    [3,3,()=>null],
    [4,8,n=>n>6?{currency:'advanced',amount:1}:null],
    [5,8,n=>n>6?{currency:'advanced',amount:5}:null],
    [6,8,n=>n===7?{currency:'advanced',amount:25}:n===8?{currency:'advanced',amount:10}:null],
  ]);
  const state=restoreState(saved,1000);
  assert.equal(state.rewardBackfill.ordinary,220);assert.equal(state.rewardBackfill.advanced,90);
  assert.equal(state.ordinary,232);assert.equal(state.advanced,93);
  assert.equal(state.rewardBackfill.reviewed,27);assert.equal(state.rewardBackfill.unrecorded,0);
  assert.deepEqual(state.collection,saved.collection);assert.equal(state.total,27);assert.equal(state.tickets,20);
  assert.deepEqual(restoreState(JSON.parse(JSON.stringify(state)),2000),state);
  state.history=[];assert.equal(restoreState(state,3000).advanced,93);
});
test('new-rule rewards are never awarded a second time even without a migration marker',()=>{
  const saved=oldAccount([3,4,5,6].map(stars=>[stars,8,n=>acquisitionReward(stars,n)]));
  const state=restoreState(saved,1000);
  assert.equal(state.rewardBackfill.ordinary,0);assert.equal(state.rewardBackfill.advanced,0);
  assert.equal(state.ordinary,12);assert.equal(state.advanced,3);
});
test('trimmed history uses lifetime counts for its retained suffix, without fabricating missing records',()=>{
  const saved=oldAccount([[5,20,()=>({currency:'advanced',amount:5})]]);
  saved.history=saved.history.slice(0,3);
  const state=restoreState(saved,1000);
  assert.equal(state.rewardBackfill.advanced,9);assert.equal(state.rewardBackfill.reviewed,3);
  assert.equal(state.rewardBackfill.unrecorded,17);
});
test('known acquisition ordinals support exchanges while older ambiguous rows use conservative awards',()=>{
  const saved=oldAccount([[6,7,()=>({currency:'advanced',amount:10})]]);
  saved.history=saved.history.slice(0,1);saved.poolProgress[CURRENT_POOL.id].exchanges=1;
  let state=restoreState(saved,1000);
  assert.equal(state.rewardBackfill.advanced,0);assert.equal(state.rewardBackfill.uncertain,1);
  saved.history[0].acquisitionNumber=7;state=restoreState(saved,1000);
  assert.equal(state.rewardBackfill.advanced,5);assert.equal(state.rewardBackfill.uncertain,0);
});
test('duplicate record numbers cannot multiply the payout, and fresh rewards keep their acquisition ordinal',()=>{
  const saved=oldAccount([[3,1,()=>null]]);saved.history.push({...saved.history[0]});
  const state=restoreState(saved,1000);assert.equal(state.rewardBackfill.advanced,1);assert.equal(state.rewardBackfill.reviewed,1);
  assert.equal(acquireOperator(state,fullRoster.find(x=>x.stars===3)).acquisitionNumber,2);
});
