import React from 'react';
import { BellRing, CheckCircle2, Clock3, ClipboardList, MapPin, Wrench } from 'lucide-react';
import type { TicketItem, UserProfile, NotificationItem } from '../../types.ts';

export interface RoleWorkspaceHomeProps {
  currentUser: UserProfile;
  tickets: TicketItem[];
  notifications: NotificationItem[];
  onOpenVerification: (ticket: TicketItem, mode?: 'confirm' | 'dispute') => void;
  onNavigateTab: (tab: string) => void;
}

const isResolved = (status: string) => ['WORK_SUBMITTED', 'RESOLVED', 'CLOSED_VERIFIED'].includes(status);
const statusLabel = (status: string) => status === 'REMOVED' ? 'Removed by Admin' : status.replaceAll('_', ' ');

export const RoleWorkspaceHome: React.FC<RoleWorkspaceHomeProps> = ({
  currentUser, tickets, notifications, onOpenVerification, onNavigateTab
}) => {
  const visibleTickets = tickets
    .filter(ticket => ticket.requester_id === currentUser.id ||
      (Array.isArray(ticket.followers) && ticket.followers.includes(currentUser.id)))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const awaitingVerification = visibleTickets.filter(ticket => ticket.requester_id === currentUser.id && ticket.status === 'WORK_SUBMITTED');
  const broadcasts = notifications
    .filter(notification => notification.type === 'ANNOUNCEMENT')
    .slice(0, 2);

  const metrics = [
    { label: 'Submitted', value: visibleTickets.length, icon: ClipboardList, tone: 'text-amber-400' },
    { label: 'Assigned', value: visibleTickets.filter(ticket => ticket.status === 'ASSIGNED').length, icon: MapPin, tone: 'text-sky-400' },
    { label: 'In Progress', value: visibleTickets.filter(ticket => ticket.status === 'IN_PROGRESS').length, icon: Wrench, tone: 'text-violet-400' },
    { label: 'Resolved', value: visibleTickets.filter(ticket => isResolved(ticket.status)).length, icon: CheckCircle2, tone: 'text-emerald-400' }
  ];

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <header className="rounded-3xl border border-slate-800 bg-gradient-to-r from-slate-900 via-slate-850 to-slate-900 p-6 shadow-xl">
        <p className="text-xs font-bold uppercase tracking-wider text-amber-400">{currentUser.role} workspace ? {currentUser.department}</p>
        <h1 className="mt-2 text-2xl sm:text-3xl font-black text-white">Welcome, {currentUser.name}</h1>
        <p className="mt-2 text-sm text-slate-400">Campus service updates and actions for tickets you reported or follow.</p>
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {metrics.map(({ label, value, icon: Icon, tone }) => (
            <div key={label} className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
              <div className="flex items-center gap-2"><Icon className={'h-4 w-4 ' + tone} /><span className="text-xs text-slate-400">{label}</span></div>
              <div className={'mt-1 text-2xl font-black ' + tone}>{value}</div>
            </div>
          ))}
        </div>
      </header>

      {broadcasts.map(broadcast => (
        <section key={broadcast.notification_id} className="rounded-2xl border border-sky-500/40 bg-sky-950/40 p-4" aria-label="Campus announcement">
          <div className="flex items-start gap-3">
            <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-sky-300" />
            <div><p className="text-xs font-black uppercase tracking-wider text-sky-300">Campus announcement</p>
              <h2 className="mt-1 font-bold text-white">{broadcast.title}</h2>
              <p className="mt-1 text-sm text-slate-300">{broadcast.message}</p>
            </div>
          </div>
        </section>
      ))}

      {awaitingVerification.map(ticket => (
        <section key={ticket.ticket_id} className="animate-pulse rounded-2xl border-2 border-amber-400/70 bg-amber-500/10 p-5" aria-label="Action required">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-amber-300">Action Required: Verify &amp; Close</p>
              <h2 className="mt-1 font-bold text-white">{ticket.ticket_id} ? {ticket.title}</h2>
              <p className="mt-1 text-sm text-slate-300">{ticket.location_snapshot}</p>
              <p className="mt-2 text-xs text-slate-300">Technician notes: {ticket.resolution_notes || 'No resolution notes were provided.'}</p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <button type="button" onClick={() => onOpenVerification(ticket, 'confirm')}
                className="rounded-xl bg-emerald-400 px-4 py-3 text-sm font-black text-slate-950 hover:bg-emerald-300">Verify &amp; Close</button>
              <button type="button" onClick={() => onOpenVerification(ticket, 'dispute')}
                className="rounded-xl border border-rose-400/60 bg-rose-950/50 px-4 py-3 text-sm font-black text-rose-200 hover:bg-rose-900/70">Reopen</button>
            </div>
          </div>
        </section>
      ))}

      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl">
        <div className="flex items-center justify-between gap-3">
          <div><h2 className="text-lg font-bold text-white">Recent 3 Tickets</h2><p className="text-xs text-slate-400">Your reports and tickets you follow.</p></div>
          <button type="button" onClick={() => onNavigateTab('complaint')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold text-amber-300 hover:bg-slate-800">Open My Tickets</button>
        </div>
        <div className="mt-4 space-y-2">
          {visibleTickets.slice(0, 3).map(ticket => (
            <article key={ticket.ticket_id} className="rounded-xl border border-slate-800 bg-slate-950 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-amber-300">{ticket.ticket_id}</span>
                <span className="rounded-full border border-slate-700 px-2 py-1 text-[10px] font-bold text-slate-300">{statusLabel(ticket.status)}</span>
              </div>
              <h3 className="mt-2 text-sm font-bold text-white">{ticket.title}</h3>
              <p className="mt-1 text-xs text-slate-400">{ticket.location_snapshot}</p>
              {ticket.status === 'REMOVED' && ticket.removal_reason && <p className="mt-2 text-xs text-rose-300">Admin removal reason: {ticket.removal_reason}</p>}
              {ticket.resolution_notes && (
                <p className="mt-2 text-xs text-emerald-300">
                  {ticket.ticket_type === 'KNOWLEDGE_ESCALATION' ? 'Official Admin Answer: ' : 'Resolution: '}
                  {ticket.resolution_notes}
                </p>
              )}
            </article>
          ))}
          {visibleTickets.length === 0 && <p className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">No tickets yet. Use Campus Explorer to find a room or report an issue.</p>}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => onNavigateTab('explorer')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800">Explore Campus</button>
          <button type="button" onClick={() => onNavigateTab('rag-chat')} className="rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400">Ask Campus AI</button>
        </div>
      </section>
      <p className="flex items-center gap-2 text-xs text-slate-500"><Clock3 className="h-3.5 w-3.5" /> Ticket history and structured reporting are kept in My Tickets.</p>
    </main>
  );
};
