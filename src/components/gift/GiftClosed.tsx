/** The page for a link that does not open. The words are in `closed.ts`. */
import { SmallPrint } from "@/components/brand/SmallPrint";
import { CLOSED, MAKE_ONE, type Closed } from "@/lib/gift/closed";

export function GiftClosed({ reason }: { reason: Closed }) {
  const { title, body, quiet } = CLOSED[reason];
  return (
    <div className="page gift-closed">
      <div className="gift-closed-card">
        <h1>{title}</h1>
        <p>{body}</p>
        <p className="gift-closed-quiet">{quiet}</p>
        {/* A whole new page, so nothing of this one is carried into it. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="btn btn-compact">
          {MAKE_ONE}
        </a>
      </div>
      <SmallPrint />
    </div>
  );
}
