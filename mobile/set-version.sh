#!/usr/bin/env bash
# Copies the version from package.json into the Android build (versionName + versionCode).
set -euo pipefail
cd "$(dirname "$0")"
VERSION=$(node -p "require('./package.json').version")
IFS=. read -r MA MI PA <<< "$VERSION"
CODE=$(( MA * 10000 + MI * 100 + PA ))
sed -i -E "s/versionCode [0-9]+/versionCode $CODE/; s/versionName \"[^\"]*\"/versionName \"$VERSION\"/" android/app/build.gradle
echo "Android version $VERSION ($CODE)"
