// Per-device group chat preferences: whether Enter sends, and the message text size.
import { useCallback, useEffect, useState } from "react";

export const CHAT_FONT_SIZES = [12, 14, 16, 18, 20, 22, 24] as const;
export const DEFAULT_CHAT_FONT_STEP = 2;
export type ChatPrefs = { enterSends: boolean; fontStep: number };
export const DEFAULT_CHAT_PREFS: ChatPrefs = { enterSends: false, fontStep: DEFAULT_CHAT_FONT_STEP };
const KEY = "trs-chat-prefs:v1";

export function clampFontStep(step: unknown): number {
  if (typeof step !== "number" || !Number.isFinite(step)) return DEFAULT_CHAT_FONT_STEP;
  return Math.min(CHAT_FONT_SIZES.length - 1, Math.max(0, Math.round(step)));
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
    return { enterSends: record["enterSends"] === true, fontStep: clampFontStep(record["fontStep"]) };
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
      const next = { enterSends: change.enterSends ?? current.enterSends, fontStep: clampFontStep(change.fontStep ?? current.fontStep) };
      try { window.localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked: applies until reload */ }
      return next;
    });
  }, []);
  return [prefs, update] as const;
}
