'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const C=require('./content.js'),E=require('./engine.js'),D=require('./designer.js');
class Element{
  constructor(tag='div'){this.tagName=tag;this.children=[];this.listeners={};this.value='';this.textContent='';this.disabled=false;this.checked=false;this.attributes={};}
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=items;if(this.tagName==='select')this.value=items[0]?.value??'';}
  setAttribute(key,value){this.attributes[key]=value;}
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
  const document={createElement:tag=>{const el=new Element(tag);el.ownerDocument=document;if(tag==='a')el.click=()=>downloads.push(el.download);return el;},getElementById:id=>elements[id]};
  elements.designer.ownerDocument=document;
  const ctx=vm.createContext({CircuitContent:C,CircuitEngine:E,CircuitDesigner:D,document,URL:{createObjectURL:()=> 'blob:test',revokeObjectURL:()=>{}},Blob,setTimeout:fn=>fn()});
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

function all(el,match){return [...(match(el)?[el]:[]),...el.children.flatMap(c=>all(c,match))];}
function find(el,tag,text){const result=all(el,e=>e.tagName===tag&&e.textContent===text)[0];assert.ok(result,'Missing '+tag+' '+text);return result;}
function field(el,label,value){
  const wrapper=find(el,'label',label),control=wrapper.children[0];control.value=String(value);control.listeners.change();
}
test('visual pool editor modifies probability and applies the actual pack',()=>{
  const {elements:e}=open(),host=e.designer;
  const row=all(host,x=>x.className==='editor-row')[0];
  field(row,'Weight',90);
  assert.equal(JSON.parse(e.pack.value).pools[0].entries[0].weight,90);
  assert.ok(all(host,x=>x.tagName==='progress').some(x=>x.value>50));
  find(host,'button','Validate & apply design').click();
  assert.match(e.status.textContent,/Pack validated/);assert.ok(e.loot.children.some(x=>x.children.some(y=>y.textContent==='54.5%')));
});
test('visual map painter makes a new arena, flags invalid center, and then repairs it',()=>{
  const {elements:e}=open(),host=e.designer;
  find(host,'button','Map painter').click();
  find(host,'button','New blank arena').click();
  const center=()=>all(host,x=>x.tagName==='button'&&x.attributes['aria-label']?.endsWith('at 5, 5'))[0];
  find(host,'button','Barrier').click();center().click();
  assert.match(all(host,x=>x.tagName==='output')[0].textContent,/center|relay/);
  find(host,'button','Relay').click();center().click();
  assert.match(all(host,x=>x.tagName==='output')[0].textContent,/Design valid/);
  find(host,'button','Validate & apply design').click();assert.equal(e.map.children.length,3);
});
test('visual gadget and event editors create actual migrated schema-3 definitions',()=>{
  const {elements:e}=open(),host=e.designer;
  find(host,'button','Gadgets').click();find(host,'button','Duplicate').click();
  field(host,'Effect','battery');field(host,'Power',24);field(host,'Display name','My Battery');
  assert.equal(JSON.parse(e.pack.value).items.at(-1).effect,'battery');
  find(host,'button','Modes & events').click();find(host,'button','Duplicate').click();
  find(host,'button','Add event').click();
  const row=all(host,x=>x.className==='editor-row')[0];field(row,'Event','charge-wave');
  field(all(host,x=>x.className==='editor-row')[0],'Amount',20);
  find(host,'button','Validate & apply design').click();
  const pack=JSON.parse(e.pack.value);assert.equal(pack.modes.at(-1).events[0].amount,20);
  assert.equal(e.mode.children.length,4);assert.equal(C.compile(pack).items.at(-1).name,'My Battery');
});
test('raw edits are not overwritten by graphical editor; discard is explicit',()=>{
  const {elements:e}=open(),host=e.designer;
  e.pack.value='pending manual text';find(host,'button','Duplicate').click();
  assert.equal(e.pack.value,'pending manual text');assert.match(all(host,x=>x.tagName==='output')[0].textContent,/raw JSON/);
  find(host,'button','Discard draft').click();assert.equal(JSON.parse(e.pack.value).schema,3);
});
test('festival event schedule and AI report download use the actual match',()=>{
  const {elements:e,downloads}=open();const checkbox=e.mods.children[1].children[0];checkbox.checked=true;checkbox.listeners.change();
  e.mode.value='signal-festival';e.spectate.click();assert.equal(e['download-report'].disabled,false);
  e.finish.click();assert.equal(e['event-schedule'].children.length,4);
  e['download-report'].click();assert.deepEqual(downloads,['signal-circuit-match-report.json']);
});
test('Foundry mod exposes compatible arenas, controls, and the actual packet objective',()=>{
  const {elements:e,downloads}=open();const box=e.mods.children[2].children[0];box.checked=true;box.listeners.change();
  assert.equal(e.mode.children.length,6);assert.equal(e.map.children.length,5);
  e.mode.value='packet-pursuit';e.mode.listeners.change();assert.equal(e.map.children.length,3);
  e.map.value='prism-works';e.spectate.click();assert.match(e['objective-info'].textContent,/Deliver 3 packets/);
  assert.ok(all(e.board,x=>x.className?.includes('portal-tile')).length===2);
  e.finish.click();assert.match(e['match-info'].textContent,/wins|Draw/);
  e['download-report'].click();assert.deepEqual(downloads,['signal-circuit-match-report.json']);
});
test('creative painter mirrors devices and supports undo/redo without overwriting pending raw edits',()=>{
  const {elements:e}=open(),host=e.designer;
  find(host,'button','Map painter').click();find(host,'button','New blank arena').click();
  field(host,'Brush symmetry','rotational');find(host,'button','Portal').click();
  all(host,x=>x.tagName==='button'&&x.attributes['aria-label']==='Open at 2, 3')[0].click();
  let map=JSON.parse(e.pack.value).maps.at(-1);assert.equal(map.rows[2][1],'P');assert.equal(map.rows[6][7],'P');
  find(host,'button','Undo').click();map=JSON.parse(e.pack.value).maps.at(-1);assert.equal(map.rows[2][1],'.');
  find(host,'button','Redo').click();map=JSON.parse(e.pack.value).maps.at(-1);assert.equal(map.rows[2][1],'P');
  find(host,'button','Validate & apply design').click();assert.match(e.status.textContent,/Pack validated/);
});
test('copy mod arena to base and configure a reusable custom gadget',()=>{
  const {elements:e}=open(),host=e.designer;const box=e.mods.children[2].children[0];box.checked=true;box.listeners.change();
  find(host,'button','Map painter').click();field(host,'Copy enabled mod content','prism-works');
  assert.equal(JSON.parse(e.pack.value).maps.at(-1).id,'prism-works-1');
  find(host,'button','Gadgets').click();find(host,'button','New gadget').click();
  field(host,'Effect','link');field(host,'Power',3);field(host,'Uses per gadget',3);
  find(host,'button','Validate & apply design').click();
  const p=JSON.parse(e.pack.value);assert.equal(p.items.at(-1).uses,3);assert.equal(p.items.at(-1).effect,'link');
});
test('team control scoreboard is visible in spectator matches',()=>{
  const {elements:e}=open(),box=e.mods.children[2].children[0];box.checked=true;box.listeners.change();
  e.mode.value='relay-dominion';e.mode.listeners.change();e.spectate.click();
  assert.match(e['objective-info'].textContent,/Team 1: 0/);e.finish.click();assert.match(e['objective-info'].textContent,/Team 2:/);
});
