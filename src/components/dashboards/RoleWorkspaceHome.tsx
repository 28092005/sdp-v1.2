import React, { useState } from 'react';
import {
  BellRing,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Eye,
  Hourglass,
  MapPin,
  RefreshCw,
  User,
  Wrench
} from 'lucide-react';
import type { NotificationItem, TicketItem, UserProfile } from '../../types.ts';
import { TicketDetailsModal } from '../TicketDetailsModal.tsx';

export interface RoleWorkspaceHomeProps {
  currentUser: UserProfile;
  tickets: TicketItem[];
  notifications: NotificationItem[];
  onOpenVerification: (ticket: TicketItem, mode?: 'confirm' | 'dispute') => void;
  onNavigateTab: (tab: string) => void;
  onRefreshTickets?: () => void;
}

type StageFilter = 'ALL' | 'PENDING' | 'ASSIGNED' | 'IN_PROGRESS' | 'WORK_SUBMITTED' | 'RESOLVED';

const isPendingStatus = (status: string) => ['PENDING_APPROVAL', 'PENDING_ANSWER'].includes(status);
const isAssignedStatus = (status: string) => status === 'ASSIGNED';
const isInProgressStatus = (status: string) => ['IN_PROGRESS', 'REOPENED_DISPUTED'].includes(status);
const isReviewStatus = (status: string) => status === 'WORK_SUBMITTED';
const isResolvedStatus = (status: string) => ['RESOLVED', 'CLOSED_VERIFIED'].includes(status);

const statusLabel = (status: string) => (status === 'REMOVED' ? 'Removed by Admin' : status.replaceAll('_', ' '));

const statusBadgeClass = (status: string) => {
  if (isResolvedStatus(status)) return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';
  if (isReviewStatus(status)) return 'border-amber-400/50 bg-amber-500/15 text-amber-300';
  if (isInProgressStatus(status)) return 'border-violet-500/40 bg-violet-500/15 text-violet-300';
  if (isAssignedStatus(status)) return 'border-sky-500/40 bg-sky-500/15 text-sky-300';
  if (status === 'REMOVED' || status === 'REJECTED') return 'border-rose-500/40 bg-rose-500/15 text-rose-300';
  return 'border-amber-500/30 bg-amber-950/60 text-amber-300';
};

export const RoleWorkspaceHome: React.FC<RoleWorkspaceHomeProps> = ({
  currentUser,
  tickets,
  notifications,
  onOpenVerification,
  onNavigateTab,
  onRefreshTickets
}) => {
  const [stageFilter, setStageFilter] = useState<StageFilter>('ALL');
  const [selectedTicket, setSelectedTicket] = useState<TicketItem | null>(null);

  const visibleTickets = tickets
    .filter(
      ticket =>
        ticket.requester_id === currentUser.id ||
        (Array.isArray(ticket.followers) && ticket.followers.includes(currentUser.id))
    )
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const pendingTickets = visibleTickets.filter(t => isPendingStatus(t.status));
  const assignedTickets = visibleTickets.filter(t => isAssignedStatus(t.status));
  const inProgressTickets = visibleTickets.filter(t => isInProgressStatus(t.status));
  const submittedReviewTickets = visibleTickets.filter(t => isReviewStatus(t.status));
  const resolvedTickets = visibleTickets.filter(t => isResolvedStatus(t.status));
  const closedOtherTickets = visibleTickets.filter(t => ['REJECTED', 'REMOVED'].includes(t.status));

  const awaitingVerification = submittedReviewTickets.filter(t => t.requester_id === currentUser.id);
  const broadcasts = notifications.filter(notification => notification.type === 'ANNOUNCEMENT').slice(0, 2);

  const metrics: Array<{ id: StageFilter; label: string; value: number; icon: any; tone: string }> = [
    { id: 'ALL', label: 'Submitted', value: visibleTickets.length, icon: ClipboardList, tone: 'text-amber-400' },
    { id: 'PENDING', label: 'Pending Approval', value: pendingTickets.length, icon: Hourglass, tone: 'text-orange-400' },
    { id: 'ASSIGNED', label: 'Assigned', value: assignedTickets.length, icon: MapPin, tone: 'text-sky-400' },
    { id: 'IN_PROGRESS', label: 'In Progress', value: inProgressTickets.length, icon: Wrench, tone: 'text-violet-400' },
    { id: 'WORK_SUBMITTED', label: 'For Review', value: submittedReviewTickets.length, icon: Clock3, tone: 'text-amber-300' },
    { id: 'RESOLVED', label: 'Resolved', value: resolvedTickets.length, icon: CheckCircle2, tone: 'text-emerald-400' }
  ];

  const renderTicketCard = (ticket: TicketItem) => (
    <article
      key={ticket.ticket_id}
      className="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-2.5 transition-colors hover:border-slate-700"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-bold text-amber-300">{ticket.ticket_id}</span>
          <span className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-slate-400 border border-slate-800">
            {ticket.category}
          </span>
        </div>
        <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${statusBadgeClass(ticket.status)}`}>
          {statusLabel(ticket.status)}
        </span>
      </div>

      <h3 className="text-sm font-bold text-white">{ticket.title}</h3>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1">
          <MapPin className="h-3 w-3 text-slate-500" />
          {ticket.location_snapshot}
        </span>
        <span className="inline-flex items-center gap-1">
          <User className="h-3 w-3 text-slate-500" />
          Reporter: {ticket.requester_name || currentUser.name}
          {ticket.requester_department ? ` (${ticket.requester_department})` : ''}
        </span>
        <span className="inline-flex items-center gap-1">
          <Calendar className="h-3 w-3 text-slate-500" />
          {new Date(ticket.created_at).toLocaleString()}
        </span>
        {ticket.assigned_staff_name && (
          <span className="inline-flex items-center gap-1 text-sky-300">
            <Wrench className="h-3 w-3" />
            Technician: {ticket.assigned_staff_name}
          </span>
        )}
      </div>

      {ticket.status === 'REMOVED' && ticket.removal_reason && (
        <p className="text-xs text-rose-300 bg-rose-950/40 border border-rose-800/60 rounded-lg p-2">
          Admin removal reason: {ticket.removal_reason}
        </p>
      )}
      {ticket.resolution_notes && (
        <p className="text-xs text-emerald-300 bg-emerald-950/25 border border-emerald-800/50 rounded-lg p-2">
          {ticket.ticket_type === 'KNOWLEDGE_ESCALATION' ? 'Official Admin Answer: ' : 'Resolution: '}
          {ticket.resolution_notes}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => setSelectedTicket(ticket)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-slate-200 hover:border-amber-500/50 cursor-pointer"
        >
          <Eye className="h-3.5 w-3.5 text-amber-400" />
          <span>Open Details</span>
        </button>

        {ticket.requester_id === currentUser.id && ticket.status === 'WORK_SUBMITTED' && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onOpenVerification(ticket, 'confirm')}
              className="rounded-lg bg-emerald-400 px-3 py-1.5 text-[11px] font-black text-slate-950 hover:bg-emerald-300 cursor-pointer"
            >
              Verify &amp; Close
            </button>
            <button
              type="button"
              onClick={() => onOpenVerification(ticket, 'dispute')}
              className="rounded-lg border border-rose-400/60 bg-rose-950/50 px-3 py-1.5 text-[11px] font-bold text-rose-200 hover:bg-rose-900/70 cursor-pointer"
            >
              Reopen
            </button>
          </div>
        )}
      </div>
    </article>
  );

  const sections: Array<{
    id: StageFilter;
    title: string;
    subtitle: string;
    items: TicketItem[];
    emptyText: string;
    highlightClass?: string;
  }> = [
    {
      id: 'PENDING',
      title: '1. Pending Approval',
      subtitle: 'Submitted issues awaiting administrator triage and technician assignment.',
      items: pendingTickets,
      emptyText: 'No tickets awaiting approval.'
    },
    {
      id: 'ASSIGNED',
      title: '2. Assigned',
      subtitle: 'Tickets assigned to a technician and queued for inspection.',
      items: assignedTickets,
      emptyText: 'No tickets currently in Assigned status.'
    },
    {
      id: 'IN_PROGRESS',
      title: '3. In Progress',
      subtitle: 'Active repairs currently being carried out on campus.',
      items: inProgressTickets,
      emptyText: 'No tickets currently in progress.'
    },
    {
      id: 'WORK_SUBMITTED',
      title: '4. Submitted for Review',
      subtitle: 'Technician work is complete and awaits your verification sign-off.',
      items: submittedReviewTickets,
      emptyText: 'No repairs awaiting your verification.'
    },
    {
      id: 'RESOLVED',
      title: '5. Resolved List',
      subtitle: 'Completed and verified tickets with full resolution history.',
      items: resolvedTickets,
      emptyText: 'No resolved tickets yet.',
      highlightClass: 'border-emerald-700/40'
    }
  ];

  const visibleSections = stageFilter === 'ALL' ? sections : sections.filter(s => s.id === stageFilter);

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <header className="rounded-3xl border border-slate-800 bg-gradient-to-r from-slate-900 via-slate-850 to-slate-900 p-6 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-amber-400">
              {currentUser.role} workspace · {currentUser.department}
            </p>
            <h1 className="mt-2 text-2xl sm:text-3xl font-black text-white">Welcome, {currentUser.name}</h1>
            <p className="mt-2 text-sm text-slate-400">
              Classified live status counts and workflow stages for tickets you reported or follow.
            </p>
          </div>
          {onRefreshTickets && (
            <button
              type="button"
              onClick={onRefreshTickets}
              className="self-start inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-xs font-bold text-slate-200 hover:border-amber-500/50 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5 text-amber-400" />
              <span>Refresh Status</span>
            </button>
          )}
        </div>

        <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {metrics.map(({ id, label, value, icon: Icon, tone }) => {
            const active = stageFilter === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setStageFilter(id)}
                className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                  active
                    ? 'border-amber-400 bg-slate-900 ring-1 ring-amber-400/40'
                    : 'border-slate-800 bg-slate-950/80 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Icon className={'h-4 w-4 ' + tone} />
                  <span className="text-xs text-slate-400">{label}</span>
                </div>
                <div className={'mt-1 text-2xl font-black ' + tone}>{value}</div>
              </button>
            );
          })}
        </div>
      </header>

      {broadcasts.map(broadcast => (
        <section key={broadcast.notification_id} className="rounded-2xl border border-sky-500/40 bg-sky-950/40 p-4" aria-label="Campus announcement">
          <div className="flex items-start gap-3">
            <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-sky-300" />
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-sky-300">Campus announcement</p>
              <h2 className="mt-1 font-bold text-white">{broadcast.title}</h2>
              <p className="mt-1 text-sm text-slate-300">{broadcast.message}</p>
            </div>
          </div>
        </section>
      ))}

      {awaitingVerification.map(ticket => (
        <section key={ticket.ticket_id} className="rounded-2xl border-2 border-amber-400/70 bg-amber-500/10 p-5" aria-label="Action required">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-amber-300">Action Required: Verify &amp; Close</p>
              <h2 className="mt-1 font-bold text-white">
                {ticket.ticket_id} · {ticket.title}
              </h2>
              <p className="mt-1 text-sm text-slate-300">{ticket.location_snapshot}</p>
              <p className="mt-2 text-xs text-slate-300">
                Technician notes: {ticket.resolution_notes || 'No resolution notes were provided.'}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onOpenVerification(ticket, 'confirm')}
                className="rounded-xl bg-emerald-400 px-4 py-3 text-sm font-black text-slate-950 hover:bg-emerald-300 cursor-pointer"
              >
                Verify &amp; Close
              </button>
              <button
                type="button"
                onClick={() => onOpenVerification(ticket, 'dispute')}
                className="rounded-xl border border-rose-400/60 bg-rose-950/50 px-4 py-3 text-sm font-black text-rose-200 hover:bg-rose-900/70 cursor-pointer"
              >
                Reopen
              </button>
            </div>
          </div>
        </section>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {metrics.map(m => (
            <button
              key={m.id}
              type="button"
              onClick={() => setStageFilter(m.id)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors ${
                stageFilter === m.id
                  ? 'border-amber-400 bg-amber-500 text-slate-950'
                  : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
              }`}
            >
              {m.label} ({m.value})
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigateTab('complaint')}
            className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold text-amber-300 hover:bg-slate-800 cursor-pointer"
          >
            Report / My Tickets
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('rag-chat')}
            className="rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
          >
            Ask Campus AI
          </button>
        </div>
      </div>

      <div className="space-y-5">
        {visibleSections.map(section => (
          <section
            key={section.id}
            className={`rounded-2xl border bg-slate-900 p-5 shadow-xl space-y-3 ${section.highlightClass || 'border-slate-800'}`}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">
                  {section.title} ({section.items.length})
                </h2>
                <p className="text-xs text-slate-400">{section.subtitle}</p>
              </div>
            </div>

            {section.items.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">{section.items.map(renderTicketCard)}</div>
            ) : (
              <p className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">
                {section.emptyText}
              </p>
            )}
          </section>
        ))}

        {stageFilter === 'ALL' && closedOtherTickets.length > 0 && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl space-y-3">
            <h2 className="text-base font-bold text-slate-300">Rejected / Removed ({closedOtherTickets.length})</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">{closedOtherTickets.map(renderTicketCard)}</div>
          </section>
        )}
      </div>

      <TicketDetailsModal ticket={selectedTicket} onClose={() => setSelectedTicket(null)} />
    </main>
  );
};
