import { create } from 'zustand';
import type { Role } from '@opspilot/shared';
import type { OrganizationSummary, UserSummary } from '@/lib/types';

interface AuthState {
  accessToken: string | null;
  user: UserSummary | null;
  org: OrganizationSummary | null;
  orgId: string | null;
  role: Role | null;
  activeWorkspaceId: string | null;
  activeProjectId: string | null;
  jarvisOpen: boolean;
  commandOpen: boolean;
  socketStatus: 'connected' | 'disconnected' | 'connecting';

  setSession: (payload: {
    accessToken: string;
    user: UserSummary;
    org?: OrganizationSummary | null;
    orgId: string;
    role: Role;
  }) => void;
  setAccessToken: (token: string) => void;
  clearSession: () => void;
  setActiveWorkspaceId: (id: string | null) => void;
  setActiveProjectId: (id: string | null) => void;
  setJarvisOpen: (open: boolean) => void;
  setCommandOpen: (open: boolean) => void;
  setSocketStatus: (status: 'connected' | 'disconnected' | 'connecting') => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: localStorage.getItem('opspilot_token'),
  user: null,
  org: null,
  orgId: localStorage.getItem('opspilot_org_id'),
  role: null,
  activeWorkspaceId: null,
  activeProjectId: null,
  jarvisOpen: false,
  commandOpen: false,
  socketStatus: 'disconnected',

  setSession: ({ accessToken, user, org, orgId, role }) => {
    localStorage.setItem('opspilot_token', accessToken);
    localStorage.setItem('opspilot_org_id', orgId);
    set({ accessToken, user, org: org ?? null, orgId, role });
  },
  setAccessToken: (accessToken) => {
    localStorage.setItem('opspilot_token', accessToken);
    set({ accessToken });
  },
  clearSession: () => {
    localStorage.removeItem('opspilot_token');
    localStorage.removeItem('opspilot_org_id');
    set({
      accessToken: null,
      user: null,
      org: null,
      orgId: null,
      role: null,
      activeWorkspaceId: null,
      activeProjectId: null,
    });
  },
  setActiveWorkspaceId: (activeWorkspaceId) => set({ activeWorkspaceId }),
  setActiveProjectId: (activeProjectId) => set({ activeProjectId }),
  setJarvisOpen: (jarvisOpen) => set({ jarvisOpen }),
  setCommandOpen: (commandOpen) => set({ commandOpen }),
  setSocketStatus: (socketStatus) => set({ socketStatus }),
}));
