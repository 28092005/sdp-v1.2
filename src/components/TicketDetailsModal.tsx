import React from 'react';
import { Calendar, CheckCircle2, MapPin, Star, User, Wrench, X, FileText, AlertTriangle } from 'lucide-react';
import type { TicketItem } from '../types.ts';

interface TicketDetailsModalProps {
  ticket: TicketItem | null;
  onClose: () => void;
}

const formatTimestamp = (value?: string) => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString();
};

export const TicketDetailsModal: React.FC<TicketDetailsModalProps> = ({ ticket, onClose }) => {
  if (!ticket) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-700 rounded-3xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="sticky top-0 z-10 px-6 py-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-black text-amber-400 bg-amber-500/10 border border-amber-500/30 px-2.5 py-0.5 rounded">
                {ticket.ticket_id}
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-800 text-slate-200 border border-slate-700">
                {ticket.status === 'REMOVED' ? 'Removed by Admin' : ticket.status.replaceAll('_', ' ')}
              </span>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-950 text-amber-300 border border-slate-800">
                Priority: {ticket.priority}
              </span>
            </div>
            <h3 className="text-base font-bold text-white mt-2">{ticket.title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close ticket details"
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
              <div className="flex items-center gap-1.5 text-slate-400 font-semibold uppercase text-[10px]">
                <User className="w-3.5 h-3.5 text-sky-400" />
                <span>Submitted By</span>
              </div>
              <div className="text-white font-bold">{ticket.requester_name || ticket.requester_id}</div>
              {ticket.requester_department && (
                <div className="text-slate-400">{ticket.requester_department}</div>
              )}
              {ticket.requester_email && (
                <div className="text-slate-500 font-mono text-[11px]">{ticket.requester_email}</div>
              )}
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
              <div className="flex items-center gap-1.5 text-slate-400 font-semibold uppercase text-[10px]">
                <Calendar className="w-3.5 h-3.5 text-amber-400" />
                <span>Submitted Date &amp; Time</span>
              </div>
              <div className="text-white font-bold">{formatTimestamp(ticket.created_at)}</div>
              <div className="text-slate-400">Category: {ticket.category}</div>
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
              <div className="flex items-center gap-1.5 text-slate-400 font-semibold uppercase text-[10px]">
                <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                <span>Campus Location</span>
              </div>
              <div className="text-white font-bold">{ticket.location_snapshot}</div>
              <div className="text-slate-500 font-mono text-[11px]">{ticket.location_id}</div>
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
              <div className="flex items-center gap-1.5 text-slate-400 font-semibold uppercase text-[10px]">
                <Wrench className="w-3.5 h-3.5 text-violet-400" />
                <span>Assigned Technician</span>
              </div>
              <div className="text-white font-bold">
                {ticket.assigned_staff_name || ticket.assigned_staff_id || 'Pending Assignment'}
              </div>
              {ticket.assigned_staff_id && ticket.assigned_staff_name && (
                <div className="text-slate-500 font-mono text-[11px]">{ticket.assigned_staff_id}</div>
              )}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
            <div className="flex items-center gap-1.5 text-slate-400 font-semibold uppercase text-[10px]">
              <FileText className="w-3.5 h-3.5 text-amber-400" />
              <span>Issue Description</span>
            </div>
            <p className="text-slate-200 leading-relaxed whitespace-pre-wrap">{ticket.description}</p>
          </div>

          {ticket.recommendation && (
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
              <div className="text-[10px] font-bold uppercase text-sky-400">AI Supervisor Recommendation</div>
              <p className="text-slate-300 leading-relaxed">{ticket.recommendation}</p>
            </div>
          )}

          {(ticket.resolution_notes || ticket.parts_replaced || ticket.cost_inr !== undefined) && (
            <div className="p-4 rounded-xl bg-emerald-950/25 border border-emerald-700/50 space-y-2">
              <div className="flex items-center gap-1.5 text-emerald-300 font-bold uppercase text-[10px]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Resolution &amp; Repair Details</span>
              </div>
              {ticket.resolution_notes && (
                <p className="text-slate-100 leading-relaxed">{ticket.resolution_notes}</p>
              )}
              <div className="flex flex-wrap gap-4 text-[11px] text-slate-300 pt-1">
                {ticket.parts_replaced && (
                  <span>
                    Parts Replaced: <strong className="text-white">{ticket.parts_replaced}</strong>
                  </span>
                )}
                {ticket.cost_inr !== undefined && (
                  <span>
                    Cost: <strong className="text-emerald-300">₹{ticket.cost_inr}</strong>
                  </span>
                )}
              </div>
            </div>
          )}

          {ticket.verification_rating && (
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
              <div className="flex items-center gap-1.5 text-amber-400 font-bold">
                <Star className="w-3.5 h-3.5 fill-amber-400" />
                <span>Reporter Verification Sign-off: {ticket.verification_rating}/5</span>
              </div>
              {ticket.verification_feedback && (
                <p className="text-slate-300 italic">"{ticket.verification_feedback}"</p>
              )}
            </div>
          )}

          {ticket.dispute_reason && (
            <div className="p-4 rounded-xl bg-rose-950/30 border border-rose-700/50 space-y-1">
              <div className="flex items-center gap-1.5 text-rose-300 font-bold">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Dispute / Reopen Reason</span>
              </div>
              <p className="text-rose-200">{ticket.dispute_reason}</p>
            </div>
          )}

          {ticket.removal_reason && (
            <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-700/60 space-y-1">
              <div className="text-[10px] font-bold uppercase text-rose-300">Admin Removal Reason</div>
              <p className="text-rose-200">{ticket.removal_reason}</p>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-800 text-[11px]">
            <div>
              <span className="text-slate-500 block">Created</span>
              <span className="text-slate-300">{formatTimestamp(ticket.created_at)}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Work Started</span>
              <span className="text-slate-300">{formatTimestamp(ticket.started_at)}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Work Submitted</span>
              <span className="text-slate-300">{formatTimestamp(ticket.work_submitted_at)}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Verified / Closed</span>
              <span className="text-slate-300">{formatTimestamp(ticket.verified_at || ticket.resolved_at)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
