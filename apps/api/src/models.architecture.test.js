import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AgentRun, AIActionRequest } from './models/ai.js';
import { KnowledgeDocument } from './models/brain.js';
import {
  CloudCostEntry,
  GovernancePolicy,
  MeetingRecord,
  ScopedApiKey,
} from './models/enterprise.js';
import { Incident, Release, SecurityFinding } from './models/ops.js';
import { Alert, Service } from './models/sre.js';
import { WorkflowDefinition, WorkflowExecution } from './models/workflows.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function readJsFiles(dir) {
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.js'))
    .map((f) => ({ name: f, content: fs.readFileSync(path.join(dir, f), 'utf8') }));
}

describe('Milestone 2 — API Model Separation & Domain Architecture', () => {
  beforeAll(async () => {
    await connectIsolatedTestDb('models_architecture');
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('registers all 14 extracted models with preserved MongoDB collection names', () => {
    const expected = [
      [AgentRun, 'AgentRun', 'agentruns'],
      [AIActionRequest, 'AIActionRequest', 'aiactionrequests'],
      [KnowledgeDocument, 'KnowledgeDocument', 'knowledgedocuments'],
      [CloudCostEntry, 'CloudCostEntry', 'cloudcostentries'],
      [MeetingRecord, 'MeetingRecord', 'meetingrecords'],
      [ScopedApiKey, 'ScopedApiKey', 'scopedapikeys'],
      [GovernancePolicy, 'GovernancePolicy', 'governancepolicies'],
      [Incident, 'Incident', 'incidents'],
      [Release, 'Release', 'releases'],
      [SecurityFinding, 'SecurityFinding', 'securityfindings'],
      [Service, 'Service', 'services'],
      [Alert, 'Alert', 'alerts'],
      [WorkflowDefinition, 'WorkflowDefinition', 'workflowdefinitions'],
      [WorkflowExecution, 'WorkflowExecution', 'workflowexecutions'],
    ];
    for (const [model, modelName, collectionName] of expected) {
      expect(model.modelName).toBe(modelName);
      expect(model.collection.collectionName).toBe(collectionName);
      expect(mongoose.models[modelName]).toBe(model);
    }
  });

  it('keeps zero mongoose.model() definitions inside Express route modules', () => {
    const routes = readJsFiles(path.join(__dirname, 'routes'));
    expect(routes.length).toBeGreaterThan(0);
    for (const { name, content } of routes) {
      expect(content, `route ${name} must not define mongoose models`).not.toMatch(
        /mongoose\.model\s*\(/
      );
    }
  });

  it('eliminates route imports from models, queues, middleware, and jarvis layers', () => {
    for (const layer of ['models', 'queues', 'middleware', 'jarvis']) {
      const files = readJsFiles(path.join(__dirname, layer));
      for (const { name, content } of files) {
        expect(content, `${layer}/${name} must not import from routes/`).not.toMatch(
          /from\s+['"](\.\.?\/)+routes\//
        );
      }
    }
  });

  it('eliminates route-to-route model imports across apps/api/src/routes', () => {
    const routes = readJsFiles(path.join(__dirname, 'routes'));
    for (const { name, content } of routes) {
      expect(content, `routes/${name} must not import another route module`).not.toMatch(
        /from\s+['"]\.\/(ai|brain|enterprise|ops|sre|workflows)\.js['"]/
      );
    }
  });

  it('preserves key indexes and schema validation across extracted domain models', async () => {
    const orgId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();

    const run = await AgentRun.create({
      orgId,
      userId,
      prompt: 'Smoke test prompt',
      selectedAgent: 'supervisor',
    });
    expect(run.orgId.toString()).toBe(orgId.toString());

    const action = await AIActionRequest.create({
      orgId,
      runId: run._id,
      requestedByUserId: userId,
      actionType: 'workitem.create',
      title: 'Verify model separation',
      status: 'pending_approval',
    });
    expect(action.status).toBe('pending_approval');

    // Validation check: negative FinOps amountUsd must fail
    await expect(
      CloudCostEntry.create({
        orgId,
        resource: 'ec2-node',
        amountUsd: -5,
        period: '2026-12',
        createdBy: userId,
      })
    ).rejects.toThrow();

    // Validation check: GovernancePolicy enforces unique orgId index & bounds
    const policy = await GovernancePolicy.create({ orgId, dataRetentionDays: 180 });
    expect(policy.dataRetentionDays).toBe(180);
    expect(
      GovernancePolicy.schema.indexes().length +
        (GovernancePolicy.schema.path('orgId').options.unique ? 1 : 0)
    ).toBeGreaterThan(0);

    // ScopedApiKey preserves unique keyHash and expiresAt/lastUsedAt fields
    const key = await ScopedApiKey.create({
      orgId,
      name: 'arch-check',
      prefix: 'opsp_arch',
      keyHash: 'arch_check_hash_001',
      scopes: ['project:read'],
      createdBy: userId,
    });
    expect(key.lastUsedAt).toBeNull();
    expect(key.expiresAt).toBeNull();

    // Alert, Incident, KnowledgeDocument, WorkflowDefinition CRUD
    const [alert, incident, doc, wf] = await Promise.all([
      Alert.create({ orgId, fingerprint: 'fp-1', serviceName: 'api', message: 'test' }),
      Incident.create({ orgId, title: 'Test inc', createdBy: userId }),
      KnowledgeDocument.create({ orgId, docId: 'doc-1', title: 'Test doc', createdBy: userId }),
      WorkflowDefinition.create({ orgId, name: 'Test wf', createdBy: userId, nodes: [] }),
    ]);
    expect(alert.occurrences).toBe(1);
    expect(incident.status).toBe('investigating');
    expect(doc.sourceType).toBe('doc');
    expect(wf.enabled).toBe(true);
  });
});
