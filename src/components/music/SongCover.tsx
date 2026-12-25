/** A song's picture, on its card and on the label of its record. Drawn for it here. */
import type { Cover } from "@/lib/music/catalogue";

// A small square that is already the size it is shown at, so there is nothing for an optimiser to do.
export const SongCover = ({ cover }: { cover: Cover }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={cover.art} alt="" className="song-art" width={480} height={480} loading="lazy" decoding="async" draggable={false} />
);
