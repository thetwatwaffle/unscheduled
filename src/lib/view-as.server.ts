import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sessionIdFromAccessToken } from "./member-login.server";

export type MintedSession = { userId: string; accessToken: string; refreshToken: string; sessionId: string };

/** Creates a new managed-auth session for an existing account without a password or an email being sent. */
export async function mintSessionFor(userId: string): Promise<MintedSession | null> {
  const url = process.env["SUPABASE_URL"]; const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Account service unavailable.");
  const { data: found, error } = await supabaseAdmin.auth.admin.getUserById(userId);
  const email = found?.user?.email;
  if (error || !email) return null;
  const { data: link, error: linkError } = await supabaseAdmin.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = link?.properties?.hashed_token;
  if (linkError || !tokenHash) return null;
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
      headers.set("apikey", key);
      return fetch(input, { ...init, headers });
    } },
  });
  const { data: verified, error: verifyError } = await client.auth.verifyOtp({ token_hash: tokenHash, type: "magiclink" });
  const session = verified?.session;
  if (verifyError || !session) return null;
  const sessionId = sessionIdFromAccessToken(session.access_token);
  if (!sessionId) { await supabaseAdmin.auth.admin.signOut(session.access_token, "local").catch(() => undefined); return null; }
  return { userId, accessToken: session.access_token, refreshToken: session.refresh_token, sessionId };
}

export async function revokeSession(accessToken: string | undefined) {
  if (!accessToken) return;
  try { await supabaseAdmin.auth.admin.signOut(accessToken, "local"); } catch { console.error("Session revoke failed"); }
}
