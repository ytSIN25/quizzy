#!/usr/bin/env bash
# One-time setup of the Android project, then builds a debug APK.
# Needs: rsvg-convert + imagemagick (icons), node/npm, a JDK supported by the Gradle version Capacitor ships, Android SDK (ANDROID_HOME or ~/Android/Sdk).
set -euo pipefail
cd "$(dirname "$0")"

export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"

npm install
npm run copy-web
if [ ! -d android ]; then
  npx cap add android
fi

# Native folder-picker plugin + register it
JAVA_DIR=android/app/src/main/java/com/quizzy/app
cp native/FolderPickerPlugin.java native/MainActivity.java "$JAVA_DIR/"

# Allow http:// (non-https) image links in quizzes
MANIFEST=android/app/src/main/AndroidManifest.xml
grep -q usesCleartextTraffic "$MANIFEST" || sed -i 's/<application/<application android:usesCleartextTraffic="true"/' "$MANIFEST"

echo "sdk.dir=$ANDROID_HOME" > android/local.properties

./make-icons.sh
npx cap sync android
./set-version.sh
(cd android && ./gradlew assembleDebug)
echo
echo "APK: $(pwd)/android/app/build/outputs/apk/debug/app-debug.apk"
