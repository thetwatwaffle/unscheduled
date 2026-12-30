/**
 * Chat pictures and custom emojis are fetched with the member's own sign-in and kept in this tab's memory.
 * No shareable link is issued: storage re-checks access on every file.
 */
import { useEffect, useState, type RefObject } from "react";
import { supabase } from "@/integrations/supabase/client";

export type ChatFileBucket = "chat-images" | "chat-emojis" | "badges";
const SHOWABLE = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const AT_ONCE = 6;

let owner: string | undefined;
const held = new Map<string, string>();
const fetching = new Map<string, Promise<string | null>>();
let running = 0;
const waiting: (() => void)[] = [];

export function forgetChatFiles(): void {
  for (const address of held.values()) URL.revokeObjectURL(address);
  held.clear(); fetching.clear(); owner = undefined;
}

async function turn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  running++;
  try { return await work(); } finally { running--; waiting.shift()?.(); }
}

export function heldChatFile(bucket: ChatFileBucket, path: string): string | null {
  return held.get(`${bucket}/${path}`) ?? null;
}

export async function loadChatFile(bucket: ChatFileBucket, path: string): Promise<string | null> {
  const key = `${bucket}/${path}`;
  const { data: auth } = await supabase.auth.getSession();
  const userId = auth.session?.user.id;
  if (!userId) { forgetChatFiles(); return null; }
  if (owner !== userId) { forgetChatFiles(); owner = userId; }
  const ready = held.get(key);
  if (ready) return ready;
  const already = fetching.get(key);
  if (already) return already;
  const started = turn(() => supabase.storage.from(bucket).download(path))
    .then(({ data, error }) => {
      // Nothing for a member who signed out or changed meanwhile, and nothing that is not a plain picture.
      if (error || !data || owner !== userId || !SHOWABLE.includes(data.type)) return null;
      const address = URL.createObjectURL(data);
      held.set(key, address);
      return address;
    })
    .catch(() => null)
    .finally(() => { fetching.delete(key); });
  fetching.set(key, started);
  return started;
}

/** The in-memory address of a private chat file once it has arrived; `wanted` delays the fetch until it is needed. */
export function useChatFile(bucket: ChatFileBucket, path: string, wanted = true): string | null {
  const [address, setAddress] = useState<string | null>(() => heldChatFile(bucket, path));
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    void loadChatFile(bucket, path).then((next) => { if (live) setAddress(next); });
    return () => { live = false; };
  }, [bucket, path, wanted]);
  return address;
}

/** Turns true once the element is on, or close to, the screen and stays true. */
export function useNearScreen(target: RefObject<Element | null>): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = target.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === "undefined") { setNear(true); return; }
    const observer = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) setNear(true); }, { rootMargin: "800px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, [target, near]);
  return near;
}
