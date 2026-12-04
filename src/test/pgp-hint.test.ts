import { describe, expect, it } from "vitest";
import { hintRevealsPassphrase, passphraseStrength } from "@/lib/pgp-hint";
describe("passphrase hint", () => {
  it("rejects a hint containing the passphrase in any case", () => expect(hintRevealsPassphrase("it is Correct Horse Battery", "correcthorsebattery")).toBe(true));
  it("rejects punctuation-separated passphrase", () => expect(hintRevealsPassphrase("correct-horse.battery!", "Correct Horse Battery")).toBe(true));
  it("rejects a hint that is a piece of the passphrase", () => expect(hintRevealsPassphrase("horse", "correct horse battery staple")).toBe(true));
  it("rejects a hint reusing a passphrase word", () => expect(hintRevealsPassphrase("the staple one", "correct horse battery staple")).toBe(true));
  it("allows an unrelated hint", () => expect(hintRevealsPassphrase("favourite song lyric", "correct horse battery")).toBe(false));
  it("allows an empty hint", () => expect(hintRevealsPassphrase("", "correct horse battery")).toBe(false));
});
describe("passphrase strength guidance", () => {
  it("flags short passphrases as weak", () => expect(passphraseStrength("short").level).toBe("weak"));
  it("flags sequences", () => expect(passphraseStrength("password1234password").tips.length).toBeGreaterThan(0));
  it("rates a long multi-word phrase strong", () => expect(passphraseStrength("velvet tractor ocean Mango 42").level).toBe("strong"));
});
