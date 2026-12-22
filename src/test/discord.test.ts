import { describe, expect, it } from "vitest";
import { announcementPayload, canManageDiscord, discordAnnouncementSchema } from "../lib/discord-schema";
import { buildUpdateAnnouncement, discordUpdateSchema, getPreparedUpdateNotes, nextUpdateVersion } from "../lib/update-notes";

const requestId = "bb567b81-efc2-4f78-b766-53fb94e3ade9";

describe("Discord administration", () => {
  it("requires active administrator access", () => {
    expect(canManageDiscord(true, true)).toBe(true);
    expect(canManageDiscord(false, true)).toBe(false);
    expect(canManageDiscord(true, false)).toBe(false);
    expect(canManageDiscord(false, false)).toBe(false);
  });
  it("accepts announcements only, not order or application notifications", () => {
    expect(discordAnnouncementSchema.safeParse({ kind: "announcement", content: "Community update", requestId }).success).toBe(true);
    for (const kind of ["order", "application"]) {
      expect(discordAnnouncementSchema.safeParse({ kind, content: "Private update", requestId }).success).toBe(false);
    }
  });
  it("enforces Discord's 2000-character message limit", () => {
    expect(discordAnnouncementSchema.safeParse({ kind: "announcement", content: "a".repeat(2000), requestId }).success).toBe(true);
    expect(discordAnnouncementSchema.safeParse({ kind: "announcement", content: "a".repeat(2001), requestId }).success).toBe(false);
  });
  it("uses the same nonce on retries and disables automatic mentions", () => {
    const data = discordAnnouncementSchema.parse({ kind: "announcement", content: "@everyone update", requestId });
    const payload = announcementPayload(data);
    expect(payload.nonce).toBe("bb567b81efc24f78b76653fb");
    expect(announcementPayload(data).nonce).toBe(payload.nonce);
    expect(payload.enforce_nonce).toBe(true);
    expect(payload.allowed_mentions.parse).toEqual([]);
  });
  it("suggests the next version after 1.0.0.6", () => {
    expect(nextUpdateVersion("1.0.0.6")).toBe("1.0.0.7");
    expect(nextUpdateVersion("1.0.0.9")).toBe("1.0.0.10");
  });
  it("prepares notes only for a version that has prepared notes", () => {
    expect(getPreparedUpdateNotes("1.0.0.6").length).toBeGreaterThan(0);
    expect(getPreparedUpdateNotes("1.0.0.8").length).toBeGreaterThan(0);
    expect(discordUpdateSchema.safeParse({ version: "1.0.0.8", notes: getPreparedUpdateNotes("1.0.0.8"), requestId: crypto.randomUUID() }).success).toBe(true);
    expect(getPreparedUpdateNotes("1.0.0.9")).toBe("");
  });
  it("adds the version title and enforces the update-note length limit", () => {
    const notes = "A".repeat(1800);
    expect(buildUpdateAnnouncement("1.0.0.6", notes)).toBe(`**TRS website update — v1.0.0.6**\n${notes}`);
    expect(discordUpdateSchema.safeParse({ version: "1.0.0.6", notes, requestId }).success).toBe(true);
    expect(discordUpdateSchema.safeParse({ version: "1.0.0.6", notes: `${notes}A`, requestId }).success).toBe(false);
    expect(discordUpdateSchema.safeParse({ version: "1.0.6", notes: "Update", requestId }).success).toBe(false);
  });
});
