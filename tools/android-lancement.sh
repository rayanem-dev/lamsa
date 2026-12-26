#!/bin/sh
# Sur un émulateur : installe l'APK d'essai, le lance et échoue s'il plante. Usage : sh tools/android-lancement.sh <apk>
set -eu
P=com.jawladev.lamsa
adb install -r "$1"
adb logcat -c
C=$(adb shell cmd package resolve-activity --brief -c android.intent.category.LAUNCHER $P | tail -n 1 | tr -d '\r')
R=$(adb shell am start -W -n "$C")
echo "$R"
echo "$R" | grep -q 'Status: ok'
sleep 25
adb logcat -d > logcat.txt
# Seuls les plantages de Lamsa comptent (Chrome et le système de l'émulateur peuvent en avoir).
if grep -A4 'FATAL EXCEPTION' logcat.txt | grep -q "Process: $P"; then
  grep -A30 'FATAL EXCEPTION' logcat.txt
  exit 1
fi
echo "Lancement sans plantage."
