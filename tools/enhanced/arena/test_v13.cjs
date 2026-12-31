'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const C=require('./content.js'),E=require('./engine.js'),D=require('./designer.js');
const {spawnSync}=require('node:child_process'),path=require('node:path');
function festival(){
  const p=C.workshopDefaults();p.mods.find(m=>m.id==='festival').enabled=true;return p;
}
function setup(opts={}){
  const s=E.create(festival(),{seed:17,count:4,mode:'signal-festival',diagnostics:true,...opts});
  const [a,b,c,d]=s.actors;Object.assign(a,{x:4,y:4});Object.assign(b,{x:6,y:4});Object.assign(c,{x:6,y:5});Object.assign(d,{x:7,y:5});return s;
}
function checkpoint(s,round){s.round=round;s.cursor=s.order.length-1;E.step(s,{type:'wait'});}
test('three exact legacy schema-1 full-match hashes stay unchanged',()=>{
  const hashes={'last-signal':'b8c2389dccdade1ad23003e761cb84ee5d753c0d8e316f0be58152a4820cae09','relay-race':'22fdf1c01839b1d2046450082b3d3a71d901906e5cfd9a272a16730ccc0ad23d','team-circuit':'4bbb7c22147db1ca0428c29b97c7e70c971213baf4c9757434c4eaecf5eab415'};
  for(const [mode,digest] of Object.entries(hashes)){
    const s=E.simulate(C.defaults(),{seed:42,count:8,level:'expert',mode});
    assert.equal(crypto.createHash('sha256').update(JSON.stringify(s)).digest('hex'),digest);
  }
});
test('strict migration preserves inputs and outcomes while permitting new schema content',()=>{
  const old=C.defaults(), upgraded=C.upgrade(old);
  assert.equal(old.schema,1);assert.equal(upgraded.schema,2);
  assert.ok(upgraded.modes.every(m=>m.events.length===0));
  assert.ok(upgraded.mods[0].modes.every(m=>m.events.length===0));
  assert.deepEqual(C.upgrade(upgraded),upgraded);
  assert.deepEqual(E.simulate(old,{seed:3}).result,E.simulate(upgraded,{seed:3}).result);
  const base=C.defaults();base.items[0].effect='battery';base.items[0].power=20;base.items[0].range=0;
  assert.throws(()=>C.compile(base),/unknown effect/);
});
test('festival is an optional real mod with three new effects and a scheduled relay mode',()=>{
  const p=C.workshopDefaults();assert.equal(C.compile(p).items.length,5);
  const resolved=C.compile(festival());assert.equal(resolved.items.length,8);assert.equal(resolved.modes.length,4);
  assert.deepEqual(resolved.modOrder,['festival']);assert.equal(resolved.modes.at(-1).events.length,4);
});
test('bad scheduled events, duplicate events and invalid effect settings are rejected',()=>{
  const cases=[
    [p=>p.modes[0].events=[{round:1,type:'resupply',amount:4}],/event round/],
    [p=>p.modes[0].events=[{round:2,type:'script',amount:1}],/unknown event/],
    [p=>p.modes[0].events=[{round:2,type:'resupply',amount:13}],/event amount/],
    [p=>p.modes[0].events=[{round:2,type:'relay-bonus',amount:2}],/relay goal/],
    [p=>p.modes[0].events=[{round:2,type:'resupply',amount:4},{round:2,type:'resupply',amount:5}],/duplicate/],
    [p=>p.modes[0].events=Array.from({length:13},(_,i)=>({round:2+i,type:'resupply',amount:3})),/array length/],
    [p=>p.mods[1].items[0].power=31,/integer/],
    [p=>p.mods[1].items[1].range=1,/integer/],
    [p=>p.mods[1].items[2].power=4,/integer/]
  ];
  for(const [mutate,re] of cases){const p=festival();mutate(p);assert.throws(()=>C.compile(p),re);}
});
test('battery restores both resources and respects maximums; cannot use at full',()=>{
  const s=setup(),a=s.actors[0];a.inventory=['twin-cell'];a.charge=95;a.shield=36;
  E.step(s,{type:'use',slot:0});assert.equal(a.charge,100);assert.equal(a.shield,40);
  const d=E.report(s).actors[0];assert.equal(d.chargeRestored,5);assert.equal(d.shieldGained,4);assert.equal(d.gadgets['twin-cell'],1);
  const t=setup();t.actors[0].inventory=['twin-cell'];t.actors[0].shield=40;
  assert.ok(!E.legal(t).some(a=>a.type==='use'));
});
test('shift requires reachable destination, never lands on an occupied tile or wall',()=>{
  const s=setup(),a=s.actors[0];a.inventory=['arc-step'];
  assert.ok(!E.legal(s).some(a=>a.type==='use'&&a.x===6&&a.y===4));
  assert.ok(!E.legal(s).some(a=>a.type==='use'&&a.x===5&&a.y===3));
  assert.ok(E.legal(s).some(a=>a.type==='use'&&a.x===3&&a.y===5));
  E.step(s,{type:'use',slot:0,x:3,y:5});assert.deepEqual([a.x,a.y],[3,5]);assert.equal(a.inventory.length,0);
});
test('anchor halves field loss for exactly its configured checkpoints without changing shield',()=>{
  const s=setup(),a=s.actors[0];a.x=0;a.y=0;a.shield=20;a.inventory=['field-anchor'];s.round=7;
  E.step(s,{type:'use',slot:0});assert.equal(a.anchor,2);
  checkpoint(s,7);assert.equal(a.charge,92);assert.equal(a.anchor,1);
  checkpoint(s,8);assert.equal(a.charge,84);assert.equal(a.anchor,0);
  checkpoint(s,9);assert.equal(a.charge,68);assert.equal(a.shield,20);
  assert.equal(E.report(s).actors[0].fieldLoss,32);
});
test('resupply affects only empty safe caches, respects amount, and fires once',()=>{
  const s=setup();s.mode.events=[{round:8,type:'resupply',amount:1}];
  const occupied=Object.keys(s.caches).find(k=>E.safe({...s,round:8},...E.coords(s,Number(k))));
  const stock=s.caches[occupied];
  const outside=Object.keys(s.caches).find(k=>!E.safe({...s,round:8},...E.coords(s,Number(k))));
  const empty=Object.keys(s.caches).filter(k=>k!==occupied&&E.safe({...s,round:8},...E.coords(s,Number(k))));
  if(outside)s.caches[outside]=null;
  for(const k of empty)s.caches[k]=null;
  checkpoint(s,7);assert.equal(s.round,8);assert.equal(s.caches[occupied],stock);if(outside)assert.equal(s.caches[outside],null);
  assert.equal(empty.filter(k=>s.caches[k]).length,1);
  checkpoint(s,8);assert.equal(s.diagnostics.events.length,1);
});
test('charge and shield waves are capped, exclude unsafe and eliminated actors',()=>{
  const s=setup();s.mode.events=[{round:8,type:'charge-wave',amount:20},{round:8,type:'shield-wave',amount:25}];
  const [a,b,c,d]=s.actors;a.charge=90;a.shield=35;b.x=0;b.y=0;b.charge=70;c.charge=0;
  checkpoint(s,7);assert.equal(a.charge,100);assert.equal(a.shield,40);
  assert.equal(b.charge,54);assert.equal(b.shield,0);assert.equal(c.charge,0);assert.equal(d.shield,25);
});
test('relay bonus affects relay occupants only, and can trigger victory at round end',()=>{
  const s=setup();s.mode.events=[{round:2,type:'relay-bonus',amount:3}];s.mode.points=4;
  const a=s.actors[0];a.x=5;a.y=5;
  checkpoint(s,1);assert.equal(a.score,4);assert.equal(s.actors[1].score,0);assert.equal(s.result,null);
  checkpoint(s,2);assert.equal(s.result.reason,'relay-goal');assert.deepEqual(s.result.winners,[0]);
});
test('AI previews are non-mutating, deterministic and match committed choices',()=>{
  const s=setup(),before=JSON.stringify(s),preview=E.inspect(s);
  assert.equal(JSON.stringify(s),before);assert.deepEqual(E.inspect(s),preview);
  assert.ok(preview.choices.length<=3);assert.ok(E.legal(s).some(a=>JSON.stringify(a)===JSON.stringify(preview.action)));
  E.botStep(s);assert.deepEqual(s.diagnostics.last,preview);
  assert.equal(s.diagnostics.actors[preview.actor].turns,1);
});
test('diagnostic totals reconcile with match metrics and reporting is an independent copy',()=>{
  const s=E.simulate(festival(),{mode:'signal-festival',seed:12,count:8,level:'expert',diagnostics:true});
  const r=E.report(s),sum=key=>r.actors.reduce((n,a)=>n+a[key],0),actions=k=>r.actors.reduce((n,a)=>n+a.actions[k],0);
  assert.equal(sum('turns'),s.stats.actions);assert.equal(actions('collect'),s.stats.pickups);
  assert.equal(actions('use'),s.stats.items);assert.equal(sum('fieldChecks'),s.stats.fieldOut);
  assert.equal(r.actors.reduce((n,a)=>n+Object.values(a.goals).reduce((v,b)=>v+b,0),0),s.stats.actions);
  assert.equal(r.events.length,4);r.actors[0].turns=9999;assert.notEqual(E.report(s).actors[0].turns,9999);
});
test('diagnostics have no effect on simulation outcomes or PRNG',()=>{
  const p=festival(),opts={seed:22,count:8,mode:'signal-festival',level:'adaptive'};
  const a=E.simulate(p,opts),b=E.simulate(p,{...opts,diagnostics:true});
  delete b.diagnostics;assert.deepEqual(a,b);
});
test('visual model duplicates definitions without collisions including disabled mods, and edits weights',()=>{
  const p=C.workshopDefaults();const id=D.duplicate(p,'items','cell');assert.notEqual(id,'cell');
  assert.equal(p.items.at(-1).id,id);p.items.at(-1).name='My Cell';
  D.duplicate(p,'items','cell');assert.equal(new Set(p.items.map(i=>i.id)).size,p.items.length);
  const pool=p.pools[0];pool.entries=[{item:id,weight:30},{item:'cell',weight:10}];
  assert.deepEqual(D.probabilities(pool).map(e=>e.percent),[75,25]);assert.ok(C.compile(p));
});
test('new visual item, pool and mode definitions flow into a running match',()=>{
  const p=C.workshopDefaults(),item=D.newDefinition(p,'items'),pool=D.newDefinition(p,'pools'),mode=D.newDefinition(p,'modes');
  p.pools.find(x=>x.id===pool).entries=[{item,weight:1}];
  p.modes.find(x=>x.id===mode).pool=pool;
  const s=E.create(p,{mode,count:4,seed:6});
  assert.equal(s.mode.id,mode);assert.ok(Object.values(s.caches).every(x=>x===item));
});
test('new visual map templates support all sizes, map edits are applied in matches and invalid layouts fail',()=>{
  const p=C.workshopDefaults();
  for(const size of [7,9,11,13,15,17,19]){
    const id=D.blankMap(p,size),m=p.maps.find(x=>x.id===id);
    assert.equal(m.rows.length,size);assert.ok(C.compile(p));
    D.paint(m,0,0,'#');assert.equal(E.create(p,{map:id}).map.rows[0][0],'#');
  }
  const m=p.maps.at(-1),mid=(m.rows.length-1)/2;D.paint(m,mid,mid,'#');
  assert.throws(()=>C.compile(p),/center|relay/);assert.throws(()=>D.paint(m,-1,0,'L'),/Invalid/);
});
test('48 festival matches terminate across both maps, all difficulties and eight seeds',()=>{
  const p=festival();let total=0,events=0;
  for(const map of ['glass-garden','crosswind'])for(const level of ['rookie','adaptive','expert'])for(let seed=1;seed<=8;seed++){
    const s=E.simulate(p,{mode:'signal-festival',map,level,seed,count:8,diagnostics:true});
    assert.ok(s.result);assert.ok(s.stats.actions<=8*36);
    assert.ok(s.actors.every(a=>a.charge>=0&&a.charge<=100&&a.shield>=0&&a.shield<=40&&a.inventory.length<=3));
    assert.equal(new Set(E.active(s).map(a=>a.x+','+a.y)).size,E.active(s).length);
    events+=s.diagnostics.events.length;total++;
  }
  assert.equal(total,48);assert.ok(events>0);
});
test('CLI supports v2 example and detailed diagnose output',()=>{
  const cli=path.join(__dirname,'cli.cjs');
  let r=spawnSync(process.execPath,[cli,'example-v2'],{encoding:'utf8'});assert.equal(r.status,0);assert.equal(C.parse(r.stdout).schema,2);
  r=spawnSync(process.execPath,[cli,'diagnose','last-signal','glass-garden','expert','12','4'],{encoding:'utf8'});
  assert.equal(r.status,0);const report=JSON.parse(r.stdout);assert.equal(report.actors.length,4);assert.ok(report.lastDecision);
});
