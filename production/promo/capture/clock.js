/**
 * A clock the recorder winds by hand.
 *
 * The site is not changed and nothing on it is imitated: this only decides
 * what time it thinks it is. Every frame is given all the time it needs, so
 * the recording is as smooth as the design and not as smooth as the laptop.
 */
(() => {
  const nativeRaf = window.requestAnimationFrame.bind(window);
  const epoch = Date.now();
  let now = 0;
  let id = 1;
  let frames = new Map();
  const timers = new Map();

  performance.now = () => now;
  const RealDate = Date;
  window.Date = class extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(epoch + now); }
    static now() { return epoch + now; }
  };
  window.requestAnimationFrame = (cb) => { frames.set(++id, cb); return id; };
  window.cancelAnimationFrame = (n) => void frames.delete(n);
  const timer = (every) => (cb, ms = 0, ...args) => {
    const wait = Math.max(every ? 4 : 0, Number(ms) || 0);
    timers.set(++id, { cb, at: now + wait, every: every ? wait : 0, args });
    return id;
  };
  window.setTimeout = timer(false);
  window.setInterval = timer(true);
  window.clearTimeout = window.clearInterval = (n) => void timers.delete(n);

  // Animations the browser runs itself: held, and moved along by hand.
  const born = new WeakMap();
  const over = new WeakSet();
  const holdAnimations = (dt) => {
    for (const a of document.getAnimations()) {
      if (over.has(a)) continue;
      if (!born.has(a)) { born.set(a, now - dt); a.pause(); }
      const at = (now - born.get(a)) * (a.playbackRate || 1);
      const end = Number(a.effect?.getComputedTiming().endTime);
      if (Number.isFinite(end) && at >= end) { over.add(a); try { a.finish(); } catch { a.currentTime = at; } }
      else a.currentTime = at;
    }
  };

  // Smooth scrolling, on the same clock.
  let glide = null;
  const jump = window.scrollTo.bind(window);
  const ease = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
  window.__glide = (top, ms) => { glide = { from: scrollY, to: top, at: now, ms }; };
  window.scrollTo = (...a) => {
    const o = a[0];
    if (o && typeof o === "object" && o.behavior === "smooth") return window.__glide(o.top ?? scrollY, 700);
    glide = null;
    return jump(...a);
  };

  window.__step = (dt) =>
    new Promise((done) => {
      now += dt;
      for (const [n, t] of [...timers].sort((a, b) => a[1].at - b[1].at)) {
        if (t.at > now || !timers.has(n)) continue;
        if (t.every) t.at = now + t.every; else timers.delete(n);
        try { t.cb(...t.args); } catch (e) { console.error(e); }
      }
      if (glide) {
        const p = Math.min(1, (now - glide.at) / glide.ms);
        jump({ top: glide.from + (glide.to - glide.from) * ease(p), behavior: "instant" });
        if (p >= 1) glide = null;
      }
      nativeRaf(() => {
        const due = frames;
        frames = new Map();
        for (const cb of due.values()) try { cb(now); } catch (e) { console.error(e); }
        holdAnimations(dt);
        done(now);
      });
    });
})();
