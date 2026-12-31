'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('./content.js'),E=require('./engine.js');
const {spawnSync}=require('node:child_process'),path=require('node:path');
const defaults=C.defaults;
function scenario(mode='last-signal'){
  const s=E.create(defaults(),{seed:7,count:4,mode,human:true});
  const [a,b,c,d]=s.actors; Object.assign(a,{x:4,y:4});Object.assign(b,{x:5,y:4});
  Object.assign(c,{x:6,y:5});Object.assign(d,{x:7,y:5});return s;
}
test('default pack validates; compilation does not mutate and returns independent copies',()=>{
  const p=defaults(),before=JSON.stringify(p),c=C.compile(p);
  assert.equal(c.items.length,5);assert.equal(c.modes.length,3);assert.equal(c.maps.length,2);
  c.items[0].power=1;assert.equal(JSON.stringify(p),before);
});
test('mod content is actually registered and affects the match',()=>{
  const p=defaults();p.mods[0].enabled=true;
  const c=C.compile(p);assert.deepEqual(c.modOrder,['overclock']);assert.equal(c.items.length,7);assert.equal(c.modes.length,4);
  const s=E.create(p,{mode:'overclock-rush',seed:9});
  assert.equal(s.mode.zoneEvery,3);assert.equal(s.pool.id,'overclock-cache');
  assert.ok(Object.values(s.caches).every(i=>['boost-cell','long-disc','spring'].includes(i)));
});
test('dependencies are ordered and disabled/missing and cyclic dependencies rejected',()=>{
  const p=defaults();p.mods[0].enabled=true;
  const extra={id:'extra',name:'Extra',enabled:true,requires:['overclock'],items:[],pools:[],modes:[],maps:[]};
  p.mods.unshift(extra);assert.deepEqual(C.compile(p).modOrder,['overclock','extra']);
  p.mods[1].enabled=false;assert.throws(()=>C.compile(p),/missing enabled dependency/);
  p.mods[1].enabled=true;p.mods[1].requires=['extra'];assert.throws(()=>C.compile(p),/cycle/);
});
test('invalid or duplicate definitions fail closed',()=>{
  for(const [mutate,re] of [
    [p=>p.items[0].effect='script',/unknown effect/],
    [p=>p.items[0].power=Infinity,/integer/],
    [p=>p.items[0].script='alert(1)',/unknown field/],
    [p=>p.pools[0].entries[0].item='missing',/unknown item/],
    [p=>p.pools[0].entries[0].weight=0,/integer/],
    [p=>p.modes[0].pool='missing',/unknown pool/],
    [p=>p.items.push({...p.items[0]}),/duplicate/],
    [p=>{p.mods[0].enabled=true;p.mods[0].items.push({...p.items[0]});},/duplicate/],
    [p=>p.items[0].id='__proto__',/identifier/]
  ]){const p=defaults();mutate(p);assert.throws(()=>C.compile(p),re);}
  assert.throws(()=>C.parse(' '.repeat(128*1024+1)),/limit/);
  assert.throws(()=>C.parse('{"schema":2}'),/missing/);
});
test('custom map must have valid dimensions, connected tiles and center relay',()=>{
  let p=defaults();p.maps[0].rows[0]='bad';assert.throws(()=>C.compile(p),/dimension|grid/);
  p=defaults();p.maps[0].rows[5]='..L.....L..';assert.throws(()=>C.compile(p),/relay/);
  p=defaults();p.maps[0].rows[1]='###########';assert.throws(()=>C.compile(p),/disconnected/);
  p=defaults();p.maps[1].rows[0]='.L.L.L.L.';assert.equal(E.create(p,{map:'crosswind'}).width,9);
});
test('weighted draws match target distribution and a single-item pool changes all caches',()=>{
  let p=defaults();p.pools[0].entries=[{item:'cell',weight:1}];
  let s=E.create(p,{seed:0});assert.ok(Object.values(s.caches).every(x=>x==='cell'));
  p=defaults();p.pools[0].entries=[{item:'cell',weight:3},{item:'shell',weight:1}];
  s=E.create(p,{seed:111});let n=0;for(let i=0;i<10000;i++)n+=E.draw(s)==='cell';assert.ok(n>=7300&&n<=7700,n);
});
test('match inputs and distinct spawns validated including 16 contestants',()=>{
  const s=E.create(defaults(),{count:16});assert.equal(new Set(s.actors.map(a=>a.x+','+a.y)).size,16);
  for(const opt of [{count:17},{count:3,mode:'team-circuit'},{seed:-1},{level:'bad'},{mode:'bad'},{map:'bad'},{human:1}])assert.throws(()=>E.create(defaults(),opt));
});
test('illegal actions are rejected before mutation; occupied tiles and walls block traversal',()=>{
  const s=scenario(),before=JSON.stringify(s);
  assert.throws(()=>E.step(s,{type:'move',dx:1,dy:0}),/illegal/);
  assert.throws(()=>E.step(s,{type:'tag',target:3}),/illegal/);
  assert.throws(()=>E.step(s,{type:'wait',extra:1}),/illegal/);
  assert.equal(JSON.stringify(s),before);
});
test('tag uses shield before charge; eliminated opponents cannot take another turn',()=>{
  const s=scenario(),b=s.actors[1];b.shield=10;b.charge=7;
  E.step(s,{type:'tag',target:1});assert.equal(b.charge,0);assert.equal(b.shield,0);
  assert.equal(s.actors[0].knockouts,1);assert.equal(E.actor(s).id,2);
});
test('team mode disallows teammate tags and pulse items',()=>{
  const s=scenario('team-circuit'),a=s.actors[0];s.actors[2].x=4;s.actors[2].y=5;a.inventory=['flare'];
  assert.ok(E.legal(s).some(x=>x.target===1));assert.ok(!E.legal(s).some(x=>x.target===2));
});
test('creative gadget effects consume one slot, cap charge/shield, and enforce range',()=>{
  let s=scenario(),a=s.actors[0];a.inventory=['cell'];a.charge=89;
  E.step(s,{type:'use',slot:0});assert.equal(a.charge,100);assert.deepEqual(a.inventory,[]);
  s=scenario();a=s.actors[0];a.inventory=['shell'];a.shield=35;
  E.step(s,{type:'use',slot:0});assert.equal(a.shield,40);
  s=scenario();a=s.actors[0];a.inventory=['prism'];s.actors[1].x=8;
  assert.ok(E.legal(s).some(x=>x.type==='use'&&x.target===1));
  E.step(s,{type:'use',slot:0,target:1});assert.equal(s.actors[1].charge,76);
});
test('dash never crosses occupied cells or walls',()=>{
  const s=scenario(),a=s.actors[0];a.inventory=['spring'];
  assert.ok(!E.legal(s).some(x=>x.type==='use'&&x.dx===1));
  assert.ok(E.legal(s).some(x=>x.type==='use'&&x.dx===-1&&x.steps===2));
  E.step(s,{type:'use',slot:0,dx:-1,dy:0,steps:2});assert.equal(a.x,2);
});
test('cache pickup consumes stock, respects inventory slots, and respawn refills only empty caches',()=>{
  const s=scenario('relay-race'),a=s.actors[0];a.x=3;a.y=4;
  const k=E.index(s,a.x,a.y);const item=s.caches[k];assert.ok(item);
  a.inventory=['shell','cell','flare'];assert.ok(!E.legal(s).some(x=>x.type==='collect'));
  a.inventory.pop();E.step(s,{type:'collect'});assert.equal(a.inventory[2],item);assert.equal(s.caches[k],null);
  s.round=5;s.cursor=3;E.step(s,{type:'wait'});assert.equal(s.round,6);assert.ok(s.caches[k]);
});
test('zone damage applies once per round and bypasses shield',()=>{
  const s=scenario(),a=s.actors[0];a.x=0;a.y=0;a.shield=40;
  s.round=6;s.cursor=3;E.step(s,{type:'wait'});
  assert.equal(a.charge,100-s.mode.zoneLoss);assert.equal(a.shield,40);assert.equal(s.stats.fieldOut,1);
});
test('relay points trigger a distinct victory and resolve equal top metrics as a draw',()=>{
  let s=scenario('relay-race');Object.assign(s.actors[0],{x:5,y:5,score:7});s.cursor=3;
  E.step(s,{type:'wait'});assert.deepEqual(s.result.winners,[0]);assert.equal(s.result.reason,'relay-goal');
  s=scenario('relay-race');s.round=s.mode.rounds;s.cursor=3;
  E.step(s,{type:'wait'});assert.equal(s.result.draw,true);
});
test('last team victory includes all team members, even earlier eliminations',()=>{
  const s=scenario('team-circuit');s.actors[3].charge=0;s.actors[1].charge=10;
  E.step(s,{type:'tag',target:1});assert.equal(s.result.reason,'last-team');assert.deepEqual(s.result.winners,[0,2]);assert.equal(s.result.draw,false);
});
test('human turns stop bot advancement, bounded spectator advances, and finished match rejects further actions',()=>{
  const s=scenario();assert.equal(E.advanceBots(s),0);
  assert.equal(E.actor(s).human,true);E.step(s,{type:'wait'});assert.equal(E.advanceBots(s,1),1);
  s.actors.forEach(a=>a.human=false);E.advanceBots(s);assert.ok(s.result);assert.throws(()=>E.step(s,{type:'wait'}),/finished/);
});
test('seeds are deterministic across full simulation; different seeds vary',()=>{
  const opt={seed:12,count:8,level:'expert'};
  assert.deepEqual(E.simulate(defaults(),opt),E.simulate(defaults(),opt));
  assert.notDeepEqual(E.simulate(defaults(),opt),E.simulate(defaults(),{...opt,seed:13}));
});
test('all modes, maps and AI levels terminate across 72 seeded matches without invalid state',()=>{
  const p=defaults();p.mods[0].enabled=true;
  let finished=0;
  for(const mode of C.compile(p).modes)for(const map of p.maps)for(const level of ['rookie','adaptive','expert'])for(const seed of [1,17,81]){
    const s=E.simulate(p,{mode:mode.id,map:map.id,level,seed,count:8});
    assert.ok(s.result);assert.ok(s.round<=mode.rounds);assert.ok(s.stats.actions<=mode.rounds*8);
    const living=E.active(s);
    assert.equal(new Set(living.map(a=>a.x+','+a.y)).size,living.length);
    assert.ok(s.actors.every(a=>a.charge>=0&&a.charge<=100&&a.shield>=0&&a.shield<=40&&a.inventory.length<=3&&s.map.rows[a.y][a.x]!=='#'));
    assert.equal(s.stats.eliminations,8-living.length);finished++;
  }
  assert.equal(finished,72);
});
test('CLI reports results, validates arguments, and emits a complete example pack',()=>{
  const cli=path.join(__dirname,'cli.cjs');
  let r=spawnSync(process.execPath,[cli,'example'],{encoding:'utf8'});assert.equal(r.status,0);C.parse(r.stdout);
  r=spawnSync(process.execPath,[cli,'benchmark','last-signal','glass-garden','expert','2','2','4'],{encoding:'utf8'});assert.equal(r.status,0);assert.equal(JSON.parse(r.stdout).matches,2);
  r=spawnSync(process.execPath,[cli,'benchmark','last-signal','glass-garden','expert','-1'],{encoding:'utf8'});assert.equal(r.status,1);
});
