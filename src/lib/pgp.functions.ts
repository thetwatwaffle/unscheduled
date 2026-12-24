import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { pgpRegistrationSchema } from "./pgp-crypto";
import { viewAsActive } from "./view-as-guard";

export const registerPgpKeys = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => pgpRegistrationSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { data: active, error: accessError } = await context.supabase.rpc("member_session_active");
    if (accessError || !active) throw new Error("Please sign in again.");
    // Keys are saved with service access, which the database's view-as trigger cannot see, so refuse here.
    const viewAs = await context.supabase.rpc("view_as_current");
    if (viewAs.error || viewAsActive(viewAs.data)) throw new Error("Message keys cannot be created while viewing as a member.");
    const pgp = await import("openpgp");
    const publicKey = await pgp.readKey({ armoredKey: data.publicKey });
    const privateKey = await pgp.readPrivateKey({ armoredKey: data.encryptedPrivateKey });
    if (publicKey.isPrivate() || privateKey.isDecrypted() || publicKey.getFingerprint() !== privateKey.getFingerprint()) throw new Error("A matching, passphrase-protected key pair is required.");
    await publicKey.getEncryptionKey();
    await publicKey.getSigningKey();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.rpc("register_pgp_keys", { _user_id: context.userId, _public_key: data.publicKey, _fingerprint: publicKey.getFingerprint(), _encrypted_private_key: data.encryptedPrivateKey });
    if (error) throw new Error("Keys could not be saved. An existing key cannot be replaced; refresh Account settings.");
    return { success: true };
  });