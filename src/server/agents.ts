import { db, LocationRecord, TicketRecord, StaffRecord, AssetRecord, MaintenanceLogRecord } from './db.js';
import { resolveLocationFromText, analyzeComplaintNLPWithSemantics, ComplaintAnalysisResult } from './nlp.js';
import { ragPipeline } from './rag.js';
import { findActiveTicketDuplicates, indexActiveTicket } from './agenticRag.js';

export interface AgentExecutionResponse {
  agentName: string;
  analysis: ComplaintAnalysisResult;
  similarTickets: TicketRecord[];
  maintenanceHistory: MaintenanceLogRecord[];
  assignedStaff: StaffRecord | null;
  retrievedSOP?: string;
  recommendation: string;
  proposedTools: Array<{ toolName: string; parameters: any; requiresApproval: boolean }>;
  needsHumanApproval: boolean;
  approvalRequestId?: string;
  createdTicketId?: string;
  blocked?: boolean;
  status: 'READY_FOR_APPROVAL' | 'AUTO_PROCESSED' | 'CLARIFICATION_REQUIRED' | 'EMERGENCY_ESCALATED' | 'DEVICE_NOT_FOUND' | 'DUPLICATE_REVIEW';
}

export class CampusAgentOrchestrator {
  // 1. Tool implementations with validation
  public tools = {
    resolve_location: (query: string, context?: any) => {
      return resolveLocationFromText(query);
    },

    get_location_details: (location_id: string): LocationRecord | null => {
      const locations = db.getCollection<LocationRecord>('locations');
      return locations.find(l => l.locationId === location_id) || null;
    },

    get_floor_locations: (building_id: string, floor_id: string): LocationRecord[] => {
      const locations = db.getCollection<LocationRecord>('locations');
      return locations.filter(l => l.buildingId === building_id && l.floorId === floor_id);
    },

    get_nearby_locations: (location_id: string): LocationRecord[] => {
      const target = this.tools.get_location_details(location_id);
      if (!target) return [];
      const locations = db.getCollection<LocationRecord>('locations');
      return locations.filter(l => target.nearbyLocationIds.includes(l.locationId));
    },

    get_connected_locations: (location_id: string): LocationRecord[] => {
      const target = this.tools.get_location_details(location_id);
      if (!target) return [];
      const locations = db.getCollection<LocationRecord>('locations');
      return locations.filter(l => target.connectedLocationIds.includes(l.locationId));
    },

    search_similar_tickets: (query: string, location_id?: string, asset_id?: string): TicketRecord[] => {
      const tickets = db.getCollection<TicketRecord>('tickets');
      const normTokens = query.toLowerCase().split(/\s+/).filter(w => w.length > 2);

      return tickets.filter(t => {
        if (location_id && t.location_id === location_id) return true;
        if (asset_id && t.asset_id === asset_id) return true;
        const text = (t.title + ' ' + t.description).toLowerCase();
        return normTokens.some(token => text.includes(token));
      }).slice(0, 3);
    },

    search_maintenance_history: (location_id?: string, asset_id?: string): MaintenanceLogRecord[] => {
      const logs = db.getCollection<MaintenanceLogRecord>('maintenance_history');
      return logs.filter(l => {
        if (location_id && l.location_id === location_id) return true;
        if (asset_id && l.asset_id === asset_id) return true;
        return false;
      }).slice(0, 3);
    },

    search_knowledge_base: (query: string, filters?: any) => {
      return ragPipeline.search(query, filters);
    },

    check_staff_availability: (category: string, location_id?: string): StaffRecord | null => {
      const staffList = db.getCollection<StaffRecord>('staff');
      const matching = staffList.filter(s =>
        s.category.toLowerCase().includes(category.toLowerCase()) ||
        category.toLowerCase().includes(s.category.toLowerCase())
      );
      if (matching.length === 0) return staffList[0] || null;

      // Prefer staff assigned to this location
      if (location_id) {
        const local = matching.find(s => s.assigned_locations.includes(location_id));
        if (local) return local;
      }
      return matching[0];
    },

    create_ticket: (validatedTicket: Partial<TicketRecord>): TicketRecord => {
      const ticketId = `TCK-2026-${String(Math.floor(100 + Math.random() * 900))}`;
      const requester = db.getCollection<any>('users').find(user => user.id === validatedTicket.requester_id);
      const record: TicketRecord & { requester_name?: string; requester_email?: string; requester_department?: string } = {
        ticket_id: ticketId,
        title: validatedTicket.title || 'Reported Campus Issue',
        description: validatedTicket.description || '',
        category: validatedTicket.category || 'General',
        subcategory: validatedTicket.subcategory,
        location_id: validatedTicket.location_id || 'UNKNOWN',
        location_snapshot: validatedTicket.location_snapshot || 'Campus Location',
        asset_id: validatedTicket.asset_id,
        urgency: validatedTicket.urgency || 'MEDIUM',
        priority: validatedTicket.priority || 'MEDIUM',
        status: validatedTicket.supervisor_approved ? 'ASSIGNED' : 'PENDING_APPROVAL',
        requester_id: validatedTicket.requester_id || 'USR_001',
        assigned_staff_id: validatedTicket.assigned_staff_id,
        recommendation: validatedTicket.recommendation,
        supervisor_approved: validatedTicket.supervisor_approved || false,
        created_at: new Date().toISOString(),
        provenance: 'SYNTHETIC_DEMO',
        requester_name: requester?.full_name,
        requester_email: requester?.email,
        requester_department: requester?.department
      };
      db.insertOne('tickets', record);
      db.logAudit('CREATE_TICKET', 'Ticket', ticketId, record.requester_id, `Created ticket for ${record.location_id}`);
      return record;
    },

    assign_ticket: (ticket_id: string, staff_id: string) => {
      const updated = db.updateOne('tickets', 'ticket_id', ticket_id, {
        assigned_staff_id: staff_id,
        status: 'ASSIGNED'
      });
      db.logAudit('ASSIGN_TICKET', 'Ticket', ticket_id, 'SupervisorAgent', `Assigned to ${staff_id}`);
      return updated;
    },

    request_human_approval: (action: { ticketId: string; proposedAction: string; proposedStaffId: string; proposedPriority: string; justification: string; locationId?: string; locationSnapshot?: string; category?: string; assetId?: string; requesterId?: string }) => {
      const reqId = `APR-${Date.now()}`;
      const record = {
        requestId: reqId,
        ticketId: action.ticketId,
        proposedAction: action.proposedAction,
        proposedStaffId: action.proposedStaffId,
        proposedPriority: action.proposedPriority,
        justification: action.justification,
        locationId: action.locationId,
        locationSnapshot: action.locationSnapshot,
        category: action.category,
        assetId: action.assetId,
        requesterId: action.requesterId,
        status: 'PENDING',
        requestedByAgent: 'Supervisor Agent',
        createdAt: new Date().toISOString()
      };
      db.insertOne('approval_requests', record);
      return record;
    },

    update_ticket_status: (ticket_id: string, status: any) => {
      return db.updateOne('tickets', 'ticket_id', ticket_id, { status });
    },

    record_resolution: (ticket_id: string, resolution: string) => {
      return db.updateOne('tickets', 'ticket_id', ticket_id, {
        status: 'RESOLVED',
        resolution_notes: resolution,
        resolved_at: new Date().toISOString()
      });
    },

    send_notification: (
      user_id: string,
      message: string,
      title = 'Operations Update',
      type: 'ASSIGNMENT' | 'WORK_SUBMITTED' | 'TICKET_VERIFIED' | 'TICKET_DISPUTED' | 'ANNOUNCEMENT' | 'APPROVAL_REQUIRED' = 'ANNOUNCEMENT',
      ticket_id?: string
    ) => {
      const recipient = db.getCollection<any>('users').find(user => user.id === user_id);
      const notif = {
        notification_id: `NOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        recipient_user_id: user_id,
        recipient_role: recipient?.role,
        recipient_email: recipient?.email,
        title,
        message,
        type,
        ticket_id,
        isRead: false,
        read_by: [],
        created_at: new Date().toISOString(),
        provenance: 'SYNTHETIC_DEMO'
      };
      db.insertOne('notifications', notif);
      return notif;
    }
  };

  // Main agent pipeline orchestration
  public async processComplaint(userInput: string, userRole = 'student', userId = 'USR_001', locationIdOverride?: string, forceSeparate = false): Promise<AgentExecutionResponse> {
    // 1. NLP parsing, venue resolution, and venue-device verification
    const analysis = await analyzeComplaintNLPWithSemantics(userInput, locationIdOverride, userId, userRole);

    // 2. Check for ambiguity
    if (analysis.locationResolution.isAmbiguous) {
      return {
        agentName: 'Supervisor Agent',
        analysis,
        similarTickets: [],
        maintenanceHistory: [],
        assignedStaff: null,
        recommendation: analysis.locationResolution.clarificationQuestion || 'Location is ambiguous. Please select the intended room.',
        proposedTools: [],
        needsHumanApproval: false,
        status: 'CLARIFICATION_REQUIRED'
      };
    }

    // 2b. STRICT VENUE-DEVICE VERIFICATION GATE
    // Do NOT send request to Admin or create approval if reported device does not exist in selected venue!
    if (analysis.deviceVerification.status === 'DEVICE_NOT_FOUND') {
      db.logAudit(
        'DEVICE_VERIFICATION_BLOCKED',
        'Complaint',
        analysis.deviceVerification.venueId || 'UNKNOWN',
        userId,
        `Blocked complaint "${userInput}": ${analysis.deviceVerification.message}`
      );
      return {
        agentName: 'Venue Inventory Verifier',
        analysis,
        similarTickets: [],
        maintenanceHistory: [],
        assignedStaff: null,
        recommendation: analysis.deviceVerification.message,
        proposedTools: [],
        needsHumanApproval: false,
        blocked: true,
        status: 'DEVICE_NOT_FOUND'
      };
    }

    const matchedLoc = analysis.locationResolution.matchedLocation;
    const locationId = matchedLoc ? matchedLoc.locationId : undefined;

    // 2c. If no venue was resolved or selected (and not a critical emergency), require venue selection before sending to Admin
    if (!matchedLoc && !analysis.isEmergency) {
      return {
        agentName: 'Supervisor Agent',
        analysis,
        similarTickets: [],
        maintenanceHistory: [],
        assignedStaff: null,
        recommendation: 'Please select a valid campus venue from the directory before submitting to Campus Operations.',
        proposedTools: [],
        needsHumanApproval: false,
        status: 'CLARIFICATION_REQUIRED'
      };
    }

    // 3. Find relevant asset in this location
    const assets = db.getCollection<AssetRecord>('assets');
    const matchedAsset = locationId
      ? assets.find(a => a.location_id === locationId && (
          analysis.category.includes(a.category) ||
          (analysis.equipmentOrAsset && a.name.toLowerCase().includes(analysis.equipmentOrAsset.toLowerCase()))
        ))
      : undefined;

    // 4. Historical tickets and maintenance search
    const similarTickets = this.tools.search_similar_tickets(userInput, locationId, matchedAsset?.asset_id);
    const visibleSimilarTickets = userRole === 'admin'
      ? similarTickets
      : similarTickets.filter(ticket => ticket.requester_id === userId);

    // Duplicate-review gate: do not create another ticket or approval request when
    // an active, high-confidence same-incident match exists. Show candidates to
    // the reporter/admin so a human can confirm whether this is the same issue.
    const activeStatuses = new Set(['PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS', 'WORK_SUBMITTED', 'REOPENED_DISPUTED']);
    const buildingOutage = /\b(power outage|blackout|campus wi.?fi down|network outage|internet down)\b/i.test(userInput);
    const locationBuildingId = matchedLoc?.buildingId;
    const locationIndex = new Map(db.getCollection<LocationRecord>('locations').map(location => [location.locationId, location.buildingId]));
    const hardCandidates = db.getCollection<TicketRecord>('tickets').filter(ticket =>
      activeStatuses.has(ticket.status) && Boolean(locationId) && (
        ticket.location_id === locationId ||
        (buildingOutage && Boolean(locationBuildingId) && locationIndex.get(ticket.location_id) === locationBuildingId)
      )
    );
    let vectorDuplicates: Array<{ ticketId: string; similarity: number }> = [];
    try { vectorDuplicates = await findActiveTicketDuplicates(userInput, hardCandidates, 0.82); }
    catch { /* Older tickets or an unavailable vector service use the deterministic duplicate fallback below. */ }
    const vectorById = new Map(vectorDuplicates.map(match => [match.ticketId, match.similarity]));
    const duplicateCandidates = hardCandidates.flatMap(ticket => {
      const vectorScore = vectorById.get(ticket.ticket_id);
      const lexical = analysis.potentialDuplicates.find(candidate => candidate.ticketId === ticket.ticket_id);
      const accepted = vectorScore !== undefined || (lexical?.similarityScore || 0) >= 80;
      if (!accepted) return [];
      const score = vectorScore === undefined ? (lexical?.similarityScore || 80) / 100 : vectorScore;
      return [{
        ticketId: ticket.ticket_id, ticket_id: ticket.ticket_id, title: ticket.title, status: ticket.status,
        locationSnapshot: ticket.location_snapshot, location_snapshot: ticket.location_snapshot,
        previousResolution: ticket.resolution_notes, resolution_notes: ticket.resolution_notes,
        created_at: ticket.created_at, similarityReason: vectorScore === undefined ? 'Legacy lexical match' : 'Qdrant semantic match',
        similarity: Math.round(score * 100), similarityScore: Math.round(score * 100)
      }];
    }).sort((a, b) => b.similarityScore - a.similarityScore);
    if (!forceSeparate && duplicateCandidates.length) {
      const duplicateAnalysis = { ...analysis, potentialDuplicates: duplicateCandidates };
      db.logAudit('DUPLICATE_REVIEW_REQUIRED', 'Complaint', duplicateCandidates[0].ticketId, userId,
        `New complaint held for duplicate review; top similarity ${duplicateCandidates[0].similarityScore}%`);
      return {
        agentName: 'Supervisor Agent', analysis: duplicateAnalysis,
        similarTickets: visibleSimilarTickets, maintenanceHistory: [], assignedStaff: null,
        recommendation: `A potentially matching active complaint (${duplicateCandidates[0].ticketId}) exists at this location. Review it before creating another ticket.`,
        proposedTools: [], needsHumanApproval: false, blocked: true, status: 'DUPLICATE_REVIEW'
      };
    }
    const maintenanceHistory = this.tools.search_maintenance_history(locationId, matchedAsset?.asset_id);

    // 5. Retrieve synthetic SOP guidance
    const sopResults = ragPipeline.search(userInput, { provenance: 'SYNTHETIC_DEMO', topK: 1 });
    const retrievedSOP = sopResults.length > 0 ? sopResults[0].chunk.text : undefined;

    // 6. Specialist routing and recommendation synthesis
    let agentName: string = analysis.recommendedAgent;
    let recommendation = '';
    let assignedStaff: StaffRecord | null = null;
    let status: AgentExecutionResponse['status'] = 'READY_FOR_APPROVAL';

    if (analysis.isEmergency) {
      agentName = 'Emergency Agent';
      assignedStaff = this.tools.check_staff_availability('Electrical', locationId);
      recommendation = `CRITICAL ESCALATION TRIGGERED: ${analysis.emergencyWarning}. Propose immediate dispatch of senior electrician (${assignedStaff?.full_name || 'Emergency Team'}) and supervisor manual cutoff.`;
      status = 'EMERGENCY_ESCALATED';
    } else if (analysis.recommendedAgent === 'IT Support Agent') {
      assignedStaff = this.tools.check_staff_availability('IT & Network', locationId);
      recommendation = `IT Support Recommendation: Investigate ${matchedAsset?.name || 'network equipment'} at ${matchedLoc?.displayName || 'location'}. Previous similar issue (TCK-2026-002) resolved via channel reboot. Assign to ${assignedStaff?.full_name || 'IT Staff'}.`;
    } else {
      agentName = 'Operations & Maintenance Agent';
      assignedStaff = this.tools.check_staff_availability(analysis.category, locationId);
      recommendation = `Operations Recommendation: Check ${matchedAsset?.name || 'campus equipment'} at ${matchedLoc?.displayName || 'location'} and review relevant maintenance history. Assign to ${assignedStaff?.full_name || 'Maintenance Staff'}.`;
    }

    // 7. Proposed tool calls and Human Approval Requirement
    // Master prompt rule: "Do not allow the LLM to execute arbitrary SQL, assign staff without validation, or perform sensitive actions without authorization. Request approval before sensitive actions."
    const proposedTools = [
      {
        toolName: 'create_ticket',
        parameters: {
          title: analysis.issue,
          description: userInput,
          category: analysis.category,
          subcategory: analysis.subcategory,
          location_id: matchedLoc?.locationId || 'UNKNOWN',
          location_snapshot: matchedLoc ? `${matchedLoc.displayName} (${matchedLoc.floorId})` : 'Unspecified',
          asset_id: matchedAsset?.asset_id,
          urgency: analysis.urgency,
          priority: analysis.priority,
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

    // Create the ticket immediately as PENDING_APPROVAL so the user can see it in their ticket list
    const verifiedDeviceAssetId =
      matchedAsset?.asset_id ||
      analysis.deviceVerification.matchedDevices[0]?.assetId;

    const ticket = this.tools.create_ticket({
      title: analysis.issue,
      description: userInput,
      category: analysis.category,
      subcategory: analysis.subcategory,
      location_id: matchedLoc?.locationId || 'UNKNOWN',
      location_snapshot: matchedLoc ? `${matchedLoc.displayName} (${matchedLoc.floorId})` : 'Campus Location',
      asset_id: verifiedDeviceAssetId,
      urgency: analysis.urgency,
      priority: analysis.priority,
      requester_id: userId,
      assigned_staff_id: assignedStaff?.staff_id,
      recommendation,
      supervisor_approved: false
    });
    try {
      await indexActiveTicket(ticket.ticket_id, ticket.title + '\n' + ticket.description, ticket.location_id, matchedLoc?.buildingId);
    } catch (error) {
      console.warn('[Complaint] Active-ticket vector indexing unavailable:', error instanceof Error ? error.message : 'unknown error');
    }

    // Create approval request linked to the real ticket
    const approvalReq = this.tools.request_human_approval({
      ticketId: ticket.ticket_id,
      proposedAction: `Assign ticket at ${matchedLoc?.displayName || 'Campus'} to ${assignedStaff?.full_name} (${assignedStaff?.specialization})`,
      proposedStaffId: assignedStaff?.staff_id || 'STAFF_001',
      proposedPriority: analysis.priority,
      justification: `Venue & Device Verified (${analysis.deviceVerification.status}). AI matched historical ticket and recommended SOP: ${recommendation}`,
      locationId: matchedLoc?.locationId || 'UNKNOWN',
      locationSnapshot: matchedLoc ? `${matchedLoc.displayName} (${matchedLoc.floorId})` : 'Campus Location',
      category: analysis.category,
      assetId: verifiedDeviceAssetId,
      requesterId: userId
    });

    return {
      agentName,
      analysis,
      similarTickets: visibleSimilarTickets,
      maintenanceHistory,
      assignedStaff,
      retrievedSOP,
      recommendation,
      proposedTools,
      needsHumanApproval: true,
      approvalRequestId: approvalReq.requestId,
      createdTicketId: ticket.ticket_id,
      status
    };
  }

  // Execute approved action
  public executeApproval(requestId: string, adminUserId = 'USR_004', decision: 'APPROVED' | 'REJECTED' , modifiedStaffId?: string): TicketRecord | null {
    const approvals = db.getCollection<any>('approval_requests');
    const req = approvals.find(r => r.requestId === requestId);
    if (!req || req.status !== 'PENDING') return null;

    db.updateOne('approval_requests', 'requestId', requestId, {
      status: decision,
      decidedBy: adminUserId,
      decidedAt: new Date().toISOString()
    });

    if (decision === 'APPROVED') {
      const staffId = modifiedStaffId || req.proposedStaffId;
      db.updateOne('tickets', 'ticket_id', req.ticketId, {
        status: 'ASSIGNED',
        supervisor_approved: true,
        assigned_staff_id: staffId,
        priority: req.proposedPriority
      });
      const ticket = db.getCollection<TicketRecord>('tickets').find(t => t.ticket_id === req.ticketId) || null;
      if (ticket) {
        this.tools.send_notification(
          ticket.requester_id,
          `Your ticket ${ticket.ticket_id} has been approved and assigned to staff.`,
          'Ticket approved and assigned',
          'ASSIGNMENT',
          ticket.ticket_id
        );

        const assignedStaff = db.getCollection<StaffRecord>('staff')
          .find(staff => staff.staff_id === staffId);
        if (assignedStaff?.user_id && assignedStaff.user_id !== ticket.requester_id) {
          this.tools.send_notification(
            assignedStaff.user_id,
            `Ticket ${ticket.ticket_id} has been assigned to you. Please review your work queue.`,
            'New ticket assigned',
            'ASSIGNMENT',
            ticket.ticket_id
          );
        }
      }
      return ticket;
    }
    const rejectedTicket = db.updateOne<TicketRecord>('tickets', 'ticket_id', req.ticketId, {
      status: 'REJECTED',
      supervisor_approved: false
    });
    if (rejectedTicket) {
      this.tools.send_notification(
        rejectedTicket.requester_id,
        `Your ticket ${rejectedTicket.ticket_id} was not approved. Please review the ticket status or contact campus operations.`,
        'Ticket request not approved',
        'ANNOUNCEMENT',
        rejectedTicket.ticket_id
      );
    }
    return rejectedTicket;
  }
}

export const agentOrchestrator = new CampusAgentOrchestrator();
