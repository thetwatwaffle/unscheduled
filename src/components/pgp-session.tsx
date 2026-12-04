import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { PrivateKey } from "openpgp";

export const PGP_IDLE_LOCK_MS = 5 * 60_000;

type UnlockedPgpSession = { userId: string; key: PrivateKey };

type PgpSessionValue = {
  key: PrivateKey | null;
  unlock: (key: PrivateKey) => void;
  lock: () => void;
  isKeyCurrent: (key: PrivateKey) => boolean;
};

const PgpSessionContext = createContext<PgpSessionValue | null>(null);

/**
 * Holds an unlocked private key only for this mounted authenticated React tree.
 * Nothing is persisted: refresh, tab closure, layout unmount and sign-out drop it.
 */
export function PgpSessionProvider({ userId, children }: { userId: string | null; children: ReactNode }) {
  const [session, setSession] = useState<UnlockedPgpSession | null>(null);
  const sessionRef = useRef<UnlockedPgpSession | null>(null);

  const setCurrent = useCallback((next: UnlockedPgpSession | null) => {
    sessionRef.current = next;
    setSession(next);
  }, []);
  const lock = useCallback(() => setCurrent(null), [setCurrent]);
  const unlock = useCallback((key: PrivateKey) => {
    if (userId) setCurrent({ userId, key });
  }, [setCurrent, userId]);
  const isKeyCurrent = useCallback((key: PrivateKey) => (
    sessionRef.current?.userId === userId && sessionRef.current.key === key
  ), [userId]);

  // Derive the visible key too, so an account/session change hides the old key immediately.
  const key = session?.userId === userId ? session.key : null;

  useEffect(() => {
    if (sessionRef.current && sessionRef.current.userId !== userId) lock();
  }, [lock, userId]);

  useEffect(() => {
    if (!key) return;
    let timer = window.setTimeout(lock, PGP_IDLE_LOCK_MS);
    const activity = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(lock, PGP_IDLE_LOCK_MS);
    };
    const hide = () => { if (document.hidden) lock(); };
    window.addEventListener("pointerdown", activity);
    window.addEventListener("keydown", activity);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", activity);
      window.removeEventListener("keydown", activity);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [key, lock]);

  const value = useMemo(() => ({ key, unlock, lock, isKeyCurrent }), [key, unlock, lock, isKeyCurrent]);
  return <PgpSessionContext.Provider value={value}>{children}</PgpSessionContext.Provider>;
}

export function usePgpSession() {
  const session = useContext(PgpSessionContext);
  if (!session) throw new Error("usePgpSession must be used inside PgpSessionProvider.");
  return session;
}
