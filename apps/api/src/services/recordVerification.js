import { CodingSession } from '../models/codingSession.js';

export function parseVerificationRecord(output) {
  const line = String(output || '').split(/\r?\n/, 1)[0];
  if (!line.startsWith('OPSPILOT_CHECK_V1 ')) return null;
  try {
    const check = JSON.parse(line.slice('OPSPILOT_CHECK_V1 '.length));
    if (!['test', 'lint', 'build'].includes(check.kind) ||
        check.command !== `npm run ${check.kind}` ||
        !/^[a-f0-9]{40,64}$/i.test(check.baseCommit) ||
        !/^[a-f0-9]{40,64}$/i.test(check.testedCommit) ||
        !['passed', 'failed', 'timed_out', 'skipped'].includes(check.status) ||
        !Number.isInteger(check.exitCode) ||
        !Number.isFinite(Date.parse(check.startedAt)) || !Number.isFinite(Date.parse(check.completedAt)) ||
        Date.parse(check.completedAt) < Date.parse(check.startedAt) ||
        (check.status === 'passed' && check.exitCode !== 0) ||
        (check.status === 'failed' && check.exitCode === 0)) return null;
    return check;
  } catch {
    return null;
  }
}

export async function recordVerificationForSession(job, output) {
  if (!job.codingSessionId) return false;
  const check = parseVerificationRecord(output);
  if (!check || check.kind !== job.command) return false;
  const { baseCommit, ...run } = check;
  const result = await CodingSession.updateOne({
    _id: job.codingSessionId, orgId: job.orgId, repoFullName: job.repoFullName,
    $or: [{ baseCommit: null }, { baseCommit }],
  }, {
    $set: { baseCommit },
    $push: { verificationRuns: run },
  });
  return result.modifiedCount > 0;
}
