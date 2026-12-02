const OWNER = 'w86320714@gmail.com';
const ADMIN_PROOF = '__PRIVATE_ADMIN_PROOF__';
const SITE = 'https://dullmathsmaster.github.io/Revision-System/';
const OWNER_KEY = '__PRIVATE_DEPLOYMENT_KEY__';

function doGet(e) {
  if (Session.getActiveUser().getEmail().toLowerCase() !== OWNER || OWNER_KEY.startsWith('__')) {
    return HtmlService.createHtmlOutput('Please sign in with the diary owner account.');
  }
  if(e && e.parameter.bridge){
    const origin=JSON.stringify(SITE.split('/').slice(0,3).join('/'));
    const nonce=JSON.stringify(String(e.parameter.bridge).replace(/[^a-zA-Z0-9-]/g,''));
    return HtmlService.createHtmlOutput(`<script>
      const origin=${origin},nonce=${nonce};
      window.addEventListener('message',e=>{
        if(e.origin!==origin||e.source!==window.top||e.data?.nonce!==nonce)return;
        const {id,action,rev,data}=e.data;
        google.script.run.withSuccessHandler(result=>e.source.postMessage({nonce,id,result},origin))
          .withFailureHandler(err=>e.source.postMessage({nonce,id,result:{error:err.message}},origin)).ownerBackup(action,rev,data);
      });
      window.top.postMessage({ready:true,nonce},origin);
    </script>`).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }
  const href=SITE+'#unlock='+encodeURIComponent(OWNER_KEY)+'&admin='+encodeURIComponent(ADMIN_PROOF);
  return HtmlService.createHtmlOutput(`<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:16px system-ui;color:#203329;background:#f4f7f3}main{max-width:28rem;margin:12vh auto;padding:2rem;border:1px solid #dce5dd;border-radius:8px;background:white}a{display:inline-block;background:#24583e;color:white;padding:.7rem 1rem;border-radius:6px;text-decoration:none}details{margin-top:1.5rem}code{overflow-wrap:anywhere}</style><main><h1>Administrator sign-in</h1><a target="_top" rel="noreferrer" href="${href}">Open dashboard</a><details><summary>Personal access key</summary><code>${OWNER_KEY}</code></details></main>`).setTitle('Administrator sign-in');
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
