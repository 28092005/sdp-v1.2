import 'dotenv/config';
import express from 'express';
import path from 'path';
import multer from 'multer';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import fs from 'fs';
import { db, type KnowledgeQaRecord } from './src/server/db.js';
import { resolveLocationFromText, analyzeComplaintNLPWithSemantics } from './src/server/nlp.js';
import { ragPipeline } from './src/server/rag.js';
import { answerQuestion, QdrantKnowledgeRetriever, deleteKnowledgeDocument, ensureQdrantIndexes, findActiveTicketDuplicates, findVerifiedAdminQaMatch, getKnowledgeConfigStatus, ingestDocument, ingestKnowledgeQaToQdrant, listKnowledgeDocuments, normalizeQuestionText, purgeActiveTicket, synchronizeActiveTicketIndex, uploadLimitBytes, type Provenance } from './src/server/agenticRag.js';
import { agentOrchestrator } from './src/server/agents.js';
import { runCampusGraph } from './src/server/campusGraph.js';
import { isLangSmithTracingEnabled, runComplaintGraph } from './src/server/complaintGraph.js';
import { runAllEvaluationTests } from './src/server/evaluator.js';
import { getDefaultDevicesForLocation } from './src/server/venueInventory.js';
import { createNotificationRouter } from './src/server/notificationRoutes.js';


const app = express();
app.set("trust proxy", 1);
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
// Authentication is session-based. Client-supplied user IDs and roles are never used as authority.
type CampusRole = 'student' | 'faculty' | 'technician' | 'admin' | 'pending_staff';
type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: CampusRole;
  department: string;
  identifier?: string;
  phone?: string;
  passwordSalt?: string;
  passwordHash?: string;
  mustChangePassword?: boolean;
  requestedRole?: string;
  employeeId?: string;
  [key: string]: any;
};
type AuthenticatedRequest = express.Request & { authUser?: AuthUser };
const authSessions = new Map<string, { userId: string; expiresAt: number }>();
const SESSION_COOKIE = 'campus_session';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const DEMO_USERS: Array<AuthUser & { passwordEnv: string }> = [
  { id: 'USR_001', name: 'Demo Student', email: 'student.demo@example.invalid', role: 'student', department: 'Computer Science & Engineering', identifier: 'DEMO-STUDENT-001', passwordEnv: 'CAMPUS_DEMO_STUDENT_PASSWORD' },
  { id: 'USR_002', name: 'Demo Faculty', email: 'faculty.demo@example.invalid', role: 'faculty', department: 'Computer Science & Engineering', identifier: 'FAC-DEMO-001', passwordEnv: 'CAMPUS_DEMO_FACULTY_PASSWORD' },
  { id: 'USR_005', name: 'Demo AV/IT Technician', email: 'technician.demo@example.invalid', role: 'technician', department: 'Classroom AV & IT Support', identifier: 'TECH-DEMO-001', passwordEnv: 'CAMPUS_DEMO_STAFF_PASSWORD' },
  { id: 'USR_004', name: 'Campus Administrator', email: 'campus.admin@example.invalid', role: 'admin', department: 'Estate & Operations Management', identifier: 'ADMIN-DEMO-001', passwordEnv: 'CAMPUS_DEMO_ADMIN_PASSWORD' }
];
function makePasswordCredentials(password: string) {
  const salt = randomBytes(16).toString('hex');
  return { passwordSalt: salt, passwordHash: scryptSync(password, salt, 64).toString('hex') };
}
function passwordMatches(password: string, user: AuthUser) {
  if (!user.passwordSalt || !user.passwordHash) return false;
  const expected = Buffer.from(user.passwordHash, 'hex');
  const actual = scryptSync(password, user.passwordSalt, expected.length);
  return expected.length > 0 && timingSafeEqual(actual, expected);
}
function publicUser(user: AuthUser) {
  const { passwordHash: _passwordHash, passwordSalt: _passwordSalt, ...safe } = user;
  return safe;
}
function ensureDemoAccounts() {
  let users = db.getCollection<AuthUser>('users');
  if (users.length === 0) {
    for (const demo of DEMO_USERS) {
      const { passwordEnv: _passwordEnv, ...profile } = demo;
      const password = process.env[demo.passwordEnv];
      const credentials = password ? makePasswordCredentials(password) : {};
      db.insertOne('users', { ...profile, ...credentials });
    }
    users = db.getCollection<AuthUser>('users');
  }
  for (const demo of DEMO_USERS) {
    const user = users.find(candidate => candidate.id === demo.id);
    const password = process.env[demo.passwordEnv];
    if (user && !user.passwordHash && password) {
      db.updateOne('users', 'id', user.id, makePasswordCredentials(password));
    }
  }
  for (const user of users) {
    if (user.passwordHash || DEMO_USERS.some(demo => demo.id === user.id)) continue;
    const password = process.env[`CAMPUS_ACCOUNT_${user.id}_PASSWORD`];
    if (password) db.updateOne('users', 'id', user.id, makePasswordCredentials(password));
  }
  const linkedStaff = db.getCollection<any>('staff');
  for (const staffRecord of linkedStaff) {
    const linkedUser = db.getCollection<AuthUser>('users').find(user => user.id === staffRecord.user_id);
    // Older demo data references users that were never seeded. Clear those stale
    // links so an administrator can assign the technician record to a real account.
    if (staffRecord.user_id && !linkedUser) {
      db.updateOne('staff', 'staff_id', staffRecord.staff_id, { user_id: '' });
      continue;
    }
  }
}
function cookieToken(req: express.Request) {
  const authorization = req.headers.authorization;
  if (authorization?.startsWith('Bearer ')) return authorization.slice(7).trim();
  const cookie = req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${SESSION_COOKIE}=`));
  return cookie ? decodeURIComponent(cookie.slice(SESSION_COOKIE.length + 1)) : '';
}
function issueSession(user: AuthUser) {
  const token = randomBytes(32).toString('hex');
  authSessions.set(token, { userId: user.id, expiresAt: Date.now() + SESSION_TTL_MS });
  return token;
}
const requireAuth: express.RequestHandler = (req, res, next) => {
  const token = cookieToken(req);
  const session = authSessions.get(token);
  if (!session || session.expiresAt <= Date.now()) {
    if (token) authSessions.delete(token);
    res.status(401).json({ error: 'Sign in to continue.' });
    return;
  }
  const user = db.getCollection<AuthUser>('users').find(candidate => candidate.id === session.userId);
  if (!user) {
    authSessions.delete(token);
    res.status(401).json({ error: 'Your session is no longer valid. Please sign in again.' });
    return;
  }
  (req as AuthenticatedRequest).authUser = user;
  next();
};
const requireAdmin: express.RequestHandler = (req, res, next) => {
  if ((req as AuthenticatedRequest).authUser?.role !== 'admin') {
    res.status(403).json({ error: 'Only a campus administrator can perform this action.' });
    return;
  }
  next();
};
const requireNotPendingStaff: express.RequestHandler = (req, res, next) => {
  if ((req as AuthenticatedRequest).authUser?.role === 'pending_staff') {
    res.status(403).json({ error: 'Your account is pending administrator verification. You cannot perform this action yet.' });
    return;
  }
  next();
};
function currentUser(req: express.Request) {
  return (req as AuthenticatedRequest).authUser!;
}
function clearSession(res: express.Response) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`);
}

function seedInitialAdmin() {
  const adminEmail = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.INITIAL_ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword) return;
  const users = db.getCollection<AuthUser>('users');
  if (users.some(user => user.role === 'admin')) return;
  const newAdmin: AuthUser = {
    id: `USR_${randomUUID()}`,
    name: 'Campus Administrator',
    email: adminEmail,
    role: 'admin',
    department: 'Estate & Operations Management',
    identifier: 'ADMIN-INITIAL',
    mustChangePassword: true,
    ...makePasswordCredentials(adminPassword),
    createdAt: new Date().toISOString()
  };
  db.insertOne('users', newAdmin);
  db.logAudit('SEED_INITIAL_ADMIN', 'User', newAdmin.id, 'system', 'Initial admin account created from environment variables.');
}

// ensureDemoAccounts();
// seedInitialAdmin();

// Serve static assets from public/
app.use(express.static(path.resolve(process.cwd(), 'public')));

// -------------------------------------------------------------
// 1. Knowledge Base & Agentic RAG Endpoints
// -------------------------------------------------------------
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: uploadLimitBytes, files: 1, fields: 3, fieldSize: 2000 }
});
const requireKnowledgeAdmin: express.RequestHandler = (req, res, next) => {
  const adminSecret = req.header('x-admin-secret-key') || '';
  const envSecret = process.env.ADMIN_SECRET_KEY || '';
  const validSecret = Boolean(envSecret) && adminSecret.length === envSecret.length && timingSafeEqual(Buffer.from(adminSecret), Buffer.from(envSecret));
  if (!validSecret) {
    res.status(401).json({ error: 'A valid ADMIN_SECRET_KEY is required.' });
    return;
  }
  next();
};
const parseKnowledgeUpload: express.RequestHandler = (req, res, next) => {
  upload.single('file')(req, res, error => {
    if (!error) { next(); return; }
    const code = (error as { code?: string }).code;
    if (code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: 'The file exceeds the 5 MiB upload limit.' });
      return;
    }
    res.status(400).json({ error: 'The upload could not be parsed. Choose one UTF-8 .md or .txt file.' });
  });
};
const chatRequestWindows = new Map<string, { count: number; resetAt: number }>();
const chatRateLimit: express.RequestHandler = (req, res, next) => {
  const now = Date.now();
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  let window = chatRequestWindows.get(key);
  if (!window || window.resetAt <= now) {
    window = { count: 0, resetAt: now + 60_000 };
    chatRequestWindows.set(key, window);
  }
  if (window.count >= 30) {
    res.setHeader('Retry-After', String(Math.ceil((window.resetAt - now) / 1000)));
    res.status(429).json({ error: 'Too many questions in a short time. Please try again shortly.' });
    return;
  }
  window.count += 1;
  if (chatRequestWindows.size > 5000) {
    for (const [address, current] of chatRequestWindows) {
      if (current.resetAt <= now) chatRequestWindows.delete(address);
    }
  }
  next();
};function safeServiceError(error: unknown, requestId: string): string {
  if (error instanceof z.ZodError) return 'The request contains invalid or unsupported data.';
  const message = error instanceof Error ? error.message : '';
  if (/not configured|requires QDRANT_/i.test(message)) return message;
  return 'The request could not be completed. Check server configuration and service availability. Request ID: ' + requestId;
}
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'campus-agentic-rag', config: getKnowledgeConfigStatus() });
});
app.get('/api/knowledge/status', requireAuth, (_req, res) => {
  res.json({ services: getKnowledgeConfigStatus(), crawling: { enabled: false, reason: 'Live web crawling is not implemented.' } });
});
app.get('/api/audit-log', requireAuth, async (req, res) => {
  const actor = currentUser(req);
  if (!['admin', 'faculty'].includes(actor.role)) {
    res.status(403).json({ error: 'Only administrators and faculty can view the campus activity log.' });
    return;
  }
  await Promise.all([db.refreshCollection('audit_logs'), db.refreshCollection('users')]);
  const users = db.getCollection<AuthUser>('users');
  const entries = db.getCollection<any>('audit_logs')
    .slice().sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).slice(0, 200)
    .map(entry => ({
      ...entry,
      performedBy: users.find(user => user.id === entry.performedBy)?.name || entry.performedBy
    }));
  res.setHeader('Cache-Control', 'no-store');
  res.json({ entries, langSmithEnabled: getKnowledgeConfigStatus().langSmithEnabled });
});
app.get('/api/knowledge/documents', requireAuth, async (_req, res) => {
  try { res.json({ documents: await listKnowledgeDocuments() }); }
  catch (error) {
    const requestId = randomUUID();
    console.error('[RAG] Document list failed. Request ID:', requestId, error);
    res.status(503).json({ error: safeServiceError(error, requestId) });
  }
});
app.post('/api/knowledge/sync-bundled', requireAuth, requireAdmin, requireKnowledgeAdmin, async (req, res) => {
  const requestId = randomUUID();
  const outcomes: Array<{ filename: string; status: string; documentId?: string; chunks?: number }> = [];
  try {
    const sources = [
      { directory: '01_KLE_OFFICIAL_KNOWLEDGE', provenance: 'OFFICIAL_KLE' as const },
      { directory: '03_SYNTHETIC_AGENT_KNOWLEDGE', provenance: 'SYNTHETIC_DEMO' as const }
    ];
    for (const source of sources) {
      const root = path.resolve(process.cwd(), source.directory);
      if (!fs.existsSync(root)) continue;
      for (const filename of fs.readdirSync(root).filter(name => name.toLowerCase().endsWith('.md'))) {
        const result = await ingestDocument({
          filename, text: fs.readFileSync(path.join(root, filename), 'utf8'), provenance: source.provenance
        });
        outcomes.push({
          filename, status: result.duplicate ? 'duplicate' : 'indexed',
          documentId: result.documentId, chunks: result.chunks
        });
        if (!result.duplicate) db.insertOne('kb_changelog', {
          id: 'KB_' + randomUUID(), documentId: result.documentId, title: filename,
          action: 'INDEXED', updatedAt: new Date().toISOString(), performedBy: currentUser(req).id
        });
      }
    }
    db.logAudit('SYNC_BUNDLED_KNOWLEDGE', 'KnowledgeBase', 'bundled', currentUser(req).id, 'Indexed bundled campus knowledge sources.');
    await db.flushCollection('kb_changelog');
    await db.flushCollection('audit_logs');
    res.json({ success: true, outcomes });
  } catch (error) {
    console.error('[RAG] Bundled sync failed. Request ID:', requestId, error);
    res.status(503).json({ error: safeServiceError(error, requestId), outcomes });
  }
});
app.post('/api/knowledge/upload', requireAuth, requireAdmin, requireKnowledgeAdmin, parseKnowledgeUpload, async (req, res) => {
  const requestId = randomUUID();
  try {
    const file = req.file;
    if (!file) return res.status(400).json({ error: 'Choose one Markdown (.md) or text (.txt) file.' });
    const extension = path.extname(file.originalname).toLowerCase();
    if (!['.md', '.txt'].includes(extension)) {
      return res.status(415).json({ error: 'Only UTF-8 Markdown (.md) and text (.txt) files are supported.' });
    }
    let text: string;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(file.buffer); }
    catch { return res.status(400).json({ error: 'The document must be valid UTF-8 text.' }); }
    if (text.includes('\u0000') || !text.trim()) {
      return res.status(400).json({ error: 'The document is empty or contains unsupported binary data.' });
    }
    const provenance = req.body.provenance === 'SYNTHETIC_DEMO' ? 'SYNTHETIC_DEMO' :
      req.body.provenance === 'OFFICIAL_KLE' ? 'OFFICIAL_KLE' : 'UPLOADED';
    let sourceUrl: string | undefined;
    if (typeof req.body.sourceUrl === 'string' && req.body.sourceUrl.trim()) {
      let parsedUrl: URL;
      try { parsedUrl = new URL(req.body.sourceUrl); }
      catch { return res.status(400).json({ error: 'Enter a valid HTTP(S) source URL.' }); }
      if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
        return res.status(400).json({ error: 'Source URL must use HTTP or HTTPS.' });
      }
      sourceUrl = parsedUrl.toString();
    }
    if (provenance === 'OFFICIAL_KLE') {
      if (!sourceUrl) return res.status(400).json({ error: 'Official uploads require an HTTP(S) source URL.' });
      const host = new URL(sourceUrl).hostname.toLowerCase();
      if (host !== 'kletech.ac.in' && !host.endsWith('.kletech.ac.in')) {
        return res.status(400).json({ error: 'Official KLE provenance requires a kletech.ac.in source URL.' });
      }
    }
    const result = await ingestDocument({ filename: file.originalname, text, provenance, sourceUrl });
    if (result.duplicate) return res.status(409).json({ error: 'This document content is already indexed.', documentId: result.documentId });
    const actor = currentUser(req);
    db.insertOne('kb_changelog', { id: 'KB_' + randomUUID(), documentId: result.documentId, title: file.originalname, action: 'INDEXED', updatedAt: new Date().toISOString(), performedBy: actor.id });
    db.logAudit('UPLOAD_KNOWLEDGE_DOCUMENT', 'KnowledgeDocument', result.documentId, actor.id, `Uploaded and indexed ${file.originalname} (${provenance}; ${result.chunks} chunks).`);
    await db.flushCollection('audit_logs');
    await db.flushCollection('kb_changelog');
    res.status(201).json({ success: true, ...result });
  } catch (error) {
    console.error('[RAG] Upload failed. Request ID:', requestId, error);
    res.status(503).json({ error: safeServiceError(error, requestId) });
  }
});
app.get('/api/knowledge/changelog', requireAuth, async (_req, res) => {
  await db.refreshCollection('kb_changelog');
  res.json({ entries: db.getCollection<any>('kb_changelog').slice().sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()) });
});
app.delete('/api/knowledge/documents/:documentId', requireAuth, requireAdmin, requireKnowledgeAdmin, async (req, res) => {
  const requestId = randomUUID();
  try {
    const id = z.string().trim().min(1).max(200).parse(req.params.documentId);
    const reason = z.string().trim().min(5).max(1000).safeParse(req.body?.reason || req.header('x-removal-reason'));
    if (!reason.success) return res.status(400).json({ error: 'A mandatory removal reason is required (minimum 5 characters).' });
    const docs = await listKnowledgeDocuments();
    const before = docs.find((doc: any) => doc.documentId === id);
    const deleted = await deleteKnowledgeDocument(id);
    if (!deleted) return res.status(404).json({ error: 'Document not found in MongoDB or Qdrant.' });
    const actor = currentUser(req);
    db.logAudit('DELETE_KNOWLEDGE_DOCUMENT', 'KnowledgeDocument', id, actor.id, `Deleted indexed knowledge document ${id}. Reason: ${reason.data}`);
    db.insertOne('kb_changelog', { id: `KB_${randomUUID()}`, documentId: id, title: before?.title || before?.filename || id, action: 'REMOVED', reason: reason.data, updatedAt: new Date().toISOString(), performedBy: actor.id });
    await db.flushCollection('audit_logs');
    await db.flushCollection('kb_changelog');
    res.json({ success: true });
  } catch (error) {
    console.error('[RAG] Document deletion failed. Request ID:', requestId, error);
    res.status(503).json({ error: safeServiceError(error, requestId) });
  }
});
app.post('/api/knowledge/crawl', requireAuth, requireAdmin, (_req, res) => {
  res.status(501).json({ error: 'Live crawling is disabled because no live fetch and ingestion pipeline is configured.' });
});
app.post('/api/knowledge/search', requireAuth, async (req, res) => {
  const parsed = z.object({
    query: z.string().trim().min(1).max(2000),
    provenance: z.enum(['OFFICIAL_KLE', 'SYNTHETIC_DEMO', 'UPLOADED']).optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'A valid query is required.' });
  try {
    const results = await new QdrantKnowledgeRetriever(parsed.data.provenance as Provenance | undefined).invoke(parsed.data.query);
    res.json({ results: results.map(document => ({ text: document.pageContent, metadata: document.metadata })) });
  } catch (error) {
    const requestId = randomUUID();
    console.error('[RAG] Search failed. Request ID:', requestId, error);
    res.status(503).json({ error: safeServiceError(error, requestId) });
  }
});
app.post('/api/chat', requireAuth, requireNotPendingStaff, chatRateLimit, async (req, res) => {
  try { res.json(await answerQuestion(req.body, currentUser(req).role)); }
  catch (error) {
    const requestId = randomUUID();
    console.error('[RAG] Chat failed. Request ID:', requestId, error);
    res.status(503).json({ error: safeServiceError(error, requestId) });
  }
});


app.get('/api/knowledge/qa', requireAuth, requireAdmin, async (_req, res) => {
  await db.refreshCollection('knowledge_qa');
  const entries = [...db.getCollection<KnowledgeQaRecord>('knowledge_qa')]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  res.json({ entries });
});

app.post('/api/knowledge/escalate', requireAuth, requireNotPendingStaff, async (req, res) => {
  const parsed = z.object({
    question: z.string().trim().min(3).max(2000),
    conversationId: z.string().uuid().optional()
  }).safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'A clear question of at least 3 characters is required.' });
  }

  try {
    await db.refreshCollection('tickets');
    await db.refreshCollection('knowledge_qa');
    await db.refreshCollection('users');

    const user = currentUser(req);
    const question = parsed.data.question;
    const normalized = normalizeQuestionText(question);

    const existingQa = await findVerifiedAdminQaMatch(question);
    if (existingQa && existingQa.score >= 0.95) {
      return res.json({
        success: true,
        alreadyAnswered: true,
        qa: existingQa.qa
      });
    }

    const existingPending = db.getCollection<any>('tickets').find(ticket =>
      ticket.ticket_type === 'KNOWLEDGE_ESCALATION' &&
      ticket.status === 'PENDING_ANSWER' &&
      ticket.requester_id === user.id &&
      normalizeQuestionText(ticket.question || ticket.description || '') === normalized
    );
    if (existingPending) {
      return res.json({
        success: true,
        alreadyEscalated: true,
        ticket: existingPending
      });
    }

    const ticketId = `TCK-QA-${new Date().getFullYear()}-${randomUUID().slice(0, 6).toUpperCase()}`;
    const now = new Date().toISOString();
    const ticket = {
      ticket_id: ticketId,
      ticket_type: 'KNOWLEDGE_ESCALATION' as const,
      title: `Knowledge Escalation: ${question.length > 80 ? question.slice(0, 77) + '...' : question}`,
      description: question,
      question,
      category: 'Knowledge Escalation',
      location_id: 'CAMPUS-KB',
      location_snapshot: 'Campus Knowledge Base',
      urgency: 'MEDIUM' as const,
      priority: 'MEDIUM' as const,
      status: 'PENDING_ANSWER' as const,
      requester_id: user.id,
      requester_name: user.name,
      requester_email: user.email,
      requester_department: user.department,
      supervisor_approved: false,
      created_at: now,
      provenance: 'OFFICIAL_KLE' as const
    };

    db.insertOne('tickets', ticket);
    await db.flushCollection('tickets');

    for (const admin of db.getCollection<AuthUser>('users').filter(candidate => candidate.role === 'admin')) {
      agentOrchestrator.tools.send_notification(
        admin.id,
        `${user.name} escalated an unanswered campus question (${ticketId}): "${question.slice(0, 140)}"`,
        'Knowledge question escalated',
        'APPROVAL_REQUIRED',
        ticketId
      );
    }
    await db.flushCollection('notifications');

    db.logAudit('ESCALATE_KNOWLEDGE_QUESTION', 'Ticket', ticketId, user.id, `Escalated unanswered question: ${question.slice(0, 140)}`);
    await db.flushCollection('audit_logs');

    return res.status(201).json({ success: true, ticket });
  } catch (error) {
    const requestId = randomUUID();
    console.error('[RAG] Question escalation failed. Request ID:', requestId, error);
    return res.status(503).json({ error: safeServiceError(error, requestId) });
  }
});

app.post('/api/tickets/:ticketId/answer', requireAuth, requireAdmin, async (req, res) => {
  const parsed = z.object({
    answer: z.string().trim().min(3).max(4000),
    sourceTitle: z.string().trim().max(200).optional(),
    provenance: z.enum(['OFFICIAL_KLE', 'SYNTHETIC_DEMO', 'UPLOADED']).optional()
  }).safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Enter an official answer of at least 3 characters.' });
  }

  try {
    await db.refreshCollection('tickets');
    await db.refreshCollection('knowledge_qa');
    await db.refreshCollection('users');

    const admin = currentUser(req);
    const ticket = db.getCollection<any>('tickets').find(item => item.ticket_id === req.params.ticketId);
    if (!ticket) return res.status(404).json({ error: 'Ticket not found.' });
    if (ticket.ticket_type !== 'KNOWLEDGE_ESCALATION' && ticket.category !== 'Knowledge Escalation') {
      return res.status(400).json({ error: 'Only knowledge escalation tickets can be answered here.' });
    }
    if (ticket.status === 'REMOVED') {
      return res.status(409).json({ error: 'Removed tickets cannot be answered.' });
    }

    const now = new Date().toISOString();
    const questionText = String(ticket.question || ticket.description || ticket.title).trim();
    const normalizedQuestion = normalizeQuestionText(questionText);
    const provenance: Provenance = parsed.data.provenance || 'OFFICIAL_KLE';
    const sourceTitle = parsed.data.sourceTitle?.trim() || `Admin Verified Answer (${ticket.ticket_id})`;

    const existingQa = db.getCollection<KnowledgeQaRecord>('knowledge_qa').find(
      entry => entry.ticketId === ticket.ticket_id || (entry.qaId && entry.qaId === ticket.qa_id)
    );

    let qaRecord: KnowledgeQaRecord;
    if (existingQa) {
      qaRecord = db.updateOne<KnowledgeQaRecord>('knowledge_qa', 'qaId', existingQa.qaId, {
        question: questionText,
        normalizedQuestion,
        answer: parsed.data.answer,
        answeredBy: admin.id,
        answeredByName: admin.name,
        provenance,
        sourceTitle,
        status: 'ACTIVE',
        updatedAt: now
      })!;
    } else {
      qaRecord = {
        qaId: `QA-${randomUUID().slice(0, 8).toUpperCase()}`,
        ticketId: ticket.ticket_id,
        question: questionText,
        normalizedQuestion,
        answer: parsed.data.answer,
        answeredBy: admin.id,
        answeredByName: admin.name,
        provenance,
        sourceTitle,
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now
      };
      db.insertOne('knowledge_qa', qaRecord);
    }

    const updatedTicket = db.updateOne<any>('tickets', 'ticket_id', ticket.ticket_id, {
      ticket_type: 'KNOWLEDGE_ESCALATION',
      status: 'RESOLVED',
      resolution_notes: parsed.data.answer,
      admin_answer: parsed.data.answer,
      answered_by: admin.id,
      answered_at: now,
      resolved_at: now,
      supervisor_approved: true,
      qa_id: qaRecord.qaId
    });

    await Promise.all([
      db.flushCollection('knowledge_qa'),
      db.flushCollection('tickets')
    ]);

    await ingestKnowledgeQaToQdrant(qaRecord).catch(error => {
      console.warn('[RAG] Could not sync admin Q&A entry to Qdrant:', error instanceof Error ? error.message : error);
    });

    const recipientIds = new Set<string>([
      ticket.requester_id,
      ...(Array.isArray(ticket.followers) ? ticket.followers : [])
    ]);
    for (const recipientId of recipientIds) {
      if (!recipientId) continue;
      agentOrchestrator.tools.send_notification(
        recipientId,
        `Your escalated question (${ticket.ticket_id}) was answered by ${admin.name}: "${parsed.data.answer.slice(0, 160)}"`,
        'Escalated question answered',
        'ANNOUNCEMENT',
        ticket.ticket_id
      );
    }
    await db.flushCollection('notifications');

    db.logAudit('ANSWER_KNOWLEDGE_ESCALATION', 'KnowledgeQA', qaRecord.qaId, admin.id, `Answered escalation ticket ${ticket.ticket_id} and published Q&A to knowledge base.`);
    await db.flushCollection('audit_logs');

    return res.json({ success: true, ticket: updatedTicket, qa: qaRecord });
  } catch (error) {
    const requestId = randomUUID();
    console.error('[RAG] Answering knowledge escalation failed. Request ID:', requestId, error);
    return res.status(503).json({ error: safeServiceError(error, requestId) });
  }
});

app.post('/api/assistant', requireAuth, requireNotPendingStaff, chatRateLimit, async (req, res) => {
  const parsed = z.object({
    message: z.string().trim().min(1).max(4000),
    conversationId: z.string().uuid().optional(),
    provenance: z.enum(['ALL', 'OFFICIAL_KLE', 'SYNTHETIC_DEMO', 'UPLOADED']).default('ALL'),
    action: z.enum(['prepare', 'confirm', 'reset']).default('prepare'),
    locationId: z.string().trim().optional(),
    forceSeparate: z.boolean().optional(),
    confirmed: z.boolean().optional(),
    submissionId: z.string().trim().max(120).optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter a valid campus question or issue (1 to 4000 characters).' });
  if (parsed.data.action === 'confirm' && parsed.data.confirmed !== true) {
    return res.status(400).json({ error: 'Confirm the complaint review card before submission.' });
  }
  try {
    await db.refreshCollection('tickets');
    const user = currentUser(req);
    const result = await runCampusGraph({
      ...parsed.data, userId: user.id, userRole: user.role
    });
    const langSmithTraceId = isLangSmithTracingEnabled() ? (result.ticketResult?.traceId || result.traceId) : undefined;
    db.logAudit('AGENT_GRAPH_RUN', 'CampusGraph', result.ticketResult?.createdTicketId || result.intent, user.id, 'Assistant intent: ' + result.intent, langSmithTraceId);
    await Promise.all([
      db.flushCollection('tickets'),
      db.flushCollection('approval_requests'),
      db.flushCollection('notifications'),
      db.flushCollection('audit_logs')
    ]);
    res.json({ requestId: randomUUID(), ...result });
  } catch (error) {
    const requestId = randomUUID();
    console.error('[CampusGraph] Request failed:', requestId, error);
    res.status(503).json({ error: safeServiceError(error, requestId), requestId });
  }
});

// -------------------------------------------------------------
// Authentication API
// -------------------------------------------------------------
app.post('/api/auth/login', async (req, res) => {
  const parsed = z.object({
    email: z.string().trim().email().max(254).transform(value => value.toLowerCase()),
    password: z.string().min(1).max(512)
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter a valid email and password.' });

  await db.waitForReady();
  const user = db.getCollection<AuthUser>('users').find(candidate =>
    candidate.email.toLowerCase() === parsed.data.email
  );
  if (!user || !passwordMatches(parsed.data.password, user)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  if (user.role === 'pending_staff') {
    return res.status(403).json({ error: 'Your account is pending administrator approval.' });
  }

  const token = issueSession(user);
  res.json({ user: publicUser(user), token });
});

app.post('/api/auth/register', async (req, res) => {
  const parsed = z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(254).transform(value => value.toLowerCase()),
    department: z.string().trim().min(1).max(100),
    identifier: z.string().trim().max(100).optional(),
    phone: z.string().trim().max(30).optional(),
    password: z.string().min(10).max(512),
    accountType: z.enum(['student', 'faculty_staff']),
    requestedRole: z.enum(['faculty', 'technician']).optional(),
    employeeId: z.string().trim().max(100).optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please complete the registration fields correctly.' });
  if (!parsed.data.email.endsWith('@kletech.ac.in')) {
    return res.status(400).json({ error: 'Use your @kletech.ac.in email address.' });
  }
  if (parsed.data.accountType === 'student' && !parsed.data.identifier?.trim()) {
    return res.status(400).json({ error: 'A USN is required for student registration.' });
  }

  await db.waitForReady();
  const users = db.getCollection<AuthUser>('users');
  if (users.some(user => user.email.toLowerCase() === parsed.data.email)) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const whitelistEntry = db.getCollection<any>('pre_approved_staff').find(entry => entry.email === parsed.data.email && !entry.isRegistered);
  const facultyOrStaff = parsed.data.accountType === 'faculty_staff';
  const approvedRole = whitelistEntry && ['faculty', 'technician'].includes(whitelistEntry.assignedRole)
    ? whitelistEntry.assignedRole as CampusRole : undefined;
  const role: CampusRole = approvedRole || (facultyOrStaff ? 'pending_staff' : 'student');
  if (whitelistEntry) db.updateOne('pre_approved_staff', 'id', whitelistEntry.id, { isRegistered: true, registeredUserEmail: parsed.data.email });

  const id = `USR_${randomUUID()}`;
  const newUser: AuthUser = {
    id,
    name: whitelistEntry?.name || parsed.data.name,
    email: parsed.data.email,
    department: whitelistEntry?.department || parsed.data.department,
    identifier: parsed.data.identifier,
    phone: parsed.data.phone,
    role,
    requestedRole: parsed.data.requestedRole,
    employeeId: parsed.data.employeeId,
    mustChangePassword: false,
    createdAt: new Date().toISOString(),
    ...makePasswordCredentials(parsed.data.password)
  };
  db.insertOne('users', newUser);
  db.logAudit('REGISTER_USER', 'User', id, id, `Registered ${role} account.`);

  const token = issueSession(newUser);
  res.status(201).json({ user: publicUser(newUser), token });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(currentUser(req)) });
});

app.post('/api/auth/logout', (req, res) => {
  const token = cookieToken(req);
  if (token) authSessions.delete(token);
  clearSession(res);
  res.json({ success: true });
});
app.get('/api/auth/users', requireAuth, requireAdmin, (_req, res) => {
  res.json({ users: db.getCollection<AuthUser>('users').map(publicUser) });
});
app.patch('/api/auth/users/:userId/role', requireAuth, requireAdmin, (req, res) => {
  const parsed = z.object({ role: z.enum(['student', 'faculty', 'technician', 'admin']), staffIds: z.array(z.string()).optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'A valid role is required.' });
  const target = db.getCollection<AuthUser>('users').find(user => user.id === req.params.userId);
  if (!target) return res.status(404).json({ error: 'User not found.' });
  const updated = db.updateOne<AuthUser>('users', 'id', target.id, { role: parsed.data.role, mustChangePassword: false });
  if (parsed.data.staffIds?.length) for (const staffId of parsed.data.staffIds) db.updateOne('staff', 'staff_id', staffId, { user_id: target.id });
  db.logAudit('CHANGE_USER_ROLE', 'User', target.id, currentUser(req).id, `Changed role to ${parsed.data.role}.`);
  res.json({ success: true, user: publicUser(updated!) });
});
app.get('/api/admin/pending-staff', requireAuth, requireAdmin, (_req, res) => {
  res.json({ pendingStaff: db.getCollection<AuthUser>('users').filter(user => user.role === 'pending_staff').map(publicUser) });
});
app.patch('/api/admin/approve-staff/:userId', requireAuth, requireAdmin, (req, res) => {
  const parsed = z.object({ role: z.enum(['faculty', 'technician']) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Choose faculty, staff, or technician.' });
  const pending = db.getCollection<AuthUser>('users').find(user => user.id === req.params.userId && user.role === 'pending_staff');
  if (!pending) return res.status(404).json({ error: 'Pending account not found.' });
  const updated = db.updateOne<AuthUser>('users', 'id', pending.id, { role: parsed.data.role, requestedRole: undefined });
  if (!updated) return res.status(404).json({ error: 'Pending account not found.' });
  db.logAudit('APPROVE_STAFF', 'User', updated.id, currentUser(req).id, `Approved staff account as ${parsed.data.role}.`);
  res.json({ success: true, user: publicUser(updated) });
});
app.delete('/api/admin/reject-staff/:userId', requireAuth, requireAdmin, (req, res) => {
  const pending = db.getCollection<AuthUser>('users').find(user => user.id === req.params.userId && user.role === 'pending_staff');
  if (!pending || !db.deleteOne('users', 'id', pending.id)) return res.status(404).json({ error: 'Pending account not found.' });
  db.logAudit('REJECT_STAFF', 'User', req.params.userId, currentUser(req).id, 'Rejected pending staff account.');
  res.json({ success: true });
});
app.get('/api/admin/pre-approve', requireAuth, requireAdmin, (_req, res) => {
  res.json({ entries: db.getCollection('pre_approved_staff') });
});
app.post('/api/admin/pre-approve', requireAuth, requireAdmin, (req, res) => {
  const parsed = z.object({ name: z.string().trim().min(2).max(100), email: z.string().trim().email().transform(value => value.toLowerCase()), assignedRole: z.enum(['faculty', 'technician']), department: z.string().trim().min(1).max(100) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'A valid name, email, role, and department are required.' });
  if (!parsed.data.email.endsWith('@kletech.ac.in')) return res.status(400).json({ error: 'Use a @kletech.ac.in email.' });
  if (db.getCollection<any>('pre_approved_staff').some(entry => entry.email === parsed.data.email)) return res.status(409).json({ error: 'This email is already pre-approved.' });
  const entry = { id: `PRE_${randomUUID()}`, name: parsed.data.name, email: parsed.data.email, assignedRole: parsed.data.assignedRole, department: parsed.data.department, isRegistered: false, addedBy: currentUser(req).id, createdAt: new Date().toISOString() };
  db.insertOne('pre_approved_staff', entry);
  res.status(201).json({ success: true, entry });
});
app.delete('/api/admin/pre-approve/:entryId', requireAuth, requireAdmin, (req, res) => {
  if (!db.deleteOne('pre_approved_staff', 'id', req.params.entryId)) return res.status(404).json({ error: 'Pre-approved entry not found.' });
  res.json({ success: true });
});
app.get('/api/locations', (_req, res) => {
  res.json({ locations: db.getCollection('locations') });
});
app.get('/api/staff', requireAuth, requireAdmin, (_req, res) => {
  res.json({ staff: db.getCollection('staff') });
});
app.get('/api/tickets', requireAuth, async (req, res) => {
  await Promise.all([
    db.refreshCollection('tickets'),
    db.refreshCollection('staff'),
    db.refreshCollection('users')
  ]);
  const user = currentUser(req);
  const users = db.getCollection<AuthUser>('users');
  const staffList = db.getCollection<any>('staff');
  const userById = new Map(users.map(u => [u.id, u]));
  const staffById = new Map(staffList.map(s => [s.staff_id, s]));

  const tickets = db.getCollection<any>('tickets').map(ticket => {
    const requester = userById.get(ticket.requester_id);
    const assignedStaff = ticket.assigned_staff_id ? staffById.get(ticket.assigned_staff_id) : undefined;
    const assignedUser = ticket.assigned_staff_id ? userById.get(ticket.assigned_staff_id) : undefined;
    return {
      ...ticket,
      requester_name: ticket.requester_name || requester?.name || ticket.requester_id,
      requester_department: ticket.requester_department || requester?.department || '',
      assigned_staff_name: ticket.assigned_staff_name || assignedStaff?.full_name || assignedUser?.name || undefined
    };
  });

  if (user.role === 'admin') return res.json({ tickets });
  if (user.role === 'technician') {
    const staffIds = staffList.filter(staff => staff.user_id === user.id).map(staff => staff.staff_id);
    const assignedTickets = tickets.filter(ticket => staffIds.includes(ticket.assigned_staff_id) || ticket.assigned_staff_id === user.id);
    return res.json({ tickets: assignedTickets.map(({ requester_email: _requesterEmail, ...ticket }) => ticket) });
  }
  const visibleTickets = tickets.filter(ticket => ticket.requester_id === user.id ||
    (Array.isArray(ticket.followers) && ticket.followers.includes(user.id)));
  return res.json({ tickets: visibleTickets.map(ticket => {
    if (ticket.requester_id === user.id) return ticket;
    const { requester_name: _requesterName, requester_email: _requesterEmail, requester_department: _requesterDepartment, ...sharedTicket } = ticket;
    return sharedTicket;
  }) });
});

app.use('/api/notifications', createNotificationRouter({ requireAuth, requireAdmin, currentUser }));
app.get('/api/approvals', requireAuth, requireAdmin, async (_req, res) => {
  await db.refreshCollection('approval_requests');
  res.json({ approvals: db.getCollection('approval_requests') });
});
app.post('/api/approvals/:requestId/decide', requireAuth, requireAdmin, async (req, res) => {
  await db.refreshCollection('approval_requests');
  await db.refreshCollection('tickets');
  await db.refreshCollection('users');
  await db.refreshCollection('staff');
  const parsed = z.object({ decision: z.enum(['APPROVED', 'REJECTED']), modifiedStaffId: z.string().trim().optional(), decisionNotes: z.string().trim().max(1000).optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Choose APPROVED or REJECTED.' });
  const ticket = agentOrchestrator.executeApproval(req.params.requestId, currentUser(req).id, parsed.data.decision, parsed.data.modifiedStaffId);
  if (!ticket) return res.status(404).json({ error: 'Approval request was not found or was already decided.' });
  if (parsed.data.decision === 'REJECTED') await purgeActiveTicket(ticket.ticket_id).catch(() => undefined);
  await Promise.all([
    db.flushCollection('approval_requests'),
    db.flushCollection('tickets'),
    db.flushCollection('notifications'),
    db.flushCollection('audit_logs')
  ]);
  res.json({ success: true, ticket, approvalRequestId: req.params.requestId });
});

// -------------------------------------------------------------
// Complaint Analysis and Submission Endpoints
// -------------------------------------------------------------
app.post('/api/complaints/analyze', requireAuth, requireNotPendingStaff, async (req, res) => {
  const parsed = z.object({ text: z.string().trim().min(3).max(4000), locationId: z.string().trim().optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Describe the issue clearly (at least 3 characters).' });
  await db.refreshCollection('tickets');
  const user = currentUser(req);
  const analysis = await analyzeComplaintNLPWithSemantics(parsed.data.text, parsed.data.locationId, user.id, user.role);
  const canonicalId = parsed.data.locationId || analysis.locationResolution.matchedLocation?.locationId;
  const location = db.getCollection<any>('locations').find(item => item.locationId === canonicalId);
  const outage = /\b(power outage|blackout|campus wi.?fi down|network outage|internet down)\b/i.test(parsed.data.text);
  const activeStatuses = new Set(['PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS', 'WORK_SUBMITTED', 'REOPENED_DISPUTED']);
  const hardCandidates = db.getCollection<any>('tickets').filter(ticket => {
    if (!activeStatuses.has(ticket.status) || !canonicalId) return false;
    if (ticket.location_id === canonicalId) return true;
    if (!outage || !location?.buildingId) return false;
    const ticketLocation = db.getCollection<any>('locations').find(item => item.locationId === ticket.location_id);
    return ticketLocation?.buildingId === location.buildingId;
  });
  let vectorMatches: Array<{ ticketId: string; similarity: number }> = [];
  try { vectorMatches = await findActiveTicketDuplicates(parsed.data.text, hardCandidates, 0.82); } catch { /* Show legacy matches if a vector is not available. */ }
  const vectorById = new Map(vectorMatches.map(match => [match.ticketId, match.similarity]));
  const duplicateMatches = hardCandidates.flatMap(ticket => {
    const vectorScore = vectorById.get(ticket.ticket_id);
    const legacyScore = analysis.potentialDuplicates.find(candidate => candidate.ticketId === ticket.ticket_id)?.similarityScore;
    if (vectorScore === undefined && (legacyScore || 0) < 80) return [];
    return [{
      ticketId: ticket.ticket_id, title: ticket.title, status: ticket.status,
      locationSnapshot: ticket.location_snapshot, resolutionNotes: ticket.resolution_notes,
      similarity: vectorScore === undefined ? legacyScore : Math.round(vectorScore * 100),
      canonicalLocationId: ticket.location_id
    }];
  }).slice(0, 5);
  res.json({ ...analysis, duplicateMatches });
});

app.post('/api/complaints/submit', requireAuth, requireNotPendingStaff, async (req, res) => {
  const parsed = z.object({
    text: z.string().trim().min(3).max(4000),
    locationId: z.string().trim().optional(),
    forceSeparate: z.boolean().optional(),
    threadId: z.string().trim().optional(),
    submissionId: z.string().trim().max(120).optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Describe the issue clearly (at least 3 characters).' });
  try {
    await Promise.all([
      db.refreshCollection('tickets'),
      db.refreshCollection('users'),
      db.refreshCollection('staff')
    ]);
    const user = currentUser(req);
    const requestId = randomUUID();
    const result = await runComplaintGraph({
      text: parsed.data.text,
      userRole: user.role,
      userId: user.id,
      locationId: parsed.data.locationId,
      forceSeparate: parsed.data.forceSeparate === true,
      threadId: parsed.data.threadId,
      requestId,
      submissionId: parsed.data.submissionId
    });
    const traceId = isLangSmithTracingEnabled() ? result.traceId : undefined;
    db.logAudit(
      'SUBMIT_COMPLAINT',
      'Ticket',
      result.createdTicketId || result.status,
      user.id,
      `Complaint workflow (${result.status}) via ${result.classificationSource} classification.`,
      traceId
    );
    await Promise.all([
      db.flushCollection('tickets'),
      db.flushCollection('approval_requests'),
      db.flushCollection('notifications'),
      db.flushCollection('audit_logs')
    ]);
    const { state: workflowState, ...publicResult } = result;
    res.json({
      requestId,
      ...publicResult,
      duplicateCandidates: workflowState.duplicate_candidates,
      summary: workflowState.summary,
      safetyIndicators: workflowState.safety_indicators,
      isEmergency: workflowState.is_emergency,
      missingFields: workflowState.missing_fields,
      needsClarification: workflowState.needs_clarification,
      retrievedEvidence: workflowState.retrieved_evidence
    });
  } catch (error) {
    const requestId = randomUUID();
    console.error('[Complaint] Submission failed. Request ID:', requestId, error);
    res.status(503).json({ error: safeServiceError(error, requestId), requestId });
  }
});

app.get('/api/evaluate/latest', requireAuth, requireAdmin, (_req, res) => {
  const runs = db.getCollection<any>('evaluation_runs');
  res.json({ run: runs.length ? runs[runs.length - 1] : null });
});
app.post('/api/evaluate/run', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const report = await runAllEvaluationTests();
    await db.flushCollection('evaluation_runs');
    res.json(report);
  } catch (error) {
    console.error('[Evaluation] Run failed:', error);
    res.status(503).json({ error: 'Evaluation could not be completed. Check LangSmith/Gemini configuration.' });
  }
});
app.post('/api/locations', requireAuth, requireAdmin, async (req, res) => {
  const parsed = z.object({ locationId: z.string().trim().min(1), displayName: z.string().trim().min(1), locationType: z.string().trim().min(1), campusId: z.string().trim().optional(), buildingId: z.string().trim().optional(), floorId: z.string().trim().optional(), description: z.string().trim().optional(), status: z.string().trim().optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'A valid location is required.' });
  const now = new Date().toISOString();
  const record = { ...parsed.data, campusId: parsed.data.campusId || 'MAIN', buildingId: parsed.data.buildingId || 'MB', floorId: parsed.data.floorId || 'GF', aliases: [], nearbyLocationIds: [], connectedLocationIds: [], description: parsed.data.description || '', status: parsed.data.status || 'verified', source: 'ADMIN', isVerified: true, createdAt: now, updatedAt: now } as any;
  db.insertOne('locations', record);
  await db.flushCollection('locations');
  ragPipeline.indexAllDocuments();
  res.status(201).json({ location: record });
});
app.put('/api/locations/:locationId', requireAuth, requireAdmin, async (req, res) => {
  const updated = db.updateOne('locations', 'locationId', req.params.locationId, req.body);
  if (!updated) return res.status(404).json({ error: 'Location not found.' });
  await db.flushCollection('locations');
  ragPipeline.indexAllDocuments();
  res.json({ location: updated });
});
app.delete('/api/locations/:locationId', requireAuth, requireAdmin, async (req, res) => {
  if (!db.deleteOne('locations', 'locationId', req.params.locationId)) return res.status(404).json({ error: 'Location not found.' });
  await db.flushCollection('locations');
  ragPipeline.indexAllDocuments();
  res.json({ success: true });
});

// -------------------------------------------------------------
// Ticket lifecycle, verification, and notifications
// -------------------------------------------------------------
app.put('/api/tickets/:ticketId', requireAuth, async (req, res) => {
  await db.refreshCollection('tickets');
  const user = currentUser(req);
  if (user.role !== 'technician') return res.status(403).json({ error: 'Only the assigned technician can update this work order.' });
  const ticket = db.getCollection<any>('tickets').find(item => item.ticket_id === req.params.ticketId);
  if (!ticket) return res.status(404).json({ error: 'Ticket not found.' });
  await db.refreshCollection('staff');
  const staffIds = db.getCollection<any>('staff').filter(staff => staff.user_id === user.id).map(staff => staff.staff_id);
  if (ticket.assigned_staff_id !== user.id && !staffIds.includes(ticket.assigned_staff_id)) {
    return res.status(403).json({ error: 'This work order is assigned to another technician.' });
  }
  if (!['ASSIGNED', 'IN_PROGRESS', 'REOPENED_DISPUTED'].includes(ticket.status)) {
    return res.status(409).json({ error: 'This ticket cannot be started in its current state.' });
  }
  const parsed = z.object({ status: z.literal('IN_PROGRESS') }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'A valid ticket status is required.' });
  const updated = db.updateOne<any>('tickets', 'ticket_id', ticket.ticket_id, { status: 'IN_PROGRESS', started_at: new Date().toISOString() });
  db.logAudit('START_TICKET_WORK', 'Ticket', ticket.ticket_id, user.id, 'Technician started work.');
  await Promise.all([db.flushCollection('tickets'), db.flushCollection('audit_logs')]);
  res.json({ success: true, ticket: updated });
});

app.post('/api/tickets/:ticketId/submit-work', requireAuth, async (req, res) => {
  await db.refreshCollection('tickets');
  const parsed = z.object({ resolution_notes: z.string().trim().min(1).max(2000), parts_replaced: z.string().trim().max(500).optional(), cost_inr: z.number().min(0).optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Add resolution notes before submitting work.' });
  const user = currentUser(req);
  if (user.role !== 'technician') return res.status(403).json({ error: 'Only a technician can submit repair work.' });
  const ticketBeforeUpdate = db.getCollection<any>('tickets').find(item => item.ticket_id === req.params.ticketId);
  if (!ticketBeforeUpdate) return res.status(404).json({ error: 'Ticket not found.' });
  await db.refreshCollection('staff');
  const staffIds = db.getCollection<any>('staff').filter(staff => staff.user_id === user.id).map(staff => staff.staff_id);
  if (ticketBeforeUpdate.assigned_staff_id !== user.id && !staffIds.includes(ticketBeforeUpdate.assigned_staff_id)) {
    return res.status(403).json({ error: 'This work order is assigned to another technician.' });
  }
  if (ticketBeforeUpdate.status !== 'IN_PROGRESS') return res.status(409).json({ error: 'Start work before submitting resolution notes.' });
  const ticket = db.updateOne<any>('tickets', 'ticket_id', req.params.ticketId, {
    status: 'WORK_SUBMITTED', resolution_notes: parsed.data.resolution_notes,
    parts_replaced: parsed.data.parts_replaced || '', cost_inr: parsed.data.cost_inr || 0,
    work_submitted_at: new Date().toISOString()
  });
  if (!ticket) return res.status(404).json({ error: 'Ticket not found.' });
  agentOrchestrator.tools.send_notification(
    ticket.requester_id,
    'Technician work submitted for ' + ticket.ticket_id + '. Please verify and close the repair. ' + parsed.data.resolution_notes,
    'Repair ready for verification', 'WORK_SUBMITTED', ticket.ticket_id
  );
  for (const admin of db.getCollection<any>('users').filter(candidate => candidate.role === 'admin')) {
    agentOrchestrator.tools.send_notification(admin.id, 'Technician submitted work for ' + ticket.ticket_id + '. Review the resolution notes.', 'Repair submitted for review', 'WORK_SUBMITTED', ticket.ticket_id);
  }
  db.logAudit('SUBMIT_REPAIR_WORK', 'Ticket', ticket.ticket_id, user.id, 'Submitted repair notes for reporter verification.');
  await Promise.all([db.flushCollection('tickets'), db.flushCollection('notifications'), db.flushCollection('audit_logs')]);
  res.json({ success: true, ticket });
});

app.post('/api/tickets/:ticketId/verify', requireAuth, requireNotPendingStaff, async (req, res) => {
  await db.refreshCollection('tickets');
  const parsed = z.object({ action: z.enum(['CONFIRM', 'DISPUTE']), rating: z.number().min(1).max(5).optional(), feedback: z.string().trim().max(1000).optional(), disputeReason: z.string().trim().max(1000).optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'A valid verification action is required.' });
  const ticket = db.getCollection<any>('tickets').find(item => item.ticket_id === req.params.ticketId);
  if (!ticket) return res.status(404).json({ error: 'Ticket not found.' });
  if (ticket.requester_id !== currentUser(req).id) return res.status(403).json({ error: 'Only the ticket reporter can verify or reopen this repair.' });
  if (ticket.status !== 'WORK_SUBMITTED') return res.status(409).json({ error: 'This ticket is not awaiting reporter verification.' });
  const updates = parsed.data.action === 'CONFIRM'
    ? { status: 'CLOSED_VERIFIED', verification_rating: parsed.data.rating, verification_feedback: parsed.data.feedback, verified_at: new Date().toISOString() }
    : { status: 'REOPENED_DISPUTED', priority: 'HIGH', dispute_reason: parsed.data.disputeReason || parsed.data.feedback || 'Repair disputed by reporter', reopened_at: new Date().toISOString() };
  const updated = db.updateOne<any>('tickets', 'ticket_id', req.params.ticketId, updates);
  if (parsed.data.action === 'DISPUTE') {
    const assignedStaff = db.getCollection<any>('staff').find(staff => staff.staff_id === ticket.assigned_staff_id);
    if (assignedStaff?.user_id) agentOrchestrator.tools.send_notification(assignedStaff.user_id, 'Ticket ' + ticket.ticket_id + ' was reopened as a disputed repair. Re-investigate the issue. ' + (updates.dispute_reason || ''), 'Repair reopened for re-investigation', 'TICKET_DISPUTED', ticket.ticket_id);
    for (const admin of db.getCollection<any>('users').filter(candidate => candidate.role === 'admin')) {
      agentOrchestrator.tools.send_notification(admin.id, 'Reporter reopened ticket ' + ticket.ticket_id + ' and raised its priority to HIGH.', 'Repair disputed by reporter', 'TICKET_DISPUTED', ticket.ticket_id);
    }
  }
  db.logAudit(parsed.data.action === 'CONFIRM' ? 'VERIFY_TICKET' : 'REOPEN_TICKET', 'Ticket', ticket.ticket_id, currentUser(req).id, parsed.data.action === 'CONFIRM' ? 'Reporter verified repair completion.' : 'Reporter reopened a disputed repair.');
  await Promise.all([db.flushCollection('tickets'), db.flushCollection('notifications'), db.flushCollection('audit_logs')]);
  if (parsed.data.action === 'CONFIRM') await purgeActiveTicket(ticket.ticket_id).catch(() => undefined);
  res.json({ success: true, ticket: updated });
});

app.post('/api/tickets/:ticketId/remove', requireAuth, requireAdmin, async (req, res) => {
  const secret = req.header('x-admin-secret-key') || '';
  const envSecret = process.env.ADMIN_SECRET_KEY || '';
  if (!envSecret || secret.length !== envSecret.length || !timingSafeEqual(Buffer.from(secret), Buffer.from(envSecret))) {
    return res.status(401).json({ error: 'A valid ADMIN_SECRET_KEY is required.' });
  }
  const parsed = z.object({ reason: z.string().trim().min(5).max(1000) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'A mandatory removal reason is required.' });
  await db.refreshCollection('tickets');
  const ticket = db.getCollection<any>('tickets').find(item => item.ticket_id === req.params.ticketId);
  if (!ticket) return res.status(404).json({ error: 'Ticket not found.' });
  const updated = db.updateOne<any>('tickets', 'ticket_id', ticket.ticket_id, { status: 'REMOVED', removal_reason: parsed.data.reason, removed_at: new Date().toISOString(), removed_by: currentUser(req).id });
  db.logAudit('REMOVE_TICKET', 'Ticket', ticket.ticket_id, currentUser(req).id, `Removed ticket. Reason: ${parsed.data.reason}`);
  await Promise.all([db.flushCollection('tickets'), db.flushCollection('audit_logs')]);
  await purgeActiveTicket(ticket.ticket_id).catch(() => undefined);
  res.json({ success: true, ticket: updated });
});
app.post('/api/tickets/:ticketId/follow', requireAuth, requireNotPendingStaff, async (req, res) => {
  await db.refreshCollection('tickets');
  const ticket = db.getCollection<any>('tickets').find(item => item.ticket_id === req.params.ticketId);
  if (!ticket || ['CLOSED_VERIFIED', 'REMOVED', 'CLOSED', 'REJECTED'].includes(ticket.status)) return res.status(404).json({ error: 'Active ticket not found.' });
  const followers = Array.isArray(ticket.followers) ? ticket.followers : [];
  const userId = currentUser(req).id;
  const nextFollowers = followers.includes(userId) ? followers : [...followers, userId];
  const affectedCount = Math.max(Number(ticket.affected_count || 1), nextFollowers.length);
  const updates: any = { followers: nextFollowers, affected_count: affectedCount };
  if (affectedCount >= 5 && ticket.priority !== 'CRITICAL') updates.priority = 'HIGH';
  const updated = db.updateOne<any>('tickets', 'ticket_id', ticket.ticket_id, updates);
  db.logAudit('FOLLOW_TICKET', 'Ticket', ticket.ticket_id, userId, 'Followed/upvoted an existing active ticket.');
  await Promise.all([db.flushCollection('tickets'), db.flushCollection('audit_logs')]);
  res.json({ success: true, ticket: { ticket_id: updated?.ticket_id, affected_count: updated?.affected_count, priority: updated?.priority, status: updated?.status } });
});

// -------------------------------------------------------------
// Vite Dev Middleware / Production Static Serve
// -------------------------------------------------------------
async function startServer() {
  await db.waitForReady();
  ragPipeline.indexAllDocuments();
  if (process.env.NODE_ENV !== 'production') ensureDemoAccounts();
  seedInitialAdmin();

  try {
    await ensureQdrantIndexes();
  } catch (error) {
    console.warn('[Qdrant] Could not initialize payload indexes during startup:', error);
  }

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.resolve(process.cwd(), 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(process.cwd(), 'dist', 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[KLE Campus Engine] Server running on http://localhost:${PORT}`);
    const qdrantLocal = /localhost|127\.0\.0\.1/.test(process.env.QDRANT_URL || '');
    if (process.env.GEMINI_API_KEY && process.env.QDRANT_URL && (process.env.QDRANT_API_KEY || qdrantLocal)) {
      void synchronizeActiveTicketIndex(db.getCollection<any>('tickets'))
        .catch(error => console.warn('[Qdrant] Existing active tickets could not be synchronized:', error instanceof Error ? error.message : 'unknown error'));
    }
  });
}

startServer().catch(error => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
