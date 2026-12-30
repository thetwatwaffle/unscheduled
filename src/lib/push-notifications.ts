import { z } from "zod";
import { enableNativePush, inNativeApp, nativePushFlag, nativePushOptOut, nativePushToken, type NativeHost } from "./native-app-push";

export const PUSH_WORKER_PATH = "/firebase-messaging-sw.js";
export const pushTokenSchema = z.object({ token: z.string().min(20).max(4096) });

export type PushStatus = "registered" | "not-configured" | "unsupported" | "open-in-new-tab" | "denied" | "denied-app" | "app-not-ready" | "failed";
export type PushResult = { status: "registered"; token: string } | { status: Exclude<PushStatus, "registered"> };

export const PUSH_STATUS_MESSAGE: Record<PushStatus, string> = {
  registered: "Notifications are on for this device.",
  "not-configured": "Notifications are not set up for this website yet.",
  unsupported: "This browser cannot receive notifications. On iPhone, add TRS to your Home Screen first, then try again from there.",
  "open-in-new-tab": "Open the website in its own tab to turn on notifications.",
  denied: "Notifications are blocked for this website. Allow them in your browser's site settings, then try again.",
  "denied-app": "Notifications are blocked for the TRS app. Allow them in your phone's settings under Apps, then try again.",
  "app-not-ready": "This version of the app cannot receive notifications yet. Install the latest version, then try again.",
  failed: "Notifications could not be changed. Please try again.",
};

type PushEnv = Partial<Record<"apiKey" | "projectId" | "appId" | "vapidKey", string | undefined>>;

/** Firebase needs the sender id, which is the second part of the app id (1:<sender>:web:<hash>). */
export function firebaseWebConfig(env: PushEnv) {
  const messagingSenderId = env.appId?.split(":")[1] ?? "";
  if (!env.apiKey || !env.projectId || !env.appId || !env.vapidKey || !messagingSenderId) return null;
  return { vapidKey: env.vapidKey, options: { apiKey: env.apiKey, projectId: env.projectId, appId: env.appId, messagingSenderId } };
}

function browserConfig() {
  const env = import.meta.env;
  return firebaseWebConfig({
    apiKey: env["VITE_LOVABLE_CONNECTOR_FIREBASE_MESSAGING_WEB_API_KEY"] as string | undefined,
    projectId: env["VITE_LOVABLE_CONNECTOR_FIREBASE_MESSAGING_PROJECT_ID"] as string | undefined,
    appId: env["VITE_LOVABLE_CONNECTOR_FIREBASE_MESSAGING_APP_ID"] as string | undefined,
    vapidKey: env["VITE_LOVABLE_CONNECTOR_FIREBASE_MESSAGING_VAPID_KEY"] as string | undefined,
  });
}

async function messagingFor(config: NonNullable<ReturnType<typeof firebaseWebConfig>>) {
  const [{ initializeApp, getApps }, messagingModule] = await Promise.all([import("firebase/app"), import("firebase/messaging")]);
  if (!(await messagingModule.isSupported())) return null;
  const app = getApps()[0] ?? initializeApp(config.options);
  return { messaging: messagingModule.getMessaging(app), getToken: messagingModule.getToken, deleteToken: messagingModule.deleteToken };
}

/** True when this browser already holds a notification subscription for the site. Loads no Firebase code. */
export async function pushEnabledOnThisDevice() {
  if (inNativeApp()) return nativePushFlag();
  if (typeof window === "undefined" || !("Notification" in window) || !("serviceWorker" in navigator)) return false;
  if (Notification.permission !== "granted") return false;
  try {
    const registration = await navigator.serviceWorker.getRegistration(PUSH_WORKER_PATH);
    return Boolean(await registration?.pushManager.getSubscription());
  } catch { return false; }
}

/** Call from a click handler: browsers ignore permission requests without a user gesture. */
export async function enablePush(): Promise<PushResult> {
  if (inNativeApp()) {
    const result = await enableNativePush();
    nativePushFlag(result.status === "registered");
    if (result.status === "registered") nativePushOptOut(false);
    return result;
  }
  const config = browserConfig();
  if (!config) return { status: "not-configured" };
  if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) return { status: "unsupported" };
  if (window.top !== window.self) return { status: "open-in-new-tab" };
  try {
    const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (permission !== "granted") return { status: "denied" };
    const firebase = await messagingFor(config);
    if (!firebase) return { status: "unsupported" };
    const serviceWorkerRegistration = await navigator.serviceWorker.register(PUSH_WORKER_PATH);
    await navigator.serviceWorker.ready;
    const token = await firebase.getToken(firebase.messaging, { vapidKey: config.vapidKey, serviceWorkerRegistration });
    return token ? { status: "registered", token } : { status: "failed" };
  } catch { return { status: "failed" }; }
}

/** Removes this browser's subscription and returns the token the server should forget, if any. */
export async function disablePush(): Promise<string | null> {
  if (inNativeApp()) {
    nativePushFlag(false);
    nativePushOptOut(true);
    return nativePushToken();
  }
  const config = browserConfig();
  const registration = await navigator.serviceWorker.getRegistration(PUSH_WORKER_PATH);
  let token: string | null = null;
  if (config && registration && Notification.permission === "granted") {
    try {
      const firebase = await messagingFor(config);
      if (firebase) {
        token = await firebase.getToken(firebase.messaging, { vapidKey: config.vapidKey, serviceWorkerRegistration: registration });
        await firebase.deleteToken(firebase.messaging);
      }
    } catch { /* still drop the local subscription below */ }
  }
  const subscription = await registration?.pushManager.getSubscription();
  await subscription?.unsubscribe();
  return token || null;
}

export const PUSH_CHANGED_EVENT = "trs-push-changed";
const tried = new Set<string>();

/**
 * In the TRS phone app alerts are on by default: after sign-in the phone is asked once per app visit
 * and its address saved, unless the member turned alerts off on this phone or the phone refuses.
 * Browsers are left alone, because they only allow the question from a tap.
 */
export async function autoEnableAppPush(userId: string, save: (token: string) => Promise<boolean>, host?: NativeHost, waitMs?: number): Promise<"on" | "skipped" | "blocked" | "unavailable"> {
  if (!userId || !inNativeApp(host) || nativePushOptOut() || tried.has(userId)) return "skipped";
  tried.add(userId);
  const result = await enableNativePush(host, waitMs);
  if (result.status === "denied-app") { nativePushFlag(false); nativePushOptOut(true); return "blocked"; }
  if (result.status !== "registered") return "unavailable";
  let saved = false;
  try { saved = await save(result.token); } catch { saved = false; }
  if (!saved) { tried.delete(userId); return "unavailable"; }
  nativePushFlag(true);
  window.dispatchEvent(new Event(PUSH_CHANGED_EVENT));
  return "on";
}

export type PushKind = "announcement" | "private_message" | "order_buyer" | "order_vendor" | "chat" | "lockdown" | "new_vendor" | "favorite_product" | "mention" | "order_accepted"
  | "order_shipped" | "order_declined" | "order_cancelled" | "order_new" | "dispute_opened" | "dispute_settled_buyer" | "dispute_settled_vendor" | "invite_access" | "raffle_winner";

/** Fixed wording per event. Nothing here may name a member, message, product, price or address. */
export const PUSH_EVENT_MESSAGES: Record<PushKind, { title: string; body: string; path: string }> = {
  announcement: { title: "New announcement", body: "TRS staff posted a new announcement.", path: "/vault" },
  private_message: { title: "New private message", body: "You have a new encrypted message.", path: "/pgp-messages" },
  order_buyer: { title: "Order update", body: "One of your orders has been updated.", path: "/orders" },
  order_accepted: { title: "Your order has been accepted", body: "A vendor accepted one of your orders.", path: "/orders" },
  order_shipped: { title: "Your order has shipped", body: "A vendor marked one of your orders as shipped.", path: "/orders" },
  order_declined: { title: "Your order was declined", body: "A vendor declined one of your orders.", path: "/orders" },
  order_cancelled: { title: "Your order was cancelled", body: "One of your orders has been cancelled.", path: "/orders" },
  dispute_settled_buyer: { title: "Dispute settled", body: "The dispute on one of your orders has been settled.", path: "/orders" },
  order_new: { title: "New order received", body: "Your store has a new order waiting for you.", path: "/vendor-orders" },
  dispute_opened: { title: "Dispute opened", body: "A buyer opened a dispute on one of your store's orders.", path: "/vendor-orders" },
  dispute_settled_vendor: { title: "Dispute settled", body: "The dispute on one of your store's orders has been settled.", path: "/vendor-orders" },
  invite_access: { title: "You can now make invite links", body: "You've been given the ability to invite people to TRS.", path: "/admin/invites" },
  raffle_winner: { title: "You won a raffle!", body: "One of your tickets was drawn. Log in to see the details.", path: "/market" },
  order_vendor: { title: "Order update", body: "One of your store's orders has been updated.", path: "/vendor-orders" },
  chat: { title: "Group chat", body: "There is new activity in a conversation you joined.", path: "/chat" },
  mention: { title: "You were mentioned", body: "Someone tagged you in group chat.", path: "/chat" },
  lockdown: { title: "TRS lockdown", body: "The website is locked down. Access is paused until it reopens.", path: "/" },
  new_vendor: { title: "New vendor", body: "A new vendor has joined TRS Markets.", path: "/market" },
  favorite_product: { title: "New listing", body: "Your favorite vendor added a new product.", path: "/market" },
};

export function pushEventMessage(kind: string) {
  return Object.hasOwn(PUSH_EVENT_MESSAGES, kind) ? PUSH_EVENT_MESSAGES[kind as PushKind] : null;
}
