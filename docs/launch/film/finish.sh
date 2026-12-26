#!/usr/bin/env bash
# Joins picture and sound, and writes the captions from the narration's word times.
# Usage: finish.sh WORK OUTPUT_DIRECTORY
set -euo pipefail
work=$1 out=$2
python3 - "$work" "$out" <<'P'
import json, sys
words = json.load(open(f'{sys.argv[1]}/audio/words.json')); late = .7
lines, line = [], []
for index, (word, start, end) in enumerate(words):
    line.append((word, start, end))
    if word[-1] in '.,' and (word[-1] == '.' or len(' '.join(w for w, *_ in line)) > 24) or len(' '.join(w for w, *_ in line)) > 44: lines.append(line); line = []
if line: lines.append(line)
stamp = lambda s: f'{int(s // 3600):02}:{int(s // 60 % 60):02}:{int(s % 60):02},{int(s * 1000 % 1000):03}'
with open(f'{sys.argv[2]}/film.srt', 'w') as f:
    for n, line in enumerate(lines, 1):
        until = min(line[-1][2] + .4, lines[n][0][1] - .02) if n < len(lines) else line[-1][2] + .8
        f.write(f"{n}\n{stamp(line[0][1] + late)} --> {stamp(until + late)}\n{' '.join(w for w, *_ in line)}\n\n")
P
ffmpeg -v error -y -i "$work/picture.mp4" -i "$work/mix.wav" -c:v libx264 -preset slow -crf 20 -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 192k -shortest -movflags +faststart -metadata title="RustFrame: any HTML file, a real desktop app" "$out/film.mp4"
