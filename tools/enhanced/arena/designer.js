(function(root,factory){
  const api=factory(typeof module==='object'&&module.exports?require('./content.js'):root.CircuitContent);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.CircuitDesigner=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(C){
  'use strict';
  const effects={pulse:[6,45],recharge:[8,50],shield:[8,40],dash:[2,4],battery:[8,30],shift:[2,4],anchor:[1,3],link:[2,4]};
  const eventLimits={resupply:[1,12],'charge-wave':[1,30],'shield-wave':[1,25],'relay-bonus':[1,5]};
  const tileNames={'.':'Open','#':'Barrier',L:'Cache',B:'Relay',C:'Charge station',S:'Shield station',P:'Portal',T:'Packet source'};
  const available=(p,kind)=>[...p[kind],...p.mods.filter(m=>m.enabled).flatMap(m=>m[kind])];
  function probabilities(pool){
    const sum=pool.entries.reduce((total,e)=>total+e.weight,0);
    return pool.entries.map(e=>({item:e.item,weight:e.weight,percent:sum>0?100*e.weight/sum:0}));
  }
  function freshId(pack,kind,id){
    const ids=new Set([pack,...pack.mods].flatMap(p=>p[kind].map(v=>v.id)));
    for(let i=1;i<=1000;i++){
      const suffix='-'+i, candidate=id.slice(0,32-suffix.length)+suffix;
      if(!ids.has(candidate))return candidate;
    }
    throw new Error('No free identifier');
  }
  function duplicate(pack,kind,id){
    if(!['items','pools','maps','modes'].includes(kind))throw new Error('Unknown collection');
    const source=available(pack,kind).find(x=>x.id===id);
    if(!source)throw new Error('Unknown enabled definition');
    if(pack[kind].length>=64)throw new Error('Definition limit reached');
    const cloned=C.copy(source);cloned.id=freshId(pack,kind,id);cloned.name=source.name.slice(0,43)+' copy';
    pack[kind].push(cloned);return cloned.id;
  }
  function blankMap(pack,size=9){
    if(!Number.isInteger(size)||size<7||size>19||size%2===0)throw new Error('Use an odd size from 7 to 19');
    if(pack.maps.length>=64)throw new Error('Map limit reached');
    const rows=Array.from({length:size},()=>Array(size).fill('.')),mid=(size-1)/2;
    for(const [x,y] of [[1,1],[size-2,1],[1,size-2],[size-2,size-2]])rows[y][x]='L';
    rows[mid][mid]='B';
    const id=freshId(pack,'maps','custom-arena');
    pack.maps.push({id,name:'Custom Arena '+id.split('-').at(-1),rows:rows.map(r=>r.join(''))});return id;
  }
  function newDefinition(pack,kind){
    if(!['items','pools','modes'].includes(kind))throw new Error('Unknown collection');
    if(pack[kind].length>=64)throw new Error('Definition limit reached');
    const prefix={items:'custom-gadget',pools:'custom-pool',modes:'custom-mode'}[kind];
    const id=freshId(pack,kind,prefix),number=id.split('-').at(-1);
    let v;
    if(kind==='items')v={id,name:'Custom Gadget '+number,effect:'recharge',power:20,range:0,...(pack.schema===3?{uses:1}:{})};
    if(kind==='pools'){
      const item=available(pack,'items')[0];if(!item)throw new Error('Create a gadget first');
      v={id,name:'Custom Pool '+number,entries:[{item:item.id,weight:10}]};
    }
    if(kind==='modes'){
      const pool=available(pack,'pools')[0];if(!pool)throw new Error('Create a loot pool first');
      v={id,name:'Custom Mode '+number,goal:'survivor',pool:pool.id,rounds:40,zoneEvery:5,zoneLoss:14,respawn:0,points:10,events:[]};
    }
    pack[kind].push(v);return id;
  }
  function paint(map,x,y,tile){
    if(!Object.hasOwn(tileNames,tile)||!Number.isInteger(x)||!Number.isInteger(y)||!map.rows[y]||x<0||x>=map.rows[y].length)throw new Error('Invalid map tile');
    map.rows[y]=map.rows[y].slice(0,x)+tile+map.rows[y].slice(x+1);
  }
  function paintSymmetry(map,x,y,tile,symmetry='none'){
    const w=map.rows[0].length,h=map.rows.length;
    if(!['none','horizontal','vertical','rotational'].includes(symmetry))throw new Error('Invalid symmetry');
    paint(map,x,y,tile);
    if(symmetry==='horizontal')paint(map,w-1-x,y,tile);
    if(symmetry==='vertical')paint(map,x,h-1-y,tile);
    if(symmetry==='rotational')paint(map,w-1-x,h-1-y,tile);
  }
  function mount(host,api){
    const doc=host.ownerDocument??document;
    const node=(tag,text,cls)=>{const e=doc.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
    let draft,expected,tab='pools',selected={},brush='.',size=9,symmetry='none',history=[],future=[];
    const nav=node('div',undefined,'buttons'), panel=node('div'), notice=node('output',undefined,'designer-notice'), footer=node('div',undefined,'buttons');
    notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');
    function button(label,onClick,secondary=true){const b=node('button',label,secondary?'secondary':'');b.type='button';b.addEventListener('click',()=>guard(onClick));return b;}
    function guard(fn){try{fn();}catch(e){if(draft)render();notice.textContent=e.message;notice.className='designer-notice error';}}
    function check(){
      try{C.compile(draft);notice.textContent='Design valid. Apply to use it in matches.';notice.className='designer-notice';}
      catch(e){notice.textContent='Draft: '+e.message;notice.className='designer-notice error';}
    }
    function edit(fn,rerender=true){
      if(api.read()!==expected)throw new Error('Apply or reset raw JSON changes before using the visual editor.');
      const candidate=C.copy(draft);fn(candidate);
      const encoded=JSON.stringify(candidate,null,2);
      if(encoded.length>128*1024)throw new Error('Pack exceeds 128 KiB');
      history.push(draft);if(history.length>30)history.shift();future=[];
      api.write(encoded);expected=encoded;draft=candidate;
      if(rerender)render();else check();
    }
    function travel(from,to){
      if(api.read()!==expected)throw new Error('Apply or reset raw JSON changes before using undo or redo.');
      if(!from.length)return;
      to.push(draft);draft=from.pop();expected=JSON.stringify(draft,null,2);api.write(expected);render();
    }
    function get(p=draft){return p[tab].find(x=>x.id===selected[tab]);}
    function choose(label,value,choices,onChange){
      const wrap=node('label',label),sel=node('select');
      for(const [id,name] of choices){const o=node('option',name);o.value=String(id);sel.append(o);}
      sel.value=String(value);
      sel.addEventListener('change',()=>guard(()=>onChange(sel.value)));wrap.append(sel);return wrap;
    }
    function field(label,value,onChange,bounds){
      const wrap=node('label',label),input=node('input');
      if(bounds){input.type='number';input.min=String(bounds[0]);input.max=String(bounds[1]);input.step='1';}
      else {input.type='text';input.maxLength=48;}
      input.value=String(value);
      input.addEventListener('change',()=>guard(()=>{
        const v=bounds?input.valueAsNumber:input.value;
        if(bounds&&(!Number.isInteger(v)||v<bounds[0]||v>bounds[1]))throw new Error(label+' must be '+bounds.join('–'));
        onChange(v);
      }));
      wrap.append(input);return wrap;
    }
    function property(key,value){edit(p=>{get(p)[key]=value;});}
    function render(){
      nav.replaceChildren(...[['pools','Loot pools'],['items','Gadgets'],['maps','Map painter'],['modes','Modes & events']].map(([id,label])=>{
        const b=button(label,()=>{tab=id;render();},tab!==id);b.setAttribute('aria-pressed',String(tab===id));return b;
      }));
      undo.disabled=!history.length;redo.disabled=!future.length;
      const defs=draft[tab];
      if(!defs.some(v=>v.id===selected[tab]))selected[tab]=defs[0]?.id;
      panel.replaceChildren();
      const top=node('div',undefined,'designer-top');
      top.append(choose('Base definition',selected[tab],defs.map(v=>[v.id,v.name+' · '+v.id]),id=>{selected[tab]=id;render();}));
      const clone=button('Duplicate',()=>{let next;edit(p=>{next=duplicate(p,tab,selected[tab]);},false);selected[tab]=next;render();});
      clone.disabled=!defs.length;top.append(clone);
      const modDefs=draft.mods.filter(m=>m.enabled).flatMap(m=>m[tab]);
      if(modDefs.length)top.append(choose('Copy enabled mod content','',[['','Choose definition…'],...modDefs.map(v=>[v.id,v.name])],id=>{
        if(!id)return;let next;edit(p=>{next=duplicate(p,tab,id);},false);selected[tab]=next;render();
      }));
      if(tab!=='maps')top.append(button({items:'New gadget',pools:'New pool',modes:'New mode'}[tab],()=>{
        let next;edit(p=>{next=newDefinition(p,tab);},false);selected[tab]=next;render();
      }));
      if(tab==='maps'){
        top.append(choose('New arena size',size,[7,9,11,13,15,17,19].map(n=>[n,n+' × '+n]),v=>{size=Number(v);}));
        top.append(button('New blank arena',()=>{let next;edit(p=>{next=blankMap(p,size);},false);selected.maps=next;render();}));
      }
      panel.append(top);
      const v=get();if(!v){check();return;}
      panel.append(field('Display name',v.name,value=>property('name',value)));
      if(tab==='pools')renderPool(v);
      if(tab==='items')renderItem(v);
      if(tab==='maps')renderMap(v);
      if(tab==='modes')renderMode(v);
      check();
    }
    function renderPool(v){
      const entries=node('div',undefined,'editor-list');
      for(const e of probabilities(v)){
        const row=node('div',undefined,'editor-row'),item=available(draft,'items').find(i=>i.id===e.item);
        row.append(node('strong',item?.name??e.item),field('Weight',e.weight,weight=>edit(p=>{get(p).entries.find(x=>x.item===e.item).weight=weight;}),[1,10000]));
        const pct=node('div',e.percent.toFixed(1)+'%','probability'),meter=node('progress');meter.max=100;meter.value=e.percent;meter.setAttribute('aria-label',e.item+' probability');pct.append(meter);
        const remove=button('Remove',()=>edit(p=>{get(p).entries=get(p).entries.filter(x=>x.item!==e.item);}));
        remove.disabled=v.entries.length===1;row.append(pct,remove);entries.append(row);
      }
      panel.append(entries);
      const candidates=available(draft,'items').filter(i=>!v.entries.some(e=>e.item===i.id));
      if(candidates.length&&v.entries.length<64)panel.append(choose('Add gadget to pool','',[['','Choose gadget…'],...candidates.map(i=>[i.id,i.name])],id=>{if(id)edit(p=>get(p).entries.push({item:id,weight:10}));}));
    }
    function renderItem(v){
      const fields=node('div',undefined,'fields');
      fields.append(choose('Effect',v.effect,Object.keys(effects).map(k=>[k,k]),effect=>edit(p=>{
        const i=get(p);i.effect=effect;i.power=effects[effect][0];i.range=effect==='pulse'?2:0;
      })),field('Power',v.power,value=>property('power',value),effects[v.effect]));
      if(v.effect==='pulse')fields.append(field('Range',v.range,value=>property('range',value),[1,4]));
      fields.append(field('Uses per gadget',v.uses,value=>property('uses',value),[1,3]));
      panel.append(fields);
    }
    function renderMap(v){
      const palette=node('div',undefined,'buttons');
      for(const [tile,label] of Object.entries(tileNames)){
        const b=button(label,()=>{brush=tile;render();},brush!==tile);b.setAttribute('aria-pressed',String(brush===tile));palette.append(b);
      }
      panel.append(palette,choose('Brush symmetry',symmetry,[['none','None'],['horizontal','Mirror left/right'],['vertical','Mirror top/bottom'],['rotational','Rotate 180°']],v=>{symmetry=v;}));
      const grid=node('div',undefined,'paint-grid');grid.setAttribute('aria-label','Map painter');
      for(let y=0;y<v.rows.length;y++){
        const row=node('div',undefined,'board-row');
        for(let x=0;x<v.rows[y].length;x++){
          const update=(b,t)=>{b.textContent=t==='.'?'·':t;b.className='cell paint-cell '+(t==='#'?'wall':t==='L'?'loot':t==='B'?'relay':t==='C'?'charge-tile':t==='S'?'shield-tile':t==='P'?'portal-tile':t==='T'?'packet-tile':'');b.setAttribute('aria-label',tileNames[t]+' at '+(x+1)+', '+(y+1));};
          const b=button('',()=>{edit(p=>paintSymmetry(get(p),x,y,brush,symmetry));});
          update(b,v.rows[y][x]);row.append(b);
        }
        grid.append(row);
      }
      panel.append(grid,node('p','Paint tiles with the selected brush. The draft validator checks connectivity and spawn requirements.','muted'));
    }
    function renderMode(v){
      const fields=node('div',undefined,'fields');
      fields.append(choose('Victory goal',v.goal,[['survivor','Last active'],['relay','Relay score'],['teams','Two teams'],['courier','Packet delivery'],['control','Team relay control']],val=>property('goal',val)),
        choose('Loot pool',v.pool,available(draft,'pools').map(p=>[p.id,p.name]),val=>property('pool',val)));
      for(const [k,label,limits] of [['rounds','Round limit',[8,120]],['zoneEvery','Shrink interval',[2,120]],['zoneLoss','Field loss',[1,40]],['respawn','Cache refill interval',[0,20]],['points','Relay target',[3,60]]])fields.append(field(label,v[k],val=>property(k,val),limits));
      panel.append(fields,node('h3','Scheduled events'));
      for(let i=0;i<v.events.length;i++){
        const e=v.events[i],row=node('div',undefined,'editor-row');
        const change=(key,val)=>edit(p=>{get(p).events[i][key]=val;});
        row.append(field('Round',e.round,val=>change('round',val),[2,v.rounds]),
          choose('Event',e.type,Object.keys(eventLimits).map(k=>[k,k]),type=>edit(p=>{const event=get(p).events[i];event.type=type;event.amount=eventLimits[type][0];})),
          field('Amount',e.amount,val=>change('amount',val),eventLimits[e.type]),
          button('Remove',()=>edit(p=>get(p).events.splice(i,1))));
        panel.append(row);
      }
      const add=button('Add event',()=>edit(p=>{
        const m=get(p);
        for(let r=2;r<=m.rounds;r++)if(!m.events.some(e=>e.type==='resupply'&&e.round===r)){m.events.push({round:r,type:'resupply',amount:3});return;}
        throw new Error('No free event round');
      }));add.disabled=v.events.length>=12;panel.append(add);
    }
    const undo=button('Undo',()=>travel(history,future)),redo=button('Redo',()=>travel(future,history));
    footer.append(button('Validate & apply design',()=>api.apply(),false),undo,redo,button('Discard draft',()=>api.discard()));
    host.replaceChildren(nav,panel,notice,footer);
    return {reset(pack){
      expected=JSON.stringify(pack,null,2);draft=C.upgradeCreative(pack);history=[];future=[];render();notice.textContent='Ready to edit the pack.';
    }};
  }
  return {probabilities,duplicate,newDefinition,blankMap,paint,paintSymmetry,mount};
});
