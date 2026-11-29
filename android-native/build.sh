#!/bin/bash
# Headless Android build: aapt2 + javac + d8 + zipalign + apksigner
# usage: build.sh <app>   (app = jadwali | madrasty)
set -e
APP=$1
A=$HOME/android
SDK=$A/sdk
BT=$SDK/build-tools-34
AJAR=$SDK/android-35/android.jar
APPDIR=$A/apps/$APP
BUILD=$APPDIR/build
KSPASS=$(cat $A/keystore/pass.txt)
export PATH=$A/jdk17/bin:$PATH

rm -rf $BUILD
mkdir -p $BUILD/gen $BUILD/classes $BUILD/dex

echo "== aapt2 compile"
$BT/aapt2 compile --dir $APPDIR/res -o $BUILD/res.zip

echo "== aapt2 link"
$BT/aapt2 link -o $BUILD/app-unaligned.apk -I $AJAR \
  --manifest $APPDIR/AndroidManifest.xml \
  --java $BUILD/gen -A $APPDIR/assets \
  $BUILD/res.zip

echo "== javac"
find $APPDIR/src $BUILD/gen $A/apps/shared/src -name '*.java' > $BUILD/sources.txt
$A/jdk17/bin/javac -encoding UTF-8 -source 8 -target 8 -nowarn -bootclasspath $AJAR -d $BUILD/classes @$BUILD/sources.txt

echo "== d8"
find $BUILD/classes -name '*.class' > $BUILD/classes.txt
$BT/d8 --min-api 24 --lib $AJAR --output $BUILD/dex @$BUILD/classes.txt

echo "== package dex"
cd $BUILD/dex
zip -q -u ../app-unaligned.apk classes.dex
cd - > /dev/null

echo "== align + sign"
$BT/zipalign -f 4 $BUILD/app-unaligned.apk $BUILD/app-aligned.apk
$BT/apksigner sign --ks $A/keystore/school.keystore --ks-pass pass:$KSPASS --out $APPDIR/$APP.apk $BUILD/app-aligned.apk
$BT/apksigner verify --print-certs $APPDIR/$APP.apk | head -3
ls -la $APPDIR/$APP.apk
echo "BUILD_OK $APP"
