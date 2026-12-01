import { queryOptions } from "@tanstack/react-query";
import { getMemberAccounts, getMyAccount } from "./accounts.functions";

export const myAccountOptions = queryOptions({ queryKey: ["my-account"], queryFn: () => getMyAccount() });
export const memberAccountsOptions = queryOptions({ queryKey: ["member-accounts"], queryFn: () => getMemberAccounts() });