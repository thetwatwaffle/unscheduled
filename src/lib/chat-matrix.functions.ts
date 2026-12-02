import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { registrationMac } from "@/lib/chat-registration";

const HOMESERVER = "https://chat.trshub.info";

function chatLocalPart(displayName: string) {
  const base = displayName.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9._=-]/g, "_").replace(/_+/g, "_").replace(/^_+|_+$/g, "").slice(0, 32);
  return base || "member";
}

function randomChatPassword() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(36).padStart(2, "0")).join("").slice(0, 32);
}

type Registration = { ok: true; userId: string } | { ok: false; taken: boolean; message: string };

async function registerChatAccount(localPart: string, password: string, secret: string | undefined): Promise<Registration> {
  if (!secret) return { ok: false, taken: false, message: "Chat provisioning is unavailable." };
  const challenge = await fetch(`${HOMESERVER}/_synapse/admin/v1/register`, { headers: { accept: "application/json" } });
  if (!challenge.ok) return { ok: false, taken: false, message: "The chat server could not be reached." };
  const { nonce } = (await challenge.json().catch(() => ({}))) as { nonce?: string };
  if (!nonce) return { ok: false, taken: false, message: "The chat server did not supply a registration code." };
  const mac = await registrationMac(secret, nonce, localPart, password);
  const response = await fetch(`${HOMESERVER}/_synapse/admin/v1/register`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ username: localPart, password, nonce, admin: false, mac }),
  });
  const body = (await response.json().catch(() => ({}))) as { user_id?: string; errcode?: string; error?: string };
  if (response.ok && body.user_id) return { ok: true, userId: body.user_id };
  if (body.errcode === "M_USER_IN_USE" || /in use/i.test(body.error ?? "")) return { ok: false, taken: true, message: "That chat name is already taken." };
  console.error("[chat] registration rejected", response.status, body.errcode ?? "", body.error ?? "");
  return { ok: false, taken: false, message: "A chat account could not be created." };
}

type ChatAdmin = typeof import("@/integrations/supabase/client.server")["supabaseAdmin"];

/** Returns the server-held identity, provisioning it once when a member first needs private chat. */
async function ensureChatAccount(supabaseAdmin: ChatAdmin, userId: string, displayName: string, registrationSecret: string | undefined) {
  const stored = await supabaseAdmin.from("chat_accounts").select("matrix_user_id,matrix_password").eq("user_id", userId).maybeSingle();
  if (stored.error) throw new Error("The chat account could not be loaded.");
  if (stored.data) return stored.data;

  const base = chatLocalPart(displayName);
  let matrixUserId = "";
  let matrixPassword = "";
  for (let attempt = 0; attempt < 8 && !matrixUserId; attempt += 1) {
    const candidate = attempt ? `${base}_${attempt}` : base;
    const candidatePassword = randomChatPassword();
    const registered = await registerChatAccount(candidate, candidatePassword, registrationSecret);
    if (registered.ok) { matrixUserId = registered.userId; matrixPassword = candidatePassword; break; }
    if (!registered.taken) throw new Error(registered.message);
  }
  if (!matrixUserId) throw new Error("The chat name could not be reserved.");
  const saved = await supabaseAdmin.from("chat_accounts").insert({ user_id: userId, matrix_user_id: matrixUserId, matrix_password: matrixPassword });
  if (saved.error) {
    // Another request may have provisioned this member while registration was in flight.
    const winner = saved.error.code === "23505"
      ? await supabaseAdmin.from("chat_accounts").select("matrix_user_id,matrix_password").eq("user_id", userId).single()
      : null;
    if (!winner?.data) {
      console.error("[chat] identity save rejected", saved.error.code);
      throw new Error("The chat account could not be saved.");
    }
    return winner.data;
  }
  return { matrix_user_id: matrixUserId, matrix_password: matrixPassword };
}

async function loginChatAccount(localPart: string, password: string, deviceId: string) {
  const response = await fetch(`${HOMESERVER}/_matrix/client/v3/login`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ type: "m.login.password", identifier: { type: "m.id.user", user: localPart }, password, device_id: deviceId, initial_device_display_name: "TRS website" }),
  });
  const body = (await response.json().catch(() => ({}))) as { user_id?: string; access_token?: string; device_id?: string; errcode?: string; retry_after_ms?: number };
  if (!response.ok || !body.access_token || !body.user_id) {
    console.error("[chat] sign-in rejected", response.status, body.errcode ?? "");
    if (response.status === 429) {
      const minutes = Math.max(1, Math.ceil((body.retry_after_ms ?? 60000) / 60000));
      throw new Error(`The chat server is limiting sign-ins. Please wait ${minutes} minute${minutes === 1 ? "" : "s"}, then refresh.`);
    }
    throw new Error("Chat sign-in failed. Please try again.");
  }
  return { userId: body.user_id, accessToken: body.access_token, deviceId: body.device_id ?? "" };
}

/** Provisions the member's private chat identity on first use, then signs the browser in. Credentials never reach the browser beyond one chat session. */
export const getChatSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ deviceId: z.uuid() }))
  .handler(async ({ context, data }) => {
    const { data: active, error: activeError } = await context.supabase.rpc("member_session_active");
    if (activeError || !active) throw new Error("Your session is no longer active.");
    const { data: profile, error: profileError } = await context.supabase.from("profiles").select("display_name").eq("id", context.userId).single();
    if (profileError || !profile) throw new Error("Your account could not be loaded.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: allowed, error: limitError } = await supabaseAdmin.rpc("allow_chat_session", { _bucket_key: `chat:${context.userId}` });
    if (limitError || !allowed) throw new Error("Too many chat sign-in attempts. Please wait a few minutes.");
    const { matrix_user_id: matrixUserId, matrix_password: matrixPassword } = await ensureChatAccount(
      supabaseAdmin, context.userId, profile.display_name, process.env["MATRIX_REGISTRATION_SECRET"],
    );
    const localPart = matrixUserId.replace(/^@/, "").split(":")[0] ?? "";
    const session = await loginChatAccount(localPart, matrixPassword, data.deviceId);
    const savedRestrictionSession = await supabaseAdmin.from("chat_accounts").update({ restriction_access_token: session.accessToken }).eq("user_id", context.userId);
    if (savedRestrictionSession.error) {
      await fetch(`${HOMESERVER}/_matrix/client/v3/logout`, { method: "POST", headers: { Authorization: `Bearer ${session.accessToken}` }, redirect: "manual", signal: AbortSignal.timeout(15000) });
      throw new Error("Your chat session could not be saved safely.");
    }
    // A ban can start while registration/login is in flight: never return that session.
    const { data: stillActive, error: recheckError } = await context.supabase.rpc("member_session_active");
    if (recheckError || !stillActive) {
      const restriction = await supabaseAdmin.from("account_restrictions").select("banned_at,ip_banned_at").eq("user_id", context.userId).maybeSingle();
      if (restriction.data?.banned_at || restriction.data?.ip_banned_at) {
        const { revokeMemberPrivateChat } = await import("./chat-ban.server");
        await revokeMemberPrivateChat(context.userId);
      } else {
        await fetch(`${HOMESERVER}/_matrix/client/v3/logout/all`, {
          method: "POST", headers: { Authorization: `Bearer ${session.accessToken}`, "content-type": "application/json" }, body: "{}",
          redirect: "manual", signal: AbortSignal.timeout(15000),
        });
      }
      throw new Error("Your session is no longer active.");
    }
    return { homeserver: HOMESERVER, ...session };
  });

/** Gives a member the chat handle of another member so they can open a private conversation. Handles only — never credentials. */
export const resolveChatIdentity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ memberId: z.uuid() }))
  .handler(async ({ context, data }) => {
    const { data: active, error: activeError } = await context.supabase.rpc("member_session_active");
    if (activeError || !active) throw new Error("Your session is no longer active.");
    const { data: targetProfile, error: targetProfileError } = await context.supabase.from("member_profiles").select("display_name").eq("user_id", data.memberId).single();
    if (targetProfileError || !targetProfile) throw new Error("That member could not be found.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [target, restriction] = await Promise.all([
      supabaseAdmin.from("chat_accounts").select("matrix_user_id").eq("user_id", data.memberId).maybeSingle(),
      supabaseAdmin.from("account_restrictions").select("banned_at,ip_banned_at,muted_until").eq("user_id", data.memberId).maybeSingle(),
    ]);
    if (restriction.error) throw new Error("Member access could not be checked.");
    const isRestricted = () => supabaseAdmin.from("account_restrictions").select("banned_at,ip_banned_at,muted_until").eq("user_id", data.memberId).maybeSingle();
    const restricted = restriction.data && (restriction.data.banned_at || restriction.data.ip_banned_at || (restriction.data.muted_until && new Date(restriction.data.muted_until) > new Date()));
    if (restricted) throw new Error("This member cannot be messaged right now.");
    if (target.error) throw new Error("That member's chat identity could not be loaded.");
    if (target.data) return { matrixUserId: target.data.matrix_user_id };

    const { data: allowed, error: limitError } = await supabaseAdmin.rpc("allow_chat_session", { _bucket_key: `chat-provision:${context.userId}` });
    if (limitError || !allowed) throw new Error("Too many chat setup attempts. Please wait a few minutes.");
    const account = await ensureChatAccount(supabaseAdmin, data.memberId, targetProfile.display_name, process.env["MATRIX_REGISTRATION_SECRET"]);

    // A restriction can begin while the external chat account is being created.
    const currentRestriction = await isRestricted();
    if (currentRestriction.error) throw new Error("Member access could not be rechecked.");
    const nowRestricted = currentRestriction.data;
    if (nowRestricted?.banned_at || nowRestricted?.ip_banned_at) {
      const { revokeMemberPrivateChat } = await import("./chat-ban.server");
      await revokeMemberPrivateChat(data.memberId);
      throw new Error("This member cannot be messaged right now.");
    }
    if (nowRestricted?.muted_until && new Date(nowRestricted.muted_until) > new Date()) throw new Error("This member cannot be messaged right now.");
    return { matrixUserId: account.matrix_user_id };
  });
