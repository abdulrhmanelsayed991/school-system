#!/usr/bin/env bash
set -euo pipefail
export JAVA_HOME=${JAVA_HOME:-/tmp/android/jdk}
export PATH="$JAVA_HOME/bin:$PATH"
BT=${BT:-/tmp/android/sdk/android-14}
PLAT=${PLAT:-/tmp/android/sdk/android-34/android.jar}
cd "$(dirname "$0")"
rm -rf gen classes dexout res.zip base.apk unsigned.apk aligned.apk madrasty.apk
"$BT/aapt2" compile --dir res -o res.zip
"$BT/aapt2" link -o base.apk -I "$PLAT" --manifest AndroidManifest.xml res.zip --java gen \
  --min-sdk-version 24 --target-sdk-version 34 --version-code 2 --version-name 1.1
mkdir -p classes dexout
javac -nowarn --release 8 -classpath "$PLAT" -d classes gen/com/ezbatelyemen/madrasty/R.java java/com/ezbatelyemen/madrasty/MainActivity.java
"$BT/d8" --lib "$PLAT" --min-api 24 --output dexout classes/com/ezbatelyemen/madrasty/*.class
cp base.apk unsigned.apk
(cd dexout && zip -q -u ../unsigned.apk classes.dex)
"$BT/zipalign" -f 4 unsigned.apk aligned.apk
"$BT/apksigner" sign --ks madrasty.keystore --ks-pass pass:jadwali2026 --key-pass pass:jadwali2026 --out madrasty.apk aligned.apk
"$BT/apksigner" verify madrasty.apk && echo "BUILT $(ls -la madrasty.apk | awk '{print $5}') bytes"
