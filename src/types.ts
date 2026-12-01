export type UserRole = 'student' | 'faculty' | 'technician' | 'admin' | 'pending_staff';

const PRIORITY_ORDER: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
export function sortByPriority<T extends { priority: string; urgency: string; created_at: string }>(tickets: T[]): T[] {
  return [...tickets].sort((a, b) => {
    const pa = Math.min(PRIORITY_ORDER[a.priority] ?? 4, PRIORITY_ORDER[a.urgency] ?? 4);
    const pb = Math.min(PRIORITY_ORDER[b.priority] ?? 4, PRIORITY_ORDER[b.urgency] ?? 4);
    if (pa !== pb) return pa - pb;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  identifier?: string; // USN or Employee ID
  phone?: string;
  avatar?: string;
}

export interface NotificationItem {
  notification_id: string;
  recipient_role?: 'student' | 'faculty' | 'technician' | 'admin' | 'all';
  recipient_user_id?: string;
  recipient_email?: string;
  title: string;
  message: string;
  type: 'ASSIGNMENT' | 'WORK_SUBMITTED' | 'TICKET_VERIFIED' | 'TICKET_DISPUTED' | 'ANNOUNCEMENT' | 'APPROVAL_REQUIRED';
  ticket_id?: string;
  isRead: boolean;
  actionUrl?: string;
  created_at: string;
}

export interface VenueDevice {
  deviceKey: string;
  label: string;
  category: string;
  quantity: number;
  assetId?: string;
  model?: string;
  status: 'OPERATIONAL' | 'MAINTENANCE' | 'OFFLINE';
}

export interface DeviceVerificationResult {
  checked: boolean;
  venueId: string | null;
  venueName: string | null;
  detectedDeviceKeys: string[];
  detectedDeviceLabels: string[];
  status: 'VERIFIED' | 'DEVICE_NOT_FOUND' | 'NO_VENUE_SELECTED' | 'GENERAL_FACILITY';
  matchedDevices: VenueDevice[];
  missingDevices: Array<{ key: string; label: string }>;
  availableDevicesInVenue: VenueDevice[];
  suggestedVenuesWithDevice: Array<{ locationId: string; displayName: string; floorId: string }>;
  headline: string;
  message: string;
}

export interface LocationItem {
  locationId: string;
  displayName: string;
  officialName?: string;
  aliases: string[];
  campusId: string;
  parentLocationId?: string;
  buildingId: string;
  floorId: string;
  locationType: string;
  department?: string;
  description: string;
  nearbyLocationIds: string[];
  connectedLocationIds: string[];
  navigationInstructions?: string;
  coordinates?: { x: number; y: number };
  mapImageId?: string;
  status: 'verified' | 'provisional' | 'inactive' | 'retired';
  source: string;
  isVerified: boolean;
  notes?: string;
  devices?: VenueDevice[];
}

export interface TicketItem {
  ticket_id: string;
  ticket_type?: 'MAINTENANCE' | 'KNOWLEDGE_ESCALATION';
  title: string;
  description: string;
  question?: string;
  admin_answer?: string;
  answered_by?: string;
  answered_at?: string;
  qa_id?: string;
  category: string;
  subcategory?: string;
  location_id: string;
  location_snapshot: string;
  asset_id?: string;
  urgency: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: 'PENDING_APPROVAL' | 'PENDING_ANSWER' | 'ASSIGNED' | 'IN_PROGRESS' | 'WORK_SUBMITTED' | 'RESOLVED' | 'CLOSED_VERIFIED' | 'REOPENED_DISPUTED' | 'REJECTED' | 'REMOVED';
  followers?: string[];
  affected_count?: number;
  removal_reason?: string;
  removed_at?: string;
  removed_by?: string;
  requester_id: string;
  requester_name?: string;
  requester_email?: string;
  requester_department?: string;
  assigned_staff_id?: string;
  assigned_staff_name?: string;
  recommendation?: string;
  supervisor_approved: boolean;
  resolution_notes?: string;
  parts_replaced?: string;
  cost_inr?: number;
  work_submitted_at?: string;
  started_at?: string;
  resolved_at?: string;
  verified_at?: string;
  verification_rating?: number; // 1 to 5
  verification_feedback?: string;
  dispute_reason?: string;
  created_at: string;
  provenance: 'SYNTHETIC_DEMO' | 'OFFICIAL_KLE';
  summary?: string;
  classification_source?: 'semantic' | 'rule_based';
  safety_indicators?: string[];
  is_emergency?: boolean;
  duplicate_flag?: boolean;
  linked_duplicate_ticket_id?: string;
  notification_status?: 'SENT' | 'PARTIAL' | 'FAILED' | 'SKIPPED';
  trace_id?: string;
}

export interface KnowledgeQaItem {
  qaId: string;
  ticketId: string;
  question: string;
  normalizedQuestion: string;
  answer: string;
  answeredBy: string;
  answeredByName?: string;
  provenance: 'OFFICIAL_KLE' | 'SYNTHETIC_DEMO' | 'UPLOADED';
  sourceTitle?: string;
  status: 'ACTIVE' | 'ARCHIVED';
  createdAt: string;
  updatedAt: string;
}

export interface StaffItem {
  staff_id: string;
  user_id: string;
  full_name: string;
  category: string;
  specialization: string;
  assigned_locations: string[];
  is_available: boolean;
  contact_number: string;
}

export interface ApprovalItem {
  requestId: string;
  ticketId: string;
  proposedAction: string;
  proposedStaffId: string;
  proposedPriority: string;
  justification: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'MODIFIED';
  requestedByAgent: string;
  decidedBy?: string;
  decisionNotes?: string;
  createdAt: string;
}

export interface CampusImageItem {
  imageId: string;
  title: string;
  description: string;
  url: string;
  category: string;
  linkedLocationIds: string[];
  landmarks: Array<{ name: string; x: number; y: number; locationId?: string }>;
  uploadedAt: string;
}

export interface EvaluationItem {
  testId: string;
  name: string;
  criteria: string;
  status: 'PASSED' | 'FAILED';
  durationMs: number;
  input: string;
  expected: string;
  actual: string;
}

export interface EvaluationReport {
  runId: string;
  timestamp: string;
  totalTests: number;
  passedCount: number;
  failedCount: number;
  accuracyPercent: number;
  results: EvaluationItem[];
  categoryBreakdown: {
    locationResolution: { total: number; passed: number };
    agentRouting: { total: number; passed: number };
    ragRetrieval: { total: number; passed: number };
    emergencyHandling: { total: number; passed: number };
    accessControl: { total: number; passed: number };
  };
}
