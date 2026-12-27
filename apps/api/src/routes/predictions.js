import { Router } from 'express';
import { env } from '../config/env.js';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { Sprint, WorkItem } from '../models/engineering.js';
import { PullRequest } from '../models/github.js';
import { Incident, SecurityFinding } from '../models/ops.js';

export const predictionsRouter = Router();
predictionsRouter.use(requireAuth, requireTenant);

predictionsRouter.get('/', requirePermission('project:read'), async (req, res, next) => {
  try {
    const orgId = req.tenant.orgId;
    const [workItems, sprints, prs, incidents, findings] = await Promise.all([
      WorkItem.find({ orgId }).select('type status priority storyPoints assigneeId sprintId labels').lean(),
      Sprint.find({ orgId, status: 'completed' }).sort({ endDate: 1, createdAt: 1 }).lean(),
      PullRequest.find({ orgId }).select('state').lean(),
      Incident.find({ orgId }).select('status severity').lean(),
      SecurityFinding.find({ orgId }).select('status severity').lean(),
    ]);

    const sprintHistory = sprints.map((s) => {
      const donePts = workItems
        .filter((w) => String(w.sprintId) === String(s._id) && w.status === 'done')
        .reduce((sum, w) => sum + (Number(w.storyPoints) || 0), 0);
      return { sprintId: s._id, name: s.name, completedPoints: donePts };
    });

    const releaseSignals = {
      openCriticalBugs: workItems.filter(
        (w) => w.type === 'bug' && w.priority === 'critical' && w.status !== 'done'
      ).length,
      openIncidents: incidents.filter((i) => i.status !== 'resolved').length,
      openHighSecurityFindings: findings.filter(
        (f) => f.status === 'open' && (f.severity === 'critical' || f.severity === 'high')
      ).length,
      openPullRequests: prs.filter((p) => p.state === 'open').length,
      totalRecords: workItems.length + incidents.length + findings.length + prs.length,
    };

    try {
      const aiRes = await fetch(`${env.AI_SERVICE_URL}/v1/ml/forecast`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-service-token': env.AI_SERVICE_TOKEN,
        },
        body: JSON.stringify({
          org_id: orgId,
          workItems: workItems.map((w) => ({
            type: w.type,
            status: w.status,
            priority: w.priority,
            storyPoints: w.storyPoints,
            assigneeId: w.assigneeId ? String(w.assigneeId) : null,
            labels: w.labels || [],
          })),
          sprintHistory,
          releaseSignals,
        }),
        signal: AbortSignal.timeout(15_000),
      });

      if (aiRes.ok) {
        const forecast = await aiRes.json();
        res.json({ data: { aiServiceUp: true, ...forecast } });
        return;
      }
    } catch {
      // Honest offline response — never fabricate predictions
    }

    res.json({
      data: {
        aiServiceUp: false,
        sprintForecast: { status: 'insufficient_data', reason: 'AI ML service is currently offline.' },
        workloadImbalance: { status: 'insufficient_data', reason: 'AI ML service is currently offline.', assignees: [] },
        defectPatterns: { status: 'insufficient_data', reason: 'AI ML service is currently offline.', topLabels: [] },
        releaseRisk: { status: 'insufficient_data', reason: 'AI ML service is currently offline.' },
      },
    });
  } catch (err) {
    next(err);
  }
});
