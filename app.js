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
// General computing vocabulary. Course notes and practice prompts stay in the diary.
const gpuTerms=[
  ['ILP|instruction-level parallelism','Instruction-level parallelism','Find independent instructions in one thread that can make progress at the same time.','While waiting for a load, a thread can calculate an unrelated array index.'],
  ['TLP|thread-level parallelism','Thread-level parallelism','Use several threads to make progress on independent pieces of work.','A GPU can issue work from another ready wave while the first waits for memory.'],
  ['RDMA','Remote direct memory access','A device can move data to or from another machine or device’s memory without a CPU copying every byte.','Two accelerators exchange a boundary strip directly. The link still takes time to carry the data.'],
  ['NUMA','Non-uniform memory access','The time needed to reach a memory location depends on which processor is asking.','A GPU can often read its own memory faster than a neighbour’s memory.'],
  ['VRAM','Video random-access memory','Memory attached to a graphics device. It stores inputs, outputs and intermediate data for GPU work.','Keeping a matrix in VRAM across several kernels avoids repeated transfers from the host.'],
  ['PCIe','Peripheral Component Interconnect Express','A connection used to carry data between computer components, including GPUs.','Two transfers sharing the same link can compete for its bandwidth.'],
  ['CUDA','Compute Unified Device Architecture','NVIDIA’s platform and programming model for running parallel programs on its GPUs.','In CUDA, a block is a group of threads that can share on-chip memory.'],
  ['SM','Streaming multiprocessor','An NVIDIA hardware unit that schedules and executes groups of threads. Its rough AMD counterpart is a compute unit.','A block needs enough free registers and shared memory on one SM before it can run.'],
  ['NDRange','N-dimensional range','The full set of work-item coordinates for an OpenCL kernel launch.','A 640 by 480 range can assign one work-item to each of 307,200 pixels.'],
  ['SISD','Single instruction, single data','One instruction stream operates on one data stream.','A simple scalar processor executes one sequence of operations on individual values.'],
  ['MISD','Multiple instruction, single data','Several instruction streams operate on one data stream. This is rare in ordinary computing.','As a conceptual example, different algorithms check the same stream of sensor readings.'],
  ['MIMD','Multiple instruction, multiple data','Independent processors can follow different instruction streams on different data.','One core processes audio while a second core compresses an image.'],
  ['TFLOP/s|TFLOPs','Tera floating-point operations','Tera means one trillion. A rate of one TFLOP/s means one trillion floating-point operations per second.','A rate of 2,000 billion operations per second equals 2 TFLOP/s.'],
  ['KMeans|K-means','K-means clustering','An algorithm that groups similar points around K centres. Each point chooses its closest centre, then each centre moves to the mean of its assigned points.','If a point is closer to centre B than its current choice A, it updates its best match. Another lane might keep A.'],
  ['MGPUSim','Multi-GPU simulator','A program that models GPU execution. The host runs the simulation, while the simulated device has its own clock.','A simulation taking several seconds on a laptop can represent only microseconds of GPU work.'],
  ['Roofline','Compute and bandwidth limits','A model that estimates how fast a kernel could run. Take the lower of peak arithmetic throughput and memory bandwidth times operations per byte.','At 100 GB/s and 2 FLOPs per byte, memory supplies at most 200 GFLOP/s even if arithmetic hardware can do more.'],
  ['OpenCL local-memory fence|CLK_LOCAL_MEM_FENCE|local-memory fence','Local memory visibility','OpenCL lets a work-group share a small area of memory. At a group barrier, this flag makes the group’s earlier local writes visible to its members. The barrier makes everyone wait. A fence alone cannot do that.','One thread fills part of a tile. All threads reach barrier(CLK_LOCAL_MEM_FENCE). A neighbour can now read that part safely.'],
  ['OpenCL','Open Computing Language','A standard for running parallel programs on CPUs, GPUs and other devices. The host launches a function called a kernel.','For image processing, each work-item might calculate the colour of one pixel.'],
  ['Clang','Compiler front end','Clang reads languages such as C, C++ and OpenCL C, checks their meaning and can translate them into LLVM intermediate representation. LLVM can then optimise the program and generate machine instructions.','A missing semicolon can be caught by Clang before any GPU runs the code.'],
  ['AOT','Ahead-of-time compilation','Compile for the target device before the program runs. This can save compilation time at first use, but the result must match the target.','A game ships a kernel already compiled for a particular GPU. Launching it still takes time.'],
  ['JIT','Just-in-time compilation','Compile code at runtime, often for the device actually present. The first run may take longer.','A driver translates portable code the first time a kernel is used and caches the result.'],
  ['IR','Intermediate representation','A compiler’s working form of a program, between source code and target machine instructions.','An optimiser can simplify x + 0 in the IR before choosing GPU instructions.'],
  ['lgkmcnt','LDS, GDS, constant and message count','The first letter is a lowercase L. On GCN3 this tracks unfinished operations for local and global data shares, scalar memory fetches and messages issued by one wave.','After a shared-memory read, s_waitcnt lgkmcnt(0) waits for this wave’s tracked operations to finish. It does not make other waves wait.'],
  ['vmcnt','Vector memory count','On GCN3 this tracks outstanding vector memory instructions for a wave.','s_waitcnt vmcnt(0) waits for those operations to finish before a dependent instruction uses the result.'],
  ['expcnt','Export count','On GCN3 this tracks exports and certain other operations, including pending write data.','A wait can protect a register from being overwritten while the hardware still needs its value.'],
  ['s_waitcnt','Scalar wait instruction','An AMD instruction that holds a wave until the specified outstanding-operation counts fall to their thresholds.','A threshold of 0 drains that counter. A threshold of 1 allows one operation to remain.'],
  ['LDS|local data share','Local data share','Fast on-chip storage shared by work-items in a group. The program decides what to put there.','Load a tile once into LDS and reuse its values in several calculations.'],
  ['GDS|global data share','Global data share','A dedicated AMD storage resource accessible across compute units. It is distinct from the large main memory of the GPU.','Several work-groups can use GDS for a shared counter.'],
  ['GCN3','Graphics Core Next, third generation','An AMD GPU architecture. Wave sizes, counters and hardware limits depend on the architecture.','A GCN3 wave has 64 logical work-items. Other architectures can use different widths.'],
  ['CU|CUs|compute unit|compute units','Compute unit','A GPU hardware block that holds groups of threads and executes their instructions.','A group needs enough registers, shared memory and wave slots on a single CU.'],
  ['wavefront|wavefronts|wave|waves','Wavefront','A group of work-items that issue instructions together. A mask controls which lanes participate.','If only half of a 64-item wave takes a branch, 32 lanes participate on that path.'],
  ['work-item|work-items','One logical thread','One instance of a kernel, with an ID and its own private values.','Work-item 7 can use its ID to process array element 7.'],
  ['work-group|work-groups','Cooperating threads','A set of work-items that can share local memory and meet at a group barrier.','A group of 256 items occupies four 64-item waves.'],
  ['kernel|kernels','Device function','A function launched across many work-items on a device.','A vector-add kernel can compute one output element per work-item.'],
  ['SIMT','Single instruction, multiple threads','The programming model lets each thread follow its own logic while hardware groups threads for execution.','Threads can choose different paths through an if statement.'],
  ['SIMD|SIMD16','Single instruction, multiple data','One instruction operates on several values using parallel lanes. SIMD16 has 16 lanes.','One SIMD16 unit can cover 64 values in four batches of 16.'],
  ['VGPR|VGPRs','Vector general-purpose register','A register with a separate value for each lane.','Each lane can keep its own array index in the same named VGPR.'],
  ['SGPR|SGPRs','Scalar general-purpose register','A register holding one shared value for a wave.','The start address of an array can be shared by all lanes.'],
  ['EXEC','Execution mask','A bit pattern that selects which lanes perform a vector instruction.','On GCN3, 16 set bits mean 16 of the 64 lanes are enabled.'],
  ['ISA','Instruction set architecture','The instructions and machine state that software can use on a processor.','A compiler selects load, arithmetic and wait instructions from the target ISA.'],
  ['occupancy','Fraction of occupied wave slots','Divide resident waves by the maximum number the hardware can hold. A waiting wave still occupies a slot.','20 resident waves in 40 slots give 50% occupancy. This says nothing about the number of active lanes.'],
  ['divergence','Different paths within one wave','Lanes disagree about which branch to take, so hardware may need to issue multiple paths with different masks.','Two waves choosing different paths is fine if each wave agrees internally.'],
  ['coalescing|coalesced','Combining memory requests','Hardware groups nearby lane accesses into requests for aligned memory segments.','Sixteen adjacent four-byte values can fit in one aligned 64-byte segment.'],
  ['MSHR|MSHRs','Miss status holding register','A record of a cache line being fetched and the requests waiting for it.','A second request for the same line can join the pending fill. It still has to wait for the data.'],
  ['TLB|L1VTLB','Translation lookaside buffer','A cache of address translations. A vector TLB helps translate addresses used by vector memory operations.','A TLB hit tells you where to look for data. The data cache can still miss.'],
  ['DRAM','Dynamic random-access memory','The large memory backing the GPU’s caches. Access typically takes longer than reading on-chip storage.','A cache miss may require fetching a line from DRAM.'],
  ['GEMM','General matrix multiplication','A standard matrix operation based on multiplying two matrices and optionally scaling and adding a third.','For C = A × B, one output is the dot product of a row of A and a column of B.'],
  ['FLOP|FLOPs|FLOP/s','Floating-point operations','FLOPs count arithmetic work. FLOP/s measures how fast the work is done.','A fused multiply-add counts as two operations even when it uses one instruction.'],
  ['FIR','Finite impulse response','A filter that combines a fixed number of input samples with weights to produce each output.','A three-tap filter uses three samples per output. Adjacent outputs can reuse samples.'],
  ['SLURM','Simple Linux Utility for Resource Management','A job scheduler that allocates resources on a computing cluster.','Requesting more host CPU cores can speed up a simulation without changing the simulated GPU.'],
  ['H2D','Host to device','Copy data from the host computer to the accelerator.','Send an input array to GPU memory before launching a kernel.'],
  ['D2H','Device to host','Copy data from the accelerator back to the host.','Return the computed output array to the CPU.'],
  ['CPI','Cycles per instruction','The number of clock cycles divided by the instructions counted over the same interval and hardware scope.','200 cycles for 100 instructions gives a CPI of 2.'],
  ['FP32','32-bit floating point','A format that stores a number in four bytes.','A row of 32 FP32 values occupies 128 bytes.'],
  ['ALU|SALU','Arithmetic logic unit','Hardware that performs arithmetic and logical operations. A scalar ALU works on values shared by a wave.','A scalar instruction can update one shared loop counter.'],
  ['barrier|barriers','Synchronisation point','All required participants must arrive before any can continue past the barrier.','If some threads skip a group barrier, others may wait indefinitely.']
];
const termLookup=new Map();
gpuTerms.forEach(([names],i)=>names.split('|').forEach(n=>termLookup.set(n.toLowerCase(),i)));
const termPattern=new RegExp('\\b(?:'+[...termLookup.keys()].sort((a,b)=>b.length-a.length).join('|')+')\\b','gi');
function gpuGuide(guide){return /\bGPU\b|\bGCN3\b/i.test(guide?.title||'')}
function explainText(value,enabled,seen=new Set()){
  if(!enabled)return escapeHtml(value);
  let html='',offset=0;
  for(const match of value.matchAll(termPattern)){
    const word=match[0],index=termLookup.get(word.toLowerCase());
    if(seen.has(index))continue;
    seen.add(index);
    html+=escapeHtml(value.slice(offset,match.index))+btn('defineTerm',escapeHtml(word),'class="termLink" data-id="'+index+'"');
    offset=match.index+word.length;
  }
  return html+escapeHtml(value.slice(offset));
}
function termEntry([names,title,definition,example]){
  return '<h3>'+escapeHtml(title)+'</h3><p>'+escapeHtml(definition)+'</p><p class="termExample">'+escapeHtml(example)+'</p>';
}
function openTerms(id){
  const item=gpuTerms[id];
  const popup=document.createElement('dialog');
  popup.className='termDialog';
  popup.setAttribute('aria-labelledby','termTitle');
  popup.innerHTML='<div class="row"><h2 id="termTitle">'+(item?escapeHtml(item[0].split('|')[0]):'GPU glossary')+'</h2><button type="button" autofocus>Close</button></div>'+
    (item?termEntry(item):'<input type="search" placeholder="Find a term" aria-label="Find a term">'+
      [...gpuTerms].sort((a,b)=>a[0].localeCompare(b[0])).map(t=>'<details><summary>'+escapeHtml(t[0].split('|')[0])+'</summary>'+termEntry(t)+'</details>').join('')+'<p hidden>No terms found.</p>');
  document.body.append(popup);
  popup.querySelector('button').onclick=()=>popup.close();
  popup.onclose=()=>popup.remove();
  popup.oninput=e=>{
    const query=e.target.value.trim().toLowerCase().replace('igkmcnt','lgkmcnt');
    let count=0;
    popup.querySelectorAll('details').forEach(d=>{
      d.hidden=!d.textContent.toLowerCase().includes(query);
      if(!d.hidden)count++;
    });
    popup.lastElementChild.hidden=!!count;
  };
  popup.showModal();
}


function retrievalCheck(guide,section){
  const options=data.cards.filter(c=>c.module===moduleId&&c.pack===guide.id&&c.topic===section.topic);
  const card=options.find(c=>c.kind==='Short answer')||options.find(c=>c.kind==='Recall')||options[0];
  if(!card)return '';
  return '<aside class="miniCheck"><strong>Try it first</strong><p class="cardText">'+escapeHtml(card.q)+'</p><details><summary>Check your answer</summary><p>'+explainText(card.a,gpuGuide(guide))+'</p></details></aside>';
}
function studyNotes(guide){
  const enabled=gpuGuide(guide);
  const intro=enabled?'<div class="termIntro"><small>Tap an underlined term for an example.</small>'+btn('glossary','GPU glossary')+'</div>':'';

  return intro+guide.sections.filter(s=>!study.topic||s.topic===study.topic).map(s=>{
    const seen=new Set();
    const link=value=>explainText(value,enabled,seen);
    return '<details class="lesson" '+(study.topic?'open':'')+'><summary>'+escapeHtml(s.title)+'</summary><small>'+escapeHtml(s.source)+'</small>'+
    retrievalCheck(guide,s)+s.blocks.map(b=>Array.isArray(b)?'<div class="studyTable"><table>'+b.map((row,i)=>{
      const tag=i?'td':'th';
      return '<tr>'+row.map(v=>'<'+tag+'>'+escapeHtml(v)+'</'+tag+'>').join('')+'</tr>';
    }).join('')+'</table></div>':'<p>'+(b.label?'<strong>'+link(b.label)+'. </strong>':'')+link(b.body)+'</p>').join('')+
    btn('practiseTopic','Practise this topic','data-id="'+escapeHtml(s.topic)+'"')+'</details>';
  }).join('');
}
function changeStudy(field,value){
  if(field==='id')selectPack(value);
  else{
    if(field==='page'&&value==='Notes')study.kind='';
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
  const all=data.cards.filter(c=>c.module===moduleId&&(!study.id||c.pack===study.id));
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

function studyQuestion(card,enabled=false){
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
  const toolbar=`<div class="focusBar">
    <button type="button" data-action="toggleClock" aria-expanded="${!!focusSession.showTime}" aria-controls="focusClock">${focusSession.showTime?'Show less':'Show more'}</button>
    <span id="focusClock" class="focusTime" ${focusSession.showTime?'':'hidden'}>${digits(sessionMs())}</span>
    ${btn('endStudy','End session','class="primary"')}</div>
    <h1 tabindex="-1" id="focusTitle">${escapeHtml(a.name)}</h1>
    ${filters?`<details class="focusFilters"><summary>${escapeHtml([label,study.topic,study.kind].filter(Boolean).join(' · '))} <span>Filters</span></summary>${filters}</details>`:''}
    <div class="focusModes">${modes.map(m=>btn('studyPage',m,'data-id="'+m+'" aria-pressed="'+(m===study.page)+'"')).join('')}</div>`;
  if(study.page==='Notes'&&guide)return toolbar+studyNotes(guide);
  const answer=c&&reveal?`<div class="feedback"><p class="note">${explainText(c.a,gpuGuide(guide))}</p><small>${escapeHtml(c.source||'')}</small></div>`:'';
  const controls=!c?'':practice?
    btn('prevStudy','Previous')+(!reveal?btn('reveal','Show answer','class="primary"'):'')+
      btn('nextStudy',study.index===cards.length-1?'Restart':'Next',reveal?'class="primary"':''):
    reveal?btn('again','Again · 10 min',`data-id="${c.id}"`)+btn('got','Remembered',`class="primary" data-id="${c.id}"`):btn('reveal','Show answer','class="primary"');
  return toolbar+`<article class="panel focusCard">
    <div class="focusMeta"><strong>${escapeHtml(c?[c.topic,c.kind].filter(Boolean).join(' · ')||'Flashcard':'Review')}</strong><span>${count}</span>${shuffleButton(practice?cards.length:due.length)}</div>
    <div class="focusBody" aria-live="polite">${c?studyQuestion(c)+answer:cards.length?'<h2>All caught up</h2><p>Switch to Practice to keep going or end your session.</p>':'No cards match these filters.'}</div>
    ${practice?'<small>Practice leaves review dates unchanged.</small>':''}
    </article><div class="focusActions">${controls}</div>`;
}

function modulePage(){
  const a=activity(moduleId), guides=a.guides||[];
  if(study.module!==moduleId||study.id&&!guides.some(g=>g.id===study.id))selectPack(guides[0]?.id||'');
  const guide=guides.find(g=>g.id===study.id);
  const {all,cards,due,queue}=cardSelection();
  const practice=study.page==='Practice';
  study.index=cards.length?(study.index+cards.length)%cards.length:0;
  const c=practice?cards[study.index]:due[0];
  if(focusSession)return focusPage(a,guide,guides,all,cards,due,c,practice);
  const time=data.entries.filter(e=>e.activity===a.id).reduce((s,e)=>s+Math.max(0,(e.end??Date.now())-e.start),0);
  const header=`<div class="top"><h3>${escapeHtml(a.name)}</h3><div class="actions">${btn('rename','Edit module')} ${btn('addCard','Add card')} ${btn('importPack','Import study pack')}</div></div>
  ${studyControls(guides,guide,all)}
  <div class="metrics">${[['Module time',duration(time)],['Due',due.length+' / '+cards.length],['Reviews',cards.reduce((s,c)=>s+c.reviews,0)]].map(([k,v])=>`<div class="metric"><small>${k}</small><strong>${v}</strong></div>`).join('')}</div>`;
  if(study.page==='Notes'&&guide)return header+studyNotes(guide);
  const library=()=>`<section class="panel"><h2>Card library <small>(${cards.length})</small></h2>${cards.map(c=>`<div class="entry"><div><strong class="cardText">${escapeHtml(c.q)}</strong><details><summary>Answer</summary><p class="note">${explainText(c.a,gpuGuide(guide))}</p><small>${escapeHtml(c.source||"")}</small></details>${c.sample?'<small>Sample card</small>':''}</div><div class="entry-actions">${btn('editCard','Edit',`data-id="${c.id}"`)}${btn('deleteCard','Delete',`data-id="${c.id}"`)}</div></div>`).join('')||'<p class="empty">Your questions will appear here.</p>'}</section>`;
  if(study.page==='Library')return header+library();
  const rating=c?`<div class="actions">${btn('again','Again · 10 min',`data-id="${c.id}"`)}${btn('got','Remembered',`data-id="${c.id}"`)}</div>`:'';
  const review=`<section class="panel studyCard"><div class="row"><h2>${practice?'Practice · '+(cards.length?study.index+1:0)+' of '+cards.length:'Card review'}</h2>${shuffleButton(queue.length)}</div>
    ${practice?'<small>Practice leaves review dates unchanged.</small>':''}
    ${c?`<small>${escapeHtml(c.sample?'Sample card':[c.topic,c.kind].filter(Boolean).join(' · '))}</small>
      ${studyQuestion(c,gpuGuide(guide))}
      ${reveal?`<div class="feedback"><p class="note">${explainText(c.a,gpuGuide(guide))}</p><small>${escapeHtml(c.source||'')}</small></div>${practice?'':rating}`:btn('reveal','Show answer','class="primary"')}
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
