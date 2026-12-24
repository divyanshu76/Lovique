/**
 * The picture the landing page is made of.
 *
 * If a sample photograph has been dropped into `public/`, that is used. If not,
 * the drawn stand-in takes its place, so the page is never empty and the project
 * runs with nothing to install.
 *
 * The file is routed through the very same `decodePhoto` an uploaded photograph
 * goes through — EXIF orientation, the size cap, the lot — so the sample cannot
 * quietly behave differently from a real upload. If the landing picture looks
 * right, a visitor's will too.
 */

import { decodePhoto, type DecodedPhoto } from "./decode";
import { createDemoArtwork } from "./demo-artwork";

/**
 * Tried in order. Drop a file at any one of these paths in `public/` and it
 * becomes the sample; remove them all and the drawing comes back.
 *
 * Kept short on purpose: each miss is a 404 in the console on the fallback
 * path, and three extensions cover everything anyone would reach for.
 */
const CANDIDATES = ["/sample.webp", "/sample.jpg", "/sample.png"];

export interface SamplePhoto extends DecodedPhoto {
  /** False when we fell back to the drawing, so the page can say so. */
  photographic: boolean;
}

export async function loadSamplePhoto(): Promise<SamplePhoto> {
  for (const path of CANDIDATES) {
    try {
      const response = await fetch(path, { cache: "force-cache" });
      if (!response.ok) continue;
      const blob = await response.blob();
      // A dev server will happily answer a missing file with an HTML 404 page,
      // so check what actually came back rather than trusting the status.
      if (!blob.size || !blob.type.startsWith("image/")) continue;

      const file = new File([blob], path.slice(1), { type: blob.type });
      return { ...(await decodePhoto(file)), photographic: true };
    } catch {
      // Missing, blocked, or not decodable — try the next candidate.
    }
  }
  return { ...createDemoArtwork(), photographic: false };
}
