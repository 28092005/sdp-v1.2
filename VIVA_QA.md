# VIVA_QA.md — Likely Evaluator Questions & Answers

All answers are based on verified implementation only.

---

## Architecture

**Q: What does this application do?**
A: Campus operations management for KLE Technological University. Users report maintenance issues, track repairs, and ask campus knowledge questions. Two separate flows: rule-based issue routing over local JSON data, and an AI knowledge assistant using Gemini, LangChain, LangGraph, Qdrant, and MongoDB.

**Q: Why JSON files AND MongoDB?**
A: JSON files store operational data (users, tickets, staff, locations) — fast, no external dependency, easy to inspect. MongoDB stores only RAG knowledge: document metadata, indexing status, chat records. These need to survive restarts and support document-ID queries.

**Q: What happens on server restart?**
A: All login sessions are lost (in-process Map). Users must sign in again. JSON file data persists. MongoDB and Qdrant data persists.

---

## Authentication & RBAC

**Q: How does authentication work?**
A: Node.js `scrypt` hashes passwords. Login computes the hash and compares with `timingSafeEqual` to prevent timing attacks. Success creates a random 32-byte session token stored server-side with 8-hour expiry, sent as HttpOnly SameSite=Strict cookie.

**Q: How does the server know who is making a request?**
A: Reads the session cookie, looks up the session Map, loads the user from `users.json`. Never trusts a user ID or role from the request body. `requireAuth` middleware attaches the verified user to `req.authUser`.

**Q: What is `pending_staff`?**
A: Role assigned to faculty/staff who self-register. They see only a holding page — no dashboard, no complaint portal, no knowledge assistant. Once an admin approves them via `PATCH /api/admin/approve-staff/:userId`, their role changes. The browser polls `/api/auth/me` every 3 seconds so they gain access on the next refresh without re-logging in.

**Q: What is the PreApprovedUser whitelist?**
A: Admin pre-approves an email with a role. When that person registers, the system checks `pre_approved_users.json` first. If matched, they are created with the whitelisted role immediately — no pending_staff step.

**Q: Can a student grant themselves admin access?**
A: No. Registration always assigns `role: 'student'` for student accounts. Role changes require an authenticated admin calling `PATCH /api/auth/users/:id/role`. The server reads role from the database, never from the request body.

**Q: What blocks a pending_staff user from calling the API directly?**
A: `requireNotPendingStaff` middleware on `/api/chat`, `/api/complaints/analyze`, and `/api/complaints/submit` returns HTTP 403 if `req.authUser.role === 'pending_staff'`.

---

## LangGraph & RAG

**Q: What is LangGraph and why use it?**
A: A library for stateful graph-based AI workflows. Each node has defined inputs/outputs; edges control flow. Makes the workflow explicit, testable, and traceable — easier to explain than arbitrary chained function calls.

**Q: Describe the LangGraph workflow.**
A: Four nodes. `classify` asks Gemini if the question is about campus operations. If not, `insufficient` returns a standard "not enough information" response. If yes, `retrieve` queries Qdrant for the top six similar chunks using Gemini embeddings and filters them to documents with `status: "indexed"` in MongoDB. `generate` filters chunks below the relevance threshold, prompts Gemini with only retrieved evidence, then validates every citation marker like `[S1]` maps to an actual retrieved document. Any check failure returns the insufficient response.

**Q: What is the relevance threshold?**
A: 0.28 cosine similarity. Chunks below this are too dissimilar to be reliable evidence. Prevents answers based on loosely related content.

**Q: Can the system hallucinate?**
A: Citation marker validation confirms `[S1]` refers to a real retrieved document. It does not prove every sentence is fully supported by that source. Gemini could still generate sentences beyond what the source says. The system reduces hallucination, it does not eliminate it.

**Q: What happens when Qdrant is unavailable?**
A: The `retrieve` node throws. `/api/chat` returns HTTP 503 with a request ID. The rest of the app — tickets, locations, auth — continues normally using only the local JSON database.

---

## Issue Routing

**Q: Is issue routing AI-powered?**
A: No. Category, urgency, emergency detection, location resolution, and device verification all use deterministic keyword rules and local data lookups. No LLM is involved in complaint submission.

**Q: What is venue-device verification?**
A: Before creating a ticket, the system checks whether the device mentioned (e.g. "projector") exists in the selected venue's equipment list. If not, submission is blocked with suggested venues that do have that device.

**Q: What is the human-in-the-loop step?**
A: After submission, a ticket is created as `PENDING_APPROVAL` and an approval request is created. An admin must approve the proposed technician assignment before the ticket moves to `ASSIGNED`. No technician is dispatched automatically.

---

## LangSmith

**Q: How do you enable LangSmith tracing?**
A: Set `LANGCHAIN_TRACING_V2=true`, `LANGCHAIN_API_KEY=<key>`, `LANGCHAIN_PROJECT=campus-agentic-rag` in `.env`. LangGraph sends traces automatically. To disable, set `LANGCHAIN_TRACING_V2=false`. App works normally either way.

**Q: What data is sent to LangSmith?**
A: Node inputs/outputs (question text, document excerpts, generated answer), latency per node, conversation/request UUIDs. Passwords, session tokens, user IDs, and API keys are never sent.

---

## Limitations

**Q: Is this production-ready?**
A: No. Sessions are in-memory (lost on restart), operational data is in local JSON files (not multi-instance safe), no email/SMS notifications, no university SSO, emergency detection is keyword-only with no real emergency service connection.

**Q: What would you improve next?**
A: Redis or DB-backed sessions, migrate operational data to MongoDB/PostgreSQL, email notifications, university identity provider integration, per-user rate limiting instead of per-IP.
