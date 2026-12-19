import { ShoppingCart, ClipboardList, UserRound, UsersRound, LockKeyhole, Crown, Headphones, Settings, Ticket, Eye, Store, PackageCheck, BadgePlus } from "lucide-react";

const details = {
  Marketplace: { icon: ShoppingCart, detail: "Browse verified vendors" },
  "My Orders": { icon: ClipboardList, detail: "Track & manage your orders" },
  "Your Profile": { icon: UserRound, detail: "Manage your profile" },
  "Group Chat": { icon: UsersRound, detail: "Member-only discussions" },
  "PGP Chat": { icon: LockKeyhole, detail: "Encrypted communication" },
  Membership: { icon: Crown, detail: "Your access & tiers" },
  "Contact Us": { icon: Headphones, detail: "Get in touch with the team" },
  "Account settings": { icon: Settings, detail: "Privacy, security & preferences" },
  "Invite links": { icon: Ticket, detail: "Invite someone to TRS" },
  "View as member": { icon: Eye, detail: "Preview the member experience" },
  "Apply for Vendor Account": { icon: BadgePlus, detail: "Start your vendor application" },
  "My Store": { icon: Store, detail: "Manage your shop & listings" },
  "Store Orders": { icon: PackageCheck, detail: "Manage your customer orders" },
};

export function VaultCardContent({ title, src }: { title: keyof typeof details; src: string }) {
  const { icon: Icon, detail } = details[title];
  return <>
    <span className="vault-card-copy">
      <Icon aria-hidden className="vault-card-icon" />
      <span className="vault-card-title">{title}</span>
      <span className="vault-card-detail">{detail}</span>
    </span>
    <img src={src} alt="" width={256} height={256} decoding="async" loading={title === "Marketplace" || title === "My Orders" ? "eager" : "lazy"} className="vault-link-art" />
  </>;
}