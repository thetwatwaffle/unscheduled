// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { unlockPgpKey, encryptPgpMessage, openPgpMessageRow } from "@/lib/pgp-crypto";
import f from "./fixtures/pgp-v1.json";
describe("no plaintext or secret persistence", () => {
  it("unlock, encrypt and open never write to web storage or cookies", async () => {
    const set = vi.fn(); const store = { setItem: set, getItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn(), key: vi.fn(), length: 0 };
    vi.stubGlobal("localStorage", store); vi.stubGlobal("sessionStorage", store); const cookie = { cookie: "" }; vi.stubGlobal("document", cookie);
    const key = await unlockPgpKey(f.recipient.encryptedPrivateKey, f.recipient.passphrase, f.recipient.fingerprint);
    await encryptPgpMessage({ id: f.id, sender: f.recipient.id, recipient: f.sender.id, text: "secret text" }, key, f.sender);
    const opened = await openPgpMessageRow({ id: f.id, sender_id: f.sender.id, recipient_id: f.recipient.id, ciphertext: f.ciphertext }, key, [{ user_id: f.sender.id, public_key: f.sender.publicKey, fingerprint: f.sender.fingerprint }]);
    expect(opened.ok).toBe(true);
    expect(set).not.toHaveBeenCalled(); expect(cookie.cookie).toBe(""); vi.unstubAllGlobals();
  });
});
