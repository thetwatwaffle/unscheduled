import art0 from "@/assets/vault/reference-clean-marketplace.webp.asset.json";
import icon0 from "@/assets/vault/reference-marketplace-symbol.webp.asset.json";
import art1 from "@/assets/vault/reference-clean-orders.webp.asset.json";
import icon1 from "@/assets/vault/reference-orders-symbol.webp.asset.json";
import art2 from "@/assets/vault/reference-clean-profile.webp.asset.json";
import icon2 from "@/assets/vault/reference-profile-symbol.webp.asset.json";
import art3 from "@/assets/vault/reference-clean-group-chat.webp.asset.json";
import icon3 from "@/assets/vault/reference-group-chat-symbol.webp.asset.json";
import art4 from "@/assets/vault/reference-clean-pgp-chat.webp.asset.json";
import icon4 from "@/assets/vault/reference-pgp-chat-symbol.webp.asset.json";
import art5 from "@/assets/vault/reference-clean-membership.webp.asset.json";
import icon5 from "@/assets/vault/reference-membership-symbol.webp.asset.json";
import art6 from "@/assets/vault/reference-clean-contact.webp.asset.json";
import icon6 from "@/assets/vault/reference-contact-symbol.webp.asset.json";
import art7 from "@/assets/vault/reference-clean-settings.webp.asset.json";
import icon7 from "@/assets/vault/reference-settings-symbol.webp.asset.json";

const artwork = {
  "Marketplace": { art: art0.url, icon: icon0.url },
  "My Orders": { art: art1.url, icon: icon1.url },
  "Your Profile": { art: art2.url, icon: icon2.url },
  "Group Chat": { art: art3.url, icon: icon3.url },
  "PGP Chat": { art: art4.url, icon: icon4.url },
  "Membership": { art: art5.url, icon: icon5.url },
  "Contact Us": { art: art6.url, icon: icon6.url },
  "Account settings": { art: art7.url, icon: icon7.url },
  "Invite links": { art: art6.url, icon: icon6.url },
  "View as member": { art: art2.url, icon: icon2.url },
  "Apply for Vendor Account": { art: art6.url, icon: icon6.url },
  "My Store": { art: art0.url, icon: icon0.url },
  "Store Orders": { art: art1.url, icon: icon1.url },
};

const details = {
  Marketplace: { detail: "Browse verified vendors" },
  "My Orders": { detail: "Track & manage your orders" },
  "Your Profile": { detail: "Manage your profile" },
  "Group Chat": { detail: "Member-only discussions" },
  "PGP Chat": { detail: "Encrypted communication" },
  Membership: { detail: "Your access & tiers" },
  "Contact Us": { detail: "Get in touch with the team" },
  "Account settings": { detail: "Privacy, security & preferences" },
  "Invite links": { detail: "Invite someone to TRS" },
  "View as member": { detail: "Preview the member experience" },
  "Apply for Vendor Account": { detail: "Start your vendor application" },
  "My Store": { detail: "Manage your shop & listings" },
  "Store Orders": { detail: "Manage your customer orders" },
};

export function VaultCardContent({ title }: { title: keyof typeof details }) {
  const { detail } = details[title];
  const { art, icon } = artwork[title];
  return <>
    <span className="vault-card-copy">
      <img src={icon} alt="" width={76} height={71} className="vault-card-icon" />
      <span className="vault-card-title">{title}</span>
      <span className="vault-card-detail">{detail}</span>
    </span>
    <img src={art} alt="" width={174} height={190} decoding="async" loading={title === "Marketplace" || title === "My Orders" ? "eager" : "lazy"} className="vault-link-art" />
  </>;
}