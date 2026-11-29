# DEMO GUIDE — Campus Operations Management with Agentic RAG

## Prerequisites

| Requirement | Value |
|---|---|
| Node.js | ≥ 22 |
| Qdrant | Qdrant Cloud cluster configured by `QDRANT_URL` |
| `.env` | Filled with real keys (see `.env.example`) |
| MongoDB Atlas | Cluster reachable from your machine |
| Gemini API key | Valid key in `GEMINI_API_KEY` |

---

## Startup (every session)

Qdrant runs as a managed cloud service. In `.env`, set `QDRANT_URL` to your cluster endpoint and `QDRANT_API_KEY` to a private API key. No local vector database process needs to be started.

**Terminal 2 — Application:**
```
cd "e:\certchain\Senior_design_project-main\Senior_design_project-main"
npm run dev
```
Expected output: `[KLE Campus Engine] Server running on http://0.0.0.0:3000`

Open browser: **http://localhost:3000**

---

## Demo Accounts

| Role | Email | Password env var |
|---|---|---|
| Admin | `campus.admin@example.invalid` | `CAMPUS_DEMO_ADMIN_PASSWORD` |
| Faculty | `faculty.demo@example.invalid` | `CAMPUS_DEMO_FACULTY_PASSWORD` |
| Technician | `technician.demo@example.invalid` | `CAMPUS_DEMO_STAFF_PASSWORD` |
| Student | `student.demo@example.invalid` | `CAMPUS_DEMO_STUDENT_PASSWORD` |

Passwords are set in `.env` — never share them.

---

## Demo Sequence

### A. Student Registration (new RBAC feature)

1. Open http://localhost:3000 — sign-in page appears.
2. Click **Create New Account**.
3. Select **Student** account type.
4. Fill name, `@kletech.ac.in` email, department, password.
5. Click **Create Account** → lands on Student Dashboard immediately.
6. **Expected:** Role badge shows `STUDENT`, ticket list is empty.

### B. Faculty/Staff Self-Registration → Pending Approval flow

1. Click **Create New Account**.
2. Select **Faculty / Staff** account type.
3. An amber panel appears with: Requested Role dropdown, Employee/Staff ID field.
4. Fill all fields, use a `@kletech.ac.in` email not already registered.
5. Click **Submit Registration for Approval**.
6. **Expected:** User lands on the **"Account Pending Verification"** holding page — cannot access any dashboard or tools.
7. Admin receives a notification: *"New Staff Registration Pending Approval"*.

### C. Admin approves pending staff

1. Sign in as admin (`campus.admin@example.invalid`).
2. Open **User & Role Access** tab.
3. See the pending staff member listed with their requested role and employee ID.
4. Click **Approve** and confirm the role.
5. **Expected:** User's role changes immediately. On their next browser refresh they gain full access without re-logging in.

### D. Pre-Approve Whitelist

1. As admin, open **User & Role Access** → **Pre-Approve Whitelist** tab.
2. Enter a `@kletech.ac.in` email + role + department → click **Add**.
3. Register a new account with that exact email.
4. **Expected:** Account is created immediately with the whitelisted role — no pending approval step.

### E. Issue Reporting → Approval → Technician → Verification

1. Sign in as student.
2. Open **Directory & Map** → select **MB106**.
3. Open **Report & Track Issue** → type: `"The projector is not working in MB106"`.
4. **Expected:** Analysis shows category=Classroom Equipment, device=projector VERIFIED, no ambiguity.
5. Click **Submit** → ticket appears as `PENDING_APPROVAL`.
6. Sign in as admin → open **AI Decision Center** → approve the request.
7. **Expected:** Ticket moves to `ASSIGNED`.
8. Sign in as technician (`technician.demo@example.invalid`) → open **Technician Workboard**.
9. Click **Start Work** → then **Submit Work** with resolution notes.
10. **Expected:** Ticket moves to `WORK_SUBMITTED`. Student receives notification.
11. Sign back in as student → open notification → click **Verify**.
12. Confirm with a 5-star rating → **Expected:** Ticket moves to `CLOSED_VERIFIED`.

### F. Campus Knowledge Assistant

1. As admin, open **Knowledge Sources** → enter `KNOWLEDGE_ADMIN_TOKEN` from `.env`.
2. Click **Sync Bundled Documents** → 13 documents indexed.
3. Open **Ask Campus AI** → select **Official KLE** scope.
4. Ask: `"What are the library borrowing rules?"`
5. **Expected:** Grounded answer with `[S1]` citation markers and source cards showing `kletech.ac.in` URLs.
6. Ask: `"What is the weather today?"` → **Expected:** Insufficient-evidence response (out of scope).

### G. LangSmith Tracing (optional)

1. Add to `.env`:
   ```
   LANGCHAIN_TRACING_V2=true
   LANGCHAIN_API_KEY=<your-key>
   LANGCHAIN_PROJECT=campus-agentic-rag
   ```
2. Restart the server → console shows: `[LangSmith] Tracing enabled.`
3. Ask a question in Campus AI.
4. Open https://smith.langchain.com → your project → see the trace with classify/retrieve/generate nodes.

---

## Recovery Steps

| Problem | Fix |
|---|---|
| Qdrant connection fails | Check `QDRANT_URL`, `QDRANT_API_KEY`, and that the cluster is active |
| Port 3000 in use | Change `PORT=3001` in `.env` |
| "Sign in to continue" after restart | Sessions are in-memory — sign in again |
| Knowledge sync fails | Check Gemini API key, MongoDB URI, and Qdrant connection settings |
| Pending staff not visible in admin | Refresh the User & Role Access tab |
| Build fails | Run `npx tsc --noEmit` to see TypeScript errors |
