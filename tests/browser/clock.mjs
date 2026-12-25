/**
 * Loaded into the server before anything else, so that a test can say what time
 * it is there. The product has no such setting, and knows nothing of this.
 */
import { readFileSync } from "node:fs";
const Real = Date;
const ahead = () => {
  try {
    return Number(readFileSync(process.env.TEST_CLOCK, "utf8")) || 0;
  } catch {
    return 0;
  }
};
const Shifted = function Date(...a) {
  if (!new.target) return new Real(Real.now() + ahead()).toString();
  return Reflect.construct(Real, a.length ? a : [Real.now() + ahead()], new.target);
};
// Everything Date has, as its own: Next wraps this again, and copies only what
// it finds directly on it. An inherited `Date.parse` would be lost on the way.
Object.defineProperties(Shifted, Object.getOwnPropertyDescriptors(Real));
Shifted.now = () => Real.now() + ahead();
Shifted.prototype.constructor = Shifted;
globalThis.Date = Shifted;
