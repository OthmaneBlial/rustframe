#!/usr/bin/env python3
"""Composes the film's music and sound effects and mixes them under the narration.

Everything here is synthesised, so there is nothing to license.
Usage: python3 score.py WORK   (needs WORK/sounds.json from render.mjs and WORK/audio/voice.mp3)
"""
import json, subprocess, sys
from pathlib import Path
import numpy as np

work = Path(sys.argv[1]); R = 48000; rng = np.random.default_rng(7)
film = json.loads((work / 'sounds.json').read_text())
N = int(film['LENGTH'] * R)
BEAT, SLAM, END = .6, 12.12, 50.52            # 100 beats a minute; the cuts fall on this grid.

def times(seconds): return np.arange(int(seconds * R)) / R
def note(name):
    step = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}[name[0]] - ('b' in name)
    return 440 * 2 ** ((step + 12 * (int(name[-1]) + 1) - 69) / 12)
def band(signal, low, high):
    spectrum = np.fft.rfft(signal); f = np.fft.rfftfreq(len(signal), 1 / R)
    return np.fft.irfft(spectrum / np.sqrt(1 + (f / high) ** 6) / np.sqrt(1 + (low / np.maximum(f, 1e-6)) ** 6), len(signal))
def stereo(length=N): return np.zeros((length, 2))
def add(bus, at, signal, gain=1., pan=0.):
    start = int(at * R)
    if start < 0: signal = signal[-start:]; start = 0
    signal = signal[:max(0, len(bus) - start)]
    angle = (pan + 1) * np.pi / 4
    bus[start:start + len(signal)] += np.outer(signal, [np.cos(angle), np.sin(angle)]) * gain * 1.414
def fade(signal, a=.003, b=.02):
    a, b = max(1, int(a * R)), max(1, int(b * R)); signal = signal.copy()
    signal[:a] *= np.linspace(0, 1, a); signal[-b:] *= np.linspace(1, 0, b); return signal

# ---- instruments ------------------------------------------------------------------------------
def steel(f, seconds=2.2, hard=1.):          # a free steel bar, struck
    t = times(seconds); out = np.zeros_like(t)
    for ratio, level, decay in [(1, 1, 1.0), (2.756, .55 * hard, .55), (5.404, .32 * hard, .3), (8.933, .18 * hard, .16), (13.34, .09 * hard, .09)]:
        if f * ratio < 16000: out += level * np.sin(2 * np.pi * f * ratio * t + ratio) * np.exp(-t / (decay * seconds * .33))
    return fade(out, .001, .05)
def felt(f, seconds=2.8):                    # a soft piano-like tone
    t = times(seconds); out = np.zeros_like(t)
    for k in range(1, 9): out += np.sin(2 * np.pi * f * k * np.sqrt(1 + .0004 * k * k) * t) * np.exp(-t * (1.1 + .75 * k)) / k ** 1.75
    return fade(out + .02 * band(rng.standard_normal(len(t)), 200, 1800) * np.exp(-t * 60), .004, .1)
def bass(f, seconds):
    t = times(seconds); out = sum(np.sin(2 * np.pi * f * k * t) / k ** 1.5 * np.exp(-t * k * .8) for k in range(1, 9))
    return fade(np.tanh(out * 1.2), .006, .06)
def strings(f, seconds):
    t = times(seconds); out = np.zeros((len(t), 2))
    for index, cents in enumerate([-9, -4, 0, 5, 10]):
        f1 = f * 2 ** (cents / 1200); vibrato = .0025 * np.sin(2 * np.pi * (4.6 + .3 * index) * t + index)
        phase = 2 * np.pi * np.cumsum(f1 * (1 + vibrato)) / R + index * 1.7
        tone = sum(np.sin(k * phase) / k ** 1.55 for k in range(1, 11) if f1 * k < 6500)
        out += np.outer(tone, [1 - index / 5, .2 + index / 5])
    return out * np.minimum(1, t / .5)[:, None] * np.minimum(1, (seconds - t) / .6)[:, None] * .2
def kick():
    t = times(.42); return fade(np.sin(2 * np.pi * (46 * t + 5.2 * (1 - np.exp(-t * 26)))) * np.exp(-t * 9), .001)
def hat(seconds=.06): t = times(seconds * 3); return fade(band(rng.standard_normal(len(t)), 6500, 15000) * np.exp(-t / seconds * 1.6), .001)
def anvil(f=610):
    t = times(.5); return fade(sum(np.sin(2 * np.pi * f * r * t) * np.exp(-t * d) * a for r, d, a in [(1, 14, 1), (1.51, 18, .7), (2.32, 24, .6), (3.77, 34, .4), (5.9, 48, .25)]), .001)

# ---- effects -------------------------------------------------------------------------------------
def body(f, seconds, weight):                # big steel meeting steel
    t = times(seconds); out = np.zeros_like(t)
    for ratio, level in [(1, 1), (1.47, .7), (2.09, .75), (2.56, .5), (3.39, .5), (4.08, .35), (5.23, .28), (6.8, .2), (8.7, .13)]:
        out += level * np.sin(2 * np.pi * f * ratio * t + ratio * 3) * np.exp(-t * (1.8 + ratio * 1.3) / seconds * 2)
    thump = np.sin(2 * np.pi * (38 * t + 4 * (1 - np.exp(-t * 30)))) * np.exp(-t * 6)
    crack = band(rng.standard_normal(len(t)), 400, 7000) * np.exp(-t * 55)
    return fade(.32 * out + weight * thump + .16 * crack, .0008, .1)
def air(seconds, low, high):
    t = times(seconds); k = t / seconds; noise = rng.standard_normal(len(t))
    shape = np.sin(np.pi * k ** 1.5) ** 2
    return (band(noise, low, high / 3) * (1 - k) + band(noise, low * 2, high) * k) * shape * .5
def tap(f, decay, seconds=.09):
    t = times(seconds); return fade(np.sin(2 * np.pi * f * t) * np.exp(-t * decay) * .5 + band(rng.standard_normal(len(t)), 1200, 9000) * np.exp(-t * decay * 2) * .35, .0006, .01)
effects = {
    'slam': lambda: body(92, 2.6, 1.5), 'beam': lambda: body(148, 1.5, .75), 'clang': lambda: body(330, .9, .15),
    'wrench': lambda: np.concatenate([tap(1900 + 90 * i, 90, .045) for i in range(4)]), 'whoosh': lambda: air(.62, 180, 4200),
    'paper': lambda: air(.4, 900, 9000), 'tick': lambda: tap(1250, 60), 'click': lambda: np.concatenate([tap(2100, 160, .075), tap(1500, 170, .05) * .6]),
    'shut': lambda: body(210, .4, .5), 'pop': lambda: fade(np.sin(2 * np.pi * (320 * times(.13) + 900 * times(.13) ** 2)) * np.exp(-times(.13) * 26), .002),
    'key': lambda: tap(rng.uniform(800, 1150), rng.uniform(90, 130), .06),
}
fx = stereo()
for index, (at, name, volume) in enumerate(film['SOUNDS']):
    lead = .3 if name == 'whoosh' else 0     # A whoosh peaks in its middle, on the move.
    add(fx, at - lead + (.18 if name == 'whoosh' else 0), effects[name](), volume * {'key': .3, 'whoosh': .42, 'slam': .8, 'beam': .5}.get(name, .45), 0 if name in ('slam', 'key') else (-1) ** index * .25)

# ---- score -----------------------------------------------------------------------------------------
chords = {'Dm': ('D2', ['D4', 'F4', 'A4', 'E5']), 'Bb': ('Bb1', ['D4', 'F4', 'Bb4', 'C5']), 'F': ('F2', ['C4', 'F4', 'A4', 'G5']), 'C': ('C2', ['C4', 'E4', 'G4', 'D5']), 'Gm': ('G2', ['D4', 'G4', 'Bb4', 'F5'])}
music, dry = stereo(), stereo()
bar = 4 * BEAT
# A file, alone. The music stops when the tab closes.
for at, name, level in [(.15, 'D4', .5), (.15, 'A3', .35), (1.35, 'F4', .4), (2.55, 'E4', .42), (2.55, 'C4', .3), (3.75, 'A4', .5), (4.95, 'D4', .42), (4.95, 'Bb3', .4), (5.55, 'F4', .35), (6.15, 'A4', .38), (6.75, 'C5', .45), (7.35, 'D5', .5), (7.35, 'F3', .4)]: add(music, at, felt(note(name)), level * .5, .15)
music[int(8.44 * R):int(8.5 * R)] *= np.linspace(1, 0, int(8.5 * R) - int(8.44 * R))[:, None]; music[int(8.5 * R):] = 0
add(music, 9.5, felt(note('D4')), .22); add(music, 10.3, felt(note('C4')), .18)
rise = times(1.35); add(music, SLAM - 1.35, band(rng.standard_normal(len(rise)), 300, 3500) * (rise / 1.35) ** 3, .1)

progression = ['Dm', 'Bb', 'F', 'C', 'Dm', 'Bb', 'Gm', 'C', 'F', 'C', 'Dm', 'Bb', 'F', 'C', 'Gm', 'C', 'F', 'Bb', 'F', 'F']
for index, name in enumerate(progression):
    start, (root, tones) = SLAM + index * bar, chords[name]
    last, calm, late = index >= 18, 2 <= index <= 4, 8 <= index < 16
    pad = .10 if index < 2 else .085 if calm else .12 if index < 8 else .17 if index < 18 else .2
    for voice, tone in enumerate(tones[:3]):
        layer = strings(note(tone), bar + .55); begin = int(start * R); layer = layer[:N - begin]
        music[begin:begin + len(layer)] += layer * pad
        if late and voice == 2 or index >= 16: high = strings(note(tone) * 2, bar + .55)[:N - begin]; music[begin:begin + len(high)] += high * pad * .4
    if last: continue
    for eighth in range(8):
        at = start + eighth * BEAT / 2
        if index < 18 and (not calm or eighth in (0, 3)) and eighth in (0, 3, 4, 6, 7): add(dry, at, bass(note(root), BEAT * (.9 if eighth in (0, 4) else .42)), .3 if eighth == 0 else .22)
        # Struck steel carries the tune: a turning figure that climbs through each chord.
        tone = [0, 2, 1, 3, 2, 1, 3, 2][eighth]
        if not calm or eighth % 2 == 0: add(music, at, steel(note(tones[tone]) * (2 if late and eighth in (3, 6) else 1), 1.5, .5 if calm else .75), (.085 if calm else .12) * (1.15 if eighth % 4 == 0 else .85), (-1) ** eighth * .35)
        if index >= 1 and not calm: add(dry, at + BEAT / 4, hat(.03), .028, .3); add(dry, at, hat(.05 if eighth % 2 else .025), .05, -.2)
    for beat in range(4):
        if not calm or beat == 0: add(dry, start + beat * BEAT, kick(), .5 if beat % 2 == 0 else .4)
        if beat % 2 and index >= 1 and not calm: add(music, start + beat * BEAT, anvil(610 if late else 540), .055, .2)
# The last line: open, on F.
for index, name in enumerate(['F4', 'A4', 'C5', 'F5', 'G5', 'C6']): add(music, END + 4 * BEAT * 2 - .3 + index * .15, steel(note(name), 3.2, .5), .13, (-1) ** index * .3)
add(dry, SLAM + 18 * bar, bass(note('F1') * 2, 3.5), .3); add(dry, SLAM + 18 * bar, kick(), .5)

def room(signal, seconds, level):
    t = times(seconds); size = len(signal) + len(t); out = np.zeros_like(signal)
    for side in (0, 1):
        ir = band(rng.standard_normal(len(t)), 150, 5200) * np.exp(-t * 6.9 / seconds) * np.minimum(1, t / .012)
        ir /= np.sqrt((ir ** 2).sum())
        out[:, side] = np.fft.irfft(np.fft.rfft(signal[:, side], size) * np.fft.rfft(ir, size), size)[:len(signal)]
    return signal + out * level
music = room(music, 2.4, .38) + dry
fx = room(fx, 1.6, .2)
closing = np.ones(N); tail = int(1.6 * R); closing[-tail:] = np.linspace(1, 0, tail) ** 1.5

raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', work / 'audio/voice.mp3', '-af', 'highpass=f=75,equalizer=f=3200:t=q:w=1:g=1.5,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=120', '-ac', '1', '-ar', str(R), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
speech = np.frombuffer(raw, np.float32).astype(float); voice = np.zeros(N); start = int(film['VOICE'] * R); speech = speech[:N - start]; voice[start:start + len(speech)] = speech
voice *= .11 / np.sqrt((voice[np.abs(voice) > .02] ** 2).mean())
# The music steps back while someone is speaking.
loud = np.sqrt(np.maximum(0, np.convolve(voice ** 2, np.ones(4800) / 4800, 'same')))
wanted = np.clip(loud / .03, 0, 1); hold = np.zeros(N); level = 0.
for index in range(0, N, 480):
    target = wanted[index:index + 480].max(); level += (target - level) * (.35 if target > level else .035); hold[index:index + 480] = level
music *= (closing * (1 - .7 * hold))[:, None] * .4
fx *= (closing * (1 - .35 * hold))[:, None] * .65
mix = music + fx + voice[:, None]
def level(x): return round(20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9), 1)
print('rms dB  music', level(music), ' effects', level(fx), ' voice', level(voice))
speaking = hold > .8
print('while speaking: voice over music+effects by', round(level(voice[speaking]) - level((music + fx)[speaking]), 1), 'dB')
raw = np.clip(mix, -4, 4).astype(np.float32).tobytes()
measure = subprocess.run(['ffmpeg', '-hide_banner', '-f', 'f32le', '-ar', str(R), '-ac', '2', '-i', '-', '-af', 'loudnorm=I=-15:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'], input=raw, capture_output=True, check=True).stderr.decode()
found = json.loads(measure[measure.rindex('{'):measure.rindex('}') + 1])
gain = -15 - float(found['input_i'])
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(R), '-ac', '2', '-i', '-', '-af', f'volume={gain}dB,aresample=192000,alimiter=limit=0.82:level=false:attack=3:release=60,aresample={R}', work / 'mix.wav'], input=raw, check=True)
for start, end in [(0, 8.4), (12.2, 16), (16.9, 24), (31, 36), (36, 41), (44, 49), (50.6, 58)]:
    part = slice(int(start * R), int(end * R)); print(start, end, 'music', level(music[part]), 'effects', level(fx[part]), 'voice', level(voice[part]))
print('gain', round(gain, 1), 'dB from', found['input_i'], 'LUFS')
