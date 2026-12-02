export const membershipTiers = [
  { id: "disciple", name: "The Disciple", rank: "Free tier", priceCents: 0 },
  { id: "privileged", name: "The Privileged", rank: "Low tier", priceCents: 500 },
  { id: "honored", name: "The Honored", rank: "Mid tier", priceCents: 1500 },
  { id: "exalted", name: "The Exalted", rank: "High tier", priceCents: 2500 },
] as const;

export const MEMBERSHIP_BILLING_INTERVAL = "month" as const;