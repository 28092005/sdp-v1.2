import React, { useState, useEffect, useRef } from 'react';
import { apiFetch } from './apiFetch.ts';
import { UserProfile, LocationItem, StaffItem, TicketItem, NotificationItem } from './types.ts';
import { canAccessTab } from './roleAccess.ts';
import { Navbar } from './components/Navbar.tsx';
import { AuthPage } from './components/AuthPage.tsx';
import { CampusHome } from './components/CampusHome.tsx';
import { CampusExplorer } from './components/CampusExplorer.tsx';
import { CampusRAGChat } from './components/CampusRAGChat.tsx';
import { ComplaintPortal } from './components/ComplaintPortal.tsx';
import { AIDecisionCenter } from './components/AIDecisionCenter.tsx';
import { CampusLayoutManager } from './components/CampusLayoutManager.tsx';
import { KnowledgeBaseManager } from './components/KnowledgeBaseManager.tsx';
import { AdminUserManagement } from './components/AdminUserManagement.tsx';
import { ActivityLog } from './components/ActivityLog.tsx';
import { EvaluationSuite } from './components/EvaluationSuite.tsx';

// Role Dashboards
import { StudentDashboard } from './components/dashboards/StudentDashboard.tsx';
import { FacultyDashboard } from './components/dashboards/FacultyDashboard.tsx';
import { TechnicianDashboard } from './components/dashboards/TechnicianDashboard.tsx';
import { AdminDashboard } from './components/dashboards/AdminDashboard.tsx';

// Verification & Notifications
import { TicketVerificationModal } from './components/TicketVerificationModal.tsx';
import { NotificationDrawer } from './components/NotificationDrawer.tsx';
import { PendingApprovalPage } from './components/PendingApprovalPage.tsx';

// Theme Context
import { ThemeProvider, useTheme } from './context/ThemeContext.tsx';

function AppContent() {
  const { theme } = useTheme();
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);

  const [currentTab, setCurrentTab] = useState<string>(() => {
    try { return sessionStorage.getItem('kle_active_tab') || 'dashboard'; } catch { return 'dashboard'; }
  });
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [staffList, setStaffList] = useState<StaffItem[]>([]);
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [selectedLocation, setSelectedLocation] = useState<LocationItem | null>(null);
  const [preselectedComplaintLocation, setPreselectedComplaintLocation] = useState<LocationItem | null>(null);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState<number>(0);

  const [isNotificationDrawerOpen, setIsNotificationDrawerOpen] = useState(false);
  const [verificationTicket, setVerificationTicket] = useState<TicketItem | null>(null);
  const [verificationMode, setVerificationMode] = useState<'confirm' | 'dispute'>('confirm');
  const [campusChatPrompt, setCampusChatPrompt] = useState('');
  const activeUserId = useRef<string | null>(null);

  const fetchLocations = async () => {
    try {
      const res = await apiFetch('/api/locations');
      const data = await res.json();
      if (data.locations) setLocations(data.locations);
    } catch (err) {
      console.error('Error loading locations:', err);
    }
  };

  const fetchStaff = async () => {
    if (currentUser?.role !== 'admin') return;
    try {
      const res = await apiFetch('/api/staff');
      const data = await res.json();
      if (data.staff && activeUserId.current === currentUser.id) setStaffList(data.staff);
    } catch (err) {
      console.error('Error loading staff:', err);
    }
  };

  const fetchTickets = async () => {
    try {
      const res = await apiFetch('/api/tickets', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data.tickets && activeUserId.current === currentUser?.id) setTickets(data.tickets);
    } catch (err) {
      console.error('Error loading tickets:', err);
    }
  };

  const fetchNotifications = async () => {
    if (!currentUser) return;
    try {
      const res = await apiFetch('/api/notifications', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data.notifications && activeUserId.current === currentUser.id) setNotifications(data.notifications);
    } catch (err) {
      console.error('Error loading notifications:', err);
    }
  };

  const fetchApprovals = async () => {
    try {
      const res = await apiFetch('/api/approvals');
      const data = await res.json();
      if (data.approvals && activeUserId.current === currentUser?.id) {
        setPendingApprovalsCount(data.approvals.filter((a: any) => a.status === 'PENDING').length);
      }
    } catch (err) {
      console.error('Error loading approvals:', err);
    }
  };

  useEffect(() => {
    try {
      localStorage.removeItem('kle_campus_auth_user');
    } catch {
      // Ignore unavailable local storage; auth now uses a server session.
    }
    fetchLocations();
  }, []);

  useEffect(() => {
    if (!currentUser) {
      activeUserId.current = null;
      setTickets([]);
      setNotifications([]);
      setPendingApprovalsCount(0);
      setVerificationTicket(null);
      return;
    }
    activeUserId.current = currentUser.id;
    setTickets([]);
    setNotifications([]);
    if (currentUser.role === 'admin') fetchStaff();
    else setStaffList([]);
    fetchTickets();
    fetchNotifications();
    if (currentUser.role === 'admin') fetchApprovals();
    else setPendingApprovalsCount(0);
  }, [currentUser]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await apiFetch('/api/auth/me', { cache: 'no-store' });
        if (!response.ok) return;
        const data = await response.json();
        if (!cancelled && data.user) {
          activeUserId.current = data.user.id;
          setCurrentUser(data.user);
        }
      } catch {
        // Server may still be starting; the user can retry sign-in.
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    const accountId = currentUser.id;
    let disposed = false;
    const refreshSignedInAccount = async () => {
      try {
        const response = await apiFetch('/api/auth/me', { cache: 'no-store' });
        if (disposed || activeUserId.current !== accountId) return;
        if (response.status === 401) {
          activeUserId.current = null;
          setCurrentUser(null);
          setTickets([]);
          setStaffList([]);
          setNotifications([]);
          setPendingApprovalsCount(0);
          setVerificationTicket(null);
          return;
        }
        if (!response.ok) return;
        const data = await response.json();
        if (data.user?.id !== accountId || disposed || activeUserId.current !== accountId) return;
        setCurrentUser(previous => {
          if (!previous || previous.id !== accountId) return previous;
          if (previous.role === data.user.role && previous.name === data.user.name &&
              previous.department === data.user.department && previous.identifier === data.user.identifier) {
            return previous;
          }
          return data.user;
        });
      } catch {
        // Keep the current view during temporary network interruptions.
      }
    };

    const intervalId = window.setInterval(() => void refreshSignedInAccount(), 30000);
    return () => {
      disposed = true;
      window.clearInterval(intervalId);
    };
  }, [currentUser?.id]);

  useEffect(() => {
    if (!currentUser) return;
    const refreshOperationalData = () => {
      if (document.visibilityState !== 'visible') return;
      void fetchTickets();
      void fetchNotifications();
      if (currentUser.role === 'admin') void fetchApprovals();
    };
    const intervalId = window.setInterval(refreshOperationalData, 10000);
    document.addEventListener('visibilitychange', refreshOperationalData);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', refreshOperationalData);
    };
  }, [currentUser?.id]);

  useEffect(() => {
    if (currentUser && !canAccessTab(currentUser.role, currentTab)) {
      handleTabChange('dashboard');
    }
  }, [currentUser, currentTab]);
  const handleTabChange = (tab: string) => {
    try { sessionStorage.setItem('kle_active_tab', tab); } catch {}
    setCurrentTab(tab);
  };

  const handleLogin = (user: UserProfile, token: string) => {
    try { sessionStorage.setItem('kle_session_token', token); } catch {}
    activeUserId.current = user.id;
    setTickets([]);
    setNotifications([]);
    setVerificationTicket(null);
    setCurrentUser(user);
    handleTabChange('dashboard');
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch (err) {
      console.error('Error ending session:', err);
    }
    try {
      sessionStorage.removeItem('kle_active_tab');
      sessionStorage.removeItem('kle_session_token');
    } catch {}
    activeUserId.current = null;
    setCurrentUser(null);
    setStaffList([]);
    setTickets([]);
    setNotifications([]);
    setVerificationTicket(null);
  };
  const handleMarkNotificationRead = async (id: string): Promise<boolean> => {
    try {
      const response = await apiFetch(`/api/notifications/${encodeURIComponent(id)}/read`, {
        method: 'PUT',
        cache: 'no-store'
      });
      if (!response.ok) return false;
      const data = await response.json().catch(() => null);
      if (data && data.success === false) return false;
      setNotifications(prev => prev.map(n => n.notification_id === id ? { ...n, isRead: true } : n));
      return true;
    } catch (err) {
      console.error('Error marking notification read:', err);
      return false;
    }
  };

  const handleMarkAllNotificationsRead = async (): Promise<boolean> => {
    try {
      const response = await apiFetch('/api/notifications/mark-all-read', {
        method: 'PUT',
        cache: 'no-store'
      });
      if (!response.ok) return false;
      const data = await response.json().catch(() => null);
      if (data && data.success === false) return false;
      setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
      return true;
    } catch (err) {
      console.error('Error marking all notifications read:', err);
      return false;
    }
  };

  const handleOpenVerificationForTicketId = (ticketId: string) => {
    const target = tickets.find(t => t.ticket_id === ticketId);
    if (target) {
      setVerificationMode('confirm');
      setVerificationTicket(target);
    } else {
      apiFetch('/api/tickets')
        .then(r => r.json())
        .then(data => {
          const found = (data.tickets || []).find((t: any) => t.ticket_id === ticketId);
          if (found) { setVerificationMode('confirm'); setVerificationTicket(found); }
        });
    }
  };

  const unreadNotificationsCount = notifications.filter(n => !n.isRead).length;

  if (!currentUser) {
    return <AuthPage onLogin={handleLogin} />;
  }

  // Pending staff see only the holding page — no dashboard, no tabs
  if (currentUser.role === 'pending_staff') {
    return <PendingApprovalPage currentUser={currentUser} onLogout={handleLogout} />;
  }

  const activeTab = canAccessTab(currentUser.role, currentTab) ? currentTab : 'dashboard';
  const pendingKnowledgeEscalationsCount = tickets.filter(
    t => (t.ticket_type === 'KNOWLEDGE_ESCALATION' || t.category === 'Knowledge Escalation') && t.status === 'PENDING_ANSWER'
  ).length;
  const totalAdminPendingCount = pendingApprovalsCount + pendingKnowledgeEscalationsCount;

  return (
    <div className={`min-h-screen flex flex-col font-sans selection:bg-amber-500 selection:text-slate-950 transition-colors ${
      theme === 'light' ? 'bg-slate-50 text-slate-900' : 'bg-slate-900 text-slate-100'
    }`}>
      <Navbar
        currentTab={activeTab}
        setCurrentTab={handleTabChange}
        currentUser={currentUser}
        pendingApprovalsCount={totalAdminPendingCount}
        unreadNotificationsCount={unreadNotificationsCount}
        onOpenNotifications={() => setIsNotificationDrawerOpen(true)}
        onLogout={handleLogout}
      />

      <NotificationDrawer
        isOpen={isNotificationDrawerOpen}
        onClose={() => setIsNotificationDrawerOpen(false)}
        notifications={notifications}
        currentUser={currentUser}
        onMarkAsRead={handleMarkNotificationRead}
        onMarkAllAsRead={handleMarkAllNotificationsRead}
        onOpenVerificationForTicket={handleOpenVerificationForTicketId}
      />

      {verificationTicket && (
        <TicketVerificationModal
          key={verificationTicket.ticket_id + verificationMode}
          ticket={verificationTicket}
          currentUser={currentUser}
          initialMode={verificationMode}
          isOpen={true}
          onClose={() => { setVerificationTicket(null); setVerificationMode('confirm'); }}
          onVerificationComplete={() => {
            fetchTickets();
            fetchNotifications();
          }}
        />
      )}

      <main className="flex-1 pb-16">
        {activeTab === 'dashboard' && (
          <>
            {currentUser.role === 'student' && (
              <StudentDashboard
                currentUser={currentUser}
                tickets={tickets}
                locations={locations}
                notifications={notifications}
                onOpenVerification={(t, mode = 'confirm') => { setVerificationMode(mode); setVerificationTicket(t); }}
                onNavigateTab={handleTabChange}
                onRefreshTickets={fetchTickets}
              />
            )}
            {currentUser.role === 'faculty' && (
              <FacultyDashboard
                currentUser={currentUser}
                tickets={tickets}
                locations={locations}
                notifications={notifications}
                onOpenVerification={(t, mode = 'confirm') => { setVerificationMode(mode); setVerificationTicket(t); }}
                onNavigateTab={handleTabChange}
                onRefreshTickets={fetchTickets}
              />
            )}
            {currentUser.role === 'technician' && (
              <TechnicianDashboard
                currentUser={currentUser}
                tickets={tickets}
                locations={locations}
                view="workload"
                onRefreshTickets={fetchTickets}
              />
            )}
            {currentUser.role === 'admin' && (
              <AdminDashboard
                currentUser={currentUser}
                tickets={tickets}
                staffList={staffList}
                pendingApprovalsCount={totalAdminPendingCount}
                onNavigateTab={handleTabChange}
                onRefreshTickets={fetchTickets}
                onRefreshNotifications={fetchNotifications}
              />
            )}
          </>
        )}

        {activeTab === 'home' && (
          <CampusHome
            locations={locations}
            onSelectLocation={(loc) => {
              setSelectedLocation(loc);
              handleTabChange('explorer');
            }}
            onNavigateTab={handleTabChange}
            onAskCampusAI={(prompt) => {
              setCampusChatPrompt(prompt);
              handleTabChange('rag-chat');
            }}
          />
        )}

        {activeTab === 'explorer' && (
          <CampusExplorer
            locations={locations}
            selectedLocation={selectedLocation}
            onSelectLocation={(loc) => setSelectedLocation(loc)}
            onReportIssueAtLocation={(loc) => {
              setPreselectedComplaintLocation(loc);
              handleTabChange('complaint');
            }}
            onAskAIAboutLocation={(loc) => {
              setCampusChatPrompt(`Explain the facilities, equipment, operating information, and related campus guidance for ${loc.displayName} (${loc.locationId}).`);
              handleTabChange('rag-chat');
            }}
            canReportIssue={currentUser.role !== 'technician'}
          />
        )}

        {activeTab === 'rag-chat' && (
          <CampusRAGChat
            initialPrompt={campusChatPrompt}
            onEscalateToTicket={() => handleTabChange('complaint')}
            onTicketEscalated={() => {
              void fetchTickets();
              void fetchNotifications();
            }}
          />
        )}

        {activeTab === 'complaint' && currentUser.role === 'technician' && (
          <TechnicianDashboard currentUser={currentUser} tickets={tickets} locations={locations} view="execution" onRefreshTickets={fetchTickets} />
        )}

        {activeTab === 'complaint' && currentUser.role !== 'technician' && (
          <ComplaintPortal
            locations={locations}
            currentUser={currentUser}
            preselectedLocation={preselectedComplaintLocation}
            onNavigateToDecisionCenter={() => handleTabChange('decision-center')}
            onNavigateToRAG={() => handleTabChange('rag-chat')}
          />
        )}

        {activeTab === 'decision-center' && currentUser.role === 'admin' && (
          <AIDecisionCenter
            currentUser={currentUser}
            staffList={staffList}
            tickets={tickets}
            onApprovalDone={() => {
              fetchApprovals();
              fetchTickets();
              fetchNotifications();
            }}
          />
        )}

        {activeTab === 'layout-manager' && currentUser.role === 'admin' && (
          <CampusLayoutManager
            locations={locations}
            currentUser={currentUser}
            onRefreshLocations={fetchLocations}
          />
        )}

        {activeTab === 'knowledge-base' && currentUser.role === 'admin' && (
          <KnowledgeBaseManager currentUser={currentUser} />
        )}

        {activeTab === 'evaluator' && currentUser.role === 'admin' && (
          <EvaluationSuite />
        )}

        {activeTab === 'activity-log' && <ActivityLog />}

        {activeTab === 'user-management' && currentUser.role === 'admin' && (
          <AdminUserManagement currentUser={currentUser} onRefreshStaff={fetchStaff} />
        )}
      </main>

      <footer className={`border-t py-6 px-4 text-center text-xs space-y-1 transition-colors ${
        theme === 'light'
          ? 'border-slate-200 bg-slate-100/80 text-slate-600'
          : 'border-slate-800/80 bg-slate-950/40 text-slate-400'
      }`}>
        <p className={`font-semibold ${theme === 'light' ? 'text-slate-800' : 'text-slate-300'}`}>
          KLE Technological University — Dr. M. S. Sheshgiri Campus, Belagavi
        </p>
        <p>
          AI-Powered Campus Operations Management System • Role-Based Dashboards &amp; User Verification Sign-Off
        </p>
        <p className="text-[11px] text-slate-500">
          Base Domain: https://www.kletech.ac.in/belagavi/ • Verified Closed Tickets Gate Protocol
        </p>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  );
}
