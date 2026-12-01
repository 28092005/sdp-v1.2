import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { RunnableLambda, type RunnableConfig } from '@langchain/core/runnables';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { db, type AssetRecord, type LocationRecord, type MaintenanceLogRecord, type StaffRecord, type TicketRecord } from './db.js';
import {
  analyzeComplaintNLP,
  analyzeComplaintNLPWithSemantics,
  type ClassificationDiagnostic,
  type ClassificationSource,
  type ComplaintAnalysisResult,
  type SemanticClassificationOptions
} from './nlp.js';
import { findActiveTicketDuplicates, indexActiveTicket } from './agenticRag.js';
import { ragPipeline } from './rag.js';
import { agentOrchestrator, type AgentExecutionResponse } from './agents.js';

export const ACTIVE_TICKET_STATUSES = new Set([
  'PENDING_APPROVAL',
  'ASSIGNED',
  'IN_PROGRESS',
  'WORK_SUBMITTED',
  'REOPENED_DISPUTED'
]);

const DUPLICATE_LOOKBACK_DAYS = 90;

export const ComplaintInputSchema = z.object({
  text: z.string().trim().min(1).max(4000),
  userId: z.string().trim().min(1),
  userRole: z.string().trim().min(1),
  locationId: z.string().trim().optional(),
  forceSeparate: z.boolean().optional(),
  threadId: z.string().trim().optional(),
  requestId: z.string().trim().optional(),
  submissionId: z.string().trim().max(120).optional()
});

export type DuplicateCandidateRecord = {
  ticketId: string;
  ticket_id: string;
  title: string;
  status: string;
  locationSnapshot: string;
  location_snapshot: string;
  previousResolution?: string;
  resolution_notes?: string;
  resolutionNotes?: string;
  created_at: string;
  similarityReason: string;
  similarity: number;
  similarityScore: number;
  recommendedAction: 'FOLLOW_EXISTING' | 'REVIEW_SEPARATE';
};

export type ValidatedLocationState = {
  location_id?: string;
  display_name?: string;
  building_id?: string;
  floor_id?: string;
  verified: boolean;
  is_ambiguous: boolean;
  clarification_question?: string;
  confidence: number;
};

export type ComplaintEvidenceItem = {
  title: string;
  source: string;
  excerpt: string;
};

export type NotificationDispatcher = (params: {
  ticket: TicketRecord;
  isEmergency: boolean;
  locationDisplayName: string;
  approvalRequestId: string;
}) => Promise<void>;

export type ComplaintGraphRuntimeOptions = {
  semanticOptions?: SemanticClassificationOptions;
  notificationDispatcher?: NotificationDispatcher;
  findVectorDuplicates?: (
    text: string,
    candidates: TicketRecord[],
    threshold?: number
  ) => Promise<Array<{ ticketId: string; similarity: number }>>;
  indexTicketVector?: (
    ticketId: string,
    text: string,
    locationId: string,
    buildingId?: string
  ) => Promise<void>;
  callbacks?: RunnableConfig['callbacks'];
};

export function isLangSmithTracingEnabled(): boolean {
  const flag = process.env.LANGCHAIN_TRACING_V2 === 'true' || process.env.LANGSMITH_TRACING === 'true';
  const apiKey = Boolean(process.env.LANGCHAIN_API_KEY || process.env.LANGSMITH_API_KEY);
  return flag && apiKey;
}

function redactForTrace(text: string): string {
  return text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    .replace(/\b\d{10}\b/g, '[redacted-phone]');
}

const ComplaintGraphAnnotation = Annotation.Root({
  request_id: Annotation<string>(),
  user_id: Annotation<string>(),
  user_role: Annotation<string>(),
  thread_id: Annotation<string>(),
  original_text: Annotation<string>(),
  normalized_text: Annotation<string>(),
  location_override_id: Annotation<string>(),
  force_separate: Annotation<boolean>(),
  submission_id: Annotation<string | undefined>(),

  intent: Annotation<'COMPLAINT' | 'AMBIGUOUS' | 'OUT_OF_SCOPE'>(),
  category: Annotation<string>(),
  subcategory: Annotation<string>(),
  summary: Annotation<string>(),
  location: Annotation<ValidatedLocationState>(),
  asset_id: Annotation<string | undefined>(),
  urgency: Annotation<'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'>(),
  priority: Annotation<'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'>(),
  safety_indicators: Annotation<string[]>(),
  is_emergency: Annotation<boolean>(),
  confidence: Annotation<number>(),
  missing_fields: Annotation<string[]>(),
  needs_clarification: Annotation<boolean>(),

  duplicate_candidates: Annotation<DuplicateCandidateRecord[]>(),
  duplicate_of: Annotation<string | undefined>(),
  route: Annotation<string>(),
  agent_name: Annotation<string>(),
  ticket_id: Annotation<string | undefined>(),
  approval_request_id: Annotation<string | undefined>(),
  approval_status: Annotation<'PENDING' | 'APPROVED' | 'REJECTED' | 'BLOCKED' | 'NOT_REQUIRED'>(),
  processing_status: Annotation<AgentExecutionResponse['status'] | 'INITIALIZED' | 'FAILED'>(),
  retrieved_evidence: Annotation<ComplaintEvidenceItem[]>(),
  retrieved_sop: Annotation<string | undefined>(),

  classification_source: Annotation<ClassificationSource>(),
  classification_diagnostic: Annotation<ClassificationDiagnostic>(),
  analysis: Annotation<ComplaintAnalysisResult | undefined>(),
  assigned_staff: Annotation<StaffRecord | null>(),
  similar_tickets: Annotation<TicketRecord[]>(),
  maintenance_history: Annotation<MaintenanceLogRecord[]>(),
  recommendation: Annotation<string>(),
  proposed_tools: Annotation<Array<{ toolName: string; parameters: any; requiresApproval: boolean }>>(),
  created_ticket: Annotation<TicketRecord | undefined>(),

  notification_status: Annotation<'SENT' | 'PARTIAL' | 'FAILED' | 'SKIPPED'>(),
  notification_error: Annotation<string | undefined>(),
  trace_id: Annotation<string>(),
  permission_ok: Annotation<boolean>(),
  blocked: Annotation<boolean>(),
  error: Annotation<string>()
});

export type ComplaintWorkflowState = typeof ComplaintGraphAnnotation.State;

function categoriesCompatible(a: string, b: string): boolean {
  const normA = a.toLowerCase().trim();
  const normB = b.toLowerCase().trim();
  if (!normA || !normB) return true;
  if (normA === normB) return true;
  if (normA === 'general campus operations' || normB === 'general campus operations') return true;
  const elecGroup = new Set(['electrical', 'electrical safety & hazard', 'hvac & cooling']);
  if (elecGroup.has(normA) && elecGroup.has(normB)) return true;
  return false;
}

async function defaultNotificationDispatcher(params: {
  ticket: TicketRecord;
  isEmergency: boolean;
  locationDisplayName: string;
  approvalRequestId: string;
}): Promise<void> {
  await db.refreshCollection('users');
  const admins = db.getCollection<any>('users').filter(user => user.role === 'admin');
  for (const admin of admins) {
    agentOrchestrator.tools.send_notification(
      admin.id,
      params.isEmergency
        ? `EMERGENCY ESCALATION (${params.ticket.ticket_id}) at ${params.locationDisplayName}: ${params.ticket.summary || params.ticket.title}. Immediate review required.`
        : `New complaint ticket ${params.ticket.ticket_id} (${params.ticket.category} · ${params.ticket.priority}) at ${params.locationDisplayName} is awaiting approval (${params.approvalRequestId}).`,
      params.isEmergency ? 'Critical Safety Hazard Escalated' : 'New Ticket Awaiting Approval',
      'APPROVAL_REQUIRED',
      params.ticket.ticket_id
    );
  }
  if (params.isEmergency && params.ticket.requester_id) {
    agentOrchestrator.tools.send_notification(
      params.ticket.requester_id,
      `Emergency escalation ${params.ticket.ticket_id} has been logged for ${params.locationDisplayName}. Maintain safe distance while campus security and electrical teams respond.`,
      'Emergency Safety Escalation Logged',
      'APPROVAL_REQUIRED',
      params.ticket.ticket_id
    );
  }
  await db.flushCollection('notifications');
}

export function createComplaintWorkflow(runtimeOptions: ComplaintGraphRuntimeOptions = {}) {
  const notifyFn = runtimeOptions.notificationDispatcher || defaultNotificationDispatcher;
  const vectorDuplicateFn = runtimeOptions.findVectorDuplicates || findActiveTicketDuplicates;
  const indexTicketFn = runtimeOptions.indexTicketVector || indexActiveTicket;

  const semanticClassifyRunnable = new RunnableLambda({
    func: async (input: {
      text: string;
      overrideLocationId?: string;
      userId: string;
      userRole: string;
    }) => {
      return analyzeComplaintNLPWithSemantics(
        input.text,
        input.overrideLocationId,
        input.userId,
        input.userRole,
        runtimeOptions.semanticOptions
      );
    }
  }).withConfig({ runName: 'semantic_complaint_classifier' });

  const validateComplaintNode = async (state: ComplaintWorkflowState) => {
    const trimmed = state.original_text.trim();
    const normalized = trimmed.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

    if (state.user_role === 'pending_staff') {
      return {
        permission_ok: false,
        needs_clarification: true,
        blocked: true,
        processing_status: 'CLARIFICATION_REQUIRED' as const,
        approval_status: 'BLOCKED' as const,
        error: 'Your account is pending administrator verification. You cannot submit complaints yet.',
        recommendation: 'Your account is pending administrator verification.'
      };
    }

    if (trimmed.length < 3) {
      return {
        permission_ok: true,
        normalized_text: normalized,
        intent: 'AMBIGUOUS' as const,
        needs_clarification: true,
        missing_fields: ['issue_details', 'location'],
        processing_status: 'CLARIFICATION_REQUIRED' as const,
        approval_status: 'BLOCKED' as const,
        error: 'Describe the campus issue clearly (at least 3 characters) and specify the location.',
        recommendation: 'Describe the campus issue clearly and select a campus venue.'
      };
    }

    return {
      permission_ok: true,
      normalized_text: normalized,
      intent: 'COMPLAINT' as const,
      processing_status: 'INITIALIZED' as const,
      error: ''
    };
  };

  const classifyComplaintNode = async (state: ComplaintWorkflowState, config?: RunnableConfig) => {
    if (!state.permission_ok || state.needs_clarification) {
      return {};
    }

    const analysis = await semanticClassifyRunnable.invoke(
      {
        text: redactForTrace(state.original_text),
        overrideLocationId: state.location_override_id || undefined,
        userId: state.user_id,
        userRole: state.user_role
      },
      config
    );

    const tokenCount = state.normalized_text.split(/\s+/).filter(Boolean).length;
    const vagueSingleWord = tokenCount < 2 && !analysis.equipmentOrAsset && !analysis.isEmergency;
    const missingFields = Array.from(
      new Set([...analysis.missingFields, ...(vagueSingleWord ? ['issue_details'] : [])])
    );

    return {
      analysis,
      category: analysis.category,
      subcategory: analysis.subcategory,
      summary: analysis.summary || analysis.issue,
      urgency: analysis.urgency,
      priority: analysis.priority,
      safety_indicators: analysis.safetyIndicators,
      is_emergency: analysis.isEmergency,
      confidence: analysis.confidenceScore,
      missing_fields: missingFields,
      needs_clarification: vagueSingleWord || missingFields.length > 0,
      classification_source: analysis.classificationSource,
      classification_diagnostic: analysis.classificationDiagnostic,
      agent_name: analysis.recommendedAgent
    };
  };

  const validateLocationAssetNode = async (state: ComplaintWorkflowState) => {
    if (!state.permission_ok) {
      return { route: 'clarification_node' };
    }
    const analysis = state.analysis;
    if (!analysis) {
      return {
        needs_clarification: true,
        processing_status: 'CLARIFICATION_REQUIRED' as const,
        approval_status: 'BLOCKED' as const,
        route: 'clarification_node',
        error: state.error || 'Describe the issue clearly before submitting.'
      };
    }

    // Validate canonical location ONLY against persisted locations collection.
    const locations = db.getCollection<LocationRecord>('locations');
    const matchedLoc = analysis.locationResolution.matchedLocation
      ? locations.find(l => l.locationId === analysis.locationResolution.matchedLocation?.locationId) || null
      : null;

    const locationState: ValidatedLocationState = {
      location_id: matchedLoc?.locationId,
      display_name: matchedLoc?.displayName,
      building_id: matchedLoc?.buildingId,
      floor_id: matchedLoc?.floorId,
      verified: Boolean(matchedLoc),
      is_ambiguous: analysis.locationResolution.isAmbiguous,
      clarification_question: analysis.locationResolution.clarificationQuestion,
      confidence: analysis.locationResolution.confidence
    };

    // Validate asset_id strictly against persisted venue devices and assets collection.
    const assets = db.getCollection<AssetRecord>('assets');
    const matchedAsset = matchedLoc
      ? assets.find(a =>
          a.location_id === matchedLoc.locationId && (
            analysis.category.includes(a.category) ||
            (analysis.equipmentOrAsset && a.name.toLowerCase().includes(analysis.equipmentOrAsset.toLowerCase()))
          )
        )
      : undefined;
    const verifiedDeviceAssetId = matchedAsset?.asset_id || analysis.deviceVerification.matchedDevices[0]?.assetId;

    // 1. Strict Venue-Device Verification Gate
    if (analysis.deviceVerification.status === 'DEVICE_NOT_FOUND') {
      db.logAudit(
        'DEVICE_VERIFICATION_BLOCKED',
        'Complaint',
        analysis.deviceVerification.venueId || 'UNKNOWN',
        state.user_id,
        `Blocked complaint "${redactForTrace(state.original_text)}": ${analysis.deviceVerification.message}`
      );
      return {
        location: locationState,
        asset_id: undefined,
        needs_clarification: true,
        blocked: true,
        processing_status: 'DEVICE_NOT_FOUND' as const,
        approval_status: 'BLOCKED' as const,
        agent_name: 'Venue Inventory Verifier',
        recommendation: analysis.deviceVerification.message,
        error: analysis.deviceVerification.message,
        route: 'clarification_node'
      };
    }

    // 2. Ambiguous location / Missing location (for non-emergency) / Vague issue details
    const missingDetails = state.missing_fields.includes('issue_details');
    if (analysis.locationResolution.isAmbiguous || (!matchedLoc && !analysis.isEmergency) || missingDetails) {
      const msg = analysis.locationResolution.isAmbiguous
        ? analysis.locationResolution.clarificationQuestion || 'Location is ambiguous. Please select the intended campus room.'
        : !matchedLoc && !analysis.isEmergency
          ? 'Please select a valid campus venue from the directory before submitting to Campus Operations.'
          : 'Please describe the equipment or facility problem in more detail.';
      return {
        location: locationState,
        asset_id: verifiedDeviceAssetId,
        intent: 'AMBIGUOUS' as const,
        needs_clarification: true,
        processing_status: 'CLARIFICATION_REQUIRED' as const,
        approval_status: 'BLOCKED' as const,
        agent_name: 'Supervisor Agent',
        recommendation: msg,
        error: msg,
        route: 'clarification_node'
      };
    }

    return {
      location: locationState,
      asset_id: verifiedDeviceAssetId,
      needs_clarification: false,
      route: 'assess_safety_urgency_node'
    };
  };

  const clarificationNode = async (state: ComplaintWorkflowState) => {
    const status = state.processing_status === 'DEVICE_NOT_FOUND' ? 'DEVICE_NOT_FOUND' : 'CLARIFICATION_REQUIRED';
    return {
      processing_status: status as AgentExecutionResponse['status'],
      approval_status: 'BLOCKED' as const,
      blocked: Boolean(state.blocked) || status === 'DEVICE_NOT_FOUND',
      error: state.error || state.recommendation || 'Clarification required before creating a ticket.'
    };
  };

  const assessSafetyUrgencyNode = async (state: ComplaintWorkflowState) => {
    const locationId = state.location?.location_id;
    const maintenanceHistory = agentOrchestrator.tools.search_maintenance_history(locationId, state.asset_id);
    const similarTicketsAll = agentOrchestrator.tools.search_similar_tickets(state.original_text, locationId, state.asset_id);
    const similarTickets = state.user_role === 'admin'
      ? similarTicketsAll
      : similarTicketsAll.filter(ticket => ticket.requester_id === state.user_id);

    const sopResults = ragPipeline.search(state.original_text, { provenance: 'SYNTHETIC_DEMO', topK: 2 });
    const retrievedSop = sopResults.length > 0 ? sopResults[0].chunk.text : undefined;
    const retrievedEvidence: ComplaintEvidenceItem[] = sopResults.map(hit => ({
      title: hit.chunk.title,
      source: hit.chunk.source_url,
      excerpt: hit.chunk.text.slice(0, 220)
    }));

    const isEmergency = state.is_emergency || state.safety_indicators.length > 0;
    return {
      is_emergency: isEmergency,
      urgency: isEmergency ? ('CRITICAL' as const) : state.urgency,
      priority: isEmergency ? ('CRITICAL' as const) : state.priority,
      maintenance_history: maintenanceHistory,
      similar_tickets: similarTickets,
      retrieved_sop: retrievedSop,
      retrieved_evidence: retrievedEvidence,
      route: isEmergency ? 'emergency_escalation_node' : 'duplicate_detection_node'
    };
  };

  const emergencyEscalationNode = async (state: ComplaintWorkflowState) => {
    const locationId = state.location?.location_id;
    const staff = agentOrchestrator.tools.check_staff_availability('Electrical', locationId);
    const warning = state.analysis?.emergencyWarning || 'CRITICAL SAFETY HAZARD DETECTED. DO NOT APPROACH equipment.';
    const recommendation = `CRITICAL ESCALATION TRIGGERED: ${warning}. Propose immediate dispatch of senior electrician (${staff?.full_name || 'Emergency Team'}) and supervisor manual cutoff.`;

    return {
      agent_name: 'Emergency Agent',
      assigned_staff: staff,
      recommendation,
      processing_status: 'EMERGENCY_ESCALATED' as const,
      route: 'create_ticket_node'
    };
  };

  const duplicateDetectionNode = async (state: ComplaintWorkflowState) => {
    const locationId = state.location?.location_id;
    const buildingId = state.location?.building_id;
    const allLocations = db.getCollection<LocationRecord>('locations');
    const locationBuildingMap = new Map(allLocations.map(l => [l.locationId, l.buildingId]));
    const buildingOutage = /\b(power outage|blackout|campus wi.?fi down|network outage|internet down)\b/i.test(state.original_text);
    const cutoffMs = Date.now() - DUPLICATE_LOOKBACK_DAYS * 24 * 60 * 60 * 1000;

    const hardCandidates = db.getCollection<TicketRecord>('tickets').filter(ticket => {
      if (!ACTIVE_TICKET_STATUSES.has(ticket.status)) return false;
      const createdTime = new Date(ticket.created_at).getTime();
      if (Number.isFinite(createdTime) && createdTime < cutoffMs) return false;
      if (!categoriesCompatible(ticket.category, state.category)) return false;
      if (!locationId) return false;
      if (ticket.location_id === locationId) return true;
      if (state.asset_id && ticket.asset_id && ticket.asset_id === state.asset_id) return true;
      return buildingOutage && Boolean(buildingId) && locationBuildingMap.get(ticket.location_id) === buildingId;
    });

    let vectorMatches: Array<{ ticketId: string; similarity: number }> = [];
    try {
      vectorMatches = await vectorDuplicateFn(state.original_text, hardCandidates, 0.82);
    } catch {
      /* Vector service may be unconfigured; deterministic lexical scoring remains active. */
    }
    const vectorById = new Map(vectorMatches.map(match => [match.ticketId, match.similarity]));

    const duplicateCandidates: DuplicateCandidateRecord[] = hardCandidates.flatMap(ticket => {
      const vectorScore = vectorById.get(ticket.ticket_id);
      const lexical = state.analysis?.potentialDuplicates.find(candidate => candidate.ticketId === ticket.ticket_id)?.similarityScore;
      const sameRoomAndAsset = Boolean(state.asset_id && ticket.asset_id && ticket.asset_id === state.asset_id);
      const accepted = vectorScore !== undefined || (lexical || 0) >= 80 || (sameRoomAndAsset && (lexical || 0) >= 60);
      if (!accepted) return [];
      const scorePct = vectorScore !== undefined ? Math.round(vectorScore * 100) : Math.max(lexical || 80, sameRoomAndAsset ? 82 : 80);
      return [{
        ticketId: ticket.ticket_id,
        ticket_id: ticket.ticket_id,
        title: ticket.title,
        status: ticket.status,
        locationSnapshot: ticket.location_snapshot,
        location_snapshot: ticket.location_snapshot,
        previousResolution: ticket.resolution_notes,
        resolutionNotes: ticket.resolution_notes,
        resolution_notes: ticket.resolution_notes,
        created_at: ticket.created_at,
        similarityReason: vectorScore !== undefined
          ? 'Qdrant semantic + location/category match'
          : sameRoomAndAsset
            ? 'Same room, category, and asset match'
            : 'Location, category, and lexical match',
        similarity: scorePct,
        similarityScore: scorePct,
        recommendedAction: 'FOLLOW_EXISTING' as const
      }];
    }).sort((a, b) => b.similarityScore - a.similarityScore).slice(0, 5);

    if (duplicateCandidates.length > 0 && !state.force_separate) {
      return {
        duplicate_candidates: duplicateCandidates,
        route: 'human_review_node'
      };
    }

    return {
      duplicate_candidates: duplicateCandidates,
      duplicate_of: duplicateCandidates[0]?.ticketId,
      route: 'create_ticket_node'
    };
  };

  const humanReviewNode = async (state: ComplaintWorkflowState) => {
    const top = state.duplicate_candidates[0];
    const updatedAnalysis = state.analysis
      ? { ...state.analysis, potentialDuplicates: state.duplicate_candidates }
      : undefined;

    db.logAudit(
      'DUPLICATE_REVIEW_REQUIRED',
      'Complaint',
      top?.ticketId || 'UNKNOWN',
      state.user_id,
      `New complaint held for duplicate review; top similarity ${top?.similarityScore || 0}%`,
      isLangSmithTracingEnabled() ? state.trace_id : undefined
    );

    return {
      analysis: updatedAnalysis,
      agent_name: 'Supervisor Agent',
      assigned_staff: null,
      blocked: true,
      approval_status: 'PENDING' as const,
      processing_status: 'DUPLICATE_REVIEW' as const,
      recommendation: `A potentially matching active complaint (${top?.ticketId}) exists at this location. Follow it or confirm as a separate issue before creating another ticket.`
    };
  };

  const createTicketNode = async (state: ComplaintWorkflowState) => {
    const locationId = state.location?.location_id;
    const displayName = state.location?.display_name || 'Campus Location';
    const floorId = state.location?.floor_id;
    const locationSnapshot = floorId ? `${displayName} (${floorId})` : displayName;

    let assignedStaff = state.assigned_staff;
    let agentName = state.agent_name || state.analysis?.recommendedAgent || 'Operations & Maintenance Agent';
    let recommendation = state.recommendation;

    if (!state.is_emergency) {
      if (agentName === 'IT Support Agent') {
        assignedStaff = agentOrchestrator.tools.check_staff_availability('IT & Network', locationId);
        recommendation = `IT Support Recommendation: Investigate ${state.analysis?.equipmentOrAsset || 'network equipment'} at ${displayName}. Assign to ${assignedStaff?.full_name || 'IT Staff'}.`;
      } else {
        agentName = 'Operations & Maintenance Agent';
        assignedStaff = agentOrchestrator.tools.check_staff_availability(state.category, locationId);
        recommendation = `Operations Recommendation: Check ${state.analysis?.equipmentOrAsset || 'campus equipment'} at ${displayName} and review relevant maintenance history. Assign to ${assignedStaff?.full_name || 'Maintenance Staff'}.`;
      }
    }

    const ticketId = `TCK-2026-${randomUUID().slice(0, 6).toUpperCase()}`;
    const approvalReqId = `APR-${Date.now()}-${randomUUID().slice(0, 4).toUpperCase()}`;
    const requester = db.getCollection<any>('users').find(user => user.id === state.user_id);

    const ticketRecord: TicketRecord & { requester_name?: string; requester_email?: string; requester_department?: string } = {
      ticket_id: ticketId,
      ticket_type: 'MAINTENANCE',
      title: state.summary || state.analysis?.issue || state.original_text.slice(0, 100),
      description: state.original_text,
      summary: state.summary,
      category: state.category,
      subcategory: state.subcategory,
      location_id: locationId || 'UNKNOWN',
      location_snapshot: locationSnapshot,
      asset_id: state.asset_id,
      urgency: state.urgency,
      priority: state.priority,
      status: 'PENDING_APPROVAL',
      requester_id: state.user_id,
      assigned_staff_id: assignedStaff?.staff_id,
      recommendation,
      supervisor_approved: false,
      created_at: new Date().toISOString(),
      provenance: 'SYNTHETIC_DEMO',
      requester_name: requester?.name || requester?.full_name,
      requester_email: requester?.email,
      requester_department: requester?.department,
      classification_source: state.classification_source,
      classification_diagnostic: state.classification_diagnostic,
      safety_indicators: state.safety_indicators,
      is_emergency: state.is_emergency,
      duplicate_flag: Boolean(state.duplicate_candidates.length > 0),
      duplicate_candidates: state.duplicate_candidates.map(item => ({
        ticketId: item.ticketId,
        title: item.title,
        status: item.status,
        similarity: item.similarity,
        similarityReason: item.similarityReason
      })),
      linked_duplicate_ticket_id: state.duplicate_of,
      notification_status: 'SKIPPED',
      ...(state.submission_id ? { client_submission_id: state.submission_id } : {}),
      ...(isLangSmithTracingEnabled() ? { trace_id: state.trace_id } : {})
    };

    const proposedTools = [
      {
        toolName: 'create_ticket',
        parameters: {
          title: ticketRecord.title,
          description: state.original_text,
          category: state.category,
          subcategory: state.subcategory,
          location_id: ticketRecord.location_id,
          location_snapshot: locationSnapshot,
          asset_id: state.asset_id,
          urgency: state.urgency,
          priority: state.priority,
          assigned_staff_id: assignedStaff?.staff_id,
          recommendation
        },
        requiresApproval: true
      },
      {
        toolName: 'assign_ticket',
        parameters: { staff_id: assignedStaff?.staff_id },
        requiresApproval: true
      }
    ];

    return {
      agent_name: agentName,
      assigned_staff: assignedStaff,
      recommendation,
      proposed_tools: proposedTools,
      ticket_id: ticketId,
      approval_request_id: approvalReqId,
      approval_status: 'PENDING' as const,
      processing_status: state.is_emergency ? ('EMERGENCY_ESCALATED' as const) : ('READY_FOR_APPROVAL' as const),
      created_ticket: ticketRecord
    };
  };

  const persistTicketNode = async (state: ComplaintWorkflowState) => {
    const ticket = state.created_ticket;
    if (!ticket || !state.approval_request_id) {
      return {
        processing_status: 'FAILED' as const,
        error: 'Ticket record was not prepared for persistence.'
      };
    }

    db.insertOne('tickets', ticket);
    db.insertOne('approval_requests', {
      requestId: state.approval_request_id,
      ticketId: ticket.ticket_id,
      proposedAction: `Assign ticket at ${state.location?.display_name || 'Campus'} to ${state.assigned_staff?.full_name || 'Operations Team'} (${state.assigned_staff?.specialization || state.category})`,
      proposedStaffId: state.assigned_staff?.staff_id || 'STAFF_001',
      proposedPriority: state.priority,
      justification: `Classification: ${state.classification_source.toUpperCase()} (${state.category}). Venue & Device Verified (${state.analysis?.deviceVerification.status || 'VERIFIED'}). ${state.recommendation}`,
      locationId: ticket.location_id,
      locationSnapshot: ticket.location_snapshot,
      category: ticket.category,
      assetId: ticket.asset_id,
      requesterId: ticket.requester_id,
      status: 'PENDING',
      requestedByAgent: state.agent_name || 'Supervisor Agent',
      createdAt: new Date().toISOString()
    });

    db.logAudit(
      state.is_emergency ? 'EMERGENCY_COMPLAINT_CREATED' : 'CREATE_TICKET',
      'Ticket',
      ticket.ticket_id,
      state.user_id,
      `Created ${ticket.priority} ticket via ${state.classification_source} classifier for ${ticket.location_id}`,
      isLangSmithTracingEnabled() ? state.trace_id : undefined
    );

    await Promise.all([
      db.flushCollection('tickets'),
      db.flushCollection('approval_requests'),
      db.flushCollection('audit_logs')
    ]);

    try {
      await indexTicketFn(
        ticket.ticket_id,
        `${ticket.title}\n${ticket.description}`,
        ticket.location_id,
        state.location?.building_id
      );
    } catch (error) {
      console.warn('[ComplaintGraph] Active-ticket vector indexing unavailable:', error instanceof Error ? error.message : 'unknown error');
    }

    return {};
  };

  const notifyNode = async (state: ComplaintWorkflowState) => {
    const ticket = state.created_ticket;
    if (!ticket || !state.approval_request_id) {
      return { notification_status: 'SKIPPED' as const };
    }

    try {
      await notifyFn({
        ticket,
        isEmergency: state.is_emergency,
        locationDisplayName: state.location?.display_name || ticket.location_snapshot,
        approvalRequestId: state.approval_request_id
      });
      const updated = db.updateOne<TicketRecord>('tickets', 'ticket_id', ticket.ticket_id, {
        notification_status: 'SENT'
      });
      await db.flushCollection('tickets');
      return {
        notification_status: 'SENT' as const,
        created_ticket: updated || { ...ticket, notification_status: 'SENT' }
      };
    } catch (error) {
      const safeError = error instanceof Error ? error.message.slice(0, 200) : 'Notification delivery failed.';
      console.warn('[ComplaintGraph] Notification failed after ticket persistence:', safeError);
      const updated = db.updateOne<TicketRecord>('tickets', 'ticket_id', ticket.ticket_id, {
        notification_status: 'FAILED',
        notification_error: safeError
      });
      db.logAudit(
        'NOTIFICATION_DELIVERY_FAILED',
        'Ticket',
        ticket.ticket_id,
        'system',
        `Ticket persisted; notification delivery failed: ${safeError}`,
        isLangSmithTracingEnabled() ? state.trace_id : undefined
      );
      await Promise.all([db.flushCollection('tickets'), db.flushCollection('audit_logs')]);
      return {
        notification_status: 'FAILED' as const,
        notification_error: safeError,
        created_ticket: updated || { ...ticket, notification_status: 'FAILED', notification_error: safeError }
      };
    }
  };

  const graph = new StateGraph(ComplaintGraphAnnotation)
    .addNode('validate_complaint_node', validateComplaintNode)
    .addNode('classify_complaint_node', classifyComplaintNode)
    .addNode('validate_location_asset_node', validateLocationAssetNode)
    .addNode('clarification_node', clarificationNode)
    .addNode('assess_safety_urgency_node', assessSafetyUrgencyNode)
    .addNode('emergency_escalation_node', emergencyEscalationNode)
    .addNode('duplicate_detection_node', duplicateDetectionNode)
    .addNode('human_review_node', humanReviewNode)
    .addNode('create_ticket_node', createTicketNode)
    .addNode('persist_ticket_node', persistTicketNode)
    .addNode('notify_node', notifyNode)
    .addEdge(START, 'validate_complaint_node')
    .addConditionalEdges('validate_complaint_node', state =>
      !state.permission_ok || state.needs_clarification ? 'clarification_node' : 'classify_complaint_node',
      {
        clarification_node: 'clarification_node',
        classify_complaint_node: 'classify_complaint_node'
      }
    )
    .addEdge('classify_complaint_node', 'validate_location_asset_node')
    .addConditionalEdges('validate_location_asset_node', state => state.route || 'clarification_node', {
      clarification_node: 'clarification_node',
      assess_safety_urgency_node: 'assess_safety_urgency_node'
    })
    .addEdge('clarification_node', END)
    .addConditionalEdges('assess_safety_urgency_node', state => state.route || 'duplicate_detection_node', {
      emergency_escalation_node: 'emergency_escalation_node',
      duplicate_detection_node: 'duplicate_detection_node'
    })
    .addEdge('emergency_escalation_node', 'create_ticket_node')
    .addConditionalEdges('duplicate_detection_node', state => state.route || 'create_ticket_node', {
      human_review_node: 'human_review_node',
      create_ticket_node: 'create_ticket_node'
    })
    .addEdge('human_review_node', END)
    .addEdge('create_ticket_node', 'persist_ticket_node')
    .addEdge('persist_ticket_node', 'notify_node')
    .addEdge('notify_node', END)
    .compile();

  return async function invokeComplaintGraph(rawInput: z.infer<typeof ComplaintInputSchema>): Promise<AgentExecutionResponse & {
    state: ComplaintWorkflowState;
    traceId?: string;
    classificationSource: ClassificationSource;
    classificationDiagnostic: ClassificationDiagnostic;
    notificationStatus: 'SENT' | 'PARTIAL' | 'FAILED' | 'SKIPPED';
  }> {
    const parsed = ComplaintInputSchema.parse(rawInput);
    await db.waitForReady();

    if (parsed.submissionId) {
      const existingTicket = db.getCollection<TicketRecord>('tickets').find(
        ticket => ticket.requester_id === parsed.userId && ticket.client_submission_id === parsed.submissionId
      );
      if (existingTicket) {
        const existingApproval = db.getCollection<any>('approval_requests').find(
          req => req.ticketId === existingTicket.ticket_id
        );
        const replayAnalysis = analyzeComplaintNLP(
          existingTicket.description,
          existingTicket.location_id,
          parsed.userId,
          parsed.userRole
        );
        return {
          agentName: existingTicket.is_emergency ? 'Emergency Agent' : replayAnalysis.recommendedAgent,
          analysis: replayAnalysis,
          similarTickets: [],
          maintenanceHistory: [],
          assignedStaff: null,
          retrievedSOP: undefined,
          recommendation: existingTicket.recommendation || 'Previously submitted ticket returned idempotently.',
          proposedTools: [],
          needsHumanApproval: true,
          approvalRequestId: existingApproval?.requestId,
          createdTicketId: existingTicket.ticket_id,
          status: existingTicket.is_emergency ? ('EMERGENCY_ESCALATED' as const) : ('READY_FOR_APPROVAL' as const),
          classificationSource: existingTicket.classification_source || 'rule_based',
          classificationDiagnostic: {
            source: existingTicket.classification_source || 'rule_based',
            failureCategory: existingTicket.classification_diagnostic?.failureCategory as any || 'none',
            message: 'Idempotent replay of already submitted ticket.'
          },
          notificationStatus: existingTicket.notification_status || 'SENT',
          state: {
            request_id: parsed.requestId || randomUUID(),
            user_id: parsed.userId,
            user_role: parsed.userRole,
            thread_id: parsed.threadId || randomUUID(),
            original_text: existingTicket.description,
            normalized_text: replayAnalysis.normalizedText,
            location_override_id: existingTicket.location_id,
            force_separate: true,
            submission_id: parsed.submissionId,
            intent: 'COMPLAINT' as const,
            category: existingTicket.category,
            subcategory: existingTicket.subcategory || 'Facility Maintenance',
            summary: existingTicket.summary || existingTicket.title,
            location: {
              location_id: existingTicket.location_id,
              display_name: existingTicket.location_snapshot,
              verified: true,
              is_ambiguous: false,
              confidence: 1
            },
            asset_id: existingTicket.asset_id,
            urgency: existingTicket.urgency,
            priority: existingTicket.priority,
            safety_indicators: existingTicket.safety_indicators || [],
            is_emergency: Boolean(existingTicket.is_emergency),
            confidence: 1,
            missing_fields: [],
            needs_clarification: false,
            duplicate_candidates: [],
            duplicate_of: existingTicket.linked_duplicate_ticket_id,
            route: 'END',
            agent_name: existingTicket.is_emergency ? 'Emergency Agent' : replayAnalysis.recommendedAgent,
            ticket_id: existingTicket.ticket_id,
            approval_request_id: existingApproval?.requestId,
            approval_status: 'PENDING' as const,
            processing_status: existingTicket.is_emergency ? ('EMERGENCY_ESCALATED' as const) : ('READY_FOR_APPROVAL' as const),
            retrieved_evidence: [],
            retrieved_sop: undefined,
            classification_source: existingTicket.classification_source || 'rule_based',
            classification_diagnostic: { source: existingTicket.classification_source || 'rule_based', failureCategory: 'none' as const },
            analysis: replayAnalysis,
            assigned_staff: null,
            similar_tickets: [],
            maintenance_history: [],
            recommendation: existingTicket.recommendation || '',
            proposed_tools: [],
            created_ticket: existingTicket,
            notification_status: existingTicket.notification_status || 'SENT',
            notification_error: existingTicket.notification_error,
            trace_id: existingTicket.trace_id || randomUUID(),
            permission_ok: true,
            blocked: false,
            error: ''
          }
        };
      }
    }

    const traceId = randomUUID();
    const requestId = parsed.requestId || randomUUID();
    const threadId = parsed.threadId || randomUUID();
    const tracingActive = isLangSmithTracingEnabled() || Boolean(runtimeOptions.callbacks);

    const finalState = await graph.invoke(
      {
        request_id: requestId,
        user_id: parsed.userId,
        user_role: parsed.userRole,
        thread_id: threadId,
        original_text: parsed.text,
        normalized_text: '',
        location_override_id: parsed.locationId || '',
        force_separate: parsed.forceSeparate === true,
        submission_id: parsed.submissionId,
        intent: 'COMPLAINT',
        category: 'General Campus Operations',
        subcategory: 'Facility Maintenance',
        summary: '',
        location: { verified: false, is_ambiguous: false, confidence: 0 },
        asset_id: undefined,
        urgency: 'LOW',
        priority: 'LOW',
        safety_indicators: [],
        is_emergency: false,
        confidence: 0,
        missing_fields: [],
        needs_clarification: false,
        duplicate_candidates: [],
        duplicate_of: undefined,
        route: 'validate_complaint_node',
        agent_name: 'Supervisor Agent',
        ticket_id: undefined,
        approval_request_id: undefined,
        approval_status: 'PENDING',
        processing_status: 'INITIALIZED',
        retrieved_evidence: [],
        retrieved_sop: undefined,
        classification_source: 'rule_based',
        classification_diagnostic: { source: 'rule_based', failureCategory: 'none' },
        analysis: undefined,
        assigned_staff: null,
        similar_tickets: [],
        maintenance_history: [],
        recommendation: '',
        proposed_tools: [],
        created_ticket: undefined,
        notification_status: 'SKIPPED',
        notification_error: undefined,
        trace_id: traceId,
        permission_ok: true,
        blocked: false,
        error: ''
      },
      {
        runId: traceId,
        runName: 'CampusComplaintWorkflow',
        tags: ['campus-complaint-workflow', `role:${parsed.userRole}`],
        metadata: {
          requestId,
          threadId,
          userRole: parsed.userRole,
          hasLocationOverride: Boolean(parsed.locationId),
          langSmithEnabled: isLangSmithTracingEnabled()
        },
        ...(runtimeOptions.callbacks ? { callbacks: runtimeOptions.callbacks } : {})
      }
    );

    const fallbackAnalysis = finalState.analysis || {
      issue: parsed.text.slice(0, 100),
      summary: parsed.text.slice(0, 100),
      normalizedText: finalState.normalized_text,
      category: finalState.category,
      subcategory: finalState.subcategory,
      urgency: finalState.urgency,
      priority: finalState.priority,
      isEmergency: finalState.is_emergency,
      safetyIndicators: finalState.safety_indicators,
      locationResolution: {
        matchedLocation: null,
        candidates: [],
        isAmbiguous: false,
        confidence: 0,
        extractedMention: ''
      },
      recommendedAgent: 'Supervisor Agent',
      confidenceScore: finalState.confidence,
      missingFields: finalState.missing_fields,
      needsClarification: finalState.needs_clarification,
      classificationSource: finalState.classification_source,
      classificationDiagnostic: finalState.classification_diagnostic,
      potentialDuplicates: [],
      agentWorkflowSteps: [],
      deviceVerification: {
        checked: false,
        venueId: null,
        venueName: null,
        detectedDeviceKeys: [],
        detectedDeviceLabels: [],
        status: 'NO_VENUE_SELECTED',
        matchedDevices: [],
        missingDevices: [],
        availableDevicesInVenue: [],
        suggestedVenuesWithDevice: [],
        headline: 'Venue Confirmation Required',
        message: finalState.error || 'Describe the issue and select a campus venue.'
      }
    };

    return {
      agentName: finalState.agent_name,
      analysis: fallbackAnalysis,
      similarTickets: finalState.similar_tickets,
      maintenanceHistory: finalState.maintenance_history,
      assignedStaff: finalState.assigned_staff,
      retrievedSOP: finalState.retrieved_sop,
      recommendation: finalState.recommendation || finalState.error,
      proposedTools: finalState.proposed_tools,
      needsHumanApproval: Boolean(finalState.ticket_id),
      approvalRequestId: finalState.approval_request_id,
      createdTicketId: finalState.ticket_id,
      blocked: finalState.blocked || undefined,
      status: finalState.processing_status === 'INITIALIZED' || finalState.processing_status === 'FAILED'
        ? 'CLARIFICATION_REQUIRED'
        : finalState.processing_status,
      ...(tracingActive ? { traceId } : {}),
      classificationSource: finalState.classification_source,
      classificationDiagnostic: finalState.classification_diagnostic,
      notificationStatus: finalState.notification_status,
      state: finalState
    };
  };
}

const defaultComplaintWorkflow = createComplaintWorkflow();

export async function runComplaintGraph(
  input: z.infer<typeof ComplaintInputSchema>,
  runtimeOptions?: ComplaintGraphRuntimeOptions
) {
  if (runtimeOptions) {
    return createComplaintWorkflow(runtimeOptions)(input);
  }
  return defaultComplaintWorkflow(input);
}
