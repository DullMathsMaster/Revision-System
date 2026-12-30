import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const root=new URL('../',import.meta.url);
execFileSync(process.execPath,['scripts/build-offline.mjs','--check'],{cwd:root});
const shell=readFileSync(new URL('sw.js',root),'utf8');
const paths=Object.keys(JSON.parse(shell.split('const files = ')[1].split(';')[0]));
for(const name of paths){
  assert.match(name,/^[a-z0-9.-]+(?:\?v=\d+)?$/i,'Only local public assets may be precached');
  assert.doesNotMatch(name,/\.json$|\.gs$/i);
}
for(const name of ['index.html','manifest.webmanifest','app.js','sync.js','offline.js','lessons.js','style.css','views.js','config.js']){
  assert.ok(paths.some(path=>path.split('?')[0]===name),'Offline release needs '+name);
}
console.log('Verified offline asset versions and relative paths.');
