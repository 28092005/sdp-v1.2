import React, { useState, useEffect } from 'react';
import { apiFetch } from '../apiFetch.ts';
import { DeviceVerificationResult, LocationItem, TicketItem, UserProfile, VenueDevice } from '../types.ts';
import { 
  AlertTriangle, 
  MapPin, 
  ShieldAlert, 
  CheckCircle2, 
  Clock, 
  Wrench, 
  Send, 
  Bot, 
  HelpCircle,
  RefreshCw,
  AlertOctagon,
  ArrowRight,
  Copy,
  GitBranch,
  ChevronDown,
  ChevronUp,
  Ban,
  Cpu,
  ShieldCheck,
  User,
  Calendar,
  Eye
} from 'lucide-react';
import { MultiAgentInspector } from './MultiAgentInspector.tsx';
import { TicketDetailsModal } from './TicketDetailsModal.tsx';

const TICKET_LIFECYCLE = ['Submitted', 'Supervisor Routed', 'Technician Assigned', 'In Progress', 'Resolved', 'Student Verified'];
const lifecyclePosition = (status: string) => {
  if (status === 'REMOVED') return -1;
  if (status === 'CLOSED_VERIFIED' || status === 'RESOLVED') return 5;
  if (status === 'WORK_SUBMITTED') return 4;
  if (status === 'IN_PROGRESS' || status === 'REOPENED_DISPUTED') return 3;
  if (status === 'ASSIGNED') return 2;
  if (status === 'REJECTED') return 1;
  return 1;
};

interface ComplaintPortalProps {
  locations: LocationItem[];
  currentUser: UserProfile;
  tickets?: TicketItem[];
  preselectedLocation?: LocationItem | null;
  initialComplaintText?: string;
  onNavigateToDecisionCenter: () => void;
  onNavigateToRAG?: () => void;
  onRefreshTickets?: () => void;
}

export const ComplaintPortal: React.FC<ComplaintPortalProps> = ({
  locations,
  currentUser,
  tickets: parentTickets,
  preselectedLocation,
  initialComplaintText,
  onNavigateToDecisionCenter,
  onNavigateToRAG,
  onRefreshTickets
}) => {
  const [complaintText, setComplaintText] = useState(initialComplaintText || '');
  const [analyzing, setAnalyzing] = useState(false);
  const [nlpAnalysis, setNlpAnalysis] = useState<any>(null);
  const [showAgentInspector, setShowAgentInspector] = useState(true);
  const [selectedLocationId, setSelectedLocationId] = useState<string>('');
  const [isManualLocation, setIsManualLocation] = useState(false);
  const [myTickets, setMyTickets] = useState<TicketItem[]>([]);
  const [selectedTicketDetail, setSelectedTicketDetail] = useState<TicketItem | null>(null);
  const [followedTicketIds, setFollowedTicketIds] = useState<string[]>([]);
  const [knowledgeChangelog, setKnowledgeChangelog] = useState<any[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submissionSuccess, setSubmissionSuccess] = useState<string | null>(null);
  const [submissionError, setSubmissionError] = useState<{
    headline: string;
    message: string;
    availableDevices?: VenueDevice[];
    suggestedVenues?: Array<{ locationId: string; displayName: string; floorId: string }>;
  } | null>(null);
  const deviceVerification = nlpAnalysis?.deviceVerification as DeviceVerificationResult | undefined;
  const selectedVenue = locations.find(location => location.locationId === selectedLocationId);

  useEffect(() => {
    if (initialComplaintText) {
      setComplaintText(initialComplaintText);
      setIsManualLocation(false);
    }
  }, [initialComplaintText]);

  // Auto-fill if preselectedLocation is passed
  useEffect(() => {
    if (preselectedLocation) {
      setSelectedLocationId(preselectedLocation.locationId);
      setIsManualLocation(true);
      setComplaintText(`Issue in ${preselectedLocation.displayName}: `);
    }
  }, [preselectedLocation]);

  // Load user tickets — sync with App state and refresh via server
  const fetchTickets = async () => {
    try {
      const res = await apiFetch('/api/tickets', { cache: 'no-store' });
      const data = await res.json();
      const all: TicketItem[] = data.tickets || [];
      setMyTickets(all.filter(t => t.requester_id === currentUser.id || (Array.isArray(t.followers) && t.followers.includes(currentUser.id))));
      onRefreshTickets?.();
    } catch (err) {
      console.error('Error fetching tickets:', err);
    }
  };

  useEffect(() => {
    if (parentTickets) {
      setMyTickets(
        parentTickets.filter(
          t => t.requester_id === currentUser.id || (Array.isArray(t.followers) && t.followers.includes(currentUser.id))
        )
      );
    }
  }, [parentTickets, currentUser.id]);

  const fetchKnowledgeChangelog = async () => {
    try {
      const response = await apiFetch('/api/knowledge/changelog');
      const data = await response.json();
      if (response.ok) setKnowledgeChangelog(data.entries || []);
    } catch (error) {
      console.error('Could not load the public knowledge changelog:', error);
    }
  };

  useEffect(() => {
    fetchTickets();
    void fetchKnowledgeChangelog();
  }, [currentUser]);

  // Debounced NLP & Venue-Device Verification analysis
  useEffect(() => {
    setSubmissionError(null);
    if (!complaintText.trim() || complaintText.length < 4) {
      setNlpAnalysis(null);
      return;
    }

    const timer = setTimeout(async () => {
      setAnalyzing(true);
      try {
        const res = await apiFetch('/api/complaints/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: complaintText,
            locationId: isManualLocation && selectedLocationId ? selectedLocationId : undefined
          })
        });
        const data = await res.json();
        setNlpAnalysis(data);

        // Auto-sync resolved location when user hasn't manually pinned a venue
        if (!isManualLocation) {
          if (data.locationResolution?.matchedLocation) {
            setSelectedLocationId(data.locationResolution.matchedLocation.locationId);
          } else {
            setSelectedLocationId('');
          }
        }
      } catch (err) {
        console.error('Error analyzing complaint:', err);
      } finally {
        setAnalyzing(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [complaintText, selectedLocationId, isManualLocation]);

  const handleSelectVenue = (locId: string) => {
    setSelectedLocationId(locId);
    setIsManualLocation(Boolean(locId));
    setSubmissionError(null);
    setSubmissionSuccess(null);
  };

  const handleQuickDeviceReport = (device: VenueDevice, venue: LocationItem) => {
    setSelectedLocationId(venue.locationId);
    setIsManualLocation(true);
    setComplaintText(`The ${device.label} is not working in ${venue.displayName}.`);
    setSubmissionError(null);
    setSubmissionSuccess(null);
  };

  const handleSwitchSuggestedVenue = (venue: { locationId: string; displayName: string }) => {
    setSelectedLocationId(venue.locationId);
    setIsManualLocation(true);
    setSubmissionError(null);
  };

  const submitComplaint = async (forceSeparate = false) => {
    if (!complaintText.trim() || submitting) return;
    setSubmitting(true);
    setSubmissionSuccess(null);
    setSubmissionError(null);
    try {
      const res = await apiFetch('/api/complaints/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: complaintText,
          locationId: selectedLocationId || undefined,
          forceSeparate
        })
      });
      const data = await res.json();
      if (!res.ok || data.blocked || data.status === 'DEVICE_NOT_FOUND' || data.status === 'DUPLICATE_REVIEW') {
        const dv: DeviceVerificationResult | undefined = data.analysis?.deviceVerification;
        const isDuplicateReview = data.status === 'DUPLICATE_REVIEW';
        const isDeviceNotFound = data.status === 'DEVICE_NOT_FOUND' || dv?.status === 'DEVICE_NOT_FOUND';
        setSubmissionError({
          headline: isDuplicateReview
            ? 'Possible Duplicate Incident · Review Required'
            : isDeviceNotFound
              ? (dv?.headline || 'Object / Device Not Found in Selected Venue')
              : (data.recommendation ? 'Submission Blocked by Operations Review' : 'Submission Blocked'),
          message: isDuplicateReview || !isDeviceNotFound
            ? (data.recommendation || dv?.message || 'The request was not submitted.')
            : (dv?.message || data.recommendation || 'Reported object does not exist in selected venue.'),
          availableDevices: dv?.availableDevicesInVenue,
          suggestedVenues: dv?.suggestedVenuesWithDevice
        });
        if (data.analysis) setNlpAnalysis(data.analysis);
        return;
      }
      if (data.status === 'CLARIFICATION_REQUIRED' || !data.createdTicketId) {
        setSubmissionError({
          headline: data.status === 'CLARIFICATION_REQUIRED' ? 'Venue & Issue Clarification Required' : 'Submission Not Completed',
          message: data.recommendation || data.error || 'Please provide clearer issue details and select a valid campus venue before submitting.'
        });
        if (data.analysis) setNlpAnalysis(data.analysis);
        return;
      }
      const sourceLabel = data.classificationSource === 'semantic' ? 'Semantic AI' : 'Rule-Based Fallback';
      const emergencyNote = data.status === 'EMERGENCY_ESCALATED' ? ' CRITICAL SAFETY ESCALATION active.' : '';
      const notifNote = data.notificationStatus === 'FAILED' ? ' (Ticket saved; admin notification delivery failed and was logged.)' : '';
      setSubmissionSuccess(
        `Ticket ${data.createdTicketId} created (${data.status}) via ${sourceLabel} · ${data.agentName}. Approval queue: ${data.approvalRequestId || 'Queued'}.${emergencyNote}${notifNote}`
      );
      setComplaintText('');
      setNlpAnalysis(null);
      setSelectedLocationId('');
      setIsManualLocation(false);
      fetchTickets();
    } catch (err) {
      console.error('Error submitting complaint:', err);
      setSubmissionError({
        headline: 'Submission Error',
        message: 'Could not reach the verification server. Please try again.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitComplaint(false);
  };

  const followExistingTicket = async (ticketId: string) => {
    try {
      const response = await apiFetch('/api/tickets/' + encodeURIComponent(ticketId) + '/follow', { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not follow that ticket.');
      setFollowedTicketIds(previous => Array.from(new Set([...previous, ticketId])));
      setSubmissionSuccess('Following ' + ticketId + '. Affected count: ' + data.ticket.affected_count + '.');
      fetchTickets();
    } catch (error) {
      setSubmissionError({ headline: 'Could Not Follow Ticket', message: error instanceof Error ? error.message : 'Please try again.' });
    }
  };

  const isDeviceBlocked = deviceVerification?.status === 'DEVICE_NOT_FOUND';

  const sampleComplaints = [
    'The projector is not working in MB106.',
    'PC not working in MB 206.',
    "Projector not working in Boys' Toilet (Ground Floor).",
    '3D printer jammed in Exploration Lab.',
    'Wi-Fi is not working in Lab 2.',
    'The water cooler near the canteen is leaking.'
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8">
      {/* Header Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-xl sm:text-2xl font-black text-white">
              Campus Operations &amp; Maintenance Portal
            </h1>
            <span className="px-2.5 py-0.5 text-xs font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-full">
              Location-Aware NLP &amp; Multi-Agent
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl">
            Submit classroom equipment, IT connectivity, plumbing, or electrical issues. The system automatically identifies the exact room, retrieves past repair history, matches standard operational procedures, and routes to specialist technicians.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setShowAgentInspector(!showAgentInspector)}
            className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 text-xs font-bold rounded-xl flex items-center space-x-2 transition-all cursor-pointer"
          >
            <Bot className="w-4 h-4 text-sky-400" />
            <span>{showAgentInspector ? 'Hide Agent Roles' : 'Explore 5 AI Agents'}</span>
            {showAgentInspector ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          <button
            onClick={onNavigateToDecisionCenter}
            hidden={currentUser.role !== 'admin'}
            className="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs rounded-xl flex items-center space-x-2 transition-all shadow cursor-pointer shrink-0"
          >
            <ShieldAlert className="w-4 h-4" />
            <span>AI Decision Center</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Multi-Agent Architecture & Live Verification Hub */}
      {showAgentInspector && (
        <MultiAgentInspector
          onRunScenario={(text, actionType) => {
            if (actionType === 'rag' && onNavigateToRAG) {
              onNavigateToRAG();
            } else {
              setComplaintText(text);
              window.scrollTo({ top: 350, behavior: 'smooth' });
            }
          }}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Submission Form & Real-time NLP Analysis (7 cols) */}
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
            <h2 className="text-base font-bold text-white flex items-center space-x-2">
              <Wrench className="w-4 h-4 text-amber-400" />
              <span>Report an Issue</span>
            </h2>

            {/* Quick Test Chips */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-slate-400">
                Test Venue-Device Verification &amp; Routing Examples:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {sampleComplaints.map((c, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      setIsManualLocation(false);
                      setSelectedLocationId('');
                      setComplaintText(c);
                    }}
                    className={`text-[11px] px-2.5 py-1 rounded border transition-colors text-left cursor-pointer ${
                      c.includes('MB 206') || c.includes('Toilet')
                        ? 'bg-rose-950/30 hover:bg-rose-950/60 text-rose-300 border-rose-500/40'
                        : 'bg-slate-950 hover:bg-slate-800 text-slate-300 border-slate-800'
                    }`}
                  >
                    "{c}"
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 pt-2">
              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                  Describe the Issue
                </label>
                <textarea
                  rows={3}
                  value={complaintText}
                  onChange={(e) => setComplaintText(e.target.value)}
                  placeholder="e.g. Projector problem in MB106, or Wi-Fi not working in Lab 2..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  required
                />
              </div>

              {/* Real-time NLP Feedback Box */}
              {analyzing && (
                <div className="flex items-center space-x-2 text-xs text-amber-400 bg-slate-950 p-3 rounded-xl border border-slate-800">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Analyzing complaint intent, location mentions, and category...</span>
                </div>
              )}

              {nlpAnalysis && (
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3 text-xs">
                  {/* Emergency Warning Banner if hazard detected */}
                  {nlpAnalysis.isEmergency && (
                    <div className="p-3 bg-rose-950/80 border-2 border-rose-500 rounded-lg flex items-start space-x-2 text-rose-200">
                      <AlertOctagon className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-black text-white text-sm">CRITICAL SAFETY ALERT</div>
                        <p className="mt-0.5 font-medium">{nlpAnalysis.emergencyWarning}</p>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-800/80">
                    <span className="text-[11px] font-semibold text-slate-300 truncate">
                      {nlpAnalysis.summary || nlpAnalysis.issue}
                    </span>
                    <span
                      title={nlpAnalysis.classificationDiagnostic?.message || ''}
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                        nlpAnalysis.classificationSource === 'semantic'
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/60'
                          : 'bg-slate-900 text-amber-300 border border-slate-700'
                      }`}
                    >
                      {nlpAnalysis.classificationSource === 'semantic' ? 'Semantic AI' : 'Rule-Based Fallback'}
                    </span>
                  </div>

                  {Array.isArray(nlpAnalysis.safetyIndicators) && nlpAnalysis.safetyIndicators.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {nlpAnalysis.safetyIndicators.map((indicator: string) => (
                        <span key={indicator} className="px-2 py-0.5 rounded bg-rose-950/70 border border-rose-500/40 text-rose-200 text-[10px] font-mono">
                          safety: {indicator}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="bg-slate-900 p-2 rounded border border-slate-800">
                      <div className="text-[10px] text-slate-400 uppercase">Category</div>
                      <div className="font-semibold text-amber-300 truncate">{nlpAnalysis.category}</div>
                    </div>
                    <div className="bg-slate-900 p-2 rounded border border-slate-800">
                      <div className="text-[10px] text-slate-400 uppercase">Priority</div>
                      <div className={`font-semibold ${
                        nlpAnalysis.priority === 'CRITICAL' ? 'text-rose-400' :
                        nlpAnalysis.priority === 'HIGH' ? 'text-amber-400' : 'text-slate-300'
                      }`}>
                        {nlpAnalysis.priority}
                      </div>
                    </div>
                    <div className="bg-slate-900 p-2 rounded border border-slate-800">
                      <div className="text-[10px] text-slate-400 uppercase">Routed Agent</div>
                      <div className="font-semibold text-sky-400 truncate">{nlpAnalysis.recommendedAgent}</div>
                    </div>
                    <div className="bg-slate-900 p-2 rounded border border-slate-800">
                      <div className="text-[10px] text-slate-400 uppercase">NLP Confidence</div>
                      <div className="font-semibold text-emerald-400">{Math.round(nlpAnalysis.confidenceScore * 100)}%</div>
                    </div>
                  </div>

                  {/* Location Resolution Status */}
                  <div className="pt-1">
                    {nlpAnalysis.locationResolution.isAmbiguous ? (
                      <div className="p-3 bg-amber-950/60 border border-amber-600/50 rounded-lg space-y-2">
                        <div className="flex items-center space-x-1.5 text-amber-300 font-bold">
                          <HelpCircle className="w-4 h-4" />
                          <span>Location Disambiguation Required</span>
                        </div>
                        <p className="text-slate-200">
                          {nlpAnalysis.locationResolution.clarificationQuestion}
                        </p>
                        <div className="flex flex-wrap gap-2 pt-1">
                          {nlpAnalysis.locationResolution.candidates.map((cand: LocationItem) => (
                            <button
                              key={cand.locationId}
                              type="button"
                              onClick={() => handleSelectVenue(cand.locationId)}
                              className={`px-3 py-1.5 rounded-md font-bold text-xs transition-all cursor-pointer ${
                                selectedLocationId === cand.locationId
                                  ? 'bg-amber-400 text-slate-950 shadow'
                                  : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700'
                              }`}
                            >
                              {cand.displayName} ({cand.floorId})
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : nlpAnalysis.locationResolution.matchedLocation ? (
                      <div className="flex items-center justify-between p-2.5 bg-emerald-950/40 border border-emerald-800/60 rounded-lg">
                        <div className="flex items-center space-x-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                          <span className="font-semibold text-slate-200">
                            Venue Resolved: {nlpAnalysis.locationResolution.matchedLocation.displayName}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono bg-emerald-900 text-emerald-300 px-2 py-0.5 rounded">
                          {nlpAnalysis.locationResolution.matchedLocation.locationId}
                        </span>
                      </div>
                    ) : (
                      <div className="p-2.5 bg-slate-900 border border-slate-800 rounded-lg text-slate-400 flex items-center justify-between">
                        <span>No exact campus room detected. Please select from directory below.</span>
                        <HelpCircle className="w-4 h-4 text-slate-500" />
                      </div>
                    )}
                  </div>

                  {/* VENUE EQUIPMENT & DEVICE VERIFICATION GATE */}
                  {deviceVerification && deviceVerification.checked && (
                    <div
                      className={`p-4 rounded-xl border-2 space-y-2.5 transition-all ${
                        deviceVerification.status === 'DEVICE_NOT_FOUND'
                          ? 'bg-rose-500/15 border-rose-500 shadow-lg'
                          : deviceVerification.status === 'VERIFIED'
                          ? 'bg-emerald-500/10 border-emerald-500/60'
                          : 'bg-slate-900 border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center space-x-2">
                          {deviceVerification.status === 'DEVICE_NOT_FOUND' ? (
                            <Ban className="w-5 h-5 text-rose-400 shrink-0" />
                          ) : deviceVerification.status === 'VERIFIED' ? (
                            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                          ) : (
                            <Cpu className="w-4 h-4 text-sky-400 shrink-0" />
                          )}
                          <span
                            className={`font-black text-xs uppercase tracking-wider ${
                              deviceVerification.status === 'DEVICE_NOT_FOUND'
                                ? 'text-rose-300'
                                : deviceVerification.status === 'VERIFIED'
                                ? 'text-emerald-300'
                                : 'text-sky-300'
                            }`}
                          >
                            {deviceVerification.headline}
                          </span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                            deviceVerification.status === 'DEVICE_NOT_FOUND'
                              ? 'bg-rose-600 text-white'
                              : deviceVerification.status === 'VERIFIED'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {deviceVerification.status === 'DEVICE_NOT_FOUND'
                            ? 'BLOCKED — NOT SENT TO ADMIN'
                            : deviceVerification.status}
                        </span>
                      </div>

                      <p
                        className={`text-xs font-medium leading-relaxed ${
                          deviceVerification.status === 'DEVICE_NOT_FOUND'
                            ? 'text-rose-200'
                            : 'text-slate-200'
                        }`}
                      >
                        {deviceVerification.message}
                      </p>

                      {deviceVerification.status === 'VERIFIED' && deviceVerification.matchedDevices.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {deviceVerification.matchedDevices.map((d) => (
                            <span
                              key={d.deviceKey}
                              className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-emerald-950/70 border border-emerald-600/50 text-emerald-300 text-[11px] font-semibold"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>
                                {d.label} (Qty: {d.quantity})
                                {d.assetId ? ` · ${d.assetId}` : ''}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}

                      {deviceVerification.status === 'DEVICE_NOT_FOUND' && (
                        <div className="space-y-2.5 pt-1 border-t border-rose-500/30">
                          {deviceVerification.availableDevicesInVenue.length > 0 && (
                            <div>
                              <div className="text-[10px] font-bold uppercase tracking-wider text-rose-200/90 mb-1">
                                Devices Actually Installed in {deviceVerification.venueName}:
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {deviceVerification.availableDevicesInVenue.map((d) => (
                                  <span
                                    key={d.deviceKey}
                                    className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200 text-[10px] font-medium"
                                  >
                                    {d.label} ({d.quantity})
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}

                          {deviceVerification.suggestedVenuesWithDevice.length > 0 && (
                            <div>
                              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300 mb-1">
                                Did you mean one of these venues where "{deviceVerification.missingDevices[0]?.label}" is installed?
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {deviceVerification.suggestedVenuesWithDevice.map((sv) => (
                                  <button
                                    key={sv.locationId}
                                    type="button"
                                    onClick={() => handleSwitchSuggestedVenue(sv)}
                                    className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 text-amber-200 text-[11px] font-bold transition-colors cursor-pointer"
                                  >
                                    Switch to {sv.displayName} [{sv.locationId}]
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Duplicate Detection Alert Card */}
                  {((nlpAnalysis.duplicateMatches?.length ? nlpAnalysis.duplicateMatches : nlpAnalysis.potentialDuplicates) || []).length > 0 && (
                    <div className="p-3.5 bg-amber-950/70 border-2 border-amber-500/70 rounded-xl space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2 text-amber-300 font-black text-xs uppercase tracking-wider">
                          <Copy className="w-4 h-4 text-amber-400" />
                          <span>Duplicate / Recurring Incident Detected</span>
                        </div>
                        <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-500 text-slate-950 rounded font-mono">
                          {(nlpAnalysis.duplicateMatches?.[0]?.similarity ?? nlpAnalysis.potentialDuplicates?.[0]?.similarity ?? nlpAnalysis.potentialDuplicates?.[0]?.similarityScore ?? 0)}% Similarity Match
                        </span>
                      </div>

                      <div className="space-y-2">
                        {(nlpAnalysis.duplicateMatches?.length ? nlpAnalysis.duplicateMatches : nlpAnalysis.potentialDuplicates || []).map((dup: any) => (
                          <div key={dup.ticketId} className="bg-slate-900/90 border border-amber-500/30 p-2.5 rounded-lg space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-mono font-bold text-amber-300">{dup.ticketId}</span>
                              <span className="px-1.5 py-0.5 text-[9px] font-semibold bg-slate-800 text-slate-300 rounded border border-slate-700">
                                Status: {dup.status}
                              </span>
                            </div>
                            <div className="font-semibold text-white text-xs">{dup.title}</div>
                            <div className="text-[11px] text-slate-400">
                              Location: <span className="text-slate-200">{dup.locationSnapshot || dup.location_snapshot}</span>
                            </div>
                            {(dup.resolutionNotes || dup.previousResolution || dup.resolution_notes) && (
                              <div className="text-[11px] text-slate-300 bg-slate-950/80 p-1.5 rounded border border-slate-800">
                                <span className="text-[10px] text-amber-400 font-semibold block">Previous Resolution:</span>
                                {dup.resolutionNotes || dup.previousResolution || dup.resolution_notes}
                              </div>
                            )}
                            <div className="mt-2 flex flex-wrap gap-2">
                              <button type="button" disabled={submitting || followedTicketIds.includes(dup.ticketId)}
                                onClick={() => void followExistingTicket(dup.ticketId)}
                                className="rounded-lg border border-sky-500/40 px-2.5 py-1.5 text-[10px] font-bold text-sky-300 disabled:opacity-50">
                                {followedTicketIds.includes(dup.ticketId) ? 'Following' : 'Follow / Upvote'}
                              </button>
                              <button type="button" disabled={submitting || isDeviceBlocked}
                                onClick={() => void submitComplaint(true)}
                                className="rounded-lg border border-amber-500/50 px-2.5 py-1.5 text-[10px] font-bold text-amber-200 disabled:opacity-50">
                                Submit as Separate Issue
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      <p className="text-[11px] text-amber-200/90 leading-tight">
                        Review a matching ticket before creating another dispatch. Following adds this report to its affected count.
                      </p>
                    </div>
                  )}

                  {/* Multi-Agent Workflow Pipeline Trace */}
                  {nlpAnalysis.agentWorkflowSteps && nlpAnalysis.agentWorkflowSteps.length > 0 && (
                    <div className="pt-2 border-t border-slate-800 space-y-2">
                      <div className="flex items-center justify-between text-slate-400 text-[11px]">
                        <span className="font-bold uppercase tracking-wider text-slate-300 flex items-center space-x-1.5">
                          <GitBranch className="w-3.5 h-3.5 text-sky-400" />
                          <span>Multi-Agent Execution Pipeline Trace</span>
                        </span>
                        <span className="font-mono text-[10px] text-sky-400">
                          {nlpAnalysis.agentWorkflowSteps.length} Agents &amp; Gates Active
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        {nlpAnalysis.agentWorkflowSteps.map((step: any) => (
                          <div 
                            key={step.step}
                            className="flex items-start space-x-2.5 p-2 rounded-lg bg-slate-900 border border-slate-800/80 text-[11px]"
                          >
                            <span className="w-5 h-5 rounded-full bg-slate-800 border border-slate-700 text-amber-400 flex items-center justify-center font-bold text-[10px] shrink-0 mt-0.5">
                              {step.step}
                            </span>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-slate-200">{step.agent}</span>
                                <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-slate-800 text-emerald-400 border border-emerald-900/50">
                                  {step.status}
                                </span>
                              </div>
                              <div className="text-[11px] font-medium text-amber-300/90">{step.action}</div>
                              <p className="text-[10px] text-slate-400 mt-0.5 leading-snug">{step.details}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Location Selector Dropdown */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                    Confirm Venue in Campus Directory
                  </label>
                  {isManualLocation && selectedLocationId && (
                    <button
                      type="button"
                      onClick={() => handleSelectVenue('')}
                      className="text-[11px] text-amber-400 hover:underline cursor-pointer"
                    >
                      Reset to Auto-Detect
                    </button>
                  )}
                </div>
                <select
                  value={selectedLocationId}
                  onChange={(e) => handleSelectVenue(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                >
                  <option value="">-- Choose or auto-detect campus venue --</option>
                  {locations.map((loc) => (
                    <option key={loc.locationId} value={loc.locationId}>
                      {loc.displayName} [{loc.locationId}] — {loc.buildingId} ({loc.floorId})
                    </option>
                  ))}
                </select>
              </div>

              {/* Venue Installed Equipment & Devices Preview */}
              {selectedVenue && selectedVenue.devices && selectedVenue.devices.length > 0 && (
                <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center space-x-1.5 text-xs font-bold text-slate-200">
                      <Cpu className="w-4 h-4 text-amber-400" />
                      <span>Installed Equipment in {selectedVenue.displayName}</span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400">
                      {selectedVenue.devices.length} Device Types · Click chip to report
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedVenue.devices.map((dev: VenueDevice) => {
                      const isMatched = deviceVerification?.matchedDevices?.some(m => m.deviceKey === dev.deviceKey);
                      return (
                        <button
                          key={dev.deviceKey}
                          type="button"
                          onClick={() => handleQuickDeviceReport(dev, selectedVenue)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-all cursor-pointer flex items-center space-x-1 ${
                            isMatched
                              ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 font-bold'
                              : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
                          }`}
                          title={`${dev.category}${dev.model ? ` (${dev.model})` : ''} — Click to pre-fill issue`}
                        >
                          <span>{dev.label}</span>
                          <span className="text-[10px] font-mono text-amber-400">×{dev.quantity}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Submission Button */}
              <button
                type="submit"
                disabled={submitting || !complaintText.trim() || isDeviceBlocked || Boolean(nlpAnalysis?.duplicateMatches?.length || nlpAnalysis?.potentialDuplicates?.length)}
                className={`w-full py-3 font-bold text-sm rounded-xl flex items-center justify-center space-x-2 shadow-lg transition-all cursor-pointer ${
                  isDeviceBlocked
                    ? 'bg-rose-600/80 text-white border-2 border-rose-400 opacity-90 cursor-not-allowed'
                    : 'bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950'
                }`}
              >
                {isDeviceBlocked ? (
                  <>
                    <Ban className="w-4 h-4" />
                    <span>Blocked: Object / Device Not Found in Selected Venue</span>
                  </>
                ) : submitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Verifying Equipment &amp; Routing to Multi-Agent Supervisor...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>Verify Venue Equipment &amp; Submit to Campus AI Operations</span>
                  </>
                )}
              </button>

              {submissionError && (
                <div className="p-4 bg-rose-500/15 border-2 border-rose-500 rounded-xl text-xs space-y-2 shadow-lg">
                  <div className="flex items-center space-x-2 text-rose-300 font-black uppercase">
                    <Ban className="w-5 h-5 text-rose-400 shrink-0" />
                    <span>{submissionError.headline}{submissionError.headline === 'Venue Equipment Verified' ? ' (Verification Only)' : ' (Not Sent to Admin)'}</span>
                  </div>
                  <p className="text-rose-200 leading-relaxed">{submissionError.message}</p>
                  {submissionError.suggestedVenues && submissionError.suggestedVenues.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {submissionError.suggestedVenues.map(sv => (
                        <button
                          key={sv.locationId}
                          type="button"
                          onClick={() => handleSwitchSuggestedVenue(sv)}
                          className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 text-amber-200 text-[11px] font-bold cursor-pointer"
                        >
                          Select {sv.displayName} [{sv.locationId}]
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {submissionSuccess && (
                <div className="p-3 bg-emerald-950/80 border border-emerald-700 rounded-xl text-xs text-emerald-200 flex items-start space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <p>{submissionSuccess}</p>
                </div>
              )}
            </form>
          </div>
        </div>

        {/* Right Column: Submitted Tickets & Timeline (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white flex items-center space-x-2">
                <Clock className="w-4 h-4 text-amber-400" />
                <span>My Submitted Tickets</span>
              </h2>
              <span className="text-xs font-mono text-slate-400">
                {myTickets.length} Total
              </span>
            </div>

            <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1 scrollbar-thin">
              {myTickets.length > 0 ? (
                myTickets.map((t) => (
                  <div
                    key={t.ticket_id}
                    className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-amber-300">
                        {t.ticket_id}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        (t.status === 'RESOLVED' || t.status === 'CLOSED_VERIFIED') ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' :
                        t.status === 'WORK_SUBMITTED' ? 'bg-amber-950 text-amber-300 border border-amber-700' :
                        t.status === 'IN_PROGRESS' ? 'bg-violet-950 text-violet-300 border border-violet-800' :
                        t.status === 'ASSIGNED' ? 'bg-sky-950 text-sky-400 border border-sky-800' :
                        t.status === 'PENDING_APPROVAL' ? 'bg-amber-950 text-amber-400 border border-amber-800' :
                        'bg-slate-800 text-slate-300'
                      }`}>
                        {t.status === 'REMOVED' ? 'Removed by Admin' : t.status.replaceAll('_', ' ')}
                      </span>
                    </div>

                    <div className="font-semibold text-slate-200">
                      {t.title}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-400 text-[11px]">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-slate-500" />
                        {t.location_snapshot}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <User className="w-3 h-3 text-slate-500" />
                        {t.requester_name || currentUser.name}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-slate-500" />
                        {new Date(t.created_at).toLocaleString()}
                      </span>
                    </div>

                    {t.status === 'REMOVED' && t.removal_reason && (
                      <div className="p-2 rounded bg-rose-950/50 border border-rose-800 text-rose-200 text-[11px]">
                        <strong>Removed by Admin:</strong> {t.removal_reason}
                      </div>
                    )}
                    {t.resolution_notes && (
                      <div className="p-2 rounded bg-slate-900 border border-slate-800 text-emerald-300 text-[11px]">
                        <strong>{t.ticket_type === 'KNOWLEDGE_ESCALATION' ? 'Official Admin Answer:' : 'Technician resolution notes:'}</strong> {t.resolution_notes}
                      </div>
                    )}

                    {t.status !== 'REMOVED' && (
                      t.ticket_type === 'KNOWLEDGE_ESCALATION' ? (
                        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <strong className="text-[10px] uppercase tracking-wider text-slate-300">Knowledge escalation</strong>
                            <span className="text-[10px] text-slate-500">
                              {t.status === 'RESOLVED' ? 'Answer Published' : 'Awaiting Admin Answer'}
                            </span>
                          </div>
                          <ol className="grid grid-cols-3 gap-2">
                            {['Question Escalated', 'Admin Review', 'Published to KB'].map((step, index) => {
                              const pos = t.status === 'RESOLVED' ? 2 : 1;
                              const complete = index <= pos;
                              return (
                                <li key={step} className="flex items-center gap-1.5 text-[9px] leading-tight">
                                  <span className={'h-2 w-2 shrink-0 rounded-full ' + (complete ? 'bg-emerald-400' : 'bg-slate-700')} />
                                  <span className={complete ? 'text-emerald-200' : 'text-slate-500'}>{step}</span>
                                </li>
                              );
                            })}
                          </ol>
                        </div>
                      ) : (
                        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
                          <div className="mb-2 flex items-center justify-between gap-2"><strong className="text-[10px] uppercase tracking-wider text-slate-300">Ticket lifecycle</strong><span className="text-[10px] text-slate-500">{TICKET_LIFECYCLE[Math.max(0, lifecyclePosition(t.status))]}</span></div>
                          <ol className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                            {TICKET_LIFECYCLE.map((step, index) => {
                              const complete = index <= lifecyclePosition(t.status);
                              return <li key={step} className="flex items-center gap-1.5 text-[9px] leading-tight">
                                <span className={'h-2 w-2 shrink-0 rounded-full ' + (complete ? 'bg-emerald-400' : 'bg-slate-700')} />
                                <span className={complete ? 'text-emerald-200' : 'text-slate-500'}>{step}</span>
                              </li>;
                            })}
                          </ol>
                        </div>
                      )
                    )}

                    <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-900">
                      <span>Priority: {t.priority}{t.assigned_staff_name ? ` · Tech: ${t.assigned_staff_name}` : ''}</span>
                      <button
                        type="button"
                        onClick={() => setSelectedTicketDetail(t)}
                        className="inline-flex items-center gap-1 text-amber-400 hover:underline font-semibold cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Open Details</span>
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-6 text-center text-xs text-slate-500 bg-slate-950 rounded-xl">
                  No tickets logged under this account yet.
                </div>
              )}
            </div>
          </div>

          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl">
            <h2 className="text-sm font-bold text-white">Knowledge Base Changelog</h2>
            <p className="mt-1 text-[11px] text-slate-400">Public record of indexed and removed campus documents.</p>
            <div className="mt-3 space-y-2">
              {knowledgeChangelog.slice(0, 10).map(entry => (
                <article key={entry.id} className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs">
                  <div className="flex justify-between gap-2"><strong className="text-slate-200">{entry.title}</strong><span className={entry.action === 'REMOVED' ? 'text-rose-300' : 'text-emerald-300'}>{entry.action}</span></div>
                  <div className="mt-1 text-slate-500">{new Date(entry.updatedAt).toLocaleString()}</div>
                  {entry.reason && <p className="mt-1 text-slate-300">Removal reason: {entry.reason}</p>}
                </article>
              ))}
              {knowledgeChangelog.length === 0 && <p className="rounded-lg border border-dashed border-slate-700 p-3 text-xs text-slate-500">No knowledge base changes have been recorded yet.</p>}
            </div>
          </section>
        </div>
      </div>

      <TicketDetailsModal ticket={selectedTicketDetail} onClose={() => setSelectedTicketDetail(null)} />
    </div>
  );
};
