"use client";

/** Whoever made this, in two pebbles beside the button that explains it. */
import { motion } from "motion/react";
import { PRESS, RISE, useStill } from "@/components/ui/motion";

const PLACES = [
  {
    name: "Instagram profile",
    href: "https://www.instagram.com/truly_divyanshu/",
    mark: (
      <g fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="3" width="18" height="18" rx="5.2" />
        <circle cx="12" cy="12" r="4.1" />
        <circle cx="17.100" cy="6.900" r="1.200" fill="currentColor" stroke="none" />
      </g>
    ),
  },
  {
    name: "GitHub profile",
    href: "https://github.com/divyanshu76",
    mark: (
      <path fill="currentColor" d="M12 1.300c-6.080 0-11 4.930-11 11.010 0 4.860 3.150 8.990 7.520 10.440.55.1.750-.240.750-.530 0-.260-.010-.950-.010-1.870-3.060.670-3.710-1.470-3.710-1.470-.500-1.270-1.220-1.610-1.220-1.610-1-.680.080-.670.080-.670 1.100.080 1.680 1.130 1.680 1.130.980 1.680 2.580 1.200 3.200.920.100-.710.380-1.200.700-1.470-2.440-.280-5.010-1.220-5.010-5.440 0-1.200.430-2.180 1.130-2.950-.110-.280-.490-1.400.110-2.910 0 0 .920-.300 3.030 1.130a10.500 10.500 0 0 1 5.500 0c2.100-1.430 3.020-1.130 3.020-1.130.600 1.510.220 2.630.110 2.910.700.770 1.130 1.750 1.130 2.950 0 4.230-2.580 5.160-5.030 5.430.400.340.750 1.010.750 2.040 0 1.470-.010 2.660-.010 3.020 0 .290.200.640.760.530A11.010 11.010 0 0 0 23 12.310C23 6.230 18.080 1.300 12 1.300z" />
    ),
  },
];

export function Social() {
  const still = useStill();
  return PLACES.map(({ name, href, mark }) => (
    // Two layers, so that arriving and being pressed do not argue over one position.
    <motion.span key={name} variants={RISE} className="pebble-seat">
      <motion.a
        className="btn btn-soft pebble"
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={name}
        title={name}
        {...(still ? {} : PRESS)}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">{mark}</svg>
      </motion.a>
    </motion.span>
  ));
}
