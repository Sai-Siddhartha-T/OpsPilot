/**
 * Reusable pure-JS resilience primitives for OpsPilot API services.
 * Provides bounded exponential backoff with jitter, timeout guards, and
 * a classic closed -> open -> half_open -> closed circuit breaker.
 */

export class CircuitOpenError extends Error {
  constructor(name, openedAt, retryAfterMs) {
    super(`Circuit breaker "${name}" is OPEN (retry after ${Math.ceil(retryAfterMs)}ms)`);
    this.name = 'CircuitOpenError';
    this.code = 'CIRCUIT_OPEN';
    this.statusCode = 503;
    this.openedAt = openedAt;
    this.retryAfterMs = retryAfterMs;
  }
}

export class TimeoutError extends Error {
  constructor(label, timeoutMs) {
    super(`Operation "${label}" timed out after ${timeoutMs}ms`);
    this.name = 'TimeoutError';
    this.code = 'OPERATION_TIMEOUT';
    this.statusCode = 504;
    this.timeoutMs = timeoutMs;
  }
}

export function isTransientError(err) {
  if (!err) return false;
  const status = Number(err.statusCode || err.status || 0);
  if (status === 429 || (status >= 500 && status <= 599)) return true;
  if (status >= 400 && status < 500) return false;
  const code = String(err.code || '').toUpperCase();
  if (['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EAI_AGAIN', 'EPIPE', 'OPERATION_TIMEOUT'].includes(code)) {
    return true;
  }
  return /timeout|temporar|rate limit|socket hang up|network/i.test(String(err.message || ''));
}

export async function withTimeout(promise, timeoutMs, label = 'operation') {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new TimeoutError(label, timeoutMs)), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function computeBackoffDelayMs(attempt, { baseDelayMs = 50, maxDelayMs = 2000, jitter = true } = {}) {
  const exp = Math.min(maxDelayMs, baseDelayMs * 2 ** Math.max(0, attempt));
  if (!jitter) return exp;
  // Equal jitter guarantees non-zero spacing while spreading thundering herds
  return Math.round(exp * 0.5 + Math.random() * (exp * 0.5));
}

export async function retryWithBackoff(
  fn,
  {
    retries = 3,
    baseDelayMs = 50,
    maxDelayMs = 2000,
    jitter = true,
    timeoutMs = null,
    label = 'retry_op',
    shouldRetry = isTransientError,
    onRetry = null,
  } = {}
) {
  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const result = timeoutMs ? await withTimeout(Promise.resolve().then(() => fn(attempt)), timeoutMs, label) : await fn(attempt);
      return result;
    } catch (err) {
      lastError = err;
      const canRetry = attempt < retries && Boolean(shouldRetry(err, attempt));
      if (!canRetry) throw err;
      const delayMs = computeBackoffDelayMs(attempt, { baseDelayMs, maxDelayMs, jitter });
      if (typeof onRetry === 'function') {
        onRetry({ attempt: attempt + 1, delayMs, error: err });
      }
      if (delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }
  throw lastError;
}

export class CircuitBreaker {
  constructor({
    name = 'default',
    failureThreshold = 3,
    resetTimeoutMs = 10_000,
    halfOpenSuccessThreshold = 1,
    now = () => Date.now(),
  } = {}) {
    this.name = name;
    this.failureThreshold = failureThreshold;
    this.resetTimeoutMs = resetTimeoutMs;
    this.halfOpenSuccessThreshold = halfOpenSuccessThreshold;
    this.now = now;
    this.state = 'closed';
    this.consecutiveFailures = 0;
    this.halfOpenSuccesses = 0;
    this.openedAt = null;
    this.stats = {
      executions: 0,
      successes: 0,
      failures: 0,
      shortCircuits: 0,
      transitions: 0,
    };
  }

  _transition(nextState) {
    if (this.state !== nextState) {
      this.state = nextState;
      this.stats.transitions += 1;
    }
  }

  getState() {
    if (this.state === 'open' && this.openedAt !== null && this.now() - this.openedAt >= this.resetTimeoutMs) {
      return 'half_open';
    }
    return this.state;
  }

  getSnapshot() {
    return {
      name: this.name,
      state: this.getState(),
      consecutiveFailures: this.consecutiveFailures,
      openedAt: this.openedAt,
      ...this.stats,
    };
  }

  async execute(fn) {
    const current = this.getState();
    if (current === 'open') {
      this.stats.shortCircuits += 1;
      const elapsed = this.now() - this.openedAt;
      throw new CircuitOpenError(this.name, this.openedAt, Math.max(0, this.resetTimeoutMs - elapsed));
    }
    if (current === 'half_open' && this.state === 'open') {
      this._transition('half_open');
      this.halfOpenSuccesses = 0;
    }

    this.stats.executions += 1;
    try {
      const value = await fn();
      this.stats.successes += 1;
      if (this.state === 'half_open') {
        this.halfOpenSuccesses += 1;
        if (this.halfOpenSuccesses >= this.halfOpenSuccessThreshold) {
          this.consecutiveFailures = 0;
          this.halfOpenSuccesses = 0;
          this.openedAt = null;
          this._transition('closed');
        }
      } else {
        this.consecutiveFailures = 0;
      }
      return value;
    } catch (err) {
      this.stats.failures += 1;
      this.consecutiveFailures += 1;
      if (this.state === 'half_open' || this.consecutiveFailures >= this.failureThreshold) {
        this.openedAt = this.now();
        this.halfOpenSuccesses = 0;
        this._transition('open');
      }
      throw err;
    }
  }
}

export function computePercentiles(samples) {
  if (!Array.isArray(samples) || samples.length === 0) {
    return { count: 0, minMs: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, maxMs: 0 };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const pick = (p) => {
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return Number(sorted[idx].toFixed(2));
  };
  return {
    count: sorted.length,
    minMs: Number(sorted[0].toFixed(2)),
    p50Ms: pick(50),
    p95Ms: pick(95),
    p99Ms: pick(99),
    maxMs: Number(sorted[sorted.length - 1].toFixed(2)),
  };
}
