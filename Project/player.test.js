import {validPlayerName,DEBUG_PLAYER_NAME} from './player.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,roster,resetProgress} from './gacha.js';
import {restoreState} from './economy.js';

test('player profile survives reload and only owned characters can be used as avatars',()=>{
  const state=initialState(),name=roster[0].name;
  state.collection[name]=1;
  state.player={name:'星河旅人',avatar:name};state.sound=false;
  const restored=restoreState(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(restored.player,state.player);
  assert.equal(restored.sound,false);
  assert.deepEqual(resetProgress(restored,'all').player,{name:state.player.name,avatar:null});
  restored.player.avatar=roster[1].name;
  assert.equal(restoreState(restored).player.avatar,null);
});
test('old saves receive an unnamed player and invalid profile data is normalized',()=>{
  const state=initialState();delete state.player;
  assert.deepEqual(restoreState(state).player,{name:'',avatar:null});
  state.player={name:'   星河旅人   ',avatar:'missing'};
  assert.deepEqual(restoreState(state).player,{name:'星河旅人',avatar:null});
  state.player={name:42,avatar:[]};
  assert.deepEqual(restoreState(state).player,{name:'',avatar:null});
});

test('player names require three to fifteen Unicode characters and the debug name is never restored',()=>{
  for(const name of ['ab','abcdefghijklmnop','  ']) assert.equal(validPlayerName(name),false);
  for(const name of ['abc','123456789012345','星河旅人','😀😀😀']) assert.equal(validPlayerName(name),true);
  const state=initialState();state.player={name:DEBUG_PLAYER_NAME,avatar:null};
  assert.equal(restoreState(state).player.name,'');
});
