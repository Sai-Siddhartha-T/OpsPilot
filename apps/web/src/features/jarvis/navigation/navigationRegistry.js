/**
 * Controlled frontend navigation registry matching apps/web/src/App.jsx exactly.
 * Never performs arbitrary DOM manipulation, eval, or external redirects.
 */
export const NAVIGATION_ROUTES = Object.freeze([
  { route: '/', label: 'Command Center', aliases: ['command center', 'overview', 'home', 'dashboard'] },
  { route: '/projects', label: 'Projects', aliases: ['projects', 'project list'] },
  { route: '/board', label: 'Kanban Board', aliases: ['kanban', 'board', 'kanban board', 'sprint board'] },
  { route: '/sprints', label: 'Sprints', aliases: ['sprints', 'sprint'] },
  { route: '/issues', label: 'Bugs & Issues', aliases: ['issues', 'bugs', 'bugs and issues', 'tickets'] },
  { route: '/team', label: 'Team & RBAC', aliases: ['team', 'rbac', 'members', 'roles'] },
  { route: '/audit', label: 'Audit Logs', aliases: ['audit', 'audit logs', 'logs'] },
  { route: '/status', label: 'System Status', aliases: ['status', 'system status', 'health', 'readiness'] },
  { route: '/github', label: 'GitHub Intelligence', aliases: ['github', 'github intelligence', 'repos', 'repositories', 'pull requests'] },
  { route: '/brain', label: 'Company Brain', aliases: ['brain', 'company brain', 'knowledge', 'rag'] },
  { route: '/approvals', label: 'AI Approvals', aliases: ['approvals', 'ai approvals', 'hitl'] },
  {
    route: '/coder',
    label: 'Dev Workforce',
    aliases: [
      'dev workforce section',
      'developer workforce',
      'workforce section',
      'workforce ide',
      'autonomous developer',
      'dev workforce',
      'dev section',
      'coding session',
      'coding agent',
      'workforce',
      'sandbox',
      'coder',
      'dev',
    ],
  },
  { route: '/agents', label: 'Agent Monitor', aliases: ['agents', 'agent monitor', 'runs'] },
  { route: '/incidents', label: 'Incidents', aliases: ['incidents', 'incident'] },
  { route: '/services', label: 'Services & SLOs', aliases: ['services', 'slos', 'service map', 'sre'] },
  { route: '/traces', label: 'Trace Explorer', aliases: ['traces', 'trace explorer', 'tracing'] },
  { route: '/workflows', label: 'Workflows', aliases: ['workflows', 'workflow studio', 'automations'] },
  { route: '/enterprise', label: 'Enterprise', aliases: ['enterprise', 'finops', 'governance', 'api keys'] },
  { route: '/releases', label: 'Releases', aliases: ['releases', 'release', 'deployments'] },
  { route: '/security', label: 'Security', aliases: ['security', 'findings', 'vulnerabilities'] },
  { route: '/analytics', label: 'Analytics', aliases: ['analytics', 'metrics'] },
  { route: '/predictions', label: 'Forecasts (ML)', aliases: ['predictions', 'forecasts', 'forecast', 'ml'] },
]);

const ROUTE_MAP = new Map(NAVIGATION_ROUTES.map((entry) => [entry.route, entry]));

/**
 * Validates and builds a safe relative URL from a backend `navigationIntent`.
 * Returns `null` for unregistered routes, external URLs, protocol-relative URLs,
 * or non-string query values.
 */
export function resolveNavigationIntent(intent) {
  if (!intent || typeof intent !== 'object') return null;
  const route = typeof intent.route === 'string' ? intent.route.trim() : '';
  if (!route || !route.startsWith('/') || route.startsWith('//') || route.includes('..')) {
    return null;
  }
  const entry = ROUTE_MAP.get(route);
  if (!entry) return null;

  const params = new URLSearchParams();
  if (intent.query && typeof intent.query === 'object') {
    for (const [key, value] of Object.entries(intent.query)) {
      if (typeof key !== 'string' || !/^[a-zA-Z0-9_-]{1,32}$/.test(key)) continue;
      if (typeof value !== 'string') continue;
      params.set(key, value.slice(0, 120));
    }
  }
  const qs = params.toString();
  return {
    route: entry.route,
    label: entry.label,
    target: qs ? `${entry.route}?${qs}` : entry.route,
  };
}

const SORTED_ALIAS_CANDIDATES = NAVIGATION_ROUTES.flatMap((entry) =>
  entry.aliases.map((alias) => ({
    route: entry.route,
    label: entry.label,
    alias,
    pattern: new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'),
  }))
).sort((a, b) => b.alias.length - a.alias.length);

/**
 * Matches simple natural-language navigation phrases (e.g., "navigate to the sprint board").
 * Matches longest alias first on word boundaries so "dev" never hijacks "development"
 * and "workforce" always maps to /coder (Dev Workforce), never /team.
 * Returns a validated navigation intent or `null`.
 */
export function matchNavigationCommand(text) {
  if (typeof text !== 'string') return null;
  const lower = text.trim().toLowerCase();
  // Require a leading navigation verb or explicit phrase so adjectives like "open incidents"
  // inside analytical prompts never hijack into route navigation.
  const isNavIntent = /^(please\s+)?(navigate\s+to|go\s+to|take\s+me\s+to|open|switch\s+to)\b/.test(lower);
  if (!isNavIntent) {
    return null;
  }
  for (const candidate of SORTED_ALIAS_CANDIDATES) {
    if (candidate.pattern.test(lower)) {
      return { route: candidate.route, label: candidate.label, query: {} };
    }
  }
  return null;
}
