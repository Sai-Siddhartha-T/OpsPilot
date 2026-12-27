import { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/useAuthStore';
import { AppShell } from '@/components/layout/AppShell';
import { AuthPage } from '@/pages/AuthPage';
import { OverviewPage } from '@/pages/OverviewPage';

// Lazy-load secondary routes so the initial entry bundle stays lean and fast.
const ProjectsPage = lazy(() => import('@/pages/ProjectsPage').then((m) => ({ default: m.ProjectsPage })));
const BoardPage = lazy(() => import('@/pages/BoardPage').then((m) => ({ default: m.BoardPage })));
const SprintsPage = lazy(() => import('@/pages/SprintsPage').then((m) => ({ default: m.SprintsPage })));
const IssuesPage = lazy(() => import('@/pages/IssuesPage').then((m) => ({ default: m.IssuesPage })));
const GitHubPage = lazy(() => import('@/pages/GitHubPage').then((m) => ({ default: m.GitHubPage })));
const BrainPage = lazy(() => import('@/pages/BrainPage.jsx').then((m) => ({ default: m.BrainPage })));
const ApprovalsPage = lazy(() => import('@/pages/ApprovalsPage.jsx').then((m) => ({ default: m.ApprovalsPage })));
const CoderWorkspacePage = lazy(() => import('@/pages/CoderWorkspacePage.jsx').then((m) => ({ default: m.CoderWorkspacePage })));
const AgentMonitorPage = lazy(() => import('@/pages/AgentMonitorPage.jsx').then((m) => ({ default: m.AgentMonitorPage })));
const IncidentsPage = lazy(() => import('@/pages/IncidentsPage.jsx').then((m) => ({ default: m.IncidentsPage })));
const ServiceMapPage = lazy(() => import('@/pages/ServiceMapPage.jsx').then((m) => ({ default: m.ServiceMapPage })));
const TraceExplorerPage = lazy(() => import('@/pages/TraceExplorerPage.jsx').then((m) => ({ default: m.TraceExplorerPage })));
const WorkflowStudioPage = lazy(() => import('@/pages/WorkflowStudioPage.jsx').then((m) => ({ default: m.WorkflowStudioPage })));
const EnterprisePage = lazy(() => import('@/pages/EnterprisePage.jsx').then((m) => ({ default: m.EnterprisePage })));
const ReleasesPage = lazy(() => import('@/pages/ReleasesPage.jsx').then((m) => ({ default: m.ReleasesPage })));
const SecurityPage = lazy(() => import('@/pages/SecurityPage.jsx').then((m) => ({ default: m.SecurityPage })));
const AnalyticsPage = lazy(() => import('@/pages/AnalyticsPage.jsx').then((m) => ({ default: m.AnalyticsPage })));
const EngineeringEvidencePage = lazy(() => import('@/pages/EngineeringEvidencePage.jsx').then((m) => ({ default: m.EngineeringEvidencePage })));
const PredictionsPage = lazy(() => import('@/pages/PredictionsPage.jsx').then((m) => ({ default: m.PredictionsPage })));
const AuditPage = lazy(() => import('@/pages/SecondaryPages').then((m) => ({ default: m.AuditPage })));
const StatusPage = lazy(() => import('@/pages/SecondaryPages').then((m) => ({ default: m.StatusPage })));
const TeamPage = lazy(() => import('@/pages/SecondaryPages').then((m) => ({ default: m.TeamPage })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
    },
  },
});

function RouteFallback() {
  return (
    <div className="flex h-64 items-center justify-center text-xs font-mono text-slate-400">
      Loading view...
    </div>
  );
}

function AppRoutes() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const user = useAuthStore((s) => s.user);
  const setSession = useAuthStore((s) => s.setSession);
  const clearSession = useAuthStore((s) => s.clearSession);
  const [booting, setBooting] = useState(Boolean(accessToken && !user));

  useEffect(() => {
    if (!accessToken || user) {
      setBooting(false);
      return;
    }
    api
      .get('/api/v1/auth/me')
      .then((res) => {
        const first = res.memberships[0];
        if (!first) {
          clearSession();
          return;
        }
        setSession({
          accessToken,
          user: res.user,
          org: first.org,
          orgId: first.org._id,
          role: first.role,
        });
      })
      .catch(() => clearSession())
      .finally(() => setBooting(false));
  }, [accessToken, user, setSession, clearSession]);

  if (booting) {
    return (
      <div className="flex h-screen items-center justify-center bg-canvas text-xs font-mono text-slate-400">
        Initializing OpsPilot command center...
      </div>
    );
  }

  if (!accessToken || !user) {
    return <AuthPage />;
  }

  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<OverviewPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/board" element={<BoardPage />} />
          <Route path="/sprints" element={<SprintsPage />} />
          <Route path="/issues" element={<IssuesPage />} />
          <Route path="/team" element={<TeamPage />} />
          <Route path="/audit" element={<AuditPage />} />
          <Route path="/status" element={<StatusPage />} />
          <Route path="/github" element={<GitHubPage />} />
          <Route path="/brain" element={<BrainPage />} />
          <Route path="/approvals" element={<ApprovalsPage />} />
          <Route path="/coder" element={<CoderWorkspacePage />} />
          <Route path="/agents" element={<AgentMonitorPage />} />
          <Route path="/incidents" element={<IncidentsPage />} />
          <Route path="/services" element={<ServiceMapPage />} />
          <Route path="/traces" element={<TraceExplorerPage />} />
          <Route path="/workflows" element={<WorkflowStudioPage />} />
          <Route path="/enterprise" element={<EnterprisePage />} />
          <Route path="/releases" element={<ReleasesPage />} />
          <Route path="/security" element={<SecurityPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/engineering-evidence" element={<EngineeringEvidencePage />} />
          <Route path="/predictions" element={<PredictionsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes />
        <Toaster position="bottom-left" theme="dark" richColors closeButton />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
