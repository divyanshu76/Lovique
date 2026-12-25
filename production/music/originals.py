"""
LOVIQUE's own three songs, made here from arithmetic.

    python production/music/originals.py        needs numpy, scipy and ffmpeg

Nothing is sampled, downloaded or borrowed. The melodies were written for this
site and the instruments are sums of sine waves, plucked strings and shaped
noise, so there is nobody to ask before they are played or put in a video.
"""
import os, subprocess, sys, tempfile, wave
from multiprocessing import Pool
import numpy as np
from scipy.signal import butter, fftconvolve, lfilter, sosfilt

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "public", "music")
SR = 48000
hz = lambda m: 440 * 2 ** ((m - 69) / 12)

def filt(x, kind, f, order=2):
    return sosfilt(butter(order, np.array(f) / (SR / 2), kind, output="sos"), x)

class Song:
    def __init__(self, seconds, seed):
        self.n = int(seconds * SR)
        self.dry = np.zeros((2, self.n + SR * 9))
        self.wet = np.zeros_like(self.dry)
        self.rng = np.random.default_rng(seed)
    def add(self, s, at, gain=1.0, pan=0.0, wet=0.3):
        i = max(0, int((at + self.rng.uniform(-0.007, 0.009)) * SR))
        s = np.atleast_2d(s)
        if len(s) == 1:
            a = (pan + 1) * np.pi / 4
            s = np.vstack([s[0] * np.cos(a), s[0] * np.sin(a)]) * 1.2
        j = min(self.dry.shape[1], i + s.shape[1])
        self.dry[:, i:j] += s[:, : j - i] * gain
        self.wet[:, i:j] += s[:, : j - i] * gain * wet

    # --- instruments ---------------------------------------------------------
    def felt(self, m, dur, vel):
        """A piano with felt between the hammer and the string."""
        f = hz(m); n = int(min(7.0, dur + 2.4) * SR); t = np.arange(n) / SR; out = np.zeros(n)
        for k in range(1, 12):
            fk = f * k * np.sqrt(1 + 0.00035 * k * k)
            if fk > 9000: break
            amp = vel * np.exp(-(k - 1) * (1.05 - 0.45 * vel)) / k ** 0.3
            life = 3.4 * (220 / f) ** 0.45 / (1 + 0.42 * (k - 1))
            for det in (-0.14, 0.16):
                out += 0.5 * amp * np.sin(2 * np.pi * (fk + det * k ** 0.5) * t + self.rng.uniform(0, 0.6)) * np.exp(-t / life)
        k = int(0.05 * SR)
        out[:k] += filt(self.rng.normal(0, 1, k), "lowpass", 700) * np.exp(-np.arange(k) / SR / 0.009) * 0.09 * vel
        out *= 1 - np.exp(-t / 0.004)
        late = t > dur + 0.5
        out[late] *= np.exp(-(t[late] - dur - 0.5) / 0.45)
        return out

    def santoor(self, m, vel):
        """Struck strings, three to a note, that shimmer against each other."""
        f = hz(m); t = np.arange(int(2.6 * SR)) / SR; out = np.zeros(len(t))
        for cents in (-4, 0, 5):
            ff = f * 2 ** (cents / 1200)
            for r, a, d in ((1, 1, 1.0), (2.002, .42, .62), (3.01, .24, .4), (4.03, .12, .26), (5.4, .06, .1)):
                if ff * r < 11000: out += a * np.sin(2 * np.pi * ff * r * t + self.rng.uniform(0, 6)) * np.exp(-t / d) / 3
        return vel * out * (1 - np.exp(-t / 0.0012))

    def pluck(self, m, dur, vel, bright=0.5):
        """A long-necked string, plucked: a burst of noise going round a loop."""
        f = hz(m); n = int(min(5.0, dur + 2.2) * SR); size = SR / f - 0.5; whole = int(size); part = size - whole
        burst = np.zeros(n); burst[:whole] = filt(self.rng.uniform(-1, 1, whole), "lowpass", 1500 + 5000 * bright)
        keep = 0.996 - 0.0016 * max(0, (m - 55) / 12)
        a = np.zeros(whole + 3); a[0] = 1
        for i, w in ((0, (1 - part) / 2), (1, 0.5), (2, part / 2)): a[whole + i] -= keep * w
        s = lfilter([1.0], a, burst)
        s = np.tanh(s * 1.6) * 0.62
        t = np.arange(n) / SR
        return vel * s * np.where(t > dur + .3, np.exp(-(t - dur - .3) / .5), 1)

    def bansuri(self, notes, vel):
        """A bamboo flute, in one breath: (start, note, length) in seconds."""
        end = max(s + d for s, _, d in notes); n = int((end + 0.5) * SR); t = np.arange(n) / SR
        pitch = np.full(n, float(notes[0][1])); loud = np.zeros(n)
        for s, m, d in notes:
            i, j = int(s * SR), min(n, int((s + d) * SR))
            pitch[i:] = m
            u = np.arange(j - i) / SR
            loud[i:j] = np.minimum(1, 0.35 + u / 0.09) * (0.86 + 0.14 * np.sin(np.pi * np.clip(u / d, 0, 1))) * np.minimum(1, (d - u) / 0.07 * 0.5 + 0.5)
        # The notes are slid into and not stepped between.
        ease = lambda x, ms: lfilter([1 - np.exp(-1 / (ms * SR / 1000))], [1, -np.exp(-1 / (ms * SR / 1000))], x - x[0]) + x[0]
        pitch = ease(ease(pitch, 16), 16); loud = ease(ease(loud, 22), 22)
        held = np.zeros(n)
        for s, _, d in notes:
            i, j = int(s * SR), min(n, int((s + d) * SR)); held[i:j] = np.clip((np.arange(j - i) / SR - 0.35) / 0.5, 0, 1)
        ph = 2 * np.pi * np.cumsum(hz(pitch + 0.16 * ease(held, 40) * np.sin(2 * np.pi * 5.1 * t))) / SR
        tone = np.sin(ph) + 0.24 * np.sin(2 * ph + .4) + 0.1 * np.sin(3 * ph) + 0.03 * np.sin(4 * ph)
        breath = filt(self.rng.normal(0, 1, n), "bandpass", [900, 5200]) * 0.05
        return vel * loud * (tone + breath)

    def strings(self, m, dur, vel, bright=1500, attack=1.0):
        """Three players on one note who do not quite agree."""
        f = hz(m); n = int((dur + 1.8) * SR); t = np.arange(n) / SR; out = np.zeros((2, n))
        for i in range(6):
            vib = 0.0016 * np.sin(2 * np.pi * self.rng.uniform(4.6, 5.6) * t + self.rng.uniform(0, 6)) * np.clip(t / 1.2, 0, 1)
            ph = 2 * np.pi * np.cumsum(f * 2 ** (self.rng.uniform(-6, 6) / 1200) * (1 + vib)) / SR + self.rng.uniform(0, 6)
            s = sum(np.sin(ph * k) / k ** 1.25 for k in range(1, 9) if f * k < 9000)
            out[i % 2] += s; out[1 - i % 2] += s * 0.45
        env = np.minimum(1, t / attack) ** 1.4 * np.where(t > dur, np.exp(-(t - dur) / 0.55), 1)
        return filt(out, "lowpass", bright) * env * vel * 0.13

    def tanpura(self, m, seconds, vel):
        """The drone under everything: a buzz that opens and closes."""
        t = np.arange(int(seconds * SR)) / SR; out = np.zeros(len(t))
        for k in range(1, 16):
            out += np.sin(2 * np.pi * hz(m) * k * t + k) / k ** 1.1 * (0.6 + 0.4 * np.sin(2 * np.pi * (0.05 + 0.011 * k) * t + k * 1.7))
        return vel * filt(out, "lowpass", 2400) * np.minimum(1, t / 3) * np.minimum(1, (seconds - t) / 4)

    def drum(self, kind, vel):
        """Fingers on skin."""
        t = np.arange(int(.7 * SR)) / SR
        if kind == "ge": return vel * np.sin(2 * np.pi * (74 * t + 1.5 * (1 - np.exp(-t / .05)))) * np.exp(-t / .22) * (1 - np.exp(-t / .003))
        tone = sum(a * np.sin(2 * np.pi * 294 * r * t) * np.exp(-t / d) for r, a, d in ((1, 1, .16), (2.01, .5, .1), (3.02, .22, .06)))
        tap = filt(self.rng.normal(0, 1, len(t)), "bandpass", [900, 3800]) * np.exp(-t / .006)
        return vel * (0.5 * tone * (1 if kind == "na" else .35) + 0.35 * tap)

    # --- the room, and the file -------------------------------------------------
    def save(self, name):
        n = int(4.2 * SR); t = np.arange(n) / SR; mix = np.array(self.dry)
        for c in range(2):
            ir = filt(self.rng.normal(0, 1, n), "bandpass", [190, 5600]) * np.exp(-t * 6.9 / 2.8) * np.minimum(1, t / 0.016)
            ir /= np.sqrt((ir ** 2).sum())
            mix[c] += fftconvolve(self.wet[c] * 0.8 + self.wet[1 - c] * 0.2, ir)[: mix.shape[1]]
        mix = filt(mix, "highpass", 36)[:, : self.n]
        tail = int(3.4 * SR); mix[:, -tail:] *= np.linspace(1, 0, tail) ** 1.5
        mix *= 0.7 / np.abs(mix).max()
        os.makedirs(OUT, exist_ok=True)
        raw = os.path.join(tempfile.gettempdir(), f"lovique-{name}.wav")
        with wave.open(raw, "wb") as w:
            w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix.T * 32767).astype("<i2").tobytes())
        # All three as loud as each other, and never within a decibel of clipping.
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", raw, "-af", "loudnorm=I=-17:TP=-2:LRA=11", "-ar", str(SR), "-c:a", "aac", "-b:a", "112k",
                        "-map_metadata", "-1", "-movflags", "+faststart", "-fflags", "+bitexact", "-flags:a", "+bitexact", os.path.join(OUT, f"{name}.m4a")], check=True)
        os.remove(raw)

def first_rain():
    """D major, eighty to the minute. Drops, and then a flute over them."""
    beat = 60 / 80; bar = beat * 4; s = Song(22.6 * bar, 3)
    C = {"D": (38, [62, 66, 69, 74]), "Bm": (47, [62, 66, 71, 74]), "G": (43, [62, 67, 71, 74]), "A": (45, [61, 64, 69, 73]), "Em": (40, [64, 67, 71, 76]), "F#m": (42, [61, 66, 69, 73]), "Asus": (45, [62, 64, 69, 74])}
    plan = ["D", "G", "D", "Bm", "G", "A", "D", "Bm", "Em", "Asus", "G", "A", "F#m", "Bm", "G", "A", "D", "D", "Bm", "G", "Asus", "D"]
    for b, c in enumerate(plan):
        low, notes = C[c]; full = 0.45 if b < 2 or b > 19 else 1.0 if 10 <= b < 17 else 0.75
        s.add(s.felt(low, bar, .42 * full + .1), b * bar, .5, -.1, .2)
        for i, k in enumerate([0, 2, 3, 1, 2, 3, 1, 2]):
            if b == 21 and i > 3: break
            s.add(s.santoor(notes[k] + 12, (.2 if i % 4 else .3) * full * s.rng.uniform(.8, 1.1)), b * bar + i * beat / 2, .42, .5 * np.sin(i * 1.9), .5)
        if b >= 6:
            for m in (notes[0], notes[1], notes[2]): s.add(s.strings(m, bar, .36 * full, 1300 + 700 * full), b * bar, 1, 0, .5)
    # (bar, beat, note, beats); a line with a gap in it is two breaths
    tune = [[(2, 0, 78, 1.5), (2, 1.5, 81, .5), (2, 2, 78, 2)], [(3, 0, 74, 1), (3, 1, 76, 1), (3, 2, 78, 1.8)], [(4, 0, 79, 1.5), (4, 1.5, 78, .5), (4, 2, 74, 2)], [(5, 0, 76, 3.4)],
            [(6, 0, 78, 1.5), (6, 1.5, 81, .5), (6, 2, 86, 2)], [(7, 0, 85, .5), (7, .5, 83, 1), (7, 1.5, 81, .5), (7, 2, 78, 1.8)], [(8, 0, 79, 1), (8, 1, 78, 1), (8, 2, 76, 1.8)], [(9, 0, 74, 1), (9, 1, 76, 2.6)],
            [(10, 0, 83, 2), (10, 2, 86, 1), (10, 3, 83, 1)], [(11, 0, 85, 1.5), (11, 1.5, 83, .5), (11, 2, 81, 1.8)], [(12, 0, 81, 1), (12, 1, 85, 1), (12, 2, 81, 2)], [(13, 0, 78, 1), (13, 1, 81, 1), (13, 2, 83, 1.8)],
            [(14, 0, 86, 1.5), (14, 1.5, 83, .5), (14, 2, 79, 2)], [(15, 0, 81, 2), (15, 2, 76, 1.6)], [(16, 0, 78, 3.6)],
            [(18, 0, 78, 1.5), (18, 1.5, 76, .5), (18, 2, 74, 1.8)], [(19, 0, 71, 1), (19, 1, 74, 1), (19, 2, 79, 1.8)], [(20, 0, 78, 1), (20, 1, 76, 2.6)], [(21, 0, 74, 3.6)]]
    for line in tune:
        at = line[0][0] * bar + line[0][1] * beat
        s.add(s.bansuri([(b * bar + q * beat - at, m, d * beat) for b, q, m, d in line], .19), at, 1, .08, .62)
    s.save("first-rain")

def moonlight_folded():
    """F major with a raised fourth, in three. A piano, and later company."""
    beat = 60 / 92; bar = beat * 3; s = Song(35 * bar, 8)
    C = {"F": (41, [60, 65, 69]), "Dm": (38, [62, 65, 69]), "Bb": (46, [62, 65, 70]), "C": (36, [60, 64, 67]), "Am": (45, [60, 64, 69]), "G": (43, [59, 62, 67]), "Gm": (43, [58, 62, 67]), "C7": (36, [58, 64, 67]), "F/A": (45, [60, 65, 72])}
    plan = ["F", "G", "F", "G"] + ["F", "Am", "Bb", "C", "Dm", "Am", "Gm", "C7"] + ["F", "Am", "Bb", "C", "Dm", "G", "Gm", "C7"] + ["Bb", "C", "F/A", "Dm", "Bb", "C", "Dm", "Dm", "Gm", "C7"] + ["F", "G", "F", "F"]
    for b, c in enumerate(plan):
        low, notes = C[c]; full = .5 if b < 4 or b > 29 else 1.0 if 20 <= b < 30 else .72
        s.add(s.felt(low, bar, .3 + .2 * full), b * bar, .6, -.15, .24)
        if b < 33:
            s.add(s.felt(notes[1], beat, .16 + .12 * full), b * bar + beat, .5, .15, .3)
            s.add(s.felt(notes[2], beat, .13 + .12 * full), b * bar + 2 * beat, .5, .25, .3)
            s.add(s.felt(notes[0], beat, .11 + .1 * full), b * bar + 2.5 * beat, .4, .2, .3)
        if b >= 12 and b < 34:
            for m in notes: s.add(s.strings(m, bar, .34 * full, 1100 + 900 * full), b * bar, 1, 0, .5)
            if full == 1: s.add(s.strings(notes[1] + 12, bar, .24, 2400), b * bar, 1, 0, .6)
    tune = [(4, 0, 72, 2), (4, 2, 77, 1), (5, 0, 76, 2), (5, 2, 72, 1), (6, 0, 74, 1.5), (6, 1.5, 77, 1.5), (7, 0, 76, 3), (8, 0, 77, 2), (8, 2, 81, 1), (9, 0, 79, 1), (9, 1, 76, 2), (10, 0, 74, 1), (10, 1, 77, 1), (10, 2, 74, 1), (11, 0, 72, 3),
            (12, 0, 72, 2), (12, 2, 77, 1), (13, 0, 76, 1), (13, 1, 79, 1), (13, 2, 81, 1), (14, 0, 82, 1.5), (14, 1.5, 81, 1.5), (15, 0, 79, 3), (16, 0, 81, 2), (16, 2, 77, 1), (17, 0, 83, 2), (17, 2, 79, 1), (18, 0, 82, 1), (18, 1, 81, 1), (18, 2, 77, 1), (19, 0, 76, 3),
            (20, 0, 86, 2), (20, 2, 82, 1), (21, 0, 84, 2), (21, 2, 79, 1), (22, 0, 81, 1), (22, 1, 84, 1), (22, 2, 81, 1), (23, 0, 77, 3), (24, 0, 86, 1.5), (24, 1.5, 84, .5), (24, 2, 82, 1), (25, 0, 84, 1), (25, 1, 88, 2), (26, 0, 89, 3), (27, 0, 86, 1), (27, 1, 81, 2), (28, 0, 82, 1), (28, 1, 79, 1), (28, 2, 77, 1), (29, 0, 76, 2), (29, 2, 72, 1),
            (30, 0, 77, 3), (31, 0, 71, 1), (31, 1, 74, 2), (32, 0, 72, 3), (33, 0, 81, 1), (33, 1, 84, 2)]
    for b, q, m, d in tune:
        w = .5 if 20 <= b < 30 else .4
        s.add(s.felt(m, d * beat, w), b * bar + q * beat, .95, .08, .34)
        if 20 <= b < 30: s.add(s.felt(m - 12, d * beat, w * .5), b * bar + q * beat, .55, 0, .3)
    s.save("moonlight-folded")

def the_long_way():
    """A minor that comes home to C. A plucked string, a drum, a drone."""
    beat = 60 / 76; bar = beat * 4; s = Song(21.7 * bar, 21)
    C = {"Am": (45, [57, 60, 64]), "F": (41, [57, 60, 65]), "C": (48, [55, 60, 64]), "G": (43, [55, 59, 62]), "Dm": (38, [57, 62, 65]), "Em": (40, [55, 59, 64])}
    plan = ["Am", "Am", "Am", "F", "C", "G", "Am", "F", "C", "G", "F", "G", "Em", "Am", "F", "G", "C", "C", "F", "G", "C"]
    s.add(s.tanpura(45, 8.5 * bar, .035), 0, 1, -.2, .5); s.add(s.tanpura(52, 8.5 * bar, .02), 0, 1, .3, .5)
    for b, c in enumerate(plan):
        low, notes = C[c]; full = .5 if b < 2 or b > 18 else 1.0 if 10 <= b < 17 else .75
        if b >= 2:
            s.add(s.felt(low, bar, .34 * full + .1), b * bar, .55, -.1, .22)
            for i in range(1, 8): s.add(s.felt(notes[[0, 1, 2, 1, 2, 1, 2, 0][i]] + 12, .5, .16 * full + .05), b * bar + i * beat / 2, .34, .35, .3)
        if b >= 6:
            for m in notes: s.add(s.strings(m + 12, bar, .32 * full, 1200 + 900 * full), b * bar, 1, 0, .5)
        if 4 <= b < 19:
            for q, k, v in ((0, "ge", .34), (1, "na", .15), (1.5, "ti", .1), (2, "na", .17), (2.75, "ti", .08), (3, "ge", .2), (3.5, "na", .11)):
                s.add(s.drum(k, v * (.7 + .3 * full)), (b + 0) * bar + q * beat, .8, .12 if k != "ge" else -.08, .2)
    tune = [(0, 2, 69, 1), (0, 3, 71, .5), (0, 3.5, 72, .5), (1, 0, 76, 3), (2, 0, 76, 1.5), (2, 1.5, 74, .5), (2, 2, 72, 1), (2, 3, 71, 1), (3, 0, 69, 2), (3, 2, 72, 2), (4, 0, 76, 1.5), (4, 1.5, 79, .5), (4, 2, 76, 2), (5, 0, 74, 3), (5, 3, 71, 1),
            (6, 0, 72, 1), (6, 1, 76, 1), (6, 2, 81, 2), (7, 0, 79, .5), (7, .5, 77, 1), (7, 1.5, 76, .5), (7, 2, 72, 2), (8, 0, 76, 1), (8, 1, 74, .5), (8, 1.5, 72, .5), (8, 2, 67, 2), (9, 0, 71, 1), (9, 1, 74, 2.5),
            (10, 0, 81, 1.5), (10, 1.5, 84, .5), (10, 2, 81, 2), (11, 0, 83, 1.5), (11, 1.5, 81, .5), (11, 2, 79, 2), (12, 0, 79, 1), (12, 1, 83, 1), (12, 2, 76, 2), (13, 0, 81, 2), (13, 2, 76, 2), (14, 0, 77, 1), (14, 1, 81, 1), (14, 2, 84, 1.5), (14, 3.5, 83, .5), (15, 0, 83, 1), (15, 1, 79, 1), (15, 2, 74, 2), (16, 0, 76, 3.5),
            (18, 0, 72, 1), (18, 1, 77, 1), (18, 2, 76, 2), (19, 0, 74, 1), (19, 1, 71, 2.5), (20, 0, 72, 3)]
    for b, q, m, d in tune:
        s.add(s.pluck(m, d * beat, .42 if 10 <= b < 17 else .34), b * bar + q * beat, .8, -.05, .4)
    lines = [[(10, 0, 72, 4)], [(11, 0, 74, 4)], [(12, 0, 71, 2), (12, 2, 67, 2)], [(13, 0, 72, 3.8)], [(14, 0, 77, 2), (14, 2, 81, 2)], [(15, 0, 79, 3.8)], [(16, 0, 76, 2), (16, 2, 79, 1), (16, 3, 76, 1)], [(17, 0, 72, 3.6)]]
    for line in lines:
        at = line[0][0] * bar + line[0][1] * beat
        s.add(s.bansuri([(b * bar + q * beat - at, m, d * beat) for b, q, m, d in line], .1), at, 1, .3, .7)
    s.save("the-long-way-to-you")

SONGS = {f.__name__: f for f in (first_rain, moonlight_folded, the_long_way)}
def make(name): SONGS[name]()
if __name__ == "__main__":
    with Pool(3) as pool: pool.map(make, sys.argv[1:] or list(SONGS))
