#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const M=require('./model.js');
const L=require('./lab_engine.js');
function read(file){if(fs.statSync(file).size>2000000)throw Error('JSON exceeds 2 MB');return JSON.parse(fs.readFileSync(file,'utf8'));}
function summarize(s){return {seed:s.settings.seed,status:s.status,turns:s.turn,mission:s.mission,energy:s.player.energy,inventory:s.inventory,packs:s.packs,stats:s.stats,...(s.settings.mode?{mode:s.settings.mode,weather:L.weather(s),agents:s.agents.map(a=>({id:a.id,energy:a.energy,last:a.last}))}:{})};}
function main(args){
 try{
  if(args[0]==='replay'&&args.length===2){console.log(JSON.stringify(summarize(L.replay(read(args[1]))),null,2));return 0;}
  if((args[0]==='benchmark'||args[0]==='compare')&&args.length>=3&&args.length<=(args[0]==='compare'?4:5)){
   const seed=Number(args[1]),trials=Number(args[2]);
   const workspace=args[3]&&args[3]!=='-'?read(args[3]):M.createSample(),check=M.inspect(workspace);
   if(!check.valid||!workspace.lootPools.length)throw Error('Workspace must be valid and contain loot');
   const mode=args[4]||'classic',settings={seed,size:11,turnLimit:80,mode},pool=workspace.lootPools[0],profiles=workspace.aiProfiles.slice(0,3);
   const report=args[0]==='compare'?L.comparePlanners(settings,pool,profiles,trials):{solo:L.benchmark(settings,pool,[],trials),squad:L.benchmark(settings,pool,profiles,trials)};
   console.log(JSON.stringify(report,null,2));return 0;
  }
  console.error('Usage: node lab_cli.cjs benchmark <seed> <trials> [workspace.json|-] [mode]\n       node lab_cli.cjs compare <seed> <trials> [workspace.json]\n       node lab_cli.cjs replay <session.json>');return 1;
 }catch(e){console.error(e.message);return 1;}
}
module.exports={main,summarize};if(require.main===module)process.exitCode=main(process.argv.slice(2));
