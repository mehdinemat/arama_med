#!/usr/bin/env python3
"""Fail-closed checks for native Android main/merged manifest privacy boundaries.

This is not a substitute for checking an installed APK or a physical device.
No APK, secret, serial, account, or other personal data is read or written.
"""
import argparse
from pathlib import Path
import xml.etree.ElementTree as ET

ANDROID = '{http://schemas.android.com/apk/res/android}'
TOOLS = '{http://schemas.android.com/tools}'
PACKAGES = {'patient-mobile': 'org.arama.patient', 'therapist-mobile': 'org.arama.therapist', 'clinic': 'com.arama.clinic'}
CLINIC_UNUSED = {'android.permission.' + p for p in ('SYSTEM_ALERT_WINDOW', 'READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE')}


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def check_manifest(manifest, app, variant, merged):
    root = ET.parse(manifest).getroot()
    require(root.tag == 'manifest', 'not an Android manifest')
    if merged:
        require(root.get('package') == PACKAGES[app], 'unexpected package ID')
    applications = root.findall('application')
    require(len(applications) == 1, 'exactly one application required')
    a = applications[0].attrib
    require(a.get(ANDROID + 'allowBackup') == 'false', 'application backup must explicitly be disabled')
    if variant == 'release':
        require(a.get(ANDROID + 'debuggable', 'false') == 'false', 'release must not be debuggable')
        require(a.get(ANDROID + 'usesCleartextTraffic') == 'false', 'release cleartext traffic must explicitly be disabled')
        require(ANDROID + 'networkSecurityConfig' not in a, 'unexpected release network security override; review separately')
    elif merged:
        require(a.get(ANDROID + 'debuggable') == 'true', 'expected a debuggable merged manifest')
        if app != 'clinic':
            require(a.get(ANDROID + 'usesCleartextTraffic') == 'false', 'native debug base cleartext traffic must be disabled')
            require(a.get(ANDROID + 'networkSecurityConfig') == '@xml/arama_fixture_network', 'native debug network config missing or changed')
        # Expo standalone debug overlays deliberately retain Expo developer transport.
        # They are not certified as loopback-only by this check and must not be released.
    if app == 'clinic':
        require(a.get(ANDROID + 'fullBackupContent') == '@xml/secure_store_backup_rules', 'SecureStore backup rules missing')
        require(a.get(ANDROID + 'dataExtractionRules') == '@xml/secure_store_data_extraction_rules', 'SecureStore extraction rules missing')
        if variant == 'release':
            for name in CLINIC_UNUSED:
                entries = [p for p in root if p.tag in ('uses-permission', 'uses-permission-sdk-23') and p.get(ANDROID + 'name') == name]
                require(not entries if merged else len(entries) == 1 and entries[0].get(TOOLS + 'node') == 'remove', 'unexpected clinic permission: ' + name)
    if app == 'patient-mobile':
        require(any(p.get(ANDROID + 'name') == 'android.permission.RECORD_AUDIO' and p.get(TOOLS + 'node') != 'remove' for p in root.findall('uses-permission')), 'patient microphone feature unexpectedly removed')


def check_loopback_config(path):
    root = ET.parse(path).getroot()
    require(root.tag == 'network-security-config' and len(root) == 2, 'unexpected network policy structure')
    base, domain = root
    require(base.tag == 'base-config' and base.attrib == {'cleartextTrafficPermitted': 'false'} and len(base) == 0, 'debug base policy must deny cleartext')
    require(domain.tag == 'domain-config' and domain.attrib == {'cleartextTrafficPermitted': 'true'}, 'only explicit debug domains may allow cleartext')
    require(len(domain) == 2 and all(d.tag == 'domain' and not d.attrib and len(d) == 0 for d in domain), 'unexpected debug domain config')
    require({d.text for d in domain} == {'127.0.0.1', '10.0.2.2'}, 'debug cleartext must be restricted to loopback/emulator host')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('app', choices=PACKAGES)
    parser.add_argument('variant', choices=('debug', 'release'))
    parser.add_argument('manifest', type=Path)
    parser.add_argument('--source', action='store_true', help='unmerged source main manifest; only valid for release')
    parser.add_argument('--network-config', type=Path)
    args = parser.parse_args()
    if args.source and args.variant != 'release':
        parser.error('--source only valid for the unmerged main/release manifest')
    try:
        check_manifest(args.manifest, args.app, args.variant, not args.source)
        needs_network = args.app != 'clinic' and args.variant == 'debug'
        require(not needs_network or args.network_config is not None, 'native merged debug requires network resource inspection')
        if args.network_config is not None:
            check_loopback_config(args.network_config)
    except (ValueError, ET.ParseError, OSError) as exc:
        parser.exit(1, f'Android privacy FAIL: {exc}\n')
    print(f'Android privacy PASS: {args.app} / {args.variant} / {"source" if args.source else "merged manifest"} (not a device or APK test)')


if __name__ == '__main__':
    main()
