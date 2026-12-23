#!/bin/bash
# Compila Vereda.apk sin Android Studio (Ubuntu: apt install aapt apksigner zipalign dalvik-exchange libandroid-23-java android-framework-res)
set -e
cd "$(dirname "$0")"
VC=${VC:-1}; VN=${VN:-1.0}
# la clave de la firma va en ../firma.txt (no se publica); sin él se usa una de pruebas
CLAVE=${CLAVE:-$(cat ../firma.txt 2>/dev/null || echo solo-pruebas)}
AJ=/usr/lib/android-sdk/platforms/android-23/android.jar
FR=/usr/share/android-framework-res/framework-res.apk
rm -rf out; mkdir -p out/cls out/gen
aapt2 compile --dir res -o out/res.zip
aapt2 link -o out/base.apk -I $FR --manifest AndroidManifest.xml --java out/gen -A assets --min-sdk-version 26 --target-sdk-version 34 --version-code $VC --version-name $VN out/res.zip
javac -nowarn -encoding UTF-8 -source 8 -target 8 -bootclasspath $AJ -d out/cls $(find src stubs out/gen -name '*.java') 2>&1 | grep -v -E 'warning|Picked up|^Note' || true
rm -rf out/cls/android
dalvik-exchange --dex --min-sdk-version=26 --output=out/classes.dex out/cls 2>&1 | grep -v 'Picked up' || true
(cd out && zip -q -j base.apk classes.dex)
zipalign -f -p 4 out/base.apk out/al.apk
[ -f ../vereda.keystore ] || keytool -genkeypair -keystore ../vereda.keystore -storepass "$CLAVE" -keypass "$CLAVE" -alias vereda -keyalg RSA -keysize 3072 -validity 20000 -dname "CN=Vereda" 2>/dev/null
apksigner sign --ks ../vereda.keystore --ks-pass "pass:$CLAVE" --key-pass "pass:$CLAVE" --out out/Vereda.apk out/al.apk 2>&1 | grep -v 'Picked up' || true
apksigner verify --verbose out/Vereda.apk 2>/dev/null | head -5
ls -la out/Vereda.apk out/classes.dex
