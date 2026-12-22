import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Check, ScrollText } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { supabase } from "@/integrations/supabase/client";
import { isRuleAcknowledged, allRulesAcknowledged, memberAgreementRules, MEMBER_AGREEMENT_VERSION, usernamePrefix, type RuleAck } from "@/lib/member-agreement";

export const Route = createFileRoute("/_authenticated/agreement")({
  head: () => ({ meta: [
    { title: "Member Agreement — The Reference Standard" },
    { name: "description", content: "Acknowledge each rule of the TRS Member Agreement to continue." },
    { name: "robots", content: "noindex" },
  ] }),
  component: AgreementPage,
});

function AgreementPage() {
  const navigate = useNavigate();
  const [acks, setAcks] = useState<Record<string, RuleAck>>({});
  const me = useQuery({
    queryKey: ["agreement-me", MEMBER_AGREEMENT_VERSION],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Please sign in again.");
      const [{ data: profile, error }, { data: accepted }] = await Promise.all([
        supabase.from("profiles").select("username").eq("id", u.user.id).single(),
        supabase.from("member_agreement_acceptances").select("accepted_at").eq("user_id", u.user.id).eq("version", MEMBER_AGREEMENT_VERSION).maybeSingle(),
      ]);
      if (error) throw error;
      return { username: profile.username, acceptedAt: accepted?.accepted_at ?? null };
    },
  });
  const accept = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("accept_member_agreement", { _version: MEMBER_AGREEMENT_VERSION, _acks: acks });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => navigate({ to: "/vault" }),
  });

  const username = me.data?.username ?? "";
  const done = memberAgreementRules.filter((r) => isRuleAcknowledged(acks[r.id], username)).length;
  const complete = username !== "" && allRulesAcknowledged(acks, username);

  return <AccountFrame signedIn>
    <main className="mx-auto max-w-3xl px-5 py-12 md:py-16">
      <p className="font-mono text-xs uppercase tracking-widest text-primary">The Reference Vault</p>
      <h1 className="mt-4 flex items-center gap-3 font-display text-4xl font-semibold"><ScrollText aria-hidden className="h-8 w-8 shrink-0 text-primary" />Member Agreement</h1>
      <p className="mt-4 text-sm text-muted-foreground">Version {MEMBER_AGREEMENT_VERSION}</p>
      <p className="mt-6 border-l-2 border-primary bg-card p-4 text-sm">
        Please read this agreement carefully. Next to each rule, either tick the checkmark or type the first 5 characters of your username{username ? <> (<span className="font-mono text-primary">{username.slice(0, 5)}</span>)</> : null} to show you have read and accept it. You must acknowledge every rule before entering the members' area.
      </p>

      {me.data?.acceptedAt ? <p className="mt-6 text-sm text-primary">You accepted this agreement on {new Date(me.data.acceptedAt).toLocaleString()}.</p> : null}
      {me.isError ? <p className="mt-6 text-sm text-destructive">Couldn't load your account. Reload the page.</p> : null}

      <ol className="mt-8 space-y-4">
        {memberAgreementRules.map((rule, i) => {
          const ack = acks[rule.id];
          const ok = isRuleAcknowledged(ack, username);
          const typed = ack?.method === "initials" ? ack.initials : "";
          const wrong = typed.length >= Math.min(5, username.length) && !ok && username !== "";
          return <li key={rule.id} className={`border bg-card p-5 ${ok ? "border-primary" : "border-border"}`}>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
              <div className="min-w-0">
                <h2 className="font-semibold"><span className="mr-2 font-mono text-xs text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>{rule.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{rule.text}</p>
              </div>
              <div className="flex shrink-0 items-center gap-3 sm:flex-col sm:items-end">
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" className="h-5 w-5 accent-[var(--primary)]" checked={ack?.method === "check" && ack.checked}
                    aria-label={`I acknowledge rule ${i + 1}: ${rule.title}`}
                    onChange={(e) => setAcks((p) => ({ ...p, [rule.id]: { method: "check", checked: e.target.checked } }))} />
                  I agree
                </label>
                <span className="text-xs text-muted-foreground">or</span>
                <input type="text" aria-required maxLength={5} autoComplete="off" placeholder="Initials" value={typed}
                  aria-label={`Type the first 5 characters of your username for rule ${i + 1}`}
                  onChange={(e) => setAcks((p) => ({ ...p, [rule.id]: { method: "initials", initials: e.target.value } }))}
                  className={`w-24 border bg-background px-2 py-1 font-mono text-sm ${wrong ? "border-neon-pink" : "border-border"}`} />
                {ok ? <Check aria-label="Acknowledged" className="h-5 w-5 text-primary" /> : null}
              </div>
            </div>
            {wrong ? <p className="mt-2 text-xs text-destructive">That doesn't match the first 5 characters of your username.</p> : null}
          </li>;
        })}
      </ol>

      <div className="sticky bottom-0 mt-8 border-t border-border bg-background py-4">
        <p className="text-sm text-muted-foreground">{done} of {memberAgreementRules.length} rules acknowledged</p>
        {accept.isError ? <p className="mt-2 text-sm text-destructive">{accept.error.message}</p> : null}
        <button type="button" disabled={!complete || accept.isPending} onClick={() => accept.mutate()}
          className="mt-3 w-full bg-primary px-5 py-3 font-semibold text-primary-foreground disabled:opacity-40">
          {accept.isPending ? "Saving…" : "I accept the Member Agreement"}
        </button>
      </div>
    </main>
  </AccountFrame>;
}
