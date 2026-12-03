import { useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { ChevronRight, ClipboardList, Contact, Crown, LogOut, Menu, MessageCircle, MessageSquare, Settings, ShoppingCart, Store, User, Users, Vault } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet";

const destinations = [
  { to: "/vault", label: "Vault", icon: Vault },
  { to: "/market", label: "Market", icon: Store },
  { to: "/chat", label: "Chat", icon: MessageSquare },
  { to: "/messages", label: "Messages", icon: MessageCircle },
] as const;

const moreDestinations = [
  { to: "/profile", label: "Your profile", icon: User },
  { to: "/members", label: "Members & friends", icon: Users },
  { to: "/cart", label: "Your cart", icon: ShoppingCart },
  { to: "/orders", label: "My orders", icon: ClipboardList },
  { to: "/membership", label: "Membership", icon: Crown },
  { to: "/account", label: "Account settings", icon: Settings },
  { to: "/support", label: "Contact Us", icon: Contact },
] as const;

export function memberPageTitle(path: string) {
  if (path === "/vault") return "Reference Vault";
  if (path.startsWith("/market")) return "TRS Markets";
  if (path === "/chat") return "Group chat";
  if (path === "/messages") return "Private messages";
  if (path === "/support") return "Contact Us";
  if (path.startsWith("/members")) return "Members & friends";
  if (path.startsWith("/admin/")) return "Admin tools";
  if (path.startsWith("/orders")) return "My orders";
  if (path === "/vendor-orders") return "Store orders";
  if (path === "/vendor-apply") return "Vendor application";
  if (path === "/vendor") return "My store";
  if (path === "/moderation") return "Moderation";
  if (path === "/profile") return "Your profile";
  if (path === "/cart") return "Your cart";
  if (path === "/membership") return "Membership";
  if (path === "/escrow") return "Testnet deposits";
  return "The Reference Standard";
}

export function MemberMobileNavigation({ onSignOut }: { onSignOut: () => Promise<void> }) {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  return <>
    <nav aria-label="Mobile member navigation" className="member-bottom-nav fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-background md:hidden">
      {destinations.map(({ to, label, icon: Icon }) => {
        const active = pathname === to || pathname.startsWith(`${to}/`);
        return <Button key={to} asChild variant="ghost" className={`mobile-tab h-16 min-w-0 flex-col gap-1 rounded-none px-0 text-[11px] ${active ? "text-primary" : "text-muted-foreground"}`}>
          <Link to={to} aria-current={active ? "page" : undefined}>
            <span className={`flex h-7 w-12 items-center justify-center rounded-lg ${active ? "bg-accent" : ""}`}><Icon aria-hidden className="size-5" /></span>
            <span>{label}</span>
          </Link>
        </Button>;
      })}
      <Button variant="ghost" className={`mobile-tab h-16 min-w-0 flex-col gap-1 rounded-none px-0 text-[11px] ${open || moreDestinations.some((item) => pathname === item.to) ? "text-primary" : "text-muted-foreground"}`} onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open}>
        <span className="flex h-7 w-12 items-center justify-center"><Menu aria-hidden className="size-5" /></span><span>More</span>
      </Button>
    </nav>
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="bottom" className="member-menu max-h-[85dvh] overflow-y-auto rounded-t-lg px-5 pt-6">
        <SheetTitle className="text-left text-xl">Your TRS</SheetTitle>
        <nav aria-label="More member destinations" className="mt-5 divide-y divide-border">
          {moreDestinations.map(({ to, label, icon: Icon }) => <SheetClose asChild key={to}>
            <Button asChild variant="ghost" className="h-14 w-full justify-start rounded-none px-1 text-sm">
              <Link to={to} aria-current={pathname === to ? "page" : undefined}><Icon aria-hidden className="mr-2 size-5 text-primary" /><span>{label}</span><ChevronRight aria-hidden className="ml-auto size-4 text-muted-foreground" /></Link>
            </Button>
          </SheetClose>)}
        </nav>
        <Button variant="ghost" className="mt-3 h-12 w-full justify-start px-1 text-muted-foreground" onClick={() => { setOpen(false); void onSignOut(); }}><LogOut aria-hidden className="mr-2 size-5" />Sign out</Button>
      </SheetContent>
    </Sheet>
  </>;
}