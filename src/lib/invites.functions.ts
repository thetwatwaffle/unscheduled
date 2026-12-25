import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizeUsername, resolveSecurityLevel } from "./account-schema";
import { normalizedVisitorIp } from "./moderation-schema";
import { INVITE_TTL_HOURS, canCreateMultiUseInvite, checkInviteSchema, createInviteSchema, hashInviteToken, inviteAllowance, inviteStatus, newInviteToken, redeemInviteSchema } from "./invite-rules";

const invalidLink = "This invite link is no longer valid. Ask for a new one.";

async function inviteActor(supabase: SupabaseClient<Database>, userId: string) {
  const [active, owner, roles, permission, grant] = await Promise.all([
    supabase.rpc("member_session_active"),
    supabase.rpc("is_site_owner"),
    supabase.from("user_roles").select("role").eq("user_id", userId),
    supabase.rpc("has_account_invite_permission"),
    supabase.rpc("my_vendor_invite_store"),
  ]);
  if (active.error || owner.error || roles.error || permission.error || grant.error) throw new Error("Account access unavailable.");
  if (!active.data) throw new Error("An active member session is required.");
  const isOwner = Boolean(owner.data);
  // The store that gave this member invite access, if any; only its name is ever shown to them.
  const grantStore = typeof grant.data === "string" ? grant.data : null;
  return { isOwner, grantStore, allowance: inviteAllowance(isOwner, resolveSecurityLevel((roles.data ?? []).map((r) => r.role)), undefined, Boolean(permission.data), Boolean(grant.data)) };
}

export const getInviteLinks = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  const { isOwner, allowance, grantStore } = await inviteActor(context.supabase, context.userId);
  if (!allowance.allowed) throw new Error("Invite links are not available for this account.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  let query = supabaseAdmin.from("account_invites").select("id,created_by,created_at,expires_at,used_at,used_by,revoked_at,vendor_id,multi_use,customer_grant,max_uses").order("created_at", { ascending: false }).limit(50);
  // Owners review every link; other staff only ever see their own.
  if (!isOwner) query = query.eq("created_by", context.userId);
  const { data: rows, error } = await query;
  if (error) throw new Error("Invite links could not be loaded.");
  // Accounts that joined through a 24-hour multi-use link.
  const multiIds = rows.filter((row) => row.multi_use).map((row) => row.id);
  const { data: joins, error: joinError } = multiIds.length
    ? await supabaseAdmin.from("account_invite_uses").select("invite_id,user_id").in("invite_id", multiIds).order("used_at", { ascending: false }).limit(1000) : { data: [], error: null };
  if (joinError) throw new Error("Invite links could not be loaded.");
  const ids = [...new Set([...rows.flatMap((row) => (row.used_by ? [row.created_by, row.used_by] : [row.created_by])), ...joins.map((j) => j.user_id)])];
  const { data: people, error: peopleError } = ids.length ? await supabaseAdmin.from("profiles").select("id,display_name").in("id", ids) : { data: [], error: null };
  if (peopleError) throw new Error("Invite links could not be loaded.");
  const nameOf = (id: string | null) => (id ? people.find((p) => p.id === id)?.display_name ?? "Removed account" : null);
  // Owners choose which vendor a new member belongs to; everyone else's links follow their own shop.
  const { data: vendors, error: vendorError } = isOwner || rows.some((row) => row.vendor_id)
    ? await supabaseAdmin.from("vendors").select("id,name").order("name") : { data: [], error: null };
  if (vendorError) throw new Error("Invite links could not be loaded.");
  const now = Date.now();
  const invites = rows.map((row) => ({
    vendor: row.vendor_id ? vendors.find((v) => v.id === row.vendor_id)?.name ?? null : null,
    id: row.id, createdBy: nameOf(row.created_by) ?? "Removed account", mine: row.created_by === context.userId,
    createdAt: row.created_at, expiresAt: row.expires_at, usedAt: row.used_at, usedBy: nameOf(row.used_by), status: inviteStatus(row, now, joins.filter((j) => j.invite_id === row.id).length),
    multiUse: row.multi_use, maxUses: row.max_uses, joined: joins.filter((j) => j.invite_id === row.id).map((j) => nameOf(j.user_id) ?? "Removed account"),
  }));
  const linkJoins = allowance.linkJoins ?? null;
  return { linkJoins, grantStore: linkJoins === null ? null : grantStore, canMultiUse: canCreateMultiUseInvite(allowance), vendorChoices: isOwner ? vendors : [], maxOpen: allowance.maxOpen, openCount: invites.filter((i) => i.mine && !i.multiUse && i.status === "open").length, invites };
});

export const createInviteLink = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(createInviteSchema).handler(async ({ context, data }) => {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  const { isOwner, allowance } = await inviteActor(context.supabase, context.userId);
  if (!allowance.allowed) throw new Error("Invite links are not available for this account.");
  // Only owners may tie a new member to a vendor other than their own shop.
  const vendorId = data?.vendorId;
  if (vendorId && !isOwner) throw new Error("Only owners can choose a vendor for an invite link.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const token = newInviteToken();
  if (allowance.linkJoins !== undefined) {
    // A vendor's customer: every link is capped at a few people and ties them to the vendor who gave the access; never the uncapped link.
    const { error: customerError } = await supabaseAdmin.rpc("create_customer_invite_link", {
      _actor: context.userId, _token_hash: await hashInviteToken(token), _max_uses: allowance.linkJoins, _ttl_hours: INVITE_TTL_HOURS,
    });
    if (customerError) return { success: false as const, message: "The link could not be created. Please try again." };
    return { success: true as const, token };
  }
  if (data?.multiUse) {
    // A link many people can join with for 24 hours; open to everyone who may generate invite links.
    if (!canCreateMultiUseInvite(allowance)) throw new Error("Invite links are not available for this account.");
    const { error: multiError } = await supabaseAdmin.rpc("create_multi_use_account_invite", {
      _actor: context.userId, _token_hash: await hashInviteToken(token), _ttl_hours: INVITE_TTL_HOURS, _vendor_id: (vendorId ?? null) as unknown as string,
    });
    if (multiError) return { success: false as const, message: "The link could not be created. Please try again." };
    return { success: true as const, token };
  }
  // The database counts unused links and inserts in one step, so the cap holds across tabs.
  const { data: inviteId, error } = await supabaseAdmin.rpc("create_account_invite", {
    _actor: context.userId, _token_hash: await hashInviteToken(token),
    _max_open: allowance.maxOpen as unknown as number, _ttl_hours: INVITE_TTL_HOURS,
  });
  if (error) return { success: false as const, message: error.message === "invite limit reached" ? `You already have ${allowance.maxOpen} unused links. Cancel one or wait for it to be used or expire.` : "The link could not be created. Please try again." };
  if (vendorId) {
    const { data: tied, error: tieError } = await supabaseAdmin.from("account_invites").update({ vendor_id: vendorId }).eq("id", inviteId).select("id");
    if (tieError || !tied.length) {
      // Never hand out a link that silently lost its vendor.
      await supabaseAdmin.from("account_invites").update({ revoked_at: new Date().toISOString(), revoked_by: context.userId }).eq("id", inviteId);
      return { success: false as const, message: "That vendor could not be attached to the link. Please try again." };
    }
  }
  return { success: true as const, token };
});

export const cancelInviteLink = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ id: z.string().uuid() })).handler(async ({ context, data }) => {
  const { isOwner, allowance } = await inviteActor(context.supabase, context.userId);
  if (!allowance.allowed) throw new Error("Invite links are not available for this account.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  let query = supabaseAdmin.from("account_invites").update({ revoked_at: new Date().toISOString(), revoked_by: context.userId }).eq("id", data.id).is("used_at", null).is("revoked_at", null);
  if (!isOwner) query = query.eq("created_by", context.userId);
  const { data: rows, error } = await query.select("id");
  if (error) throw new Error("The link could not be cancelled.");
  return { success: rows.length > 0 };
});

/** Shared entry check for the two public invite calls: no caching, and the sign-in attempt limit per address. */
async function publicInviteGate() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { getRequestIP, getRequest, setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  const ip = normalizedVisitorIp(getRequest().headers) || getRequestIP({ xForwardedFor: false }) || "unknown";
  const { data: allowed, error } = await supabaseAdmin.rpc("allow_account_login", { _bucket_key: await hashInviteToken(`invite:${ip}`) });
  return { supabaseAdmin, allowed: !error && Boolean(allowed) };
}

// Intentionally public: the visitor has no account yet. Says only whether the link still works.
export const checkInvite = createServerFn({ method: "POST" }).inputValidator(checkInviteSchema).handler(async ({ data }) => {
  const { supabaseAdmin, allowed } = await publicInviteGate();
  if (!allowed) return { valid: false, multiUse: false, message: "Too many attempts. Please try again in 10 minutes." };
  const { data: open, error } = await supabaseAdmin.rpc("account_invite_open", { _token_hash: await hashInviteToken(data.token) });
  if (error) throw new Error("Account service unavailable.");
  if (!open) return { valid: false, multiUse: false, message: invalidLink };
  const { data: multi, error: multiError } = await supabaseAdmin.rpc("open_multi_use_invite", { _token_hash: await hashInviteToken(data.token) });
  if (multiError) throw new Error("Account service unavailable.");
  return { valid: true, multiUse: Boolean(multi?.length), message: "" };
});

// Intentionally public: the one-time link is the credential. It is reserved before the account is
// created and marked used afterwards, so two visitors can never both create an account with it.
export const redeemInvite = createServerFn({ method: "POST" }).inputValidator(redeemInviteSchema).handler(async ({ data }) => {
  const { supabaseAdmin, allowed } = await publicInviteGate();
  if (!allowed) return { success: false as const, message: "Too many attempts. Please try again in 10 minutes." };
  const { siteLockdownActive } = await import("./moderation.server");
  if (await siteLockdownActive()) return { success: false as const, message: "Logins are temporarily paused." };
  const tokenHash = await hashInviteToken(data.token);
  // A 24-hour multi-use link is never reserved: many visitors may be creating accounts at once.
  const { data: multi, error: multiError } = await supabaseAdmin.rpc("open_multi_use_invite", { _token_hash: tokenHash });
  if (multiError) throw new Error("Account service unavailable.");
  const shared = multi?.[0];
  const claimId = crypto.randomUUID();
  const { data: claimed, error: claimError } = !shared ? await supabaseAdmin.rpc("claim_account_invite", { _token_hash: tokenHash, _claim_id: claimId })
    : { data: null, error: null };
  if (claimError) throw new Error("Account service unavailable.");
  const invite = shared ?? claimed?.[0];
  if (!invite) return { success: false as const, message: invalidLink };
  // A failed attempt (name taken, weak password) hands the link back so the visitor can try again.
  const release = async () => { if (shared) return; await supabaseAdmin.from("account_invites").update({ claim_id: null, claimed_at: null }).eq("id", invite.id).eq("claim_id", claimId).is("used_at", null); };
  const username = normalizeUsername(data.displayName);
  const { data: existing, error: lookupError } = await supabaseAdmin.from("profiles").select("id").eq("username", username).maybeSingle();
  if (lookupError || existing) {
    await release();
    return { success: false as const, message: existing ? "That display name is already in use. Choose another." : "Account creation is unavailable. Please try again." };
  }
  const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
    email: `${crypto.randomUUID()}@members.example.invalid`, password: data.password, email_confirm: true,
    app_metadata: { display_name: data.displayName, username, created_by: invite.created_by, invite_id: invite.id },
  });
  if (error || !created.user) {
    await release();
    return { success: false as const, message: "The account could not be created. Try a different display name or a stronger password." };
  }
  const userId = created.user.id;
  const { error: profileError } = await supabaseAdmin.from("profiles").upsert({ id: userId, display_name: data.displayName, username, discord_username: null });
  if (profileError) {
    await supabaseAdmin.auth.admin.deleteUser(userId);
    await release();
    return { success: false as const, message: "That display name could not be saved. Choose another." };
  }
  if (shared) {
    // The database records the join only while the link still works, so a shut-down link leaves no account behind.
    const { data: joined, error: joinError } = await supabaseAdmin.rpc("record_account_invite_join", { _invite_id: shared.id, _user_id: userId });
    if (joinError || !joined) {
      await supabaseAdmin.auth.admin.deleteUser(userId);
      return { success: false as const, message: invalidLink };
    }
    return { success: true as const, username };
  }
  const { data: used, error: useError } = await supabaseAdmin.from("account_invites").update({ used_at: new Date().toISOString(), used_by: userId })
    .eq("id", invite.id).eq("claim_id", claimId).is("used_at", null).is("revoked_at", null).select("id");
  if (useError || !used.length) {
    // The link was cancelled or taken over mid-way: never leave an account behind without a spent link.
    await supabaseAdmin.auth.admin.deleteUser(userId);
    return { success: false as const, message: invalidLink };
  }
  return { success: true as const, username };
});
