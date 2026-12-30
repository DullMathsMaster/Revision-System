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
  const glossary=(raw.glossary??[]).map(t=>({
    term:text(t.term,120),aliases:(t.aliases??[]).map(a=>text(a,120)),
    definition:text(t.definition),example:text(t.example)
  }));
  if(glossary.length)makeGlossary(glossary);
  const sections=(raw.sections||[]).map(s=>({
    topic:text(s.topic,80),title:text(s.title,150),source:text(s.source,300),
    ...(s.check?{check:{question:text(s.check.question),answer:text(s.check.answer)}}:{}),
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
    return {pack,ref,q,...(c.testOnly===true&&c.kind==="MCQ"?{testOnly:true}:{}),a:text(c.answer),topic,kind:text(c.kind,40),source:text(c.source,300)};
  });
  if(!cards.length&&!sections.length)throw Error('Empty study pack.');
  return {guide:{id:pack,title,sections,...(glossary.length?{glossary}:{})},cards};
}

function addPack(d,module,raw){
  const activity=d.activities.find(m=>m.kind==='module'&&m.id===module);
  if(!activity)throw Error('Choose an existing module.');
  const {guide,cards}=parsePack(raw,activity.name);
  if(raw.createOnly===true){
    const normal=s=>s.trim().replace(/\s+/g,' ').toLowerCase();
    const duplicate=activity.guides?.some(g=>g.id===guide.id||normal(g.title)===normal(guide.title));
    const used=d.cards.some(c=>c.module===module&&c.pack===guide.id)||
      Object.values(d.testAttempts||{}).some(a=>a.module===module&&a.pack===guide.id);
    if(duplicate||used)throw Error('A submodule with this name or ID already exists. Nothing was changed.');
  }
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
    selectPack(pending.id.trim());rememberPack();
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
      preview.textContent=(raw.createOnly===true?'New page · ':'')+raw.title+' · '+added+' new cards · '+updated+' updated · '+(raw.sections||[]).length+' note sections · '+raw.cards.filter(c=>c.testOnly).length+' test-only questions.'+(raw.createOnly===true?' Existing pages stay unchanged.':' Matching notes and card text will be replaced. Review progress stays intact.');
      pending=raw;save.disabled=false;
    }catch(e){preview.textContent=e.message}
  };
}
function studySelect(field,label,values,all){
  return '<label>'+label+'<select data-study="'+field+'">'+[['',all],...values].map(([v,l])=>
    '<option value="'+escapeHtml(v)+'" '+(study[field]===v?'selected':'')+'>'+escapeHtml(l)+'</option>').join('')+'</select></label>';
}
// Store a question version once so older attempts survive later pack edits.
function testQuestion(c){
  if(c.kind!=='MCQ')return null;
  const [stem,...lines]=c.q.split(/\r?\n/);
  const options=lines.map((line,i)=>line.match(/^([A-D])[.)]?\s+(.+)$/)?.slice(1));
  const answer=c.a.match(/^([A-D])\.\s*([\s\S]+)/);
  if(!answer||options.length!==4||options.some((o,i)=>o?.[0]!=='ABCD'[i]))return null;
  return {card:c.id,topic:c.topic,stem,options:options.map(o=>o[1]),key:answer[1],why:answer[2],source:c.source};
}
function testBank(){
  return data.cards.filter(c=>c.module===moduleId&&(!study.id||c.pack===study.id)&&(!study.topic||c.topic===study.topic)).map(testQuestion).filter(Boolean);
}
function testHistory(){
  return Object.entries(data.testAttempts||{}).filter(([,a])=>a.module===moduleId&&(!study.id||a.pack===study.id))
    .sort((a,b)=>b[1].end-a[1].end);
}
function testAnswers(a){
  return a.answers.map(([id,pick])=>({q:data.testItems[id],pick}));
}
function testScore(rows){
  const correct=rows.filter(r=>r.pick===r.q.key).length;
  return correct+' / '+rows.length+' · '+Math.round(100*correct/rows.length)+'%';
}
function testFeedback(q,pick){
  const ok=pick===q.key;
  const choice=k=>k+' · '+escapeHtml(q.options['ABCD'.indexOf(k)]);
  return '<div class="testFeedback '+(ok?'right':'wrong')+'"><strong>'+(ok?'✓ Correct':'Incorrect · You chose '+choice(pick))+
    '</strong><p>Correct answer · '+choice(q.key)+'</p><p>'+escapeHtml(q.why)+'</p><small>'+escapeHtml(q.source||q.topic||'')+'</small></div>';
}
function testSummary(id,a){
  const rows=testAnswers(a),missed=rows.filter(r=>r.pick!==r.q.key);
  const date=new Date(a.end).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
  const detail=items=>items.map(({q,pick})=>'<div class="testDetail"><small>'+escapeHtml(q.topic||'')+'</small><p>'+escapeHtml(q.stem)+'</p>'+testFeedback(q,pick)+'</div>').join('');
  return '<details class="testAttempt" '+(study.result===id?'open':'')+'><summary><strong>'+testScore(rows)+'</strong> · '+digits(a.elapsed)+
    '<small>'+date+' · '+escapeHtml(a.label)+' · '+missed.length+' missed</small></summary>'+
    (missed.length?btn('testRetry','Retry missed ('+missed.length+')','data-id="'+escapeHtml(id)+'"')+detail(missed):'<p>All correct.</p>')+
    (missed.length<rows.length?'<details><summary>Correct answers</summary>'+detail(rows.filter(r=>r.pick===r.q.key))+'</details>':'')+'</details>';
}
function testRound(bank,limit){
  const last=new Map();
  for(const [,a] of testHistory()){
    for(const [id] of a.answers){
      const key=data.testItems[id].card;
      if(!last.has(key))last.set(key,a.end);
    }
  }
  const pool=shuffledIds(bank.map((_,id)=>({id}))).map(i=>bank[i]);
  if(limit>=pool.length)return pool;
  const out=[],topics=new Set();
  while(out.length<limit){
    const rank=q=>[last.has(q.card)?1:0,topics.has(q.topic)?1:0,last.get(q.card)||0];
    pool.sort((a,b)=>{
      const x=rank(a),y=rank(b);
      return x[0]-y[0]||x[1]-y[1]||x[2]-y[2];
    });
    const next=pool.shift();out.push(next);topics.add(next.topic);
  }
  return out;
}
function testPage(){
  const run=study.test;
  let html='<section class="panel testPanel" tabindex="-1">';
  if(run){
    const q=run.questions[run.index],pick=run.picks[run.index];
    return html+'<div class="row"><strong>Question '+(run.index+1)+' of '+run.questions.length+'</strong>'+btn('testQuit','Discard test')+'</div>'+
      '<progress aria-label="Questions answered" value="'+run.picks.length+'" max="'+run.questions.length+'"></progress>'+
      '<small>'+escapeHtml(q.topic||'')+'</small><h2>'+escapeHtml(q.stem)+'</h2>'+
      q.options.map((text,i)=>{
        const k='ABCD'[i];
        return btn('testPick',k+' · '+escapeHtml(text),'class="studyChoice '+(pick&&k===q.key?'correct':pick===k?'missed':'')+'" data-id="'+k+'" '+(pick?'disabled':''));
      }).join('')+(pick?testFeedback(q,pick)+btn('testNext',run.index===run.questions.length-1?'Save result':'Next question','class="primary"'):'')+'</section>';
  }
  const bank=testBank(),history=testHistory();
  const result=data.testAttempts?.[study.result];
  const rows=result?testAnswers(result):[];
  const last=rows.at(-1);
  if(result)html+='<small>Test complete</small><h2>'+testScore(rows)+' · '+digits(result.elapsed)+'</h2><small>Final question</small><p>'+escapeHtml(last.q.stem)+'</p>'+testFeedback(last.q,last.pick);
  return html+'<h2>Multiple-choice test</h2>'+
    (bank.length?'<p>Choose one answer per question. You’ll see the explanation immediately. Time runs from start to your final answer, including breaks. Shorter tests prioritise unseen questions across topics.</p><div class="actions">'+
    (bank.length>15?btn('testMix','Mixed test · 15','class="primary"'):'')+btn('testStart','Full test · '+bank.length,bank.length>15?'':'class="primary"')+(bank.length>5?btn('testShort','Quick test · 5'):'')+btn('verifyBank','Check Google copy')+'</div>':
    '<p>No multiple-choice questions here. Try All topics.</p>')+
    '<h3>'+(study.result?'Results and past attempts':'Past attempts')+'</h3><small>Newest first · '+history.length+' completed</small>'+
    history.map(([id,a])=>testSummary(id,a)).join('')+'</section>';
}
function recordTest(d,run){
  d.testItems??={};d.testAttempts??={};
  if(d.testAttempts[run.id])return;
  const answers=run.questions.map((q,i)=>{
    const key=Object.keys(d.testItems).find(k=>JSON.stringify(d.testItems[k])===JSON.stringify(q))||uid();
    d.testItems[key]=q;
    return [key,run.picks[i]];
  });
  d.testAttempts[run.id]={module:run.module,pack:run.pack,label:run.label,end:run.end,elapsed:Math.max(0,run.end-run.start),answers};
}
async function testAction(name,id){
  const run=study.test;
  if(name==='testQuit'){
    if(run?.saving||!confirm('Discard this unfinished test? Completed attempts will stay in your history.'))return;
    delete study.test;
  }else if(!run){
    if(!['testStart','testShort','testMix','testRetry'].includes(name))return;
    const prior=name==='testRetry'?data.testAttempts[id]:null;
    const bank=prior?testAnswers(prior).filter(r=>r.pick!==r.q.key).map(r=>r.q):testBank();
    if(!bank.length)return;
    const questions=testRound(bank,name==='testShort'?5:name==='testMix'?15:bank.length);
    study.result=null;
    study.test={id:uid(),module:moduleId,pack:prior?.pack??study.id,label:prior?'Retry missed':(study.topic||'All topics')+(name==='testShort'?' · Quick':name==='testMix'?' · Mixed':' · Full'),
      questions,picks:[],index:0,start:Date.now()};
  }else if(!run.saving){
    if(name==='testPick'&&run.picks.length===run.index&&/^[A-D]$/.test(id)){
      run.picks.push(id);
      if(run.picks.length===run.questions.length)run.end=Date.now();
    }else if(name==='testNext'&&run.picks.length>run.index&&!run.end)run.index++;
    else if(name!=='testNext'||!run.end)return;
    if(run.end){
      run.saving=true;
      const owner=study;
      try{
        await change(d=>recordTest(d,run));
        owner.result=run.id;delete owner.test;
      }finally{run.saving=false;render()}
    }
  }else return;
  render();
  const panel=$('.testPanel');
  panel?.focus({preventScroll:true});panel?.scrollIntoView({block:'start'});
}


function hasTest(){
  return study.page==='Test'||data.cards.some(c=>c.module===moduleId&&(!study.id||c.pack===study.id)&&testQuestion(c))||testHistory().length>0;
}
// One page per imported guide. Remember the selection separately for each module.
const pageMemory=new Map();
function rememberPack(){
  pageMemory.set(moduleId,study.id);
  try{localStorage.setItem(storage+'.page.'+moduleId,study.id)}catch{}
}
function preferredPack(guides,fallback){
  let id=pageMemory.get(moduleId);
  try{id??=localStorage.getItem(storage+'.page.'+moduleId)}catch{}
  return id===''||guides.some(g=>g.id===id)?id:fallback;
}
function switchPack(id){
  const guides=activity(moduleId).guides||[];
  const guide=guides.find(g=>g.id===id);
  if(id&&!guide)return;
  const mode=study.page;
  selectPack(id);
  if(mode==='Notes'&&!guide?.sections.length||mode==='Test'&&!hasTest())study.page='Review';
  else study.page=mode;
  rememberPack();
}
function blockIds(guide,section){
  const occurrences=new Map();
  return section.blocks.map(block=>{
    const key=JSON.stringify(block),n=occurrences.get(key)||0;
    occurrences.set(key,n+1);
    return readingId(guide,section,block,n);
  });
}
function pageStats(guide){
  const cards=data.cards.filter(c=>c.module===moduleId&&(!guide||c.pack===guide.id)&&!c.testOnly);
  const ids=guide?guide.sections.flatMap(s=>blockIds(guide,s)):[];
  const done=ids.filter(id=>data.readBlocks?.[id]).length;
  const percent=readingPercent(done,ids.length);
  return (ids.length?percent+'% read · ':'')+cards.length+(cards.length===1?' card · ':' cards · ')+cards.filter(c=>c.due<=Date.now()).length+' due';
}
function packNavigation(guides){
  if(!guides.length)return '';
  const index=guides.findIndex(g=>g.id===study.id),guide=guides[index];
  const arrow=(target,label,glyph)=>btn('openPack',glyph,'aria-label="'+label+' submodule" '+(target?'data-id="'+escapeHtml(target.id)+'"':'disabled'));
  const stats=guides.map(pageStats);
  const item=(g,i)=>{
    const id=g?.id||'';
    return '<button type="button" data-action="openPack" data-id="'+escapeHtml(id)+'" '+(id===study.id?'aria-current="page"':'')+'>'+
      '<strong>'+(g?(i+1)+'. '+escapeHtml(g.title):'All cards')+'</strong><span>'+(g?stats[i]:pageStats())+'</span></button>';
  };
  return '<section class="packNav" aria-label="Submodule pages"><div class="packRow">'+
    arrow(guides[index-1],'Previous','‹')+
    '<button type="button" class="packTitle" data-action="listPacks" aria-expanded="false" aria-controls="packList">'+
    '<span>'+(guide?'Submodule '+(index+1)+' of '+guides.length:'Across all submodules')+' ▾</span>'+
    '<strong>'+escapeHtml(guide?.title||'All cards')+'</strong><span>'+(stats[index]||pageStats())+'</span></button>'+
    arrow(guides[index+1],'Next','›')+'</div><div id="packList" hidden>'+guides.map(item).join('')+item(null)+'</div></section>';
}


function studyControls(guides,guide,all,filtersOnly=false){
  if(!guides.length||study.test&&study.page==='Test')return '';
  const options=items=>[...new Set(items.filter(Boolean))].map(t=>[t,t]);
  const filters=guide?'<div class="studyFilters">'+
    studySelect('topic','Topic',options([...guide.sections.map(s=>s.topic),...all.map(c=>c.topic)]),'All topics')+
      (['Notes','Test'].includes(study.page)?'':studySelect('kind','Question type',options(all.map(c=>c.kind)),'All types'))+'</div>':'';
  return filtersOnly?filters:filters+
    '<div class="actions">'+['Review','Practice','Notes','Test','Library'].filter(p=>p!=='Test'||hasTest()).filter(p=>p!=='Notes'||guide?.sections.length).map(p=>btn('studyPage',p,'data-id="'+p+'" aria-pressed="'+(study.page===p)+'"')).join('')+'</div>';
}
// General computing vocabulary. Course notes and practice prompts stay in the diary.
const gpuTerms=[
  {"term": "Flynn’s taxonomy", "aliases": [], "definition": "Flynn’s taxonomy is a way to classify how a computer does work in parallel. Ask two questions. How many independent sequences of instructions are running? How many separate streams of data are they working on? Each answer can be one or many, giving four combinations.", "example": "Imagine brightening a photo. One instruction adds 10 to eight different pixels at once. That is SIMD because the operation is shared and the pixel values differ. If one core brightens a photo while another decodes audio, each follows its own instructions on its own data. That is MIMD."},
  {"term": "instruction stream", "aliases": ["instruction streams"], "definition": "An instruction stream is the sequence of commands a processor follows. Two cores can follow independent sequences even if they happen to run the same program.", "example": "Read a pixel, add 10 and store the result. Those three commands form one sequence. Issuing each command to eight lanes together still gives one instruction stream."},
  {"term": "data stream", "aliases": ["data streams"], "definition": "A data stream is the sequence of values that instructions act on. In Flynn’s taxonomy, count the independent sets of values being processed together.", "example": "Eight lanes that each brighten a different pixel are handling eight sets of values at once. They share the instruction but work on different data."},
  {"term": "SISD", "aliases": [], "definition": "SISD stands for single instruction stream, single data stream. One processor follows one sequence of commands and operates on one sequence of values.", "example": "A simple processor brightens pixel 1, then pixel 2, then pixel 3. It handles one pixel at a time."},
  {"term": "SIMD", "aliases": ["SIMD16"], "definition": "SIMD stands for single instruction stream, multiple data streams. One instruction tells several processing lanes to do the same thing to different values at once.", "example": "Adding 10 to four pixels with values 5, 20, 30 and 60 gives 15, 30, 40 and 70 in one vector addition. SIMD16 has 16 lanes."},
  {"term": "MISD", "aliases": [], "definition": "MISD stands for multiple instruction streams, single data stream. Several independent sequences of commands act on the same incoming data. This arrangement is rare.", "example": "Imagine one sensor sending a stream of temperatures to two processing units. One checks for sudden jumps while the other calculates a moving average. This illustrates the idea of different instructions sharing one input stream."},
  {"term": "MIMD", "aliases": [], "definition": "MIMD stands for multiple instruction streams, multiple data streams. Each processor can choose its own next instruction and work on its own data.", "example": "One core brightens a photo while another decodes music. The music decoder can move to its next instruction without waiting for the image processor."},
  {"term": "SIMT", "aliases": [], "definition": "SIMT stands for single instruction, multiple threads. You write the steps for one thread. The GPU runs many copies and groups threads together to issue instructions efficiently.", "example": "Each thread checks whether its pixel is dark. Only some pixels need brightening, so the GPU enables just those threads for the addition."},
  {"term": "ILP", "aliases": ["instruction-level parallelism"], "definition": "Instruction-level parallelism (ILP) is the overlap of independent operations within one thread. The processor can start a second operation before the first finishes if it already has the inputs it needs.", "example": "A thread requests a pixel from memory. While it waits, it can calculate the address of the next pixel. Adding 10 to the first pixel must wait for its value."},
  {"term": "TLP", "aliases": ["thread-level parallelism"], "definition": "Thread-level parallelism (TLP) means making progress on several threads during the same period. This gives the GPU other useful work when a thread has to wait.", "example": "While one group of threads waits for pixels to arrive from memory, another group can brighten the pixels it already has."},
  {"term": "RDMA", "aliases": [], "definition": "Remote direct memory access (RDMA) lets a device transfer data to or from another system’s memory without asking a CPU to copy each piece of data. The connection still limits how quickly the data moves.", "example": "Two computers process neighbouring parts of an image. An RDMA transfer sends the edge pixels directly into a buffer on the second computer."},
  {"term": "NUMA", "aliases": [], "definition": "Non-uniform memory access (NUMA) means that the time it takes to reach memory depends on where the data sits relative to the processor using it.", "example": "A GPU can read its own image tile quickly. Reading the neighbouring tile from another GPU may take longer because the request must cross a link."},
  {"term": "VRAM", "aliases": [], "definition": "Video random-access memory (VRAM) is the memory a graphics device uses to hold data such as images, matrices and intermediate results.", "example": "If three GPU functions use the same image, keeping it in VRAM lets all three use it after one transfer from the CPU."},
  {"term": "PCIe", "aliases": [], "definition": "PCI Express (PCIe) is a connection that carries data between components of a computer, such as a CPU and a graphics card. The components may have to share its transfer capacity.", "example": "If two GPUs share a link that carries 16 GB per second, simultaneous transfers cannot each sustain 16 GB per second in the same direction."},
  {"term": "CUDA", "aliases": [], "definition": "CUDA is NVIDIA’s platform for writing programs that run on its GPUs. It lets a programmer organise work into threads and groups of threads called blocks.", "example": "An image filter can use one CUDA thread for each pixel and a block of 256 threads for a 16 × 16 patch."},
  {"term": "SM", "aliases": [], "definition": "A streaming multiprocessor (SM) is the part of an NVIDIA GPU that hosts blocks of threads and runs their instructions. Each SM has a limited supply of registers and shared memory.", "example": "If a block needs 32 KiB of shared memory and an SM has 64 KiB available, at most two such blocks fit, even before checking other limits."},
  {"term": "NDRange", "aliases": [], "definition": "An NDRange is the complete set of positions assigned to an OpenCL kernel. It can have one, two or three dimensions. Each position identifies one work-item.", "example": "A 640 × 480 image can use a two-dimensional NDRange with 307,200 positions. The work-item at (12, 8) processes the pixel at that coordinate."},
  {"term": "TFLOP/s", "aliases": ["TFLOPs"], "definition": "A teraflop is a trillion floating-point operations. TFLOP/s tells you how many trillions of those operations a processor performs each second.", "example": "A processor that completes four trillion operations in two seconds averages 2 TFLOP/s."},
  {"term": "KMeans", "aliases": ["K-means"], "definition": "K-means is a way to divide data into K groups. Each point joins the nearest centre. Each centre then moves to the average position of its points. Repeating these steps improves the grouping.", "example": "With centres at 0 and 10, the points 1 and 3 join the first group and 9 joins the second. The new centres become 2 and 9."},
  {"term": "MGPUSim", "aliases": [], "definition": "MGPUSim is a program that models how GPUs execute work. The computer running the simulation measures real elapsed time. The model separately calculates how long the simulated GPU takes.", "example": "A laptop spends five seconds simulating a kernel that the model says took 30 microseconds. Use the 30 microseconds when comparing modelled GPU performance."},
  {"term": "Roofline", "aliases": [], "definition": "The Roofline model estimates the fastest a program could run given two limits. The processor can only do so much arithmetic per second, and memory can only supply so much data. Whichever limit is lower sets the ceiling.", "example": "Memory supplies 100 GB per second and each byte supports two operations. That allows 200 billion operations per second even if the arithmetic units could perform 500 billion."},
  {"term": "OpenCL local-memory fence", "aliases": ["CLK_LOCAL_MEM_FENCE", "local-memory fence"], "definition": "An OpenCL local-memory fence orders accesses to the memory shared by one work-group. In barrier(CLK_LOCAL_MEM_FENCE), the barrier makes the group wait for everyone to arrive. The flag ensures that members can see the local writes made before the barrier when they continue.", "example": "Thread 0 writes 42 into a shared array. All threads reach the barrier with the local-memory flag. Thread 1 can now read 42 from that slot if nobody overwrites it. A fence alone cannot make thread 1 wait for thread 0 to arrive."},
  {"term": "OpenCL", "aliases": [], "definition": "OpenCL stands for Open Computing Language. It is a standard for writing parallel programs that can run on devices such as CPUs and GPUs. A program on the host computer chooses the device and launches the work.", "example": "An image editor can launch an OpenCL function once for every pixel, using the same code on different input values."},
  {"term": "Clang", "aliases": [], "definition": "Clang is the part of a compiler that reads source code such as C, C++ or OpenCL C. It checks that the code makes sense and translates it into a form other compiler tools can work with.", "example": "For the statement y = x + 1, Clang checks that x exists and can be added to 1. Later compiler stages choose the actual instruction the GPU will execute."},
  {"term": "AOT", "aliases": ["ahead-of-time compilation"], "definition": "AOT stands for ahead-of-time compilation. It means translating a program into instructions for its target processor before the program runs. This saves translation work at startup, provided the code matches the device.", "example": "A developer builds a GPU kernel for a particular graphics card and ships the compiled version. The user can launch it without first compiling that kernel."},
  {"term": "JIT", "aliases": ["just-in-time compilation"], "definition": "JIT stands for just-in-time compilation. It means translating code into instructions while the program is running, often using information about the device that is actually present.", "example": "A graphics driver compiles a kernel the first time you use a filter. If it saves the result, the next use can start faster."},
  {"term": "IR", "aliases": ["intermediate representation"], "definition": "An intermediate representation (IR) is the working version of a program that a compiler uses between reading the source and writing machine instructions. It gives the compiler a convenient place to simplify operations.", "example": "For ordinary integer arithmetic, the compiler can turn x + 0 into x in its IR. The GPU then has no addition to perform."},
  {"term": "lgkmcnt", "aliases": [], "definition": "lgkmcnt is a counter that tells an AMD GCN3 wave how many operations of certain kinds are still unfinished. Its name starts with a lowercase L. It covers local and global data shares, constant reads through scalar memory, and messages.", "example": "A wave asks for a value from shared memory and needs it for an addition. The instruction s_waitcnt lgkmcnt(0) makes this wave wait until all operations tracked by that counter finish. Other waves can still run."},
  {"term": "vmcnt", "aliases": [], "definition": "vmcnt is the vector memory counter. It tracks memory instructions that a GCN3 wave has issued for its lanes and that have yet to finish.", "example": "A wave requests 64 pixel values. Before using them, s_waitcnt vmcnt(0) waits for all tracked vector memory operations to complete. The counter counts outstanding instructions rather than individual pixels."},
  {"term": "expcnt", "aliases": [], "definition": "expcnt is the export counter on GCN3. It tracks some operations that still need to take data from registers, including exports and certain writes. Reusing those registers too early could change the outgoing data.", "example": "A wave sends a result from a register. A wait for expcnt(0) can keep the wave from reusing the register until the hardware has taken the data."},
  {"term": "s_waitcnt", "aliases": [], "definition": "s_waitcnt is an AMD instruction that makes one wave wait until selected counters fall to a specified value or lower. It lets the wave do independent work before it needs a pending result.", "example": "If three reads are outstanding, a threshold of one lets the wave continue once at most one remains. A threshold of zero requires all three to finish."},
  {"term": "LDS", "aliases": ["local data share"], "definition": "The local data share (LDS) is a small, fast area of memory on an AMD GPU that threads in a work-group can share. The programmer chooses which data to keep there.", "example": "A group loads a patch of an image into LDS once. After synchronising, several threads can read the same neighbouring pixels without fetching them again from device memory."},
  {"term": "GDS", "aliases": ["global data share"], "definition": "The global data share (GDS) is a small AMD storage area that different compute units can access. It lets groups on separate units share information beyond their own local memory.", "example": "Two groups running on different units can use an atomic operation to update a common counter in GDS. Each group’s LDS would be private to that group."},
  {"term": "GCN3", "aliases": [], "definition": "GCN3 is the third generation of AMD’s Graphics Core Next GPU architecture. It specifies how the hardware groups threads, runs instructions and handles memory.", "example": "A GCN3 wave contains 64 work-items. Use that width in calculations about this architecture even if a newer device offers a different width."},
  {"term": "CU", "aliases": ["CUs", "compute unit", "compute units"], "definition": "A compute unit (CU) is a part of an AMD GPU that runs groups of threads. Each group needs space on one CU for its registers, local memory and waves.", "example": "A CU has 64 KiB of local memory. If each group needs 24 KiB, two groups fit. The remaining 16 KiB cannot hold a third group."},
  {"term": "wavefront", "aliases": ["wavefronts", "wave", "waves"], "definition": "A wavefront, often called a wave, is a set of GPU threads that receive an instruction together. Each thread has its own data, and the hardware can temporarily disable some threads.", "example": "A GCN3 wave handles 64 pixels. If 12 pixels need a correction, only the 12 corresponding threads update their pixels during that instruction."},
  {"term": "work-item", "aliases": ["work-items"], "definition": "A work-item is one logical copy of a parallel function. Each copy gets an identifier so it can find its own part of the input.", "example": "When adding two arrays, work-item 7 reads A[7] and B[7] and writes their sum to C[7]."},
  {"term": "work-group", "aliases": ["work-groups"], "definition": "A work-group is a set of work-items that can share local memory and wait for each other at a barrier. One group can contain several waves.", "example": "A group of 256 work-items occupies four waves of 64. A group barrier can coordinate all four waves while they build a shared tile."},
  {"term": "kernel", "aliases": ["kernels"], "definition": "A kernel is a function that the host program asks a device to run across many work-items. The code describes what one work-item should do.", "example": "A vector addition kernel says to add A[i] and B[i]. Launching it for 1,000 different values of i produces 1,000 sums."},
  {"term": "VGPR", "aliases": ["VGPRs"], "definition": "A vector general-purpose register (VGPR) holds a separate value for each lane in a wave. The same register name therefore refers to many values.", "example": "When 64 threads process different pixels, one VGPR can hold their 64 different pixel indices. At four bytes each, the values occupy 256 bytes."},
  {"term": "SGPR", "aliases": ["SGPRs"], "definition": "A scalar general-purpose register (SGPR) holds a single value that the whole wave can use. This saves space when every thread needs the same information.", "example": "All 64 threads read from the same array. A pair of 32-bit SGPRs can hold its shared 64-bit starting address, while individual offsets vary by lane."},
  {"term": "EXEC", "aliases": ["execution mask"], "definition": "EXEC is the execution mask. It holds one bit for each logical lane, and that bit tells the GPU whether the lane participates in a vector instruction.", "example": "If the first four bits are 1, 0, 1, 0, lanes 0 and 2 update their results. Lanes 1 and 3 keep their previous values."},
  {"term": "ISA", "aliases": ["instruction set architecture"], "definition": "An instruction set architecture (ISA) describes the instructions a processor understands, the registers programs can use and what each instruction does.", "example": "To translate a line of source code, a compiler chooses the target processor’s instructions for loading a value, adding one and storing the result."},
  {"term": "occupancy", "aliases": [], "definition": "Occupancy is the fraction of available wave slots currently in use. A wave keeps its slot even while waiting for data, so high occupancy can coexist with little useful work.", "example": "A compute unit holding 20 waves out of a possible 40 has 50% occupancy. If all 20 are waiting for memory, none can issue its next instruction."},
  {"term": "divergence", "aliases": ["branch divergence"], "definition": "Branch divergence occurs when threads in one wave choose different paths through a decision. The wave may need to run each path separately with different threads enabled.", "example": "Of 64 pixels, 48 need brightening and 16 need darkening. If each path takes one instruction, only 64 of 128 available lane slots do useful work across the two instructions."},
  {"term": "coalescing", "aliases": ["coalesced"], "definition": "Memory coalescing is how the GPU combines nearby memory accesses from different lanes into fewer requests. How many requests it needs depends on which aligned regions contain the data.", "example": "Sixteen adjacent four-byte values fit into one aligned 64-byte region. Move the starting address forward four bytes and the same values now span two regions."},
  {"term": "MSHR", "aliases": ["MSHRs"], "definition": "A miss status holding register (MSHR) records a block of data that a cache has requested and which operations are waiting for it. Another request for the same block can join the first.", "example": "A cache receives requests for A, B and A before anything returns. With enough space, it starts two fetches. The second request for A waits on the existing fetch."},
  {"term": "TLB", "aliases": ["L1VTLB"], "definition": "A translation lookaside buffer (TLB) remembers how a program’s memory addresses map to physical memory. The L1VTLB handles translations for vector accesses.", "example": "The TLB can tell the GPU where a pixel is stored even when the pixel itself is missing from the data cache. A translation hit can therefore accompany a data miss."},
  {"term": "DRAM", "aliases": [], "definition": "Dynamic random-access memory (DRAM) holds large amounts of data outside the processor’s small, fast caches. Accessing it usually takes longer than reading a nearby cached copy.", "example": "The first read of an image block may fetch it from DRAM. A nearby pixel can then be available in the same cached block."},
  {"term": "GEMM", "aliases": [], "definition": "General matrix multiplication (GEMM) combines rows of one matrix with columns of another. Each output comes from multiplying matching elements and adding the products. The general operation also allows scaling and adding another matrix.", "example": "A row containing 2 and 3 meets a column containing 4 and 5. Their contribution to one output is 2 × 4 + 3 × 5 = 23."},
  {"term": "FLOP", "aliases": ["FLOPs", "FLOP/s"], "definition": "A FLOP is one floating-point operation, such as adding two decimal-valued measurements. FLOPs count work, while FLOP/s measures the rate of doing that work.", "example": "Computing a × b + c involves a multiplication and an addition. That counts as two FLOPs even if the processor uses one fused instruction."},
  {"term": "FIR", "aliases": [], "definition": "A finite impulse response (FIR) filter computes each output from a fixed number of input samples. It multiplies each sample by a weight and adds the results.", "example": "A three-sample moving average uses weights of one third. For samples 3, 6 and 9 the result is 6. The next output reuses 6 and 9 and adds one new sample."},
  {"term": "SLURM", "aliases": [], "definition": "Slurm is a scheduler that decides when a job can run on a computing cluster and which resources it receives. Its name comes from Simple Linux Utility for Resource Management.", "example": "A job asks for four CPU cores to run MGPUSim. That gives the simulator four real cores. The number of simulated GPU compute units is a separate setting."},
  {"term": "H2D", "aliases": [], "definition": "H2D means host to device. It describes copying input from the host computer into memory used by an accelerator such as a GPU.", "example": "Before a GPU brightens a photo, the CPU can send the original pixels to GPU memory. That transfer contributes to total application time."},
  {"term": "D2H", "aliases": [], "definition": "D2H means device to host. It describes copying results from an accelerator back to memory where the host computer can use them.", "example": "Once the GPU finishes an image filter, the application copies the new pixels back so the CPU can save the image."},
  {"term": "CPI", "aliases": ["cycles per instruction"], "definition": "Cycles per instruction (CPI) is the average number of clock cycles per instruction over a measurement period. Both counts must come from the same part of the machine.", "example": "If a unit takes 200 cycles to complete 100 instructions, its CPI is 2. This average can include cycles when the unit was waiting."},
  {"term": "FP32", "aliases": [], "definition": "FP32 is a way of storing a floating-point number in 32 bits, or four bytes. This size lets you convert a count of values into a memory requirement.", "example": "A row of 32 FP32 values occupies 128 bytes. Moving forward by five elements moves the address by 20 bytes."},
  {"term": "ALU", "aliases": ["SALU"], "definition": "An arithmetic logic unit (ALU) performs operations such as addition and comparison. A scalar ALU (SALU) can do an operation once when a whole wave needs the same result.", "example": "If every thread uses the same loop counter, a scalar instruction can increment that counter once for the whole wave."},
  {"term": "barrier", "aliases": ["barriers"], "definition": "A barrier is a point where every required participant must arrive before anyone continues. It keeps a fast thread from starting the next stage while another is still working on the previous stage.", "example": "Two threads load opposite halves of an image tile. If both reach the barrier, neither can move to the reading stage before the other has finished its loading stage."},
  {"term": "latency", "aliases": [], "definition": "Latency is the time between asking for something and getting the result. To measure it, follow one request from start to finish.", "example": "If a memory request starts at cycle 100 and its data arrives at cycle 500, its latency is 400 cycles. Running another wave during that wait keeps the GPU busy without shortening the wait."},
  {"term": "throughput", "aliases": [], "definition": "Throughput is the amount of work completed per unit of time. It tells you how quickly a whole batch moves through a system.", "example": "A GPU that finishes 1,000 images in 2 seconds has a throughput of 500 images per second. Several images can overlap, so one image need not take exactly 2 milliseconds."},
  {"term": "lane", "aliases": ["lanes"], "definition": "A lane is one position in a parallel operation. Each active lane applies the shared instruction to its own value. A physical lane can serve different logical positions over successive cycles.", "example": "A 16-lane unit handles 16 values per batch. Four batches cover 64 logical positions."},
  {"term": "thread", "aliases": ["threads"], "definition": "A thread is one sequence of work in a running program. Each thread can keep its own values even when thousands of threads use the same code.", "example": "Two threads run the same image filter. One updates pixel 7 while the other updates pixel 8."},
  {"term": "register", "aliases": ["registers"], "definition": "A register is a small, fast storage location inside a processor. Instructions use registers to keep values they need immediately.", "example": "To calculate (a + b) × c, the processor can keep the sum in a register until the multiplication uses it."},
  {"term": "dispatch", "aliases": [], "definition": "Dispatch is the step that assigns a waiting block of work to hardware that has enough resources to run it.", "example": "A group needs 24 KiB of local memory. A compute unit with only 16 KiB free cannot take it yet, so the group must wait or use another unit."},
  {"term": "memory fence", "aliases": ["fence", "fences"], "definition": "A memory fence is a rule about the order in which a thread’s memory operations can take effect. Its scope says which other participants the rule covers.", "example": "A producer writes data and then signals that it is ready. The producer and consumer need matching ordering and signalling so that seeing the signal also means the data is ready."},
  {"term": "race condition", "aliases": ["race"], "definition": "A race condition occurs when the order in which threads access shared state can change the result. A timing change can make the same program appear to work on one run and fail on another.", "example": "Two threads both read a counter at 7. Each computes 8 and writes it back. The counter finishes at 8 even though two increments should have produced 9."},
  {"term": "atomicity", "aliases": ["atomic operation", "atomic operations"], "definition": "Atomicity means an operation takes effect as one indivisible update from the point of view of competing operations at the same scope.", "example": "Two threads use atomic increments on a counter starting at 7. One takes it to 8 and the other to 9. Neither increment disappears."},
  {"term": "spilling", "aliases": ["register spilling"], "definition": "Register spilling happens when a compiler has more live values than it can keep in registers. It moves some values into memory and reloads them later, adding work.", "example": "If a loop needs a temporary value again in ten instructions, the processor may have to store it now and load it back before the next use."},
  {"term": "scoreboarding", "aliases": [], "definition": "Scoreboarding is a way for hardware to track which results are ready and which instructions must wait for them.", "example": "A load will write register R1. An addition that reads R1 must wait for the load. An operation using only R2 and R3 has no such dependency."},
  {"term": "Tomasulo’s algorithm", "aliases": ["Tomasulo"], "definition": "Tomasulo’s algorithm lets a processor execute an instruction as soon as its inputs and hardware are ready. It tags pending results so instructions can wait for the correct values even when register names are reused.", "example": "A division takes many cycles. An addition that needs its result waits, while an independent multiplication written later in the program can run first."},
  {"term": "Amdahl’s law", "aliases": [], "definition": "Amdahl’s law explains why speeding up only part of a fixed job limits the improvement you can get overall. The time spent on the unchanged part sets a lower bound on the total time.", "example": "A 100-second job includes 10 seconds of serial work. Even if the other 90 seconds became instantaneous, the job would still take 10 seconds. The greatest possible speedup is 100 ÷ 10 = 10 times."},
  {"term": "strong scaling", "aliases": [], "definition": "Strong scaling measures how much faster a fixed problem finishes when you give it more processors.", "example": "One GPU processes 1,000 images in 20 seconds. Two GPUs process the same 1,000 images in 12 seconds, giving a speedup of 20 ÷ 12 ≈ 1.67."},
  {"term": "weak scaling", "aliases": [], "definition": "Weak scaling measures how well runtime holds steady as the amount of work grows in proportion to the number of processors.", "example": "One GPU processes 500 images in 10 seconds. Two GPUs processing 1,000 images in the same 10 seconds would show ideal weak scaling."},
  {"term": "arithmetic intensity", "aliases": [], "definition": "Arithmetic intensity is the amount of arithmetic performed for each byte moved through a specified level of memory. Reusing a value can increase the work done per byte.", "example": "Adding two FP32 inputs and writing one FP32 result moves 12 bytes for one addition in a simple streaming model. That gives 1/12 FLOPs per byte."},
  {"term": "bandwidth", "aliases": [], "definition": "Memory bandwidth is the amount of data a memory system can transfer per second. A program that moves a lot of data can run out of bandwidth before it runs out of arithmetic capacity.", "example": "At a sustained rate of 100 GB per second, reading 2 GB takes 0.02 seconds, or 20 milliseconds."},
  {"term": "bank conflict", "aliases": ["bank conflicts"], "definition": "A bank conflict occurs when simultaneous accesses need different words from the same memory bank and the bank cannot serve all of them together. The requests then take extra rounds.", "example": "With 32 banks and one word per bank per round, words 0 and 32 both use bank 0. Reading both requires two rounds."},
  {"term": "tiling", "aliases": ["tile", "tiles"], "definition": "Tiling divides a large problem into smaller pieces that fit in fast memory. Threads can reuse a piece before moving on to the next one.", "example": "A group loads a 16 × 16 patch of pixels into local memory. Neighbouring output pixels reuse many of the same inputs, so the group can fetch them once."},
  {"term": "transpose", "aliases": [], "definition": "A matrix transpose swaps rows and columns. An element at row i and column j moves to row j and column i.", "example": "A two-row matrix with rows [1, 2, 3] and [4, 5, 6] becomes a three-row matrix with rows [1, 4], [2, 5] and [3, 6]."}
];
// Match literal phrases, including punctuation in names such as C++ or Flynn's.
function normalTerm(value){
  return value.replace(/[‘’]/g,"'").toLowerCase();
}
function makeGlossary(entries){
  const lookup=new Map();
  for(const [index,entry] of entries.entries()){
    for(const name of [entry.term,...(entry.aliases||[])]){
      const key=normalTerm(name);
      if(lookup.has(key)&&lookup.get(key)!==index)throw Error('Ambiguous glossary term: '+name);
      lookup.set(key,index);
    }
  }
  const words=[...lookup.keys()].sort((a,b)=>b.length-a.length)
    .map(s=>s.replace(/[.*+?^$()|[\]\\]/g,'\\$&').replaceAll("'", "['‘’]"));
  const pattern=new RegExp("(?<![\\p{L}\\p{N}_])(?:"+words.join('|')+")(?![\\p{L}\\p{N}_])",'giu');
  return {entries,lookup,pattern};
}
const gpuGlossary=makeGlossary(gpuTerms);
const flynnEntry=gpuTerms[gpuGlossary.lookup.get(normalTerm('Flynn’s taxonomy'))];
const glossaries=new WeakMap();
function glossaryFor(guide){
  if(!guide)return null;
  if(!guide.glossary?.length)return /\bGPU\b|\bGCN3\b/i.test(guide.title)?gpuGlossary:null;
  if(!glossaries.has(guide))glossaries.set(guide,makeGlossary(guide.glossary));
  return glossaries.get(guide);
}
function explainText(value,book,seen=new Set()){
  if(!book)return escapeHtml(value);
  let html='',offset=0;
  for(const match of value.matchAll(book.pattern)){
    const word=match[0],index=book.lookup.get(normalTerm(word));
    if(index===undefined||seen.has(index))continue;
    seen.add(index);
    html+=escapeHtml(value.slice(offset,match.index))+btn('defineTerm',escapeHtml(word),'class="termLink" data-id="'+index+'"');
    offset=match.index+word.length;
  }
  return html+escapeHtml(value.slice(offset));
}
function isFlynn(entry){
  return normalTerm(entry.term)===normalTerm(flynnEntry.term);
}
function flynnTable(book){
  return '<table class="flynnTable"><caption>Which kind of parallel work is this?</caption>'+
    '<thead><tr><th scope="col">Instruction streams</th><th scope="col">One data stream</th><th scope="col">Many data streams</th></tr></thead>'+
    '<tbody>'+[['One','SISD','SIMD'],['Many','MISD','MIMD']].map(([n,a,b])=>
      '<tr><th scope="row">'+n+'</th><td>'+explainText(a,book)+'</td><td>'+explainText(b,book)+'</td></tr>').join('')+'</tbody></table>';
}
function termEntry(entry,book){
  const seen=new Set([book.lookup.get(normalTerm(entry.term))]);
  return '<p>'+explainText(entry.definition,book,seen)+'</p><div class="termExample"><strong>Example</strong><p>'+
    explainText(entry.example,book,seen)+'</p></div>'+(isFlynn(entry)?flynnTable(book):'');
}
function openTerms(id,book=glossaryFor(activity(moduleId)?.guides?.find(g=>g.id===study.id))){
  if(!book)return;
  const item=book.entries[id];
  const popup=document.createElement('dialog');
  popup.className='termDialog';
  const heading='termTitle-'+document.querySelectorAll('.termDialog').length;
  popup.setAttribute('aria-labelledby',heading);
  const sorted=[...book.entries].sort((a,b)=>a.term.localeCompare(b.term));
  popup.innerHTML='<div class="row"><h2 id="'+heading+'">'+(item?escapeHtml(item.term):'Glossary')+'</h2><button type="button" autofocus>Close</button></div>'+
    (item?termEntry(item,book):'<input type="search" placeholder="Find a term" aria-label="Find a term">'+
      sorted.map(t=>'<details><summary>'+escapeHtml(t.term)+'</summary>'+termEntry(t,book)+'</details>').join('')+'<p hidden>No terms found.</p>');
  document.body.append(popup);
  popup.querySelector('button').onclick=()=>popup.close();
  popup.onclick=e=>{
    const link=e.target.closest('[data-action="defineTerm"]');
    if(link)openTerms(link.dataset.id,book);
  };
  popup.onclose=()=>popup.remove();
  popup.oninput=e=>{
    const query=normalTerm(e.target.value.trim()).replace('igkmcnt','lgkmcnt');
    let count=0;
    popup.querySelectorAll('details').forEach((d,i)=>{
      const t=sorted[i];
      d.hidden=!normalTerm([t.term,...(t.aliases||[]),t.definition,t.example].join(' ')).includes(query);
      if(!d.hidden)count++;
    });
    popup.lastElementChild.hidden=!!count;
  };
  popup.showModal();
}

function noteParagraph(block,book,link){
  const index=block.label&&book?.lookup.get(normalTerm(block.label));
  const entry=Number.isInteger(index)?book.entries[index]:null;
  if(!entry)return '<p>'+(block.label?'<strong class="noteHeading">'+link(block.label)+'</strong>':'')+link(block.body)+'</p>';
  // Keep the original notes accessible alongside the introductory explanation.
  if(book===gpuGlossary||isFlynn(entry)){
    const flynn=isFlynn(entry);
    return '<div class="explainedNote"><p>'+link(entry.definition)+'</p>'+
      '<details '+(flynn?'open':'')+'><summary>Worked example</summary><p>'+link(entry.example)+'</p></details>'+
      (flynn?flynnTable(book)+'<details><summary>Test yourself · One instruction doubles 16 different values. Which category fits?</summary><p>SIMD. The processor issues the doubling instruction once to 16 lanes. The 16 values are separate data, even if they happen to be equal.</p></details>':'')+
      '<details><summary>Course detail</summary><p>'+explainText(block.body,book)+'</p></details></div>';
  }
  return '<p><strong>'+link(block.label)+'</strong></p><p>'+link(block.body)+'</p>';
}


function retrievalCheck(guide,section){
  const options=data.cards.filter(c=>c.module===moduleId&&c.pack===guide.id&&c.topic===section.topic);
  const card=section.check?{q:section.check.question,a:section.check.answer}:options.find(c=>c.kind==='Short answer')||options.find(c=>c.kind==='Recall')||options[0];
  if(!card)return '';
  return '<aside class="miniCheck"><strong>Try it first</strong><p class="cardText">'+escapeHtml(card.q)+'</p><details><summary>Check your answer</summary><p>'+explainText(card.a,glossaryFor(guide))+'</p></details></aside>';
}
// Stable across imports and reordering. Changed text needs reading again.
function readingId(guide,section,block,occurrence){
  const text=JSON.stringify([moduleId,guide.id,section.topic,block,occurrence]);
  let a=2166136261,b=5381;
  for(let i=0;i<text.length;i++){
    a=Math.imul(a^text.charCodeAt(i),16777619);
    b=Math.imul(b,33)^text.charCodeAt(i);
  }
  return (a>>>0).toString(36)+'-'+(b>>>0).toString(36);
}
function readingPercent(done,total){
  return total?(done===total?100:Math.min(99,Math.round(done*100/total))):0;
}
function readingMeter(done,total){
  const percent=readingPercent(done,total);
  return '<strong>'+percent+'%</strong><progress aria-label="Reading progress" max="'+(total||1)+'" value="'+done+'"></progress><span>'+done+' / '+total+' read</span>';
}
function readingCount(done,total){
  return (total&&done===total?'✓ ':'')+done+' / '+total;
}
function readingToolbar(done,total){
  return '<div id="readingMeter"><div class="readingStats" role="status">'+readingMeter(done,total)+'</div>'+
    '<div class="readingTools">'+btn('firstUnread','First unread',done===total?'disabled':'')+
    '<small id="readingSync">'+escapeHtml(typeof syncMessage==='string'?syncMessage:'')+'</small>'+
    '<details class="entry-menu"><summary aria-label="Reading options">☰</summary><div class="entry-actions">'+
    btn('verifyReading','Check Google copy')+btn('resetReading','Reset progress',done?'':'disabled')+'</div></details></div></div>';
}
async function verifyReading(){
  const meter=$('#readingMeter');
  const ids=Array.from(document.querySelectorAll('[data-read]'),box=>box.dataset.read);
  tell('Checking the saved Google copy…');
  const backup=await rpc('read');
  if(!backup.data)throw Error('No saved diary was found on Google.');
  const cloud=await openVault(backup.data);
  if(meter!==$('#readingMeter'))return tell('Notes changed. Check the Google copy again.');
  const count=ids.filter(id=>cloud.readBlocks?.[id]).length;
  const match=ids.every(id=>!!cloud.readBlocks?.[id]===!!data.readBlocks?.[id]);
  tell('Google copy · '+count+' / '+ids.length+' read · '+(match?'All marks match this device':'Marks differ. Wait for sync and check again.'));
}
function firstUnread(){
  const box=$('[data-read]:not(:checked)');
  if(!box)return;
  box.closest('[data-lesson]').open=true;
  const block=box.closest('.readBlock');
  const bar=$('.focusBar')||$('#readingMeter');
  block.style.scrollMarginTop=(bar.getBoundingClientRect().height+12)+'px';
  box.focus({preventScroll:true});
  block.scrollIntoView({block:'start'});
}
async function resetReading(){
  const ids=Array.from(document.querySelectorAll('[data-read]:checked'),box=>box.dataset.read);
  if(!ids.length)return;
  const scope=study.topic?'the topic “'+study.topic+'”':'all topics in “'+activity(moduleId).guides.find(g=>g.id===study.id).title+'”';
  if(!confirm('Reset reading progress for '+scope+'? This clears '+ids.length+' checkmark'+(ids.length===1?'':'s')+' on synced devices. Flashcard reviews and study time stay unchanged.'))return;
  await change(d=>{for(const id of ids)delete d.readBlocks[id]},{reading:true});
  updateReading();
  void synchronize();
}
function updateReading(){
  let done=0,total=0;
  for(const lesson of document.querySelectorAll('[data-lesson]')){
    const boxes=lesson.querySelectorAll('[data-read]');
    let count=0;
    for(const box of boxes){
      box.checked=!!data.readBlocks?.[box.dataset.read];
      if(box.checked)count++;
    }
    lesson.querySelector('.readingCount').textContent=readingCount(count,boxes.length);
    done+=count;total+=boxes.length;
  }
  const nav=$('.packNav');
  if(nav)nav.outerHTML=packNavigation(activity(moduleId).guides);
  const meter=$('#readingMeter');
  if(meter){
    meter.querySelector('.readingStats').innerHTML=readingMeter(done,total);
    meter.querySelector('[data-action="firstUnread"]').disabled=done===total;
    meter.querySelector('[data-action="resetReading"]').disabled=!done;
  }
}
async function toggleReading(box){
  const id=box.dataset.read;
  try{
    await change(d=>{
      const marks=d.readBlocks??={};
      if(marks[id])delete marks[id];else marks[id]=true;
    },{reading:true});
  }finally{updateReading()}
}
// Reuse linked examples across cards in the same glossary. A reimport
// creates a new glossary and therefore a fresh set of term indices.
const tutorialCache=new WeakMap();
function walkthrough(id,topic,book,card=false){
  if(typeof topicTutorial!=='function')return '';
  if(!book)return topicTutorial(id,topic,card);
  if(!tutorialCache.has(book))tutorialCache.set(book,new Map());
  const cache=tutorialCache.get(book),key=JSON.stringify([id,topic,card]);
  if(!cache.has(key)){
    const seen=new Set();
    cache.set(key,topicTutorial(id,topic,card,value=>explainText(value,book,seen)));
  }
  return cache.get(key);
}
function symbolNote(id,value){
  return typeof notationHelp==='function'?notationHelp(id,value):'';
}
function cardExplanation(c,guide){
  return '<p class="note">'+explainText(c.a,glossaryFor(guide))+'</p>'+
    symbolNote(c.pack,c.q+' '+c.a)+walkthrough(c.pack,c.topic,glossaryFor(guide),true);
}
function studyNotes(guide){
  const enabled=glossaryFor(guide);
  const intro=enabled?'<div class="termIntro"><small>Tap an underlined term for an example.</small>'+btn('glossary',enabled===gpuGlossary?'GPU glossary':'Glossary')+'</div>':'';

  let done=0,total=0;
  const lessons=guide.sections.filter(s=>!study.topic||s.topic===study.topic).map(s=>{
    const seen=new Set();
    const link=value=>explainText(value,enabled,seen);
    const ids=blockIds(guide,s);
    let count=0;
    const blocks=s.blocks.map((b,index)=>{
      const id=ids[index],read=data.readBlocks?.[id];
      if(read)count++;
      const content=Array.isArray(b)?'<div class="studyTable"><table>'+b.map((row,i)=>{
      const tag=i?'td':'th';
      return '<tr>'+row.map(v=>'<'+tag+'>'+escapeHtml(v)+'</'+tag+'>').join('')+'</tr>';
      }).join('')+'</table></div>':noteParagraph(b,enabled,link)+symbolNote(guide.id,b.body);
      return '<div class="readBlock"><input type="checkbox" data-read="'+id+'" aria-label="Mark '+escapeHtml(s.topic)+' block '+(index+1)+' as read" '+(read?'checked':'')+'><div>'+content+'</div></div>';
    }).join('');
    total+=s.blocks.length;done+=count;
    return '<details class="lesson" data-lesson="'+escapeHtml(JSON.stringify([moduleId,guide.id,s.topic]))+'" '+(study.topic?'open':'')+'><summary><span class="readingCount">'+readingCount(count,s.blocks.length)+'</span>'+escapeHtml(s.title)+'</summary><small>'+escapeHtml(s.source)+'</small>'+
    walkthrough(guide.id,s.topic,enabled)+retrievalCheck(guide,s)+blocks+
    (data.cards.some(c=>c.module===moduleId&&c.pack===guide.id&&c.topic===s.topic)?
      btn('practiseTopic','Practise this topic','data-id="'+escapeHtml(s.topic)+'"'):'')+'</details>';
  }).join('');
  return readingToolbar(done,total)+'<small class="readHint">Tap a box or its text to mark it read. Tap again to undo.'+(study.topic?' Progress covers this topic.':'')+'</small>'+intro+lessons;
}
function changeStudy(field,value){
  if(field==='id')switchPack(value);
  else if(field==='topic'&&study.page==='Test'){study.topic=value;study.result=null}
  else{
    if(field==='page'&&['Notes','Test'].includes(value))study.kind='';
    study[field]=value;study.index=0;study.order=null;reveal=false;
  }
  render();
}
function shuffledIds(cards,current){
  const ids=cards.map(c=>c.id);
  for(let i=ids.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [ids[i],ids[j]]=[ids[j],ids[i]];
  }
  if(ids.length>1&&ids[0]===current){
    const j=1+Math.floor(Math.random()*(ids.length-1));
    [ids[0],ids[j]]=[ids[j],ids[0]];
  }
  return ids;
}
function cardSelection(){
  const all=data.cards.filter(c=>!c.testOnly&&c.module===moduleId&&(!study.id||c.pack===study.id));
  const cards=all.filter(c=>(!study.topic||c.topic===study.topic)&&(!study.kind||c.kind===study.kind));
  const due=cards.filter(c=>c.due<=Date.now()).sort((a,b)=>a.due-b.due);
  const queue=study.page==='Practice'?cards:due;
  if(study.order){
    const ranks=new Map(study.order.map((id,i)=>[id,i]));
    queue.sort((a,b)=>(ranks.get(a.id)??Infinity)-(ranks.get(b.id)??Infinity));
  }
  return {all,cards,due,queue};
}
function shuffleButton(size){
  return btn('shuffle','Shuffle','class="shuffle" '+(size<2?'disabled':''));
}
function studyAction(name,id){
  if(name==='shuffle'){
    const {queue}=cardSelection();
    study.order=shuffledIds(queue,queue[study.index]?.id);
    study.index=0;study.pick=null;reveal=false;render();
    return true;
  }
  if(name==='importPack')importPack();
  else if(name==='studyPage')changeStudy('page',id);
  else if(name==='practiseTopic'){study.topic=id;study.kind='';changeStudy('page','Practice')}
  else if(name==='nextStudy'||name==='prevStudy'){study.index+=name==='nextStudy'?1:-1;reveal=false;render()}
  else return false;
  return true;
}

function studyQuestion(card,enabled=null){
  const lines=card.q.split('\n');
  if(card.kind!=='MCQ'||lines.length!==5||!/^([A-D])\./.test(card.a))
    return '<p class="cardq">'+explainText(card.q,enabled)+'</p>';
  return '<p class="cardq">'+explainText(lines.shift(),enabled)+'</p>'+lines.map(line=>{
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
  if(v.format!=='daybook-1') throw Error('Unrecognised diary format.');
  const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(v.iv)},vault,un64(v.data));
  const value=JSON.parse(new TextDecoder().decode(bytes));
  if(value.version!==1 || !Array.isArray(value.entries) || !Array.isArray(value.activities) || !Array.isArray(value.cards) || !value.notes) throw Error('Unsupported diary file.');
  return value;
}
function tell(message) {
  $('#status').textContent=message;clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$('#status').textContent='',6500);
}
async function change(edit,{reading=false}={}) {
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
  if(reading){queueReadingSync();return}
  render();void synchronize();
}
async function unlock(password,proof='') {
  if(hex(await digest('verify:'+password))!==KEY_CHECK) throw Error('That access key does not match this diary.');
  vault=await crypto.subtle.importKey('raw',await digest('vault:'+password),'AES-GCM',false,['encrypt','decrypt']);
  token=hex(await digest('sync:'+password));snapshot=localStorage.getItem(storage);
  if(!snapshot && navigator.onLine===false)throw Error('Connect once to download your diary on this device.');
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
    // Reuse a session started on the other device while this tab was idle.
    if(navigator.onLine){
      await synchronize();
      if(pendingConflicts.length)throw Error('Review sync conflicts before starting a session.');
      if(runningStudy()&&data.timer.activity===id)resume=true;
    }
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
    selectPack(preferredPack(packs,pack?.id||''));
    if(!data.cards.some(c=>c.module===id&&(!study.id||c.pack===study.id)&&!c.testOnly&&c.due<=Date.now()))study.page='Practice';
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
  if(hasTest())modes.push('Test');
  const filters=studyControls(guides,guide,all,true);
  const count=practice?(cards.length?study.index+1:0)+' / '+cards.length:due.length+' due';
  const label=study.topic||'All topics';
  const toolbar=`<div class="focusBar">
    <button type="button" data-action="toggleClock" aria-expanded="${!!focusSession.showTime}" aria-controls="focusClock">${focusSession.showTime?'Show less':'Show more'}</button>
    <span id="focusClock" class="focusTime" ${focusSession.showTime?'':'hidden'}>${digits(sessionMs())}</span>
    ${btn('endStudy','End session','class="primary"')}</div>
    <h1 tabindex="-1" id="focusTitle">${escapeHtml(a.name)}</h1>
    ${packNavigation(guides)}
    ${filters?`<details class="focusFilters"><summary>${escapeHtml([label,study.kind].filter(Boolean).join(' · '))} <span>Filters</span></summary>${filters}</details>`:''}
    <div class="focusModes">${modes.map(m=>btn('studyPage',m,'data-id="'+m+'" aria-pressed="'+(m===study.page)+'"')).join('')}</div>`;
  if(study.page==='Test')return toolbar+testPage();
  if(study.page==='Notes'&&guide)return toolbar+studyNotes(guide);
  const answer=c&&reveal?`<div class="feedback">${cardExplanation(c,guide)}<small>${escapeHtml(c.source||'')}</small></div>`:'';
  const controls=!c?'':practice?
    btn('prevStudy','Previous')+(!reveal?btn('reveal','Show answer','class="primary"'):'')+
      btn('nextStudy',study.index===cards.length-1?'Restart':'Next',reveal?'class="primary"':''):
    reveal?btn('again','Again · 10 min',`data-id="${c.id}"`)+btn('got','Remembered',`class="primary" data-id="${c.id}"`):btn('reveal','Show answer','class="primary"');
  return toolbar+`<article class="panel focusCard">
    <div class="focusMeta"><strong>${escapeHtml(c?[c.topic,c.kind].filter(Boolean).join(' · ')||'Flashcard':'Review')}</strong><span>${count}</span>${shuffleButton(practice?cards.length:due.length)}</div>
    <div class="focusBody" aria-live="polite">${c?studyQuestion(c,glossaryFor(guide))+answer:cards.length?'<h2>All caught up</h2><p>Switch to Practice to keep going or end your session.</p>':'No cards match these filters.'}</div>
    ${practice?'<small>Practice leaves review dates unchanged.</small>':''}
    </article><div class="focusActions">${controls}</div>`;
}

function modulePage(){
  const a=activity(moduleId), guides=a.guides||[];
  if(study.module!==moduleId||study.id&&!guides.some(g=>g.id===study.id))selectPack(preferredPack(guides,guides[0]?.id||''));
  const guide=guides.find(g=>g.id===study.id);
  const {all,cards,due,queue}=cardSelection();
  const practice=study.page==='Practice';
  study.index=cards.length?(study.index+cards.length)%cards.length:0;
  const c=practice?cards[study.index]:due[0];
  if(focusSession)return focusPage(a,guide,guides,all,cards,due,c,practice);
  const time=data.entries.filter(e=>e.activity===a.id).reduce((s,e)=>s+Math.max(0,(e.end??Date.now())-e.start),0);
  const header=`<div class="top"><h3>${escapeHtml(a.name)}</h3><div class="actions">${btn('rename','Edit module')} ${btn('addCard','Add card')} ${btn('importPack','Import study pack')}</div></div>
  ${packNavigation(guides)}
  ${studyControls(guides,guide,all)}
  <div class="metrics">${[['Module time',duration(time)],['Due',due.length+' / '+cards.length],['Reviews',cards.reduce((s,c)=>s+c.reviews,0)]].map(([k,v])=>`<div class="metric"><small>${k}</small><strong>${v}</strong></div>`).join('')}</div>`;
  if(study.page==='Test')return header+testPage();
  if(study.page==='Notes'&&guide)return header+studyNotes(guide);
  const library=()=>`<section class="panel"><h2>Card library <small>(${cards.length})</small></h2>${cards.map(c=>`<div class="entry"><div><strong class="cardText">${escapeHtml(c.q)}</strong><details><summary>Answer</summary>${cardExplanation(c,guide)}<small>${escapeHtml(c.source||"")}</small></details>${c.sample?'<small>Sample card</small>':''}</div><div class="entry-actions">${btn('editCard','Edit',`data-id="${c.id}"`)}${btn('deleteCard','Delete',`data-id="${c.id}"`)}</div></div>`).join('')||'<p class="empty">Your questions will appear here.</p>'}</section>`;
  if(study.page==='Library')return header+library();
  const rating=c?`<div class="actions">${btn('again','Again · 10 min',`data-id="${c.id}"`)}${btn('got','Remembered',`data-id="${c.id}"`)}</div>`:'';
  const review=`<section class="panel studyCard"><div class="row"><h2>${practice?'Practice · '+(cards.length?study.index+1:0)+' of '+cards.length:'Card review'}</h2>${shuffleButton(queue.length)}</div>
    ${practice?'<small>Practice leaves review dates unchanged.</small>':''}
    ${c?`<small>${escapeHtml(c.sample?'Sample card':[c.topic,c.kind].filter(Boolean).join(' · '))}</small>
      ${studyQuestion(c,glossaryFor(guide))}
      ${reveal?`<div class="feedback">${cardExplanation(c,guide)}<small>${escapeHtml(c.source||'')}</small></div>${practice?'':rating}`:btn('reveal','Show answer','class="primary"')}
      ${practice?`<div class="actions">${btn('prevStudy','Previous')}${btn('nextStudy',study.index===cards.length-1?'Start again':'Next')}</div>`:''}`:
      `<p class="empty">${cards.length?'All caught up. Next review '+new Date(Math.min(...cards.map(c=>c.due))).toLocaleString('en-GB')+'.':'No cards in this selection.'}</p>`}</section>`;
  return header+review+(guides.length?'<details class="lesson"><summary>Module activity</summary>':'')+`<section class="panel"><h2>Last seven days</h2>${Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()-i);const ms=total(dailyEntries(day(d)).filter(e=>e.activity===a.id));return `<div class="row"><span>${d.toLocaleDateString('en-GB',{weekday:'short',day:'numeric'})}</span><small>${duration(ms)}</small></div><div class="bar"><i style="width:${Math.min(100,ms/3600000*25)}%"></i></div>`}).join('')}</section>`+(guides.length?'</details>':library());
}
const settingsMenu=$('#displaySettings');
document.addEventListener('click',event=>{
  const menu=$('#readingMeter details[open]');
  if(menu&&!menu.contains(event.target))menu.open=false;
  if(settingsMenu?.open && !settingsMenu.contains(event.target))settingsMenu.open=false;
},true);
document.addEventListener('keydown',event=>{
  const menu=$('#readingMeter details[open]');
  if(event.key==='Escape'&&menu){menu.open=false;menu.querySelector('summary').focus()}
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
  const openLessons=new Set(Array.from(document.querySelectorAll('[data-lesson][open]'),el=>el.dataset.lesson));
  $('#workspace').innerHTML=focusSession?modulePage():diary();
  document.querySelectorAll('[data-lesson]').forEach(el=>{if(openLessons.has(el.dataset.lesson))el.open=true});
  if(focusSession&&$('#readingMeter'))$('.focusBar').append($('#readingMeter'));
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
  if(name==='listPacks'){
    const list=$('#packList');
    list.hidden=!list.hidden;
    $('.packTitle').setAttribute('aria-expanded',String(!list.hidden));
    return;
  }
  if(name==='openPack'&&id===study.id){
    $('#packList').hidden=true;
    $('.packTitle').setAttribute('aria-expanded','false');
    $('.packTitle').focus({preventScroll:true});return;
  }
  if(study.test&&study.page==='Test'&&['studyPage','endStudy','module','library','openPack'].includes(name)&&!(name==='studyPage'&&id==='Test')){
    if(study.test.saving||!confirm('Leave this test and discard the unfinished attempt?'))return;
    delete study.test;
  }
  if(name==='openPack'){
    switchPack(id);render();
    $('.packTitle').focus({preventScroll:true});
    if(focusSession)window.scrollTo(0,0);
    else $('.packNav').scrollIntoView({block:'start'});
    return;
  }
  if(name==='verifyBank'){
    const bank=testBank();
    tell('Checking Google question bank…');
    const remote=await rpc('read');
    if(!remote.data)return tell('No Google diary found.');
    const cloud=await openVault(remote.data);
    const saved=new Map(cloud.cards.map(c=>[c.id,c]));
    const count=bank.filter(q=>saved.has(q.card)&&same(q,testQuestion(saved.get(q.card)))).length;
    return tell('Google copy · '+count+' / '+bank.length+' questions match');
  }
  if(name.startsWith('test'))return testAction(name,id);
  if(name==='firstUnread')return firstUnread();
  if(name==='verifyReading')return verifyReading();
  if(name==='resetReading')return resetReading();
  if(name==='defineTerm'||name==='glossary'){openTerms(name==='defineTerm'?id:null);return}
  if(name==='toggleClock'&&focusSession){
    const show=focusSession.showTime=!focusSession.showTime;
    const clock=$('#focusClock'),button=$('[data-action="toggleClock"]');
    clock.textContent=digits(sessionMs());clock.hidden=!show;
    button.textContent=show?'Show less':'Show more';
    button.setAttribute('aria-expanded',String(show));
    return;
  }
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
  if(name==='resolve')return reviewConflicts();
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
    reveal=false;await change(d=>{const c=d.cards.find(x=>x.id===id);const key=storage+'.reviewDevice';
      const device=localStorage.getItem(key)||uid();
      localStorage.setItem(key,device);
      c.reviewCounts??={};c.reviewCounts[device]=(c.reviewCounts[device]||0)+1;
      c.reviews=(c.reviews||0)+1;c.level=name==='again'?0:Math.min(5,c.level+1);c.due=Date.now()+[600000,86400000,259200000,604800000,1209600000,2592000000][c.level]});if(focusSession)window.scrollTo(0,0);return;
  }

}
async function guard(fn){try{await fn()}catch(e){tell(e.name==='QuotaExceededError'?'Device storage is full. This change could not be saved. Free space and retry without clearing site data.':e.message||'Unable to save the diary.')}}
$('#admin').href=ADMIN_URL;
$('#unlock').onsubmit=e=>{e.preventDefault();guard(()=>unlock(e.target.querySelector('input[type=password]').value.trim()))};
$('#unlock button').disabled=false;
$('#nav').onclick=e=>{if(e.target.dataset.view && (e.target.dataset.view!=='dashboard'||adminMode)){view=e.target.dataset.view;calendarMode=view==='dashboard'?'month':'day';render();void synchronize()}};
// Cached Pages HTML may still use the old control ID.
$('#logout, #lock')?.addEventListener('click',()=>location.reload());
$('#syncNow').onclick=()=>synchronize();
$('#syncPanel').onclick=e=>{
  const button=e.target.closest('[data-action]');
  if(button)guard(()=>action(button.dataset.action));
};
$('#workspace').onclick=e=>{
  const b=e.target.closest('[data-action]');
  if(b){
    const menu=b.closest('.entry-menu');if(menu)menu.open=false;
    return guard(()=>action(b.dataset.action,b.dataset.id));
  }
  const block=e.target.closest('.readBlock');
  if(!block||e.target.closest('button,summary,a,select,textarea'))return;
  if(!e.target.matches('[data-read]')&&!window.getSelection()?.isCollapsed)return;
  guard(()=>toggleReading(block.querySelector('[data-read]')));
};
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
$('#dialogForm').onsubmit=e=>{
  e.preventDefault();
  const button=$('#dialogForm .primary');
  if(button.disabled)return;
  button.disabled=true;
  guard(async()=>{
    try{await submitDialog(Object.fromEntries(new FormData(e.target)));$('#modal').close()}
    finally{button.disabled=false}
  });
};
window.addEventListener('storage',e=>{if(e.key===storage&&data)guard(async()=>{await navigator.locks.request(storage,async()=>{const raw=localStorage.getItem(storage);if(!raw){location.reload();return}data=await openVault(raw);snapshot=raw;selected=data.timer?.activity||selected;render()})})});
let lastDay=day();
setInterval(()=>{
  const currentDay=day();
  if(currentDay!==lastDay){
    if(selectedDay===lastDay)selectedDay=currentDay;
    lastDay=currentDay;render();
  }
  updateDial();
  if(focusSession?.showTime&&$('#focusClock'))$('#focusClock').textContent=digits(sessionMs());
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
