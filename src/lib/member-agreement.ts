export const MEMBER_AGREEMENT_VERSION = "2026-12-03";
export const AGREEMENT_PATH = "/agreement";

export type AgreementRule = { id: string; title: string; text: string };

export const memberAgreementRules: AgreementRule[] = [
  { id: "platform", title: "Platform only", text: "TRS provides a private marketplace, community features, and related documents. TRS is not a seller, manufacturer, distributor, broker, or agent for any vendor or product listed on this platform." },
  { id: "no-endorsement", title: "No endorsement", text: "TRS does not promote, provide, recommend, suggest, verify, or support any product a vendor lists for sale. A listing, featured placement, or paid promotion is not an endorsement, guarantee, or statement about quality, safety, or legality." },
  { id: "assumption-of-risk", title: "Assumption of risk", text: "I use any product purchased through this platform entirely at my own risk. To the fullest extent permitted by law, TRS, its administrators, staff, and volunteers are not responsible for any injury, illness, loss, or damage resulting from the purchase, possession, or use of any product." },
  { id: "legality", title: "Legality in my jurisdiction", text: "Before every purchase or sale, I am responsible for confirming that the product is legal to buy, sell, possess, ship, and receive where I live. I will comply with all applicable federal, state, and local laws." },
  { id: "responsible-use", title: "Responsible use", text: "When I make a purchase, I am representing to the vendor that I am of legal age, that I understand the product, and that I will use it in a reasonable, responsible, and lawful manner. Nothing on TRS is medical, legal, or professional advice." },
  { id: "vendor-relationship", title: "Buyer and vendor relationship", text: "Every transaction is an agreement between the buyer and the vendor only. TRS is not a party to that agreement and is not liable for product quality, delivery, refunds, or any dispute between members, except as stated in the escrow rule below." },
  { id: "escrow-limits", title: "Escrow and payment methods", text: "Only orders paid with the website's XMR escrow can be reviewed in a dispute. Payments made directly to a vendor by any other method are entirely between the buyer and the vendor, and TRS staff will not intervene in or resolve them." },
  { id: "account-limits", title: "Right to limit accounts", text: "TRS reserves the right to mute, restrict, suspend, or permanently remove any account, listing, or access, at its sole discretion and without prior notice, when activity may expose TRS, the website, the Discord server, vendors, or other members to legal, financial, safety, reputational, or any other harm to the community." },
  { id: "conduct", title: "Community conduct", text: "I will follow the Community Standards and staff instructions, will not harass, threaten, scam, or impersonate anyone, and will not use TRS to plan or carry out activity that is illegal where I or the other party live." },
  { id: "privacy-opsec", title: "Privacy and confidentiality", text: "I will not share, screenshot, or disclose members' identities, private messages, order details, or the contents of the members' area outside TRS. I understand TRS limits the data it keeps but cannot promise absolute confidentiality and may disclose information when required by law or for legitimate safety reasons." },
  { id: "indemnity", title: "Indemnity", text: "I agree to hold harmless and indemnify TRS, its administrators, staff, and volunteers against claims, losses, or expenses arising from my purchases, sales, listings, conduct, or violation of this agreement or the law." },
  { id: "changes", title: "Changes to this agreement", text: "TRS may update this agreement. When it changes, I may be asked to acknowledge it again before continuing to use the members' area. This agreement supplements the Website Terms of Service & Membership Agreement." },
];

export type RuleAck = { method: "check"; checked: boolean } | { method: "initials"; initials: string };

export function usernamePrefix(username: string) {
  return username.slice(0, 5).toLowerCase();
}

export function isRuleAcknowledged(ack: RuleAck | undefined, username: string) {
  if (!ack) return false;
  if (ack.method === "check") return ack.checked === true;
  return ack.initials.trim().toLowerCase() === usernamePrefix(username);
}

export function allRulesAcknowledged(acks: Record<string, RuleAck | undefined>, username: string) {
  return memberAgreementRules.every((rule) => isRuleAcknowledged(acks[rule.id], username));
}
