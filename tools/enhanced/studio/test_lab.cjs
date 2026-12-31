'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('./model.js');
const L=require('./lab_engine.js');
const w=M.createSample(),pool=w.lootPools[0],profiles=w.aiProfiles;
const config={seed:12,size:11,turnLimit:80};
const create=(opts={},agents=[])=>L.create({...config,...opts},pool,agents);
function travel(s,dest){
 const {previous,dist}=L.distances(s.map,s.settings.size,s.player.pos);
 assert.ok(dist[dest]>=0);
 const path=[];for(let at=dest;at!==s.player.pos;at=previous[at])path.unshift(at);
 for(const target of path){if(s.player.energy<8)s=L.step(s,{type:'rest'});s=L.step(s,{type:'move',target});}
 return s;
}
test('procedural maps are reproducible, connected and contain exact objective counts',()=>{
 for(const size of L.SIZES)for(let seed=0;seed<40;seed++){
  const a=L.generate(seed,size),b=L.generate(seed,size);assert.deepEqual(a,b);assert.equal(a.map.length,size*size);
  assert.equal(a.map.filter(t=>t.kind==='camp').length,1);assert.equal(a.map.filter(t=>t.kind==='beacon').length,3);assert.equal(a.map.filter(t=>t.kind==='cache').length,8);
  const d=L.distances(a.map,size,a.camp).dist;assert.ok(a.map.every((x,i)=>x.kind==='water'||d[i]>=0));
 }
 assert.notDeepEqual(L.generate(12,11),L.generate(13,11));
});
test('invalid config, profile and loot input rejected',()=>{assert.throws(()=>create({seed:-1}));assert.throws(()=>create({size:4}));assert.throws(()=>create({turnLimit:0}));assert.throws(()=>L.create(config,pool,[profiles[0],profiles[0]]));const bad=M.clone(pool);bad.entries[0].weight=0;assert.throws(()=>L.create(config,bad,[]));});
test('movement is adjacent, spends energy, rejects invalid actions without mutation',()=>{
 const s=create(),before=M.clone(s),target=L.neighbors(s.player.pos,s.settings.size)[0];
 const moved=L.step(s,{type:'move',target});assert.equal(moved.player.pos,target);assert.ok(moved.player.energy<100);assert.equal(moved.turn,1);assert.deepEqual(M.clone(s),before);
 assert.throws(()=>L.step(s,{type:'move',target:s.camp}));assert.throws(()=>L.step(s,{type:'move',target:999}));assert.throws(()=>L.step(s,{type:'rest',foo:1}));
 assert.throws(()=>L.step(s,{type:'interact'}));assert.equal(s.turn,0);
});
test('cache yields weighted pool cargo once and records inventory',()=>{
 let s=create();const dest=s.map.findIndex(t=>t.kind==='cache');s=travel(s,dest);if(s.player.energy<9)s=L.step(s,{type:'rest'});
 s=L.step(s,{type:'interact'});assert.equal(s.map[dest].used,true);assert.equal(s.stats.caches,1);assert.equal(s.mission.cargo,L.inventoryUnits(s));assert.ok(Object.keys(s.inventory).every(id=>pool.entries.some(x=>x.id===id)));
 const turn=s.turn;assert.throws(()=>L.step(s,{type:'interact'}));assert.equal(s.turn,turn);
});
test('beacon survey increases mission progress only once',()=>{let s=create(),dest=s.map.findIndex(t=>t.kind==='beacon');s=travel(s,dest);if(s.player.energy<9)s=L.step(s,{type:'rest'});s=L.step(s,{type:'interact'});assert.equal(s.mission.beacons,1);assert.throws(()=>L.step(s,{type:'interact'}));});
test('craft consumes two units and use pack restores capped energy',()=>{
 let s=create();assert.throws(()=>L.step(s,{type:'craft'}));assert.throws(()=>L.step(s,{type:'use_pack'}));
 s=M.clone(s);s.inventory={supply:3};s.player.energy=75;
 s=L.step(s,{type:'craft'});assert.equal(L.inventoryUnits(s),1);assert.equal(s.packs,1);assert.equal(s.stats.crafted,1);
 s=L.step(s,{type:'use_pack'});assert.equal(s.player.energy,100);assert.equal(s.packs,0);
});
test('agent traits drive deterministic turns and no illegal movement',()=>{
 let s=create({},profiles);
 for(let i=0;i<15&&s.status==='active';i++){
  const old=s;s=L.step(s,L.autoAction(s));for(let n=0;n<s.agents.length;n++){
   assert.ok(s.agents[n].pos===old.agents[n].pos||L.neighbors(old.agents[n].pos,s.settings.size).includes(s.agents[n].pos));
   assert.ok(L.walkable(s.map,s.agents[n].pos));assert.ok(s.agents[n].energy>=0&&s.agents[n].energy<=100);
  }
 }
 assert.ok(s.stats.agentActions>0);assert.deepEqual(L.save(s),L.save(L.replay(L.save(s))));
});
test('saved action replay reconstructs identical complete state',()=>{
 let s=create({},profiles);
 while(s.status==='active')s=L.step(s,L.autoAction(s));
 const replay=L.replay(JSON.parse(JSON.stringify(L.save(s))));
 assert.deepEqual(M.clone(replay),M.clone(s));assert.equal(s.status,'success');assert.equal(s.player.pos,s.camp);
 assert.throws(()=>L.step(s,{type:'rest'}));const bad=L.save(s);bad.actions.push({type:'rest'});assert.throws(()=>L.replay(bad));
});
test('timeout is terminal and replay rejects malformed history',()=>{
 let s=create({turnLimit:20});for(let i=0;i<20;i++)s=L.step(s,{type:'rest'});
 assert.equal(s.status,'timeout');assert.throws(()=>L.step(s,{type:'rest'}));
 assert.throws(()=>L.replay({schema:1,settings:config,pool,profiles:[],actions:Array(151).fill({type:'rest'})}));
 const b=L.save(create());b.actions.push({type:'move',target:999});assert.throws(()=>L.replay(b));
});
test('benchmarks use identical seeds, are reproducible and do not mutate workspace',()=>{
 const original=M.clone(w),solo=L.benchmark(config,pool,[],5),squad=L.benchmark(config,pool,profiles,5);
 assert.deepEqual(solo.records.map(r=>r.seed),squad.records.map(r=>r.seed));
 assert.deepEqual(squad,L.benchmark(config,pool,profiles,5));assert.deepEqual(w,original);
 assert.ok(solo.successes>=0&&solo.successes<=5);assert.ok(squad.meanTurns<=80);
 assert.throws(()=>L.benchmark(config,pool,profiles,26));
});
test('arbitrary valid content ID is handled safely',()=>{
 const p={schema:1,id:'test_pool',entries:[{id:'constructor',weight:1,min_quantity:1,max_quantity:1}]};
 let s=L.create(config,p,[]);s=travel(s,s.map.findIndex(t=>t.kind==='cache'));if(s.player.energy<7)s=L.step(s,{type:'rest'});s=L.step(s,{type:'interact'});assert.equal(s.inventory.constructor,1);
});
