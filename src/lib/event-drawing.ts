import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

// The raffle and giveaway drawing. The database picks every ball and keeps its number hidden until it lands;
// nothing here decides a winner.

export const MAX_WINNERS = 5;
/** The sphere shows at most this many balls so it stays smooth on phones; every ticket is still in the real draw. */
export const SPHERE_BALLS = 60;
export const DRAW_POLL_MS = 4000;

const entrySchema = z.object({ number: z.number(), label: z.string(), mine: z.boolean(), manual: z.boolean(), id: z.string().nullish(), name: z.string().nullish() });
const drawSchema = z.object({ id: z.string(), official: z.boolean(), place: z.number().nullable(), startedAt: z.string(), revealAt: z.string(), number: z.number().nullable(), label: z.string().nullable(), name: z.string().nullable(), mine: z.boolean().nullable() });
const drawingSchema = z.object({ now: z.string(), isOwner: z.boolean(), enabled: z.boolean(), kind: z.string(), name: z.string().nullable(), drawAt: z.string().nullable(), winnerCount: z.number(), repeatWinners: z.boolean(), prizes: z.array(z.string()), storeName: z.string().nullable(), entryCount: z.number(), entries: z.array(entrySchema).nullable(), draws: z.array(drawSchema) });

export type DrawingEntry = z.infer<typeof entrySchema>;
export type DrawingDraw = z.infer<typeof drawSchema>;
/** `clockAhead` is how far the site's clock is ahead of this device's, so every watcher sees the ball in the same place. */
export type Drawing = z.infer<typeof drawingSchema> & { clockAhead: number; fetchedAt: number };

async function loadDrawing(vendorId: string, withEntries: boolean): Promise<Drawing | null> {
  const { data, error } = await supabase.rpc("event_drawing", { _vendor_id: vendorId, _with_entries: withEntries });
  if (error) throw new Error("The drawing could not be loaded.");
  if (data === null) return null;
  const parsed = drawingSchema.safeParse(data);
  if (!parsed.success) throw new Error("The drawing could not be loaded.");
  const fetchedAt = Date.now();
  return { ...parsed.data, clockAhead: Date.parse(parsed.data.now) - fetchedAt, fetchedAt };
}

/** The whole drawing page, numbered list included; null when the member may not see this store's event. */
export const eventDrawingOptions = (vendorId: string) => queryOptions({
  queryKey: ["market", "drawing", vendorId, "full"], staleTime: 15_000, queryFn: () => loadDrawing(vendorId, true),
});
/** The balls drawn so far, without the list: small enough to re-check while someone watches. */
export const eventDrawingLiveOptions = (vendorId: string) => queryOptions({
  queryKey: ["market", "drawing", vendorId, "live"], staleTime: 0, queryFn: () => loadDrawing(vendorId, false),
});

export type MyEventEntry = { vendorId: string; storeName: string; eventName: string | null; kind: string; ticketNumber: number };
/** The member's own tickets in events running now, shown on My cart. */
export const myEventEntriesOptions = queryOptions({
  queryKey: ["market", "my-event-entries"], staleTime: 60_000,
  queryFn: async (): Promise<MyEventEntry[]> => {
    const { data, error } = await supabase.rpc("my_event_entries");
    if (error) throw new Error("Your event tickets could not be loaded.");
    return (data ?? []).map((row) => ({ vendorId: row.vendor_id, storeName: row.store_name, eventName: row.event_name, kind: row.kind, ticketNumber: row.ticket_number }));
  },
});

/** The database's own wording for a refused action, or a plain fallback for anything else. */
const problem = (error: { code?: string; message: string }, fallback: string) => new Error(error.code === "P0001" ? error.message : fallback);

export async function runEventDraw(vendorId: string) {
  const { error } = await supabase.rpc("run_event_draw", { _vendor_id: vendorId });
  if (error) throw problem(error, "The ball could not be drawn. Please try again.");
}
export async function addEventEntry(vendorId: string, username: string): Promise<number> {
  const { data, error } = await supabase.rpc("add_event_entry", { _vendor_id: vendorId, _username: username });
  if (error || typeof data !== "number") throw problem(error ?? { message: "" }, "The member could not be added. Please try again.");
  return data;
}
export async function removeEventEntry(ticketId: string) {
  const { error } = await supabase.rpc("remove_event_entry", { _ticket_id: ticketId });
  if (error) throw problem(error, "The ticket could not be removed. Please try again.");
}
export async function saveDrawRules(vendorId: string, rules: { winnerCount?: number; repeatWinners?: boolean }) {
  const { error } = await supabase.from("vendor_events").update({ ...(rules.winnerCount === undefined ? {} : { winner_count: rules.winnerCount }), ...(rules.repeatWinners === undefined ? {} : { repeat_winners: rules.repeatWinners }) }).eq("vendor_id", vendorId);
  if (error) throw problem(error, "The drawing rules could not be saved.");
}

export type DrawingStage = "practice" | "official" | "complete";
/** Before the end date every draw is a practice run; from the end date on, draws are real until every winner is drawn. */
export function drawingStage(drawAt: string | null, winnerCount: number, officialDrawn: number, nowMs: number): DrawingStage {
  if (!drawAt || !(Date.parse(drawAt) <= nowMs)) return "practice";
  return officialDrawn >= winnerCount ? "complete" : "official";
}

export type FlightStage = { phase: "suction" | "tube" | "drop" | "landed"; t: number };
/** Where a drawn ball is, from the share (0 to 1) of its journey that has passed. */
export function flightStage(share: number): FlightStage {
  if (!(share < 1)) return { phase: "landed", t: 1 };
  const p = Math.max(0, share);
  if (p < 0.05) return { phase: "suction", t: p / 0.05 };
  if (p < 0.96) return { phase: "tube", t: (p - 0.05) / 0.91 };
  return { phase: "drop", t: (p - 0.96) / 0.04 };
}
/** A slightly uneven pace through the tube that never runs backwards. */
export const tubePace = (t: number) => Math.max(0, Math.min(1, t + 0.03 * Math.sin(t * Math.PI * 6)));

/** The numbers shown on the balls in the sphere: tickets not yet drawn, spread evenly across the list when there are too many. */
export function sphereNumbers(numbers: readonly number[], drawn: readonly number[], cap = SPHERE_BALLS): number[] {
  const gone = new Set(drawn);
  const left = numbers.filter((n) => !gone.has(n));
  if (left.length <= cap) return left;
  return Array.from({ length: cap }, (_, i) => left[Math.floor((i * left.length) / cap)] ?? 0);
}
