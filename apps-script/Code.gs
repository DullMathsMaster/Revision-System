const OWNER = 'w86320714@gmail.com';
const SITE = 'https://dullmathsmaster.github.io/Revision-System/';
const OWNER_KEY = '__PRIVATE_DEPLOYMENT_KEY__';

function doGet() {
  if (Session.getActiveUser().getEmail().toLowerCase() !== OWNER || OWNER_KEY.startsWith('__')) {
    return HtmlService.createHtmlOutput('Please sign in with the diary owner account.');
  }
  return HtmlService.createHtmlOutput(`
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <style>body{font:16px/1.55 system-ui;background:#f5f7f2;color:#203b34;margin:0}main{max-width:40rem;margin:7vh auto;background:white;padding:clamp(20px,5vw,48px);border:1px solid #d6dfd4;border-radius:16px}h1,h2{font-family:Georgia,serif}a,button{color:#204738;font:inherit}button,input{margin:5px 0;padding:6px}code{overflow-wrap:anywhere}section{margin-top:28px;border-top:1px solid #d6dfd4}</style>
    <main><h1>Daybook admin</h1><p>Signed in with your diary owner account.</p>
    <a target="_blank" rel="noreferrer" href="${SITE}#unlock=${encodeURIComponent(OWNER_KEY)}">Open my diary</a>
    <details><summary>Show personal access key</summary><code>${OWNER_KEY}</code></details>
    <section><h2>Google backup</h2><p>Download an encrypted backup from Daybook settings, then upload it here. To move to another device, download the saved copy and restore it in Daybook.</p>
    <label>Encrypted Daybook file <input type="file" id="file" accept=".json,application/json"></label>
    <div><button id="save" disabled>Save backup to Google</button> <button id="download" disabled>Download Google backup</button></div>
    <p role="status" id="msg">Checking saved backup…</p></section></main>
    <script>
      let rev;
      const el=id=>document.getElementById(id);
      const fail=e=>{el('msg').textContent=e.message||String(e)};
      function show(r){rev=r.rev;el('msg').textContent=rev?'Saved backup · version '+rev:'No Google backup yet.';el('download').disabled=!rev;el('save').disabled=!el('file').files[0]}
      google.script.run.withFailureHandler(fail).withSuccessHandler(show).ownerBackup('info');
      el('file').onchange=()=>el('save').disabled=rev===undefined||!el('file').files[0];
      el('save').onclick=async()=>{try{
        const file=el('file').files[0];if(!file||file.size>210000)throw Error('Select a backup smaller than 210 KB.');
        const raw=await file.text(),parsed=JSON.parse(raw);if(parsed.format!=='daybook-1'||typeof parsed.data!=='string'||typeof parsed.iv!=='string')throw Error('Select an encrypted Daybook file.');
        el('save').disabled=true;el('msg').textContent='Saving…';
        google.script.run.withFailureHandler(e=>{fail(e);el('save').disabled=false}).withSuccessHandler(show).ownerBackup('save',rev,raw);
      }catch(e){fail(e)}};
      el('download').onclick=()=>google.script.run.withFailureHandler(fail).withSuccessHandler(r=>{
        const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([r.data],{type:'application/json'}));a.download='daybook-google-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);show(r)
      }).ownerBackup('read');
    </script>`).setTitle('Daybook admin');
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    const token = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'sync:'+OWNER_KEY).map(b => ('0'+((b+256)%256).toString(16)).slice(-2)).join('');
    if (OWNER_KEY.startsWith('__') || req.token !== token) throw Error('Access denied');
    return json_(backup_(req));
  } catch (err) { return json_({error:err.message}); }
}

function ownerBackup(action,rev,data) {
  if (Session.getActiveUser().getEmail().toLowerCase() !== OWNER) throw Error('Owner account required');
  return backup_({action,rev,data});
}

function backup_(req) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const p = PropertiesService.getScriptProperties();
    const rev = Number(p.getProperty('revision') || 0);
    if (req.action === 'info') return {rev};
    const slot = rev % 2;
    if (req.action === 'read') {
      const parts = Number(p.getProperty('count'+slot) || 0);
      let data = '';
      for (let i=0; i<parts; i++) data += p.getProperty(slot+'_'+i);
      return {rev, data};
    }
    if (req.action !== 'save' || req.rev !== rev) throw Error('Cloud copy changed. Reload before saving again.');
    if (typeof req.data !== 'string' || req.data.length > 210000 || !req.data.length) throw Error('Backup too large or empty');
    const chunks = req.data.match(/.{1,7000}/g);
    const next = 1-slot;
    const values = {};
    chunks.forEach((part,i) => values[next+'_'+i]=part);
    values['count'+next]=String(chunks.length);
    p.setProperties(values);
    p.setProperty('revision',String(rev+1));
    return {rev:rev+1};
  } finally { if (lock && lock.hasLock()) lock.releaseLock(); }
}
function json_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
