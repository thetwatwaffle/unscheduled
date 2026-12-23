import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const eventKinds = ["raffle", "giveaway"] as const;
export type EventKind = (typeof eventKinds)[number];
export const eventKindLabels: Record<EventKind, string> = { raffle: "Raffle event", giveaway: "Giveaway event" };

export const ticketRules = ["order", "amount"] as const;
export type TicketRule = (typeof ticketRules)[number];
export const ticketRuleLabels: Record<TicketRule, string> = { order: "One ticket per order", amount: "One ticket per dollar amount spent" };
export const MIN_TICKET_AMOUNT_CENTS = 100;
export const MAX_TICKETS_PER_ORDER = 1000;

export const MAX_PRIZES = 10;
export const eventTextLimits = { name: 80, prize: 200, howToEnter: 1000, eligibility: 500, winnerNotice: 500, otherDetails: 2000 } as const;

/** What the vendor writes for customers to read; empty text means "not filled in". */
export type EventDetails = { name: string; startsAt: string | null; howToEnter: string; prizes: string[]; eligibility: string; winnerNotice: string; otherDetails: string };
export const emptyEventDetails: EventDetails = { name: "", startsAt: null, howToEnter: "", prizes: [], eligibility: "", winnerNotice: "", otherDetails: "" };
export type StoreEvent = { enabled: boolean; kind: EventKind; drawAt: string | null; ticketRule: TicketRule; ticketAmountCents: number | null } & EventDetails;

/** Trims the vendor's wording and drops prize rows left blank. */
export function cleanEventDetails(details: EventDetails): EventDetails {
  return { name: details.name.trim(), startsAt: details.startsAt, howToEnter: details.howToEnter.trim(), prizes: details.prizes.map((p) => p.trim()).filter(Boolean), eligibility: details.eligibility.trim(), winnerNotice: details.winnerNotice.trim(), otherDetails: details.otherDetails.trim() };
}

export type EventPhase = "upcoming" | "running" | "ended";
/** Whether an event has yet to start, is running, or is past its end date. */
export function eventPhase(event: { startsAt: string | null; drawAt: string | null }, now: Date): EventPhase {
  const t = now.getTime();
  if (event.drawAt && new Date(event.drawAt).getTime() <= t) return "ended";
  if (event.startsAt && new Date(event.startsAt).getTime() > t) return "upcoming";
  return "running";
}

/** Tickets one order earns; mirrors issue_raffle_ticket in the database (items total, shipping excluded). */
export function ticketsForOrder(rule: TicketRule, amountCents: number | null, itemsCents: number): number {
  if (rule !== "amount" || amountCents === null || amountCents < MIN_TICKET_AMOUNT_CENTS) return 1;
  return Math.min(MAX_TICKETS_PER_ORDER, Math.floor(Math.max(0, itemsCents) / amountCents));
}
export type StoreEventView = StoreEvent & { ticketCount: number; myTickets: number[]; cancelledAt: string | null };

const toKind = (value: string | null | undefined): EventKind => (value === "giveaway" ? "giveaway" : "raffle");

/** What a vendor must fix before their event settings can be saved; empty when they are fine. */
export function eventSettingsProblem(settings: StoreEvent, now: Date): string {
  const tooLong: [string, string, number][] = [["The event name", settings.name, eventTextLimits.name], ["How to enter", settings.howToEnter, eventTextLimits.howToEnter], ["Who can enter", settings.eligibility, eventTextLimits.eligibility], ["The winners section", settings.winnerNotice, eventTextLimits.winnerNotice], ["Other details", settings.otherDetails, eventTextLimits.otherDetails]];
  for (const [label, text, limit] of tooLong) if (text.length > limit) return `${label} can be at most ${limit} characters.`;
  if (settings.prizes.length > MAX_PRIZES) return `List at most ${MAX_PRIZES} prizes.`;
  if (settings.prizes.some((p) => !p.trim() || p.length > eventTextLimits.prize)) return `Each prize needs a description of ${eventTextLimits.prize} characters or fewer.`;
  if (settings.startsAt && settings.drawAt && new Date(settings.startsAt).getTime() >= new Date(settings.drawAt).getTime()) return "The start date must be before the end date.";
  if (settings.kind === "raffle" && settings.ticketRule === "amount" && (settings.ticketAmountCents === null || settings.ticketAmountCents < MIN_TICKET_AMOUNT_CENTS)) return "Enter the amount that earns one ticket, $1.00 or more.";
  if (!settings.enabled || settings.kind !== "raffle") return "";
  if (!settings.drawAt) return "Choose the end date and time, when the raffle will be held.";
  const at = new Date(settings.drawAt).getTime();
  if (Number.isNaN(at)) return "Choose the end date and time, when the raffle will be held.";
  if (at <= now.getTime()) return "Choose an end date in the future.";
  return "";
}

/** Time left until the raffle, or null once it is due. */
export function raffleCountdown(drawAt: string, now: Date): { days: number; hours: number; minutes: number; seconds: number } | null {
  const left = Math.floor((new Date(drawAt).getTime() - now.getTime()) / 1000);
  if (!Number.isFinite(left) || left <= 0) return null;
  return { days: Math.floor(left / 86400), hours: Math.floor((left % 86400) / 3600), minutes: Math.floor((left % 3600) / 60), seconds: left % 60 };
}

/** A stored time as the value of a date-and-time field, in the member's own time zone. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** A shop's event as the signed-in member may see it: null when Events is off (the owner always gets their settings). */
export const storeEventOptions = (vendorId: string) => queryOptions({
  queryKey: ["market", "store-event", vendorId],
  staleTime: 30_000,
  queryFn: async (): Promise<StoreEventView | null> => {
    const { data, error } = await supabase.from("vendor_events").select("enabled,kind,draw_at,ticket_rule,ticket_amount_cents,name,starts_at,how_to_enter,prizes,eligibility,winner_notice,other_details,cancelled_at,round").eq("vendor_id", vendorId).maybeSingle();
    if (error) throw new Error("Events could not be loaded.");
    if (!data) return null;
    const kind = toKind(data.kind);
    let ticketCount = 0; let myTickets: number[] = [];
    if (data.enabled) {
      const [count, mine] = await Promise.all([
        supabase.rpc("vendor_raffle_ticket_count", { _vendor_id: vendorId }),
        supabase.from("vendor_raffle_tickets").select("ticket_number").eq("vendor_id", vendorId).eq("round", data.round).order("created_at"),
      ]);
      ticketCount = count.data ?? 0;
      myTickets = (mine.data ?? []).map((row) => row.ticket_number);
    }
    return { enabled: data.enabled, kind, drawAt: data.draw_at, ticketRule: data.ticket_rule === "amount" ? "amount" : "order", ticketAmountCents: data.ticket_amount_cents, name: data.name ?? "", startsAt: data.starts_at, howToEnter: data.how_to_enter ?? "", prizes: data.prizes, eligibility: data.eligibility ?? "", winnerNotice: data.winner_notice ?? "", otherDetails: data.other_details ?? "", ticketCount, myTickets, cancelledAt: data.cancelled_at };
  },
});

export async function saveStoreEvent(vendorId: string, settings: StoreEvent) {
  const d = cleanEventDetails(settings);
  const { error } = await supabase.from("vendor_events").upsert({ vendor_id: vendorId, enabled: settings.enabled, kind: settings.kind, draw_at: settings.drawAt, ticket_rule: settings.ticketRule, ticket_amount_cents: settings.ticketRule === "amount" ? settings.ticketAmountCents : null, name: d.name || null, starts_at: d.startsAt, how_to_enter: d.howToEnter || null, prizes: d.prizes, eligibility: d.eligibility || null, winner_notice: d.winnerNotice || null, other_details: d.otherDetails || null }, { onConflict: "vendor_id" });
  if (error) throw new Error("Your event settings could not be saved.");
}

/** Ends the vendor's running event: it leaves the store at once and its tickets are removed. */
export async function cancelStoreEvent(vendorId: string) {
  const { error } = await supabase.rpc("cancel_vendor_event", { _vendor_id: vendorId });
  if (error) throw new Error("The event could not be cancelled. Please try again.");
}
