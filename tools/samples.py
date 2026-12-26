"""Build the instrument recordings in src/recordings from the files fetch-samples.sh downloads.

Usage: python3 tools/samples.py <download folder> [--check]
Needs numpy, and ffmpeg with libmp3lame. --check only prints the pitches it hears.
Set LOOM_RECORDINGS to write somewhere else.

Each pitched recording is retuned to an exact note and named after it (MIDI number: 60 is
middle C), so the site only has to pick the nearest file and shift it. An "s" after the
number marks a short, plucked or tongued note.
"""

import glob
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np

SR = 44100
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.environ.get("LOOM_RECORDINGS") or os.path.join(HERE, "..", "src", "recordings")
STEPS = {"C": 0, "C#": 1, "D": 2, "D#": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "G#": 8, "A": 9, "A#": 10, "B": 11}

# folder: (instrument, suffix, seconds kept, fade out, loudness, lowest and highest note)
PITCHED = {
    "harp": ("harp", "", 2.4, 0.8, 0.13, 43, 81),
    "kalimba": ("kalimba", "", 1.6, 0.6, 0.15, 55, 91),
    "box": ("box", "", 2.4, 0.9, 0.10, 67, 103),
    "cello": ("cello", "", 2.2, 0.8, 0.15, 43, 79),
    "cello-short": ("cello", "s", 1.3, 0.5, 0.13, 43, 79),
    "flute": ("flute", "", 1.7, 0.6, 0.13, 55, 91),
    "flute-short": ("flute", "s", 0.6, 0.2, 0.12, 55, 91),
}

# Bowed and blown notes start slowly. Begin them once they are this loud, so they answer the hand.
SLOW = {"cello": 0.3, "flute": 0.3}

# Low to high. Each has two takes.
DRUMS = ["BDrumNew_hit_v5", "HDrumL_Hit_v3", "HDrumS_Hit_v3", "Tumba_HitN_v3", "Conga_HitN_v3", "Quinto_HitN_v3",
         "Darbuka_1_hit_vl2", "Darbuka_2_hit_vl2", "Darbuka_3_hit_vl2", "Darbuka_4_hit_vl2", "Darbuka_5_hit_vl2"]


def load(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)


def onset(x, level=0.05):
    """Where the note starts: just before it first gets loud."""
    return max(0, int(np.argmax(abs(x) > level * abs(x).max())) - 90)


def midi(hz):
    return 69 + 12 * np.log2(hz / 440)


def hertz(note):
    return 440 * 2 ** ((note - 69) / 12)


def spectrum(x):
    n = 1 << 18
    return abs(np.fft.rfft(x * np.hanning(len(x)), n)), SR / n


def peak_near(x, note, reach=1.0):
    """The strongest frequency within `reach` semitones of a note, and how strong it is."""
    mag, step = spectrum(x)
    a, b = int(hertz(note - reach) / step), int(hertz(note + reach) / step) + 1
    k = a + int(np.argmax(mag[a:b]))
    p, q, r = np.log(mag[k - 1:k + 2] + 1e-12)
    return (k + 0.5 * (p - r) / (p - 2 * q + r)) * step, mag[k] / mag.max()


def average_pitch(x, note):
    """The pitch an ear settles on. Vibrato has no single peak, so weigh everything within a semitone."""
    mag, step = spectrum(x[int(SR * 0.1):int(SR * 1.3)])
    a, b = int(hertz(note - 0.9) / step), int(hertz(note + 0.9) / step) + 1
    power = mag[a:b] ** 2
    return (power * np.arange(a, b)).sum() / power.sum() * step


def loudness(x):
    """RMS of the loudest 0.3 s."""
    n = min(len(x), int(SR * 0.3))
    total = np.concatenate([[0], np.cumsum(x ** 2)])
    return np.sqrt((total[n:] - total[:-n]).max() / n)


def fade(x, seconds):
    n = min(len(x), int(SR * seconds))
    x = x.copy()
    x[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    return x


def save(folder, name, x, rate="64k"):
    os.makedirs(os.path.join(OUT, folder), exist_ok=True)
    path = os.path.join(OUT, folder, name + ".mp3")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
                    "-c:a", "libmp3lame", "-b:a", rate, path], input=x.astype(np.float32).tobytes(), check=True)
    return os.path.getsize(path)


def written(path):
    """The note in the file name. Libraries disagree about octaves, so listen() checks it."""
    name, octave = re.search(r"_([A-G]#?)(\d)[_.]", os.path.basename(path)).groups()
    return 12 * (int(octave) + 1) + STEPS[name]


def listen(path):
    x = load(path)
    x = x[onset(x):]
    body = x[int(SR * 0.06):int(SR * 0.9)]
    note = written(path)
    found = [(o, *peak_near(body, note + o)) for o in (-12, 0, 12, 24) if note + o > 20]
    return x, note, found


def sounding(folder, note, found):
    """The note it really sounds, and its exact pitch. These libraries write notes an octave low."""
    octave, hz, _ = max((f for f in found if f[0] in (0, 12)), key=lambda f: f[2]) if folder == "kalimba" else next(f for f in found if f[0] == 12)
    return note + octave, hz


def spaced(notes, low, high, gap=3):
    """Enough notes that none is shifted far, and no more."""
    kept = []
    for n in sorted(notes):
        if low - gap <= n <= high + gap and (not kept or n - kept[-1] >= gap):
            kept.append(n)
    return kept


def level_to(x, target):
    x = x * target / loudness(x)
    return x * min(1, 0.7 / abs(x).max())


def build(folder, heard):
    part, suffix, seconds, tail, level, low, high = PITCHED[folder]
    notes = {}
    for x, written_as, found in heard:
        note, hz = sounding(folder, written_as, found)
        notes.setdefault(note, (x, hz))
    size, off = 0, []
    chosen = spaced(notes, low, high)
    for note in chosen:
        x, hz = notes[note]
        if folder in SLOW:
            x = x[onset(x, SLOW[folder]):]
            x[:900] *= np.linspace(0, 1, 900)
            hz = average_pitch(x, midi(hz))
        rate = hertz(note) / hz
        length = min(int(SR * seconds), int(len(x) / rate) - 1)
        tuned = np.interp(np.arange(length) * rate, np.arange(len(x)), x)
        size += save(part, f"{note}{suffix}", level_to(fade(tuned, tail), level))
        out = load(os.path.join(OUT, part, f"{note}{suffix}.mp3"))
        out = out[onset(out):]
        off.append(1200 * np.log2(average_pitch(out, note) / hertz(note)))
    print(f"{folder}: {chosen}, {size // 1024} KB, out of tune by at most {max(map(abs, off)):.0f} cents")


def build_drums(source):
    size = 0
    for k, name in enumerate(DRUMS):
        for take, path in enumerate(sorted(glob.glob(f"{source}/drums/{name}_rr*.wav"))):
            x = load(path)
            x = fade(x[onset(x, 0.08):][:int(SR * 0.8)], 0.35)
            size += save("drums", f"{k}{'ab'[take]}", level_to(x, 0.16))
            if take == 0:
                mag, step = spectrum(x)
                print(f"  drum {k:2d} {name:20s} brightness {(mag * np.arange(len(mag))).sum() / mag.sum() * step:5.0f} Hz, "
                      f"lowest strong {np.argmax(mag > 0.5 * mag.max()) * step:4.0f} Hz, peak {abs(level_to(x, .16)).max():.2f}")
    print(f"drums: {len(DRUMS)} sounds, {size // 1024} KB")


def main():
    source, check = sys.argv[1], "--check" in sys.argv
    with ThreadPoolExecutor(6) as pool:
        for folder in PITCHED:
            heard = sorted(pool.map(listen, sorted(glob.glob(f"{source}/{folder}/*.wav"))), key=lambda h: h[1])
            if not check:
                build(folder, heard)
                continue
            print(folder)
            for x, note, found in heard:
                cells = "  ".join(f"{o:+3d}: {midi(hz) - note - o:+.2f} {power:4.2f}" for o, hz, power in found)
                print(f"  {note:3d} {cells}   {len(x) / SR:.1f}s")
    if not check:
        build_drums(source)


if __name__ == "__main__":
    main()
