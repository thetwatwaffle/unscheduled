// @vitest-environment node
import { describe, it, expect, beforeAll } from "vitest";
import * as pgp from "openpgp";
import { generatePgpKeys, unlockPgpKey, encryptPgpMessage, decryptPgpMessage, openPgpMessageRow, readVerifiedPublicKey, PgpError, type PgpErrorCode } from "@/lib/pgp-crypto";
import fixture from "./fixtures/pgp-v1.json";

const sender = "00000000-0000-4000-8000-000000000001";
const recipient = "00000000-0000-4000-8000-000000000002";
const id = "00000000-0000-4000-8000-000000000003";
const fp = async (armoredKey: string) => (await pgp.readKey({ armoredKey })).getFingerprint();
const code = async (p: Promise<unknown>, expected: PgpErrorCode) => { const err = await p.then(() => null, e => e); expect(err).toBeInstanceOf(PgpError); expect((err as PgpError).code).toBe(expected); };

describe("PGP chat recovery and privacy", () => {
  let a: Awaited<ReturnType<typeof generatePgpKeys>>, b: Awaited<ReturnType<typeof generatePgpKeys>>, c: Awaited<ReturnType<typeof generatePgpKeys>>;
  let A: { publicKey: string; fingerprint: string }, B: { publicKey: string; fingerprint: string }, C: { publicKey: string; fingerprint: string };
  let ciphertext: string;
  const unlockA = () => unlockPgpKey(a.encryptedPrivateKey, "sender-test-passphrase", A.fingerprint);
  const unlockB = () => unlockPgpKey(b.encryptedPrivateKey, "recipient-test-passphrase", B.fingerprint);
  beforeAll(async () => {
    a = await generatePgpKeys("Sender", "sender-test-passphrase"); b = await generatePgpKeys("Recipient", "recipient-test-passphrase"); c = await generatePgpKeys("Attacker", "attacker-test-passphrase");
    A = { publicKey: a.publicKey, fingerprint: await fp(a.publicKey) }; B = { publicKey: b.publicKey, fingerprint: await fp(b.publicKey) }; C = { publicKey: c.publicKey, fingerprint: await fp(c.publicKey) };
    ciphertext = await encryptPgpMessage({ id, sender, recipient, text: "Recovery test after clearing site data" }, await unlockA(), B);
  }, 60000);
  it("recipient decrypts using only the saved encrypted key and passphrase", async () => {
    expect(await decryptPgpMessage(ciphertext, await unlockB(), A, { id, sender, recipient })).toBe("Recovery test after clearing site data");
  });
  it("sender reads own message via self-encryption derived from the unlocked private key", async () => {
    expect(await decryptPgpMessage(ciphertext, await unlockA(), A, { id, sender, recipient })).toBe("Recovery test after clearing site data");
  });
  it("self-encryption ignores any server sender row (encrypts to exactly sender + recipient)", async () => {
    const msg = await pgp.readMessage({ armoredMessage: ciphertext });
    const ids = msg.getEncryptionKeyIDs().map(k => k.toHex()).sort();
    const subs = [a.publicKey, b.publicKey].map(async k => (await (await pgp.readKey({ armoredKey: k })).getEncryptionKey()).getKeyID().toHex());
    expect(ids).toEqual((await Promise.all(subs)).sort());
  });
  it("distinguishes a wrong backup passphrase from key damage", async () => {
    await expect(unlockPgpKey(b.encryptedPrivateKey, "wrong-passphrase", B.fingerprint)).rejects.toThrow("matches your public fingerprint, but that chat passphrase was not accepted");
  });
  it("identifies an unreadable encrypted backup", async () => {
    await expect(unlockPgpKey("not a PGP private key", "recipient-test-passphrase", B.fingerprint)).rejects.toThrow("backup could not be read");
  });
  it("checks the backup fingerprint before accepting a passphrase", async () => {
    await expect(unlockPgpKey(b.encryptedPrivateKey, "recipient-test-passphrase", A.fingerprint)).rejects.toThrow("belongs to a different public key");
  });
  it("refuses to encrypt to a recipient key whose fingerprint does not match the directory", async () => {
    await code(encryptPgpMessage({ id, sender, recipient, text: "x" }, await unlockA(), { publicKey: c.publicKey, fingerprint: B.fingerprint }), "fingerprint-mismatch");
  });
  it("refuses to verify with a substituted sender key", async () => {
    await code(decryptPgpMessage(ciphertext, await unlockB(), { publicKey: c.publicKey, fingerprint: A.fingerprint }, { id, sender, recipient }), "fingerprint-mismatch");
  });
  it("rejects a forged sender (signed by another key)", async () => {
    await code(decryptPgpMessage(ciphertext, await unlockB(), C, { id, sender, recipient }), "signature-invalid");
  });
  it("rejects changed message metadata", async () => {
    await code(decryptPgpMessage(ciphertext, await unlockB(), A, { id, sender: recipient, recipient: sender }), "identity-mismatch");
  });
  it("rejects an unsigned message", async () => {
    const unsigned = await pgp.encrypt({ message: await pgp.createMessage({ text: JSON.stringify({ id, sender, recipient, text: "hi" }) }), encryptionKeys: await pgp.readKey({ armoredKey: b.publicKey }), format: "armored" });
    await code(decryptPgpMessage(unsigned, await unlockB(), A, { id, sender, recipient }), "signature-missing");
  });
  it("reports missing, malformed keys and messages distinctly", async () => {
    await code(readVerifiedPublicKey(undefined, A.fingerprint), "missing-key");
    await code(readVerifiedPublicKey("garbage", A.fingerprint), "malformed-key");
    await code(readVerifiedPublicKey(b.encryptedPrivateKey, B.fingerprint), "malformed-key");
    await code(decryptPgpMessage("not a message", await unlockB(), A, { id, sender, recipient }), "malformed-message");
    await code(decryptPgpMessage(ciphertext, await unlockPgpKey(c.encryptedPrivateKey, "attacker-test-passphrase", C.fingerprint), A, { id, sender, recipient }), "decrypt-failed");
  });
  it("row orchestration never returns text for a failed row", async () => {
    const row = { id, sender_id: sender, recipient_id: recipient, ciphertext };
    expect(await openPgpMessageRow(row, await unlockB(), [{ user_id: sender, public_key: a.publicKey, fingerprint: A.fingerprint }])).toEqual({ ok: true, text: "Recovery test after clearing site data" });
    const bad = await openPgpMessageRow(row, await unlockB(), [{ user_id: sender, public_key: c.publicKey, fingerprint: C.fingerprint }]);
    expect(bad.ok).toBe(false); expect(JSON.stringify(bad)).not.toContain("Recovery test");
    expect((await openPgpMessageRow(row, await unlockB(), [])).ok).toBe(false);
  });
  it("does not store readable message text in ciphertext", () => { expect(ciphertext).not.toContain("Recovery test after clearing site data"); });
});

describe("frozen v1 fixtures", () => {
  const f = fixture;
  const ids = { id: f.id, sender: f.sender.id, recipient: f.recipient.id };
  it("recipient still decrypts the frozen v1 message", async () => {
    const key = await unlockPgpKey(f.recipient.encryptedPrivateKey, f.recipient.passphrase, f.recipient.fingerprint);
    expect(await decryptPgpMessage(f.ciphertext, key, f.sender, ids)).toBe(f.text);
  });
  it("sender still decrypts the frozen v1 message", async () => {
    const key = await unlockPgpKey(f.sender.encryptedPrivateKey, f.sender.passphrase, f.sender.fingerprint);
    expect(await decryptPgpMessage(f.ciphertext, key, f.sender, ids)).toBe(f.text);
  });
  it("new messages keep the v1 envelope readable with the frozen keys", async () => {
    const k = await unlockPgpKey(f.sender.encryptedPrivateKey, f.sender.passphrase, f.sender.fingerprint);
    const ct = await encryptPgpMessage({ ...ids, text: "new" }, k, f.recipient);
    const r = await unlockPgpKey(f.recipient.encryptedPrivateKey, f.recipient.passphrase, f.recipient.fingerprint);
    const raw = await pgp.decrypt({ message: await pgp.readMessage({ armoredMessage: ct }), decryptionKeys: r, format: "utf8" });
    expect(JSON.parse(raw.data as string)).toEqual({ ...ids, text: "new" });
  });
  it("frozen fixture fingerprints match their key material", async () => {
    expect(await fp(f.sender.publicKey)).toBe(f.sender.fingerprint); expect(await fp(f.recipient.publicKey)).toBe(f.recipient.fingerprint);
  });
});
