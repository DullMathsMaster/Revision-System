"""Run from the repository root with Python Playwright and Chrome installed.
The server, access key, cloud and both browser profiles are disposable.
"""
import functools
import hashlib
import http.server
import json
import pathlib
import sys
import shutil
import subprocess
import tempfile
import threading
from playwright.sync_api import sync_playwright

state = dict(rev=0, googleRevision=0, googleEnabled=True)
calls = []

class Server(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        assert self.path == '/fake'
        req = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        action = req['action']
        calls.append(action)
        response = state
        if action == 'save':
            if req['rev'] != state['rev']:
                response = {'error': 'Cloud copy changed'}
            else:
                state.update(data=req['data'], rev=state['rev'] + 1)
        elif action == 'project':
            state['googleRevision'] = req['rev']
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(json.dumps(response).encode())

def unlock(page):
    page.locator('#key').fill('example')
    page.locator('#unlock button').click()
    page.wait_for_selector('#workspace', state='visible')

def synced(page):
    page.wait_for_function("syncMessage==='Synced' && !inFlight && !readingSync")

def mark(page, label):
    page.evaluate("label=>change(d=>{(d.readBlocks??={})[label]=true},{reading:true})", label)

with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
    root = pathlib.Path(temp) / 'Revision-System'
    root.mkdir()
    for pattern in ['*.js','*.png','index.html','style.css','manifest.webmanifest','scripts/build-offline.mjs','scripts/worker.template.js']:
        for src in pathlib.Path('.').glob(pattern):
            (root/src).parent.mkdir(exist_ok=True)
            shutil.copy(src, root/src)
    key = hashlib.sha256(b'verify:example').hexdigest()
    (root/'config.js').write_text(f"const KEY_CHECK='{key}', CLOUD_URL='/fake', ADMIN_URL='', ADMIN_CHECK='';")
    subprocess.run(['node','scripts/build-offline.mjs'],cwd=root,check=True)
    handler = functools.partial(Server, directory=temp)
    server = http.server.ThreadingHTTPServer(('127.0.0.1',0),handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{server.server_port}/Revision-System/'
    browser = pw.webkit.launch() if '--webkit' in sys.argv else pw.chromium.launch(channel='chrome')
    phone = browser.new_context(viewport={'width':440,'height':956},is_mobile=True,has_touch=True)
    laptop = browser.new_context()
    def visit(context):
        page = context.new_page()
        page.set_default_timeout(12000)
        page.on('pageerror',lambda e: print('Page error',e))
        page.goto(url)
        return page
    p = visit(phone)
    unlock(p)
    synced(p)
    p.evaluate(r"""()=>change(d=>{
      d.activities[0].guides=[{id:'quiz',title:'Quiz',sections:[]}];
      d.cards.push({id:'example',module:'study',pack:'quiz',topic:'Topic',kind:'MCQ',
        q:'Question?\nA  One\nB  Two\nC  Three\nD  Four',a:'C. Three is correct.',due:0});
    })""")
    mark(p,'existing')
    p.evaluate('synchronize()')
    synced(p)
    p.click('#displaySettings summary')
    p.click('#downloadOffline')
    p.wait_for_function("document.querySelector('#offlineResult').textContent.includes('Verified')")
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    assert p.evaluate("""async()=> (await (await caches.open((await caches.keys())[0])).keys()).every(r=>!r.url.includes('fake') && !r.url.includes('#'))""")
    q = visit(laptop)
    unlock(q)
    synced(q)
    phone.set_offline(True)
    p.wait_for_function('!navigator.onLine')
    count = len(calls)
    p.evaluate("""async()=>{
      await beginStudy('study');
      await action('got','example');
      study.page='Test';
      await testAction('testStart');
      await testAction('testPick','C');
      await change(d=>endCardTimer(d,d.timer.id,Date.now()+1000));
    }""")
    mark(p,'phone')
    p.close()
    p = visit(phone)
    unlock(p)
    p.wait_for_function("offlineReady && data.readBlocks.phone && data.readBlocks.existing")
    assert p.is_visible('#offlineBadge')
    assert len(calls)==count
    mark(q,'laptop')
    q.evaluate('synchronize()')
    synced(q)
    phone.set_offline(False)
    p.wait_for_function("data.readBlocks.laptop && syncMessage==='Synced'")
    q.evaluate('synchronize()')
    synced(q)
    for page in [p,q]:
        assert page.evaluate("data.cards.find(c=>c.id==='example').reviews===1 && Object.keys(data.testAttempts).length===1 && !data.timer && data.entries.length>0")
        assert page.evaluate('data.readBlocks')==dict(existing=True,phone=True,laptop=True)
    assert state['googleRevision']==state['rev']
    print('Offline cold start, encrypted edits, automatic reconnect and two-device merge passed.')
    browser.close()
    server.shutdown()
