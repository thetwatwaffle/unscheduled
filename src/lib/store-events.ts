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

export type StoreEvent = { enabled: boolean; kind: EventKind; drawAt: string | null; ticketRule: TicketRule; ticketAmountCents: number | null };

/** Tickets one order earns; mirrors issue_raffle_ticket in the database (items total, shipping excluded). */
export function ticketsForOrder(rule: TicketRule, amountCents: number | null, itemsCents: number): number {
  if (rule !== "amount" || amountCents === null || amountCents < MIN_TICKET_AMOUNT_CENTS) return 1;
  return Math.min(MAX_TICKETS_PER_ORDER, Math.floor(Math.max(0, itemsCents) / amountCents));
}
export type StoreEventView = StoreEvent & { ticketCount: number; myTickets: number[] };

const toKind = (value: string | null | undefined): EventKind => (value === "giveaway" ? "giveaway" : "raffle");

/** What a vendor must fix before their event settings can be saved; empty when they are fine. */
export function eventSettingsProblem(settings: StoreEvent, now: Date): string {
  if (settings.kind === "raffle" && settings.ticketRule === "amount" && (settings.ticketAmountCents === null || settings.ticketAmountCents < MIN_TICKET_AMOUNT_CENTS)) return "Enter the amount that earns one ticket, $1.00 or more.";
  if (!settings.enabled || settings.kind !== "raffle") return "";
  if (!settings.drawAt) return "Choose the date and time the raffle will be held.";
  const at = new Date(settings.drawAt).getTime();
  if (Number.isNaN(at)) return "Choose the date and time the raffle will be held.";
  if (at <= now.getTime()) return "Choose a raffle date in the future.";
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
    const { data, error } = await supabase.from("vendor_events").select("enabled,kind,draw_at,ticket_rule,ticket_amount_cents").eq("vendor_id", vendorId).maybeSingle();
    if (error) throw new Error("Events could not be loaded.");
    if (!data) return null;
    const kind = toKind(data.kind);
    let ticketCount = 0; let myTickets: number[] = [];
    if (kind === "raffle") {
      const [count, mine] = await Promise.all([
        supabase.rpc("vendor_raffle_ticket_count", { _vendor_id: vendorId }),
        supabase.from("vendor_raffle_tickets").select("ticket_number").eq("vendor_id", vendorId).order("created_at"),
      ]);
      ticketCount = count.data ?? 0;
      myTickets = (mine.data ?? []).map((row) => row.ticket_number);
    }
    return { enabled: data.enabled, kind, drawAt: data.draw_at, ticketRule: data.ticket_rule === "amount" ? "amount" : "order", ticketAmountCents: data.ticket_amount_cents, ticketCount, myTickets };
  },
});

export async function saveStoreEvent(vendorId: string, settings: StoreEvent) {
  const { error } = await supabase.from("vendor_events").upsert({ vendor_id: vendorId, enabled: settings.enabled, kind: settings.kind, draw_at: settings.drawAt, ticket_rule: settings.ticketRule, ticket_amount_cents: settings.ticketRule === "amount" ? settings.ticketAmountCents : null }, { onConflict: "vendor_id" });
  if (error) throw new Error("Your event settings could not be saved.");
}
