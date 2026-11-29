# ARCHITECTURE.md

## System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        Browser (React 19)                        │
│  AuthPage │ Dashboards │ ComplaintPortal │ CampusRAGChat │ Admin │
└────────────────────────────┬────────────────────────────────────┘
                             │ HTTP (HttpOnly session cookie)
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                    Express Server (server.ts)                    │
│                                                                  │
│  Auth routes      /api/auth/*                                    │
│  Ticket routes    /api/tickets, /api/approvals                   │
│  Location routes  /api/locations, /api/venues                    │
│  Admin RBAC       /api/admin/pending-staff, /api/admin/pre-approve│
│  RAG routes       /api/chat, /api/knowledge/*                    │
│  Evaluation       /api/evaluate/*                                │
└──────┬──────────────────────────┬───────────────────────────────┘
       │                          │
       ▼                          ▼
┌─────────────┐        ┌──────────────────────────────────────────┐
│ JSON File DB│        │         Agentic RAG Pipeline              │
│ data/db/    │        │  (src/server/agenticRag.ts)               │
│             │        │                                           │
│ users.json  │        │  LangGraph StateGraph                     │
│ tickets.json│        │  START → classify → retrieve → generate   │
│ staff.json  │        │                  ↘ insufficient → END     │
│ locations.. │        │                                           │
│ approvals.. │        │  Gemini API  — classify + embed + generate│
   Qdrant - managed cloud vector store
│ audit_logs  │        │  MongoDB     — doc metadata + chat records│
│ pre_approved│        │  LangSmith   — optional tracing           │
└─────────────┘        └──────────────────────────────────────────┘
```

---

## Component Responsibilities

| Component | Responsibility |
|---|---|
| `server.ts` | Express app, session auth (scrypt + HttpOnly cookie), all API routes, demo-account seeding, initial admin seeding |
| `src/server/db.ts` | `DocumentDatabase` — JSON file store with in-memory cache; seeds all operational data |
| `src/server/nlp.ts` | Rule-based location resolution, keyword NLP, device verification, duplicate detection |
| `src/server/agents.ts` | `CampusAgentOrchestrator` — rule-based complaint routing, ticket + approval creation |
| `src/server/rag.ts` | `RAGPipeline` — in-memory keyword search over `.md` files; used for SOP lookup in agents only |
| `src/server/agenticRag.ts` | LangGraph workflow; Gemini embeddings; Qdrant retrieval; MongoDB persistence; LangSmith tracing |
| `src/server/evaluator.ts` | 14 deterministic test cases; results stored in `evaluation_runs.json` |
| `src/server/venueInventory.ts` | Device catalogue per location type; `verifyVenueDevice()` |
| `src/App.tsx` | Root React component; session polling every 3 s; tab routing by role; pending_staff guard |
| `src/roleAccess.ts` | `ROLE_TABS` map — client-side tab visibility (server also enforces) |

---

## Two Separate Storage Systems

**Why JSON files AND MongoDB?**

| JSON files (`data/db/`) | MongoDB Atlas |
|---|---|
| Operational data: users, tickets, staff, locations, notifications, approvals | RAG knowledge: document metadata, indexing status, chat records |
| Fast local reads, no external dependency | Needed for vector-search metadata and conversation history |
| Lost on disk wipe; not suitable for multi-instance | Persistent cloud storage for knowledge base |
| Session store is in-process memory (lost on restart) | Chat records survive server restarts |

---

## Authentication Flow

```
POST /api/auth/login
  → scrypt hash check against users.json
  → create random 32-byte session token
  → store in authSessions Map (in-memory, 8h TTL)
  → Set-Cookie: campus_session=<token>; HttpOnly; SameSite=Strict

Every protected request:
  → read cookie → look up session → load user from users.json
  → attach to req.authUser
  → server NEVER trusts role/id from request body
```

---

## Role Hierarchy

```
pending_staff  → holding page only, no tools
student        → dashboard, home, explorer, rag-chat, complaint
faculty        → same as student
staff          → same as student
technician     → same as student + technician workboard
admin          → decision-center, user-management, layout-manager, knowledge-base, evaluator
```

---

## Technologies

| Technology | Role |
|---|---|
| React 19 + TypeScript | Frontend UI |
| Vite 8 | Dev server + production bundler |
| Express 4 | API server |
| Node.js `crypto` (scrypt) | Password hashing |
| `@langchain/langgraph` | RAG workflow graph (classify→retrieve→generate) |
| `@langchain/core` | Embeddings, Document, BaseRetriever abstractions |
| `@langchain/textsplitters` | Chunk documents into 1000-char pieces with 150-char overlap |
| `@google/genai` | Gemini: scope classification, embeddings, answer generation |
| `@qdrant/js-client-rest` | Qdrant Cloud vector store client |
| `mongodb` | Document metadata + chat records |
| LangSmith | Optional tracing of LangGraph runs |
| `zod` | Input validation on all API routes |
| `dotenv` | Environment variable loading |
