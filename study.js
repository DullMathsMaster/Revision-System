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
function studyControls(guides,guide,all){
  if(!guides.length)return '';
  const options=items=>[...new Set(items.filter(Boolean))].map(t=>[t,t]);
  return '<div class="studyFilters">'+studySelect('id','Submodule',guides.map(g=>[g.id,g.title]),'All cards')+
    (guide?studySelect('topic','Topic',options([...guide.sections.map(s=>s.topic),...all.map(c=>c.topic)]),'All topics')+
      (study.page==='Notes'?'':studySelect('kind','Question type',options(all.map(c=>c.kind)),'All types')):'')+'</div>'+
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
