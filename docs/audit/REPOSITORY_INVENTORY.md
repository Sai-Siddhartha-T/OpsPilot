# Repository inventory

Baseline branch: `main` at `c1e7b1818191a79fc30734053dcb1ae12c0083dd`. Configured origin main reference: `c1e7b1818191a79fc30734053dcb1ae12c0083dd`.
Worktree status at inventory time: `?? docs/audit/`.

Tracked files: **402**. Inventoried text files: **380**. Binary assets: **22**. Sensitive paths omitted from this report: **0**.

This is a path and metadata inventory. It does not claim every tracked text file has received line-by-line review. The audit report records the files and code paths actually reviewed.

## Counts by top-level directory

| Directory | Files |
| --- | ---: |
| `.github` | 2 |
| `[root]` | 9 |
| `apps` | 275 |
| `docs` | 84 |
| `e2e` | 6 |
| `examples` | 2 |
| `infra` | 9 |
| `packages` | 7 |
| `scripts` | 8 |

## Text and configuration counts

| Extension | Files |
| --- | ---: |
| `.ai` | 1 |
| `.api` | 1 |
| `.conf` | 2 |
| `.css` | 1 |
| `.html` | 1 |
| `.example` | 1 |
| `.js` | 168 |
| `.json` | 18 |
| `.jsx` | 56 |
| `.md` | 60 |
| `.mjs` | 3 |
| `.py` | 55 |
| `.sandbox-worker` | 1 |
| `.ts` | 3 |
| `.txt` | 2 |
| `.web` | 1 |
| `.yml` | 5 |
| `[no extension]` | 1 |

## Text file sizes and line counts

| Path | Bytes | Lines |
| --- | ---: | ---: |
| `.env.example` | 1647 | 54 |
| `.github/workflows/ci.yml` | 1928 | 72 |
| `.github/workflows/nightly-live-evals.yml` | 865 | 32 |
| `.gitignore` | 2106 | 133 |
| `AGENTS.md` | 2650 | 28 |
| `apps/ai-service/app/__init__.py` | 2 | 1 |
| `apps/ai-service/app/agents/__init__.py` | 2 | 1 |
| `apps/ai-service/app/agents/coder_graph.py` | 16854 | 436 |
| `apps/ai-service/app/agents/graph.py` | 37828 | 867 |
| `apps/ai-service/app/agents/memory.py` | 9088 | 258 |
| `apps/ai-service/app/agents/mongo_checkpointer.py` | 10758 | 295 |
| `apps/ai-service/app/agents/node_tools.py` | 2837 | 86 |
| `apps/ai-service/app/agents/permissions.py` | 1765 | 35 |
| `apps/ai-service/app/agents/sse_normalizer.py` | 1247 | 47 |
| `apps/ai-service/app/config.py` | 2758 | 74 |
| `apps/ai-service/app/db.py` | 2033 | 64 |
| `apps/ai-service/app/deps.py` | 665 | 15 |
| `apps/ai-service/app/main.py` | 2758 | 79 |
| `apps/ai-service/app/ml/__init__.py` | 2 | 1 |
| `apps/ai-service/app/ml/pipeline.py` | 8022 | 232 |
| `apps/ai-service/app/observability/__init__.py` | 2 | 1 |
| `apps/ai-service/app/observability/tracing.py` | 4278 | 136 |
| `apps/ai-service/app/prompts/voice.py` | 19345 | 309 |
| `apps/ai-service/app/providers/__init__.py` | 2 | 1 |
| `apps/ai-service/app/providers/factory.py` | 26518 | 791 |
| `apps/ai-service/app/providers/gemini_sdk.py` | 9993 | 284 |
| `apps/ai-service/app/rag/__init__.py` | 2 | 1 |
| `apps/ai-service/app/rag/chunker.py` | 2201 | 64 |
| `apps/ai-service/app/rag/store.py` | 3094 | 106 |
| `apps/ai-service/app/routes/__init__.py` | 55 | 1 |
| `apps/ai-service/app/routes/agents.py` | 22219 | 510 |
| `apps/ai-service/app/routes/brain.py` | 6533 | 186 |
| `apps/ai-service/app/routes/coder.py` | 3185 | 79 |
| `apps/ai-service/app/routes/health.py` | 1961 | 49 |
| `apps/ai-service/app/routes/ml.py` | 1997 | 56 |
| `apps/ai-service/app/routes/voice.py` | 4369 | 122 |
| `apps/ai-service/evals/golden_dataset_v1.json` | 5091 | 114 |
| `apps/ai-service/evals/ml_eval_dataset_v1.json` | 5550 | 132 |
| `apps/ai-service/evals/multi_agent_scenarios_v1.json` | 5959 | 30 |
| `apps/ai-service/evals/run_evals.py` | 7030 | 192 |
| `apps/ai-service/evals/run_live_evals.py` | 9153 | 235 |
| `apps/ai-service/evals/run_ml_evals.py` | 5359 | 162 |
| `apps/ai-service/evals/run_multi_agent_benchmarks.py` | 6788 | 197 |
| `apps/ai-service/requirements-dev.txt` | 34 | 2 |
| `apps/ai-service/requirements.txt` | 265 | 12 |
| `apps/ai-service/tests/test_agent_tools.py` | 6715 | 194 |
| `apps/ai-service/tests/test_ai_upgrades.py` | 7712 | 190 |
| `apps/ai-service/tests/test_collaboration_summary.py` | 2868 | 72 |
| `apps/ai-service/tests/test_config_production.py` | 919 | 32 |
| `apps/ai-service/tests/test_durability.py` | 4120 | 115 |
| `apps/ai-service/tests/test_gemini_models.py` | 2115 | 55 |
| `apps/ai-service/tests/test_hardening_20files.py` | 7159 | 173 |
| `apps/ai-service/tests/test_memory_relevance.py` | 1500 | 38 |
| `apps/ai-service/tests/test_ml_evals.py` | 672 | 21 |
| `apps/ai-service/tests/test_multi_agent_benchmarks.py` | 885 | 22 |
| `apps/ai-service/tests/test_ollama_config.py` | 636 | 15 |
| `apps/ai-service/tests/test_phase10.py` | 1823 | 44 |
| `apps/ai-service/tests/test_phase11.py` | 1995 | 65 |
| `apps/ai-service/tests/test_phase4.py` | 1797 | 53 |
| `apps/ai-service/tests/test_phase5.py` | 1538 | 37 |
| `apps/ai-service/tests/test_phase9.py` | 530 | 21 |
| `apps/ai-service/tests/test_security_phase15.py` | 1191 | 29 |
| `apps/ai-service/tests/test_sse_checkpoint.py` | 2359 | 69 |
| `apps/ai-service/tests/test_stage3.py` | 1170 | 30 |
| `apps/ai-service/tests/test_voice_token.py` | 4077 | 91 |
| `apps/api/jsconfig.json` | 154 | 8 |
| `apps/api/package.json` | 1278 | 43 |
| `apps/api/src/ai.hitl.test.js` | 3445 | 97 |
| `apps/api/src/ai.test.js` | 3453 | 92 |
| `apps/api/src/api.test.js` | 4471 | 97 |
| `apps/api/src/app.js` | 3982 | 96 |
| `apps/api/src/clientIp.test.js` | 2370 | 64 |
| `apps/api/src/coder.e2e.test.js` | 4627 | 116 |
| `apps/api/src/coder.policy.test.js` | 6992 | 180 |
| `apps/api/src/coder.test.js` | 3332 | 85 |
| `apps/api/src/config/db.js` | 1466 | 56 |
| `apps/api/src/config/env.js` | 3725 | 89 |
| `apps/api/src/config/logger.js` | 787 | 27 |
| `apps/api/src/engineeringEvidence.test.js` | 2257 | 41 |
| `apps/api/src/enterprise.identity.test.js` | 9190 | 231 |
| `apps/api/src/enterprise.test.js` | 3314 | 83 |
| `apps/api/src/github.install.test.js` | 9585 | 220 |
| `apps/api/src/github.multitenant.test.js` | 4901 | 123 |
| `apps/api/src/github.test.js` | 5184 | 116 |
| `apps/api/src/github.webhook.hardening.test.js` | 4410 | 114 |
| `apps/api/src/internalAgent.test.js` | 3194 | 69 |
| `apps/api/src/jarvis.actions.test.js` | 6495 | 146 |
| `apps/api/src/jarvis.autonomous.test.js` | 5882 | 136 |
| `apps/api/src/jarvis.foundation.test.js` | 8014 | 205 |
| `apps/api/src/jarvis.hardening.test.js` | 6940 | 167 |
| `apps/api/src/jarvis.modules.test.js` | 6654 | 176 |
| `apps/api/src/jarvis.phase9.test.js` | 6301 | 160 |
| `apps/api/src/jarvis.repoReport.test.js` | 6279 | 167 |
| `apps/api/src/jarvis.workflows.test.js` | 5748 | 157 |
| `apps/api/src/jarvis/actionTools.js` | 41071 | 1032 |
| `apps/api/src/jarvis/insights.js` | 2546 | 89 |
| `apps/api/src/jarvis/moduleTools.js` | 30628 | 805 |
| `apps/api/src/jarvis/planner.js` | 6255 | 150 |
| `apps/api/src/jarvis/toolDispatcher.js` | 15213 | 419 |
| `apps/api/src/jarvis/toolRegistry.js` | 13623 | 412 |
| `apps/api/src/jarvis/workflows.js` | 14983 | 412 |
| `apps/api/src/mcp.test.js` | 5605 | 133 |
| `apps/api/src/middleware/apiKeyAuth.js` | 1540 | 42 |
| `apps/api/src/middleware/auth.js` | 2296 | 73 |
| `apps/api/src/middleware/clientIp.js` | 2678 | 79 |
| `apps/api/src/middleware/errorHandler.js` | 1774 | 58 |
| `apps/api/src/middleware/metrics.js` | 1657 | 41 |
| `apps/api/src/middleware/requestId.js` | 298 | 8 |
| `apps/api/src/middleware/tracing.js` | 2241 | 64 |
| `apps/api/src/middleware/validate.js` | 274 | 11 |
| `apps/api/src/models.architecture.test.js` | 5900 | 156 |
| `apps/api/src/models/ai.js` | 3234 | 79 |
| `apps/api/src/models/brain.js` | 994 | 25 |
| `apps/api/src/models/codingSession.js` | 3396 | 88 |
| `apps/api/src/models/engineering.js` | 4477 | 74 |
| `apps/api/src/models/enterprise.js` | 3132 | 71 |
| `apps/api/src/models/github.js` | 5939 | 111 |
| `apps/api/src/models/identity.js` | 4491 | 82 |
| `apps/api/src/models/ops.js` | 2849 | 73 |
| `apps/api/src/models/proceduralPolicy.js` | 1655 | 37 |
| `apps/api/src/models/sandboxJob.js` | 2187 | 49 |
| `apps/api/src/models/sandboxWorker.js` | 1142 | 34 |
| `apps/api/src/models/scim.js` | 2045 | 52 |
| `apps/api/src/models/sre.js` | 1593 | 34 |
| `apps/api/src/models/toolExecution.js` | 1892 | 41 |
| `apps/api/src/models/traceSpan.js` | 1088 | 26 |
| `apps/api/src/models/workflowRun.js` | 1455 | 35 |
| `apps/api/src/models/workflows.js` | 2527 | 67 |
| `apps/api/src/ops.test.js` | 4679 | 115 |
| `apps/api/src/p0.remediation.test.js` | 4774 | 111 |
| `apps/api/src/procedural.test.js` | 4729 | 118 |
| `apps/api/src/queues/githubQueue.js` | 18165 | 379 |
| `apps/api/src/realtime/socket.js` | 5884 | 190 |
| `apps/api/src/reliability.benchmark.test.js` | 8177 | 233 |
| `apps/api/src/remediation.p0p1.test.js` | 12901 | 334 |
| `apps/api/src/routes/ai.js` | 47993 | 1161 |
| `apps/api/src/routes/auth.js` | 9566 | 290 |
| `apps/api/src/routes/brain.js` | 6450 | 191 |
| `apps/api/src/routes/coder.js` | 16204 | 439 |
| `apps/api/src/routes/engineering.js` | 14498 | 362 |
| `apps/api/src/routes/enterprise.js` | 13551 | 390 |
| `apps/api/src/routes/github.js` | 22395 | 551 |
| `apps/api/src/routes/health.js` | 1246 | 32 |
| `apps/api/src/routes/internalAgent.js` | 2815 | 78 |
| `apps/api/src/routes/jarvis.js` | 6079 | 202 |
| `apps/api/src/routes/mcp.js` | 5079 | 166 |
| `apps/api/src/routes/ops.js` | 9098 | 281 |
| `apps/api/src/routes/orgs.js` | 4796 | 131 |
| `apps/api/src/routes/predictions.js` | 3441 | 85 |
| `apps/api/src/routes/sandbox.js` | 13955 | 397 |
| `apps/api/src/routes/scim.js` | 14547 | 418 |
| `apps/api/src/routes/sre.js` | 12000 | 348 |
| `apps/api/src/routes/sso.js` | 4472 | 126 |
| `apps/api/src/routes/voice.js` | 7295 | 198 |
| `apps/api/src/routes/workflows.js` | 10411 | 309 |
| `apps/api/src/sandbox.contract.test.js` | 3063 | 88 |
| `apps/api/src/sandbox.runner.test.js` | 6971 | 188 |
| `apps/api/src/sandbox.worker.e2e.test.js` | 6304 | 157 |
| `apps/api/src/security.stage5.test.js` | 4868 | 106 |
| `apps/api/src/server.js` | 3025 | 92 |
| `apps/api/src/services/audit.js` | 303 | 10 |
| `apps/api/src/services/coderPolicy.js` | 4313 | 125 |
| `apps/api/src/services/coderRunner.js` | 4788 | 125 |
| `apps/api/src/services/engineeringEvidence.js` | 8236 | 163 |
| `apps/api/src/services/github.js` | 17120 | 425 |
| `apps/api/src/services/githubActions.js` | 1289 | 38 |
| `apps/api/src/services/recordVerification.js` | 1575 | 37 |
| `apps/api/src/services/repoTools.js` | 10943 | 308 |
| `apps/api/src/services/sandbox.js` | 2722 | 110 |
| `apps/api/src/services/sandboxQueue.js` | 3685 | 125 |
| `apps/api/src/services/sandboxStream.js` | 1651 | 50 |
| `apps/api/src/socket.adapter.test.js` | 3037 | 85 |
| `apps/api/src/sre.proactive.test.js` | 4505 | 104 |
| `apps/api/src/sre.test.js` | 4062 | 99 |
| `apps/api/src/test/fixtures.js` | 1515 | 43 |
| `apps/api/src/test/mongoHelper.js` | 1504 | 43 |
| `apps/api/src/toolExecution.reliability.test.js` | 2085 | 44 |
| `apps/api/src/utils/errors.js` | 815 | 19 |
| `apps/api/src/utils/hash.js` | 1057 | 24 |
| `apps/api/src/utils/jwt.js` | 1365 | 40 |
| `apps/api/src/utils/resilience.js` | 6087 | 203 |
| `apps/api/src/utils/security.js` | 2741 | 94 |
| `apps/api/src/voice.test.js` | 9708 | 243 |
| `apps/api/src/workflows.test.js` | 3978 | 98 |
| `apps/api/types/services.d.ts` | 2027 | 83 |
| `apps/api/vitest.config.js` | 1921 | 54 |
| `apps/api/vitest.globalSetup.js` | 1279 | 39 |
| `apps/sandbox-worker/worker.checks.test.js` | 2438 | 45 |
| `apps/sandbox-worker/worker.js` | 11064 | 275 |
| `apps/web/index.html` | 803 | 18 |
| `apps/web/jsconfig.json` | 178 | 9 |
| `apps/web/package.json` | 1293 | 44 |
| `apps/web/postcss.config.js` | 81 | 6 |
| `apps/web/public/worklets/pcm16-capture-processor.js` | 2358 | 75 |
| `apps/web/src/App.jsx` | 6706 | 141 |
| `apps/web/src/components/agents/AgentFlowGraph.jsx` | 2426 | 69 |
| `apps/web/src/components/brand/OpsPilotLogo.jsx` | 3379 | 104 |
| `apps/web/src/components/crystal/CrystalBackdrop.jsx` | 233 | 9 |
| `apps/web/src/components/crystal/CrystalCard.jsx` | 704 | 35 |
| `apps/web/src/components/hud/HudModuleHeader.jsx` | 1528 | 50 |
| `apps/web/src/components/jarvis/JarvisIntelligenceCore.jsx` | 11899 | 339 |
| `apps/web/src/components/layout/AppShell.jsx` | 18444 | 439 |
| `apps/web/src/components/layout/CommandPalette.jsx` | 5727 | 152 |
| `apps/web/src/components/layout/JarvisDrawer.jsx` | 11169 | 258 |
| `apps/web/src/components/layout/VoiceCommandButton.jsx` | 1675 | 55 |
| `apps/web/src/components/ui/primitives.jsx` | 6355 | 152 |
| `apps/web/src/components/visualization/TelemetryGauge.jsx` | 2497 | 73 |
| `apps/web/src/features/approvals/approvalApi.js` | 753 | 22 |
| `apps/web/src/features/approvals/ApprovalCard.jsx` | 5746 | 150 |
| `apps/web/src/features/approvals/ApprovalDecisionDialog.jsx` | 3049 | 77 |
| `apps/web/src/features/approvals/ApprovalDiffDialog.jsx` | 3883 | 95 |
| `apps/web/src/features/approvals/ApprovalQueue.jsx` | 1878 | 50 |
| `apps/web/src/features/approvals/ApprovalStatus.jsx` | 1727 | 70 |
| `apps/web/src/features/approvals/ApprovalSummary.jsx` | 1129 | 26 |
| `apps/web/src/features/approvals/RiskBadge.jsx` | 1539 | 57 |
| `apps/web/src/features/approvals/useApprovalActions.js` | 1744 | 49 |
| `apps/web/src/features/approvals/useApprovals.js` | 822 | 25 |
| `apps/web/src/features/jarvis/hooks/useJarvisContext.js` | 1810 | 57 |
| `apps/web/src/features/jarvis/hooks/useJarvisStream.js` | 33878 | 727 |
| `apps/web/src/features/jarvis/JarvisAgentStatus.jsx` | 595 | 19 |
| `apps/web/src/features/jarvis/JarvisComposer.jsx` | 4763 | 126 |
| `apps/web/src/features/jarvis/JarvisContextPill.jsx` | 591 | 19 |
| `apps/web/src/features/jarvis/JarvisDrawer.jsx` | 2589 | 64 |
| `apps/web/src/features/jarvis/JarvisHeader.jsx` | 3933 | 96 |
| `apps/web/src/features/jarvis/JarvisProvider.jsx` | 68 | 3 |
| `apps/web/src/features/jarvis/JarvisRuntimeProvider.jsx` | 1627 | 48 |
| `apps/web/src/features/jarvis/JarvisStore.js` | 4133 | 127 |
| `apps/web/src/features/jarvis/JarvisThread.jsx` | 4407 | 118 |
| `apps/web/src/features/jarvis/JarvisToolActivity.jsx` | 1305 | 32 |
| `apps/web/src/features/jarvis/navigation/navigation.test.mjs` | 2449 | 51 |
| `apps/web/src/features/jarvis/navigation/navigationRegistry.js` | 5092 | 110 |
| `apps/web/src/features/jarvis/navigation/useJarvisNavigator.js` | 884 | 27 |
| `apps/web/src/features/jarvis/runtime/messageConverter.js` | 1873 | 68 |
| `apps/web/src/features/jarvis/runtime/sseParser.js` | 1889 | 70 |
| `apps/web/src/features/jarvis/tools/AgentStatusToolUI.jsx` | 245 | 5 |
| `apps/web/src/features/jarvis/tools/ApprovalToolUI.jsx` | 931 | 25 |
| `apps/web/src/features/jarvis/tools/jarvisToolkit.js` | 734 | 21 |
| `apps/web/src/features/jarvis/voice/audioUtils.js` | 5108 | 166 |
| `apps/web/src/features/jarvis/voice/geminiLiveClient.js` | 6597 | 225 |
| `apps/web/src/features/jarvis/voice/JarvisVoicePanel.jsx` | 7876 | 220 |
| `apps/web/src/features/jarvis/voice/useJarvisVoice.js` | 15651 | 420 |
| `apps/web/src/features/jarvis/voice/voice.test.mjs` | 11224 | 320 |
| `apps/web/src/features/jarvis/voice/voiceTranscriptManager.js` | 3675 | 130 |
| `apps/web/src/features/shared/queryInvalidation.js` | 3385 | 72 |
| `apps/web/src/features/shared/RealtimeProvider.jsx` | 154 | 6 |
| `apps/web/src/features/shared/useRealtimeEvents.js` | 6214 | 148 |
| `apps/web/src/hooks/useSocket.js` | 3036 | 68 |
| `apps/web/src/index.css` | 10585 | 378 |
| `apps/web/src/lib/api.js` | 1926 | 52 |
| `apps/web/src/lib/authenticatedFetch.js` | 1752 | 51 |
| `apps/web/src/lib/authenticatedFetch.test.mjs` | 2734 | 71 |
| `apps/web/src/lib/utils.js` | 2218 | 70 |
| `apps/web/src/main.jsx` | 230 | 7 |
| `apps/web/src/pages/AgentMonitorPage.jsx` | 9110 | 204 |
| `apps/web/src/pages/AnalyticsPage.jsx` | 3442 | 100 |
| `apps/web/src/pages/ApprovalsPage.jsx` | 2204 | 57 |
| `apps/web/src/pages/AuthPage.jsx` | 7824 | 169 |
| `apps/web/src/pages/BoardPage.jsx` | 14927 | 289 |
| `apps/web/src/pages/BrainPage.jsx` | 10274 | 276 |
| `apps/web/src/pages/CoderWorkspacePage.jsx` | 39340 | 913 |
| `apps/web/src/pages/EngineeringEvidencePage.jsx` | 6799 | 96 |
| `apps/web/src/pages/EnterprisePage.jsx` | 10774 | 257 |
| `apps/web/src/pages/GitHubPage.jsx` | 20477 | 460 |
| `apps/web/src/pages/IncidentsPage.jsx` | 6722 | 159 |
| `apps/web/src/pages/IssuesPage.jsx` | 4074 | 78 |
| `apps/web/src/pages/OverviewPage.jsx` | 26474 | 566 |
| `apps/web/src/pages/PredictionsPage.jsx` | 7734 | 178 |
| `apps/web/src/pages/ProjectsPage.jsx` | 8895 | 186 |
| `apps/web/src/pages/ReleasesPage.jsx` | 4606 | 111 |
| `apps/web/src/pages/SecondaryPages.jsx` | 7723 | 147 |
| `apps/web/src/pages/SecurityPage.jsx` | 5925 | 136 |
| `apps/web/src/pages/ServiceMapPage.jsx` | 10183 | 236 |
| `apps/web/src/pages/SprintsPage.jsx` | 6664 | 142 |
| `apps/web/src/pages/TraceExplorerPage.jsx` | 3285 | 80 |
| `apps/web/src/pages/WorkflowStudioPage.jsx` | 10861 | 257 |
| `apps/web/src/store/useAuthStore.js` | 1456 | 40 |
| `apps/web/tailwind.config.js` | 3143 | 91 |
| `apps/web/types/jarvis.d.ts` | 656 | 37 |
| `apps/web/vite.config.js` | 1744 | 55 |
| `DEVELOPMENT_LOG.md` | 6162 | 53 |
| `docs/ADR_REMOTE_SANDBOX.md` | 2876 | 38 |
| `docs/AI_EVALUATION_FRAMEWORK.md` | 662 | 7 |
| `docs/atlas-vector-index.json` | 484 | 27 |
| `docs/DOCKER_RUNTIME_VALIDATION.md` | 3209 | 70 |
| `docs/ENGINEERING_EVIDENCE.md` | 3419 | 30 |
| `docs/ENGINEERING_EXCELLENCE_PLAN.md` | 1859 | 17 |
| `docs/engineering-demo-baseline-results.json` | 19423 | 293 |
| `docs/engineering-demo-reference-results.json` | 83951 | 1493 |
| `docs/ENTERPRISE_IDENTITY_SETUP.md` | 2876 | 41 |
| `docs/eval-report-v1.json` | 1368 | 67 |
| `docs/FINAL_COMPLETION_ROADMAP.md` | 1510 | 14 |
| `docs/FINAL_EXCELLENCE_ROADMAP.md` | 1231 | 12 |
| `docs/FINAL_RELEASE_EVIDENCE.md` | 463 | 8 |
| `docs/FINAL_RUNTIME_VERIFICATION.md` | 1154 | 11 |
| `docs/GEMINI_LIVE_VOICE_VALIDATION.md` | 3136 | 32 |
| `docs/GEMINI_LIVE_VOICE.md` | 1003 | 19 |
| `docs/GITHUB_EVENT_LOOP.md` | 358 | 4 |
| `docs/GITHUB_MULTI_TENANT_INSTALLATION.md` | 2873 | 46 |
| `docs/GITHUB_PUBLIC_WEBHOOK_TEST.md` | 1182 | 25 |
| `docs/GITHUB_WEBHOOK_E2E_VALIDATION.md` | 7537 | 92 |
| `docs/GITHUB_WEBHOOK_TUNNEL.md` | 1906 | 45 |
| `docs/HOSTED_CI_VALIDATION.md` | 2380 | 32 |
| `docs/IMPLEMENTATION_STATUS.md` | 4602 | 26 |
| `docs/IMPROVEMENTS_BENCHMARK_REPORT.md` | 5967 | 66 |
| `docs/INCIDENT_RESPONSE.md` | 1976 | 24 |
| `docs/INTEGRATION_VERIFICATION.md` | 2013 | 27 |
| `docs/JARVIS_22_SECTION_ACCEPTANCE_REPORT.md` | 12392 | 115 |
| `docs/JARVIS_22_SECTION_BASELINE.md` | 6829 | 74 |
| `docs/JARVIS_22_TOOL_CAPABILITY_INVENTORY.json` | 73477 | 2731 |
| `docs/JARVIS_PROACTIVE_AUTOMATION.md` | 678 | 6 |
| `docs/jarvis/agent-execution-flow.md` | 1016 | 11 |
| `docs/jarvis/architecture.md` | 3053 | 33 |
| `docs/jarvis/autonomy-policy.md` | 904 | 11 |
| `docs/jarvis/module-capability-matrix.md` | 2895 | 27 |
| `docs/jarvis/permission-model.md` | 876 | 11 |
| `docs/jarvis/testing-strategy.md` | 1154 | 19 |
| `docs/jarvis/tool-registry.md` | 1914 | 20 |
| `docs/LANGGRAPH_DURABILITY.md` | 778 | 7 |
| `docs/LIVE_AI_EVALUATION.md` | 497 | 5 |
| `docs/live-eval-report.json` | 1117 | 52 |
| `docs/MEMORY_ARCHITECTURE.md` | 594 | 6 |
| `docs/OBSERVABILITY_ARCHITECTURE.md` | 743 | 7 |
| `docs/P1_ARCHITECTURE_AUDIT.md` | 9517 | 76 |
| `docs/P1_IMPLEMENTATION_REPORT.md` | 9573 | 91 |
| `docs/phase8-verification-report.md` | 1320 | 19 |
| `docs/PLAYWRIGHT_E2E_PLAN.md` | 464 | 6 |
| `docs/PLAYWRIGHT_E2E.md` | 1541 | 31 |
| `docs/PROCEDURAL_LEARNING.md` | 542 | 6 |
| `docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md` | 2681 | 32 |
| `docs/PRODUCTION_READINESS_AUDIT.md` | 6253 | 68 |
| `docs/PRODUCTION_READINESS_FINAL_REPORT.md` | 7506 | 77 |
| `docs/PRODUCTION_READINESS.md` | 1185 | 16 |
| `docs/PRODUCTION_RUNBOOK.md` | 2715 | 48 |
| `docs/PRODUCTION_WEBHOOK_DEPLOYMENT.md` | 3386 | 43 |
| `docs/production-deployment.md` | 1438 | 31 |
| `docs/README_HISTORY.md` | 56368 | 565 |
| `docs/RELEASE_READINESS_M1_M6.md` | 3687 | 28 |
| `docs/REMOTE_SANDBOX_DEPLOYMENT.md` | 1959 | 22 |
| `docs/SECURITY_VALIDATION.md` | 1338 | 11 |
| `docs/TRACE_EXPLORER_ARCHITECTURE.md` | 619 | 7 |
| `docs/TYPESCRIPT_MIGRATION.md` | 1645 | 18 |
| `docs/VOICE_ARCHITECTURE.md` | 457 | 5 |
| `docs/VOICE_IMPLEMENTATION.md` | 275 | 5 |
| `e2e/auth.spec.js` | 789 | 19 |
| `e2e/fixtures/auth.fixture.js` | 692 | 18 |
| `e2e/github.spec.js` | 1204 | 32 |
| `e2e/helpers.js` | 2910 | 66 |
| `e2e/jarvis-hitl.spec.js` | 11030 | 244 |
| `e2e/start-e2e-api.js` | 9406 | 233 |
| `examples/engineering-demo/run.js` | 7052 | 130 |
| `examples/engineering-demo/tasks.js` | 3819 | 28 |
| `infra/docker/docker-compose.prod.yml` | 1208 | 39 |
| `infra/docker/docker-compose.yml` | 4235 | 156 |
| `infra/docker/Dockerfile.ai` | 617 | 20 |
| `infra/docker/Dockerfile.api` | 567 | 21 |
| `infra/docker/Dockerfile.sandbox-worker` | 392 | 16 |
| `infra/docker/Dockerfile.web` | 875 | 26 |
| `infra/docker/nginx.conf` | 946 | 37 |
| `infra/docker/nginx.prod.conf` | 1993 | 70 |
| `infra/observability/prometheus.yml` | 181 | 9 |
| `package-lock.json` | 432921 | 11944 |
| `package.json` | 1539 | 40 |
| `packages/shared/jsconfig.json` | 154 | 8 |
| `packages/shared/package.json` | 325 | 17 |
| `packages/shared/src/events.js` | 898 | 22 |
| `packages/shared/src/index.js` | 86 | 3 |
| `packages/shared/src/rbac.js` | 2377 | 99 |
| `packages/shared/src/schemas.js` | 4632 | 115 |
| `packages/shared/types/index.d.ts` | 3097 | 138 |
| `playwright.config.js` | 957 | 42 |
| `README.md` | 39782 | 543 |
| `scripts/create-atlas-vector-index.js` | 1986 | 58 |
| `scripts/inspect-webhook-events.js` | 4967 | 130 |
| `scripts/security-audit.js` | 2095 | 58 |
| `scripts/send-signed-webhook.js` | 2689 | 78 |
| `scripts/validate-env.js` | 1516 | 57 |
| `scripts/verify-integrations.js` | 9891 | 309 |
| `scripts/verify-rag-and-queue.js` | 7003 | 209 |
| `scripts/webhook-tunnel.js` | 2919 | 67 |
| `tsconfig.base.json` | 282 | 14 |

## Binary assets

| Path | Bytes | Text files containing basename |
| --- | ---: | ---: |
| `apps/web/public/images/ops-intelligence-network.png` | 1727170 | 2 |
| `docs/assets/agent-monitor.png` | 372094 | 1 |
| `docs/assets/approvals.png` | 436656 | 1 |
| `docs/assets/command-center-jarvis.png` | 775233 | 1 |
| `docs/assets/demo-jarvis-create-project.png` | 691707 | 1 |
| `docs/assets/demo-jarvis-live-kanban.png` | 384300 | 1 |
| `docs/assets/dev-workforce-ide.png` | 260424 | 2 |
| `docs/assets/enterprise.png` | 276646 | 1 |
| `docs/assets/github-intel.png` | 375544 | 2 |
| `docs/assets/incidents.png` | 268227 | 1 |
| `docs/assets/kanban-board.png` | 205235 | 2 |
| `docs/assets/kanban-live-drawer.png` | 311180 | 1 |
| `docs/assets/opspilot-capabilities-showcase.webm` | 8946262 | 1 |
| `docs/assets/opspilot-workflow-demo.mp4` | 5960135 | 3 |
| `docs/assets/overview.png` | 388147 | 2 |
| `docs/assets/projects.png` | 307990 | 2 |
| `docs/assets/security.png` | 378814 | 1 |
| `docs/assets/services-slo.png` | 461188 | 1 |
| `docs/assets/sprints.png` | 250255 | 1 |
| `docs/assets/system-status.png` | 374386 | 1 |
| `docs/assets/trace-explorer.png` | 626239 | 1 |
| `docs/assets/workflows.png` | 570880 | 1 |

## Audit scope notes

- Secret-bearing local environment files and private-key paths are excluded by filename. The tracked `.env.example` is inventoried by metadata only; its contents are not reproduced here.
- Binary reference counts are a literal basename search across inventoried text files. They do not resolve runtime or generated references.
- Duplicate/obsolete source files and unused dependencies require semantic and runtime analysis; no absence claim is made by this inventory.
- Lockfiles and generated fixtures are counted as tracked text. No generated dependency tree is included because `git ls-files` defines the inventory.
