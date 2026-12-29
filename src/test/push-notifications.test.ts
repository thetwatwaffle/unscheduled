import { describe, expect, it } from "vitest";
import { firebaseWebConfig, pushTokenSchema, PUSH_EVENT_MESSAGES, pushEventMessage } from "@/lib/push-notifications";
import { deliverQueuedPushes } from "@/lib/push-notifications.server";

const full = { apiKey: "key", projectId: "trshub", appId: "1:169351081240:web:abc", vapidKey: "vapid" };

describe("notification setup", () => {
  it("takes the sender id from the app id", () => {
    expect(firebaseWebConfig(full)?.options.messagingSenderId).toBe("169351081240");
  });
  it("counts as not configured when any detail is missing or the app id has no sender", () => {
    expect(firebaseWebConfig({ ...full, vapidKey: undefined })).toBeNull();
    expect(firebaseWebConfig({ ...full, appId: "nosender" })).toBeNull();
  });
  it("rejects device tokens that are too short", () => {
    expect(pushTokenSchema.safeParse({ token: "short" }).success).toBe(false);
  });
});

describe("notification events", () => {
  it("covers every event the owner chose and ignores unknown kinds", () => {
    expect(Object.keys(PUSH_EVENT_MESSAGES).sort()).toEqual(["announcement", "chat", "dispute_opened", "dispute_settled_buyer", "dispute_settled_vendor", "favorite_product", "invite_access", "lockdown", "mention", "new_vendor", "order_accepted", "order_buyer", "order_cancelled", "order_declined", "order_new", "order_shipped", "order_vendor", "private_message", "raffle_winner"]);
    expect(pushEventMessage("constructor")).toBeNull();
  });
  it("sends each claimed alert once and forgets dead devices", async () => {
    const removed: string[][] = [];
    const admin = {
      rpc: async () => ({ data: [{ token: "live-device", kind: "private_message" }, { token: "dead-device", kind: "chat" }, { token: "odd", kind: "unknown" }], error: null }),
      from: () => ({ delete: () => ({ in: async (_column: "token", values: string[]) => { removed.push(values); return { error: null }; } }) }),
    };
    const calls: string[] = [];
    const result = await deliverQueuedPushes(admin, async (token, message) => { calls.push(`${token}:${message.title}`); return token === "dead-device" ? "stale" : "sent"; });
    expect(calls).toEqual(["live-device:New private message", "dead-device:Group chat"]);
    expect(result).toEqual({ sent: 1, failed: 0, removed: 1 });
    expect(removed).toEqual([["dead-device"]]);
  });
});

describe("Order accepted notice", () => {
  it("tells the buyer their order has been accepted, and only for a vendor's acceptance", async () => {
    const { readFileSync } = await import("node:fs");
    expect(pushEventMessage("order_accepted")?.title).toBe("Your order has been accepted");
    const sql = readFileSync("drizzle/migrations/0162_order_accepted_notification.sql", "utf8");
    expect(sql).toContain("CASE WHEN NEW.kind = 'vendor_accepted' AND NEW.to_status = 'accepted' THEN 'order_accepted' ELSE 'order_buyer' END");
  });
});

describe("Step-specific order, invite and raffle notices", () => {
  it("gives each main step its own wording and keeps raffle wins back until the ball lands", async () => {
    const { readFileSync } = await import("node:fs");
    const sql = readFileSync("drizzle/migrations/0163_more_member_emails.sql", "utf8");
    expect(pushEventMessage("order_shipped")?.title).toBe("Your order has shipped");
    expect(pushEventMessage("order_new")?.path).toBe("/vendor-orders");
    for (const rule of [
      "WHEN NEW.to_status = 'shipped' THEN 'order_shipped'",
      "WHEN NEW.to_status = 'rejected' THEN 'order_declined'",
      "WHEN NEW.to_status = 'cancelled' THEN 'order_cancelled'",
      "WHEN NEW.kind = 'manual_order_placed' THEN 'order_new'",
      "WHEN NEW.to_status = 'disputed' THEN 'dispute_opened'",
      "'raffle_winner', NEW.reveal_at",
      "IF NEW.official AND NEW.winner_id IS NOT NULL THEN",
    ]) expect(sql).toContain(rule);
    // Both queues leave a notice alone until its time has come.
    expect(sql.match(/WHERE o\.created_at <= now\(\)/g)?.length).toBe(2);
  });
});
