import { db } from './db.js';

export type PendingComplaintStatus =
  | 'NONE'
  | 'AWAITING_CLARIFICATION'
  | 'READY_TO_CONFIRM'
  | 'DEVICE_NOT_FOUND'
  | 'DUPLICATE_REVIEW';

export interface PendingComplaintState {
  draftId: string;
  originalText: string;
  combinedText: string;
  locationId?: string;
  locationDisplayName?: string;
  deviceHint?: string;
  category?: string;
  awaitingFields: string[];
  status: PendingComplaintStatus;
  candidateLocations?: Array<{ locationId: string; displayName: string; floorId: string }>;
  updatedAt: string;
}

export interface ConversationTurn {
  role: 'user' | 'assistant';
  text: string;
  intent: string;
  timestamp: string;
}

export interface ConversationStateRecord {
  key: string;
  userId: string;
  conversationId: string;
  lastIntent?: string;
  lastRoute?: string;
  lastTopic?: string;
  lastCreatedTicketId?: string;
  pendingComplaint: PendingComplaintState | null;
  turns: ConversationTurn[];
  submittedByKey: Record<string, any>;
  updatedAt: string;
  expiresAtMs: number;
}

const MAX_CONVERSATIONS = 2000;
const CONVERSATION_TTL_MS = 4 * 60 * 60 * 1000;
const MAX_TURNS = 12;

const conversationStore = new Map<string, ConversationStateRecord>();

export function conversationKey(userId: string, conversationId: string): string {
  return `${userId}::${conversationId}`;
}

function pruneExpired() {
  const now = Date.now();
  for (const [key, record] of conversationStore.entries()) {
    if (record.expiresAtMs <= now) {
      conversationStore.delete(key);
    }
  }
  if (conversationStore.size > MAX_CONVERSATIONS) {
    const sorted = Array.from(conversationStore.entries())
      .sort((a, b) => a[1].expiresAtMs - b[1].expiresAtMs);
    const excess = conversationStore.size - MAX_CONVERSATIONS;
    for (let i = 0; i < excess; i++) {
      conversationStore.delete(sorted[i][0]);
    }
  }
}

export function getConversationState(userId: string, conversationId: string): ConversationStateRecord | null {
  pruneExpired();
  const key = conversationKey(userId, conversationId);
  const existing = conversationStore.get(key);
  if (existing) return existing;

  try {
    const persisted = db.getCollection<ConversationStateRecord>('conversations')
      .find(item => item.key === key);
    if (persisted && persisted.expiresAtMs > Date.now()) {
      conversationStore.set(key, persisted);
      return persisted;
    }
  } catch {
    // Best-effort DB lookup; in-memory store remains primary fallback.
  }
  return null;
}

export function upsertConversationState(
  userId: string,
  conversationId: string,
  updater: (current: ConversationStateRecord) => ConversationStateRecord
): ConversationStateRecord {
  pruneExpired();
  const key = conversationKey(userId, conversationId);
  const now = Date.now();
  const existing = getConversationState(userId, conversationId) || {
    key,
    userId,
    conversationId,
    pendingComplaint: null,
    turns: [],
    submittedByKey: {},
    updatedAt: new Date(now).toISOString(),
    expiresAtMs: now + CONVERSATION_TTL_MS
  };

  const next = updater(existing);
  next.key = key;
  next.userId = userId;
  next.conversationId = conversationId;
  next.updatedAt = new Date(now).toISOString();
  next.expiresAtMs = now + CONVERSATION_TTL_MS;
  if (next.turns.length > MAX_TURNS) {
    next.turns = next.turns.slice(-MAX_TURNS);
  }
  conversationStore.set(key, next);

  try {
    const existingDb = db.getCollection<ConversationStateRecord>('conversations')
      .find(item => item.key === key);
    if (existingDb) {
      db.updateOne<ConversationStateRecord>('conversations', 'key', key, next);
    } else {
      db.insertOne<ConversationStateRecord>('conversations', next);
    }
  } catch {
    // Non-fatal if DB persistence for conversation context is unavailable.
  }

  return next;
}

export function clearPendingComplaint(userId: string, conversationId: string): ConversationStateRecord {
  return upsertConversationState(userId, conversationId, current => ({
    ...current,
    pendingComplaint: null
  }));
}

export function resetConversationState(userId: string, conversationId: string): void {
  const key = conversationKey(userId, conversationId);
  conversationStore.delete(key);
  try {
    db.deleteOne('conversations', 'key', key);
  } catch {
    // Ignore DB errors during reset
  }
}

export function clearAllConversationStatesForTest(): void {
  conversationStore.clear();
}
