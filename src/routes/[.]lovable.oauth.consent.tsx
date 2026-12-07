import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/.lovable/oauth/consent")({
  // The session lives in the browser, so this page cannot be prepared on the server.
  ssr: false,
  head: () => ({ meta: [{ title: "Connect an assistant — The Reference Standard" }, { name: "robots", content: "noindex" }] }),
  validateSearch: (s: Record<string, unknown>) => ({
    authorization_id: typeof s["authorization_id"] === "string" ? s["authorization_id"] : "",
  }),
  beforeLoad: async ({ search, location }) => {
    if (!search.authorization_id) throw new Error("This connection request is missing or has expired.");
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/auth", search: { next: location.pathname + location.searchStr } });
  },
  loader: async ({ location }) => {
    const authorizationId = new URLSearchParams(location.searchStr).get("authorization_id") ?? "";
    const [{ data, error }, { data: userData }] = await Promise.all([
      supabase.auth.oauth.getAuthorizationDetails(authorizationId),
      supabase.auth.getUser(),
    ]);
    if (error) throw new Error("This connection request is invalid or has expired.");
    const immediate = "redirect_url" in data ? data.redirect_url : undefined;
    if (immediate && !("client" in data)) throw redirect({ href: immediate });
    const client = "client" in data ? data.client : undefined;
    const uid = userData.user?.id ?? "";
    const { data: profile } = uid ? await supabase.from("profiles").select("display_name").eq("id", uid).maybeSingle() : { data: null };
    return {
      clientName: client?.name ?? "An outside app",
      redirectUri: "redirect_uri" in data && typeof data.redirect_uri === "string" ? data.redirect_uri : "",
      account: profile?.display_name ?? "your account",
    };
  },
  component: Consent,
  errorComponent: ({ error }: { error: unknown }) => (
    <main className="mx-auto max-w-md px-5 py-24">
      <h1 className="font-display text-3xl font-semibold">Connection request unavailable</h1>
      <p role="alert" className="mt-4 text-sm text-muted-foreground">{error instanceof Error ? error.message : "Please start again from the assistant."}</p>
    </main>
  ),
  notFoundComponent: () => <main className="mx-auto max-w-md px-5 py-24">Not found.</main>,
});

function Consent() {
  const details = Route.useLoaderData();
  const { authorization_id } = Route.useSearch();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function decide(approve: boolean) {
    setBusy(true); setError("");
    const { data, error: failure } = approve
      ? await supabase.auth.oauth.approveAuthorization(authorization_id)
      : await supabase.auth.oauth.denyAuthorization(authorization_id);
    const target = data?.redirect_url;
    if (failure || !target) { setBusy(false); setError(approve ? "The connection could not be approved. Please try again." : "The connection could not be cancelled. Please try again."); return; }
    window.location.href = target;
  }

  let host = "";
  try { host = details.redirectUri ? new URL(details.redirectUri).host : ""; } catch { host = ""; }

  return (
    <main className="mx-auto max-w-md px-5 py-16 md:py-24">
      <p className="font-mono text-xs uppercase text-primary">Outside connection</p>
      <h1 className="mt-4 font-display text-3xl font-semibold">Connect {details.clientName} to TRS hub</h1>
      <p className="mt-4 text-sm text-muted-foreground">Signed in as <span className="font-semibold text-foreground">{details.account}</span>{host && <> · returns to <span className="font-mono">{host}</span></>}</p>
      <ul className="mt-6 space-y-3 rounded-lg border border-border p-4 text-sm leading-6">
        <li>{details.clientName} will be able to read admin task totals only — numbers, not names or content.</li>
        <li>It cannot read member details, orders, the market, chat or private messages, and cannot change anything.</li>
        <li>This only works for the site owner accounts. Anything it reads is sent to the company that runs {details.clientName}.</li>
      </ul>
      <p className="mt-4 text-xs text-destructive">Only approve this if you started the connection yourself.</p>
      {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
      <div className="mt-8 grid gap-3">
        <Button disabled={busy} className="h-12" onClick={() => decide(true)}>{busy ? "Working…" : "Approve"}</Button>
        <Button disabled={busy} variant="outline" className="h-12" onClick={() => decide(false)}>Cancel connection</Button>
      </div>
    </main>
  );
}
