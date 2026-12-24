import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const source=read('app.js').split('const settingsMenu=')[0]+read('sync.js').split('let inFlight')[0];
const pack=process.argv[2]?JSON.parse(readFileSync(process.argv[2],'utf8')):null;
await runInNewContext(source+`
(async()=>{
moduleId='study';data=fresh();
if(pack){
  data.activities[0].name=pack.module;
  addPack(data,moduleId,pack);selectPack(pack.id);
}else{
  data.activities[0].guides=[{id:'quiz',title:'Quiz',sections:[]}];
  data.cards=Array.from({length:8},(_,i)=>({id:'c'+i,module:'study',pack:'quiz',topic:'Topic',kind:'MCQ',q:'Question '+i+'?\\nA  One\\nB  Two\\nC  Three\\nD  Four',a:'C. Three is correct.'}));
  selectPack('quiz');
}
const original=JSON.stringify(data.cards);
assert.match(modulePage(),/data-id="Test"/);
study.page='Test';
assert.equal(testBank().length,pack?pack.cards.filter(c=>c.kind==="MCQ").length:8);
render=()=>modulePage();
change=async fn=>fn(data);
await testAction('testStart');
const run=study.test;
run.start-=65000;
const base=structuredClone(data);
assert.ok(cardSelection().all.every(c=>!c.testOnly));
for(const [i,q] of run.questions.entries()){
 const pick=i===0?(q.key==='A'?'B':'A'):q.key;
 await testAction('testPick',pick);
 if(i===0){
   assert.match(modulePage(),/Incorrect/);
   assert.ok(modulePage().includes(escapeHtml(q.why)));
   await testAction('testPick',q.key);
   assert.equal(run.picks.length,1);
 }
 if(i<run.questions.length-1)await testAction('testNext');
}
assert.match(modulePage(),/Retry missed/);
const [id,a]=testHistory()[0];
assert.ok(a.elapsed>=65000);
assert.equal(testScore(testAnswers(a)),(run.questions.length-1)+' / '+run.questions.length+' · '+Math.round(100*(run.questions.length-1)/run.questions.length)+'%');
const first=structuredClone(data);
await testAction('testRetry',id);
assert.equal(study.test.questions.length,1);
await testAction('testPick',study.test.questions[0].key);
assert.equal(testHistory().length,2);
assert.equal(Object.keys(data.testItems).length,run.questions.length);
assert.match(modulePage(),/100%/);
assert.equal(JSON.stringify(data.cards),original);
data=structuredClone(base);
await testAction('testShort');
assert.equal(study.test.questions.length,5);
for(let i=0;i<5;i++){
 await testAction('testPick','A');
 if(i<4)await testAction('testNext');
}
if(testBank().length>=20){
 const seen=new Set(testAnswers(testHistory()[0][1]).map(r=>r.q.card));
 await testAction('testMix');
 assert.equal(study.test.questions.length,15);
 assert.ok(study.test.questions.every(q=>!seen.has(q.card)));
 study.test=null;
}
data=mergeDiary(base,first,data);
assert.equal(testHistory().length,2);
assert.equal(testAnswers(data.testAttempts[id])[0].q.stem,run.questions[0].stem);
focusSession={session:'abc'};
assert.match(modulePage(),/Past attempts|Results and past attempts/);
console.log('Quiz scoring, retries, history, timed mode and concurrent sync passed');
})();
`,{crypto,assert,pack,TextEncoder,structuredClone,console,document:{querySelector(){return null}},window:{addEventListener(){}},render(){}});

