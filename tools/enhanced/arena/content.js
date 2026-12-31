/* Original Signal Circuit content format. Only declarative data; no scripts or asset loading. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CircuitContent = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const copy = value => JSON.parse(JSON.stringify(value));
  const fail = msg => { throw new Error(msg); };
  const record = (v, keys, where) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) fail(where + ': expected object');
    for (const key of Object.keys(v)) if (!keys.includes(key)) fail(where + ': unknown field ' + key);
    for (const key of keys) if (!Object.hasOwn(v, key)) fail(where + ': missing field ' + key);
  };
  const array = (v, max, where, min = 0) => {
    if (!Array.isArray(v) || v.length < min || v.length > max) fail(where + ': invalid array length');
    return v;
  };
  const id = (v, where) => {
    if (typeof v !== 'string' || !/^[a-z][a-z0-9_-]{0,31}$/.test(v)) fail(where + ': invalid identifier');
    return v;
  };
  const integer = (v, min, max, where) => {
    if (!Number.isInteger(v) || v < min || v > max) fail(where + ': expected integer ' + min + '..' + max);
    return v;
  };
  const name = (v, where) => {
    if (typeof v !== 'string' || !v.trim() || v.length > 48 || /[\x00-\x1f]/.test(v)) fail(where + ': invalid name');
    return v;
  };
  function unique(values, where) {
    if (new Set(values).size !== values.length) fail(where + ': duplicate identifier');
  }
  const itemEffects = { pulse: [6, 45], recharge: [8, 50], shield: [8, 40], dash: [2, 4] };
  const advancedEffects = { battery:[8,30], shift:[2,4], anchor:[1,3] };
  function item(v,schema) {
    record(v, schema===3?['id','name','effect','power','range','uses']:['id','name','effect','power','range'], 'item');
    id(v.id, 'item'); name(v.name, v.id);
    const effects=schema===3?{...itemEffects,...advancedEffects,link:[2,4]}:schema===2?{...itemEffects,...advancedEffects}:itemEffects;
    if (!Object.hasOwn(effects, v.effect)) fail(v.id + ': unknown effect');
    integer(v.power, ...effects[v.effect], v.id + ' power');
    integer(v.range, v.effect === 'pulse' ? 1 : 0, v.effect === 'pulse' ? 4 : 0, v.id + ' range');
    if(schema===3)integer(v.uses,1,3,v.id+' uses');
  }
  function pool(v) {
    record(v, ['id','name','entries'], 'pool');
    id(v.id, 'pool'); name(v.name, v.id);
    array(v.entries, 64, v.id, 1).forEach(e => {
      record(e, ['item','weight'], 'pool entry');
      id(e.item, 'pool item'); integer(e.weight, 1, 10000, 'weight');
    });
    unique(v.entries.map(e => e.item), v.id);
  }
  function mode(v,schema) {
    const fields=['id','name','goal','pool','rounds','zoneEvery','zoneLoss','respawn','points'];
    record(v, schema>=2?[...fields,'events']:fields, 'mode');
    id(v.id, 'mode'); name(v.name, v.id); id(v.pool, 'mode pool');
    if (!(schema===3?['survivor','relay','teams','courier','control']:['survivor','relay','teams']).includes(v.goal)) fail(v.id + ': invalid goal');
    integer(v.rounds, 8, 120, 'rounds'); integer(v.zoneEvery, 2, 120, 'zoneEvery');
    integer(v.zoneLoss, 1, 40, 'zoneLoss'); integer(v.respawn, 0, 20, 'respawn');
    integer(v.points, 3, 60, 'points');
    if(schema>=2){
      array(v.events,12,v.id+' events').forEach(e=>{
        record(e,['round','type','amount'],'event');
        integer(e.round,2,v.rounds,'event round');
        if(!['resupply','charge-wave','shield-wave','relay-bonus'].includes(e.type))fail('unknown event type');
        if(e.type==='relay-bonus'&&v.goal!=='relay')fail('relay-bonus requires a relay goal');
        const bounds={resupply:[1,12],'charge-wave':[1,30],'shield-wave':[1,25],'relay-bonus':[1,5]};
        integer(e.amount,...bounds[e.type],'event amount');
      });
      unique(v.events.map(e=>e.round+':'+e.type),v.id+' events');
    }
  }
  function map(v,schema) {
    record(v, ['id','name','rows'], 'map'); id(v.id, 'map'); name(v.name, v.id);
    array(v.rows, 19, v.id, 7);
    const w = typeof v.rows[0] === 'string' ? v.rows[0].length : 0;
    if (w < 7 || w > 19 || w % 2 === 0 || v.rows.length % 2 === 0) fail(v.id + ': grid must have odd dimensions 7..19');
    if (v.rows.some(r => typeof r !== 'string' || r.length !== w || !(schema===3?/^[.#LBCSPT]+$/:/^[.#LB]+$/).test(r))) fail(v.id + ': invalid grid');
    const cells = v.rows.join('');
    if(schema===3&&![0,2].includes((cells.match(/P/g)||[]).length))fail(v.id+': portals require exactly two tiles or none');
    if ((cells.match(/L/g)||[]).length < 4 || (cells.match(/B/g)||[]).length < 1 || (cells.match(/\./g)||[]).length < 16) fail(v.id + ': need 4 caches, 1 relay and 16 open tiles');
    const cy=(v.rows.length-1)/2, cx=(w-1)/2;
    if (v.rows[cy][cx] === '#') fail(v.id + ': center must be traversable');
    if (!v.rows.slice(cy-1,cy+2).some(r=>r.slice(cx-1,cx+2).includes('B'))) fail(v.id + ': final field needs a relay');
    const seen = new Set([cy*w+cx]), q = [cy*w+cx];
    for (let i=0;i<q.length;i++) {
      const p=q[i], x=p%w, y=Math.floor(p/w);
      for (const [nx,ny] of [[x+1,y],[x-1,y],[x,y+1],[x,y-1]]) {
        const n=ny*w+nx;
        if(nx>=0&&nx<w&&ny>=0&&ny<v.rows.length&&v.rows[ny][nx]!=='#'&&!seen.has(n)){seen.add(n);q.push(n);}
      }
    }
    if (seen.size !== cells.replace(/#/g,'').length) fail(v.id + ': disconnected map');
    // Shrinking field must remain connected at every inset, including final field.
    for(let inset=1; inset<=Math.min(cx,cy)-1; inset++){
      const inside=(x,y)=>x>=inset&&x<w-inset&&y>=inset&&y<v.rows.length-inset;
      const field=new Set([cy*w+cx]), pending=[cy*w+cx];
      let total=0;
      for(let y=inset;y<v.rows.length-inset;y++)for(let x=inset;x<w-inset;x++)if(v.rows[y][x]!=='#')total++;
      for(let i=0;i<pending.length;i++){
        const p=pending[i],x=p%w,y=Math.floor(p/w);
        for(const [nx,ny] of [[x+1,y],[x-1,y],[x,y+1],[x,y-1]]){
          const n=ny*w+nx;
          if(inside(nx,ny)&&v.rows[ny][nx]!=='#'&&!field.has(n)){field.add(n);pending.push(n);}
        }
      }
      if(field.size!==total)fail(v.id+': disconnected shrinking field');
    }
  }
  const kinds = {items:item,pools:pool,modes:mode,maps:map};
  function collection(v, where, schema) {
    for (const [key, check] of Object.entries(kinds)) {
      array(v[key], 64, where + ' ' + key).forEach(x=>check(x,schema));
      unique(v[key].map(x => x.id), where + ' ' + key);
    }
  }
  function compile(pack) {
    record(pack, ['schema','name','items','pools','modes','maps','mods'], 'pack');
    if (![1,2,3].includes(pack.schema)) fail('unsupported pack schema');
    name(pack.name, 'pack'); collection(pack, 'pack',pack.schema);
    array(pack.mods, 24, 'mods').forEach(m => {
      record(m, ['id','name','enabled','requires','items','pools','modes','maps'], 'mod');
      id(m.id, 'mod'); name(m.name, m.id);
      if (typeof m.enabled !== 'boolean') fail(m.id + ': enabled must be boolean');
      array(m.requires, 24, m.id).forEach(r=>id(r,'dependency'));
      unique(m.requires, m.id); collection(m,m.id,pack.schema);
    });
    unique(pack.mods.map(m=>m.id),'mods');
    const mods = new Map(pack.mods.map(m=>[m.id,m]));
    const merged = Object.fromEntries(Object.keys(kinds).map(k=>[k,[...pack[k]]]));
    const done = new Set(), visiting = new Set(), order = [];
    function visit(m) {
      if(done.has(m.id))return;
      if(visiting.has(m.id))fail('mod dependency cycle: '+m.id);
      visiting.add(m.id);
      for(const dep of m.requires){
        const d=mods.get(dep);
        if(!d || !d.enabled)fail(m.id+': missing enabled dependency '+dep);
        visit(d);
      }
      for(const k of Object.keys(kinds))merged[k].push(...m[k]);
      visiting.delete(m.id); done.add(m.id); order.push(m.id);
    }
    pack.mods.filter(m=>m.enabled).forEach(visit);
    collection(merged,'resolved pack',pack.schema);
    for (const k of Object.keys(kinds)) if (!merged[k].length) fail('missing '+k);
    const refs=Object.fromEntries(Object.keys(kinds).map(k=>[k,new Set(merged[k].map(v=>v.id))]));
    for(const p of merged.pools)for(const e of p.entries)if(!refs.items.has(e.item))fail(p.id+': unknown item '+e.item);
    for(const m of merged.modes){
      if(!refs.pools.has(m.pool))fail(m.id+': unknown pool '+m.pool);
      if(!merged.maps.some(map=>compatible(m,map)))fail(m.id+': no compatible arena');
    }
    return copy({...merged,name:pack.name,modOrder:order});
  }
  function compatible(mode,map){
    if(mode.goal==='control')return (map.rows.join('').match(/B/g)||[]).length>=2;
    if(mode.goal==='courier'){
      const cy=(map.rows.length-1)/2,cx=(map.rows[0].length-1)/2;
      return map.rows.slice(cy-1,cy+2).some(r=>r.slice(cx-1,cx+2).includes('T'));
    }
    return true;
  }
  function defaults(){
    return {schema:1,name:'Signal Circuit',items:[
      {id:'flare',name:'Flare Disc',effect:'pulse',power:32,range:3},
      {id:'prism',name:'Prism Burst',effect:'pulse',power:24,range:4},
      {id:'cell',name:'Charge Cell',effect:'recharge',power:32,range:0},
      {id:'shell',name:'Foam Shell',effect:'shield',power:28,range:0},
      {id:'spring',name:'Spring Pad',effect:'dash',power:3,range:0}
    ],pools:[
      {id:'mixed',name:'Mixed cache',entries:[{item:'flare',weight:25},{item:'prism',weight:15},{item:'cell',weight:25},{item:'shell',weight:23},{item:'spring',weight:12}]},
      {id:'relay',name:'Relay cache',entries:[{item:'cell',weight:35},{item:'spring',weight:35},{item:'shell',weight:20},{item:'prism',weight:10}]}
    ],modes:[
      {id:'last-signal',name:'Last Signal',goal:'survivor',pool:'mixed',rounds:42,zoneEvery:5,zoneLoss:14,respawn:0,points:12},
      {id:'relay-race',name:'Relay Race',goal:'relay',pool:'relay',rounds:32,zoneEvery:8,zoneLoss:10,respawn:5,points:8},
      {id:'team-circuit',name:'Team Circuit',goal:'teams',pool:'mixed',rounds:45,zoneEvery:6,zoneLoss:12,respawn:6,points:12}
    ],maps:[
      {id:'glass-garden',name:'Glass Garden',rows:['..L.....L..','...........','.#...L...#.','.....#.....','...L...L...','..L..B..L..','...L...L...','.....#.....','.#...L...#.','...........','..L.....L..']},
      {id:'crosswind',name:'Crosswind',rows:['...L.L...','.........','..#...#..','..L...L..','....B....','..L...L..','..#...#..','.........','...L.L...']}
    ],mods:[
      {id:'overclock',name:'Overclock pack',enabled:false,requires:[],items:[{id:'boost-cell',name:'Boost Cell',effect:'recharge',power:50,range:0},{id:'long-disc',name:'Long Disc',effect:'pulse',power:38,range:4}],pools:[{id:'overclock-cache',name:'Overclock cache',entries:[{item:'boost-cell',weight:40},{item:'long-disc',weight:35},{item:'spring',weight:25}]}],modes:[{id:'overclock-rush',name:'Overclock Rush',goal:'survivor',pool:'overclock-cache',rounds:25,zoneEvery:3,zoneLoss:22,respawn:3,points:12}],maps:[]}
    ]};
  }
  function upgrade(pack){
    compile(pack);
    const next=copy(pack);
    if(next.schema>=2)return next;
    next.schema=2;
    for(const owner of [next,...next.mods])for(const m of owner.modes)m.events=[];
    compile(next);
    return next;
  }
  function workshopDefaults(){
    const p=upgrade(defaults());
    p.mods.push({id:'festival',name:'Signal Festival',enabled:false,requires:[],
      items:[
        {id:'twin-cell',name:'Twin Cell',effect:'battery',power:24,range:0},
        {id:'arc-step',name:'Arc Step',effect:'shift',power:3,range:0},
        {id:'field-anchor',name:'Field Anchor',effect:'anchor',power:2,range:0}
      ],
      pools:[{id:'festival-cache',name:'Festival cache',entries:[
        {item:'twin-cell',weight:30},{item:'arc-step',weight:25},{item:'field-anchor',weight:20},{item:'prism',weight:25}
      ]}],
      modes:[{id:'signal-festival',name:'Signal Festival',goal:'relay',pool:'festival-cache',rounds:36,zoneEvery:6,zoneLoss:16,respawn:0,points:14,
        events:[{round:5,type:'resupply',amount:6},{round:9,type:'charge-wave',amount:20},{round:12,type:'relay-bonus',amount:3},{round:15,type:'shield-wave',amount:20}]}],
      maps:[]
    });
    compile(p);return p;
  }
  function upgradeCreative(pack){
    const next=upgrade(pack);
    if(next.schema===3)return next;
    next.schema=3;
    for(const owner of [next,...next.mods])for(const i of owner.items)i.uses=1;
    compile(next);return next;
  }
  function creativeDefaults(){
    const p=upgradeCreative(workshopDefaults());
    p.mods.push({id:'foundry',name:'Creative Foundry',enabled:false,requires:[],
      items:[
        {id:'cache-link',name:'Cache Link',effect:'link',power:3,range:0,uses:2},
        {id:'dual-coil',name:'Dual Coil',effect:'battery',power:18,range:0,uses:2},
        {id:'phase-sling',name:'Phase Sling',effect:'shift',power:3,range:0,uses:3},
        {id:'field-sleeve',name:'Field Sleeve',effect:'anchor',power:2,range:0,uses:2},
        {id:'glow-ring',name:'Glow Ring',effect:'pulse',power:22,range:3,uses:2},
        {id:'reserve-shell',name:'Reserve Shell',effect:'shield',power:18,range:0,uses:2}
      ],
      pools:[
        {id:'courier-stock',name:'Courier stock',entries:[{item:'cache-link',weight:25},{item:'phase-sling',weight:35},{item:'dual-coil',weight:25},{item:'reserve-shell',weight:15}]},
        {id:'control-stock',name:'Control stock',entries:[{item:'glow-ring',weight:30},{item:'reserve-shell',weight:25},{item:'dual-coil',weight:20},{item:'field-sleeve',weight:15},{item:'cache-link',weight:10}]},
        {id:'foundry-stock',name:'Foundry stock',entries:[{item:'phase-sling',weight:25},{item:'glow-ring',weight:25},{item:'field-sleeve',weight:20},{item:'dual-coil',weight:15},{item:'cache-link',weight:15}]}
      ],
      modes:[
        {id:'packet-pursuit',name:'Packet Pursuit',goal:'courier',pool:'courier-stock',rounds:50,zoneEvery:10,zoneLoss:7,respawn:5,points:3,events:[{round:10,type:'resupply',amount:4},{round:20,type:'charge-wave',amount:15}]},
        {id:'relay-dominion',name:'Relay Dominion',goal:'control',pool:'control-stock',rounds:42,zoneEvery:9,zoneLoss:10,respawn:5,points:18,events:[{round:8,type:'shield-wave',amount:15},{round:16,type:'resupply',amount:5}]},
        {id:'foundry-flash',name:'Foundry Flash',goal:'survivor',pool:'foundry-stock',rounds:30,zoneEvery:4,zoneLoss:16,respawn:4,points:12,events:[{round:7,type:'charge-wave',amount:15},{round:14,type:'resupply',amount:6}]}
      ],
      maps:[
        {id:'prism-works',name:'Prism Works',rows:['..L.....L..','.P.......S.','...#...#...','..C..B..L..','....T......','..L..B..L..','......T....','..L..B..C..','...#...#...','.S.......P.','..L.....L..']},
        {id:'neon-switchyard',name:'Neon Switchyard',rows:['..L...L..','.C.....P.','..#...#..','...TB....','L..B.B..L','....T....','..#...#..','.P.....S.','..L...L..']},
        {id:'copper-arcade',name:'Copper Arcade',rows:['..L.....L..','..S.....P..','....#......','..C..B..L..','.....T.....','L....B....L','.....T.....','..L..B..C..','......#....','..P.....S..','..L.....L..']}
      ]
    });
    compile(p);return p;
  }
  function parse(text) {
    if (typeof text !== 'string' || text.length > 128*1024) fail('pack exceeds 128 KiB text limit');
    const pack=JSON.parse(text); compile(pack); return pack;
  }
  return {defaults,workshopDefaults,creativeDefaults,upgrade,upgradeCreative,compatible,compile,parse,copy};
});
