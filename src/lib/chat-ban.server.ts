const homeserver = "https://chat.trshub.info";

type LoginResult = { access_token?: string; user_id?: string; errcode?: string };
async function chatRequest(path: string, init: RequestInit) {
  return fetch(`${homeserver}${path}`, { ...init, redirect: "manual", signal: AbortSignal.timeout(15000) });
}

/** Uses server-held member credentials; Matrix deactivation invalidates every device and prevents new logins. */
export async function deactivatePrivateChat(matrixUserId: string, password: string, existingToken?: string) {
  if (!/^@[^:]+:chat\.trshub\.info$/.test(matrixUserId) || !password) throw new Error("Private chat identity is invalid.");
  let session: LoginResult = { access_token: existingToken ?? "", user_id: matrixUserId };
  if (existingToken) {
    const check = await chatRequest("/_matrix/client/v3/account/whoami", { headers: { Authorization: `Bearer ${existingToken}` } });
    const body = await check.json() as LoginResult;
    if (check.status === 401) session = {};
    else if (!check.ok || body.user_id !== matrixUserId) throw new Error("Private chat restriction could not be verified.");
  }
  if (!session.access_token) {
    const login = await chatRequest("/_matrix/client/v3/login", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "m.login.password", identifier: { type: "m.id.user", user: matrixUserId }, password,
      device_id: crypto.randomUUID(), initial_device_display_name: "TRS account restriction" }),
  });
    session = await login.json() as LoginResult;
  // A retry of an already-completed deactivation is safe and does not need a fresh session.
    if (login.status === 403 && session.errcode === "M_USER_DEACTIVATED") return;
    if (!login.ok || !session.access_token || session.user_id !== matrixUserId) throw new Error("Private chat restriction could not be completed.");
  }
  const headers = { Authorization: `Bearer ${session.access_token}`, "content-type": "application/json" };
  try {
    const response = await chatRequest("/_matrix/client/v3/account/deactivate", {
      method: "POST", headers,
      body: JSON.stringify({ erase: false, auth: { type: "m.login.password", identifier: { type: "m.id.user", user: matrixUserId }, password } }),
    });
    if (!response.ok) throw new Error("Private chat restriction could not be completed.");
    const revoked = await chatRequest("/_matrix/client/v3/account/whoami", { headers });
    const revokedBody = await revoked.json() as { errcode?: string };
    if (revoked.status !== 401 || revokedBody.errcode !== "M_UNKNOWN_TOKEN") throw new Error("Private chat restriction could not be verified.");
  } finally {
    await chatRequest("/_matrix/client/v3/logout", { method: "POST", headers, body: "{}" }).catch(() => undefined);
  }
}

/** Called only after actor/target authorization; no passwords or sessions are returned to the caller. */
export async function revokeMemberPrivateChat(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const identity = await supabaseAdmin.from("chat_accounts").select("matrix_user_id,matrix_password,restriction_access_token").eq("user_id", userId).maybeSingle();
  if (identity.error) throw new Error("Private chat identity could not be checked.");
  if (!identity.data) return;
  await deactivatePrivateChat(identity.data.matrix_user_id, identity.data.matrix_password, identity.data.restriction_access_token ?? undefined);
}
