import { hasAllPermissions } from '@opspilot/shared';
import { listToolsForRole } from './toolRegistry.js';

const RISK_ORDER = { R0: 0, R1: 1, R2: 2, R3: 3, R4: 4 };

const ROUTE_HINTS = [
  { pattern: /\b(github|repos?|pull requests?|prs?)\b/i, route: '/github', label: 'GitHub Intelligence' },
  { pattern: /\b(dev workforce|coder|coding sessions?)\b/i, route: '/coder', label: 'Dev Workforce' },
  { pattern: /\b(agent monitor|agents?)\b/i, route: '/agents', label: 'Agent Monitor' },
  { pattern: /\b(approvals?|hitl)\b/i, route: '/approvals', label: 'AI Approvals' },
  { pattern: /\b(incidents?|outages?)\b/i, route: '/incidents', label: 'Incidents' },
  { pattern: /\b(sprints?)\b/i, route: '/sprints', label: 'Sprints' },
  { pattern: /\b(board|kanban)\b/i, route: '/board', label: 'Kanban Board' },
  { pattern: /\b(projects?)\b/i, route: '/projects', label: 'Projects' },
  { pattern: /\b(workflows?)\b/i, route: '/workflows', label: 'Workflows' },
  { pattern: /\b(releases?)\b/i, route: '/releases', label: 'Releases' },
  { pattern: /\b(traces?|spans?)\b/i, route: '/traces', label: 'Trace Explorer' },
];

export function extractEntities(prompt) {
  const text = String(prompt || '').trim();
  const repoMatch = text.match(/\b([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\b/);
  const priorityMatch = text.match(/\b(critical|high|medium|low)\b/i);
  const keyMatch = text.match(/\b([A-Z]{2,8}-\d+)\b/);
  const routeHint = ROUTE_HINTS.find((h) => h.pattern.test(text)) || null;
  return {
    repoFullName: repoMatch ? repoMatch[1] : null,
    priority: priorityMatch ? priorityMatch[1].toLowerCase() : null,
    issueKey: keyMatch ? keyMatch[1] : null,
    routeHint: routeHint ? { route: routeHint.route, label: routeHint.label } : null,
  };
}

/**
 * Structured, RBAC-aware execution planner for JARVIS requests.
 * Never invents unavailable tools, detects ambiguity explicitly, and estimates
 * aggregate R0–R4 risk before any execution occurs.
 */
export function buildExecutionPlan({ prompt, role, context = {} }) {
  const text = String(prompt || '').trim();
  if (!text) {
    return {
      intent: 'unknown',
      entities: {},
      clarificationNeeded: true,
      clarificationQuestion: 'What engineering task or question would you like me to handle?',
      steps: [],
      highestRisk: 'R0',
      requiresApproval: false,
    };
  }

  const lower = text.toLowerCase();
  const entities = extractEntities(text);
  const authorizedTools = listToolsForRole(role, hasAllPermissions);
  const toolMap = new Map(authorizedTools.map((t) => [t.name, t]));
  const selected = [];
  let intent = 'read_intelligence';
  let clarificationNeeded = false;
  let clarificationQuestion = null;

  const pushIfAvailable = (name, args = {}, dependsOn = []) => {
    const spec = toolMap.get(name);
    if (!spec) return false;
    selected.push({
      stepId: `step_${selected.length + 1}`,
      toolName: spec.name,
      risk: spec.risk,
      requiresApproval: Boolean(spec.requiresApproval),
      dependsOn,
      args,
    });
    return true;
  };

  // Detect ambiguous destructive/write requests lacking a target entity
  if (/\bdelete\b/i.test(lower) && /\bproject\b/i.test(lower)) {
    intent = 'delete_project';
    if (!context.projectId && !entities.issueKey) {
      clarificationNeeded = true;
      clarificationQuestion = 'Which project should I prepare a deletion approval request for?';
    }
    pushIfAvailable('project.delete', context.projectId ? { projectId: context.projectId } : {});
  } else if (/\b(navigate|open|go to|take me to)\b/i.test(lower) && entities.routeHint) {
    intent = 'navigate';
    pushIfAvailable('nav.open_route', { route: entities.routeHint.route });
  } else if (/\b(risk|health|status|priorit|across my projects|what is happening)\b/i.test(lower)) {
    intent = 'cross_module_analysis';
    pushIfAvailable('project.list');
    pushIfAvailable('workitem.list', { type: 'bug', limit: 100 });
    pushIfAvailable('sprint.list');
    pushIfAvailable('incident.list');
    if (entities.repoFullName || /\brepo|github|pr\b/i.test(lower)) {
      pushIfAvailable('github.list_repositories');
      pushIfAvailable('github.list_pull_requests', { state: 'open' });
    }
  } else if (/\b(ci|workflow|fail|build)\b/i.test(lower) && /\b(github|action|repo|pipeline)\b/i.test(lower)) {
    intent = 'ci_diagnosis';
    pushIfAvailable('github.list_repositories');
    pushIfAvailable('github.list_webhook_events', { limit: 50 });
    pushIfAvailable(
      'github.list_commits',
      entities.repoFullName ? { repoFullName: entities.repoFullName, limit: 25 } : { limit: 25 },
      selected.length > 0 ? ['step_1'] : []
    );
  } else if (/\b(repo|repos|repository|repositories)\b/i.test(lower)) {
    intent = 'github_intelligence';
    pushIfAvailable('github.list_repositories');
    if (entities.repoFullName) {
      pushIfAvailable('github.list_commits', { repoFullName: entities.repoFullName, limit: 15 }, ['step_1']);
      pushIfAvailable('github.list_pull_requests', { state: 'open' }, ['step_1']);
    }
  } else if (/\b(incident|outage)\b/i.test(lower)) {
    intent = 'incident_triage';
    pushIfAvailable('incident.list');
  } else if (/\b(project|projects)\b/i.test(lower) && !/\bcreate|new\b/i.test(lower)) {
    intent = 'project_overview';
    pushIfAvailable('project.list');
  } else if (/\b(sprint|blocked|overdue|workload|developer)\b/i.test(lower)) {
    intent = 'sprint_workload';
    pushIfAvailable('sprint.list');
    pushIfAvailable('workitem.list', { limit: 100 });
    pushIfAvailable('team.list_members');
  } else {
    intent = 'ambiguous_request';
    clarificationNeeded = true;
    clarificationQuestion =
      'Could you clarify which module or action you want (e.g., projects, GitHub repositories, incidents, sprints, or navigation)?';
  }

  let highestRisk = 'R0';
  let requiresApproval = false;
  for (const s of selected) {
    if ((RISK_ORDER[s.risk] ?? 0) > (RISK_ORDER[highestRisk] ?? 0)) {
      highestRisk = s.risk;
    }
    if (s.requiresApproval) requiresApproval = true;
  }

  return {
    intent,
    entities,
    clarificationNeeded,
    clarificationQuestion,
    steps: selected,
    highestRisk,
    requiresApproval,
    role,
  };
}
