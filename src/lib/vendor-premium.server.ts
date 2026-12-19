/** Vendor-only offers. Kept on the server so the wording and prices reach only signed-in vendors. */
export const PRIORITY_SUPPORT_MONTHLY_CENTS = 5_000;

export type VendorPremiumOffers = {
  intro: string;
  spotsTitle: string;
  spots: { slot: string; price: string; text: string }[];
  spotNote: string;
  supportTitle: string;
  supportText: string;
  supportPrice: string;
  signup: string;
};

export const VENDOR_PREMIUM_OFFERS: VendorPremiumOffers = {
  intro: "Grow your store with top placement and a direct line to the founder.",
  spotsTitle: "Featured store spots",
  spots: [
    { slot: "#1", price: "$100", text: "First card on the market, neon purple glow." },
    { slot: "#2", price: "$85", text: "Second card on the market, neon pink glow." },
  ],
  spotNote: 'Shown with the note "*This is a paid for promotion". Renews monthly — an unpaid month frees the spot.',
  supportTitle: "Priority Support",
  supportText: "Get your own unique phone number to call or text the founder directly whenever you need help with your store or orders.",
  supportPrice: `$${PRIORITY_SUPPORT_MONTHLY_CENTS / 100}`,
  signup: "Message TheTwatWaffler to sign up and arrange payment.",
};
