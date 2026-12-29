import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const source=readFileSync(new URL('../app.js',import.meta.url),'utf8').split('const settingsMenu=')[0];
const cache=new Map();
runInNewContext(source+`
data=fresh();moduleId='study';
for(const id of ['alpha','beta']){
  addPack(data,moduleId,{module:'Independent study',id,title:id+' <Unit>',sections:[
    {title:'Introduction',source:'Lab',topic:'Common',blocks:[{body:'Shared'},{body:'Shared'}]}],
    cards:[{id:'one',question:id+'?\\nA  One\\nB  Two\\nC  Three\\nD  Four',answer:'A. First',kind:'MCQ',source:'Lab',topic:'Common'}]});
}
const guides=activity(moduleId).guides;
const ids=blockIds(guides[0],guides[0].sections[0]);
assert.notEqual(ids[0],ids[1]);
data.readBlocks={[ids[1]]:true};
data.cards[1].due=Date.now()+100000;
data.testAttempts={a:{pack:'alpha',module:moduleId,answers:[],end:123}};
assert.match(modulePage(),/Submodule 1 of 2/);
assert.match(pageStats(guides[0]),/50% read · 1 card · 1 due/);
assert.match(pageStats(guides[1]),/0% read · 1 card · 0 due/);
assert.match(modulePage(),/alpha &lt;Unit&gt;/);
assert.equal(testHistory().length,1);
study.page='Notes';study.topic='Common';
switchPack('beta');
assert.equal(study.page,'Notes');
assert.equal(study.topic,'');
assert.equal(testHistory().length,0);
assert.ok(modulePage().includes('0 / 2 read'));
assert.equal(cardSelection().all.length,1);
assert.equal(testBank()[0].stem,'beta?');
pageMemory.clear();study={};
assert.match(modulePage(),/Submodule 2 of 2/);
focusSession={session:'running'};
study.page='Practice';switchPack('alpha');
assert.match(modulePage(),/End session/);
assert.equal(focusSession.session,'running');
assert.equal(study.page,'Practice');
assert.equal(cardSelection().cards[0].pack,'alpha');
switchPack('');
assert.equal(cardSelection().all.length,2);
assert.match(modulePage(),/Across all submodules/);
assert.equal(preferredPack(guides,'alpha'),'');
assert.equal(data.readBlocks[ids[1]],true);
`,{assert,TextEncoder,window:{addEventListener(){}},localStorage:{getItem:k=>cache.get(k),setItem:(k,v)=>cache.set(k,v)}});
