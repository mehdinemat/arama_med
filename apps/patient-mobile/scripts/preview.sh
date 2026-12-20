#!/usr/bin/env bash
# Run only in an isolated GitHub-hosted runner with a new emulator and demo data.
set -euo pipefail
export PATH="$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
image='system-images;android-34;google_apis;x86_64'
sdkmanager 'emulator' "$image" >/dev/null
export ANDROID_AVD_HOME="$RUNNER_TEMP/avd"
mkdir -p "$ANDROID_AVD_HOME"
echo no | avdmanager create avd --name arama --package "$image" --device pixel_5 --path "$ANDROID_AVD_HOME/arama.avd"
test -s "$ANDROID_AVD_HOME/arama.avd/config.ini"
printf 'avd.ini.encoding=UTF-8\npath=%s\ntarget=android-34\n' "$ANDROID_AVD_HOME/arama.avd" > "$ANDROID_AVD_HOME/arama.ini"
emulator -list-avds | grep -Fx arama
sudo chown "$(id -un)" /dev/kvm
emulator -avd arama -no-window -no-boot-anim -no-snapshot -no-audio -gpu swiftshader_indirect -no-metrics > "$RUNNER_TEMP/emulator.log" 2>&1 &
emulator_pid=$!
trap 'adb emu kill || true; tail -25 "$RUNNER_TEMP/emulator.log"' EXIT
sleep 5
kill -0 "$emulator_pid"
timeout 190 bash -c 'adb wait-for-device; until [[ "$(adb shell getprop sys.boot_completed | tr -d "\r")" == "1" ]]; do sleep 2; done'
adb shell wm size 780x1832
adb shell wm density 320
adb shell input keyevent 82
adb install apps/patient-mobile/android/app/build/outputs/apk/debug/app-debug.apk
adb shell am start -W -n org.arama.patient/.MainActivity
mkdir -p captures
sleep 6
adb exec-out screencap -p > captures/today.png
adb logcat -d -s AndroidRuntime:E ReactNativeJS:E
adb shell pidof org.arama.patient
# Coordinates in 390dp x 916dp. Each shot includes both system bars.
function capture() {
  sleep 2
  adb exec-out screencap -p > "captures/$1.png"
  adb shell pidof org.arama.patient
}
function press() { adb shell input tap "$(($1 * 2))" "$(($2 * 2 + 48))"; }
press 98 48
sleep 1
adb shell dumpsys audio | grep -i 'state:started' | head -5 || true
capture guide
press 190 455
sleep 3
capture buttons
press 185 240
capture buttons-playing
adb shell dumpsys audio | grep -i 'state:started' | head -5 || true
sleep 3
capture buttons-next
adb shell input keyevent 4
sleep 1
press 190 595
sleep 2
capture table
press 185 235
capture table-playing
adb shell input keyevent 4
sleep 1
press 190 164
capture garden
adb shell input keyevent 4
sleep 1
press 190 455
sleep 3
press 190 716
capture timer
press 190 702
capture result
adb logcat -d -s AndroidRuntime:E ReactNativeJS:E chromium:E | tail -30
