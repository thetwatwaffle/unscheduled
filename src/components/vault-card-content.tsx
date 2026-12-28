import { Captions, ClipboardList, Contact, Crown, Eye, MessageCircle, MessageSquare, Settings, ShoppingBag, Store, User, UserPlus, type LucideIcon } from "lucide-react";

const cards = {
  Marketplace: { icon: ShoppingBag, detail: "Browse verified vendors" },
  "My Orders": { icon: ClipboardList, detail: "Track & manage your orders" },
  "Your Profile": { icon: User, detail: "Manage your profile" },
  "Group Chat": { icon: MessageSquare, detail: "Member-only discussions" },
  "PGP Chat": { icon: MessageCircle, detail: "Encrypted communication" },
  Referrals: { icon: UserPlus, detail: "Refer someone to a vendor" },
  Membership: { icon: Crown, detail: "Your access & tiers" },
  "Contact Us": { icon: Contact, detail: "Get in touch with the team" },
  "Account settings": { icon: Settings, detail: "Privacy, security & preferences" },
  "Invite links": { icon: ClipboardList, detail: "Invite someone to TRS" },
  "View as member": { icon: Eye, detail: "Preview the member experience" },
  "Voice chat text": { icon: Captions, detail: "Saved captions from voice" },
  "Apply for Vendor Account": { icon: ClipboardList, detail: "Start your vendor application" },
  "My Store": { icon: Store, detail: "Manage your shop & listings" },
  "Store Orders": { icon: ClipboardList, detail: "Manage your customer orders" },
} satisfies Record<string, { icon: LucideIcon; detail: string }>;

/** Original Vault button content: the line icon and label, plus a short description. */
export function VaultCardContent({ title }: { title: keyof typeof cards }) {
  const { icon: Icon, detail } = cards[title];
  return <>
    <Icon aria-hidden className="h-4 w-4 shrink-0 text-primary" />
    <span className="flex min-w-0 flex-col">
      <span>{title}</span>
      <span className="vault-link-detail">{detail}</span>
    </span>
  </>;
}
