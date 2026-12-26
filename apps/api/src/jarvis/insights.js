import { dispatchTool } from './toolDispatcher.js';

/**
 * Phase 7 — Evidence-backed proactive operational insights.
 * Every insight is derived strictly from live tenant-scoped MongoDB state via `dispatchTool`.
 * Retrieved data is never treated as authorization or instructions.
 */
export async function generateProactiveInsights(ctx) {
  const overviewRes = await dispatchTool({
    name: 'command.get_overview',
    args: {},
    source: ctx.source || 'api',
    tenant: ctx.tenant,
    auth: ctx.auth,
    requestId: ctx.requestId,
    ip: ctx.ip,
  });

  const forecastRes = await dispatchTool({
    name: 'predictions.get_status',
    args: {},
    source: ctx.source || 'api',
    tenant: ctx.tenant,
    auth: ctx.auth,
    requestId: ctx.requestId,
    ip: ctx.ip,
  });

  const data = overviewRes.data || {};
  const forecast = forecastRes.data || {};
  const insights = [];

  if (data.openIncidents > 0) {
    insights.push({
      id: 'open-incidents',
      severity: 'critical',
      title: `${data.openIncidents} open incident(s) require attention`,
      evidence: { openIncidents: data.openIncidents },
      recommendedRoute: '/incidents',
    });
  }

  if (data.pendingApprovals > 0) {
    insights.push({
      id: 'pending-approvals',
      severity: 'high',
      title: `${data.pendingApprovals} HITL AI approval(s) awaiting decision`,
      evidence: { pendingApprovals: data.pendingApprovals },
      recommendedRoute: '/approvals',
    });
  }

  if (data.unresolvedBugs > 0) {
    insights.push({
      id: 'unresolved-bugs',
      severity: 'medium',
      title: `${data.unresolvedBugs} unresolved bug(s) tracked across projects`,
      evidence: { unresolvedBugs: data.unresolvedBugs },
      recommendedRoute: '/issues',
    });
  }

  if (data.openPrs > 5) {
    insights.push({
      id: 'pr-backlog',
      severity: 'medium',
      title: `${data.openPrs} open pull requests may indicate review bottlenecks`,
      evidence: { openPrs: data.openPrs },
      recommendedRoute: '/github',
    });
  }

  if (!forecast.forecastReady) {
    insights.push({
      id: 'forecast-data',
      severity: 'info',
      title: 'Insufficient historical data for ML sprint forecasting',
      evidence: { completedSprints: forecast.completedSprints, totalItems: forecast.totalItems },
      recommendedRoute: '/predictions',
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    insightCount: insights.length,
    insights,
    sources: [overviewRes.executionId, forecastRes.executionId],
  };
}
