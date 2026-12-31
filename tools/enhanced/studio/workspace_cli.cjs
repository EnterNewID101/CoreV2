#!/usr/bin/env node
'use strict';
// Read-only inspection of original content workspace metadata and optional owned files.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const M=require('./model.js');
const MAX_JSON=2000000;
function readWorkspace(file){
  if(fs.statSync(file).size>MAX_JSON)throw Error('Workspace JSON exceeds 2 MB');
  return JSON.parse(fs.readFileSync(file,'utf8'));
}
function safeFile(root,modId,relative){
  if(!M.identifier(modId)||!M.portablePath(relative))throw Error('Unsafe asset path');
  const base=fs.realpathSync(root);
  let file=base;
  for(const part of [modId,...relative.split('/')]){
    file=path.join(file,part);
    if(fs.lstatSync(file).isSymbolicLink())throw Error('Symlink or junction not allowed');
  }
  const result=fs.realpathSync(file);
  const relativeToRoot=path.relative(base,result);
  if(relativeToRoot.startsWith('..'+path.sep)||path.isAbsolute(relativeToRoot)||relativeToRoot==='..')throw Error('Path escapes asset root');
  if(!fs.statSync(result).isFile())throw Error('Asset is not a regular file');
  return result;
}
async function verifyAssets(ws,root){
  const result=[];
  for(const mod of ws.mods)for(const asset of mod.assets){
    try{
      const file=safeFile(root,mod.id,asset.path);
      if(fs.statSync(file).size!==asset.bytes)throw Error('File length differs');
      const hash=crypto.createHash('sha256');
      let size=0;
      for await(const chunk of fs.createReadStream(file)){
        size+=chunk.length;if(size>asset.bytes||size>M.MAX_ASSET_BYTES)throw Error('File changed or exceeds declared size');
        hash.update(chunk);
      }
      if(size!==asset.bytes||hash.digest('hex')!==asset.sha256)throw Error('Checksum differs');
      result.push({mod:mod.id,path:asset.path,valid:true});
    }catch(e){result.push({mod:mod.id,path:asset.path,valid:false,message:e.message});}
  }
  return result;
}
function orderedPlan(ws,result){
  if(!result.valid)throw Error('Fix workspace errors before generating a plan');
  const mods=new Map(ws.mods.map(m=>[m.id,m]));
  return {schema:1,loadOrder:result.order.map(id=>mods.get(id)),lootPools:ws.lootPools,aiProfiles:ws.aiProfiles};
}
async function main(args){
  const [command,file,...rest]=args;
  if(!file||!['validate','plan','verify-assets'].includes(command)||
     (command==='verify-assets'?rest.length!==1:rest.length!==0)){
    console.error('Usage: node workspace_cli.cjs validate|plan <workspace.json>\n       node workspace_cli.cjs verify-assets <workspace.json> <asset-root>');
    return 1;
  }
  try{
    const ws=readWorkspace(file), result=M.inspect(ws);
    if(!result.valid){console.log(JSON.stringify(result,null,2));return 1;}
    if(command==='plan')console.log(JSON.stringify(orderedPlan(ws,result),null,2));
    else if(command==='verify-assets'){const assets=await verifyAssets(ws,rest[0]);const valid=assets.every(a=>a.valid);console.log(JSON.stringify({valid,assets},null,2));return valid?0:1;}
    else console.log(JSON.stringify(result,null,2));
    return 0;
  }catch(e){console.error(e.message);return 1;}
}
module.exports={readWorkspace,safeFile,verifyAssets,orderedPlan,main};
if(require.main===module)main(process.argv.slice(2)).then(code=>{process.exitCode=code;});
