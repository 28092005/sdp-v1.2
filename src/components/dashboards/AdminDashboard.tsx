import React, { useMemo, useState } from 'react';
import { apiFetch } from '../../apiFetch.ts';
import { TicketItem, UserProfile, StaffItem, sortByPriority } from '../../types.ts';
import {
  ShieldCheck,
  Users,
  Megaphone,
  Send,
  Bot,
  ChevronRight,
  CheckCircle2,
  Search,
  Eye,
  Calendar,
  User,
  Wrench,
  MapPin
} from 'lucide-react';
import { TicketDetailsModal } from '../TicketDetailsModal.tsx';

interface AdminDashboardProps {
  currentUser: UserProfile;
  tickets: TicketItem[];
  staffList: StaffItem[];
  pendingApprovalsCount: number;
  onNavigateTab: (tab: string) => void;
  onRefreshTickets: () => void;
  onRefreshNotifications: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  currentUser,
  tickets,
  staffList,
  pendingApprovalsCount,
  onNavigateTab,
  onRefreshTickets,
  onRefreshNotifications
}) => {
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [broadcastTarget, setBroadcastTarget] = useState<'all' | 'student' | 'faculty' | 'technician'>('all');
  const [broadcasting, setBroadcasting] = useState(false);
  const [broadcastSuccess, setBroadcastSuccess] = useState<string | null>(null);
  const [broadcastError, setBroadcastError] = useState<string | null>(null);

  const [ticketSearch, setTicketSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [stageFilter, setStageFilter] = useState<'ALL' | 'PENDING' | 'ASSIGNED' | 'IN_PROGRESS' | 'WORK_SUBMITTED' | 'RESOLVED'>('ALL');
  const [selectedTicket, setSelectedTicket] = useState<TicketItem | null>(null);

  const pendingCount = tickets.filter(t => ['PENDING_APPROVAL', 'PENDING_ANSWER'].includes(t.status)).length;
  const assignedCount = tickets.filter(t => t.status === 'ASSIGNED').length;
  const inProgressCount = tickets.filter(t => ['IN_PROGRESS', 'REOPENED_DISPUTED'].includes(t.status)).length;
  const awaitingVerificationCount = tickets.filter(t => t.status === 'WORK_SUBMITTED').length;
  const verifiedClosedCount = tickets.filter(t => ['CLOSED_VERIFIED', 'RESOLVED'].includes(t.status)).length;

  const categories = useMemo(
    () => Array.from(new Set(tickets.map(t => t.category).filter(Boolean))).sort(),
    [tickets]
  );

  const filteredTickets = useMemo(() => {
    const q = ticketSearch.trim().toLowerCase();
    return sortByPriority(tickets).filter(t => {
      if (categoryFilter !== 'ALL' && t.category !== categoryFilter) return false;
      if (stageFilter === 'PENDING' && !['PENDING_APPROVAL', 'PENDING_ANSWER'].includes(t.status)) return false;
      if (stageFilter === 'ASSIGNED' && t.status !== 'ASSIGNED') return false;
      if (stageFilter === 'IN_PROGRESS' && !['IN_PROGRESS', 'REOPENED_DISPUTED'].includes(t.status)) return false;
      if (stageFilter === 'WORK_SUBMITTED' && t.status !== 'WORK_SUBMITTED') return false;
      if (stageFilter === 'RESOLVED' && !['RESOLVED', 'CLOSED_VERIFIED'].includes(t.status)) return false;
      if (!q) return true;
      return [t.ticket_id, t.title, t.category, t.location_snapshot, t.requester_name || '', t.assigned_staff_name || '']
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [tickets, ticketSearch, categoryFilter, stageFilter]);

  const handleBroadcastSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastTitle.trim() || !broadcastMessage.trim()) return;

    setBroadcasting(true);
    setBroadcastSuccess(null);
    setBroadcastError(null);
    try {
      const res = await apiFetch('/api/notifications/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          title: broadcastTitle,
          message: broadcastMessage,
          targetRole: broadcastTarget,
          authorName: currentUser.name
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBroadcastError(data.error || 'The campus announcement could not be published.');
        return;
      }

      const audienceLabel =
        broadcastTarget === 'all'
          ? 'all campus users'
          : broadcastTarget === 'faculty'
          ? 'Faculty / Staff'
          : broadcastTarget === 'student'
          ? 'Students'
          : 'Technicians';
      setBroadcastSuccess(`Published to ${data.recipientCount ?? 0} active account(s) in ${audienceLabel}.`);
      setBroadcastTitle('');
      setBroadcastMessage('');
      await onRefreshNotifications();
    } catch (err) {
      console.error('Error broadcasting announcement:', err);
      setBroadcastError('Network error while publishing the campus announcement.');
    } finally {
      setBroadcasting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-7">
      {/* Administrator Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-850 to-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-7 shadow-2xl flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex items-center space-x-2 text-xs">
            <span className="px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 font-semibold flex items-center space-x-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Campus Facility Administrator</span>
            </span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-300 font-mono">Ops Control: Dr. M. S. Sheshgiri Campus</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">Administrator Command Center</h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
            Global oversight across Belagavi campus infrastructure. Review AI Supervisor dispatch decisions, broadcast campus alerts, inspect all assigned/resolved tickets, and manage campus knowledge.
          </p>
        </div>

        <button
          onClick={() => onNavigateTab('decision-center')}
          className="px-5 py-3 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs uppercase tracking-wider rounded-2xl shadow-xl flex items-center space-x-2 transition-all cursor-pointer shrink-0"
        >
          <Bot className="w-4 h-4" />
          <span>AI Decision Center</span>
          {pendingApprovalsCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold animate-pulse">
              {pendingApprovalsCount}
            </span>
          )}
        </button>
      </div>

      {/* Real-time Classified Ticket Counts */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {[
          { id: 'ALL' as const, label: 'Total Tickets', count: tickets.length, sub: 'All campus zones', tone: 'text-white' },
          { id: 'PENDING' as const, label: 'Pending Approval', count: pendingCount, sub: 'Awaiting triage', tone: 'text-amber-300' },
          { id: 'ASSIGNED' as const, label: 'Assigned', count: assignedCount, sub: 'Dispatched to tech', tone: 'text-sky-400' },
          { id: 'IN_PROGRESS' as const, label: 'In Progress', count: inProgressCount, sub: 'Field work active', tone: 'text-violet-400' },
          { id: 'WORK_SUBMITTED' as const, label: 'Submitted Review', count: awaitingVerificationCount, sub: 'Awaiting sign-off', tone: 'text-amber-400' },
          { id: 'RESOLVED' as const, label: 'Resolved List', count: verifiedClosedCount, sub: 'Verified & closed', tone: 'text-emerald-400' }
        ].map(card => (
          <button
            key={card.id}
            type="button"
            onClick={() => setStageFilter(card.id)}
            className={`bg-slate-900 border rounded-2xl p-4 space-y-1 shadow text-left cursor-pointer transition-all ${
              stageFilter === card.id ? 'border-amber-400 ring-1 ring-amber-400/40' : 'border-slate-800 hover:border-slate-700'
            }`}
          >
            <div className={`text-xs font-semibold uppercase tracking-wider ${card.tone}`}>{card.label}</div>
            <div className={`text-2xl font-black ${card.tone}`}>{card.count}</div>
            <div className="text-[10px] text-slate-500">{card.sub}</div>
          </button>
        ))}
      </div>

      {/* Classified Campus Ticket Inspector */}
      <section className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white">Campus Ticket Tracker &amp; Resolution Lookup ({filteredTickets.length})</h2>
            <p className="text-xs text-slate-400">Filter by Ticket ID, category, or workflow stage and click Open Ticket for complete reporter and resolution history.</p>
          </div>
          <button
            type="button"
            onClick={onRefreshTickets}
            className="self-start rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-slate-200 hover:border-amber-400 cursor-pointer"
          >
            Refresh Tickets
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              value={ticketSearch}
              onChange={e => setTicketSearch(e.target.value)}
              placeholder="Search by Ticket ID, reporter, title..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value)}
            aria-label="Filter by ticket category"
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
            value={stageFilter}
            onChange={e => setStageFilter(e.target.value as typeof stageFilter)}
            aria-label="Filter by workflow stage"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:outline-none"
          >
            <option value="ALL">All Stages</option>
            <option value="PENDING">Pending Approval</option>
            <option value="ASSIGNED">Assigned</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="WORK_SUBMITTED">Submitted for Review</option>
            <option value="RESOLVED">Resolved List</option>
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[420px] overflow-y-auto pr-1">
          {filteredTickets.length > 0 ? (
            filteredTickets.map(ticket => (
              <article key={ticket.ticket_id} className="rounded-2xl border border-slate-800 bg-slate-950 p-4 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-amber-300">{ticket.ticket_id}</span>
                    <span className="rounded bg-slate-900 border border-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                      {ticket.category}
                    </span>
                  </div>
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

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <User className="w-3 h-3" />
                    {ticket.requester_name || ticket.requester_id}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    {new Date(ticket.created_at).toLocaleString()}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    {ticket.location_snapshot}
                  </span>
                  {ticket.assigned_staff_name && (
                    <span className="inline-flex items-center gap-1 text-sky-300">
                      <Wrench className="w-3 h-3" />
                      {ticket.assigned_staff_name}
                    </span>
                  )}
                </div>

                <div className="pt-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setSelectedTicket(ticket)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 hover:border-amber-400 px-3 py-1.5 text-[11px] font-bold text-amber-300 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Open Details</span>
                  </button>
                </div>
              </article>
            ))
          ) : (
            <p className="col-span-full rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
              No tickets matched your filter.
            </p>
          )}
        </div>
      </section>

      {/* Main Grid: Broadcast Tool + Technician Roster & Modules */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        <div className="lg:col-span-6 space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-4">
            <div className="flex items-center space-x-2">
              <Megaphone className="w-5 h-5 text-amber-400" />
              <h2 className="text-base font-bold text-white">Broadcast Campus Notification</h2>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Send campus alerts to everyone or to a selected student, faculty, staff, or technician audience.
            </p>

            <form onSubmit={handleBroadcastSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">Target Audience</label>
                <div className="flex gap-2">
                  {[
                    { id: 'all', label: 'All Campus' },
                    { id: 'student', label: 'Students' },
                    { id: 'faculty', label: 'Faculty / Staff' },
                    { id: 'technician', label: 'Technicians' }
                  ].map(target => (
                    <button
                      key={target.id}
                      type="button"
                      onClick={() => setBroadcastTarget(target.id as any)}
                      className={`flex-1 py-1.5 px-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        broadcastTarget === target.id
                          ? 'bg-amber-500 text-slate-950 shadow'
                          : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-white'
                      }`}
                    >
                      {target.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">Announcement Title</label>
                <input
                  type="text"
                  value={broadcastTitle}
                  onChange={e => setBroadcastTitle(e.target.value)}
                  placeholder="e.g. Scheduled Water Pipeline Maintenance in Silver Jubilee Block"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">Announcement Message</label>
                <textarea
                  rows={3}
                  value={broadcastMessage}
                  onChange={e => setBroadcastMessage(e.target.value)}
                  placeholder="e.g. Please note that drinking water supply and washroom line inspection will take place between 2:00 PM and 4:00 PM tomorrow..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  required
                />
              </div>

              {broadcastSuccess && (
                <div role="status" className="p-3 bg-emerald-950/60 border border-emerald-800 rounded-xl text-emerald-300 text-xs flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{broadcastSuccess}</span>
                </div>
              )}
              {broadcastError && (
                <div role="alert" className="p-3 bg-rose-950/60 border border-rose-800 rounded-xl text-rose-300 text-xs">
                  {broadcastError}
                </div>
              )}

              <button
                type="submit"
                disabled={broadcasting}
                className="w-full py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl shadow-lg transition-all flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                <span>{broadcasting ? 'Broadcasting Alert...' : 'Publish Campus Broadcast'}</span>
              </button>
            </form>
          </div>
        </div>

        <div className="lg:col-span-6 space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Users className="w-5 h-5 text-sky-400" />
                <h2 className="text-base font-bold text-white">Technician Duty Roster</h2>
              </div>
              <span className="text-xs text-slate-400">{staffList.length} staff registered</span>
            </div>

            <div className="space-y-2.5">
              {staffList.slice(0, 5).map(staff => (
                <div key={staff.staff_id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs">
                  <div className="flex items-center space-x-3">
                    <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <div>
                      <h4 className="font-bold text-white">{staff.full_name}</h4>
                      <p className="text-[11px] text-slate-400">
                        {staff.category} · {staff.specialization}
                      </p>
                    </div>
                  </div>
                  <span className="text-amber-300 font-mono text-[11px]">{staff.contact_number}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-3">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">Campus Operations Engine Modules</h3>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onNavigateTab('decision-center')}
                className="p-3 rounded-xl bg-slate-950 hover:bg-slate-850 border border-slate-800 text-left transition-colors cursor-pointer group"
              >
                <div className="text-amber-400 font-bold text-xs flex items-center justify-between">
                  <span>AI Decision Center</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-amber-400" />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">Supervisor dispatch gate</p>
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('layout-manager')}
                className="p-3 rounded-xl bg-slate-950 hover:bg-slate-850 border border-slate-800 text-left transition-colors cursor-pointer group"
              >
                <div className="text-sky-400 font-bold text-xs flex items-center justify-between">
                  <span>Campus Directory</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-sky-400" />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">Buildings &amp; classrooms</p>
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('knowledge-base')}
                className="p-3 rounded-xl bg-slate-950 hover:bg-slate-850 border border-slate-800 text-left transition-colors cursor-pointer group"
              >
                <div className="text-purple-400 font-bold text-xs flex items-center justify-between">
                  <span>Knowledge Base</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-purple-400" />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">Qdrant &amp; MongoDB docs</p>
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('activity-log')}
                className="p-3 rounded-xl bg-slate-950 hover:bg-slate-850 border border-slate-800 text-left transition-colors cursor-pointer group"
              >
                <div className="text-emerald-400 font-bold text-xs flex items-center justify-between">
                  <span>Activity Log</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-emerald-400" />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">Audit &amp; LangSmith traces</p>
              </button>
            </div>
          </div>
        </div>
      </div>

      <TicketDetailsModal ticket={selectedTicket} onClose={() => setSelectedTicket(null)} />
    </div>
  );
};
