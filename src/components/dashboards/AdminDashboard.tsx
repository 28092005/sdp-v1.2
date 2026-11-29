import React, { useState } from 'react';
import { apiFetch } from '../../apiFetch.ts';
import { TicketItem, UserProfile, StaffItem, sortByPriority } from '../../types.ts';
import { 
  ShieldCheck, 
  AlertTriangle, 
  CheckCircle2, 
  Clock, 
  Users, 
  Megaphone, 
  Wrench, 
  Activity, 
  Send, 
  Bot, 
  Sparkles,
  ChevronRight,
  Database,
  Layers,
  FlaskConical
} from 'lucide-react';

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
  // Broadcast Announcement State
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [broadcastTarget, setBroadcastTarget] = useState<'all' | 'student' | 'faculty' | 'technician'>('all');
  const [broadcasting, setBroadcasting] = useState(false);
  const [broadcastSuccess, setBroadcastSuccess] = useState<string | null>(null);
  const [broadcastError, setBroadcastError] = useState<string | null>(null);

  // Metrics — use sortByPriority for the live ticket list shown in admin
  const sortedTickets = sortByPriority(tickets);
  const criticalCount = tickets.filter(t => t.urgency === 'CRITICAL' || t.priority === 'CRITICAL').length;
  const inProgressCount = tickets.filter(t => t.status === 'IN_PROGRESS' || t.status === 'ASSIGNED').length;
  const awaitingVerificationCount = tickets.filter(t => t.status === 'WORK_SUBMITTED').length;
  const verifiedClosedCount = tickets.filter(t => t.status === 'CLOSED_VERIFIED' || t.status === 'RESOLVED').length;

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

      const audienceLabel = broadcastTarget === 'all' ? 'all campus users'
        : broadcastTarget === 'faculty' ? 'Faculty / Staff'
        : broadcastTarget === 'student' ? 'Students'
        : 'Technicians';
      setBroadcastSuccess(
        `Published to ${data.recipientCount ?? 0} active account(s) in ${audienceLabel}.`
      );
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

          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
            Administrator Command Center
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
            Global oversight across Belagavi campus infrastructure. Review AI Supervisor dispatch decisions, broadcast campus alerts, monitor technician workload, and inspect verification metrics.
          </p>
        </div>

        {/* Quick Decision Center Action */}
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

      {/* Real-time KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow">
          <div className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Total Tickets</div>
          <div className="text-2xl font-black text-white">{tickets.length}</div>
          <div className="text-[10px] text-slate-500">All campus zones</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow">
          <div className="text-xs text-rose-400 font-semibold uppercase tracking-wider">Critical Urgent</div>
          <div className="text-2xl font-black text-rose-400">{criticalCount}</div>
          <div className="text-[10px] text-slate-500">Priority 1 faults</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow">
          <div className="text-xs text-sky-400 font-semibold uppercase tracking-wider">In Progress</div>
          <div className="text-2xl font-black text-sky-400">{inProgressCount}</div>
          <div className="text-[10px] text-slate-500">Field work active</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow">
          <div className="text-xs text-amber-400 font-semibold uppercase tracking-wider">User Verification</div>
          <div className="text-2xl font-black text-amber-400">{awaitingVerificationCount}</div>
          <div className="text-[10px] text-slate-500">Awaiting user sign-off</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow">
          <div className="text-xs text-emerald-400 font-semibold uppercase tracking-wider">Verified Closed</div>
          <div className="text-2xl font-black text-emerald-400">{verifiedClosedCount}</div>
          <div className="text-[10px] text-slate-500">Confirmed by users</div>
        </div>
      </div>

      {/* Main Grid: Broadcast Tool + Technician Workload & Approvals */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* Left Column: Broadcast Campus Announcement (6 cols) */}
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
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
                  Target Audience
                </label>
                <div className="flex gap-2">
                  {[
                    { id: 'all', label: 'All Campus' },
                    { id: 'student', label: 'Students' },
                    { id: 'faculty', label: 'Faculty / Staff' },
                    { id: 'technician', label: 'Technicians' }
                  ].map((target) => (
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
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
                  Announcement Title
                </label>
                <input
                  type="text"
                  value={broadcastTitle}
                  onChange={(e) => setBroadcastTitle(e.target.value)}
                  placeholder="e.g. Scheduled Water Pipeline Maintenance in Silver Jubilee Block"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
                  Announcement Message
                </label>
                <textarea
                  rows={3}
                  value={broadcastMessage}
                  onChange={(e) => setBroadcastMessage(e.target.value)}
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

        {/* Right Column: Technician Availability & System Links (6 cols) */}
        <div className="lg:col-span-6 space-y-6">
          {/* Technician Roster */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Users className="w-5 h-5 text-sky-400" />
                <h2 className="text-base font-bold text-white">Technician Duty Roster</h2>
              </div>
              <span className="text-xs text-slate-400">{staffList.length} staff registered</span>
            </div>

            <div className="space-y-2.5">
              {staffList.slice(0, 5).map((staff) => (
                <div
                  key={staff.staff_id}
                  className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs"
                >
                  <div className="flex items-center space-x-3">
                    <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <div>
                      <h4 className="font-bold text-white">{staff.full_name}</h4>
                      <p className="text-[11px] text-slate-400">
                        {staff.category} · {staff.specialization}
                      </p>
                    </div>
                  </div>
                  <span className="text-amber-300 font-mono text-[11px]">
                    {staff.contact_number}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Quick Management Shortcuts */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-3">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
              Campus Operations Engine Modules
            </h3>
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
                  <span>Official Knowledge</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-purple-400" />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">Belagavi web crawler</p>
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('evaluator')}
                className="p-3 rounded-xl bg-slate-950 hover:bg-slate-850 border border-slate-800 text-left transition-colors cursor-pointer group"
              >
                <div className="text-emerald-400 font-bold text-xs flex items-center justify-between">
                  <span>Benchmark Suite</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-emerald-400" />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">Automated evaluation</p>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
