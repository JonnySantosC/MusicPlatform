#!/usr/bin/env bash
# Run by CI on an Android emulator: the app must start, serve itself and, when
# YouTube allows the CI machine, search and play.
set -u
APK="$(ls app/build/outputs/apk/debug/*x86_64*.apk)"
adb install -r "$APK" || exit 1
adb shell pm grant com.aura.music android.permission.POST_NOTIFICATIONS || true
adb logcat -c
adb shell am start -W -n com.aura.music/.MainActivity --ez selftest true || exit 1

wait_for() { # pattern, seconds
  for _ in $(seq 1 "$2"); do
    adb logcat -d -s Aura:* chromium:* AndroidRuntime:E | grep -E "$1" && return 0
    sleep 1
  done
  return 1
}

fail() {
  adb logcat -d -s Aura:* AndroidRuntime:E | tail -60
  echo "::error title=Android::$1"
  exit 1
}

wait_for "APP_READY" 120 >/dev/null || fail "the app did not start"
echo "::notice title=Android::app installed, started and loaded"

if wait_for "SELFTEST search" 150 >/dev/null; then
  result=$(adb logcat -d -s Aura:* | grep -E "SELFTEST search" | tail -1 | sed 's/.*SELFTEST //')
  version=$(adb logcat -d -s Aura:* | grep -E "YTDLP_READY" | tail -1 | sed 's/.*YTDLP_READY //')
  echo "::notice title=Android yt-dlp::version $version, $result"
else
  echo "::warning title=Android::search did not answer in time"
  adb logcat -d -s Aura:* AndroidRuntime:E | tail -30
fi

if wait_for "SELFTEST (PLAYBACK_OK|failed)" 150 >/dev/null; then
  adb logcat -d -s Aura:* | grep -E "SELFTEST" | tail -1 | sed 's/.*SELFTEST /::notice title=Android playback::/'
else
  last=$(adb logcat -d -s Aura:* | grep -E "SELFTEST|aura:" | tail -1 | sed 's/.*Aura *: //')
  echo "::warning title=Android playback::no playback: $last"
fi

adb exec-out screencap -p > screenshot.png || true
crashes=$(adb logcat -d -s AndroidRuntime:E | grep -c "FATAL EXCEPTION" || true)
[ "$crashes" = "0" ] || fail "the app crashed"
