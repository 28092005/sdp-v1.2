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

export function normalizeCampusInformalText(text: string): string {
  return text
    .replace(/\bprojctrs?\b|\bprojtr\b|\bprojectr\b|\bproj\b/gi, 'projector')
    .replace(/\b(wfi|wfii|wi\s*fii|wi-fi|wi\s+fi)\b/gi, 'wifi')
    .replace(/\binternet\s*not\s*wrking\b|\binet\b/gi, 'internet')
    .replace(/\b(wshrm|washrm|toilt|tiolet|washrum)\b/gi, 'washroom')
    .replace(/\b(swichboard|swtchboard|swich\s*board|swtch\s*brd)\b/gi, 'switchboard')
    .replace(/\b(fna|ffan)\b/gi, 'fan')
    .replace(/\b(prntr|printr)\b/gi, 'printer')
    .replace(/\b(cmptr|compter)\b/gi, 'computer')
    .replace(/\b(aircon|air\s*con)\b/gi, 'ac')
    .replace(/\b(borken|brokn|brkn|brokenn)\b/gi, 'broken')
    .replace(/\b(nt\s*wrkng|not\s*wrkin|not\s*workng|not\s*wrking|nt\s*working)\b/gi, 'not working')
    .replace(/\b(grnd\s*flr|grnd\s*floor|g\.?f\.?)\b/gi, 'ground floor')
    .replace(/\b(1st\s*flr|1st\s*floor|f\.?f\.?)\b/gi, 'first floor')
    .replace(/\b(2nd\s*flr|2nd\s*floor|s\.?f\.?)\b/gi, 'second floor')
    .replace(/\b(cantn|canten)\b/gi, 'canteen')
    .replace(/\b(libry|librry)\b/gi, 'library')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripNegatedClausesForExtraction(text: string): {
  cleanedText: string;
  hasCorrectionCue: boolean;
} {
  let cleaned = text;
  let hasCorrectionCue = /(?:\b(?:actually|sorry|i\s+meant|wait(?:\s*,?\s*no)?|instead(?:\s+of)?|rather\s+than)\b|\bnot\s+(?:in|at|from)\b|\bnot\s+(?:the\s+)?(?:ac|a\/c|projector|fan|light|wifi|pc|computer|printer|switchboard|water\s+cooler|tap|washroom|mb\s*\d{3}|room\s*\d{3}|lab\s*\d)\b)/i.test(text);

  // Pattern: "... in MB106, wait no MB105" / "... AC, actually I meant fan"
  const explicitWaitNo = cleaned.match(/^(.*?)\b(?:wait\s*,?\s*no|sorry\s*,?\s*i\s*meant|actually\s*,?\s*i\s*meant|actually\s*,?\s*it'?s|no\s+wait)\b\s*(.+)$/i);
  if (explicitWaitNo && explicitWaitNo[2].trim().length >= 2) {
    // Keep the action/context before location if the correction only names a room/device,
    // while removing the negated old room/device if identifiable.
    hasCorrectionCue = true;
    const before = explicitWaitNo[1];
    const after = explicitWaitNo[2];
    const cleanedBefore = before
      .replace(/\b(?:in|at|near|from)\s+(?:(?:mb|room)\s*\d{3}|lab\s*\d|canteen|library|ground floor|first floor|second floor)\b/gi, ' ')
      .replace(/\b(?:ac|a\/c|projector|fan|light|wifi|pc|computer|printer|tap|flush)\b/gi, ' ');
    cleaned = `${cleanedBefore} ${after}`.replace(/\s+/g, ' ').trim();
  }

  // Strip negated segments like "not the AC", "not in MB106", "instead of MB106"
  cleaned = cleaned
    .replace(/\b(?:not(?:\s+in|\s+at|\s+from)?|instead\s+of|rather\s+than)\s+(?:the\s+)?(?:(?:mb|room)\s*\d{3}|(?:first|second|ground)\s+floor\s+lab\s*\d|lab\s*\d|canteen|library|ac|a\/c|projector|fan|light|wifi|pc|computer|printer|switchboard|water\s+cooler|tap|washroom)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return { cleanedText: cleaned || text, hasCorrectionCue };
}

export function detectSafetyIndicators(text: string): string[] {
  const normalized = normalizeCampusInformalText(text);
  const safetyPatterns: Array<[string, RegExp]> = [
    ['electrical_spark', /\b(spark|sparks|sparking|short\s*circuit|live\s*wire)\b/i],
    ['fire_or_smoke', /\b(fire|smoke|smoking|flame|flames|burning|burnt\s+smell)\b/i],
    ['electric_shock', /\b(shock|electric\s*shock|electrocution)\b/i],
    ['explosion_or_gas', /\b(explosion|gas\s*leak|hazardous|chemical\s*spill)\b/i],
    ['structural_or_injury', /\b(collapse|collapsed|bleeding|severe\s*injury)\b/i]
  ];
  return safetyPatterns
    .filter(([, rx]) => rx.test(normalized))
    .map(([indicator]) => indicator);
}

export function resolveLocationFromText(text: string): LocationMatchResult {
  const normalizedInformal = normalizeCampusInformalText(text);
  const { cleanedText, hasCorrectionCue } = stripNegatedClausesForExtraction(normalizedInformal);
  const effectiveText = cleanedText;
  const normText = normalize(effectiveText);
  const locations: LocationRecord[] = db.getCollection<LocationRecord>('locations');

  // Exact ID match check first
  const exactIdMatches: LocationRecord[] = [];
  for (const loc of locations) {
    if (normText.includes(normalize(loc.locationId))) {
      exactIdMatches.push(loc);
    }
  }
  if (exactIdMatches.length === 1) {
    const loc = exactIdMatches[0];
    return {
      matchedLocation: loc,
      candidates: [loc],
      isAmbiguous: false,
      confidence: 0.98,
      extractedMention: loc.displayName
    };
  }
  if (exactIdMatches.length > 1) {
    return {
      matchedLocation: null,
      candidates: exactIdMatches,
      isAmbiguous: true,
      clarificationQuestion: `You mentioned multiple campus locations (${exactIdMatches.map(l => l.displayName).join(', ')}). Which location has the issue?`,
      confidence: 0.6,
      extractedMention: exactIdMatches.map(l => l.locationId).join(' / ')
    };
  }

  // Check for ambiguous "Lab 2" or "Lab 1" mentions without floor specification
  const hasLab2 = /\blab\s*2\b/i.test(effectiveText);
  const hasLab1 = /\blab\s*1\b/i.test(effectiveText);
  const hasFirstFloor = /\b(first|1st|ff)\b/i.test(effectiveText);
  const hasEntrance = /\b(entrance|gate|ext)\b/i.test(effectiveText);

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
  const matches: { loc: LocationRecord; score: number; mention: string; index: number }[] = [];

  for (const loc of locations) {
    const allNames = [loc.displayName, ...(loc.officialName ? [loc.officialName] : []), ...loc.aliases];
    for (const name of allNames) {
      const normName = normalize(name);
      if (normName.length < 3) continue;

      const idx = normText.indexOf(normName);
      if (idx >= 0) {
        let score = normName.length / 10 + (loc.isVerified ? 1 : 0.5);
        // Bonus for exact word boundaries
        const regex = new RegExp(`\\b${normName}\\b`, 'i');
        if (regex.test(normText)) {
          score += 2;
        }
        matches.push({ loc, score, mention: name, index: idx });
      }
    }
  }

  // Additional rule-based heuristics:
  // e.g. "MB106", "MB 106", "room 106" (collect all mentioned MB rooms to detect conflicts)
  const mbRegex = /\b(?:mb\s*|room\s*)?(10[4-7]|20[5-8])\b/gi;
  for (const mbMatch of effectiveText.matchAll(mbRegex)) {
    const roomNum = mbMatch[1];
    const targetId = roomNum.startsWith('1') ? `FF_MB${roomNum}` : `SF_MB${roomNum}`;
    const targetLoc = locations.find(l => l.locationId === targetId);
    if (targetLoc) {
      matches.push({ loc: targetLoc, score: 5.0, mention: `MB${roomNum}`, index: mbMatch.index ?? 0 });
    }
  }

  // Handle "first floor lab 1/2" or "entrance lab 1/2"
  if (hasLab2 && hasFirstFloor) {
    const ffLab2 = locations.find(l => l.locationId === 'FF_LAB_2');
    if (ffLab2) matches.push({ loc: ffLab2, score: 5.2, mention: 'Lab 2 First Floor', index: normText.indexOf('lab 2') });
  } else if (hasLab2 && hasEntrance) {
    const entLab2 = locations.find(l => l.locationId === 'ENT_LAB_2');
    if (entLab2) matches.push({ loc: entLab2, score: 5.2, mention: 'Lab 2 Entrance', index: normText.indexOf('lab 2') });
  }
  if (hasLab1 && hasFirstFloor) {
    const ffLab1 = locations.find(l => l.locationId === 'FF_LAB_1');
    if (ffLab1) matches.push({ loc: ffLab1, score: 5.2, mention: 'Lab 1 First Floor', index: normText.indexOf('lab 1') });
  } else if (hasLab1 && hasEntrance) {
    const entLab1 = locations.find(l => l.locationId === 'ENT_LAB_1');
    if (entLab1) matches.push({ loc: entLab1, score: 5.2, mention: 'Lab 1 Entrance', index: normText.indexOf('lab 1') });
  }

  // e.g. "toilet on the second floor" / "second floor washroom"
  if (/\b(toilet|washroom|restroom)\b/i.test(effectiveText) && /\b(second|2nd|sf)\b/i.test(effectiveText)) {
    const sfToilet = locations.find(l => l.locationId === 'SF_BOYS_TOILET');
    if (sfToilet) matches.push({ loc: sfToilet, score: 4.5, mention: 'Second floor toilet', index: normText.length });
  }

  // e.g. "toilet on ground floor"
  if (/\b(toilet|washroom|restroom)\b/i.test(effectiveText) && /\b(ground|gf)\b/i.test(effectiveText)) {
    const gfToilet = locations.find(l => l.locationId === 'GF_BOYS_TOILET');
    if (gfToilet) matches.push({ loc: gfToilet, score: 4.5, mention: 'Ground floor toilet', index: normText.length });
  }

  // e.g. "water cooler near the canteen"
  if (/\b(water|cooler|leak)\b/i.test(effectiveText) && /\bcanteen\b/i.test(effectiveText)) {
    const canteen = locations.find(l => l.locationId === 'FAC_CANTEEN');
    if (canteen) matches.push({ loc: canteen, score: 4.5, mention: 'Canteen water cooler', index: normText.indexOf('canteen') });
  }

  // Deduplicate by locationId keeping best score
  const byLocation = new Map<string, { loc: LocationRecord; score: number; mention: string; index: number }>();
  for (const m of matches) {
    const prev = byLocation.get(m.loc.locationId);
    if (!prev || m.score > prev.score) {
      byLocation.set(m.loc.locationId, m);
    }
  }
  const uniqueMatches = Array.from(byLocation.values()).sort((a, b) => b.score - a.score);

  // Check for conflicting equal-strength locations (e.g. "MB106 or MB105")
  const highStrengthMatches = uniqueMatches.filter(m => m.score >= 4.0);
  if (highStrengthMatches.length > 1) {
    // Avoid false conflict if one is just a parent/floor/campus containing the room
    const distinctRooms = highStrengthMatches.filter(m =>
      !['Campus', 'Building', 'Floor'].includes(m.loc.locationType)
    );
    if (distinctRooms.length > 1) {
      if (hasCorrectionCue) {
        // Pick the last mentioned room when the user self-corrected
        const latest = [...distinctRooms].sort((a, b) => b.index - a.index)[0];
        return {
          matchedLocation: latest.loc,
          candidates: [latest.loc],
          isAmbiguous: false,
          confidence: Math.min(0.95, latest.score / 5),
          extractedMention: latest.mention
        };
      }
      return {
        matchedLocation: null,
        candidates: distinctRooms.map(d => d.loc),
        isAmbiguous: true,
        clarificationQuestion: `You mentioned multiple rooms (${distinctRooms.map(d => d.loc.displayName).join(', ')}). Which room has the issue?`,
        confidence: 0.6,
        extractedMention: distinctRooms.map(d => d.mention).join(' vs ')
      };
    }
  }

  if (uniqueMatches.length > 0) {
    const top = uniqueMatches[0];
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
  const normalizedInformal = normalizeCampusInformalText(text);
  const { cleanedText: effectiveText } = stripNegatedClausesForExtraction(normalizedInformal);
  const norm = normalize(effectiveText);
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
  const deviceVerification = verifyVenueDevice(effectiveText, locRes.matchedLocation, locations);

  // Emergency & safety indicator detection (run on full normalized text so safety triggers are never stripped!)
  const safetyIndicators = detectSafetyIndicators(text);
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
  } else if (/\b(projector|screen|display|hdmi|mic|microphone|smartboard|audio|sound|speaker)\b/i.test(effectiveText)) {
    category = 'Classroom Equipment';
    subcategory = 'Projector & AV';
    equipmentOrAsset = 'Projector / Audio System';
    urgency = 'HIGH';
    priority = 'HIGH';
    recommendedAgent = 'Operations & Maintenance Agent';
  } else if (/\b(wifi|wi-fi|internet|network|lan|ssid|router|switch|ethernet|server)\b/i.test(effectiveText)) {
    category = 'IT & Network';
    subcategory = 'Wi-Fi & Connectivity';
    equipmentOrAsset = 'Cisco Access Point / Network';
    urgency = 'MEDIUM';
    priority = 'MEDIUM';
    recommendedAgent = 'IT Support Agent';
  } else if (/\b(pc|pcs|computer|computers|desktop|desktops|workstation|monitor|keyboard|mouse|cpu)\b/i.test(effectiveText)) {
    category = 'IT & Network';
    subcategory = 'Workstation & Desktop PC';
    equipmentOrAsset = 'Desktop PC / Workstation';
    urgency = 'MEDIUM';
    priority = 'MEDIUM';
    recommendedAgent = 'IT Support Agent';
  } else if (/\b(3d\s*printer|laser\s*cutter|cnc|iot\s*kit|arduino|raspberry\s*pi|oscilloscope|multimeter|soldering)\b/i.test(effectiveText)) {
    category = 'Maker & Lab Equipment';
    subcategory = 'Hardware & Prototyping Lab';
    equipmentOrAsset = 'Lab Prototyping Equipment';
    urgency = 'MEDIUM';
    priority = 'MEDIUM';
    recommendedAgent = 'Operations & Maintenance Agent';
  } else if (/\b(xerox|printer|copier|paper jam|toner|print|scanner)\b/i.test(effectiveText)) {
    category = 'Reprographics';
    subcategory = 'Photocopier & Printer';
    equipmentOrAsset = 'Canon Multifunction Copier / Printer';
    urgency = 'LOW';
    priority = 'LOW';
    recommendedAgent = 'IT Support Agent';
  } else if (/\b(water|tap|cooler|leak|pipe|toilet|flush|washroom|drainage|basin|sink|geyser)\b/i.test(effectiveText)) {
    category = 'Plumbing & Sanitation';
    subcategory = 'Water & Washroom';
    equipmentOrAsset = 'Water Cooler / Plumbing Valve';
    urgency = 'MEDIUM';
    priority = 'MEDIUM';
    recommendedAgent = 'Operations & Maintenance Agent';
  } else if (/\b(\bac\b|a\/c|air\s*condition(er|ing))\b/i.test(effectiveText)) {
    category = 'HVAC & Cooling';
    subcategory = 'Air Conditioning';
    equipmentOrAsset = 'Split / Cassette AC Unit';
    urgency = 'MEDIUM';
    priority = 'MEDIUM';
    recommendedAgent = 'Operations & Maintenance Agent';
  } else if (/\b(clean|cleaning|dirty|garbage|trash|dust|spill|sweep|mop|sanitiz|housekeeping)\b/i.test(effectiveText)) {
    category = 'Cleaning & Housekeeping';
    subcategory = 'Custodial & Cleanliness';
    equipmentOrAsset = 'Room / Facility Sanitation';
    urgency = 'LOW';
    priority = 'LOW';
    recommendedAgent = 'Operations & Maintenance Agent';
  } else if (/\b(spark|light|lights|tubelight|tube\s*light|bulb|electricity|power|switchboard|breaker|fan|fans)\b/i.test(effectiveText)) {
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
