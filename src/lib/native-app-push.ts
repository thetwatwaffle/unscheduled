/**
 * The TRS phone app is the website inside a WebToNative shell, where browser notifications do not exist.
 * The shell holds the phone's Firebase address instead and hands it over through its own bridge, so the
 * site can save it and send to it exactly like a browser's. No WebToNative script is loaded.
 */
type Reply = Record<string, unknown>;
type Hook = (raw: unknown) => void;
type AndroidShell = { getAndroidVersion?: unknown; registerNotification?: () => void; getRegistrationToken?: () => void; androidCBHook?: Hook };
type IosShell = { postMessage: (message: { action: string }) => void };
export type NativeHost = { WebToNativeInterface?: AndroidShell; webkit?: { messageHandlers?: { webToNativeInterface?: IosShell } }; iosCBHook?: Hook };
export type NativeAction = "registerNotification" | "getFCMToken";
export type NativePushResult = { status: "registered"; token: string } | { status: "denied-app" | "app-not-ready" };

export const NATIVE_PUSH_FLAG = "trs-app-notifications";
export const NATIVE_PUSH_OFF = "trs-app-notifications-off";
const REPLY_WAIT_MS = 12_000;
const waiting = new Map<NativeAction, (reply: Reply) => void>();
const ours = new WeakSet<Hook>();

function browserHost(): NativeHost | null {
  return typeof window === "undefined" ? null : (window as unknown as NativeHost);
}

function shells(host: NativeHost | null) {
  const android = host?.WebToNativeInterface?.getAndroidVersion ? host.WebToNativeInterface : undefined;
  const ios = android ? undefined : host?.webkit?.messageHandlers?.webToNativeInterface;
  return { android, ios };
}

/** True when the page is running inside the TRS phone app rather than a browser. */
export function inNativeApp(host: NativeHost | null = browserHost()) {
  const { android, ios } = shells(host);
  return Boolean(android ?? ios);
}

function receiver(previous: Hook | undefined): Hook {
  const hook: Hook = (raw) => {
    let reply: unknown = raw;
    if (typeof raw === "string") { try { reply = JSON.parse(raw); } catch { reply = null; } }
    if (reply && typeof reply === "object") {
      const data = reply as Reply;
      const name = typeof data["reqType"] === "string" ? data["reqType"] : data["type"];
      if (name === "registerNotification" || name === "getFCMToken") waiting.get(name)?.(data);
    }
    try { previous?.(raw); } catch { /* the shell's own listener must not break ours */ }
  };
  ours.add(hook);
  return hook;
}

function ask(host: NativeHost, action: NativeAction, waitMs: number): Promise<Reply | null> {
  const { android, ios } = shells(host);
  return new Promise((resolve) => {
    const finish = (reply: Reply | null) => { clearTimeout(timer); waiting.delete(action); resolve(reply); };
    const timer = setTimeout(() => finish(null), waitMs);
    waiting.set(action, finish);
    try {
      if (android) {
        if (!android.androidCBHook || !ours.has(android.androidCBHook)) android.androidCBHook = receiver(android.androidCBHook);
        const send = action === "registerNotification" ? android.registerNotification : android.getRegistrationToken;
        if (!send) { finish(null); return; }
        send.call(android);
      } else if (ios) {
        if (!host.iosCBHook || !ours.has(host.iosCBHook)) host.iosCBHook = receiver(host.iosCBHook);
        ios.postMessage({ action });
      } else finish(null);
    } catch { finish(null); }
  });
}

function tokenFrom(reply: Reply | null) {
  for (const key of ["firebaseToken", "token", "fcm_registration_token"]) {
    const value = reply?.[key];
    if (typeof value === "string" && value.length >= 20) return value;
  }
  return null;
}

/** Asks the phone for permission, then for its notification address. Call from a tap. */
export async function enableNativePush(host: NativeHost | null = browserHost(), waitMs = REPLY_WAIT_MS): Promise<NativePushResult> {
  if (!host || !inNativeApp(host)) return { status: "app-not-ready" };
  const registered = await ask(host, "registerNotification", waitMs);
  if (registered?.["permissionStatus"] === "NOT_ALLOWED") return { status: "denied-app" };
  const token = tokenFrom(registered) ?? tokenFrom(await ask(host, "getFCMToken", waitMs));
  return token ? { status: "registered", token } : { status: "app-not-ready" };
}

/** The address the server should forget when the member turns notifications off in the app. */
export async function nativePushToken(host: NativeHost | null = browserHost(), waitMs = REPLY_WAIT_MS) {
  if (!host || !inNativeApp(host)) return null;
  return tokenFrom(await ask(host, "getFCMToken", waitMs));
}

/** Remembers only that this phone's switch is on; the address itself is never kept in the browser. */
export function nativePushFlag(next?: boolean) {
  try {
    if (next === true) window.localStorage.setItem(NATIVE_PUSH_FLAG, "1");
    else if (next === false) window.localStorage.removeItem(NATIVE_PUSH_FLAG);
    return window.localStorage.getItem(NATIVE_PUSH_FLAG) === "1";
  } catch { return false; }
}

/** Remembers that the member turned alerts off on this phone, so signing in never switches them back on. */
export function nativePushOptOut(next?: boolean) {
  try {
    if (next === true) window.localStorage.setItem(NATIVE_PUSH_OFF, "1");
    else if (next === false) window.localStorage.removeItem(NATIVE_PUSH_OFF);
    return window.localStorage.getItem(NATIVE_PUSH_OFF) === "1";
  } catch { return false; }
}
