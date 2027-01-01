#!/usr/bin/env python3
"""Bounded offline review of historical APK blobs. Never installs, executes or uploads APKs.
This does NOT clear the historical artifact guard or establish trusted signing provenance.
"""
import argparse, hashlib, io, json, os, re, stat, subprocess, tempfile, zipfile
from pathlib import Path, PurePosixPath

MAX_APK = 32 * 1024 * 1024
MAX_ENTRY = 64 * 1024 * 1024
MAX_EXPANDED = 256 * 1024 * 1024
MAX_ENTRIES = 5000
KEY_PATTERNS = {
    'private-key': rb'-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----',
    'github-token': rb'\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,})\b',
    'aws-access-key': rb'\b(?:AKIA|ASIA)[A-Z0-9]{16}\b',
    'slack-token': rb'\bxox[baprs]-[A-Za-z0-9-]{20,}\b',
}
PATH_PATTERN = re.compile(r'(?i)(?:^|/)\.env(?:\.|$)|\.(?:p12|pfx|jks|keystore|key|dump|backup|sqlite3?|db|apk|aab|ipa)$')
ABI = {'arm64-v8a','armeabi-v7a','x86','x86_64','riscv64'}

def inspect_zip(data):
    """In-memory inspection of bounded archive contents (including ASCII in binaries)."""
    if len(data) > MAX_APK: raise ValueError('APK exceeds review limit')
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        entries=archive.infolist()
        if len(entries)>MAX_ENTRIES or sum(e.file_size for e in entries)>MAX_EXPANDED:
            raise ValueError('Archive exceeds expansion or entry limit')
        seen=set(); findings={k:0 for k in KEY_PATTERNS}; path_findings=0
        native=set(); text_entries=binary_entries=0
        for e in entries:
            n=e.filename
            parts=PurePosixPath(n).parts
            if (not n or n in seen or n.startswith(('/', '\\')) or '\\' in n or '..' in parts or
                e.flag_bits&1 or e.file_size>MAX_ENTRY or stat.S_ISLNK(e.external_attr>>16)):
                raise ValueError('Unsafe or unsupported archive member')
            seen.add(n)
            if PATH_PATTERN.search(n) and PurePosixPath(n.lower()).name != '.env.example': path_findings+=1
            if e.is_dir():continue
            content=archive.read(e) # CRC verified by zipfile; no extraction to disk.
            if len(content)!=e.file_size: raise ValueError('Archive member length mismatch')
            if b'\x00' in content:binary_entries+=1
            else:text_entries+=1
            for rule,pattern in KEY_PATTERNS.items():
                if re.search(pattern,content):findings[rule]+=1
            if len(parts)>2 and parts[0]=='lib' and n.endswith('.so'):
                native.add(parts[1] if parts[1] in ABI else 'other')
        return {'members':len(entries),'text_or_no_nul_members':text_entries,'binary_members':binary_entries,
                'expanded_bytes':sum(e.file_size for e in entries),'sensitive_path_matches':path_findings,
                'ascii_high_confidence_rule_entry_counts':findings,'abis':sorted(native),'crc_checked':True}

def get_flags(xml):
    """Read declared application flags and component exported/permission summaries only."""
    app=None; components=[]; stack=[]
    for line in xml.splitlines():
        indent=len(line)-len(line.lstrip())
        m=re.match(r'\s*E: ([a-zA-Z0-9_-]+)(?:\s|$)',line)
        if m:
            while stack and stack[-1][0]>=indent:stack.pop()
            kind=m.group(1); attrs={}; stack.append((indent,kind,attrs))
            if kind=='application': app=attrs
            elif kind in {'activity','activity-alias','service','receiver','provider'}:components.append((kind,attrs))
            continue
        a=re.match(r'\s*A: android:([A-Za-z0-9_]+)(?:\([^)]*\))?=(.*)',line)
        if a and stack and indent>stack[-1][0]:stack[-1][2][a.group(1)]=a.group(2)
    if app is None:raise ValueError('Missing application declaration')
    def flag(attrs,key):
        value=attrs.get(key)
        if value is None:return 'absent'
        if re.match(r'^\(type 0x12\)0x0(?:\s|$)',value):return 'false'
        if re.match(r'^\(type 0x12\)0xffffffff(?:\s|$)',value,re.I):return 'true'
        return 'unparsed'
    counts={}
    for kind,attrs in components:
        exp=flag(attrs,'exported')
        k=kind+':'+exp+(':permission-declared' if 'permission' in attrs else ':no-component-permission')
        counts[k]=counts.get(k,0)+1
    return {'debuggable_declared':flag(app,'debuggable'),'allow_backup_declared':flag(app,'allowBackup'),
            'cleartext_declared':flag(app,'usesCleartextTraffic'),'network_security_config_declared':'networkSecurityConfig'in app,
            'component_declarations':dict(sorted(counts.items()))}

def verify_signature(text,returncode):
    schemes={}
    for version,ok in re.findall(r'^Verified using (v[0-9.]+) scheme \([^\n]*?\): (true|false)\s*$',text,re.M):
        schemes[version]=ok=='true'
    digests=[m.lower() for m in re.findall(r'^Signer #[0-9]+ certificate SHA-256 digest: ([a-fA-F0-9]{64})\s*$',text,re.M)]
    signers=re.search(r'^Number of signers: ([0-9]+)\s*$',text,re.M)
    n=int(signers.group(1)) if signers else None
    return {'verifies':returncode==0 and any(schemes.values()) and n is not None and n>0 and n==len(digests),
            'schemes':schemes,'signers':n,
            'debug_subject_pattern':bool(re.search(r'^Signer #[0-9]+ certificate DN: .*CN=Android Debug(?:,|$)',text,re.M|re.I)),
            'warnings':len(re.findall(r'^WARNING:',text,re.M)),'errors':len(re.findall(r'^ERROR:',text,re.M))},digests

def git(root,*args):
    return subprocess.check_output(['git',*args],cwd=root,stderr=subprocess.DEVNULL,timeout=60)

def review(root,apksigner,aapt):
    if git(root,'rev-parse','--is-shallow-repository').strip()!=b'false':raise ValueError('Shallow Git clone')
    commits=git(root,'rev-list','--all').splitlines()
    objects={}; paths=set()
    for commit in commits:
        for entry in git(root,'ls-tree','-r','-z','--full-tree',commit.decode('ascii')).split(b'\0'):
            if not entry:continue
            meta,path=entry.split(b'\t',1)
            suffix=PurePosixPath(os.fsdecode(path)).suffix.lower()
            if suffix not in {'.apk','.aab','.ipa'}:continue
            mode,kind,oid=meta.split()
            if kind!=b'blob' or mode!=b'100644':raise ValueError('Unsupported historical artifact entry')
            objects[oid.decode('ascii')]=suffix;paths.add(path)
    records=[]; all_signers=set(); incomplete=0
    with tempfile.TemporaryDirectory(prefix='arama-history-apk-') as tmp:
        for oid,suffix in sorted(objects.items()):
            record={'git_blob':oid,'artifact_type':suffix[1:]}
            if suffix!='.apk':
                record['review']='unsupported-format';incomplete+=1;records.append(record);continue
            try:
                size=int(git(root,'cat-file','-s',oid))
                if size<1 or size>MAX_APK:raise ValueError('Artifact exceeds review size limit')
                data=git(root,'cat-file','blob',oid);assert len(data)==size
                record.update({'bytes':size,'sha256':hashlib.sha256(data).hexdigest(),'archive':inspect_zip(data)})
                path=Path(tmp)/(oid+'.apk');path.write_bytes(data)
                sig=subprocess.run([apksigner,'verify','--verbose','--print-certs',str(path)],capture_output=True,text=True,errors='replace',timeout=60)
                record['signature'],digests=verify_signature(sig.stdout+'\n'+sig.stderr,sig.returncode)
                all_signers.update(digests)
                badge=subprocess.run([aapt,'dump','badging',str(path)],capture_output=True,text=True,errors='replace',timeout=60)
                xml=subprocess.run([aapt,'dump','xmltree',str(path),'AndroidManifest.xml'],capture_output=True,text=True,errors='replace',timeout=60)
                if badge.returncode or xml.returncode:raise ValueError('APK manifest inspection failed')
                pk=re.search(r"^package: name='([^']+)' versionCode='([0-9]+)' versionName='([0-9.]+)'",badge.stdout,re.M)
                if not pk:raise ValueError('Unexpected manifest metadata')
                sdk=lambda k: int(m.group(1)) if (m:=re.search(r'^'+k+r":'([0-9]+)'",badge.stdout,re.M)) else None
                permission_names=re.findall(r"^uses-permission: name='([A-Za-z0-9_.]+)'",badge.stdout,re.M)
                record['manifest']={'expected_patient_package':pk.group(1)=='org.arama.patient',
                                    'version_code':int(pk.group(2)),'version_name':pk.group(3),
                                    'min_sdk':sdk('sdkVersion'),'target_sdk':sdk('targetSdkVersion'),
                                    'permission_count':len(set(permission_names)),
                                    'android_permissions':sorted(p for p in set(permission_names) if p.startswith('android.permission.')),
                                    'other_permission_count':len({p for p in permission_names if not p.startswith('android.permission.')}),
                                    **get_flags(xml.stdout)}
                record['review']='static-inspected'
                if not record['signature']['verifies']:incomplete+=1
                path.unlink()
            except Exception:
                # Never emit raw APK contents, certificate subject or tool diagnostics.
                record['review']='incomplete';incomplete+=1
            records.append(record)
    return {'scope':'reachable local Git refs only; static inspection, not trusted release provenance',
            'commits':len(commits),'artifact_paths':len(paths),'unique_artifacts':len(objects),
            'distinct_parsed_signer_certificates':len(all_signers),'incomplete':incomplete,'artifacts':records}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apksigner',required=True,help='Trusted local apksigner executable')
    parser.add_argument('--aapt',required=True,help='Trusted local aapt executable')
    args=parser.parse_args()
    root=Path(__file__).resolve().parent.parent
    result=review(root,args.apksigner,args.aapt)
    print(json.dumps(result,indent=2,sort_keys=True))
    # History APK policy is not cleared by a tool pass. Return failure on incomplete or content findings.
    findings=any(a.get('archive',{}).get('sensitive_path_matches',0) or any(a.get('archive',{}).get('ascii_high_confidence_rule_entry_counts',{}).values()) for a in result['artifacts'])
    return 1 if result['incomplete'] or findings else 0

if __name__=='__main__': raise SystemExit(main())
