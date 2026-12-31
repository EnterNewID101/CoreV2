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
  function item(v) {
    record(v, ['id','name','effect','power','range'], 'item');
    id(v.id, 'item'); name(v.name, v.id);
    if (!Object.hasOwn(itemEffects, v.effect)) fail(v.id + ': unknown effect');
    integer(v.power, ...itemEffects[v.effect], v.id + ' power');
    integer(v.range, v.effect === 'pulse' ? 1 : 0, v.effect === 'pulse' ? 4 : 0, v.id + ' range');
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
  function mode(v) {
    record(v, ['id','name','goal','pool','rounds','zoneEvery','zoneLoss','respawn','points'], 'mode');
    id(v.id, 'mode'); name(v.name, v.id); id(v.pool, 'mode pool');
    if (!['survivor','relay','teams'].includes(v.goal)) fail(v.id + ': invalid goal');
    integer(v.rounds, 8, 120, 'rounds'); integer(v.zoneEvery, 2, 120, 'zoneEvery');
    integer(v.zoneLoss, 1, 40, 'zoneLoss'); integer(v.respawn, 0, 20, 'respawn');
    integer(v.points, 3, 60, 'points');
  }
  function map(v) {
    record(v, ['id','name','rows'], 'map'); id(v.id, 'map'); name(v.name, v.id);
    array(v.rows, 19, v.id, 7);
    const w = typeof v.rows[0] === 'string' ? v.rows[0].length : 0;
    if (w < 7 || w > 19 || w % 2 === 0 || v.rows.length % 2 === 0) fail(v.id + ': grid must have odd dimensions 7..19');
    if (v.rows.some(r => typeof r !== 'string' || r.length !== w || !/^[.#LB]+$/.test(r))) fail(v.id + ': invalid grid');
    const cells = v.rows.join('');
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
  function collection(v, where) {
    for (const [key, check] of Object.entries(kinds)) {
      array(v[key], 64, where + ' ' + key).forEach(check);
      unique(v[key].map(x => x.id), where + ' ' + key);
    }
  }
  function compile(pack) {
    record(pack, ['schema','name','items','pools','modes','maps','mods'], 'pack');
    if (pack.schema !== 1) fail('unsupported pack schema');
    name(pack.name, 'pack'); collection(pack, 'pack');
    array(pack.mods, 24, 'mods').forEach(m => {
      record(m, ['id','name','enabled','requires','items','pools','modes','maps'], 'mod');
      id(m.id, 'mod'); name(m.name, m.id);
      if (typeof m.enabled !== 'boolean') fail(m.id + ': enabled must be boolean');
      array(m.requires, 24, m.id).forEach(r=>id(r,'dependency'));
      unique(m.requires, m.id); collection(m,m.id);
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
    collection(merged,'resolved pack');
    for (const k of Object.keys(kinds)) if (!merged[k].length) fail('missing '+k);
    const refs=Object.fromEntries(Object.keys(kinds).map(k=>[k,new Set(merged[k].map(v=>v.id))]));
    for(const p of merged.pools)for(const e of p.entries)if(!refs.items.has(e.item))fail(p.id+': unknown item '+e.item);
    for(const m of merged.modes)if(!refs.pools.has(m.pool))fail(m.id+': unknown pool '+m.pool);
    return copy({...merged,name:pack.name,modOrder:order});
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
  function parse(text) {
    if (typeof text !== 'string' || text.length > 128*1024) fail('pack exceeds 128 KiB text limit');
    const pack=JSON.parse(text); compile(pack); return pack;
  }
  return {defaults,compile,parse,copy};
});
