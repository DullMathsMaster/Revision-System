import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const js=readFileSync(new URL('../app.js',import.meta.url),'utf8').split('const settingsMenu=')[0];
runInNewContext(js+`
data=fresh();moduleId='study';focusSession={session:'active'};
const guide={id:'gpu',title:'GPU Architecture',sections:[{title:'Intro',topic:'ISA',source:'Lab',blocks:[{label:'AOT',body:'Clang and lgkmcnt <script> AOT'}]}]};
data.activities[0].guides=[guide];
data.cards=Array.from({length:6},(_,i)=>({id:String(i),module:'study',q:'Clang '+i,a:'AOT',kind:'Recall',topic:i===5?'Other':'ISA',pack:'gpu',due:i===4?Date.now()+999999:0}));
selectPack('gpu');study.topic='ISA';
const baseline=JSON.stringify(data);
function render(){modulePage()}
const first=modulePage();
assert.match(first,/class="focusTime" hidden/);
assert.match(first,/Show more/);
assert.match(first,/End session/);
for(const page of ['Review','Practice']){
  study.page=page;study.index=0;study.order=null;
  const size=page==='Review'?4:5;
  for(let i=0;i<30;i++){
    const before=cardSelection().queue[0].id;
    studyAction('shuffle');
    const ids=cardSelection().queue.map(c=>c.id);
    assert.notEqual(ids[0],before);
    assert.equal(new Set(ids).size,size);
    assert.equal(ids.length,size);
    assert.deepEqual(cardSelection().queue.map(c=>c.id),ids);
    assert.equal(ids.includes('5'),false);
    assert.equal(ids.includes('4'),page==='Practice');
  }
}
assert.equal(JSON.stringify(data),baseline);
const html=studyNotes(guide);
assert.ok(html.includes('Check your answer')&&html.includes('GPU glossary'));
assert.ok(html.includes('&lt;script&gt;')&&!html.includes('<script>'));
for(const term of ['Clang','lgkmcnt','OpenCL local-memory fence','AOT'])assert.match(explainText(term,gpuGlossary),/defineTerm/);
assert.equal(explainText('catalogue',gpuGlossary),'catalogue');
console.log(gpuTerms.length+' terms');
`,{assert,TextEncoder,window:{addEventListener(){}}});
