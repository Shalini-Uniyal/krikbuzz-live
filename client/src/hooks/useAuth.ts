import { useCallback, useState } from 'react';
import { api, clearSession, getStoredUser, getToken, storeSession } from '../api';
import type { User } from '../types';

/** Minimal session store: token + user in localStorage, backed by the API. */
export function useAuth() {
  const [user, setUser] = useState<User | null>(() => getStoredUser());
  const [token, setToken] = useState<string | null>(() => getToken());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async (fn: () => Promise<{ token: string; user: User }>) => {
    setBusy(true);
    setError(null);
    try {
      const { token: t, user: u } = await fn();
      storeSession(t, u);
      setToken(t);
      setUser(u);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  const login = useCallback(
    (email: string, password: string) => run(() => api.login(email, password)),
    [run],
  );
  const signup = useCallback(
    (email: string, password: string, name: string) => run(() => api.signup(email, password, name)),
    [run],
  );
  const logout = useCallback(() => {
    clearSession();
    setToken(null);
    setUser(null);
  }, []);

  return { user, token, busy, error, login, signup, logout, setError };
}
