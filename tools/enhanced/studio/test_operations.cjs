'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const M=require('./model.js');
const L=require('./lab_engine.js');
const w=M.createSample(),pool=w.lootPools[0],profiles=w.aiProfiles;
const base={seed:12,size:11,turnLimit:80};
const create=(mode,options={},agents=[])=>L.create({...base,...options,mode},pool,agents);
function finish(s){while(s.status==='active')s=L.step(s,L.autoAction(s));return s;}

test('v1.0 classic replay matches prior-engine golden state hashes',()=>{
 const gold=[
  [12,'1d7471815df96c55bd9ff0046ed702fcba9a726d15f582a48478f9de69b76d68'],
  [13,'2c51c15db93c753c9200d2362a8151283a4d1de663eb4229bf566bb1e8743871'],
  [999,'22b9f9ad59f793b16a9d6c111728ccac573db343435c9aebc31dcd3b08cbb66b'],
  [4294967295,'533ed0b6c81202d9f614bf5b9f5d8c30c05d0d37ecbd57be48e77ff523f8a324'],
 ];
 for(const [seed,hash] of gold){
  const s=finish(L.create({...base,seed},pool,profiles));
  assert.equal(L.save(s).schema,1);assert.equal(crypto.createHash('sha256').update(JSON.stringify(s)).digest('hex'),hash);
 }
});
test('distinct goals across five modes; invalid mode rejected',()=>{
 const modes={classic:[3,8,0],standard:[3,8,0],survey:[3,4,0],logistics:[1,8,0],frontier:[2,6,2]};
 for(const [mode,goals] of Object.entries(modes)){
  const s=create(mode);assert.deepEqual([L.goals(s).beacons,s.mission.cargoGoal,L.goals(s).outposts],goals);
 }
 assert.throws(()=>create('constructor'));assert.throws(()=>create('unrecognized'));
});
test('energy-weighted planner can select longer but cheaper route',()=>{
 const s=create('standard',{size:9});s.map=s.map.map(()=>({kind:'plain',used:false}));
 s.player.pos=0;for(let i=1;i<4;i++)s.map[i].kind='ridge';
 assert.equal(L.distances(s.map,9,0).dist[4],4);
 assert.deepEqual(L.routeTo(s,s.player,(_,i)=>i===4),{target:4,next:9,energy:24});
});
test('deterministic weather changes exposed movement cost only in frontier',()=>{
 let s=create('frontier',{size:9,seed:0});s.turn=4;s.player.pos=0;s.map[1].kind='plain';
 assert.equal(L.weather(s),'clear');s=L.step(s,{type:'move',target:1});
 assert.equal(L.weather(s),'wind');assert.equal(s.player.energy,94);
 const c=create('standard',{seed:0,size:9});c.turn=4;c.player.pos=0;c.map[1].kind='plain';
 assert.equal(L.step(c,{type:'move',target:1}).player.energy,96);
});
test('outpost is paid, restricted to distinct eligible sites and accelerates rest',()=>{
 let s=create('frontier');s.inventory={supplies:4};
 assert.throws(()=>L.step(s,{type:'build_outpost'}),/eligible/);
 const site=s.map.findIndex((t,i)=>L.outpostSite(s,t,i));s.player.pos=site;
 const pre=L.inventoryUnits(s);s=L.step(s,{type:'build_outpost'});
 assert.equal(L.inventoryUnits(s),pre-2);assert.equal(s.mission.outposts,1);assert.equal(s.stats.playerOutposts,1);assert.equal(s.map[site].outpost,true);
 assert.throws(()=>L.step(s,{type:'build_outpost'}),/eligible/);
 s.player.energy=40;s=L.step(s,{type:'rest'});assert.equal(s.player.energy,75);
});
test('crafting cannot consume last supplies needed for frontier outposts',()=>{
 const s=create('frontier');s.inventory={supply:4};for(const t of s.map)if(t.kind==='cache')t.used=true;
 assert.throws(()=>L.step(s,{type:'craft'}),/Reserve supplies/);assert.equal(L.inventoryUnits(s),4);
});
test('modern frontier mission pays for and completes both outposts across five seeds',()=>{
 for(let seed=12;seed<17;seed++){
  const s=finish(create('frontier',{seed},profiles));assert.equal(s.status,'success');assert.equal(s.mission.outposts,2);
  assert.equal(s.player.pos,s.camp);assert.equal(s.stats.playerOutposts+s.stats.agentOutposts,2);
  assert.ok(s.mission.cargo>=6);assert.ok(s.mission.beacons>=2);assert.ok(s.mission.cargo>=L.inventoryUnits(s)+4);
  const replay=L.replay(JSON.parse(JSON.stringify(L.save(s))));assert.equal(L.save(s).schema,2);assert.deepEqual(M.clone(replay),M.clone(s));
 }
});
test('undo reconstructs the exact prior state and rejects empty history',()=>{
 let s=create('frontier',{},profiles);assert.throws(()=>L.undo(s));
 for(let i=0;i<15;i++){const prior=s;s=L.step(s,L.autoAction(s));assert.deepEqual(M.clone(L.undo(s)),M.clone(prior));}
 const report=L.report(s);assert.equal(report.settings.mode,'frontier');assert.equal(report.turn,s.turn);assert.deepEqual(report.mission,s.mission);
});
test('save versions reject mismatches, appended unknown data, and corrupted actions',()=>{
 let s=create('standard');s=L.step(s,{type:'rest'});const save=L.save(s);
 assert.equal(save.schema,2);assert.throws(()=>L.replay({...save,schema:1}));assert.throws(()=>L.replay({...save,settings:{...save.settings,mode:'classic'}}));
 assert.throws(()=>L.replay({...save,extra:'unknown'}));assert.throws(()=>L.replay({...save,actions:[{type:'not_valid'}]}));
});
test('paired planner comparison uses matched goals, profiles, seeds and leaves inputs unchanged',()=>{
 const before=M.clone(w),r=L.comparePlanners(base,pool,profiles,5);
 assert.equal(r.classic.successes,5);assert.equal(r.operations.successes,5);
 assert.deepEqual(r.classic.records.map(x=>x.seed),r.operations.records.map(x=>x.seed));
 assert.equal(r.classic.meanTurns,39);assert.equal(r.operations.meanTurns,28.4);assert.deepEqual(w,before);
});
