/**
 * The page for a link that no longer opens.
 *
 * Withdrawn, expired and never-existed all say the same thing on purpose.
 * Distinguishing them would turn a guessed token into a way of learning
 * that a gift was once there, and who it might have been for.
 */
export function GiftClosed({ reason }: { reason: "missing" | "revoked" | "expired" }) {
  const line =
    reason === "expired"
      ? "This letter was set to expire, and that date has passed."
      : "The person who sent it may have taken it back, or the link may have expired.";

  return (
    <div className="page gift-closed">
      <div className="gift-closed-card">
        <h1>This gift is no longer here.</h1>
        <p>{line}</p>
        <p className="gift-closed-quiet">
          If someone sent you this, ask them for a new link.
        </p>
      </div>
    </div>
  );
}
