// Priority speaker and screen sharing rules for voice rooms. Browser-safe.

/** How loud everyone else plays while the priority speaker is talking (1 is normal). */
export const PRIORITY_QUIET_VOLUME = 0.2;
/** A voice level at or above this counts as talking (the voice service reports 0 to 1). */
export const PRIORITY_TALK_LEVEL = 0.03;
/** Others stay turned down this long after the priority speaker's last sound, so pauses between words don't pump the volume. */
export const PRIORITY_HOLD_MS = 800;

/** Who the site says is the priority speaker in a room (a member id), and whether I may hand it to someone. */
export interface VoicePriority { speakerId: string | null; canGive: boolean }
export const NO_PRIORITY: VoicePriority = { speakerId: null, canGive: false };

/** Where the priority speaker comes from. `give(null)` hands it back to the default speaker. */
export interface VoicePrioritySource {
  load: () => Promise<VoicePriority>;
  give: (userId: string | null) => Promise<VoicePriority>;
}

/** The site's answer, read defensively. */
export function readVoicePriority(answer: unknown): VoicePriority {
  if (typeof answer !== "object" || answer === null) return NO_PRIORITY;
  const row = answer as Record<string, unknown>;
  const speaker = row["speaker"];
  return { speakerId: typeof speaker === "string" && speaker ? speaker : null, canGive: row["can_give"] === true };
}

/** True while the priority speaker is talking, or stopped only a moment ago. */
export function priorityTalking(lastLoudMs: number | null, nowMs: number): boolean {
  return lastLoudMs !== null && nowMs - lastLoudMs <= PRIORITY_HOLD_MS;
}

/** How loud one person plays for me: everyone but the priority speaker is turned down while they talk. */
export function listenVolume(priorityIsTalking: boolean, thisIsThePrioritySpeaker: boolean): number {
  return priorityIsTalking && !thisIsThePrioritySpeaker ? PRIORITY_QUIET_VOLUME : 1;
}

/**
 * What the browser is asked for when a member shares their screen: one window or one tab, picture only.
 * Browsers that understand `monitorTypeSurfaces` (Chrome, Edge) do not offer the whole screen at all;
 * the others still let the member pick it.
 */
export function screenShareRequest() {
  return { video: { displaySurface: "window" }, audio: false, monitorTypeSurfaces: "exclude", surfaceSwitching: "include" } as const;
}
