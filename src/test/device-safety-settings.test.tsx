import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeviceSafetySettings, PrivacyLock } from "@/components/device-safety";
import { PRIVACY_LOCK_AFTER_MS } from "@/lib/device-safety";
import { markVoiceCall } from "@/lib/voice-in-call";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

let storedPin: string | null;
let client: QueryClient;
let serverUnlocked: boolean;

beforeEach(() => {
  sessionStorage.clear();
  storedPin = null;
  serverUnlocked = false;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  rpc.mockReset();
  rpc.mockImplementation(async (name: string, args?: { _current?: string; _pin?: string | null }) => {
    if (name === "privacy_unlock_status") return { data: { hasPin: storedPin !== null, unlocked: storedPin === null || serverUnlocked, remainingMs: serverUnlocked ? 30 * 60_000 : 0 }, error: null };
    if (name === "renew_privacy_session") return { data: { hasPin: storedPin !== null, unlocked: storedPin === null || serverUnlocked, remainingMs: serverUnlocked ? 20 * 60_000 : 0 }, error: null };
    if (name === "lock_privacy_session") { serverUnlocked = false; return { data: null, error: null }; }
    if (name === "privacy_pin_status") return { data: storedPin !== null, error: null };
    if (name === "verify_privacy_pin") { serverUnlocked = args?._pin === storedPin; return { data: serverUnlocked ? "ok" : "wrong", error: null }; }
    if (name === "set_privacy_pin") {
      if (storedPin !== null && args?._current !== storedPin) return { error: { message: "Your current unlock code is incorrect." } };
      storedPin = args?._pin ?? null;
      serverUnlocked = true;
      return { error: null };
    }
    throw new Error(`Unexpected RPC: ${name}`);
  });
});

afterEach(() => {
  cleanup();
  client.clear();
  sessionStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function openSettings() {
  render(<QueryClientProvider client={client}><PrivacyLock><DeviceSafetySettings /></PrivacyLock></QueryClientProvider>);
  await screen.findByRole("button", { name: "Save codes" });
  await waitFor(() => expect(screen.getByRole("button", { name: "Save codes" })).toBeEnabled());
}

function fillNewCodes() {
  fireEvent.change(screen.getByLabelText(storedPin ? "New unlock code" : "Unlock code"), { target: { value: "483726" } });
  fireEvent.change(screen.getByLabelText("Emergency PIN"), { target: { value: "918254" } });
}

describe("device safety PIN settings", () => {
  it("rejects emergency PINs outside six to eight digits without sending a save", async () => {
    await openSettings();
    fillNewCodes();
    for (const code of ["1234", "12345", "123456789", "abc123"]) {
      fireEvent.change(screen.getByLabelText("Emergency PIN"), { target: { value: code } });
      fireEvent.click(screen.getByRole("button", { name: "Save codes" }));
      expect(screen.getByRole("alert")).toHaveTextContent("Emergency PIN must be 6 to 8 digits.");
      expect(storedPin).toBeNull();
    }
    expect(rpc.mock.calls.filter(([name]) => name === "set_privacy_pin")).toHaveLength(0);
  });

  it("keeps the ordinary unlock code at four to eight digits and requires different codes", async () => {
    await openSettings();
    fireEvent.change(screen.getByLabelText("Unlock code"), { target: { value: "123456" } });
    fireEvent.change(screen.getByLabelText("Emergency PIN"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Save codes" }));
    expect(screen.getByRole("alert")).toHaveTextContent("The emergency PIN must be different from the unlock code.");
    fireEvent.change(screen.getByLabelText("Unlock code"), { target: { value: "1234" } });
    fireEvent.click(screen.getByRole("button", { name: "Save codes" }));
    await screen.findByText("Codes saved.");
    expect(storedPin).toBe("1234");
  });

  it("sets up codes once without a current code, updates the form, and keeps this session unlocked", async () => {
    const timers = vi.spyOn(window, "setTimeout");
    await openSettings();
    fillNewCodes();
    fireEvent.click(screen.getByRole("button", { name: "Save codes" }));
    await screen.findByText("Codes saved.");
    expect(screen.getByLabelText("Current unlock code")).toBeInTheDocument();
    expect(screen.getByLabelText("New unlock code")).toHaveValue("");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(rpc.mock.calls.filter(([name]) => name === "set_privacy_pin")).toEqual([
      ["set_privacy_pin", { _current: "", _pin: "483726", _panic: "918254" }],
    ]);
    const idle = timers.mock.calls.filter(([fn, delay]) => delay === PRIVACY_LOCK_AFTER_MS && String(fn).includes("lock")).at(-1)?.[0];
    expect(idle).toBeTypeOf("function");
    act(() => { if (typeof idle === "function") idle(); });
    expect(screen.getByRole("heading", { name: "Enter your code" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Unlock code"), { target: { value: "483726" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Unlock" })); });
    expect(await screen.findByRole("button", { name: "Save codes" })).toBeInTheDocument();
  });

  it("rejects changing saved codes without the correct current code", async () => {
    storedPin = "123456";
    serverUnlocked = true;
    await openSettings();
    fillNewCodes();
    fireEvent.change(screen.getByLabelText("Current unlock code"), { target: { value: "111111" } });
    fireEvent.click(screen.getByRole("button", { name: "Save codes" }));
    await screen.findByRole("alert");
    expect(storedPin).toBe("123456");
    expect(screen.getByRole("button", { name: "Save codes" })).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Current unlock code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Save codes" }));
    await screen.findByText("Codes saved.");
    expect(storedPin).toBe("483726");
  });

  it("removes saved codes and immediately returns to the initial setup form", async () => {
    storedPin = "483726";
    serverUnlocked = true;
    await openSettings();
    fireEvent.change(screen.getByLabelText("Current unlock code"), { target: { value: "483726" } });
    const remove = screen.getByRole("button", { name: "Remove unlock code" });
    const submit = new Event("submit", { bubbles: true, cancelable: true });
    Object.defineProperty(submit, "submitter", { value: remove });
    fireEvent(remove.closest("form")!, submit);
    await screen.findByText("Unlock code removed.");
    expect(screen.queryByLabelText("Current unlock code")).not.toBeInTheDocument();
    expect(storedPin).toBeNull();
  });

  it("allows retrying a failed request without claiming codes were saved", async () => {
    await openSettings();
    fillNewCodes();
    rpc.mockRejectedValueOnce(new Error("Offline"));
    fireEvent.click(screen.getByRole("button", { name: "Save codes" }));
    await screen.findByRole("alert");
    await waitFor(() => expect(screen.getByRole("button", { name: "Save codes" })).toBeEnabled());
    expect(storedPin).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save codes" }));
    await screen.findByText("Codes saved.");
    expect(storedPin).toBe("483726");
  });
  it("ignores a forged browser unlock flag and requires server verification", async () => {
    storedPin = "483726";
    sessionStorage.setItem("trs-privacy-unlocked", "1");
    client.setQueryData(["market", "orders"], [{ recipient_name: "Private recipient" }]);
    render(<QueryClientProvider client={client}><PrivacyLock><DeviceSafetySettings /></PrivacyLock></QueryClientProvider>);
    await screen.findByRole("heading", { name: "Enter your code" });
    expect(screen.queryByRole("button", { name: "Save codes" })).not.toBeInTheDocument();
    await waitFor(() => expect(client.getQueryData(["market", "orders"])).toBeUndefined());
    fireEvent.change(screen.getByLabelText("Unlock code"), { target: { value: "111111" } });
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    await screen.findByRole("alert");
    expect(screen.queryByRole("button", { name: "Save codes" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Unlock code"), { target: { value: "483726" } });
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    await screen.findByRole("button", { name: "Save codes" });
  });

  it("never shows private children when the status request fails", async () => {
    rpc.mockRejectedValue(new Error("Offline"));
    render(<QueryClientProvider client={client}><PrivacyLock><p>Private order details</p></PrivacyLock></QueryClientProvider>);
    await screen.findByRole("alert");
    expect(screen.queryByText("Private order details")).not.toBeInTheDocument();
  });

  it("keeps idle locking independent of status polling and revokes the server grant", async () => {
    storedPin = "483726"; serverUnlocked = true;
    const timers = vi.spyOn(window, "setTimeout");
    await openSettings();
    const idle = timers.mock.calls.filter(([fn, delay]) => delay === PRIVACY_LOCK_AFTER_MS && String(fn).includes("lock")).at(-1)?.[0];
    expect(idle).toBeTypeOf("function");
    const idleCount = timers.mock.calls.filter(([fn, delay]) => delay === PRIVACY_LOCK_AFTER_MS && String(fn).includes("lock")).length;
    await act(async () => { client.setQueryData(["privacy-unlock-status"], { hasPin: true, unlocked: true, remainingMs: 29 * 60_000 }); });
    expect(timers.mock.calls.filter(([fn, delay]) => delay === PRIVACY_LOCK_AFTER_MS && String(fn).includes("lock"))).toHaveLength(idleCount);
    await act(async () => { if (typeof idle === "function") idle(); });
    expect(screen.getByRole("heading", { name: "Enter your code" })).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith("lock_privacy_session");
    expect(serverUnlocked).toBe(false);
  });

  it("locks when the server's maximum lifetime ends even without an idle event", async () => {
    storedPin = "483726"; serverUnlocked = true;
    const timers = vi.spyOn(window, "setTimeout");
    await openSettings();
    const expiry = timers.mock.calls.find(([fn]) => String(fn).includes("fetchQuery"))?.[0];
    expect(expiry).toBeTypeOf("function");
    serverUnlocked = false;
    await act(async () => { if (typeof expiry === "function") expiry(); });
    expect(screen.getByRole("heading", { name: "Enter your code" })).toBeInTheDocument();
    expect(serverUnlocked).toBe(false);
  });

  it("rechecks an old expiry timer instead of revoking a grant renewed by another tab", async () => {
    storedPin = "483726"; serverUnlocked = true;
    const timers = vi.spyOn(window, "setTimeout");
    await openSettings();
    const expiry = timers.mock.calls.find(([fn]) => String(fn).includes("fetchQuery"))?.[0];
    expect(expiry).toBeTypeOf("function");
    await act(async () => { if (typeof expiry === "function") expiry(); });
    expect(screen.getByRole("button", { name: "Save codes" })).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith("lock_privacy_session");
  });

  it("replaces the old idle timer with a full twenty-minute absence timer on switching apps", async () => {
    storedPin = "483726"; serverUnlocked = true;
    const timers = vi.spyOn(window, "setTimeout");
    const clear = vi.spyOn(window, "clearTimeout");
    await openSettings();
    const idleIndex = timers.mock.calls.findIndex(([fn, delay]) => delay === PRIVACY_LOCK_AFTER_MS && String(fn).includes("lock"));
    expect(idleIndex).toBeGreaterThanOrEqual(0);
    const oldIdle = timers.mock.results[idleIndex]?.value;
    let now = Date.now(); vi.spyOn(Date, "now").mockImplementation(() => now);
    now += 10 * 60_000;
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    await act(async () => { fireEvent(document, new Event("visibilitychange")); });
    expect(clear).toHaveBeenCalledWith(oldIdle);
    now += 11 * 60_000;
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    await act(async () => { fireEvent(document, new Event("visibilitychange")); });
    expect(screen.getByRole("button", { name: "Save codes" })).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith("lock_privacy_session");
  });

  it("locks after twenty minutes in another app and revokes the server grant", async () => {
    storedPin = "483726"; serverUnlocked = true;
    await openSettings();
    let now = Date.now(); vi.spyOn(Date, "now").mockImplementation(() => now);
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    fireEvent(document, new Event("visibilitychange"));
    now += PRIVACY_LOCK_AFTER_MS;
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    await act(async () => { fireEvent(document, new Event("visibilitychange")); });
    expect(screen.getByRole("heading", { name: "Enter your code" })).toBeInTheDocument();
    expect(serverUnlocked).toBe(false);
    expect(rpc).toHaveBeenCalledWith("lock_privacy_session");
  });

  it("keeps the page and unsaved typing after nineteen minutes in another app, without asking for the code", async () => {
    storedPin = "483726"; serverUnlocked = true;
    await openSettings();
    fireEvent.change(screen.getByLabelText("New unlock code"), { target: { value: "5555" } });
    let now = Date.now(); vi.spyOn(Date, "now").mockImplementation(() => now);
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    fireEvent(document, new Event("visibilitychange"));
    now += 19 * 60_000;
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    await act(async () => { fireEvent(document, new Event("visibilitychange")); });
    expect(screen.queryByRole("heading", { name: "Enter your code" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("New unlock code")).toHaveValue("5555");
    expect(rpc).not.toHaveBeenCalledWith("lock_privacy_session");
    expect(rpc).toHaveBeenCalledWith("renew_privacy_session");
  });

  it("does not lock when the page is merely left, such as opening a photo picker", async () => {
    storedPin = "483726"; serverUnlocked = true;
    await openSettings();
    await act(async () => { fireEvent(window, new Event("pagehide")); });
    expect(screen.queryByRole("heading", { name: "Enter your code" })).not.toBeInTheDocument();
    expect(serverUnlocked).toBe(true);
  });

  it("keeps an open page and its typing when one status check fails", async () => {
    storedPin = "483726"; serverUnlocked = true;
    await openSettings();
    fireEvent.change(screen.getByLabelText("New unlock code"), { target: { value: "5555" } });
    client.setQueryData(["market", "orders"], [{ id: "kept" }]);
    rpc.mockRejectedValueOnce(new Error("Offline"));
    await act(async () => { await client.refetchQueries({ queryKey: ["privacy-unlock-status"] }).catch(() => undefined); });
    expect(screen.getByLabelText("New unlock code")).toHaveValue("5555");
    expect(screen.queryByText("Unlock code status unavailable.")).not.toBeInTheDocument();
    expect(client.getQueryData(["market", "orders"])).toEqual([{ id: "kept" }]);
  });

  it("extends the unlock while the member keeps using the page", async () => {
    storedPin = "483726"; serverUnlocked = true;
    await openSettings();
    await act(async () => { fireEvent.keyDown(window, { key: "a" }); });
    expect(rpc.mock.calls.filter(([name]) => name === "renew_privacy_session")).toHaveLength(1);
    await act(async () => { fireEvent.keyDown(window, { key: "b" }); });
    expect(rpc.mock.calls.filter(([name]) => name === "renew_privacy_session")).toHaveLength(1);
  });

  it("does not ask for the code while the member is in a voice chat, and counts time away again once the call ends", async () => {
    storedPin = "483726"; serverUnlocked = true;
    const call = {};
    await openSettings();
    let now = Date.now(); vi.spyOn(Date, "now").mockImplementation(() => now);
    await act(async () => { markVoiceCall(call, true); });
    expect(rpc).toHaveBeenCalledWith("renew_privacy_session");
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    await act(async () => { fireEvent(document, new Event("visibilitychange")); });
    now += 3 * PRIVACY_LOCK_AFTER_MS;
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    await act(async () => { fireEvent(document, new Event("visibilitychange")); });
    expect(screen.queryByRole("heading", { name: "Enter your code" })).not.toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith("lock_privacy_session");
    // The call ends while the page is off screen: the twenty minutes start from that moment.
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    await act(async () => { markVoiceCall(call, false); });
    now += PRIVACY_LOCK_AFTER_MS;
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    await act(async () => { fireEvent(document, new Event("visibilitychange")); });
    expect(screen.getByRole("heading", { name: "Enter your code" })).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith("lock_privacy_session");
  });

});

