/**
 * What is said when a link does not open.
 *
 * Kept apart from the component because the answer to an expired link is
 * written by `proxy.ts` as well, which has no React to render one with.
 */
export type Closed = "missing" | "revoked" | "expired" | "unreachable";

const GONE = {
  title: "This gift is no longer here.",
  body: "The person who sent it may have taken it back, or the link may not be complete.",
  quiet: "If someone sent you this, ask them for a new link.",
};

export const CLOSED: Record<Closed, { title: string; body: string; quiet: string }> = {
  // The same words for both. Telling them apart would let a guessed link be
  // used to learn that a gift was once there.
  missing: GONE,
  revoked: GONE,
  expired: {
    title: "This gift link has expired.",
    body:
      "A gift stays open for only a short while after it is made, and the time " +
      "for this one has passed. Its photograph and letter are not shown any more.",
    quiet: "If someone sent you this, ask them to make you a new one.",
  },
  unreachable: {
    title: "The gift could not be fetched.",
    body: "It may well still be there. Something between here and it did not answer.",
    quiet: "Wait a moment, then open the link again.",
  },
};

export const MAKE_ONE = "Make a gift";
