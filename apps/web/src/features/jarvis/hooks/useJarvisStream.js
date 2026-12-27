import { useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/useAuthStore';
import { useJarvisStore } from '../JarvisStore.js';
import { matchNavigationCommand } from '../navigation/navigationRegistry.js';
import { useJarvisNavigator } from '../navigation/useJarvisNavigator.js';
import { createSseParser } from '../runtime/sseParser.js';

/**
 * Streams normalized version-1 SSE events from POST /api/v1/ai/stream.
 * - Rejects late events from cancelled/superseded runs via `activeRunId`.
 * - Seeds TanStack Query on `approval.required` and stores only a lightweight
 *   `requestId` toolCall reference in Zustand.
 */
export function useJarvisStream() {
  const abortRef = useRef(null);
  const queryClient = useQueryClient();
  const accessToken = useAuthStore((s) => s.accessToken);
  const orgId = useAuthStore((s) => s.orgId);
  const activeProjectId = useAuthStore((s) => s.activeProjectId);

  const selectedAgent = useJarvisStore((s) => s.selectedAgent);
  const llmProvider = useJarvisStore((s) => s.llmProvider);
  const activeConversationId = useJarvisStore((s) => s.activeConversationId);
  const conversations = useJarvisStore((s) => s.conversations);
  const setStreaming = useJarvisStore((s) => s.setStreaming);
  const appendMessage = useJarvisStore((s) => s.appendMessage);
  const updateMessage = useJarvisStore((s) => s.updateMessage);
  const { executeNavigation } = useJarvisNavigator();

  const stop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false, null, null);
  };

  const send = async (promptText) => {
    const trimmed = String(promptText || '').trim();
    if (!trimmed) return;

    const convId = activeConversationId;
    const conv = conversations.find((c) => c.id === convId);
    const threadId = conv?.threadId || `thread_${Date.now()}`;
    const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now() + 1}`;

    // Cancel any previous in-flight stream before starting a new run
    abortRef.current?.abort();

    appendMessage(convId, {
      id: userMsgId,
      threadId,
      runId,
      role: 'user',
      content: trimmed,
      toolCalls: [],
      createdAt: new Date().toISOString(),
    });
    appendMessage(convId, {
      id: assistantMsgId,
      threadId,
      runId,
      role: 'assistant',
      content: '',
      toolCalls: [],
      events: [],
      agentTitle: null,
      provider: null,
      model: null,
      error: null,
      createdAt: new Date().toISOString(),
    });

    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true, 'Routing request...', runId);

    // Autonomous OpsPilot command router (shared governed backend tools + React Router bridge)
    const lower = trimmed.toLowerCase();
    const navMatch = matchNavigationCommand(trimmed);
    const createProjectMatch = trimmed.match(/create\s+(?:a\s+)?(?:new\s+)?project(?:\s+(?:called|named))?\s+["']?([a-zA-Z0-9][a-zA-Z0-9 _-]{1,60})["']?/i);
    const createTaskMatch = trimmed.match(/create\s+(?:a\s+)?(?:new\s+)?(task|bug|story)\s+(?:called|named|titled|:)\s*["']?([a-zA-Z0-9][a-zA-Z0-9 _:-]{1,80})["']?/i);
    const createSprintMatch = trimmed.match(/create\s+(?:a\s+)?(?:new\s+)?sprint(?:\s+(?:called|named))?\s+["']?([a-zA-Z0-9][a-zA-Z0-9 _-]{1,60})["']?/i);
    const createIncidentMatch = trimmed.match(/create\s+(?:an?\s+)?(?:new\s+)?incident(?:\s+(?:called|named|titled))?\s+["']?([a-zA-Z0-9][a-zA-Z0-9 _:-]{1,80})["']?/i);
    const createReleaseMatch = trimmed.match(/create\s+(?:a\s+)?(?:new\s+)?release(?:\s+(?:called|named|version))?\s+["']?([a-zA-Z0-9][a-zA-Z0-9._-]{0,40})["']?/i);
    const createTeamMatch = trimmed.match(/create\s+(?:a\s+)?(?:new\s+)?team(?:\s+(?:called|named))?\s+["']?([a-zA-Z0-9][a-zA-Z0-9 _-]{1,60})["']?/i);
    const wantsCoderLaunch =
      /\b(coding session|dev workforce|coder)\b/i.test(lower) &&
      /\b(launch|start|create|run|open|build|make)\b/i.test(lower);
    const repoMentionMatch = trimmed.match(/\b([a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+)\b/);
    const wantsPrInPrompt = /\b(pr|pull request|draft pr)\b/i.test(lower);
    const wantsRepos = /\b(list|show|get|what are)\b.*\brepos(itor(y|ies))?\b/.test(lower);
    const wantsRepoReport =
      (/\b(inspect|audit|review)\b/i.test(lower) && /\brepo(sitory)?\b/i.test(lower)) ||
      /\bengineering\s+report\b/i.test(lower) ||
      (/\brecent\s+engineering\s+activity\b/i.test(lower) && /\b(report|analyze|inspect|issues?)\b/i.test(lower));
    const wantsRisks = !wantsRepoReport && (/\b(risk|risks)\b/.test(lower) || (/\b(analyze|assess)\b/.test(lower) && /\b(project|bug|sprint|incident)\b/.test(lower)));
    const wantsOverview = /\b(command center|overview|summary)\b/.test(lower) && /\b(show|give|get|what)\b/.test(lower);

    if (
      wantsCoderLaunch ||
      wantsRepoReport ||
      createProjectMatch ||
      createTaskMatch ||
      createSprintMatch ||
      createIncidentMatch ||
      createReleaseMatch ||
      createTeamMatch ||
      navMatch ||
      wantsRepos ||
      wantsRisks ||
      wantsOverview
    ) {
      try {
        if (wantsRepoReport) {
          const explicitRepo =
            repoMentionMatch?.[1] ||
            trimmed.match(/\b(?:inspect|audit|review)\s+(?:my\s+)?([a-zA-Z0-9_.-]+)\s+repo(?:sitory)?\b/i)?.[1] ||
            '';
          setStreaming(
            true,
            `Inspecting live repository${explicitRepo ? ` "${explicitRepo}"` : ''}, commits, PRs, coding sessions & risks...`,
            runId
          );

          const [inspectRes, risksRes, coderRes] = await Promise.allSettled([
            api.post('/api/v1/jarvis/tools/execute', {
              toolName: 'github.inspect_repository',
              args: explicitRepo ? { repoFullName: explicitRepo } : {},
              source: 'text',
              threadId,
            }),
            api.post('/api/v1/jarvis/workflows/run', {
              workflow: 'ops.analyze_risks',
              args: {},
              source: 'text',
              threadId,
            }),
            api.post('/api/v1/jarvis/tools/execute', {
              toolName: 'coder.list_sessions',
              args: { limit: 10 },
              source: 'text',
              threadId,
            }),
          ]);

          const inspectData = inspectRes.status === 'fulfilled' ? inspectRes.value.data?.data : null;
          const inspectExec = inspectRes.status === 'fulfilled' ? inspectRes.value.data?.executionId : null;
          const risksData = risksRes.status === 'fulfilled' ? risksRes.value.data : null;
          const sessionsRaw = coderRes.status === 'fulfilled' ? coderRes.value.data?.data?.sessions || [] : [];
          const coderExec = coderRes.status === 'fulfilled' ? coderRes.value.data?.executionId : null;

          const repoName = inspectData?.repository?.fullName || explicitRepo || 'connected repository';
          const repoSessions = inspectData?.found
            ? sessionsRaw.filter((s) => String(s.repoFullName || '').toLowerCase() === repoName.toLowerCase())
            : sessionsRaw;
          const failedSessions = repoSessions.filter((s) => s.status === 'failed' || s.status === 'policy_blocked');
          const openedPrSessions = repoSessions.filter((s) => s.status === 'pr_opened');

          const lines = [`**Prioritized Live Engineering Report — ${repoName}**\n`];

          if (inspectData?.found) {
            const r = inspectData.repository;
            const c = inspectData.counts;
            lines.push(
              `**1. Repository Snapshot**`,
              `- Default branch: \`${r.defaultBranch}\` • Language: \`${r.language || 'n/a'}\` • Open GitHub issues: **${r.openIssuesCount}** • Last synced: \`${r.lastSyncedAt || 'unknown'}\``,
              `- Recent commits: **${c.commits}** • Pull requests: **${c.pullRequests}** (open: **${c.openPullRequests}**, failing checks: **${c.failingChecksPrs}**)`,
              `- Webhook deliveries: **${c.recentWebhookEvents}** (failed: **${c.failedWebhookEvents}**)\n`
            );
          } else {
            lines.push(
              `**1. Repository Snapshot**`,
              `- Could not locate \`${explicitRepo || 'default'}\` in connected repositories.${inspectData?.availableRepositories?.length ? ` Available: ${inspectData.availableRepositories.map((x) => `\`${x}\``).join(', ')}` : ''}\n`
            );
          }

          lines.push(`**2. Recent Engineering Activity**`);
          if (inspectData?.commits?.length) {
            inspectData.commits.slice(0, 5).forEach((cm) => {
              lines.push(`- Commit \`${cm.sha}\` on \`${cm.branch}\` by **${cm.authorName}**: ${cm.message}`);
            });
          } else {
            lines.push(`- No persisted commits found yet for \`${repoName}\`.`);
          }
          if (inspectData?.pullRequests?.length) {
            inspectData.pullRequests.slice(0, 5).forEach((pr) => {
              lines.push(`- PR **#${pr.number}** [${pr.state}${pr.draft ? ', draft' : ''}]: ${pr.title} (checks: \`${pr.checksStatus}\`)`);
            });
          } else {
            lines.push(`- No pull requests synced yet for \`${repoName}\`.`);
          }
          lines.push(`- Dev Workforce sessions: **${repoSessions.length}** total (**${openedPrSessions.length}** PR opened, **${failedSessions.length}** failed/policy-blocked)`);
          repoSessions.slice(0, 4).forEach((s) => {
            lines.push(`  - \`${s.status}\` — ${String(s.taskPrompt || '').slice(0, 80)}${s.pullRequestNumber ? ` (PR #${s.pullRequestNumber})` : ''}`);
          });
          lines.push('');

          const findings = [];
          if (inspectData?.counts?.failedWebhookEvents > 0) {
            findings.push(`**[P1]** ${inspectData.counts.failedWebhookEvents} failed GitHub webhook delivery event(s) detected.`);
          }
          if (inspectData?.counts?.failingChecksPrs > 0) {
            findings.push(`**[P1]** ${inspectData.counts.failingChecksPrs} pull request(s) have failing checks.`);
          }
          (risksData?.topRisks || []).forEach((rk) => {
            findings.push(`**[${String(rk.severity).toUpperCase()}]** ${rk.title}${rk.recordRefs?.length ? ` (refs: ${rk.recordRefs.map((x) => `\`${x}\``).join(', ')})` : ''}`);
          });
          if (failedSessions.length > 0) {
            findings.push(`**[P2]** ${failedSessions.length} Dev Workforce session(s) failed or were policy-blocked — review error messages and retry/clean up.`);
          }
          if (inspectData?.counts?.openPullRequests > 0) {
            findings.push(`**[P3]** ${inspectData.counts.openPullRequests} open pull request(s) awaiting review or merge.`);
          }

          lines.push(`**3. Prioritized Issues & Operational Risks**`);
          if (findings.length === 0) {
            lines.push(`- No active P1/P2 failures, open incidents, or failing PR checks found in live records.`);
          } else {
            findings.slice(0, 6).forEach((f, idx) => lines.push(`${idx + 1}. ${f}`));
          }

          const evParts = [];
          if (inspectExec) evParts.push(`\`github.inspect_repository:${String(inspectExec).slice(-6)}\``);
          (risksData?.evidence || []).forEach((e) => evParts.push(`\`${e.toolName}:${String(e.executionId || '').slice(-6)}\``));
          if (coderExec) evParts.push(`\`coder.list_sessions:${String(coderExec).slice(-6)}\``);
          lines.push('', `_Evidence: ${evParts.join(', ') || 'none'} • provenance \`mongodb\`_`);

          updateMessage(convId, assistantMsgId, (m) => ({
            ...m,
            agentTitle: 'Engineering Intelligence Reporter',
            provider: 'opspilot',
            model: 'tool-dispatcher',
            content: lines.join('\n'),
          }));
          return;
        }
        if (wantsCoderLaunch) {
          let repoFullName = repoMentionMatch?.[1] || '';
          if (!repoFullName) {
            const reposRes = await api.get('/api/v1/github/repositories');
            repoFullName = reposRes?.data?.[0]?.fullName || '';
          }
          if (!repoFullName) {
            updateMessage(convId, assistantMsgId, (m) => ({
              ...m,
              agentTitle: 'Developer Workforce Orchestrator',
              content: 'No connected GitHub repository found. Connect and sync a repository in **GitHub Intel** (`/github`) first.',
            }));
            return;
          }

          // 1. Navigate to Dev Workforce autonomously if requested or helpful
          setStreaming(true, 'Opening Dev Workforce (/coder)...', runId);
          const navRes = await api.post('/api/v1/jarvis/tools/execute', {
            toolName: 'nav.open_route',
            args: { route: '/coder' },
            source: 'text',
            threadId,
          });
          executeNavigation(navRes.data?.data?.navigationIntent);

          // 2. Launch coding session (and queue HITL Draft PR if requested)
          setStreaming(true, `Generating code & running SOC 2 gate for ${repoFullName}...`, runId);
          const res = await api.post('/api/v1/jarvis/tools/execute', {
            toolName: 'coder.launch_session',
            args: {
              repoFullName,
              taskPrompt: trimmed,
              llmProvider: llmProvider || 'gemini',
              requestPr: wantsPrInPrompt,
              draft: true,
            },
            source: 'text',
            threadId,
          });
          const s = res.data?.data || {};
          const execId = res.data?.executionId || 'n/a';
          void queryClient.invalidateQueries({ queryKey: ['coder', 'sessions'] });
          void queryClient.invalidateQueries({ queryKey: ['ai'] });
          void queryClient.invalidateQueries({ queryKey: ['approvals'] });

          const fileList = (s.files || []).map((f) => `\`${f.filePath}\` (${f.action})`).join(', ') || 'none';
          const approvalNote = s.approvalActionId
            ? `\n- **HITL Draft PR Gate:** Queued (\`${s.approvalActionId}\`, status: \`${s.approvalStatus}\`) — click **Approve & Open PR** in Dev Workforce or AI Approvals to push and open the Draft PR on GitHub.`
            : '';
          updateMessage(convId, assistantMsgId, (m) => ({
            ...m,
            agentTitle: 'Developer Workforce Orchestrator',
            provider: 'opspilot',
            model: s.model || 'tool-dispatcher',
            content:
              `Navigated to **Dev Workforce** (\`/coder\`) and launched a coding session on **${s.repoFullName}**.\n\n` +
              `- **Branch:** \`${s.branchName}\`\n` +
              `- **Status:** \`${s.status}\`\n` +
              `- **Generated Files (${s.filesCount ?? 0}):** ${fileList}\n` +
              `- **SOC 2 CC6.8 Policy Gate:** \`${s.policyPassed ? 'Passed' : 'Blocked'}\` (\`sha256:${String(s.policyDigest || '').slice(0, 12)}\`)` +
              approvalNote +
              `\n\n_Evidence: \`nav.open_route\` + \`coder.launch_session\` • execution \`${execId}\` • provenance \`mongodb+ai-service\`_`,
          }));
          return;
        }
        if (createProjectMatch) {
          const name = createProjectMatch[1].trim().replace(/[.!?]+$/, '');
          setStreaming(true, `Creating project "${name}"...`, runId);
          const res = await api.post('/api/v1/jarvis/tools/execute', {
            toolName: 'project.create',
            args: { name },
            source: 'text',
            threadId,
          });
          const p = res.data?.data || {};
          const execId = res.data?.executionId || 'n/a';
          void queryClient.invalidateQueries({ queryKey: ['projects'] });
          void queryClient.invalidateQueries({ queryKey: ['workspaces'] });
          if (p.projectId || p.id) {
            useAuthStore.getState().setActiveProjectId(String(p.projectId || p.id));
          }
          updateMessage(convId, assistantMsgId, (m) => ({
            ...m,
            agentTitle: 'Projects Executor',
            provider: 'opspilot',
            model: 'tool-dispatcher',
            content:
              `Created project **${p.name}** (\`${p.key}\`) in workspace **${p.workspaceName || 'Default Workspace'}**.\n\n` +
              `_Evidence: \`project.create\` • execution \`${execId}\` • provenance \`mongodb\`_`,
          }));
          return;
        }

        if (createTaskMatch) {
          const type = createTaskMatch[1].toLowerCase();
          const title = createTaskMatch[2].trim().replace(/[.!?]+$/, '');
          setStreaming(true, `Creating ${type} "${title}"...`, runId);
          const res = await api.post('/api/v1/jarvis/tools/execute', {
            toolName: 'workitem.create_direct',
            args: { title, type },
            source: 'text',
            threadId,
          });
          const it = res.data?.data || {};
          const execId = res.data?.executionId || 'n/a';
          void queryClient.invalidateQueries({ queryKey: ['work-items'] });
          void queryClient.invalidateQueries({ queryKey: ['projects'] });
          void queryClient.invalidateQueries({ queryKey: ['sprints'] });
          void queryClient.invalidateQueries({ queryKey: ['ops', 'analytics'] });
          void queryClient.invalidateQueries({ queryKey: ['predictions'] });
          if (it.projectId) {
            useAuthStore.getState().setActiveProjectId(String(it.projectId));
          }
          updateMessage(convId, assistantMsgId, (m) => ({
            ...m,
            agentTitle: 'Engineering Executor',
            provider: 'opspilot',
            model: 'tool-dispatcher',
            content:
              `Created ${it.type} **${it.issueKey}: ${it.title}** in **${it.projectName}**.\n\n` +
              `_Evidence: \`workitem.create_direct\` • execution \`${execId}\` • provenance \`mongodb\`_`,
          }));
          return;
        }

        if (createSprintMatch) {
          const name = createSprintMatch[1].trim().replace(/[.!?]+$/, '');
          setStreaming(true, `Creating sprint "${name}"...`, runId);
          const res = await api.post('/api/v1/jarvis/tools/execute', {
            toolName: 'sprint.create',
            args: { name },
            source: 'text',
            threadId,
          });
          const s = res.data?.data || {};
          const execId = res.data?.executionId || 'n/a';
          void queryClient.invalidateQueries({ queryKey: ['sprints'] });
          void queryClient.invalidateQueries({ queryKey: ['projects'] });
          void queryClient.invalidateQueries({ queryKey: ['predictions'] });
          if (s.projectId) {
            useAuthStore.getState().setActiveProjectId(String(s.projectId));
          }
          updateMessage(convId, assistantMsgId, (m) => ({
            ...m,
            agentTitle: 'Sprints Executor',
            provider: 'opspilot',
            model: 'tool-dispatcher',
            content:
              `Created sprint **${s.name}** (${s.status}) in **${s.projectName}**.\n\n` +
              `_Evidence: \`sprint.create\` • execution \`${execId}\` • provenance \`mongodb\`_`,
          }));
          return;
        }

        if (createIncidentMatch) {
          const title = createIncidentMatch[1].trim().replace(/[.!?]+$/, '');
          setStreaming(true, `Logging incident "${title}"...`, runId);
          const res = await api.post('/api/v1/jarvis/tools/execute', {
            toolName: 'incident.create',
            args: { title },
            source: 'text',
            threadId,
          });
          const inc = res.data?.data || {};
          const execId = res.data?.executionId || 'n/a';
          void queryClient.invalidateQueries({ queryKey: ['ops', 'incidents'] });
          void queryClient.invalidateQueries({ queryKey: ['incidents'] });
          void queryClient.invalidateQueries({ queryKey: ['ops', 'analytics'] });
          updateMessage(convId, assistantMsgId, (m) => ({
            ...m,
            agentTitle: 'SRE Executor',
            provider: 'opspilot',
            model: 'tool-dispatcher',
            content:
              `Logged incident **${inc.title}** (\`${inc.severity}\`, status: \`${inc.status}\`).\n\n` +
              `_Evidence: \`incident.create\` • execution \`${execId}\` • provenance \`mongodb\`_`,
          }));
          return;
        }

        if (createReleaseMatch) {
          const version = createReleaseMatch[1].trim().replace(/[.!?]+$/, '');
          setStreaming(true, `Creating release "${version}"...`, runId);
          const res = await api.post('/api/v1/jarvis/tools/execute', {
            toolName: 'release.create',
            args: { version },
            source: 'text',
            threadId,
          });
          const rel = res.data?.data || {};
          const execId = res.data?.executionId || 'n/a';
          void queryClient.invalidateQueries({ queryKey: ['ops', 'releases'] });
          void queryClient.invalidateQueries({ queryKey: ['ops', 'analytics'] });
          updateMessage(convId, assistantMsgId, (m) => ({
            ...m,
            agentTitle: 'Releases Executor',
            provider: 'opspilot',
            model: 'tool-dispatcher',
            content:
              `Created release **${rel.version}** (\`${rel.environment}\`, status: \`${rel.status}\`).\n\n` +
              `_Evidence: \`release.create\` • execution \`${execId}\` • provenance \`mongodb\`_`,
          }));
          return;
        }

        if (createTeamMatch) {
          const name = createTeamMatch[1].trim().replace(/[.!?]+$/, '');
          setStreaming(true, `Creating team "${name}"...`, runId);
          const res = await api.post('/api/v1/jarvis/tools/execute', {
            toolName: 'team.create',
            args: { name },
            source: 'text',
            threadId,
          });
          const t = res.data?.data || {};
          const execId = res.data?.executionId || 'n/a';
          void queryClient.invalidateQueries({ queryKey: ['members'] });
          updateMessage(convId, assistantMsgId, (m) => ({
            ...m,
            agentTitle: 'Team Executor',
            provider: 'opspilot',
            model: 'tool-dispatcher',
            content:
              `Created team **${t.name}**.\n\n` +
              `_Evidence: \`team.create\` • execution \`${execId}\` • provenance \`mongodb\`_`,
          }));
          return;
        }

        if (wantsRisks) {
          setStreaming(true, 'Analyzing live projects, bugs, sprints, and incidents...', runId);
          const res = await api.post('/api/v1/jarvis/workflows/run', {
            workflow: 'ops.analyze_risks',
            args: {},
            source: 'text',
            threadId,
          });
          const wf = res.data;
          const counts = wf.counts || {};
          const riskLines =
            (wf.topRisks || []).length === 0
              ? ['- No active incidents, unresolved bugs, or sprint risks found in current organization records.']
              : wf.topRisks.map(
                  (r) =>
                    `${r.rank}. **[${String(r.severity).toUpperCase()}]** ${r.title}${r.recordRefs?.length ? ` (refs: ${r.recordRefs.map((x) => `\`${x}\``).join(', ')})` : ''}`
                );
          const evLine = (wf.evidence || []).map((e) => `\`${e.toolName}:${e.executionId?.slice(-6)}\``).join(', ');
          updateMessage(convId, assistantMsgId, (m) => ({
            ...m,
            agentTitle: 'Operations Risk Analyst',
            provider: 'opspilot',
            model: 'workflow-engine',
            content:
              `**Live Operational Risk Analysis** (\`${wf.status}\`)\n\n` +
              `- Active projects: **${counts.activeProjects ?? 0}**\n` +
              `- Unresolved bugs: **${counts.unresolvedBugs ?? 0}** (high/critical: **${counts.highOrCriticalBugs ?? 0}**)\n` +
              `- Active sprints: **${counts.activeSprints ?? 0}**\n` +
              `- Open incidents: **${counts.openIncidents ?? 0}**\n\n` +
              `**Top Evidence-Backed Risks**\n${riskLines.join('\n')}\n\n` +
              `_Evidence: ${evLine || 'none'}_`,
          }));
          return;
        }

        if (wantsRepos) {
          setStreaming(true, 'Querying connected GitHub repositories...', runId);
          const res = await api.post('/api/v1/jarvis/tools/execute', {
            toolName: 'github.list_repositories',
            args: {},
            source: 'text',
            threadId,
          });
          const repos = res.data?.data?.repositories || [];
          const execId = res.data?.executionId || 'n/a';
          const lines =
            repos.length === 0
              ? ['No GitHub repositories are currently connected to this organization.']
              : repos.map(
                  (r) =>
                    `- **${r.fullName}** (${r.defaultBranch || 'unknown'}) — sync: \`${r.syncState}\`, last synced: \`${r.lastSyncedAt || 'unknown'}\``
                );
          updateMessage(convId, assistantMsgId, (m) => ({
            ...m,
            agentTitle: 'GitHub Intelligence',
            provider: 'opspilot',
            model: 'tool-dispatcher',
            content: `**Connected GitHub Repositories (${repos.length})**\n\n${lines.join('\n')}\n\n_Evidence: \`github.list_repositories\` • execution \`${execId}\` • provenance \`mongodb\`_`,
          }));
          return;
        }

        if (navMatch) {
          setStreaming(true, `Navigating to ${navMatch.label}...`, runId);
          const res = await api.post('/api/v1/jarvis/tools/execute', {
            toolName: 'nav.open_route',
            args: { route: navMatch.route },
            source: 'text',
            threadId,
          });
          const outcome = executeNavigation(res.data?.data?.navigationIntent);
          const execId = res.data?.executionId || 'n/a';
          updateMessage(convId, assistantMsgId, (m) => ({
            ...m,
            agentTitle: 'JARVIS Navigator',
            provider: 'opspilot',
            model: 'tool-dispatcher',
            content: outcome.ok
              ? `Opened **${outcome.label}** (\`${outcome.target}\`).\n\n_Evidence: \`nav.open_route\` • execution \`${execId}\` • provenance \`router-intent\`_`
              : `Navigation rejected: ${outcome.reason}`,
          }));
          return;
        }

        if (wantsOverview) {
          setStreaming(true, 'Querying Command Center overview...', runId);
          const res = await api.post('/api/v1/jarvis/tools/execute', {
            toolName: 'command.get_overview',
            args: {},
            source: 'text',
            threadId,
          });
          const d = res.data?.data || {};
          const execId = res.data?.executionId || 'n/a';
          updateMessage(convId, assistantMsgId, (m) => ({
            ...m,
            agentTitle: 'Command Center',
            provider: 'opspilot',
            model: 'tool-dispatcher',
            content:
              `**Organization Overview**\n\n` +
              `- Projects: **${d.projects ?? 0}**\n- Open work items: **${d.openItems ?? 0}** (bugs: **${d.unresolvedBugs ?? 0}**)\n` +
              `- Repositories: **${d.repos ?? 0}** (open PRs: **${d.openPrs ?? 0}**)\n` +
              `- Open incidents: **${d.openIncidents ?? 0}**\n- Pending approvals: **${d.pendingApprovals ?? 0}**\n\n` +
              `_Evidence: \`command.get_overview\` • execution \`${execId}\` • provenance \`mongodb\`_`,
          }));
          return;
        }
      } catch (err) {
        updateMessage(convId, assistantMsgId, (m) => ({
          ...m,
          error: err?.message || 'Autonomous tool execution failed',
        }));
        return;
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setStreaming(false, null, null);
        }
      }
    }

    const isStale = (envelope) => {
      const currentActiveRun = useJarvisStore.getState().activeRunId;
      if (currentActiveRun !== runId) return true;
      if (envelope?.runId && envelope.runId !== runId) return true;
      return false;
    };

    const parser = createSseParser(({ event, data: envelope }) => {
      if (isStale(envelope)) return;
      const type = envelope?.type || event;
      const payload = envelope?.data || {};

      if (type === 'agent.status') {
        setStreaming(true, payload.message || `${payload.agentTitle || payload.node || 'Agent'} working...`, runId);
        if (payload.events || payload.agentTitle || payload.selectedAgent) {
          updateMessage(convId, assistantMsgId, (m) => ({
            ...m,
            events: payload.events || m.events,
            agentTitle: payload.agentTitle || payload.selectedAgent || m.agentTitle,
          }));
        }
      } else if (type === 'message.delta') {
        updateMessage(convId, assistantMsgId, (m) => ({
          ...m,
          content: (m.content || '') + (payload.delta || ''),
        }));
      } else if (type === 'approval.required') {
        const reqId = payload.requestId || payload.action?._id;
        if (payload.action && reqId) {
          queryClient.setQueryData(['approval', reqId], { data: payload.action });
        }
        void queryClient.invalidateQueries({ queryKey: ['approvals', orgId] });
        void queryClient.invalidateQueries({ queryKey: ['ai'] });

        if (reqId) {
          updateMessage(convId, assistantMsgId, (m) => {
            const exists = (m.toolCalls || []).some((tc) => tc.args?.requestId === reqId);
            if (exists) return m;
            return {
              ...m,
              toolCalls: [
                ...(m.toolCalls || []),
                {
                  toolCallId: payload.toolCallId || `tc_${reqId}`,
                  toolName: 'request_human_approval',
                  args: {
                    requestId: reqId,
                    actionType: payload.actionType || payload.action?.actionType,
                    summary: payload.summary || payload.action?.title,
                    riskLevel: payload.riskLevel || payload.action?.riskLevel,
                    targetResource: payload.targetResource || payload.action?.targetResource,
                    payloadVersion: payload.payloadVersion ?? payload.action?.payloadVersion ?? 1,
                  },
                  result: null,
                  status: 'awaiting_approval',
                },
              ],
            };
          });
        }
      } else if (type === 'run.interrupted') {
        setStreaming(true, 'Paused awaiting human approval...', runId);
      } else if (type === 'run.completed') {
        updateMessage(convId, assistantMsgId, (m) => ({
          ...m,
          provider: payload.provider || null,
          model: payload.model || null,
          agentTitle: payload.agentTitle || m.agentTitle,
          events: payload.events || m.events,
          toolResults: payload.toolResults || m.toolResults || [],
          evidence: payload.evidence || m.evidence || [],
          replanningCount: payload.replanningCount ?? m.replanningCount ?? 0,
        }));
        void queryClient.invalidateQueries({ queryKey: ['ai'] });
      } else if (type === 'run.failed') {
        updateMessage(convId, assistantMsgId, (m) => ({
          ...m,
          error: payload.message || 'AI execution failed',
        }));
      }
    });

    try {
      const res = await apiFetch('/api/v1/ai/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          ...(orgId ? { 'x-org-id': orgId } : {}),
        },
        body: JSON.stringify({
          threadId,
          runId,
          messageId: assistantMsgId,
          prompt: trimmed,
          requestedAgent: selectedAgent || null,
          llmProvider,
          projectId: activeProjectId || null,
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        throw new Error(`Streaming request failed (HTTP ${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        parser.feed(decoder.decode(value, { stream: true }));
      }
      parser.flush();
    } catch (err) {
      if (err.name === 'AbortError') {
        updateMessage(convId, assistantMsgId, (m) => ({
          ...m,
          content: m.content || '_Generation stopped._',
        }));
      } else {
        updateMessage(convId, assistantMsgId, (m) => ({
          ...m,
          error: err.message || 'Unable to reach AI Service',
        }));
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setStreaming(false, null, null);
      }
    }
  };

  return { send, stop };
}
