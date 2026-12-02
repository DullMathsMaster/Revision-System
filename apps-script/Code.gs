const OWNER = 'w86320714@gmail.com';
const SITE = 'https://dullmathsmaster.github.io/Revision-System/';
const OWNER_KEY = '__PRIVATE_DEPLOYMENT_KEY__';

function doGet() {
  if (Session.getActiveUser().getEmail().toLowerCase() !== OWNER || OWNER_KEY.startsWith('__')) {
    return HtmlService.createHtmlOutput('Please sign in with the diary owner account.');
  }
  return HtmlService.createHtmlOutput('<meta name="viewport" content="width=device-width"><main style="max-width:32rem;margin:12vh auto;font:18px system-ui;color:#203b34"><h1>Daybook admin</h1><p>You are signed in as the diary owner. Open your diary to manage modules, revision cards and backups.</p><p><a target="_blank" rel="noreferrer" href="'+SITE+'#unlock='+encodeURIComponent(OWNER_KEY)+'">Open my diary</a></p><details><summary>Show personal access key</summary><code>'+OWNER_KEY+'</code></details></main>');
}

function doPost(e) {
  let lock;
  try {
    const req = JSON.parse(e.postData.contents);
    const token = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'sync:'+OWNER_KEY).map(b => ('0'+((b+256)%256).toString(16)).slice(-2)).join('');
    if (OWNER_KEY.startsWith('__') || req.token !== token) throw Error('Access denied');
    lock = LockService.getScriptLock();
    lock.waitLock(10000);
    const p = PropertiesService.getScriptProperties();
    const rev = Number(p.getProperty('revision') || 0);
    const slot = rev % 2;
    if (req.action === 'read') {
      const parts = Number(p.getProperty('count'+slot) || 0);
      let data = '';
      for (let i=0; i<parts; i++) data += p.getProperty(slot+'_'+i);
      return json_({rev, data});
    }
    if (req.action !== 'save' || req.rev !== rev) return json_({error:'Cloud copy changed. Load it before saving again.'});
    if (typeof req.data !== 'string' || req.data.length > 210000 || !req.data.length) throw Error('Backup too large or empty');
    const chunks = req.data.match(/.{1,7000}/g);
    const next = 1-slot;
    const values = {};
    chunks.forEach((part,i) => values[next+'_'+i]=part);
    values['count'+next]=String(chunks.length);
    p.setProperties(values);
    p.setProperty('revision',String(rev+1));
    return json_({rev:rev+1});
  } catch (err) { return json_({error:err.message}); }
  finally { if (lock && lock.hasLock()) lock.releaseLock(); }
}
function json_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
