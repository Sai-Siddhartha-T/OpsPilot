import { describe, expect, it } from 'vitest';
import { evidenceOutcome, executedChecks, summarizeEvidence } from './services/engineeringEvidence.js';
import { parseVerificationRecord } from './services/recordVerification.js';

const baseCommit = 'a'.repeat(40);
const commitSha = 'b'.repeat(40);
const check = {
  kind: 'test', command: 'npm run test', status: 'passed', exitCode: 0,
  testedCommit: commitSha, startedAt: '2026-01-01T00:00:00Z', completedAt: '2026-01-01T00:00:01Z',
};

describe('engineering evidence', () => {
  it('requires checks against the change commit before counting a success', () => {
    const session = { status: 'completed', baseCommit, commitSha, verificationRuns: [check] };
    expect(evidenceOutcome(session)).toBe('successful');
    expect(evidenceOutcome({ ...session, verificationRuns: [{ ...check, testedCommit: baseCommit }] })).toBe('unverified');
    expect(evidenceOutcome({ ...session, verificationRuns: [] })).toBe('unverified');
    expect(evidenceOutcome({ ...session, status: 'planned' })).toBe('incomplete');
  });

  it('counts actual attempts and keeps absent measurements unavailable', () => {
    const records = [
      { status: 'completed', baseCommit, commitSha, verificationRuns: [check], humanIntervention: false },
      { status: 'failed', verificationRuns: [{ ...check, status: 'failed', exitCode: 1 }] },
      { status: 'completed', verificationRuns: [{ ...check, status: 'skipped', exitCode: 127 }] },
    ];
    const summary = summarizeEvidence(records);
    expect(summary.outcomes).toMatchObject({ successful: 1, failed: 1, unverified: 1 });
    expect(summary.testPassRate).toBe(0.5);
    expect(summary.withoutHuman).toBe(1);
    expect(summary.averageSuccessfulEstimatedCostUsd).toBeNull();
    expect(executedChecks(records[2])).toHaveLength(0);
  });

  it('accepts only consistent worker check records', () => {
    const encode = (value) => `OPSPILOT_CHECK_V1 ${JSON.stringify(value)}\noutput`;
    expect(parseVerificationRecord(encode({ ...check, baseCommit }))).toMatchObject({ testedCommit: commitSha });
    expect(parseVerificationRecord(encode({ ...check, baseCommit, exitCode: 1 }))).toBeNull();
    expect(parseVerificationRecord('build succeeded')).toBeNull();
  });
});
