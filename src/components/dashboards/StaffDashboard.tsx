import React from 'react';
import { TicketItem, UserProfile, sortByPriority } from '../../types.ts';
import { Briefcase, Clock, MapPin, PlusCircle, ShieldCheck } from 'lucide-react';

interface StaffDashboardProps {
  currentUser: UserProfile;
  tickets: TicketItem[];
  onNavigateTab: (tab: string) => void;
  onOpenVerification: (ticket: TicketItem) => void;
}

export const StaffDashboard: React.FC<StaffDashboardProps> = ({
  currentUser,
  tickets,
  onNavigateTab,
  onOpenVerification
}) => {
  const myTickets = sortByPriority(tickets.filter(ticket => ticket.requester_id === currentUser.id));
  const waitingForMe = myTickets.filter(ticket => ticket.status === 'WORK_SUBMITTED');
  const activeTickets = myTickets.filter(ticket =>
    !['CLOSED_VERIFIED', 'RESOLVED', 'REJECTED'].includes(ticket.status)
  );

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 space-y-6">
      <section className="rounded-3xl border border-slate-800 bg-slate-900 p-6 sm:p-8 shadow-xl">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-xs font-bold text-violet-300">
              <Briefcase className="h-4 w-4" /> CAMPUS STAFF
            </span>
            <h1 className="mt-3 text-2xl font-black text-white">Welcome, {currentUser.name}</h1>
            <p className="mt-1 text-sm text-slate-400">
              Track the campus issues you reported and review completed work.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('complaint')}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400"
          >
            <PlusCircle className="h-4 w-4" /> Report a campus issue
          </button>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">My reports</p>
          <p className="mt-2 text-3xl font-black text-white">{myTickets.length}</p>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Open reports</p>
          <p className="mt-2 text-3xl font-black text-amber-300">{activeTickets.length}</p>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Ready for my review</p>
          <p className="mt-2 text-3xl font-black text-emerald-300">{waitingForMe.length}</p>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div className="mb-4 flex items-center gap-2">
          <Clock className="h-4 w-4 text-amber-400" />
          <h2 className="font-bold text-white">My submitted tickets</h2>
        </div>
        {myTickets.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-700 p-8 text-center text-sm text-slate-400">
            You have not reported a campus issue yet.
          </p>
        ) : (
          <div className="space-y-3">
            {myTickets.map(ticket => (
              <article key={ticket.ticket_id} className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono text-xs font-bold text-amber-300">{ticket.ticket_id}</div>
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-black border ${
                      ticket.priority === 'CRITICAL' || ticket.urgency === 'CRITICAL'
                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                        : ticket.priority === 'HIGH' || ticket.urgency === 'HIGH'
                        ? 'bg-orange-500/20 text-orange-300 border-orange-500/40'
                        : ticket.priority === 'MEDIUM' || ticket.urgency === 'MEDIUM'
                        ? 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40'
                        : 'bg-slate-700 text-slate-400 border-slate-600'
                    }`}>{ticket.priority}</span>
                    <span className="rounded-full bg-slate-800 px-2.5 py-1 text-[10px] font-bold text-slate-200">
                      {ticket.status.replaceAll('_', ' ')}
                    </span>
                  </div>
                </div>
                <h3 className="mt-2 font-semibold text-white">{ticket.title}</h3>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
                  <MapPin className="h-3.5 w-3.5" /> {ticket.location_snapshot}
                </p>
                {ticket.status === 'WORK_SUBMITTED' && (
                  <button
                    type="button"
                    onClick={() => onOpenVerification(ticket)}
                    className="mt-3 inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                  >
                    <ShieldCheck className="h-4 w-4" /> Review technician work
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
};
