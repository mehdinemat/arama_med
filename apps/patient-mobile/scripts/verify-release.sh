#!/usr/bin/env bash
set -euo pipefail
sdk="${ANDROID_HOME:?}/build-tools"
tools=$(find "$sdk" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)
scripts=$(cd "$(dirname "$0")" && pwd)
cert="${ARAMA_EXPECTED_SIGNER:-}"
cd "${1:?Release folder required}"
sha256sum --check SHA256SUMS
for abi in universal arm64-v8a; do
  files=(Arama-Patient-*-"$abi".apk)
  test "${#files[@]}" -eq 1
  file=${files[0]}
  python3 "$scripts/check-apk.py" "$file" "$abi"
  "$tools/zipalign" -c -P 16 4 "$file"
  "$tools/apksigner" verify --verbose --print-certs "$file" > "$file.report"
  signer=$(awk -F ': ' '/^Signer #1 certificate SHA-256 digest:/ {print $2}' "$file.report")
  test -n "$signer"
  test -z "$cert" || test "$signer" = "$cert"
  cert=$signer
  echo "Signing certificate SHA-256: $cert"
  manifest=$("$tools/aapt" dump badging "$file")
  grep -F "package: name='org.arama.patient'" <<<"$manifest"
  grep -F "targetSdkVersion:'36'" <<<"$manifest"
  if grep -Eq "application-debuggable|android.permission.SYSTEM_ALERT_WINDOW" <<<"$manifest"; then
    echo 'Development flags or permissions found' >&2
    exit 1
  fi
done
