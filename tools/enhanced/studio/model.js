/* Standalone original content workspace model. Browser and Node compatible. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.StudioModel = api;
})(globalThis, function () {
  'use strict';
  const ID = /^[a-z][a-z0-9_-]{0,63}$/;
  const VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
  const SHA = /^[a-f0-9]{64}$/;
  const TRAITS = ['curiosity', 'resourcefulness', 'teamwork', 'caution'];
  const RESERVED = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
  const MAX_GROUPS = 100;
  const MAX_ENTRIES = 1000;
  const MAX_ASSET_BYTES = 100 * 1024 * 1024;
  const OWNED_EXT = /\.(png|jpg|jpeg|webp|svg|wav|ogg|mp3|glb|gltf|obj|txt|json|pak)$/i;

  function integer(v, min, max) { return Number.isInteger(v) && v >= min && v <= max; }
  function object(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function identifier(v) { return typeof v === 'string' && ID.test(v); }
  function version(v) { return typeof v === 'string' && VERSION.test(v); }
  function portablePath(v) {
    return typeof v === 'string' && v.length <= 512 && v.length > 0 && v.split('/').every(p =>
      /^[A-Za-z0-9_.-]{1,100}$/.test(p) && p !== '.' && p !== '..' && !p.endsWith('.') &&
      !RESERVED.test(p.split('.')[0]));
  }
  function keysOnly(v, expected) { return object(v) && Object.keys(v).length === expected.length && expected.every(k => Object.prototype.hasOwnProperty.call(v,k)); }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function lootErrors(pool) {
    const errors = [];
    if (!keysOnly(pool, ['schema','id','entries']) || pool.schema !== 1 || !identifier(pool.id) || !Array.isArray(pool.entries)) return ['Invalid loot profile structure'];
    if (!pool.entries.length || pool.entries.length > MAX_ENTRIES) errors.push('Loot pool must have 1–1000 entries');
    const seen = new Set();
    for (const [i, e] of pool.entries.entries()) {
      if (!keysOnly(e, ['id','weight','min_quantity','max_quantity'])) { errors.push('Entry ' + (i+1) + ': invalid structure'); continue; }
      const label = identifier(e.id) ? e.id : 'entry ' + (i+1);
      if (!identifier(e.id)) errors.push(label + ': invalid item ID');
      if (seen.has(e.id)) errors.push(label + ': duplicate item ID');
      seen.add(e.id);
      if (!integer(e.weight, 1, 1000000)) errors.push(label + ': weight must be an integer 1–1000000');
      if (!integer(e.min_quantity, 1, 1000) || !integer(e.max_quantity, e.min_quantity, 1000)) errors.push(label + ': invalid quantity range');
    }
    return errors;
  }

  function aiErrors(profile) {
    if (!keysOnly(profile, ['id', ...TRAITS]) || !identifier(profile.id)) return ['Invalid AI profile structure'];
    return TRAITS.filter(t => !integer(profile[t], 0, 100)).map(t => t + ' must be an integer 0–100');
  }

  function inspect(ws) {
    const errors = [], conflicts = [], order = [];
    const issue = (area, message) => errors.push({area,message});
    if (!keysOnly(ws, ['schema','lootPools','aiProfiles','mods']) || ws.schema !== 1 ||
        !['lootPools','aiProfiles','mods'].every(k => Array.isArray(ws[k]) && ws[k].length <= MAX_GROUPS)) {
      issue('workspace', 'Expected workspace schema 1 and up to 100 profiles/mods of each kind');
      return {errors, conflicts, order, valid:false};
    }
    const pools = new Set(), ai = new Set(), mods = new Map();
    for (const [index,p] of ws.lootPools.entries()) {
      const label = 'loot ' + (identifier(p?.id) ? p.id : index+1);
      for (const err of lootErrors(p)) issue(label,err);
      if (identifier(p?.id)) { if (pools.has(p.id)) issue(label,'Duplicate profile ID'); pools.add(p.id); }
    }
    for (const [index,p] of ws.aiProfiles.entries()) {
      const label = 'AI ' + (identifier(p?.id) ? p.id : index+1);
      for (const err of aiErrors(p)) issue(label,err);
      if (identifier(p?.id)) { if (ai.has(p.id)) issue(label,'Duplicate profile ID'); ai.add(p.id); }
    }
    const owners = new Map();
    function claim(key, modId) {
      const old = owners.get(key);
      if (old && old !== modId) conflicts.push({resource:key, owners:[old,modId]});
      else owners.set(key, modId);
    }
    for (const [index,m] of ws.mods.entries()) {
      const label = 'mod ' + (identifier(m?.id) ? m.id : index+1);
      if (!keysOnly(m,['id','version','dependencies','lootPools','aiProfiles','assets']) ||
          !identifier(m.id) || !version(m.version) ||
          !['dependencies','lootPools','aiProfiles','assets'].every(k => Array.isArray(m[k]) && m[k].length <= MAX_ENTRIES)) {
        issue(label,'Invalid mod manifest structure, ID or version'); continue;
      }
      if (mods.has(m.id)) issue(label,'Duplicate mod ID');
      else mods.set(m.id,m);
      for (const [key,available,prefix] of [['lootPools',pools,'loot'],['aiProfiles',ai,'AI']]) {
        const seen = new Set();
        for (const p of m[key]) {
          if (!identifier(p) || !available.has(p)) { issue(label,'Unknown ' + prefix + ' profile: ' + String(p)); continue; }
          if (seen.has(p)) issue(label,'Duplicate profile reference: ' + p);
          seen.add(p); claim(prefix + ':' + p,m.id);
        }
      }
      const paths = new Set();
      for (const [i,a] of m.assets.entries()) {
        if (!keysOnly(a,['path','sha256','bytes']) || !portablePath(a.path) || !OWNED_EXT.test(a.path) ||
            typeof a.sha256 !== 'string' || !SHA.test(a.sha256) || !integer(a.bytes,0,MAX_ASSET_BYTES)) {
          issue(label,'Invalid asset metadata #' + (i+1)); continue;
        }
        const key = a.path.toLowerCase();
        if (paths.has(key)) issue(label,'Duplicate asset path: ' + a.path);
        paths.add(key); claim('asset:' + key,m.id);
      }
    }
    const graph = new Map();
    for (const [id,m] of mods) {
      const seen = new Set(); graph.set(id,[]);
      for (const d of m.dependencies) {
        if (!keysOnly(d,['id','version']) || !identifier(d.id) || !version(d.version)) { issue('mod '+id,'Invalid dependency; use exact ID and x.y.z version'); continue; }
        if (seen.has(d.id)) { issue('mod '+id,'Duplicate dependency: '+d.id); continue; }
        seen.add(d.id);
        const other=mods.get(d.id);
        if (!other) { issue('mod '+id,'Missing dependency: '+d.id+' @ '+d.version); continue; }
        if (other.version !== d.version) issue('mod '+id,'Version mismatch: '+d.id+' requires '+d.version+', found '+other.version);
        graph.get(id).push(d.id);
      }
    }
    const active = new Set(), done = new Set(), stack = [];
    function visit(id) {
      if (done.has(id)) return;
      if (active.has(id)) { issue('dependencies', 'Cycle: '+[...stack.slice(stack.indexOf(id)), id].join(' → ')); return; }
      active.add(id); stack.push(id);
      for (const dep of graph.get(id) || []) visit(dep);
      stack.pop(); active.delete(id); done.add(id); order.push(id);
    }
    for (const id of [...mods.keys()].sort()) visit(id);
    for (const c of conflicts) issue('conflict',c.resource+' claimed by '+c.owners.join(' and '));
    return {errors,conflicts,order:errors.length ? [] : order,valid:errors.length===0};
  }

  // Stable, seeded browser preview; intentionally independent of Python's PRNG.
  function seeded(seed) {
    let state=seed>>>0;
    return function() {
      state=(Math.imul(1664525,state)+1013904223)>>>0;
      return state/4294967296;
    };
  }
  function previewLoot(pool, rolls=1000, seed=1) {
    const errors=lootErrors(pool);
    if (errors.length || !integer(rolls,1,100000) || !integer(seed,0,4294967295)) throw Error(errors[0] || 'Invalid rolls or seed');
    const random=seeded(seed);
    const total=pool.entries.reduce((sum,e)=>sum+e.weight,0);
    const result=pool.entries.map(e=>({id:e.id,probability:e.weight/total,count:0,quantity:0}));
    const cumulative=[]; let sum=0;
    for (const e of pool.entries) { sum+=e.weight; cumulative.push(sum); }
    for (let n=0;n<rolls;n++) {
      const pick=random()*total;
      let lo=0, hi=cumulative.length-1;
      while(lo<hi) { const mid=(lo+hi)>>1; if(pick<cumulative[mid]) hi=mid; else lo=mid+1; }
      const e=pool.entries[lo]; result[lo].count++; result[lo].quantity+=e.min_quantity+Math.floor(random()*(e.max_quantity-e.min_quantity+1));
    }
    return result;
  }
  function previewAI(profile, state) {
    const errors=aiErrors(profile);
    if (errors.length || !keysOnly(state,['energy','supplies','teamNeed','objective']) ||
        !Object.values(state).every(v=>integer(v,0,100))) throw Error(errors[0] || 'Invalid scenario');
    const scores=[
      {action:'Explore', score:profile.curiosity*(1-state.objective/100)*state.energy/100},
      {action:'Gather supplies', score:profile.resourcefulness*(1-state.supplies/100)},
      {action:'Assist teammate', score:profile.teamwork*state.teamNeed/100},
      {action:'Rest and recover', score:profile.caution*(1-state.energy/100)},
      {action:'Pursue objective', score:(0.5*profile.curiosity+0.5*profile.teamwork)*state.objective/100*state.energy/100},
    ];
    return scores.sort((a,b)=>b.score-a.score || a.action.localeCompare(b.action)).map(x=>({action:x.action,score:Math.round(x.score*10)/10}));
  }
  function createSample() {
    return {schema:1,lootPools:[
      {schema:1,id:'expedition_supply',entries:[{id:'salvage_cell',weight:45,min_quantity:2,max_quantity:5},{id:'repair_kit',weight:30,min_quantity:1,max_quantity:2},{id:'signal_crystal',weight:15,min_quantity:1,max_quantity:1},{id:'survey_module',weight:10,min_quantity:1,max_quantity:1}]},
      {schema:1,id:'remote_research',entries:[{id:'survey_module',weight:50,min_quantity:1,max_quantity:2},{id:'signal_crystal',weight:25,min_quantity:1,max_quantity:1},{id:'research_sample',weight:25,min_quantity:2,max_quantity:4}]},
    ],aiProfiles:[
      {id:'scout',curiosity:90,resourcefulness:55,teamwork:50,caution:35},
      {id:'support',curiosity:45,resourcefulness:70,teamwork:95,caution:70},
    ],mods:[
      {id:'expedition_content',version:'1.0.0',dependencies:[],lootPools:['expedition_supply'],aiProfiles:['scout'],assets:[]},
      {id:'research_extension',version:'1.0.0',dependencies:[{id:'expedition_content',version:'1.0.0'}],lootPools:['remote_research'],aiProfiles:['support'],assets:[]},
    ]};
  }
  return {ID,VERSION,TRAITS,MAX_GROUPS,MAX_ENTRIES,MAX_ASSET_BYTES,OWNED_EXT,portablePath,identifier,lootErrors,aiErrors,inspect,previewLoot,previewAI,createSample,clone};
});
