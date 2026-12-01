import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { GoogleGenAI, Type } from '@google/genai';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { db, type LocationRecord, type TicketRecord } from './db.js';
import {
  answerQuestion, findActiveTicketDuplicates, findVerifiedAdminQaMatch,
  MIN_RELEVANCE, type Citation, type ProvenanceScope
} from './agenticRag.js';
import {
  analyzeComplaintNLPWithSemantics,
  detectSafetyIndicators,
  normalizeCampusInformalText,
  resolveLocationFromText,
  stripNegatedClausesForExtraction,
  type ComplaintAnalysisResult,
  type SemanticClassificationOptions
} from './nlp.js';
import {
  isLangSmithTracingEnabled,
  runComplaintGraph,
  type ComplaintGraphRuntimeOptions
} from './complaintGraph.js';
import { ragPipeline } from './rag.js';
import { verifyVenueDevice } from './venueInventory.js';
import {
  clearPendingComplaint,
  getConversationState,
  resetConversationState,
  upsertConversationState,
  type ConversationStateRecord,
  type PendingComplaintState
} from './conversationState.js';

export type CampusIntent =
  | 'GREETING'
  | 'ACKNOWLEDGEMENT'
  | 'THANKS'
  | 'GOODBYE'
  | 'CANCEL_PENDING'
  | 'NEW_CONVERSATION'
  | 'CLARIFICATION_REPLY'
  | 'CORRECTION'
  | 'MIXED_INTENT'
  | 'KNOWLEDGE_QUERY'
  | 'COMPLAINT'
  | 'AMBIGUOUS'
  | 'UNCLEAR'
  | 'UNSUPPORTED_LANGUAGE'
  | 'OUT_OF_SCOPE';

type AssistantAction = 'prepare' | 'confirm' | 'reset';

export type CampusGraphInput = {
  message: string;
  userId: string;
  userRole: string;
  conversationId?: string;
  provenance?: ProvenanceScope;
  action?: AssistantAction;
  locationId?: string;
  forceSeparate?: boolean;
  confirmed?: boolean;
  submissionId?: string;
};

export type CampusGraphRuntimeOptions = {
  intentClassifier?: (params: {
    message: string;
    hasPendingComplaint: boolean;
    pendingSummary?: string;
  }) => Promise<unknown>;
  intentTimeoutMs?: number;
  knowledgeAnswerer?: (
    input: { message: string; provenance: ProvenanceScope; conversationId: string },
    userRole: string
  ) => Promise<{
    answer: string;
    citations: Citation[];
    grounded: boolean;
    traceId?: string;
  }>;
  complaintRunner?: (
    input: Parameters<typeof runComplaintGraph>[0]
  ) => ReturnType<typeof runComplaintGraph>;
  semanticOptions?: SemanticClassificationOptions;
  complaintRuntimeOptions?: ComplaintGraphRuntimeOptions;
  findVectorDuplicates?: (
    text: string,
    candidates: TicketRecord[],
    threshold?: number
  ) => Promise<Array<{ ticketId: string; similarity: number }>>;
};

type DuplicateCard = {
  ticketId: string;
  title: string;
  status: string;
  locationSnapshot: string;
  resolutionNotes?: string;
  similarity?: number;
};

const INSUFFICIENT = 'Not sufficient official information found in the campus knowledge base.';

const CampusGraphState = Annotation.Root({
  message: Annotation<string>(),
  effectiveComplaintText: Annotation<string>(),
  effectiveKnowledgeText: Annotation<string>(),
  userId: Annotation<string>(),
  userRole: Annotation<string>(),
  conversationId: Annotation<string>(),
  provenance: Annotation<ProvenanceScope>(),
  action: Annotation<AssistantAction>(),
  locationId: Annotation<string>(),
  forceSeparate: Annotation<boolean>(),
  confirmed: Annotation<boolean>(),
  submissionId: Annotation<string>(),

  intent: Annotation<CampusIntent>(),
  route: Annotation<string>(),
  answer: Annotation<string>(),
  citations: Annotation<Citation[]>(),
  grounded: Annotation<boolean>(),
  analysis: Annotation<ComplaintAnalysisResult | undefined>(),
  duplicates: Annotation<DuplicateCard[]>(),
  locationOptions: Annotation<Array<{ locationId: string; displayName: string; floorId: string }>>(),
  ticketResult: Annotation<any>(),
  error: Annotation<string>(),

  requiresComplaintForm: Annotation<boolean>(),
  requiresClarification: Annotation<boolean>(),
  needsHumanApproval: Annotation<boolean>(),
  contextUpdated: Annotation<boolean>(),
  contextCleared: Annotation<boolean>(),
  activeDraft: Annotation<PendingComplaintState | null>(),
  degraded: Annotation<boolean>(),
  recoveryReason: Annotation<string>()
});

const NON_LATIN_SCRIPT_REGEX = /[\u0900-\u097F\u0980-\u09FF\u0A00-\u0A7F\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF\u0D00-\u0D7F\u0600-\u06FF\u0400-\u04FF\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/g;

function activeStatus(status: string): boolean {
  return ['PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS', 'WORK_SUBMITTED', 'REOPENED_DISPUTED'].includes(status);
}

function isUnsupportedLanguage(text: string): boolean {
  const nonLatinMatches = text.match(NON_LATIN_SCRIPT_REGEX) || [];
  if (nonLatinMatches.length >= 2) {
    const asciiLetters = (text.match(/[a-zA-Z]/g) || []).length;
    return asciiLetters < 6 || nonLatinMatches.length > asciiLetters;
  }
  const lower = text.toLowerCase().trim();
  if (/^(hola|bonjour|gracias|merci|ciao|namaskara|vanakkam|dhanyavad|shukriya|konnichiwa|ni hao)\b/.test(lower) &&
    !isComplaintSignal(lower) && !isKnowledgeSignal(lower)) {
    return true;
  }
  return false;
}

function isEmptyOrPunctuationOnly(text: string): boolean {
  const cleaned = text.replace(/[\s\p{P}\p{S}]/gu, '');
  return cleaned.length === 0;
}

function isActiveEmergencyReport(text: string): boolean {
  const indicators = detectSafetyIndicators(text);
  if (indicators.length === 0) return false;
  // Do not misclassify a policy/SOP question about fire safety as an active fire
  const trimmed = text.trim();
  const isPolicyQuestion = /^(?:what\s+(?:is|are)|explain|tell\s+me\s+about|where\s+(?:is|are)|how\s+do\s+i\s+read)\b.*\b(sop|procedure|policy|rules?|guideline|manual|evacuation\s+plan|fire\s+exit)\b/i.test(trimmed);
  return !isPolicyQuestion;
}

function isCancelCommand(text: string): boolean {
  const lower = text.trim().toLowerCase();
  if (/^(?:please\s+)?(?:cancel|never\s*mind|nevermind|forget\s+(?:it|that)|drop\s+(?:it|that|this|the\s+report)|abort|don'?t\s+(?:submit|create|file)|do\s+not\s+submit|stop\s+this)\b/i.test(lower)) {
    return true;
  }
  if (/\b(?:cancel\s+(?:the\s+|this\s+|my\s+)?(?:complaint|report|ticket|draft)|changed\s+my\s+mind|discard\s+(?:the\s+|this\s+)?(?:complaint|report|draft))\b/i.test(lower)) {
    return true;
  }
  return false;
}

function isNewTopicOrResetCommand(text: string): boolean {
  const lower = text.trim().toLowerCase();
  return /^(?:start\s+(?:a\s+)?new\s+(?:issue|complaint|report|chat|conversation)|new\s+(?:issue|topic|conversation|complaint)|reset(?:\s+chat|\s+conversation)?|start\s+over|clear\s+chat)\b/i.test(lower);
}

function stripSocialPrefix(text: string): { socialType: 'GREETING' | 'THANKS' | 'GOODBYE' | 'ACKNOWLEDGEMENT' | null; remainder: string } {
  const trimmed = text.trim();
  const greetingRx = /^(?:hi+|hello+|hey+|hii+|helo+|good\s*(?:morning|afternoon|evening)|namaste|greetings)(?:\s+(?:assistant|bot|team|there))?(?:[,!.\s]+|$)/i;
  const thanksRx = /^(?:thanks?(?:\s+(?:a\s+lot|you|so\s+much))?|thank\s+you(?:\s+(?:very\s+much|so\s+much))?|thx|ty|appreciate\s+it)(?:[,!.\s]+|$)/i;
  const byeRx = /^(?:bye+|goodbye+|see\s+you(?:\s+later)?|take\s+care|cya|have\s+a\s+(?:nice|good)\s+day)(?:[,!.\s]+|$)/i;
  const ackRx = /^(?:ok(?:ay)?|alright|got\s+it|understood|noted|cool|sounds\s+good|sure|fine|yep|yup|no\s+problem)(?:[,!.\s]+|$)/i;

  for (const [type, rx] of [
    ['GOODBYE', byeRx],
    ['THANKS', thanksRx],
    ['GREETING', greetingRx],
    ['ACKNOWLEDGEMENT', ackRx]
  ] as const) {
    const match = trimmed.match(rx);
    if (match) {
      const remainder = trimmed.slice(match[0].length).trim();
      return { socialType: type, remainder };
    }
  }
  return { socialType: null, remainder: trimmed };
}

function isClearlyOutOfScope(text: string): boolean {
  const lower = text.toLowerCase();
  return /\b(write\s+(?:me\s+)?a\s+poem|write\s+(?:me\s+)?a\s+story|capital\s+of|weather\s+(?:in|today|forecast)|stock\s+price|bitcoin|crypto|movie\s+review|recipe\s+for|tell\s+me\s+a\s+joke|who\s+won\s+the\s+(?:match|world\s+cup)|translate\s+this|president\s+of|horoscope)\b/i.test(lower);
}

function isComplaintSignal(text: string): boolean {
  const norm = normalizeCampusInformalText(text).trim();
  if (/^(?:how\s+do\s+i|how\s+to|what\s+is\s+the|what\s+are\s+the|where\s+is|when\s+does|can\s+you\s+explain|tell\s+me\s+about)\b/i.test(norm) &&
    !isActiveEmergencyReport(norm)) {
    return false;
  }
  return /\b(broken|not\s+working|not\s+cooling|not\s+spinning|not\s+opening|not\s+charging|not\s+turning\s+on|doesn.?t\s+work|won.?t\s+work|won.?t\s+turn\s+on|no\s+image|no\s+signal|no\s+power|failed|failing|leaking|leak|dripping|jammed|stuck|damaged|cracked|loose|missing|making\s+noise|noisy|noise|rattling|wobbling|vibrating|flickering|blinking|dim|overheating|hot|malfunction|clogged|overflowing|dirty|needs?\s+mopping|garbage|trash\s+overflow|stink|smell|unclean|sparking|smoke|fire|burning|short\s*circuit|outage|power\s+cut|blackout|disconnecting|disconnected|offline|dead|slow\s+wifi|wi.?fi\s+(?:is\s+)?down|network\s+(?:is\s+)?down|internet\s+(?:is\s+)?down|repair|fault|faulty|report\s+(?:an?\s+)?(?:issue|problem|complaint)|file\s+(?:a\s+)?complaint|need\s+(?:to\s+)?fix|issue\s+(?:in|with)|problem\s+(?:in|with))\b/i.test(norm);
}

function isKnowledgeSignal(text: string): boolean {
  const norm = normalizeCampusInformalText(text).trim();
  if (/^(?:what|where|when|which|who|why|how|explain|tell\s+me|describe|list|show|give\s+me)\b/i.test(norm)) {
    return true;
  }
  return /\b(library|hostel|timings?|schedule|timetable|time\s+table|exam|rules?|policy|policies|transport|bus|placement|attendance|syllabus|fees?|scholarship|canteen\s+menu|facilities|equipment|operating\s+hours|sop|emergency\s+procedure|directory|navigation|where\s+located)\b/i.test(norm);
}

function hasCorrectionCue(text: string): boolean {
  const norm = normalizeCampusInformalText(text);
  return /\b(actually|sorry|i\s+meant|wait(?:\s*,?\s*no)?|instead(?:\s+of)?|change\s+(?:the\s+)?(?:location|room|device|issue|details)|update\s+(?:the\s+)?(?:location|room|device|issue|details)|not\s+(?:the\s+)?(?:ac|a\/c|fan|projector|light|wifi|pc|computer|mb\s*\d+|room\s*\d+))\b/i.test(norm);
}

function splitMixedClauses(text: string): {
  isMixed: boolean;
  knowledgeClause: string;
  complaintClause: string;
} {
  const rawClauses = text
    .split(/(?<=[.?!])\s+|\s*(?:;|\b(?:and\s+also|also|by\s+the\s+way|btw|plus|separately|on\s+another\s+note)\b[,:]?\s*)/i)
    .map(c => c.trim())
    .filter(c => c.length >= 3);

  if (rawClauses.length < 2) {
    return { isMixed: false, knowledgeClause: '', complaintClause: '' };
  }

  const knowledgeClauses: string[] = [];
  const complaintClauses: string[] = [];

  for (const clause of rawClauses) {
    const clean = stripSocialPrefix(clause).remainder || clause;
    if (isActiveEmergencyReport(clean) || isComplaintSignal(clean)) {
      complaintClauses.push(clean);
    } else if (isKnowledgeSignal(clean)) {
      knowledgeClauses.push(clean);
    }
  }

  if (knowledgeClauses.length > 0 && complaintClauses.length > 0) {
    return {
      isMixed: true,
      knowledgeClause: knowledgeClauses.join(' '),
      complaintClause: complaintClauses.join(' ')
    };
  }
  return { isMixed: false, knowledgeClause: '', complaintClause: '' };
}

function isLikelyClarificationReply(text: string, pending: PendingComplaintState): boolean {
  if (isCancelCommand(text) || isNewTopicOrResetCommand(text) || isClearlyOutOfScope(text)) {
    return false;
  }
  if (isActiveEmergencyReport(text)) {
    return false;
  }
  // If the user explicitly asks a standalone campus knowledge question, do not hijack it
  if (/^(?:what|where|when|which|who|why|how|explain|tell\s+me)\b/i.test(text.trim()) &&
    isKnowledgeSignal(text) && !/\b(mb\s*\d{3}|lab\s*\d|room\s*\d{3})\b/i.test(text)) {
    return false;
  }

  const normalized = normalizeCampusInformalText(text);
  const locRes = resolveLocationFromText(normalized);
  const locations = db.getCollection<LocationRecord>('locations');
  const devRes = verifyVenueDevice(normalized, null, locations);

  if (hasCorrectionCue(text)) return true;

  // Answering duplicate review in text
  if (pending.status === 'DUPLICATE_REVIEW' &&
    /\b(separate|new\s+issue|different\s+issue|submit\s+anyway|create\s+separate)\b/i.test(normalized)) {
    return true;
  }

  // Floor/building disambiguation reply when Lab 1 / Lab 2 was ambiguous
  if (pending.awaitingFields.includes('location_disambiguation') &&
    /\b(first\s*floor|1st\s*floor|systems\s*lab|computing\s*lab|entrance|gate|ff_lab|ent_lab)\b/i.test(normalized)) {
    return true;
  }

  // Location reply when awaiting location or correction
  if ((pending.awaitingFields.includes('location') || pending.awaitingFields.includes('location_disambiguation')) &&
    (locRes.matchedLocation || locRes.isAmbiguous || locRes.candidates.length > 0)) {
    return true;
  }

  // Device or issue detail reply when missing details or device error
  if ((pending.awaitingFields.includes('issue_details') || pending.awaitingFields.includes('valid_device_for_venue')) &&
    (devRes.detectedDeviceKeys.length > 0 || isComplaintSignal(normalized) || normalized.split(/\s+/).length <= 8)) {
    return true;
  }

  return false;
}

function mergePendingWithFollowUp(pending: PendingComplaintState, replyText: string): {
  mergedText: string;
  overrideLocationId?: string;
} {
  const normReply = normalizeCampusInformalText(replyText);
  const { cleanedText: cleanedReply } = stripNegatedClausesForExtraction(normReply);
  const replyLoc = resolveLocationFromText(cleanedReply);
  const baseCleaned = stripNegatedClausesForExtraction(normalizeCampusInformalText(pending.combinedText || pending.originalText)).cleanedText;

  // Floor disambiguation reply ("first floor" / "entrance") combined with Lab 1 / Lab 2 in pending
  if (pending.awaitingFields.includes('location_disambiguation') && !replyLoc.matchedLocation) {
    const disambiguated = resolveLocationFromText(`${baseCleaned} ${cleanedReply}`);
    if (disambiguated.matchedLocation) {
      return {
        mergedText: `${baseCleaned} (${disambiguated.matchedLocation.displayName})`,
        overrideLocationId: disambiguated.matchedLocation.locationId
      };
    }
  }

  // Self-correction to location or device
  if (hasCorrectionCue(replyText)) {
    const locations = db.getCollection<LocationRecord>('locations');
    const replyDev = verifyVenueDevice(cleanedReply, null, locations);
    let updatedBase = baseCleaned;

    let nextLocationId = pending.locationId;
    if (replyLoc.matchedLocation) {
      nextLocationId = replyLoc.matchedLocation.locationId;
      // Strip previous room mentions from base so location conflict isn't triggered
      updatedBase = updatedBase
        .replace(/\b(?:in|at|near|from)\s+(?:(?:mb|room)\s*\d{3}|(?:first|second|ground)\s+floor\s+lab\s*\d|lab\s*\d|canteen|library)\b/gi, ' ')
        .replace(/\b(?:mb\s*\d{3}|ff_mb\d{3}|sf_mb\d{3}|ff_lab_\d|ent_lab_\d)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    if (replyDev.detectedDeviceKeys.length > 0) {
      // Strip old conflicting device keywords when user corrected device
      updatedBase = updatedBase
        .replace(/\b(ac|a\/c|air\s*condition(er|ing)|projector|fan|light|tube\s*light|wifi|pc|computer|printer|xerox|switchboard|water\s*cooler|tap|flush)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    const combined = `${updatedBase} ${cleanedReply}`.replace(/\s+/g, ' ').trim();
    return { mergedText: combined, overrideLocationId: nextLocationId };
  }

  // Standard missing-field merge
  const nextLocationId = replyLoc.matchedLocation?.locationId || pending.locationId;
  const combined = `${baseCleaned} — ${cleanedReply}`.trim();
  return { mergedText: combined, overrideLocationId: nextLocationId };
}

const SemanticAssistantIntentSchema = z.object({
  intent: z.enum(['KNOWLEDGE_QUERY', 'COMPLAINT', 'OUT_OF_SCOPE', 'UNCLEAR']),
  confidence: z.number().min(0).max(1)
});

let intentGenAi: GoogleGenAI | undefined;
async function classifyAmbiguousWithModel(
  message: string,
  hasPendingComplaint: boolean,
  pendingSummary: string | undefined,
  runtimeOptions?: CampusGraphRuntimeOptions
): Promise<{ intent: 'KNOWLEDGE_QUERY' | 'COMPLAINT' | 'OUT_OF_SCOPE' | 'UNCLEAR'; confidence: number } | null> {
  const timeoutMs = runtimeOptions?.intentTimeoutMs ?? 4000;
  const invoke = async (): Promise<unknown> => {
    if (runtimeOptions?.intentClassifier) {
      return await runtimeOptions.intentClassifier({
        message,
        hasPendingComplaint,
        pendingSummary
      });
    }
    if (!process.env.GEMINI_API_KEY) return null;
    intentGenAi ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const model = process.env.GEMINI_CHAT_MODEL || 'gemini-2.5-flash';
    const response = await intentGenAi.models.generateContent({
      model,
      contents: [
        'Classify this user message for a university campus assistant into one of: KNOWLEDGE_QUERY (asking about campus facilities, timings, rules, courses, SOPs, locations), COMPLAINT (reporting a broken/faulty campus facility, IT issue, maintenance need, or safety hazard), OUT_OF_SCOPE (unrelated general trivia/entertainment/weather/poems), or UNCLEAR (random characters, vague single words with no clear request).',
        'Do NOT classify greetings or unclear gibberish as COMPLAINT.',
        hasPendingComplaint ? `Active pending complaint draft context: ${JSON.stringify(pendingSummary || '')}` : '',
        `User message JSON: ${JSON.stringify(message)}`
      ].filter(Boolean).join('\n'),
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            intent: { type: Type.STRING },
            confidence: { type: Type.NUMBER }
          },
          required: ['intent', 'confidence']
        },
        temperature: 0
      }
    });
    return JSON.parse(response.text || '{}');
  };

  try {
    const raw = await Promise.race([
      invoke(),
      new Promise<never>((_resolve, reject) =>
        setTimeout(() => reject(new Error('Intent classifier timeout')), timeoutMs)
      )
    ]);
    if (!raw) return null;
    const parsed = SemanticAssistantIntentSchema.safeParse(raw);
    if (!parsed.success) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function buildPendingDraftSnapshot(
  text: string,
  analysis: ComplaintAnalysisResult,
  duplicates: DuplicateCard[],
  locationOptions: Array<{ locationId: string; displayName: string; floorId: string }>,
  draftId: string = randomUUID()
): PendingComplaintState {
  const status: PendingComplaintState['status'] =
    analysis.deviceVerification.status === 'DEVICE_NOT_FOUND'
      ? 'DEVICE_NOT_FOUND'
      : analysis.needsClarification
        ? 'AWAITING_CLARIFICATION'
        : duplicates.length > 0
          ? 'DUPLICATE_REVIEW'
          : 'READY_TO_CONFIRM';

  return {
    draftId,
    originalText: text,
    combinedText: text,
    locationId: analysis.locationResolution.matchedLocation?.locationId,
    locationDisplayName: analysis.locationResolution.matchedLocation?.displayName,
    deviceHint: analysis.equipmentOrAsset,
    category: analysis.category,
    awaitingFields: duplicates.length > 0 && !analysis.needsClarification
      ? ['duplicate_confirmation']
      : analysis.missingFields,
    status,
    candidateLocations: locationOptions,
    updatedAt: new Date().toISOString()
  };
}

function localKnowledgeFallback(question: string, provenance: ProvenanceScope): {
  answer: string;
  citations: Citation[];
  grounded: boolean;
} {
  // 1. Check local location directory directly when asking about location/navigation/facilities or naming locationId
  const locRes = resolveLocationFromText(question);
  const asksLocationOrFacilities = /\b(where|located|location|building|floor|direction|access|near|facility|facilities|equipment|devices?|installed|operating)\b/i.test(question);
  const mentionsExactId = Boolean(locRes.matchedLocation && question.toUpperCase().includes(locRes.matchedLocation.locationId.toUpperCase()));
  if (locRes.matchedLocation && (mentionsExactId || asksLocationOrFacilities)) {
    const loc = locRes.matchedLocation;
    const devices = (loc.devices || []).map(d => `${d.label} (${d.quantity}, ${d.status})`).join('; ');
    const answer = [
      `${loc.displayName} (${loc.locationId}) is located in Building ${loc.buildingId}, Floor ${loc.floorId}.`,
      loc.description ? `${loc.description}` : '',
      loc.navigationInstructions ? `Access: ${loc.navigationInstructions}` : '',
      devices ? `Installed equipment: ${devices}.` : '',
      '[S1]'
    ].filter(Boolean).join(' ');
    return {
      answer,
      citations: [{
        title: `${loc.displayName} (${loc.locationId}) — Campus Directory & Equipment`,
        source_url: `https://www.kletech.ac.in/belagavi/directory/${loc.locationId}`,
        provenance: loc.source === 'OFFICIAL_KLE' ? 'OFFICIAL_KLE' : 'SYNTHETIC_DEMO',
        excerpt: answer.slice(0, 240),
        confidence: 0.95
      }],
      grounded: true
    };
  }

  // 2. Check bundled/local markdown RAG index with strict lexical coverage
  const queryTerms = Array.from(new Set(
    question.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)
      .filter(w => w.length >= 3 && !new Set(['what', 'where', 'when', 'which', 'who', 'why', 'how', 'the', 'for', 'and', 'with', 'are', 'does', 'campus', 'kle']).has(w))
  ));
  const hits = ragPipeline.search(question, {
    ...(provenance === 'OFFICIAL_KLE' || provenance === 'SYNTHETIC_DEMO' ? { provenance } : {}),
    topK: 3
  }).filter(hit => {
    if (hit.score < 7 || queryTerms.length === 0) return false;
    const chunkText = `${hit.chunk.title} ${hit.chunk.text}`.toLowerCase();
    const matchedTerms = queryTerms.filter(t => chunkText.includes(t));
    return matchedTerms.length / queryTerms.length >= 0.75;
  });

  if (hits.length > 0) {
    const top = hits[0];
    const snippet = top.chunk.text.slice(0, 320).trim();
    return {
      answer: `${snippet}${top.chunk.text.length > 320 ? '...' : ''} [S1]`,
      citations: [{
        title: top.chunk.title,
        source_url: top.chunk.source_url,
        provenance: top.chunk.provenance === 'OFFICIAL_KLE' || top.chunk.provenance === 'SYNTHETIC_DEMO'
          ? top.chunk.provenance
          : 'UPLOADED',
        excerpt: top.chunk.text.slice(0, 240),
        confidence: Number(Math.min(0.92, Math.max(MIN_RELEVANCE, 0.75 + top.score * 0.02)).toFixed(2))
      }],
      grounded: true
    };
  }

  return { answer: INSUFFICIENT, citations: [], grounded: false };
}

export function createCampusAssistantRunner(runtimeOptions: CampusGraphRuntimeOptions = {}) {
  const duplicateFn = runtimeOptions.findVectorDuplicates || findActiveTicketDuplicates;
  const complaintRunnerFn = runtimeOptions.complaintRunner || ((input: Parameters<typeof runComplaintGraph>[0]) =>
    runComplaintGraph(input, runtimeOptions.complaintRuntimeOptions));
  const knowledgeAnswerFn = runtimeOptions.knowledgeAnswerer || answerQuestion;

  async function classifyIntent(state: typeof CampusGraphState.State) {
    if (state.userRole === 'pending_staff') {
      return {
        intent: 'OUT_OF_SCOPE' as CampusIntent,
        route: 'fallback_node',
        error: 'Your account is pending administrator verification. Assistant actions are blocked until approved.'
      };
    }

    if (state.action === 'reset') {
      resetConversationState(state.userId, state.conversationId);
      return {
        intent: 'NEW_CONVERSATION' as CampusIntent,
        route: 'conversational_node',
        contextCleared: true,
        activeDraft: null
      };
    }

    const existingConv = getConversationState(state.userId, state.conversationId);
    const pending = existingConv?.pendingComplaint || null;

    if (state.action === 'confirm') {
      const usePendingCombined = Boolean(
        pending?.combinedText &&
        (state.message.trim().length < pending.combinedText.length || !isComplaintSignal(state.message))
      );
      const mergedText = usePendingCombined ? pending!.combinedText : state.message;
      return {
        intent: 'COMPLAINT' as CampusIntent,
        route: 'persist_and_notify_node',
        effectiveComplaintText: mergedText,
        locationId: state.locationId || pending?.locationId || ''
      };
    }

    const rawMsg = state.message.trim();
    if (!rawMsg || isEmptyOrPunctuationOnly(rawMsg)) {
      return {
        intent: 'UNCLEAR' as CampusIntent,
        route: 'conversational_node',
        activeDraft: pending
      };
    }

    if (isUnsupportedLanguage(rawMsg) && !isActiveEmergencyReport(rawMsg)) {
      return {
        intent: 'UNSUPPORTED_LANGUAGE' as CampusIntent,
        route: 'conversational_node',
        activeDraft: pending
      };
    }

    // Safety override takes highest precedence over pending clarification, cancel, or other intents
    if (isActiveEmergencyReport(rawMsg)) {
      const mixed = splitMixedClauses(rawMsg);
      if (mixed.isMixed) {
        return {
          intent: 'MIXED_INTENT' as CampusIntent,
          route: 'mixed_intent_node',
          effectiveKnowledgeText: mixed.knowledgeClause,
          effectiveComplaintText: mixed.complaintClause,
          activeDraft: pending
        };
      }
      return {
        intent: 'COMPLAINT' as CampusIntent,
        route: 'complaint_agent_node',
        effectiveComplaintText: rawMsg,
        activeDraft: pending
      };
    }

    if (isCancelCommand(rawMsg)) {
      return {
        intent: 'CANCEL_PENDING' as CampusIntent,
        route: 'conversational_node',
        activeDraft: pending
      };
    }

    if (isNewTopicOrResetCommand(rawMsg)) {
      return {
        intent: 'NEW_CONVERSATION' as CampusIntent,
        route: 'conversational_node',
        activeDraft: null
      };
    }

    // Check pure social message (greetings, thanks, goodbyes, acknowledgements)
    const { socialType, remainder } = stripSocialPrefix(rawMsg);
    if (socialType && isEmptyOrPunctuationOnly(remainder)) {
      // Special check: if user says "ok" / "yes" when a draft is waiting, never silently auto-submit
      return {
        intent: socialType as CampusIntent,
        route: 'conversational_node',
        activeDraft: pending
      };
    }

    const effectiveInput = remainder || rawMsg;

    // Check mixed intent (e.g., knowledge question + complaint in one message)
    const mixed = splitMixedClauses(effectiveInput);
    if (mixed.isMixed) {
      return {
        intent: 'MIXED_INTENT' as CampusIntent,
        route: 'mixed_intent_node',
        effectiveKnowledgeText: mixed.knowledgeClause,
        effectiveComplaintText: mixed.complaintClause,
        activeDraft: pending
      };
    }

    // Check active pending complaint follow-ups or corrections BEFORE classifying as generic query
    if (pending && pending.status !== 'NONE') {
      if (isLikelyClarificationReply(effectiveInput, pending)) {
        const merged = mergePendingWithFollowUp(pending, effectiveInput);
        return {
          intent: (hasCorrectionCue(effectiveInput) ? 'CORRECTION' : 'CLARIFICATION_REPLY') as CampusIntent,
          route: 'complaint_agent_node',
          effectiveComplaintText: merged.mergedText,
          locationId: state.locationId || merged.overrideLocationId || '',
          contextUpdated: true,
          activeDraft: pending
        };
      }
    }

    // Single-turn classification checks
    if (isClearlyOutOfScope(effectiveInput)) {
      return {
        intent: 'OUT_OF_SCOPE' as CampusIntent,
        route: 'conversational_node',
        activeDraft: pending
      };
    }

    const verifiedQa = await findVerifiedAdminQaMatch(effectiveInput, state.provenance).catch(() => null);
    if (verifiedQa) {
      return {
        intent: 'KNOWLEDGE_QUERY' as CampusIntent,
        route: 'knowledge_agent_node',
        effectiveKnowledgeText: effectiveInput,
        activeDraft: pending
      };
    }

    if (isComplaintSignal(effectiveInput)) {
      return {
        intent: 'COMPLAINT' as CampusIntent,
        route: 'complaint_agent_node',
        effectiveComplaintText: effectiveInput,
        activeDraft: pending
      };
    }

    if (isKnowledgeSignal(effectiveInput)) {
      return {
        intent: 'KNOWLEDGE_QUERY' as CampusIntent,
        route: 'knowledge_agent_node',
        effectiveKnowledgeText: effectiveInput,
        activeDraft: pending
      };
    }

    // Check direct campus location lookup (e.g., "GF_BOYS_TOILET" or "Boys Toilet Ground Floor")
    const directLoc = resolveLocationFromText(effectiveInput);
    if (directLoc.matchedLocation && effectiveInput.trim().split(/\s+/).length >= 2) {
      return {
        intent: 'KNOWLEDGE_QUERY' as CampusIntent,
        route: 'knowledge_agent_node',
        effectiveKnowledgeText: effectiveInput,
        activeDraft: pending
      };
    }

    // Try semantic intent classifier for remaining uncertain messages
    const normalizedTokenCount = normalizeCampusInformalText(effectiveInput).split(/\s+/).filter(Boolean).length;
    if (normalizedTokenCount >= 2 || runtimeOptions.intentClassifier) {
      const modelGuess = await classifyAmbiguousWithModel(
        effectiveInput,
        Boolean(pending),
        pending?.combinedText,
        runtimeOptions
      );
      if (modelGuess && modelGuess.confidence >= 0.72) {
        if (modelGuess.intent === 'COMPLAINT') {
          return {
            intent: 'COMPLAINT' as CampusIntent,
            route: 'complaint_agent_node',
            effectiveComplaintText: effectiveInput,
            activeDraft: pending
          };
        }
        if (modelGuess.intent === 'KNOWLEDGE_QUERY') {
          return {
            intent: 'KNOWLEDGE_QUERY' as CampusIntent,
            route: 'knowledge_agent_node',
            effectiveKnowledgeText: effectiveInput,
            activeDraft: pending
          };
        }
        if (modelGuess.intent === 'OUT_OF_SCOPE') {
          return {
            intent: 'OUT_OF_SCOPE' as CampusIntent,
            route: 'conversational_node',
            activeDraft: pending
          };
        }
      }
    }

    return {
      intent: 'UNCLEAR' as CampusIntent,
      route: 'conversational_node',
      activeDraft: pending
    };
  }

  async function runKnowledgeNode(question: string, state: typeof CampusGraphState.State) {
    try {
      const result = await knowledgeAnswerFn(
        { message: question, provenance: state.provenance, conversationId: state.conversationId },
        state.userRole
      );
      return {
        answer: result.answer || INSUFFICIENT,
        citations: result.citations || [],
        grounded: Boolean(result.grounded),
        degraded: false,
        recoveryReason: ''
      };
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Knowledge service unavailable.';
      const local = localKnowledgeFallback(question, state.provenance);
      if (local.grounded) {
        return {
          answer: `${local.answer}\n\n(Note: Full AI synthesis is temporarily unavailable; showing verified local campus records.)`,
          citations: local.citations,
          grounded: true,
          degraded: true,
          recoveryReason: reason
        };
      }
      const safeOutageAnswer = /not configured/i.test(reason)
        ? 'The AI knowledge model is not configured right now, and no exact local directory match was found for that question.'
        : 'The campus knowledge service is temporarily unavailable. I cannot verify an answer right now without official sources, so please try again shortly.';
      return {
        answer: safeOutageAnswer,
        citations: [] as Citation[],
        grounded: false,
        degraded: true,
        recoveryReason: reason
      };
    }
  }

  async function runComplaintReview(complaintText: string, state: typeof CampusGraphState.State) {
    const analysis = await analyzeComplaintNLPWithSemantics(
      complaintText,
      state.locationId || undefined,
      state.userId,
      state.userRole,
      runtimeOptions.semanticOptions
    );
    const matched = analysis.locationResolution.matchedLocation;
    const canonicalLocationId = state.locationId || matched?.locationId;
    const location = db.getCollection<any>('locations').find(item => item.locationId === canonicalLocationId);
    const outage = /\b(power outage|blackout|campus wi.?fi down|network outage|internet down)\b/i.test(complaintText);
    const hardCandidates = db.getCollection<TicketRecord>('tickets').filter(ticket => {
      if (!activeStatus(ticket.status) || !canonicalLocationId) return false;
      if (ticket.location_id === canonicalLocationId) return true;
      if (!outage || !location?.buildingId) return false;
      const ticketLocation = db.getCollection<any>('locations').find(item => item.locationId === ticket.location_id);
      return ticketLocation?.buildingId === location.buildingId;
    });

    let vectorMatches: Array<{ ticketId: string; similarity: number }> = [];
    try { vectorMatches = await duplicateFn(complaintText, hardCandidates, 0.82); }
    catch { /* Deterministic lexical duplicate check remains active if vector search fails. */ }
    const vectorScores = new Map(vectorMatches.map(match => [match.ticketId, match.similarity]));
    const duplicates: DuplicateCard[] = hardCandidates.flatMap(ticket => {
      const score = vectorScores.get(ticket.ticket_id);
      const lexical = analysis.potentialDuplicates.find(candidate => candidate.ticketId === ticket.ticket_id)?.similarityScore;
      if (score === undefined && (lexical || 0) < 80) return [];
      return [{
        ticketId: ticket.ticket_id, title: ticket.title, status: ticket.status,
        locationSnapshot: ticket.location_snapshot, resolutionNotes: ticket.resolution_notes,
        similarity: score === undefined ? lexical : Math.round(score * 100)
      }];
    }).sort((a, b) => (b.similarity || 0) - (a.similarity || 0)).slice(0, 5);

    const locationOptions = (analysis.locationResolution.candidates.length
      ? analysis.locationResolution.candidates
      : !matched && !analysis.isEmergency
        ? db.getCollection<any>('locations').filter(item => item.status !== 'inactive' && item.status !== 'retired').slice(0, 18)
        : [])
      .map(item => ({ locationId: item.locationId, displayName: item.displayName, floorId: item.floorId }));

    if (analysis.isEmergency) {
      const workflowResult = await complaintRunnerFn({
        text: complaintText,
        userId: state.userId,
        userRole: state.userRole,
        locationId: canonicalLocationId,
        forceSeparate: true,
        threadId: state.conversationId,
        submissionId: state.submissionId || undefined
      });
      const { state: _internalState, ...ticketResult } = workflowResult;
      clearPendingComplaint(state.userId, state.conversationId);
      upsertConversationState(state.userId, state.conversationId, cur => ({
        ...cur,
        lastIntent: state.intent,
        lastCreatedTicketId: ticketResult.createdTicketId || cur.lastCreatedTicketId,
        pendingComplaint: null
      }));
      return {
        analysis,
        duplicates,
        locationOptions,
        ticketResult,
        requiresComplaintForm: true,
        requiresClarification: false,
        needsHumanApproval: true,
        activeDraft: null as PendingComplaintState | null,
        error: ''
      };
    }

    const draft = buildPendingDraftSnapshot(
      complaintText,
      analysis,
      duplicates,
      locationOptions,
      state.activeDraft?.draftId
    );
    upsertConversationState(state.userId, state.conversationId, cur => ({
      ...cur,
      lastIntent: state.intent,
      pendingComplaint: draft
    }));

    const clarificationMessage = analysis.deviceVerification.status === 'DEVICE_NOT_FOUND'
      ? analysis.deviceVerification.message
      : analysis.locationResolution.isAmbiguous
        ? analysis.locationResolution.clarificationQuestion || 'Choose the canonical campus location.'
        : !matched
          ? 'Which campus room or area has this issue? Select a location below or reply with the room name.'
          : analysis.missingFields.includes('issue_details')
            ? `What specific problem or equipment issue is occurring in ${matched.displayName}?`
            : '';

    return {
      analysis,
      duplicates,
      locationOptions,
      ticketResult: null,
      requiresComplaintForm: true,
      requiresClarification: Boolean(analysis.needsClarification || !matched),
      needsHumanApproval: false,
      activeDraft: draft,
      error: clarificationMessage
    };
  }

  async function conversationalNode(state: typeof CampusGraphState.State) {
    const existing = getConversationState(state.userId, state.conversationId);
    const pending = existing?.pendingComplaint || null;

    if (state.intent === 'CANCEL_PENDING') {
      clearPendingComplaint(state.userId, state.conversationId);
      return {
        answer: pending
          ? 'Cancelled your pending complaint draft. Nothing was submitted and no ticket was created. Let me know whenever you want to ask a question or start a new report.'
          : 'Okay, no report is active and nothing was submitted. How else can I help you with KLE Campus?',
        citations: [] as Citation[],
        grounded: false,
        requiresComplaintForm: false,
        requiresClarification: false,
        needsHumanApproval: false,
        contextCleared: true,
        activeDraft: null
      };
    }

    if (state.intent === 'NEW_CONVERSATION') {
      resetConversationState(state.userId, state.conversationId);
      return {
        answer: 'Started a fresh conversation. Ask about campus facilities, timetables, or rules — or describe a maintenance issue to report.',
        citations: [] as Citation[],
        grounded: false,
        requiresComplaintForm: false,
        requiresClarification: false,
        needsHumanApproval: false,
        contextCleared: true,
        activeDraft: null
      };
    }

    if (state.intent === 'GREETING') {
      const pendingNote = pending
        ? ` You also have an unsubmitted draft report${pending.locationDisplayName ? ` for ${pending.locationDisplayName}` : ''} — you can reply to update it, click Confirm & Submit, or say "cancel".`
        : '';
      return {
        answer: `Hello! I'm the KLE Campus Assistant. You can ask me about campus facilities, rules, schedules, and locations, or report a maintenance or IT issue.${pendingNote}`,
        citations: [] as Citation[],
        grounded: false,
        requiresComplaintForm: false,
        requiresClarification: false,
        needsHumanApproval: false,
        activeDraft: pending
      };
    }

    if (state.intent === 'THANKS') {
      const ticketNote = existing?.lastCreatedTicketId
        ? ` Ticket ${existing.lastCreatedTicketId} remains tracked under My Tickets.`
        : '';
      return {
        answer: `You're welcome!${ticketNote} Let me know if you need anything else around campus.`,
        citations: [] as Citation[],
        grounded: false,
        requiresComplaintForm: false,
        requiresClarification: false,
        needsHumanApproval: false,
        activeDraft: pending
      };
    }

    if (state.intent === 'GOODBYE') {
      const draftNote = pending
        ? ' Note: Your current complaint draft has not been submitted yet, so no ticket was created.'
        : '';
      return {
        answer: `Goodbye! Have a great day on campus.${draftNote}`,
        citations: [] as Citation[],
        grounded: false,
        requiresComplaintForm: false,
        requiresClarification: false,
        needsHumanApproval: false,
        activeDraft: pending
      };
    }

    if (state.intent === 'ACKNOWLEDGEMENT') {
      if (pending) {
        const msg = pending.status === 'READY_TO_CONFIRM'
          ? `Got it. Your draft report${pending.locationDisplayName ? ` for ${pending.locationDisplayName}` : ''} has not been submitted yet — click "Confirm & Submit" on the card to create the ticket, or say "cancel" to discard it.`
          : `Got it. Whenever you're ready, share the missing details${pending.awaitingFields.includes('location') ? ' (such as the room or location)' : ''} or say "cancel" to discard the draft.`;
        return {
          answer: msg,
          citations: [] as Citation[],
          grounded: false,
          requiresComplaintForm: false,
          requiresClarification: false,
          needsHumanApproval: false,
          activeDraft: pending
        };
      }
      return {
        answer: 'Got it! Let me know if you have a campus question or need to report an issue.',
        citations: [] as Citation[],
        grounded: false,
        requiresComplaintForm: false,
        requiresClarification: false,
        needsHumanApproval: false,
        activeDraft: null
      };
    }

    if (state.intent === 'UNSUPPORTED_LANGUAGE') {
      return {
        answer: 'I currently support English only for official campus knowledge lookups and maintenance reporting. Please rephrase your question or issue in English (for example: "What are the library rules?" or "The projector in MB106 is not working"). No ticket was created.',
        citations: [] as Citation[],
        grounded: false,
        requiresComplaintForm: false,
        requiresClarification: true,
        needsHumanApproval: false,
        activeDraft: pending
      };
    }

    if (state.intent === 'OUT_OF_SCOPE') {
      return {
        answer: 'That request is outside KLE Campus Operations scope. I can help with official KLE campus rules, timings, facilities, schedules, and campus IT or maintenance issue reporting. No ticket was created.',
        citations: [] as Citation[],
        grounded: false,
        requiresComplaintForm: false,
        requiresClarification: false,
        needsHumanApproval: false,
        activeDraft: pending
      };
    }

    // UNCLEAR fallback — never turns random or ambiguous short input into a complaint form
    return {
      answer: 'I want to make sure I help with the right thing. Are you asking a campus knowledge question (such as library rules, timetables, or room facilities) or reporting a maintenance/IT issue? If reporting an issue, please mention what is wrong and the room or area.',
      citations: [] as Citation[],
      grounded: false,
      requiresComplaintForm: false,
      requiresClarification: true,
      needsHumanApproval: false,
      activeDraft: pending
    };
  }

  async function persistComplaint(state: typeof CampusGraphState.State) {
    if (!state.confirmed) {
      return {
        error: 'Confirm the complaint review card before submitting.',
        requiresComplaintForm: true,
        requiresClarification: true,
        needsHumanApproval: false
      };
    }
    const conv = getConversationState(state.userId, state.conversationId);
    const subKey = state.submissionId?.trim();
    if (subKey && conv?.submittedByKey?.[subKey]) {
      const cached = conv.submittedByKey[subKey];
      return {
        ticketResult: cached,
        duplicates: [],
        analysis: cached.analysis,
        requiresComplaintForm: true,
        requiresClarification: false,
        needsHumanApproval: Boolean(cached.createdTicketId),
        activeDraft: null
      };
    }

    try {
      const workflowResult = await complaintRunnerFn({
        text: state.effectiveComplaintText || state.message,
        userId: state.userId,
        userRole: state.userRole,
        locationId: state.locationId || undefined,
        forceSeparate: state.forceSeparate,
        threadId: state.conversationId,
        submissionId: subKey || undefined
      });
      const { state: _internalState, ...ticketResult } = workflowResult;
      const duplicates: DuplicateCard[] = ticketResult.analysis?.potentialDuplicates?.map((item: any) => ({
        ticketId: item.ticketId, title: item.title, status: item.status,
        locationSnapshot: item.locationSnapshot, resolutionNotes: item.previousResolution,
        similarity: item.similarityScore
      })) || [];

      if (ticketResult.createdTicketId) {
        upsertConversationState(state.userId, state.conversationId, cur => ({
          ...cur,
          lastCreatedTicketId: ticketResult.createdTicketId,
          pendingComplaint: null,
          submittedByKey: subKey
            ? { ...cur.submittedByKey, [subKey]: ticketResult }
            : cur.submittedByKey
        }));
        return {
          ticketResult,
          duplicates,
          analysis: ticketResult.analysis,
          requiresComplaintForm: true,
          requiresClarification: false,
          needsHumanApproval: true,
          activeDraft: null,
          error: ''
        };
      }

      // Blocked due to DUPLICATE_REVIEW, DEVICE_NOT_FOUND, or CLARIFICATION_REQUIRED
      const updatedPending = conv?.pendingComplaint
        ? {
            ...conv.pendingComplaint,
            status: (ticketResult.status === 'DUPLICATE_REVIEW'
              ? 'DUPLICATE_REVIEW'
              : ticketResult.status === 'DEVICE_NOT_FOUND'
                ? 'DEVICE_NOT_FOUND'
                : 'AWAITING_CLARIFICATION') as PendingComplaintState['status'],
            updatedAt: new Date().toISOString()
          }
        : null;
      if (updatedPending) {
        upsertConversationState(state.userId, state.conversationId, cur => ({
          ...cur,
          pendingComplaint: updatedPending
        }));
      }
      return {
        ticketResult,
        duplicates,
        analysis: ticketResult.analysis,
        requiresComplaintForm: true,
        requiresClarification: ticketResult.status === 'CLARIFICATION_REQUIRED' || ticketResult.status === 'DEVICE_NOT_FOUND',
        needsHumanApproval: false,
        activeDraft: updatedPending,
        error: ticketResult.recommendation || ''
      };
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Database persistence error.';
      return {
        ticketResult: null,
        duplicates: [],
        error: 'Could not save the complaint right now due to a server persistence error. Your draft is preserved — please retry shortly.',
        requiresComplaintForm: true,
        requiresClarification: false,
        needsHumanApproval: false,
        degraded: true,
        recoveryReason: reason
      };
    }
  }

  const campusGraph = new StateGraph(CampusGraphState)
    .addNode('scope_and_intent_node', classifyIntent)
    .addNode('conversational_node', conversationalNode)
    .addNode('knowledge_agent_node', async state => {
      const qResult = await runKnowledgeNode(state.effectiveKnowledgeText || state.message, state);
      const intent: CampusIntent = qResult.grounded || qResult.degraded ? 'KNOWLEDGE_QUERY' : 'OUT_OF_SCOPE';
      return {
        intent,
        answer: qResult.answer,
        citations: qResult.citations,
        grounded: qResult.grounded,
        degraded: qResult.degraded,
        recoveryReason: qResult.recoveryReason,
        requiresComplaintForm: false,
        requiresClarification: false,
        needsHumanApproval: false
      };
    })
    .addNode('complaint_agent_node', async state => {
      const review = await runComplaintReview(state.effectiveComplaintText || state.message, state);
      const nextIntent: CampusIntent = review.ticketResult?.createdTicketId
        ? 'COMPLAINT'
        : state.intent === 'CORRECTION' || state.intent === 'CLARIFICATION_REPLY'
          ? state.intent
          : (review.analysis.locationResolution.isAmbiguous || !review.analysis.locationResolution.matchedLocation
              ? 'AMBIGUOUS'
              : 'COMPLAINT');
      return {
        intent: nextIntent,
        analysis: review.analysis,
        duplicates: review.duplicates,
        locationOptions: review.locationOptions,
        ticketResult: review.ticketResult,
        error: review.error,
        requiresComplaintForm: review.requiresComplaintForm,
        requiresClarification: review.requiresClarification,
        needsHumanApproval: review.needsHumanApproval,
        activeDraft: review.activeDraft
      };
    })
    .addNode('mixed_intent_node', async state => {
      const [knowledge, complaint] = await Promise.all([
        runKnowledgeNode(state.effectiveKnowledgeText || state.message, state),
        runComplaintReview(state.effectiveComplaintText || state.message, state)
      ]);
      return {
        intent: 'MIXED_INTENT' as CampusIntent,
        answer: knowledge.answer,
        citations: knowledge.citations,
        grounded: knowledge.grounded,
        degraded: knowledge.degraded,
        recoveryReason: knowledge.recoveryReason,
        analysis: complaint.analysis,
        duplicates: complaint.duplicates,
        locationOptions: complaint.locationOptions,
        ticketResult: complaint.ticketResult,
        error: complaint.error,
        requiresComplaintForm: true,
        requiresClarification: complaint.requiresClarification,
        needsHumanApproval: complaint.needsHumanApproval,
        activeDraft: complaint.activeDraft
      };
    })
    .addNode('persist_and_notify_node', persistComplaint)
    .addNode('fallback_node', async state => ({
      intent: 'OUT_OF_SCOPE' as CampusIntent,
      answer: state.error || INSUFFICIENT,
      citations: [] as Citation[],
      grounded: false,
      requiresComplaintForm: false,
      requiresClarification: false,
      needsHumanApproval: false
    }))
    .addEdge(START, 'scope_and_intent_node')
    .addConditionalEdges('scope_and_intent_node', state => state.route, {
      conversational_node: 'conversational_node',
      knowledge_agent_node: 'knowledge_agent_node',
      complaint_agent_node: 'complaint_agent_node',
      mixed_intent_node: 'mixed_intent_node',
      persist_and_notify_node: 'persist_and_notify_node',
      fallback_node: 'fallback_node'
    })
    .addEdge('conversational_node', END)
    .addEdge('knowledge_agent_node', END)
    .addEdge('complaint_agent_node', END)
    .addEdge('mixed_intent_node', END)
    .addEdge('persist_and_notify_node', END)
    .addEdge('fallback_node', END)
    .compile();

  return async function invokeCampusGraph(input: CampusGraphInput) {
    const traceId = randomUUID();
    const conversationId = input.conversationId || randomUUID();
    const result = await campusGraph.invoke({
      message: input.message,
      effectiveComplaintText: input.message,
      effectiveKnowledgeText: input.message,
      userId: input.userId,
      userRole: input.userRole,
      conversationId,
      provenance: input.provenance || 'ALL',
      action: input.action || 'prepare',
      locationId: input.locationId || '',
      forceSeparate: input.forceSeparate === true,
      confirmed: input.confirmed === true,
      submissionId: input.submissionId || '',
      intent: 'UNCLEAR',
      route: 'conversational_node',
      answer: '',
      citations: [],
      grounded: false,
      analysis: undefined,
      duplicates: [],
      locationOptions: [],
      ticketResult: null,
      error: '',
      requiresComplaintForm: false,
      requiresClarification: false,
      needsHumanApproval: false,
      contextUpdated: false,
      contextCleared: false,
      activeDraft: null,
      degraded: false,
      recoveryReason: ''
    }, {
      runId: traceId,
      runName: 'CampusAssistantGraph',
      tags: ['campus-operations-assistant', `role:${input.userRole}`],
      metadata: {
        userRole: input.userRole,
        action: input.action || 'prepare',
        langSmithEnabled: isLangSmithTracingEnabled()
      }
    });

    if (input.action !== 'reset' && input.userRole !== 'pending_staff') {
      upsertConversationState(input.userId, conversationId, cur => ({
        ...cur,
        lastIntent: result.intent,
        lastRoute: result.route,
        turns: [
          ...cur.turns,
          { role: 'user', text: input.message.slice(0, 500), intent: result.intent, timestamp: new Date().toISOString() },
          { role: 'assistant', text: (result.answer || result.error || '').slice(0, 500), intent: result.intent, timestamp: new Date().toISOString() }
        ]
      }));
    }

    return {
      traceId: result.ticketResult?.traceId || (isLangSmithTracingEnabled() ? traceId : undefined),
      conversationId,
      intent: result.intent,
      route: result.route,
      answer: result.answer,
      citations: result.citations,
      grounded: result.grounded,
      analysis: result.analysis,
      duplicates: result.duplicates,
      locationOptions: result.locationOptions,
      ticketResult: result.ticketResult,
      error: result.error,
      requiresComplaintForm: result.requiresComplaintForm,
      requiresClarification: result.requiresClarification,
      needsHumanApproval: result.needsHumanApproval,
      contextUpdated: result.contextUpdated,
      contextCleared: result.contextCleared,
      activeDraft: result.activeDraft,
      ...(result.degraded ? { degraded: true, recoveryReason: result.recoveryReason } : {})
    };
  };
}

const defaultCampusRunner = createCampusAssistantRunner();

export async function runCampusGraph(input: CampusGraphInput, runtimeOptions?: CampusGraphRuntimeOptions) {
  if (runtimeOptions) {
    return createCampusAssistantRunner(runtimeOptions)(input);
  }
  return defaultCampusRunner(input);
}
