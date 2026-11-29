import React from 'react';
import type { LocationItem, NotificationItem, TicketItem, UserProfile } from '../../types.ts';
import { RoleWorkspaceHome } from './RoleWorkspaceHome.tsx';

interface FacultyDashboardProps {
  currentUser: UserProfile;
  tickets: TicketItem[];
  locations: LocationItem[];
  notifications?: NotificationItem[];
  onOpenVerification: (ticket: TicketItem, mode?: 'confirm' | 'dispute') => void;
  onNavigateTab: (tab: string) => void;
  onRefreshTickets: () => void;
}

export const FacultyDashboard: React.FC<FacultyDashboardProps> = props => (
  <RoleWorkspaceHome {...props} notifications={props.notifications || []} />
);
