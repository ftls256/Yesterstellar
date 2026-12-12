import test from 'node:test';
import assert from 'node:assert/strict';
import { RecruitmentFlow, rarityLight } from './recruitment-flow.js';

function setup(results, reducedMotion = false) {
  let now = 0, next = 0, finishes = 0;
  const jobs = new Map(), phases = [];
  const flow = new RecruitmentFlow({
    change: state => phases.push(state.phase), finish: () => finishes++, reducedMotion,
    schedule: (callback, delay) => { jobs.set(++next, { callback, at: now + delay }); return next; },
    cancel: id => jobs.delete(id),
  });
  function tick(ms) {
    const end = now + ms;
    while (true) {
      const first = [...jobs].sort((a,b) => a[1].at-b[1].at)[0];
      if (!first || first[1].at > end) break;
      now = first[1].at; jobs.delete(first[0]); first[1].callback();
    }
    now = end;
  }
  flow.start(results);
  return { flow, tick, jobs, phases, get finishes() { return finishes; } };
}
const item = stars => ({ name: '测试干员', stars });
test('default timers keep the global receiver required by browser timer APIs', t => {
  const jobs = new Map();
  let id = 0, finishes = 0;
  t.mock.method(globalThis, 'setTimeout', function(callback) {
    assert.equal(this, globalThis, 'browser timer APIs reject a RecruitmentFlow receiver');
    jobs.set(++id, callback); return id;
  });
  t.mock.method(globalThis, 'clearTimeout', function(timer) {
    assert.equal(this, globalThis); jobs.delete(timer);
  });
  const flow = new RecruitmentFlow({ change() {}, finish() { finishes++; } });
  flow.start([item(6)]);
  flow.drag(1);
  jobs.get(1)();
  assert.equal(flow.phase,'deck');
  flow.reveal();
  flow.skip();
  assert.equal(finishes,1);
  assert.equal(flow.timers.size,0);
});
test('partial drag waits, can resume, and opens only after a complete pull', () => {
  const {flow,tick} = setup([item(4)]);
  flow.drag(.4); tick(10000); assert.equal(flow.phase,'sealed'); assert.equal(flow.progress,.4);
  flow.drag(-1); assert.equal(flow.progress,0);
  flow.drag(1); assert.equal(flow.phase,'burst');
  tick(1050); assert.equal(flow.phase,'deck');
});
test('six-star waits for full opening then holds the gold and rainbow burst', () => {
  const {flow,tick} = setup([item(3),item(6)]);
  assert.equal(flow.highest,6); flow.drag(.999); assert.equal(flow.phase,'sealed');
  flow.drag(1); tick(1100); assert.equal(flow.phase,'burst'); tick(800); assert.equal(flow.phase,'deck');
  assert.equal(rarityLight(3),'#f3f5f6'); assert.equal(rarityLight(4),'#62b9ff'); assert.equal(rarityLight(5),'#ffd177');
});
test('single card stays revealed indefinitely until the user confirms settlement', () => {
  const harness = setup([item(5)]); const {flow,tick} = harness;
  flow.drag(1); tick(1050); flow.reveal(); assert.equal(flow.phase,'stars');
  flow.reveal(); assert.equal(flow.index,0);
  tick(500); assert.equal(flow.phase,'silhouette');
  tick(1000); assert.equal(flow.phase,'revealed'); assert.equal(harness.finishes,0);
  tick(86400000); assert.equal(flow.phase,'revealed'); assert.equal(harness.finishes,0); assert.equal(harness.jobs.size,0);
  flow.reveal(); assert.equal(harness.finishes,1); flow.skip(); assert.equal(harness.finishes,1);
});
test('ten cards reveal in draw order, waiting for input between cards before final settlement', () => {
  const results=Array.from({length:10},(_,i)=>({...item(3+i%4),name:String(i)}));
  const h=setup(results); const {flow,tick}=h;
  flow.drag(1); tick(1900);
  for(let i=0;i<10;i++) {
    flow.reveal(); assert.equal(flow.index,i); assert.equal(flow.results[flow.index].name,String(i));
    tick(1500); assert.equal(flow.phase,'revealed');
    if(i<9) { tick(10000); assert.equal(flow.phase,'revealed'); assert.equal(h.finishes,0); }
  }
  tick(86400000); assert.equal(flow.phase,'revealed'); assert.equal(h.finishes,0);assert.equal(h.jobs.size,0);
  flow.reveal(); assert.equal(h.finishes,1);
});
test('skip from every phase cancels all pending transitions and never changes fixed results', () => {
  for(const phase of ['sealed','burst','deck','stars','silhouette','revealed']) {
    const h=setup([item(6)]); const {flow,tick}=h;
    const original=JSON.stringify(flow.results);
    if(phase!=='sealed') flow.drag(1);
    if(['deck','stars','silhouette','revealed'].includes(phase)) tick(1900);
    if(['stars','silhouette','revealed'].includes(phase)) flow.reveal();
    if(phase==='silhouette') tick(500);
    if(phase==='revealed') tick(1500);
    assert.equal(flow.phase,phase); flow.skip(); tick(30000);
    assert.equal(h.finishes,1); assert.equal(flow.phase,'done'); assert.equal(h.jobs.size,0);
    assert.equal(JSON.stringify(flow.results),original);
  }
});
test('a new sequence clears old timers and reduced motion preserves the interaction order', () => {
  const h=setup([item(6)],true); const {flow,tick}=h;
  flow.drag(1); flow.skip(); flow.start([item(4)]); tick(10000); assert.equal(flow.phase,'sealed');
  flow.drag(1); tick(180); assert.equal(flow.phase,'deck');
  flow.reveal(); tick(180); assert.equal(flow.phase,'revealed');
  assert.deepEqual(h.phases.slice(-4),['deck','stars','silhouette','revealed']);
  tick(86400000); assert.equal(flow.phase,'revealed');assert.equal(h.finishes,1);
  flow.reveal();assert.equal(flow.phase,'done');assert.equal(h.finishes,2);
});
test('exchange enters the shared stars, silhouette and identity sequence directly',()=>{
  const h=setup([item(6)]);const {flow,tick}=h;
  h.phases.length=0;
  flow.start([item(6)],{revealOnly:true});
  assert.equal(flow.phase,'stars');
  tick(500);assert.equal(flow.phase,'silhouette');
  tick(1000);assert.equal(flow.phase,'revealed');
  tick(86400000);assert.equal(flow.phase,'revealed');assert.equal(h.finishes,0);assert.equal(h.jobs.size,0);
  flow.reveal();assert.equal(h.finishes,1);
  assert.deepEqual(h.phases,['stars','silhouette','revealed']);
});
test('skipping an exchange cancels its reveal timers and leaves the next draw interactive',()=>{
  const h=setup([item(6)]);const {flow,tick}=h;
  flow.start([item(6)],{revealOnly:true});tick(500);flow.skip();tick(10000);
  assert.equal(h.finishes,1);assert.equal(h.jobs.size,0);
  flow.start([item(3)]);tick(10000);assert.equal(flow.phase,'sealed');
  flow.drag(1);tick(1050);assert.equal(flow.phase,'deck');
});
