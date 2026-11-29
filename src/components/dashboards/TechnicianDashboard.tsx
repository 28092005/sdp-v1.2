import React, { useState } from 'react';
import { apiFetch } from '../../apiFetch.ts';
import { LocationItem, TicketItem, UserProfile, sortByPriority } from '../../types.ts';
import { 
  Wrench, 
  CheckCircle2, 
  Clock, 
  MapPin, 
  AlertTriangle, 
  FileCheck, 
  DollarSign, 
  RefreshCw,
  Send,
  Star,
  Sparkles,
  Play,
  ArrowRight,
  ShieldCheck,
  X
} from 'lucide-react';

interface TechnicianDashboardProps {
  currentUser: UserProfile;
  tickets: TicketItem[];
  locations: LocationItem[];
  view: 'workload' | 'execution';
  onRefreshTickets: () => void;
}

export const TechnicianDashboard: React.FC<TechnicianDashboardProps> = ({
  currentUser,
  tickets,
  locations,
  view,
  onRefreshTickets
}) => {
  const [selectedTicketForWork, setSelectedTicketForWork] = useState<TicketItem | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [partsReplaced, setPartsReplaced] = useState('');
  const [costInr, setCostInr] = useState('0');
  const [submittingWork, setSubmittingWork] = useState(false);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'queue' | 'submitted' | 'closed'>('queue');

  // Technician's tickets (all or assigned)
  const myQueue = sortByPriority(tickets.filter(
    t => t.status === 'ASSIGNED' || t.status === 'IN_PROGRESS' || t.status === 'REOPENED_DISPUTED'
  ));
  const visibleQueue = myQueue.filter(ticket => view === 'workload'
    ? ticket.status !== 'IN_PROGRESS'
    : ticket.status === 'IN_PROGRESS');

  const awaitingVerification = tickets.filter(
    t => t.status === 'WORK_SUBMITTED'
  );

  const verifiedClosed = tickets.filter(
    t => t.status === 'CLOSED_VERIFIED' || t.status === 'RESOLVED'
  );

  const handleStartWork = async (ticket: TicketItem) => {
    try {
      await apiFetch(`/api/tickets/${ticket.ticket_id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'IN_PROGRESS',
        })
      });
      setSuccessToast(`Ticket ${ticket.ticket_id} status updated to IN_PROGRESS.`);
      onRefreshTickets();
    } catch (err) {
      console.error('Error starting work:', err);
    }
  };

  const handleSubmitResolution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketForWork || !resolutionNotes.trim()) return;

    setSubmittingWork(true);
    try {
      const res = await apiFetch(`/api/tickets/${selectedTicketForWork.ticket_id}/submit-work`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resolution_notes: resolutionNotes,
          parts_replaced: partsReplaced || 'None',
          cost_inr: Number(costInr) || 0,
        })
      });

      if (res.ok) {
        setSuccessToast(
          `Work submitted for ${selectedTicketForWork.ticket_id}! Ticket moved to 'WORK_SUBMITTED'. The user has been notified to inspect and verify.`
        );
        setSelectedTicketForWork(null);
        setResolutionNotes('');
        setPartsReplaced('');
        setCostInr('0');
        onRefreshTickets();
        setActiveTab('queue');
      }
    } catch (err) {
      console.error('Error submitting work resolution:', err);
    } finally {
      setSubmittingWork(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-7">
      {/* Technician Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-850 to-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-7 shadow-2xl flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex items-center space-x-2 text-xs">
            <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 font-semibold flex items-center space-x-1">
              <Wrench className="w-3.5 h-3.5" />
              <span>Field Technician Workboard</span>
            </span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-300 font-mono">Staff ID: {currentUser.identifier || 'EMP-TECH-108'}</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
            Welcome, {currentUser.name}
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
            {currentUser.department} • Dr. M. S. Sheshgiri Campus Operations
            <br />
            Inspect assigned faults, execute physical maintenance, and submit repair reports. Completed work enters verification queue for student/staff sign-off.
          </p>
        </div>

        {/* Action / Refresh */}
        <div className="flex items-center gap-3">
          <button
            onClick={onRefreshTickets}
            className="p-3 bg-slate-950/80 hover:bg-slate-850 border border-slate-800 rounded-2xl text-slate-300 hover:text-white transition-all flex items-center space-x-2 text-xs font-bold cursor-pointer"
          >
            <RefreshCw className="w-4 h-4 text-amber-400" />
            <span>Refresh Queue</span>
          </button>
        </div>
      </div>

      {successToast && (
        <div className="p-4 bg-emerald-950/70 border border-emerald-800 rounded-2xl text-emerald-300 text-xs flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successToast}</span>
          </div>
          <button
            onClick={() => setSuccessToast(null)}
            className="text-emerald-400 hover:text-white text-xs underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="rounded-2xl border border-slate-800 bg-slate-900 px-4 py-3 text-sm font-bold text-amber-300">
        {view === 'workload' ? 'Tab 1 ? Assigned Workload' : 'Tab 2 ? Work Execution & Resolution'}
      </div>

      {/* WORK QUEUE TAB */}
      {activeTab === 'queue' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Orders Assigned or In Progress</span>
            <span>{visibleQueue.length} tickets</span>
          </div>

          {myQueue.length === 0 ? (
            <div className="p-12 text-center border border-dashed border-slate-800 rounded-3xl bg-slate-900/40 space-y-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
              <h3 className="text-sm font-bold text-white">Work Queue Clear!</h3>
              <p className="text-xs text-slate-400">No active work orders pending physical repair.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visibleQueue.map((ticket) => {
                const isDisputed = ticket.status === 'REOPENED_DISPUTED';
                const isInProgress = ticket.status === 'IN_PROGRESS';
                const venue = locations.find(location => location.locationId === ticket.location_id);

                return (
                  <div
                    key={ticket.ticket_id}
                    className={`bg-slate-900 border rounded-2xl p-5 space-y-4 transition-all shadow-xl ${
                      isDisputed
                        ? 'border-rose-500/50 bg-rose-950/10'
                        : isInProgress
                        ? 'border-sky-500/40 bg-sky-950/10'
                        : 'border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center space-x-2 text-xs">
                          <span className="font-mono font-bold text-amber-400">{ticket.ticket_id}</span>
                          <span className="text-slate-600">·</span>
                          <span className="text-slate-400 flex items-center space-x-1">
                            <MapPin className="w-3 h-3 text-slate-500" />
                            <span>{ticket.location_snapshot}</span>
                          </span>
                        </div>
                        <h3 className="text-sm font-bold text-white mt-1">{ticket.title}</h3>
                      </div>

                      <div className="text-right shrink-0">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                          isDisputed
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                            : isInProgress
                            ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                            : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        }`}>
                          {ticket.status}
                        </span>
                      </div>
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed bg-slate-950/70 p-3 rounded-xl border border-slate-800">
                      {ticket.description}
                    </p>

                    {venue && <div className="text-[11px] text-slate-400">Canonical location: <strong className="text-slate-200">{venue.displayName} ? {venue.locationId} ? {venue.floorId}</strong></div>}
                    {venue?.devices?.length ? <div className="rounded-lg border border-slate-800 bg-slate-950 p-2 text-[11px] text-slate-300">
                      Installed devices: {venue.devices.map(device => device.label + ' ?' + device.quantity).join(', ')}
                    </div> : null}

                    {isDisputed && ticket.dispute_reason && (
                      <div className="p-3 bg-rose-500/15 border border-rose-500/30 rounded-xl text-xs space-y-1">
                        <span className="font-bold text-rose-300 flex items-center space-x-1">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>User Reported Fault Still Unresolved:</span>
                        </span>
                        <p className="text-rose-200">{ticket.dispute_reason}</p>
                      </div>
                    )}

                    {/* Operational Buttons */}
                    <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs">
                      <span className="text-[11px] text-slate-400">
                        Priority: <strong className="text-amber-400">{ticket.priority}</strong>
                      </span>

                      <div className="flex items-center space-x-2">
                        {!isInProgress && (
                          <button
                            type="button"
                            onClick={() => handleStartWork(ticket)}
                            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-lg flex items-center space-x-1 transition-all cursor-pointer"
                          >
                            <Play className="w-3 h-3 text-sky-400" />
                            <span>Start Work</span>
                          </button>
                        )}

                        {isInProgress && <button
                          type="button"
                          onClick={() => {
                            setSelectedTicketForWork(ticket);
                            setResolutionNotes('');
                            setPartsReplaced('');
                            setCostInr('0');
                          }}
                          className="px-4 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black uppercase tracking-wider rounded-lg flex items-center space-x-1.5 transition-all shadow cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          <span>Submit Work</span>
                        </button>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* AWAITING VERIFICATION TAB */}
      {activeTab === 'submitted' && (
        <div className="space-y-4">
          <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-xs text-amber-300 flex items-center space-x-2">
            <Sparkles className="w-4 h-4 shrink-0 text-amber-400" />
            <span>
              These tickets have been completed by technicians and are currently awaiting verification sign-off from the student or faculty reporter.
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {awaitingVerification.map((ticket) => (
              <div
                key={ticket.ticket_id}
                className="bg-slate-900 border border-amber-500/30 rounded-2xl p-5 space-y-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-amber-400">{ticket.ticket_id}</span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-bold uppercase">
                    Awaiting Reporter Sign-Off
                  </span>
                </div>
                <h3 className="font-bold text-white text-sm">{ticket.title}</h3>
                <p className="text-slate-400 text-xs">{ticket.location_snapshot}</p>

                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1 text-[11px]">
                  <span className="text-slate-400 font-semibold">Your Submitted Resolution:</span>
                  <p className="text-slate-300">{ticket.resolution_notes}</p>
                  {ticket.parts_replaced && (
                    <div className="pt-1 text-slate-400">
                      Parts: <span className="text-white">{ticket.parts_replaced}</span> · Cost: <span className="text-emerald-400">₹{ticket.cost_inr || 0}</span>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VERIFIED & CLOSED TAB */}
      {activeTab === 'closed' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {verifiedClosed.map((ticket) => (
              <div
                key={ticket.ticket_id}
                className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3 text-xs opacity-90"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-slate-400">{ticket.ticket_id}</span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold uppercase flex items-center space-x-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Verified Closed</span>
                  </span>
                </div>
                <h3 className="font-bold text-white text-sm">{ticket.title}</h3>
                <p className="text-slate-400 text-xs">{ticket.location_snapshot}</p>

                {ticket.verification_rating && (
                  <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1 text-[11px]">
                    <div className="flex items-center space-x-1 text-amber-400 font-bold">
                      <span>{'★'.repeat(ticket.verification_rating)}</span>
                      <span>({ticket.verification_rating}/5)</span>
                    </div>
                    {ticket.verification_feedback && (
                      <p className="text-slate-300 italic">"{ticket.verification_feedback}"</p>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODAL: SUBMIT RESOLUTION FOR USER VERIFICATION */}
      {selectedTicketForWork && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl w-full max-w-xl shadow-2xl overflow-hidden">
            <div className="px-6 py-5 bg-slate-850 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-amber-500/20 text-amber-400 rounded-xl">
                  <Wrench className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    Submit Resolution for User Verification
                  </h3>
                  <p className="text-xs text-slate-400">
                    {selectedTicketForWork.ticket_id} • {selectedTicketForWork.location_snapshot}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedTicketForWork(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitResolution} className="p-6 space-y-4">
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-xs text-slate-300">
                <strong>Reported Issue: </strong> {selectedTicketForWork.title} — {selectedTicketForWork.description}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                  Resolution Work Report <span className="text-amber-400">*</span>
                </label>
                <textarea
                  rows={3}
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  placeholder="Detail actions taken: e.g. Checked optical lamp, replaced 15m HDMI cable, tested 1080p video feed for 20 mins without failure..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
                    Parts Replaced
                  </label>
                  <input
                    type="text"
                    value={partsReplaced}
                    onChange={(e) => setPartsReplaced(e.target.value)}
                    placeholder="e.g. 15m HDMI cable, filter mesh"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
                    Cost in INR (₹)
                  </label>
                  <input
                    type="number"
                    value={costInr}
                    onChange={(e) => setCostInr(e.target.value)}
                    placeholder="0"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-[11px] text-amber-300 flex items-center space-x-2">
                <Sparkles className="w-4 h-4 shrink-0 text-amber-400" />
                <span>
                  Notice: Submitting will notify the student/staff reporter. The ticket will remain in WORK_SUBMITTED until they verify the repair.
                </span>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedTicketForWork(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={submittingWork}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black uppercase tracking-wider shadow-lg flex items-center space-x-2 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  <span>{submittingWork ? 'Submitting...' : 'Submit for User Verification'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
