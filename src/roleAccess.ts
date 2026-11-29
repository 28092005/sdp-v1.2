import type { UserRole } from './types.ts';

export type AppTab =
  | 'dashboard'
  | 'home'
  | 'explorer'
  | 'rag-chat'
  | 'complaint'
  | 'decision-center'
  | 'user-management'
  | 'layout-manager'
  | 'knowledge-base'
  | 'evaluator'
  | 'pending-approval'
  | 'activity-log';

// Ordinary campus accounts share self-service tools. Operations controls are
// reserved for administrators and are also guarded by the server.
export const ROLE_TABS: Record<UserRole, readonly AppTab[]> = {
  student: ['dashboard', 'explorer', 'rag-chat', 'complaint'],
  faculty: ['dashboard', 'explorer', 'rag-chat', 'complaint'],
  technician: ['dashboard', 'complaint'],
  admin: ['dashboard', 'decision-center', 'user-management', 'layout-manager', 'knowledge-base', 'evaluator', 'activity-log'],
  // pending_staff can only see the holding page
  pending_staff: ['pending-approval']
};

export function canAccessTab(role: UserRole, tab: string): boolean {
  return ROLE_TABS[role].includes(tab as AppTab);
}
