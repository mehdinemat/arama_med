#!/usr/bin/env bash
set -euo pipefail
sdk="${ANDROID_HOME:?}/build-tools"
tools=$(find "$sdk" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)
scripts=$(cd "$(dirname "$0")" && pwd)
cert=165bf9d5825ca0ab5c0ea1797233a7659c3e3a623406b53cdaaa6c5078e7356e
cd "${1:?Release folder required}"
sha256sum --check SHA256SUMS
for abi in universal arm64-v8a; do
  files=(Arama-Patient-*-"$abi".apk)
  test "${#files[@]}" -eq 1
  file=${files[0]}
  python3 "$scripts/check-apk.py" "$file" "$abi"
  "$tools/zipalign" -c -P 16 4 "$file"
  "$tools/apksigner" verify --verbose --print-certs "$file" > "$file.report"
  grep -F "Signer #1 certificate SHA-256 digest: $cert" "$file.report"
  manifest=$("$tools/aapt" dump badging "$file")
  grep -F "package: name='org.arama.patient'" <<<"$manifest"
  grep -F "targetSdkVersion:'36'" <<<"$manifest"
  if grep -Eq "application-debuggable|android.permission.SYSTEM_ALERT_WINDOW" <<<"$manifest"; then
    echo 'Development flags or permissions found' >&2
    exit 1
  fi
done
