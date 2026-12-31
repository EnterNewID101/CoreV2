// Lightweight event harness; does not verify actual browser rendering.
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const M=require('./model.js');
const L=require('./lab_engine.js');
function harness(){
 const elements=new Map(),downloads=[];
 function el(id){
  if(elements.has(id))return elements.get(id);
  const v={id,innerHTML:'',textContent:'',hidden:false,disabled:false,value:'',listeners:{},style:{setProperty(){}},classList:{toggle(){}},addEventListener(k,fn){this.listeners[k]=fn;},click(){},remove(){}};
  elements.set(id,v);return v;
 }
 const document={getElementById:el,body:{append(){}},createElement(){return el('download-'+downloads.length);},listeners:{},addEventListener(k,fn){this.listeners[k]=fn;}};
 const ctx=vm.createContext({window:{StudioModel:M,ExpeditionLab:L},document,Blob,URL:{createObjectURL(b){downloads.push(b);return 'blob:test';},revokeObjectURL(){}},setTimeout:()=>0,clearTimeout(){},confirm:()=>true});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'lab_app.js'),'utf8'),ctx);
 const snapshot=()=>JSON.parse(vm.runInContext('JSON.stringify(state)',ctx));
 const click=id=>el(id).listeners.click();
 const action=type=>el('commands').listeners.click({target:{closest:()=>({dataset:{action:type},disabled:false})}});
 const tile=target=>el('map').listeners.click({target:{closest:()=>({dataset:{tile:target},disabled:false})}});
 const change=async(id,data)=>el(id).listeners.change({target:{files:[{size:JSON.stringify(data).length,text:async()=>JSON.stringify(data)}],value:''}});
 const key=(key,tagName='DIV')=>document.listeners.keydown({key,target:{tagName},preventDefault(){}});
 const select=(id,value)=>el('setup').listeners.change({target:{id,value,hasAttribute(){return false;}}});
 return {el,downloads,ctx,snapshot,click,action,tile,change,key,select};
}
test('initial map renders, valid adjacent movement and auto turn update mission',()=>{
 const ui=harness(),s=ui.snapshot();assert.match(ui.el('mission-status').innerHTML,/Survey/);
 assert.equal((ui.el('map').innerHTML.match(/data-tile=/g)||[]).length,121);
 const target=L.neighbors(s.player.pos,s.settings.size).find(i=>L.walkable(s.map,i));
 ui.tile(target);assert.equal(ui.snapshot().player.pos,target);assert.equal(ui.snapshot().turn,1);
 ui.action('auto');assert.equal(ui.snapshot().turn,2);
});
test('export original map and saved session, import reconstructs exactly',async()=>{
 const ui=harness();ui.action('auto');ui.click('export-map');
 const map=JSON.parse(await ui.downloads[0].text());assert.equal(map.tiles.length,121);assert.equal(map.tiles.filter(t=>t==='cache').length,8);
 ui.click('export-session');const save=JSON.parse(await ui.downloads[1].text()),prior=ui.snapshot();
 ui.action('auto');await ui.change('session-file',save);assert.deepEqual(ui.snapshot(),prior);
});
test('workspace import and new expedition consume a custom loot profile',async()=>{
 const ui=harness(),w=M.createSample();w.lootPools[0].id='my_supply';w.mods[0].lootPools=['my_supply'];
 await ui.change('workspace-file',w);assert.match(ui.el('setup').innerHTML,/my_supply/);
 ui.el('setup').listeners.click({target:{closest:()=>({id:'start'})}});
 assert.equal(ui.snapshot().pool.id,'my_supply');
 await ui.change('workspace-file',{});assert.match(ui.el('lab-toast').textContent,/Import failed/);
});
test('benchmark renders solo versus squad and does not modify session',()=>{
 const ui=harness(),before=ui.snapshot();ui.click('benchmark');assert.match(ui.el('bench').innerHTML,/Mean turns/);assert.match(ui.el('bench').innerHTML,/Squad/);assert.deepEqual(ui.snapshot(),before);
});

test('frontier mode, keyboard movement, undo and report export work through UI events',async()=>{
 const ui=harness();ui.select('mode','frontier');
 ui.el('setup').listeners.click({target:{closest:()=>({id:'start'})}});
 const before=ui.snapshot();assert.equal(before.settings.mode,'frontier');assert.match(ui.el('commands').innerHTML,/Build outpost/);
 ui.key('r','INPUT');assert.equal(ui.snapshot().turn,0);
 ui.key('r');assert.equal(ui.snapshot().turn,1);ui.action('undo');assert.deepEqual(ui.snapshot(),before);
 ui.key('w');assert.equal(ui.snapshot().turn,1);
 ui.click('export-report');const report=JSON.parse(await ui.downloads[0].text());assert.equal(report.settings.mode,'frontier');assert.equal(report.turn,1);
});
test('matched planner comparison renders and preserves session',()=>{
 const ui=harness(),before=ui.snapshot();ui.click('benchmark-planners');
 assert.match(ui.el('bench').innerHTML,/Expedition\+/);assert.match(ui.el('bench').innerHTML,/Classic/);assert.deepEqual(ui.snapshot(),before);
});
