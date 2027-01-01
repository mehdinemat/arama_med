import importlib.util
from pathlib import Path
import tempfile
import unittest

SPEC = importlib.util.spec_from_file_location('android_privacy', Path(__file__).with_name('check-android-privacy.py'))
CHECK = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(CHECK)
ROOT = Path(__file__).resolve().parents[1]


class AndroidPrivacyTest(unittest.TestCase):
    def manifest(self, text, app='clinic', variant='release', merged=True):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / 'AndroidManifest.xml'
            path.write_text(text)
            CHECK.check_manifest(path, app, variant, merged)

    def clinic(self, **kw):
        attrs = {'allowBackup': 'false', 'usesCleartextTraffic': 'false', 'fullBackupContent': '@xml/secure_store_backup_rules', 'dataExtractionRules': '@xml/secure_store_data_extraction_rules'}
        attrs.update(kw)
        return '<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.arama.clinic"><application ' + ' '.join(f'android:{k}="{v}"' for k,v in attrs.items()) + '/></manifest>'

    def test_release_accepts_expected_manifest_and_rejects_changes(self):
        self.manifest(self.clinic())
        for kw in ({'allowBackup': 'true'}, {'usesCleartextTraffic': 'true'}, {'debuggable': 'true'}, {'networkSecurityConfig': '@xml/arama_fixture_network'}, {'fullBackupContent': '@xml/other'}):
            with self.subTest(kw=kw), self.assertRaises(ValueError):
                self.manifest(self.clinic(**kw))
        with self.assertRaises(ValueError):
            self.manifest(self.clinic().replace('</manifest>', '<uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW"/></manifest>'))
        with self.assertRaises(ValueError):
            self.manifest(self.clinic().replace('com.arama.clinic', 'org.other'))

    def test_merged_native_debug_requires_debug_and_loopback_policy(self):
        manifest = '<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="org.arama.therapist"><application android:allowBackup="false" android:debuggable="true" android:usesCleartextTraffic="false" android:networkSecurityConfig="@xml/arama_fixture_network"/></manifest>'
        self.manifest(manifest, 'therapist-mobile', 'debug')
        for changed in (manifest.replace('debuggable="true"', 'debuggable="false"'), manifest.replace('@xml/arama_fixture_network', '@xml/other'), manifest.replace('usesCleartextTraffic="false"', 'usesCleartextTraffic="true"')):
            with self.assertRaises(ValueError):
                self.manifest(changed, 'therapist-mobile', 'debug')

    def test_native_source_and_network_policy(self):
        for name in ('patient-mobile', 'therapist-mobile'):
            base = ROOT / 'apps' / name / 'android/app/src'
            CHECK.check_manifest(base / 'main/AndroidManifest.xml', name, 'release', False)
            CHECK.check_loopback_config(base / 'debug/res/xml/arama_fixture_network.xml')

    def test_network_policy_rejects_wildcard_or_extra_domain(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / 'network.xml'
            original = (ROOT / 'apps/patient-mobile/android/app/src/debug/res/xml/arama_fixture_network.xml').read_text()
            for changed in (original.replace('127.0.0.1', 'example.invalid'), original.replace('cleartextTrafficPermitted="false"', 'cleartextTrafficPermitted="true"'), original.replace('<domain>10.0.2.2', '<domain includeSubdomains="true">10.0.2.2')):
                path.write_text(changed)
                with self.assertRaises(ValueError):
                    CHECK.check_loopback_config(path)


if __name__ == '__main__':
    unittest.main()
