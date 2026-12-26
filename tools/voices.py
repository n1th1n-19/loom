"""Build the recordings of people in src/recordings from the files fetch-samples.sh downloads.

Usage: python3 tools/voices.py <download folder>
Needs numpy, and ffmpeg with libmp3lame.

The choir is made of three VocalSet singers on each note, retuned and layered. The body
sounds and the hum are only trimmed.
"""

import glob
import os
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np

from samples import SR, average_pitch, fade, hertz, load, midi, onset, save

SCALE = [43 + octave * 12 + step for octave in range(4) for step in (0, 3, 5, 7, 10)][:16]
BODY = {
    "stomp0": "stomp_l_vl2_rr1", "stomp1": "stomp_l_vl2_rr2",
    "chest0": "chestthump_l_vl2_rr1", "chest1": "chestthump_l_vl2_rr2",
    "clap0": "handclap_vl2_rr1", "clap1": "handclap_vl2_rr2",
    "snap0": "snap_l_rr1", "snap1": "snap_r_rr1",
    "pop0": "cheek_lout_rr1", "pop1": "cheek_lin_rr1",
}


def sung_pitch(x, low, high):
    """Pitch by autocorrelation, and how steady it is (1 is a perfect tone)."""
    x = x - x.mean()
    n = len(x)
    window = np.hanning(n)

    def correlate(v):
        return np.fft.irfft(abs(np.fft.rfft(v, 2 * n)) ** 2)[:n]

    ac, wc = correlate(x * window), correlate(window)
    ac = ac / ac[0] / np.maximum(wc / wc[0], 0.05)
    a, b = int(SR / high), int(SR / low)
    top = ac[a:b].max()
    for d in range(a, b):
        if ac[d] > 0.93 * top and ac[d] >= ac[d - 1] and ac[d] >= ac[d + 1]:
            p, q, r = ac[d - 1:d + 2]
            return SR / (d + 0.5 * (p - r) / (p - 2 * q + r)), top
    return 0, 0


def phrases(x):
    """Stretches of sound longer than about a second, as (start, end)."""
    hop = 441
    power = np.array([np.sqrt((x[i:i + hop] ** 2).mean()) for i in range(0, len(x) - hop, hop)])
    on = list(power > 0.06 * power.max()) + [False] * 12
    out, start, last = [], None, 0
    for i, sounding in enumerate(on):
        if sounding:
            start = i if start is None else start
            last = i
        elif start is not None and i - last > 8:
            if last - start > 110:
                out.append((start * hop, last * hop))
            start = None
    return out


def singers(path):
    singer = os.path.basename(path).split("_")[0]
    x = load(path)
    low, high = (180, 900) if singer[0] == "f" else (75, 560)
    notes = []
    for a, b in phrases(x):
        heard = [sung_pitch(x[a + int(SR * t):a + int(SR * t) + 8192], low, high) for t in (0.4, 0.7, 1.0)]
        if not all(hz for hz, _ in heard):
            continue
        middle = np.median([hz for hz, _ in heard])
        wobble = max(abs(12 * np.log2(hz / middle)) for hz, _ in heard)
        if wobble < 0.35 and min(sure for _, sure in heard) > 0.85:
            notes.append((singer, middle, x[max(0, a - 300):min(b, a + int(SR * 3.2))]))
    return notes


def main():
    source = sys.argv[1]
    with ThreadPoolExecutor(6) as pool:
        sung = [n for notes in pool.map(singers, sorted(glob.glob(f"{source}/voices/*long_straight*.wav"))) for n in notes]
    for note in SCALE:
        target, chosen = hertz(note), []
        for s in sorted(sung, key=lambda s: abs(np.log2(target / s[1]))):
            if s[0] not in [c[0] for c in chosen]:
                chosen.append(s)
        length = int(SR * 1.7)
        mix = np.zeros(length)
        for k, (_, hz, x) in enumerate(chosen[:3]):
            hz = average_pitch(x, midi(hz))
            rate = target / hz * 2 ** ([0, 4, -4][k] / 1200)
            y = np.interp(np.arange(length) * rate, np.arange(len(x)), x, right=0)
            y /= np.sqrt((y[:SR] ** 2).mean())
            late = k * 500
            mix[late:] += y[:length - late] * [1, 0.7, 0.6][k]
        mix = fade(mix, 0.6)
        heard = average_pitch(mix, note)
        print(note, [c[0] for c in chosen[:3]], f"{1200 * np.log2(heard / target):+.0f} cents")
        save("choir", str(note), mix / abs(mix).max() * 0.8)
    for name, file in BODY.items():
        x = load(f"{source}/voices/{file}.wav")
        x = fade(x[onset(x, 0.04):][:int(SR * 0.5)], 0.2)
        save("body", name, x / abs(x).max() * 0.8, "80k")
    x = load(f"{source}/voices/Woman_humming_a_nondescript_tune.wav")
    start = max(0, phrases(x)[3][0] - 400)
    x = fade(x[start:start + int(SR * 5.5)], 0.7)
    save("hum", "hum", x / abs(x).max() * 0.8)


if __name__ == "__main__":
    main()
