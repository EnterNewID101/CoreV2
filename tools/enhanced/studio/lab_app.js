'use strict';
const M=window.StudioModel,L=window.ExpeditionLab;
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let workspace=M.createSample(),seed=12,size=11,limit=80,mode='standard',poolId=workspace.lootPools[0].id,agentIds=workspace.aiProfiles.map(p=>p.id),state=null,toastTimer;
const icons={camp:'⌂',plain:'·',grove:'♣',ridge:'◆',water:'≈',cache:'◇',beacon:'△'};
const colors={camp:'#4a3e67',plain:'#244239',grove:'#264f3a',ridge:'#544837',water:'#163553',cache:'#6a4d24',beacon:'#344c75'};
function notify(text,error=false){const o=$('lab-toast');o.textContent=text;o.hidden=false;o.classList.toggle('error',error);clearTimeout(toastTimer);toastTimer=setTimeout(()=>{o.hidden=true;},4500);}
function settings(){return {seed,size,turnLimit:limit,mode};}
function currentPool(){return workspace.lootPools.find(p=>p.id===poolId);}
function currentProfiles(){return workspace.aiProfiles.filter(p=>agentIds.includes(p.id));}
function field(label,html){return '<label class="field">'+label+html+'</label>';}
function renderSetup(){
 const pools=workspace.lootPools.map(p=>'<option value="'+esc(p.id)+'"'+(p.id===poolId?' selected':'')+'>'+esc(p.id)+'</option>').join('');
 const profiles=workspace.aiProfiles.map(p=>'<label><input type="checkbox" data-profile="'+esc(p.id)+'"'+(agentIds.includes(p.id)?' checked':'')+'> '+esc(p.id)+'</label>').join('');
 $('setup').innerHTML='<section class="card setup-card"><div class="card-title"><h3>Mission configuration</h3><button id="start" class="button primary">New expedition</button></div><div class="setup-grid">'+
 field('Map seed','<input id="seed" type="number" min="0" max="4294967295" value="'+seed+'">')+
 field('Map size','<select id="size">'+L.SIZES.map(n=>'<option value="'+n+'"'+(n===size?' selected':'')+'>'+n+' × '+n+'</option>').join('')+'</select>')+
 field('Turn limit','<input id="turn-limit" type="number" min="20" max="150" value="'+limit+'">')+
 field('Mission mode','<select id="mode">'+Object.entries(L.MODES).map(([id,v])=>'<option value="'+id+'"'+(id===mode?' selected':'')+'>'+esc(v.label)+'</option>').join('')+'</select>')+
 field('Loot profile','<select id="pool">'+pools+'</select>')+'</div><div class="row" style="margin-top:13px"><div><small>AI squad (up to three)</small><div class="check-row">'+(profiles||'<span class="muted">No profiles available</span>')+'</div></div><small>Settings apply to the next expedition or comparison.</small></div></section>';
}
function status(){
 const s=state,m=s.mission,goals=L.goals(s);
 const label=s.status==='success'?'Mission complete':s.status==='timeout'?'Time limit reached':'In progress';
 $('mission-status').innerHTML='<div class="row" style="margin-bottom:10px"><h2>'+esc(goals.label)+'</h2><span class="badge '+(s.status==='timeout'?'bad':'')+'">'+label+'</span></div><div class="stats mission-status">'+
 [['Turn',s.turn+' / '+s.settings.turnLimit],['Survey beacons',m.beacons+' / '+goals.beacons],['Cargo recovered',m.cargo+' / '+m.cargoGoal],...(goals.outposts?[['Outposts',m.outposts+' / '+goals.outposts]]:[]),['Base return',s.player.pos===s.camp?'At camp':'Away']].map(([k,v])=>'<div class="stat"><small>'+k+'</small><strong>'+v+'</strong></div>').join('')+'</div>';
}
function map(){
 const s=state,size=s.settings.size,adj=new Set(L.neighbors(s.player.pos,size));
 const hint=s.status==='active'?L.autoAction(s):null;
 $('map-info').textContent='Seed '+s.settings.seed+' · '+size+' × '+size+' · next '+L.weather({...s,turn:s.turn+1});
 $('map').style.setProperty('--size',size);
 $('map').innerHTML=s.map.map((tile,i)=>{
   const p=L.point(i,size),agents=s.agents.map((a,n)=>({a,n})).filter(x=>x.a.pos===i),player=s.player.pos===i;
   const disabled=s.status!=='active'||!adj.has(i)||!L.walkable(s.map,i);
   const description=(tile.outpost?'recovery outpost':tile.kind)+(tile.used?' (completed)':'')+', column '+(p.x+1)+', row '+(p.y+1)+(player?', you':'')+(agents.length?', agents '+agents.map(x=>x.a.id).join(', '):'');
   return '<button type="button" class="tile '+tile.kind+(tile.used?' used':'')+(player?' player':'')+(tile.outpost?' outpost':'')+(hint?.type==='move'&&hint.target===i?' suggested':'')+'" data-tile="'+i+'" title="'+esc(description)+'" aria-label="'+esc(description)+'"'+(disabled?' disabled':'')+'>'+(tile.outpost?'▣':icons[tile.kind])+(player?'<span class="marker" aria-hidden="true">Y</span>':'')+(agents.length?'<span class="marker agent" aria-hidden="true">'+agents.map(x=>x.n+1).join('')+'</span>':'')+'</button>';
 }).join('');
 $('legend').innerHTML=Object.keys(colors).map(k=>'<span class="legend-item"><span class="legend-square" style="background:'+colors[k]+'"></span>'+k+'</span>').join('')+'<span class="legend-item">Y = you · 1–3 = agents · outlined gold = route hint · ▣ = outpost</span>';
}
function commands(){
 const s=state,t=s.map[s.player.pos],inactive=s.status!=='active',interact=!t.used&&['beacon','cache'].includes(t.kind),goals=L.goals(s),hint=inactive?null:L.autoAction(s);
 const text=t.kind==='cache'?'Gather supplies':t.kind==='beacon'?'Survey beacon':'Interact';
 const actions=[['interact',text,!interact],['rest','Rest',false],['craft','Craft energy pack',L.inventoryUnits(s)<2],['use_pack','Use pack ('+s.packs+')',!s.packs],...(goals.outposts?[['build_outpost','Build outpost (2 units)',!L.outpostSite(s,t,s.player.pos)||L.inventoryUnits(s)<2||s.mission.outposts>=goals.outposts]]:[]),['auto','Auto turn',false]];
 $('commands').innerHTML='<div class="command-row">'+actions.map(([a,name,disabled])=>'<button class="button '+(a==='interact'?'primary':'secondary')+'" data-action="'+a+'"'+(inactive||disabled?' disabled':'')+'>'+name+'</button>').join('')+'<button class="button quiet" data-action="undo"'+(s.history.length?'':' disabled')+'>Undo turn</button></div><p class="command-note">Move with adjacent tiles or W/A/S/D and arrow keys. E: interact · R: rest · C: craft · U: use pack · B: build outpost. Complete the stated objectives and return to camp. '+(hint?'Suggested action: '+(hint.type==='move'?'follow gold-outlined tile':esc(hint.type.replaceAll('_',' ')))+'.':'')+'</p>';
}
function squad(){
 const rows=[{id:'You',energy:state.player.energy,last:'Current tile: '+state.map[state.player.pos].kind},...state.agents.map((a,n)=>({id:(n+1)+' · '+a.id,energy:a.energy,last:a.last}))];
 $('agents').innerHTML=rows.map(r=>'<div class="agent-row"><div class="agent-label"><strong>'+esc(r.id)+'</strong><span>'+r.energy+' / 100</span></div><div class="track"><div class="bar energy-bar" style="width:'+r.energy+'%"></div></div><small>'+esc(r.last)+'</small></div>').join('');
 const items=Object.entries(state.inventory).sort((a,b)=>a[0].localeCompare(b[0]));
 $('inventory').innerHTML=(items.length?items.map(([id,n])=>'<div class="row divider-row"><span class="name">'+esc(id)+'</span><strong>× '+n+'</strong></div>').join(''):'<div class="empty">Recover supplies from caches.</div>')+'<div class="row divider-row"><span>Field energy packs</span><strong>× '+state.packs+'</strong></div><div class="row divider-row"><span>Agent cargo contribution</span><strong>'+state.stats.agentCargo+'</strong></div>';
 $('events').innerHTML=state.events.slice().reverse().map(e=>'<div class="event"><span>Turn '+e.turn+'</span><div>'+esc(e.text)+'</div></div>').join('');
}
function render(){status();map();commands();squad();}
function setState(s){state=s;render();}
function start(){try{setState(L.create(settings(),currentPool(),currentProfiles()));notify('New expedition started.');}catch(e){notify(e.message,true);}}
function act(action){try{setState(L.step(state,action));}catch(e){notify(e.message,true);}}
function download(obj,name){const url=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)+'\n'],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function readFile(file){if(file.size>2000000)throw Error('JSON exceeds 2 MB');return JSON.parse(await file.text());}
$('setup').addEventListener('change',e=>{
 const x=e.target;
 if(x.id==='seed'){const value=Number(x.value);if(x.value===''||!Number.isInteger(value)||value<0||value>4294967295){notify('Invalid seed.',true);renderSetup();return;}seed=value;}
 else if(x.id==='size')size=Number(x.value);
 else if(x.id==='turn-limit'){const value=Number(x.value);if(x.value===''||!Number.isInteger(value)||value<20||value>150){notify('Turn limit must be 20–150.',true);renderSetup();return;}limit=value;}
 else if(x.id==='pool')poolId=x.value;
 else if(x.id==='mode'&&Object.hasOwn(L.MODES,x.value))mode=x.value;
 else if(x.hasAttribute('data-profile')){const id=x.dataset.profile;if(x.checked){if(agentIds.length===3){notify('Maximum three agents.',true);x.checked=false;return;}if(!agentIds.includes(id))agentIds.push(id);}else agentIds=agentIds.filter(p=>p!==id);}
});
$('setup').addEventListener('click',e=>{if(e.target.closest('button')?.id==='start'){if(state.turn>0&&state.status==='active'&&!confirm('Start a new expedition and discard the unsaved session?'))return;start();}});
$('map').addEventListener('click',e=>{const b=e.target.closest('[data-tile]');if(b&&!b.disabled)act({type:'move',target:Number(b.dataset.tile)});});
$('commands').addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(!b||b.disabled)return;try{if(b.dataset.action==='undo'){setState(L.undo(state));notify('Previous turn restored.');return;}act(b.dataset.action==='auto'?L.autoAction(state):{type:b.dataset.action});}catch(err){notify(err.message,true);}});
$('import-workspace').addEventListener('click',()=>$('workspace-file').click());
$('import-session').addEventListener('click',()=>$('session-file').click());
$('export-report').addEventListener('click',()=>{download(L.report(state),'expedition-report-'+state.settings.seed+'.json');notify('Mission report exported.');});
$('export-map').addEventListener('click',()=>{const original=L.generate(state.settings.seed,state.settings.size);download({schema:1,seed:state.settings.seed,size:state.settings.size,camp:original.camp,tiles:original.map.map(t=>t.kind)},'expedition-map-'+state.settings.seed+'.json');notify('Original map exported.');});
$('export-session').addEventListener('click',()=>{download(L.save(state),'expedition-seed-'+state.settings.seed+'.json');notify('Session saved.');});
$('workspace-file').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;try{const candidate=await readFile(f),result=M.inspect(candidate);if(!result.valid)throw Error(result.errors[0].message);if(!candidate.lootPools.length)throw Error('Workspace must contain at least one loot pool');workspace=candidate;poolId=candidate.lootPools[0].id;agentIds=candidate.aiProfiles.slice(0,3).map(p=>p.id);renderSetup();notify('Workspace imported. Start a new expedition to use it.');}catch(err){notify('Import failed: '+err.message,true);}finally{e.target.value='';}});
$('session-file').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;try{const replay=L.replay(await readFile(f));if(state.turn>0&&state.status==='active'&&!confirm('Replace the current expedition with the saved session?'))return;setState(replay);notify('Session reconstructed from seed and action history.');}catch(err){notify('Load failed: '+err.message,true);}finally{e.target.value='';}});
$('benchmark').addEventListener('click',()=>{
 const button=$('benchmark');button.disabled=true;
 try{
   const a=L.benchmark(settings(),currentPool(),[],5),b=L.benchmark(settings(),currentPool(),currentProfiles(),5);
   const rows=[['Successes',a.successes+'/5',b.successes+'/5'],['Mean turns',a.meanTurns.toFixed(1),b.meanTurns.toFixed(1)],['Mean cargo',a.meanCargo.toFixed(1),b.meanCargo.toFixed(1)],['Mean agent cargo',a.meanAgentCargo.toFixed(1),b.meanAgentCargo.toFixed(1)],['Mean beacons',a.meanBeacons.toFixed(1),b.meanBeacons.toFixed(1)]];
   $('bench').innerHTML='<div class="table-wrap"><table class="bench-table"><thead><tr><th>Measure</th><th>Solo</th><th>Squad</th></tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div><p class="muted" style="margin-top:10px">Automated original simulation only. Identical map seeds; agent actions can change the order of loot rolls.</p>';
 }catch(err){notify(err.message,true);}finally{button.disabled=false;}
});
$('benchmark-planners').addEventListener('click',()=>{
 const button=$('benchmark-planners');button.disabled=true;
 try{
   const {classic,operations}=L.comparePlanners(settings(),currentPool(),currentProfiles(),5);
   $('bench').innerHTML='<div class="table-wrap"><table class="bench-table"><thead><tr><th>Same maps/goals</th><th>Classic</th><th>Expedition+</th></tr></thead><tbody>'+
   [['Successes',classic.successes+'/5',operations.successes+'/5'],['Mean turns',classic.meanTurns.toFixed(1),operations.meanTurns.toFixed(1)],['Mean agent cargo',classic.meanAgentCargo.toFixed(1),operations.meanAgentCargo.toFixed(1)]].map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div><p class="muted" style="margin-top:10px">Same seeds, same standard mission and profiles. Both player planner and AI coordination changed; not a live game benchmark.</p>';
 }catch(err){notify(err.message,true);}finally{button.disabled=false;}
});
document.addEventListener?.('keydown',e=>{
 if(e.ctrlKey||e.metaKey||e.altKey||e.repeat||['INPUT','SELECT','TEXTAREA'].includes(e.target?.tagName)||state.status!=='active')return;
 const key=e.key.toLowerCase(),dirs={arrowup:[0,-1],w:[0,-1],arrowright:[1,0],d:[1,0],arrowdown:[0,1],s:[0,1],arrowleft:[-1,0],a:[-1,0]};
 if(Object.hasOwn(dirs,key)){
   e.preventDefault();const [dx,dy]=dirs[key],p=L.point(state.player.pos,state.settings.size),x=p.x+dx,y=p.y+dy;
   if(x>=0&&y>=0&&x<state.settings.size&&y<state.settings.size)act({type:'move',target:y*state.settings.size+x});
 }else{
   const actions={e:'interact',r:'rest',c:'craft',u:'use_pack',b:'build_outpost'};
   if(Object.hasOwn(actions,key)){e.preventDefault();act({type:actions[key]});}
 }
});
renderSetup();setState(L.create(settings(),currentPool(),currentProfiles()));
