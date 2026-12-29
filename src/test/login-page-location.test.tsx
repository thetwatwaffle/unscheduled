// The login page must never hint at the location check or a lockdown; other refusals keep their own wording.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";

const { verify, login, setSession, remember, navigate } = vi.hoisted(() => ({ verify: vi.fn(), login: vi.fn(), setSession: vi.fn(), remember: vi.fn(), navigate: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({ options, useSearch: () => ({}) }),
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
  useNavigate: () => navigate,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/components/account-frame", () => ({ AccountFrame: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/account-session", () => ({ useAccountSession: () => null }));
vi.mock("@/lib/accounts.functions", () => ({ verifyMemberCredentials: verify, loginMember: login }));
vi.mock("@/lib/account-emails.functions", () => ({ finishEmailConfirmations: vi.fn(async () => ({ confirmed: false })) }));
vi.mock("@/lib/device-unlock", () => ({ rememberPasswordLogin: remember }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { setSession } } }));

import { Route } from "@/routes/auth";
vi.mock("@/lib/location-failsafe", async (original) => ({ ...(await original<typeof import("@/lib/location-failsafe")>()), locationCheckPaused: () => false }));
import { warmUpLoginLocation } from "@/lib/login-location-warmup";

const LoginPage = (Route as unknown as { options: { component: ComponentType } }).options.component;
function setGeolocation(value: unknown) {
  if (value === undefined) { Reflect.deleteProperty(navigator, "geolocation"); return; }
  Object.defineProperty(navigator, "geolocation", { configurable: true, value });
}
async function submitLogin() {
  render(<LoginPage />);
  fireEvent.change(screen.getByLabelText("Display name or email"), { target: { value: "member" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "ordinary-password-123" } });
  fireEvent.click(screen.getByRole("button", { name: "Log in" }));
  await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
}
function expectOneOrdinaryFailure(message = "Username or password is incorrect.") {
  expect(screen.getAllByRole("alert")).toHaveLength(1);
  expect(screen.getByRole("alert").textContent).toBe(message);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.queryByRole("button", { name: /try again|cancel/i })).toBeNull();
  // The agreement link is the only place the word may appear on the login card.
  const text = (document.body.textContent ?? "").replace("Location Data Agreement", "").replace(message, "");
  expect(text).not.toMatch(/location|gps|permission|retry|try again|lockdown|paused|restricted|muted|too many|could not/i);
  expect(document.title).not.toMatch(/location|paused|restricted|muted|failed/i);
  expect(screen.getByRole("button", { name: "Log in" })).toBeTruthy();
  expect(setSession).not.toHaveBeenCalled();
}
function expectOnlyLoginFailed() {
  expectOneOrdinaryFailure();
  expect(login).not.toHaveBeenCalled();
}

beforeEach(() => { vi.clearAllMocks(); verify.mockResolvedValue({ success: true, locationRequired: true }); });
afterEach(() => { cleanup(); setGeolocation(undefined); sessionStorage.clear(); });

describe("login page when the location reading fails", () => {
  it("does not reuse a successful warm-up or treat it as a pass; sign-in still requests a fresh reading", async () => {
    const getCurrentPosition = vi.fn()
      .mockImplementationOnce((ok) => ok({ coords: { latitude: 40, longitude: -100, accuracy: 10 } }))
      .mockImplementationOnce((_ok, fail) => fail({ code: 1 }));
    setGeolocation({ getCurrentPosition });
    render(<a href="/auth" onClick={(event) => { warmUpLoginLocation(event); event.preventDefault(); }}>Open login</a>);
    fireEvent.click(screen.getByRole("link", { name: "Open login" }));
    expect(verify).not.toHaveBeenCalled();
    expect(login).not.toHaveBeenCalled();
    cleanup();
    await submitLogin();
    expect(getCurrentPosition).toHaveBeenCalledTimes(2);
    expectOnlyLoginFailed();
  });
  it("preserves the Admin exemption when the successful password check requires no location", async () => {
    const getCurrentPosition = vi.fn();
    setGeolocation({ getCurrentPosition });
    verify.mockResolvedValue({ success: true, locationRequired: false });
    login.mockResolvedValue({ success: false, message: "Username or password is incorrect." });
    await submitLogin();
    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(login).toHaveBeenCalledWith({ data: { username: "member", password: "ordinary-password-123" } });
  });
  it("shows only the ordinary failed-login line when the device denies, cannot find, or times out", async () => {
    for (const code of [1, 2, 3]) {
      setGeolocation({ getCurrentPosition: (_ok: unknown, fail: (error: { code: number }) => void) => fail({ code }) });
      await submitLogin();
      expectOnlyLoginFailed();
      cleanup();
    }
  });
  it("shows only the ordinary failed-login line when the browser has no location support", async () => {
    setGeolocation(undefined);
    await submitLogin();
    expectOnlyLoginFailed();
  });
  it("never shows a location status while waiting for the reading", async () => {
    setGeolocation({ getCurrentPosition: () => undefined });
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText("Display name or email"), { target: { value: "member" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "ordinary-password-123" } });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    await waitFor(() => expect(verify).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Signing in…" })).toBeTruthy());
    expect(screen.queryByRole("status")).toBeNull();
    expect((document.body.textContent ?? "").replace("Location Data Agreement", "")).not.toMatch(/location|checking/i);
    expect(login).not.toHaveBeenCalled();
  });
});

describe("login page for every other refused login", () => {
  const refused = { success: false, message: "Username or password is incorrect." };
  const reading = { getCurrentPosition: (ok: (position: unknown) => void) => ok({ coords: { latitude: 40, longitude: -100, accuracy: 10 } }) };
  it("shows the same single line when the password step refuses (wrong password, lockdown)", async () => {
    verify.mockResolvedValue(refused);
    await submitLogin();
    expectOnlyLoginFailed();
  });
  it("shows the attempt-limit, restricted and muted wording the server sends, and nothing else", async () => {
    for (const message of ["Too many login attempts. Please try again in 10 minutes.", "Account access restricted.", "You have violated the rules and are muted for 24 hours."]) {
      verify.mockResolvedValue({ success: false, message });
      await submitLogin();
      expectOneOrdinaryFailure(message);
      expect(login).not.toHaveBeenCalled();
      cleanup();
    }
  });
  it("shows the same single line when the sign-in step refuses (match, search failure, imprecise reading)", async () => {
    setGeolocation(reading); login.mockResolvedValue(refused);
    await submitLogin();
    expectOneOrdinaryFailure();
    expect(login).toHaveBeenCalledTimes(1);
  });
  it("shows only the could-not-sign-in line on a network or server error at either step", async () => {
    verify.mockRejectedValue(new Error("Account service unavailable."));
    await submitLogin();
    expectOneOrdinaryFailure("Could not sign in. Please try again.");
    expect(login).not.toHaveBeenCalled();
    cleanup();
    verify.mockResolvedValue({ success: true, locationRequired: true }); setGeolocation(reading); login.mockRejectedValue(new Error("Failed to fetch"));
    await submitLogin();
    expectOneOrdinaryFailure("Could not sign in. Please try again.");
  });
  it("shows the could-not-sign-in line when the new session cannot be saved", async () => {
    setGeolocation(reading); login.mockResolvedValue({ success: true, accessToken: "a", refreshToken: "b" }); setSession.mockResolvedValue({ error: { message: "nope" } });
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText("Display name or email"), { target: { value: "member" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "ordinary-password-123" } });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Could not sign in. Please try again."));
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(remember).not.toHaveBeenCalled();
  });
  it("preserves the server-verified unlock before navigating to the Vault after password login", async () => {
    verify.mockResolvedValue({ success: true, locationRequired: false });
    login.mockResolvedValue({ success: true, accessToken: "a", refreshToken: "b" });
    setSession.mockResolvedValue({ data: { user: { id: "member" } }, error: null });
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText("Display name or email"), { target: { value: "member" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "ordinary-password-123" } });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/vault" }));
    expect(remember).toHaveBeenCalledWith("member");
    expect(remember.mock.invocationCallOrder[0]).toBeLessThan(navigate.mock.invocationCallOrder[0] ?? 0);
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("shows a member signed out by a lockdown the ordinary line and a restricted member the revoked line", async () => {
    const { accessMessage } = await import("@/lib/device-safety");
    for (const [reason, message] of [["lockdown", "Username or password is incorrect."], ["revoked", "Your account access has been revoked."], [null, "Your account access has been revoked."]] as const) {
      sessionStorage.setItem("trs-access-message", accessMessage(reason));
      render(<LoginPage />);
      await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(message));
      expect(sessionStorage.getItem("trs-access-message")).toBeNull();
      cleanup();
    }
  });
});

describe("login box layout", () => {
  it("keeps the fields, the button and both corner links inside the one bordered box, forgot password first", () => {
    render(<LoginPage />);
    const box = screen.getByTestId("login-box");
    const forgot = screen.getByText("Forgot password?");
    const agreement = screen.getByRole("button", { name: "Location Data Agreement" });
    for (const element of [screen.getByLabelText("Display name or email"), screen.getByLabelText("Password"), screen.getByRole("button", { name: "Log in" }), forgot, agreement]) expect(box.contains(element)).toBe(true);
    expect(forgot.compareDocumentPosition(agreement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(forgot.parentElement).toBe(agreement.parentElement);
    expect(box.className).toContain("border-neon-pink");
  });
});
