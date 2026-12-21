#!/usr/bin/env bash
# Run only in an isolated GitHub-hosted runner with a new emulator and demo data.
set -euo pipefail
ulimit -c 0
export PATH="$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
api="${API:-33}"
flavor="${FLAVOR:-google_apis}"
apk="${1:?Pass the signed universal APK path}"
image="system-images;android-$api;$flavor;x86_64"
sdkmanager 'emulator' "$image" >/dev/null
export ANDROID_AVD_HOME="$RUNNER_TEMP/avd"
mkdir -p "$ANDROID_AVD_HOME"
echo no | avdmanager create avd --name arama --package "$image" --device pixel_5 --path "$ANDROID_AVD_HOME/arama.avd"
test -s "$ANDROID_AVD_HOME/arama.avd/config.ini"
printf 'avd.ini.encoding=UTF-8\npath=%s\ntarget=android-%s\n' "$ANDROID_AVD_HOME/arama.avd" "$api" > "$ANDROID_AVD_HOME/arama.ini"
emulator -list-avds | grep -Fx arama
sudo chown "$(id -un)" /dev/kvm
emulator -avd arama -cores 2 -memory 3072 -no-window -no-boot-anim -no-snapshot -no-audio -no-snapshot-save -gpu swangle -feature -Vulkan -no-metrics > "$RUNNER_TEMP/emulator.log" 2>&1 &
emulator_pid=$!
trap 'adb emu kill || true; tail -25 "$RUNNER_TEMP/emulator.log"' EXIT
sleep 5
kill -0 "$emulator_pid"
timeout 190 bash -c 'adb wait-for-device; until [[ "$(adb shell getprop sys.boot_completed | tr -d "\r")" == "1" ]]; do sleep 2; done'
adb shell wm size 780x1832
adb shell wm density 320
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
adb shell input keyevent 82
adb logcat -c
adb logcat -s AndroidRuntime:E ReactNativeJS:V ReactNative:V SoLoader:V linker:E chromium:E ActivityManager:E > "$RUNNER_TEMP/runtime.log" &
trap 'adb logcat -d -b crash; tail -220 "$RUNNER_TEMP/runtime.log"; timeout 10 adb emu kill || true; tail -5 "$RUNNER_TEMP/emulator.log"' EXIT
pages=$(adb shell getconf PAGE_SIZE 2>/dev/null | tr -d '\r' || true)
kernel_pages=$(adb shell cat /proc/self/smaps | awk '$1 == "KernelPageSize:" && !seen { print $2 * 1024; seen = 1 }')
echo "Device API $api ($flavor), userspace page size ${pages:-unreported}, kernel page size ${kernel_pages:-unreported}"
# The experimental Intel image simulates page sizes in userspace on a 4 KB kernel.
# The package's actual 16 KB ELF alignment is verified independently before installation.
if [[ "$flavor" == google_apis_ps16k && "$pages" != 16384 ]]; then
  echo "::notice::16 KB userspace was not reported. This run verifies startup on the experimental image."
fi
adb install "$apk"
adb shell am start -W -n org.arama.patient/.MainActivity
mkdir -p captures
function ready() {
  local i
  for i in {1..8}; do
    adb shell pidof org.arama.patient >/dev/null || return 1
    if timeout 12 adb shell uiautomator dump /sdcard/window.xml > /dev/null && adb exec-out cat /sdcard/window.xml | grep -F "$1" > /dev/null; then
      return
    fi
    sleep 1
  done
  echo "Screen is still loading: $1"
  adb exec-out screencap -p > captures/last.png
  exit 1
}
function capture() {
  echo "Capturing $1"
  sleep 2
  adb exec-out screencap -p > "captures/$1.png"
  adb shell pidof org.arama.patient
}
function press() { adb shell input tap "$(($1 * 2))" "$(($2 * 2 + 48))"; }
function audio() { adb shell dumpsys audio | grep -i -E 'state:started|state: started|player.*start' | tail -6 || true; }
ready 'تمرین بعدی'
capture today
if [[ "$api" != 33 ]]; then
  press 190 455
  sleep 6
  ready 'راهنمای تمرین'
  press 185 240
  capture buttons-playing
  audio
  adb shell input keyevent 4
  ready 'تمرین بعدی'
  adb install -r "$apk"
  exit 0
fi
press 98 48
sleep 1
audio
capture guide
press 98 48
sleep 1
press 190 455
sleep 7
capture buttons
press 185 240
capture buttons-playing
audio
sleep 3
capture buttons-next
press 190 714
sleep 2
capture timer
press 190 703
ready 'چطور پیش رفت'
press 190 258
capture result
press 190 690
ready 'نتیجه ثبت شد'
capture saved
adb shell am force-stop org.arama.patient
adb shell am start -W -n org.arama.patient/.MainActivity
ready 'تمرین بعدی'
# Saving the buttons report promotes table to the featured position on restart.
press 190 455
sleep 6
ready 'چیدن میز'
capture table
press 185 235
capture table-playing
audio
adb shell input keyevent 4
ready 'تمرین بعدی'
press 190 164
capture garden
