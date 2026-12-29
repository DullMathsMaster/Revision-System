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

// New-page imports must never use the update path, even with entirely new card IDs.
const next={...pack,createOnly:true,id:'second',title:'Second page'};
d.readBlocks={previous:true};
d.testAttempts={prior:{module:'m',pack:'unit',answers:[['q','A']]}};
d.timer={id:'session',activity:'m'};
d.entries=[{session:'session',start:10,end:null}];
d.activities.push({id:'another',name:'Other',kind:'module',guides:[]});
const before=JSON.stringify(d);
const rejectWithoutChange=(target,input)=>{
  const snapshot=JSON.stringify(d);
  assert.throws(()=>addPack(d,target,input));
  assert.equal(JSON.stringify(d),snapshot);
};
rejectWithoutChange('another',next);
rejectWithoutChange('m',{...next,id:'unit',cards:[{...pack.cards[0],id:'different'}]});
rejectWithoutChange('m',{...next,title:'  UNIT '});
rejectWithoutChange('missing',next);
assert.equal(addPack(d,'m',next).added,1);
assert.equal(d.activities[0].guides.length,2);
assert.equal(d.activities[0].guides[1].id,'second');
rejectWithoutChange('m',next);
rejectWithoutChange('m',{...next,id:'third',title:'Second   PAGE'});
const prior=structuredClone(d);
prior.activities[0].guides.pop();
prior.cards.pop();
assert.equal(JSON.stringify(prior),before);
