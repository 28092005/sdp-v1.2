import React, { useState, useEffect } from 'react';
import { apiFetch } from '../apiFetch.ts';
import { TicketItem, UserProfile } from '../types.ts';
import { 
  Wrench, 
  CheckCircle2, 
  Clock, 
  MapPin, 
  AlertTriangle, 
  FileCheck, 
  DollarSign, 
  RefreshCw,
  Search
} from 'lucide-react';

interface StaffDashboardProps {
  currentUser: UserProfile;
}

export const StaffDashboard: React.FC<StaffDashboardProps> = ({ currentUser }) => {
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [maintenanceHistory, setMaintenanceHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState<TicketItem | null>(null);
  const [resolutionText, setResolutionText] = useState('');
  const [partsReplaced, setPartsReplaced] = useState('');
  const [costInr, setCostInr] = useState('0');
  const [feedback, setFeedback] = useState<string | null>(null);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [tRes, mRes] = await Promise.all([
        apiFetch('/api/tickets'),
        apiFetch('/api/maintenance-history')
      ]);
      const tData = await tRes.json();
      const mData = await mRes.json();
      setTickets(tData.tickets || []);
      setMaintenanceHistory(mData.history || []);
    } catch (err) {
      console.error('Error fetching staff data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleResolveTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !resolutionText.trim()) return;

    try {
      const res = await apiFetch(`/api/tickets/${selectedTicket.ticket_id}/submit-work`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resolution_notes: resolutionText,
          parts_replaced: partsReplaced || 'None',
          cost_inr: Number(costInr) || 0,
        })
      });

      if (res.ok) {
        setFeedback(`Ticket ${selectedTicket.ticket_id} submitted for user verification! The student/staff reporter has been notified to verify.`);
        setSelectedTicket(null);
        setResolutionText('');
        setPartsReplaced('');
        setCostInr('0');
        fetchData();
      }
    } catch (err) {
      setFeedback('Failed to update ticket status.');
    }
  };

  const activeTickets = tickets.filter(t => t.status !== 'RESOLVED' && t.status !== 'CLOSED_VERIFIED');
  const resolvedTickets = tickets.filter(t => t.status === 'RESOLVED' || t.status === 'CLOSED_VERIFIED');

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-xl sm:text-2xl font-black text-white">
              Technician &amp; Staff Workboard
            </h1>
            <span className="px-2.5 py-0.5 text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-full">
              Operations Center
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-300 mt-1">
            Logged in as <strong>{currentUser.name}</strong> ({currentUser.department})
          </p>
        </div>

        <button
          onClick={fetchData}
          className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center space-x-1.5 transition-all self-start md:self-auto shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Workboard</span>
        </button>
      </div>

      {feedback && (
        <div className="p-3 bg-emerald-950/80 border border-emerald-800 text-emerald-300 text-xs rounded-xl flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Main Grid: Active Queue + Resolution Form / Details */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Active Ticket List (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white flex items-center space-x-2">
                <Clock className="w-4 h-4 text-amber-400" />
                <span>Active Assigned Work Queue ({activeTickets.length})</span>
              </h2>
            </div>

            <div className="space-y-3">
              {activeTickets.length > 0 ? (
                activeTickets.map(t => (
                  <div
                    key={t.ticket_id}
                    onClick={() => setSelectedTicket(t)}
                    className={`p-4 rounded-xl cursor-pointer border transition-all text-xs space-y-2 ${
                      selectedTicket?.ticket_id === t.ticket_id
                        ? 'bg-amber-500/10 border-amber-500/50 ring-1 ring-amber-500/50'
                        : 'bg-slate-950 hover:bg-slate-850 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-amber-300">
                        {t.ticket_id}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                        t.priority === 'CRITICAL' ? 'bg-rose-950 text-rose-400' :
                        t.priority === 'HIGH' ? 'bg-amber-950 text-amber-400' : 'bg-slate-800 text-slate-300'
                      }`}>
                        {t.priority}
                      </span>
                    </div>

                    <div className="font-semibold text-slate-100 text-sm">
                      {t.title}
                    </div>

                    <div className="flex items-center space-x-1.5 text-slate-400 text-[11px]">
                      <MapPin className="w-3.5 h-3.5 text-slate-500" />
                      <span>{t.location_snapshot}</span>
                    </div>

                    {t.recommendation && (
                      <p className="text-[11px] text-amber-300/90 bg-slate-900 p-2 rounded border border-slate-800/80">
                        <strong>AI Recommended Action:</strong> {t.recommendation}
                      </p>
                    )}
                  </div>
                ))
              ) : (
                <div className="p-8 text-center text-xs text-slate-500 bg-slate-950 rounded-xl">
                  No pending tickets assigned. All operational complaints cleared!
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Resolution Drawer / Form (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          {selectedTicket ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold">Actioning Ticket</span>
                <h3 className="text-base font-bold text-white mt-0.5">
                  {selectedTicket.ticket_id}: {selectedTicket.title}
                </h3>
                <p className="text-xs text-slate-400 mt-1">{selectedTicket.description}</p>
              </div>

              <form onSubmit={handleResolveTicket} className="space-y-3 pt-2">
                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase mb-1">
                    Action Taken / Resolution Summary
                  </label>
                  <textarea
                    rows={3}
                    value={resolutionText}
                    onChange={(e) => setResolutionText(e.target.value)}
                    placeholder="e.g. Replaced HDMI booster cable and cleaned dust filters..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase mb-1">
                      Parts Replaced
                    </label>
                    <input
                      type="text"
                      value={partsReplaced}
                      onChange={(e) => setPartsReplaced(e.target.value)}
                      placeholder="e.g. HDMI cable 15m"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-xs text-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase mb-1">
                      Cost (₹ INR)
                    </label>
                    <input
                      type="number"
                      value={costInr}
                      onChange={(e) => setCostInr(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-xs text-white focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl flex items-center justify-center space-x-1.5 shadow transition-colors"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Submit Resolution &amp; Close Ticket</span>
                </button>
              </form>
            </div>
          ) : (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center text-slate-400">
              <FileCheck className="w-8 h-8 mx-auto text-slate-500 mb-2" />
              <p className="text-xs">Select any assigned ticket on the left to enter maintenance notes and close it.</p>
            </div>
          )}

          {/* Historical Logs Strip */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
              Recent Maintenance Logs ({maintenanceHistory.length})
            </h3>
            <div className="max-h-56 overflow-y-auto space-y-2 pr-1 scrollbar-thin text-xs">
              {maintenanceHistory.map((m: any) => (
                <div key={m.log_id} className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between text-slate-400 text-[10px]">
                    <span className="font-mono text-amber-300">{m.log_id}</span>
                    <span>{m.serviced_date}</span>
                  </div>
                  <div className="text-slate-200 font-medium text-[11px]">{m.action_taken}</div>
                  <div className="text-[10px] text-slate-400">
                    Tech: {m.technician_name} • Cost: ₹{m.cost_inr}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
