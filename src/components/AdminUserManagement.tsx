import React, { useEffect, useState } from 'react';
import { apiFetch } from '../apiFetch.ts';
import { RefreshCw, Save, ShieldCheck, UserCog, Wrench, Clock, UserPlus, Trash2, CheckCircle2, XCircle } from 'lucide-react';
import { StaffItem, UserProfile, UserRole } from '../types.ts';

interface AdminUserManagementProps {
  currentUser: UserProfile;
  onRefreshStaff: () => void;
}

interface ManagedUser extends UserProfile {
  createdAt?: string;
  requestedRole?: string;
  employeeId?: string;
}

interface UserDraft {
  role: UserRole;
  staffIds: string[];
}

interface PendingStaffEntry {
  id: string;
  name: string;
  email: string;
  department: string;
  requestedRole: string;
  employeeId: string;
  createdAt: string;
}

interface PreApprovedEntry {
  id: string;
  email: string;
  assignedRole: string;
  department: string;
  isRegistered: boolean;
  addedBy: string;
  createdAt: string;
}

const roleOptions: Array<{ value: UserRole; label: string }> = [
  { value: 'student', label: 'Student' },
  { value: 'faculty', label: 'Faculty' },
  { value: 'technician', label: 'Technician' },
  { value: 'admin', label: 'Administrator' }
];

type ActiveTab = 'accounts' | 'pending' | 'whitelist';

export const AdminUserManagement: React.FC<AdminUserManagementProps> = ({
  currentUser,
  onRefreshStaff
}) => {
  const [activeTab, setActiveTab] = useState<ActiveTab>('accounts');
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [staff, setStaff] = useState<StaffItem[]>([]);
  const [drafts, setDrafts] = useState<Record<string, UserDraft>>({});
  const [loading, setLoading] = useState(true);
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Pending staff state
  const [pendingStaff, setPendingStaff] = useState<PendingStaffEntry[]>([]);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [approveRole, setApproveRole] = useState<Record<string, string>>({});

  // Pre-approve whitelist state
  const [whitelist, setWhitelist] = useState<PreApprovedEntry[]>([]);
  const [whitelistLoading, setWhitelistLoading] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState('faculty');
  const [newDept, setNewDept] = useState('');
  const [addingEntry, setAddingEntry] = useState(false);

  const refresh = async () => {
    setError('');
    setLoading(true);
    try {
      const [usersResponse, staffResponse] = await Promise.all([
        apiFetch('/api/auth/users'),
        apiFetch('/api/staff')
      ]);
      const usersData = await usersResponse.json();
      const staffData = await staffResponse.json();
      if (!usersResponse.ok || !staffResponse.ok) {
        throw new Error(usersData.error || staffData.error || 'Could not load campus accounts.');
      }
      const loadedUsers: ManagedUser[] = usersData.users || [];
      const loadedStaff: StaffItem[] = staffData.staff || [];
      setUsers(loadedUsers);
      setStaff(loadedStaff);
      setDrafts(Object.fromEntries(loadedUsers.map(user => [
        user.id,
        {
          role: user.role,
          staffIds: loadedStaff.filter(item => item.user_id === user.id).map(item => item.staff_id)
        }
      ])));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load campus accounts.');
    } finally {
      setLoading(false);
    }
  };

  const refreshPending = async () => {
    setPendingLoading(true);
    try {
      const res = await apiFetch('/api/admin/pending-staff');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load pending staff.');
      setPendingStaff(data.pendingStaff || []);
      const roles: Record<string, string> = {};
      (data.pendingStaff || []).forEach((p: PendingStaffEntry) => { roles[p.id] = p.requestedRole || 'faculty'; });
      setApproveRole(roles);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load pending staff.');
    } finally {
      setPendingLoading(false);
    }
  };

  const refreshWhitelist = async () => {
    setWhitelistLoading(true);
    try {
      const res = await apiFetch('/api/admin/pre-approve');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load whitelist.');
      setWhitelist(data.entries || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load whitelist.');
    } finally {
      setWhitelistLoading(false);
    }
  };

  useEffect(() => { void refresh(); }, []);
  useEffect(() => { if (activeTab === 'pending') void refreshPending(); }, [activeTab]);
  useEffect(() => { if (activeTab === 'whitelist') void refreshWhitelist(); }, [activeTab]);

  const updateDraft = (userId: string, update: Partial<UserDraft>) => {
    setDrafts(previous => ({
      ...previous,
      [userId]: { ...previous[userId], ...update }
    }));
  };

  const toggleStaffLink = (userId: string, staffId: string) => {
    const draft = drafts[userId];
    if (!draft) return;
    const staffIds = draft.staffIds.includes(staffId)
      ? draft.staffIds.filter(id => id !== staffId)
      : [...draft.staffIds, staffId];
    updateDraft(userId, { staffIds });
  };

  const saveRole = async (user: ManagedUser) => {
    const draft = drafts[user.id];
    if (!draft) return;
    setSavingUserId(user.id);
    setError('');
    setNotice('');
    try {
      const response = await apiFetch('/api/auth/users/' + encodeURIComponent(user.id) + '/role', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: draft.role,
          staffIds: draft.role === 'technician' ? draft.staffIds : []
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Role change failed.');
      setNotice('Access for ' + user.name + ' has been updated.');
      await refresh();
      onRefreshStaff();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Role change failed.');
    } finally {
      setSavingUserId(null);
    }
  };

  const approveStaff = async (userId: string, name: string) => {
    setApprovingId(userId);
    setError(''); setNotice('');
    try {
      const res = await apiFetch('/api/admin/approve-staff/' + encodeURIComponent(userId), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: approveRole[userId] || 'faculty' })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Approval failed.');
      setNotice(name + ' approved as ' + (approveRole[userId] || 'faculty') + '.');
      await refreshPending();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Approval failed.');
    } finally {
      setApprovingId(null);
    }
  };

  const rejectStaff = async (userId: string, name: string) => {
    if (!window.confirm('Reject and permanently delete ' + name + '\'s account?')) return;
    setApprovingId(userId);
    setError(''); setNotice('');
    try {
      const res = await apiFetch('/api/admin/reject-staff/' + encodeURIComponent(userId), { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Rejection failed.');
      setNotice(name + '\'s account has been rejected and removed.');
      await refreshPending();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Rejection failed.');
    } finally {
      setApprovingId(null);
    }
  };

  const addWhitelistEntry = async () => {
    if (!newName.trim() || !newEmail.trim() || !newDept.trim()) return;
    setAddingEntry(true);
    setError(''); setNotice('');
    try {
      const res = await apiFetch('/api/admin/pre-approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName.trim(), email: newEmail.trim(), assignedRole: newRole, department: newDept.trim() })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add entry.');
      setNotice(newEmail + ' added to whitelist as ' + newRole + '.');
      setNewName(''); setNewEmail(''); setNewDept('');
      await refreshWhitelist();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to add entry.');
    } finally {
      setAddingEntry(false);
    }
  };

  const revokeWhitelistEntry = async (id: string, email: string) => {
    if (!window.confirm('Revoke whitelist entry for ' + email + '?')) return;
    try {
      const res = await apiFetch('/api/admin/pre-approve/' + encodeURIComponent(id), { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Revoke failed.');
      setNotice('Whitelist entry for ' + email + ' revoked.');
      await refreshWhitelist();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Revoke failed.');
    }
  };

  const pendingCount = pendingStaff.length;

  return (
    <main className="max-w-7xl mx-auto space-y-6 px-4 py-7 sm:px-6 lg:px-8">
      <section className="rounded-3xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-amber-300">
              <UserCog className="h-5 w-5" />
              <span className="text-xs font-black uppercase tracking-wider">Administrator only</span>
            </div>
            <h1 className="mt-2 text-2xl font-black text-white">User &amp; Role Access</h1>
            <p className="mt-2 max-w-3xl text-sm text-slate-400">
              Manage campus accounts, approve pending staff registrations, and pre-approve emails for direct role assignment.
            </p>
          </div>
          <button type="button" onClick={() => { void refresh(); void refreshPending(); }}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-xs font-bold text-slate-200 disabled:opacity-50">
            <RefreshCw className={'h-4 w-4' + (loading ? ' animate-spin' : '')} /> Refresh
          </button>
        </div>

        {/* Tab bar */}
        <div className="mt-5 flex gap-2 border-b border-slate-700 pb-0">
          {([
            { key: 'accounts', label: 'All Accounts' },
            { key: 'pending', label: 'Pending Approvals', badge: pendingCount },
            { key: 'whitelist', label: 'Pre-Approve Whitelist' }
          ] as Array<{ key: ActiveTab; label: string; badge?: number }>).map(tab => (
            <button key={tab.key} type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-t-lg border-b-2 transition-colors cursor-pointer ${
                activeTab === tab.key
                  ? 'border-amber-500 text-amber-400 bg-slate-800'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}>
              {tab.label}
              {tab.badge !== undefined && tab.badge > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-black bg-rose-500 text-white rounded-full">{tab.badge}</span>
              )}
            </button>
          ))}
        </div>
      </section>

      {(error || notice) && (
        <div className={error
          ? 'rounded-xl border border-rose-800 bg-rose-950 p-4 text-sm text-rose-200'
          : 'rounded-xl border border-emerald-800 bg-emerald-950 p-4 text-sm text-emerald-200'}>
          {error || notice}
        </div>
      )}

      {/* ── All Accounts Tab ── */}
      {activeTab === 'accounts' && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          {loading ? (
            <p className="p-8 text-center text-sm text-slate-400">Loading campus accounts...</p>
          ) : users.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-400">No accounts are available.</p>
          ) : (
            <div className="space-y-4">
              {users.map(user => {
                const draft = drafts[user.id] || { role: user.role, staffIds: [] };
                const isSelf = user.id === currentUser.id;
                const hasChanges = draft.role !== user.role ||
                  (draft.role === 'technician' &&
                    JSON.stringify([...draft.staffIds].sort()) !==
                    JSON.stringify(staff.filter(item => item.user_id === user.id).map(item => item.staff_id).sort()));
                return (
                  <article key={user.id} className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px_auto] lg:items-start">
                      <div>
                        <div className="font-bold text-white">{user.name}</div>
                        <div className="mt-1 text-xs text-slate-400">{user.email}</div>
                        <div className="mt-1 text-[11px] text-slate-500">
                          {user.department}{user.identifier ? ' · ' + user.identifier : ''}
                        </div>
                        <div className="mt-2 inline-flex items-center gap-1 rounded-full border border-slate-700 px-2 py-1 text-[10px] font-bold uppercase text-slate-300">
                          <ShieldCheck className="h-3 w-3" /> Current role: {user.role}
                        </div>
                      </div>

                      <label className="block text-xs font-semibold text-slate-400">
                        Assign role
                        <select value={draft.role} disabled={isSelf || savingUserId === user.id}
                          onChange={event => updateDraft(user.id, {
                            role: event.target.value as UserRole,
                            staffIds: event.target.value === 'technician' ? draft.staffIds : []
                          })}
                          className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white disabled:opacity-50">
                          {roleOptions.map(option => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                        </select>
                        {isSelf && <span className="mt-1 block text-[10px] text-slate-500">You cannot change your own role.</span>}
                      </label>

                      <div className="lg:col-start-3">
                        <button type="button" onClick={() => void saveRole(user)}
                          disabled={isSelf || !hasChanges || savingUserId === user.id}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-xs font-black text-slate-950 disabled:cursor-not-allowed disabled:opacity-40">
                          <Save className="h-3.5 w-3.5" />
                          {savingUserId === user.id ? 'Saving...' : 'Save role'}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ── Pending Staff Approvals Tab ── */}
      {activeTab === 'pending' && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-black text-white flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-400" /> Pending Staff Registrations
            </h2>
            <button type="button" onClick={() => void refreshPending()} disabled={pendingLoading}
              className="text-xs text-slate-400 hover:text-white flex items-center gap-1">
              <RefreshCw className={'h-3.5 w-3.5' + (pendingLoading ? ' animate-spin' : '')} /> Refresh
            </button>
          </div>
          {pendingLoading ? (
            <p className="p-8 text-center text-sm text-slate-400">Loading...</p>
          ) : pendingStaff.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-400">No pending staff registrations.</p>
          ) : (
            <div className="space-y-3">
              {pendingStaff.map(entry => (
                <article key={entry.id} className="rounded-xl border border-amber-500/20 bg-slate-950 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="font-bold text-white">{entry.name}</div>
                      <div className="text-xs text-slate-400 mt-0.5">{entry.email}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {entry.department} · Employee ID: <span className="font-mono text-slate-300">{entry.employeeId}</span>
                      </div>
                      <div className="mt-1 text-[11px] text-amber-400">
                        Requested role: <span className="font-bold uppercase">{entry.requestedRole}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <select value={approveRole[entry.id] || entry.requestedRole}
                        onChange={e => setApproveRole(prev => ({ ...prev, [entry.id]: e.target.value }))}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white">
                        <option value="faculty">Faculty</option>
                        <option value="technician">Technician</option>
                              </select>
                      <button type="button" onClick={() => void approveStaff(entry.id, entry.name)}
                        disabled={approvingId === entry.id}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </button>
                      <button type="button" onClick={() => void rejectStaff(entry.id, entry.name)}
                        disabled={approvingId === entry.id}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 hover:bg-rose-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ── Pre-Approve Whitelist Tab ── */}
      {activeTab === 'whitelist' && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-5">
          <h2 className="text-sm font-black text-white flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-sky-400" /> Pre-Approve Email Whitelist
          </h2>
          <p className="text-xs text-slate-400">
            Pre-approved emails are assigned their role immediately on registration — no pending approval step.
          </p>

          {/* Add entry form */}
          <div className="rounded-xl border border-slate-700 bg-slate-950 p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input type="text" value={newName} onChange={e => setNewName(e.target.value)}
                placeholder="Staff member name"
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500" />
              <input type="email" value={newEmail} onChange={e => setNewEmail(e.target.value)}
                placeholder="name@kletech.ac.in"
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500" />
              <select value={newRole} onChange={e => setNewRole(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white">
                <option value="faculty">Faculty</option>
                <option value="technician">Technician</option>
                <option value="admin">Admin</option>
              </select>
              <input type="text" value={newDept} onChange={e => setNewDept(e.target.value)}
                placeholder="Department"
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500" />
            </div>
            <button type="button" onClick={() => void addWhitelistEntry()} disabled={addingEntry || !newName.trim() || !newEmail.trim() || !newDept.trim()}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 hover:bg-sky-500 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
              <UserPlus className="h-3.5 w-3.5" /> {addingEntry ? 'Adding...' : 'Add to Whitelist'}
            </button>
          </div>

          {/* Whitelist table */}
          {whitelistLoading ? (
            <p className="text-center text-sm text-slate-400 py-4">Loading...</p>
          ) : whitelist.length === 0 ? (
            <p className="text-center text-sm text-slate-400 py-4">No pre-approved entries yet.</p>
          ) : (
            <div className="space-y-2">
              {whitelist.map(entry => (
                <div key={entry.id} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 px-4 py-3">
                  <div>
                    <span className="text-xs font-mono text-white">{entry.email}</span>
                    <span className="ml-3 text-[11px] font-bold uppercase text-sky-400">{entry.assignedRole}</span>
                    {entry.department && <span className="ml-2 text-[11px] text-slate-500">{entry.department}</span>}
                    {entry.isRegistered && (
                      <span className="ml-2 text-[11px] text-emerald-400 font-semibold">✓ Registered</span>
                    )}
                  </div>
                  {!entry.isRegistered && (
                    <button type="button" onClick={() => void revokeWhitelistEntry(entry.id, entry.email)}
                      className="text-rose-400 hover:text-rose-300 p-1 rounded">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
};
