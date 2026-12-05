import { lazy, Suspense, useEffect } from 'react';
import { Outlet, Route, Routes } from 'react-router-dom';
import { AppSplash } from '@/components/AppSplash';
import { GuestOnly, RequireAuth } from '@/features/auth/guards';
import { AppLayout } from '@/features/app/AppLayout';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { InstallHint } from '@/features/pwa/InstallHint';
import { RequireWorkspace } from '@/features/workspace/guards';
import { WorkspaceProvider } from '@/features/workspace/WorkspaceProvider';
import { NotFoundPage } from '@/pages/NotFoundPage';

// Cada página vira um arquivo separado, baixado só quando é aberta. Isso deixa a abertura do app bem mais leve.
const AccountPage = lazy(() => import('@/features/account/AccountPage').then((m) => ({ default: m.AccountPage })));
const BillsPage = lazy(() => import('@/features/bills/BillsPage').then((m) => ({ default: m.BillsPage })));
const PlanPage = lazy(() => import('@/features/billing/PlanPage').then((m) => ({ default: m.PlanPage })));
const OnboardingPage = lazy(() => import('@/features/onboarding/OnboardingPage').then((m) => ({ default: m.OnboardingPage })));
const PlanningPage = lazy(() => import('@/features/planning/PlanningPage').then((m) => ({ default: m.PlanningPage })));
const ProjectDetailPage = lazy(() => import('@/features/projects/ProjectDetailPage').then((m) => ({ default: m.ProjectDetailPage })));
const ProjectsPage = lazy(() => import('@/features/projects/ProjectsPage').then((m) => ({ default: m.ProjectsPage })));
const TransactionsPage = lazy(() => import('@/features/transactions/TransactionsPage').then((m) => ({ default: m.TransactionsPage })));
const InstallPage = lazy(() => import('@/pages/InstallPage').then((m) => ({ default: m.InstallPage })));
const LandingPage = lazy(() => import('@/pages/LandingPage').then((m) => ({ default: m.LandingPage })));
const LegalPage = lazy(() => import('@/pages/LegalPage').then((m) => ({ default: m.LegalPage })));
const AuthCallbackPage = lazy(() => import('@/pages/auth/AuthCallbackPage').then((m) => ({ default: m.AuthCallbackPage })));
const ForgotPasswordPage = lazy(() => import('@/pages/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })));
const LoginPage = lazy(() => import('@/pages/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const ResetPasswordPage = lazy(() => import('@/pages/auth/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })));
const SignupPage = lazy(() => import('@/pages/auth/SignupPage').then((m) => ({ default: m.SignupPage })));
const ReportsPage = lazy(() => import('@/features/reports/ReportsPage'));
const DesignSystemPage = import.meta.env.DEV ? lazy(() => import('@/pages/DesignSystemPage')) : null;

/** Com o app já aberto, baixa as telas mais usadas em segundo plano para a navegação ficar instantânea. */
function usePrefetchPages() {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void import('@/features/transactions/TransactionsPage');
      void import('@/features/planning/PlanningPage');
      void import('@/features/projects/ProjectsPage');
      void import('@/features/account/AccountPage');
    }, 3000);
    return () => window.clearTimeout(timer);
  }, []);
}

export function App() {
  usePrefetchPages();
  return (
    <>
      <Suspense fallback={<AppSplash />}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/instalar" element={<InstallPage />} />
          <Route path="/entrar" element={<GuestOnly><LoginPage /></GuestOnly>} />
          <Route path="/cadastro" element={<GuestOnly><SignupPage /></GuestOnly>} />
          <Route path="/esqueci-senha" element={<ForgotPasswordPage />} />
          <Route path="/redefinir-senha" element={<ResetPasswordPage />} />
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route
            path="/app"
            element={
              <RequireAuth>
                <WorkspaceProvider>
                  <Outlet />
                </WorkspaceProvider>
              </RequireAuth>
            }
          >
            <Route path="configuracao" element={<OnboardingPage />} />
            <Route
              element={
                <RequireWorkspace>
                  <AppLayout />
                </RequireWorkspace>
              }
            >
              <Route index element={<DashboardPage />} />
              <Route path="lancamentos" element={<TransactionsPage />} />
              <Route path="planejamento" element={<PlanningPage />} />
              <Route path="projetos" element={<ProjectsPage />} />
              <Route path="projetos/:id" element={<ProjectDetailPage />} />
              <Route path="plano" element={<PlanPage />} />
              <Route path="conta" element={<AccountPage />} />
              <Route path="contas" element={<BillsPage />} />
              <Route
                path="relatorios"
                element={
                  <Suspense fallback={null}>
                    <ReportsPage />
                  </Suspense>
                }
              />
            </Route>
          </Route>
          {DesignSystemPage && (
            <Route
              path="/sistema-de-design"
              element={
                <Suspense fallback={null}>
                  <DesignSystemPage />
                </Suspense>
              }
            />
          )}
          <Route path="/termos" element={<LegalPage doc="termos" />} />
          <Route path="/privacidade" element={<LegalPage doc="privacidade" />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
      <InstallHint />
    </>
  );
}
