import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const raw=process.argv.slice(2).map(path=>JSON.parse(readFileSync(path,'utf8')));
const source=read('lessons.js')+'\n'+read('app.js').split('const settingsMenu=')[0];
runInNewContext(source+`
assert.equal(topicTutorial('other','Hardware'),'');
assert.equal(topicTutorial('comp3741-gpu','__proto__'),'');
assert.equal(notationHelp('other','λ'),'');
assert.match(notationHelp('comp3741-numerical-methods','hλ'),/lambda/);
assert.match(topicTutorial('comp3741-gpu','Memory'),/studyFig/);
if(!raw.length)raw.push({
  module:'Example',id:'comp3741-gpu',title:'Example GPU',
  sections:[{topic:'Hardware',title:'Hardware',source:'Example',blocks:[{body:'Test'}]}],
  cards:[{id:'one',question:'Question',answer:'Answer',kind:'Recall',topic:'Hardware',source:'Example'}]
});
data=fresh();moduleId='study';focusSession={session:'active'};
data.activities[0].name=raw[0].module;
for(const pack of raw)addPack(data,moduleId,pack);
for(const guide of data.activities[0].guides){
  selectPack(guide.id);
  const ids=guide.sections.flatMap(s=>blockIds(guide,s));
  data.readBlocks={[ids[0]]:true};
  const baseline=JSON.stringify(data);
  const html=studyNotes(guide);
  assert.equal(html.split('class="tutorial"').length-1,guide.sections.length);
  assert.equal(html.split('data-read=').length-1,ids.length);
  assert.ok(html.includes('data-read="'+ids[0]+'" aria-label="Mark '+guide.sections[0].topic+' block 1 as read" checked'));
  study.page='Practice';
  const cards=cardSelection().queue;
  for(const [index,c] of cards.entries()){
    study.index=index;reveal=false;
    assert.doesNotMatch(modulePage(),/class="cardHelp"/);
    reveal=true;
    assert.match(modulePage(),/class="cardHelp"/,c.topic);
  }
  assert.equal(JSON.stringify(data),baseline);
  console.log(guide.id,ids.length,'blocks',cards.length,'review cards',html.split('class="studyFig"').length-1,'figures');
}
`,{raw,assert,TextEncoder,console,window:{addEventListener(){}}});
