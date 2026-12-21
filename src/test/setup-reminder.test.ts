import { describe, expect, it } from "vitest";
import { pendingSetupSteps } from "@/lib/setup-status";
import { deliverQueuedEmails } from "@/lib/email-notifications.server";

const none = { hasPin: false, hasPasskey: false, hasPush: false, emailNotifications: false, hasPgpKey: false };

describe("setup reminder", () => {
  it("lists all four steps for a member who has done none", () => {
    expect(pendingSetupSteps(none, true)).toEqual(["pin", "passkey", "notifications", "pgp"]);
  });
  it("leaves out each step the member has completed", () => {
    expect(pendingSetupSteps({ ...none, hasPin: true, hasPgpKey: true }, true)).toEqual(["passkey", "notifications"]);
  });
  it("counts notifications as done with either a device or email", () => {
    expect(pendingSetupSteps({ ...none, hasPush: true }, true)).not.toContain("notifications");
    expect(pendingSetupSteps({ ...none, emailNotifications: true }, true)).not.toContain("notifications");
  });
  it("stops reminding once everything is done", () => {
    expect(pendingSetupSteps({ hasPin: true, hasPasskey: true, hasPush: false, emailNotifications: true, hasPgpKey: true }, true)).toEqual([]);
  });
  it("does not ask for a passkey on a browser that cannot make one", () => {
    expect(pendingSetupSteps({ ...none, hasPin: true, hasPush: true, hasPgpKey: true }, false)).toEqual([]);
  });
});

describe("email notifications", () => {
  it("sends fixed wording only and skips unknown kinds", async () => {
    const sent: { to: string; data: { title: string; body: string; url: string }; key: string }[] = [];
    const admin = { rpc: async () => ({ data: [
      { user_id: "u1", kind: "mention", email: "a@example.com", queued_at: "2026-12-21T00:00:00Z" },
      { user_id: "u2", kind: "unknown", email: "b@example.com", queued_at: "2026-12-21T00:00:00Z" },
    ], error: null }) };
    const result = await deliverQueuedEmails(admin, async (to, data, key) => { sent.push({ to, data, key }); return true; });
    expect(result).toEqual({ sent: 1, failed: 0 });
    expect(sent).toEqual([{ to: "a@example.com", data: { title: "You were mentioned", body: "Someone tagged you in group chat.", url: "https://trshub.info/chat" }, key: "member-notification:u1:mention:2026-12-21T00:00:00Z" }]);
  });
  it("counts a failed email without stopping the rest", async () => {
    const admin = { rpc: async () => ({ data: [
      { user_id: "u1", kind: "chat", email: "a@example.com", queued_at: "t" }, { user_id: "u2", kind: "chat", email: "b@example.com", queued_at: "t" },
    ], error: null }) };
    let calls = 0;
    const result = await deliverQueuedEmails(admin, async () => { calls += 1; if (calls === 1) throw new Error("x"); return true; });
    expect(result).toEqual({ sent: 1, failed: 1 });
  });
});
