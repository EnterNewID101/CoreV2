'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const C=require('./content.js'),E=require('./engine.js');
class Element{
  constructor(tag='div'){this.tagName=tag;this.children=[];this.listeners={};this.value='';this.textContent='';this.disabled=false;this.checked=false;}
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=items;if(this.tagName==='select')this.value=items[0]?.value??'';}
  addEventListener(name,fn){this.listeners[name]=fn;}
  click(){if(!this.disabled)this.listeners.click?.();}
  get valueAsNumber(){return this.value===''?NaN:Number(this.value);}
}
function open(){
  const html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
  const elements={};
  for(const [,tag,id] of html.matchAll(/<(\w+)\b[^>]*\bid="([^"]+)"/g))elements[id]=new Element(tag);
  elements.count.value='8';elements.seed.value='12';elements.level.value='adaptive';
  const downloads=[];
  const ctx=vm.createContext({CircuitContent:C,CircuitEngine:E,document:{
    createElement:tag=>{const el=new Element(tag);if(tag==='a')el.click=()=>downloads.push(el.download);return el;},
    getElementById:id=>elements[id]
  },URL:{createObjectURL:()=> 'blob:test',revokeObjectURL:()=>{}},Blob,setTimeout:fn=>fn()});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'app.js'),'utf8'),ctx);
  return {elements,downloads};
}
test('browser wiring initializes controls and toggles the functional example mod',()=>{
  const {elements:e}=open();
  assert.equal(e.mode.children.length,3);assert.equal(e.map.children.length,2);assert.ok(e.loot.children.length>1);
  const box=e.mods.children[0].children[0];box.checked=true;box.listeners.change();
  assert.equal(e.mode.children.length,4);assert.ok(e.mode.children.some(o=>o.value==='overclock-rush'));
});
test('invalid pack edits do not replace last valid choices and pending edits block playing',()=>{
  const {elements:e}=open();e.pack.value='bad JSON';e.apply.click();
  assert.equal(e.status.className,'error');assert.equal(e.mode.children.length,3);e.play.click();
  assert.match(e.status.textContent,/pending/);e.reset.click();assert.equal(e.status.className,'');
});
test('human controls render a map, take a legal turn, and finish via spectator mode',()=>{
  const {elements:e}=open();e.play.click();
  assert.equal(e.board.children.length,11);assert.ok(e.actions.children.some(b=>b.textContent==='Wait'));
  e.actions.children.find(b=>b.textContent==='Wait').click();
  assert.ok(e.roster.children.length===8);e.finish.click();assert.match(e['match-info'].textContent,/wins|Draw/);
  assert.equal(e.next.disabled,true);assert.equal(e.finish.disabled,true);
});
test('spectator controls step one AI and validated pack requests a JSON download',()=>{
  const {elements:e,downloads}=open();e.spectate.click();
  assert.equal(e.next.disabled,false);e.next.click();assert.match(e['match-info'].textContent,/to act/);
  e.export.click();assert.deepEqual(downloads,['signal-circuit-pack.json']);
});
