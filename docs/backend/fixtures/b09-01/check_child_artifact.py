"""Cross-repo B09-01B fixture check. No real API or production authorization.
Usage: python check_child_artifact.py /path/to/arama_game [--evidence browser.json]
"""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import subprocess
import tempfile
from jsonschema import Draft202012Validator

HERE=Path(__file__).resolve().parent
def sha(data): return hashlib.sha256(data).hexdigest()
def load(path): return json.loads(path.read_text())
def main():
    p=argparse.ArgumentParser();p.add_argument('game',type=Path);p.add_argument('--evidence',type=Path);args=p.parse_args()
    root=args.game.resolve();dist=root/'dist';manifest=load(dist/'child-fixture-manifest.json')
    assert manifest['status']=='synthetic-only-unreviewed'
    assert manifest['parentOrigin']=='http://127.0.0.1:39101'
    assert {e['gameId'] for e in manifest['entries']}=={'garden','trail','lights'}
    by_id={e['gameId']:e for e in manifest['entries']}
    with tempfile.TemporaryDirectory() as work:
        work=Path(work)
        subprocess.run(['python',str(root/'build_child.py'),'--out',str(work)],check=True)
        for e in manifest['entries']:
            f=dist/e['artifact'];data=f.read_bytes();assert data==(work/f.name).read_bytes()
            assert len(data)==e['bytes'] and sha(data)==e['artifactSha256']
            html=data.decode();scripts=re.findall(r'<script>(.*?)</script>',html,re.S);assert len(scripts)==1
            script=scripts[0];assert base64.b64encode(hashlib.sha256(script.encode()).digest()).decode() in html
            assert "connect-src 'none'" in html and "default-src 'none'" in html
            assert not any(x in script for x in ('localStorage','indexedDB','window.AramaHost','const mock','report(a) {','function settings(','function historyPanel('))
            js=work/'syntax.js';js.write_text(script);subprocess.run(['node','--check',str(js)],check=True)
            print(e['gameId'], 'rebuild, byte hash, CSP and exclusions PASS')
        assert (work/'child-fixture-manifest.json').read_bytes()==(dist/'child-fixture-manifest.json').read_bytes()
    if args.evidence:
        envelopes=load(args.evidence)
        validator=Draft202012Validator(load(HERE/'child-to-host-envelope.schema.json'))
        groups={}
        for m in envelopes:
            validator.validate(m);groups.setdefault(m['sessionId'],[]).append(m)
        assert len(groups)==3
        seen=set()
        for session,ms in groups.items():
            assert [m['sequence'] for m in ms]==list(range(1,len(ms)+1))
            assert len({m['nonce'] for m in ms})==1
            ready=ms[0]['payload'];game=ready['gameId'];seen.add(game);e=by_id[game]
            assert ready=={'gameId':game,'gameVersion':e['gameVersion'],'artifactSha256':e['artifactSha256']}
            accepted=[m['payload']['configSha256'] for m in ms if m['kind']=='initAccepted'];assert len(accepted)==1
            reports=[m['payload'] for m in ms if m['kind']=='deliver']
            assert len(reports)==2 and reports[0]==reports[1]
            checkpoints=[m['payload'] for m in ms if m['kind']=='checkpoint'];assert checkpoints
            for payload in reports+checkpoints:
                r=payload.get('report',payload.get('checkpoint'));key='reportSha256' if 'report' in payload else 'checkpointSha256'
                # Hash with the exact JS canonicalization (including floating-point representation).
                canonical="const c=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(c).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+c(v[k])).join(',')+'}';const r=JSON.parse(require('fs').readFileSync(0,'utf8'));process.stdout.write(require('crypto').createHash('sha256').update(c(r)).digest('hex'));"
                digest=subprocess.check_output(['node','-e',canonical],input=json.dumps(r).encode()).decode()
                assert digest==payload[key]
                assert r['sessionId']==session and r['gameId']==game and r['gameVersion']==e['gameVersion'] and r['artifactSha256']==e['artifactSha256']
                assert r['effectiveSettingsSha256']==accepted[0] and r['assignmentRevision']==1 and r['activeMs']<=30000
                assert len(r['trials'])<=2
                end=0
                for index,t in enumerate(r['trials'],1):
                    assert t['index']==index and end<=t['startMs']<=t['endMs']<=r['activeMs'] and t['level']==1 and t['configSha256']==accepted[0]
                    if t['rtMs'] is not None:assert t['rtMs']<=t['endMs']-t['startMs']
                    end=t['endMs']
            print(game,'all emitted envelopes, integrity, binding, timing and exact-retry PASS')
        assert seen==set(by_id)
    else:
        print('Browser evidence not supplied: runtime checks remain unverified.')
if __name__=='__main__':main()
