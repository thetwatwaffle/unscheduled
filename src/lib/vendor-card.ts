export const VENDOR_SLOGAN_LIMIT = 128;

export function validateVendorSlogan(value: string) {
  if (Array.from(value).length > VENDOR_SLOGAN_LIMIT) throw new Error("Store slogans must be 128 characters or fewer.");
  return value.trim();
}

export function vendorStartingPrice(products: { product_options: { price_cents: number }[] }[]) {
  const prices = products.flatMap((product) => product.product_options.map((option) => option.price_cents));
  return prices.length ? Math.min(...prices) : null;
}