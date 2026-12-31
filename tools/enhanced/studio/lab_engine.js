/* Original turn-based expedition simulation. No game files or external runtime. */
(function(root,factory){
  const model=typeof module==='object'&&module.exports?require('./model.js'):root.StudioModel;
  const api=factory(model);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.ExpeditionLab=api;
})(globalThis,function(M){
  'use strict';
  const SIZES=[9,11,13], DIRECTIONS=[[0,-1],[1,0],[0,1],[-1,0]];
  const TYPES=['camp','plain','grove','ridge','water','cache','beacon'];
  const BEACONS=3, CACHES=8, MAX_TURNS=150;
  const validInt=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
  const nextRand=r=>{r.value=(Math.imul(1664525,r.value)+1013904223)>>>0;return r.value/4294967296;};
  const idx=(x,y,size)=>y*size+x;
  const point=(i,size)=>({x:i%size,y:Math.floor(i/size)});
  function neighbors(i,size){
    const p=point(i,size);
    return DIRECTIONS.map(([dx,dy])=>[p.x+dx,p.y+dy]).filter(([x,y])=>x>=0&&y>=0&&x<size&&y<size).map(([x,y])=>idx(x,y,size));
  }
  function walkable(map,i){return map[i].kind!=='water';}
  function distances(map,size,start){
    const dist=Array(map.length).fill(-1), previous=Array(map.length).fill(-1), queue=[start];dist[start]=0;
    for(let n=0;n<queue.length;n++){const at=queue[n];for(const next of neighbors(at,size)){if(dist[next]<0&&walkable(map,next)){dist[next]=dist[at]+1;previous[next]=at;queue.push(next);}}}
    return {dist,previous};
  }
  function choose(r,arr){return arr[Math.floor(nextRand(r)*arr.length)];}
  function generate(seed,size){
    if(!validInt(seed,0,4294967295)||!SIZES.includes(size))throw Error('Invalid map seed or size');
    const r={value:seed},camp=idx(Math.floor(size/2),Math.floor(size/2),size);
    const map=Array.from({length:size*size},()=>({kind:'plain',used:false}));
    map[camp].kind='camp';
    // Add water conservatively while preserving the connected traversable region.
    let waterCount=0;
    for(let i=0;i<map.length;i++){
      if(i===camp)continue;
      const chance=nextRand(r);
      if(chance<0.14 && waterCount<Math.floor(map.length/4) && !neighbors(camp,size).includes(i)){
        map[i].kind='water';
        const reachable=distances(map,size,camp).dist;
        if(map.some((t,k)=>t.kind!=='water'&&reachable[k]<0))map[i].kind='plain';
        else waterCount++;
      }else if(chance<0.36)map[i].kind='grove';
      else if(chance<0.49)map[i].kind='ridge';
    }
    const d=distances(map,size,camp).dist;
    const available=()=>map.map((t,i)=>({t,i})).filter(({t,i})=>['plain','grove','ridge'].includes(t.kind)&&d[i]>=2).map(x=>x.i);
    for(let n=0;n<BEACONS;n++){const choices=available();const distant=choices.filter(i=>d[i]>=Math.floor(size/3));map[choose(r,distant.length?distant:choices)].kind='beacon';}
    for(let n=0;n<CACHES;n++)map[choose(r,available())].kind='cache';
    return {map,camp};
  }
  function settingsCheck(settings,pool,profiles){
    if(!settings||!validInt(settings.seed,0,4294967295)||!SIZES.includes(settings.size)||!validInt(settings.turnLimit,20,MAX_TURNS))throw Error('Invalid mission settings');
    const lootErrors=M.lootErrors(pool);if(lootErrors.length)throw Error(lootErrors[0]);
    if(!Array.isArray(profiles)||profiles.length>3||new Set(profiles.map(p=>p?.id)).size!==profiles.length)throw Error('Select zero to three distinct AI profiles');
    for(const p of profiles){const errors=M.aiErrors(p);if(errors.length)throw Error(errors[0]);}
  }
  function create(settings,pool,profiles=[]){
    settingsCheck(settings,pool,profiles);
    const config={seed:settings.seed,size:settings.size,turnLimit:settings.turnLimit};
    const {map,camp}=generate(config.seed,config.size);
    return {
      schema:1,settings:config,pool:M.clone(pool),profiles:M.clone(profiles),map,camp,
      rng:(config.seed^0x9e3779b9)>>>0,turn:0,status:'active',player:{pos:camp,energy:100},
      agents:profiles.map(p=>({id:p.id,pos:camp,energy:100,visited:[camp],last:'Ready'})),
      inventory:Object.create(null),packs:0,mission:{beacons:0,cargo:0,cargoGoal:Math.min(8,CACHES*Math.min(...pool.entries.map(e=>e.min_quantity)))},
      stats:{playerActions:0,agentActions:0,caches:0,playerCargo:0,agentCargo:0,crafted:0,assists:0},
      events:[{turn:0,text:'Expedition prepared at base camp.'}],history:[]
    };
  }
  function event(s,text){s.events.push({turn:s.turn,text});if(s.events.length>50)s.events.shift();}
  function spend(actor,cost){if(actor.energy<cost)return false;actor.energy-=cost;return true;}
  function replenish(actor,amount){actor.energy=Math.min(100,actor.energy+amount);}
  function cost(tile){return tile.kind==='ridge'?8:tile.kind==='grove'?5:4;}
  function inventoryUnits(s){return Object.values(s.inventory).reduce((a,b)=>a+b,0);}
  function move(s,actor,target){
    if(!neighbors(actor.pos,s.settings.size).includes(target)||!walkable(s.map,target))throw Error('Choose an adjacent traversable tile');
    if(!spend(actor,cost(s.map[target])))throw Error('Not enough energy to move; rest first');
    actor.pos=target;if(actor.visited&&!actor.visited.includes(target))actor.visited.push(target);
  }
  function roll(s){
    const r={value:s.rng},weights=s.pool.entries.reduce((a,b)=>a+b.weight,0);
    let p=nextRand(r)*weights,chosen=s.pool.entries.at(-1);
    for(const e of s.pool.entries){p-=e.weight;if(p<0){chosen=e;break;}}
    const quantity=chosen.min_quantity+Math.floor(nextRand(r)*(chosen.max_quantity-chosen.min_quantity+1));
    s.rng=r.value;return {id:chosen.id,quantity};
  }
  function interact(s,actor,label,isAgent){
    const tile=s.map[actor.pos];
    if(tile.used||!['cache','beacon'].includes(tile.kind))throw Error('No unvisited cache or beacon on this tile');
    if(!spend(actor,tile.kind==='cache'?7:9))throw Error('Not enough energy to interact');
    tile.used=true;
    if(tile.kind==='cache'){
      const reward=roll(s);s.inventory[reward.id]=(Object.hasOwn(s.inventory,reward.id)?s.inventory[reward.id]:0)+reward.quantity;
      s.mission.cargo+=reward.quantity;s.stats.caches++;s.stats[isAgent?'agentCargo':'playerCargo']+=reward.quantity;
      event(s,label+' recovered '+reward.quantity+' × '+reward.id+'.');return 'Gathered '+reward.id;
    }
    s.mission.beacons++;event(s,label+' calibrated a survey beacon.');return 'Calibrated beacon';
  }
  function rest(s,actor){replenish(actor,actor.pos===s.camp?35:22);}
  function craft(s){
    if(inventoryUnits(s)<2)throw Error('Crafting requires two recovered supply units');
    let remaining=2;
    for(const id of Object.keys(s.inventory).sort()){
      const amount=Math.min(s.inventory[id],remaining);s.inventory[id]-=amount;remaining-=amount;
      if(s.inventory[id]===0)delete s.inventory[id];if(remaining===0)break;
    }
    s.packs++;s.stats.crafted++;event(s,'You assembled a field energy pack.');
  }
  function nearestStep(s,actor,predicate){
    const {dist,previous}=distances(s.map,s.settings.size,actor.pos);
    const targets=s.map.map((t,i)=>({t,i})).filter(({t,i})=>dist[i]>=0&&predicate(t,i)).sort((a,b)=>dist[a.i]-dist[b.i]||a.i-b.i);
    if(!targets.length)return null;
    let target=targets[0].i;
    if(target===actor.pos)return target;
    while(previous[target]!==actor.pos&&previous[target]!==-1)target=previous[target];
    return target;
  }
  function seek(s,agent,type){
    const target=nearestStep(s,agent,t=>t.kind===type&&!t.used);
    if(target===null)return false;
    if(target===agent.pos){try{agent.last=interact(s,agent,agent.id,true);return true;}catch{return false;}}
    try{move(s,agent,target);agent.last=type==='cache'?'Moving to supplies':'Moving to survey beacon';return true;}catch{return false;}
  }
  function assist(s,agent){
    if(s.player.energy>80||agent.energy<10)return false;
    const dist=distances(s.map,s.settings.size,agent.pos).dist[s.player.pos];
    if(dist<=1){spend(agent,6);replenish(s.player,12);s.stats.assists++;agent.last='Shared energy';event(s,agent.id+' helped restore your energy.');return true;}
    const target=nearestStep(s,agent,(_,i)=>i===s.player.pos);
    if(target===null||target===agent.pos)return false;
    try{move(s,agent,target);agent.last='Moving to teammate';return true;}catch{return false;}
  }
  function explore(s,agent){
    const target=nearestStep(s,agent,(_,i)=>!agent.visited.includes(i));
    if(target===null||target===agent.pos)return false;
    try{move(s,agent,target);agent.last='Exploring';return true;}catch{return false;}
  }
  function agentTurn(s,agent,profile){
    s.stats.agentActions++;
    if(agent.energy<15){rest(s,agent);agent.last='Recovering';return;}
    const scenario={energy:agent.energy,supplies:Math.min(100,Math.floor(s.mission.cargo/s.mission.cargoGoal*100)),teamNeed:100-s.player.energy,objective:s.mission.beacons<BEACONS?80:0};
    const ranked=M.previewAI(profile,scenario);
    function attempt(action){
      if(action==='Rest and recover'&&agent.energy<85){rest(s,agent);agent.last='Recovering';return true;}
      if(action==='Gather supplies'&&s.mission.cargo<s.mission.cargoGoal)return seek(s,agent,'cache');
      if(action==='Pursue objective'&&s.mission.beacons<BEACONS)return seek(s,agent,'beacon');
      if(action==='Assist teammate')return assist(s,agent);
      if(action==='Explore')return explore(s,agent);
      return false;
    }
    for(const choice of ranked)if(attempt(choice.action))return;
    if(seek(s,agent,'beacon')||seek(s,agent,'cache')||explore(s,agent))return;
    rest(s,agent);agent.last='Standing by';
  }
  const ACTIONS=['move','interact','rest','craft','use_pack'];
  function canonicalAction(action,size){
    if(!action||typeof action!=='object'||Array.isArray(action)||!ACTIONS.includes(action.type))throw Error('Unknown expedition action');
    const keys=Object.keys(action);
    if(action.type==='move'){
      if(keys.length!==2||!Object.hasOwn(action,'target')||!validInt(action.target,0,size*size-1))throw Error('Invalid movement target');
      return {type:'move',target:action.target};
    }
    if(keys.length!==1)throw Error('Unexpected action data');
    return {type:action.type};
  }
  function step(state,action){
    if(state.status!=='active')throw Error('Mission is over');
    const a=canonicalAction(action,state.settings.size),s=M.clone(state);
    // Clone produces a normal JS object; keep inventory safe for arbitrary valid IDs such as constructor.
    s.inventory=Object.assign(Object.create(null),s.inventory);
    s.turn++;s.stats.playerActions++;
    if(a.type==='move')move(s,s.player,a.target);
    else if(a.type==='interact')interact(s,s.player,'You',false);
    else if(a.type==='rest'){rest(s,s.player);event(s,'You recovered energy.');}
    else if(a.type==='craft')craft(s);
    else if(a.type==='use_pack'){if(!s.packs)throw Error('No field energy packs available');s.packs--;replenish(s.player,40);event(s,'You used a field energy pack.');}
    s.history.push(a);
    for(let n=0;n<s.agents.length;n++)agentTurn(s,s.agents[n],s.profiles[n]);
    if(s.mission.beacons===BEACONS&&s.mission.cargo>=s.mission.cargoGoal&&s.player.pos===s.camp){s.status='success';event(s,'Mission complete: supplies and surveys returned to base.');}
    else if(s.turn>=s.settings.turnLimit){s.status='timeout';event(s,'Expedition time limit reached.');}
    return s;
  }
  function autoAction(s){
    if(s.status!=='active')throw Error('Mission is over');
    if(s.player.energy<14)return {type:'rest'};
    const completed=s.mission.beacons===BEACONS&&s.mission.cargo>=s.mission.cargoGoal;
    let target;
    if(completed){
      if(s.player.pos===s.camp)return {type:'rest'};
      target=nearestStep(s,s.player,(_,i)=>i===s.camp);
    }else{
      target=nearestStep(s,s.player,t=>!t.used&&((t.kind==='beacon'&&s.mission.beacons<BEACONS)||(t.kind==='cache'&&s.mission.cargo<s.mission.cargoGoal)));
      if(target===s.player.pos)return {type:'interact'};
    }
    if(target===null||target===s.player.pos)return {type:'rest'};
    return {type:'move',target};
  }
  function runTrial(settings,pool,profiles){
    let state=create(settings,pool,profiles);
    while(state.status==='active')state=step(state,autoAction(state));
    return {seed:settings.seed,status:state.status,turns:state.turn,beacons:state.mission.beacons,cargo:state.mission.cargo,agentCargo:state.stats.agentCargo,caches:state.stats.caches,energy:state.player.energy};
  }
  function benchmark(settings,pool,profiles,trials=5){
    if(!validInt(trials,1,25))throw Error('Use 1–25 trial seeds');
    const records=[];for(let i=0;i<trials;i++)records.push(runTrial({...settings,seed:(settings.seed+i)>>>0},pool,profiles));
    const mean=key=>records.reduce((a,x)=>a+x[key],0)/trials;
    return {trials,successes:records.filter(x=>x.status==='success').length,meanTurns:mean('turns'),meanCargo:mean('cargo'),meanAgentCargo:mean('agentCargo'),meanBeacons:mean('beacons'),records};
  }
  function save(state){return {schema:1,settings:M.clone(state.settings),pool:M.clone(state.pool),profiles:M.clone(state.profiles),actions:M.clone(state.history)};}
  function replay(data){
    if(!data||typeof data!=='object'||Array.isArray(data)||data.schema!==1||!Array.isArray(data.actions)||data.actions.length>MAX_TURNS)throw Error('Invalid saved expedition');
    let s=create(data.settings,data.pool,data.profiles);
    for(const a of data.actions)s=step(s,a);
    return s;
  }
  return {SIZES,TYPES,BEACONS,CACHES,MAX_TURNS,create,generate,distances,neighbors,point,walkable,step,autoAction,runTrial,benchmark,save,replay,inventoryUnits};
});
