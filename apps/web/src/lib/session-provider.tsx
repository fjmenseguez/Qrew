import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AuthSession } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { api } from './api.js';
import { SessionContext } from './session.js';

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      try {
        setSession(await api.me());
        return;
      } catch (cause) {
        if (cause instanceof ApiClientError && cause.status === 401) {
          setSession(null);
          return;
        }
        await sleep(400);
      }
    }
    setSession(null);
  };

  useEffect(() => {
    void refresh().finally(() => setLoading(false));
  }, []);

  const value = useMemo(
    () => ({ session, loading, refresh, setSession }),
    [session, loading],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
