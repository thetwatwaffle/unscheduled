import { webcrypto } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { registrationMac } from "@/lib/chat-registration";

describe("Synapse registration signature", () => {
  it("uses nonce, username, password, notadmin in order and a hexadecimal digest", async () => {
    vi.stubGlobal("crypto", webcrypto);
    try {
      expect(await registrationMac("test-secret", "test-nonce", "test-user", "test-password"))
        .toBe("293ee3643dbb20c60414d6f1cf57a7fe68057987");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});