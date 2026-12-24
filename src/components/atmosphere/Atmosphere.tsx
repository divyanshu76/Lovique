"use client";

/**
 * Everything that moves behind the product.
 *
 * Two layers, each using the cheapest thing that does its job: a 2D canvas
 * for the petals and motes, and a very small Three.js scene for the
 * butterflies, whose wings need real surfaces to catch the light. Both sit
 * behind the interface and neither takes a pointer event.
 *
 * It is a single component because the two layers share one entrance, one
 * resize and one clock. That clock is the page's shared pulse, which the
 * portrait reads first: when the picture is working hard, or a finger is
 * scrolling, this is the part that slows down.
 */

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { PetalDrift } from "@/lib/atmosphere/petal-drift";
import { makeButterflies, flyButterfly, fitFlock } from "@/lib/atmosphere/butterflies";
import { onPulse, sceneryGap } from "@/lib/render/pulse";

function prefersStill(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Fewer of everything on a phone, and one butterfly rather than four. */
function quality() {
  const w = typeof window === "undefined" ? 1280 : window.innerWidth;
  const coarse =
    typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  // Petals are soft-edged and in motion, so they are drawn at the page's own
  // resolution: nobody has ever counted the pixels in a falling petal. Wings
  // have veins, and get a little more.
  if (w < 640 || coarse)
    return { phone: true, petals: 12, motes: 7, butterflies: 2, air: 1, wings: 1.5 };
  if (w < 1100) return { phone: false, petals: 20, motes: 10, butterflies: 3, air: 1.25, wings: 1.75 };
  return { phone: false, petals: 30, motes: 14, butterflies: 4, air: 1.5, wings: 2 };
}

const ease = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

export default function Atmosphere() {
  const petalCanvas = useRef<HTMLCanvasElement>(null);
  const wingCanvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const petalEl = petalCanvas.current;
    const wingEl = wingCanvas.current;
    if (!petalEl || !wingEl) return;

    const still = prefersStill();
    const q = quality();

    // --- petals ------------------------------------------------------------
    let drift: PetalDrift | null = null;
    try {
      drift = new PetalDrift(petalEl, { petals: q.petals, motes: q.motes });
    } catch {
      // No 2D context is survivable: the page is a background gradient and a
      // product, and both still work.
      drift = null;
    }

    // --- butterflies -------------------------------------------------------
    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: wingEl,
        alpha: true,
        antialias: true,
        // The portrait's context is the one that matters on this page.
        powerPreference: "low-power",
      });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, q.wings));
    } catch {
      renderer = null;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 60);
    camera.position.set(0, 1.4, 6);
    const flight = renderer ? makeButterflies(q.butterflies) : null;
    if (flight) scene.add(flight.group);
    // Asking for a program the driver is still compiling stops the page until
    // it has finished, so the butterflies are not drawn until theirs are ready.
    let compiled = false;
    let gone = false;
    if (renderer && flight) {
      void renderer.compileAsync(scene, camera).then(
        () => {
          compiled = !gone;
          if (compiled && still) drawStill();
        },
        () => {},
      );
    }

    // --- size --------------------------------------------------------------
    let wide = 0;
    let tall = 0;
    const size = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      // A phone's address bar sliding away changes the height by a tenth and
      // the width not at all, and it does so continuously, mid-scroll. The
      // layers are sized to the tallest the screen gets, so there is nothing
      // to do — and doing nothing is the whole point.
      if (w === wide && h <= tall && h > tall * 0.7) return;
      const full = q.phone ? Math.round(h * 1.15) : h;
      wide = w;
      tall = full;
      drift?.resize(w, full, Math.min(window.devicePixelRatio, q.air));
      if (renderer) {
        camera.aspect = w / full;
        camera.updateProjectionMatrix();
        renderer.setSize(w, full, false);
        if (flight) fitFlock(flight.flock, camera.aspect);
      }
      for (const el of [petalEl, wingEl]) el.style.height = `${full}px`;
      if (still) drawStill();
    };

    const drawStill = () => {
      drift?.drawStill();
      if (renderer && flight && compiled) {
        flight.setOpacity(1);
        for (const b of flight.flock) flyButterfly(b, 0, camera.position);
        renderer.render(scene, camera);
      }
    };

    size();
    window.addEventListener("resize", size, { passive: true });

    // --- one clock, shared with the portrait -------------------------------
    let t = 0;
    const stop = still
      ? null
      : onPulse(
          (_now, since) => {
            // Its own time, not the wall's: when the scenery has been held
            // back it carries on from where it was instead of jumping.
            const dt = Math.min(0.08, since / 1000);
            t += dt;
            if (drift) {
              drift.entrance.value = ease((t - 0.4) / 2.2);
              drift.beat(t, dt);
            }
            if (renderer && flight && compiled) {
              flight.setOpacity(ease((t - 1.2) / 2.6));
              for (const b of flight.flock) flyButterfly(b, t, camera.position);
              renderer.render(scene, camera);
            }
          },
          10,
          () => sceneryGap(q.phone),
        );

    return () => {
      gone = true;
      window.removeEventListener("resize", size);
      stop?.();
      flight?.dispose();
      renderer?.dispose();
    };
  }, []);

  return (
    <div className="atmosphere" aria-hidden="true">
      <canvas ref={petalCanvas} className="atmosphere-layer" />
      <canvas ref={wingCanvas} className="atmosphere-layer" />
    </div>
  );
}
