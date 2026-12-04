const norm = (v: string) => v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const words = (v: string) => v.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 4);

/** A hint must never reveal the passphrase or any meaningful piece of it (any case, spacing or punctuation). */
export function hintRevealsPassphrase(hint: string, passphrase: string) {
  const h = norm(hint), p = norm(passphrase);
  if (!h || !p) return false;
  if (h.includes(p) || (h.length >= 4 && p.includes(h))) return true;
  return words(hint).some(w => p.includes(w)) || words(passphrase).some(w => h.includes(w));
}

export type PassphraseStrength = { level: "weak" | "fair" | "strong"; tips: string[] };
/** Guidance only; the 12-character minimum is still enforced separately. Never stores or logs the passphrase. */
export function passphraseStrength(passphrase: string): PassphraseStrength {
  const tips: string[] = [];
  if (passphrase.length < 12) tips.push("Use at least 12 characters.");
  else if (passphrase.length < 20) tips.push("Longer is stronger: 4 or more unrelated words works well.");
  if (/^(.)\1+$/.test(passphrase) || /(0123|1234|abcd|qwer|password|passphrase)/i.test(passphrase)) tips.push("Avoid repeated characters, sequences or the word \"password\".");
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(r => r.test(passphrase)).length;
  const wordCount = passphrase.trim().split(/\s+/).filter(Boolean).length;
  if (classes < 2 && wordCount < 4) tips.push("Mix in spaces, numbers or symbols, or add more words.");
  const level = passphrase.length >= 20 && tips.length === 0 ? "strong" : passphrase.length >= 12 && tips.length <= 1 ? "fair" : "weak";
  return { level, tips };
}
