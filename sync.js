// The encrypted base records the last common version of this browser and the server.
const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
function mergeDiary(base,local,remote,preferLocal=false){
  function choose(old,left,right){
    if(same(left,right)||same(right,old))return left;
    if(same(left,old))return right;
    if(preferLocal)return left;
    throw Error('Two devices edited the same record. Resolve the conflict using Resolve conflicting edits.');
  }
  const merged=structuredClone(remote);
  if(base.readBlocks||local.readBlocks||remote.readBlocks){
    merged.readBlocks={};
    for(const id of new Set([...Object.keys(local.readBlocks||{}),...Object.keys(remote.readBlocks||{})])){
      if(choose(base.readBlocks?.[id],local.readBlocks?.[id],remote.readBlocks?.[id]))merged.readBlocks[id]=true;
    }
  }
  for(const collection of ['activities','entries','cards']){
    const maps=[base,local,remote].map(d=>new Map(d[collection].map(x=>[x.id,x])));
    merged[collection]=[];
    for(const id of new Set([...maps[2].keys(),...maps[1].keys()])){
      const value=choose(...maps.map(m=>m.get(id)));
      if(value)merged[collection].push(value);
    }
  }
  merged.notes={};
  for(const date of new Set([...Object.keys(local.notes),...Object.keys(remote.notes)])){
    const note=choose(base.notes[date],local.notes[date],remote.notes[date]);
    if(note!==undefined)merged.notes[date]=note;
  }
  const preferences={};
  if(local.streakDays || remote.streakDays || base.streakDays){
    merged.streakDays={};
    for(const date of new Set([...Object.keys(local.streakDays||{}),...Object.keys(remote.streakDays||{})])){
      if(choose(base.streakDays?.[date],local.streakDays?.[date],remote.streakDays?.[date]))merged.streakDays[date]=true;
    }
  }
  for(const field of ['theme','fontSize','showStreak','showActivities']){
    const prior=base.preferences?.[field];
    const here=local.preferences?.[field];
    const there=remote.preferences?.[field];
    const value=here===prior?there:here;
    if(value!==undefined)preferences[field]=value;
  }
  if(Object.keys(preferences).length)merged.preferences=preferences;
  merged.timer=choose(base.timer,local.timer,remote.timer);
  const open=merged.entries.filter(e=>e.end===null).sort((a,b)=>a.start-b.start);
  if(open.length>1){
    if(!preferLocal)throw Error('Two devices started timers. Resolve the conflict using Resolve conflicting edits.');
    open.slice(0,-1).forEach((e,i)=>{e.end=open[i+1].start});
    const last=open.at(-1);merged.timer={id:last.session,activity:last.activity};
  }
  return merged;
}
let inFlight, readingSync, needsSync=false, syncMessage='Connecting…';
function queueReadingSync(){
  // Commit locally on each tap and combine rapid taps into a single upload.
  clearTimeout(readingSync);
  readingSync=setTimeout(()=>synchronize(),5000);
  if(syncMessage!=='Sync conflict')syncStatus('Syncing…');
}
function syncStatus(text){
  if(readingSync&&text==='Synced')text='Syncing…';
  syncMessage=text;
  const reading=document.querySelector('#readingSync');
  if(reading)reading.textContent=text;
  const status=document.querySelector('#sync');
  const state=text==='Synced'?'done':text==='Syncing…'?'busy':'warning';
  const icons={
    done:'<circle cx="12" cy="12" r="9"/><path d="m7.5 12 3 3 6-6"/>',
    busy:'<path d="M3 10a9 9 0 0 1 16-4l2 3m0-6v6h-6M21 14a9 9 0 0 1-16 4l-2-3m0 6v-6h6"/>',
    warning:'<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 3v.2"/>'
  };
  status.dataset.state=state;
  status.title=text;
  status.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+icons[state]+'</svg><span></span>';
  status.lastElementChild.textContent=text;
}
let bridgePromise;
function ownerBridge(){
  if(bridgePromise)return bridgePromise;
  bridgePromise=new Promise((resolve,reject)=>{
    const frame=document.createElement('iframe'),nonce=crypto.randomUUID(),pending=new Map();
    let sender,origin;
    frame.hidden=true;
    function receive(e){
      if(e.data?.nonce!==nonce || !/^https:\/\/[a-z0-9.-]+\.googleusercontent\.com$/.test(e.origin))return;
      if(!sender && e.data.ready){
        sender=e.source;origin=e.origin;clearTimeout(deadline);
        resolve((action,fields)=>new Promise((ok,fail)=>{
          const id=crypto.randomUUID();
          const timeout=setTimeout(()=>{pending.delete(id);fail(Error('Google sync timed out.'))},25000);
          pending.set(id,r=>{clearTimeout(timeout);r.error?fail(Error(r.error)):ok(r)});
          sender.postMessage({nonce,id,action,...fields},origin);
        }));
      }else if(e.source===sender && pending.has(e.data.id)){
        pending.get(e.data.id)(e.data.result);pending.delete(e.data.id);
      }
    }
    const deadline=setTimeout(()=>{window.removeEventListener('message',receive);frame.remove();bridgePromise=null;reject(Error('Google sign-in required for sync.'))},12000);
    window.addEventListener('message',receive);frame.src=ADMIN_URL+'?bridge='+nonce;document.body.append(frame);
  });
  return bridgePromise;
}
async function rpc(action,fields={}){
  if(!CLOUD_URL)return (await ownerBridge())(action,fields);
  const response=await fetch(CLOUD_URL,{method:'POST',body:JSON.stringify({action,token,...fields}),credentials:'omit',signal:AbortSignal.timeout(65000)});
  if(!response.ok)throw Error('Google sync is unavailable.');
  const result=await response.json();if(result.error)throw Error(result.error);return result;
}
async function syncOnce(preferLocal){
  const baseKey=storage+'.base';
  const savedBase=JSON.parse(localStorage.getItem(baseKey)||'null');
  const state=await rpc('info');
  if(savedBase?.rev===state.rev && savedBase.raw===localStorage.getItem(storage)){
    if(state.googleEnabled && state.googleRevision!==state.rev){
      await rpc('project',{rev:state.rev,diary:await openVault(savedBase.raw)});
    }
    syncStatus(state.googleEnabled?'Synced':'Diary synced · Google setup pending');return;
  }
  const remote=await rpc('read');
  const right=remote.data?await openVault(remote.data):fresh();
  const base=savedBase?.raw?await openVault(savedBase.raw):fresh();
  const latest=localStorage.getItem(storage);
  const left=latest?await openVault(latest):fresh();
  const merged=mergeDiary(base,left,right,preferLocal);
  const changed=!same(merged,right);
  const raw=changed||!remote.data?await seal(merged):remote.data;
  const rev=changed?(await rpc('save',{rev:remote.rev,data:raw})).rev:remote.rev;
  await navigator.locks.request(storage,async()=>{
    const now=localStorage.getItem(storage);
    let next=merged,nextRaw=raw;
    if(now!==latest){
      next=mergeDiary(left,await openVault(now),merged,preferLocal);
      nextRaw=await seal(next);needsSync=true;
    }
    localStorage.setItem(storage,nextRaw);
    localStorage.setItem(baseKey,JSON.stringify({rev,raw}));
    const redraw=!same(data,next);
    snapshot=nextRaw;data=next;
    if(!activity(selected))selected=data.activities[0].id;
    if(data.timer)selected=data.timer.activity;
    if(redraw)render();
  });
  if(state.googleEnabled && state.googleRevision!==rev)await rpc('project',{rev,diary:merged});
  syncStatus(needsSync?'Syncing…':state.googleEnabled?'Synced':'Diary synced · Google setup pending');
}
function synchronize(preferLocal=false){
  if(!data)return;
  clearTimeout(readingSync);readingSync=null;
  if(inFlight){needsSync=true;return inFlight}
  syncStatus('Syncing…');
  inFlight=navigator.locks.request(storage+'.sync',()=>syncOnce(preferLocal)).catch(err=>{
    const conflict=/conflict|Two devices/.test(err.message);
    syncStatus(conflict?'Sync conflict':'Saved on device · retry');
    if(conflict){render();tell(err.message)}
  }).finally(()=>{inFlight=null;if(needsSync){needsSync=false;void synchronize()}});
  return inFlight;
}
window.addEventListener('online',()=>synchronize());
document.addEventListener('visibilitychange',()=>{if(!document.hidden||readingSync)synchronize()});
setInterval(()=>{if(!document.hidden&&!inFlight)synchronize()},30000);
