(function(){
  'use strict';
  const C=globalThis.CircuitContent,E=globalThis.CircuitEngine;
  const $=id=>document.getElementById(id);
  let pack=C.workshopDefaults(),compiled=C.compile(pack),state=null,designer=null;
  const text=(el,value)=>{el.textContent=value;};
  const node=(tag,content,cls)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(content!==undefined)text(el,content);return el;};
  const append=(parent,...els)=>parent.append(...els);
  function status(message,error=false){text($('status'),message);$('status').className=error?'error':'';}
  function run(fn){try{fn();}catch(e){status(e.message,true);}}
  function options(el,values){
    const previous=el.value;el.replaceChildren(...values.map(v=>{const o=node('option',v.name);o.value=v.id;return o;}));
    if(values.some(v=>v.id===previous))el.value=previous;
  }
  function pair(parent,left,right){const line=node('div',undefined,'data-row');append(line,node('span',left),node('span',right,'muted'));append(parent,line);}
  function renderPack(){
    $('pack').value=JSON.stringify(pack,null,2);
    options($('mode'),compiled.modes);options($('map'),compiled.maps);
    $('mods').replaceChildren();
    for(const m of pack.mods){
      const label=node('label'), box=node('input');box.type='checkbox';box.checked=m.enabled;
      box.addEventListener('change',()=>run(()=>{
        // Toggling uses the current validated pack; require applying pending edits first.
        if($('pack').value!==JSON.stringify(pack,null,2)){box.checked=m.enabled;throw new Error('Apply JSON edits before toggling mods.');}
        const candidate=C.copy(pack);candidate.mods.find(x=>x.id===m.id).enabled=box.checked;
        try{apply(candidate);}catch(e){box.checked=m.enabled;throw e;}
      }));
      append(label,box,node('span',m.name));append($('mods'),label);
    }
    renderLoot();
    designer?.reset(pack);
  }
  function renderLoot(){
    const mode=compiled.modes.find(m=>m.id===$('mode').value);if(!mode)return;
    const pool=compiled.pools.find(p=>p.id===mode.pool),total=pool.entries.reduce((n,e)=>n+e.weight,0);
    $('loot').replaceChildren(node('p',pool.name,'muted'));
    for(const e of pool.entries)pair($('loot'),compiled.items.find(i=>i.id===e.item).name,(100*e.weight/total).toFixed(1)+'%');
    $('items').replaceChildren();
    for(const i of compiled.items)pair($('items'),i.name,i.effect+' · '+i.power+(i.range?' · range '+i.range:''));
  }
  function apply(candidate){const next=C.compile(candidate);pack=C.copy(candidate);compiled=next;renderPack();status('Pack validated. '+next.items.length+' items, '+next.modes.length+' modes, '+next.maps.length+' arenas.');}
  function actionLabel(a){
    const names={'1,0':'east','-1,0':'west','0,1':'south','0,-1':'north'};
    if(a.type==='move')return 'Move '+names[[a.dx,a.dy]];
    if(a.type==='tag')return 'Tag '+state.actors[a.target].name;
    if(a.type==='collect')return 'Collect cache';
    if(a.type==='wait')return 'Wait';
    const current=E.actor(state),item=state.items[current.inventory[a.slot]];
    return 'Use '+item.name+(a.target!==undefined?' → '+state.actors[a.target].name:a.steps?' '+names[[a.dx,a.dy]]+' '+a.steps:a.x!==undefined?' → '+(a.x+1)+', '+(a.y+1):'');
  }
  function render(){
    if(!state)return;
    const s=state, current=s.result?null:E.actor(s);
    text($('match-info'),s.result?(s.result.draw?'Draw':s.result.winners.map(i=>s.actors[i].name).join(' & ')+' wins')+' · '+s.result.reason:s.mode.name+' · Round '+s.round+'/'+s.mode.rounds+' · '+E.active(s).length+' active · '+current.name+' to act');
    $('board').replaceChildren();
    for(let y=0;y<s.height;y++){
      const row=node('div',undefined,'board-row');
      for(let x=0;x<s.width;x++){
        const base=s.map.rows[y][x], cache=s.caches[E.index(s,x,y)], a=E.active(s).find(a=>a.x===x&&a.y===y);
        const cls=['cell'];
        if(base==='#')cls.push('wall');if(cache)cls.push('loot');if(base==='B')cls.push('relay');if(!E.safe(s,x,y))cls.push('outside');
        if(a){cls.push('contestant');if(a.human)cls.push('you');if(s.mode.goal==='teams')cls.push('team'+a.team);}
        const el=node('div',a?(a.human?'P':String(a.id+1)):cache?'L':base==='B'?'B':base==='#'?'#':'·',cls.join(' '));
        el.title=(x+1)+', '+(y+1)+(a?' · '+a.name:'')+(cache?' · '+s.items[cache].name:'')+(!E.safe(s,x,y)?' · outside field':'');
        append(row,el);
      }
      append($('board'),row);
    }
    $('roster').replaceChildren();
    for(const a of s.actors){
      const row=node('div',undefined,'roster-row'+(a.charge?'':' out'));
      const left=node('div');append(left,node('strong',a.name+(s.mode.goal==='teams'?' · Team '+(a.team+1):'')),node('div',a.inventory.map(i=>s.items[i].name).join(' / ')||'No gadgets','muted'));
      const right=node('div');append(right,node('span',a.charge?'Charge '+a.charge+' · Shield '+a.shield+((a.anchor??0)>0?' · Anchor '+a.anchor:''):'Out'),node('div',(s.mode.goal==='relay'?'Score '+a.score+' · ':'')+'Tags '+a.tags,'muted'));append(row,left,right);append($('roster'),row);
    }
    $('log').replaceChildren(...s.log.slice(-35).reverse().map(e=>node('div',e)));
    $('actions').replaceChildren();
    if(current?.human)for(const a of E.legal(s)){
      const btn=node('button',actionLabel(a));btn.type='button';
      btn.addEventListener('click',()=>run(()=>{E.step(s,a);E.advanceBots(s);render();}));
      append($('actions'),btn);
    }
    if(!current?.human)append($('actions'),node('span',s.result?'Match finished. Start a new match above.':'Spectating AI contestants.','muted'));
    $('next').disabled=!!s.result||!!current?.human;
    $('finish').disabled=!!s.result;
    renderDiagnostics(s);
  }
  function renderDiagnostics(s){
    const report=E.report(s),preview=E.inspect(s);
    $('download-report').disabled=false;
    const decision=$('decision');decision.replaceChildren();
    if(report.lastDecision){
      const d=report.lastDecision;
      append(decision,node('p','Last bot: '+s.actors[d.actor].name+' · '+d.action.type+' · goal '+(d.goal?.kind??'none')));
    }
    if(preview){
      append(decision,node('strong',(E.actor(s).human?'Suggested player action':'Next bot preview')+': '+actionLabel(preview.action)));
      append(decision,node('div','Target: '+(preview.goal?preview.goal.kind+' at '+(preview.goal.x+1)+', '+(preview.goal.y+1):'none'),'muted'));
      for(const choice of preview.choices)pair(decision,actionLabel(choice.action),String(choice.score));
    }else append(decision,node('p','Match complete. Review or export the report.'));
    $('diagnostics').replaceChildren();
    for(const a of report.actors){
      const card=node('div',undefined,'diagnostic-card');
      append(card,node('strong',a.name),node('div','Turns '+a.turns+' · moves '+a.actions.move+' · tags '+a.actions.tag,'muted'),
        node('div','Pickups '+a.actions.collect+' · gadget uses '+a.actions.use+' · waits '+a.actions.wait,'muted'),
        node('div','Field loss '+a.fieldLoss+' · longest wait streak '+a.maxWaitStreak,'muted'),
        node('div','Charge restored '+a.chargeRestored+' · shield gained '+a.shieldGained,'muted'));
      append($('diagnostics'),card);
    }
    const schedule=$('event-schedule');schedule.replaceChildren();
    for(const e of s.mode.events??[]){
      const fired=report.events.find(x=>x.round===e.round&&x.type===e.type);
      pair(schedule,'Round '+e.round+' · '+e.type+' × '+e.amount,fired?'Fired · '+fired.affected:(s.result?'Not reached':'Scheduled'));
    }
    if(!(s.mode.events??[]).length)append(schedule,node('span','No custom events in this mode.'));
  }
  function download(data,filename){
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    const a=node('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function setup(human){
    if($('pack').value!==JSON.stringify(pack,null,2))throw new Error('Apply pending pack edits first.');
    state=E.create(pack,{mode:$('mode').value,map:$('map').value,level:$('level').value,count:$('count').valueAsNumber,seed:$('seed').valueAsNumber,human,diagnostics:true});
    status(human?'Match started. Choose an action.':'Spectator match started. Advance a bot or finish the match.');
    render();
  }
  $('play').addEventListener('click',()=>run(()=>setup(true)));
  $('spectate').addEventListener('click',()=>run(()=>setup(false)));
  $('next').addEventListener('click',()=>run(()=>{if(!state||state.result||E.actor(state).human)return;E.botStep(state);render();}));
  $('finish').addEventListener('click',()=>run(()=>{if(!state||state.result)return;state.actors.forEach(a=>a.human=false);E.advanceBots(state);render();status('Simulation finished.');}));
  $('mode').addEventListener('change',renderLoot);
  $('apply').addEventListener('click',()=>run(()=>apply(C.parse($('pack').value))));
  $('reset').addEventListener('click',()=>run(()=>apply(C.workshopDefaults())));
  $('file').addEventListener('change',async()=>{
    const file=$('file').files[0];if(!file)return;
    try{if(file.size>128*1024)throw new Error('Pack exceeds 128 KiB.');apply(C.parse(await file.text()));}
    catch(e){status(e.message,true);}finally{$('file').value='';}
  });
  $('export').addEventListener('click',()=>run(()=>{
    const data=C.parse($('pack').value);download(data,'signal-circuit-pack.json');
    status('Validated pack download requested.');
  }));
  $('download-report').addEventListener('click',()=>run(()=>{
    if(!state)return;download(E.report(state),'signal-circuit-match-report.json');status('Match report download requested.');
  }));
  if(globalThis.CircuitDesigner)designer=globalThis.CircuitDesigner.mount($('designer'),{
    read:()=>$('pack').value,write:value=>{$('pack').value=value;},
    apply:()=>apply(C.parse($('pack').value)),discard:()=>renderPack()
  });
  renderPack();status('Ready. Choose a mode and start a match.');
})();
