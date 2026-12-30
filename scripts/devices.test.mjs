import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const app=read('app.js').split('const settingsMenu=')[0];
const sync=read('sync.js');
const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
const cloud={rev:0,googleEnabled:true,googleRevision:0};
let racing=false,projected;
async function server(action,args){
  if(action==='save'){
    if(racing){racing=false;cloud.rev++}
    if(args.rev!==cloud.rev)throw Error('Cloud copy changed. Retry sync.');
    cloud.data=args.data;cloud.rev++;
  }
  if(action==='project'){cloud.googleRevision=args.rev;projected=args.diary}
  return {...cloud};
}
function device(){
  const cache=new Map();
  const status={dataset:{},lastElementChild:{}};
  const context={structuredClone,crypto,key,TextEncoder,TextDecoder,btoa,atob,server,
    setTimeout,clearTimeout,setInterval(){},render(){},window:{addEventListener(){}},
    document:{addEventListener(){},querySelector:s=>s==='#sync'?status:null},
    navigator:{locks:{request:async(name,fn)=>fn()}},
    localStorage:{getItem:k=>cache.get(k)??null,setItem:(k,v)=>cache.set(k,v)}};
  return runInNewContext(app+sync+`
    vault=key;data=fresh();snapshot=null;rpc=server;tell=()=>{};
    ({
      get data(){return data}, get issues(){return pendingConflicts}, get status(){return syncMessage},
      edit:fn=>change(fn,{reading:true}),sync:synchronize,merge:mergeDiary,openVault,
    })
  `,context);
}
const phone=device(),laptop=device();
const tick=(d,key)=>{(d.readBlocks??={})[key]=true};
await laptop.edit(d=>{
  d.cards.push({id:'q',module:'study',q:'Why?',a:'Original',level:1,due:500,reviews:12});
  d.notes.today='Original';
  tick(d,'prior');
});
await laptop.sync();await phone.sync();
await phone.edit(d=>{tick(d,'p');d.cards[0].a='Corrected'});
await laptop.edit(d=>{tick(d,'l');Object.assign(d.cards[0],{level:2,due:700,reviews:13,reviewCounts:{l:1}})});
await Promise.all([laptop.sync(),phone.sync()]);
await laptop.sync();await phone.sync();
for(const client of [laptop,phone]){
  assert.equal(client.status,'Synced');
  assert.equal(client.data.cards[0].a,'Corrected');
  assert.equal(client.data.cards[0].reviews,13);
  assert.equal(Object.keys(client.data.readBlocks).length,3);
}
await phone.edit(d=>{d.notes.today='Phone note';Object.assign(d.cards[0],{due:1000,level:3,reviews:14,reviewCounts:{l:1,p:1}})});
await laptop.edit(d=>{d.notes.today='Laptop note';Object.assign(d.cards[0],{due:900,level:0,reviews:14,reviewCounts:{l:2}})});
await laptop.sync();

assert.equal(await phone.sync(),false);
assert.equal(phone.issues.length,2);
const partial=await phone.openVault(cloud.data);
assert.equal(partial.notes.today,'Laptop note');
assert.equal(partial.cards[0].reviews,15);
assert.equal(partial.cards[0].due,900);
assert.equal(phone.data.cards[0].due,1000);
assert.equal(phone.data.notes.today,'Phone note');
assert.equal(await phone.sync(),false);
const expected=phone.issues;
await laptop.edit(d=>d.notes.today='Newer laptop note');
await laptop.sync();
assert.equal(await phone.sync({expected,choices:['local','cloud']}),false);
assert.equal(phone.issues[0].right,'Newer laptop note');
const choices=phone.issues.map(c=>c.path[0]==='notes'?'local':'cloud');
await phone.sync({expected:phone.issues,choices});
await laptop.sync();
assert.equal(laptop.data.notes.today,'Phone note');
assert.equal(laptop.data.cards[0].due,900);
assert.equal(laptop.data.cards[0].reviews,15);
await phone.edit(d=>d.notes.today='Newer laptop note');
racing=true;await phone.sync();await laptop.sync();
assert.equal(laptop.data.notes.today,'Newer laptop note');
function start(d,id,start){
  d.timer={id,activity:'study',study:true};
  d.entries.push({id,session:id,start,end:null,activity:'study',note:''});
}
await laptop.edit(d=>start(d,'first',100));
await phone.edit(d=>start(d,'second',200));
await phone.sync();await laptop.sync();await phone.sync();
assert.equal(phone.data.entries.find(e=>e.id==='first').end,200);
assert.equal(phone.data.entries.filter(e=>e.end===null).length,1);
assert.equal(phone.data.timer.id,'second');
assert.ok(phone.data.timer.study);
await phone.edit(d=>{d.entries.find(e=>e.id==='second').end=300;d.timer=null});
await phone.sync();await laptop.sync();
assert.equal(laptop.data.timer,null);
assert.equal(projected.entries.length,2);
const fresh=device();await fresh.sync();
assert.equal(fresh.data.cards[0].reviews,15);
assert.equal(Object.keys(fresh.data.readBlocks).length,3);
assert.equal(fresh.data.notes.today,'Newer laptop note');
assert.equal(cloud.googleRevision,cloud.rev);
await fresh.edit(d=>d.notes.today='Local');
await laptop.edit(d=>d.notes.today='Remote');await laptop.sync();
await fresh.sync();
assert.equal(await fresh.sync({expected:fresh.issues,choices:['local']}),true);
await laptop.sync();
assert.equal(laptop.data.notes.today,'Local');
console.log('Device sync, simultaneous writes, review counts, stale choices, and timer handover passed.');

const empty={activities:[],entries:[],cards:[],notes:{},timer:null};
const entry=(id,start,end)=>({id,session:id,start,end,note:'',activity:'study'});
const first={...empty,entries:[entry('x',100,200)]};
const second={...empty,entries:[entry('y',150,225)]};
const plan={};
assert.throws(()=>phone.merge(empty,first,second,plan),/Review/);
assert.equal(plan.conflicts[0].path[0],'timeline');
assert.equal(phone.merge(empty,first,second,{expected:plan.conflicts,choices:['cloud']}).entries[0].id,'y');
const base={...empty,entries:[entry('x',10,null)],timer:{id:'x',activity:'study',study:true}};
const a=structuredClone(base),b=structuredClone(base);
a.entries[0].end=50;b.entries[0].end=80;
start(a,'a',50);start(b,'b',80);
const handover=phone.merge(base,a,b);
assert.equal(handover.timer.id,'b');
assert.equal(handover.entries.find(e=>e.id==='x').end,50);
assert.equal(handover.entries.find(e=>e.id==='a').end,80);
assert.equal(handover.entries.find(e=>e.id==='b').end,null);
assert.equal(handover.timer.study,true);
const writer=device(),reader=device();
await writer.sync();
await writer.edit(d=>{
 d.activities[0].guides=[{id:'gpu'}];
 d.entries.push(entry('disputed',500,null));
 d.timer={id:'disputed',activity:'study'};
});
await writer.sync();await reader.sync();
await reader.edit(d=>{d.entries.at(-1).end=650;d.timer=null});
await reader.sync();
await writer.edit(d=>{
 d.entries.at(-1).end=655;d.timer=null;
 d.cards.push({id:'new-quiz',module:'study',pack:'gpu',kind:'MCQ',testOnly:true});
});
assert.equal(await writer.sync(),false);
assert.equal(writer.issues.length,1);
await reader.sync();
assert.equal(reader.data.cards.at(-1).id,'new-quiz');
assert.equal(reader.data.entries.at(-1).end,650);
assert.equal(writer.data.entries.at(-1).end,655);
assert.equal(await writer.sync(),false);
assert.equal(writer.issues.length,1);

// An empty, newer remote response must never clear a previously synced diary.
const safeClient=device();
await safeClient.sync();
await safeClient.edit(d=>tick(d,'while-away'));
const beforeDrop=structuredClone(safeClient.data),originalCloud={...cloud};
cloud.rev++;cloud.data='';
assert.equal(await safeClient.sync(),false);
assert.deepEqual(structuredClone(safeClient.data),beforeDrop);
assert.equal(cloud.data,'');
Object.assign(cloud,originalCloud);
assert.equal(await safeClient.sync(),true);
assert.ok((await safeClient.openVault(cloud.data)).readBlocks['while-away']);
