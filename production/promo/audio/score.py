"""
The music and every sound in the film, made here from arithmetic.

Nothing is sampled, downloaded or borrowed: the melody was written for this
film and the instruments are sums of sine waves and shaped noise.
72 beats a minute, so one bar is exactly a hundred frames.
"""
import json, os, wave
import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
T = json.load(open(os.path.join(HERE, "compositions", "timeline.json")))
SR = 48000
N = int(T["total"] / T["fps"] * SR)
BEAT = 60 / 72
rng = np.random.default_rng(14)

hz = lambda m: 440 * 2 ** ((m - 69) / 12)
def filt(x, kind, f, order=2):
    return sosfilt(butter(order, np.array(f) / (SR / 2), kind, output="sos"), x)

class Bus:
    def __init__(self): self.x = np.zeros((2, N + SR * 8))
    def add(self, s, at, gain=1.0, pan=0.0):
        i = int(at * SR); a = (pan + 1) * np.pi / 4
        j = min(self.x.shape[1], i + len(s))
        if j > i:
            self.x[0, i:j] += s[: j - i] * gain * np.cos(a) * 1.2
            self.x[1, i:j] += s[: j - i] * gain * np.sin(a) * 1.2

# --- instruments ------------------------------------------------------------
def felt(m, dur, vel=0.6):
    """A piano with felt between the hammer and the string."""
    f = hz(m); n = int(min(7.0, dur + 2.6) * SR); t = np.arange(n) / SR
    out = np.zeros(n)
    for k in range(1, 12):
        fk = f * k * np.sqrt(1 + 0.00035 * k * k)
        if fk > 9000: break
        amp = vel * np.exp(-(k - 1) * (1.05 - 0.45 * vel)) / k ** 0.3
        life = 3.4 * (220 / f) ** 0.45 / (1 + 0.42 * (k - 1))
        for det in (-0.35, 0.4):
            out += 0.5 * amp * np.sin(2 * np.pi * (fk + det * 0.4 * k ** 0.5) * t + rng.uniform(0, 0.6)) * np.exp(-t / life)
    knock = filt(rng.normal(0, 1, int(0.05 * SR)), "lowpass", 700) * np.exp(-np.arange(int(0.05 * SR)) / SR / 0.009)
    out[: len(knock)] += knock * 0.09 * vel
    out *= 1 - np.exp(-t / 0.004)
    rel = t > dur + 0.6
    out[rel] *= np.exp(-(t[rel] - dur - 0.6) / 0.5)
    return out

def musicbox(m, vel=0.5):
    f = hz(m); t = np.arange(int(2.8 * SR)) / SR
    return vel * sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t / d) for r, a, d in ((1, 1, 0.9), (2.0, 0.22, 0.5), (3.93, 0.16, 0.22), (6.8, 0.05, 0.08))) * (1 - np.exp(-t / 0.0015))

def strings(m, dur, vel=0.4, attack=1.1, bright=1500):
    """Three players on the same note who do not quite agree."""
    f = hz(m); n = int((dur + 1.6) * SR); t = np.arange(n) / SR
    out = np.zeros((2, n))
    for i in range(6):
        ff = f * 2 ** (rng.uniform(-7, 7) / 1200)
        vib = 0.0016 * np.sin(2 * np.pi * rng.uniform(4.6, 5.6) * t + rng.uniform(0, 6)) * np.clip(t / 1.2, 0, 1)
        ph = 2 * np.pi * np.cumsum(ff * (1 + vib)) / SR + rng.uniform(0, 6)
        s = sum(np.sin(ph * k) / k ** 1.25 for k in range(1, 9) if ff * k < 9000)
        out[0] += s * (1 if i % 2 else 0.45); out[1] += s * (0.45 if i % 2 else 1)
    env = np.minimum(1, t / attack) ** 1.4 * np.where(t > dur, np.exp(-(t - dur) / 0.55), 1)
    return filt(out, "lowpass", bright) * env * vel * 0.16

# --- the piece ----------------------------------------------------------------
# D major. (bar it starts on, how many beats, bass, chord)
CH = {
    "D": (38, [62, 66, 69, 73]), "G": (43, [59, 62, 66, 69]), "Bm": (47, [62, 66, 69, 74]), "A": (45, [61, 64, 69, 71]),
    "Em": (40, [59, 62, 67, 71]), "F#m": (42, [61, 64, 69, 73]), "D/F#": (42, [62, 66, 69, 74]), "Asus": (45, [62, 64, 69, 74]),
    "Gm": (43, [58, 62, 67, 69]),
}
PLAN = [(b, 4, c) for b, c in enumerate(
    ["D", "G", "D", "A", "Bm", "G", "D", "A", "Bm", "G"])] + [
    (10, 2, "Em"), (10.5, 4, "D"), (11.5, 4, "A"), (12.5, 4, "Bm"),
    (13.5, 4, "G"), (14.5, 4, "D/F#"), (15.5, 3, "Em"), (16.25, 3, "Asus"), (17, 4, "Bm"), (18, 2, "Asus"),
    (18.5, 4, "D"), (19.5, 4, "A"), (20.5, 3, "Bm"), (21.25, 3, "G"),
    (22, 4, "Em"), (23, 2, "Asus"), (23.5, 2, "A"), (24, 4, "G"), (25, 2, "Gm"), (25.5, 4, "D")]
# (bar, beat, note, beats, weight)
TUNE = [
    (0, 1, 78, 1.5, .42), (0, 2.5, 81, 1.5, .4), (1, 0, 78, 2, .4), (1, 2, 74, 2, .36),
    (2, 0, 78, 1.5, .5), (2, 1.5, 76, .5, .4), (2, 2, 74, 1, .44), (2, 3, 76, 1, .46), (3, 0, 73, 2.5, .5), (3, 2.5, 69, 1.5, .4),
    (4, 0, 74, 1.5, .52), (4, 1.5, 76, .5, .42), (4, 2, 78, 1, .5), (4, 3, 81, 1, .52), (5, 0, 79, 3, .5), (5, 3, 78, 1, .42),
    (6, 2, 69, 1, .36), (6, 3, 74, 1, .4), (7, 0, 76, 2, .5), (7, 2, 73, 1, .48), (7, 3, 76, 1, .52),
    (8, 0, 78, 1.5, .66), (8, 1.5, 81, .5, .56), (8, 2, 83, 2, .66), (9, 0, 81, 1.5, .62), (9, 1.5, 79, .5, .5), (9, 2, 78, 2, .56), (10, 0, 76, 2, .5),
    (10.5, 0, 78, 1.5, .55), (10.5, 1.5, 76, .5, .45), (10.5, 2, 74, 1, .5), (10.5, 3, 78, 1, .5), (11.5, 0, 76, 2, .55), (11.5, 2, 73, 2, .46),
    (12.5, 0, 74, 1, .52), (12.5, 1, 78, 1, .5), (12.5, 2, 81, 2, .54),
    (18.5, 0, 78, 1.5, .6), (18.5, 1.5, 81, .5, .52), (18.5, 2, 86, 2, .6), (19.5, 0, 85, 1.5, .58), (19.5, 1.5, 81, .5, .48), (19.5, 2, 76, 2, .52),
    (20.5, 0, 78, 1.5, .62), (20.5, 1.5, 81, .5, .54), (20.5, 2, 83, 1, .6), (21.25, 0, 81, 1.5, .6), (21.25, 1.5, 78, 1.5, .52),
    (22, 0, 79, 1.5, .5), (22, 1.5, 78, .5, .42), (22, 2, 76, 2, .48), (23, 0, 74, 1, .46), (23, 1, 76, 1, .46), (23, 2, 73, 2, .48),
    (24, 0, 78, 1.5, .54), (24, 1.5, 76, .5, .44), (24, 2, 74, 2, .5), (25, 0, 70, 2, .44), (25.5, 0, 69, 1, .4), (25.5, 1, 74, 1, .4), (25.5, 2, 78, 2, .38)]
# The envelope is the quiet middle: only the box plays there.
BOX = [(13.5, 0, 86), (13.5, 1, 83), (13.5, 2, 81), (14.5, 0, 78), (14.5, 1, 81), (14.5, 2, 86), (14.5, 3, 85), (15.5, 0, 83), (15.5, 1.5, 79), (15.5, 2.5, 78),
       (17, 0, 78), (17, .5, 81), (17, 1, 83), (17, 1.5, 86), (17, 2, 90), (18, 0, 88), (18, 1, 86)]

def level(bar):
    """How full it is, along the whole film."""
    return float(np.interp(bar, [0, 2, 5.9, 6, 8, 10.4, 13.4, 13.6, 16.3, 16.6, 18.4, 18.5, 21.9, 22.2, 24, 26.5],
                                [.3, .5, .55, .34, 1, .75, .8, .34, .3, .22, .45, .95, .9, .62, .75, .35]))

def music():
    piano, room = Bus(), Bus()
    at = lambda bar, beat=0.0: (bar * 4 + beat) * BEAT
    human = lambda: rng.uniform(-0.009, 0.012)
    for bar, beats, name in PLAN:
        bass, notes = CH[name]; lv = level(bar + 0.3); d = beats * BEAT
        piano.add(felt(bass, d, 0.34 + 0.22 * lv), max(0, at(bar) + human()), 0.62, -0.12)
        if lv > 0.6: piano.add(felt(bass - 12 if bass > 40 else bass + 12, d, 0.3), at(bar) + human(), 0.4, -0.2)
        for i, m in enumerate(notes):
            s = strings(m - (12 if i == 3 else 0), d, 0.35 + 0.65 * lv, 1.5 if lv < .5 else 0.8, 900 + 1500 * lv)
            k = int(at(bar) * SR); j = min(room.x.shape[1], k + s.shape[1]); room.x[:, k:j] += s[:, : j - k]
        if lv > 0.85:
            s = strings(notes[2] + 12, d, 0.5, 0.9, 3000); k = int(at(bar) * SR); room.x[:, k:k + s.shape[1]] += s
        # Broken chords, like a hand resting on the same shape.
        order = [0, 2, 1, 3, 2, 3, 1, 2]
        if lv >= 0.5 or 6 <= bar < 8:
            for i in range(int(beats * 2)):
                if i == 0: continue
                piano.add(felt(notes[order[i % 8]], 0.7, (0.2 + 0.2 * lv) * rng.uniform(.8, 1.1)), at(bar, i / 2) + human(), 0.5, 0.3 * np.sin(i))
    for bar, beat, m, beats, w in TUNE:
        piano.add(felt(m, beats * BEAT, w), at(bar, beat) + human(), 0.95, 0.1)
        if level(bar) > 0.85: piano.add(felt(m - 12, beats * BEAT, w * .5), at(bar, beat) + human(), 0.6, 0.0)
    for bar, beat, m in BOX:
        piano.add(musicbox(m, 0.16), at(bar, beat) + human(), 0.9, 0.25 * np.sin(m))
    dry = filt(piano.x, "lowpass", 6200)
    mix = dry * 0.8 + room.x * 0.62
    return mix + hall(dry * 0.32 + room.x * 0.3, 3.0)

def hall(x, seconds):
    n = int(seconds * 1.5 * SR); t = np.arange(n) / SR
    out = np.zeros_like(x)
    for c in range(2):
        ir = filt(rng.normal(0, 1, n), "bandpass", [180, 5200]) * np.exp(-t * 6.9 / seconds) * np.minimum(1, t / 0.018)
        ir /= np.sqrt((ir ** 2).sum())
        out[c] = fftconvolve(x[c] * 0.8 + x[1 - c] * 0.2, ir)[: x.shape[1]]
    return out

# --- things that make a noise -------------------------------------------------
def noise(d): return rng.normal(0, 1, int(d * SR))
def hump(n, peak=0.4, p=2.0):
    t = np.linspace(0, 1, n); return np.where(t < peak, (t / peak), (1 - t) / (1 - peak)) ** p
def crumple(d, density, lo, hi):
    """Paper: many tiny creases, each its own click."""
    n = int(d * SR); x = np.zeros(n)
    for _ in range(int(density * d)):
        i = rng.integers(0, max(1, n - 600)); k = rng.integers(60, 500)
        x[i:i + k] += rng.normal(0, 1, k) * np.exp(-np.arange(k) / (k / 5)) * rng.uniform(.1, 1) ** 2
    return filt(x, "bandpass", [lo, hi])
def sweep(d, a, b):
    x = noise(d); n = len(x); out = np.zeros(n); step = 1024
    win = np.hanning(step * 2)
    for i in range(0, n - step * 2, step):
        f = a * (b / a) ** (i / n)
        out[i:i + step * 2] += filt(x[i:i + step * 2], "bandpass", [f * .6, f * 1.6]) * win
    return out

def sound(kind):
    if kind == "tap":
        t = np.arange(int(.16 * SR)) / SR
        return .3 * np.sin(2 * np.pi * (420 * np.exp(-t / .03) + 190) * t) * np.exp(-t / .028) + .03 * filt(noise(.16), "bandpass", [1500, 5000]) * np.exp(-t / .006)
    if kind == "key":
        t = np.arange(int(.09 * SR)) / SR
        return .1 * filt(noise(.09), "bandpass", [900, 3600]) * np.exp(-t / .008) + .07 * np.sin(2 * np.pi * 260 * t) * np.exp(-t / .014)
    if kind == "air": x = sweep(.9, 260, 900); return .11 * x * hump(len(x), .45)
    if kind == "slide": x = sweep(1.2, 500, 900); return .06 * x * hump(len(x), .5, 1.2)
    if kind == "gather": x = sweep(4.4, 240, 2400); return .075 * x * hump(len(x), .86, 1.6)
    if kind in ("bloom", "chime", "shimmer"):
        notes = {"bloom": [62, 69, 74, 78, 81, 86], "chime": [74, 78, 81, 86, 90], "shimmer": [86, 90, 93]}[kind]
        x = np.zeros(int(4 * SR))
        for i, m in enumerate(notes):
            s = musicbox(m, .07 if kind != "bloom" else .06); k = int(i * (.07 if kind != "chime" else .11) * SR); x[k:k + len(s)] += s
        return x
    if kind == "pen":
        n = int(.9 * SR); t = np.arange(n) / SR
        return .05 * filt(noise(.9), "bandpass", [2200, 6500])[:n] * np.clip(np.sin(2 * np.pi * 6.3 * t + np.sin(9 * t)), 0, 1) * hump(n, .3, .5)
    if kind == "paper": x = crumple(.55, 420, 900, 7000); return .32 * x * hump(len(x), .3, 1)
    if kind == "wax":
        t = np.arange(int(.4 * SR)) / SR; x = .34 * np.sin(2 * np.pi * (70 + 60 * np.exp(-t / .02)) * t) * np.exp(-t / .06)
        for d, a in ((0, 1), (.018, .55), (.041, .8), (.075, .35), (.11, .2)):
            k = int(d * SR); m = int(.03 * SR); x[k:k + m] += a * .5 * filt(rng.normal(0, 1, m), "bandpass", [700, 5200]) * np.exp(-np.arange(m) / SR / .0035)
        return x
    if kind == "shards":
        x = np.zeros(int(1.1 * SR))
        for i in range(9):
            k = int((.05 + .8 * (i / 9) ** 1.2 + rng.uniform(0, .04)) * SR); t = np.arange(int(.06 * SR)) / SR
            x[k:k + len(t)] += rng.uniform(.03, .08) * np.sin(2 * np.pi * rng.uniform(900, 2100) * t) * np.exp(-t / .008)
        return x
    if kind == "flap":
        a = crumple(1.3, 260, 600, 5200); b = sweep(1.3, 300, 800)
        return (.3 * a + .1 * b) * hump(len(a), .4, 1.2)
    if kind == "letter":
        n = int(1.9 * SR); t = np.arange(n) / SR
        rub = filt(noise(1.9), "bandpass", [1200, 6000])[:n] * (0.7 + 0.3 * filt(noise(1.9), "lowpass", 9)[:n] * 12)
        return .055 * rub * hump(n, .45, 1.2) + .1 * crumple(1.9, 60, 800, 5000)
    if kind == "unfold":
        a = crumple(.8, 380, 500, 6000); return .36 * a * hump(len(a), .25, 1.1)
    raise ValueError(kind)

def effects():
    bus = Bus()
    for i, (kind, frame, gain) in enumerate(T["sounds"]):
        bus.add(sound(kind), frame / T["fps"], gain, 0.22 * np.sin(i * 2.1))
    return bus.x + hall(bus.x * 0.22, 1.3)

def save(name, x, peak):
    x = x[:, :N] * peak / np.abs(x[:, :N]).max()
    tail = int(2.2 * SR); x[:, -tail:] *= np.linspace(1, 0, tail) ** 1.4
    head = int(.02 * SR); x[:, :head] *= np.linspace(0, 1, head)
    with wave.open(os.path.join(HERE, "assets", "sound", name), "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x.T * 32767).astype("<i2").tobytes())

os.makedirs(os.path.join(HERE, "assets", "sound"), exist_ok=True)
import sys
if "effects" not in sys.argv: save("music.wav", filt(music(), "highpass", 38), 0.8)
if "music" not in sys.argv: save("effects.wav", effects(), 0.7)
