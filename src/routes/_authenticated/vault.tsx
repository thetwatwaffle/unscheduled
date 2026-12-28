import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowUpRight, Gamepad2 } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { VaultCardContent } from "@/components/vault-card-content";
import { myAccountOptions } from "@/lib/account-queries";
import { myStoreOptions } from "@/lib/market-queries";
import { referralStoresOptions, showReferralButton } from "@/lib/referrals";
import { viewAsStatusOptions } from "@/lib/view-as";
import { inviteAllowance } from "@/lib/invite-rules";
import {
  showVendorApplicationLink,
  vaultSectionHeadings,
  vaultSectionsFor,
  vaultSectionTools,
  vaultToolLabels,
  type VaultToolKey,
  type VaultToolSection,
} from "@/lib/vault-tools";
import emblem from "@/assets/trs-emblem.png.asset.json";

export const Route = createFileRoute("/_authenticated/vault")({
  head: () => ({ meta: [
    { title: "The Reference Vault — The Reference Standard" },
    { name: "description", content: "Private member access to TRS Markets, profiles, chat, and staff tools." },
    { property: "og:title", content: "The Reference Vault" },
    { property: "og:description", content: "Private members access — The Reference Standard." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(myAccountOptions),
      context.queryClient.ensureQueryData(myStoreOptions),
      context.queryClient.ensureQueryData(referralStoresOptions),
    ]);
  },
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-6xl px-5 py-16">The Vault could not be loaded. Please refresh.</p></AccountFrame>,
  component: VaultPage,
});

const quickLinkClass = "flex items-center gap-2 font-mono text-xs uppercase text-foreground transition-colors hover:text-primary";

/** Greeting for the member's own clock: morning before noon, afternoon until 6pm, evening after. */
function timeOfDayGreeting(now: Date = new Date()): string {
  const hour = now.getHours();
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 18) return "Good afternoon";
  return "Good evening";
}

function ToolAnchor({ tool }: { tool: VaultToolKey }) {
  const label = vaultToolLabels[tool].label;
  const className = "flex items-center gap-2 font-mono text-xs uppercase text-foreground transition-colors hover:text-primary";
  const inner = <>{label}<ArrowUpRight aria-hidden className="h-3.5 w-3.5" /></>;
  switch (tool) {
    case "inbox":
      return <Link to="/admin/inbox" className={className}>{inner}</Link>;
    case "applications":
      return <Link to="/admin/applications" className={className}>{inner}</Link>;
    case "manage-accounts":
    case "security-levels":
      return <Link to="/admin/accounts" className={className}>{inner}</Link>;
    case "invite-links":
      return <Link to="/admin/invites" className={className}>{inner}</Link>;
    case "member-access":
      return <Link to="/admin/access" className={className}>{inner}</Link>;
    case "page-text":
      return <Link to="/admin/content" className={className}>{inner}</Link>;
    case "market-categories":
      return <Link to="/admin/market-categories" className={className}>{inner}</Link>;
    case "featured-vendors":
      return <Link to="/admin/featured-vendors" className={className}>{inner}</Link>;
    case "outfit-packs":
      return <Link to="/admin/outfit-packs" className={className}>{inner}</Link>;
    case "discord":
      return <Link to="/admin/discord" className={className}>{inner}</Link>;
    case "node-diagnostics":
      return <Link to="/admin/testnet" className={className}>{inner}</Link>;
    case "all-orders":
      return <Link to="/admin/orders" className={className}>{inner}</Link>;
    case "shipping-review":
      return <Link to="/admin/shipping" className={className}>{inner}</Link>;
    case "login-security":
      return <Link to="/admin/security" className={className}>{inner}</Link>;
    case "location-matches":
      return <Link to="/admin/location-matches" className={className}>{inner}</Link>;
    case "ip-bans":
    case "mute-members":
    case "ban-members":
      return <Link to="/moderation" className={className}>{inner}</Link>;
  }
}

function ToolSection({ section, canEditContent, canReviewSecurity, canInvite }: { section: VaultToolSection; canEditContent: boolean; canReviewSecurity: boolean; canInvite: boolean }) {
  return <section className="mt-8 border-t border-border pt-6">
    <h2 className="font-mono text-xs uppercase tracking-widest text-primary">{vaultSectionHeadings[section]}</h2>
    <ul className="mt-4 grid gap-4 sm:grid-cols-2">
      {vaultSectionTools[section].filter((tool) => (tool !== "page-text" || canEditContent) && (tool !== "login-security" || canReviewSecurity) && (tool !== "invite-links" || canInvite)).map((tool) => <li key={tool} className="border-l-2 border-primary/40 pl-4">
        <ToolAnchor tool={tool} />
        <p className="mt-1 break-words text-xs leading-5 text-muted-foreground">{vaultToolLabels[tool].detail}</p>
      </li>)}
    </ul>
  </section>;
}

function VaultPage() {
  const { data: account } = useSuspenseQuery(myAccountOptions);
  const { data: store } = useSuspenseQuery(myStoreOptions);
  const { data: referralStores } = useSuspenseQuery(referralStoresOptions);
  const sections = vaultSectionsFor(account.level);
  const viewAs = useQuery({ ...viewAsStatusOptions, enabled: account.isAdmin });
  return <AccountFrame signedIn>
    <main className="mx-auto max-w-4xl px-5 pb-14 pt-0 md:py-20">
      <img src={emblem.url} alt="TRS" className="mx-auto -mt-4 mb-0 h-32 w-44 object-contain md:hidden" />
      <p className="break-words text-center font-mono text-sm text-muted-foreground">{timeOfDayGreeting()}, <span className="vault-name font-semibold text-foreground">{account.profile.display_name}</span></p>
      <h1 className="mt-1 text-center font-display text-3xl font-semibold leading-tight md:mt-4 md:text-7xl">THE REFERENCE VAULT</h1>
      <p className="mt-2 text-center font-mono text-sm uppercase tracking-widest text-primary md:mt-4 md:text-base"><span className="block">Welcome To The Clear Web&apos;s</span><span className="block">Best-Kept Secret.</span></p>
      <p className="vault-motto mt-2 text-center md:mt-4 font-mono text-base font-semibold uppercase tracking-widest md:text-xl"><span className="block">Privacy by Design.</span><span className="block">Security by Default.</span></p>

      <div className="mt-5 md:mt-8"><Link to="/games" className="games-button"><Gamepad2 aria-hidden />GAMES</Link></div>

      <nav aria-label="Vault" className="vault-links mt-8 flex flex-wrap items-center gap-x-3 gap-y-2 border-y border-border py-5">
        <Link to="/market" className={`${quickLinkClass} vault-glow vault-glow-lime`}><VaultCardContent title="Marketplace" /></Link>
        <span aria-hidden className="text-border">¦</span>
        <Link to="/orders" className={`${quickLinkClass} vault-glow vault-glow-blue`}><VaultCardContent title="My Orders" /></Link>
        <span aria-hidden className="text-border">¦</span>
        <Link to="/profile" className={`${quickLinkClass} vault-glow vault-glow-teal`}><VaultCardContent title="Your Profile" /></Link>
        <span aria-hidden className="text-border">¦</span>
        <Link to="/chat" className={`${quickLinkClass} vault-glow vault-glow-purple`}><VaultCardContent title="Group Chat" /></Link>
        <span aria-hidden className="text-border">¦</span>
        <Link to="/pgp-messages" className={`${quickLinkClass} vault-glow vault-glow-yellow`}><VaultCardContent title="Secure Messaging" /></Link>
        <span aria-hidden className="text-border">¦</span>
        {showReferralButton(referralStores, store?.id ?? null) && <>
          <Link to="/market/referrals" className={quickLinkClass}><VaultCardContent title="Referrals" /></Link>
          <span aria-hidden className="text-border">¦</span>
        </>}
        <Link to="/membership" className={`${quickLinkClass} vault-glow vault-glow-white`}><VaultCardContent title="Membership" /></Link>
        <span aria-hidden className="text-border">¦</span>
        <Link to="/support" className={`${quickLinkClass} vault-glow vault-glow-silver`}><VaultCardContent title="Contact Us" /></Link>
        {inviteAllowance(account.isOwner, account.level, undefined, account.canGenerateInvites, account.vendorInviteAccess).allowed && <>
          <span aria-hidden className="text-border">¦</span>
          <Link to="/admin/invites" className={`${quickLinkClass} vault-glow`}><VaultCardContent title="Invite links" /></Link>
        </>}
        {(viewAs.data?.canUse || viewAs.data?.isOwner) && <>
          <span aria-hidden className="text-border">¦</span>
          <Link to="/admin/view-as" className={quickLinkClass}><VaultCardContent title="View as member" /></Link>
        </>}
        {account.isOwner && <>
          <span aria-hidden className="text-border">¦</span>
          <Link to="/admin/voice-text" className={quickLinkClass}><VaultCardContent title="Voice chat text" /></Link>
        </>}
        {showVendorApplicationLink(account.level, Boolean(store)) && <>
          <span aria-hidden className="text-border">¦</span>
          <Link to="/vendor-apply" className={`${quickLinkClass} vault-glow vault-glow-amber`}><VaultCardContent title="Become a Vendor" /></Link>
        </>}
        {store && <>
          <span aria-hidden className="text-border">¦</span>
          <Link to="/vendor" className={`${quickLinkClass} vault-glow vault-glow-green`}><VaultCardContent title="My Store" /></Link>
          <span aria-hidden className="text-border">¦</span>
          <Link to="/vendor-orders" className={`${quickLinkClass} vault-glow vault-glow-orange`}><VaultCardContent title="Store Orders" /></Link>
        </>}
        {account.level === "member" && <Link to="/account" className={`${quickLinkClass} vault-glow vault-glow-red vault-wide`}><VaultCardContent title="Account settings" /></Link>}
      </nav>

      {sections.length === 0 ? <p className="mt-10 break-words text-sm leading-6 text-muted-foreground">Your account has no staff tools. Explore the Vault above, or <Link to="/support" className="text-primary">contact the team</Link> if you think that's a mistake.</p> :
        sections.map((section) => <ToolSection key={section} section={section} canEditContent={account.canEditContent} canReviewSecurity={account.canReviewSecurity} canInvite={inviteAllowance(account.isOwner, account.level, undefined, account.canGenerateInvites, account.vendorInviteAccess).allowed} />)}

      <p className="mt-10 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Curating the finest, <span className="text-primary">The Reference Standard</span></p>
    </main>
  </AccountFrame>;
}
