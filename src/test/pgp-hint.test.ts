import { describe, expect, it } from "vitest";
import { hintRevealsPassphrase } from "@/lib/pgp-hint";
describe("passphrase hint", () => {
  it("rejects a hint containing the passphrase in any case", () => expect(hintRevealsPassphrase("it is Correct Horse Battery", "correcthorsebattery")).toBe(true));
  it("allows an unrelated hint", () => expect(hintRevealsPassphrase("favourite song lyric", "correct horse battery")).toBe(false));
});
