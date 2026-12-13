import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, apiUrl, setRefreshHandler, unwrap, type Schemas } from '../api/client';
import { tokenStore } from '../api/token-store';

export type User = Schemas['User'];
type Status = 'loading' | 'authenticated' | 'anonymous';

interface AuthCtx {
  user: User | null;
  status: Status;
  login: (email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setSession: (token: string, user: User) => void;
}

const Ctx = createContext<AuthCtx | null>(null);

async function callRefresh(): Promise<Schemas['AuthResponse'] | null> {
  const res = await fetch(apiUrl('/auth/refresh'), {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
  });
  return res.ok ? ((await res.json()) as Schemas['AuthResponse']) : null;
}

/** Holds the session: access token in memory, refresh token in an HttpOnly cookie (FR-004). */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const timer = useRef<number | undefined>(undefined);

  const schedule = useCallback((expiresIn: number) => {
    window.clearTimeout(timer.current);
    // Renew silently a minute before expiry while the app is open.
    timer.current = window.setTimeout(() => void refresh(), Math.max(30, expiresIn - 60) * 1000);
  }, []);

  const apply = useCallback(
    (auth: Schemas['AuthResponse'] | null) => {
      if (auth) {
        tokenStore.set(auth.accessToken);
        setUser(auth.user);
        setStatus('authenticated');
        schedule(auth.expiresIn);
        return true;
      }
      tokenStore.set(null);
      setUser(null);
      setStatus('anonymous');
      return false;
    },
    [schedule],
  );

  const refresh = useCallback(async () => apply(await callRefresh().catch(() => null)), [apply]);

  useEffect(() => {
    setRefreshHandler(refresh);
    void refresh();
    return () => {
      setRefreshHandler(null);
      window.clearTimeout(timer.current);
    };
  }, [refresh]);

  const login = useCallback(
    async (email: string, password: string) => {
      const auth = unwrap(await api.POST('/auth/login', { body: { email, password } }));
      apply(auth);
      return auth.user;
    },
    [apply],
  );

  const logout = useCallback(async () => {
    await api.POST('/auth/logout').catch(() => undefined);
    apply(null);
  }, [apply]);

  const refreshUser = useCallback(async () => {
    setUser(unwrap(await api.GET('/me')));
  }, []);

  const setSession = useCallback(
    (token: string, u: User) => apply({ accessToken: token, expiresIn: 900, user: u }),
    [apply],
  );

  const value = useMemo(
    () => ({ user, status, login, logout, refreshUser, setSession }),
    [user, status, login, logout, refreshUser, setSession],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
