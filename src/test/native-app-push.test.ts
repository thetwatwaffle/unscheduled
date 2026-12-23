import { describe, expect, it } from "vitest";
import { enableNativePush, inNativeApp, nativePushToken, type NativeHost } from "@/lib/native-app-push";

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
