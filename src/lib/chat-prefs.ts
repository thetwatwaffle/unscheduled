// Per-device group chat preferences: whether Enter sends, the message text size, and how tall the voice window is.
import { useCallback, useEffect, useState } from "react";

export const CHAT_FONT_SIZES = [12, 14, 16, 18, 20, 22, 24] as const;
export const DEFAULT_CHAT_FONT_STEP = 2;
/** The voice window on top of a voice channel's chat, as a percentage of the room's height. Owner asked for a sixth to start with (29 Dec 2026). */
export const DEFAULT_VOICE_SHARE = 100 / 6;
export const MIN_VOICE_SHARE = 8;
export const MAX_VOICE_SHARE = 70;
export type ChatPrefs = { enterSends: boolean; fontStep: number; voiceShare: number };
export const DEFAULT_CHAT_PREFS: ChatPrefs = { enterSends: false, fontStep: DEFAULT_CHAT_FONT_STEP, voiceShare: DEFAULT_VOICE_SHARE };
const KEY = "trs-chat-prefs:v1";

export function clampFontStep(step: unknown): number {
  if (typeof step !== "number" || !Number.isFinite(step)) return DEFAULT_CHAT_FONT_STEP;
  return Math.min(CHAT_FONT_SIZES.length - 1, Math.max(0, Math.round(step)));
}

/** Keeps the voice window between a thin strip and most of the room, so the chat under it never disappears. */
export function clampVoiceShare(share: unknown): number {
  if (typeof share !== "number" || !Number.isFinite(share)) return DEFAULT_VOICE_SHARE;
  return Math.min(MAX_VOICE_SHARE, Math.max(MIN_VOICE_SHARE, share));
}

export function chatFontSize(step: number): number {
  return CHAT_FONT_SIZES[clampFontStep(step)] ?? 16;
}

export function parseChatPrefs(raw: string | null): ChatPrefs {
  if (!raw) return DEFAULT_CHAT_PREFS;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return DEFAULT_CHAT_PREFS;
    const record = value as Record<string, unknown>;
    return { enterSends: record["enterSends"] === true, fontStep: clampFontStep(record["fontStep"]), voiceShare: clampVoiceShare(record["voiceShare"]) };
  } catch { return DEFAULT_CHAT_PREFS; }
}

/** Enter sends only when the member switched it on; Shift+Enter always starts a new line. */
export function enterShouldSend(prefs: ChatPrefs, event: { key: string; shiftKey: boolean; isComposing?: boolean }): boolean {
  return prefs.enterSends && event.key === "Enter" && !event.shiftKey && !event.isComposing;
}

export function useChatPrefs() {
  const [prefs, setPrefs] = useState<ChatPrefs>(DEFAULT_CHAT_PREFS);
  useEffect(() => {
    try { setPrefs(parseChatPrefs(window.localStorage.getItem(KEY))); } catch { /* storage blocked: keep defaults */ }
  }, []);
  const update = useCallback((change: Partial<ChatPrefs>) => {
    setPrefs((current) => {
      const next = { enterSends: change.enterSends ?? current.enterSends, fontStep: clampFontStep(change.fontStep ?? current.fontStep), voiceShare: clampVoiceShare(change.voiceShare ?? current.voiceShare) };
      try { window.localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked: applies until reload */ }
      return next;
    });
  }, []);
  return [prefs, update] as const;
}
