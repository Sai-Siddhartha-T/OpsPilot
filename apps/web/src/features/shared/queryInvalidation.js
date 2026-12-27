const CATEGORY_QUERY_KEYS = {
  projects: [['projects'], ['workspaces']],
  engineering: [['work-items'], ['projects'], ['sprints'], ['ops', 'analytics'], ['predictions']],
  sprints: [['sprints'], ['work-items'], ['projects'], ['predictions']],
  incidents: [['ops', 'incidents'], ['incidents'], ['ops', 'analytics']],
  releases: [['ops', 'releases'], ['ops', 'analytics']],
  security: [['ops', 'security']],
  sre: [['sre', 'services'], ['sre', 'alerts'], ['sre', 'metrics-summary']],
  services: [['sre', 'services'], ['sre', 'alerts'], ['sre', 'metrics-summary']],
  team: [['members']],
  github: [['github']],
  agents: [['ai', 'runs'], ['ai', 'actions']],
  coder: [['coder', 'sessions'], ['ai'], ['approvals']],
  workflows: [['workflows'], ['ai']],
  brain: [['brain']],
  enterprise: [['enterprise']],
  approvals: [['approvals'], ['ai']],
};

const TOOL_QUERY_KEYS = {
  'project.create': [['projects'], ['workspaces']],
  'workspace.create': [['workspaces'], ['projects']],
  'sprint.create': CATEGORY_QUERY_KEYS.sprints,
  'sprint.update': CATEGORY_QUERY_KEYS.sprints,
  'sprint.bulk_reassign': CATEGORY_QUERY_KEYS.sprints,
  'workitem.create': CATEGORY_QUERY_KEYS.engineering,
  'workitem.create_direct': CATEGORY_QUERY_KEYS.engineering,
  'workitem.update': CATEGORY_QUERY_KEYS.engineering,
  'workitem.update_status': CATEGORY_QUERY_KEYS.engineering,
  'incident.create': CATEGORY_QUERY_KEYS.incidents,
  'incident.update': CATEGORY_QUERY_KEYS.incidents,
  'incident.remediation_proposal': CATEGORY_QUERY_KEYS.incidents,
  'release.create': CATEGORY_QUERY_KEYS.releases,
  'release.update': CATEGORY_QUERY_KEYS.releases,
  'release.rollback': CATEGORY_QUERY_KEYS.releases,
  'security.create_finding': CATEGORY_QUERY_KEYS.security,
  'security.update_finding': CATEGORY_QUERY_KEYS.security,
  'service.create': CATEGORY_QUERY_KEYS.services,
  'service.update': CATEGORY_QUERY_KEYS.services,
  'team.create': CATEGORY_QUERY_KEYS.team,
  'github.sync_now': CATEGORY_QUERY_KEYS.github,
  'github.create_comment': CATEGORY_QUERY_KEYS.github,
  'github.create_pr': CATEGORY_QUERY_KEYS.github,
  'agents.dispatch_run': CATEGORY_QUERY_KEYS.agents,
  'coder.launch_session': CATEGORY_QUERY_KEYS.coder,
  'workflow.run': CATEGORY_QUERY_KEYS.workflows,
};

function normalizeToolName(value) {
  const name = String(value || '');
  if (name === 'coder_launch_session') return 'coder.launch_session';
  if (name === 'github_list_repositories') return 'github.list_repositories';
  if (name === 'github_get_repo_readme') return 'github.get_repo_readme';
  if (name === 'nav_open_route') return 'nav.open_route';
  return name;
}

export function queryKeysForMutation({ category, toolName, status, operation, approvalRequired } = {}) {
  if (approvalRequired || ['approval_required', 'awaiting_approval', 'pending_approval'].includes(status)) {
    return [...CATEGORY_QUERY_KEYS.approvals];
  }
  if (operation && operation !== 'write') return [];
  const normalizedTool = normalizeToolName(toolName);
  const keys = TOOL_QUERY_KEYS[normalizedTool] || CATEGORY_QUERY_KEYS[String(category || '').toLowerCase()] || [];
  return keys.length ? [...keys, ['audit-logs'], ['sre', 'traces']] : [];
}

export function invalidateMutationQueries(queryClient, mutation) {
  for (const queryKey of queryKeysForMutation(mutation)) {
    void queryClient.invalidateQueries({ queryKey });
  }
}
