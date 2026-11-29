import React, { useState } from 'react';
import { apiFetch } from '../apiFetch.ts';
import { TicketItem, UserProfile } from '../types.ts';
import { 
  CheckCircle2, 
  XCircle, 
  AlertTriangle, 
  Star, 
  Wrench, 
  MapPin, 
  Clock, 
  DollarSign, 
  User, 
  ShieldCheck,
  Send,
  Sparkles,
  X
} from 'lucide-react';

interface TicketVerificationModalProps {
  ticket: TicketItem;
  currentUser: UserProfile;
  isOpen: boolean;
  onClose: () => void;
  onVerificationComplete: () => void;
  initialMode?: 'confirm' | 'dispute';
}

export const TicketVerificationModal: React.FC<TicketVerificationModalProps> = ({
  ticket,
  currentUser,
  isOpen,
  onClose,
  onVerificationComplete,
  initialMode = 'confirm'
}) => {
  const [rating, setRating] = useState<number>(5);
  const [feedback, setFeedback] = useState<string>('Repairs inspected on-site. Everything is working in optimal order.');
  const [isDisputing, setIsDisputing] = useState<boolean>(initialMode === 'dispute');
  const [disputeReason, setDisputeReason] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleConfirmAndClose = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await apiFetch(`/api/tickets/${ticket.ticket_id}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CONFIRM',
          rating,
          feedback,
        })
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || 'Failed to verify ticket.');
      } else {
        setSuccessMessage(`Ticket ${ticket.ticket_id} verified successfully! Ticket is now officially CLOSED.`);
        setTimeout(() => {
          onVerificationComplete();
          onClose();
        }, 1500);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error connecting to server.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeReason.trim()) {
      setErrorMessage('Please describe why the issue is still unresolved.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await apiFetch(`/api/tickets/${ticket.ticket_id}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'DISPUTE',
          disputeReason,
        })
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || 'Failed to dispute ticket.');
      } else {
        setSuccessMessage(`Resolution disputed. Ticket ${ticket.ticket_id} has been reopened with HIGH priority for the technician.`);
        setTimeout(() => {
          onVerificationComplete();
          onClose();
        }, 1800);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error connecting to server.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
      <div className="bg-slate-900 border border-slate-700/80 rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-6 py-5 bg-gradient-to-r from-slate-900 via-slate-850 to-slate-900 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-xs font-mono font-bold text-amber-400">{ticket.ticket_id}</span>
                <span className="text-slate-600">·</span>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  Verification Required
                </span>
              </div>
              <h2 className="text-base font-bold text-white mt-0.5">
                Verify Technician Repairs &amp; Sign Off
              </h2>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {successMessage ? (
            <div className="p-6 text-center space-y-3 bg-emerald-950/40 border border-emerald-800/80 rounded-2xl">
              <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto animate-bounce" />
              <h3 className="text-base font-bold text-white">Action Completed</h3>
              <p className="text-xs text-emerald-300">{successMessage}</p>
            </div>
          ) : (
            <>
              {/* Ticket & Location Summary Card */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="font-semibold text-slate-300 uppercase tracking-wider">Reported Issue</span>
                  <span className="flex items-center space-x-1">
                    <MapPin className="w-3.5 h-3.5 text-amber-400" />
                    <span>{ticket.location_snapshot}</span>
                  </span>
                </div>
                <h3 className="text-sm font-bold text-white">{ticket.title}</h3>
                <p className="text-xs text-slate-300 leading-relaxed">{ticket.description}</p>
              </div>

              {/* Technician's Submitted Resolution Card */}
              <div className="bg-amber-500/5 border border-amber-500/20 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2 text-xs font-bold text-amber-400 uppercase tracking-wider">
                    <Wrench className="w-4 h-4" />
                    <span>Technician Work Report</span>
                  </div>
                  <span className="text-[11px] text-slate-400 font-mono">
                    Submitted: {ticket.work_submitted_at ? new Date(ticket.work_submitted_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Recently'}
                  </span>
                </div>

                <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800 space-y-2 text-xs">
                  <div>
                    <span className="text-slate-400">Assigned Technician: </span>
                    <strong className="text-slate-200">{ticket.assigned_staff_name || 'Assigned technician'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400">Work Completed: </span>
                    <p className="text-slate-200 mt-0.5 leading-relaxed">
                      {ticket.resolution_notes || 'Diagnosed fault, replaced damaged component, calibrated equipment, and verified functional operation.'}
                    </p>
                  </div>
                  {ticket.parts_replaced && (
                    <div className="flex items-center justify-between pt-1 border-t border-slate-800/80">
                      <div>
                        <span className="text-slate-400">Parts Replaced: </span>
                        <span className="text-amber-300 font-medium">{ticket.parts_replaced}</span>
                      </div>
                      {ticket.cost_inr !== undefined && (
                        <div className="text-right">
                          <span className="text-slate-400">Repair Cost: </span>
                          <span className="text-emerald-400 font-bold">₹{ticket.cost_inr}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="text-[11px] text-slate-400 flex items-center space-x-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>KLE Protocol: The technician cannot close the ticket. Only the user's sign-off officially verifies completion.</span>
                </div>
              </div>

              {errorMessage && (
                <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-300 text-xs flex items-center space-x-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Mode Switch: Confirm & Close vs Dispute */}
              {!isDisputing ? (
                /* CONFIRM & CLOSE FORM */
                <form onSubmit={handleConfirmAndClose} className="space-y-4">
                  {/* Star Rating */}
                  <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-2">
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                      Rate Resolution Quality (1 - 5 Stars)
                    </label>
                    <div className="flex items-center space-x-2 pt-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRating(star)}
                          className="p-1 text-slate-600 hover:text-amber-400 transition-colors focus:outline-none cursor-pointer"
                        >
                          <Star
                            className={`w-7 h-7 ${
                              star <= rating
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-700'
                            }`}
                          />
                        </button>
                      ))}
                      <span className="text-xs font-bold text-amber-400 ml-2">
                        {rating === 5 && '5/5 — Excellent & Prompt'}
                        {rating === 4 && '4/5 — Very Good'}
                        {rating === 3 && '3/5 — Satisfactory'}
                        {rating === 2 && '2/5 — Needs Improvement'}
                        {rating === 1 && '1/5 — Unsatisfactory'}
                      </span>
                    </div>
                  </div>

                  {/* Feedback Comments */}
                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                      Verification Sign-Off Comments
                    </label>
                    <textarea
                      rows={2}
                      value={feedback}
                      onChange={(e) => setFeedback(e.target.value)}
                      placeholder="e.g. Tested equipment in room, everything is functioning perfectly."
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>

                  {/* Submit Actions */}
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => { setIsDisputing(true); setErrorMessage(null); }}
                      className="text-xs text-rose-400 hover:text-rose-300 underline font-medium cursor-pointer self-start sm:self-auto"
                    >
                      Issue still not resolved? Dispute &amp; Reopen
                    </button>

                    <div className="flex items-center space-x-2 w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={onClose}
                        className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>

                      <button
                        type="submit"
                        disabled={submitting}
                        className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-xs font-black uppercase tracking-wider shadow-lg flex items-center justify-center space-x-2 transition-all cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{submitting ? 'Verifying...' : 'Confirm & Close Ticket'}</span>
                      </button>
                    </div>
                  </div>
                </form>
              ) : (
                /* DISPUTE FORM */
                <form onSubmit={handleDispute} className="space-y-4">
                  <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-300 text-xs flex items-center space-x-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      Disputing will reopen this ticket with <strong>HIGH priority</strong> and alert both the supervisor and the technician for re-investigation.
                    </span>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                      What is still broken or unresolved? <span className="text-rose-400">*</span>
                    </label>
                    <textarea
                      rows={3}
                      value={disputeReason}
                      onChange={(e) => setDisputeReason(e.target.value)}
                      placeholder="e.g. The projector power turns on, but the HDMI signal is still flickering intermittently..."
                      className="w-full bg-slate-950 border border-rose-500/40 rounded-xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-rose-500"
                      required
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setIsDisputing(false)}
                      className="text-xs text-slate-400 hover:text-white underline cursor-pointer"
                    >
                      Back to Verification Sign-Off
                    </button>

                    <div className="flex items-center space-x-2">
                      <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>

                      <button
                        type="submit"
                        disabled={submitting}
                        className="px-5 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold uppercase tracking-wider shadow-lg flex items-center space-x-2 transition-all cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>{submitting ? 'Submitting Dispute...' : 'Dispute & Reopen Work Order'}</span>
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
