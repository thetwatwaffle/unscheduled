import { createServerFn } from "@tanstack/react-start";

export async function fetchCryptoRates() {
  try {
    const res = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,litecoin,monero&vs_currencies=usd", { headers: { accept: "application/json" }, redirect: "manual" });
    if (!res.ok) return { rates: null };
    const json = (await res.json()) as Record<string, { usd?: number } | undefined>;
    const btc = json["bitcoin"]?.usd, ltc = json["litecoin"]?.usd, xmr = json["monero"]?.usd;
    if (!btc || !ltc || !xmr) return { rates: null };
    return { rates: { BTC: btc, LTC: ltc, XMR: xmr }, fetchedAt: new Date().toISOString() };
  } catch { return { rates: null }; }
}

// Public market data only: coin prices in USD for cart conversion.
export const getCryptoRates = createServerFn({ method: "GET" }).handler(() => fetchCryptoRates());
