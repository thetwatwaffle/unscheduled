/** A hint must never reveal the passphrase, even with different letter case or spacing. */
export function hintRevealsPassphrase(hint: string, passphrase: string) {
  const norm = (v: string) => v.toLowerCase().replace(/\s+/g, "");
  const h = norm(hint), p = norm(passphrase);
  return h.length > 0 && p.length > 0 && h.includes(p);
}
