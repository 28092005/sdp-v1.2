import React, { useState, useEffect, useMemo } from 'react';
import { apiFetch } from '../apiFetch.ts';
import { ApprovalItem, KnowledgeQaItem, StaffItem, TicketItem, UserProfile, sortByPriority } from '../types.ts';
import {
  Bot,
  Check,
  X,
  AlertTriangle,
  Clock,
  CheckCircle2,
  RefreshCw,
  Trash2,
  Search,
  Eye,
  Calendar,
  User,
  Wrench,
  MapPin
} from 'lucide-react';
import { TicketDetailsModal } from './TicketDetailsModal.tsx';

interface AIDecisionCenterProps {
  currentUser: UserProfile;
  staffList: StaffItem[];
  tickets: TicketItem[];
  onApprovalDone: () => void;
}

export const AIDecisionCenter: React.FC<AIDecisionCenterProps> = ({
  currentUser,
  staffList,
  tickets,
  onApprovalDone
}) => {
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [knowledgeQaEntries, setKnowledgeQaEntries] = useState<KnowledgeQaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedStaffMap, setSelectedStaffMap] = useState<Record<string, string>>({});
  const [answerMap, setAnswerMap] = useState<Record<string, string>>({});
  const [sourceTitleMap, setSourceTitleMap] = useState<Record<string, string>>({});
  const [answeringTicketId, setAnsweringTicketId] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [adminSecretKey, setAdminSecretKey] = useState('');
  const [removalReasons, setRemovalReasons] = useState<Record<string, string>>({});
  const [removingTicketId, setRemovingTicketId] = useState<string | null>(null);

  // Persistent Ticket Lookup & Classification Controls
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [selectedTicketDetail, setSelectedTicketDetail] = useState<TicketItem | null>(null);

  const fetchApprovals = async () => {
    setLoading(true);
    try {
      const [approvalsRes, qaRes] = await Promise.all([
        apiFetch('/api/approvals'),
        currentUser.role === 'admin' ? apiFetch('/api/knowledge/qa') : Promise.resolve(null)
      ]);
      const data = await approvalsRes.json();
      setApprovals(data.approvals || []);
      if (qaRes && qaRes.ok) {
        const qaData = await qaRes.json();
        setKnowledgeQaEntries(qaData.entries || []);
      }
    } catch (err) {
      console.error('Error fetching approvals:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchApprovals();
  }, []);

  const handleAnswerEscalation = async (ticketId: string) => {
    setFeedbackMsg(null);
    if (currentUser.role !== 'admin') {
      setFeedbackMsg('Access Denied: Only Campus Administrators can publish official answers.');
      return;
    }
    const answer = (answerMap[ticketId] || '').trim();
    if (answer.length < 3) {
      setFeedbackMsg('Please enter an official answer of at least 3 characters.');
      return;
    }
    setAnsweringTicketId(ticketId);
    try {
      const res = await apiFetch(`/api/tickets/${encodeURIComponent(ticketId)}/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answer,
          sourceTitle: (sourceTitleMap[ticketId] || '').trim() || undefined
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setFeedbackMsg(data.error || 'Failed to publish answer.');
        return;
      }
      setAnswerMap(prev => ({ ...prev, [ticketId]: '' }));
      setSourceTitleMap(prev => ({ ...prev, [ticketId]: '' }));
      setFeedbackMsg(`Published official answer for ${ticketId} and saved it to MongoDB knowledge Q&A.`);
      await fetchApprovals();
      onApprovalDone();
    } catch {
      setFeedbackMsg('Server error while publishing official answer.');
    } finally {
      setAnsweringTicketId(null);
    }
  };

  const handleDecision = async (requestId: string, decision: 'APPROVED' | 'REJECTED') => {
    setFeedbackMsg(null);
    if (currentUser.role !== 'admin') {
      setFeedbackMsg('Access Denied: Only users with the Campus Administrator role can approve or reject agent dispatch requests.');
      return;
    }

    try {
      const modifiedStaff = selectedStaffMap[requestId];
      const res = await apiFetch(`/api/approvals/${requestId}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          modifiedStaffId: modifiedStaff
        })
      });

      const data = await res.json();
      if (data.success) {
        setFeedbackMsg(
          decision === 'APPROVED'
            ? `Approved ${requestId}. Ticket ${data.ticket?.ticket_id || ''} assigned and remains visible in the Ticket Directory below.`
            : `Rejected ${requestId}.`
        );
        fetchApprovals();
        onApprovalDone();
      } else {
        setFeedbackMsg(data.error || 'Failed to process approval.');
      }
    } catch {
      setFeedbackMsg('Server error during approval process.');
    }
  };

  const removeTicket = async (ticketId: string) => {
    const reason = removalReasons[ticketId]?.trim() || '';
    if (!adminSecretKey.trim()) {
      setFeedbackMsg('Enter ADMIN_SECRET_KEY before removing a ticket.');
      return;
    }
    if (reason.length < 5) {
      setFeedbackMsg('Enter a removal reason of at least 5 characters.');
      return;
    }
    setRemovingTicketId(ticketId);
    setFeedbackMsg(null);
    try {
      const response = await apiFetch('/api/tickets/' + encodeURIComponent(ticketId) + '/remove', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-secret-key': adminSecretKey },
        body: JSON.stringify({ reason })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Ticket removal failed.');
      setFeedbackMsg('Ticket ' + ticketId + ' was marked Removed by Admin. The removal reason remains visible to its reporter.');
      setRemovalReasons(previous => ({ ...previous, [ticketId]: '' }));
      await onApprovalDone();
    } catch (error) {
      setFeedbackMsg(error instanceof Error ? error.message : 'Ticket removal failed.');
    } finally {
      setRemovingTicketId(null);
    }
  };

  const pendingList = approvals.filter(a => a.status === 'PENDING');
  const historyList = approvals.filter(a => a.status !== 'PENDING');
  const pendingKnowledgeEscalations = tickets.filter(
    t => (t.ticket_type === 'KNOWLEDGE_ESCALATION' || t.category === 'Knowledge Escalation') && t.status === 'PENDING_ANSWER'
  );

  const categories = useMemo(
    () => Array.from(new Set(tickets.map(t => t.category).filter(Boolean))).sort(),
    [tickets]
  );

  const stageCounts = useMemo(() => ({
    ALL: tickets.length,
    PENDING_APPROVAL: tickets.filter(t => ['PENDING_APPROVAL', 'PENDING_ANSWER'].includes(t.status)).length,
    ASSIGNED: tickets.filter(t => t.status === 'ASSIGNED').length,
    IN_PROGRESS: tickets.filter(t => ['IN_PROGRESS', 'REOPENED_DISPUTED'].includes(t.status)).length,
    WORK_SUBMITTED: tickets.filter(t => t.status === 'WORK_SUBMITTED').length,
    RESOLVED: tickets.filter(t => ['RESOLVED', 'CLOSED_VERIFIED'].includes(t.status)).length
  }), [tickets]);

  const filteredDirectoryTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortByPriority(tickets).filter(ticket => {
      if (categoryFilter !== 'ALL' && ticket.category !== categoryFilter) return false;
      if (statusFilter === 'PENDING_APPROVAL' && !['PENDING_APPROVAL', 'PENDING_ANSWER'].includes(ticket.status)) return false;
      if (statusFilter === 'ASSIGNED' && ticket.status !== 'ASSIGNED') return false;
      if (statusFilter === 'IN_PROGRESS' && !['IN_PROGRESS', 'REOPENED_DISPUTED'].includes(ticket.status)) return false;
      if (statusFilter === 'WORK_SUBMITTED' && ticket.status !== 'WORK_SUBMITTED') return false;
      if (statusFilter === 'RESOLVED' && !['RESOLVED', 'CLOSED_VERIFIED'].includes(ticket.status)) return false;
      if (statusFilter === 'REMOVED_REJECTED' && !['REMOVED', 'REJECTED'].includes(ticket.status)) return false;
      if (!q) return true;
      const hay = [
        ticket.ticket_id,
        ticket.title,
        ticket.category,
        ticket.location_snapshot,
        ticket.requester_name || '',
        ticket.assigned_staff_name || ''
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [tickets, searchQuery, categoryFilter, statusFilter]);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-xl sm:text-2xl font-black text-white">Supervisor AI Decision Center &amp; Ticket Archive</h1>
            <span className="px-2.5 py-0.5 text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-full">
              Human-in-the-Loop
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl">
            Authorize multi-agent technician assignments and inspect every ticket across its complete lifecycle (Assigned, In Progress, Submitted for Review, Resolved) by Ticket ID or Category.
          </p>
        </div>

        <button
          onClick={() => {
            void fetchApprovals();
            onApprovalDone();
          }}
          className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center space-x-1.5 transition-all self-start md:self-auto shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Queue</span>
        </button>
      </div>

      {feedbackMsg && (
        <div
          className={`p-4 rounded-xl text-xs font-medium flex items-center space-x-2 ${
            feedbackMsg.includes('Denied') || feedbackMsg.includes('Failed') || feedbackMsg.includes('error')
              ? 'bg-rose-950/80 border border-rose-800 text-rose-300'
              : 'bg-emerald-950/80 border border-emerald-800 text-emerald-300'
          }`}
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {/* Pending Approvals */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-white flex items-center space-x-2">
            <Clock className="w-4 h-4 text-amber-400" />
            <span>Pending Authorization Queue ({pendingList.length})</span>
          </h2>
          {currentUser.role !== 'admin' && (
            <span className="text-xs text-amber-400 bg-amber-950/60 border border-amber-800/80 px-2 py-0.5 rounded">
              Switch role to Admin to approve
            </span>
          )}
        </div>

        {pendingList.length > 0 ? (
          <div className="grid grid-cols-1 gap-4">
            {pendingList.map(req => (
              <div key={req.requestId} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
                  <div className="flex items-center space-x-2">
                    <span className="font-mono text-xs font-bold text-amber-300 bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded">
                      {req.requestId}
                    </span>
                    <span className="font-mono text-xs text-sky-300">{req.ticketId}</span>
                    <span className="text-xs text-slate-400">
                      Generated by <strong className="text-slate-200">{req.requestedByAgent}</strong>
                    </span>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                      req.proposedPriority === 'CRITICAL'
                        ? 'bg-rose-950 text-rose-400 border border-rose-800 animate-pulse'
                        : req.proposedPriority === 'HIGH'
                        ? 'bg-amber-950 text-amber-400 border border-amber-800'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    Priority: {req.proposedPriority}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  <div className="md:col-span-8 space-y-3">
                    <div>
                      <div className="text-[10px] text-slate-400 uppercase font-bold">Proposed Action</div>
                      <div className="text-sm font-semibold text-white mt-0.5">{req.proposedAction}</div>
                    </div>

                    <div>
                      <div className="text-[10px] text-slate-400 uppercase font-bold">Agent Evidence &amp; SOP Justification</div>
                      <p className="text-xs text-slate-300 bg-slate-950 p-3 rounded-xl border border-slate-800 mt-0.5 leading-relaxed">
                        {req.justification}
                      </p>
                    </div>
                  </div>

                  <div className="md:col-span-4 bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-3">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Assigned Technician</label>
                      <select
                        value={selectedStaffMap[req.requestId] || req.proposedStaffId}
                        onChange={e => setSelectedStaffMap(prev => ({ ...prev, [req.requestId]: e.target.value }))}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-xs text-amber-300 focus:outline-none"
                      >
                        {staffList.map(s => (
                          <option key={s.staff_id} value={s.staff_id}>
                            {s.full_name} ({s.specialization})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="pt-2 grid grid-cols-2 gap-2">
                      <button
                        onClick={() => handleDecision(req.requestId, 'APPROVED')}
                        className="w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-lg flex items-center justify-center space-x-1 shadow transition-colors cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Authorize</span>
                      </button>
                      <button
                        onClick={() => handleDecision(req.requestId, 'REJECTED')}
                        className="w-full py-2 bg-rose-600/80 hover:bg-rose-600 text-white font-bold text-xs rounded-lg flex items-center justify-center space-x-1 shadow transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center text-slate-400">
            <CheckCircle2 className="w-7 h-7 text-emerald-400 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-200">No Pending Approvals</p>
            <p className="text-xs text-slate-500 mt-1">All dispatch decisions have been processed. Assigned and resolved tickets remain searchable below.</p>
          </div>
        )}
      </div>

      {/* Persistent All-Tickets Lookup & Resolution Archive */}
      <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white">All Tickets, Assignments &amp; Resolutions ({filteredDirectoryTickets.length})</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Assigned tickets stay here permanently so you can open any Ticket ID or filter by category/status to check progress and resolution notes.
            </p>
          </div>
        </div>

        {/* Status Counts Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          {[
            { key: 'ALL', label: 'All Tickets', count: stageCounts.ALL, color: 'text-white' },
            { key: 'PENDING_APPROVAL', label: 'Pending', count: stageCounts.PENDING_APPROVAL, color: 'text-amber-300' },
            { key: 'ASSIGNED', label: 'Assigned', count: stageCounts.ASSIGNED, color: 'text-sky-400' },
            { key: 'IN_PROGRESS', label: 'In Progress', count: stageCounts.IN_PROGRESS, color: 'text-violet-400' },
            { key: 'WORK_SUBMITTED', label: 'For Review', count: stageCounts.WORK_SUBMITTED, color: 'text-amber-400' },
            { key: 'RESOLVED', label: 'Resolved', count: stageCounts.RESOLVED, color: 'text-emerald-400' }
          ].map(item => (
            <button
              key={item.key}
              type="button"
              onClick={() => setStatusFilter(item.key)}
              className={`rounded-xl border p-2.5 text-left cursor-pointer transition-all ${
                statusFilter === item.key
                  ? 'border-amber-400 bg-slate-950 ring-1 ring-amber-400/40'
                  : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
              }`}
            >
              <div className="text-[11px] text-slate-400">{item.label}</div>
              <div className={`text-lg font-black ${item.color}`}>{item.count}</div>
            </button>
          ))}
        </div>

        {/* Search by Ticket ID & Filter by Category / Status */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Open / search by Ticket ID, reporter, title..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value)}
            aria-label="Filter tickets by category"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:outline-none"
          >
            <option value="ALL">All Categories</option>
            {categories.map(cat => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            aria-label="Filter tickets by status"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING_APPROVAL">Pending Approval</option>
            <option value="ASSIGNED">Assigned</option>
            <option value="IN_PROGRESS">In Progress / Reopened</option>
            <option value="WORK_SUBMITTED">Submitted for Review</option>
            <option value="RESOLVED">Resolved / Verified Closed</option>
            <option value="REMOVED_REJECTED">Removed / Rejected</option>
          </select>
        </div>

        {/* Ticket Directory Cards */}
        <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
          {filteredDirectoryTickets.length > 0 ? (
            filteredDirectoryTickets.map(ticket => (
              <article
                key={ticket.ticket_id}
                className="rounded-xl border border-slate-800 bg-slate-950 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-amber-300">{ticket.ticket_id}</span>
                    <span className="rounded bg-slate-900 border border-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                      {ticket.category}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        ticket.status === 'CLOSED_VERIFIED' || ticket.status === 'RESOLVED'
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                          : ticket.status === 'WORK_SUBMITTED'
                          ? 'bg-amber-950 text-amber-300 border border-amber-800'
                          : ticket.status === 'IN_PROGRESS'
                          ? 'bg-violet-950 text-violet-300 border border-violet-800'
                          : ticket.status === 'ASSIGNED'
                          ? 'bg-sky-950 text-sky-300 border border-sky-800'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {ticket.status === 'REMOVED' ? 'Removed by Admin' : ticket.status.replaceAll('_', ' ')}
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-white truncate">{ticket.title}</h3>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <User className="w-3 h-3 text-slate-500" />
                      {ticket.requester_name || ticket.requester_id}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-slate-500" />
                      {new Date(ticket.created_at).toLocaleString()}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-slate-500" />
                      {ticket.location_snapshot}
                    </span>
                    {ticket.assigned_staff_name && (
                      <span className="inline-flex items-center gap-1 text-sky-300">
                        <Wrench className="w-3 h-3" />
                        {ticket.assigned_staff_name}
                      </span>
                    )}
                  </div>

                  {ticket.resolution_notes && (
                    <p className="text-xs text-emerald-300 line-clamp-2">
                      Resolution: {ticket.resolution_notes}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedTicketDetail(ticket)}
                  className="self-start md:self-center shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 px-3.5 py-2 text-xs font-bold text-amber-300 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Open Ticket</span>
                </button>
              </article>
            ))
          ) : (
            <p className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
              No tickets matched your search or filter.
            </p>
          )}
        </div>
      </section>

      {/* Knowledge Escalations Awaiting Admin Answer (if any exist) */}
      {pendingKnowledgeEscalations.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white flex items-center space-x-2">
              <Bot className="w-4 h-4 text-sky-400" />
              <span>Unanswered Knowledge Escalations ({pendingKnowledgeEscalations.length})</span>
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4">
            {pendingKnowledgeEscalations.map(ticket => (
              <div key={ticket.ticket_id} className="bg-slate-900 border border-sky-500/40 rounded-2xl p-5 shadow-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                  <div className="flex items-center space-x-2">
                    <span className="font-mono text-xs font-bold text-sky-300 bg-sky-500/10 border border-sky-500/30 px-2 py-0.5 rounded">
                      {ticket.ticket_id}
                    </span>
                    <span className="text-xs text-slate-400">
                      Asked by <strong className="text-slate-200">{ticket.requester_name || ticket.requester_id}</strong>
                    </span>
                  </div>
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-950 text-amber-300 border border-amber-800">
                    PENDING ADMIN ANSWER
                  </span>
                </div>

                <p className="text-sm font-semibold text-white bg-slate-950 p-3 rounded-xl border border-slate-800">
                  {ticket.question || ticket.description}
                </p>

                <div className="space-y-2">
                  <textarea
                    rows={3}
                    value={answerMap[ticket.ticket_id] || ''}
                    onChange={e => setAnswerMap(prev => ({ ...prev, [ticket.ticket_id]: e.target.value }))}
                    placeholder="Provide verified official answer..."
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={sourceTitleMap[ticket.ticket_id] || ''}
                      onChange={e => setSourceTitleMap(prev => ({ ...prev, [ticket.ticket_id]: e.target.value }))}
                      placeholder={`Optional citation title (default: Admin Verified Answer (${ticket.ticket_id}))`}
                      className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={answeringTicketId === ticket.ticket_id || (answerMap[ticket.ticket_id] || '').trim().length < 3}
                      onClick={() => void handleAnswerEscalation(ticket.ticket_id)}
                      className="px-4 py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs rounded-xl flex items-center justify-center space-x-1.5 shadow transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{answeringTicketId === ticket.ticket_id ? 'Publishing...' : 'Publish Answer & Resolve Ticket'}</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div>
          <h2 className="text-base font-bold text-white">Completed Work Review</h2>
          <p className="mt-1 text-xs text-slate-400">Technician notes awaiting the reporter's verification and close decision.</p>
        </div>
        {tickets.filter(ticket => ticket.status === 'WORK_SUBMITTED').length ? (
          tickets
            .filter(ticket => ticket.status === 'WORK_SUBMITTED')
            .map(ticket => (
              <article key={ticket.ticket_id} className="rounded-xl border border-amber-500/30 bg-slate-950 p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <strong className="font-mono text-amber-300">
                    {ticket.ticket_id} · {ticket.title}
                  </strong>
                  <p className="mt-1 text-slate-300">{ticket.resolution_notes || 'No technician notes were submitted.'}</p>
                  <p className="mt-1 text-slate-500">
                    {ticket.location_snapshot} · Priority {ticket.priority} · Reporter: {ticket.requester_name || ticket.requester_id}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTicketDetail(ticket)}
                  className="self-start rounded-lg border border-slate-700 px-3 py-1.5 text-[11px] font-bold text-slate-200 hover:border-amber-400 cursor-pointer shrink-0"
                >
                  Open Details
                </button>
              </article>
            ))
        ) : (
          <p className="rounded-xl border border-dashed border-slate-700 p-4 text-xs text-slate-500">No repair reports are awaiting verification.</p>
        )}
      </section>

      <section className="space-y-4 rounded-2xl border border-rose-900/70 bg-slate-900 p-5">
        <div>
          <h2 className="text-base font-bold text-white">Remove an Invalid Ticket</h2>
          <p className="mt-1 text-xs text-slate-400">Removal is recorded in the audit log and remains visible to the reporter with its reason.</p>
        </div>
        <label className="block max-w-xl text-xs text-slate-400">
          ADMIN_SECRET_KEY
          <input
            type="password"
            autoComplete="new-password"
            value={adminSecretKey}
            onChange={event => setAdminSecretKey(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            placeholder="Enter the server ADMIN_SECRET_KEY"
          />
        </label>
        <div className="space-y-2">
          {tickets
            .filter(ticket => ticket.status !== 'REMOVED')
            .map(ticket => (
              <article
                key={ticket.ticket_id}
                className="grid gap-2 rounded-xl border border-slate-800 bg-slate-950 p-3 md:grid-cols-[minmax(0,1fr)_minmax(14rem,1fr)_auto] md:items-center"
              >
                <div className="min-w-0">
                  <strong className="font-mono text-xs text-amber-300">{ticket.ticket_id}</strong>
                  <p className="truncate text-xs text-slate-200">{ticket.title}</p>
                  <p className="text-[10px] text-slate-500">
                    {ticket.status} · {ticket.location_snapshot}
                  </p>
                </div>
                <input
                  value={removalReasons[ticket.ticket_id] || ''}
                  onChange={event => setRemovalReasons(previous => ({ ...previous, [ticket.ticket_id]: event.target.value }))}
                  maxLength={1000}
                  placeholder="Mandatory removal reason"
                  aria-label={'Removal reason for ' + ticket.ticket_id}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />
                <button
                  type="button"
                  disabled={removingTicketId === ticket.ticket_id || !adminSecretKey.trim() || (removalReasons[ticket.ticket_id] || '').trim().length < 5}
                  onClick={() => void removeTicket(ticket.ticket_id)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/40 px-3 py-2 text-xs font-bold text-rose-200 disabled:opacity-40 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {removingTicketId === ticket.ticket_id ? 'Removing…' : 'Remove ticket'}
                </button>
              </article>
            ))}
          {tickets.length === 0 && (
            <p className="rounded-xl border border-dashed border-slate-700 p-4 text-xs text-slate-500">No tickets are available for review.</p>
          )}
        </div>
      </section>

      {historyList.length > 0 && (
        <div className="space-y-3 pt-4">
          <h2 className="text-sm font-bold text-slate-400 uppercase tracking-wider">Decision Audit Log ({historyList.length})</h2>
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 divide-y divide-slate-800/80">
            {historyList.map(h => (
              <div key={h.requestId} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <span className="font-mono text-slate-400 mr-2">{h.requestId}</span>
                  <span className="font-mono text-sky-300 mr-2">{h.ticketId}</span>
                  <span className="text-slate-200 font-medium">{h.proposedAction}</span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    h.status === 'APPROVED' ? 'bg-emerald-950 text-emerald-400' : 'bg-rose-950 text-rose-400'
                  }`}
                >
                  {h.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {knowledgeQaEntries.length > 0 && (
        <section className="space-y-3 pt-2">
          <h2 className="text-sm font-bold text-slate-300 uppercase tracking-wider">
            Admin-Verified Knowledge Q&amp;A Stored in MongoDB ({knowledgeQaEntries.length})
          </h2>
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5">
            {knowledgeQaEntries.slice(0, 12).map(entry => (
              <div key={entry.qaId} className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-sky-300">
                    {entry.ticketId} · {entry.qaId}
                  </span>
                  <span className="text-[10px] text-emerald-300 font-semibold">{entry.status}</span>
                </div>
                <div className="font-semibold text-white">Q: {entry.question}</div>
                <div className="text-slate-300">A: {entry.answer}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      <TicketDetailsModal ticket={selectedTicketDetail} onClose={() => setSelectedTicketDetail(null)} />
    </div>
  );
};
