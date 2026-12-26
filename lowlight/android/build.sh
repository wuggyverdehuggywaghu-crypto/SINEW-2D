#!/usr/bin/env bash
# Builds android/build/lowlight.apk from index.html, using only the Android SDK.
# Needs ANDROID_HOME (platform 35, build-tools 35.0.0) and a JDK.
# Signs with $KEYSTORE (password in $KEYSTORE_PASS), or a throwaway debug key.
set -euo pipefail
cd "$(dirname "$0")"
BT="$ANDROID_HOME/build-tools/35.0.0"; JAR="$ANDROID_HOME/platforms/android-35/android.jar"
rm -rf build; mkdir -p build/assets build/classes
cp ../index.html build/assets/
"$BT/aapt2" compile --dir res -o build/res.zip
"$BT/aapt2" link -o build/raw.apk -I "$JAR" --manifest AndroidManifest.xml -A build/assets build/res.zip
javac -source 11 -target 11 -Xlint:-options -cp "$JAR" -d build/classes $(find src -name '*.java')
"$BT/d8" --release --min-api 26 --lib "$JAR" --output build $(find build/classes -name '*.class')
(cd build && zip -q raw.apk classes.dex)
"$BT/zipalign" -f 4 build/raw.apk build/lowlight.apk
KS="${KEYSTORE:-debug.keystore}"; export KEYSTORE_PASS="${KEYSTORE_PASS:-android}"
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -storepass:env KEYSTORE_PASS -keyalg RSA -keysize 2048 -validity 10000 -alias key -dname CN=LOWLIGHT
"$BT/apksigner" sign --ks "$KS" --ks-pass env:KEYSTORE_PASS build/lowlight.apk
echo "built android/build/lowlight.apk"
