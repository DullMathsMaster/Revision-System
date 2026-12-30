// The service worker owns public assets only. The diary stays in the encrypted
// vault, and only an unlocked page can run the normal three-way sync.
let offlineReady=false, checkingFiles=true, registration, lastUpdateCheck=0;
const service=navigator.serviceWorker;
const offlineButton=$('#downloadOffline');
function savedDiary(){
  return Boolean(localStorage.getItem(storage)&&localStorage.getItem(storage+'.base')&&localStorage.getItem(storage+'.lastSync'));
}
function showOfflineState(){
  const offline=navigator.onLine===false, saved=savedDiary();
  const gate=$('#offlineGate'),badge=$('#offlineBadge');
  gate.hidden=!offline;
  gate.textContent=saved?'Offline · Enter your key to open the saved diary.':'Connect to download your diary before studying offline.';
  badge.hidden=!offline;
  badge.textContent=saved?'Offline · sync resumes on reconnect':'Offline · first sync needed';
  $('#offlineState').textContent=checkingFiles?'Checking app files…':
    !service?'Offline storage unavailable in this browser.':
    !offlineReady?'App files incomplete. Download again while online.':
    !saved?'App downloaded. Complete your first sync to save the diary.':
    'Ready offline · App and diary saved on this device.';
  offlineButton.disabled=checkingFiles||!service;
  offlineButton.textContent=offline&&offlineReady?'Check offline access':'Download for offline use';
}
function checkFiles(worker,repair){
  return new Promise((resolve,reject)=>{
    const channel=new MessageChannel();
    const timer=setTimeout(()=>{channel.port1.close();reject(Error('Timeout'))},30000);
    channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();resolve(e.data===true)};
    worker.postMessage({action:'check',repair},[channel.port2]);
  });
}
async function checkRelease(force=false){
  if(!registration||navigator.onLine===false)return;
  if(!force&&Date.now()-lastUpdateCheck<3600000)return;
  lastUpdateCheck=Date.now();
  await registration.update();
}
let verification=0;
async function verifyOffline(repair=false){
  const current=++verification;
  checkingFiles=true;showOfflineState();
  try{
    if(!service)return;
    registration=await service.getRegistration('./');
    if(registration?.scope!==new URL('./',location.href).href){
      registration=await service.register('./sw.js',{scope:'./',updateViaCache:'none'});
      lastUpdateCheck=Date.now();
    }
    if(!registration.active){
      await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('Install timeout')),30000);
        service.ready.then(()=>{clearTimeout(timer);resolve()});
      });
    }
    const ok=await checkFiles(registration.active,repair&&navigator.onLine!==false);
    if(current===verification)offlineReady=ok;
  }catch{
    if(current===verification)offlineReady=false;
  }finally{
    if(current===verification){checkingFiles=false;showOfflineState()}
  }
}
offlineButton.addEventListener('click',async()=>{
  const result=$('#offlineResult');
  result.textContent='Checking the download…';
  offlineButton.disabled=true;
  if(navigator.storage?.persist)navigator.storage.persist().catch(()=>{});
  await verifyOffline(true);
  if(navigator.onLine!==false){
    void checkRelease(true).catch(()=>{});
    result.textContent='Checking diary sync…';
    await synchronize();
  }
  showOfflineState();
  result.textContent=!offlineReady?'Connect and retry the download.':
    !savedDiary()?'Wait for a successful sync and try again.':
    pendingConflicts.length?'Saved here. Review sync conflicts before switching devices.':
    navigator.onLine===false||syncMessage!=='Synced'?'Saved here. Keep this copy until sync completes.':
    'Verified on this device. You can now close and reopen the app offline.';
});
service?.addEventListener('controllerchange',()=>{void verifyOffline()});
function refreshOffline(){
  if(!offlineReady)void verifyOffline(true);
  else void checkRelease().catch(()=>{});
  showOfflineState();
}
window.addEventListener('online',refreshOffline);
window.addEventListener('offline',showOfflineState);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshOffline()});
$('#displaySettings').addEventListener('toggle',event=>{
  if(event.target.open&&!checkingFiles)void verifyOffline();
});
void verifyOffline(true).then(()=>checkRelease()).catch(()=>{});
