let calendarMode='day', adminMode=false, activeModule='', showLibrary=false;
const palette=['#286346','#80ae8d','#b98a51','#657e9d','#9b7994','#639b9e','#9caa61','#ab795e'];
const monthDate=()=>new Date(selectedDay+'T12:00');
function prettyDate(d,options){return d.toLocaleDateString('en-GB',options)}
function heading(){
  const month=calendarMode==='month';
  const title=prettyDate(monthDate(),month?{month:'long',year:'numeric'}:{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  return `<div class="datebar"><div class="datecontrols">${btn('prev','‹','aria-label="Previous period"')}<h2>${title}</h2>${btn('next','›','aria-label="Next period"')}</div><div class="switch">${btn('today','Today')}${btn('showDay','Day',`aria-pressed="${!month}"`)}${btn('showMonth','Month',`aria-pressed="${month}"`)}</div></div>`;
}
function calendar(){
  const first=monthDate();first.setDate(1);
  const end=new Date(first);end.setMonth(end.getMonth()+1);end.setDate(0);
  let html='';
  for(let i=0;i<(first.getDay()+6)%7;i++)html+='<span class="blank"></span>';
  for(let i=1;i<=end.getDate();i++){
    const d=new Date(first);d.setDate(i);const key=day(d),rows=dailyEntries(key);
    const preview=rows.slice(0,2).map(e=>`<small>${clock(e.from)} ${escapeHtml(activity(e.activity).name)}</small>`).join('');
    html+=`<button class="cell ${key===day()?'current':''}" data-action="dateCell" data-id="${key}" aria-label="${key}, ${rows.length} entries"><b>${i}</b>${preview}${rows.length>2?`<small>+${rows.length-2} more</small>`:''}${rows.length?`<i class="dot"></i>`:''}</button>`;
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
function timerPane(){
  const running=data.entries.some(e=>e.end===null);
  return `<section class="timer"><div><label for="pick">Activity</label><select aria-label="Timer activity" id="pick">${options(selected)}</select></div><div><small>${running?'Running':data.timer?'Paused':'Timer'}</small><div class="digits" id="digits">${digits(sessionMs())}</div></div><div class="actions">${btn(running?'pause':'start',running?'Pause':data.timer?'Resume':'Start timer','class="primary"')}${data.timer?btn('finish','Finish'):''}</div></section>`;
}
function diary(){
  const admin=view==='dashboard',month=calendarMode==='month';
  return `<div class="pagehead"><h1>${admin?'Dashboard':'Quick entry'}</h1><div>${btn('addActivity','Add activity')} ${btn('log','Log time','class="primary"')}</div></div>
  ${admin?'':timerPane()}${heading()}${month?calendar():''}
  ${admin?analytics():''}
  ${!month?`<section class="panel"><div class="row"><h2>Day timeline</h2>${btn('note',data.notes[selectedDay]?'Edit note':'Add note')}</div>${entriesHtml(dailyEntries())}${data.notes[selectedDay]?`<p class="note">${escapeHtml(data.notes[selectedDay])}</p>`:''}</section>`:''}
  <section class="panel"><div class="row"><h2>Revision cards</h2>${btn('library',showLibrary?'Close':'Browse modules')}</div>${showLibrary?`<div class="modulelist">${data.activities.filter(a=>a.kind==='module').map(a=>btn('module',escapeHtml(a.name),`data-id="${a.id}" aria-pressed="${activeModule===a.id}"`)).join(' ')} ${btn('addModule','Add module')}</div>${activeModule?modulePage():''}`:''}</section>
  <details class="extras"><summary>Sync details and backup</summary><p>Your diary syncs when online. Open each older device once to bring its saved modules across.</p>${btn('retry','Sync now')} ${btn('export','Download backup')} ${btn('import','Restore file')} ${syncMessage==='Sync conflict'?btn('resolve','Keep this device’s conflicting edits'):''}<input hidden id="file" type="file" accept=".json,application/json"></details>`;
}
function calendarAction(name,id){
  if(name==='prev'||name==='next'){
    const d=monthDate(),step=name==='prev'?-1:1;
    if(calendarMode==='month'){d.setDate(1);d.setMonth(d.getMonth()+step)}else d.setDate(d.getDate()+step);
    selectedDay=day(d);
  }else if(name==='today')selectedDay=day();
  else if(name==='showDay'||name==='showMonth')calendarMode=name==='showDay'?'day':'month';
  else if(name==='dateCell'){selectedDay=id;calendarMode='day'}
  else if(name==='library')showLibrary=!showLibrary;
  else if(name==='module'){activeModule=id;moduleId=id;reveal=false}
  else return false;
  render();return true;
}
