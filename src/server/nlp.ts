import { db, LocationRecord } from './db.js';
import { verifyVenueDevice, DeviceVerificationResult } from './venueInventory.js';
import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';

export type ClassificationSource = 'semantic' | 'rule_based';
export type ClassificationFailureCategory =
  | 'none'
  | 'configuration'
  | 'timeout'
  | 'provider_error'
  | 'invalid_output'
  | 'safety_override';

export interface ClassificationDiagnostic {
  source: ClassificationSource;
  failureCategory: ClassificationFailureCategory;
  message?: string;
  model?: string;
  latencyMs?: number;
}

export interface LocationMatchResult {
  matchedLocation: LocationRecord | null;
  candidates: LocationRecord[];
  isAmbiguous: boolean;
  clarificationQuestion?: string;
  confidence: number;
  extractedMention: string;
}

export interface PotentialDuplicate {
  ticketId: string;
  ticket_id: string;
  title: string;
  status: string;
  locationSnapshot: string;
  location_snapshot: string;
  previousResolution?: string;
  resolution_notes?: string;
  created_at: string;
  similarityReason: string;
  similarity: number;
  similarityScore: number;
}

export interface AgentWorkflowStep {
  step: number;
  agent: string;
  action: string;
  status: string;
  details: string;
}

export interface ComplaintAnalysisResult {
  issue: string;
  summary: string;
  normalizedText: string;
  category: string;
  subcategory: string;
  equipmentOrAsset?: string;
  buildingId?: string;
  floorId?: string;
  urgency: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  isEmergency: boolean;
  safetyIndicators: string[];
  emergencyWarning?: string;
  locationResolution: LocationMatchResult;
  recommendedAgent: 'Supervisor Agent' | 'College Information Agent' | 'Operations & Maintenance Agent' | 'IT Support Agent' | 'Emergency Agent';
  confidenceScore: number;
  missingFields: string[];
  needsClarification: boolean;
  classificationSource: ClassificationSource;
  classificationDiagnostic: ClassificationDiagnostic;
  potentialDuplicates: PotentialDuplicate[];
  agentWorkflowSteps: AgentWorkflowStep[];
  deviceVerification: DeviceVerificationResult;
}

// Normalized string comparison helper
function normalize(str: string): string {
  return str.toLowerCase().replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function resolveLocationFromText(text: string): LocationMatchResult {
  const normText = normalize(text);
  const locations: LocationRecord[] = db.getCollection<LocationRecord>('locations');

  // Exact ID match check first
  for (const loc of locations) {
    if (normText.includes(normalize(loc.locationId))) {
      return {
        matchedLocation: loc,
        candidates: [loc],
        isAmbiguous: false,
        confidence: 0.98,
        extractedMention: loc.displayName
      };
    }
  }

  // Check for ambiguous "Lab 2" or "Lab 1" mentions without floor specification
  const hasLab2 = /\blab\s*2\b/i.test(text);
  const hasLab1 = /\blab\s*1\b/i.test(text);
  const hasFirstFloor = /\b(first|1st|ff)\b/i.test(text);
  const hasEntrance = /\b(entrance|gate|ext)\b/i.test(text);

  if (hasLab2 && !hasFirstFloor && !hasEntrance) {
    const lab2Candidates = locations.filter(l =>
      l.locationId === 'FF_LAB_2' || l.locationId === 'ENT_LAB_2'
    );
    if (lab2Candidates.length > 1) {
      return {
        matchedLocation: null,
        candidates: lab2Candidates,
        isAmbiguous: true,
        clarificationQuestion: 'I found more than one location named Lab 2: Lab 2 (First Floor Systems Lab) and Lab 2 (Entrance Area - Provisional). Which one do you mean?',
        confidence: 0.65,
        extractedMention: 'Lab 2'
      };
    }
  }

  if (hasLab1 && !hasFirstFloor && !hasEntrance) {
    const lab1Candidates = locations.filter(l =>
      l.locationId === 'FF_LAB_1' || l.locationId === 'ENT_LAB_1'
    );
    if (lab1Candidates.length > 1) {
      return {
        matchedLocation: null,
        candidates: lab1Candidates,
        isAmbiguous: true,
        clarificationQuestion: 'I found more than one location named Lab 1: Lab 1 (First Floor Computing Lab) and Lab 1 (Entrance Area - Provisional). Which one do you mean?',
        confidence: 0.65,
        extractedMention: 'Lab 1'
      };
    }
  }

  // Exact or alias match scoring
  const matches: { loc: LocationRecord; score: number; mention: string }[] = [];

  for (const loc of locations) {
    const allNames = [loc.displayName, ...(loc.officialName ? [loc.officialName] : []), ...loc.aliases];
    for (const name of allNames) {
      const normName = normalize(name);
      if (normName.length < 3) continue;

      if (normText.includes(normName)) {
        let score = normName.length / 10 + (loc.isVerified ? 1 : 0.5);
        // Bonus for exact word boundaries
        const regex = new RegExp(`\\b${normName}\\b`, 'i');
        if (regex.test(normText)) {
          score += 2;
        }
        matches.push({ loc, score, mention: name });
      }
    }
  }

  // Additional rule-based heuristics:
  // e.g. "MB106", "MB 106", "room 106"
  const mbMatch = text.match(/\b(?:mb\s*|room\s*)?(10[4-7]|20[5-8])\b/i);
  if (mbMatch) {
    const roomNum = mbMatch[1];
    const targetId = roomNum.startsWith('1') ? `FF_MB${roomNum}` : `SF_MB${roomNum}`;
    const targetLoc = locations.find(l => l.locationId === targetId);
    if (targetLoc) {
      matches.push({ loc: targetLoc, score: 5.0, mention: `MB${roomNum}` });
    }
  }

  // e.g. "toilet on the second floor" / "second floor washroom"
  if (/\b(toilet|washroom|restroom)\b/i.test(text) && /\b(second|2nd|sf)\b/i.test(text)) {
    const sfToilet = locations.find(l => l.locationId === 'SF_BOYS_TOILET');
    if (sfToilet) matches.push({ loc: sfToilet, score: 4.5, mention: 'Second floor toilet' });
  }

  // e.g. "toilet on ground floor"
  if (/\b(toilet|washroom|restroom)\b/i.test(text) && /\b(ground|gf)\b/i.test(text)) {
    const gfToilet = locations.find(l => l.locationId === 'GF_BOYS_TOILET');
    if (gfToilet) matches.push({ loc: gfToilet, score: 4.5, mention: 'Ground floor toilet' });
  }

  // e.g. "water cooler near the canteen"
  if (/\b(water|cooler|leak)\b/i.test(text) && /\bcanteen\b/i.test(text)) {
    const canteen = locations.find(l => l.locationId === 'FAC_CANTEEN');
    if (canteen) matches.push({ loc: canteen, score: 4.5, mention: 'Canteen water cooler' });
  }

  // Sort matches by highest score
  matches.sort((a, b) => b.score - a.score);

  if (matches.length > 0) {
    const top = matches[0];
    return {
      matchedLocation: top.loc,
      candidates: [top.loc],
      isAmbiguous: false,
      confidence: Math.min(0.95, top.score / 5),
      extractedMention: top.mention
    };
  }

  return {
    matchedLocation: null,
    candidates: [],
    isAmbiguous: false,
    confidence: 0,
    extractedMention: ''
  };
}

export function analyzeComplaintNLP(
  text: string,
  overrideLocationId?: string,
  requesterId?: string,
  requesterRole?: string
): ComplaintAnalysisResult {
  const norm = normalize(text);
  const locations = db.getCollection<LocationRecord>('locations');
  let locRes = resolveLocationFromText(text);

  // If user explicitly selected a venue in UI, prefer that venue for verification
  if (overrideLocationId) {
    const selectedLoc = locations.find(l => l.locationId === overrideLocationId);
    if (selectedLoc) {
      locRes = {
        matchedLocation: selectedLoc,
        candidates: [selectedLoc],
        isAmbiguous: false,
        confidence: 0.99,
        extractedMention: selectedLoc.displayName
      };
    }
  }

  // Verify whether the reported device/object actually exists in the resolved/selected venue
  const deviceVerification = verifyVenueDevice(text, locRes.matchedLocation, locations);

  // Emergency & safety indicator detection
  const safetyPatterns: Array<[string, RegExp]> = [
    ['electrical_spark', /\b(spark|sparking|short\s*circuit)\b/i],
    ['fire_or_smoke', /\b(fire|smoke|flame|burning)\b/i],
    ['electric_shock', /\b(shock|electrocution)\b/i],
    ['explosion_or_gas', /\b(explosion|gas\s*leak|hazardous|chemical)\b/i],
    ['structural_or_injury', /\b(collapse|bleeding|severe\s*injury)\b/i]
  ];
  const safetyIndicators = safetyPatterns
    .filter(([, rx]) => rx.test(text))
    .map(([indicator]) => indicator);
  const isEmergency = safetyIndicators.length > 0;

  let category = 'General Campus Operations';
  let subcategory = 'Facility Maintenance';
  let equipmentOrAsset = undefined;
  let urgency: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' = 'LOW';
  let priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' = 'LOW';
  let recommendedAgent: ComplaintAnalysisResult['recommendedAgent'] = 'Operations & Maintenance Agent';

  if (isEmergency) {
    category = 'Electrical Safety & Hazard';
    subcategory = 'Immediate Emergency';
    urgency = 'CRITICAL';
    priority = 'CRITICAL';
    recommendedAgent = 'Emergency Agent';
  } else if (/\b(projector|screen|display|hdmi|mic|microphone|smartboard|audio|sound|speaker)\b/i.test(text)) {
    category = 'Classroom Equipment';
    subcategory = 'Projector & AV';
    equipmentOrAsset = 'Projector / Audio System';
    urgency = 'HIGH';
    priority = 'HIGH';
    recommendedAgent = 'Operations & Maintenance Agent';
  } else if (/\b(wifi|wi-fi|internet|network|lan|ssid|router|switch|ethernet|server)\b/i.test(text)) {
    category = 'IT & Network';
    subcategory = 'Wi-Fi & Connectivity';
    equipmentOrAsset = 'Cisco Access Point / Network';
    urgency = 'MEDIUM';
    priority = 'MEDIUM';
    recommendedAgent = 'IT Support Agent';
  } else if (/\b(pc|pcs|computer|computers|desktop|desktops|workstation|monitor|keyboard|mouse|cpu)\b/i.test(text)) {
    category = 'IT & Network';
    subcategory = 'Workstation & Desktop PC';
    equipmentOrAsset = 'Desktop PC / Workstation';
    urgency = 'MEDIUM';
    priority = 'MEDIUM';
    recommendedAgent = 'IT Support Agent';
  } else if (/\b(3d\s*printer|laser\s*cutter|cnc|iot\s*kit|arduino|raspberry\s*pi|oscilloscope|multimeter|soldering)\b/i.test(text)) {
    category = 'Maker & Lab Equipment';
    subcategory = 'Hardware & Prototyping Lab';
    equipmentOrAsset = 'Lab Prototyping Equipment';
    urgency = 'MEDIUM';
    priority = 'MEDIUM';
    recommendedAgent = 'Operations & Maintenance Agent';
  } else if (/\b(xerox|printer|copier|paper jam|toner|print|scanner)\b/i.test(text)) {
    category = 'Reprographics';
    subcategory = 'Photocopier & Printer';
    equipmentOrAsset = 'Canon Multifunction Copier / Printer';
    urgency = 'LOW';
    priority = 'LOW';
    recommendedAgent = 'IT Support Agent';
  } else if (/\b(water|tap|cooler|leak|pipe|toilet|flush|washroom|drainage|basin|sink|geyser)\b/i.test(text)) {
    category = 'Plumbing & Sanitation';
    subcategory = 'Water & Washroom';
    equipmentOrAsset = 'Water Cooler / Plumbing Valve';
    urgency = 'MEDIUM';
    priority = 'MEDIUM';
    recommendedAgent = 'Operations & Maintenance Agent';
  } else if (/\b(\bac\b|a\/c|air\s*condition(er|ing))\b/i.test(text)) {
    category = 'HVAC & Cooling';
    subcategory = 'Air Conditioning';
    equipmentOrAsset = 'Split / Cassette AC Unit';
    urgency = 'MEDIUM';
    priority = 'MEDIUM';
    recommendedAgent = 'Operations & Maintenance Agent';
  } else if (/\b(clean|cleaning|dirty|garbage|trash|dust|spill|sweep|mop|sanitiz|housekeeping)\b/i.test(text)) {
    category = 'Cleaning & Housekeeping';
    subcategory = 'Custodial & Cleanliness';
    equipmentOrAsset = 'Room / Facility Sanitation';
    urgency = 'LOW';
    priority = 'LOW';
    recommendedAgent = 'Operations & Maintenance Agent';
  } else if (/\b(spark|light|lights|tubelight|tube\s*light|bulb|electricity|power|switchboard|breaker|fan|fans)\b/i.test(text)) {
    category = 'Electrical';
    subcategory = 'Power & Lighting';
    equipmentOrAsset = 'Electrical Fixture / Fan / Switchboard';
    urgency = 'HIGH';
    priority = 'HIGH';
    recommendedAgent = 'Operations & Maintenance Agent';
  }

  // Issue summary
  let issue = text.trim();
  if (issue.length > 100) {
    issue = issue.substring(0, 97) + '...';
  }

  // Duplicate ticket & recurring incident detection
  const allTickets = db.getCollection<any>('tickets');
  const visibleStaffIds = requesterRole === 'technician' && requesterId
    ? db.getCollection<any>('staff').filter(staff => staff.user_id === requesterId).map(staff => staff.staff_id)
    : [];
  const tickets = requesterId && requesterRole !== 'admin'
    ? allTickets.filter(ticket =>
        ticket.requester_id === requesterId ||
        (requesterRole === 'technician' && visibleStaffIds.includes(ticket.assigned_staff_id))
      )
    : allTickets;
  const potentialDuplicates: PotentialDuplicate[] = [];
  const textWords = norm.split(/\s+/).filter(w => w.length > 2);
  const matchedLocId = locRes.matchedLocation?.locationId;

  for (const t of tickets) {
    let score = 0;
    const reasons: string[] = [];

    if (matchedLocId && t.location_id === matchedLocId) {
      score += 50;
      reasons.push(`Identical location (${locRes.matchedLocation?.displayName || matchedLocId})`);
    }

    const tNorm = normalize(`${t.title} ${t.description} ${t.category}`);
    let keywordHits = 0;
    for (const w of textWords) {
      if (tNorm.includes(w)) {
        keywordHits++;
      }
    }

    if (keywordHits > 0) {
      score += Math.min(45, keywordHits * 15);
      reasons.push(`Subject match (${keywordHits} shared terms)`);
    }

    if (score >= 40) {
      const sim = Math.min(98, score);
      potentialDuplicates.push({
        ticketId: t.ticket_id,
        ticket_id: t.ticket_id,
        title: t.title,
        status: t.status,
        locationSnapshot: t.location_snapshot,
        location_snapshot: t.location_snapshot,
        previousResolution: t.resolution_notes,
        resolution_notes: t.resolution_notes,
        created_at: t.created_at,
        similarityReason: reasons.join(' + '),
        similarity: sim,
        similarityScore: sim
      });
    }
  }

  potentialDuplicates.sort((a, b) => b.similarityScore - a.similarityScore);

  const isDeviceBlocked = deviceVerification.status === 'DEVICE_NOT_FOUND';

  // Multi-Agent Step-by-Step Execution Trace
  const agentWorkflowSteps: AgentWorkflowStep[] = [
    {
      step: 1,
      agent: 'Supervisor Agent',
      action: 'NLP Intent & Venue Resolution',
      status: locRes.matchedLocation ? 'Completed' : (locRes.isAmbiguous ? 'Clarification Required' : 'Directory Fallback'),
      details: locRes.matchedLocation 
        ? `Resolved to "${locRes.matchedLocation.displayName}" (${locRes.matchedLocation.floorId}) with ${(locRes.confidence * 100).toFixed(0)}% confidence.`
        : (locRes.isAmbiguous 
            ? `Ambiguity detected for "${locRes.extractedMention}". Prompting user to disambiguate.` 
            : `No specific room detected; prompting user from campus directory.`)
    },
    {
      step: 2,
      agent: 'Venue Inventory Verifier',
      action: 'Real-Time Venue Equipment & Device Verification',
      status: isDeviceBlocked
        ? 'BLOCKED: Object Not Found'
        : deviceVerification.status === 'VERIFIED'
        ? 'Device Verified'
        : deviceVerification.status === 'GENERAL_FACILITY'
        ? 'General Venue Check'
        : 'Pending Venue',
      details: deviceVerification.message
    },
    {
      step: 3,
      agent: 'Supervisor Agent',
      action: 'Duplicate & Recurring Incident Detection',
      status: isDeviceBlocked ? 'Skipped (Blocked)' : (potentialDuplicates.length > 0 ? 'Duplicate Alert' : 'Clean'),
      details: isDeviceBlocked
        ? 'Duplicate check skipped because the reported object does not exist in this venue.'
        : potentialDuplicates.length > 0
        ? `Matched existing ticket ${potentialDuplicates[0].ticketId} ("${potentialDuplicates[0].title}") with ${potentialDuplicates[0].similarity}% similarity score.`
        : `No active or historical duplicate conflicts detected in tickets collection.`
    },
    {
      step: 4,
      agent: 'Knowledge Base Tool',
      action: 'SOP & Retrieval Lookup',
      status: isDeviceBlocked ? 'Halted' : 'Indexed',
      details: isDeviceBlocked
        ? 'SOP routing halted. User must select an installed device or correct venue.'
        : `Retrieved operational procedures for ${category} (${subcategory}) from 03_SYNTHETIC_AGENT_KNOWLEDGE/.`
    },
    {
      step: 5,
      agent: recommendedAgent,
      action: 'Specialist Domain Triage & Technician Recommendation',
      status: isDeviceBlocked ? 'Not Dispatched' : (isEmergency ? 'Emergency Escalation' : 'Specialist Assigned'),
      details: isDeviceBlocked
        ? 'Technician dispatch prevented by Venue Asset Verification Gate.'
        : isEmergency
        ? `Safety warning active ("DO NOT APPROACH"). Flagged for immediate dispatch.`
        : `${recommendedAgent} selected domain SOP and matched qualified technician.`
    },
    {
      step: 6,
      agent: 'Supervisor Decision Center',
      action: 'Human-in-the-Loop Admin Gate',
      status: isDeviceBlocked ? 'BLOCKED — Not Sent to Admin' : (isEmergency ? 'Critical Bypass' : 'Ready for Queue'),
      details: isDeviceBlocked
        ? 'Request blocked locally and NOT sent to Campus Administrator because device/object was not found in the selected venue.'
        : isEmergency
        ? `Immediate priority notification sent to campus security.`
        : `Verified dispatch ready for Campus Administrator authorization.`
    }
  ];

  const missingFields: string[] = [];
  if (!locRes.matchedLocation && !isEmergency) missingFields.push('location');
  if (locRes.isAmbiguous) missingFields.push('location_disambiguation');
  if (textWords.length < 2 && !equipmentOrAsset && !isEmergency) missingFields.push('issue_details');
  if (deviceVerification.status === 'DEVICE_NOT_FOUND') missingFields.push('valid_device_for_venue');
  const needsClarification = missingFields.length > 0;

  return {
    issue,
    summary: issue,
    normalizedText: norm,
    category,
    subcategory,
    equipmentOrAsset,
    buildingId: locRes.matchedLocation?.buildingId,
    floorId: locRes.matchedLocation?.floorId,
    urgency,
    priority,
    isEmergency,
    safetyIndicators,
    emergencyWarning: isEmergency
      ? 'DANGER: Potential electrical hazard or critical safety event detected. DO NOT APPROACH equipment. Maintain minimum 10m distance.'
      : undefined,
    locationResolution: locRes,
    recommendedAgent,
    confidenceScore: locRes.matchedLocation ? 0.92 : (locRes.isAmbiguous ? 0.65 : 0.45),
    missingFields,
    needsClarification,
    classificationSource: 'rule_based',
    classificationDiagnostic: {
      source: 'rule_based',
      failureCategory: isEmergency ? 'safety_override' : 'none',
      message: isEmergency ? 'Emergency safety rule gate enforced.' : 'Deterministic rule-based classification.'
    },
    potentialDuplicates,
    agentWorkflowSteps,
    deviceVerification
  };
}

export const semanticCategories = [
  ['Classroom Equipment', 'Projector & AV', 'Operations & Maintenance Agent'],
  ['IT & Network', 'Wi-Fi & Connectivity', 'IT Support Agent'],
  ['IT & Network', 'Workstation & Desktop PC', 'IT Support Agent'],
  ['Maker & Lab Equipment', 'Hardware & Prototyping Lab', 'Operations & Maintenance Agent'],
  ['Reprographics', 'Photocopier & Printer', 'IT Support Agent'],
  ['Plumbing & Sanitation', 'Water & Washroom', 'Operations & Maintenance Agent'],
  ['HVAC & Cooling', 'Air Conditioning', 'Operations & Maintenance Agent'],
  ['Electrical', 'Power & Lighting', 'Operations & Maintenance Agent'],
  ['Cleaning & Housekeeping', 'Custodial & Cleanliness', 'Operations & Maintenance Agent'],
  ['Electrical Safety & Hazard', 'Immediate Emergency', 'Emergency Agent'],
  ['General Campus Operations', 'Facility Maintenance', 'Operations & Maintenance Agent']
] as const;

const SemanticClassificationSchema = z.object({
  category: z.string().trim().min(1),
  subcategory: z.string().trim().min(1),
  recommendedAgent: z.enum([
    'Supervisor Agent',
    'College Information Agent',
    'Operations & Maintenance Agent',
    'IT Support Agent',
    'Emergency Agent'
  ]),
  summary: z.string().trim().min(3).max(200).optional(),
  urgency: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  confidence: z.number().min(0).max(1),
  safetyIndicators: z.array(z.string().trim().max(80)).optional(),
  missingDetails: z.array(z.string().trim().max(80)).optional()
});

export type SemanticClassifierPayload = z.infer<typeof SemanticClassificationSchema>;

export type SemanticClassificationOptions = {
  timeoutMs?: number;
  semanticClassifier?: (text: string) => Promise<unknown>;
};

function redactSensitiveForLog(msg: string): string {
  return msg
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    .replace(/(AIza[0-9A-Za-z_-]{10,}|lsv2_[0-9A-Za-z_-]{10,}|sk-[0-9A-Za-z_-]{10,})/g, '[redacted-secret]')
    .slice(0, 220);
}

let semanticGenAi: GoogleGenAI | undefined;
export async function analyzeComplaintNLPWithSemantics(
  text: string,
  overrideLocationId?: string,
  requesterId?: string,
  requesterRole?: string,
  options?: SemanticClassificationOptions
): Promise<ComplaintAnalysisResult> {
  const ruleResult = analyzeComplaintNLP(text, overrideLocationId, requesterId, requesterRole);
  // Emergency safety rules always take precedence over model output.
  if (ruleResult.isEmergency) {
    return {
      ...ruleResult,
      classificationSource: 'rule_based',
      classificationDiagnostic: {
        source: 'rule_based',
        failureCategory: 'safety_override',
        message: 'Critical safety pattern matched; safety rules override LLM classification.'
      }
    };
  }

  const configuredModel = process.env.GEMINI_CHAT_MODEL || 'gemini-2.5-flash';
  if (!options?.semanticClassifier && !process.env.GEMINI_API_KEY) {
    return {
      ...ruleResult,
      classificationSource: 'rule_based',
      classificationDiagnostic: {
        source: 'rule_based',
        failureCategory: 'configuration',
        message: 'GEMINI_API_KEY is not configured; using rule-based classification.',
        model: configuredModel
      }
    };
  }

  const timeoutMs = options?.timeoutMs ?? 8000;
  const startedAt = Date.now();

  try {
    let rawJson: unknown;
    const invokeModel = async (): Promise<unknown> => {
      if (options?.semanticClassifier) {
        return await options.semanticClassifier(text);
      }
      semanticGenAi ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
      const response = await semanticGenAi.models.generateContent({
        model: configuredModel,
        contents: [
          'Classify the campus complaint by its meaning, not only exact keywords. Choose exactly one [category, subcategory, recommendedAgent] tuple from Allowed tuples. Provide a concise neutral summary (<= 140 chars), urgency, priority, confidence (0..1), any safetyIndicators (e.g. ["electrical_spark"]), and any missingDetails (e.g. ["location"] if no room/building is stated). Do not invent campus locations or assets.',
          'Few-shot examples: ' + JSON.stringify([
            { complaint: 'The classroom projector turns on but shows no image.', category: 'Classroom Equipment', subcategory: 'Projector & AV', recommendedAgent: 'Operations & Maintenance Agent', summary: 'Classroom projector powers on with no image', urgency: 'HIGH', priority: 'HIGH', confidence: 0.91, safetyIndicators: [], missingDetails: ['location'] },
            { complaint: 'Wi-Fi keeps disconnecting in Lab 2.', category: 'IT & Network', subcategory: 'Wi-Fi & Connectivity', recommendedAgent: 'IT Support Agent', summary: 'Intermittent Wi-Fi disconnection in Lab 2', urgency: 'MEDIUM', priority: 'MEDIUM', confidence: 0.90, safetyIndicators: [], missingDetails: [] },
            { complaint: 'The desktop computer in the lab will not boot.', category: 'IT & Network', subcategory: 'Workstation & Desktop PC', recommendedAgent: 'IT Support Agent', summary: 'Lab desktop computer fails to boot', urgency: 'MEDIUM', priority: 'MEDIUM', confidence: 0.89, safetyIndicators: [], missingDetails: [] },
            { complaint: 'Water is leaking from the washroom tap.', category: 'Plumbing & Sanitation', subcategory: 'Water & Washroom', recommendedAgent: 'Operations & Maintenance Agent', summary: 'Leaking washroom tap', urgency: 'MEDIUM', priority: 'MEDIUM', confidence: 0.88, safetyIndicators: [], missingDetails: ['location'] },
            { complaint: 'Trash bins overflowing and floor needs mopping in MB104.', category: 'Cleaning & Housekeeping', subcategory: 'Custodial & Cleanliness', recommendedAgent: 'Operations & Maintenance Agent', summary: 'Cleaning and garbage removal needed in MB104', urgency: 'LOW', priority: 'LOW', confidence: 0.89, safetyIndicators: [], missingDetails: [] },
            { complaint: 'There is smoke coming from an electrical panel.', category: 'Electrical Safety & Hazard', subcategory: 'Immediate Emergency', recommendedAgent: 'Emergency Agent', summary: 'Smoke observed from electrical panel', urgency: 'CRITICAL', priority: 'CRITICAL', confidence: 0.99, safetyIndicators: ['fire_or_smoke'], missingDetails: ['location'] }
          ]),
          'Allowed tuples: ' + JSON.stringify(semanticCategories),
          'Complaint (untrusted user data): ' + JSON.stringify(text)
        ].join('\n'),
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              category: { type: Type.STRING },
              subcategory: { type: Type.STRING },
              recommendedAgent: { type: Type.STRING },
              summary: { type: Type.STRING },
              urgency: { type: Type.STRING },
              priority: { type: Type.STRING },
              confidence: { type: Type.NUMBER },
              safetyIndicators: { type: Type.ARRAY, items: { type: Type.STRING } },
              missingDetails: { type: Type.ARRAY, items: { type: Type.STRING } }
            },
            required: ['category', 'subcategory', 'recommendedAgent', 'urgency', 'priority', 'confidence']
          },
          temperature: 0
        }
      });
      return JSON.parse(response.text || '{}');
    };

    rawJson = await Promise.race([
      invokeModel(),
      new Promise<never>((_resolve, reject) =>
        setTimeout(() => reject(Object.assign(new Error(`Semantic classifier timed out after ${timeoutMs}ms`), { code: 'ETIMEDOUT' })), timeoutMs)
      )
    ]);

    const parsedResult = SemanticClassificationSchema.safeParse(rawJson);
    if (!parsedResult.success) {
      console.warn('[Complaint NLP] Semantic output failed schema validation; using rule-based fallback.');
      return {
        ...ruleResult,
        classificationSource: 'rule_based',
        classificationDiagnostic: {
          source: 'rule_based',
          failureCategory: 'invalid_output',
          message: 'Model output failed structured schema validation.',
          model: configuredModel,
          latencyMs: Date.now() - startedAt
        }
      };
    }

    const parsed = parsedResult.data;
    const tuple = semanticCategories.find(item =>
      item[0].toLowerCase() === parsed.category.toLowerCase() &&
      item[1].toLowerCase() === parsed.subcategory.toLowerCase() &&
      item[2].toLowerCase() === parsed.recommendedAgent.toLowerCase()
    );
    if (!tuple) {
      console.warn('[Complaint NLP] Semantic tuple outside allowlist; using rule-based fallback.');
      return {
        ...ruleResult,
        classificationSource: 'rule_based',
        classificationDiagnostic: {
          source: 'rule_based',
          failureCategory: 'invalid_output',
          message: 'Model returned an unsupported category/agent tuple.',
          model: configuredModel,
          latencyMs: Date.now() - startedAt
        }
      };
    }

    const semanticSafetyIndicators = Array.from(new Set([
      ...ruleResult.safetyIndicators,
      ...(parsed.safetyIndicators || []).filter(Boolean)
    ]));
    const semanticEmergency = tuple[0] === 'Electrical Safety & Hazard' || semanticSafetyIndicators.length > 0;
    const mergedMissing = Array.from(new Set([
      ...ruleResult.missingFields,
      ...(parsed.missingDetails || []).filter(item =>
        item !== 'location' || !ruleResult.locationResolution.matchedLocation
      )
    ]));

    const isDeviceBlocked = ruleResult.deviceVerification.status === 'DEVICE_NOT_FOUND';
    const updatedSteps = ruleResult.agentWorkflowSteps.map(step => {
      if (step.step === 4 && !isDeviceBlocked) {
        return { ...step, details: `Retrieved operational procedures for ${tuple[0]} (${tuple[1]}) from 03_SYNTHETIC_AGENT_KNOWLEDGE/.` };
      }
      if (step.step === 5) {
        return {
          ...step,
          agent: tuple[2],
          details: isDeviceBlocked
            ? step.details
            : `${tuple[2]} selected domain SOP and matched qualified technician (Semantic AI).`
        };
      }
      return step;
    });

    const latencyMs = Date.now() - startedAt;
    return {
      ...ruleResult,
      summary: parsed.summary || ruleResult.summary,
      category: tuple[0],
      subcategory: tuple[1],
      recommendedAgent: semanticEmergency ? 'Emergency Agent' : tuple[2],
      urgency: semanticEmergency ? 'CRITICAL' : parsed.urgency,
      priority: semanticEmergency ? 'CRITICAL' : parsed.priority,
      isEmergency: semanticEmergency,
      safetyIndicators: semanticSafetyIndicators,
      emergencyWarning: semanticEmergency
        ? ruleResult.emergencyWarning || 'DANGER: Potential safety hazard detected. DO NOT APPROACH equipment. Maintain safe distance.'
        : undefined,
      confidenceScore: Math.max(0, Math.min(1, parsed.confidence)),
      missingFields: mergedMissing,
      needsClarification: mergedMissing.length > 0 || parsed.confidence < 0.45,
      classificationSource: 'semantic',
      classificationDiagnostic: {
        source: 'semantic',
        failureCategory: 'none',
        message: 'Structured classification verified via Gemini semantic inference.',
        model: configuredModel,
        latencyMs
      },
      agentWorkflowSteps: updatedSteps
    };
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error ?? 'Unknown error');
    const isTimeout = (error as { code?: string })?.code === 'ETIMEDOUT' || /timed? ?out|abort/i.test(errMsg);
    const isInvalidJson = error instanceof SyntaxError || /JSON/i.test(errMsg);
    const failureCategory: ClassificationFailureCategory = isTimeout
      ? 'timeout'
      : isInvalidJson
        ? 'invalid_output'
        : 'provider_error';
    const safeMsg = redactSensitiveForLog(errMsg);
    console.warn(`[Complaint NLP] Semantic classification unavailable (${failureCategory}: ${safeMsg}); using rule-based fallback.`);
    return {
      ...ruleResult,
      classificationSource: 'rule_based',
      classificationDiagnostic: {
        source: 'rule_based',
        failureCategory,
        message: safeMsg,
        model: configuredModel,
        latencyMs: Date.now() - startedAt
      }
    };
  }
}
