// @vitest-environment node
import { describe, it, expect, beforeAll } from "vitest";
import { readKey } from "openpgp";
import { generatePgpKeys, unlockPgpKey, encryptPgpMessage, decryptPgpMessage } from "@/lib/pgp-crypto";

const sender = "00000000-0000-4000-8000-000000000001";
const recipient = "00000000-0000-4000-8000-000000000002";
const id = "00000000-0000-4000-8000-000000000003";
describe("PGP chat recovery and privacy", () => {
  let a: Awaited<ReturnType<typeof generatePgpKeys>>;
  let b: Awaited<ReturnType<typeof generatePgpKeys>>;
  let ciphertext: string;
  beforeAll(async () => {
    a = await generatePgpKeys("Sender", "sender-test-passphrase"); b = await generatePgpKeys("Recipient", "recipient-test-passphrase");
    const key = await unlockPgpKey(a.encryptedPrivateKey, "sender-test-passphrase", (await readKey({ armoredKey: a.publicKey })).getFingerprint());
    ciphertext = await encryptPgpMessage({ id, sender, recipient, text: "Recovery test after clearing site data" }, key, a.publicKey, b.publicKey);
  });
  it("recovers old messages using only the saved encrypted key and passphrase", async () => {
    const key = await unlockPgpKey(b.encryptedPrivateKey, "recipient-test-passphrase", (await readKey({ armoredKey: b.publicKey })).getFingerprint());
    expect(await decryptPgpMessage(ciphertext, key, a.publicKey, { id, sender, recipient })).toBe("Recovery test after clearing site data");
  });
  it("allows sender to read their own sent messages", async () => {
    const key = await unlockPgpKey(a.encryptedPrivateKey, "sender-test-passphrase", (await readKey({ armoredKey: a.publicKey })).getFingerprint());
    expect(await decryptPgpMessage(ciphertext, key, a.publicKey, { id, sender, recipient })).toBe("Recovery test after clearing site data");
  });
  it("distinguishes a wrong backup passphrase from key damage", async () => {
    await expect(unlockPgpKey(b.encryptedPrivateKey, "wrong-passphrase", (await readKey({ armoredKey: b.publicKey })).getFingerprint())).rejects.toThrow("matches your public fingerprint, but that chat passphrase was not accepted");
  });
  it("identifies an unreadable encrypted backup", async () => {
    await expect(unlockPgpKey("not a PGP private key", "recipient-test-passphrase", (await readKey({ armoredKey: b.publicKey })).getFingerprint())).rejects.toThrow("backup could not be read");
  });
  it("checks the backup fingerprint before accepting a passphrase", async () => {
    await expect(unlockPgpKey(b.encryptedPrivateKey, "recipient-test-passphrase", (await readKey({ armoredKey: a.publicKey })).getFingerprint())).rejects.toThrow("belongs to a different public key");
  });
  it("rejects a forged sender identity", async () => {
    const key = await unlockPgpKey(b.encryptedPrivateKey, "recipient-test-passphrase", (await readKey({ armoredKey: b.publicKey })).getFingerprint());
    await expect(decryptPgpMessage(ciphertext, key, b.publicKey, { id, sender, recipient })).rejects.toThrow();
  });
  it("rejects changed message metadata", async () => {
    const key = await unlockPgpKey(b.encryptedPrivateKey, "recipient-test-passphrase", (await readKey({ armoredKey: b.publicKey })).getFingerprint());
    await expect(decryptPgpMessage(ciphertext, key, a.publicKey, { id, sender: recipient, recipient: sender })).rejects.toThrow();
  });
  it("does not store readable message text in ciphertext", () => { expect(ciphertext).not.toContain("Recovery test after clearing site data"); });
});