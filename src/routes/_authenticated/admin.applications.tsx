import { useState } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { myAccountOptions } from "@/lib/account-queries";
import { PrivateApplicationImage } from "@/components/private-evidence";
import type { getVendorApplications } from "@/lib/vendor-applications.functions";
import { vendorApplicationsOptions } from "@/lib/vendor-application-queries";
import { vendorAnswersSchema, vendorQuestionLabels } from "@/lib/vendor-application-schema";

export const Route = createFileRoute("/_authenticated/admin/applications")({
  head: () => ({ meta: [
    { title: "Applications — The Reference Vault" }, { name: "description", content: "Private administrator review of vendor applications." },
    { property: "og:title", content: "TRS Applications" }, { property: "og:description", content: "Admin-only vendor application review." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData(myAccountOptions);
    if (!account.isAdmin) throw redirect({ to: "/vault" });
    await context.queryClient.ensureQueryData(vendorApplicationsOptions);
  },
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-4xl px-5 py-12">Applications could not be loaded. Please refresh.</p></AccountFrame>,
  component: ApplicationsPage,
});

function ApplicationsPage() {
  const { data, refetch, isFetching, isError } = useSuspenseQuery(vendorApplicationsOptions);
  return <AccountFrame signedIn><main className="mx-auto max-w-4xl px-5 py-12">
    <p className="font-mono text-xs uppercase text-primary">Administration · Vendor requests</p>
    <div className="mt-3 flex items-center justify-between gap-4"><h1 className="font-display text-4xl">Applications</h1><Button variant="outline" size="icon" aria-label="Refresh applications" title="Refresh applications" disabled={isFetching} onClick={() => void refetch()}><RefreshCw /></Button></div>
    {isError && <p role="alert" className="mt-4 text-destructive">Applications could not be refreshed.</p>}
    {!data.length && <p className="mt-8 text-muted-foreground">No vendor applications yet.</p>}
    <div className="mt-8 divide-y divide-border">{data.map((application) => <ApplicationItem key={application.id} application={application} />)}</div>
  </main></AccountFrame>;
}

function ApplicationItem({ application }: { application: Awaited<ReturnType<typeof getVendorApplications>>[number] }) {
  const [open, setOpen] = useState(false);
  const parsed = vendorAnswersSchema.safeParse(application.answers);
  return <details className="py-6" onToggle={(event) => setOpen(event.currentTarget.open)}><summary className="cursor-pointer break-words font-display text-2xl">{application.applicant_username}<span className="mt-2 block font-mono text-xs text-muted-foreground">{new Date(application.created_at).toLocaleString()} · Vendor application</span></summary>
        {!parsed.success ? <p className="mt-4 text-destructive">This application's answers could not be read.</p> : <dl className="mt-6 space-y-5">{Object.entries(vendorQuestionLabels).map(([key, label]) => {
          const value = parsed.data[key as keyof typeof parsed.data];
          return <div key={key}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm">{Array.isArray(value) ? value.join(", ") : typeof value === "boolean" ? value ? "Yes" : "No" : String(value || "Not provided")}</dd></div>;
        })}</dl>}
        <h2 className="mt-8 font-display text-xl">Supporting evidence</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">{application.evidence_paths.map((path, index) => <PrivateApplicationImage key={path} path={path} enabled={open} alt={`Sales evidence ${index + 1} from ${application.applicant_username}`} />)}</div>
  </details>;
}
