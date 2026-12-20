import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';

const source=readFileSync(new URL('../app.js',import.meta.url),'utf8').split('const settingsMenu=')[0];
const sample=process.argv[2]?JSON.parse(readFileSync(process.argv[2],'utf8')):null;
runInNewContext(source+`
data=fresh();moduleId='study';
const raw={id:'waves',title:'Digital signals',module:'Independent study',
  glossary:[{term:'Sampling rate',aliases:['sample rate'],definition:'The sampling rate counts measurements per second.',example:'Ten measurements per second for three seconds gives 30.'},
    {term:'C++',definition:'C++ is a programming language.',example:'A C++ program can record sound.'}],
  sections:[{topic:'Sound',title:'Measuring sound',source:'Lab',
    blocks:[{body:'Choose a sample rate in C++.'}],
    check:{question:'How many samples?',answer:'30 at this sampling rate.'}}],
  cards:[{id:'one',kind:'Recall',topic:'Sound',question:'What is a sample rate?',answer:'Readings per second.',source:'Lab'}]};
addPack(data,moduleId,raw);
selectPack('waves');
const guide=data.activities[0].guides[0],book=glossaryFor(guide);
assert.match(modulePage(),/defineTerm/);
focusSession={session:'test'};
assert.match(modulePage(),/defineTerm/);
const notes=studyNotes(guide);
assert.match(notes,/How many samples/);
assert.match(notes,/Check your answer/);
assert.match(notes,/Practise this topic/);
assert.match(notes,/Glossary/);
assert.doesNotMatch(notes,/GPU glossary/);
assert.match(explainText('C++',book),/defineTerm/);
assert.doesNotMatch(explainText('C+++ in a sample rate',gpuGlossary),/defineTerm/);
assert.match(explainText("Flynn's taxonomy",gpuGlossary),/defineTerm/);
assert.match(explainText('Flynn’s taxonomy',gpuGlossary),/defineTerm/);
assert.match(explainText('sample rate',book),/defineTerm/);
assert.doesNotMatch(explainText('resample rate',book),/defineTerm/);
assert.throws(()=>parsePack({...raw,glossary:[...raw.glossary,{...raw.glossary[1],term:'sample rate'}]},raw.module));
assert.throws(()=>parsePack({...raw,glossary:[{term:'a',definition:'b'}]},raw.module));
const custom={term:'x',definition:'<b>Example</b>',example:'<img src=x>'};
assert.doesNotMatch(termEntry(custom,makeGlossary([custom])),/<img|<b>/);
if(sample){
  data.activities[0].name=sample.module;
  addPack(data,moduleId,sample);
  selectPack(sample.id);
  const current=data.activities[0].guides[1];
  const result=studyNotes(current);
  assert.equal(result.split('Check your answer').length-1,current.sections.length);
  if(current.id==='comp3741-gpu'){
    assert.match(result,/Test yourself/);
    assert.match(result,/brightening a photo/);
    assert.match(result,/Course detail/);
  }
  console.log(current.title,current.sections.length,'interactive sections');
}
`,{assert,sample,console,TextEncoder,window:{addEventListener(){}}});

