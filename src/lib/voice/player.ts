/** Playing a voice back. */
import { QUIET, Sound } from "@/lib/audio/sound";

export type { SoundState } from "@/lib/audio/sound";

export class VoiceSound extends Sound {
  constructor(src: string) {
    super(src, QUIET, "recording");
  }
}
