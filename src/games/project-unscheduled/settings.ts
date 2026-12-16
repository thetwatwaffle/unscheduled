/** The one player setting so far: sound on or off, remembered on this device. */
import type * as Phaser from "phaser";
import { setVoiceVolume } from "./voice";

const KEY = "project-unscheduled:muted";

export function isMuted(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

/** Turns every sound (effects and voices) on or off. */
export function setMuted(game: Phaser.Game, muted: boolean): void {
  game.sound.mute = muted;
  setVoiceVolume(muted ? 0 : 0.9);
  try {
    window.localStorage.setItem(KEY, muted ? "1" : "0");
  } catch {
    /* private browsing: the choice lasts for this visit only */
  }
}
