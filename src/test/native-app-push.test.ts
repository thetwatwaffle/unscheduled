import { describe, expect, it } from "vitest";
import { enableNativePush, inNativeApp, NATIVE_PUSH_FLAG, nativePushOptOut, nativePushToken, type NativeHost } from "@/lib/native-app-push";

const TOKEN = "phone-address-0123456789abcdef";

function androidApp(replies: { register?: object | null; token?: object | null }) {
  const host: NativeHost = {};
  const answer = (reply: object | null | undefined) => { if (reply) queueMicrotask(() => host.WebToNativeInterface?.androidCBHook?.(JSON.stringify(reply))); };
  host.WebToNativeInterface = {
    getAndroidVersion: () => "14",
    registerNotification: () => answer(replies.register),
    getRegistrationToken: () => answer(replies.token),
  };
  return host;
}

describe("notifications inside the phone app", () => {
  it("treats an ordinary browser as not the app", async () => {
    expect(inNativeApp({})).toBe(false);
    expect(await enableNativePush({}, 20)).toEqual({ status: "app-not-ready" });
  });
  it("saves the phone's address once the member allows notifications", async () => {
    const host = androidApp({ register: { type: "registerNotification", permissionStatus: "ALLOWED", firebaseToken: TOKEN } });
    expect(await enableNativePush(host, 200)).toEqual({ status: "registered", token: TOKEN });
  });
  it("reports a refusal instead of an address when the phone blocks the app", async () => {
    const host = androidApp({ register: { type: "registerNotification", permissionStatus: "NOT_ALLOWED", firebaseToken: TOKEN } });
    expect(await enableNativePush(host, 200)).toEqual({ status: "denied-app" });
  });
  it("falls back to asking for the address directly", async () => {
    const host = androidApp({ register: { type: "registerNotification", permissionStatus: "ALLOWED" }, token: { type: "getFCMToken", fcm_registration_token: TOKEN } });
    expect(await enableNativePush(host, 200)).toEqual({ status: "registered", token: TOKEN });
    expect(await nativePushToken(host, 200)).toBe(TOKEN);
  });
  it("gives up when the app never answers, as when Firebase is not switched on in it", async () => {
    expect(await enableNativePush(androidApp({}), 20)).toEqual({ status: "app-not-ready" });
  });
  it("keeps the app's own listener working", async () => {
    const host = androidApp({ token: { type: "getFCMToken", fcm_registration_token: TOKEN } });
    const seen: unknown[] = [];
    if (host.WebToNativeInterface) host.WebToNativeInterface.androidCBHook = (raw) => { seen.push(raw); };
    expect(await nativePushToken(host, 200)).toBe(TOKEN);
    expect(seen).toHaveLength(1);
  });
});

describe("notifications on by default in the phone app", () => {
  const allowed = { register: { type: "registerNotification", permissionStatus: "ALLOWED", firebaseToken: TOKEN } };
  const fresh = async () => { window.localStorage.clear(); return (await import("@/lib/push-notifications")).autoEnableAppPush; };

  it("saves the phone after sign-in without a tap, once per app visit", async () => {
    const auto = await fresh();
    const saved: string[] = [];
    const save = async (token: string) => { saved.push(token); return true; };
    expect(await auto("member-a", save, androidApp(allowed), 200)).toBe("on");
    expect(saved).toEqual([TOKEN]);
    expect(window.localStorage.getItem(NATIVE_PUSH_FLAG)).toBe("1");
    expect(await auto("member-a", save, androidApp(allowed), 200)).toBe("skipped");
    expect(saved).toHaveLength(1);
  });
  it("leaves browsers alone", async () => {
    const auto = await fresh();
    expect(await auto("member-b", async () => true, {}, 20)).toBe("skipped");
  });
  it("stays off for a member who turned alerts off on this phone", async () => {
    const auto = await fresh();
    nativePushOptOut(true);
    let asked = false;
    expect(await auto("member-c", async () => { asked = true; return true; }, androidApp(allowed), 200)).toBe("skipped");
    expect(asked).toBe(false);
  });
  it("does not ask again after the phone refuses", async () => {
    const auto = await fresh();
    const refused = androidApp({ register: { type: "registerNotification", permissionStatus: "NOT_ALLOWED" } });
    expect(await auto("member-d", async () => true, refused, 200)).toBe("blocked");
    expect(nativePushOptOut()).toBe(true);
  });
  it("tries again later when the phone could not be saved", async () => {
    const auto = await fresh();
    expect(await auto("member-e", async () => false, androidApp(allowed), 200)).toBe("unavailable");
    expect(window.localStorage.getItem(NATIVE_PUSH_FLAG)).toBeNull();
    expect(await auto("member-e", async () => true, androidApp(allowed), 200)).toBe("on");
  });
});
