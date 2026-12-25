import { create } from 'zustand';
export const useAuthStore = create((set) => ({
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
