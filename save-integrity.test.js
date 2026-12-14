import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
import {saveMac} from './integrity-hash.js';

const source = readFileSync(new URL('./save-integrity.js',import.meta.url),'utf8')
  .replace(/^import .*;\r?\n/,'').replaceAll('export ','');
const SAVE = 'gachamu-v1';
function session(entries = []) {
  const data = new Map(entries);
  class Storage {
    getItem(key) {return data.get(String(key)) ?? null;}
    setItem(key,value) {data.set(String(key),String(value));}
    removeItem(key) {data.delete(String(key));}
    clear() {data.clear();}
  }
  const localStorage = new Storage(), window = new EventTarget(), document = new EventTarget();
  window.localStorage = localStorage;
  const api = runInNewContext(source + '\n({writeGameSave,resetGameSave,checkSaveIntegrity,checkStateIntegrity,hasCheatLimit,subscribeIntegrity})', {
    saveMac, Storage, window, document, crypto:webcrypto, setInterval() {}
  });
  return {data,storage:localStorage,...api};
}
test('已有未签名存档首次迁移不标红，正常保存和重新打开均通过校验', () => {
  const game = session([[SAVE,JSON.stringify({jade:600,cheated:false})]]);
  assert.equal(game.checkSaveIntegrity(),false);
  assert.ok(JSON.parse(game.data.get(SAVE))._integrity);
  game.writeGameSave({jade:1200,cheated:false});
  assert.equal(game.checkSaveIntegrity(),false);
  assert.equal(session(game.data).checkSaveIntegrity(),false);
});
test('外部写入即使立即撤销也保留标记，后续正常保存不能清除', () => {
  const game = session(); game.writeGameSave({jade:0,cheated:false});
  const raw = game.data.get(SAVE), flags = [];
  game.subscribeIntegrity(flag=>flags.push(flag));
  game.storage.setItem(SAVE,JSON.stringify({jade:999999}));
  game.storage.setItem(SAVE,raw);
  assert.deepEqual(flags,[true]);
  const state = {jade:0,cheated:false}; game.writeGameSave(state);
  assert.equal(state.cheated,true);
  assert.equal(session(game.data).checkSaveIntegrity(),true);
});
test('绕过 Storage 方法修改货币、角色或删除签名，检测及重开都会标记', () => {
  for (const modify of [s=>{s.jade=600;},s=>{s.collection={云蛛:999};},s=>{delete s._integrity;}]) {
    const game = session(); game.writeGameSave({jade:0,collection:{},cheated:false});
    const state = JSON.parse(game.data.get(SAVE));modify(state);
    game.data.set(SAVE,JSON.stringify(state));
    assert.equal(session(game.data).checkSaveIntegrity(),true);
    assert.equal(game.checkSaveIntegrity(),true);
  }
});
test('正常游戏标签页写入签名存档不会被另一标签页误报', () => {
  const first = session();first.writeGameSave({jade:0,cheated:false});
  const second = session(first.data);second.writeGameSave({jade:600,cheated:false});
  first.data.set(SAVE,second.data.get(SAVE));
  assert.equal(first.checkSaveIntegrity(),false);
});
test('删除存档、密钥修改和外部清空存储会标记，游戏重置可恢复', () => {
  for (const mutate of [g=>g.storage.removeItem(SAVE),g=>g.storage.clear(),g=>g.storage.setItem('yst-integrity-key-v1','modified')]) {
    const game = session();game.writeGameSave({jade:0,cheated:false});mutate(game);
    assert.equal(game.checkSaveIntegrity(),true);
    game.resetGameSave();game.writeGameSave({jade:0,cheated:false});
    assert.equal(game.checkSaveIntegrity(),false);
    assert.equal(session(game.data).checkSaveIntegrity(),false);
  }
});
test('调试标记沿用到新页面，游戏内导入旧结构不会误报', () => {
  const game = session();game.writeGameSave({jade:600,cheated:false});
  game.writeGameSave({jade:1200,collection:{云蛛:1},cheated:false});
  assert.equal(game.checkSaveIntegrity(),false);
  game.writeGameSave({jade:2400,cheated:true});
  assert.equal(session(game.data).checkSaveIntegrity(),true);
});
test('任意层级数值达到最大安全整数立即标记，阈值以下不误报', () => {
  const limit = Number.MAX_SAFE_INTEGER;
  const clean = session();
  assert.equal(clean.checkStateIntegrity({jade:limit-1, nested:[{count:limit-1}]}),false);
  for (const state of [
    {jade:limit},
    {stardust:limit+1},
    {collection:{云蛛:limit}},
    {history:[{custom:{amount:limit}}]},
    {poolProgress:{pool:{contracts:limit}}}
  ]) {
    const game = session(); game.writeGameSave(state);
    assert.equal(state.cheated,true);
    assert.equal(game.checkSaveIntegrity(),true);
    assert.equal(session(game.data).checkSaveIntegrity(),true);
  }
});
test('旧存档和运行时对象中的极限值同样标记，循环引用不阻塞扫描', () => {
  const game = session([[SAVE,JSON.stringify({levels:{云蛛:Number.MAX_SAFE_INTEGER}})]]);
  assert.equal(game.checkSaveIntegrity(),true);
  const live = session(), state = {collection:{}};
  state.self = state;
  assert.equal(live.checkStateIntegrity(state),false);
  state.collection.云蛛 = Number.MAX_SAFE_INTEGER;
  assert.equal(live.checkStateIntegrity(state),true);
});
