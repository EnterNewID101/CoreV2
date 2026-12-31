// DOM-event harness for UI logic; it does not check browser layout or CSS.
'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const {webcrypto}=require('node:crypto');
const M=require('./model.js');

function harness(){
  const elements=new Map(), downloads=[];
  function element(id){
    if(elements.has(id))return elements.get(id);
    const e={id,innerHTML:'',textContent:'',hidden:false,disabled:false,value:'',dataset:{},listeners:{},
      classList:{toggle(){}},setAttribute(){},removeAttribute(){},focus(){},
      addEventListener(k,v){this.listeners[k]=v;},click(){},remove(){}};
    elements.set(id,e);return e;
  }
  const tabs=['overview','loot','mods','ai','assets'].map(t=>{const e=element('nav-'+t);e.dataset.tab=t;return e;});
  const document={
    getElementById:element,querySelectorAll(){return tabs;},querySelector(){return element('nav');},
    body:{append(){}},createElement(){const a=element('download-'+downloads.length);return a;}
  };
  const context=vm.createContext({
    window:{StudioModel:M},document,Blob,URL:{createObjectURL(blob){downloads.push(blob);return 'blob:dummy';},revokeObjectURL(){}},
    confirm:()=>true,setTimeout:()=>0,clearTimeout(){},crypto:webcrypto
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname,'app.js'),'utf8'),context);
  function nav(id){element('nav').listeners.click({target:{closest:()=>element('nav-'+id)}});}
  function click(id,dataset={}){element('main').listeners.click({target:{closest:()=>({id,dataset,hasAttribute(name){return name==='data-remove-entry'?'removeEntry' in dataset:name==='data-remove-asset'?'removeAsset' in dataset:false;}})}});}
  async function change(id,value,extra={}){await element('main').listeners.change({target:{id,value,dataset:{},hasAttribute(){return false;},...extra}});}
  return {element,nav,click,change,downloads,context};
}
test('five pages render and edit/create/export pool',async()=>{
 const ui=harness();assert.match(ui.element('main').innerHTML,/Mod registry/);
 for(const tab of ['loot','mods','ai','assets','overview']){ui.nav(tab);assert.ok(ui.element('main').innerHTML.length>200);}
 ui.nav('loot');ui.click('add-loot');ui.click('add-item');
 await ui.change('loot-id','custom_supplies');
 assert.match(ui.element('main').innerHTML,/custom_supplies/);
 ui.click('export-loot');
 const exported=JSON.parse(await ui.downloads[0].text());assert.equal(exported.id,'custom_supplies');assert.equal(exported.entries.length,2);assert.equal(M.lootErrors(exported).length,0);
});
test('mod dependency edits block export and resolve correctly',async()=>{
 const ui=harness();ui.nav('mods');await ui.change('mod-select','1');
 await ui.change('mod-deps','nonexistent@1.0.0');
 assert.equal(ui.element('export-workspace').disabled,true);assert.match(ui.element('main').innerHTML,/Missing dependency/);
 await ui.change('mod-deps','expedition_content@1.0.0');
 assert.equal(ui.element('export-workspace').disabled,false);
});
test('AI trait edit and asset fingerprint record',async()=>{
 const ui=harness();ui.nav('ai');await ui.change('trait-curiosity','88');
 ui.click('export-ai');const ai=JSON.parse(await ui.downloads[0].text());assert.equal(ai.curiosity,88);
 ui.nav('assets');const data=Buffer.from('original asset descriptor');const file={name:'descriptor.txt',size:data.length,arrayBuffer:async()=>data.buffer.slice(data.byteOffset,data.byteOffset+data.length)};
 await ui.change('asset-files','',{files:[file]});
 assert.match(ui.element('main').innerHTML,/assets\/descriptor.txt/);
 const workspace=vm.runInContext('JSON.stringify(ws)',ui.context);
 const record=JSON.parse(workspace).mods[0].assets[0];assert.equal(record.bytes,data.length);assert.match(record.sha256,/^[a-f0-9]{64}$/);
});
test('import/export workspace roundtrip and invalid import rejected',async()=>{
 const ui=harness();const input=ui.element('workspace-input'), original=M.createSample();original.lootPools[0].id='custom';
 original.mods[0].lootPools=['custom'];const data=JSON.stringify(original);
 await input.listeners.change({target:{files:[{size:data.length,text:async()=>data}],value:''}});
 assert.match(ui.element('main').innerHTML,/Mod registry/);
 ui.element('export-workspace').listeners.click();assert.deepEqual(JSON.parse(await ui.downloads[0].text()),original);
 await input.listeners.change({target:{files:[{size:2,text:async()=>'{}'}],value:''}});
 assert.match(ui.element('toast').textContent,/Import failed/);assert.equal(ui.element('export-workspace').disabled,false);
});
