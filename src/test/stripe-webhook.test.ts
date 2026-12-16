import { afterEach, describe, expect, it } from "vitest";
import { verifyWebhook } from "@/lib/stripe.server";

const secret = "whsec_test_only_not_a_real_credential";
const body = JSON.stringify({ type: "checkout.session.completed", data: { object: { id: "cs_test_123" } } });

async function signedRequest(timestamp = Math.floor(Date.now() / 1000)) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${body}`));
  const hex = Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return new Request("https://trshub.info/api/public/payments/webhook?env=sandbox", {
    method: "POST",
    headers: { "stripe-signature": `t=${timestamp},v1=${hex}` },
    body,
  });
}

describe("Stripe webhook signatures", () => {
  afterEach(() => { delete process.env["PAYMENTS_SANDBOX_WEBHOOK_SECRET"]; });

  it("accepts the exact signed body and rejects altered content or stale timestamps", async () => {
    process.env["PAYMENTS_SANDBOX_WEBHOOK_SECRET"] = secret;
    await expect(verifyWebhook(await signedRequest(), "sandbox")).resolves.toMatchObject({ type: "checkout.session.completed" });
    const altered = await signedRequest();
    await expect(verifyWebhook(new Request(altered, { body: body.replace("123", "999") }), "sandbox")).rejects.toThrow("Invalid webhook signature");
    await expect(verifyWebhook(await signedRequest(Math.floor(Date.now() / 1000) - 301), "sandbox")).rejects.toThrow("Webhook timestamp too old");
  });
});
