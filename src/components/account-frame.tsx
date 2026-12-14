import type { ReactNode } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ClipboardList, LogOut, MessageCircle, MessageSquare, ShoppingCart, Store, User, Users, Vault } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HistoryBackButton } from "@/components/history-back-button";
import { MemberMobileNavigation, memberPageTitle } from "@/components/member-mobile-navigation";
import { supabase } from "@/integrations/supabase/client";
import { myAccountOptions } from "@/lib/account-queries";
import { myStoreOptions } from "@/lib/market-queries";
import { showVendorApplicationLink } from "@/lib/vault-tools";
import { memberAccessOptions } from "@/lib/member-access-queries";
import { hasFeatureAccess, type MemberFeature } from "@/lib/membership-tiers";
import { MemberAccessGate } from "@/components/member-access-gate";
import emblem from "@/assets/trs-emblem.png.asset.json";

export function AccountFrame({ children, signedIn = false }: { children: ReactNode; signedIn?: boolean }) {
  const queryClient = useQueryClient();
  const account = useQuery({ ...myAccountOptions, enabled: signedIn });
  const store = useQuery({ ...myStoreOptions, enabled: signedIn });
  const access = useQuery({ ...memberAccessOptions, enabled: signedIn });
  const navigate = useNavigate();
  const canAccess = (feature: MemberFeature) => {
    if (!account.data || !access.data) return true;
    return hasFeatureAccess(account.data.level, access.data.tier, access.data.minimums[feature] ?? "disciple", access.data.overrides[feature]);
  };
  const { pathname } = useLocation();
  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", replace: true });
  }
  return <div className={`${signedIn ? "member-shell" : "account-shell"} min-h-screen bg-background text-foreground`}>
    {signedIn && <header className="member-top-bar sticky top-[var(--view-as-offset,0px)] z-30 flex min-h-16 items-center gap-2 border-b border-border bg-background px-3 md:hidden">
      <HistoryBackButton />
      <div className="min-w-0 flex-1"><p className="text-[10px] font-mono uppercase text-muted-foreground">The Reference Standard</p><p className="truncate text-base font-semibold">{memberPageTitle(pathname)}</p></div>
      {canAccess("market") ? <Button asChild variant="ghost" size="icon" className="size-11"><Link to="/cart" aria-label="Your cart" title="Your cart"><ShoppingCart aria-hidden /></Link></Button> : null}
    </header>}
    <header className={`mx-auto max-w-6xl items-center justify-between gap-3 border-b border-border px-5 py-4 md:px-6 ${signedIn ? "hidden md:flex" : "flex"}`}>
      <Link to="/" className="flex min-w-0 items-center gap-3 font-mono text-xs uppercase">
        <img src={emblem.url} alt="" className="h-9 w-12 shrink-0 object-contain" />
        <span className="hidden sm:inline">The Reference Standard</span>
      </Link>
      {signedIn ? <nav aria-label="Member" className="flex flex-wrap items-center justify-end gap-1">
        <HistoryBackButton />
        <Button asChild variant="ghost" size="sm"><Link to="/vault"><Vault aria-hidden /><span className="hidden sm:inline">Vault</span><span className="sr-only sm:hidden">Vault</span></Link></Button>
        {canAccess("market") ? <><Button asChild variant="ghost" size="sm"><Link to="/market"><Store aria-hidden /><span className="hidden sm:inline">Market</span><span className="sr-only sm:hidden">Market</span></Link></Button>
        <Button asChild variant="ghost" size="sm"><Link to="/cart"><ShoppingCart aria-hidden /><span className="hidden sm:inline">Cart</span><span className="sr-only sm:hidden">Cart</span></Link></Button></> : null}
        {canAccess("orders") ? <Button asChild variant="ghost" size="sm"><Link to="/orders"><ClipboardList aria-hidden /><span className="hidden sm:inline">Orders</span><span className="sr-only sm:hidden">Orders</span></Link></Button> : null}
        {canAccess("members") ? <Button asChild variant="ghost" size="sm"><Link to="/members"><Users aria-hidden /><span className="hidden sm:inline">Members</span><span className="sr-only sm:hidden">Members</span></Link></Button> : null}
        {canAccess("chat") ? <Button asChild variant="ghost" size="sm"><Link to="/chat"><MessageSquare aria-hidden /><span className="hidden sm:inline">Chat</span><span className="sr-only sm:hidden">Chat</span></Link></Button> : null}
        {canAccess("messages") ? <Button asChild variant="ghost" size="sm"><Link to="/pgp-messages"><MessageCircle aria-hidden /><span className="hidden sm:inline">Messages</span><span className="sr-only sm:hidden">Messages</span></Link></Button> : null}
        <Button asChild variant="ghost" size="sm"><Link to="/account"><User aria-hidden /><span className="hidden sm:inline">Account</span><span className="sr-only sm:hidden">Account</span></Link></Button>
        <Button variant="ghost" size="sm" onClick={signOut}><LogOut aria-hidden /><span className="hidden sm:inline">Sign out</span><span className="sr-only sm:hidden">Sign out</span></Button>
      </nav> :
        <Button asChild variant="ghost" size="icon"><Link to="/" aria-label="Back to home"><ArrowLeft /></Link></Button>}
    </header>
    {signedIn ? <MemberAccessGate>{children}</MemberAccessGate> : children}
    {signedIn && <MemberMobileNavigation onSignOut={signOut} canAccess={canAccess} showAccountSettings={account.data?.level !== "member"} showVendorApplication={Boolean(account.data && store.isSuccess && account.data.level === "member" && showVendorApplicationLink(account.data.level, Boolean(store.data)))} />}
    <footer className="mx-auto flex max-w-6xl flex-wrap gap-6 border-t border-border px-5 py-8 font-mono text-xs text-muted-foreground">
      {signedIn ? <Link to="/support">Contact Us</Link> : <Link to="/contact">Contact</Link>}<Link to="/terms">Terms &amp; Membership Agreement</Link><Link to="/policies">Policies &amp; Governance</Link>
    </footer>
  </div>;
}