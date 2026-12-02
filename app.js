const $ = s => document.querySelector(s);
const enc = new TextEncoder();
const storage = 'revision-daybook.v1';
const uid = () => crypto.randomUUID();
const escapeHtml = v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const day = (date = new Date()) => [date.getFullYear(), ...[date.getMonth()+1,date.getDate()].map(n=>String(n).padStart(2,'0'))].join('-');
const clock = n => new Date(n).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
const duration = ms => {
  const seconds = Math.max(0,Math.floor(ms/1000));
  if(seconds<60) return seconds+'s';
  const m=Math.floor(seconds/60);
  return m<60 ? m+'m' : Math.floor(m/60)+'h '+(m%60)+'m';
};
const digits = ms => [Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60].map(x=>String(Math.max(0,x)).padStart(2,'0')).join(':');
const digest = text => crypto.subtle.digest('SHA-256',enc.encode(text));
const hex = buffer => Array.from(new Uint8Array(buffer),b=>b.toString(16).padStart(2,'0')).join('');
const b64 = bytes => {
  let s='';
  for(let i=0;i<bytes.length;i+=8192) s+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(s);
};
const un64 = text => Uint8Array.from(atob(text),c=>c.charCodeAt(0));
let vault, token, data, snapshot, view='day', selectedDay=day(), moduleId, selected='study', reveal=false, toastTimer;
const fresh = () => ({
  version:1, activities:[['study','Independent study','module'],['break','Break','break'],['meal','Meal','meal'],['sleep','Sleep','sleep'],['other','Personal time','other']].map(([id,name,kind])=>({id,name,kind})),
  entries:[], cards:[], notes:{}, timer:null
});
async function seal(value) {
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv},vault,enc.encode(JSON.stringify(value)));
  return JSON.stringify({format:'daybook-1',iv:b64(iv),data:b64(new Uint8Array(bytes))});
}
async function openVault(raw) {
  const v=JSON.parse(raw);
  if(v.format!=='daybook-1') throw Error('Choose an encrypted Daybook backup.');
  const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(v.iv)},vault,un64(v.data));
  const value=JSON.parse(new TextDecoder().decode(bytes));
  if(value.version!==1 || !Array.isArray(value.entries) || !Array.isArray(value.activities) || !Array.isArray(value.cards) || !value.notes) throw Error('Unsupported diary file.');
  return value;
}
function tell(message) {
  $('#status').textContent=message;clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$('#status').textContent='',6500);
}
async function change(edit) {
  await navigator.locks.request(storage,async()=>{
    const current=localStorage.getItem(storage);
    if(current!==snapshot) {
      data=current?await openVault(current):fresh();snapshot=current;render();
      throw Error('Another tab updated the diary. Check it and try again.');
    }
    const next=structuredClone(data);edit(next);
    const raw=await seal(next);localStorage.setItem(storage,raw);
    data=next;snapshot=raw;
  });
  render();
}
async function unlock(password) {
  if(hex(await digest('verify:'+password))!==KEY_CHECK) throw Error('That access key does not match this diary.');
  vault=await crypto.subtle.importKey('raw',await digest('vault:'+password),'AES-GCM',false,['encrypt','decrypt']);
  token=hex(await digest('sync:'+password));snapshot=localStorage.getItem(storage);
  data=snapshot?await openVault(snapshot):fresh();selected=data.timer?.activity || data.activities[0].id;
  $('#gate').hidden=true;$('#workspace').hidden=false;$('#nav').hidden=false;$('#unlock').reset();render();
}
function activity(id){return data.activities.find(a=>a.id===id)}
const options = (chosen) => data.activities.map(a=>`<option value="${a.id}" ${chosen===a.id?'selected':''}>${escapeHtml(a.name)}</option>`).join('');
function dailyEntries(d=selectedDay,now=Date.now()){
  const midnight=new Date(d+'T00:00:00');const next=new Date(midnight);next.setDate(next.getDate()+1);
  return data.entries.map(e=>({...e,from:Math.max(e.start,+midnight),to:Math.min(e.end??now,+next)})).filter(e=>e.to>e.from || (e.end===null && e.start===e.to && e.start>=+midnight && e.start<+next)).sort((a,b)=>b.from-a.from);
}
const total=(rows)=>rows.reduce((s,e)=>s+e.to-e.from,0);
function sessionMs(now=Date.now()){
  return data.timer?data.entries.filter(e=>e.session===data.timer.id).reduce((s,e)=>s+Math.max(0,(e.end??now)-e.start),0):0;
}
function closeSegment(d,now){
  const open=d.entries.find(e=>e.end===null);
  if(open) open.end=Math.max(open.start,now);
}
async function start(id){
  await change(d=>{
    const now=Date.now();
    if(d.entries.some(e=>e.end===null && e.activity===id))return;
    closeSegment(d,now);
    if(!d.timer || d.timer.activity!==id) d.timer={id:uid(),activity:id};
    d.entries.push({id:uid(),session:d.timer.id,activity:id,start:now,end:null,note:''});
  });selected=id;render();
}
function btn(action,label,extra=''){return `<button type="button" data-action="${action}" ${extra}>${label}</button>`}
function tile(a,action,sub){
  const colors={module:'#789b82',break:'#c59765',meal:'#bc795b',sleep:'#8583ac',other:'#66959b'};
  return `<button class="tile" style="--accent:${colors[a.kind]||colors.other}" data-action="${action}" data-id="${a.id}"><strong>${escapeHtml(a.name)}</strong><small>${sub}</small></button>`;
}
function entriesHtml(rows){
  return rows.map(e=>`<div class="entry"><div><strong>${escapeHtml(activity(e.activity).name)}</strong><small>${clock(e.from)} â€“ ${e.end===null && selectedDay===day()?'running':clock(e.to)} Â· ${duration(e.to-e.from)}</small>${e.note?`<p class="note">${escapeHtml(e.note)}</p>`:''}</div>${e.end!==null?btn('editEntry','Edit',`data-id="${e.id}" aria-label="Edit ${escapeHtml(activity(e.activity).name)} entry"`):''}</div>`).join('')||'<p class="empty">No time recorded for this day yet.</p>';
}
function diary(){
  const rows=dailyEntries(), running=data.entries.some(e=>e.end===null);
  const sumKind=k=>duration(total(rows.filter(e=>activity(e.activity).kind===k)));
  const today=selectedDay===day();
  const name=new Date(selectedDay+'T12:00').toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});
  return `<div class="top"><div><p class="eyebrow">Daily diary</p><h1>${name}</h1></div><input aria-label="Diary date" id="date" type="date" value="${selectedDay}" max="${day()}"></div>
  ${today?`<section class="timer"><p class="eyebrow">${running?'Timer running':data.timer?'Timer paused':'Activity timer'}</p><div class="row"><div><select aria-label="Timer activity" id="pick">${options(selected)}</select><div class="digits" id="digits">${digits(sessionMs())}</div></div><div class="actions">${btn(running?'pause':'start',running?'Pause':data.timer&&data.timer.activity===selected?'Resume':'Start timer')}${data.timer?btn('finish','Finish'):''}</div></div></section>`:''}
  <div class="metrics">${[['Revision',sumKind('module')],['Breaks',sumKind('break')],['Sleep',sumKind('sleep')]].map(([name,v])=>`<div class="metric"><small>${name}</small><strong>${v}</strong></div>`).join('')}</div>
  <div class="grid"><div><section class="panel"><div class="row"><h2>Timeline</h2>${btn('log','+ Log time')}</div>${entriesHtml(rows)}</section><section class="panel"><div class="row"><h2>Daily reflection</h2>${btn('note',data.notes[selectedDay]?'Edit':'Add note')}</div><p class="note">${escapeHtml(data.notes[selectedDay]||'What did you learn or want to remember?')}</p></section></div>
  <div><section class="panel"><div class="row"><h2>Activities</h2>${btn('addActivity','+ Add')}</div><div class="tiles">${data.activities.map(a=>tile(a,today?'track':'breakdown',(today?'Track · ':'')+duration(total(rows.filter(e=>e.activity===a.id))))).join('')}</div></section></div></div>`;
}
function modules(){
  const mods=data.activities.filter(a=>a.kind==='module');
  return `<div class="top"><div><p class="eyebrow">Revision library</p><h1>My modules</h1></div>${btn('addModule','+ Add module')}</div><div class="tiles">${mods.map(a=>tile(a,'module',data.cards.filter(c=>c.module===a.id).length+' revision cards')).join('')}</div>`;
}
function modulePage(){
  const a=activity(moduleId);const cards=data.cards.filter(c=>c.module===a.id);
  const due=cards.filter(c=>c.due<=Date.now()).sort((a,b)=>a.due-b.due);
  const c=due[0], rows=data.entries.filter(e=>e.activity===a.id);
  const time=rows.reduce((s,e)=>s+Math.max(0,(e.end??Date.now())-e.start),0);
  return `<div class="top"><div><p class="eyebrow">Module dashboard</p><h1>${escapeHtml(a.name)}</h1></div><div>${btn('rename','Rename')} ${btn('addCard','+ Revision card')}</div></div>
  <div class="metrics">${[['Study time',duration(time)],['Cards due',due.length],['Reviews',cards.reduce((s,c)=>s+c.reviews,0)]].map(([k,v])=>`<div class="metric"><small>${k}</small><strong>${v}</strong></div>`).join('')}</div>
  <div class="grid"><section class="panel"><h2>Card review</h2>${c?`<p class="cardq">${escapeHtml(c.q)}</p>${reveal?`<p class="note">${escapeHtml(c.a)}</p><div class="actions">${btn('again','Again Â· 10 min',`data-id="${c.id}"`)}${btn('got','Remembered',`data-id="${c.id}"`)}</div>`:btn('reveal','Show answer')}`:`<p class="empty">${cards.length?'All caught up. Next review '+new Date(Math.min(...cards.map(c=>c.due))).toLocaleString('en-GB')+'.':'Add your first question and answer to begin.'}</p>`}</section>
  <section class="panel"><h2>Last seven days</h2>${Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()-i);const ms=total(dailyEntries(day(d)).filter(e=>e.activity===a.id));return `<div class="row"><span>${d.toLocaleDateString('en-GB',{weekday:'short',day:'numeric'})}</span><small>${duration(ms)}</small></div><div class="bar"><i style="width:${Math.min(100,ms/3600000*25)}%"></i></div>`}).join('')}</section></div>
  <section class="panel"><h2>Card library</h2>${cards.map(c=>`<div class="entry"><strong>${escapeHtml(c.q)}</strong>${btn('editCard','Edit',`data-id="${c.id}"`)}</div>`).join('')||'<p class="empty">Your questions will appear here.</p>'}</section>`;
}
function settings(){
  return `<div class="top"><div><p class="eyebrow">Personal workspace</p><h1>Settings</h1></div></div><section class="panel stack"><h2>Diary backups</h2><p>Your diary saves encrypted in this browser. Download a backup before clearing browser data, or restore one on another device using your key.</p><div>${btn('export','Download backup')} ${btn('import','Restore file')}<input hidden id="file" type="file" accept=".json,application/json"></div>${CLOUD_URL?`<div>${btn('cloudSave','Save to Google')} ${btn('cloudLoad','Load from Google')}</div>`:''}</section><section class="panel stack"><h2>Google admin</h2><p>Use the owner account to recover your key or store an encrypted backup in Google.</p><a href="${ADMIN_URL}" target="_blank" rel="noreferrer">Open Google admin</a></section>`;
}
function render(){
  if(!data)return;
  $('#workspace').innerHTML=({day:diary,modules,module:modulePage,settings})[view]();
  document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-current',String(b.dataset.view===(view==='module'?'modules':view))));
}
const field=(label,name,value='',type='text')=>`<label>${label}<input type="${type}" name="${name}" value="${escapeHtml(value)}" required ${type==='text'?'maxlength="100"':''}></label>`;
const area=(label,name,value,required=true)=>`<label>${label}<textarea name="${name}" maxlength="6000" ${required?'required':''}>${escapeHtml(value)}</textarea></label>`;
const localDate=n=>day(new Date(n))+'T'+clock(n);
let submitDialog;
function dialog(title,fields,save){
  $('#dialogTitle').textContent=title;$('#fields').innerHTML=fields;
  submitDialog=save;$('#modal').showModal();
}
function logEntry(id){
  const e=data.entries.find(e=>e.id===id);
  const end=e?.end??Math.min(Date.now(),+new Date(selectedDay+'T23:59:00'));
  dialog(e?'Edit entry':'Log time',`<label>Activity<select name="activity" aria-label="Activity">${options(e?.activity||selected)}</select></label>`+
    field('From','start',localDate(e?.start??end-1800000),'datetime-local')+field('Until','end',localDate(end),'datetime-local')+area('Note','note',e?.note||'',false),
    async f=>{
      const start=e && f.start===localDate(e.start)?e.start:+new Date(f.start);
      const end=e && f.end===localDate(e.end)?e.end:+new Date(f.end);
      if(!(end>start) || end>Date.now())throw Error('Choose an end after the start and in the past.');
      await change(d=>{
        if(d.entries.some(x=>x.id!==id && start<(x.end??Infinity) && end>x.start))throw Error('This overlaps another recorded activity.');
        const record={id:id||uid(),session:e?.session||uid(),activity:f.activity,start,end,note:f.note.trim()};
        if(e)d.entries[d.entries.findIndex(x=>x.id===id)]=record;else d.entries.push(record);
      });
    });
}
async function restore(raw){
  const incoming=await openVault(raw);
  const hasContent=data.entries.length||data.cards.length||Object.keys(data.notes).length||data.activities.length!==5||data.activities[0].name!=='Independent study';
  if(hasContent && !confirm('Replace the diary in this browser with this backup? Download a copy first if you want to keep both.'))return false;
  await change(d=>Object.assign(d,incoming));selected=data.timer?.activity||data.activities[0].id;view='day';render();tell('Backup restored.');return true;
}
async function cloud(action){
  const revKey=storage+'.cloudRevision';
  const payload={action,token,rev:Number(localStorage.getItem(revKey)||0)};
  if(action==='save')payload.data=await seal(data);
  const res=await fetch(CLOUD_URL,{method:'POST',body:JSON.stringify(payload),credentials:'omit'});
  const result=await res.json();if(result.error)throw Error(result.error);
  if(action==='read'){
    if(!result.data){tell('No Google backup yet.');return}
    if(!await restore(result.data))return;
  }else tell('Encrypted backup saved to Google.');
  localStorage.setItem(revKey,String(result.rev));
}
async function action(name,id){
  if(name==='start'||name==='track'){selected=id||selected;await start(selected);return}
  if(name==='pause'||name==='finish'){await change(d=>{closeSegment(d,Date.now());if(name==='finish')d.timer=null});return}
  if(name==='breakdown'){tell(activity(id).name+' Â· '+duration(total(dailyEntries().filter(e=>e.activity===id))));return}
  if(name==='log'||name==='editEntry'){logEntry(id);return}
  if(name==='note'){dialog('Daily reflection',area('Reflection','note',data.notes[selectedDay]||'',false),f=>change(d=>d.notes[selectedDay]=f.note.trim()));return}
  if(name==='addModule'||name==='addActivity'){
    dialog(name==='addModule'?'Add module':'Add activity',field('Name','name')+(name==='addModule'?'':'<label>Type<select name="kind"><option value="module">University module</option><option value="other">Personal activity</option><option value="break">Break</option><option value="meal">Meal</option><option value="sleep">Sleep</option></select></label>'),f=>change(d=>{
      const label=f.name.trim();if(!label || d.activities.some(a=>a.name.toLowerCase()===label.toLowerCase()))throw Error('Enter a unique name.');
      d.activities.push({id:uid(),name:label,kind:f.kind||'module'});
    }));return;
  }
  if(name==='module'){moduleId=id;view='module';reveal=false;render();return}
  if(name==='rename'){dialog('Rename module',field('Name','name',activity(moduleId).name),f=>change(d=>{if(!f.name.trim())throw Error('Enter a module name.');d.activities.find(a=>a.id===moduleId).name=f.name.trim()}));return}
  if(name==='addCard'||name==='editCard'){
    const c=data.cards.find(c=>c.id===id);
    dialog(c?'Edit card':'New revision card',area('Question','q',c?.q||'')+area('Answer','a',c?.a||''),f=>change(d=>{
      const q=f.q.trim(),a=f.a.trim();if(!q||!a)throw Error('Enter both a question and an answer.');
      if(c)Object.assign(d.cards.find(x=>x.id===id),{q,a});else d.cards.push({id:uid(),module:moduleId,q,a,due:0,level:0,reviews:0});
    }));return;
  }
  if(name==='reveal'){reveal=true;render();return}
  if(name==='again'||name==='got'){
    reveal=false;await change(d=>{const c=d.cards.find(x=>x.id===id);c.reviews++;c.level=name==='again'?0:Math.min(5,c.level+1);c.due=Date.now()+[600000,86400000,259200000,604800000,1209600000,2592000000][c.level]});return;
  }
  if(name==='export'){const url=URL.createObjectURL(new Blob([await seal(data)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='daybook-'+day()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return}
  if(name==='import'){$('#file').click();return}
  if(name==='cloudSave'||name==='cloudLoad')await cloud(name==='cloudSave'?'save':'read');
}
async function guard(fn){try{await fn()}catch(e){tell(e.message||'Unable to save the diary.')}}
$('#admin').href=ADMIN_URL;
$('#unlock').onsubmit=e=>{e.preventDefault();guard(()=>unlock(e.target.elements.key.value.trim()))};
$('#nav').onclick=e=>{if(e.target.dataset.view){view=e.target.dataset.view;render()}};
$('#lock').onclick=()=>location.reload();
$('#workspace').onclick=e=>{const b=e.target.closest('[data-action]');if(b)guard(()=>action(b.dataset.action,b.dataset.id))};
$('#workspace').onchange=e=>guard(async()=>{
  if(e.target.id==='date'&&e.target.value){selectedDay=e.target.value;render()}
  if(e.target.id==='pick'){
    const id=e.target.value;
    if(data.entries.some(x=>x.end===null))await start(id);
    else {if(data.timer && data.timer.activity!==id)await change(d=>d.timer=null);selected=id;render()}
  }
  if(e.target.id==='file'&&e.target.files[0])await restore(await e.target.files[0].text());
});
$('#cancel').onclick=()=>$('#modal').close();
$('#dialogForm').onsubmit=e=>{e.preventDefault();guard(async()=>{await submitDialog(Object.fromEntries(new FormData(e.target)));$('#modal').close()})};
window.addEventListener('storage',e=>{if(e.key===storage&&data)guard(async()=>{await navigator.locks.request(storage,async()=>{const raw=localStorage.getItem(storage);if(!raw){location.reload();return}data=await openVault(raw);snapshot=raw;selected=data.timer?.activity||selected;render()})})});
let lastDay=day();
setInterval(()=>{
  const currentDay=day();
  if(currentDay!==lastDay){
    if(selectedDay===lastDay)selectedDay=currentDay;
    lastDay=currentDay;render();
  }
  const el=$('#digits');
  if(!el)return;
  el.textContent=digits(sessionMs());
  if(!data.entries.some(e=>e.end===null))return;
  const rows=dailyEntries();
  $('#workspace').querySelectorAll('.metric strong').forEach((el,i)=>{
    const kind=['module','break','sleep'][i];
    el.textContent=duration(total(rows.filter(e=>activity(e.activity).kind===kind)));
  });
  $('#workspace').querySelectorAll('[data-action="track"]').forEach(tile=>{
    tile.querySelector('small').textContent='Track · '+duration(total(rows.filter(e=>e.activity===tile.dataset.id)));
  });
  const open=rows.find(e=>e.end===null);
  const timeLabel=$('#workspace .entry small');
  if(open && timeLabel)timeLabel.textContent=clock(open.from)+' – running · '+duration(open.to-open.from);
  else if(open && !timeLabel)render();
},1000);
const fromAdmin=new URLSearchParams(location.hash.slice(1)).get('unlock');
if(fromAdmin){history.replaceState(null,'',location.pathname+location.search);guard(()=>unlock(fromAdmin))}
