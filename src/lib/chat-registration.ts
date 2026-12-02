/** Synapse's shared-secret registration protocol: NUL-separated fields and a hex SHA-1 HMAC. */
export async function registrationMac(secret: string, nonce: string, username: string, password: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const payload = encoder.encode([nonce, username, password, "notadmin"].join("\0"));
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, payload));
  return Array.from(signature, (byte) => byte.toString(16).padStart(2, "0")).join("");
}