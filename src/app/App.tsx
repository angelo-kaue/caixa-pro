import { lazy, Suspense } from 'react';
import { Outlet, Route, Routes } from 'react-router-dom';
import { GuestOnly, RequireAuth } from '@/features/auth/guards';
import { AppLayout } from '@/features/app/AppLayout';
import { AccountPage } from '@/features/account/AccountPage';
import { BillsPage } from '@/features/bills/BillsPage';
import { PlanPage } from '@/features/billing/PlanPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { OnboardingPage } from '@/features/onboarding/OnboardingPage';
import { PlanningPage } from '@/features/planning/PlanningPage';
import { ProjectDetailPage } from '@/features/projects/ProjectDetailPage';
import { ProjectsPage } from '@/features/projects/ProjectsPage';
import { InstallHint } from '@/features/pwa/InstallHint';
import { TransactionsPage } from '@/features/transactions/TransactionsPage';
import { RequireWorkspace } from '@/features/workspace/guards';
import { WorkspaceProvider } from '@/features/workspace/WorkspaceProvider';
import { InstallPage } from '@/pages/InstallPage';
import { LandingPage } from '@/pages/LandingPage';
import { LegalPage } from '@/pages/LegalPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { AuthCallbackPage } from '@/pages/auth/AuthCallbackPage';
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage';
import { LoginPage } from '@/pages/auth/LoginPage';
import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage';
import { SignupPage } from '@/pages/auth/SignupPage';

const ReportsPage = lazy(() => import('@/features/reports/ReportsPage'));
const DesignSystemPage = import.meta.env.DEV ? lazy(() => import('@/pages/DesignSystemPage')) : null;

export function App() {
  return (
    <>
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
      <InstallHint />
    </>
  );
}
