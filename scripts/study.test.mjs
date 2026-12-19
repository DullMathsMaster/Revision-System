import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const source=readFileSync(new URL('../app.js',import.meta.url),'utf8').split('// Diary application')[0];
const {addPack,parsePack}=runInNewContext(source+';({addPack,parsePack})');
const d={activities:[{kind:'module',id:'m',name:'Test'}],cards:[{id:'legacy',module:'m'}]};
const pack={module:'Test',id:'unit',title:'Unit',sections:[{title:'Part',topic:'A',source:'Book',blocks:[{body:'Text'}]}],
  cards:[{id:'1',question:'Q',answer:'A',topic:'A',source:'Book',kind:'Recall'}]};
assert.equal(addPack(d,'m',pack).added,1);
Object.assign(d.cards[1],{level:2,reviews:3,due:123});
assert.equal(addPack(d,'m',pack).added,0);
pack.cards[0].answer='B';
assert.equal(addPack(d,'m',pack).updated,1);
assert.equal(d.activities[0].guides.length,1);
assert.equal(d.cards.length,2);
assert.equal(d.cards[0].id,'legacy');
const {a,level,reviews,due}=d.cards[1];
assert.deepEqual([a,level,reviews,due],['B',2,3,123]);
assert.throws(()=>parsePack(pack,'Other'));
assert.throws(()=>addPack(d,'m',{...pack,cards:pack.cards.concat(pack.cards)}));
if(process.argv[2]){
  const raw=JSON.parse(readFileSync(process.argv[2],'utf8'));
  const {guide,cards}=parsePack(raw,raw.module);
  console.log(guide.title,guide.sections.length,cards.length);
}
