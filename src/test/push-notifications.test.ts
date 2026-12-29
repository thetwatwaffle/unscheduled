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
    expect(Object.keys(PUSH_EVENT_MESSAGES).sort()).toEqual(["announcement", "chat", "favorite_product", "lockdown", "mention", "new_vendor", "order_accepted", "order_buyer", "order_vendor", "private_message"]);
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
