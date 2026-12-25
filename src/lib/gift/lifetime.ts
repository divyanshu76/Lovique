/**
 * How long a gift can be opened for.
 *
 * Counted from the moment it is made and by the server alone. Nothing a
 * recipient does moves the end of it: not opening the link, not refreshing
 * it, and not what their own clock says.
 */
export const LIFETIME = { least: 15, most: 20, usual: 20 } as const;

/** Set by GIFT_LIFETIME_MINUTES, and held between the least and the most. */
export function giftLifetimeMinutes(): number {
  const said = process.env.GIFT_LIFETIME_MINUTES?.trim();
  const n = said ? Number(said) : NaN;
  if (!Number.isFinite(n)) return LIFETIME.usual;
  return Math.min(LIFETIME.most, Math.max(LIFETIME.least, n));
}
