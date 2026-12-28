import { getDatabaseCapabilities } from '../config/db.js';
import { logger } from '../config/logger.js';
import { reapExpiredSandboxLeases } from './sandboxQueue.js';

let timer = null;

export async function startSandboxLeaseReaper({ intervalMs = 5000 } = {}) {
  if (timer) return;
  const capabilities = await getDatabaseCapabilities();
  if (!capabilities.transactions) {
    logger.warn({ topology: capabilities.topology }, 'Sandbox lease reaper is unavailable without MongoDB transactions');
    return;
  }
  await reapExpiredSandboxLeases();
  timer = setInterval(() => {
    void reapExpiredSandboxLeases().catch((err) => {
      logger.error({ err: err?.message || err }, 'Sandbox lease recovery pass failed');
    });
  }, Math.max(Number(intervalMs) || 5000, 1000));
  timer.unref?.();
}

export function stopSandboxLeaseReaper() {
  if (!timer) return;
  clearInterval(timer);
  timer = null;
}
