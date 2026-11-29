import React from 'react';
import { UserRole, UserProfile } from '../types.ts';
import { useTheme } from '../context/ThemeContext.tsx';
import { 
  Building2, 
  MapPin, 
  Bot, 
  AlertTriangle, 
  Layers, 
  Database, 
  ShieldCheck, 
  Bell, 
  LogOut, 
  LayoutDashboard,
  Users,
  FlaskConical,
  Sun,
  Moon
} from 'lucide-react';
import { AppTab, ROLE_TABS } from '../roleAccess.ts';

const DASHBOARD_LABELS: Record<UserRole, string> = {
  student: 'Student Dashboard',
  faculty: 'Faculty Dashboard',
  technician: 'Assigned Workload',
  admin: 'Admin Control Center',
  pending_staff: 'Pending Approval'
};

const TAB_DETAILS: Record<Exclude<AppTab, 'dashboard'>, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  home: { label: 'Campus Overview', icon: Building2 },
  explorer: { label: 'Campus Spatial Digital Directory & Map', icon: MapPin },
  'rag-chat': { label: 'Ask Campus AI', icon: Bot },
  complaint: { label: 'Report & Track Issue', icon: AlertTriangle },
  'decision-center': { label: 'AI Decision Center', icon: ShieldCheck },
  'user-management': { label: 'User & Role Access', icon: Users },
  'layout-manager': { label: 'Campus Layout', icon: Layers },
  'knowledge-base': { label: 'Knowledge Base', icon: Database },
  evaluator: { label: 'Evaluation Suite', icon: FlaskConical },
  'pending-approval': { label: 'Pending Approval', icon: ShieldCheck },
  'activity-log': { label: 'Activity Log', icon: ShieldCheck }
};

interface NavbarProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  currentUser: UserProfile;
  pendingApprovalsCount: number;
  unreadNotificationsCount: number;
  onOpenNotifications: () => void;
  onLogout: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  setCurrentTab,
  currentUser,
  pendingApprovalsCount,
  unreadNotificationsCount,
  onOpenNotifications,
  onLogout
}) => {
  const { theme, toggleTheme } = useTheme();
  const isLight = theme === 'light';

  const getRoleBadge = (role: UserRole): { label: string; color: string } => {
    switch (role) {
      case 'student':
        return { label: 'STUDENT', color: isLight ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' };
      case 'faculty':
        return { label: 'FACULTY', color: isLight ? 'bg-sky-100 text-sky-800 border-sky-300' : 'bg-sky-500/20 text-sky-300 border-sky-500/30' };
      case 'technician':
        return { label: 'TECHNICIAN', color: isLight ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-amber-500/20 text-amber-300 border-amber-500/30' };
      case 'admin':
        return { label: 'ADMIN', color: isLight ? 'bg-rose-100 text-rose-800 border-rose-300' : 'bg-rose-500/20 text-rose-300 border-rose-500/30' };
      default:
        return { label: 'PENDING', color: isLight ? 'bg-slate-100 text-slate-600 border-slate-300' : 'bg-slate-500/20 text-slate-300 border-slate-500/30' };
    }
  };

  const badge = getRoleBadge(currentUser.role);

  return (
    <header className={`sticky top-0 z-40 border-b shadow-md transition-colors ${
      isLight ? 'bg-white/95 backdrop-blur-md border-slate-200 text-slate-900' : 'bg-slate-900 border-slate-800 text-white'
    }`}>
      {/* Top Banner with University Identity */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          <div className="flex items-center space-x-3 cursor-pointer" onClick={() => setCurrentTab('dashboard')}>
            <div className={`w-10 h-10 rounded-xl border flex items-center justify-center font-black text-xl shadow ${
              isLight ? 'bg-amber-500/10 border-amber-500/40 text-amber-600' : 'bg-amber-500/15 border-amber-500/30 text-amber-400'
            }`}>
              K
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className={`font-bold text-base sm:text-lg tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                  KLE Technological University
                </span>
                <span className={`hidden sm:inline-block px-2 py-0.5 text-xs font-semibold rounded-full border ${
                  isLight ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                }`}>
                  Belagavi Campus
                </span>
              </div>
              <p className={`text-xs hidden sm:block ${isLight ? 'text-slate-500 font-medium' : 'text-slate-400'}`}>
                Dr. M. S. Sheshgiri Campus — AI Operations &amp; Verification Protocol
              </p>
            </div>
          </div>

          {/* Right Controls: Current Role, Theme, Notifications, and Sign Out */}
          <div className="flex items-center space-x-2 sm:space-x-2.5">
            {/* Current account identity; role is loaded from the authenticated account. */}
            <div className={`flex items-center border rounded-xl px-2.5 py-1.5 shadow-sm ${
              isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/80 border-slate-800'
            }`}>
              <div className="text-right mr-2 hidden md:block">
                <div className={`text-xs font-bold ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                  {currentUser.name}
                </div>
                <div className="text-[10px]">
                  <span className={`px-1.5 py-0.2 rounded font-semibold border ${badge.color}`}>
                    {badge.label}
                  </span>
                  <span className={`ml-1.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    · {currentUser.identifier || currentUser.department}
                  </span>
                </div>
              </div>
              <span className={`md:hidden rounded-lg border px-2 py-1 text-[9px] font-bold ${badge.color}`}>
                {badge.label}
              </span>
            </div>

            {/* Aesthetic Theme Mode Toggle (Light / Dark) */}
            <button
              onClick={toggleTheme}
              className={`p-2.5 rounded-xl border transition-all cursor-pointer shadow-sm flex items-center space-x-1.5 ${
                isLight
                  ? 'bg-amber-50/80 hover:bg-amber-100/90 border-amber-300 text-amber-700 hover:text-amber-800'
                  : 'bg-slate-800 hover:bg-slate-750 border-slate-700 text-amber-300 hover:text-amber-200'
              }`}
              title={isLight ? 'Switch to Modern Dark Slate Mode' : 'Switch to Clean Executive Light Mode'}
            >
              {isLight ? (
                <>
                  <Sun className="w-4 h-4 text-amber-600 animate-spin-slow" />
                  <span className="text-[11px] font-black hidden lg:inline text-amber-800">Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-amber-300" />
                  <span className="text-[11px] font-black hidden lg:inline text-amber-300">Dark</span>
                </>
              )}
            </button>

            {/* Notification Bell Button */}
            <button
              onClick={onOpenNotifications}
              className={`relative p-2.5 rounded-xl border transition-colors cursor-pointer shadow-sm ${
                isLight 
                  ? 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700' 
                  : 'bg-slate-950/80 hover:bg-slate-800 border-slate-800 text-slate-300'
              }`}
              title="Campus Notification Center"
            >
              <Bell className="w-4 h-4 text-amber-500" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 py-0.2 text-[10px] font-black bg-rose-500 text-white rounded-full animate-pulse shadow">
                  {unreadNotificationsCount}
                </span>
              )}
            </button>

            {/* Sign Out Button */}
            <button
              onClick={onLogout}
              className={`p-2.5 rounded-xl border transition-colors cursor-pointer shadow-sm ${
                isLight 
                  ? 'bg-slate-50 hover:bg-rose-50 hover:text-rose-700 border-slate-200 text-slate-600' 
                  : 'bg-slate-950/80 hover:bg-rose-950/40 hover:text-rose-300 border-slate-800 text-slate-400'
              }`}
              title="Sign Out / Switch Account"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Navigation only includes screens relevant to the authenticated role. */}
      <div className={`border-t px-4 sm:px-6 lg:px-8 transition-colors ${
        isLight ? 'bg-slate-50/95 backdrop-blur border-slate-200' : 'bg-slate-950/90 backdrop-blur border-slate-800/80'
      }`}>
        <div className="max-w-7xl mx-auto flex space-x-1.5 overflow-x-auto py-2 scrollbar-thin">
          <button
            onClick={() => setCurrentTab('dashboard')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              currentTab === 'dashboard'
                ? 'bg-amber-500 text-slate-950 shadow-md font-black'
                : isLight 
                  ? 'text-amber-800 hover:text-amber-900 hover:bg-amber-500/10' 
                  : 'text-amber-400 hover:text-amber-300 hover:bg-amber-500/10'
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>{DASHBOARD_LABELS[currentUser.role]}</span>
          </button>
          {ROLE_TABS[currentUser.role].filter(tab => tab !== 'dashboard').map(tab => {
            const { icon: Icon } = TAB_DETAILS[tab];
            const label = currentUser.role === 'technician' && tab === 'complaint' ? 'Work Execution & Resolution' : TAB_DETAILS[tab].label;
            const isActive = currentTab === tab;
            return (
              <button
                key={tab}
                onClick={() => setCurrentTab(tab)}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  isActive
                    ? isLight ? 'bg-white text-slate-900 border border-slate-300 shadow-sm font-bold' : 'bg-slate-800 text-white border border-slate-700'
                    : isLight ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-850'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${tab === 'rag-chat' ? 'text-sky-500' : tab === 'complaint' ? 'text-amber-500' : ''}`} />
                <span>{label}</span>
                {tab === 'decision-center' && pendingApprovalsCount > 0 && (
                  <span className="ml-1 px-1.5 py-0.2 text-[10px] bg-rose-500 text-white font-bold rounded-full">
                    {pendingApprovalsCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
};
