import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/useAuthStore';
import { AppShell } from '@/components/layout/AppShell';
import { AuthPage } from '@/pages/AuthPage';
import { OverviewPage } from '@/pages/OverviewPage';
import { ProjectsPage } from '@/pages/ProjectsPage';
import { AgentMonitorPage } from '@/pages/AgentMonitorPage.jsx';
import { AnalyticsPage } from '@/pages/AnalyticsPage.jsx';
import { ApprovalsPage } from '@/pages/ApprovalsPage.jsx';
import { BoardPage } from '@/pages/BoardPage';
import { IncidentsPage } from '@/pages/IncidentsPage.jsx';
import { ReleasesPage } from '@/pages/ReleasesPage.jsx';
import { SecurityPage } from '@/pages/SecurityPage.jsx';
import { ServiceMapPage } from '@/pages/ServiceMapPage.jsx';
import { TraceExplorerPage } from '@/pages/TraceExplorerPage.jsx';
import { WorkflowStudioPage } from '@/pages/WorkflowStudioPage.jsx';
import { SprintsPage } from '@/pages/SprintsPage';
import { IssuesPage } from '@/pages/IssuesPage';
import { PredictionsPage } from '@/pages/PredictionsPage.jsx';
import { GitHubPage } from '@/pages/GitHubPage';
import { BrainPage } from '@/pages/BrainPage.jsx';
import { CoderWorkspacePage } from '@/pages/CoderWorkspacePage.jsx';
import { EnterprisePage } from '@/pages/EnterprisePage.jsx';
import { AuditPage, StatusPage, TeamPage, } from '@/pages/SecondaryPages';
const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 15_000,
            refetchOnWindowFocus: false,
        },
    },
});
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
        return (<div className="flex h-screen items-center justify-center bg-canvas text-xs font-mono text-slate-400">
        Initializing OpsPilot command center...
      </div>);
    }
    if (!accessToken || !user) {
        return <AuthPage />;
    }
    return (<Routes>
      <Route element={<AppShell />}>
        <Route index element={<OverviewPage />}/>
        <Route path="/projects" element={<ProjectsPage />}/>
        <Route path="/board" element={<BoardPage />}/>
        <Route path="/sprints" element={<SprintsPage />}/>
        <Route path="/issues" element={<IssuesPage />}/>
        <Route path="/team" element={<TeamPage />}/>
        <Route path="/audit" element={<AuditPage />}/>
        <Route path="/status" element={<StatusPage />}/>
        <Route path="/github" element={<GitHubPage />}/>
        <Route path="/brain" element={<BrainPage />}/>
        <Route path="/approvals" element={<ApprovalsPage />}/>
        <Route path="/coder" element={<CoderWorkspacePage />}/>
        <Route path="/agents" element={<AgentMonitorPage />}/>
        <Route path="/incidents" element={<IncidentsPage />}/>
        <Route path="/services" element={<ServiceMapPage />}/>
        <Route path="/traces" element={<TraceExplorerPage />}/>
        <Route path="/workflows" element={<WorkflowStudioPage />}/>
        <Route path="/enterprise" element={<EnterprisePage />}/>
        <Route path="/releases" element={<ReleasesPage />}/>
        <Route path="/security" element={<SecurityPage />}/>
        <Route path="/analytics" element={<AnalyticsPage />}/>
        <Route path="/predictions" element={<PredictionsPage />}/>
        <Route path="*" element={<Navigate to="/" replace/>}/>
      </Route>
    </Routes>);
}
export default function App() {
    return (<QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes />
        <Toaster theme="dark" position="bottom-right" richColors />
      </BrowserRouter>
    </QueryClientProvider>);
}
