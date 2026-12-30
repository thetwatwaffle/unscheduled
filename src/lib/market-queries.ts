import { listOwners } from "@/lib/store-owners";
import { preparePicture } from "@/lib/picture-shrink";
import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { CartLine } from "./market-math";
import { productSummary, type BrowseSort, type SearchFilters } from "./market-search";
import { getCryptoRates } from "./market.functions";
import { vendorStartingPrice } from "./vendor-card";

export type Contact = { type: string; value: string };
export const paymentMethodChoices = ["Cash App", "Venmo", "Zelle", "PayPal", "BTC", "LTC", "XMR", "ETH"];
/** Payment address fields vendors can fill in; saved alongside contacts. */
export const paymentAddressChoices = [
  { type: "Cash App", placeholder: "https://cash.app/$yourtag" },
  { type: "BTC wallet", placeholder: "BTC address" },
  { type: "LTC wallet", placeholder: "LTC address" },
  { type: "XMR wallet", placeholder: "XMR address" },
  { type: "ETH wallet", placeholder: "ETH address" },
] as const;
export const contactTypeChoices = ["Email", "Signal", "Telegram", "Session", "Discord", "Threema", "Other"];

export function toContacts(value: unknown): Contact[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((c) => (c && typeof c === "object" && typeof (c as Contact).type === "string" && typeof (c as Contact).value === "string") ? [{ type: (c as Contact).type, value: (c as Contact).value }] : []);
}

/** Market images live in a private bucket; sign them for signed-in members. */
async function signImages(paths: (string | null | undefined)[]) {
  const list = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  const map = new Map<string, string>();
  if (!list.length) return map;
  for (let offset = 0; offset < list.length; offset += 100) {
    const { data } = await supabase.storage.from("market").createSignedUrls(list.slice(offset, offset + 100), 5 * 60);
    for (const item of data ?? []) if (item.path && item.signedUrl && !item.error) map.set(item.path, item.signedUrl);
  }
  return map;
}

export async function uploadMarketImage(file: File) {
  const ready = await preparePicture(file);
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Please sign in again.");
  const path = `${auth.user.id}/${crypto.randomUUID()}.${ready.extension}`;
  const { error } = await supabase.storage.from("market").upload(path, ready.blob, { contentType: ready.type });
  if (error) throw new Error("The picture could not be uploaded. Use a PNG, JPG, WEBP or GIF picture.");
  const { error: registerError } = await supabase.rpc("register_market_image", { _path: path });
  if (registerError) throw new Error("The picture was uploaded but could not be registered. Please try again.");
  return path;
}

export const vendorsOptions = queryOptions({
  staleTime: 3 * 60 * 1000, refetchInterval: 4 * 60 * 1000,
  queryKey: ["market", "vendors"],
  queryFn: async () => {
    const { data, error } = await supabase.from("vendors").select("id,name,avatar_url,user_id,slogan,products(product_options(price_cents))").order("name");
    if (error) throw new Error("Vendors could not be loaded.");
    const urls = await signImages(data.map((v) => v.avatar_url));
    return data.map((v) => ({ ...v, lowest_price: vendorStartingPrice(v.products), imageUrl: v.avatar_url ? urls.get(v.avatar_url) ?? null : null }));
  },
});

/** Admin only: vendors whose invited customers are kept to that vendor's shop and chat room. */
export const vendorCustomerLocksOptions = queryOptions({
  queryKey: ["market", "vendor-customer-locks"],
  queryFn: async () => {
    const { data, error } = await supabase.from("vendor_customer_locks").select("vendor_id");
    if (error) throw new Error("Vendor settings could not be loaded.");
    return data.map((row) => row.vendor_id);
  },
});

export const featuredVendorsOptions = queryOptions({
  staleTime: 60 * 1000,
  queryKey: ["market", "featured"],
  queryFn: async (): Promise<import("./market-featured").FeaturedVendor[]> => {
    const { data, error } = await supabase.rpc("get_market_featured_vendors");
    if (error) throw new Error("Featured vendors could not be loaded.");
    const urls = await signImages(data.map((row) => row.avatar_url));
    return data.map((row) => ({ ...row, imageUrl: row.avatar_url ? urls.get(row.avatar_url) ?? null : null }));
  },
});

export const featuredAssignmentsOptions = (month: string) => queryOptions({
  queryKey: ["market", "featured-assignments", month],
  queryFn: async () => {
    const { data, error } = await supabase.from("market_featured_vendors").select("slot,vendor_id,promotion_kind").eq("month", month).order("slot");
    if (error) throw new Error("Monthly featured positions could not be loaded.");
    return data;
  },
});

export const storeOptions = (vendorId: string) => queryOptions({
  staleTime: 3 * 60 * 1000, refetchInterval: 4 * 60 * 1000,
  queryKey: ["market", "store", vendorId],
  queryFn: async () => {
    const [{ data, error }, { data: ratingRows, error: ratingError }] = await Promise.all([
      supabase.from("vendors").select("id,name,avatar_url,bio,payment_methods,contacts,shipping_cents,vendor_owners(position,owner_name,image_path),products(id,name,image_url,created_at,product_options(price_cents),product_reviews(rating))").eq("id", vendorId).maybeSingle(),
      // Counts every review the store has received, including those for listings it has since deleted.
      supabase.rpc("store_rating", { _vendor_id: vendorId }),
    ]);
    if (error || ratingError) throw new Error("This store could not be loaded.");
    if (!data) return null;
    const rating = { review_count: Number(ratingRows[0]?.review_count ?? 0), average_rating: Number(ratingRows[0]?.average_rating ?? 0) };
    const products = [...data.products].sort((a, b) => b.created_at.localeCompare(a.created_at));
    const urls = await signImages([data.avatar_url, ...data.vendor_owners.map((o) => o.image_path), ...products.map((p) => p.image_url)]);
    return { ...data, rating, owners: listOwners(data.vendor_owners, urls), contacts: toContacts(data.contacts), imageUrl: data.avatar_url ? urls.get(data.avatar_url) ?? null : null,
      products: products.map((p) => ({ ...p, ...productSummary(p), imageUrl: p.image_url ? urls.get(p.image_url) ?? null : null })) };
  },
});

/** Every review a store has received, newest first. A review outlives its listing: once the listing is deleted only the saved product name remains. */
export const storeReviewsOptions = (vendorId: string, limit: number) => queryOptions({
  staleTime: 60_000,
  queryKey: ["market", "store-reviews", vendorId, limit],
  queryFn: async () => {
    const { data, error } = await supabase.from("product_reviews")
      .select("id,user_id,author_name,rating,comment,created_at,edit_count,product_name,product_image,products(id,name,image_url)")
      .eq("vendor_id", vendorId).order("created_at", { ascending: false }).order("id").range(0, limit);
    if (error) throw new Error("Reviews could not be loaded.");
    const rows = data.slice(0, limit);
    // A deleted listing hands its picture to its reviews, so the review still has one to show.
    const urls = await signImages(rows.map((row) => row.products?.image_url ?? row.product_image));
    return { hasMore: data.length > limit, reviews: rows.map(({ products, product_name, product_image, ...review }) => ({ ...review, product: products
      ? { id: products.id, name: products.name, imageUrl: products.image_url ? urls.get(products.image_url) ?? null : null }
      : { id: null, name: product_name ?? "Removed listing", imageUrl: product_image ? urls.get(product_image) ?? null : null } })) };
  },
});

export const productOptions = (productId: string) => queryOptions({
  staleTime: 3 * 60 * 1000, refetchInterval: 4 * 60 * 1000,
  queryKey: ["market", "product", productId],
  queryFn: async () => {
    const { data, error } = await supabase.from("products").select("id,name,description,image_url,vendor_id,stock_quantity,vendors(id,name,user_id,shipping_cents),product_options(id,label,price_cents,sort_order)").eq("id", productId).maybeSingle();
    if (error) throw new Error("This listing could not be loaded.");
    if (!data) return null;
    const urls = await signImages([data.image_url]);
    return { ...data, options: [...data.product_options].sort((a, b) => a.sort_order - b.sort_order), imageUrl: data.image_url ? urls.get(data.image_url) ?? null : null };
  },
});

export const reviewsOptions = (productId: string) => queryOptions({
  queryKey: ["market", "reviews", productId],
  queryFn: async () => {
    const { data, error } = await supabase.from("product_reviews").select("id,user_id,author_name,rating,comment,created_at,edit_count").eq("product_id", productId).order("created_at", { ascending: false });
    if (error) throw new Error("Reviews could not be loaded.");
    return data;
  },
});

/** Whether the signed-in member has a delivered or disputed order for this product; the database enforces the same rule on posting. */
export const canReviewOptions = (productId: string) => queryOptions({
  staleTime: 0,
  queryKey: ["market", "can-review", productId],
  queryFn: async () => {
    const { data, error } = await supabase.rpc("can_review_product", { _product_id: productId });
    if (error) throw new Error("Reviews could not be loaded.");
    return data === true;
  },
});

export const cartOptions = queryOptions({
  staleTime: 0, refetchInterval: 30_000,
  queryKey: ["market", "cart"],
  queryFn: async (): Promise<(CartLine & { paymentMethods: string[] })[]> => {
    const { data, error } = await supabase.rpc("get_market_cart");
    if (error) throw new Error("Your cart could not be loaded.");
    return data.map((row) => ({ id: row.id, quantity: row.quantity, optionLabel: row.option_label, priceCents: row.price_cents, productId: row.product_id, productName: row.product_name, shippingCents: row.shipping_cents, vendorId: row.vendor_id, vendorName: row.vendor_name, paymentMethods: row.payment_methods }));
  },
});

export const myStoreOptions = queryOptions({
  staleTime: 3 * 60 * 1000, refetchInterval: 4 * 60 * 1000,
  queryKey: ["market", "my-store"],
  queryFn: async () => {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return null;
    // The database says which store this member runs, as its first owner or its second owner.
    const mine = await supabase.rpc("my_store_id");
    if (mine.error) throw new Error("Your store could not be loaded.");
    if (!mine.data) return null;
    const { data, error } = await supabase.from("vendors").select("id,user_id,name,avatar_url,bio,slogan,payment_methods,contacts,shipping_cents,vendor_owners(position,owner_name,image_path),products(id,name,description,image_url,created_at,category_id,subcategory_id,product_options(id,label,price_cents,sort_order))").eq("id", mine.data).maybeSingle();
    if (error) throw new Error("Your store could not be loaded.");
    if (!data) return null;
    const urls = await signImages([data.avatar_url, ...data.vendor_owners.map((o) => o.image_path), ...data.products.map((p) => p.image_url)]);
    return { ...data, viewerId: auth.user.id, owners: listOwners(data.vendor_owners, urls), contacts: toContacts(data.contacts), imageUrl: data.avatar_url ? urls.get(data.avatar_url) ?? null : null,
      products: [...data.products].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((p) => ({ ...p, options: [...p.product_options].sort((a, b) => a.sort_order - b.sort_order), imageUrl: p.image_url ? urls.get(p.image_url) ?? null : null })) };
  },
});

export const ratesOptions = queryOptions({ queryKey: ["market", "rates"], queryFn: () => getCryptoRates(), staleTime: 5 * 60 * 1000 });

export const categoriesOptions = queryOptions({
  queryKey: ["market", "categories"],
  staleTime: 5 * 60 * 1000,
  queryFn: async () => {
    const [categories, subcategories] = await Promise.all([supabase.from("market_categories").select("id,name").order("name"), supabase.from("market_subcategories").select("id,name,category_id").order("name")]);
    if (categories.error || subcategories.error) throw new Error("Categories could not be loaded.");
    return { categories: categories.data, subcategories: subcategories.data };
  },
});
export const searchProductsOptions = (filters: SearchFilters) => queryOptions({
  staleTime: 3 * 60 * 1000, refetchInterval: 4 * 60 * 1000,
  queryKey: ["market", "search", filters],
  queryFn: async () => {
    const rows: import("@/integrations/supabase/types").Database["public"]["Functions"]["search_market_products"]["Returns"] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await supabase.rpc("search_market_products", { search_text: filters.text.trim(), ...(filters.category ? { selected_category: filters.category } : {}), ...(filters.subcategory ? { selected_subcategory: filters.subcategory } : {}), minimum_rating: filters.rating }).range(offset, offset + 499);
      if (error) throw new Error("Products could not be searched. Please try again.");
      rows.push(...data);
      if (data.length < 500) break;
    }
    const urls = await signImages(rows.map((p) => p.image_url));
    return rows.map((p) => ({ ...p, imageUrl: p.image_url ? urls.get(p.image_url) ?? null : null }));
  },
});

export type BrowseFilters = { category: string; subcategory: string; sort: BrowseSort; page: number };
export const browseProductsOptions = (filters: BrowseFilters) => queryOptions({
  staleTime: 3 * 60 * 1000,
  queryKey: ["market", "browse", filters],
  queryFn: async () => {
    const { data, error } = await supabase.rpc("browse_market_products", { sort_by: filters.sort, page_number: filters.page, ...(filters.category ? { selected_category: filters.category } : {}), ...(filters.subcategory ? { selected_subcategory: filters.subcategory } : {}) });
    if (error) throw new Error("Products could not be loaded. Please try again.");
    const urls = await signImages(data.map((p) => p.image_url));
    return { total: data[0]?.total_count ?? 0, products: data.map((p) => ({ ...p, imageUrl: p.image_url ? urls.get(p.image_url) ?? null : null })) };
  },
});

export type OrderItem = { product: string; option: string; quantity: number; price_cents: number };
function toOrderItems(value: unknown): OrderItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((i) => i && typeof i === "object" && typeof i.product === "string" && typeof i.option === "string" && typeof i.quantity === "number" && typeof i.price_cents === "number" ? [{ product: i.product, option: i.option, quantity: i.quantity, price_cents: i.price_cents }] : []);
}

export const vendorOrdersOptions = (vendorId: string) => queryOptions({
  queryKey: ["market", "vendor-orders", vendorId],
  refetchInterval: 60 * 1000,
  queryFn: async () => {
    const { data, error } = await supabase.from("market_orders").select("id,buyer_username,items,items_cents,shipping_cents,total_cents,payment_method,payment_reference,recipient_name,shipping_address,personal_info_erased_at,created_at").eq("vendor_id", vendorId).order("created_at", { ascending: false });
    if (error) throw new Error("Orders could not be loaded.");
    return data.map((o) => ({ ...o, items: toOrderItems(o.items) }));
  },
});
