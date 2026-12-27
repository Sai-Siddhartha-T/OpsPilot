# Engineering evidence and local evaluation

## Evidence dashboard

Open `/engineering-evidence` in the web app. The page reads `GET /api/v1/coder/evidence` for the current organization. Optional query parameters are `from` and `to` ISO timestamps, `repository`, `outcome`, `page` and `limit` (maximum 100). Summary figures cover the entire filtered set, and the table is paginated.

A successful session needs a change commit different from its base commit and recorded passing checks, including a test, against that change commit. Failed, rejected, incomplete and unverified sessions are counted separately. Test pass rates use recorded completed test runs. Approval rates use decided requests. Duration, cost and human-intervention figures include only records with the corresponding data. Historical records without evidence remain unverified.

The local worker can clone an operator-provisioned Git repository when `SANDBOX_LOCAL_REPOSITORIES` contains a JSON mapping from repository names to objects with an absolute `path` and optional `ref`. It runs the repository's npm scripts and records their actual exit status and commit. The current worker checks the configured base revision. Producing and verifying an agent-authored change commit end to end remains unfinished. Remote repository acquisition and automatic repair are also not demonstrated by this implementation.

## Local evaluation

Run these commands from the repository root with Node and Git available.

```text
npm run test:worker
npm run eval:engineering:reference
node examples/engineering-demo/run.js --mode baseline --limit 20
node examples/engineering-demo/run.js --mode candidates --candidates <directory> --out <report.json>
```

The harness creates temporary Git repositories and runs real Node tests. It contains 100 tasks formed from 20 behavior topics and five task types. Candidate files are read from the task ID subdirectory using the paths permitted by the runner. Acceptance tests are added after candidate files are collected. Test-writing tasks also run a mutation check.

Reference mode applies built-in known solutions. Baseline mode leaves the initial files unchanged. Candidate mode evaluates supplied files. None of these modes invokes an autonomous agent or measures human review. The checked-in reference and baseline reports record the runs performed during this update. The reference run passed 100 of 100 tasks and the unchanged baseline failed 20 of 20 tasks. These are fixture checks and cannot establish production agent performance.

## Memory and collaboration

Agent memory uses normalized summaries to avoid repeated entries and can use a configured embedding provider for relevant retrieval. Set `AGENT_MEMORY_EMBEDDING_PROVIDER` to an available provider to enable embeddings. Vector retrieval also requires the corresponding MongoDB vector index. Without a working provider or index, retrieval falls back to recent scoped entries. Concurrent deduplication is best effort.

Multi-agent responses include a structured summary of disagreements and evidence gaps when the provider succeeds. Specialist outputs remain available if summarization fails. Tool execution uses a persisted reservation for matching idempotency keys. An expired execution is marked for reconciliation instead of automatically replayed. Cancellation of an already running handler depends on that handler observing its cancellation signal.
