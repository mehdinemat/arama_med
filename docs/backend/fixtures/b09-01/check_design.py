"""Offline design checks, not application code, clinical validation or authorization tests.
Usage: python3 docs/backend/fixtures/b09-01/check_design.py /path/to/arama_game
Requires Python jsonschema and Node.js. No installs/network performed.
"""
import copy
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import unittest

from jsonschema import Draft202012Validator

ROOT=Path(__file__).resolve().parent
GAME=Path(sys.argv.pop(1)).resolve() if len(sys.argv)>1 else ROOT.parents[3].parent/'repo-arama-game'
def read(filename): return json.loads((ROOT/filename).read_text())
CAT=read('catalog.design.json')
CS=Draft202012Validator(read('legacy-launch-config.schema.json'))
BS=Draft202012Validator(read('child-to-host-envelope.schema.json'))
RS=Draft202012Validator(read('normalized-report.schema.json'))
HS=Draft202012Validator(read('host-to-child-envelope.schema.json'))
INIT=read('host-to-child-envelope.example.json')
CONFIG=read('legacy-launch-config.example.json')
REPORT=read('normalized-report.example.json')
READY=read('child-to-host-envelope.example.json')
BY_ID={x['gameId']:x for x in CAT['entries']}

# Isolate only the upstream pure validation and summary functions. No UI/bridge/game execution.
NODE=r'''
const fs=require('node:fs'),vm=require('node:vm'),p=require('node:path')
const root=process.argv[1], input=JSON.parse(fs.readFileSync(0,'utf8'))
const configs=fs.readdirSync(p.join(root,'config')).filter(x=>x.endsWith('.json')).map(x=>JSON.parse(fs.readFileSync(p.join(root,'config',x),'utf8')))
const a=fs.readFileSync(p.join(root,'src/app.js'),'utf8')
const s=fs.readFileSync(p.join(root,'src/sdk.js'),'utf8')
const v=a.slice(a.indexOf('const limits ='),a.indexOf('let assignments ='))
const m=s.slice(s.indexOf('const sum ='),s.indexOf('function snapshot()'))
const c=vm.createContext({defaults:configs,games:Object.fromEntries(configs.map(c=>[c.gameId,{}])), input})
const result=vm.runInContext(v+'\n'+m+'\n'+`
input.configs.map(c=>{try{validate(c);return true}catch{return false}}).concat(input.reports.map(r=>summary(r)))`,c,{timeout:1000})
console.log(JSON.stringify(result))
'''
def upstream(configs=(), reports=()):
    return json.loads(subprocess.check_output(['node','-e',NODE,str(GAME)],input=json.dumps({'configs':configs,'reports':reports}),text=True))

def design_invariants(report, grant):
    """Small test oracle for proposal, NOT a production validation/authorization implementation."""
    if not RS.is_valid(report): return False
    for k in ('sessionId','gameId','gameVersion','artifactSha256','assignmentRevision','effectiveSettingsSha256'):
        if report[k]!=grant[k]: return False
    if report['activeMs'] > grant['durationMs'] or len(report['trials'])>grant['attemptCap']:return False
    descriptor=BY_ID.get(report['gameId'])
    if not descriptor or descriptor['gameVersion']!=report['gameVersion']:return False
    last=0
    for i,t in enumerate(report['trials'],1):
        if t['index']!=i or not last<=t['startMs']<=t['endMs']<=report['activeMs']:return False
        if t['level'] not in grant['allowedLevels'] or t['configSha256']!=grant['effectiveSettingsSha256']:return False
        if t['rtMs'] is not None and t['rtMs']>t['endMs']-t['startMs']:return False
        if t['status']=='none' and i!=len(report['trials']):return False
        for key,value in t['metrics'].items():
            d=descriptor['metrics'].get(key) or CAT['commonMetricExtensions'].get(key)
            if not d or not Draft202012Validator(d['schema']).is_valid(value):return False
        last=t['endMs']
    return True

class Checks(unittest.TestCase):
    def test_schemas(self):
        for v in (CS,BS,RS,HS):Draft202012Validator.check_schema(v.schema)
        self.assertTrue(CS.is_valid(CONFIG));self.assertTrue(BS.is_valid(READY));self.assertTrue(RS.is_valid(REPORT));self.assertTrue(HS.is_valid(INIT))
    def test_pinned_source_and_demo_digests(self):
        commit=subprocess.check_output(['git','-C',str(GAME),'rev-parse','HEAD'],text=True).strip()
        self.assertEqual(commit,CAT['sourceCommit'])
        self.assertEqual(set(BY_ID),{'garden','trail','lights'})
        for k,e in BY_ID.items():
            self.assertEqual(e['status'],'candidate');self.assertIsNone(e['childArtifact'])
            self.assertIn('version: "'+e['gameVersion']+'"',(GAME/'src'/f'{k}.js').read_text())
            self.assertEqual(hashlib.sha256((GAME/'dist'/f'{k}.html').read_bytes()).hexdigest(),e['upstreamDemoArtifactSha256'])
    def test_generic_config_and_actual_upstream_validate(self):
        configs=[]
        for k in BY_ID:
            x=copy.deepcopy(CONFIG);x['gameId']=k;configs.append(x)
            self.assertTrue(CS.is_valid(x))
            self.assertEqual(set(x['difficultyConfig']),set(CAT['commonSettings']))
            for field,d in CAT['commonSettings'].items():
                self.assertTrue(Draft202012Validator(d['schema']).is_valid(x['difficultyConfig'][field]))
                self.assertTrue(Draft202012Validator(d['schema']).is_valid(d['default']))
        self.assertEqual(upstream(configs),[True]*3)
    def test_reject_config_shape_and_bounds(self):
        cases=[]
        for mutate in (lambda c:c.update(token='synthetic'),lambda c:c['difficultyConfig'].update(level=4),lambda c:c.update(sessionDuration=901),lambda c:c.update(maxAttempts=0),lambda c:c['difficultyConfig'].update(extra=True)):
            a=copy.deepcopy(CONFIG);mutate(a);cases.append(a)
            self.assertFalse(CS.is_valid(a))
        self.assertEqual(upstream(cases),[False]*len(cases))
        x=copy.deepcopy(CONFIG);x['allowedLevels']=[2,1]
        self.assertEqual(upstream([x]),[False]) # ordering is cross-field, not JSON Schema
        x=copy.deepcopy(CONFIG);x['sessionId']=None
        self.assertFalse(CS.is_valid(x));self.assertEqual(upstream([x]),[True]) # deliberate stricter host contract
    def test_historical_samples_not_current_version(self):
        rs=[]
        for k,e in BY_ID.items():
            r=json.loads((GAME/'samples'/f'{k}.json').read_text());rs.append(r)
            self.assertEqual(r['schemaVersion'],'1.0')
            self.assertEqual(r['gameVersion'],e['historicalSampleVersion'])
            self.assertNotEqual(r['gameVersion'],e['gameVersion'])
            self.assertTrue(all(set(t['metrics'])<=set(e['metrics']) for t in r['trials']))
            self.assertFalse(RS.is_valid(r)) # not current normalized contract
        for calc,r in zip(upstream(reports=rs),rs):self.assertEqual(calc,r['summary'])
    def test_bridge_unknown_kind_version_and_payload(self):
        for mutate in (lambda e:e.update(kind='fetch'),lambda e:e.update(bridgeVersion='2.0'),lambda e:e.update(nonce=''),lambda e:e['payload'].update(url='https://example.invalid'),lambda e:e.update(sequence=0),lambda e:e.update(extra=True)):
            x=copy.deepcopy(READY);mutate(x);self.assertFalse(BS.is_valid(x))
        x=copy.deepcopy(READY)
        x.update(kind='deliver',payload={'reportSha256':'2'*64,'report':REPORT})
        self.assertTrue(BS.is_valid(x))
        x['payload']['report']=dict(REPORT,patientId='other-fixture')
        self.assertFalse(BS.is_valid(x))
    def test_host_to_child_minimal_messages_and_ack_shape(self):
        self.assertTrue(HS.is_valid(INIT))
        for mutate in (
            lambda e:e['payload'].update(token='synthetic'),
            lambda e:e['payload'].pop('assignmentRevision'),
            lambda e:e['payload'].update(assignmentRevision=0),
            lambda e:e['payload']['config'].update(patientName='synthetic'),
            lambda e:e['payload']['runnerRules']['appearance'].update(music=True),
            lambda e:e['payload']['runnerRules']['appearance'].update(voice=True),
            lambda e:e['payload']['runnerRules'].update(down=101),
            lambda e:e['payload']['runnerRules'].update(overrides={'1':{'level':2}}),
        ):
            x=copy.deepcopy(INIT);mutate(x);self.assertFalse(HS.is_valid(x))
        x=copy.deepcopy(INIT)
        x.update(kind='deliveryResult',payload={'replyTo':'deliver-fixture','result':'pending','ack':None})
        self.assertTrue(HS.is_valid(x))
        x['payload']['ack']='session-fixture'
        self.assertFalse(HS.is_valid(x))
        x['payload']['result']='accepted'
        self.assertTrue(HS.is_valid(x))
        x['payload']['ack']=None
        self.assertFalse(HS.is_valid(x))
        x.update(kind='command',payload={'name':'eval'})
        self.assertFalse(HS.is_valid(x))
    def test_report_invariants_fixture(self):
        g={k:REPORT[k] for k in ('sessionId','gameId','gameVersion','artifactSha256','assignmentRevision','effectiveSettingsSha256')}
        g.update(durationMs=120000,attemptCap=3,allowedLevels=[1])
        self.assertTrue(design_invariants(REPORT,g))
        for mutate in (
            lambda r:r.update(sessionId='different-fixture'),lambda r:r.update(gameVersion='1.0.0'),
            lambda r:r.update(assignmentRevision=2),lambda r:r.update(activeMs=120001),
            lambda r:r['trials'][1].update(index=1),lambda r:r['trials'][1].update(startMs=999),
            lambda r:r['trials'][1].update(level=2),lambda r:r['trials'][0].update(rtMs=1001),
            lambda r:r['trials'][0]['metrics'].update(placementPct=101),
            lambda r:r['trials'][0]['metrics'].update(unknown=1),lambda r:r['trials'][0].update(status='none'),
            lambda r:r['trials'].append(copy.deepcopy(r['trials'][-1])),lambda r:r.update(patientId='other-fixture'),
        ):
            x=copy.deepcopy(REPORT);mutate(x);self.assertFalse(design_invariants(x,g))
    def test_partial_summary_preserves_null_semantics(self):
        r={'trials':[{'level':t['level'],'status':t['status'],'rt':t['rtMs'],'hints':t['hints'],'retry':t['retry']} for t in REPORT['trials']],'completedLevels':[]}
        result=upstream(reports=[r,{'trials':[],'completedLevels':[]}])
        self.assertEqual((result[0]['ok'],result[0]['errors'],result[0]['none'],result[0]['successPct'],result[0]['meanMs']),(1,1,1,50,200))
        self.assertIsNone(result[1]['successPct']);self.assertIsNone(result[1]['meanMs'])

if __name__=='__main__':unittest.main(verbosity=2)
