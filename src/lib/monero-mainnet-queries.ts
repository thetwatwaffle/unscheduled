import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getMainnetWallet } from "./monero-mainnet.functions";

export const mainnetWalletOptions = queryOptions({ queryKey: ["monero-mainnet-wallet"], queryFn: () => getMainnetWallet(), refetchInterval: 30000 });

export const mainnetXmrBalanceOptions = queryOptions({
  queryKey: ["market", "mainnet-xmr-balance"],
  refetchInterval: 60 * 1000,
  queryFn: async () => {
    const { data, error } = await supabase.rpc("get_mainnet_xmr_balance").single();
    if (error) throw new Error("Your real-XMR balance could not be loaded.");
    return data;
  },
});
