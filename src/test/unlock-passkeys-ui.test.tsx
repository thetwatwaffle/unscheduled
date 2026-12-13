import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { status, begin, finish, start, supported } = vi.hoisted(() => ({ status: vi.fn(), begin: vi.fn(), finish: vi.fn(), start: vi.fn(), supported: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f }));
vi.mock("@/lib/unlock-passkeys.functions", () => ({ getUnlockPasskeyStatus: status, authenticateUnlockPasskeyOptions: begin, verifyUnlockPasskeyAuthentication: finish, registerUnlockPasskeyOptions: vi.fn(), verifyUnlockPasskeyRegistration: vi.fn(), removeUnlockPasskeys: vi.fn() }));
vi.mock("@simplewebauthn/browser", () => ({ browserSupportsWebAuthn: supported, platformAuthenticatorIsAvailable: async () => true, startAuthentication: start }));
import { PasskeyUnlock, PasskeySettings } from "@/components/unlock-passkeys";
import { PASSKEY_ERROR } from "@/lib/unlock-passkeys";
beforeEach(() => { vi.clearAllMocks(); supported.mockReturnValue(true); status.mockResolvedValue({ enabled: true }); begin.mockResolvedValue({ id: "challenge", optionsJSON: "{}" }); start.mockResolvedValue({ id: "proof" }); finish.mockResolvedValue({ success: true }); });
afterEach(cleanup);
describe("passkey alternative with code fallback", () => {
  it("opens private content only after server verification succeeds", async () => {
    const onUnlock = vi.fn(); render(<PasskeyUnlock onUnlock={onUnlock} disabled={false} />);
    const button = await screen.findByRole("button", { name: "Use device verification" });
    await act(async () => { fireEvent.click(button); });
    expect(onUnlock).toHaveBeenCalledOnce();
    expect(finish).toHaveBeenCalledWith({ data: { origin: window.location.origin, id: "challenge", response: { id: "proof" } } });
    expect(finish.mock.invocationCallOrder[0]).toBeLessThan(onUnlock.mock.invocationCallOrder[0]!);
  });
  it.each(["cancel", "server refusal"])("keeps locked content hidden on %s and offers the code", async failure => {
    if (failure === "cancel") start.mockRejectedValue(new Error("Cancelled")); else finish.mockRejectedValue(new Error("Refused"));
    const onUnlock = vi.fn(); render(<PasskeyUnlock onUnlock={onUnlock} disabled={false} />);
    fireEvent.click(await screen.findByRole("button", { name: "Use device verification" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(PASSKEY_ERROR); expect(onUnlock).not.toHaveBeenCalled();
  });
  it("does not require device verification on unsupported browsers", async () => {
    supported.mockReturnValue(false); render(<PasskeySettings hasPin />);
    expect(await screen.findByText("Device verification is unavailable in this browser. Your unlock code still works.")).toBeInTheDocument();
    expect(begin).not.toHaveBeenCalled();
  });
  it("requires unlock and emergency code setup first", () => {
    render(<PasskeySettings hasPin={false} />); expect(screen.getByText("Save your unlock and emergency codes first.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Set up device verification" })).not.toBeInTheDocument();
  });
});