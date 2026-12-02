import { describe, expect, it } from "vitest";
import { encryptChatKeyExport, keyExportSchema } from "@/lib/chat-key-export";
import { initAsync, OlmMachine, UserId, DeviceId, RoomId, EncryptionSettings } from "@matrix-org/matrix-sdk-crypto-wasm";

describe("private-message key exports", () => {
  it("requires a strong matching export password", () => {
    expect(keyExportSchema.safeParse({ passphrase: "short", confirmation: "short" }).success).toBe(false);
    expect(keyExportSchema.safeParse({ passphrase: "export-test-password", confirmation: "different-password" }).success).toBe(false);
  });
  it("does not download an empty key backup", async () => {
    await expect(encryptChatKeyExport("[]", "export-test-password")).rejects.toThrow("No private-message keys");
  });
  it("uses a password-protected standard Matrix backup that decrypts only with its password", async () => {
    await initAsync();
    const machine = await OlmMachine.initialize(new UserId("@export-test:example.com"), new DeviceId("TEST"));
    try {
      await machine.shareRoomKey(new RoomId("!test:example.com"), [], new EncryptionSettings());
      const json = await machine.exportRoomKeys(() => true);
      const keys: unknown = JSON.parse(json);
      expect(Array.isArray(keys) && keys.length > 0).toBe(true);
      const encrypted = await encryptChatKeyExport(json, "export-test-password");
      expect(encrypted).toContain("-----BEGIN MEGOLM SESSION DATA-----");
      expect(encrypted).not.toContain("session_key");
      expect(JSON.parse(OlmMachine.decryptExportedRoomKeys(encrypted, "export-test-password"))).toEqual(keys);
      expect(() => OlmMachine.decryptExportedRoomKeys(encrypted, "wrong-test-password")).toThrow();
    } finally { machine.close(); }
  });
});