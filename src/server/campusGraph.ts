import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { randomUUID } from 'node:crypto';
import { db, type TicketRecord } from './db.js';
import {
  answerQuestion, findActiveTicketDuplicates, findVerifiedAdminQaMatch,
  type Citation, type ProvenanceScope
} from './agenticRag.js';
import { analyzeComplaintNLPWithSemantics, type ComplaintAnalysisResult } from './nlp.js';
import { isLangSmithTracingEnabled, runComplaintGraph } from './complaintGraph.js';

export type CampusIntent = 'KNOWLEDGE_QUERY' | 'COMPLAINT' | 'AMBIGUOUS' | 'OUT_OF_SCOPE';
type AssistantAction = 'prepare' | 'confirm';

type CampusGraphInput = {
  message: string;
  userId: string;
  userRole: string;
  conversationId?: string;
  provenance?: ProvenanceScope;
  action?: AssistantAction;
  locationId?: string;
  forceSeparate?: boolean;
  confirmed?: boolean;
};

type DuplicateCard = {
  ticketId: string;
  title: string;
  status: string;
  locationSnapshot: string;
  resolutionNotes?: string;
  similarity?: number;
};

const CampusGraphState = Annotation.Root({
  message: Annotation<string>(),
  userId: Annotation<string>(),
  userRole: Annotation<string>(),
  conversationId: Annotation<string>(),
  provenance: Annotation<ProvenanceScope>(),
  action: Annotation<AssistantAction>(),
  locationId: Annotation<string>(),
  forceSeparate: Annotation<boolean>(),
  confirmed: Annotation<boolean>(),
  intent: Annotation<CampusIntent>(),
  route: Annotation<string>(),
  answer: Annotation<string>(),
  citations: Annotation<Citation[]>(),
  grounded: Annotation<boolean>(),
  analysis: Annotation<ComplaintAnalysisResult | undefined>(),
  duplicates: Annotation<DuplicateCard[]>(),
  locationOptions: Annotation<Array<{ locationId: string; displayName: string; floorId: string }>>(),
  ticketResult: Annotation<any>(),
  error: Annotation<string>()
});

function isComplaint(text: string): boolean {
  const trimmed = text.trim();
  if (/^(how do i|how to|what is the|where is|when does|can you explain|tell me about)\b/i.test(trimmed)) {
    return false;
  }
  return /\b(broken|not working|doesn.?t work|won.?t work|won.?t turn on|not turning on|no image|no signal|not cooling|failed|leaking|leak|dripping|jammed|damaged|sparking|smoke|fire|burning|short circuit|outage|power cut|blackout|disconnecting|wi.?fi (?:is )?down|network (?:is )?down|repair|fault|faulty|flickering|malfunction|clogged|overflowing|report (?:an? )?(?:issue|problem)|need (?:to )?fix|issue in|problem in)\b/i.test(trimmed);
}
function isClearlyOutOfScope(text: string): boolean {
  return /\b(write (?:me )?a poem|capital of|weather in|stock price|movie review|recipe for|tell me a joke)\b/i.test(text);
}
function activeStatus(status: string): boolean {
  return ['PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS', 'WORK_SUBMITTED', 'REOPENED_DISPUTED'].includes(status);
}

async function classifyIntent(state: typeof CampusGraphState.State) {
  if (state.action === 'confirm') return { intent: 'COMPLAINT' as CampusIntent };
  if (state.message.trim().length < 3) return { intent: 'AMBIGUOUS' as CampusIntent };
  const verifiedQa = await findVerifiedAdminQaMatch(state.message, state.provenance).catch(() => null);
  if (verifiedQa) return { intent: 'KNOWLEDGE_QUERY' as CampusIntent };
  if (isClearlyOutOfScope(state.message)) return { intent: 'OUT_OF_SCOPE' as CampusIntent };
  return { intent: isComplaint(state.message) ? 'COMPLAINT' as CampusIntent : 'KNOWLEDGE_QUERY' as CampusIntent };
}

function routeToAgent(state: typeof CampusGraphState.State) {
  if (state.action === 'confirm' && state.intent === 'COMPLAINT') return { route: 'persist_and_notify_node' };
  if (state.intent === 'COMPLAINT' || state.intent === 'AMBIGUOUS') return { route: 'complaint_agent_node' };
  if (state.intent === 'OUT_OF_SCOPE') return { route: 'fallback_node' };
  return { route: 'knowledge_agent_node' };
}

async function reviewComplaint(state: typeof CampusGraphState.State) {
  const analysis = await analyzeComplaintNLPWithSemantics(
    state.message, state.locationId || undefined, state.userId, state.userRole
  );
  const matched = analysis.locationResolution.matchedLocation;
  const canonicalLocationId = state.locationId || matched?.locationId;
  const location = db.getCollection<any>('locations').find(item => item.locationId === canonicalLocationId);
  const outage = /\b(power outage|blackout|campus wi.?fi down|network outage|internet down)\b/i.test(state.message);
  const hardCandidates = db.getCollection<TicketRecord>('tickets').filter(ticket => {
    if (!activeStatus(ticket.status) || !canonicalLocationId) return false;
    if (ticket.location_id === canonicalLocationId) return true;
    if (!outage || !location?.buildingId) return false;
    const ticketLocation = db.getCollection<any>('locations').find(item => item.locationId === ticket.location_id);
    return ticketLocation?.buildingId === location.buildingId;
  });

  let vectorMatches: Array<{ ticketId: string; similarity: number }> = [];
  try { vectorMatches = await findActiveTicketDuplicates(state.message, hardCandidates, 0.82); }
  catch { /* Legacy ticket rows can still be reviewed using the deterministic scorer. */ }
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
    : !matched && !analysis.isEmergency ? db.getCollection<any>('locations').filter(item => item.status !== 'inactive' && item.status !== 'retired').slice(0, 18) : [])
    .map(item => ({ locationId: item.locationId, displayName: item.displayName, floorId: item.floorId }));

  if (analysis.isEmergency) {
    const workflowResult = await runComplaintGraph({
      text: state.message,
      userId: state.userId,
      userRole: state.userRole,
      locationId: canonicalLocationId,
      forceSeparate: true,
      threadId: state.conversationId
    });
    const { state: _internalState, ...ticketResult } = workflowResult;
    return { analysis, duplicates, locationOptions, ticketResult, intent: 'COMPLAINT' as CampusIntent };
  }
  return {
    analysis, duplicates, locationOptions,
    intent: analysis.locationResolution.isAmbiguous || !matched
      ? 'AMBIGUOUS' as CampusIntent : 'COMPLAINT' as CampusIntent
  };
}

async function persistComplaint(state: typeof CampusGraphState.State) {
  if (!state.confirmed) return { error: 'Confirm the complaint review card before submitting.' };
  const workflowResult = await runComplaintGraph({
    text: state.message,
    userId: state.userId,
    userRole: state.userRole,
    locationId: state.locationId || undefined,
    forceSeparate: state.forceSeparate,
    threadId: state.conversationId
  });
  const { state: _internalState, ...ticketResult } = workflowResult;
  const duplicates: DuplicateCard[] = ticketResult.analysis?.potentialDuplicates?.map((item: any) => ({
    ticketId: item.ticketId, title: item.title, status: item.status,
    locationSnapshot: item.locationSnapshot, resolutionNotes: item.previousResolution,
    similarity: item.similarityScore
  })) || [];
  return { ticketResult, duplicates, analysis: ticketResult.analysis };
}

const campusGraph = new StateGraph(CampusGraphState)
  .addNode('scope_and_intent_node', classifyIntent)
  .addNode('supervisor_router_node', routeToAgent)
  .addNode('knowledge_agent_node', async state => {
    const result = await answerQuestion({
      message: state.message, provenance: state.provenance, conversationId: state.conversationId
    }, state.userRole);
    return {
      intent: result.grounded ? 'KNOWLEDGE_QUERY' as CampusIntent : 'OUT_OF_SCOPE' as CampusIntent,
      answer: result.answer, citations: result.citations, grounded: result.grounded
    };
  })
  .addNode('complaint_agent_node', reviewComplaint)
  .addNode('user_review_node', async state => ({
    error: state.analysis?.locationResolution.isAmbiguous
      ? state.analysis.locationResolution.clarificationQuestion || 'Choose the canonical campus location.'
      : !state.analysis?.locationResolution.matchedLocation && !state.analysis?.isEmergency
        ? 'Select a campus location before submitting this issue.'
        : ''
  }))
  .addNode('persist_and_notify_node', persistComplaint)
  .addNode('fallback_node', async () => ({
    intent: 'OUT_OF_SCOPE' as CampusIntent,
    answer: 'Not sufficient official information found in the campus knowledge base.',
    citations: [], grounded: false
  }))
  .addEdge(START, 'scope_and_intent_node')
  .addEdge('scope_and_intent_node', 'supervisor_router_node')
  .addConditionalEdges('supervisor_router_node', state => state.route, {
    knowledge_agent_node: 'knowledge_agent_node',
    complaint_agent_node: 'complaint_agent_node',
    persist_and_notify_node: 'persist_and_notify_node',
    fallback_node: 'fallback_node'
  })
  .addEdge('knowledge_agent_node', END)
  .addEdge('complaint_agent_node', 'user_review_node')
  .addEdge('user_review_node', END)
  .addEdge('persist_and_notify_node', END)
  .addEdge('fallback_node', END)
  .compile();

export async function runCampusGraph(input: CampusGraphInput) {
  const traceId = randomUUID();
  const result = await campusGraph.invoke({
    message: input.message,
    userId: input.userId,
    userRole: input.userRole,
    conversationId: input.conversationId || randomUUID(),
    provenance: input.provenance || 'ALL',
    action: input.action || 'prepare',
    locationId: input.locationId || '',
    forceSeparate: input.forceSeparate === true,
    confirmed: input.confirmed === true,
    intent: 'AMBIGUOUS',
    route: 'fallback_node',
    answer: '',
    citations: [],
    grounded: false,
    analysis: undefined,
    duplicates: [],
    locationOptions: [],
    ticketResult: null,
    error: ''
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
  return {
    traceId: result.ticketResult?.traceId || (isLangSmithTracingEnabled() ? traceId : undefined),
    intent: result.intent,
    answer: result.answer,
    citations: result.citations,
    grounded: result.grounded,
    analysis: result.analysis,
    duplicates: result.duplicates,
    locationOptions: result.locationOptions,
    ticketResult: result.ticketResult,
    error: result.error
  };
}
