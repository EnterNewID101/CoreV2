'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const C=require('./content.js'),E=require('./engine.js'),D=require('./designer.js');
const {spawnSync}=require('node:child_process'),path=require('node:path'),fs=require('node:fs'),os=require('node:os');
function pack(){const p=C.creativeDefaults();p.mods.find(m=>m.id==='foundry').enabled=true;return p;}
function setup(mode='packet-pursuit'){
  const s=E.create(pack(),{seed:12,count:4,map:'prism-works',mode,diagnostics:true});
  for(const [i,a] of s.actors.entries()){a.x=1+i*2;a.y=0;}
  return s;
}
function pos(s,a,t){const i=s.map.rows.findIndex(r=>r.includes(t));a.x=s.map.rows[i].indexOf(t);a.y=i;return E.index(s,a.x,a.y);}
function turn(s,id){s.cursor=s.order.indexOf(id);}
function roundEnd(s,round=s.round){s.round=round;s.cursor=s.order.findLastIndex(id=>s.actors[id].charge>0);E.step(s,{type:'wait'});}
test('schema-3 migration preserves user packs and single-use defaults',()=>{
  const old=C.workshopDefaults(),before=JSON.stringify(old),newPack=C.upgradeCreative(old);
  assert.equal(JSON.stringify(old),before);assert.equal(newPack.schema,3);
  assert.ok([newPack,...newPack.mods].every(p=>p.items.every(i=>i.uses===1)));
  assert.deepEqual(C.upgradeCreative(newPack),newPack);
  const legacy=C.defaults();legacy.items[0].uses=2;assert.throws(()=>C.compile(legacy),/unknown field/);
});
test('Foundry registers three modes, three compatible arenas, six gadgets and three loot pools',()=>{
  const p=pack(),c=C.compile(p);assert.equal(c.items.length,11);assert.equal(c.pools.length,5);
  assert.equal(c.modes.length,6);assert.equal(c.maps.length,5);
  assert.deepEqual(c.modOrder,['foundry']);
  assert.ok(c.modes.filter(m=>['packet-pursuit','relay-dominion'].includes(m.id)).every(m=>c.maps.filter(map=>C.compatible(m,map)).length===3));
});
test('strict creative validation rejects invalid devices, uses, objectives and incompatible match selections',()=>{
  let p=pack();p.mods[2].items[0].uses=4;assert.throws(()=>C.compile(p),/uses/);
  p=pack();p.mods[2].maps[0].rows[1]=p.mods[2].maps[0].rows[1].replace('P','.');assert.throws(()=>C.compile(p),/portals/);
  p=pack();for(const m of p.mods[2].maps)m.rows=m.rows.map(r=>r.replaceAll('T','.'));assert.throws(()=>C.compile(p),/compatible arena/);
  p=pack();assert.throws(()=>E.create(p,{mode:'packet-pursuit',map:'glass-garden'}),/compatible/);
  assert.throws(()=>E.create(p,{mode:'relay-dominion',map:'prism-works',count:7}),/even/);
});
test('reuse decrements charges and removes only the exhausted gadget',()=>{
  const s=setup(),a=s.actors[0];a.inventory=['dual-coil','phase-sling'];a.uses=[2,3];a.charge=20;
  E.step(s,{type:'use',slot:0});assert.equal(a.charge,38);assert.equal(a.shield,9);
  assert.deepEqual(a.inventory,['dual-coil','phase-sling']);assert.deepEqual(a.uses,[1,3]);
  turn(s,0);E.step(s,{type:'use',slot:0});assert.equal(a.charge,56);
  assert.deepEqual(a.inventory,['phase-sling']);assert.deepEqual(a.uses,[3]);
  assert.equal(s.diagnostics.actors[0].gadgets['dual-coil'],2);
});
test('cache pickup initializes gadget charges; discard keeps the two inventory arrays synchronized',()=>{
  const s=setup(),a=s.actors[0],cache=pos(s,a,'L');s.caches[cache]='phase-sling';
  E.step(s,{type:'collect'});assert.deepEqual(a.inventory,['phase-sling']);assert.deepEqual(a.uses,[3]);
  turn(s,0);E.step(s,{type:'discard',slot:0});assert.deepEqual(a.inventory,[]);assert.deepEqual(a.uses,[]);
});
test('remote cache link is bounded, consumes a use and retrieves the exact cache item',()=>{
  const s=setup(),a=s.actors[0];a.x=2;a.y=1;a.inventory=['cache-link'];a.uses=[2];
  const p=E.index(s,2,0);s.caches[p]='phase-sling';
  assert.ok(E.legal(s).some(x=>x.type==='use'&&x.cache===p));
  const far=E.index(s,8,10);assert.ok(!E.legal(s).some(x=>x.cache===far));
  E.step(s,{type:'use',slot:0,cache:p});assert.deepEqual(a.inventory,['cache-link','phase-sling']);assert.deepEqual(a.uses,[1,3]);
  assert.equal(s.caches[p],null);assert.equal(s.stats.pickups,1);assert.equal(s.diagnostics.actors[0].remotePickups,1);
});
test('full inventory link can only replace itself on final use, never exceeds three slots',()=>{
  const s=setup(),a=s.actors[0];a.x=2;a.y=1;a.inventory=['cache-link','dual-coil','phase-sling'];a.uses=[2,2,3];const p=E.index(s,2,0);
  assert.ok(!E.legal(s).some(x=>x.cache===p));a.uses[0]=1;
  E.step(s,{type:'use',slot:0,cache:p});assert.equal(a.inventory.length,3);assert.equal(a.uses.length,3);assert.ok(!a.inventory.includes('cache-link')||s.items[a.inventory[2]].id==='cache-link');
});
test('charge and shield devices respect caps and shared cooldown; unsafe device cannot activate',()=>{
  const s=setup(),a=s.actors[0],p=pos(s,a,'C');a.charge=90;
  E.step(s,{type:'device'});assert.equal(a.charge,100);assert.equal(s.creative.devices[p].readyRound,4);
  a.charge=60;turn(s,0);assert.ok(!E.legal(s).some(x=>x.type==='device'));
  s.round=4;assert.ok(E.legal(s).some(x=>x.type==='device'));
  const shield=pos(s,a,'S');a.shield=38;E.step(s,{type:'device'});assert.equal(a.shield,40);
  assert.equal(s.creative.devices[shield].readyRound,7);
  turn(s,0);s.round=31;a.shield=10;assert.ok(!E.legal(s).some(x=>x.type==='device'));
});
test('portal refuses occupied destination and sets shared cooldown on both endpoints',()=>{
  const s=setup(),a=s.actors[0],b=s.actors[1],p=pos(s,a,'P');
  const dest=Number(Object.keys(s.creative.devices).find(k=>Number(k)!==p&&s.creative.devices[k].type==='P'));
  [b.x,b.y]=E.coords(s,dest);assert.ok(!E.legal(s).some(x=>x.type==='device'));
  b.x=3;b.y=0;E.step(s,{type:'device'});
  assert.equal(E.index(s,a.x,a.y),dest);assert.equal(s.creative.devices[p].readyRound,4);
  assert.equal(s.creative.devices[dest].readyRound,4);turn(s,0);
  assert.ok(!E.legal(s).some(x=>x.type==='device'));
});
test('packet pickup and delivery are separate legal actions; reaching target ends the match',()=>{
  const s=setup(),a=s.actors[0];s.mode.points=3;a.score=2;
  const source=pos(s,a,'T');E.step(s,{type:'packet'});assert.equal(a.packet,true);assert.equal(s.creative.devices[source].readyRound,4);
  turn(s,0);assert.ok(!E.legal(s).some(x=>x.type==='packet'));
  pos(s,a,'B');E.step(s,{type:'deliver'});assert.equal(a.packet,false);assert.equal(a.score,3);
  assert.equal(s.result.reason,'courier-goal');assert.deepEqual(s.result.winners,[0]);
});
test('eliminated courier loses its packet and cannot deliver later',()=>{
  const s=setup(),a=s.actors[0],b=s.actors[1];a.x=4;a.y=4;b.x=5;b.y=4;b.packet=true;b.charge=5;
  E.step(s,{type:'tag',target:1});assert.equal(b.charge,0);assert.equal(b.packet,false);
});
test('control ownership persists, transfers on occupation, and team score determines winner',()=>{
  const s=setup('relay-dominion'),a=s.actors[0],b=s.actors[1];s.mode.points=3;
  const p=pos(s,a,'B');roundEnd(s);assert.equal(s.creative.relays[p],0);assert.deepEqual(s.creative.teamScores,[1,0]);
  a.x=1;a.y=0;roundEnd(s);assert.deepEqual(s.creative.teamScores,[2,0]);
  [b.x,b.y]=E.coords(s,p);roundEnd(s);assert.equal(s.creative.relays[p],1);assert.deepEqual(s.creative.teamScores,[2,1]);
  roundEnd(s);roundEnd(s);assert.equal(s.result.reason,'control-goal');assert.deepEqual(s.result.winners,[1,3]);
});
test('control neutralizes unsafe relays and disallows teammate tags',()=>{
  const s=setup('relay-dominion'),a=s.actors[0],c=s.actors[2];a.x=4;a.y=4;c.x=4;c.y=5;
  assert.ok(!E.legal(s).some(x=>x.type==='tag'&&x.target===2));
  const outer=Number(Object.keys(s.creative.relays).find(k=>!E.safe({...s,round:41},...E.coords(s,Number(k)))));
  s.creative.relays[outer]=0;roundEnd(s,41);assert.equal(s.creative.relays[outer],-1);
});
test('AI preview consumes no live RNG and report accounts for all pickup sources',()=>{
  const p=pack(),s=E.create(p,{mode:'packet-pursuit',map:'prism-works',seed:4,diagnostics:true});
  const before=JSON.stringify(s);E.inspect(s);assert.equal(JSON.stringify(s),before);
  E.advanceBots(s);const r=E.report(s);
  assert.equal(r.actors.reduce((n,a)=>n+a.actions.collect+a.remotePickups,0),s.stats.pickups);
  assert.equal(r.actors.reduce((n,a)=>n+a.turns,0),s.stats.actions);
  assert.ok(r.creative.devices);assert.ok(r.actors.every(a=>a.inventory.every(i=>i.uses>=1&&i.uses<=3)));
});
test('symmetry painter creates portal pairs; enabled mod arenas can be copied without mutating originals',()=>{
  const p=pack();const id=D.duplicate(p,'maps','prism-works'),m=p.maps.find(x=>x.id===id);
  m.rows=m.rows.map(r=>r.replaceAll('P','.'));
  D.paintSymmetry(m,1,1,'P','rotational');assert.equal(m.rows[1][1],'P');assert.equal(m.rows[9][9],'P');
  D.paintSymmetry(m,2,1,'S','horizontal');assert.equal(m.rows[1][8],'S');
  assert.ok(C.compile(p));assert.equal(p.mods[2].maps[0].rows[1][2],'.');
});
test('81 original Foundry simulation cases terminate across all modes, maps and AI profiles',()=>{
  const p=pack(),reasons=new Set();let count=0,delivered=0,devices=0;
  for(const mode of ['packet-pursuit','relay-dominion','foundry-flash'])for(const map of ['prism-works','neon-switchyard','copper-arcade'])for(const level of ['rookie','adaptive','expert'])for(const seed of [1,12,31]){
    const s=E.simulate(p,{mode,map,level,seed,count:8,diagnostics:true});
    assert.ok(s.result);assert.ok(s.stats.actions<=s.mode.rounds*8);assert.ok(s.actors.every(a=>a.inventory.length===a.uses.length&&a.inventory.length<=3&&a.uses.every(n=>n>=1&&n<=3)&&a.charge>=0&&a.charge<=100&&a.shield>=0&&a.shield<=40));
    assert.equal(new Set(E.active(s).map(a=>E.index(s,a.x,a.y))).size,E.active(s).length);
    reasons.add(s.result.reason);delivered+=s.diagnostics.actors.reduce((n,a)=>n+a.actions.deliver,0);devices+=s.diagnostics.actors.reduce((n,a)=>n+a.actions.device,0);count++;
  }
  assert.equal(count,81);assert.ok(reasons.has('courier-goal'));assert.ok(reasons.has('control-goal'));assert.ok(delivered>0);assert.ok(devices>0);
});
test('Foundry modes also complete at minimum and maximum supported contestant counts',()=>{
  for(const mode of ['packet-pursuit','relay-dominion','foundry-flash'])for(const count of [2,16]){
    const s=E.simulate(pack(),{mode,count,map:'neon-switchyard',level:'expert',seed:9,diagnostics:true});
    assert.ok(s.result);assert.equal(s.actors.length,count);assert.ok(s.stats.actions<=count*s.mode.rounds);
  }
});
test('same creative seed produces identical full state, and schema-2 results stay identical',()=>{
  const p=pack(),opt={mode:'packet-pursuit',map:'neon-switchyard',seed:10,diagnostics:true};
  assert.deepEqual(E.simulate(p,opt),E.simulate(p,opt));
  const old=C.workshopDefaults();old.mods[1].enabled=true;
  const state=E.simulate(old,{mode:'signal-festival',seed:12,count:8,level:'expert',diagnostics:true});
  assert.equal(crypto.createHash('sha256').update(JSON.stringify(state)).digest('hex'), 'ac4f6834f554ca45705c4914150af566099b637e1615fd11b37b3f66549be068');
});
test('CLI example-v3 emits valid content and supports original Foundry report via imported pack',()=>{
  const cli=path.join(__dirname,'cli.cjs'),r=spawnSync(process.execPath,[cli,'example-v3'],{encoding:'utf8'});
  assert.equal(r.status,0);assert.equal(C.parse(r.stdout).schema,3);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'foundry-test-'));
  try{
    const file=path.join(dir,'pack.json');fs.writeFileSync(file,JSON.stringify(pack()));
    const report=spawnSync(process.execPath,[cli,'diagnose','packet-pursuit','prism-works','expert','12','8',file],{encoding:'utf8'});
    assert.equal(report.status,0,report.stderr);const res=JSON.parse(report.stdout);
    assert.equal(res.mode,'packet-pursuit');assert.ok(res.creative.devices);assert.ok(res.result);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
