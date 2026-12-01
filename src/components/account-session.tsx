import { createContext, useContext } from "react";
import type { User } from "@supabase/supabase-js";

export const AccountSessionContext = createContext<User | null>(null);
export const RecoverySessionContext = createContext(false);
export function useAccountSession() {
  return useContext(AccountSessionContext);
}