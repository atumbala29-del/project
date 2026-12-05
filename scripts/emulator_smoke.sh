#!/usr/bin/env bash
set -euo pipefail
PACKAGE="com.chessvision.mobile.v244"
MAIN="com.chessvision.mobile.v23.MainActivity"
APK="app/build/outputs/apk/debug/app-debug.apk"
LOG="/tmp/chessvision-v236-emulator.log"
TMP="$LOG.next"
DIAG="$LOG.adb-errors"
: > "$LOG"
: > "$DIAG"

# Keep the last complete log when adb momentarily disconnects or returns 255.
# A filtered dump avoids transferring the entire boot log on every poll.
capture_log() {
  if timeout 20s adb logcat -b main -b system -b crash -d -v brief \
      ChessVision:V AndroidRuntime:E chromium:E libc:F DEBUG:F '*:S' >"$TMP" 2>>"$DIAG"; then
    mv "$TMP" "$LOG"
    return 0
  fi
  if [ -s "$TMP" ]; then
    cat "$TMP" >> "$LOG"
  fi
  rm -f "$TMP"
  return 1
}
finish() {
  rc=$?
  trap - EXIT
  capture_log || true
  if [ "$rc" -ne 0 ]; then
    echo "Smoke test failed (exit $rc); latest application logs:"
    tail -150 "$LOG" || true
    echo "ADB transport errors:"
    tail -50 "$DIAG" || true
    timeout 10s adb devices -l || true
  fi
  exit "$rc"
}
trap finish EXIT

retry_adb() {
  local i
  for i in $(seq 1 6); do
    if timeout 45s adb "$@"; then return 0; fi
    echo "ADB command failed (attempt $i/6): $*" >&2
    sleep 3
  done
  return 1
}
# A boot-completed property is not proof that PackageManager is responsive.
retry_adb wait-for-device
retry_adb shell pm path android
retry_adb install /tmp/chessvision-emulator-debug.apk
retry_adb install -r "$APK"
retry_adb shell pm path "$PACKAGE"
(cd "$(dirname "$APK")" && sha256sum -c SHA256SUMS.txt)
retry_adb shell am force-stop "$PACKAGE"
retry_adb logcat -b main -b system -b crash -c
retry_adb shell am start -W -n "$PACKAGE/$MAIN" --ez CV_SELF_TEST true

ready=0
successful_dumps=0
for attempt in $(seq 1 100); do
  if ! capture_log; then
    echo "ADB logcat temporarily unavailable (poll $attempt); retrying."
    sleep 2
    continue
  fi
  successful_dumps=$((successful_dumps+1))
  if grep -q 'CV_UCI_SELFTEST_FAIL' "$LOG"; then
    echo "Stockfish UCI failed"; exit 1
  fi
  if grep -Eq 'FATAL EXCEPTION|ClassNotFoundException|VerifyError|Startup failure' "$LOG"; then
    echo "Android runtime failure detected"; exit 1
  fi
  if grep -q 'CV_UCI_SELFTEST_PASS' "$LOG" &&
     grep -q 'CV_GRADE_NATIVE_SELFTEST_PASS' "$LOG" &&
     grep -q 'CV_HINT_NATIVE_SELFTEST_PASS' "$LOG" &&
     grep -q 'CV_UI_LOAD_COMPLETE' "$LOG" &&
     grep -q 'CV_ENGINE_MANAGER="function"' "$LOG" &&
     grep -q 'CV_UI_V239_SETTINGS_PASS=true' "$LOG"; then
    ready=1; break
  fi
  sleep 2
done
if [ "$ready" -ne 1 ]; then
  echo "Timeout: UI + Stockfish UCI readiness not proven ($successful_dumps successful log dumps)"
  exit 1
fi
if ! retry_adb shell pidof "$PACKAGE"; then
  echo "Android app process is not alive"; exit 1
fi
echo "PASS: V2.3.9 UI/settings, MainActivity, WebView, Stockfish UCI handshake and bestmove"
