import { z } from "zod";
import { enableNativePush, inNativeApp, nativePushFlag, nativePushToken } from "./native-app-push";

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

export type PushKind = "announcement" | "private_message" | "order_buyer" | "order_vendor" | "chat" | "lockdown" | "new_vendor" | "favorite_product" | "mention";

/** Fixed wording per event. Nothing here may name a member, message, product, price or address. */
export const PUSH_EVENT_MESSAGES: Record<PushKind, { title: string; body: string; path: string }> = {
  announcement: { title: "New announcement", body: "TRS staff posted a new announcement.", path: "/vault" },
  private_message: { title: "New private message", body: "You have a new encrypted message.", path: "/pgp-messages" },
  order_buyer: { title: "Order update", body: "One of your orders has been updated.", path: "/orders" },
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
