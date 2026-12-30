import { beforeEach, describe, expect, it, vi } from "vitest";
const { adminRpc, userRpc, cartRpc, rates } = vi.hoisted(() => ({ adminRpc: vi.fn(), userRpc: vi.fn(), cartRpc: vi.fn(), rates: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  let validate: (data: unknown) => unknown = data => data;
  const builder = { middleware: () => builder, inputValidator: (fn: typeof validate) => { validate = fn; return builder; }, handler: (fn: (input: unknown) => unknown) => (input: { data: unknown; context: unknown }) => fn({ ...input, data: validate(input.data) }) };
  return builder;
} }));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: adminRpc } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: cartRpc } }));
vi.mock("@/lib/market.functions", () => ({ fetchCryptoRates: rates, getCryptoRates: vi.fn() }));
import { placeTestXmrOrder } from "@/lib/market-orders.functions";
import { cartOptions } from "@/lib/market-queries";
// These rules guard the kept escrow checkout; the member-facing switch-off is covered in escrow-availability.test.ts.
vi.mock("@/lib/escrow-availability", () => ({ assertEscrowOffered: () => undefined }));
const buyer = "11111111-1111-4111-8111-111111111111";
const input = { requestId: "22222222-2222-4222-8222-222222222222", vendorId: "33333333-3333-4333-8333-333333333333", recipientName: "Test", shippingAddress: "Test address", expectedTotalCents: 2200 };
const place = placeTestXmrOrder as unknown as (args: { data: typeof input; context: { userId: string; supabase: { rpc: typeof userRpc } } }) => Promise<{ orderId: string }>;
beforeEach(() => { vi.clearAllMocks(); userRpc.mockResolvedValue({ data: true, error: null }); rates.mockResolvedValue({ rates: { XMR: 200 } }); adminRpc.mockResolvedValue({ data: "order", error: null }); });
describe("protected cart prices", () => {
  it("sends the reviewed total and authenticated buyer to the checked checkout", async () => {
    expect(await place({ data: input, context: { userId: buyer, supabase: { rpc: userRpc } } })).toEqual({ orderId: "order" });
    expect(adminRpc).toHaveBeenCalledWith("place_test_xmr_order_checked", { _request_id: input.requestId, _buyer_id: buyer, _vendor_id: input.vendorId, _recipient_name: "Test", _shipping_address: "Test address", _xmr_rate_usd_cents: 20000, _expected_total_cents: 2200 });
  });
  it("refuses a changed total without reporting a placed order", async () => {
    adminRpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "Your cart total changed. Refresh your cart and review the new total before ordering." } });
    await expect(place({ data: input, context: { userId: buyer, supabase: { rpc: userRpc } } })).rejects.toThrow("Your cart total changed.");
  });
  it.each([-1, 1.5, NaN, Infinity])("rejects invalid reviewed total %s before checkout", async expectedTotalCents => {
    await expect(async () => place({ data: { ...input, expectedTotalCents }, context: { userId: buyer, supabase: { rpc: userRpc } } })).rejects.toThrow("Invalid cart total.");
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("uses the Cloud-priced cart rather than current listing prices", async () => {
    cartRpc.mockResolvedValue({ data: [{ id: "cart", quantity: 2, option_label: "Test", price_cents: 1000, product_id: "product", product_name: "Product", shipping_cents: 200, vendor_id: "vendor", vendor_name: "Vendor", payment_methods: ["Zelle"] }], error: null });
    const fetchCart = cartOptions.queryFn as () => Promise<unknown>;
    expect(await fetchCart()).toEqual([{ id: "cart", quantity: 2, optionLabel: "Test", priceCents: 1000, productId: "product", productName: "Product", shippingCents: 200, vendorId: "vendor", vendorName: "Vendor", paymentMethods: ["Zelle"] }]);
    expect(cartRpc).toHaveBeenCalledWith("get_market_cart");
  });
});
