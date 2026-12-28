import mongoose from 'mongoose';
import { OutboxEvent } from '../models/outboxEvent.js';
import { SandboxJob } from '../models/sandboxJob.js';
import { ToolExecution } from '../models/toolExecution.js';

const counters = new Map();
let requestCount = 0;
let durationSumMs = 0;

let cachedOps = {
  outboxPending: 0,
  outboxDeadLetter: 0,
  outboxOldestPendingAgeSeconds: 0,
  sandboxQueueOldestAgeSeconds: 0,
  sandboxExpiredLeases: 0,
  ambiguousToolExecutions: 0,
};
let lastRefreshAt = 0;
let refreshInFlight = false;

async function refreshOperationalGauges() {
  if (refreshInFlight || mongoose.connection.readyState !== 1) return;
  if (Date.now() - lastRefreshAt < 10_000) return;
  refreshInFlight = true;
  const now = new Date();
  try {
    const [
      outboxPending,
      outboxDeadLetter,
      oldestOutbox,
      oldestSandbox,
      sandboxExpiredLeases,
      ambiguousToolExecutions,
    ] = await Promise.all([
      OutboxEvent.countDocuments({ status: 'pending' }),
      OutboxEvent.countDocuments({ status: 'dead_letter' }),
      OutboxEvent.findOne({ status: 'pending' }).sort({ occurredAt: 1 }).select('occurredAt').lean(),
      SandboxJob.findOne({ status: 'queued' }).sort({ createdAt: 1 }).select('createdAt').lean(),
      SandboxJob.countDocuments({
        status: { $in: ['dispatched', 'running', 'cancel_requested'] },
        leaseExpiresAt: { $lte: now },
      }),
      ToolExecution.countDocuments({ status: 'ambiguous' }),
    ]);
    cachedOps = {
      outboxPending,
      outboxDeadLetter,
      outboxOldestPendingAgeSeconds: oldestOutbox?.occurredAt
        ? Math.max(0, (now.getTime() - new Date(oldestOutbox.occurredAt).getTime()) / 1000)
        : 0,
      sandboxQueueOldestAgeSeconds: oldestSandbox?.createdAt
        ? Math.max(0, (now.getTime() - new Date(oldestSandbox.createdAt).getTime()) / 1000)
        : 0,
      sandboxExpiredLeases,
      ambiguousToolExecutions,
    };
    lastRefreshAt = Date.now();
  } catch {
    // Never fail /metrics scrapes on transient DB query issues
  } finally {
    refreshInFlight = false;
  }
}

export function metricsMiddleware(req, res, next) {
  const start = performance.now();
  res.on('finish', () => {
    const duration = performance.now() - start;
    requestCount += 1;
    durationSumMs += duration;
    const key = `${req.method}|${res.statusCode}`;
    counters.set(key, (counters.get(key) || 0) + 1);
  });
  next();
}

export function renderPrometheusMetrics() {
  void refreshOperationalGauges();
  const lines = [
    '# HELP opspilot_http_requests_total Total HTTP requests handled by OpsPilot API.',
    '# TYPE opspilot_http_requests_total counter',
  ];
  for (const [key, count] of counters.entries()) {
    const [method, status] = key.split('|');
    lines.push(`opspilot_http_requests_total{method="${method}",status="${status}"} ${count}`);
  }
  lines.push(
    '# HELP opspilot_http_requests_all Total requests across all routes.',
    '# TYPE opspilot_http_requests_all counter',
    `opspilot_http_requests_all ${requestCount}`,
    '# HELP opspilot_http_request_duration_ms_sum Cumulative HTTP request duration in milliseconds.',
    '# TYPE opspilot_http_request_duration_ms_sum counter',
    `opspilot_http_request_duration_ms_sum ${durationSumMs.toFixed(2)}`,
    '# HELP opspilot_uptime_seconds Process uptime in seconds.',
    '# TYPE opspilot_uptime_seconds gauge',
    `opspilot_uptime_seconds ${Math.floor(process.uptime())}`,
    '# HELP opspilot_process_memory_rss_bytes Resident set size memory in bytes.',
    '# TYPE opspilot_process_memory_rss_bytes gauge',
    `opspilot_process_memory_rss_bytes ${process.memoryUsage().rss}`,
    '# HELP opspilot_outbox_pending_total Pending transactional outbox events.',
    '# TYPE opspilot_outbox_pending_total gauge',
    `opspilot_outbox_pending_total ${cachedOps.outboxPending}`,
    '# HELP opspilot_outbox_dead_letter_total Dead-lettered outbox events requiring operator attention.',
    '# TYPE opspilot_outbox_dead_letter_total gauge',
    `opspilot_outbox_dead_letter_total ${cachedOps.outboxDeadLetter}`,
    '# HELP opspilot_outbox_oldest_pending_age_seconds Age in seconds of oldest pending outbox event.',
    '# TYPE opspilot_outbox_oldest_pending_age_seconds gauge',
    `opspilot_outbox_oldest_pending_age_seconds ${cachedOps.outboxOldestPendingAgeSeconds.toFixed(2)}`,
    '# HELP opspilot_sandbox_queue_oldest_age_seconds Age in seconds of oldest queued sandbox job.',
    '# TYPE opspilot_sandbox_queue_oldest_age_seconds gauge',
    `opspilot_sandbox_queue_oldest_age_seconds ${cachedOps.sandboxQueueOldestAgeSeconds.toFixed(2)}`,
    '# HELP opspilot_sandbox_expired_leases_total Active sandbox leases past expiration timestamp.',
    '# TYPE opspilot_sandbox_expired_leases_total gauge',
    `opspilot_sandbox_expired_leases_total ${cachedOps.sandboxExpiredLeases}`,
    '# HELP opspilot_tool_executions_ambiguous_total Ambiguous write tool executions awaiting reconciliation.',
    '# TYPE opspilot_tool_executions_ambiguous_total gauge',
    `opspilot_tool_executions_ambiguous_total ${cachedOps.ambiguousToolExecutions}`
  );
  return lines.join('\n') + '\n';
}
