import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { AppSplash } from '@/components/AppSplash';
import { useAuth } from './AuthProvider';

const FullScreenLoading = AppSplash;

/** Só renderiza para usuários autenticados; senão envia para o login guardando o destino. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullScreenLoading />;
  if (!session) return <Navigate to="/entrar" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}

/** Páginas de login/cadastro: usuários já autenticados vão direto para o app. */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { session, loading, recovery } = useAuth();
  if (loading) return <FullScreenLoading />;
  if (session && !recovery) return <Navigate to="/app" replace />;
  return <>{children}</>;
}
