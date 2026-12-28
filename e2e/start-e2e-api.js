import http from 'node:http';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

/**
 * Self-contained E2E backend harness:
 * - Fresh in-memory MongoDB (zero production data or credentials)
 * - Deterministic local mock AI Service emitting normalized version-1 SSE events
 * - Boots the real OpsPilot Express API + Socket.IO server on port 4000
 */
async function startMockAiService() {
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      let body = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      } catch {
        body = {};
      }

      if (req.url === '/v1/agents/resume' && req.method === 'POST') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: true,
            threadId: body.thread_id,
            executionStatus: body.decision || 'executed',
            events: [{ node: 'hitl_gate', status: `resumed_${body.decision || 'executed'}` }],
          })
        );
        return;
      }

      if (req.url === '/v1/agents/stream' && req.method === 'POST') {
        const threadId = body.thread_id || `thread_${crypto.randomBytes(4).toString('hex')}`;
        const runId = body.run_id || `run_${crypto.randomBytes(4).toString('hex')}`;
        const messageId = body.message_id || `msg_${crypto.randomBytes(4).toString('hex')}`;
        const prompt = String(body.prompt || '');
        const lower = prompt.toLowerCase();

        const send = (type, data) => {
          const envelope = {
            version: 1,
            eventId: `evt_${crypto.randomBytes(4).toString('hex')}`,
            type,
            threadId,
            runId,
            messageId,
            data,
          };
          res.write(`id: ${envelope.eventId}\nevent: ${type}\ndata: ${JSON.stringify(envelope)}\n\n`);
        };

        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        });

        send('run.started', { prompt: prompt.slice(0, 120) });
        send('agent.status', {
          node: 'supervisor',
          status: 'routed',
          selectedAgent: 'developer',
          agentTitle: 'Developer Agent',
          events: [{ node: 'supervisor', status: 'routed', selectedAgent: 'developer' }],
        });
        send('message.delta', {
          delta: 'I analyzed your request and prepared a safe execution plan. ',
        });
        send('message.delta', {
          delta: 'Review the details below before applying any changes.',
        });

        const wantsTask = /create task|create bug|create work item/.test(lower);
        const wantsHighRisk = /comment on pr|post review|high risk/.test(lower);

        if (wantsTask || wantsHighRisk) {
          const toolCallId = `tc_${crypto.randomBytes(4).toString('hex')}`;
          send('tool.started', { toolCallId, toolName: 'request_human_approval' });
          send('approval.required', {
            toolCallId,
            proposal: wantsHighRisk
              ? {
                  agent: 'code_review',
                  actionType: 'github.create_comment',
                  riskLevel: 'high_risk',
                  title: 'Post review comment on GitHub PR',
                  rationale: 'External GitHub write requires explicit human approval.',
                  targetResource: 'github:pr/42',
                  payload: { note: prompt.slice(0, 120), repo: 'opspilot/demo' },
                }
              : {
                  agent: 'developer',
                  actionType: 'workitem.create',
                  riskLevel: 'standard',
                  title: `Create task: ${prompt.slice(0, 60)}`,
                  rationale: 'Paused for human approval before creating work item.',
                  targetResource: 'project:default',
                  payload: { type: 'task', title: prompt.slice(0, 80), priority: 'medium', status: 'todo' },
                },
          });
          send('run.interrupted', { reason: 'human_approval_required', count: 1 });
        }

        send('run.completed', {
          selectedAgent: 'developer',
          targetAgents: ['developer'],
          agentTitle: 'Developer Agent',
          response:
            'I analyzed your request and prepared a safe execution plan. Review the details below before applying any changes.',
          provider: 'mock-e2e',
          model: 'deterministic-v1',
          totalLatencyMs: 42,
          totalTokens: 64,
          estimatedCostUsd: 0,
          events: [
            { node: 'supervisor', status: 'routed', selectedAgent: 'developer' },
            { node: 'developer', status: 'completed', latencyMs: 42, tokens: 64 },
          ],
          interrupted: wantsTask || wantsHighRisk,
        });
        res.end();
        return;
      }

      if (req.url === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok' }));
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  return { server, url: `http://127.0.0.1:${addr.port}` };
}

async function main() {
  const mongod = await MongoMemoryReplSet.create({
    binary: {
      version: process.env.MONGOMS_VERSION || '7.0.24',
    },
    replSet: {
      count: 1,
      storageEngine: 'wiredTiger',
    },
  });
  const mockAi = await startMockAiService();

  const port = Number(process.env.E2E_API_PORT || 4000);
  process.env.NODE_ENV = 'test';
  process.env.API_PORT = String(port);
  process.env.MONGODB_URI = mongod.getUri();
  process.env.REDIS_URL = '';
  process.env.AI_SERVICE_URL = mockAi.url;
  process.env.AI_SERVICE_TOKEN = 'e2e-internal-service-token-123456';
  process.env.JWT_ACCESS_SECRET = 'e2e-jwt-access-secret-minimum-32-chars';
  process.env.JWT_REFRESH_SECRET = 'e2e-jwt-refresh-secret-minimum-32-chars';
  process.env.CORS_ORIGINS = 'http://localhost:5173,http://127.0.0.1:5173';

  const { connectDatabase, disconnectDatabase } = await import('../apps/api/src/config/db.js');
  const { createApp } = await import('../apps/api/src/app.js');
  const { initSocketServer } = await import('../apps/api/src/realtime/socket.js');
  const { Membership, User } = await import('../apps/api/src/models/identity.js');
  const { AIActionRequest } = await import('../apps/api/src/models/ai.js');

  await connectDatabase(process.env.MONGODB_URI);

  const app = createApp();

  // E2E-only helper route mounted strictly in this harness (never in production apps/api/src/app.js)
  const server = http.createServer(app);
  const baseRequestHandler = server.listeners('request')[0];
  server.removeAllListeners('request');
  server.on('request', async (req, res) => {
    try {
      if (req.url === '/__e2e__/add-member' && req.method === 'POST') {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const { orgId, email, role = 'viewer', name = 'E2E Member', password = 'Password123!' } = JSON.parse(
          Buffer.concat(chunks).toString('utf8') || '{}'
        );
        if (!orgId || !email) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'orgId and email are required' }));
          return;
        }
        const bcrypt = (await import('bcryptjs')).default;
        const passwordHash = await bcrypt.hash(password, 8);
        const user = await User.create({ email: email.toLowerCase(), passwordHash, name });
        await Membership.create({ orgId, userId: user._id, role, status: 'active' });
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ userId: String(user._id), email, role }));
        return;
      }
      if (req.url?.startsWith('/__e2e__/action-status/') && req.method === 'GET') {
        const id = req.url.split('/').pop();
        const doc = await AIActionRequest.findById(id).lean();
        res.writeHead(doc ? 200 : 404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: doc?.status || null }));
        return;
      }
      return baseRequestHandler(req, res);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
  });

  initSocketServer(server);
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  console.log(`[E2E] API listening on http://127.0.0.1:${port} (mock AI: ${mockAi.url})`);

  const shutdown = async () => {
    server.close();
    mockAi.server.close();
    await disconnectDatabase().catch(() => {});
    await mongoose.disconnect().catch(() => {});
    await mongod.stop().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[E2E] Failed to boot harness:', err);
  process.exit(1);
});
