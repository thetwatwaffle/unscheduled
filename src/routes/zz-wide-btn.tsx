import { createFileRoute } from "@tanstack/react-router";
import { VaultCardContent } from "@/components/vault-card-content";
export const Route = createFileRoute("/zz-wide-btn")({ component: Page });
const c = "inline-flex min-h-11 items-center gap-2 font-mono text-xs uppercase tracking-widest";
function Page() {
  return <main className="member-shell mx-auto max-w-4xl px-5 py-6"><nav data-testid="n" className="vault-links mt-8 flex flex-wrap items-center gap-x-3 gap-y-2 border-y border-border py-5">
    <a href="#" className={`${c} vault-glow vault-glow-silver vault-centered`}><VaultCardContent title="Contact Us" /></a>
    <a href="#" className={c}><VaultCardContent title="Apply for Vendor Account" /></a>
    <a href="#" className={`${c} vault-glow vault-glow-red vault-wide`}><VaultCardContent title="Account settings" /></a>
  </nav></main>;
}
