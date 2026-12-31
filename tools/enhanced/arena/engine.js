(function(root,factory){
  const api=factory(typeof module==='object'&&module.exports?require('./content.js'):root.CircuitContent);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.CircuitEngine=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Content){
  'use strict';
  const DIRS=[[1,0],[-1,0],[0,1],[0,-1]];
  const MAX_ITEMS=3, MAX_CHARGE=100, MAX_SHIELD=40;
  const active=s=>s.actors.filter(a=>a.charge>0);
  const actor=s=>s.actors[s.order[s.cursor]];
  const teamMode=s=>['teams','control'].includes(s.mode.goal);
  const tile=(s,x,y)=>s.map.rows[y]?.[x];
  function index(s,x,y){return y*s.width+x;}
  function coords(s,p){return [p%s.width,Math.floor(p/s.width)];}
  function random(s){
    s.rng=(s.rng+0x6d2b79f5)>>>0;
    let t=s.rng;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);
    return ((t^t>>>14)>>>0)/4294967296;
  }
  function draw(s){
    const entries=s.pool.entries,total=entries.reduce((n,e)=>n+e.weight,0);
    let r=random(s)*total;
    for(const e of entries){r-=e.weight;if(r<0)return e.item;}
    return entries.at(-1).item;
  }
  const log=(s,msg)=>{s.log.push('R'+s.round+' · '+msg);if(s.log.length>100)s.log.shift();};
  const inset=s=>Math.min(Math.floor((s.round-1)/s.mode.zoneEvery),Math.min((s.width-1)/2,(s.height-1)/2)-1);
  function safe(s,x,y,next=false){
    const n=next?Math.min(Math.floor(s.round/s.mode.zoneEvery),Math.min((s.width-1)/2,(s.height-1)/2)-1):inset(s);
    return x>=n&&y>=n&&x<s.width-n&&y<s.height-n;
  }
  const occupied=(s,x,y,except)=>active(s).some(a=>a!==except&&a.x===x&&a.y===y);
  const walkable=(s,x,y)=>tile(s,x,y)!==undefined&&tile(s,x,y)!=='#';
  const rivals=(s,a)=>active(s).filter(b=>b.id!==a.id&&b.team!==a.team);
  function distances(s,a,avoid=false){
    const start=index(s,a.x,a.y), dist=new Map([[start,0]]), first=new Map(), q=[start];
    for(let i=0;i<q.length;i++){
      const p=q[i],[x,y]=coords(s,p);
      for(const [dx,dy] of DIRS){
        const nx=x+dx,ny=y+dy,n=index(s,nx,ny);
        if(!walkable(s,nx,ny)||dist.has(n)||(avoid&&occupied(s,nx,ny,a)))continue;
        dist.set(n,dist.get(p)+1);first.set(n,p===start?n:first.get(p));q.push(n);
      }
    }
    return {dist,first};
  }
  function create(pack,options={}){
    const content=Content.compile(pack);
    const seed=options.seed??1,count=options.count??8,level=options.level??'adaptive';
    if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw new Error('seed must be uint32');
    if(!Number.isInteger(count)||count<2||count>16)throw new Error('contestants must be 2..16');
    if(!['rookie','adaptive','expert'].includes(level))throw new Error('unknown AI profile');
    if(options.human!==undefined&&typeof options.human!=='boolean')throw new Error('human must be boolean');
    const mode=content.modes.find(m=>m.id===(options.mode??content.modes[0].id));
    const map=content.maps.find(m=>m.id===(options.map??content.maps[0].id));
    if(!mode||!map)throw new Error('unknown mode or map');
    if(!Content.compatible(mode,map))throw new Error('selected mode requires a compatible arena');
    if(['teams','control'].includes(mode.goal)&&count%2)throw new Error('team mode requires an even contestant count');
    const s={seed,rng:seed,mode,map,width:map.rows[0].length,height:map.rows.length,level,
      items:Object.fromEntries(content.items.map(i=>[i.id,i])),pool:content.pools.find(p=>p.id===mode.pool),
      round:1,cursor:0,order:[],actors:[],caches:{},log:[],result:null,stats:{actions:0,tags:0,pickups:0,items:0,fieldOut:0,eliminations:0}};
    if(pack.schema===3)s.creative={devices:{},relays:{},teamScores:[0,0]};
    const spawns=[];
    for(let y=0;y<s.height;y++)for(let x=0;x<s.width;x++){
      if(tile(s,x,y)==='.')spawns.push([x,y]);
      if(tile(s,x,y)==='L')s.caches[index(s,x,y)]=draw(s);
      if(s.creative&&'CSPT'.includes(tile(s,x,y)))s.creative.devices[index(s,x,y)]={type:tile(s,x,y),readyRound:1};
      if(s.creative&&mode.goal==='control'&&tile(s,x,y)==='B')s.creative.relays[index(s,x,y)]=-1;
    }
    // Select diverse positions: first random then max-min Manhattan separation, random tie-break.
    for(let i=0;i<count;i++){
      let choices=spawns;
      if(i){
        const scores=spawns.map(([x,y])=>Math.min(...s.actors.map(a=>Math.abs(x-a.x)+Math.abs(y-a.y))));
        const max=Math.max(...scores);choices=spawns.filter((_,j)=>scores[j]===max);
      }
      const pick=choices[Math.floor(random(s)*choices.length)];
      spawns.splice(spawns.indexOf(pick),1);
      s.actors.push({id:i,name:options.human&&i===0?'You':'Circuit '+(i+1),human:!!options.human&&i===0,
        team:teamMode(s)?i%2:i,x:pick[0],y:pick[1],charge:MAX_CHARGE,shield:0,inventory:[],score:0,tags:0,knockouts:0,last:'Ready'});
      if(s.creative){s.actors[i].uses=[];if(mode.goal==='courier')s.actors[i].packet=false;}
    }
    s.order=s.actors.map(a=>a.id);log(s,mode.name+' started');
    if(options.diagnostics===true)s.diagnostics={events:[],last:null,actors:s.actors.map(a=>({
      id:a.id,turns:0,actions:{move:0,tag:0,collect:0,use:0,wait:0},gadgets:{},goals:{cache:0,relay:0,field:0,rival:0,none:0},
      fieldLoss:0,fieldChecks:0,waitStreak:0,maxWaitStreak:0,chargeRestored:0,shieldGained:0,tilesMoved:0
    }))};
    if(s.creative&&s.diagnostics)for(const d of s.diagnostics.actors){
      Object.assign(d.actions,{device:0,packet:0,deliver:0,discard:0});
      Object.assign(d.goals,{device:0,objective:0,control:0});
      d.remotePickups=0;
    }
    return s;
  }
  function ready(s,p){return s.creative?.devices[p]?.readyRound<=s.round;}
  function portalDestination(s,p){
    const other=Object.keys(s.creative.devices).find(k=>Number(k)!==p&&s.creative.devices[k].type==='P');
    return other===undefined?null:Number(other);
  }
  function pickup(s,a,p){
    const item=s.caches[p];a.inventory.push(item);
    if(s.creative)a.uses.push(s.items[item].uses);
    s.caches[p]=null;s.stats.pickups++;log(s,a.name+' collected '+s.items[item].name);
  }
  function legal(s){
    if(s.result)return [];
    const a=actor(s);if(!a||!a.charge)return [];
    const actions=[{type:'wait'}];
    for(const [dx,dy] of DIRS)if(walkable(s,a.x+dx,a.y+dy)&&!occupied(s,a.x+dx,a.y+dy,a))actions.push({type:'move',dx,dy});
    if(a.inventory.length<MAX_ITEMS&&s.caches[index(s,a.x,a.y)])actions.push({type:'collect'});
    const {dist}=distances(s,a);
    if(s.creative){
      const p=index(s,a.x,a.y),device=s.creative.devices[p];
      if(device&&ready(s,p)&&safe(s,a.x,a.y)){
        if(device.type==='C'&&a.charge<MAX_CHARGE)actions.push({type:'device'});
        if(device.type==='S'&&a.shield<MAX_SHIELD)actions.push({type:'device'});
        if(device.type==='P'){
          const dest=portalDestination(s,p);
          if(dest!==null&&ready(s,dest)&&safe(s,...coords(s,dest))&&!occupied(s,...coords(s,dest),a))actions.push({type:'device'});
        }
        if(device.type==='T'&&s.mode.goal==='courier'&&!a.packet)actions.push({type:'packet'});
      }
      if(s.mode.goal==='courier'&&a.packet&&tile(s,a.x,a.y)==='B'&&safe(s,a.x,a.y))actions.push({type:'deliver'});
      for(let slot=0;slot<a.inventory.length;slot++)actions.push({type:'discard',slot});
    }
    const targets= rivals(s,a).map(b=>[b,dist.get(index(s,b.x,b.y))]);
    for(const [b,d] of targets)if(d<=2)actions.push({type:'tag',target:b.id});
    for(let slot=0;slot<a.inventory.length;slot++){
      const i=s.items[a.inventory[slot]];
      if(i.effect==='pulse')for(const [b,d] of targets){if(d<=i.range)actions.push({type:'use',slot,target:b.id});}
      if(i.effect==='recharge'&&a.charge<MAX_CHARGE)actions.push({type:'use',slot});
      if(i.effect==='shield'&&a.shield<MAX_SHIELD)actions.push({type:'use',slot});
      if(i.effect==='battery'&&(a.charge<MAX_CHARGE||a.shield<MAX_SHIELD))actions.push({type:'use',slot});
      if(i.effect==='anchor'&&(a.anchor??0)<i.power)actions.push({type:'use',slot});
      if(i.effect==='shift'){
        for(const [p,d] of distances(s,a,true).dist)if(d>=2&&d<=i.power){
          const [x,y]=coords(s,p);actions.push({type:'use',slot,x,y});
        }
      }
      if(i.effect==='link'&&(a.inventory.length<MAX_ITEMS||a.uses[slot]===1)){
        for(const [p,value] of Object.entries(s.caches)){
          const d=dist.get(Number(p)),xy=coords(s,Number(p));
          if(value&&d>=1&&d<=i.power&&safe(s,...xy)&&!occupied(s,...xy,a))actions.push({type:'use',slot,cache:Number(p)});
        }
      }
      if(i.effect==='dash')for(const [dx,dy] of DIRS)for(let steps=1;steps<=i.power;steps++){
        const x=a.x+dx*steps,y=a.y+dy*steps;
        if(!walkable(s,x,y)||occupied(s,x,y,a))break;
        if(steps>=2)actions.push({type:'use',slot,dx,dy,steps});
      }
    }
    return actions;
  }
  function same(a,b){return !!b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&a[k]===b[k]);}
  function hit(s,a,b,power){
    const absorb=Math.min(b.shield,power);b.shield-=absorb;b.charge=Math.max(0,b.charge-(power-absorb));
    a.tags++;s.stats.tags++;
    log(s,a.name+' tagged '+b.name+' ('+power+' signal)');
    if(!b.charge){if(s.mode.goal==='courier')b.packet=false;a.knockouts++;s.stats.eliminations++;log(s,b.name+' is out');}
  }
  function ranking(s,participants){
    const metric=a=>['relay','courier'].includes(s.mode.goal)?[a.score,a.charge+a.shield,a.tags]:[a.charge>0?1:0,a.charge+a.shield,a.score,a.knockouts,a.tags];
    const compare=(a,b)=>{
      const aa=metric(a),bb=metric(b);
      for(let i=0;i<aa.length;i++)if(aa[i]!==bb[i])return bb[i]-aa[i];
      return 0;
    };
    const sorted=[...participants].sort(compare);
    return sorted.filter(a=>compare(a,sorted[0])===0).map(a=>a.id);
  }
  function finish(s,reason,winners){
    s.result={reason,winners,round:s.round,draw:winners.length!==1&&!(teamMode(s)&&winners.length&&new Set(winners.map(i=>s.actors[i].team)).size===1)};
    log(s,s.result.draw?'Match ended in a draw':'Match complete: '+winners.map(i=>s.actors[i].name).join(' & '));
  }
  function teamRank(s){
    const groups=[0,1].map(team=>s.actors.filter(a=>a.team===team));
    const metric=g=>[...(s.mode.goal==='control'?[s.creative.teamScores[g[0].team]]:[]),g.filter(a=>a.charge>0).length,g.reduce((n,a)=>n+a.charge+a.shield,0),g.reduce((n,a)=>n+a.knockouts,0)];
    const a=metric(groups[0]),b=metric(groups[1]),i=a.findIndex((v,j)=>v!==b[j]);
    return i<0?s.actors.map(x=>x.id):groups[a[i]>b[i]?0:1].map(x=>x.id);
  }
  function check(s,roundEnd=false){
    const alive=active(s);
    if(!alive.length){finish(s,'no-active',[]);return true;}
    if(teamMode(s)&&new Set(alive.map(a=>a.team)).size===1){
      finish(s,'last-team',s.actors.filter(a=>a.team===alive[0].team).map(a=>a.id));return true;
    }
    if(!teamMode(s)&&alive.length===1){finish(s,'last-active',[alive[0].id]);return true;}
    if(roundEnd&&s.mode.goal==='relay'&&alive.some(a=>a.score>=s.mode.points)){
      finish(s,'relay-goal',ranking(s,alive));return true;
    }
    if(s.mode.goal==='courier'&&alive.some(a=>a.score>=s.mode.points)){finish(s,'courier-goal',ranking(s,alive));return true;}
    if(roundEnd&&s.mode.goal==='control'&&s.creative.teamScores.some(n=>n>=s.mode.points)){finish(s,'control-goal',teamRank(s));return true;}
    if(roundEnd&&s.round>=s.mode.rounds){finish(s,'round-limit',teamMode(s)?teamRank(s):ranking(s,alive));return true;}
    return false;
  }
  function refill(s,limit=Infinity){
    let count=0;
    // Stable ascending cell order; random draws retain seed reproducibility.
    for(const k of Object.keys(s.caches))if(s.caches[k]===null&&safe(s,...coords(s,Number(k)))&&count<limit){
      s.caches[k]=draw(s);count++;
    }
    return count;
  }
  function roundEvents(s){
    for(const e of s.mode.events??[]){
      if(e.round!==s.round)continue;
      let affected=0;
      if(e.type==='resupply')affected=refill(s,e.amount);
      else for(const a of active(s)){
        if(!safe(s,a.x,a.y))continue;
        const before=[a.charge,a.shield,a.score];
        if(e.type==='charge-wave')a.charge=Math.min(MAX_CHARGE,a.charge+e.amount);
        if(e.type==='shield-wave')a.shield=Math.min(MAX_SHIELD,a.shield+e.amount);
        if(e.type==='relay-bonus'&&tile(s,a.x,a.y)==='B')a.score+=e.amount;
        if(before[0]!==a.charge||before[1]!==a.shield||before[2]!==a.score)affected++;
      }
      if(s.diagnostics)s.diagnostics.events.push({...e,affected});
      log(s,'Event: '+e.type+' ('+affected+' affected)');
    }
  }
  function endRound(s){
    // All participants get the same field-depletion checkpoint.
    for(const a of active(s)){
      if(!safe(s,a.x,a.y)){
        s.stats.fieldOut++;
        const loss=(a.anchor??0)>0?Math.ceil(s.mode.zoneLoss/2):s.mode.zoneLoss;
        const before=a.charge;a.charge=Math.max(0,a.charge-loss);
        if(s.diagnostics){const d=s.diagnostics.actors[a.id];d.fieldChecks++;d.fieldLoss+=before-a.charge;}
        if(!a.charge){if(s.mode.goal==='courier')a.packet=false;s.stats.eliminations++;log(s,a.name+' ran out of field charge');}
      }
      if(a.charge&&tile(s,a.x,a.y)==='B'&&s.mode.goal==='relay')a.score++;
      if((a.anchor??0)>0)a.anchor--;
    }
    if(s.mode.goal==='control'){
      for(const k of Object.keys(s.creative.relays)){
        const xy=coords(s,Number(k));
        if(!safe(s,...xy)){s.creative.relays[k]=-1;continue;}
        const occupant=active(s).find(a=>a.x===xy[0]&&a.y===xy[1]);
        if(occupant&&s.creative.relays[k]!==occupant.team){
          s.creative.relays[k]=occupant.team;log(s,'Team '+(occupant.team+1)+' captured a relay');
        }
        const team=s.creative.relays[k];
        if(team>=0&&active(s).some(a=>a.team===team))s.creative.teamScores[team]++;
      }
    }
    if(check(s,true))return;
    s.round++;
    if(s.mode.respawn&& (s.round-1)%s.mode.respawn===0){
      refill(s);
    }
    roundEvents(s);
    const start=(s.round-1)%s.actors.length;
    s.order=s.actors.map((_,i)=>(start+i)%s.actors.length);s.cursor=0;
  }
  function step(s,action){
    if(s.result)throw new Error('match already finished');
    const a=actor(s),chosen=legal(s).find(x=>same(x,action));
    if(!chosen)throw new Error('illegal action');
    const before={x:a.x,y:a.y,charge:a.charge,shield:a.shield};
    const used=chosen.type==='use'?a.inventory[chosen.slot]:null;
    switch(chosen.type){
      case 'move': a.x+=chosen.dx;a.y+=chosen.dy;break;
      case 'tag':hit(s,a,s.actors[chosen.target],18);break;
      case 'collect':{
        pickup(s,a,index(s,a.x,a.y));break;
      }
      case 'use':{
        const i=s.items[a.inventory[chosen.slot]];s.stats.items++;
        if(s.creative){
          a.uses[chosen.slot]--;
          if(a.uses[chosen.slot]===0){a.uses.splice(chosen.slot,1);a.inventory.splice(chosen.slot,1);}
        }else a.inventory.splice(chosen.slot,1);
        if(i.effect==='pulse')hit(s,a,s.actors[chosen.target],i.power);
        else if(i.effect==='recharge')a.charge=Math.min(MAX_CHARGE,a.charge+i.power);
        else if(i.effect==='shield')a.shield=Math.min(MAX_SHIELD,a.shield+i.power);
        else if(i.effect==='battery'){a.charge=Math.min(MAX_CHARGE,a.charge+i.power);a.shield=Math.min(MAX_SHIELD,a.shield+Math.ceil(i.power/2));}
        else if(i.effect==='shift'){a.x=chosen.x;a.y=chosen.y;}
        else if(i.effect==='anchor')a.anchor=i.power;
        else if(i.effect==='link'){
          pickup(s,a,chosen.cache);
          if(s.diagnostics)s.diagnostics.actors[a.id].remotePickups++;
        }
        else {a.x+=chosen.dx*chosen.steps;a.y+=chosen.dy*chosen.steps;}
        log(s,a.name+' used '+i.name);break;
      }
      case 'discard':a.inventory.splice(chosen.slot,1);a.uses.splice(chosen.slot,1);break;
      case 'device':{
        const p=index(s,a.x,a.y),dev=s.creative.devices[p];
        dev.readyRound=s.round+3;
        if(dev.type==='C')a.charge=Math.min(MAX_CHARGE,a.charge+25);
        if(dev.type==='S')a.shield=Math.min(MAX_SHIELD,a.shield+20);
        if(dev.type==='P'){
          const dest=portalDestination(s,p);s.creative.devices[dest].readyRound=s.round+3;
          [a.x,a.y]=coords(s,dest);
        }
        log(s,a.name+' activated '+dev.type+' device');break;
      }
      case 'packet':a.packet=true;s.creative.devices[index(s,a.x,a.y)].readyRound=s.round+3;log(s,a.name+' collected a signal packet');break;
      case 'deliver':a.packet=false;a.score++;log(s,a.name+' delivered a signal packet');break;
      case 'wait':break;
    }
    a.last=chosen.type;s.stats.actions++;
    if(s.diagnostics){
      const d=s.diagnostics.actors[a.id];d.turns++;d.actions[chosen.type]++;
      if(used)d.gadgets[used]=(Object.hasOwn(d.gadgets,used)?d.gadgets[used]:0)+1;
      d.chargeRestored+=Math.max(0,a.charge-before.charge);d.shieldGained+=Math.max(0,a.shield-before.shield);
      d.tilesMoved+=Math.abs(a.x-before.x)+Math.abs(a.y-before.y);
      d.waitStreak=chosen.type==='wait'?d.waitStreak+1:0;d.maxWaitStreak=Math.max(d.maxWaitStreak,d.waitStreak);
    }
    if(check(s))return s;
    s.cursor++;
    // Skip inactive contestants, and finish rounds without running their turns.
    while(!s.result){
      while(s.cursor<s.order.length&&!actor(s).charge)s.cursor++;
      if(s.cursor<s.order.length)break;
      endRound(s);
    }
    return s;
  }
  function evaluate(s,level=s.level){
    if(!['rookie','adaptive','expert'].includes(level))throw new Error('unknown AI profile');
    const a=actor(s),actions=legal(s);
    if(!actions.length)throw new Error('no legal bot action');
    const enemies=rivals(s,a);
    // Routes account for walls and occupied tiles; candidate movement uses the same legality as players.
    const routes=distances(s,a,true).dist;
    const destinations=[];
    for(const [p,item] of Object.entries(s.caches))if(item&&a.inventory.length<MAX_ITEMS){
      const [x,y]=coords(s,Number(p)),d=routes.get(Number(p));
      if(d!==undefined&&safe(s,x,y,true))destinations.push({x,y,val:9-d*1.7,kind:'cache'});
    }
    for(let y=0;y<s.height;y++)for(let x=0;x<s.width;x++){
      const d=routes.get(index(s,x,y));
      if(d===undefined)continue;
      if(s.mode.goal==='relay'&&tile(s,x,y)==='B'&&safe(s,x,y,true))destinations.push({x,y,val:23-d*2,kind:'relay'});
      if(s.creative&&safe(s,x,y,true)){
        const p=index(s,x,y),t=tile(s,x,y);
        if(s.mode.goal==='courier'&&((a.packet&&t==='B')||(!a.packet&&t==='T'&&ready(s,p))))destinations.push({x,y,val:33-d*2,kind:'objective'});
        if(s.mode.goal==='control'&&t==='B'&&s.creative.relays[p]!==a.team)destinations.push({x,y,val:30-d*2,kind:'control'});
        if(ready(s,p)&&((t==='C'&&a.charge<75)||(t==='S'&&a.shield<20)))destinations.push({x,y,val:20-d*2,kind:'device'});
      }
      if(!safe(s,a.x,a.y,true)&&safe(s,x,y,true))destinations.push({x,y,val:36-d*3,kind:'field'});
    }
    for(const b of enemies){
      // Choose reachable tiles near opponents rather than trying to enter occupied cells.
      for(const [dx,dy] of DIRS){
        const x=b.x+dx,y=b.y+dy,d=routes.get(index(s,x,y));
        if(walkable(s,x,y)&&safe(s,x,y,true)&&d!==undefined)destinations.push({x,y,val:13-d*1.3+(level==='expert'?(100-b.charge)/14:0),kind:'rival'});
      }
    }
    destinations.sort((a,b)=>b.val-a.val);
    const goal=destinations[0];
    // Re-evaluate graph distances from each candidate destination instead of using Manhattan through walls.
    const goalRoutes=goal?distances(s,goal,false).dist:null;
    const goalDistance=(x,y)=>goalRoutes?(goalRoutes.get(index(s,x,y))??999):0;
    const oldDistance=goalDistance(a.x,a.y);
    function score(action){
      let n=0,x=a.x,y=a.y;
      const item=action.type==='use'?s.items[a.inventory[action.slot]]:null;
      if(action.type==='move'){x+=action.dx;y+=action.dy;n=1;}
      if(item?.effect==='dash'){x+=action.dx*action.steps;y+=action.dy*action.steps;n=-2;}
      if(item?.effect==='shift'){x=action.x;y=action.y;n=-3;}
      if(action.type==='tag'||item?.effect==='pulse'){
        const b=s.actors[action.target],power=item?.power??18;
        const effective=Math.min(b.charge+b.shield,power);
        n=8+effective/3+(b.charge+b.shield<=power?16:0);
        if(item)n-=2;
        if(s.mode.goal==='courier')n-=a.packet?14:8;
      }
      if(action.type==='collect')n=23;
      if(action.type==='packet')n=49;
      if(action.type==='deliver')n=64;
      if(action.type==='discard'){
        n=-15;
        if(a.inventory.length===MAX_ITEMS&&s.caches[index(s,a.x,a.y)]&&['recharge','shield','battery'].includes(s.items[a.inventory[action.slot]].effect)&&a.charge>80&&a.shield>25)n=12;
      }
      if(action.type==='device'){
        const t=tile(s,x,y);
        if(t==='C')n=Math.min(100-a.charge,25)*0.9+3;
        if(t==='S')n=Math.min(40-a.shield,20)*0.7+3;
        if(t==='P'){[x,y]=coords(s,portalDestination(s,index(s,x,y)));n=-2;}
      }
      if(item?.effect==='link')n=22+(a.inventory.length<2?5:0);
      if(item?.effect==='recharge')n=Math.min(100-a.charge,item.power)*0.8-5+(a.charge<30?12:0);
      if(item?.effect==='shield')n=Math.min(40-a.shield,item.power)*0.42-2;
      if(item?.effect==='battery')n=Math.min(100-a.charge,item.power)*0.8+Math.min(40-a.shield,Math.ceil(item.power/2))*0.42-5+(a.charge<30?12:0);
      if(item?.effect==='anchor')n=(!safe(s,a.x,a.y,true)?Math.ceil(s.mode.zoneLoss/2)*1.2:-5)+(a.charge<30?5:0);
      if(x!==a.x||y!==a.y){
        n+=(oldDistance-goalDistance(x,y))*(['relay','courier','control'].includes(s.mode.goal)?8:5);
        if(s.mode.goal==='courier'&&goal?.kind==='objective'&&goalDistance(x,y)<oldDistance)n+=12;
        if(s.mode.goal==='relay'&&tile(s,x,y)==='B')n+=12;
        if(s.mode.goal==='courier'&&((a.packet&&tile(s,x,y)==='B')||(!a.packet&&tile(s,x,y)==='T'&&ready(s,index(s,x,y)))))n+=24;
        if(s.mode.goal==='control'&&tile(s,x,y)==='B'&&s.creative.relays[index(s,x,y)]!==a.team)n+=23;
        if(level==='expert'&&a.charge<40&&enemies.some(b=>Math.abs(b.x-x)+Math.abs(b.y-y)<=2))n-=8;
      }
      if(s.mode.goal==='relay'&&tile(s,x,y)==='B')n+=25;
      if(s.mode.goal==='control'&&tile(s,x,y)==='B'&&s.creative.relays[index(s,x,y)]!==a.team)n+=16;
      if(!safe(s,x,y))n-=22;
      if(!safe(s,x,y,true))n-=level==='expert'?18:10;
      if(safe(s,x,y,true)&&!safe(s,a.x,a.y,true))n+=30;
      if(level==='rookie')return n*0.55+random(s)*25;
      return n+random(s)*(level==='expert'?1:5);
    }
    // Scores computed exactly once; sorting must not consume random numbers in its comparator.
    const scored=actions.map(action=>({action,score:score(action)})).sort((a,b)=>b.score-a.score);
    return {actor:a.id,goal:goal?{kind:goal.kind,x:goal.x,y:goal.y}:null,
      choices:scored.slice(0,3).map(v=>({action:v.action,score:Number(v.score.toFixed(2))})),action:scored[0].action};
  }
  function decide(s,level=s.level){return evaluate(s,level).action;}
  function inspect(s,level=s.level){
    if(s.result)return null;
    // Only RNG would be mutated by evaluation; preview uses a separate scalar.
    return evaluate({...s},level);
  }
  function botStep(s,level=s.level){
    const d=evaluate(s,level);
    step(s,d.action);
    if(s.diagnostics){s.diagnostics.last=d;s.diagnostics.actors[d.actor].goals[d.goal?.kind??'none']++;}
    return s;
  }
  function report(s){
    if(!s.diagnostics)throw new Error('diagnostics not enabled');
    return Content.copy({seed:s.seed,mode:s.mode.id,map:s.map.id,level:s.level,round:s.round,result:s.result,stats:s.stats,
      events:s.diagnostics.events,lastDecision:s.diagnostics.last,...(s.creative?{creative:s.creative}:{}),actors:s.actors.map(a=>({
        ...s.diagnostics.actors[a.id],name:a.name,team:a.team,charge:a.charge,shield:a.shield,score:a.score,tags:a.tags,knockouts:a.knockouts,...(s.creative?{inventory:a.inventory.map((id,i)=>({id,uses:a.uses[i]})),packet:a.packet??false}:{})
      }))});
  }
  function advanceBots(s,max=1920){
    if(!Number.isInteger(max)||max<0||max>1920)throw new Error('invalid action budget');
    let steps=0;
    while(!s.result&&!actor(s).human&&steps<max){botStep(s);steps++;}
    return steps;
  }
  function simulate(pack,options){
    const s=create(pack,{...options,human:false});advanceBots(s);
    if(!s.result)throw new Error('simulation exceeded action bound');
    return s;
  }
  return {create,legal,step,decide,inspect,botStep,report,advanceBots,simulate,active,actor,safe,index,coords,draw,teamMode};
});
