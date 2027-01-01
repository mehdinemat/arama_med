"""Loopback-only browser design fixture: no application/game/backend code or patient data.
Run: ARAMA_TEST_BROWSER_BINARY=/path/to/chromium python3 docs/backend/fixtures/b09-01/check_browser_isolation.py
Requires preinstalled Playwright. Browser downloads are never attempted.
"""
import html
import os
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from contextlib import ExitStack
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parent/'browser'
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        h=self.server
        if self.path=='/probe':
            h.probes+=1
            return self.respond(200,b'fixture probe','text/plain',"default-src 'none'")
        if self.path=='/host.js' and h.kind=='host':
            return self.respond(200,(ROOT/'host.js').read_bytes(),'text/javascript',"default-src 'none'")
        if self.path=='/child.js' and h.kind=='child':
            return self.respond(200,(ROOT/'child.js').read_bytes(),'text/javascript',"default-src 'none'")
        if self.path=='/host' and h.kind=='host':
            content=f'<body data-child-origin="{html.escape(h.peer)}"><iframe id="child" sandbox="allow-scripts allow-same-origin"></iframe><iframe id="sibling" src="{html.escape(h.peer)}/child" sandbox="allow-scripts allow-same-origin"></iframe><script src="/host.js" defer></script></body>'
            csp=f"default-src 'none'; script-src 'self'; frame-src {h.peer}; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
        elif self.path=='/child' and h.kind=='child':
            content=f'<body data-parent-origin="{html.escape(h.peer)}"><script src="/child.js" defer></script></body>'
            csp=f"default-src 'none'; script-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors {h.peer}"
        elif self.path=='/replacement' and h.kind=='child':
            content='<body>synthetic replacement</body>'
            csp=f"default-src 'none'; frame-ancestors {h.peer}"
        else:
            return self.respond(404,b'not found','text/plain',"default-src 'none'")
        self.respond(200,('<!doctype html><meta charset=utf-8>'+content).encode(),'text/html; charset=utf-8',csp)
    def respond(self,code,body,ctype,csp):
        self.send_response(code);self.send_header('Content-Type',ctype);self.send_header('Content-Security-Policy',csp)
        self.send_header('X-Content-Type-Options','nosniff');self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)

def main():
    binary=os.environ.get('ARAMA_TEST_BROWSER_BINARY')
    if not binary or not Path(binary).is_file():raise SystemExit('Set ARAMA_TEST_BROWSER_BINARY to installed Chromium executable')
    results=[]
    def check(name,condition):
        assert condition,name
        results.append(name);print('PASS:',name,flush=True)
    with ExitStack() as stack:
        host=ThreadingHTTPServer(('127.0.0.1',0),Handler);child=ThreadingHTTPServer(('127.0.0.1',0),Handler)
        ho=f'http://127.0.0.1:{host.server_port}';co=f'http://localhost:{child.server_port}'
        for srv,kind,peer in [(host,'host',co),(child,'child',ho)]:
            srv.kind=kind;srv.peer=peer;srv.probes=0
            worker=Thread(target=srv.serve_forever,daemon=True);worker.start()
            stack.callback(srv.server_close);stack.callback(srv.shutdown)
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=binary,headless=True)
            context=browser.new_context()
            # Test safety: no navigation/fetch to any external host even if a fixture were broken.
            permits={ho,co}
            context.route('**/*',lambda route:route.continue_() if any(route.request.url.startswith(x+'/') for x in permits) else route.abort())
            page=context.new_page();page.goto(ho+'/host')
            page.wait_for_function("fixtureHost.state().phase === 'bootstrapped'")
            child_frame=page.locator('#child').element_handle().content_frame()
            sibling=page.locator('#sibling').element_handle().content_frame()
            child_frame.wait_for_function("fixtureChild.ready()")
            sibling.wait_for_function("!!window.fixtureChild")
            def host_state():return page.evaluate('fixtureHost.state()')
            def wait_phase(phase):page.wait_for_function('(p)=>fixtureHost.state().phase===p',arg=phase)
            def await_reject(before):page.wait_for_function('(n)=>fixtureHost.state().rejected>n',arg=before)
            probe=child_frame.evaluate('fixtureChild.probeParent()')
            check('cross-origin child cannot read parent DOM, storage or host-only cookie',probe=={'dom':False,'storage':False,'cookie':False})
            check('CSP prevents child fetch (no HTTP hit)',child_frame.evaluate('fixtureChild.networkProbe()')=='blocked' and child.probes==0)
            check('sandbox blocks popup',child_frame.evaluate('fixtureChild.popup()') is False and len(context.pages)==1)
            fake={'bridgeVersion':'1.0-draft','kind':'ready','messageId':'sibling-fake','sessionId':'session-fixture','nonce':page.evaluate('fixtureHost.nonce'),'sequence':1,'payload':{'gameId':'garden','gameVersion':'1.1.0','artifactSha256':'0'*64}}
            sibling.evaluate('(m)=>fixtureChild.ambient(m)',fake)
            page.wait_for_function('fixtureHost.state().windowRejected===1')
            check('ambient sibling message ignored even with fixture nonce',host_state()['phase']=='bootstrapped' and host_state()['accepted']==0 and not sibling.evaluate('fixtureChild.ready()'))
            check('same-origin scripts are NOT an isolation boundary: sibling can reach child test object',sibling.evaluate("typeof parent.frames[0].fixtureChild === 'object'"))
            payload=fake['payload']
            for name,changes in [('wrong nonce',{'nonce':'wrong'}),('wrong session',{'sessionId':'other-fixture'}),('unknown version',{'bridgeVersion':'99'}),('unknown kind',{'kind':'fetch'}),('sequence gap',{'sequence':2}),('oversize message',{'payload':{'pad':'x'*270000}}),('extra field',{'unexpected':True}),('wrong artifact',{'payload':dict(payload,artifactSha256='f'*64)})]:
                before=host_state()['rejected']
                child_frame.evaluate('([p,c])=>fixtureChild.attempt("ready",p,c)',[payload,changes]);await_reject(before)
                check('reject '+name,host_state()['phase']=='bootstrapped' and host_state()['lastSeq']==0)
            child_frame.evaluate('(p)=>fixtureChild.send("ready",p)',payload);wait_phase('ready')
            check('valid ready travels on transferred MessageChannel',host_state()['accepted']==1)
            before=host_state()['rejected'];child_frame.evaluate('fixtureChild.attempt("event",{name:"trialCompleted",activeMs:1})');await_reject(before)
            check('reject event before initialization/start',host_state()['phase']=='ready')
            page.evaluate('fixtureHost.initialize()');child_frame.wait_for_function("fixtureChild.received().some(m=>m.kind==='init')")
            before=host_state()['rejected'];child_frame.evaluate('fixtureChild.attempt("initAccepted",{configSha256:"'+('f'*64)+'"})');await_reject(before)
            check('reject wrong init digest',host_state()['phase']=='initializing')
            child_frame.evaluate('fixtureChild.send("initAccepted",{configSha256:"'+('1'*64)+'"})');wait_phase('initialized')
            page.evaluate('fixtureHost.start()');child_frame.wait_for_function("fixtureChild.received().some(m=>m.kind==='command'&&m.payload.name==='start')")
            event=child_frame.evaluate('fixtureChild.send("event",{name:"trialCompleted",activeMs:100})')
            page.wait_for_function('fixtureHost.state().lastSeq===3')
            before=host_state()['rejected'];child_frame.evaluate('(m)=>fixtureChild.replay(m)',event);await_reject(before)
            check('replayed event rejected (no duplicate processing)',host_state()['lastSeq']==3 and host_state()['accepted']==3)
            report=child_frame.evaluate('fixtureChild.send("deliver",{reportSha256:"'+('2'*64)+'",report:{synthetic:true,sessionId:"session-fixture"}})')
            wait_phase('pending');child_frame.wait_for_function("fixtureChild.received().some(m=>m.kind==='deliveryResult')")
            pending=child_frame.evaluate("fixtureChild.received().find(m=>m.kind==='deliveryResult').payload")
            check('pending transport result has no ACK',pending=={'replyTo':report['messageId'],'result':'pending','ack':None})
            page.evaluate('fixtureHost.simulateAccepted()');wait_phase('finished')
            child_frame.wait_for_function("fixtureChild.received().some(m=>m.payload?.result==='accepted')")
            ack=child_frame.evaluate("fixtureChild.received().find(m=>m.payload?.result==='accepted').payload")
            check('simulated acceptance reply binds ACK and message ID (not real durable persistence)',ack=={'replyTo':report['messageId'],'result':'accepted','ack':'session-fixture'})
            page.evaluate("(url)=>document.querySelector('#child').src=url",co+'/replacement')
            wait_phase('closed')
            check('navigation invalidates channel; same-origin replacement does not auto-open a new one',host_state()['loads']==2 and host_state()['phase']=='closed')
            browser.close()
    print(f'{len(results)}/{len(results)} browser design checks PASS. No actual game, native device, authorization or persistence tested.')
if __name__=='__main__':main()
