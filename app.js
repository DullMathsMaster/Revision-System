// Study packs live inside the encrypted diary. Only plain text is rendered.
function parsePack(raw, moduleName) {
  const text=(v,n=6000)=>{
    if(typeof v!=='string'||!v.trim()||v.length>n)throw Error('Missing or invalid study text.');
    return v.trim();
  };
  const key=v=>{
    if(!/^[a-z0-9-]{1,64}$/.test(text(v)))throw Error('Use a short lowercase ID.');
    return v;
  };
  if(text(raw.module).toLowerCase()!==moduleName.toLowerCase())throw Error('Choose the matching module before importing.');
  const pack=key(raw.id), title=text(raw.title,120);
  const sections=(raw.sections||[]).map(s=>({
    topic:text(s.topic,80),title:text(s.title,150),source:text(s.source,300),
    blocks:s.blocks.map(b=>{
      if(Array.isArray(b)){
        if(!b.length||!b[0].length||!b.every(r=>Array.isArray(r)&&r.length===b[0].length))throw Error('Check table columns.');
        return b.map(r=>r.map(v=>text(v,200)));
      }
      return {label:b.label?text(b.label,150):'',body:text(b.body)};
    })
  }));
  const topics=new Set(sections.map(s=>s.topic));
  if(topics.size!==sections.length)throw Error('Duplicate note topic.');
  const seen=new Set(),questions=new Set();
  const cards=raw.cards.map(c=>{
    const ref=key(c.id),q=text(c.question),topic=text(c.topic,80);
    if(seen.has(ref)||questions.has(q))throw Error('Repeated card ID or question.');
    if(sections.length&&!topics.has(topic))throw Error('Unknown topic: '+topic);
    seen.add(ref);questions.add(q);
    return {pack,ref,q,a:text(c.answer),topic,kind:text(c.kind,40),source:text(c.source,300)};
  });
  if(!cards.length&&!sections.length)throw Error('Empty study pack.');
  return {guide:{id:pack,title,sections},cards};
}

function addPack(d,module,raw){
  const activity=d.activities.find(m=>m.kind==='module'&&m.id===module);
  const {guide,cards}=parsePack(raw,activity.name);
  const guides=activity.guides??=[];
  const i=guides.findIndex(g=>g.id===guide.id);
  if(i<0)guides.push(guide);
  else guides[i]=guide;
  let added=0,updated=0;
  for(const card of cards){
    const id='study:'+encodeURIComponent(module)+':'+card.pack+':'+card.ref;
    const current=d.cards.find(c=>c.id===id);
    if(current){
      if(Object.keys(card).some(k=>card[k]!==current[k])){
        Object.assign(current,card);
        updated++;
      }
    }else{
      d.cards.push({...card,id,module,due:0,level:0,reviews:0});
      added++;
    }
  }
  return {added,updated};
}

let study={};
function selectPack(id){
  study={module:moduleId,id,topic:'',kind:'',page:'Review',index:0};
  reveal=false;
}
function importPack(){
  const module=moduleId;
  dialog('Import study pack','<p>'+escapeHtml(activity(module).name)+'</p><label>Study pack (.json)<input id="packFile" type="file" accept=".json" required></label><p id="preview" role="status"></p>',async()=>{
    if(!pending)throw Error('Select a valid pack.');
    await change(d=>addPack(d,module,pending));
    selectPack(pending.id);
    render();
  });
  let pending;
  const file=$('#packFile'),preview=$('#preview'),save=$('#dialogForm .primary');
  save.textContent='Import';save.disabled=true;
  file.onchange=async()=>{
    pending=null;save.disabled=true;
    const f=file.files[0];
    if(!f)return;
    try{
      if(f.size>1000000)throw Error('Choose a file smaller than 1 MB.');
      const raw=JSON.parse(await f.text());
      if(file.files[0]!==f)return;
      const {added,updated}=addPack(structuredClone(data),module,raw);
      preview.textContent=raw.title+' · '+added+' new cards · '+updated+' updated · '+(raw.sections||[]).length+' note sections. Matching notes and card text will be replaced. Review progress stays intact.';
      pending=raw;save.disabled=false;
    }catch(e){preview.textContent=e.message}
  };
}
function studySelect(field,label,values,all){
  return '<label>'+label+'<select data-study="'+field+'">'+[['',all],...values].map(([v,l])=>
    '<option value="'+escapeHtml(v)+'" '+(study[field]===v?'selected':'')+'>'+escapeHtml(l)+'</option>').join('')+'</select></label>';
}
function studyControls(guides,guide,all,filtersOnly=false){
  if(!guides.length)return '';
  const options=items=>[...new Set(items.filter(Boolean))].map(t=>[t,t]);
  const filters='<div class="studyFilters">'+studySelect('id','Submodule',guides.map(g=>[g.id,g.title]),'All cards')+
    (guide?studySelect('topic','Topic',options([...guide.sections.map(s=>s.topic),...all.map(c=>c.topic)]),'All topics')+
      (study.page==='Notes'?'':studySelect('kind','Question type',options(all.map(c=>c.kind)),'All types')):'')+'</div>';
  return filtersOnly?filters:filters+
    '<div class="actions">'+['Review','Practice','Notes','Library'].filter(p=>p!=='Notes'||guide?.sections.length).map(p=>btn('studyPage',p,'data-id="'+p+'" aria-pressed="'+(study.page===p)+'"')).join('')+'</div>';
}
function studyNotes(guide){
  return guide.sections.filter(s=>!study.topic||s.topic===study.topic).map(s=>
    '<details class="lesson" '+(study.topic?'open':'')+'><summary>'+escapeHtml(s.title)+'</summary><small>'+escapeHtml(s.source)+'</small>'+
    s.blocks.map(b=>Array.isArray(b)?'<div class="studyTable"><table>'+b.map((row,i)=>{
      const tag=i?'td':'th';
      return '<tr>'+row.map(v=>'<'+tag+'>'+escapeHtml(v)+'</'+tag+'>').join('')+'</tr>';
    }).join('')+'</table></div>':'<p>'+(b.label?'<strong>'+escapeHtml(b.label)+'. </strong>':'')+escapeHtml(b.body)+'</p>').join('')+
    btn('practiseTopic','Practise this topic','data-id="'+escapeHtml(s.topic)+'"')+'</details>').join('');
}
function changeStudy(field,value){
  if(field==='id')selectPack(value);
  else{
    if(field==='page'&&value==='Notes')study.kind='';
    study[field]=value;study.index=0;reveal=false;
  }
  render();
}
function studyAction(name,id){
  if(name==='importPack')importPack();
  else if(name==='studyPage')changeStudy('page',id);
  else if(name==='practiseTopic'){study.topic=id;study.kind='';changeStudy('page','Practice')}
  else if(name==='nextStudy'||name==='prevStudy'){study.index+=name==='nextStudy'?1:-1;reveal=false;render()}
  else return false;
  return true;
}

function studyQuestion(card){
  const lines=card.q.split('\n');
  if(card.kind!=='MCQ'||lines.length!==5||!/^([A-D])\./.test(card.a))
    return '<p class="cardq">'+escapeHtml(card.q)+'</p>';
  return '<p class="cardq">'+escapeHtml(lines.shift())+'</p>'+lines.map(line=>{
    const correct=reveal&&line[0]===card.a[0];
    const label=correct?'✓ Correct · ':reveal&&study.pick===line[0]?'Your choice · ':'';
    return btn('chooseStudy',label+escapeHtml(line),'class="studyChoice '+(correct?'correct':'')+'" data-id="'+escapeHtml(line[0])+'" '+(reveal?'disabled':''));
  }).join('');
}

// Diary application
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
  if(v.format!=='daybook-1') throw Error('Choose an encrypted diary backup.');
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
  render();void synchronize();
}
async function unlock(password,proof='') {
  if(hex(await digest('verify:'+password))!==KEY_CHECK) throw Error('That access key does not match this diary.');
  vault=await crypto.subtle.importKey('raw',await digest('vault:'+password),'AES-GCM',false,['encrypt','decrypt']);
  token=hex(await digest('sync:'+password));snapshot=localStorage.getItem(storage);
  data=snapshot?await openVault(snapshot):fresh();selected=data.timer?.activity || data.activities[0].id;
  adminMode=Boolean(proof) && hex(await digest('admin:'+proof))===ADMIN_CHECK;
  view=adminMode?'dashboard':'day';calendarMode=adminMode?'month':'day';
  $('#dashboardTab').hidden=!adminMode;
  $('#gate').hidden=true;$('#workspace').hidden=false;$('#nav').hidden=false;$('#unlock').reset();render();void synchronize();
}
function activity(id){return data.activities.find(a=>a.id===id)}
const options = (chosen) => data.activities.map(a=>`<option value="${a.id}" ${chosen===a.id?'selected':''}>${escapeHtml(a.name)}</option>`).join('');
function dailyEntries(d=selectedDay,now=Date.now()){
  const midnight=new Date(d+'T00:00:00');const next=new Date(midnight);next.setDate(next.getDate()+1);
  return data.entries.map(e=>({...e,from:Math.max(e.start,+midnight),to:Math.min(e.end??now,+next)})).filter(e=>e.to>e.from || (e.end===null && e.start===e.to && e.start>=+midnight && e.start<+next)).sort((a,b)=>a.from-b.from);
}
const total=(rows)=>rows.reduce((s,e)=>s+e.to-e.from,0);
function sessionMs(now=Date.now()){
  return data.timer?data.entries.filter(e=>e.session===data.timer.id).reduce((s,e)=>s+Math.max(0,(e.end??now)-e.start),0):0;
}
function closeSegment(d,now){
  const open=d.entries.find(e=>e.end===null);
  if(open) open.end=Math.max(open.start,now);
}
async function start(id,now=Date.now()){
  await change(d=>{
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
function groupSessions(rows){
  const groups=[];
  for(const row of rows){
    const group=groups.at(-1);
    if(row.session && group?.[0].session===row.session && group[0].activity===row.activity){
      group.push(row);
    }else{
      groups.push([row]);
    }
  }
  return groups;
}
function entryTiming(rows){
  const first=rows[0],last=rows.at(-1);
  const running=last.end===null && selectedDay===day();
  return `${clock(first.from)} – ${running?'running':clock(last.to)} · ${duration(total(rows))}${rows.length>1?' active':''}`;
}
function entryHtml(e){
  const name=escapeHtml(activity(e.activity).name);
  const edit=e.end!==null?btn('editEntry','Edit',`data-id="${e.id}" aria-label="Edit ${name} entry"`):btn('switch','Switch activity');
  const remove=e.end!==null?btn('deleteEntry','Delete',`data-id="${e.id}" aria-label="Delete ${name} entry"`):'';
  const live=e.end===null?'data-running="segment"':'';
  return `<div class="entry"><div><small ${live}>${entryTiming([e])}</small>${e.note?`<p class="note">${escapeHtml(e.note)}</p>`:''}</div>
    <details class="entry-menu"><summary aria-label="Actions for ${name} at ${clock(e.from)}">☰</summary><div class="entry-actions">${edit}${remove}</div></details></div>`;
}
function entriesHtml(rows){
  return groupSessions(rows).map(group=>{
    const first=group[0],running=group.at(-1).end===null;
    return `<details class="session" data-session="${first.id}">
      <summary><span><strong>${escapeHtml(activity(first.activity).name)}</strong>
      <small ${running?'data-running="session"':''}>${entryTiming(group)}</small></span>
      <small>${group.length} ${group.length===1?'segment':'segments'}</small></summary>
      <div class="segments">${group.map(entryHtml).join('')}</div>
    </details>`;
  }).join('')||'<p class="empty">No time recorded for this day yet.</p>';
}
// A study page owns exactly one diary session. A replacement timer belongs to its caller.
let focusSession=null, suspendedStudy=null, switchingSession=false;
function startCardTimer(d,id,now){
  if(!d.activities.some(a=>a.id===id&&a.kind==='module')||!d.cards.some(c=>c.module===id))
    throw Error('Choose a module with cards.');
  closeSegment(d,now);
  d.timer={id:uid(),activity:id,study:true};
  d.entries.push({id:uid(),session:d.timer.id,activity:id,start:now,end:null,note:''});
  return d.timer.id;
}
function endCardTimer(d,session,now){
  if(d.timer?.id!==session||!d.timer.study)return false;
  const open=d.entries.find(e=>e.session===session&&e.end===null);
  if(open)open.end=Math.max(open.start,now);
  d.timer=null;
  return true;
}
function runningStudy(){
  return data.timer?.study&&data.entries.some(e=>e.session===data.timer.id&&e.end===null);
}
function pickStudy(){
  const modules=data.activities.filter(a=>a.kind==='module'&&data.cards.some(c=>c.module===a.id));
  if(!modules.length){tell('Add cards under Revision cards → Browse modules first.');return}
  const preferred=[activeModule,selected].find(id=>modules.some(m=>m.id===id))||modules[0].id;
  const choices=modules.map(a=>`<option value="${escapeHtml(a.id)}" ${a.id===preferred?'selected':''}>${escapeHtml(a.name)} (${data.cards.filter(c=>c.module===a.id).length})</option>`).join('');
  const current=data.timer?activity(data.timer.activity):null;
  dialog('Study cards',`<label>Module<select name="module" class="modulePick">${choices}</select></label>
    <p>${current?'This finishes '+escapeHtml(current.name)+' and starts a fresh timer.':'The timer starts when you open the cards.'}</p>`,f=>beginStudy(f.module));
  $('#dialogForm .primary').textContent='Start session';
}
async function beginStudy(id,resume=false){
  if(switchingSession||focusSession)return;
  switchingSession=true;
  try{
    let session;
    if(resume){
      if(!runningStudy())return;
      id=data.timer.activity;session=data.timer.id;
    }else{
      const now=Date.now();
      await change(d=>{session=startCardTimer(d,id,now)});
    }
    if(data.timer?.id!==session)return;
    focusSession={session,previousModule:moduleId,previousStudy:study,scroll:window.scrollY};
    moduleId=selected=id;
    const packs=activity(id).guides||[];
    const pack=packs.find(p=>data.cards.some(c=>c.module===id&&c.pack===p.id));
    selectPack(pack?.id||'');
    if(!data.cards.some(c=>c.module===id&&(!study.id||c.pack===study.id)&&c.due<=Date.now()))study.page='Practice';
    if(resume&&suspendedStudy?.session===session)study=suspendedStudy.study;
    suspendedStudy=null;
    history.pushState({studySession:session},'','#study');
    render();window.scrollTo(0,0);
    $('#focusTitle')?.focus({preventScroll:true});
  }finally{switchingSession=false}
}
function leaveStudy(){
  const previous=focusSession;
  if(!previous)return;
  focusSession=null;
  moduleId=previous.previousModule;study=previous.previousStudy;reveal=false;
  selected=data.timer?.activity||selected;
  if(history.state?.studySession===previous.session)history.replaceState(null,'',location.pathname+location.search);
  window.scrollTo(0,previous.scroll);
}
async function finishStudy(){
  if(!focusSession||switchingSession)return;
  switchingSession=true;
  try{
    const session=focusSession.session, now=Date.now();
    let finished=false;
    await change(d=>{finished=endCardTimer(d,session,now)});
    if(finished)tell('Study session saved');
  }finally{switchingSession=false}
}
window.addEventListener('popstate',()=>{
  if(focusSession&&history.state?.studySession!==focusSession.session){
    suspendedStudy={session:focusSession.session,study};
    leaveStudy();render();tell('Timer still running · Resume study to return');
  }else if(!focusSession&&history.state?.studySession){
    history.replaceState(null,'',location.pathname+location.search);
  }
});
function focusPage(a,guide,guides,all,cards,due,c,practice){
  const modes=['Review','Practice'];
  if(guide?.sections.length)modes.push('Notes');
  const filters=studyControls(guides,guide,all,true);
  const count=practice?(cards.length?study.index+1:0)+' / '+cards.length:due.length+' due';
  const label=guide?.title||'All cards';
  const toolbar=`<div class="focusBar"><span class="focusTime"><i></i><span id="focusClock">${digits(sessionMs())}</span></span>
    ${btn('endStudy','End session','class="primary"')}</div>
    <h1 tabindex="-1" id="focusTitle">${escapeHtml(a.name)}</h1>
    ${filters?`<details class="focusFilters"><summary>${escapeHtml([label,study.topic,study.kind].filter(Boolean).join(' · '))} <span>Filters</span></summary>${filters}</details>`:''}
    <div class="focusModes">${modes.map(m=>btn('studyPage',m,'data-id="'+m+'" aria-pressed="'+(m===study.page)+'"')).join('')}</div>`;
  if(study.page==='Notes'&&guide)return toolbar+studyNotes(guide);
  const answer=c&&reveal?`<div class="feedback"><p class="note">${escapeHtml(c.a)}</p><small>${escapeHtml(c.source||'')}</small></div>`:'';
  const controls=!c?'':practice?
    btn('prevStudy','Previous')+(!reveal?btn('reveal','Show answer','class="primary"'):'')+
      btn('nextStudy',study.index===cards.length-1?'Restart':'Next',reveal?'class="primary"':''):
    reveal?btn('again','Again · 10 min',`data-id="${c.id}"`)+btn('got','Remembered',`class="primary" data-id="${c.id}"`):btn('reveal','Show answer','class="primary"');
  return toolbar+`<article class="panel focusCard">
    <div class="focusMeta"><strong>${escapeHtml(c?[c.topic,c.kind].filter(Boolean).join(' · ')||'Flashcard':'Review')}</strong><span>${count}</span></div>
    <div class="focusBody" aria-live="polite">${c?studyQuestion(c)+answer:cards.length?'<h2>All caught up</h2><p>Switch to Practice to keep going or end your session.</p>':'No cards match these filters.'}</div>
    ${practice?'<small>Practice leaves review dates unchanged.</small>':''}
    </article><div class="focusActions">${controls}</div>`;
}

function modulePage(){
  const a=activity(moduleId), guides=a.guides||[];
  if(study.module!==moduleId||study.id&&!guides.some(g=>g.id===study.id))selectPack(guides[0]?.id||'');
  const guide=guides.find(g=>g.id===study.id);
  const all=data.cards.filter(c=>c.module===a.id&&(!guide||c.pack===guide.id));
  const cards=all.filter(c=>(!study.topic||c.topic===study.topic)&&(!study.kind||c.kind===study.kind));
  const due=cards.filter(c=>c.due<=Date.now()).sort((a,b)=>a.due-b.due);
  const practice=study.page==='Practice';
  study.index=cards.length?(study.index+cards.length)%cards.length:0;
  const c=practice?cards[study.index]:due[0];
  if(focusSession)return focusPage(a,guide,guides,all,cards,due,c,practice);
  const time=data.entries.filter(e=>e.activity===a.id).reduce((s,e)=>s+Math.max(0,(e.end??Date.now())-e.start),0);
  const header=`<div class="top"><h3>${escapeHtml(a.name)}</h3><div class="actions">${btn('rename','Edit module')} ${btn('addCard','Add card')} ${btn('importPack','Import study pack')}</div></div>
  ${studyControls(guides,guide,all)}
  <div class="metrics">${[['Module time',duration(time)],['Due',due.length+' / '+cards.length],['Reviews',cards.reduce((s,c)=>s+c.reviews,0)]].map(([k,v])=>`<div class="metric"><small>${k}</small><strong>${v}</strong></div>`).join('')}</div>`;
  if(study.page==='Notes'&&guide)return header+studyNotes(guide);
  const library=()=>`<section class="panel"><h2>Card library <small>(${cards.length})</small></h2>${cards.map(c=>`<div class="entry"><div><strong class="cardText">${escapeHtml(c.q)}</strong><details><summary>Answer</summary><p class="note">${escapeHtml(c.a)}</p><small>${escapeHtml(c.source||"")}</small></details>${c.sample?'<small>Sample card</small>':''}</div><div class="entry-actions">${btn('editCard','Edit',`data-id="${c.id}"`)}${btn('deleteCard','Delete',`data-id="${c.id}"`)}</div></div>`).join('')||'<p class="empty">Your questions will appear here.</p>'}</section>`;
  if(study.page==='Library')return header+library();
  const rating=c?`<div class="actions">${btn('again','Again · 10 min',`data-id="${c.id}"`)}${btn('got','Remembered',`data-id="${c.id}"`)}</div>`:'';
  const review=`<section class="panel studyCard"><h2>${practice?'Practice · '+(cards.length?study.index+1:0)+' of '+cards.length:'Card review'}</h2>
    ${practice?'<small>Practice leaves review dates unchanged.</small>':''}
    ${c?`<small>${escapeHtml(c.sample?'Sample card':[c.topic,c.kind].filter(Boolean).join(' · '))}</small>
      ${studyQuestion(c)}
      ${reveal?`<div class="feedback"><p class="note">${escapeHtml(c.a)}</p><small>${escapeHtml(c.source||'')}</small></div>${practice?'':rating}`:btn('reveal','Show answer','class="primary"')}
      ${practice?`<div class="actions">${btn('prevStudy','Previous')}${btn('nextStudy',study.index===cards.length-1?'Start again':'Next')}</div>`:''}`:
      `<p class="empty">${cards.length?'All caught up. Next review '+new Date(Math.min(...cards.map(c=>c.due))).toLocaleString('en-GB')+'.':'No cards in this selection.'}</p>`}</section>`;
  return header+review+(guides.length?'<details class="lesson"><summary>Module activity</summary>':'')+`<section class="panel"><h2>Last seven days</h2>${Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()-i);const ms=total(dailyEntries(day(d)).filter(e=>e.activity===a.id));return `<div class="row"><span>${d.toLocaleDateString('en-GB',{weekday:'short',day:'numeric'})}</span><small>${duration(ms)}</small></div><div class="bar"><i style="width:${Math.min(100,ms/3600000*25)}%"></i></div>`}).join('')}</section>`+(guides.length?'</details>':library());
}
const settingsMenu=$('#displaySettings');
document.addEventListener('click',event=>{
  if(settingsMenu?.open && !settingsMenu.contains(event.target))settingsMenu.open=false;
},true);
document.addEventListener('keydown',event=>{
  if(event.key==='Escape' && settingsMenu?.open){
    settingsMenu.open=false;
    settingsMenu.querySelector('summary').focus();
  }
});
const systemTheme=matchMedia('(prefers-color-scheme: dark)');
function applyDisplaySettings(){
  const {theme='system',fontSize='standard'}=data?.preferences||{};
  if($('#theme')) $('#theme').value=theme;
  if($('#fontSize')) $('#fontSize').value=fontSize;
  document.documentElement.dataset.theme=theme==='system'?(systemTheme.matches?'dark':'light'):theme;
  document.documentElement.dataset.fontSize=fontSize;
}
systemTheme.addEventListener?.('change',applyDisplaySettings);
if($('#displaySettings')) $('#displaySettings').onchange=e=>guard(async()=>{
  const {id,value}=e.target;
  if(id!=='theme' && id!=='fontSize')return;
  try{
    await change(d=>{d.preferences={...d.preferences,[id]:value}});
  }finally{
    applyDisplaySettings();
  }
});
function render(){
  if(!data)return;
  applyDisplaySettings();
  const expanded=new Set(Array.from(document.querySelectorAll('.session[open]'),el=>el.dataset.session));
  const exited=focusSession&&(!runningStudy()||data.timer.id!==focusSession.session);
  const scroll=exited?focusSession.scroll:0;
  if(exited)leaveStudy();
  document.body.classList.toggle('studying',Boolean(focusSession));
  $('#workspace').innerHTML=focusSession?modulePage():diary();
  if(!focusSession){
    const group=$('.pagehead>div');
    group?.insertAdjacentHTML('afterbegin',runningStudy()?btn('resumeStudy','Resume study'):btn('pickStudy','Study cards'));
  }
  if(exited)window.scrollTo(0,scroll);
  updateDial();
  document.querySelectorAll('.session').forEach(el=>{el.open=expanded.has(el.dataset.session)});
  document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-current',String(b.dataset.view===(view==='module'?'modules':view))));
}
const field=(label,name,value='',type='text')=>`<label>${label}<input type="${type}" name="${name}" value="${escapeHtml(value)}" required ${type==='datetime-local'?'step="any"':''} ${type==='text'?'maxlength="100"':''}></label>`;
const area=(label,name,value,required=true)=>`<label>${label}<textarea name="${name}" aria-label="${label}" maxlength="6000" ${required?'required':''}>${escapeHtml(value)}</textarea></label>`;
const localDate=n=>day(new Date(n))+'T'+new Date(n).toTimeString().slice(0,8);
let submitDialog;
function dialog(title,fields,save){
  $('#dialogForm .primary').disabled=false;$('#dialogForm .primary').textContent='Save';$('#dialogTitle').textContent=title;$('#fields').innerHTML=fields;
  const newActivity=$('#newActivityFields input');if(newActivity)newActivity.disabled=true;
  submitDialog=save;$('#modal').showModal();
}
const addActivityOption='<option value="+new">+ Add activity…</option>';
function addActivity(d,name,kind){
  const label=String(name||'').trim();
  if(!label || d.activities.some(a=>a.name.toLowerCase()===label.toLowerCase()))throw Error('Enter a unique activity name.');
  const id=uid();
  d.activities.push({id,name:label,kind});
  return id;
}
function logEntry(id){
  const e=data.entries.find(e=>e.id===id);
  const end=e?.end??Math.min(Date.now(),+new Date(selectedDay+'T23:59:00'));
  dialog(e?'Edit entry':'Log time',`<label>Activity<select name="activity" aria-label="Activity">${options(e?.activity||selected)}${addActivityOption}</select></label><div id="newActivityFields" hidden>${field('New activity name','newActivity')}</div>`+
    field('From','start',e?localDate(e.start):'','datetime-local')+field('Until','end',localDate(end),'datetime-local')+area('Note','note',e?.note||'',false),
    async f=>{
      const start=e && +new Date(f.start)===+new Date(localDate(e.start))?e.start:+new Date(f.start);
      const end=e && +new Date(f.end)===+new Date(localDate(e.end))?e.end:+new Date(f.end);
      if(!(end>start) || end>Date.now())throw Error('Choose an end after the start and in the past.');
      await change(d=>{
        if(d.entries.some(x=>x.id!==id && start<(x.end??Infinity) && end>x.start))throw Error('This overlaps another recorded activity.');
        const activityId=f.activity==='+new'?addActivity(d,f.newActivity,'other'):f.activity;
        const previous=d.entries.filter(x=>x.id!==id && x.start<start).sort((a,b)=>b.start-a.start)[0];
        const consecutive=previous?.end===start && previous.activity===activityId;
        const session=e?.session||(consecutive?previous.session:null)||uid();
        const record={id:id||uid(),session,activity:activityId,start,end,note:f.note.trim()};
        if(e)d.entries[d.entries.findIndex(x=>x.id===id)]=record;else d.entries.push(record);
      });
    });
}
async function action(name,id){
  if(name==='pickStudy')return pickStudy();
  if(name==='resumeStudy')return beginStudy(null,true);
  if(name==='endStudy')return finishStudy();
  if(studyAction(name,id)){if(focusSession)window.scrollTo(0,0);return}
  if(name==='markStreak'||name==='unmarkStreak'){
    if(!editingStreak || !calendarVisible('showStreak') || id>day())return;
    await change(d=>{
      d.streakDays??={};
      if(name==='markStreak')d.streakDays[id]=true;
      else delete d.streakDays[id];
    });
    return;
  }
  if(calendarAction(name,id))return;
  if(name==='retry'){await synchronize();render();return}
  if(name==='resolve'){if(confirm('Use this device for conflicting records and retain other changes from both devices?'))await synchronize(true);render();return}
  if(name==='start'||name==='track'){selected=id||selected;await start(selected);return}
  if(name==='switch'){
    const current=data.entries.find(e=>e.end===null);
    if(!current)return;
    const choices=data.activities.filter(a=>a.id!==current.activity).map(a=>`<option value="${a.id}">${escapeHtml(a.name)}</option>`).join('');
    dialog('Switch activity',`<p>Finish ${escapeHtml(activity(current.activity).name)} and start timing the next activity now.</p><label>Next activity<select name="next">${choices}</select></label>`,f=>start(f.next));
    $('#dialogForm .primary').textContent='Switch and start';return;
  }
  if(name==='pause'||name==='finish'){const now=Date.now();await change(d=>{closeSegment(d,now);if(name==='finish')d.timer=null});return}
  if(name==='breakdown'){tell(activity(id).name+' · '+duration(total(dailyEntries().filter(e=>e.activity===id))));return}
  if(name==='log'||name==='editEntry'){logEntry(id);return}
  if(name==='deleteEntry'){
    const entry=data.entries.find(e=>e.id===id && e.end!==null);
    if(!entry)return;
    const label=escapeHtml(activity(entry.activity).name);
    dialog('Delete entry',`<p>Delete ${label} from ${clock(entry.start)} to ${clock(entry.end)}? This also updates Google Sheets and Calendar.</p>`,()=>change(d=>{
      d.entries=d.entries.filter(e=>e.id!==id);
      if(d.timer?.id===entry.session && !d.entries.some(e=>e.session===entry.session))d.timer=null;
    }));
    $('#dialogForm .primary').textContent='Delete entry';return;
  }
  if(name==='note'){dialog('Daily reflection',area('Reflection','note',data.notes[selectedDay]||'',false),f=>change(d=>d.notes[selectedDay]=f.note.trim()));return}
  if(name==='addModule'){
    dialog('Add module',field('Name','name'),f=>change(d=>{addActivity(d,f.name,'module')}));
    return;
  }
  if(name==='rename'){
    const id=moduleId;
    dialog('Edit module',field('Module name','name',activity(id).name),f=>change(d=>{
      const label=f.name.trim();
      if(!label)throw Error('Enter a module name.');
      if(d.activities.some(a=>a.id!==id && a.name.toLowerCase()===label.toLowerCase()))throw Error('An activity already has that name.');
      d.activities.find(a=>a.id===id).name=label;
    }));
    return;
  }
  if(name==='deleteCard'){
    const card=data.cards.find(c=>c.id===id);
    if(!card)return;
    dialog('Delete revision card',`<p>Delete this card?</p><p class="note">${escapeHtml(card.q)}</p>`,async ()=>{
      reveal=false;
      await change(d=>{d.cards=d.cards.filter(c=>c.id!==id)});
    });
    $('#dialogForm .primary').textContent='Delete card';
    return;
  }
  if(name==='addCard'||name==='editCard'){
    const c=data.cards.find(c=>c.id===id), module=moduleId;
    dialog(c?'Edit card':'New revision card',area('Question','q',c?.q||'')+area('Answer','a',c?.a||''),f=>change(d=>{
      const q=f.q.trim(),a=f.a.trim();if(!q||!a)throw Error('Enter both a question and an answer.');
      reveal=false;
      if(c)Object.assign(d.cards.find(x=>x.id===id),{q,a});
      else d.cards.push({id:uid(),module,q,a,...(study.id?{pack:study.id,topic:study.topic||'General',kind:study.kind||'Recall'}:{}),due:0,level:0,reviews:0});
    }));return;
  }
  if(name==='chooseStudy'||name==='reveal'){study.pick=id;reveal=true;render();if(focusSession)$('.feedback')?.scrollIntoView({block:'nearest'});return}
  if(name==='again'||name==='got'){
    reveal=false;await change(d=>{const c=d.cards.find(x=>x.id===id);c.reviews++;c.level=name==='again'?0:Math.min(5,c.level+1);c.due=Date.now()+[600000,86400000,259200000,604800000,1209600000,2592000000][c.level]});if(focusSession)window.scrollTo(0,0);return;
  }

}
async function guard(fn){try{await fn()}catch(e){tell(e.message||'Unable to save the diary.')}}
$('#admin').href=ADMIN_URL;
$('#unlock').onsubmit=e=>{e.preventDefault();guard(()=>unlock(e.target.querySelector('input[type=password]').value.trim()))};
$('#unlock button').disabled=false;
$('#nav').onclick=e=>{if(e.target.dataset.view && (e.target.dataset.view!=='dashboard'||adminMode)){view=e.target.dataset.view;calendarMode=view==='dashboard'?'month':'day';render();void synchronize()}};
// Cached Pages HTML may still use the old control ID.
$('#logout, #lock')?.addEventListener('click',()=>location.reload());
$('#workspace').onclick=e=>{const b=e.target.closest('[data-action]');if(b){const menu=b.closest('.entry-menu');if(menu)menu.open=false;guard(()=>action(b.dataset.action,b.dataset.id))}};
$('#workspace').onchange=e=>guard(async()=>{
  if(e.target.dataset.study){changeStudy(e.target.dataset.study,e.target.value);if(focusSession)window.scrollTo(0,0);return}
  const calendar=e.target.dataset.calendar;
  if(calendar==='showStreak'||calendar==='showActivities'){
    const visible=e.target.checked;
    if(calendar==='showStreak' && !visible)editingStreak=false;
    await change(d=>{d.preferences={...d.preferences,[calendar]:visible}});
    return;
  }
  if(e.target.id==='date'&&e.target.value){selectedDay=e.target.value;render()}
  if(e.target.id==='pick'){
    const id=e.target.value;
    if(id==='+new'){
      e.target.value=selected;
      dialog('Add activity',field('Name','name'),async f=>{
        let newId;
        await change(d=>{newId=addActivity(d,f.name,'other')});
        await selectActivity(newId);
      });
    }else{
      await selectActivity(id);
    }
  }
  if(e.target.id==='estimate'){
    const minutes=Number(e.target.value);
    if(!Number.isInteger(minutes)||minutes<1||minutes>1440){render();throw Error('Enter an estimate between 1 and 1440 minutes.')}
    const id=selected;await change(d=>{d.activities.find(a=>a.id===id).estimateMinutes=minutes});
  }
});
async function selectActivity(id){
  if(data.entries.some(x=>x.end===null)){await start(id);return}
  if(data.timer && data.timer.activity!==id)await change(d=>d.timer=null);
  selected=id;render();
}
$('#dialogForm').onchange=e=>{
  const wrapper=$('#newActivityFields');
  if(!wrapper||e.target.name!=='activity')return;
  wrapper.hidden=e.target.value!=='+new';
  const input=wrapper.querySelector('input');input.disabled=wrapper.hidden;
  if(!wrapper.hidden)input.focus();
};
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
  updateDial();
  if(focusSession&&$('#focusClock'))$('#focusClock').textContent=digits(sessionMs());
  const live=document.querySelectorAll('#workspace [data-running]');
  if(live.length){
    const group=groupSessions(dailyEntries()).find(rows=>rows.at(-1).end===null);
    if(group)live.forEach(el=>{
      el.textContent=entryTiming(el.dataset.running==='session'?group:[group.at(-1)]);
    });
  }
},1000);
const fromAdmin=new URLSearchParams(location.hash.slice(1)).get('unlock');
const adminProof=new URLSearchParams(location.hash.slice(1)).get('admin');
if(fromAdmin){history.replaceState(null,'',location.pathname+location.search);guard(()=>unlock(fromAdmin,adminProof))}
