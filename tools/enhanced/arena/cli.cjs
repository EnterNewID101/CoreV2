'use strict';
const fs=require('node:fs');
const C=require('./content.js'), E=require('./engine.js');
const [command, ...args]=process.argv.slice(2);
const load=file=>file?C.parse(fs.readFileSync(file,'utf8')):C.defaults();
function number(raw, fallback, min, max, label){
  if(raw===undefined)return fallback;
  if(!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)<min||Number(raw)>max)throw new Error('invalid '+label);
  return Number(raw);
}
function benchmark(pack,mode,map,level,seed,count,n){
  const summary={mode,map,level,seed,matches:n,contestants:count,averageRounds:0,actions:0,tags:0,pickups:0,items:0,fieldOut:0,draws:0,reasons:{}};
  if(seed+n-1>0xffffffff)throw new Error('seed range exceeds uint32');
  for(let i=0;i<n;i++){
    const s=E.simulate(pack,{mode,map,level,seed:seed+i,count});
    summary.averageRounds+=s.result.round;
    for(const k of ['actions','tags','pickups','items','fieldOut'])summary[k]+=s.stats[k];
    summary.draws+=Number(s.result.draw);
    summary.reasons[s.result.reason]=(summary.reasons[s.result.reason]||0)+1;
  }
  summary.averageRounds=Number((summary.averageRounds/n).toFixed(2));return summary;
}
try{
  if(command==='example'||command==='example-v2'||command==='example-v3'){
    if(args.length)throw new Error('example takes no arguments');
    console.log(JSON.stringify(command==='example-v3'?C.creativeDefaults():command==='example-v2'?C.workshopDefaults():C.defaults(),null,2));
  }else if(command==='validate'){
    if(args.length!==1)throw new Error('validate requires pack.json');
    const p=C.compile(load(args[0]));console.log(JSON.stringify({name:p.name,items:p.items.length,pools:p.pools.length,modes:p.modes.length,maps:p.maps.length,modOrder:p.modOrder},null,2));
  }else if(command==='benchmark'){
    if(args.length>7)throw new Error('too many arguments');
    const [mode='last-signal',map='glass-garden',level='adaptive',seed,n,count,file]=args;
    console.log(JSON.stringify(benchmark(load(file),mode,map,level,number(seed,1,0,0xffffffff,'seed'),number(count,8,2,16,'count'),number(n,10,1,100,'matches')),null,2));
  }else if(command==='diagnose'){
    if(args.length>6)throw new Error('too many arguments');
    const [mode='last-signal',map='glass-garden',level='adaptive',seed,count,file]=args;
    const s=E.simulate(load(file),{mode,map,level,seed:number(seed,1,0,0xffffffff,'seed'),count:number(count,8,2,16,'count'),diagnostics:true});
    console.log(JSON.stringify(E.report(s),null,2));
  }else throw new Error('Usage: node cli.cjs example | example-v2 | example-v3 | validate pack.json | benchmark [mode] [map] [level] [seed] [matches] [contestants] [pack.json] | diagnose [mode] [map] [level] [seed] [contestants] [pack.json]');
}catch(e){console.error(e.message);process.exitCode=1;}
