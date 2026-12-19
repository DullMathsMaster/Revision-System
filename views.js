let calendarMode='day', adminMode=false, activeModule='', showLibrary=false;
const palette=['#286346','#80ae8d','#b98a51','#657e9d','#9b7994','#639b9e','#9caa61','#ab795e'];
const monthDate=()=>new Date(selectedDay+'T12:00');
let editingStreak=false;
const calendarVisible=key=>data.preferences?.[key]!==false;
function calendarControls(){
  const streakVisible=calendarVisible('showStreak');
  const today=day();
  const kept=key=>Boolean(data.streakDays?.[key]);
  const cursor=new Date(today+'T12:00');
  if(!kept(today))cursor.setDate(cursor.getDate()-1);
  let count=0;
  while(kept(day(cursor))){
    count++;
    cursor.setDate(cursor.getDate()-1);
  }
  function filter(key,label){
    return `<label><input type="checkbox" data-calendar="${key}" ${calendarVisible(key)?'checked':''}>${label}</label>`;
  }
  return `<section class="calendar-controls" aria-label="Calendars">
    <strong>Calendars</strong>${filter('showActivities','Activities')}${filter('showStreak','Streak')}
    ${streakVisible?`<span>Current streak · ${count} ${count===1?'day':'days'}</span>
      ${btn('editStreak',editingStreak?'Done':'Edit streak',`aria-pressed="${editingStreak}"`)}
      ${editingStreak && !kept(today)?btn('markStreak','Check off today',`data-id="${today}"`):''}`:''}
  </section>`;
}
function prettyDate(d,options){return d.toLocaleDateString('en-GB',options)}
function heading(){
  const month=calendarMode==='month';
  const title=prettyDate(monthDate(),month?{month:'long',year:'numeric'}:{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  return `<div class="datebar"><div class="datecontrols">${btn('prev','‹','aria-label="Previous period"')}<h2>${title}</h2>${btn('next','›','aria-label="Next period"')}</div><div class="switch">${btn('today','Today')}${btn('showDay','Day',`aria-pressed="${!month}"`)}${btn('showMonth','Month',`aria-pressed="${month}"`)}</div></div>`;
}
const streakFlame = `<svg class="streak-flame" viewBox="0 0 24 28" aria-hidden="true" focusable="false">
  <path class="flame-tip" fill="#ef6324" stroke="#99401c" stroke-width="1" d="M13 1c2 7-3 9-1 13 2-1 4-4 4-7 4 4 7 10 5 15-2 4-5 5-9 5-6 0-10-4-10-10 0-3 2-7 5-10-1 4 0 6 1 7 0-5 5-8 5-13Z"/>
  <path class="flame-core" fill="#ffcf59" d="M12 13c1 4-2 6-1 9 2-1 3-3 4-5 2 3 3 6 1 8-2 2-6 2-8-1-2-4 2-7 4-11Z"/>
</svg>`;
function calendar(){
  const first=monthDate();first.setDate(1);
  const end=new Date(first);end.setMonth(end.getMonth()+1);end.setDate(0);
  let html='';
  for(let i=0;i<(first.getDay()+6)%7;i++)html+='<span class="blank"></span>';
  for(let i=1;i<=end.getDate();i++){
    const d=new Date(first);d.setDate(i);
    const key=day(d),sessions=calendarVisible('showActivities')?groupSessions(dailyEntries(key)):[];
    const checked=calendarVisible('showStreak') && Boolean(data.streakDays?.[key]);
    const edit=editingStreak && calendarVisible('showStreak');
    const preview=sessions.slice(0,2).map(([first])=>`<small>${clock(first.from)} ${escapeHtml(activity(first.activity).name)}</small>`).join('');
    const count=sessions.length;
    const summary=[key,calendarVisible('showActivities')?`${count} sessions`:'',calendarVisible('showStreak')?(checked?'Streak kept':'Streak unchecked'):''].filter(Boolean).join(', ');
    html+=`<button class="cell ${key===day()?'current':''}" data-action="${edit?(checked?'unmarkStreak':'markStreak'):'dateCell'}" data-id="${key}" aria-label="${summary}" ${edit?`aria-pressed="${checked}"`:''} ${edit && key>day()?'disabled':''}><b>${i}</b>${checked?streakFlame:''}${preview}${count>2?`<small>+${count-2} more</small>`:''}${count?`<span class="session-count" aria-hidden="true">${count}</span>`:''}</button>`;
  }
  return `<div class="calendar">${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(w=>'<span class="weekday">'+w+'</span>').join('')}${html}</div>`;
}
function analytics(){
  const rows=calendarMode==='day'?dailyEntries():Array.from({length:new Date(monthDate().getFullYear(),monthDate().getMonth()+1,0).getDate()},(_,i)=>{const d=monthDate();d.setDate(i+1);return dailyEntries(day(d))}).flat();
  const amounts=data.activities.map(a=>({a,ms:total(rows.filter(e=>e.activity===a.id))})).filter(x=>x.ms>0).sort((a,b)=>b.ms-a.ms);
  const sum=total(rows);let pos=0;
  const segments=amounts.map((x,i)=>{const from=pos;pos+=100*x.ms/sum;return palette[i%palette.length]+' '+from+'% '+pos+'%'}).join(',');
  return `<section class="panel"><h2>Time by activity</h2><div class="distribution"><div class="pie" style="background:${sum?'conic-gradient('+segments+')':'#e4ebe5'}"><span>${duration(sum)}<small>recorded</small></span></div><div class="legend">${amounts.map(({a,ms},i)=>`<div><i style="background:${palette[i%palette.length]}"></i><span>${escapeHtml(a.name)}</span><b>${duration(ms)}</b><small>${Math.round(ms/sum*100)}%</small></div>`).join('')||'<p>No time recorded in this period.</p>'}</div></div></section>`;
}
function estimateFor(id){
  const a=activity(id);
  return Number(a?.estimateMinutes)||({module:25,break:10,meal:30,sleep:480,other:30}[a?.kind]||25);
}
function updateDial(){
  if(!data)return;
  const elapsed=sessionMs();
  let title='Revision diary';
  if(data.timer){
    const running=data.entries.some(entry=>entry.end===null);
    title=running?digits(elapsed):digits(elapsed)+' · Paused';
  }
  if(document.body.classList.contains('studying'))title='Study cards';
  if(document.title!==title)document.title=title;
  const dial=$('#dial');if(!dial)return;
  const target=estimateFor(selected)*60000,difference=target-elapsed;
  dial.style.setProperty('--progress',Math.min(1,elapsed/target)*360+'deg');
  dial.classList.toggle('overtime',difference<0);
  $('#digits').textContent=digits(elapsed);
  $('#remaining').textContent=difference<0?duration(-difference)+' over estimate':duration(difference)+' remaining';
}
function timerPane(){
  const running=data.entries.some(e=>e.end===null);
  return `<section class="timer timer-panel" aria-label="Activity timer"><div class="dial" id="dial"><div class="clockface"><small>${running?'Running':data.timer?'Paused':'Ready'}</small><div class="digits" id="digits">${digits(sessionMs())}</div><span id="remaining"></span></div></div>
    <div class="timer-controls"><label for="pick">Activity</label><select aria-label="Timer activity" id="pick">${options(selected)}${addActivityOption}</select>
    <label for="estimate">Estimated duration</label><div class="estimate-field"><input id="estimate" type="number" min="1" max="1440" step="1" value="${estimateFor(selected)}"><span>minutes</span></div>
    <div class="actions">${btn(running?'pause':'start',running?'Pause':data.timer?'Resume':'Start timer','class="primary"')}${data.timer?btn('finish','Finish'):''}</div></div></section>`;
}
function diary(){
  const admin=view==='dashboard',month=calendarMode==='month';
  return `<div class="pagehead"><h1>${admin?'Dashboard':'Quick entry'}</h1><div>${btn('log','Log time','class="primary"')}</div></div>
  ${admin?'':timerPane()}${heading()}${calendarControls()}${month?calendar():''}
  ${!month && calendarVisible('showStreak')?`<section class="panel row"><h2>Streak</h2>${editingStreak && selectedDay<=day()?btn(data.streakDays?.[selectedDay]?'unmarkStreak':'markStreak',data.streakDays?.[selectedDay]?'Uncheck day':'Check off day',`data-id="${selectedDay}"`):(data.streakDays?.[selectedDay]?`<span class="streak-kept">${streakFlame} Kept</span>`:'Unchecked')}</section>`:''}
  ${admin && calendarVisible('showActivities')?analytics():''}
  ${!month && calendarVisible('showActivities')?`<section class="panel"><div class="row"><h2>Day timeline</h2>${btn('note',data.notes[selectedDay]?'Edit note':'Add note')}</div>${entriesHtml(dailyEntries())}${data.notes[selectedDay]?`<p class="note">${escapeHtml(data.notes[selectedDay])}</p>`:''}</section>`:''}
  <section class="panel"><div class="row"><h2>Revision cards</h2><div class="actions">${showLibrary?btn('addModule','Add module'):''}${btn('library',showLibrary?'Close':'Browse modules')}</div></div>${showLibrary?`<div class="modulelist">${data.activities.filter(a=>a.kind==='module').map(a=>btn('module',escapeHtml(a.name),`data-id="${a.id}" aria-pressed="${activeModule===a.id}"`)).join(' ')}</div>${activeModule && activity(activeModule)?modulePage():''}`:''}</section>
${syncMessage==='Sync conflict'?btn('resolve','Resolve conflicting edits'):''}`;
}
function calendarAction(name,id){
  if(name==='prev'||name==='next'){
    const d=monthDate(),step=name==='prev'?-1:1;
    if(calendarMode==='month'){d.setDate(1);d.setMonth(d.getMonth()+step)}else d.setDate(d.getDate()+step);
    selectedDay=day(d);
  }else if(name==='today'){selectedDay=day();calendarMode='day'}
  else if(name==='showDay'||name==='showMonth')calendarMode=name==='showDay'?'day':'month';
  else if(name==='dateCell'){selectedDay=id;calendarMode='day'}
  else if(name==='editStreak')editingStreak=!editingStreak;
  else if(name==='library')showLibrary=!showLibrary;
  else if(name==='module'){activeModule=activeModule===id?'':id;moduleId=activeModule;reveal=false}
  else return false;
  render();return true;
}
