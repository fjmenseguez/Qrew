import { Navigate, Outlet } from 'react-router-dom';
import { useSession } from '../lib/session.js';

export function RequireSession() {
  const { session, loading } = useSession();
  if (loading) {
    return <div className="min-h-screen bg-canvas" />;
  }
  if (!session) {
    return <Navigate to="/login" replace />;
  }
  return <Outlet />;
}
