"""Actual pinned three-engine integration against Arama's synthetic web host.
Never exposes a patient/app/backend route. Fixed loopback ports; no credentials.
"""
import argparse
from copy import deepcopy
from hashlib import sha256
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import shutil
import subprocess
import threading
from urllib.parse import urlparse
from jsonschema import Draft202012Validator
from playwright.sync_api import sync_playwright, expect

HERE=Path(__file__).resolve().parent
PARENT="http://127.0.0.1:39101"
CHILD="http://127.0.0.1:39102"
PIN=json.loads((HERE/'pin.json').read_text())
CATALOG=json.loads((HERE.parent/'catalog.design.json').read_text())
EXAMPLE=json.loads((HERE.parent/'host-to-child-envelope.example.json').read_text())
HS=Draft202012Validator(json.loads((HERE.parent/'host-to-child-envelope.schema.json').read_text()))
CS=Draft202012Validator(json.loads((HERE.parent/'legacy-launch-config.schema.json').read_text()))
ARTIFACTS={}
GRANTS={}

def prepare(root):
    assert subprocess.check_output(['git','-C',str(root),'rev-parse','HEAD'],text=True).strip()==PIN['sourceCommit'], 'game source commit differs from pin'
    manifest=json.loads((root/'dist/child-fixture-manifest.json').read_text())
    assert manifest=={k:v for k,v in PIN.items() if k!='sourceCommit'}
    for e in PIN['entries']:
        data=(root/'dist'/e['artifact']).read_bytes()
        assert len(data)==e['bytes'] and sha256(data).hexdigest()==e['artifactSha256']
        ARTIFACTS['/'+e['artifact']]=data
        game=e['gameId']
        for mode in ('exit','timeout','revoke','reload','limit'):
            config=json.loads((root/'config'/(game+'.json')).read_text())
            config.update(patientId='fixture-p',therapistId='fixture-t',assignmentId='fixture-a',sessionId='fixture-'+game+'-'+mode,allowedLevels=[1],maxAttempts=1 if mode=='limit' else 2,sessionDuration=10 if mode=='timeout' else 30,language='en')
            config['difficultyConfig'].update(level=1,adaptive=False,autoAdvance=False,sound=False)
            rules=deepcopy(EXAMPLE['payload']['runnerRules']);rules['appearance']['canPause']=game!='lights'
            grant=dict(config=config,runnerRules=rules,assignmentRevision=1,entry=e,metrics=next(d['metrics'] for d in CATALOG['entries'] if d['gameId']==game))
            CS.validate(config)
            probe=deepcopy(EXAMPLE);probe['sessionId']=config['sessionId'];probe['payload']={k:grant[k] for k in ('config','runnerRules','assignmentRevision')};probe['payload']['configSha256']='0'*64
            HS.validate(probe)
            GRANTS[game+'-'+mode]=grant
    print('Pinned independent game commit, artifact bytes, and fixture launch schemas verified.',flush=True)

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*_):pass
    def do_GET(self):
        path=urlparse(self.path).path
        csp="default-src 'none'; script-src 'self'; connect-src 'self'; frame-src "+CHILD+"; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
        ct='text/html; charset=utf-8'
        if self.server.server_port==39101:
            if path.startswith('/host/') and path.split('/')[-1] in GRANTS:
                data=b'<!doctype html><meta charset="utf-8"><title>Synthetic host</title><script type="module" src="/browser.mjs"></script><body></body>'
            elif path.startswith('/launch/') and path.split('/')[-1] in GRANTS:
                data=json.dumps(GRANTS[path.split('/')[-1]]).encode();ct='application/json'
            elif path in ('/browser.mjs','/session.mjs'):
                data=(HERE/path[1:]).read_bytes();ct='text/javascript; charset=utf-8'
            else:self.send_error(404);return
        elif self.server.server_port==39102:
            csp=f'frame-ancestors {PARENT}; base-uri \'none\''
            if path in ARTIFACTS:data=ARTIFACTS[path]
            elif path=='/replacement':data=b'<!doctype html><p>Closed fixture</p>'
            else:self.send_error(404);return
        else:self.send_error(404);return
        self.send_response(200);self.send_header('Content-Type',ct)
        self.send_header('Cache-Control','no-store');self.send_header('Referrer-Policy','no-referrer')
        self.send_header('X-Content-Type-Options','nosniff');self.send_header('Content-Security-Policy',csp)
        self.end_headers();self.wfile.write(data)

def run_case(browser, game, mode):
    context=browser.new_context(viewport={'width':430,'height':820},has_touch=True)
    context.route('**/*',lambda route:route.continue_() if route.request.url.startswith((PARENT+'/',CHILD+'/')) else route.abort())
    page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(PARENT+'/host/'+game+'-'+mode)
    def state():return page.evaluate('fixtureTest.state()')
    def phase(p,timeout=8000):
        try:page.wait_for_function('(p)=>window.fixtureTest?.state().phase===p',arg=p,timeout=timeout)
        except Exception as exc:raise AssertionError(f'{game}/{mode}: missing {p}; state={state() if page.evaluate("!!window.fixtureTest") else "missing"}; errors={errors}') from exc
    phase('initialized');f=page.frame_locator('#child');frame=page.frame(url=CHILD+'/child-fixture-'+game+'.html')
    expect(f.locator('#start')).to_be_visible()
    # Ambient parent message and invalid message FROM the actual child origin/source are rejected.
    page.evaluate("window.postMessage({kind:'ready'},location.origin)")
    page.wait_for_function("fixtureTest.state().transportRejected>=1")
    b=page.evaluate('fixtureTest.binding()')
    fake=dict(bridgeVersion='1.0-draft',kind='event',messageId='bad-fixture',sessionId=b['sessionId'],nonce='other',sequence=3,payload=dict(name='sessionStarted',activeMs=0))
    frame.evaluate("(m)=>parent.postMessage(m,'"+PARENT+"')",fake)
    page.wait_for_function('fixtureTest.state().rejected===1')
    assert state()['lastSeq']==2
    f.locator('#start').click();phase('running')
    page.wait_for_function('fixtureTest.state().checkpoint')
    if mode=='revoke':
        page.evaluate('fixtureTest.revoke()');phase('closed')
        expect(f.locator('#app [role=status]')).to_contain_text('Session closed')
        assert not state()['candidate'] and not state()['checkpoint']
    elif mode=='reload':
        page.evaluate("document.querySelector('#child').src='"+CHILD+"/replacement'")
        phase('closed');assert state()['loaded']==2 and not state()['checkpoint']
    else:
        if mode!='timeout':
            if game!='lights' and mode=='exit':
                f.locator('#pause').click();phase('paused')
                f.locator('#resume').click();phase('running')
            f.locator('#board').tap(position={'x':30,'y':40})
            if mode=='exit':f.locator('#end').click()
        phase('pending',15000 if mode in ('timeout','limit') else 8000)
        # Repeated report cannot be ACKed until explicitly simulated fixture commit.
        assert not state()['stored'] and state()['candidate']
        expect(f.locator('#retry')).to_be_visible()
        page.evaluate('fixtureTest.commit()')
        assert state()['stored'] and state()['phase']=='pending'
        # Retry click can occur after pending response has been processed; poll UI rather than time.
        for _ in range(5):
            f.locator('#retry').click()
            page.wait_for_timeout(120)
            if state()['phase']=='finished':break
        phase('finished')
        expect(f.locator('#deliveryStatus')).to_have_text('Fixture host accepted the report.')
        assert state()['reportSha256'] and not f.locator('#retry').is_visible()
        assert frame.evaluate("localStorage.length===0 && sessionStorage.length===0")
    assert not errors,errors
    result=dict(game=game,mode=mode,phase=state()['phase'],accepted=state()['accepted'],rejected=state()['rejected'],transportRejected=state()['transportRejected'],stored=state()['stored'])
    context.close();print(f'{game}/{mode}: PASS {result}',flush=True);return result

def main():
    parser=argparse.ArgumentParser();parser.add_argument('game_root',type=Path);parser.add_argument('--evidence',type=Path);args=parser.parse_args()
    prepare(args.game_root.resolve())
    servers=[ThreadingHTTPServer(('127.0.0.1',p),Handler) for p in (39101,39102)]
    for s in servers:threading.Thread(target=s.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as p:
            executable=os.environ.get('ARAMA_BROWSER_BINARY') or shutil.which('google-chrome')
            if not executable and Path('/usr/lib/chromium/chromium').is_file():executable=shutil.which('chromium')
            b=p.chromium.launch(executable_path=executable,args=['--no-sandbox'])
            results=[run_case(b,g,'exit') for g in ('garden','trail','lights')]
            results += [run_case(b,'lights','timeout'),run_case(b,'trail','revoke'),run_case(b,'garden','reload')]
            b.close()
        if args.evidence:args.evidence.write_text(json.dumps({'sourceCommit':PIN['sourceCommit'],'status':'synthetic-only','cases':results},indent=2)+'\n')
        print(f'{len(results)} actual pinned browser integrations PASS (no native device or server commit).')
    finally:
        for s in servers:s.shutdown();s.server_close()
if __name__=='__main__':main()
