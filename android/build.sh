#!/usr/bin/env bash
set -euo pipefail

sdk="${ANDROID_HOME:?Install the Android SDK first}"
tools="$sdk/build-tools/${ANDROID_BUILD_TOOLS_VERSION:-35.0.0}"
platform="$sdk/platforms/android-35/android.jar"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

mkdir -p "$work/assets" "$work/classes" dist
bash android/build-web.sh "$work/assets"

javac --release 8 -classpath "$platform" -d "$work/classes" android/MainActivity.java android/WebBundle.java
"$tools/d8" --min-api 23 --lib "$platform" --output "$work" \
  "$work/classes/com/rafaelbazzolini/brickpocket/"*.class
"$tools/aapt2" compile --dir android/res -o "$work/resources.zip"
"$tools/aapt2" link -I "$platform" --manifest android/AndroidManifest.xml \
  -A "$work/assets" -o "$work/unsigned.apk" "$work/resources.zip"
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
