import { z } from "zod";

export const keyExportSchema = z.object({
  passphrase: z.string().min(12, "Use an export password of at least 12 characters.").max(256),
  confirmation: z.string(),
}).refine(data => data.passphrase === data.confirmation, { path: ["confirmation"], message: "Export passwords do not match." });

/** Browser-only; Matrix's established export format, not a custom cryptographic scheme. */
export async function encryptChatKeyExport(keysJson: string, passphrase: string): Promise<string> {
  keyExportSchema.parse({ passphrase, confirmation: passphrase });
  const keys: unknown = JSON.parse(keysJson);
  if (!Array.isArray(keys) || keys.length === 0) throw new Error("No private-message keys are available in this browser yet.");
  const { initAsync, OlmMachine } = await import("@matrix-org/matrix-sdk-crypto-wasm");
  await initAsync();
  return OlmMachine.encryptExportedRoomKeys(keysJson, passphrase, 100000);
}