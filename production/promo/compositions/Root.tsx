import { Composition, Folder } from "remotion";
import { Film } from "./Film";
import timeline from "./timeline.json";
import "./fonts";

const shared = { component: Film, fps: timeline.fps, durationInFrames: timeline.total } as const;

export const Root = () => (
  <Folder name="Lovique">
    <Composition id="Story" width={1080} height={1920} {...shared} />
    <Composition id="Landscape" width={1920} height={1080} {...shared} />
  </Folder>
);
