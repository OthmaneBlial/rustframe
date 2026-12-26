#!/usr/bin/env bash
# Takes the real screenshots and the raw recording used by the README and site. macOS only.
# usage: scripts/capture_media.sh path/to/rustframe output-folder
set -euo pipefail

cli="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
mkdir -p "$2"
out="$(cd "$2" && pwd)"
examples="$(cd "$(dirname "${BASH_SOURCE[0]}")/../examples/html" && pwd)"
work="$(mktemp -d)"
trap 'pkill -f rustframe-player || true; rm -rf "$work"' EXIT

cat > "$work/window.swift" <<'SWIFT'
import CoreGraphics
let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
for window in list where (window["kCGWindowOwnerName"] as? String ?? "").contains("rustframe") && (window["kCGWindowLayer"] as? Int) == 0 {
    print(window["kCGWindowNumber"] as? Int ?? 0)
    break
}
SWIFT
swiftc "$work/window.swift" -o "$work/window"

snap() { # name
  local id=""
  for _ in $(seq 40); do id="$("$work/window")"; [[ -n "$id" ]] && break; sleep 0.5; done
  [[ -n "$id" ]] || { echo "no window for $1" >&2; exit 1; }
  sleep 3
  screencapture -x -o -l"$id" "$out/$1.png"
  pkill -f rustframe-player || true
  sleep 1
}

# Every picture shows the unmodified example plus records added through its own functions.
prepare() { # name script
  python3 - "$examples/$1.html" "$work/$1.html" "$2" <<'PY'
import sys
source, target, script = sys.argv[1:]
html = open(source).read()
open(target, "w").write(html.replace("</body>", f"<script>addEventListener('load', async () => {{ {script} }});</script></body>"))
PY
}
prepare sift "document.getElementById('sample').click(); document.getElementById('query').value = 'amount>300'; apply(); document.getElementById('by').value = '2'; drawGroups();"
prepare recall "await seed(); turn();"
prepare marginalia "document.getElementById('sample').click(); await new Promise(done => setTimeout(done, 500)); for (const [quote, body] of [['A line without a reason is only decoration.', 'True of code comments too.'], ['The margin is there for the argument', 'Adler said this in 1940. Check.']]) notes.push(await db.insert('notes', { document: current.uri, quote, body })); drawPage();"
prepare daylog "const start = midnight(Date.now(), -1); for (const [project, note, from, to] of [['Harbor site', 'Navigation copy', 8.5, 10.2], ['Email', '', 10.2, 10.6], ['Harbor site', 'Review with Ana', 11, 12.4], ['Bookkeeping', 'Q4 invoices', 13.5, 15], ['Harbor site', 'Fix booking form', 15.2, 17.8]]) await db.insert('entries', { project, note, start: start + from * 36e5, stop: start + to * 36e5 }); day = start; await refresh();"
prepare pocket "for (const [date, cents, place, category] of [[2, 6240, 'Market hall', 'Groceries'], [3, 320, 'Kiosk', 'Coffee'], [5, 1850, 'Cinema Rex', 'Going out'], [8, 4785, 'Market hall', 'Groceries'], [9, 340, 'Kiosk', 'Coffee'], [12, 7900, 'Rail pass', 'Transport'], [14, 2600, 'Bistro Nord', 'Going out'], [17, 5520, 'Market hall', 'Groceries'], [21, 9400, 'Gifts', 'Family'], [24, 3850, 'Bakery', 'Groceries']]) await db.insert('spending', { day: month + '-' + String(date).padStart(2, '0'), cents, place, category }); await db.insert('limits', { category: 'Groceries', cents: 20000 }); await db.insert('limits', { category: 'Going out', cents: 8000 }); await refresh();"

for name in sift recall marginalia daylog pocket; do
  "$cli" run "$work/$name.html" --yes --data-dir "$work/$name-data" > "$out/$name.log" 2>&1 &
  snap "$name"
done

"$cli" run "$examples/marginalia.html" --data-dir "$work/sheet-data" > "$out/sheet.log" 2>&1 &
snap sheet

# The recording: a real terminal, the real sheet, the real app.
cp "$work/sift.html" "$work/app.html"
mkdir -p "$work/bin"
ln -s "$cli" "$work/bin/rustframe"
ln -s "$(dirname "$cli")/rustframe-player" "$work/bin/rustframe-player"
cat > "$work/demo.command" <<DEMO
#!/bin/bash
export PATH="$work/bin:\$PATH" HOME="$work"
cd "$work"
clear
sleep 3
printf '\$ '
for letter in r u s t f r a m e ' ' r u n ' ' a p p . h t m l; do printf '%s' "\$letter"; sleep 0.08; done
sleep 0.6; printf '\n'
rustframe run app.html --data-dir "$work/demo-data"
sleep 60
DEMO
chmod +x "$work/demo.command"
open -a Terminal "$work/demo.command"
screencapture -v -V 24 "$out/demo.mov" &
recording=$!
for _ in $(seq 40); do [[ -n "$("$work/window")" ]] && break; sleep 0.5; done
sleep 4
osascript -e 'tell application "System Events" to keystroke return' || echo "could not press Return" >&2
wait "$recording" || true
screencapture -x "$out/desktop.png"
ls -la "$out"
