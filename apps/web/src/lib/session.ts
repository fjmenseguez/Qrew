import { createContext, useContext } from 'react';
import type { AuthSession } from '@qrew/types';

export type SessionContextValue = {
  session: AuthSession | null;
  loading: boolean;
  refresh: () => Promise<void>;
  setSession: (session: AuthSession | null) => void;
};

export const SessionContext = createContext<SessionContextValue | null>(null);

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error('useSession must be used within SessionProvider');
  }
  return context;
}
