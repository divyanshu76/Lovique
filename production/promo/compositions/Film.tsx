import { Audio } from "@remotion/media";
import { AbsoluteFill, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Atmosphere, Foreground } from "./Atmosphere";
import { Ending, Opening } from "./Brand";
import type { Shot } from "./Clip";
import { ramp, type Pose } from "./motion";
import { Phone, Print } from "./Objects";
import timeline from "./timeline.json";
import { Title } from "./Title";

const { scenes: S, total } = timeline;

// The footage, on the film's clock. The same for both shapes of the film.
const using: Shot[] = [{ clip: "home", at: 179, n: 225 }, { clip: "crop", at: S.upload, n: 227, fade: 6 }];
const written: Shot[] = [{ clip: "mosaic", at: S.mosaic, n: 250 }];
const colour: Shot[] = [{ clip: "colour", at: 836, n: 86, lead: 20 }];
const held: Shot[] = [{ clip: "hold", at: 912, n: 160 }];
const saving: Shot[] = [{ clip: "download", at: S.keepsake, n: 110, lead: 22 }];
const film: Shot[] = [{ clip: "wake", at: 1110, n: 100 }, { clip: "print", at: 1201, n: 165, fade: 9 }];
const giving: Shot[] = [{ clip: "write", at: 1342, n: 200, lead: 14 }, { clip: "gift", at: 1535, n: 702, fade: 7 }];
const showing: Shot[] = [{ clip: "how", at: 2190, n: 122, lead: 16 }];
const sending: Shot[] = [{ clip: "share", at: 2300, n: 130, lead: 26 }];

/** Where everything stands, composed separately for each shape of screen. */
const TALL = {
  using: [
    { f: 194, x: 540, y: 2720, w: 780, rx: 22 }, { f: 240, x: 540, y: 1790, w: 780, rx: 16 }, { f: 272, x: 540, y: 1770, w: 784, rx: 15 },
    { f: 322, x: 540, y: 975, w: 930, ry: -3 }, { f: 370, x: 540, y: 930, w: 965, ry: 1 }, { f: 398, x: 540, y: 1000, w: 940 },
    { f: 428, x: 540, y: 1300, w: 890, ry: 3 }, { f: 545, x: 540, y: 1335, w: 960, ry: -2 }, { f: 572, x: 540, y: 1335, w: 960 }, { f: 604, x: 540, y: 1180, w: 1080 },
  ],
  written: [
    { f: 596, x: 540, y: 707, w: 842 }, { f: 638, x: 540, y: 940, w: 1000 }, { f: 664, x: 540, y: 950, w: 1012 },
    { f: 722, x: 540, y: 960, w: 1840 }, { f: 748, x: 540, y: 960, w: 1780 }, { f: 812, x: 540, y: 1090, w: 900, ry: 4 }, { f: 850, x: 540, y: 1090, w: 915, ry: -2 },
  ],
  colour: [{ f: 818, x: 540, y: 2760, w: 880, rx: 12 }, { f: 850, x: 540, y: 1290, w: 900, ry: -3 }, { f: 925, x: 540, y: 1288, w: 930, ry: 3 }],
  held: [{ f: 908, x: 540, y: 960, w: 700 }, { f: 936, x: 540, y: 1090, w: 915, ry: -3 }, { f: 1050, x: 540, y: 1105, w: 985, ry: 3 }],
  saving: [{ f: 1030, x: 540, y: 2760, w: 880, rx: 12 }, { f: 1062, x: 540, y: 1300, w: 910, ry: 3 }, { f: 1130, x: 540, y: 1312, w: 935, ry: -2 }],
  film: [{ f: 1106, x: 540, y: 1290, w: 420, rx: 12 }, { f: 1146, x: 540, y: 1095, w: 910, ry: -5 }, { f: 1250, x: 540, y: 1095, w: 930, ry: 4 }, { f: 1360, x: 540, y: 1090, w: 950, ry: -2 }],
  giving: [
    { f: 1330, x: 540, y: 2760, w: 880, rx: 12 }, { f: 1362, x: 540, y: 1300, w: 910, ry: 3 }, { f: 1426, x: 540, y: 1290, w: 930, ry: -2 },
    { f: 1466, x: 540, y: 800, w: 1000 }, { f: 1530, x: 540, y: 780, w: 1020, ry: 2 }, { f: 1558, x: 540, y: 985, w: 1000 }, { f: 1596, x: 540, y: 985, w: 1010 },
    { f: 1634, x: 540, y: 1000, w: 1420 }, { f: 1660, x: 540, y: 1000, w: 1420 }, { f: 1706, x: 540, y: 1020, w: 1030, ry: 2 }, { f: 1838, x: 540, y: 1000, w: 1010, ry: -2 },
    { f: 1880, x: 540, y: 1300, w: 910, ry: 2 }, { f: 1965, x: 540, y: 1300, w: 930, ry: -2 }, { f: 2010, x: 540, y: 1325, w: 950 }, { f: 2210, x: 540, y: 1392, w: 1050, ry: 2 },
  ],
  showing: [{ f: 2176, x: 540, y: 2760, w: 880, rx: 12 }, { f: 2208, x: 540, y: 1300, w: 910, ry: -3 }, { f: 2310, x: 540, y: 1290, w: 930, ry: 1 }],
  sending: [{ f: 2272, x: 540, y: 2860, w: 940, rx: 12 }, { f: 2310, x: 540, y: 850, w: 1000, ry: -2 }, { f: 2412, x: 540, y: 830, w: 1040, ry: 2 }],
} satisfies Record<string, Pose[]>;

const WIDE = {
  using: [
    { f: 194, x: 1440, y: 1720, w: 640, rx: 14, ry: -8 }, { f: 244, x: 1440, y: 720, w: 640, ry: -9 }, { f: 300, x: 1440, y: 700, w: 660, ry: -7 },
    { f: 345, x: 1440, y: 320, w: 760, ry: -5 }, { f: 398, x: 1440, y: 340, w: 760, ry: -4 }, { f: 430, x: 1440, y: 560, w: 640, ry: -5 },
    { f: 545, x: 1440, y: 545, w: 690, ry: 2 }, { f: 572, x: 1440, y: 545, w: 690 }, { f: 604, x: 1400, y: 700, w: 760 },
  ],
  written: [
    { f: 596, x: 1400, y: 367, w: 592 }, { f: 638, x: 960, y: 540, w: 800 }, { f: 664, x: 960, y: 540, w: 812 },
    { f: 722, x: 960, y: 560, w: 2180 }, { f: 748, x: 960, y: 560, w: 2140 }, { f: 806, x: 1490, y: 540, w: 770, ry: -6 }, { f: 850, x: 1490, y: 540, w: 780, ry: -2 },
  ],
  colour: [{ f: 818, x: 1440, y: 1760, w: 690, rx: 8 }, { f: 850, x: 1440, y: 500, w: 690, ry: -6 }, { f: 925, x: 1440, y: 480, w: 710, ry: -1 }],
  held: [{ f: 908, x: 1440, y: 420, w: 540 }, { f: 940, x: 1490, y: 540, w: 780, ry: -6 }, { f: 1050, x: 1490, y: 540, w: 810, ry: 1 }],
  saving: [{ f: 1030, x: 1440, y: 1800, w: 720, rx: 8 }, { f: 1062, x: 1440, y: 540, w: 740, ry: -6 }, { f: 1130, x: 1440, y: 540, w: 780, ry: -2 }],
  film: [{ f: 1106, x: 1440, y: 540, w: 360, rx: 10 }, { f: 1146, x: 1440, y: 540, w: 770, ry: -8 }, { f: 1250, x: 1440, y: 540, w: 785, ry: -1 }, { f: 1360, x: 1440, y: 540, w: 800, ry: -5 }],
  giving: [
    { f: 1330, x: 1440, y: 1840, w: 760, rx: 8 }, { f: 1362, x: 1440, y: 700, w: 780, ry: -6 }, { f: 1424, x: 1440, y: 690, w: 790, ry: -3 },
    { f: 1462, x: 1440, y: 330, w: 790, ry: -4 }, { f: 1530, x: 1440, y: 310, w: 800, ry: -1 }, { f: 1562, x: 960, y: 650, w: 900 }, { f: 1596, x: 960, y: 650, w: 910 },
    { f: 1634, x: 960, y: 590, w: 1360 }, { f: 1660, x: 960, y: 590, w: 1360 }, { f: 1706, x: 960, y: 760, w: 900 }, { f: 1770, x: 960, y: 740, w: 890 }, { f: 1838, x: 960, y: 560, w: 760 },
    { f: 1884, x: 1440, y: 550, w: 740, ry: -6 }, { f: 1965, x: 1440, y: 550, w: 745, ry: -3 }, { f: 2010, x: 1440, y: 700, w: 820, ry: -4 }, { f: 2210, x: 1440, y: 720, w: 860, ry: 1 },
  ],
  showing: [{ f: 2176, x: 1440, y: 1760, w: 690, rx: 8 }, { f: 2208, x: 1440, y: 560, w: 680, ry: -6 }, { f: 2310, x: 1440, y: 555, w: 690, ry: -3 }],
  sending: [{ f: 2272, x: 1440, y: 1780, w: 740, rx: 8 }, { f: 2310, x: 1440, y: 190, w: 800, ry: -4 }, { f: 2412, x: 1440, y: 160, w: 820, ry: 0 }],
} satisfies Record<string, Pose[]>;

const Sound = () => {
  const f = useCurrentFrame();
  return (
    <>
      <Audio src={staticFile("sound/music.wav")} volume={1 - 0.12 * ramp(f, 1625, 1640) * (1 - ramp(f, 1660, 1700))} />
      <Audio src={staticFile("sound/effects.wav")} />
    </>
  );
};

export const Film = () => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const wide = width > height;
  const at = wide ? WIDE : TALL;
  const size = wide ? 82 : 88;
  const box = wide ? { left: 120, top: 540, width: 860, align: "left" as const, middle: true } : { left: 40, top: 232, width: 1000, align: "center" as const };
  // Where the phone passes under the words, it is let go of before it reaches them.
  const veil = wide ? undefined : "linear-gradient(180deg, transparent 440px, #000 630px)";

  return (
    <AbsoluteFill style={{ backgroundColor: "#fde8d3" }}>
      <Atmosphere />
      <Phone shots={using} poses={at.using} life={[194, 196, 602, 614]} />
      <Print shots={written} poses={at.written} life={[595, 603, 842, 852]} />
      <Phone shots={colour} poses={at.colour} life={[818, 820, 912, 922]} />
      <Print shots={held} poses={at.held} life={[908, 912, 1052, 1064]} />
      <Phone shots={saving} poses={at.saving} life={[1030, 1032, 1122, 1140]} />
      <Print shots={film} poses={at.film} life={[1108, 1112, 1350, 1362]} />
      <Phone shots={giving} poses={at.giving} life={[1330, 1332, 2198, 2210]} />
      <Phone shots={showing} poses={at.showing} life={[2176, 2178, 2298, 2310]} />
      <Phone shots={sending} poses={at.sending} life={[2272, 2274, 2394, 2414]} mask={veil} />

      <Opening at={0} out={204} />
      <Title from={198} to={wide ? 392 : 292} size={wide ? 84 : 100} rose={3} lines={["Turn Your", "Favourite Memories", "Into Something", "Extraordinary."]} box={wide ? box : { ...box, top: 400 }} />
      <Title from={416} to={586} size={size * 1.1} rose={1} cues={[416, 440]} lines={["Your Photo.", "Your Story."]} box={box} />
      <Title from={764} to={1040} size={size} rose={1} cues={[764, 806]} lines={["Thousands of Words.", "One Beautiful Picture."]} box={box} />
      <Title from={1062} to={1340} size={size * 1.08} rose={1} lines={["Make Your", "Memories Move."]} box={box} />
      <Title from={1362} to={wide ? 1545 : 1436} size={size} rose={1} lines={["A Little Surprise,", "Wrapped With Love."]} box={box} />
      <Title from={1862} to={2184} size={size} rose={1} lines={["Made Just For", "Someone Special."]} box={box} />
      <Title from={2212} to={2396} size={wide ? size * 1.1 : 92} rose={wide ? 2 : 1} cues={wide ? [2212, 2250, 2300] : [2212, 2300]} lines={wide ? ["Create.", "Personalize.", "Share."] : ["Create. Personalize.", "Share."]} box={box} />
      <Ending at={S.ending - 8} />

      <Foreground />
      <AbsoluteFill style={{ backgroundColor: "#fdeedd", opacity: Math.max(1 - ramp(f, 0, 8), ramp(f, total - 22, total - 2)) }} />
      <Sound />
    </AbsoluteFill>
  );
};
