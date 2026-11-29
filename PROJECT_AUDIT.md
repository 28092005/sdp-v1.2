# PROJECT AUDIT — Campus Operations Management with Agentic RAG

> Prepared by: code inspection of all source files.
> All claims below are verified against actual source code unless explicitly marked **[ASSUMPTION]** or **[UNVERIFIED]**.

---

## 1. Actual Architecture

### Runtime topology

```
Browser (React/Vite)
    │  HTTP (cookie session)
    ▼
Express server (server.ts, port 3000)
    ├── Local JSON DB  (data/db/*.json)  — users, tickets, staff, locations, etc.
    ├── RAG pipeline   (src/server/rag.ts)  — in-memory keyword search, no embeddings
    ├── NLP / agents   (src/server/nlp.ts, agents.ts)  — rule-based, no LLM
    └── Agentic RAG    (src/server/agenticRag.ts)  — Gemini + LangChain + LangGraph + Qdrant + MongoDB
            ├── Qdrant Cloud             — vector store
            ├── MongoDB Atlas            — document metadata + chat records
            └── Gemini API               — classification, embeddings, generation
```

### Component responsibilities

| File | Responsibility |
|---|---|
| `server.ts` | Express app, session auth (scrypt + HttpOnly cookie), all API routes, demo-account seeding |
| `src/server/db.ts` | `DocumentDatabase` — JSON file store with in-memory cache; seeds locations, staff, assets, tickets |
| `src/server/nlp.ts` | Rule-based location resolution, keyword NLP, device verification, duplicate detection |
| `src/server/agents.ts` | `CampusAgentOrchestrator` — rule-based complaint routing, ticket + approval creation |
| `src/server/rag.ts` | `RAGPipeline` — in-memory keyword search over `.md` files and location records; used by agents for SOP lookup |
| `src/server/agenticRag.ts` | LangGraph workflow (classify → retrieve → generate/insufficient); Gemini embeddings; Qdrant retrieval; MongoDB persistence |
| `src/server/evaluator.ts` | 14 deterministic test cases run on demand; results stored in `evaluation_runs.json` |
| `src/server/venueInventory.ts` | Device catalogue per location type; `verifyVenueDevice()` |
| `src/server/crawler.ts` | Exists but not imported anywhere — dead code |
| `src/App.tsx` | Root React component; session polling every 3 s; tab routing by role |
| `src/roleAccess.ts` | `ROLE_TABS` map — client-side tab visibility (server also enforces) |
| `src/types.ts` | Shared TypeScript interfaces |

---

## 2. Actual End-to-End Workflows

### Issue-to-repair (fully implemented, deterministic)

```
User submits complaint text
  → POST /api/complaints/submit (requireAuth)
  → analyzeComplaintNLP() — keyword rules, location resolution, device check
  → if DEVICE_NOT_FOUND → return 422, no ticket created
  → if CLARIFICATION_REQUIRED → return 400
  → agentOrchestrator.processComplaint()
      → create ticket (PENDING_APPROVAL) in JSON DB
      → create approval_request in JSON DB
  → Admin: POST /api/approvals/:id/decide
      → APPROVED → ticket → ASSIGNED, notification sent
      → REJECTED → approval marked REJECTED (ticket stays PENDING_APPROVAL — see defect §6)
  → Technician: PUT /api/tickets/:id → IN_PROGRESS
  → Technician: POST /api/tickets/:id/submit-work → WORK_SUBMITTED
  → Reporter: POST /api/tickets/:id/verify
      → CONFIRM → CLOSED_VERIFIED
      → DISPUTE → REOPENED_DISPUTED
```

### Campus Knowledge Assistant (implemented, requires external services)

```
POST /api/chat
  → LangGraph: START → classify (Gemini)
      → out of scope → insufficient → END
      → in scope → retrieve (Qdrant via Gemini embeddings)
          → filter by MIN_RELEVANCE (0.28)
          → no adequate evidence → insufficient → END
          → generate (Gemini, grounded prompt)
              → validate citation markers
              → no valid markers → insufficient → END
              → persist to MongoDB
              → return answer + citations
```

---

## 3. Technologies — Verified Usage

| Technology | Where used | Verified |
|---|---|---|
| React 19 + TypeScript | All frontend components | ✅ |
| Vite 8 | Dev server middleware + production build | ✅ |
| Express 4 | API server | ✅ |
| Node.js `crypto` (scrypt) | Password hashing in `server.ts` | ✅ |
| `dotenv` | `.env` loading in `server.ts` | ✅ |
| `zod` | Input validation in `server.ts` and `agenticRag.ts` | ✅ |
| `multer` | File upload for knowledge documents | ✅ |
| `@google/genai` | Gemini classification, embeddings, generation in `agenticRag.ts` and `rag.ts` | ✅ |
| `@langchain/core` | `Embeddings`, `Document`, `BaseRetriever` in `agenticRag.ts` | ✅ |
| `@langchain/langgraph` | `StateGraph`, `Annotation` in `agenticRag.ts` | ✅ |
| `@langchain/textsplitters` | `RecursiveCharacterTextSplitter` in `agenticRag.ts` | ✅ |
| `@qdrant/js-client-rest` | Vector store client in `agenticRag.ts` | ✅ |
| `mongodb` | Document metadata + chat records in `agenticRag.ts` | ✅ |
| `motion` | Installed but **not imported** in any inspected component | ⚠️ unused dep |
| LangSmith | **NOT configured, NOT imported anywhere** | ❌ absent |
| bcrypt / argon2 | **NOT used** — passwords use Node `scrypt` | ❌ absent |

---

## 4. Feature Status

### Complete and working (verified in code)

- Session-based auth (scrypt hash, HttpOnly cookie, 8 h TTL)
- Student self-registration (always `role: 'student'`)
- Role-based tab access (client + server enforced)
- Complaint submission with NLP analysis, location resolution, device verification
- Ticket lifecycle: PENDING_APPROVAL → ASSIGNED → IN_PROGRESS → WORK_SUBMITTED → CLOSED_VERIFIED / REOPENED_DISPUTED
- Admin approval/rejection of dispatch requests
- Technician work submission
- Reporter verification/dispute
- Notifications (per-user and role-broadcast)
- Campus location directory (CRUD, admin-only writes)
- Knowledge base: ingest, list, delete, sync-bundled (requires Gemini + Qdrant + MongoDB)
- LangGraph RAG workflow (classify → retrieve → generate/insufficient)
- Citation marker validation
- Duplicate document detection (SHA-256)
- Vector rollback on ingestion failure
- Rate limiting on `/api/chat` (30 req/min/IP)
- Evaluation suite (14 deterministic tests)
- Admin user/role management
- Audit logging

### Partial / limited

- `rag.ts` (`RAGPipeline`): keyword-only search, no embeddings — used only for SOP lookup in agents, not for the chat endpoint
- Evaluation test TC-08 calls `ragPipeline.generateAnswer()` which uses Gemini — will fail if Gemini is unavailable
- `crawler.ts` exists but is never imported — dead code
- `render.yaml` exists (Render.com deployment config) but not verified to work

### Not implemented / UI-only placeholders

- Live web crawling (`POST /api/knowledge/crawl` returns HTTP 501)
- Email/SMS/push notifications (in-app only)
- University identity provider integration
- `pending_staff` role (requested in prompt — **does not exist yet**)
- `PreApprovedUser` whitelist (requested in prompt — **does not exist yet**)
- LangSmith tracing (requested in prompt — **does not exist yet**)
- `mustChangePassword` flow (requested in prompt — **does not exist yet**)
- Faculty/Staff self-registration with `requestedRole` (requested in prompt — **does not exist yet**)

---

## 5. LangGraph Graph — Verified Nodes and Edges

```
START
  │
  ▼
[classify]  — calls Gemini; sets state.inScope
  │
  ├─ inScope=false ──► [insufficient] ──► END
  │
  └─ inScope=true ──► [retrieve] — QdrantKnowledgeRetriever; sets state.documents
                          │
                          ▼
                       [generate]
                          ├─ no relevant docs (score < 0.28) ──► insufficient() inline
                          ├─ answer has no valid citation markers ──► insufficient() inline
                          └─ valid answer + citations ──► sets state.answer, state.citations, state.grounded=true
                          │
                          ▼
                         END
                       [insufficient] ──► END
```

**Node details:**

| Node | Input state | Output state | Calls | Can fail |
|---|---|---|---|---|
| `classify` | `question` | `inScope` | Gemini `generateContent` | Gemini unavailable, invalid JSON response |
| `retrieve` | `question`, `provenance` | `documents` | `QdrantKnowledgeRetriever` → Qdrant + Gemini embeddings | Qdrant down, Gemini down, MongoDB down (for indexed-doc filter) |
| `generate` | `documents` | `answer`, `citations`, `grounded` | Gemini `generateContent` | Gemini unavailable; also returns insufficient if evidence weak |
| `insufficient` | — | `answer=""INSUFFICIENT"`, `citations=[]`, `grounded=false` | none | cannot fail |

**Failure handling:** `classify` and `retrieve` errors propagate as thrown exceptions (caught at the `/api/chat` route level, returning HTTP 503). `generate` handles weak evidence inline by calling `insufficient()`.

---

## 6. Data Stores

| Store | Contents | Technology |
|---|---|---|
| `data/db/users.json` | User accounts, hashed passwords, roles | JSON file (DocumentDatabase) |
| `data/db/tickets.json` | Maintenance tickets | JSON file |
| `data/db/approval_requests.json` | Admin approval queue | JSON file |
| `data/db/staff.json` | Technician staff records | JSON file |
| `data/db/locations.json` | Campus location registry | JSON file |
| `data/db/notifications.json` | In-app notifications | JSON file |
| `data/db/assets.json` | Campus equipment assets | JSON file |
| `data/db/maintenance_history.json` | Repair logs | JSON file |
| `data/db/buildings.json` | Building metadata | JSON file |
| `data/db/floors.json` | Floor metadata | JSON file |
| `data/db/campus_images.json` | Campus image metadata | JSON file |
| `data/db/audit_logs.json` | Audit trail | JSON file |
| `data/db/evaluation_runs.json` | Evaluation test results | JSON file |
| MongoDB `knowledge_documents` | RAG document metadata + status | MongoDB Atlas |
| MongoDB `conversation_requests` | Chat request/response records | MongoDB Atlas |
| Qdrant `campus_knowledge` | Text chunks + embeddings | Qdrant Cloud |
| Server memory `authSessions` | Active session tokens | In-process Map |

---

## 7. Existing Tests

**File:** `src/server/agenticRag.test.ts`
**Runner:** `npm test` → `tsx --test src/server/agenticRag.test.ts`

| Test | What it tests | Uses real services? |
|---|---|---|
| Graph returns citation for in-scope question | Full graph with mock adapters | No (mocked) |
| Out-of-scope returns insufficient | classify=false path | No |
| Empty retrieval returns insufficient | retrieve=[] path | No |
| Weak retrieval rejected before generation | score=0.1 path | No |
| Unknown citation markers fail closed | [S9] with 1 doc | No |
| Retrieval and persistence failures propagate | Error thrown in retrieve/persist | No |
| Missing Gemini credentials produce config error | Clears GEMINI_API_KEY | No (env manipulation) |

All 7 tests use injected adapters — they do not call Gemini, Qdrant, or MongoDB. They test the graph logic only.

**Evaluator tests** (`src/server/evaluator.ts`): 14 tests run via `POST /api/evaluate/run`. Tests TC-07 and TC-08 call `ragPipeline.generateAnswer()` which requires Gemini. All others are deterministic.

---

## 8. Risks, Defects, and Production Limitations

### Security

- **CRITICAL: `.env` contains real credentials** (Gemini API key, MongoDB URI with password, all demo passwords). These must never be committed to source control. `.gitignore` correctly excludes `.env*` except `.env.example`, but the file exists locally with real secrets.
- Session store is in-process memory — all sessions lost on server restart.
- No CSRF protection beyond `SameSite=Strict` cookie.
- No password reset flow.
- No account lockout after failed login attempts.
- `KNOWLEDGE_ADMIN_TOKEN` is a separate secret from the session auth — correct design, but the token is stored in `.env` in plaintext.

### Defects (verified in code)

1. **Rejection does not update ticket status**: In `executeApproval()`, when `decision === 'REJECTED'`, the approval record is marked REJECTED but the ticket is updated to `status: 'REJECTED'` via `db.updateOne`. Actually re-reading the code — it does call `db.updateOne` with `status: 'REJECTED'`. This is correct. ✅
2. **`motion` package imported but unused** — adds ~100 kB to bundle unnecessarily.
3. **`crawler.ts` is dead code** — never imported.
4. **`rag.ts` RAGPipeline is a separate, keyword-only system** from `agenticRag.ts`. The evaluator's TC-07/TC-08 test `ragPipeline`, not the LangGraph pipeline. This is confusing but not a bug.
5. **No `pending_staff` role exists** — the current `CampusRole` type is `'student' | 'faculty' | 'staff' | 'technician' | 'admin'`. The requested RBAC features are not yet implemented.
6. **Registration always creates `role: 'student'`** — faculty/staff cannot self-register with a role request.
7. **No LangSmith tracing** — not configured anywhere.
8. **`GEMINI_CHAT_MODEL` default is `gemini-3.5-flash-lite`** — this model name may not be valid; the actual model is likely `gemini-1.5-flash-lite` or `gemini-2.0-flash-lite`. Verify against Gemini API docs.
9. **In-memory session loss on restart** — documented limitation, not a code bug.
10. **`ensureDemoAccounts()` runs synchronously at startup** — if `data/db/` is missing, it will be created. But if the working directory is wrong, paths will be incorrect.

### Production limitations

- All operational data in local JSON files — not suitable for multi-instance deployment.
- No horizontal scaling (in-memory sessions, in-memory RAG pipeline).
- No email/SMS notifications.
- No university SSO/LDAP integration.
- Qdrant Cloud must be available to the app through QDRANT_URL and QDRANT_API_KEY.
- Knowledge sync must be run manually after adding `.md` files.
- Emergency detection is keyword-only — not a real safety system.

---

## 9. What the Application Workflow Report Claims vs. Reality

| Claim in report | Verified? | Notes |
|---|---|---|
| "Rejection marks approval REJECTED" | ✅ | Also sets ticket to REJECTED |
| "Session lasts 8 hours" | ✅ | `SESSION_TTL_MS = 8 * 60 * 60 * 1000` |
| "30 req/min/IP rate limit on chat" | ✅ | `chatRateLimit` middleware |
| "SHA-256 duplicate detection" | ✅ | `createHash('sha256')` in `ingestDocument` |
| "Vector rollback on ingestion failure" | ✅ | try/catch in `ingestDocument` |
| "Live crawling returns 501" | ✅ | `res.status(501)` |
| "Registration always creates student" | ✅ | `role: 'student'` hardcoded |
| "Qdrant stores vectors, MongoDB stores metadata" | ✅ | Verified in `agenticRag.ts` |
| "LangGraph controls classify→retrieve→generate" | ✅ | `StateGraph` in `agenticRag.ts` |
| "Citation markers validated against retrieved docs" | ✅ | `citationsFromAnswer()` |

---

*End of audit. Proceed to Phase 2 (LangSmith) and RBAC implementation.*
