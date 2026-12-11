import { describe, expect, it } from "vitest";
import * as failsafe from "@/lib/location-failsafe";
import { LOGIN_FAILED_MESSAGE, MAX_LOCATION_ACCURACY_M, checkLoginLocation, locationMatchAction, matchBadge } from "@/lib/location-failsafe";
import { accessMessage } from "@/lib/device-safety";

describe("login location reading", () => {
  it("accepts a precise reading inside valid ranges", () => {
    expect(checkLoginLocation({ lat: 40, lng: -100, accuracy: 20 })).toEqual({ ok: true, location: { lat: 40, lng: -100, accuracy: 20 } });
    expect(checkLoginLocation({ lat: -90, lng: 180, accuracy: MAX_LOCATION_ACCURACY_M }).ok).toBe(true);
  });
  it("refuses a missing reading with only the ordinary failed-login message", () => {
    for (const input of [undefined, null, {}, "40,-100", { lat: 40 }, { lat: "40", lng: "-100", accuracy: "5" }]) {
      expect(checkLoginLocation(input)).toEqual({ ok: false, message: "Username or password is incorrect." });
    }
  });
  it("rejects out-of-range or non-finite values", () => {
    for (const input of [{ lat: 90.1, lng: 0, accuracy: 5 }, { lat: 0, lng: -180.1, accuracy: 5 }, { lat: Number.NaN, lng: 0, accuracy: 5 }, { lat: 0, lng: 0, accuracy: 0 }, { lat: 0, lng: 0, accuracy: -3 }, { lat: 0, lng: 0, accuracy: Number.POSITIVE_INFINITY }]) {
      expect(checkLoginLocation(input)).toEqual({ ok: false, message: "Username or password is incorrect." });
    }
  });
  it("refuses a reading less precise than 500 m with the same words", () => {
    expect(checkLoginLocation({ lat: 40, lng: -100, accuracy: 500.1 })).toEqual({ ok: false, message: "Username or password is incorrect." });
    expect(checkLoginLocation({ lat: 40, lng: -100, accuracy: 9000 })).toEqual({ ok: false, message: "Username or password is incorrect." });
  });
  it("never repeats the reading in a message", () => {
    const result = checkLoginLocation({ lat: 12.345678, lng: 98.765432, accuracy: 9000 });
    expect(JSON.stringify(result)).not.toMatch(/12\.345678|98\.765432/);
  });
});

describe("location match decision", () => {
  it("lets a login through when no station is within 500 ft", () => {
    expect(locationMatchAction({ matched: false })).toEqual({ matched: false, action: "allow" });
  });
  it("locks the site on a match", () => {
    expect(locationMatchAction({ matched: true, known_false_positive: false, lockdown: true })).toEqual({ matched: true, action: "lockdown" });
  });
  it("lets a known false positive through without locking", () => {
    expect(locationMatchAction({ matched: true, known_false_positive: true, lockdown: false })).toEqual({ matched: true, action: "allow" });
  });
  it("locks when the result is contradictory or incomplete", () => {
    expect(locationMatchAction({ matched: true, known_false_positive: true, lockdown: true }).action).toBe("lockdown");
    expect(locationMatchAction({ matched: true }).action).toBe("lockdown");
  });
  it("fails closed, without locking the site, on an unreadable result", () => {
    for (const input of [null, undefined, "ok", {}, { matched: "yes" }]) expect(locationMatchAction(input).action).toBe("error");
  });
});

describe("what people are told", () => {
  it("shows members signed out by a lockdown or match only the ordinary failed-login message, and restricted members the revoked line", () => {
    expect(accessMessage("lockdown")).toBe("Username or password is incorrect.");
    for (const reason of ["revoked", null] as const) expect(accessMessage(reason)).toBe("Your account access has been revoked.");
    expect(accessMessage("relogin")).toBe("Please log in again.");
    expect(accessMessage("expired")).toBe("Your sign-in expired. Please log in again.");
  });
  it("never announces the check in any login message", () => {
    expect(LOGIN_FAILED_MESSAGE).toBe("Username or password is incorrect.");
    const messages = Object.entries(failsafe).filter(([name, value]) => name.endsWith("_MESSAGE") && typeof value === "string").map(([, value]) => value as string);
    expect(messages).toEqual(["Username or password is incorrect.", "Too many login attempts. Please try again in 10 minutes.", "Account access restricted.", "Your account access has been revoked.", "Could not sign in. Please try again."]);
    for (const message of messages) expect(message).not.toMatch(/location|gps|permission|paused|lockdown|police|station/i);
    expect(Object.keys(failsafe).filter((name) => /REQUIRED|IMPRECISE|DIALOG/.test(name))).toEqual([]);
  });
  it("labels events for the Admin", () => {
    expect(matchBadge({ known_false_positive: true, caused_lockdown: false })).toBe("Known false positive – site NOT locked");
    expect(matchBadge({ known_false_positive: false, caused_lockdown: true })).toBe("Site is locked down");
  });
});
