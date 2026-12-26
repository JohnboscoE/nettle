"""Soft ambient bed, synthesised from scratch (no samples, no licences): slow pad chords plus a sparse, quiet
felt-piano-like arpeggio. Writes music_raw.wav (44.1 kHz stereo). Usage: python music.py [seconds]"""
import sys, wave
import numpy as np

SR = 44100
DUR = float(sys.argv[1]) if len(sys.argv) > 1 else 200.0
n = int(SR * DUR)
t = np.arange(n) / SR
L = np.zeros(n); R = np.zeros(n)
hz = lambda m: 440.0 * 2 ** ((m - 69) / 12)

# C major, slow: Cmaj9, Am9, Fmaj9, Gsus2 (MIDI notes), 8 s each, 2.5 s crossfades
chords = [[48, 55, 59, 62, 64], [45, 52, 55, 59, 60], [41, 48, 52, 55, 57], [43, 50, 55, 57, 62]]
BAR = 8.0
XF = 2.5
rng = np.random.default_rng(7)

def env_seg(start, length):
    e = np.zeros(n)
    a, b = int(start * SR), min(n, int((start + length + XF) * SR))
    if a >= n: return e
    tt = (np.arange(b - a) / SR)
    up = np.clip(tt / XF, 0, 1)
    down = np.clip((start + length + XF - (tt + start)) / XF, 0, 1)
    e[a:b] = np.sin(np.pi / 2 * np.minimum(up, down)) ** 2
    return e

k = 0
start = 0.0
while start < DUR:
    ch = chords[k % len(chords)]
    e = env_seg(start - XF / 2 if start > 0 else 0, BAR)
    idx = e > 0
    for j, m in enumerate(ch):
        f = hz(m)
        for det, pan in ((-0.0018, 0.3), (0.0018, 0.7)):
            ph = rng.uniform(0, 2 * np.pi)
            s = np.sin(2 * np.pi * f * (1 + det) * t[idx] + ph) + 0.18 * np.sin(4 * np.pi * f * (1 + det) * t[idx] + ph)
            amp = (0.06 if m < 50 else 0.045) * e[idx]
            L[idx] += s * amp * (1 - pan) * 2 * 0.5
            R[idx] += s * amp * pan * 2 * 0.5
    # sparse arpeggio: 4 notes per bar, an octave up, soft pluck
    for q, m in enumerate([ch[2] + 12, ch[3] + 12, ch[4] + 12, ch[3] + 12]):
        if rng.random() < 0.25: continue
        t0 = start + q * 2.0 + 0.4
        a = int(t0 * SR); b = min(n, a + int(3.5 * SR))
        if a >= n: break
        tt = np.arange(b - a) / SR
        f = hz(m)
        s = (np.sin(2 * np.pi * f * tt) + 0.3 * np.sin(4 * np.pi * f * tt) * np.exp(-tt * 3)) * np.exp(-tt * 1.6) * np.minimum(1, tt / 0.012)
        pan = 0.35 + 0.3 * rng.random()
        L[a:b] += s * 0.035 * (1 - pan) * 2; R[a:b] += s * 0.035 * pan * 2
    start += BAR; k += 1

# gentle low-pass via moving average (softens the 2nd harmonics), master fade in/out
ker = np.ones(6) / 6
L = np.convolve(L, ker, mode="same"); R = np.convolve(R, ker, mode="same")
fade = np.minimum(1, np.minimum(t / 3.0, (DUR - t) / 4.0))
L *= fade; R *= fade
peak = max(np.abs(L).max(), np.abs(R).max())
st = (np.stack([L, R], axis=1) / peak * 0.8 * 32767).astype(np.int16)
with wave.open("music_raw.wav", "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(st.tobytes())
print(f"music_raw.wav {DUR:.0f}s")
