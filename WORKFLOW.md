# WORKFLOW.md

## 1. Issue-to-Repair Flow

```
User types complaint text
        │
        ▼
POST /api/complaints/analyze  (live preview while typing)
  → analyzeComplaintNLP()
  → keyword rules → category, urgency, priority
  → resolveLocationFromText() → match against locations.json
  → verifyVenueDevice() → check device exists at venue
  → search tickets for duplicates
        │
        ├─ AMBIGUOUS location → ask user to clarify
        ├─ DEVICE_NOT_FOUND → block, show suggested venues
        └─ OK → show analysis preview
        │
        ▼
POST /api/complaints/submit  (user clicks Submit)
  → agentOrchestrator.processComplaint()
  → search maintenance history + SOP
  → pick specialist agent + available technician
  → create ticket (status: PENDING_APPROVAL) in tickets.json
  → create approval_request in approval_requests.json
  → return ticket ID + approval request ID
        │
        ▼
Admin opens AI Decision Center
  → GET /api/approvals
  → POST /api/approvals/:id/decide  { decision: "APPROVED" }
      → ticket → ASSIGNED
      → notification sent to requester
        │
        ▼
Technician opens Technician Workboard
  → PUT /api/tickets/:id  → IN_PROGRESS
  → POST /api/tickets/:id/submit-work  → WORK_SUBMITTED
  → maintenance_history record created
  → notification sent to reporter + admin
        │
        ▼
Reporter opens notification
  → POST /api/tickets/:id/verify  { action: "CONFIRM", rating: 5 }
      → CLOSED_VERIFIED  ✓
  → POST /api/tickets/:id/verify  { action: "DISPUTE", disputeReason: "..." }
      → REOPENED_DISPUTED → technician works again
```

**Ticket state machine:**
```
PENDING_APPROVAL → ASSIGNED → IN_PROGRESS → WORK_SUBMITTED → CLOSED_VERIFIED
                                                    ↓
                                           REOPENED_DISPUTED → IN_PROGRESS → ...
PENDING_APPROVAL → REJECTED  (admin rejects)
```

---

## 2. Campus Knowledge Assistant Flow (LangGraph)

```
POST /api/chat  { message, provenance, conversationId? }
        │
        ▼
LangGraph graph.invoke()
        │
   [START]
        │
        ▼
  [classify]  ── Gemini generateContent()
               ── prompt: "Is this about campus operations?"
               ── returns: { inScope: true/false }
        │
        ├─ inScope=false ──► [insufficient] ──► END
        │                     returns INSUFFICIENT constant
        │
        └─ inScope=true
               │
               ▼
         [retrieve]  ── QdrantKnowledgeRetriever
                     ── embedQuery() via Gemini
                     ── Qdrant cosine query top-6 chunks
                     ── filter: only status="indexed" docs from MongoDB
                     ── returns: Document[] with score metadata
               │
               ▼
         [generate]
               ├─ pending_staff role → blocked response
               ├─ filter docs: score >= 0.28 (MIN_RELEVANCE)
               ├─ no docs pass → insufficient()
               ├─ Gemini generateContent() with grounded prompt
               ├─ citationsFromAnswer() validates [S1],[S2]... markers
               │    against actual retrieved docs
               ├─ invalid/missing markers → insufficient()
               └─ valid → { answer, citations, grounded: true }
               │
               ▼
             [END]
        │
        ▼
persist to MongoDB conversation_requests
return ChatResult { requestId, conversationId, answer, citations, grounded, sourcesFound }
```

### LangGraph Node Details

| Node | Input | Output | Calls | Failure |
|---|---|---|---|---|
| `classify` | `question` | `inScope: boolean` | Gemini | throws → HTTP 503 |
| `retrieve` | `question`, `provenance`, `userRole` | `documents: Document[]` | Qdrant + Gemini + MongoDB | throws → HTTP 503 |
| `generate` | `documents`, `userRole` | `answer`, `citations`, `grounded` | Gemini | returns insufficient on weak evidence |
| `insufficient` | — | `answer=INSUFFICIENT`, `citations=[]`, `grounded=false` | none | cannot fail |

---

## 3. RBAC Registration Flow (new)

```
POST /api/auth/register  { accountType: "faculty_staff", requestedRole, employeeId, ... }
        │
        ├─ email not @kletech.ac.in → 400
        ├─ email in pre_approved_users → role = assignedRole (immediate access)
        ├─ accountType = "student" → role = "student" (immediate access)
        └─ accountType = "faculty_staff" → role = "pending_staff"
               → admin notification sent
               → user sees PendingApprovalPage
               │
               ▼
Admin: PATCH /api/admin/approve-staff/:userId  { role: "faculty" }
        → user.role updated
        → user notified
        → next browser refresh → full access (session polling every 3s)

Admin: DELETE /api/admin/reject-staff/:userId
        → user record deleted
```
