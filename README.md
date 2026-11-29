# Campus Operations Management with Agentic RAG

A React + Vite campus operations workspace with an Express/TypeScript API. MongoDB stores users, tickets, assignments, notifications, audit records, and the public knowledge changelog. Gemini provides language and embedding models, Qdrant stores knowledge and active-ticket vectors, and LangGraph routes campus questions and repair reports.

## Workspaces

- Students and faculty use Home, Campus Explorer, Campus Assistant, and My Tickets. The assistant grounds campus answers in retrieved sources and pauses repair reports for review. My Tickets includes the lifecycle tracker, resolution notes, followed incidents, removal reasons, and the public knowledge changelog.
- Technicians see assigned tickets in Workload and move an order through In Progress and Submitted for reporter verification.
- Administrators manage routing approvals, broadcasts, users and the staff allowlist, knowledge documents, and append-only audit logs. Sensitive document and ticket removal requires ADMIN_SECRET_KEY and a reason.

## Local setup

Use Node.js 22 or newer. Copy .env.example to .env, enter the service credentials, then run:

    Copy-Item .env.example .env
    npm ci
    npm run dev

The initial administrator is created on first startup when INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD are set and no administrator exists. Use a unique password and ADMIN_SECRET_KEY. Local development can use the in-memory store when MongoDB is not configured; production requires MongoDB.

## Required production services

Configure these in the hosting provider; never commit their values:

- MONGODB_URI and MONGODB_DATABASE
- GEMINI_API_KEY
- Qdrant: QDRANT_URL and QDRANT_API_KEY; optionally QDRANT_COLLECTION / QDRANT_ACTIVE_TICKETS_COLLECTION. The collection is created automatically using the active Gemini embedding width.
- ADMIN_SECRET_KEY
- INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD for the first admin bootstrap
- Optional LangSmith tracing: LANGCHAIN_TRACING_V2=true, LANGCHAIN_API_KEY, and LANGCHAIN_PROJECT

Each service should use persistent managed storage. Render's local filesystem is not the source of truth. Session tokens are process-local and are invalidated when the server restarts.

## Render Blueprint

Connect this repository in Render and create a Blueprint from `render.yaml`. The service builds from the repository root. `QDRANT_URL` is prefilled for the configured cluster; enter a newly rotated `QDRANT_API_KEY` and the other required credentials in Render before deploying. Never commit API keys.

The Render build command is npm ci && npm run build; the start command is npm start, and the health check is /api/health.

## API notes

- POST /api/assistant handles both grounded knowledge questions and complaint review/confirmation through the LangGraph supervisor.
- POST /api/complaints/analyze and /api/complaints/submit support structured reporting.
- GET /api/tickets returns only the caller's tickets/follows, a technician's assigned workload, or all tickets to an administrator.
- Audit and knowledge changelog records are append-only through the database abstraction; audit reads are administrator-only.
- npm run build compiles TypeScript and builds the Vite client. npm test runs the existing test suite and is intentionally not part of deployment.
