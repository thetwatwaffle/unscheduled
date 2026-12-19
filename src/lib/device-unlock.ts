import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

const statusSchema = z.object({
  hasPin: z.boolean(), unlocked: z.boolean(), remainingMs: z.number().int().min(0).max(30 * 60_000),
});
export type DeviceUnlockStatus = z.infer<typeof statusSchema>;
export async function readDeviceUnlockStatus(): Promise<DeviceUnlockStatus> {
  const { data, error } = await supabase.rpc("privacy_unlock_status");
  if (error) throw new Error("Unlock code status unavailable.");
  return statusSchema.parse(data);
}
export const deviceUnlockOptions = queryOptions({
  queryKey: ["privacy-unlock-status"], queryFn: readDeviceUnlockStatus,
  staleTime: 0, retry: false, refetchInterval: 10_000, refetchOnWindowFocus: "always" as const,
});

/** Extends an unlock that is still valid on the server; it can never unlock a locked device. */
export async function renewDeviceUnlock(): Promise<DeviceUnlockStatus> {
  const { data, error } = await supabase.rpc("renew_privacy_session");
  if (error) throw new Error("Unlock code status unavailable.");
  return statusSchema.parse(data);
}

// A reopened browser revokes, never grants, authority. The tab marker and the other-tab answer only decide
// whether to revoke: a reload or a second tab of a browser that stayed open keeps the server's unlock.
const OPEN_MARK = "trs-device-open";
const TAB_CHANNEL = "trs-device";
const TAB_ANSWER_MS = 250;
const pageId = Math.random().toString(36).slice(2);
let openedUser: string | null = null;
let opening: Promise<void> | undefined;
let answering: BroadcastChannel | undefined;

function tabWasOpen(userId: string) {
  try { return sessionStorage.getItem(OPEN_MARK) === userId; } catch { return false; }
}
function markTabOpen(userId: string) {
  try { sessionStorage.setItem(OPEN_MARK, userId); } catch { /* without the marker the next reload simply asks for the code */ }
}
function answerOtherTabs() {
  if (answering || typeof BroadcastChannel === "undefined") return;
  answering = new BroadcastChannel(TAB_CHANNEL);
  answering.onmessage = (event: MessageEvent<{ ask?: string; from?: string }>) => {
    if (event.data?.from !== pageId && event.data?.ask && event.data.ask === openedUser) answering?.postMessage({ open: openedUser });
  };
}
function anotherTabOpen(userId: string) {
  if (typeof BroadcastChannel === "undefined") return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    const channel = new BroadcastChannel(TAB_CHANNEL);
    const done = (found: boolean) => { window.clearTimeout(timer); channel.close(); resolve(found); };
    const timer = window.setTimeout(() => done(false), TAB_ANSWER_MS);
    channel.onmessage = (event: MessageEvent<{ open?: string }>) => { if (event.data?.open === userId) done(true); };
    channel.postMessage({ ask: userId, from: pageId });
  });
}

/** Prevent the first navigation revoking the server's freshly password-verified grant. This never grants access. */
export function rememberPasswordLogin(userId: string) {
  openedUser = userId;
  opening = Promise.resolve();
  markTabOpen(userId);
  answerOtherTabs();
}

export async function openDeviceForNavigation(userId: string) {
  if (openedUser !== userId) { openedUser = userId; opening = undefined; }
  if (!opening) {
    opening = (async () => {
      if (!tabWasOpen(userId) && !(await anotherTabOpen(userId))) {
        const { error } = await supabase.rpc("lock_privacy_session");
        if (error) throw new Error("Unlock code status unavailable.");
      }
      markTabOpen(userId);
      answerOtherTabs();
    })();
  }
  try { await opening; }
  catch (error) { opening = undefined; throw error; }
  return readDeviceUnlockStatus();
}
