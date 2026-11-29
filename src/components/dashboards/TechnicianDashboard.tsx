import React, { useState } from 'react';
import { apiFetch } from '../../apiFetch.ts';
import { LocationItem, TicketItem, UserProfile, sortByPriority } from '../../types.ts';
import {
  Wrench,
  CheckCircle2,
  Clock,
  MapPin,
  AlertTriangle,
  RefreshCw,
  Send,
  Sparkles,
  Play,
  X,
  User,
  Calendar,
  Eye,
  ClipboardList
} from 'lucide-react';
import { TicketDetailsModal } from '../TicketDetailsModal.tsx';

interface TechnicianDashboardProps {
  currentUser: UserProfile;
  tickets: TicketItem[];
  locations: LocationItem[];
  view: 'workload' | 'execution';
  onRefreshTickets: () => void;
}

type TechFilter = 'ALL' | 'ASSIGNED' | 'IN_PROGRESS' | 'WORK_SUBMITTED' | 'RESOLVED';

export const TechnicianDashboard: React.FC<TechnicianDashboardProps> = ({
  currentUser,
  tickets,
  locations,
  view,
  onRefreshTickets
}) => {
  const [selectedTicketForWork, setSelectedTicketForWork] = useState<TicketItem | null>(null);
  const [detailTicket, setDetailTicket] = useState<TicketItem | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [partsReplaced, setPartsReplaced] = useState('');
  const [costInr, setCostInr] = useState('0');
  const [submittingWork, setSubmittingWork] = useState(false);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const [stageFilter, setStageFilter] = useState<TechFilter>('ALL');

  const assignedList = sortByPriority(tickets.filter(t => t.status === 'ASSIGNED'));
  const inProgressList = sortByPriority(
    tickets.filter(t => t.status === 'IN_PROGRESS' || t.status === 'REOPENED_DISPUTED')
  );
  const awaitingVerification = sortByPriority(tickets.filter(t => t.status === 'WORK_SUBMITTED'));
  const verifiedClosed = sortByPriority(
    tickets.filter(t => t.status === 'CLOSED_VERIFIED' || t.status === 'RESOLVED')
  );

  const counts = [
    { id: 'ALL' as const, label: 'Total Assigned', count: tickets.length, tone: 'text-white', icon: ClipboardList },
    { id: 'ASSIGNED' as const, label: 'Assigned', count: assignedList.length, tone: 'text-amber-400', icon: Clock },
    { id: 'IN_PROGRESS' as const, label: 'In Progress', count: inProgressList.length, tone: 'text-sky-400', icon: Wrench },
    { id: 'WORK_SUBMITTED' as const, label: 'Submitted for Review', count: awaitingVerification.length, tone: 'text-amber-300', icon: Sparkles },
    { id: 'RESOLVED' as const, label: 'Resolved List', count: verifiedClosed.length, tone: 'text-emerald-400', icon: CheckCircle2 }
  ];

  const handleStartWork = async (ticket: TicketItem) => {
    setStartingId(ticket.ticket_id);
    setErrorToast(null);
    try {
      const res = await apiFetch(`/api/tickets/${encodeURIComponent(ticket.ticket_id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'IN_PROGRESS' })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorToast(data.error || `Could not start work on ${ticket.ticket_id}.`);
        return;
      }
      setSuccessToast(`Ticket ${ticket.ticket_id} moved from Assigned to In Progress.`);
      await onRefreshTickets();
    } catch (err) {
      console.error('Error starting work:', err);
      setErrorToast('Network error while starting work.');
    } finally {
      setStartingId(null);
    }
  };

  const handleSubmitResolution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketForWork || !resolutionNotes.trim()) return;

    setSubmittingWork(true);
    setErrorToast(null);
    try {
      const res = await apiFetch(`/api/tickets/${encodeURIComponent(selectedTicketForWork.ticket_id)}/submit-work`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resolution_notes: resolutionNotes,
          parts_replaced: partsReplaced || 'None',
          cost_inr: Number(costInr) || 0
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorToast(data.error || 'Could not submit repair resolution.');
        return;
      }

      setSuccessToast(
        `Work submitted for ${selectedTicketForWork.ticket_id}! Moved to Submitted for Review until the reporter verifies & closes it.`
      );
      setSelectedTicketForWork(null);
      setResolutionNotes('');
      setPartsReplaced('');
      setCostInr('0');
      await onRefreshTickets();
    } catch (err) {
      console.error('Error submitting work resolution:', err);
      setErrorToast('Server error while submitting resolution.');
    } finally {
      setSubmittingWork(false);
    }
  };

  const renderTicketCard = (ticket: TicketItem) => {
    const isDisputed = ticket.status === 'REOPENED_DISPUTED';
    const isInProgress = ticket.status === 'IN_PROGRESS';
    const isAssigned = ticket.status === 'ASSIGNED' || isDisputed;
    const isSubmitted = ticket.status === 'WORK_SUBMITTED';
    const isResolved = ticket.status === 'CLOSED_VERIFIED' || ticket.status === 'RESOLVED';
    const venue = locations.find(location => location.locationId === ticket.location_id);

    return (
      <div
        key={ticket.ticket_id}
        className={`bg-slate-950 border rounded-2xl p-4 space-y-3 transition-all shadow ${
          isDisputed
            ? 'border-rose-500/50 bg-rose-950/10'
            : isInProgress
            ? 'border-sky-500/40'
            : isSubmitted
            ? 'border-amber-500/40'
            : isResolved
            ? 'border-emerald-600/40'
            : 'border-slate-800'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono font-bold text-amber-400">{ticket.ticket_id}</span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-400 flex items-center gap-1">
                <MapPin className="w-3 h-3 text-slate-500" />
                <span>{ticket.location_snapshot}</span>
              </span>
            </div>
            <h3 className="text-sm font-bold text-white mt-1">{ticket.title}</h3>
          </div>

          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
              isDisputed
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                : isInProgress
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                : isSubmitted
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                : isResolved
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
            }`}
          >
            {ticket.status.replaceAll('_', ' ')}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <User className="w-3 h-3 text-slate-500" />
            Submitted by: <strong className="text-slate-200">{ticket.requester_name || ticket.requester_id}</strong>
            {ticket.requester_department ? ` (${ticket.requester_department})` : ''}
          </span>
          <span className="inline-flex items-center gap-1">
            <Calendar className="w-3 h-3 text-slate-500" />
            {new Date(ticket.created_at).toLocaleString()}
          </span>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed bg-slate-900/80 p-3 rounded-xl border border-slate-800">
          {ticket.description}
        </p>

        {venue && (
          <div className="text-[11px] text-slate-400">
            Canonical location: <strong className="text-slate-200">{venue.displayName} · {venue.locationId} · {venue.floorId}</strong>
          </div>
        )}

        {isDisputed && ticket.dispute_reason && (
          <div className="p-3 bg-rose-500/15 border border-rose-500/30 rounded-xl text-xs space-y-1">
            <span className="font-bold text-rose-300 flex items-center space-x-1">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Reporter Reopened Ticket:</span>
            </span>
            <p className="text-rose-200">{ticket.dispute_reason}</p>
          </div>
        )}

        {ticket.resolution_notes && (
          <div className="p-3 bg-slate-900 rounded-xl border border-slate-800 space-y-1 text-[11px]">
            <span className="text-emerald-400 font-semibold">Resolution Notes:</span>
            <p className="text-slate-200">{ticket.resolution_notes}</p>
            {(ticket.parts_replaced || ticket.cost_inr !== undefined) && (
              <div className="text-slate-400">
                Parts: <span className="text-white">{ticket.parts_replaced || 'None'}</span> · Cost:{' '}
                <span className="text-emerald-400">₹{ticket.cost_inr || 0}</span>
              </div>
            )}
          </div>
        )}

        {ticket.verification_rating && (
          <div className="p-2.5 bg-emerald-950/30 rounded-xl border border-emerald-800/40 text-[11px]">
            <span className="text-amber-400 font-bold">
              {'★'.repeat(ticket.verification_rating)} ({ticket.verification_rating}/5)
            </span>
            {ticket.verification_feedback && (
              <span className="ml-2 text-slate-300 italic">"{ticket.verification_feedback}"</span>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-400">
              Priority: <strong className="text-amber-400">{ticket.priority}</strong>
            </span>
            <button
              type="button"
              onClick={() => setDetailTicket(ticket)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-amber-500/40 cursor-pointer"
            >
              <Eye className="w-3 h-3 text-amber-400" />
              <span>Details</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {isAssigned && (
              <button
                type="button"
                disabled={startingId === ticket.ticket_id}
                onClick={() => void handleStartWork(ticket)}
                className="px-3 py-1.5 bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-black rounded-lg flex items-center space-x-1 transition-all cursor-pointer disabled:opacity-50"
              >
                <Play className="w-3 h-3" />
                <span>{startingId === ticket.ticket_id ? 'Starting…' : 'Start Work'}</span>
              </button>
            )}

            {isInProgress && (
              <button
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
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const sections: Array<{
    id: TechFilter;
    title: string;
    subtitle: string;
    items: TicketItem[];
    emptyText: string;
  }> = [
    {
      id: 'ASSIGNED',
      title: '1. Assigned Queue',
      subtitle: 'Newly dispatched work orders waiting for you to start work.',
      items: assignedList,
      emptyText: 'No tickets waiting in Assigned.'
    },
    {
      id: 'IN_PROGRESS',
      title: '2. In Progress',
      subtitle: 'Tickets you have accepted and started working on. Submit repair notes when completed.',
      items: inProgressList,
      emptyText: 'No tickets currently In Progress.'
    },
    {
      id: 'WORK_SUBMITTED',
      title: '3. Submitted for Review',
      subtitle: 'Completed repair reports awaiting reporter verification sign-off.',
      items: awaitingVerification,
      emptyText: 'No tickets awaiting reporter sign-off.'
    },
    {
      id: 'RESOLVED',
      title: '4. Resolved List',
      subtitle: 'Reporter-verified & closed repair tickets.',
      items: verifiedClosed,
      emptyText: 'No verified resolved tickets yet.'
    }
  ];

  const orderedSections =
    stageFilter !== 'ALL'
      ? sections.filter(s => s.id === stageFilter)
      : view === 'execution'
      ? [sections[1], sections[0], sections[2], sections[3]]
      : sections;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="bg-gradient-to-r from-slate-900 via-slate-850 to-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center space-x-2 text-xs">
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 font-semibold flex items-center space-x-1">
                <Wrench className="w-3.5 h-3.5" />
                <span>{view === 'execution' ? 'Work Execution & Resolution' : 'Field Technician Workboard'}</span>
              </span>
              <span className="text-slate-500">·</span>
              <span className="text-slate-300 font-mono">Staff ID: {currentUser.identifier || 'TECH'}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">Welcome, {currentUser.name}</h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              {currentUser.department} · Start assigned tickets to move them to In Progress, submit resolution reports for review, and track verified closures.
            </p>
          </div>

          <button
            type="button"
            onClick={onRefreshTickets}
            className="self-start p-3 bg-slate-950/80 hover:bg-slate-800 border border-slate-800 rounded-2xl text-slate-300 hover:text-white transition-all flex items-center space-x-2 text-xs font-bold cursor-pointer"
          >
            <RefreshCw className="w-4 h-4 text-amber-400" />
            <span>Refresh Queue</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {counts.map(({ id, label, count, tone, icon: Icon }) => {
            const active = stageFilter === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setStageFilter(id)}
                className={`rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
                  active
                    ? 'border-amber-400 bg-slate-900 ring-1 ring-amber-400/40'
                    : 'border-slate-800 bg-slate-950/80 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Icon className={`w-4 h-4 ${tone}`} />
                  <span>{label}</span>
                </div>
                <div className={`mt-1 text-2xl font-black ${tone}`}>{count}</div>
              </button>
            );
          })}
        </div>
      </div>

      {successToast && (
        <div className="p-4 bg-emerald-950/70 border border-emerald-800 rounded-2xl text-emerald-300 text-xs flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successToast}</span>
          </div>
          <button type="button" onClick={() => setSuccessToast(null)} className="text-emerald-400 hover:text-white text-xs underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {errorToast && (
        <div className="p-4 bg-rose-950/70 border border-rose-800 rounded-2xl text-rose-300 text-xs flex items-center justify-between">
          <span>{errorToast}</span>
          <button type="button" onClick={() => setErrorToast(null)} className="underline cursor-pointer">Dismiss</button>
        </div>
      )}

      <div className="space-y-5">
        {orderedSections.map(section => (
          <section key={section.id} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">
                  {section.title} ({section.items.length})
                </h2>
                <p className="text-xs text-slate-400">{section.subtitle}</p>
              </div>
            </div>

            {section.items.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{section.items.map(renderTicketCard)}</div>
            ) : (
              <p className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
                {section.emptyText}
              </p>
            )}
          </section>
        ))}
      </div>

      {selectedTicketForWork && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl w-full max-w-xl shadow-2xl overflow-hidden">
            <div className="px-6 py-5 bg-slate-850 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-amber-500/20 text-amber-400 rounded-xl">
                  <Wrench className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Submit Resolution for User Verification</h3>
                  <p className="text-xs text-slate-400">
                    {selectedTicketForWork.ticket_id} • {selectedTicketForWork.location_snapshot}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setSelectedTicketForWork(null)} className="text-slate-400 hover:text-white cursor-pointer">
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
                  onChange={e => setResolutionNotes(e.target.value)}
                  placeholder="Detail actions taken: e.g. Checked optical lamp, replaced 15m HDMI cable, tested 1080p video feed..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">Parts Replaced</label>
                  <input
                    type="text"
                    value={partsReplaced}
                    onChange={e => setPartsReplaced(e.target.value)}
                    placeholder="e.g. 15m HDMI cable"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">Cost in INR (₹)</label>
                  <input
                    type="number"
                    value={costInr}
                    onChange={e => setCostInr(e.target.value)}
                    placeholder="0"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-[11px] text-amber-300 flex items-center space-x-2">
                <Sparkles className="w-4 h-4 shrink-0 text-amber-400" />
                <span>
                  Notice: Submitting notifies the student/staff reporter and moves this ticket to Submitted for Review until they verify &amp; close.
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

      <TicketDetailsModal ticket={detailTicket} onClose={() => setDetailTicket(null)} />
    </div>
  );
};
