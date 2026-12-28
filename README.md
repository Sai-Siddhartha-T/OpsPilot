<div align="center">

# OpsPilot

**Your engineering organization, connected.**

*Plan delivery, inspect repositories, coordinate AI specialists, review proposed work, and follow operational changes from one live workspace.*

<p>
  <a href="#jarvis--autonomous-software-engineering">Autonomous SE</a> ·
  <a href="#live-video-showcase">Live Demo</a> ·
  <a href="#visual-product-tour">Screenshots</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#recent-developments">Recent Developments</a> ·
  <a href="#how-actions-move-through-opspilot">Action Reviews</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#verification-snapshot">Evidence</a> ·
  <a href="#documentation">Docs</a>
</p>

<p>
  <img src="https://img.shields.io/badge/REACT-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React" />
  <img src="https://img.shields.io/badge/NODE.JS-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/PYTHON-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python" />
  <img src="https://img.shields.io/badge/LANGGRAPH-1C3C3C?style=for-the-badge&logo=langchain&logoColor=white" alt="LangGraph" />
  <img src="https://img.shields.io/badge/MONGODB-47A248?style=for-the-badge&logo=mongodb&logoColor=white" alt="MongoDB" />
  <img src="https://img.shields.io/badge/REDIS-DC382D?style=for-the-badge&logo=redis&logoColor=white" alt="Redis" />
  <img src="https://img.shields.io/badge/DOCKER-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker" />
</p>

<br />

![OpsPilot Enterprise Command Center](docs/assets/overview.png)

</div>

---

## One workspace for engineering work

OpsPilot embeds a governed multi-agent operating plane directly inside the engineering control plane that owns your projects, sprints, incidents, repositories, audit trails, and approval gates.

| Audience | Workspace | Primary Use |
| --- | --- | --- |
| **Engineering Leaders** | [Command Center](http://localhost:5173/) · [Analytics](http://localhost:5173/analytics) · [Forecasts (ML)](http://localhost:5173/predictions) | Monitor delivery velocity, risk posture, and operational health |
| **Delivery Teams** | [Projects](http://localhost:5173/projects) · [Kanban Board](http://localhost:5173/board) · [Sprints](http://localhost:5173/sprints) · [Bugs & Issues](http://localhost:5173/issues) | Plan sprints, manage Kanban workflows, and track live updates |
| **Developers** | [GitHub Intel](http://localhost:5173/github) · [Dev Workforce](http://localhost:5173/coder) · [Engineering Evidence](http://localhost:5173/engineering-evidence) | Inspect repositories, review AI coding sessions, and verify check results |
| **Operations & SRE** | [Incidents](http://localhost:5173/incidents) · [Services & SLOs](http://localhost:5173/services) · [Trace Explorer](http://localhost:5173/traces) · [System Status](http://localhost:5173/status) | Triage incidents, track SLOs, inspect W3C traces, and monitor runtime health |
| **Reviewers & administrators** | [AI Approvals](http://localhost:5173/approvals) · [Audit Logs](http://localhost:5173/audit) · [Enterprise](http://localhost:5173/enterprise) | Review proposed changes, follow action history, and manage organization settings |

### What a working flow looks like

1. **Start with delivery context.** Open a project, sprint, or issue and review linked repository and operational activity.
2. **Ask JARVIS to investigate.** Use the command drawer to query workspace tools, summarize current state, or open the relevant view. Gemini Live voice is available when configured.
3. **Review proposed work.** Consequential actions appear in Approvals with their request details so a person can decide what happens next.
4. **Follow execution.** Inspect coding sessions, recorded checks, approval outcomes, and operational traces in the same workspace.

Changes appear in connected views through realtime events and query updates, so teams can follow work without repeatedly refreshing pages.

---

### JARVIS — Autonomous Multi-Step AI Engineering Assistant

OpsPilot features JARVIS, an AI-powered engineering operations assistant supporting natural-language voice and text interaction.

Unlike conventional chatbots that only generate responses, JARVIS can interpret user instructions, execute multiple related application operations, retrieve information from connected integrations, and report the results.

**Manually verified capabilities:**

1. **Multi-step autonomous execution:** Executes sequences of related application operations from a single natural-language instruction.
2. **Voice-controlled project management:** Creates projects and performs project-related operations using voice commands.
3. **Voice-controlled Kanban management:** Performs task and board operations through natural-language voice instructions.
4. **GitHub repository intelligence:** Accesses connected GitHub repositories and provides repository overviews and relevant information.
5. **Text-based autonomous execution:** Supports the same categories of multi-step application workflows through natural-language text commands.

**Technical foundation:**

- Gemini Live voice interaction.
- Natural-language text interaction.
- Governed application tool execution.
- Backend API integration.
- GitHub App integration.
- Project and Kanban management capabilities.
- Role-based access control and tenant-aware execution.
- Human-in-the-loop approval mechanisms for consequential operations.

These capabilities were manually tested in the running local OpsPilot application using both voice and text commands. Successful multi-step operations and resulting application changes were independently checked.

JARVIS represents OpsPilot's vision of an AI-native engineering operations platform where users can interact with application capabilities through natural language instead of manually navigating every workflow.

---

## JARVIS — Autonomous Software Engineering

OpsPilot JARVIS is an AI-native engineering operations agent that can orchestrate real software engineering workflows through natural-language voice and text interaction.

Unlike a chatbot that only prints code snippets inside a conversation, JARVIS interacts with connected OpsPilot modules and integrations — navigating to **Dev Workforce** (`/coder`), selecting a connected GitHub repository, initiating a coding session, and driving the GitHub pull-request workflow through OpsPilot's governed approval and execution pipeline.

### End-to-End Workflow (Manually Verified)

```mermaid
flowchart LR
    A["Natural-Language Command (Voice / Text)"] --> B["JARVIS Intent Understanding"]
    B --> C["Dev Workforce Navigation (/coder)"]
    C --> D["GitHub Repository Selection"]
    D --> E["Coding Session Launch"]
    E --> F["C++ Linear Search Implementation"]
    F --> G["GitHub Pull Request Creation (HITL-Gated)"]
    G --> H["Independent GitHub Verification"]
```

1. **Natural-Language Command:** The developer issued a natural-language instruction asking JARVIS to open Dev Workforce, target a specific connected repository, implement a C++ Linear Search program, and create a pull request.
2. **JARVIS Intent Understanding:** The request was mapped to governed OpsPilot tools (`nav.open_route`, `github.list_repositories` when resolving repository context, and `coder.launch_session`).
3. **Dev Workforce Navigation:** JARVIS dispatched `nav.open_route` to open the **Dev Workforce** module (`/coder`) via the frontend navigation bridge.
4. **GitHub Repository Selection:** The requested repository was resolved against the organization's connected GitHub App repositories (`Repository`, scoped strictly by `orgId`).
5. **Coding Session Launch:** `coder.launch_session` created a tenant-scoped `CodingSession` and requested a coding plan and file edits from `apps/ai-service` (`POST /v1/coder/plan`).
6. **C++ Linear Search Implementation:** The session produced the requested C++ Linear Search implementation and ran the deterministic `evaluateCoderPolicy()` check (`soc2_policy_gate`).
7. **GitHub Pull Request Creation:** With pull-request creation requested, the workflow queued a `high_risk` `AIActionRequest` (`github.create_pr`, `payloadHash` + `payloadVersion`). Upon authorized human approval, `apps/api/src/routes/ai.js` re-ran `evaluateCoderPolicy()` and called the GitHub App helpers (`createGitBranch`, `upsertRepoFile`, `createGitHubPullRequest`) to open the pull request.
8. **Independent GitHub Verification:** The developer independently opened GitHub and confirmed that the actual pull request had been created in the selected repository. *(This verifies PR creation only — it does not claim the PR was merged, reviewed/approved on GitHub, or passed external CI checks.)*

### Voice and Text — Same Autonomous Workflow

Both interaction modes were manually demonstrated end to end against the running local application and share the same governed Node.js execution authority (`toolRegistry.js` → `toolDispatcher.js`):

- **Voice (`apps/api/src/routes/voice.js`):** Uses ephemeral Gemini Live `v1beta` tokens (`POST /api/v1/voice/session`, keeping permanent API keys server-side). Incoming Live tool calls (`nav_open_route`, `github_list_repositories`, `coder_launch_session`) pass through `POST /api/v1/voice/tool-call` into `dispatchTool`.
- **Text (`apps/web/src/features/jarvis/hooks/useJarvisStream.js`):** Dispatches `nav.open_route` and `coder.launch_session` (with `requestPr: true` when a PR is requested) through `POST /api/v1/jarvis/tools/execute` into the same `dispatchTool`.

Both paths enforce identical RBAC checks, Zod input validation, tenant-scoped `orgId` isolation, `ToolExecution` / `AuditLog` persistence, and HITL approval gates for `github.create_pr`.

### Underlying Technical Components

| Component | Repository Path | Role |
| --- | --- | --- |
| **Gemini Live Voice API** | `apps/api/src/routes/voice.js`, `apps/ai-service/app/prompts/voice.py` | Ephemeral Live tokens & typed tool declarations mapped to canonical tools |
| **JARVIS Text Command Router** | `apps/web/src/features/jarvis/hooks/useJarvisStream.js` | Dispatches navigation and `coder.launch_session` requests via `/api/v1/jarvis/tools/execute` |
| **Canonical Tool Registry & Dispatcher** | `apps/api/src/jarvis/toolRegistry.js`, `apps/api/src/jarvis/toolDispatcher.js` | Single RBAC, Zod, tenant-scoping, idempotency, R0–R4 policy, and audit boundary |
| **Dev Workforce & Coding Sessions** | `apps/api/src/jarvis/actionTools.js`, `apps/api/src/routes/coder.js` | Connected repository resolution, `/v1/coder/plan` call, policy gate, and `CodingSession` persistence |
| **GitHub App Integration & PR Execution** | `apps/api/src/routes/ai.js`, `apps/api/src/services/github.js` | Re-runs `evaluateCoderPolicy()` on human approval, creates branch, commits file(s), opens PR |

> **Scope note:** JARVIS operates strictly through registered, permission-checked tools scoped to the organization's connected GitHub App repositories. It does not hold unrestricted repository or shell access, and this documentation does not claim that every coding session runs automated tests or code reviews.

### Example Instruction (Manually Verified Workflow)

> *Representative example of the manually verified workflow (not a verbatim session transcript):*
>
> `"JARVIS, navigate to Dev Workforce, select my specified GitHub repository, launch a coding session to implement a C++ Linear Search program, and create a pull request for the implementation."`

### Live Verification

**User-verified demonstration results** (manually executed against the running local OpsPilot application):

- [x] Workflow initiated via natural-language **voice** interaction.
- [x] JARVIS navigated to the **Dev Workforce** (`/coder`) section.
- [x] The requested connected GitHub repository was selected.
- [x] The coding session was launched for the C++ Linear Search implementation.
- [x] A real pull request was created in the selected GitHub repository.
- [x] The developer independently checked GitHub and confirmed the pull request exists.
- [x] The same workflow was repeated successfully through **text** commands.

*Note: External PR merge status, GitHub review approval, and external CI check results are not claimed here.*

> **Demo media placeholder:** No dedicated screenshot or screen recording of this C++ Linear Search PR run is currently checked into `docs/assets/`. Add a recording or GitHub PR screenshot here once captured (e.g., `docs/assets/jarvis-linear-search-pr-demo.mp4`).

---

## Live video showcase

Watch a full **real-time `1280×800` screen recording** captured directly against the live Docker Compose stack (`http://localhost:5173`, `0` console errors, `0` failed requests) demonstrating JARVIS creating a project, sprint, task, bug, incident, and release, analyzing live operational risks, navigating the Kanban board with **zero manual refresh**, and touring Agent Monitor, Trace Explorer, Workflows, AI Approvals, Security, Enterprise, Services & SLOs, and System Status:

<p align="center">
  <video src="docs/assets/opspilot-capabilities-showcase.webm" controls muted playsinline width="100%">
    <a href="docs/assets/opspilot-capabilities-showcase.webm">Watch OpsPilot Full Capabilities Showcase (WebM, 8.53 MB)</a>
  </video>
</p>

> - **Full Capabilities Showcase (new):** [docs/assets/opspilot-capabilities-showcase.webm](docs/assets/opspilot-capabilities-showcase.webm) (`8.53 MB`, `1280×800` live Chrome capture)
> - **Zero-Refresh JARVIS Workflow Demo (existing):** [docs/assets/opspilot-workflow-demo.mp4](docs/assets/opspilot-workflow-demo.mp4) (`5.68 MB`)

---

## Visual product tour

All screenshots below are captured directly from the live local Docker deployment at `http://localhost:5173` (`0` console errors, `0` failed HTTP ≥ 400 requests).

### 1. Autonomous Command Center & Live Kanban Sync

| JARVIS Live Command Execution (`/`) | Zero-Refresh Kanban Board + Navigation (`/board`) |
| :---: | :---: |
| ![JARVIS Command Center executing live actions](docs/assets/command-center-jarvis.png) | ![Kanban board updated dynamically by JARVIS](docs/assets/kanban-live-drawer.png) |

| Projects & Workspaces (`/projects`) | Sprints (`/sprints`) |
| :---: | :---: |
| ![Projects and Workspaces](docs/assets/projects.png) | ![Sprints view](docs/assets/sprints.png) |

### 2. Multi-Agent Intelligence, Traces & Workflows

| Multi-Agent Workforce Monitor (`/agents`) | Distributed Trace Explorer (`/traces`) |
| :---: | :---: |
| ![Agent Monitor LangGraph topology](docs/assets/agent-monitor.png) | ![Trace Explorer](docs/assets/trace-explorer.png) |

| Workflow Automation Studio (`/workflows`) | GitHub Intelligence (`/github`) |
| :---: | :---: |
| ![Workflow Automation Studio](docs/assets/workflows.png) | ![GitHub Intelligence](docs/assets/github-intel.png) |

### 3. Autonomous Developer Workforce & Operations

| Workforce IDE (`/coder`) | Incidents & SRE (`/incidents`) |
| :---: | :---: |
| ![Developer Workforce IDE](docs/assets/dev-workforce-ide.png) | ![Incidents and SRE view](docs/assets/incidents.png) |

| Services & SLOs (`/services`) | System Status (`/status`) |
| :---: | :---: |
| ![Services and SLOs](docs/assets/services-slo.png) | ![System Status](docs/assets/system-status.png) |

### 4. Governance, Security & Enterprise Controls

| AI Approvals Queue (`/approvals`) | Security Center (`/security`) |
| :---: | :---: |
| ![AI Approvals HITL Queue](docs/assets/approvals.png) | ![Security Center](docs/assets/security.png) |

| Enterprise Intelligence & FinOps (`/enterprise`) | Clean Kanban Board (`/board`) |
| :---: | :---: |
| ![Enterprise Intelligence FinOps and Governance](docs/assets/enterprise.png) | ![Clean Kanban Board](docs/assets/kanban-board.png) |

---

## Complete tech stack

### Languages
<p>
  <img src="https://img.shields.io/badge/JAVASCRIPT-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black" alt="JavaScript" />
  <img src="https://img.shields.io/badge/PYTHON-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python" />
  <img src="https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white" alt="HTML5" />
  <img src="https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white" alt="CSS3" />
</p>

### Frontend & UI
<p>
  <img src="https://img.shields.io/badge/REACT_18-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React 18" />
  <img src="https://img.shields.io/badge/VITE-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/TAILWIND_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/REACT_ROUTER-CA4245?style=for-the-badge&logo=reactrouter&logoColor=white" alt="React Router" />
  <img src="https://img.shields.io/badge/TANSTACK_QUERY-FF4154?style=for-the-badge&logo=reactquery&logoColor=white" alt="TanStack Query" />
  <img src="https://img.shields.io/badge/ZUSTAND-443E38?style=for-the-badge" alt="Zustand" />
  <img src="https://img.shields.io/badge/FRAMER_MOTION-0055FF?style=for-the-badge&logo=framer&logoColor=white" alt="Framer Motion" />
  <img src="https://img.shields.io/badge/RADIX_UI-161618?style=for-the-badge&logo=radixui&logoColor=white" alt="Radix UI" />
  <img src="https://img.shields.io/badge/RECHARTS-22B5BF?style=for-the-badge" alt="Recharts" />
  <img src="https://img.shields.io/badge/REACT_FLOW-FF0072?style=for-the-badge" alt="React Flow" />
  <img src="https://img.shields.io/badge/ASSISTANT--UI-1E293B?style=for-the-badge" alt="assistant-ui" />
  <img src="https://img.shields.io/badge/DND--KIT-0F172A?style=for-the-badge" alt="dnd-kit" />
</p>

### Backend & Realtime
<p>
  <img src="https://img.shields.io/badge/NODE.JS-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/EXPRESS-000000?style=for-the-badge&logo=express&logoColor=white" alt="Express" />
  <img src="https://img.shields.io/badge/FASTAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/UVICORN-499848?style=for-the-badge" alt="Uvicorn" />
  <img src="https://img.shields.io/badge/SOCKET.IO-010101?style=for-the-badge&logo=socketdotio&logoColor=white" alt="Socket.IO" />
  <img src="https://img.shields.io/badge/BULLMQ-D32F2F?style=for-the-badge" alt="BullMQ" />
  <img src="https://img.shields.io/badge/ZOD-3E67B1?style=for-the-badge&logo=zod&logoColor=white" alt="Zod" />
  <img src="https://img.shields.io/badge/PYDANTIC-E92063?style=for-the-badge&logo=pydantic&logoColor=white" alt="Pydantic" />
  <img src="https://img.shields.io/badge/PINO-687634?style=for-the-badge" alt="Pino" />
  <img src="https://img.shields.io/badge/REST_API-0284C7?style=for-the-badge" alt="REST API" />
</p>

### Generative AI, Agents & ML
<p>
  <img src="https://img.shields.io/badge/LANGGRAPH-1C3C3C?style=for-the-badge&logo=langchain&logoColor=white" alt="LangGraph" />
  <img src="https://img.shields.io/badge/LANGCHAIN_CORE-1C3C3C?style=for-the-badge&logo=langchain&logoColor=white" alt="LangChain Core" />
  <img src="https://img.shields.io/badge/GOOGLE_GEMINI-8E75B2?style=for-the-badge&logo=googlegemini&logoColor=white" alt="Google Gemini" />
  <img src="https://img.shields.io/badge/GEMINI_LIVE-4285F4?style=for-the-badge&logo=google&logoColor=white" alt="Gemini Live" />
  <img src="https://img.shields.io/badge/RAG-5B21B6?style=for-the-badge" alt="RAG" />
  <img src="https://img.shields.io/badge/VECTOR_SEARCH-00684A?style=for-the-badge&logo=mongodb&logoColor=white" alt="Atlas Vector Search" />
  <img src="https://img.shields.io/badge/OPENAI_API-412991?style=for-the-badge&logo=openai&logoColor=white" alt="OpenAI API" />
  <img src="https://img.shields.io/badge/ANTHROPIC-D97757?style=for-the-badge&logo=anthropic&logoColor=white" alt="Anthropic" />
  <img src="https://img.shields.io/badge/OLLAMA-000000?style=for-the-badge&logo=ollama&logoColor=white" alt="Ollama" />
  <img src="https://img.shields.io/badge/NUMPY-013243?style=for-the-badge&logo=numpy&logoColor=white" alt="NumPy" />
  <img src="https://img.shields.io/badge/HITL_APPROVALS-F59E0B?style=for-the-badge" alt="HITL Approvals" />
</p>

### Data & Storage
<p>
  <img src="https://img.shields.io/badge/MONGODB_ATLAS-47A248?style=for-the-badge&logo=mongodb&logoColor=white" alt="MongoDB Atlas" />
  <img src="https://img.shields.io/badge/MONGOOSE-880000?style=for-the-badge&logo=mongoose&logoColor=white" alt="Mongoose" />
  <img src="https://img.shields.io/badge/PYMONGO-116149?style=for-the-badge&logo=mongodb&logoColor=white" alt="PyMongo" />
  <img src="https://img.shields.io/badge/REDIS_7-DC382D?style=for-the-badge&logo=redis&logoColor=white" alt="Redis 7" />
  <img src="https://img.shields.io/badge/IOREDIS-B71C1C?style=for-the-badge&logo=redis&logoColor=white" alt="ioredis" />
</p>

### Security, Identity & Protocols
<p>
  <img src="https://img.shields.io/badge/JWT-000000?style=for-the-badge&logo=jsonwebtokens&logoColor=white" alt="JWT" />
  <img src="https://img.shields.io/badge/BCRYPT-2563EB?style=for-the-badge" alt="bcrypt" />
  <img src="https://img.shields.io/badge/HELMET-334155?style=for-the-badge" alt="Helmet" />
  <img src="https://img.shields.io/badge/OIDC_SSO-0EA5E9?style=for-the-badge" alt="OIDC SSO" />
  <img src="https://img.shields.io/badge/SCIM_2.0-0284C7?style=for-the-badge" alt="SCIM 2.0" />
  <img src="https://img.shields.io/badge/RBAC-7C3AED?style=for-the-badge" alt="RBAC" />
  <img src="https://img.shields.io/badge/MCP_JSON--RPC-0F766E?style=for-the-badge" alt="MCP JSON-RPC 2.0" />
  <img src="https://img.shields.io/badge/SOC_2_CC6.8-059669?style=for-the-badge" alt="SOC 2 CC6.8" />
  <img src="https://img.shields.io/badge/HMAC_WEBHOOKS-475569?style=for-the-badge" alt="HMAC Webhooks" />
</p>

### DevOps, Observability & Testing
<p>
  <img src="https://img.shields.io/badge/DOCKER-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker" />
  <img src="https://img.shields.io/badge/DOCKER_COMPOSE-1D63ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker Compose" />
  <img src="https://img.shields.io/badge/NGINX-009639?style=for-the-badge&logo=nginx&logoColor=white" alt="Nginx" />
  <img src="https://img.shields.io/badge/PROMETHEUS-E6522C?style=for-the-badge&logo=prometheus&logoColor=white" alt="Prometheus" />
  <img src="https://img.shields.io/badge/W3C_TRACING-0F172A?style=for-the-badge" alt="W3C Tracing" />
  <img src="https://img.shields.io/badge/VITEST-6E9F18?style=for-the-badge&logo=vitest&logoColor=white" alt="Vitest" />
  <img src="https://img.shields.io/badge/PYTEST-0A9EDC?style=for-the-badge&logo=pytest&logoColor=white" alt="Pytest" />
  <img src="https://img.shields.io/badge/PLAYWRIGHT-2EAD33?style=for-the-badge&logo=playwright&logoColor=white" alt="Playwright" />
  <img src="https://img.shields.io/badge/GITHUB_ACTIONS-2088FF?style=for-the-badge&logo=githubactions&logoColor=white" alt="GitHub Actions" />
</p>

### Tools & Platform
<p>
  <img src="https://img.shields.io/badge/GIT-F05032?style=for-the-badge&logo=git&logoColor=white" alt="Git" />
  <img src="https://img.shields.io/badge/GITHUB-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub" />
  <img src="https://img.shields.io/badge/GITHUB_APP-24292F?style=for-the-badge&logo=github&logoColor=white" alt="GitHub App" />
  <img src="https://img.shields.io/badge/NPM_WORKSPACES-CB3837?style=for-the-badge&logo=npm&logoColor=white" alt="npm Workspaces" />
</p>

| Layer | Technologies |
| --- | --- |
| **Frontend Workspace (`apps/web`)** | React 18 · Vite 6 · Tailwind CSS · Zustand · TanStack Query v5 · Framer Motion · React Router v7 · `@dnd-kit` · Recharts · React Flow (`@xyflow/react`) · Radix UI · `cmdk` · `@assistant-ui/react` · `socket.io-client` |
| **Control Plane API (`apps/api`)** | Node.js 20+ (ESM) · Express · MongoDB Atlas & Mongoose · Redis 7 · Socket.IO (Redis pub/sub adapter) · BullMQ · Zod · JWT & Rotating Refresh Cookies · Helmet · Rate Limiting |
| **AI & ML Plane (`apps/ai-service`)** | Python 3.12 · FastAPI · LangGraph (8 specialists + synthesizer + `coder_graph`) · Google Gemini (`gemini-3.5-flash-lite`, Gemini 3, `gemini-4-hydrogen`, `gemini-live-1` `v1beta`) · OpenAI / Anthropic / Ollama adapters · Atlas `$vectorSearch` · NumPy · Pydantic · `httpx` |
| **Sandbox Worker (`apps/sandbox-worker`)** | Zero-dependency Node.js ESM (`UID 1001`) · Non-root, read-only rootfs · `cap_drop: [ALL]` · `no-new-privileges:true` · HMAC-signed claim/lease/completion envelopes · Git |
| **Integrations & Protocols** | GitHub App OAuth & Raw-Body HMAC Webhooks · Model Context Protocol (**MCP JSON-RPC 2.0**) · OIDC SSO (PKCE / RS256) · SCIM 2.0 Users & Groups · W3C `traceparent` Distributed Tracing |
| **Observability, Testing & CI** | Docker & Docker Compose · Nginx · Prometheus `/metrics` · GitHub Actions CI · Vitest · Pytest · Playwright Chromium E2E · `node --test` |

---

## Architecture

```mermaid
flowchart LR
    U[Engineering Teams] --> W["React 18 Workspace (apps/web)"]
    W <--> A["Express API & Socket.IO (apps/api)"]
    A <--> P["FastAPI & LangGraph (apps/ai-service)"]
    A <--> M[("MongoDB Atlas")]
    A <--> R[("Redis 7 (BullMQ + Socket Adapter)")]
    P <--> L["Gemini 3 / 4-Hydrogen · OpenAI · Anthropic · Ollama"]
    A --> G["GitHub App & Signed Webhooks"]
    A --> O["Prometheus & W3C Trace Explorer"]
    S["Isolated Sandbox Worker (apps/sandbox-worker)"] <-->|"HMAC Lease + Nonce"| A
```

| Layer | Implementation | Responsibility |
| --- | --- | --- |
| **Workspace** | `apps/web` · React 18, Vite, TanStack Query, Zustand, Framer Motion | 22+ sidebar views, live `Cmd/Ctrl+J` JARVIS drawer, `AudioWorklet` voice, approvals & evidence UI |
| **Control Plane** | `apps/api` · Express, Mongoose, Socket.IO, BullMQ | Domain APIs, 14 model modules, 58-tool canonical dispatcher, RBAC/HITL authority, MCP JSON-RPC 2.0 |
| **AI Plane** | `apps/ai-service` · Python 3.12, FastAPI, LangGraph | 8-specialist supervisor routing, structured synthesis, semantic memory, RAG, ML pipeline, eval harnesses |
| **Sandbox Worker** | `apps/sandbox-worker` · Zero-dep Node.js ESM (`UID 1001`) | Non-root, read-only rootfs, `cap_drop: [ALL]` worker executing repo `package.json` checks with signed envelopes |
| **Shared Contracts** | `packages/shared` · Pure JavaScript + Zod | Shared events, 7-role × 23-permission RBAC matrix, and validation schemas |
| **Infrastructure** | `infra/docker` · Docker Compose | Local full stack (`web`, `api`, `ai-service`, `redis`, `prometheus`) + optional `sandbox` / `observability` profiles |

---

## Capabilities (implemented features)

### 1. Command Center & Delivery Management
- **22+ routed sidebar views** unified under the Enterprise Obsidian UI with `Cmd/Ctrl+K` Command Palette and non-overlapping `Cmd/Ctrl+J` JARVIS drawer (`--jarvis-offset` layout sync).
- **Projects & Workspaces (`/projects`):** Multi-tenant org/workspace hierarchy, atomic issue keys (`PROJ-N`) validated before `$inc`, cascade comment deletion, and live project switching.
- **Kanban Board (`/board`):** Drag-and-drop `@dnd-kit` board synced live via Socket.IO (`entity:mutated` + TanStack Query invalidation) with zero manual refresh.
- **Sprints & Backlog (`/sprints`), Bugs & Issues (`/issues`), Releases (`/releases`):** Full lifecycle management including uppercase/lowercase incident severity normalization (`SEV2` → `sev2`), draft release metadata tracking, and cross-module linkage.

### 2. JARVIS Autonomous Command Center (Text + Live Voice + MCP)
- **58 canonical governed tools** across **23 categories** in `apps/api/src/jarvis/toolRegistry.js` ([JSON inventory](docs/JARVIS_22_TOOL_CAPABILITY_INVENTORY.json)).
- **Text & voice execution parity:** Full-duplex **Gemini Live `v1beta`** (`AudioWorklet` 16 kHz PCM16 in / 24 kHz out) using single-use ephemeral tokens (`POST /api/v1/voice/session`, API keys never leave server) with **57/58** canonical tools aligned (`workitem.create` intentionally stays HITL-only via `propose_action`).
- **Model Context Protocol (MCP JSON-RPC 2.0):** `POST /api/v1/mcp` exposes 9 RBAC-filtered tool aliases dispatching through the exact same `dispatchTool` authority.
- **Evidence-backed answers & controlled navigation:** Every internal OpsPilot fact cites real `_Evidence:_` execution IDs; longest-first word-boundary aliases navigate exact sidebar order (`/coder` for Dev Workforce, `/team` only for Team & RBAC).
- **Deterministic multi-step workflows:** `sprint.analyze_workload`, `github.diagnose_ci`, `release.assess_readiness`, and `ops.analyze_risks`.

### 3. Multi-Agent LangGraph Orchestration & Observability
- **8 specialized LangGraph agents** (Engineering Manager, Developer, Code Review, QA, DevOps, SRE, Security, Documentation) coordinated by a supervisor router + **`synthesizer_node`** retaining disagreements and evidence gaps.
- **Checkpoint durability policy:** Production defaults to required MongoDB checkpoints and fails closed when durable storage is unavailable; development can explicitly allow `MemorySaver()` fallback. Health reports checkpoint mode and availability.
- **Semantic memory:** Workspace-isolated memory with optional embedding retrieval and normalized summary deduplication.
- **Agent Monitor (`/agents`) & Trace Explorer (`/traces`):** Live React Flow orchestration topology, latency/token/cost telemetry, and W3C `traceparent` spans with recursive secret redaction (preserving `totalTokens`/`promptTokens`).

### 4. GitHub Intelligence, Dev Workforce & Engineering Evidence
- **GitHub Intelligence (`/github`):** Self-service GitHub App OAuth, multi-tenant repo/PR/commit sync, raw-body HMAC SHA-256 webhook receiver, `E11000` concurrent replay deduplication, and BullMQ retries.
- **Autonomous Dev Workforce IDE (`/coder`):** 4-pane IDE with bounded `planner ↔ tool_node` agent loop, Gemini 3 / `gemini-4-hydrogen` allowlist + automatic `404`/`429`/`5xx` fallback, deterministic **SOC 2 CC6.8** secret/path policy gate, empty-repo `main` auto-bootstrap, and HITL-gated Draft PRs.
- **Isolated Sandbox Worker (`apps/sandbox-worker`):** Non-root (`1001:1001`), read-only rootfs, `cap_drop: [ALL]` worker executing configured repo `package.json` `test`/`lint`/`build` scripts (missing scripts fail honestly with `exitCode: 127`), HMAC-signed completion envelopes, replay protection (`409`), acknowledged cancellation, and `[REDACTED]` output sanitization. The API atomically reserves shared worker capacity and applies an auditable round-robin tenant policy; expired leases are recovered with bounded attempts.
- **Engineering Evidence (`/engineering-evidence`):** Organization-scoped dashboard filtering coding sessions by date, repository, and outcome, surfacing commit references, check results, approval states, and explicit unverified/incomplete states.

### 5. Company Brain (RAG), Predictive ML & Analytics
- **Company Brain (`/brain`):** Priority-delimiter chunker (`\n````, `\n#`, `\n\n`, `\n`, `. `, ` `) with word-boundary overlap snap, batched Gemini embeddings (`<=100`), and tenant-scoped Atlas `$vectorSearch` with regex-escaped keyword fallback.
- **Forecasts (ML) (`/predictions`) & Analytics (`/analytics`):** OLS sprint velocity forecast with LOOCV & Student's `t` 90% prediction intervals, z-score + `1.25× mean` workload imbalance detection (`F1: 1.0`), defect clustering, and weighted release risk scoring (`accuracy: 1.0`).

### 6. Operations, SRE, Workflow Studio & Governance
- **Incidents (`/incidents`), Services & SLOs (`/services`), System Status (`/status`):** Service catalog, SLO tracking, alert deduplication, Prometheus `/metrics`, live readiness probes, and honest policy-only sandbox reporting.
- **Workflow Automation Studio (`/workflows`):** Visual node-based workflows with durable human-approval pause/resume gates.
- **AI Approvals (`/approvals`), Team & RBAC (`/team`), Audit Logs (`/audit`), Security (`/security`), Enterprise (`/enterprise`):**
  - 7-role × 23-permission RBAC matrix with R0–R4 risk classification, canonical SHA-256 `payloadHash`, atomic CAS (`1×200, 9×409`), and immutable audit logging.
  - OIDC SSO (PKCE / RS256 / `email_verified` guard), SCIM 2.0 Users & Groups lifecycle with org-scoped deprovisioning, FinOps cost attribution, consent-gated Meeting Intelligence, and scoped API keys.
  - Reusable resilience primitives (`apps/api/src/utils/resilience.js`: exponential backoff with jitter, timeout guards, `CircuitBreaker`).
  - Zero host Docker socket mount (`/var/run/docker.sock` unmounted in `opspilot-api` and `opspilot-sandbox-worker`).

### Backend durability and delivery
- **MongoDB transaction baseline:** Production API startup and readiness require a replica-set or sharded topology for multi-record transactions. API startup explicitly creates declared model indexes without dropping existing indexes.
- **Transactional outbox:** Selected sandbox lifecycle changes, JARVIS approval creation, and dispatched tool execution records persist versioned tenant events in the same MongoDB transaction. A retrying publisher supports dead-letter state, and authenticated clients can replay events from a tenant-scoped cursor after reconnect.
- **Mutation idempotency:** The canonical dispatcher derives a scoped short-window idempotency key for legacy write callers and binds it to the validated request. Timeouts with unknown write outcomes are recorded as `ambiguous` and are not retried under the same key.

---

## How actions move through OpsPilot

```mermaid
flowchart LR
    Q[Ask JARVIS] --> C[Context from workspace tools]
    C --> P{Action proposed?}
    P -- No --> R[Read or navigate]
    P -- Yes --> H[Review in AI Approvals]
    H -->|Approve| E[Execute and record outcome]
    H -->|Reject| X[Record decision]
    E --> L[Live workspace and audit history]
    X --> L
```

JARVIS can answer questions and navigate product views directly. When a request proposes a consequential change, reviewers can inspect the request in [AI Approvals](http://localhost:5173/approvals), choose an outcome, and follow resulting activity in the workspace and audit views.

---

## Recent developments

| Product area | What shipped | Evidence |
| --- | --- | --- |
| Engineering Evidence | Filter sessions by date, repository, and outcome. See commits, recorded checks, and approval state. | Dashboard verified in the local app |
| Repository checks | Run configured npm scripts from a local Git checkout and retain their actual results. | Worker unit checks passed locally |
| JARVIS collaboration | Add specialist findings and structured summaries with disagreements and evidence gaps. | Targeted Python tests passed |
| Tool execution | Repeated matching requests reuse a persisted execution reservation. | 100 concurrent requests exercised the same key |
| MongoDB durability | Production requires transaction-capable MongoDB; declared indexes are created at API startup and readiness reports transaction capability. | Full API suite passed against MongoDB replica-set test setup |
| Sandbox scheduling | Capacity reservation, tenant scheduling metadata, bounded lease and queue expiry recovery, and worker-acknowledged cancellation are persisted. | Full API suite passed with concurrency, recovery, queue-expiry, and cancellation cases |
| Realtime recovery | Selected writes persist tenant-scoped outbox events with replay cursors; the web client resumes replay after reconnect. | Full API suite passed with outbox tests; web production build passed |
| Coding safeguards | Failed checks block the commit/approval path; Git operations stage explicit session files and refuse to reset existing branches. | Full API suite passed with coder and repo-tool regression coverage |
| Engineering evaluation | Run a local suite of 100 acceptance fixtures across 20 behavior topics. | Reference set passed 100/100; unchanged baseline passed 0/20 |

The reference suite uses built-in answers to validate its fixtures. It does not measure autonomous agent success on customer repositories.

### Latest CI fixes & test status

The sandbox worker resolves npm through the active Node installation when npm exposes its CLI path, with a platform fallback. The API CI job provisions Redis 7 for its adapter integration test. Local API, AI service, worker, web-build, security-audit, and Compose-configuration checks passed in this remediation pass. GitHub Actions and Docker image rebuilds were not run from this workspace.

### P0 / P1 / P2 & Enterprise Database Hardening

| Priority | Change | Key files | Verified result |
| --- | --- | --- | --- |
| **P0** | OIDC authorization-code exchange & callback (SSRF-guarded discovery, cached JWKS `kid` lookup, PKCE, atomic single-use `SsoAuthState`, RS256/ES256 verification, unverified email block, active `Membership` check, `AuditLog`) | `apps/api/src/services/oidcClient.js`, `apps/api/src/routes/sso.js`, `apps/api/src/sso.oidc.callback.test.js` | **2/2 passed** (`4.22s`) |
| **P0** | Enforce `COOKIE_SECURE=true` in production via `superRefine` hard-fail (plus OIDC env config) | `apps/api/src/config/env.js`, `infra/docker/docker-compose.yml` | Enforced when `NODE_ENV=production` |
| **P0** | Sandbox network egress isolation (`sandbox_internal` `internal: true`, `pids_limit: 128`, `SANDBOX_EGRESS_POLICY=none`, proxy/`NODE_OPTIONS` scrubbing) | `infra/docker/docker-compose.yml`, `apps/sandbox-worker/worker.js` | Compose config valid (`exit 0`) |
| **P1** | Split oversized AI route by extracting `notifyLangGraphResume` and `validateApprovalProposal` | `apps/api/src/services/aiApprovalService.js`, `apps/api/src/routes/ai.js` | 54 lines extracted cleanly |
| **P1** | Zero-dependency API linting & static checks (`node --check`, relative ESM imports, secret prefixes, unsafe `eval`/`new Function` guard, `console.log` ban in `routes/`) | `scripts/api-lint.mjs`, `apps/api/jsconfig.json`, `apps/api/package.json` | **135/135 files passed** |
| **P1** | Recovery tests for expired `ToolExecution` leases (`timed_out` without double execution), expired sandbox completions (`401`), and stuck `OutboxEvent` recovery queries | `apps/api/src/recovery.leases.test.js` | **3/3 passed** (`3.64s`) |
| **P1** | Autonomous coding test outside demo fixtures (novel LRU cache ESM Git repo via `executeRepoTool`) | `apps/api/src/coder.realrepo.test.js` | **1/1 passed** (`12.58s`) |
| **P1** | Explicit, reproducible sandbox remote repo metadata (`repoRef`, `repoSha`, `checkoutMode`: `'none' \| 'local_mirror' \| 'github_app_archive'`) | `apps/api/src/models/sandboxJob.js` | Model updated & validated |
| **P2** | Unseen, independently labelled multi-agent evaluation suite (20 scenarios) | `apps/ai-service/evals/multi_agent_unseen_v1.json`, `apps/ai-service/tests/test_multi_agent_unseen.py` | `overallScore: 0.8914` · `tenantIsolationRate: 1.0` · `hitlRecall: 1.0` · `promptInjectionBlockRate: 1.0` · `collaborationRecall: 1.0` · `hitlPrecision: 0.75` · `routingAccuracy: 0.60` (`p50: 0.4924ms / p95: 1.4586ms`) |
| **P2** | Multi-org & large-workspace performance benchmark (5 orgs × 200 items = 1,000 docs, 50 concurrent queries) | `apps/api/src/performance.multiorg.test.js` | **1/1 passed** (`10.08s`) · **0 cross-tenant leaks** · `p50: 1336.7ms / p95: 1513.89ms / p99: 1529.19ms` |
| **DB / BE** | Enterprise MongoDB pooling (`minPoolSize: 2`, `maxPoolSize: 25`, timeouts, `retryWrites`/`retryReads`), `getDatabaseHealthDetails()` (`pingMs`), `dbLatencyMs` on `/ready`, and `IXSCAN` verification across `AIActionRequest`, `ToolExecution`, `OutboxEvent`, and `WorkItem` | `apps/api/src/config/db.js`, `apps/api/src/routes/health.js`, `apps/api/src/db.enterprise.test.js` | **2/2 passed** (`1.07s`) · zero credential leakage |

### Correctness, Live Stack Proof & Operating Model (Priority 1–3)

| Priority | Change | Key files | Verified result |
| --- | --- | --- | --- |
| **Priority 1** | Atomic outbox events across `POST/PATCH /projects` and `POST/PATCH /sprints` inside `withDatabaseTransaction`, plus `getOutboxHealthMetrics()` & counters | `apps/api/src/routes/engineering.js`, `apps/api/src/services/outbox.js`, `apps/api/src/outbox.atomicity.test.js` | **3/3 passed** (crash rollback, cursor replay, concurrent publish + expired lease reclaim) |
| **Priority 1** | Per-operation reconciliation for `ambiguous` external writes (`applied` → `succeeded`, `not_applied` → `failed` + `retryAllowed: true`, `indeterminate` → stays `ambiguous`), `reconciliation` sub-doc, and `GET /api/v1/jarvis/executions/ambiguous` + `POST /api/v1/jarvis/executions/:executionId/reconcile` | `apps/api/src/services/reconciliation.js`, `apps/api/src/models/toolExecution.js`, `apps/api/src/routes/jarvis.js`, `apps/api/src/reconciliation.test.js` | **1/1 passed** (cross-tenant `404` & `AuditLog`) |
| **Priority 1** | Sandbox reliability matrix: retry exhaustion, real child process kill on `AbortSignal` cancel, multi-instance concurrent reaping, and lost-acknowledgment `409` replay rejection | `apps/api/src/sandbox.reliability.matrix.test.js` | **4/4 passed** |
| **Priority 1** | MongoDB transaction rollback & `/ready` degradation tests (`200` on replica set, `503` degraded when transactions unavailable) | `apps/api/src/db.transactions.test.js` | **2/2 passed** |
| **Priority 1** | Isolated test database guard: switched all 5 new suites to `connectIsolatedTestDb()` / `disconnectIsolatedTestDb()` so tests never touch `.env` Atlas URI | `apps/api/src/test/mongoHelper.js` + 5 new test files | **51/51 files, 141/141 tests passed** |
| **Priority 2** | CI workflow alignment (added `lint`, `typecheck`, and `--profile sandbox` Compose config validation) | `.github/workflows/ci.yml` | Local checks pass · remote GitHub-hosted Linux run **pending push** |
| **Priority 2** | Rebuilt Docker Compose full stack (`ai-service`, `api`, `web`, `redis`, `prometheus`) with `alerts.yml` mounted; verified live auth, atomic project/sprint outbox, cursor pagination + `400`, HITL propose → reject, sandbox queue → duplicate replay → cancel, reconnect cursor replay (`5` events, `0` duplicates post-cursor), and tenant-isolated ambiguous list | `infra/docker/docker-compose.yml` | All **5/5 healthy** · `/ready` `200` (`replica-set`, `mongoTransactions: supported`, `dbLatencyMs: 99.01`, `redis: up`, `socketAdapter: redis`) · no `docker.sock` mount |
| **Priority 2** | MongoDB Atlas failover & backup restoration runbook | `docs/SECURITY_THREAT_MODEL_AND_SSDF.md` | **Pending operator execution** (requires cloud/Atlas credentials) |
| **Priority 2** | Isolated **3-node MongoDB `7.0` failover & backup-restore drill** (`rs.stepDown(60, 10)` + `mongodump`/`mongorestore` + `IXSCAN` check; temp containers cleaned up) | `docs/SECURITY_THREAT_MODEL_AND_SSDF.md` | **PASSED** (`m1→m2` in **`1,867 ms`**, dump **`391 ms` / `2,057 B`**, restore **`983 ms`**, `115/115` docs, `0` failures, `IXSCAN_VERIFIED=true`) |
| **UI Polish** | Cleaner matte-obsidian surfaces & larger readable typography (`html` `16px → 17px`, 41 files `text-[12px] → text-[13px]`, brighter muted ink, larger controls) | `apps/web/src/index.css`, `apps/web/src/components/ui/primitives.jsx`, `apps/web/src/**/*.{js,jsx}` | Rebuilt `opspilot-web` (**0 chunk warnings**, healthy) · live Chrome verified across Command Center, Projects, Board & Approvals |
| **Linux CI Fix** | Switched E2E harness from standalone `MongoMemoryServer` to `MongoMemoryReplSet` (`wiredTiger`), added `!projRes.ok` guard, and retried Linux `fs.rmSync` on Node 22 `node-compile-cache` (`ENOTEMPTY`) | `e2e/start-e2e-api.js`, `e2e/helpers.js`, `apps/api/src/sandbox.reliability.matrix.test.js` | Commit `7329397` · **GitHub Actions [`52399661684`](https://github.com/Sai-Siddhartha-T/OpsPilot/actions/runs/52399661684) 4/4 PASSED** |
| **Priority 3** | Bounded cursor pagination on `GET /projects` and `GET /sprints` (`limit` clamped `1..100`, deterministic `(createdAt, _id)` cursor, `pageInfo` envelope) | `apps/api/src/utils/pagination.js`, `apps/api/src/routes/engineering.js`, `apps/api/src/pagination.cursor.test.js` | **1/1 passed** (no gaps/duplicates, org-isolated, bad cursor `400`) |
| **Priority 3** | User-facing SLIs, SLOs, error-budget burn rates, cached `/metrics` gauges (`opspilot_outbox_*`, `opspilot_sandbox_*`, `opspilot_tool_executions_ambiguous_total`), and 7 Prometheus alert rules | `apps/api/src/middleware/metrics.js`, `infra/observability/alerts.yml`, `infra/observability/prometheus.yml`, `docs/SLI_SLO_AND_ALERTING.md` | Live Prometheus target **`health=up`** · **7/7 alert rules `health=ok`** (`OpsPilotAmbiguousWritesPending` live `state=pending`) |
| **Priority 3** | STRIDE threat-model review & NIST SSDF (SP 800-218) supply-chain evidence with zero-dependency CycloneDX 1.5 SBOM generator | `scripts/generate-sbom.mjs`, `docs/supply-chain/sbom.cdx.json`, `docs/SECURITY_THREAT_MODEL_AND_SSDF.md` | **762 components** (`sha256:adc4f8a2ba8d2e3a...`) |

---

## Quick start

### Prerequisites
- Node.js `>= 20.0.0`, npm `>= 10.0.0`
- Python `3.12` (recommended venv at `apps/ai-service/.venv`)
- Docker Desktop for the Compose runtime
- MongoDB Atlas URI (or local MongoDB) and model-provider credentials for the features you enable

### Docker Compose (Full Stack)

```powershell
# Windows PowerShell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

```bash
# macOS / Linux
test -f .env || cp .env.example .env

# Start core full stack
docker compose -f infra/docker/docker-compose.yml --profile full up --build -d

# Optional: build the isolated sandbox worker profile
docker compose -f infra/docker/docker-compose.yml --profile sandbox build sandbox-worker
```

| Service | Local Address | Health Check |
| --- | --- | --- |
| **Web workspace** | http://localhost:5173 | `/` (`HTTP 200`) |
| **API control plane** | http://localhost:4000 | `/health`, `/ready`, `/metrics` |
| **AI service** | http://localhost:8010 | `/health`, `/ready` |
| **Redis 7** | `localhost:6379` | `redis-cli ping` |
| **Prometheus** | http://localhost:9091 | `/-/ready` |

### Local Development

```bash
npm ci
python -m venv apps/ai-service/.venv
apps/ai-service/.venv/Scripts/python.exe -m pip install -r apps/ai-service/requirements-dev.txt
docker compose -f infra/docker/docker-compose.yml up -d redis

npm run dev:api   # Express + Socket.IO (:4000)
npm run dev:web   # Vite dev server (:5173)
```

Start the AI service from `apps/ai-service`:

```powershell
.venv/Scripts/python.exe -m uvicorn app.main:app --reload --port 8000
```

---

## Verification snapshot

Checks completed for this remediation pass:

| Check | Result |
| --- | --- |
| Full API suite (`npm run test:api`) | **41 test files, 121 tests passed** against the MongoDB replica-set test setup; final voice/GitHub repository-authorization suites passed **3 files / 9 tests**. Vitest needed to force-stop one child process after its 10-second shutdown grace period |
| AI service (`.venv/Scripts/python.exe -m pytest -v` from `apps/ai-service`) | **68 passed**, one upstream LangChain pending-deprecation warning |
| Sandbox worker (`npm run test:worker`) | **2 passed** |
| Web production build (`npm run build:web`) | Passed with **zero chunk-size warnings**; dependency annotation comments were removed by Rollup |
| Security audit (`node scripts/security-audit.js`) | **402 tracked files scanned**, no tracked secret files or secret-pattern matches |
| Docker Compose config (`docker compose ... config --quiet`) | Passed |
| Live Docker rebuild and localhost UI/API check | Not run: Docker Desktop engine was unavailable and ports 5173/4000 had no listener |
| GitHub Actions | Not run from this workspace |

#### Latest P0 / P1 / P2 & enterprise DB hardening checks

| Check | Result |
| --- | --- |
| Full API suite (`npm run test:api`) | **46/46 test files, 130/130 tests passed** (`94.71s`, exit `0`) |
| AI service (`pytest` from `apps/ai-service`) | **69/69 passed**, 1 LangChain deprecation warning (`27.02s`, exit `0`) |
| API lint & static checks (`npm run lint -w @opspilot/api`) | **135 files checked, PASS** (exit `0`) |
| Security & secret audit (`node scripts/security-audit.js`) | **402 tracked files checked, PASS** (exit `0`) |
| Docker Compose validation (`docker compose -f infra/docker/docker-compose.yml --profile full --profile sandbox config --quiet`) | **PASS** (exit `0`) |
| Diff hygiene (`git diff --check`) | **PASS** (exit `0`, LF/CRLF warnings only) |

#### Latest Priority 1–3 full-suite & live Docker Compose checks

| Check | Result |
| --- | --- |
| Full API suite (`npm run test:api`) | **51/51 test files, 141/141 tests passed** (`62.71s`, exit `0`) |
| AI service (`pytest` from `apps/ai-service`) | **69/69 passed**, 1 LangChain deprecation warning (`22.81s`, exit `0`) |
| Sandbox worker (`npm run test:worker`) | **2/2 passed** (`2.34s`, exit `0`) |
| Web production build (`npm run build:web`) | **PASS** (`19.61s`, 0 chunk-size warnings) |
| API lint & static checks (`lint` + `typecheck` on `@opspilot/api`) | **143/143 files checked, PASS** (exit `0`) |
| Security & secret audit (`node scripts/security-audit.js`) | **424 tracked files checked, PASS** (exit `0`) |
| CycloneDX SBOM (`node scripts/generate-sbom.mjs`) | **762 components generated** (exit `0`) |
| Docker Compose validation (`--profile full --profile sandbox`) | **PASS** (exit `0`) |
| Live Docker Compose stack (`ai-service`, `api`, `web`, `redis`, `prometheus`) | All **5/5 healthy**; `/ready` `200` (`replica-set`, `mongoTransactions: supported`, `dbLatencyMs: 99.01`, `redis: up`, `socketAdapter: redis`); `docker_sandbox_internal` `Internal: true`; no `docker.sock` mount |
| Live Prometheus scrape & alert rules | Target `http://api:4000/metrics` **`health=up`**; **7/7 alert rules `health=ok`** (`OpsPilotAmbiguousWritesPending` live `state=pending` for 2 real DB rows) |
| Live E2E smoke flows (`http://localhost:4000`) | 401 guards (`4/4`), atomic project+sprint outbox, cursor pagination + bad cursor `400`, HITL propose → reject, sandbox queue → duplicate replay → cancel, cursor replay (`5` events, `0` duplicates post-cursor), tenant-isolated ambiguous list (`0` vs `2` global) |
| Diff hygiene (`git diff --check`) | **PASS** (exit `0`, LF/CRLF warnings only) |
| GitHub-hosted Linux CI & Atlas failover/restore drill | **Pending push** (`.github/workflows/ci.yml`) and **Pending operator execution** (documented runbook) |
| 3-node MongoDB `7.0` failover & backup-restore drill | **PASSED** (`m1 → m2` election **`1,867 ms`**, `retryWrites` post-failover **`51`** docs, `mongodump` **`391 ms`**, `mongorestore` **`983 ms`**, `115/115` docs, `IXSCAN_VERIFIED=true`) |

#### Latest GitHub-hosted Linux CI & live UI verification

| Check | Result |
| --- | --- |
| GitHub Actions Linux run ([`52399661684`](https://github.com/Sai-Siddhartha-T/OpsPilot/actions/runs/52399661684), commit `7329397`) | **`conclusion: success` (4/4 jobs green)** — `node-build-and-test`, `playwright-e2e`, `docker-compose-validate`, `ai-service-tests` |
| Targeted matrix test + lint + secret audit (post-CI fix) | `sandbox.reliability.matrix.test.js` **4/4 passed** · API lint **143/143 passed** · security audit **436 tracked files passed** |
| Live UI visual QA (`http://localhost:5173`) | Verified enlarged `17px` root / `13px` labels & matte-obsidian cards on Command Center, Projects, Kanban Board, and AI Approvals (zero horizontal overflow, zero clipping, zero overlaps) |
| Atlas cloud-managed failover / PITR snapshot restore (M10+) | Still requires Atlas Console/API credentials (kept distinct from the verified local 3-node MongoDB `7.0` drill above) |

Previously recorded benchmark and Playwright results below were produced before this remediation pass and have not been rerun here.

| Previously recorded check | Result |
| --- | --- |
| Reliability benchmarks (`reliability.benchmark.test.js`) | 10-way HITL race **`1×200, 9×409`** (`p95: 263.65ms`) · 10-way webhook storm **`1` persisted** (`p95: 144.42ms`) |
| Multi-agent benchmark (`run_multi_agent_benchmarks.py`) | **`overallScore: 0.9417`** (`tenantIsolationRate: 1.0`, `hitlF1: 1.0`, `injection block: 1.0`) |
| ML evaluation suite (`run_ml_evals.py`) | **`overallScore: 1.0`** (`MAE: 0.92`, `R²: 0.8518`, `workloadF1: 1.0`, `releaseRisk: 1.0`) |
| Playwright Chromium E2E (`npm run test:e2e`) | **7/7 passed** |
| Engineering reference fixtures | 100/100 reference cases · unchanged baseline 0/20 |

Run focused checks from the repository root.

```bash
npm run test:api -- src/engineeringEvidence.test.js src/toolExecution.reliability.test.js
npm run test:worker
npm run build:web
npm run eval:engineering:reference
```

For the AI service, run `python -m pytest -v tests/test_memory_relevance.py tests/test_collaboration_summary.py` from `apps/ai-service` using the project virtual environment.

---

## Documentation

| Resource | Purpose |
| --- | --- |
| [Engineering evidence](docs/ENGINEERING_EVIDENCE.md) | Dashboard metrics, worker setup and evaluation commands |
| [4-pillar benchmark report](docs/IMPROVEMENTS_BENCHMARK_REPORT.md) | Measured sandbox, multi-agent, concurrency and ML benchmarks |
| [22-section JARVIS acceptance report](docs/JARVIS_22_SECTION_ACCEPTANCE_REPORT.md) | Live 22-section acceptance matrix, Workflows A–F & defects fixed |
| [22-section baseline](docs/JARVIS_22_SECTION_BASELINE.md) | Environment discovery & route-to-tool baseline |
| [Canonical tool inventory](docs/JARVIS_22_TOOL_CAPABILITY_INVENTORY.json) | Machine-readable inventory of all 58 JARVIS tools |
| [Implementation status](docs/IMPLEMENTATION_STATUS.md) | Module-level implementation inventory |
| [Backend durability foundations](docs/ENTERPRISE_BACKEND_FOUNDATIONS.md) | MongoDB transaction baseline, indexes, outbox, idempotency, and sandbox scheduling |
| [Enterprise backend hardening report](docs/ENTERPRISE_BACKEND_HARDENING_REPORT.md) | P0/P1/P2 security, OIDC, sandbox egress, linting, recovery, unseen evals, multi-org benchmark & MongoDB `IXSCAN` summary |
| [SLIs, SLOs & alerting model](docs/SLI_SLO_AND_ALERTING.md) | User-facing SLIs, 30-day SLO targets, error-budget burn rates, and Prometheus alert rules |
| [Threat model & NIST SSDF evidence](docs/SECURITY_THREAT_MODEL_AND_SSDF.md) | STRIDE review, NIST SSDF (SP 800-218) mapping, and Atlas failover/backup restore runbook |
| [CycloneDX 1.5 SBOM](docs/supply-chain/sbom.cdx.json) | Generated supply-chain inventory (762 npm + PyPI components) |
| [Audit remediation report](docs/audit/FINAL_REMEDIATION_REPORT.md) | Changes and evidence from the current remediation pass |
| [Remaining audit work](docs/audit/REMAINING_WORK.md) | Confirmed gaps and runtime work that still needs closure |
| [AI evaluation framework](docs/AI_EVALUATION_FRAMEWORK.md) | Evaluation datasets and workflows |
| [Memory architecture](docs/MEMORY_ARCHITECTURE.md) | Agent memory design |
| [LangGraph durability](docs/LANGGRAPH_DURABILITY.md) | Checkpointing and workflow continuity |
| [Observability architecture](docs/OBSERVABILITY_ARCHITECTURE.md) | Tracing and metrics |
| [Gemini Live voice](docs/GEMINI_LIVE_VOICE.md) | Voice integration overview |
| [Playwright E2E](docs/PLAYWRIGHT_E2E.md) | Browser E2E harness and fixtures |
| [Production deployment checklist](docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md) | Deployment preparation |
| [Production runbook](docs/PRODUCTION_RUNBOOK.md) | Operational procedures |
| [Engineering conventions](AGENTS.md) | Repository development invariants |
| [Historical README](docs/README_HISTORY.md) | Earlier architecture detail and verification snapshots |
