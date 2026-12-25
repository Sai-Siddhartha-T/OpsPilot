import { useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuthStore } from '@/store/useAuthStore';
import { useJarvisStore } from '../JarvisStore.js';

const MODULE_LABELS = {
  '/': 'Overview',
  '/projects': 'Projects',
  '/board': 'Kanban Board',
  '/sprints': 'Sprints',
  '/issues': 'Bugs & Issues',
  '/github': 'GitHub Intel',
  '/brain': 'Company Brain',
  '/approvals': 'AI Approvals',
  '/coder': 'Dev Workforce',
  '/agents': 'Agent Monitor',
  '/incidents': 'Incidents & SRE',
  '/services': 'Service Map & SLOs',
  '/releases': 'Releases',
  '/security': 'Security Center',
  '/analytics': 'Analytics',
  '/predictions': 'Predictive Forecasts',
  '/workflows': 'Workflow Studio',
  '/enterprise': 'Enterprise',
  '/team': 'Team & RBAC',
  '/audit': 'Audit Logs',
  '/status': 'System Status',
};

export function useJarvisContext() {
  const location = useLocation();
  const org = useAuthStore((s) => s.org);
  const activeProjectId = useAuthStore((s) => s.activeProjectId);
  const dismissedKeys = useJarvisStore((s) => s.dismissedContextKeys);

  return useMemo(() => {
    const moduleLabel = MODULE_LABELS[location.pathname] || 'Workspace';
    const pills = [
      { key: `module:${location.pathname}`, label: `Module: ${moduleLabel}` },
    ];
    if (org?.name) {
      pills.push({ key: `org:${org.name}`, label: `Org: ${org.name}` });
    }
    if (activeProjectId) {
      pills.push({
        key: `project:${activeProjectId}`,
        label: `Project: ${String(activeProjectId).slice(-6)}`,
      });
    }
    return {
      moduleLabel,
      pills: pills.filter((p) => !dismissedKeys.includes(p.key)),
      activeProjectId,
      orgName: org?.name || 'Workspace',
    };
  }, [location.pathname, org?.name, activeProjectId, dismissedKeys]);
}
