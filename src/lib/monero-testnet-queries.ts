import { queryOptions } from "@tanstack/react-query";
import { getTestnetWallet } from "./monero-testnet.functions";

export const testnetWalletOptions = queryOptions({ queryKey: ["monero-testnet-wallet"], queryFn: () => getTestnetWallet(), refetchInterval: 30000 });