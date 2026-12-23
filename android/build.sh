#!/usr/bin/env bash
set -euo pipefail

sdk="${ANDROID_HOME:?Install the Android SDK first}"
tools="$sdk/build-tools/35.0.0"
platform="$sdk/platforms/android-35/android.jar"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

mkdir -p "$work/assets" "$work/classes" dist
cp index.html style.css "$work/assets/"
npm install --prefix "$work" --no-audit --no-fund --no-save \
  @babel/core@7.26.10 @babel/cli@7.26.4 @babel/preset-env@7.26.9 core-js@3.40.0 esbuild@0.25.1
cp android/babel.config.json game.js "$work/"
(
  cd "$work"
  ./node_modules/.bin/babel game.js -o compatible.js
  ./node_modules/.bin/esbuild compatible.js --bundle --target=chrome44 --outfile=assets/game.js
)

javac --release 8 -classpath "$platform" -d "$work/classes" android/MainActivity.java
"$tools/d8" --min-api 23 --lib "$platform" --output "$work" \
  "$work/classes/com/rafaelbazzolini/brickpocket/"*.class
"$tools/aapt2" link -I "$platform" --manifest android/AndroidManifest.xml \
  -A "$work/assets" -o "$work/unsigned.apk"
(cd "$work" && zip -q unsigned.apk classes.dex)
"$tools/zipalign" -p -f 4 "$work/unsigned.apk" "$work/aligned.apk"

keystore="${APK_KEYSTORE:-$work/local.keystore}"
if [[ ! -f "$keystore" && -z "${APK_KEYSTORE:-}" ]]; then
  keytool -genkeypair -keystore "$keystore" -storepass android -keypass android \
    -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Brick Pocket Development"
fi
export APK_STORE_PASSWORD="${APK_STORE_PASSWORD:-android}"
"$tools/apksigner" sign --ks "$keystore" --ks-key-alias "${APK_KEY_ALIAS:-androiddebugkey}" \
  --ks-pass env:APK_STORE_PASSWORD --out dist/brick-pocket.apk "$work/aligned.apk"
"$tools/apksigner" verify --min-sdk-version 23 dist/brick-pocket.apk
minimum_sdk="$(apkanalyzer manifest min-sdk dist/brick-pocket.apk)"
test "$minimum_sdk" = 23
echo "Verified minimum SDK: $minimum_sdk"
