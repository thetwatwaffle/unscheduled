import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff, LogIn, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AccountFrame } from "@/components/account-frame";
import { useAccountSession } from "@/components/account-session";
import { checkInvite, redeemInvite } from "@/lib/invites.functions";
import { inviteTokenSchema, redeemInviteSchema } from "@/lib/invite-rules";
import { warmUpLoginLocation } from "@/lib/login-location-warmup";

export const Route = createFileRoute("/invite")({
  head: () => ({ meta: [
    { title: "Create Your Account — The Reference Standard" },
    { name: "description", content: "Create a TRS member account with an invite link." },
    { property: "og:title", content: "TRS Member Invite" },
    { property: "og:description", content: "Create a member account for The Reference Standard." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  component: InvitePage,
});

const invalidLink = "This invite link is no longer valid. Ask for a new one.";

function InvitePage() {
  const user = useAccountSession();
  const check = useServerFn(checkInvite);
  const redeem = useServerFn(redeemInvite);
  const [token, setToken] = useState("");
  const [multiUse, setMultiUse] = useState(false);
  const [state, setState] = useState<"checking" | "invalid" | "form" | "done">("checking");
  const [notice, setNotice] = useState(invalidLink);
  const [username, setUsername] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    // The link's secret lives after "#" so it is never sent in a page request.
    const parsed = inviteTokenSchema.safeParse(window.location.hash.slice(1));
    if (!parsed.success) { setState("invalid"); return; }
    let live = true;
    check({ data: { token: parsed.data } }).then((result) => {
      if (!live) return;
      if (result.valid) { setToken(parsed.data); setMultiUse(result.multiUse); setState("form"); } else { setNotice(result.message || invalidLink); setState("invalid"); }
    }).catch(() => { if (live) { setNotice("The link could not be checked. Reload the page to try again."); setState("invalid"); } });
    return () => { live = false; };
  }, [check]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    if (password !== String(form.get("confirmPassword") ?? "")) { setError("Passwords do not match."); return; }
    const parsed = redeemInviteSchema.safeParse({ token, displayName: String(form.get("displayName") ?? ""), password });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check your details."); return; }
    setBusy(true);
    try {
      const result = await redeem({ data: parsed.data });
      if (!result.success) {
        if (result.message === invalidLink) { setNotice(invalidLink); setState("invalid"); } else setError(result.message);
        return;
      }
      window.history.replaceState(null, "", window.location.pathname);
      setUsername(result.username); setState("done");
    } catch { setError("Account creation failed. Please try again."); }
    finally { setBusy(false); }
  }
  return <div className="session-swap"><AccountFrame signedIn={Boolean(user)}>
    <main className="mx-auto max-w-md px-5 py-16 md:py-24">
      <p className="font-mono text-xs uppercase text-primary">Member invite</p>
      <h1 className="mt-4 font-display text-4xl font-semibold">{state === "done" ? "Account created." : "Create your account."}</h1>
      {/* Same room in every state, sized to the form, so the page below does not move when the link check finishes. */}
      <div className="min-h-[28.5rem]">
      {state === "checking" && <p role="status" className="mt-8 text-sm text-muted-foreground">Checking your invite link…</p>}
      {state === "invalid" && <p role="alert" className="mt-8 text-sm leading-relaxed text-destructive">{notice}</p>}
      {state === "done" && <div className="mt-8 space-y-5">
        <p role="status" className="text-sm leading-relaxed">Your login name is <span className="break-words font-mono text-primary">{username}</span>.{multiUse ? "" : " This invite link has now been used and no longer works."}</p>
        <Button asChild className="h-12 w-full"><Link to="/auth" onClick={warmUpLoginLocation}><LogIn /> Log in</Link></Button>
      </div>}
      {state === "form" && <form onSubmit={submit} autoComplete="off" className="mt-8 space-y-5">
        <p className="text-sm leading-relaxed text-muted-foreground">{multiUse ? "" : "This link creates one account and then stops working. "}Choose the name other members will see; you will also log in with it.</p>
        <div><label htmlFor="displayName" className="text-sm">Display name</label>
          <Input id="displayName" name="displayName" autoComplete="off" spellCheck={false} required maxLength={80} className="mt-2 h-12" /></div>
        <div><label htmlFor="invitePassword" className="text-sm">Password <span className="text-muted-foreground">(at least 12 characters)</span></label>
          <div className="relative mt-2"><Input id="invitePassword" name="password" type={visible ? "text" : "password"} autoComplete="new-password" required minLength={12} maxLength={72} className="h-12 pr-12" />
            <Button type="button" variant="ghost" size="icon" className="absolute right-1 top-1 h-10 w-10" onClick={() => setVisible(!visible)} aria-label={visible ? "Hide password" : "Show password"} title={visible ? "Hide password" : "Show password"}>{visible ? <EyeOff /> : <Eye />}</Button>
          </div></div>
        <div><label htmlFor="confirmPassword" className="text-sm">Confirm password</label>
          <Input id="confirmPassword" name="confirmPassword" type={visible ? "text" : "password"} autoComplete="new-password" required maxLength={72} className="mt-2 h-12" /></div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={busy} className="h-12 w-full"><UserPlus /> {busy ? "Creating…" : "Create account"}</Button>
      </form>}
      </div>
    </main>
  </AccountFrame></div>;
}
