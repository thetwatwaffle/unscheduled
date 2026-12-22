import { queryOptions } from "@tanstack/react-query";
import { getMemberAccounts, getMyAccount } from "./accounts.functions";

// Briefly fresh so a page that has just loaded it does not ask for it a second time; the server enforces access on every request.
export const myAccountOptions = queryOptions({ queryKey: ["my-account"], queryFn: () => getMyAccount(), staleTime: 30_000 });
export const memberAccountsOptions = queryOptions({ queryKey: ["member-accounts"], queryFn: () => getMemberAccounts() });