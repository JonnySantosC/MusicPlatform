#!/usr/bin/env bash
# Run by CI on an Android emulator: the app must start, serve itself and, when
# YouTube allows the CI machine, search and play. Every adb call has a time
# limit, and the device log is recorded as it happens, so a dead emulator is
# reported instead of waited on.
set -u
apks=(app/build/outputs/apk/debug/*x86_64*.apk)
if [ "${#apks[@]}" -ne 1 ] || [ ! -f "${apks[0]}" ]; then
  echo "Expected one x86_64 debug APK, found: ${apks[*]}"
  exit 1
fi
APK="${apks[0]}"
adb() { timeout 120 adb "$@"; }

adb install -r "$APK" || exit 1
adb shell pm grant com.monkey.music android.permission.POST_NOTIFICATIONS || true
adb logcat -c
: > logcat.txt
command adb logcat -v time Monkey:* chromium:* System.err:W AndroidRuntime:E ActivityManager:I DEBUG:F lowmemorykiller:I '*:S' >> logcat.txt 2>&1 &
recorder=$!
trap 'kill "$recorder" 2>/dev/null' EXIT
selftest="${1:-true}"
adb shell am start -W -n com.monkey.music/.MainActivity --ez selftest "$selftest" || exit 1

alive() { [ "$(timeout 20 adb get-state 2>/dev/null)" = "device" ]; }

wait_for() { # pattern, seconds
  for _ in $(seq 1 "$2"); do
    grep -qE "$1" logcat.txt && return 0
    alive || return 2
    sleep 1
  done
  return 1
}

show_log() { grep -E "Monkey|AndroidRuntime|DEBUG|lowmemorykiller|com.monkey" logcat.txt | tail -80; }

fail() {
  show_log
  echo "::error title=Android::$1"
  exit 1
}

last_note() { grep -E "SELFTEST|monkey:|APP_READY" logcat.txt | tail -1 | sed 's/.*): //'; }

emulator_gone() {
  show_log
  # Why did the emulator stop? The CI machine's own log tells.
  echo "::notice title=CI machine::emulator running: $(pgrep -c -f qemu-system); $(sudo dmesg 2>/dev/null | grep -iE "qemu|segfault|out of memory|killed process" | tail -3 | tr '\n' ' ')"
  grep -qE "FATAL EXCEPTION|Fatal signal.*com\.monkey" logcat.txt && fail "the app crashed"
  echo "::notice title=Android last lines::$(grep -E "Monkey|chromium|System.err" logcat.txt | tail -6 | sed 's/^.\{19\}//' | cut -c1-160 | tr '\n' ' ')"
  echo "::warning title=Android emulator::the emulator stopped responding after: $(last_note)"
  exit 0
}

wait_for "APP_READY" 120 || fail "the app did not start"
echo "::notice title=Android::app installed, started and loaded"

wait_for "SELFTEST layout" 30 && grep -E "SELFTEST layout|Monkey.*INSETS" logcat.txt | sed 's/.*Monkey *([^)]*): //' | sort -u |
  while read -r line; do echo "::notice title=Android layout::$line"; done

if [ "$selftest" != "true" ]; then
  for _ in $(seq 1 90); do
    alive || emulator_gone
    sleep 1
  done
  grep -q "FATAL EXCEPTION" logcat.txt && fail "the app crashed"
  timeout 60 adb exec-out screencap -p > screenshot.png || true
  echo "::notice title=Android::the app stayed up for 90 seconds"
  exit 0
fi

wait_for "SELFTEST search" 150
case $? in
  0)
    result=$(grep -E "SELFTEST search" logcat.txt | tail -1 | sed 's/.*SELFTEST //')
    version=$(grep -E "YTDLP_READY" logcat.txt | tail -1 | sed 's/.*YTDLP_READY //')
    echo "::notice title=Android yt-dlp::version $version, $result"
    # The server writes why a request failed; show the end of it.
    reason=$(grep -A60 "monkey: /api/search" logcat.txt | grep "System.err" | sed 's/.*): //' | tr '\n' ' ' | tail -c 1200)
    [ -z "$reason" ] || echo "::notice title=Android search error::$reason"
    ;;
  2) emulator_gone ;;
  *)
    echo "::warning title=Android::search did not answer in time"
    show_log
    ;;
esac

wait_for "SELFTEST (stream [0-9]|failed)" 240
status=$?
for line in "SELFTEST stream" "YTDLP_UPDATED" "SELFTEST search-after-update" "yt-dlp update failed"; do
  found=$(grep -E "$line" logcat.txt | tail -1 | sed 's/.*Monkey *([^)]*): //')
  [ -z "$found" ] || echo "::notice title=Android::$found"
done
reason=$(grep -A60 "monkey: /api/stream" logcat.txt | grep "System.err" | sed 's/.*): //' | tr '\n' ' ')
[ -z "$reason" ] || echo "::notice title=Android stream error::${reason:0:300} ... ${reason: -900}"
[ "$status" = 2 ] && emulator_gone

wait_for "SELFTEST (PLAYBACK_OK|failed)" 150
case $? in
  0) grep -E "SELFTEST" logcat.txt | tail -1 | sed 's/.*SELFTEST /::notice title=Android playback::/' ;;
  2) emulator_gone ;;
  *) echo "::warning title=Android playback::no playback: $(last_note)" ;;
esac

timeout 60 adb exec-out screencap -p > screenshot.png || true
grep -q "FATAL EXCEPTION" logcat.txt && fail "the app crashed"
exit 0
