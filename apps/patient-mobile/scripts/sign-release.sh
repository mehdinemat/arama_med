#!/usr/bin/env bash
# Run on the signing machine. Neither the keystore nor its password are sent to CI.
set -euo pipefail
scripts=$(cd "$(dirname "$0")" && pwd)
version=$(node -p "require('$scripts/../package.json').version")
tools=$(find "${ANDROID_HOME:?}/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)
input=${1:?Unsigned APK directory required}
output=${2:?Output directory required}
keydir=${ARAMA_SIGNING_DIR:?Path to private signing directory required}
mkdir -p "$output"
for abi in universal arm64-v8a; do
  file="$input/$abi.apk"
  python3 "$scripts/check-apk.py" "$file" "$abi"
  "$tools/apksigner" sign --ks "$keydir/patient.p12" --ks-key-alias patient \
    --ks-pass "file:$keydir/passphrase" --v2-signing-enabled true --v3-signing-enabled true \
    --v4-signing-enabled false --out "$output/Arama-Patient-$version-$abi.apk" "$file"
done
(cd "$output" && sha256sum Arama-Patient-"$version"-*.apk > SHA256SUMS)
bash "$scripts/verify-release.sh" "$output"
