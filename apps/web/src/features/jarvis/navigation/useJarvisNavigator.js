import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { resolveNavigationIntent } from './navigationRegistry.js';

/**
 * Controlled React Router bridge for JARVIS navigation intents (`R1`).
 * Rejects any unregistered route or unsafe URL before calling `navigate`.
 */
export function useJarvisNavigator() {
  const navigate = useNavigate();

  const executeNavigation = useCallback(
    (intent) => {
      const resolved = resolveNavigationIntent(intent);
      if (!resolved) {
        return { ok: false, reason: 'Unregistered or unsafe OpsPilot route' };
      }
      navigate(resolved.target);
      toast.info(`Navigated to ${resolved.label}`);
      return { ok: true, route: resolved.route, label: resolved.label, target: resolved.target };
    },
    [navigate]
  );

  return { executeNavigation };
}
