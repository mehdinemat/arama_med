#!/usr/bin/env bash
set -euo pipefail
sdk="${ANDROID_HOME:?}/build-tools"
tools=$(find "$sdk" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)
scripts=$(cd "$(dirname "$0")" && pwd)
cert=24141b1e49efbb71e5431eb61ddf8cad92e53be8cbc254c72d5d03b35d7f7f63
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
