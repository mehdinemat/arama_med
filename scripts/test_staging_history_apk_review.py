"""Synthetic unit cases; no APK installed or executed."""
import importlib.util
import io
from pathlib import Path
import unittest
import zipfile

spec = importlib.util.spec_from_file_location('apk_review', Path(__file__).with_name('staging-history-apk-review.py'))
review = importlib.util.module_from_spec(spec)
spec.loader.exec_module(review)

def archive(entries):
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w') as z:
        for name, data in entries:
            z.writestr(name, data)
    return out.getvalue()

class ReviewTest(unittest.TestCase):
    def test_binary_and_path_review(self):
        r = review.inspect_zip(archive([('lib/arm64-v8a/demo.so', b'\x00' + b'-----BEGIN ' + b'PRIVATE KEY-----'), ('.env.example', b'synthetic'), ('assets/.env', b'synthetic')]))
        self.assertEqual(r['abis'], ['arm64-v8a'])
        self.assertEqual(r['ascii_high_confidence_rule_entry_counts']['private-key'], 1)
        self.assertEqual(r['sensitive_path_matches'], 1)
        self.assertTrue(r['crc_checked'])

    def test_unsafe_path_rejected(self):
        with self.assertRaises(ValueError):
            review.inspect_zip(archive([('../escape', b'synthetic')]))

    def test_crc_rejected(self):
        raw=archive([('sample', b'synthetic data')])
        with self.assertRaises(zipfile.BadZipFile):
            review.inspect_zip(raw.replace(b'synthetic data', b'synthetic xxxx'))

    def test_signature_requires_positive_scheme_and_signer(self):
        sample='Verified using v2 scheme (APK Signature Scheme v2): true\nNumber of signers: 1\nSigner #1 certificate SHA-256 digest: '+('a'*64)+'\n'
        self.assertTrue(review.verify_signature(sample,0)[0]['verifies'])
        self.assertFalse(review.verify_signature(sample.replace('true','false'),0)[0]['verifies'])
        self.assertFalse(review.verify_signature(sample,1)[0]['verifies'])
        self.assertFalse(review.verify_signature('Verified using v2 scheme (APK Signature Scheme v2): true\nNumber of signers: 0\n',0)[0]['verifies'])

    def test_manifest_requires_application(self):
        with self.assertRaises(ValueError):
            review.get_flags('E: manifest')
        r=review.get_flags('E: manifest\n  E: application\n    A: android:allowBackup(0x01010280)=(type 0x12)0x0\n    E: activity\n      A: android:exported(0x01010010)=(type 0x12)0xffffffff')
        self.assertEqual(r['allow_backup_declared'],'false')
        self.assertEqual(r['component_declarations'],{'activity:true:no-component-permission':1})

if __name__=='__main__':
    unittest.main()
