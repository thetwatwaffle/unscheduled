import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import type { PrivateKey } from "openpgp";
import { PGP_IDLE_LOCK_MS, PgpSessionProvider, usePgpSession } from "@/components/pgp-session";

const testKey = { fingerprint: "volatile-test-key" } as unknown as PrivateKey;

function Conversation() {
  const { key, unlock, lock } = usePgpSession();
  const [plaintext, setPlaintext] = useState("");
  if (!key) return <><p>Locked</p><button onClick={() => unlock(testKey)}>Unlock</button></>;
  return <>
    <p>Unlocked</p>
    {plaintext && <p>{plaintext}</p>}
    <button onClick={() => setPlaintext("decrypted test message")}>Decrypt</button>
    <button onClick={() => { lock(); setPlaintext(""); }}>Lock</button>
  </>;
}

function MemberHarness({ userId }: { userId: string | null }) {
  const [page, setPage] = useState<"chat" | "other">("chat");
  return <PgpSessionProvider userId={userId}>
    <button onClick={() => setPage("other")}>Other page</button>
    <button onClick={() => setPage("chat")}>PGP page</button>
    {page === "chat" ? <Conversation /> : <p>Vault</p>}
  </PgpSessionProvider>;
}

function listenerCount(spy: ReturnType<typeof vi.spyOn>, name: string) {
  return spy.mock.calls.filter((call: unknown[]) => call[0] === name).length;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("PGP unlocked session", () => {
  it("keeps the in-memory key across page navigation and conversation remounts without storage", () => {
    const storageWrite = vi.spyOn(Storage.prototype, "setItem");
    const windowAdd = vi.spyOn(window, "addEventListener");
    const windowRemove = vi.spyOn(window, "removeEventListener");
    const documentAdd = vi.spyOn(document, "addEventListener");
    const documentRemove = vi.spyOn(document, "removeEventListener");
    const view = render(<MemberHarness userId="member-a" />);

    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    expect(screen.getByText("Unlocked")).toBeInTheDocument();
    expect(listenerCount(windowAdd, "pointerdown")).toBe(1);
    expect(listenerCount(windowAdd, "keydown")).toBe(1);
    expect(listenerCount(documentAdd, "visibilitychange")).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: "Other page" }));
    expect(screen.getByText("Vault")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "PGP page" }));
    expect(screen.getByText("Unlocked")).toBeInTheDocument();
    expect(listenerCount(windowAdd, "pointerdown")).toBe(1);
    expect(listenerCount(windowAdd, "keydown")).toBe(1);
    expect(listenerCount(documentAdd, "visibilitychange")).toBe(1);
    expect(storageWrite).not.toHaveBeenCalled();

    view.unmount();
    expect(listenerCount(windowRemove, "pointerdown")).toBe(1);
    expect(listenerCount(windowRemove, "keydown")).toBe(1);
    expect(listenerCount(documentRemove, "visibilitychange")).toBe(1);
  });

  it("manual lock immediately clears the key and decrypted conversation plaintext", () => {
    render(<MemberHarness userId="member-a" />);
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    fireEvent.click(screen.getByRole("button", { name: "Decrypt" }));
    expect(screen.getByText("decrypted test message")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Lock" }));
    expect(screen.getByText("Locked")).toBeInTheDocument();
    expect(screen.queryByText("decrypted test message")).not.toBeInTheDocument();
  });

  it("locks after five minutes of inactivity without navigation resetting the timer", () => {
    vi.useFakeTimers();
    render(<MemberHarness userId="member-a" />);
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    act(() => { vi.advanceTimersByTime(PGP_IDLE_LOCK_MS - 60_000); });

    fireEvent.click(screen.getByRole("button", { name: "Other page" }));
    fireEvent.click(screen.getByRole("button", { name: "PGP page" }));
    expect(screen.getByText("Unlocked")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(screen.getByText("Locked")).toBeInTheDocument();
  });

  it("restarts the inactivity period after member activity", () => {
    vi.useFakeTimers();
    render(<MemberHarness userId="member-a" />);
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    act(() => { vi.advanceTimersByTime(PGP_IDLE_LOCK_MS - 60_000); });
    fireEvent.pointerDown(window);
    act(() => { vi.advanceTimersByTime(PGP_IDLE_LOCK_MS - 60_000); });
    expect(screen.getByText("Unlocked")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(screen.getByText("Locked")).toBeInTheDocument();
  });

  it("locks as soon as the document becomes hidden", () => {
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    render(<MemberHarness userId="member-a" />);
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    fireEvent(document, new Event("visibilitychange"));
    expect(screen.getByText("Locked")).toBeInTheDocument();
  });

  it("clears the key on sign-out or authenticated session end", () => {
    const view = render(<MemberHarness userId="member-a" />);
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    view.rerender(<MemberHarness userId={null} />);
    expect(screen.getByText("Locked")).toBeInTheDocument();
    view.rerender(<MemberHarness userId="member-a" />);
    expect(screen.getByText("Locked")).toBeInTheDocument();
  });

  it("requires another unlock after the provider is destroyed by refresh or tab closure", () => {
    const first = render(<MemberHarness userId="member-a" />);
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    first.unmount();

    render(<MemberHarness userId="member-a" />);
    expect(screen.getByText("Locked")).toBeInTheDocument();
  });
});
