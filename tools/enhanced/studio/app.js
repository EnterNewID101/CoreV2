'use strict';
const M=window.StudioModel;
const main=document.getElementById('main');
let ws=M.createSample(), tab='overview', selectedLoot=0, selectedAI=0, selectedMod=0;
let rolls=1000, seed=12, scenario={energy:65,supplies:35,teamNeed:45,objective:70};
let noticeTimer;
const pages={overview:'Workspace',loot:'Loot profiles',mods:'Mod registry',ai:'AI profiles',assets:'Asset inventory'};
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const attr=esc;
const pct=n=>(n*100).toFixed(1)+'%';
function notify(message,error=false){const t=$('toast');t.textContent=message;t.classList.toggle('error',error);t.hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>{t.hidden=true;},4500);}
function nextId(prefix, rows){let n=1;const ids=new Set(rows.map(x=>x.id));while(ids.has(prefix+'_'+n))n++;return prefix+'_'+n;}
function clampSelections(){selectedLoot=Math.max(0,Math.min(selectedLoot,ws.lootPools.length-1));selectedAI=Math.max(0,Math.min(selectedAI,ws.aiProfiles.length-1));selectedMod=Math.max(0,Math.min(selectedMod,ws.mods.length-1));}
function options(rows,selected){return rows.map((r,i)=>'<option value="'+i+'"'+(i===selected?' selected':'')+'>'+esc(r.id||'(unnamed)')+'</option>').join('');}
function field(label,html){return '<div class="field"><label>'+esc(label)+'</label>'+html+'</div>';}
function textInput(id,value,label){return '<input id="'+id+'" aria-label="'+attr(label)+'" value="'+attr(value)+'" spellcheck="false">';}
function selectField(id,rows,selected,label){return field(label,'<select id="'+id+'" aria-label="'+attr(label)+'">'+options(rows,selected)+'</select>');}
function btn(id,label,style='secondary'){return '<button id="'+id+'" class="button '+style+'">'+label+'</button>';}
function intro(title,description,action=''){return '<div class="intro"><div><h2>'+title+'</h2><p>'+description+'</p></div>'+action+'</div>';}
function card(title,html,action=''){return '<section class="card"><div class="card-title"><h3>'+title+'</h3>'+action+'</div>'+html+'</section>';}
function issuesView(result){return result.valid?'<div class="empty">No conflicts or validation errors.</div>':'<div class="list">'+result.errors.map(e=>'<div class="issue"><strong>'+esc(e.area)+'</strong><div>'+esc(e.message)+'</div></div>').join('')+'</div>';}
function orderView(result){return result.valid?(result.order.length?'<div class="order">'+result.order.map((x,i)=>(i?'<span aria-hidden="true">→</span>':'')+'<span class="order-item">'+esc(x)+'</span>').join('')+'</div>':'<div class="empty">Add a mod to see its dependency order.</div>'):'<div class="empty">Resolve validation errors to calculate a load order.</div>';}
function statsView(){const assets=ws.mods.reduce((n,m)=>n+m.assets.length,0);return '<div class="stats">'+[['Loot profiles',ws.lootPools.length],['AI profiles',ws.aiProfiles.length],['Mods',ws.mods.length],['Asset records',assets]].map(([l,v])=>'<div class="stat"><small>'+l+'</small><strong>'+v+'</strong></div>').join('')+'</div>';}
function overview(){
 const result=M.inspect(ws);
 const rows=ws.mods.map(m=>'<div class="row divider-row"><div><div class="name">'+esc(m.id)+'</div><small>'+m.lootPools.length+' loot · '+m.aiProfiles.length+' AI · '+m.assets.length+' files</small></div><span class="badge">v'+esc(m.version)+'</span></div>').join('');
 return intro('Content workspace','Design and balance original gameplay content. Export portable profiles without touching game binaries.')+statsView()+
 '<div class="grid2"><div class="stack">'+card('Mod registry',rows||'<div class="empty">No mods.</div>',btn('go-mods','Manage','small quiet'))+card('Dependency order',orderView(result))+'</div><div class="stack">'+card('Validation',issuesView(result),'<span class="badge '+(result.valid?'':'bad')+'">'+(result.valid?'Valid':result.errors.length+' issue(s)')+'</span>')+card('Workspace files','<p class="muted">Edits stay in this browser tab. Import a previously exported workspace or save your changes as JSON.</p><div class="row" style="margin-top:14px">'+btn('new-workspace','New empty workspace','quiet')+btn('restore-sample','Restore sample','secondary')+'</div>')+'</div></div>';
}
function loot(){
 const pool=ws.lootPools[selectedLoot];
 let editor='<div class="empty">Create a loot profile to get started.</div>';
 let preview='<div class="empty">No profile selected.</div>';
 if(pool){
 const rows=pool.entries.map((e,i)=>'<tr><td><input aria-label="Item '+(i+1)+' ID" data-entry="'+i+'" data-field="id" value="'+attr(e.id)+'"></td>'+['weight','min_quantity','max_quantity'].map((k,j)=>'<td><input type="number" aria-label="Item '+(i+1)+' '+['weight','minimum','maximum'][j]+'" data-entry="'+i+'" data-field="'+k+'" value="'+attr(e[k])+'" min="1" max="'+(j?1000:1000000)+'"></td>').join('')+'<td><button class="button danger small" aria-label="Remove item '+(i+1)+'" data-remove-entry="'+i+'">×</button></td></tr>').join('');
 editor=selectField('loot-select',ws.lootPools,selectedLoot,'Active profile')+field('Profile ID',textInput('loot-id',pool.id,'Profile ID'))+
 '<div class="table-wrap"><table><thead><tr><th>Item ID</th><th>Weight</th><th>Min</th><th>Max</th><th></th></tr></thead><tbody>'+rows+'</tbody></table></div><div class="row" style="margin-top:15px">'+btn('add-item','+ Add item')+btn('remove-loot','Delete profile','danger small')+'</div>';
 try{
 const result=M.previewLoot(pool,rolls,seed);
 preview=result.map(x=>'<div class="prob-row"><div class="prob-label"><strong>'+esc(x.id)+'</strong><span>'+pct(x.probability)+'</span></div><div class="track"><div class="bar" style="width:'+Math.round(100*x.probability)+'%"></div></div><small>'+x.count+' of '+rolls+' rolls · '+x.quantity+' total units</small></div>').join('');
 }catch(e){preview='<div class="issue">'+esc(e.message)+'</div>';}
 }
 return intro('Loot pool editor','Choose free gameplay item weights and quantities. Preview expected and observed drops without running a game.',btn('add-loot','+ New pool','primary'))+
 '<div class="editor-grid">'+card('Profile configuration',editor,pool?btn('export-loot','Export pool','small quiet'):'')+card('Distribution preview','<div class="split">'+field('Rolls','<input type="number" id="rolls" aria-label="Rolls" value="'+rolls+'" min="1" max="100000">')+field('Seed','<input type="number" id="seed" aria-label="Seed" value="'+seed+'" min="0" max="4294967295">')+'</div>'+preview)+'</div>';
}
function mods(){
 const mod=ws.mods[selectedMod];const result=M.inspect(ws);let inputs='<div class="empty">Create a mod manifest to begin.</div>';
 if(mod){inputs=selectField('mod-select',ws.mods,selectedMod,'Active mod')+'<div class="split">'+field('Mod ID',textInput('mod-id',mod.id,'Mod ID'))+field('Version',textInput('mod-version',mod.version,'Version'))+'</div>'+
 field('Required mods (comma-separated ID@version)',textInput('mod-deps',mod.dependencies.map(d=>d.id+'@'+d.version).join(', '),'Required mods'))+
 field('Loot profile IDs (comma-separated)',textInput('mod-loot',mod.lootPools.join(', '),'Loot profile IDs'))+
 field('AI profile IDs (comma-separated)',textInput('mod-ai',mod.aiProfiles.join(', '),'AI profile IDs'))+
 '<div class="row" style="margin-top:15px">'+btn('go-assets','Manage asset records')+btn('remove-mod','Delete mod','danger small')+'</div><p class="muted" style="margin-top:12px">Available loot: '+esc(ws.lootPools.map(x=>x.id).join(', ')||'none')+'<br>Available AI: '+esc(ws.aiProfiles.map(x=>x.id).join(', ')||'none')+'</p>';}
 return intro('Mod registry','Declare exact dependency versions and resource ownership. Conflicting ownership, missing dependencies and cycles are flagged before export.',btn('add-mod','+ New mod','primary'))+
 '<div class="editor-grid">'+card('Manifest editor',inputs)+'<div class="stack">'+card('Dependency order',orderView(result))+card('Workspace validation',issuesView(result))+'</div></div>';
}
function range(id,label,value){return '<div class="field"><label for="'+id+'">'+esc(label)+' <span class="range-value" id="'+id+'-value">'+value+'</span></label><input type="range" id="'+id+'" min="0" max="100" value="'+value+'"></div>';}
function ai(){
 const profile=ws.aiProfiles[selectedAI];let edit='<div class="empty">Create an AI profile to begin.</div>', view='';
 if(profile){edit=selectField('ai-select',ws.aiProfiles,selectedAI,'Active profile')+field('Profile ID',textInput('ai-id',profile.id,'AI profile ID'))+M.TRAITS.map(t=>range('trait-'+t,t[0].toUpperCase()+t.slice(1),profile[t])).join('')+'<div class="row">'+btn('export-ai','Export profile','quiet')+btn('remove-ai','Delete profile','danger small')+'</div>';
 try{const result=M.previewAI(profile,scenario);view='<div class="badge">Preferred action: '+esc(result[0].action)+'</div>'+result.map(x=>'<div class="prob-row"><div class="prob-label"><strong>'+esc(x.action)+'</strong><span>'+x.score.toFixed(1)+'</span></div><div class="track"><div class="bar" style="width:'+x.score+'%"></div></div></div>').join('');}catch(e){view='<div class="issue">'+esc(e.message)+'</div>';}
 }
 return intro('Original AI profiles','Configure generic exploration, resource gathering, teamwork and recovery tendencies. Preview scores for a simulated scenario; these profiles do not modify an existing game’s bots.',btn('add-ai','+ New profile','primary'))+
 '<div class="editor-grid">'+card('Behavior tuning',edit)+card('Scenario preview',range('scenario-energy','Energy',scenario.energy)+range('scenario-supplies','Supplies',scenario.supplies)+range('scenario-teamNeed','Teammate need',scenario.teamNeed)+range('scenario-objective','Objective visibility',scenario.objective)+'<div id="ai-preview">'+view+'</div>')+'</div>';
}
function assets(){
 const mod=ws.mods[selectedMod];
 if(!mod)return intro('Asset inventory','Record checksums for original or authorized files.')+card('No mod selected','<div class="empty">Create a mod first.</div>',btn('go-mods','Go to mods','small quiet'));
 const rows=mod.assets.map((a,i)=>'<div class="divider-row"><div class="row"><div class="name">'+esc(a.path)+'</div><small>'+a.bytes.toLocaleString()+' bytes</small></div><div class="file-hash">'+esc(a.sha256)+'</div>'+field('Logical path', '<input aria-label="Asset '+(i+1)+' path" data-asset-path="'+i+'" value="'+attr(a.path)+'">')+'<div class="row"><label class="button small quiet">Verify file<input type="file" data-verify-asset="'+i+'" hidden></label><button data-remove-asset="'+i+'" class="button danger small">Remove</button></div></div>').join('');
 return intro('Asset inventory','Select original or authorized local files. Only paths, sizes and SHA-256 fingerprints are stored; no files are opened as executable content, uploaded, packaged or mounted.')+
 '<div class="editor-grid">'+card('Add records',selectField('asset-mod-select',ws.mods,selectedMod,'Mod owner')+'<div class="file-drop"><strong>Choose your content files</strong><p class="muted">Images, audio, models, text, JSON or an opaque .pak; maximum 100 MiB per file.</p><input type="file" multiple id="asset-files" aria-label="Choose authorized asset files" accept=".png,.jpg,.jpeg,.webp,.svg,.wav,.ogg,.mp3,.glb,.gltf,.obj,.txt,.json,.pak"></div><p class="muted" style="margin-top:10px">A matching hash establishes byte identity, not ownership, safety, license or game compatibility.</p>')+card('Recorded files',rows||'<div class="empty">No file records.</div>','<span class="badge">'+mod.assets.length+'</span>')+'</div>';
}
function render(){
 clampSelections();$('page-title').textContent=pages[tab];
 document.querySelectorAll('.nav').forEach(b=>{const active=b.dataset.tab===tab;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
 main.innerHTML={overview,loot,mods,ai,assets}[tab]();
 const result=M.inspect(ws);$('validation-state').textContent=result.valid?'✓ Workspace valid':result.errors.length+' issue(s) — export blocked';$('export-workspace').disabled=!result.valid;
}
function go(next){tab=next;render();main.focus();}
function download(value,name){const file=new Blob([JSON.stringify(value,null,2)+'\n'],{type:'application/json'});const url=URL.createObjectURL(file);const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function comma(s){return s.split(',').map(x=>x.trim()).filter(Boolean);}
function renameProfile(list,index,newId,fieldName){const old=list[index].id;const unique=list.filter(p=>p.id===old).length===1;list[index].id=newId;if(unique)for(const m of ws.mods)m[fieldName]=m[fieldName].map(id=>id===old?newId:id);}
function refreshWithFocus(id){render();if(id)$(id)?.focus();}
function removeAt(list,index){list.splice(index,1);render();}
document.querySelector('nav').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b)go(b.dataset.tab);});
$('import-workspace').addEventListener('click',()=>$('workspace-input').click());
$('workspace-input').addEventListener('change',async e=>{
 const file=e.target.files[0];if(!file)return;
 try{if(file.size>2000000)throw Error('Workspace JSON exceeds 2 MB');const data=JSON.parse(await file.text());const result=M.inspect(data);if(!result.valid)throw Error(result.errors[0].message);ws=data;selectedLoot=selectedAI=selectedMod=0;go('overview');notify('Workspace imported.');}catch(err){notify('Import failed: '+err.message,true);}finally{e.target.value='';}
});
$('export-workspace').addEventListener('click',()=>{if(M.inspect(ws).valid){download(ws,'enhanced-workspace.json');notify('Workspace exported.');}});
main.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 const action=b.id;
 if(b.hasAttribute('data-remove-entry')){removeAt(ws.lootPools[selectedLoot].entries,Number(b.dataset.removeEntry));return;}
 if(b.hasAttribute('data-remove-asset')){removeAt(ws.mods[selectedMod].assets,Number(b.dataset.removeAsset));return;}
 if(action==='go-mods')return go('mods');
 if(action==='go-assets')return go('assets');
 if(action==='restore-sample'||action==='new-workspace'){if(!confirm('Replace the current workspace? Export first if you need to keep your edits.'))return;ws=action==='restore-sample'?M.createSample():{schema:1,lootPools:[],aiProfiles:[],mods:[]};selectedLoot=selectedAI=selectedMod=0;render();return;}
 if(action==='add-loot'){if(ws.lootPools.length>=M.MAX_GROUPS)return notify('Profile limit reached.',true);ws.lootPools.push({schema:1,id:nextId('pool',ws.lootPools),entries:[{id:'supply',weight:1,min_quantity:1,max_quantity:1}]});selectedLoot=ws.lootPools.length-1;}
 if(action==='add-item'){const p=ws.lootPools[selectedLoot];if(p.entries.length>=M.MAX_ENTRIES)return notify('Item limit reached.',true);p.entries.push({id:nextId('item',p.entries),weight:1,min_quantity:1,max_quantity:1});}
 if(action==='remove-loot')return removeAt(ws.lootPools,selectedLoot);
 if(action==='export-loot'){const p=ws.lootPools[selectedLoot];const errors=M.lootErrors(p);if(errors.length)return notify(errors[0],true);download(p,p.id+'.json');return;}
 if(action==='add-mod'){if(ws.mods.length>=M.MAX_GROUPS)return notify('Mod limit reached.',true);ws.mods.push({id:nextId('mod',ws.mods),version:'1.0.0',dependencies:[],lootPools:[],aiProfiles:[],assets:[]});selectedMod=ws.mods.length-1;}
 if(action==='remove-mod')return removeAt(ws.mods,selectedMod);
 if(action==='add-ai'){if(ws.aiProfiles.length>=M.MAX_GROUPS)return notify('Profile limit reached.',true);ws.aiProfiles.push({id:nextId('agent',ws.aiProfiles),curiosity:50,resourcefulness:50,teamwork:50,caution:50});selectedAI=ws.aiProfiles.length-1;}
 if(action==='remove-ai')return removeAt(ws.aiProfiles,selectedAI);
 if(action==='export-ai'){const p=ws.aiProfiles[selectedAI];const errs=M.aiErrors(p);if(errs.length)return notify(errs[0],true);download(p,p.id+'.json');return;}
 render();
});
async function fingerprint(file){if(file.size>M.MAX_ASSET_BYTES)throw Error('File is larger than 100 MiB');if(!globalThis.crypto?.subtle)throw Error('Browser SHA-256 unavailable; use a modern browser in a secure local context');const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');}
main.addEventListener('change',async e=>{
 const x=e.target;const id=x.id;let focus=id;
 if(x.hasAttribute('data-entry')){const entry=ws.lootPools[selectedLoot].entries[Number(x.dataset.entry)];entry[x.dataset.field]=x.dataset.field==='id'?x.value.trim():(x.value===''?null:Number(x.value));}
 else if(x.hasAttribute('data-asset-path')){ws.mods[selectedMod].assets[Number(x.dataset.assetPath)].path=x.value.trim();}
 else if(x.hasAttribute('data-verify-asset')){const a=ws.mods[selectedMod].assets[Number(x.dataset.verifyAsset)],f=x.files[0];if(!f)return;try{const hash=await fingerprint(f);notify(hash===a.sha256&&f.size===a.bytes?'File matches recorded checksum.':'File does not match the recorded checksum.',hash!==a.sha256||f.size!==a.bytes);}catch(err){notify(err.message,true);}x.value='';return;}
 else if(id==='loot-select')selectedLoot=Number(x.value);
 else if(id==='ai-select')selectedAI=Number(x.value);
 else if(id==='mod-select'||id==='asset-mod-select')selectedMod=Number(x.value);
 else if(id==='loot-id')renameProfile(ws.lootPools,selectedLoot,x.value.trim(),'lootPools');
 else if(id==='ai-id')renameProfile(ws.aiProfiles,selectedAI,x.value.trim(),'aiProfiles');
 else if(id==='rolls'||id==='seed'){const value=Number(x.value),min=id==='rolls'?1:0,max=id==='rolls'?100000:4294967295;if(x.value===''||!Number.isInteger(value)||value<min||value>max){notify('Invalid '+id,true);render();return;}if(id==='rolls')rolls=value;else seed=value;}
 else if(id==='mod-id'){const mod=ws.mods[selectedMod],old=mod.id,unique=ws.mods.filter(m=>m.id===old).length===1;mod.id=x.value.trim();if(unique)for(const m of ws.mods)for(const d of m.dependencies)if(d.id===old)d.id=mod.id;}
 else if(id==='mod-version')ws.mods[selectedMod].version=x.value.trim();
 else if(id==='mod-deps')ws.mods[selectedMod].dependencies=comma(x.value).map(s=>{const [id,version,...extra]=s.split('@');return {id,version:extra.length?'':version||''};});
 else if(id==='mod-loot')ws.mods[selectedMod].lootPools=comma(x.value);
 else if(id==='mod-ai')ws.mods[selectedMod].aiProfiles=comma(x.value);
 else if(id.startsWith('trait-'))ws.aiProfiles[selectedAI][id.slice(6)]=Number(x.value);
 else if(id.startsWith('scenario-'))scenario[id.slice(9)]=Number(x.value);
 else if(id==='asset-files'){
   const mod=ws.mods[selectedMod];const files=[...x.files];x.disabled=true;
   let added=0;const errors=[];
   for(const file of files){try{if(mod.assets.length>=M.MAX_ENTRIES)throw Error('Asset limit reached');const path='assets/'+file.name;if(!M.portablePath(path)||!M.OWNED_EXT.test(path))throw Error('Unsupported file name or extension');if(mod.assets.some(a=>a.path.toLowerCase()===path.toLowerCase()))throw Error('Duplicate asset path');const sha256=await fingerprint(file);if(!ws.mods.includes(mod))throw Error('Mod removed during verification');mod.assets.push({path,sha256,bytes:file.size});added++;}catch(err){errors.push(file.name+': '+err.message);}}
   notify(added+' record(s) added.'+(errors.length?' '+errors.join('; '):''),errors.length>0);focus='asset-files';
 }else return;
 refreshWithFocus(focus);
});
main.addEventListener('input',e=>{const x=e.target;if(x.type==='range'){const label=$(x.id+'-value');if(label)label.textContent=x.value;}});
render();
