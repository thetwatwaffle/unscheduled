import { z } from "zod";

export const vendorPaymentMethods = ["Cash App", "XMR", "BTC", "LTC", "ETH", "Other"] as const;
const answer = z.string().trim().min(1, "Please answer this question.").max(2000);
export const vendorAnswersSchema = z.object({
  hasStoreName: z.enum(["Yes", "No"]),
  storeName: z.string().trim().max(80),
  hasProfilePicture: z.enum(["Yes", "No"]),
  previousSales: z.enum(["Yes", "No"]),
  approximateSales: z.number().int().min(0).max(10000000),
  products: answer,
  salesHistory: answer,
  paymentMethods: z.array(z.enum(vendorPaymentMethods)).min(1).max(6),
  otherPaymentMethod: z.string().trim().max(100),
  shipping: answer,
  handlingTime: answer,
  disputes: answer,
  safety: answer,
  redacted: z.literal(true, { error: "Confirm your evidence is redacted." }),
}).superRefine((data, ctx) => {
  if (data.hasStoreName === "Yes" && !data.storeName) ctx.addIssue({ code: "custom", path: ["storeName"], message: "Enter your store name." });
  if (data.previousSales === "No" && data.approximateSales !== 0) ctx.addIssue({ code: "custom", path: ["approximateSales"], message: "Enter 0 if you have not made sales." });
  if (data.paymentMethods.includes("Other") && !data.otherPaymentMethod) ctx.addIssue({ code: "custom", path: ["otherPaymentMethod"], message: "Describe your other payment method." });
});
export const vendorApplicationSchema = z.object({
  requestId: z.string().uuid(),
  answers: vendorAnswersSchema,
  evidence: z.array(z.string().min(1).max(1400000).regex(/^[A-Za-z0-9+/]+={0,2}$/)).min(1, "Upload at least one screenshot.").max(5, "Upload no more than five screenshots."),
});

export const vendorQuestionLabels = {
  hasStoreName: "Do you have a store name?", storeName: "Store name",
  hasProfilePicture: "Do you have a profile picture for your store?",
  previousSales: "Have you previously made sales?", approximateSales: "Approximately how many sales have you made?",
  products: "What products do you intend to offer?",
  salesHistory: "Where have you sold before, and what experience do you have?",
  paymentMethods: "What payment methods do you use?", otherPaymentMethod: "Other payment method",
  shipping: "Which regions do you ship to, and how do you handle shipping?",
  handlingTime: "What is your usual dispatch and response time?",
  disputes: "How do you handle missing orders, refunds, and customer disputes?",
  safety: "How do you protect customer privacy and check product quality?",
  redacted: "Evidence redaction confirmed",
} as const;