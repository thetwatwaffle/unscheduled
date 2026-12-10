// The login page must say only "Login failed" when the device gives no location reading.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";

const { verify, login, setSession } = vi.hoisted(() => ({ verify: vi.fn(), login: vi.fn(), setSession: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({ options, useSearch: () => ({}) }),
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
  useNavigate: () => vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/components/account-frame", () => ({ AccountFrame: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/account-session", () => ({ useAccountSession: () => null }));
vi.mock("@/lib/accounts.functions", () => ({ verifyMemberCredentials: verify, loginMember: login }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { setSession } } }));

import { Route } from "@/routes/auth";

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
function expectOnlyLoginFailed() {
  expect(screen.getAllByRole("alert")).toHaveLength(1);
  expect(screen.getByRole("alert").textContent).toBe("Login failed");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.queryByRole("button", { name: /try again|cancel/i })).toBeNull();
  // The agreement link is the only place the word may appear on the login card.
  const text = (document.body.textContent ?? "").replace("Location Data Agreement", "");
  expect(text).not.toMatch(/location|gps|permission|retry|try again/i);
  expect(screen.getByRole("button", { name: "Log in" })).toBeTruthy();
  expect(login).not.toHaveBeenCalled();
  expect(setSession).not.toHaveBeenCalled();
}

beforeEach(() => { vi.clearAllMocks(); verify.mockResolvedValue({ success: true, locationRequired: true }); });
afterEach(() => { cleanup(); setGeolocation(undefined); });

describe("login page when the location reading fails", () => {
  it("shows only \"Login failed\" when the device denies, cannot find, or times out", async () => {
    for (const code of [1, 2, 3]) {
      setGeolocation({ getCurrentPosition: (_ok: unknown, fail: (error: { code: number }) => void) => fail({ code }) });
      await submitLogin();
      expectOnlyLoginFailed();
      cleanup();
    }
  });
  it("shows only \"Login failed\" when the browser has no location support", async () => {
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
