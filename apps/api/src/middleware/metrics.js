const counters = new Map();
let requestCount = 0;
let durationSumMs = 0;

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
    `opspilot_process_memory_rss_bytes ${process.memoryUsage().rss}`
  );
  return lines.join('\n') + '\n';
}
