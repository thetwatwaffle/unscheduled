import { z } from "zod";

export const pgpRegistrationSchema = z.object({
  publicKey: z.string().min(100).max(20000),
  encryptedPrivateKey: z.string().min(100).max(30000),
});
export const pgpEnvelopeSchema = z.object({ id: z.uuid(), sender: z.uuid(), recipient: z.uuid(), text: z.string().trim().min(1).max(4000) });
export type PgpEnvelope = z.infer<typeof pgpEnvelopeSchema>;

/** Wire format v1: armored OpenPGP message, encrypted to sender + recipient, signed by sender, containing the JSON envelope above. Frozen. */
export const PGP_WIRE_VERSION = 1 as const;

export type PgpErrorCode = "missing-key" | "malformed-key" | "fingerprint-mismatch" | "malformed-message" | "decrypt-failed" | "signature-missing" | "signature-invalid" | "identity-mismatch";

const memberMessages: Record<PgpErrorCode, string> = {
  "missing-key": "This member has no PGP key on file, so the message can't be checked.",
  "malformed-key": "This member's saved PGP key is damaged and can't be used. Nothing was sent or shown.",
  "fingerprint-mismatch": "Safety check failed: this member's key doesn't match its recorded fingerprint. Nothing was sent or shown. Please tell an admin.",
  "malformed-message": "This message is damaged and can't be opened.",
  "decrypt-failed": "This message couldn't be decrypted with your key.",
  "signature-missing": "This message isn't signed, so it can't be trusted and isn't shown.",
  "signature-invalid": "This message's signature doesn't match the sender, so it isn't shown. Please tell an admin.",
  "identity-mismatch": "This message's sender or recipient details don't match, so it isn't shown. Please tell an admin.",
};

/** Typed failure; message is member-safe and never includes key material, passphrases or plaintext. */
export class PgpError extends Error {
  constructor(public readonly code: PgpErrorCode) { super(memberMessages[code]); this.name = "PgpError"; }
}
export const pgpErrorMessage = (error: unknown) => error instanceof PgpError ? error.message : "This message couldn't be opened or verified.";

export const normalizeFingerprint = (value: string) => value.replace(/\s+/g, "").toLowerCase();

/** Parse an armored public key and require its recomputed fingerprint to equal the directory's recorded one. */
export async function readVerifiedPublicKey(armoredKey: string | null | undefined, expectedFingerprint: string | null | undefined) {
  if (!armoredKey || !expectedFingerprint) throw new PgpError("missing-key");
  const pgp = await import("openpgp");
  let key: import("openpgp").Key;
  try { key = await pgp.readKey({ armoredKey }); } catch { throw new PgpError("malformed-key"); }
  if (key.isPrivate()) throw new PgpError("malformed-key");
  if (normalizeFingerprint(key.getFingerprint()) !== normalizeFingerprint(expectedFingerprint)) throw new PgpError("fingerprint-mismatch");
  return key;
}

export async function generatePgpKeys(name: string, passphrase: string) {
  if (passphrase.length < 12) throw new Error("Choose a chat passphrase of at least 12 characters.");
  const pgp = await import("openpgp");
  const keys = await pgp.generateKey({ type: "ecc", curve: "curve25519Legacy", userIDs: [{ name }], passphrase, format: "armored" });
  return { publicKey: keys.publicKey, encryptedPrivateKey: keys.privateKey };
}

export async function unlockPgpKey(armoredKey: string, passphrase: string, fingerprint: string) {
  const pgp = await import("openpgp");
  let encryptedKey: import("openpgp").PrivateKey;
  try {
    encryptedKey = await pgp.readPrivateKey({ armoredKey });
  } catch {
    throw new Error("The encrypted private key backup could not be read. Your saved keys have not been changed.");
  }
  if (normalizeFingerprint(encryptedKey.getFingerprint()) !== normalizeFingerprint(fingerprint)) throw new Error("The encrypted backup belongs to a different public key. Your saved keys have not been changed.");
  try {
    return await pgp.decryptKey({ privateKey: encryptedKey, passphrase });
  } catch {
    throw new Error("The key backup is readable and matches your public fingerprint, but that chat passphrase was not accepted. Use your separate PGP chat passphrase, not your website password; capitalization and spaces must match exactly.");
  }
}

export type PgpDirectoryKey = { publicKey: string | null | undefined; fingerprint: string | null | undefined };

/** v1 encrypt. Self-encryption uses the public half of the unlocked private key, never a server-supplied sender row. */
export async function encryptPgpMessage(envelope: PgpEnvelope, privateKey: import("openpgp").PrivateKey, recipient: PgpDirectoryKey) {
  const pgp = await import("openpgp");
  const checked = pgpEnvelopeSchema.parse(envelope);
  const recipientKey = await readVerifiedPublicKey(recipient.publicKey, recipient.fingerprint);
  return pgp.encrypt({ message: await pgp.createMessage({ text: JSON.stringify(checked) }), encryptionKeys: [privateKey.toPublic(), recipientKey], signingKeys: privateKey, format: "armored" });
}

/** v1 decrypt. Plaintext is returned only after the sender fingerprint, signature and envelope identity all verify. */
export async function decryptPgpMessage(ciphertext: string, privateKey: import("openpgp").PrivateKey, sender: PgpDirectoryKey, expected: Omit<PgpEnvelope, "text">) {
  const pgp = await import("openpgp");
  const senderKey = await readVerifiedPublicKey(sender.publicKey, sender.fingerprint);
  let message: import("openpgp").Message<string>;
  try { message = await pgp.readMessage({ armoredMessage: ciphertext }); } catch { throw new PgpError("malformed-message"); }
  let result: Awaited<ReturnType<typeof pgp.decrypt<string>>>;
  try { result = await pgp.decrypt({ message, decryptionKeys: privateKey, verificationKeys: senderKey, expectSigned: false, format: "utf8" }); } catch { throw new PgpError("decrypt-failed"); }
  if (result.signatures.length === 0) throw new PgpError("signature-missing");
  if (result.signatures.length !== 1) throw new PgpError("signature-invalid");
  try { await result.signatures[0]!.verified; } catch { throw new PgpError("signature-invalid"); }
  let parsed: unknown;
  try { parsed = JSON.parse(result.data); } catch { throw new PgpError("malformed-message"); }
  const envelope = pgpEnvelopeSchema.safeParse(parsed);
  if (!envelope.success) throw new PgpError("malformed-message");
  if (envelope.data.id !== expected.id || envelope.data.sender !== expected.sender || envelope.data.recipient !== expected.recipient) throw new PgpError("identity-mismatch");
  return envelope.data.text;
}

/** Version adapter boundary: only v1 exists; future versions register here without changing callers. */
export const pgpWireAdapters = { [PGP_WIRE_VERSION]: { encrypt: encryptPgpMessage, decrypt: decryptPgpMessage } } as const;

type DirectoryRow = { user_id: string; public_key: string; fingerprint: string };
type MessageRow = { id: string; sender_id: string; recipient_id: string; ciphertext: string };

/** Orchestration: open a stored row using the directory. Never throws; failed rows carry a member-safe reason and no text. */
export async function openPgpMessageRow(row: MessageRow, privateKey: import("openpgp").PrivateKey, directory: readonly DirectoryRow[]): Promise<{ ok: true; text: string } | { ok: false; reason: string; code: PgpErrorCode | "unknown" }> {
  const sender = directory.find(k => k.user_id === row.sender_id);
  try {
    const text = await pgpWireAdapters[PGP_WIRE_VERSION].decrypt(row.ciphertext, privateKey, { publicKey: sender?.public_key, fingerprint: sender?.fingerprint }, { id: row.id, sender: row.sender_id, recipient: row.recipient_id });
    return { ok: true, text };
  } catch (error) {
    return { ok: false, reason: pgpErrorMessage(error), code: error instanceof PgpError ? error.code : "unknown" };
  }
}
