import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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

function bytes(text: string): Uint8Array<ArrayBuffer> {
  const encoded = new TextEncoder().encode(text);
  const buffer = new ArrayBuffer(encoded.byteLength);
  new Uint8Array(buffer).set(encoded);
  return new Uint8Array(buffer);
}

function joinedArgs(args: string[]): Uint8Array<ArrayBuffer> {
  const parts = args.map((arg) => bytes(arg));
  const total = parts.reduce((sum, part) => sum + part.length, args.length - 1);
  const buffer = new ArrayBuffer(total);
  const out = new Uint8Array(buffer);
  let offset = 0;
  parts.forEach((part, index) => {
    out.set(part, offset);
    offset += part.length;
    if (index < parts.length - 1) { out[offset] = 0; offset += 1; }
  });
  return out;
}

/** Synapse signs shared-secret registrations with HMAC-SHA1; the digest is sent as base64 `mac`. */
async function hmacSha1Base64(secret: string, message: Uint8Array<ArrayBuffer>) {
  const key = await crypto.subtle.importKey("raw", bytes(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, message));
  let binary = "";
  for (const byte of signature) binary += String.fromCharCode(byte);
  return btoa(binary);
}

type Registration = { ok: true; userId: string } | { ok: false; taken: boolean; message: string };

async function registerChatAccount(localPart: string, password: string): Promise<Registration> {
  const secret = process.env["MATRIX_REGISTRATION_SECRET"];
  if (!secret) return { ok: false, taken: false, message: "Chat provisioning is unavailable." };
  const challenge = await fetch(`${HOMESERVER}/_synapse/admin/v1/register`, { headers: { accept: "application/json" } });
  if (!challenge.ok) return { ok: false, taken: false, message: "The chat server could not be reached." };
  const { nonce } = (await challenge.json().catch(() => ({}))) as { nonce?: string };
  if (!nonce) return { ok: false, taken: false, message: "The chat server did not supply a registration code." };
  const mac = await hmacSha1Base64(secret, joinedArgs([nonce, localPart, "not_admin", password]));
  const response = await fetch(`${HOMESERVER}/_synapse/admin/v1/register`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ username: localPart, password, nonce, admin: false, shared_secret: secret, mac }),
  });
  const body = (await response.json().catch(() => ({}))) as { user_id?: string; errcode?: string; error?: string };
  if (response.ok && body.user_id) return { ok: true, userId: body.user_id };
  if (body.errcode === "M_USER_IN_USE" || /in use/i.test(body.error ?? "")) return { ok: false, taken: true, message: "That chat name is already taken." };
  console.error("[chat] registration rejected", response.status, body.errcode ?? "", body.error ?? "");
  return { ok: false, taken: false, message: "A chat account could not be created." };
}

async function loginChatAccount(localPart: string, password: string) {
  const response = await fetch(`${HOMESERVER}/_matrix/client/v3/login`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ type: "m.login.password", identifier: { type: "m.id.user", user: localPart }, password, initial_device_display_name: "TRS website" }),
  });
  const body = (await response.json().catch(() => ({}))) as { user_id?: string; access_token?: string; device_id?: string };
  if (!response.ok || !body.access_token || !body.user_id) throw new Error("Chat sign-in failed. Please try again.");
  return { userId: body.user_id, accessToken: body.access_token, deviceId: body.device_id ?? "" };
}

/** Provisions the member's private chat identity on first use, then signs the browser in. Credentials never reach the browser beyond one chat session. */
export const getChatSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: active, error: activeError } = await context.supabase.rpc("member_session_active");
    if (activeError || !active) throw new Error("Your session is no longer active.");
    const { data: profile, error: profileError } = await context.supabase.from("profiles").select("display_name").eq("id", context.userId).single();
    if (profileError || !profile) throw new Error("Your account could not be loaded.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: allowed, error: limitError } = await supabaseAdmin.rpc("allow_chat_session", { _bucket_key: `chat:${context.userId}` });
    if (limitError || !allowed) throw new Error("Too many chat sign-in attempts. Please wait a few minutes.");
    const stored = await supabaseAdmin.from("chat_accounts").select("matrix_user_id,matrix_password").eq("user_id", context.userId).maybeSingle();
    if (stored.error) throw new Error("Your chat account could not be loaded.");
    let matrixUserId = stored.data?.matrix_user_id ?? "";
    let matrixPassword = stored.data?.matrix_password ?? "";
    if (!matrixUserId) {
      const base = chatLocalPart(profile.display_name);
      for (let attempt = 0; attempt < 8 && !matrixUserId; attempt += 1) {
        const candidate = attempt ? `${base}_${attempt}` : base;
        const candidatePassword = randomChatPassword();
        const registered = await registerChatAccount(candidate, candidatePassword);
        if (registered.ok) { matrixUserId = registered.userId; matrixPassword = candidatePassword; break; }
        if (!registered.taken) throw new Error(registered.message);
      }
      if (!matrixUserId) throw new Error("Your chat name could not be reserved.");
      const saved = await supabaseAdmin.from("chat_accounts").insert({ user_id: context.userId, matrix_user_id: matrixUserId, matrix_password: matrixPassword });
      if (saved.error) throw new Error("Your chat account could not be saved.");
    }
    const localPart = matrixUserId.replace(/^@/, "").split(":")[0] ?? "";
    const session = await loginChatAccount(localPart, matrixPassword);
    return { homeserver: HOMESERVER, ...session };
  });

/** Gives a member the chat handle of another member so they can open a private conversation. Handles only — never credentials. */
export const resolveChatIdentity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ memberId: z.uuid() }))
  .handler(async ({ context, data }) => {
    const { data: active, error: activeError } = await context.supabase.rpc("member_session_active");
    if (activeError || !active) throw new Error("Your session is no longer active.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [target, restriction] = await Promise.all([
      supabaseAdmin.from("chat_accounts").select("matrix_user_id").eq("user_id", data.memberId).maybeSingle(),
      supabaseAdmin.from("account_restrictions").select("banned_at,ip_banned_at,muted_until").eq("user_id", data.memberId).maybeSingle(),
    ]);
    if (restriction.error) throw new Error("Member access could not be checked.");
    const restricted = restriction.data && (restriction.data.banned_at || restriction.data.ip_banned_at || (restriction.data.muted_until && new Date(restriction.data.muted_until) > new Date()));
    if (restricted) throw new Error("This member cannot be messaged right now.");
    if (target.error) throw new Error("That member's chat identity could not be loaded.");
    return { matrixUserId: target.data?.matrix_user_id ?? "" };
  });
