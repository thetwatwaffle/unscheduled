import { useRef, useState, type FocusEvent, type ChangeEvent } from "react";
import type { Json } from "@/integrations/supabase/types";

/** Serialize field writes; an older slow request must never overwrite a later edit. */
export function createAutosaveQueue(save: (key: string, value: Json) => Promise<void>) {
  let tail = Promise.resolve();
  const saved = new Map<string, string>();
  return {
    enqueue(key: string, value: Json) {
      const next = tail.then(async () => {
        const signature = JSON.stringify(value);
        if (saved.get(key) === signature) return;
        await save(key, value);
        saved.set(key, signature);
      });
      tail = next.catch(() => {});
      return next;
    },
    flush: () => tail,
  };
}

export function useFieldAutosave(save: (key: string, value: Json) => Promise<void>, success = "Saved automatically.") {
  const callback = useRef(save); callback.current = save;
  const queue = useRef<ReturnType<typeof createAutosaveQueue> | null>(null);
  if (!queue.current) queue.current = createAutosaveQueue((key, value) => callback.current(key, value));
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const latest = useRef(0);
  const failures = useRef(new Map<string, string>());
  const touched = useRef(new Set<string>());
  async function saveField(key: string, value: Json) {
    const request = ++latest.current;
    setStatus("Saving…");
    try {
      await queue.current!.enqueue(key, value);
      failures.current.delete(key);
      setError([...failures.current.values()].join(" "));
      if (request === latest.current) setStatus(success);
    } catch (e) {
      failures.current.set(key, e instanceof Error ? e.message : "Autosave failed. Your typing is still here; please retry.");
      setError([...failures.current.values()].join(" "));
      if (request === latest.current) setStatus("");
    }
  }
  function onBlur(event: FocusEvent<HTMLElement>) {
    const field = event.target;
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
    if (field instanceof HTMLInputElement && ["password", "file", "checkbox", "radio", "submit", "button"].includes(field.type)) return;
    const key = field.name || field.id;
    if (!key || /password|secret|passphrase|token|^pin|pin$|unlock.?code|emergency.?code/i.test(key)) return;
    // Merely tabbing through an unchanged field does not make a write.
    if (field.value === field.defaultValue && !touched.current.has(key)) return;
    touched.current.add(key);
    void saveField(key, field.value);
  }
  function onChange(event: ChangeEvent<HTMLElement>) {
    const field = event.target;
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) touched.current.add(field.name || field.id);
  }
  return { onChange, onBlur, saveField, flush: () => queue.current!.flush(), status, error };
}