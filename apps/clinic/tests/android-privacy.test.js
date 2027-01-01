const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { resolve } = require('node:path');
const { test } = require('node:test');

test('clinic Android generated main manifest disables backup and cleartext and removes unused permissions', () => {
  const root = resolve(__dirname, '..');
  const config = JSON.parse(execFileSync(process.execPath, [require.resolve('expo/bin/cli'), 'config', '--type', 'introspect', '--json'], {
    cwd: root,
    env: { ...process.env, CI: '1', EXPO_OFFLINE: '1', EXPO_NO_TELEMETRY: '1' },
    maxBuffer: 8 * 1024 * 1024,
  }));
  const manifest = config._internal?.modResults?.android?.manifest?.manifest;
  assert.ok(manifest, 'Expo introspection must supply the actual generated main manifest');
  const application = manifest.application[0].$;
  assert.equal(application['android:allowBackup'], 'false');
  assert.equal(application['android:usesCleartextTraffic'], 'false');
  assert.notEqual(application['android:debuggable'], 'true');
  assert.equal(application['android:networkSecurityConfig'], undefined);
  // Retain SecureStore exclusions, even with application backup disabled.
  assert.equal(application['android:fullBackupContent'], '@xml/secure_store_backup_rules');
  assert.equal(application['android:dataExtractionRules'], '@xml/secure_store_data_extraction_rules');
  const permissions = manifest['uses-permission'].map(item => item.$);
  for (const name of ['SYSTEM_ALERT_WINDOW', 'READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE']) {
    const matching = permissions.filter(p => p['android:name'] === `android.permission.${name}`);
    assert.equal(matching.length, 1, name);
    assert.equal(matching[0]['tools:node'], 'remove', name);
  }
  assert(permissions.some(p => p['android:name'] === 'android.permission.INTERNET' && p['tools:node'] !== 'remove'));
});
