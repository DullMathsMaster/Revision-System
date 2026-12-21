import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const app=read('app.js').split('const settingsMenu=')[0];
const sync=read('sync.js').split('let inFlight')[0];
runInNewContext(app+sync+`
data=fresh();moduleId='study';
const a={topic:'First',title:'First',source:'A',blocks:[{body:'Text'},[['one'],['two']]]};
const b={topic:'Second',title:'Second',source:'B',blocks:[{body:'Text'}]};
const g={id:'intro',title:'Intro',sections:[a,b]};
selectPack(g.id);
const id=readingId(g,a,a.blocks[0],0);
assert.notEqual(id,readingId(g,a,a.blocks[0],1));
assert.notEqual(id,readingId(g,a,{body:'Revised'},0));
assert.notEqual(id,readingId(g,b,b.blocks[0],0));
assert.ok(studyNotes(g).includes('0 / 3 read'));
data.readBlocks={[id]:true};
assert.match(studyNotes(g),/33%/);
study.topic='First';
assert.match(studyNotes(g),/50%/);
data.readBlocks[readingId(g,a,a.blocks[1],0)]=true;
assert.match(studyNotes(g),/100%/);
const left=structuredClone(data),right=structuredClone(data);
delete left.readBlocks[id];
right.readBlocks.other=true;
const merged=mergeDiary(data,left,right);
assert.equal(merged.readBlocks[id],undefined);
assert.equal(merged.readBlocks.other,true);
assert.equal(Object.keys(merged.readBlocks).length,2);
`,{assert,structuredClone,TextEncoder,window:{addEventListener(){}}});

// Exercise the production encrypted sync path with a disposable remote and empty device caches.
const cache=new Map();
const status={dataset:{},lastElementChild:{}};
await runInNewContext(app+read('sync.js')+`
(async()=>{
  const remote={rev:0,googleEnabled:true,googleRevision:0};
  rpc=async(action,fields)=>{
    if(action==='save'){
      assert.equal(fields.rev,remote.rev);
      remote.data=fields.data;remote.rev++;
    }
    if(action==='project')remote.googleRevision=fields.rev;
    return {...remote};
  };
  vault=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  function emptyDevice(){localStorage.clear();snapshot=null;data=fresh()}
  emptyDevice();
  await change(d=>{d.readBlocks={one:true,two:true}},{reading:true});
  assert.equal(syncMessage,'Syncing…');
  await synchronize();
  assert.equal(syncMessage,'Synced');
  emptyDevice();
  await synchronize();
  assert.equal(data.readBlocks.one,true);
  await change(d=>{delete d.readBlocks.one},{reading:true});
  await synchronize();
  emptyDevice();
  await synchronize();
  assert.equal(data.readBlocks.one,undefined);
  assert.equal(data.readBlocks.two,true);
  assert.equal(remote.rev,2);
  assert.equal(remote.googleRevision,remote.rev);
})();
`,{
  assert,crypto,TextEncoder,TextDecoder,btoa,atob,structuredClone,clearTimeout,setTimeout,
  window:{addEventListener(){}},document:{addEventListener(){},querySelector:s=>s==='#sync'?status:null},
  navigator:{locks:{request:async(key,fn)=>fn()}},render(){},setInterval(){},
  localStorage:{getItem:k=>cache.get(k)??null,setItem:(k,v)=>cache.set(k,v),clear:()=>cache.clear()}
});
