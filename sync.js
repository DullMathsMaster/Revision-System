// Three-way merge. Only a choice made against these exact versions can resolve a dispute.
function same(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
}
function mergeDiary(base,local,remote,plan={}){
  const conflicts=[],merged=structuredClone(remote);
  function dispute(path,label,left,right){
    const index=conflicts.length;
    conflicts.push({path,label,left,right});
    return plan.choices?.[index]==='local'?left:right;
  }
  function choose(old,left,right,path,label){
    if(same(left,right)||same(right,old))return left;
    if(same(left,old))return right;
    if(plan.keepBase)return old;
    return dispute(path,label,left,right);
  }
  const ids=(...objects)=>new Set(objects.flatMap(o=>Object.keys(o||{})));
  for(const name of ['readBlocks','streakDays','notes','preferences','testItems','testAttempts']){
    if(!base[name]&&!local[name]&&!remote[name])continue;
    const result={};
    for(const key of ids(local[name],remote[name])){
      const value=choose(base[name]?.[key],local[name]?.[key],remote[name]?.[key],[name,key],
        (name==='notes'?'Daily reflection · ':'Setting · ')+key);
      if(value!==undefined)result[key]=value;
    }
    merged[name]=result;
  }
  const timers=[local,remote].map(d=>d.entries.find(e=>e.end===null));
  const competing=timers.every(Boolean)&&timers[0].id!==timers[1].id;
  const labelFor=(name,row)=>name==='cards'?'Card · '+row.q:name==='activities'?'Activity · '+row.name:
    'Time entry · '+new Date(row.start).toLocaleString();
  for(const name of ['activities','entries','cards']){
    const maps=[base,local,remote].map(d=>new Map(d[name].map(x=>[x.id,x])));
    merged[name]=[];
    for(const id of new Set([...maps[2].keys(),...maps[1].keys()])){
      const [old,left,right]=maps.map(m=>m.get(id));
      const label=labelFor(name,left||right);
      let row;
      if(!old||!left||!right||same(left,old)||same(right,old)){
        row=choose(old,left,right,[name,id],label);
      }else{
        row={id};
        for(const key of ids(left,right)){
          if(key==='id'||(name==='cards'&&['level','due','reviews','reviewCounts'].includes(key)))continue;
          if(name==='entries'&&['start','end'].includes(key)&&old.end!==null)continue;
          if(name==='entries'&&key==='end'&&old.end===null&&competing&&left.end!=null&&right.end!=null){
            row.end=Math.min(left.end,right.end);continue;
          }
          const value=choose(old[key],left[key],right[key],[name,id,key],label+' · '+key);
          if(value!==undefined)row[key]=value;
        }
        if(name==='entries'&&old.end!==null){
          const interval=e=>({start:e.start,end:e.end});
          Object.assign(row,choose(interval(old),interval(left),interval(right),[name,id,'interval'],label+' · time'));
        }
        if(name==='cards'){
          // Per-browser monotonic counts make replay after a lost response idempotent.
          const counts={};
          for(const k of ids(left.reviewCounts,right.reviewCounts))
            counts[k]=Math.max(left.reviewCounts?.[k]||0,right.reviewCounts?.[k]||0);
          const legacy=c=>(c.reviews||0)-Object.values(c.reviewCounts||{}).reduce((a,b)=>a+b,0);
          row.reviews=Math.max(legacy(left),legacy(right))+Object.values(counts).reduce((a,b)=>a+b,0);
          if(Object.keys(counts).length)row.reviewCounts=counts;
          const schedule=c=>({level:c.level,due:c.due});
          Object.assign(row,choose(schedule(old),schedule(left),schedule(right),[name,id,'schedule'],label+' · next review'));
        }
      }
      if(row)merged[name].push(structuredClone(row));
    }
  }
  const open=merged.entries.filter(e=>e.end===null).sort((a,b)=>a.start-b.start||a.id.localeCompare(b.id));
  if(open.length>1){
    for(let i=1;i<open.length;i++)open[i-1].end=open[i].start;
    plan.handover=true;
  }
  if(open.length){
    const last=open.at(-1);
    merged.timer=structuredClone([local.timer,remote.timer].find(t=>t?.id===last.session)||
      {id:last.session,activity:last.activity});
  }else{
    merged.timer=choose(base.timer,local.timer,remote.timer,['timer'],'Paused session');
  }
  // Concurrent offline logging can create intervals that neither device saw locally.
  const sorted=merged.entries.slice().sort((a,b)=>a.start-b.start);
  for(let i=0;i<sorted.length;){
    const group=[sorted[i++]];
    let end=group[0].end??Infinity;
    while(i<sorted.length&&sorted[i].start<end){
      end=Math.max(end,sorted[i].end??Infinity);group.push(sorted[i++]);
    }
    if(group.length<2)continue;
    const keys=group.map(e=>e.id);
    const subset=d=>d.entries.filter(e=>keys.includes(e.id));
    const l=subset(local),r=subset(remote);
    if(same(l,r)||same(l,subset(base))||same(r,subset(base)))continue;
    const chosen=dispute(['timeline',keys],'Overlapping times · '+new Date(group[0].start).toLocaleString(),l,r);
    merged.entries=merged.entries.filter(e=>!keys.includes(e.id)).concat(structuredClone(chosen));
  }
  const active=merged.entries.find(e=>e.end===null);
  if(active&&merged.timer?.id!==active.session)
    merged.timer=[local.timer,remote.timer].find(t=>t?.id===active.session)||{id:active.session,activity:active.activity};
  if(!active&&merged.timer&&timers.some(e=>e?.session===merged.timer.id))merged.timer=null;
  plan.conflicts=conflicts;
  if(conflicts.length&&(!same(plan.expected,conflicts)||!conflicts.every((_,i)=>['local','cloud'].includes(plan.choices?.[i])))){
    throw Object.assign(Error('Review conflicting edits before syncing.'),{conflicts});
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
  if(navigator.onLine===false)text='Offline · saved on device';
  if(readingSync&&text==='Synced')text='Syncing…';
  syncMessage=text;paintSync();
  if(typeof showOfflineState==='function')showOfflineState();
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
let pendingConflicts=[],syncProblem='',lastRevision;
function syncStamp(){
  const when=Number(localStorage.getItem(storage+'.lastSync'));
  return when?'Last synced '+new Date(when).toLocaleString(undefined,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit'}):'No completed sync on this device yet';
}
function paintSync(){
  const box=document.querySelector('#syncPanel');
  if(!box)return;
  box.hidden=!data;
  box.querySelector('small').textContent=syncStamp()+(lastRevision!=null?' · v'+lastRevision:'');
  box.querySelector('[data-action="resolve"]').hidden=!pendingConflicts.length;
  box.querySelector('[data-action="resolve"]').textContent='Review conflicts ('+pendingConflicts.length+')';
  const retry=document.querySelector('#syncNow');
  retry.hidden=!data;
  retry.disabled=navigator.onLine===false||syncMessage==='Syncing…';
  box.querySelector('p').textContent=syncProblem;
}
function completeSync(state,rev){
  pendingConflicts=[];syncProblem='';
  if(!needsSync&&!readingSync){
    localStorage.setItem(storage+'.lastSync',String(Date.now()));lastRevision=rev;
  }
  syncStatus(needsSync||readingSync?'Syncing…':state.googleEnabled?'Synced':'Diary synced · Google setup pending');
}
async function syncOnce(resolution){
  const baseKey=storage+'.base';
  const savedBase=JSON.parse(localStorage.getItem(baseKey)||'null');
  const state=await rpc('info');
  if(savedBase?.rev===state.rev && savedBase.raw===localStorage.getItem(storage)){
    if(state.googleEnabled && state.googleRevision!==state.rev){
      await rpc('project',{rev:state.rev,diary:await openVault(savedBase.raw)});
    }
    completeSync(state,state.rev);return;
  }
  const remote=await rpc('read');
  // An incomplete or rolled-back response is never a request to erase
  // the last shared diary. Keep the local edits queued for a complete read.
  if(!Number.isSafeInteger(remote.rev)||remote.rev<0||remote.rev<savedBase?.rev||
      (remote.rev>0&&!remote.data))throw Error('Incomplete cloud diary.');
  const right=remote.data?await openVault(remote.data):fresh();
  const base=savedBase?.raw?await openVault(savedBase.raw):fresh();
  const latest=localStorage.getItem(storage);
  const left=latest?await openVault(latest):base;
  const plan={...resolution};
  let merged,here,common,unresolved;
  try{
    merged=mergeDiary(base,left,right,plan);
  }catch(err){
    // Keep the prior common value only for disputed fields. Independent marks,
    // cards and entries can still travel both ways without settling those fields.
    if(resolution||!err.conflicts||plan.handover)throw err;
    unresolved=err;
    if(err.conflicts.every(c=>c.path[0]==='entries'&&c.path[2]==='end')){
      // A disputed stop time must never choose a timer or block a new quiz bank.
      // Publish only new test IDs for a pack that already exists on Google.
      const known=new Set([...base.cards,...right.cards].map(c=>c.id));
      const added=left.cards.filter(c=>c.testOnly===true&&c.kind==='MCQ'&&!known.has(c.id)&&
        right.activities.some(a=>a.id===c.module&&a.guides?.some(g=>g.id===c.pack)));
      if(!added.length)throw err;
      merged={...right,cards:right.cards.concat(added)};
      here=left;
      common={...base,cards:base.cards.concat(added)};
    }else{
      if(err.conflicts.some(c=>!['notes','preferences','activities','cards'].includes(c.path[0])))throw err;
      const expected=err.conflicts;
      const side=value=>mergeDiary(base,left,right,{expected,choices:expected.map(()=>value)});
      merged=side('cloud');
      here=side('local');
      common=mergeDiary(base,left,right,{keepBase:true});
      if(same(left,here)&&same(right,merged)){
        if(state.googleEnabled&&state.googleRevision!==remote.rev)await rpc('project',{rev:remote.rev,diary:right});
        throw err;
      }
    }
  }
  if(resolution&&!plan.conflicts.length)throw Error('The versions changed. Check sync again.');
  const changed=!same(merged,right);
  const raw=changed||!remote.data?await seal(merged):remote.data;
  const hereRaw=here?await seal(here):raw;
  const commonRaw=common?await seal(common):raw;
  if(!unresolved&&(plan.conflicts.length||plan.handover)){
    if(localStorage.getItem(storage)!==latest)throw Error('Local changes arrived. Review again.');
  }
  const rev=changed?(await rpc('save',{rev:remote.rev,data:raw})).rev:remote.rev;
  await navigator.locks.request(storage,async()=>{
    const now=localStorage.getItem(storage);
    let next=here||merged,nextRaw=hereRaw;
    if(now!==latest){
      next=mergeDiary(left,await openVault(now),next);
      nextRaw=await seal(next);needsSync=true;
    }
    localStorage.setItem(storage,nextRaw);
    localStorage.setItem(baseKey,JSON.stringify({rev,raw:commonRaw}));
    const redraw=!same(data,next);
    snapshot=nextRaw;data=next;
    if(!activity(selected))selected=data.activities[0].id;
    if(data.timer)selected=data.timer.activity;
    if(redraw)render();
  });
  pendingConflicts=unresolved?.conflicts||[];syncProblem='';
  if(plan.handover)tell('Timer handed over. The earlier session ended when the next one started.');
  if(state.googleEnabled && state.googleRevision!==rev)await rpc('project',{rev,diary:merged});
  if(unresolved)throw unresolved;
  completeSync(state,rev);
}
function synchronize(resolution){
  if(!data)return;
  clearTimeout(readingSync);readingSync=null;
  if(navigator.onLine===false){
    if(!pendingConflicts.length)syncProblem='';
    syncStatus('Offline · saved on device');
    return Promise.resolve(false);
  }
  if(inFlight){
    if(resolution)return inFlight.then(()=>synchronize(resolution));
    needsSync=true;return inFlight;
  }
  syncStatus('Syncing…');
  inFlight=navigator.locks.request(storage+'.sync',async()=>{
    for(let i=0;;i++){
      try{await syncOnce(resolution);return true}
      catch(err){
        if(i<2&&/Cloud copy changed/.test(err.message))continue;
        throw err;
      }
    }
  }).catch(err=>{
    if(err.conflicts)pendingConflicts=err.conflicts;
    syncProblem=err.conflicts?'Changes are saved here. Review each difference to finish syncing.':
      /versions changed|Local changes/.test(err.message)?err.message:
      'Changes saved on this device. Google sync will retry.';
    syncStatus(pendingConflicts.length?'Sync conflict':'Saved on device · retry');
    return false;
  }).finally(()=>{inFlight=null;if(needsSync){needsSync=false;void synchronize()}});
  return inFlight;
}
function describeSyncValue(value,key){
  if(value===undefined)return 'Removed';
  if(value===null)return 'None';
  if(['start','end','due'].includes(key)&&typeof value==='number')return new Date(value).toLocaleString();
  if(key==='activity')return activity(value)?.name||value;
  if(Array.isArray(value))return value.map(v=>describeSyncValue(v)).join('\n\n');
  if(typeof value==='object')return Object.entries(value).filter(([k])=>!['id','session','reviewCounts'].includes(k))
    .map(([k,v])=>k+' · '+describeSyncValue(v,k)).join('\n');
  return String(value)||'(empty)';
}
function syncFields(items){
  return items.map(({path,label,left,right},i)=>{
    const option=(value,side,text)=>'<label><input type="radio" name="pick'+i+'" value="'+side+'" required> '+text+
      '<span>'+escapeHtml(describeSyncValue(value,path[2]))+'</span></label>';
    return '<fieldset class="syncChoice"><legend>'+escapeHtml(label)+'</legend>'+
      option(left,'local','This device')+option(right,'cloud','Google copy')+'</fieldset>';
  }).join('');
}
function reviewConflicts(){
  const expected=pendingConflicts;
  if(!expected.length)return;
  dialog('Review differences','<p>Choose each version to keep. Other changes merge automatically. The versions you leave unselected will be replaced.</p>'+syncFields(expected),async fields=>{
    const choices=expected.map((_,i)=>fields['pick'+i]);
    const ok=await synchronize({expected,choices});
    if(!ok)tell(syncProblem||'Review the latest versions and try again.');
  });
  $('#dialogForm .primary').textContent='Apply choices';
}
window.addEventListener('offline',()=>{if(data)void synchronize()});
window.addEventListener('online',()=>synchronize());
window.addEventListener('pageshow',event=>{if(event.persisted&&data)void synchronize()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden||readingSync)synchronize()});
setInterval(()=>{if(navigator.onLine!==false&&!document.hidden&&!inFlight)synchronize()},30000);
