/**
 * What an email confirmation link reported when it sent the member back to the login page.
 * The sign-in service puts its result after the "#": a message when the link was accepted,
 * an error when it had expired or was used before. Anything else is not a returning link.
 */
export function emailLinkOutcome(hash: string): "accepted" | "expired" | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  if (params.has("access_token")) return null;
  if (params.has("error") || params.has("error_code")) return "expired";
  return params.get("message") ? "accepted" : null;
}
