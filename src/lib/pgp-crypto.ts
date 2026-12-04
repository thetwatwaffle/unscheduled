import { z } from "zod";

export const pgpRegistrationSchema = z.object({
  publicKey: z.string().min(100).max(20000),
  encryptedPrivateKey: z.string().min(100).max(30000),
});
export const pgpEnvelopeSchema = z.object({ id: z.uuid(), sender: z.uuid(), recipient: z.uuid(), text: z.string().trim().min(1).max(4000) });
export type PgpEnvelope = z.infer<typeof pgpEnvelopeSchema>;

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
  if (encryptedKey.getFingerprint() !== fingerprint) throw new Error("The encrypted backup belongs to a different public key. Your saved keys have not been changed.");
  try {
    return await pgp.decryptKey({ privateKey: encryptedKey, passphrase });
  } catch {
    throw new Error("The key backup is readable and matches your public fingerprint, but that chat passphrase was not accepted. Use your separate PGP chat passphrase, not your website password; capitalization and spaces must match exactly.");
  }
}

export async function encryptPgpMessage(envelope: PgpEnvelope, privateKey: import("openpgp").PrivateKey, senderPublic: string, recipientPublic: string) {
  const pgp = await import("openpgp");
  const checked = pgpEnvelopeSchema.parse(envelope);
  return pgp.encrypt({ message: await pgp.createMessage({ text: JSON.stringify(checked) }), encryptionKeys: await Promise.all([senderPublic, recipientPublic].map(armoredKey => pgp.readKey({ armoredKey }))), signingKeys: privateKey, format: "armored" });
}

export async function decryptPgpMessage(ciphertext: string, privateKey: import("openpgp").PrivateKey, senderPublic: string, expected: Omit<PgpEnvelope, "text">) {
  const pgp = await import("openpgp");
  const result = await pgp.decrypt({ message: await pgp.readMessage({ armoredMessage: ciphertext }), decryptionKeys: privateKey, verificationKeys: await pgp.readKey({ armoredKey: senderPublic }), expectSigned: true, format: "utf8" });
  if (result.signatures.length !== 1) throw new Error("Message signature missing.");
  await result.signatures[0]?.verified;
  const envelope = pgpEnvelopeSchema.parse(JSON.parse(result.data));
  if (envelope.id !== expected.id || envelope.sender !== expected.sender || envelope.recipient !== expected.recipient) throw new Error("Message identity does not match.");
  return envelope.text;
}