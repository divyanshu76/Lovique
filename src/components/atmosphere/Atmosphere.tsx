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
 * resize and one visibility rule, and splitting them would mean three
 * animation loops where two will do.
 */

import { useEffect, useRef } from "react";
import gsap from "gsap";
import * as THREE from "three";
import { PetalDrift } from "@/lib/atmosphere/petal-drift";
import { makeButterflies, flyButterfly, fitFlock } from "@/lib/atmosphere/butterflies";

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
  if (w < 640 || coarse) return { petals: 12, motes: 7, butterflies: 2, dpr: 1.5 };
  if (w < 1100) return { petals: 20, motes: 10, butterflies: 3, dpr: 1.75 };
  return { petals: 30, motes: 14, butterflies: 4, dpr: 2 };
}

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
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, q.dpr));
    } catch {
      renderer = null;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 60);
    camera.position.set(0, 1.4, 6);
    const flight = renderer ? makeButterflies(q.butterflies) : null;
    if (flight) scene.add(flight.group);

    // --- the one entrance, shared by both layers ---------------------------
    const entrance = { petals: 0, wings: 0 };
    const tl = still
      ? null
      : gsap
          .timeline({ delay: 0.5 })
          .to(entrance, { petals: 1, duration: 2.2, ease: "power1.out" })
          .to(entrance, { wings: 1, duration: 2.6, ease: "power2.out" }, "-=1.4");
    if (still) {
      entrance.petals = 1;
      entrance.wings = 1;
    }

    const size = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      drift?.resize(w, h, Math.min(window.devicePixelRatio, q.dpr));
      if (renderer) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        if (flight) fitFlock(flight.flock, camera.aspect);
      }
    };
    size();
    window.addEventListener("resize", size);

    let frame = 0;
    let origin = performance.now();
    let elapsed = 0;
    const loop = () => {
      frame = requestAnimationFrame(loop);
      const t = (performance.now() - origin) / 1000;
      elapsed = t;
      if (drift) drift.entrance.value = entrance.petals;
      if (renderer && flight) {
        flight.setOpacity(entrance.wings);
        for (const b of flight.flock) flyButterfly(b, t, camera.position);
        renderer.render(scene, camera);
      }
    };

    if (still) {
      drift?.drawStill();
      if (renderer && flight) {
        flight.setOpacity(1);
        for (const b of flight.flock) flyButterfly(b, 0, camera.position);
        renderer.render(scene, camera);
      }
    } else {
      drift?.start();
      frame = requestAnimationFrame(loop);
    }

    // A hidden tab should cost nothing at all.
    const visibility = () => {
      if (document.hidden) {
        drift?.stop();
        cancelAnimationFrame(frame);
      } else if (!still) {
        drift?.start();
        // Rebase, so a tab that was hidden for a minute does not jump.
        origin = performance.now() - elapsed * 1000;
        frame = requestAnimationFrame(loop);
      }
    };
    document.addEventListener("visibilitychange", visibility);

    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("resize", size);
      cancelAnimationFrame(frame);
      tl?.kill();
      drift?.stop();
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
