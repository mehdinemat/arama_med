#!/usr/bin/env bash
set -euo pipefail
scripts=$(cd "$(dirname "$0")" && pwd)
version=$(node -p "require('$scripts/../package.json').version")
tag=${1:?Release tag required}
input=${2:?Directory containing signed APKs required}
expected_tag="patient-android-v$version"

if [[ "$tag" != "$expected_tag" ]]; then
  echo "Expected release tag $expected_tag, got $tag" >&2
  exit 1
fi

if [[ "$(gh release view "$tag" --json isDraft --jq .isDraft)" != true ]]; then
  echo "Release $tag must be a draft before uploading signed APKs" >&2
  exit 1
fi

bash "$scripts/verify-release.sh" "$input"
gh release upload "$tag" \
  "$input/Arama-Patient-$version-universal.apk" \
  "$input/Arama-Patient-$version-arm64-v8a.apk" \
  "$input/SHA256SUMS" \
  --clobber
