export type BroadcastTargetRole = 'all' | 'student' | 'faculty' | 'technician';

export interface NotificationRecipient {
  id: string;
  role: string;
}

export interface NotificationRecordLike {
  recipient_user_id?: string;
  recipient_role?: string;
  recipient_roles?: string[];
  read_by?: string[];
  isRead?: boolean;
}

/** Shared broadcasts must keep a separate read state for every account. */
export function isNotificationReadBy(
  notification: NotificationRecordLike,
  userId: string
): boolean {
  if (Array.isArray(notification.read_by)) {
    return notification.read_by.includes(userId);
  }
  // Preserve read state for older direct notifications. Legacy role broadcasts
  // had one global isRead flag, so do not let one user's read action affect all.
  return Boolean(notification.recipient_user_id === userId && notification.isRead);
}

/**
 * Return only accounts that exist in the application's actual role model.
 * The project has no separate "staff" role: faculty/staff accounts use "faculty".
 */
export function selectBroadcastRecipients<T extends NotificationRecipient>(
  users: T[],
  targetRole: BroadcastTargetRole
): T[] {
  const activeRoles = new Set(['student', 'faculty', 'technician', 'admin']);
  return users.filter(user =>
    activeRoles.has(user.role) &&
    (targetRole === 'all' || user.role === targetRole)
  );
}

/**
 * A user-specific notification must never become visible to every member of
 * the same role (or to everyone) just because its recipient_role is "all".
 * Role-based matching is retained only for legacy group notifications that
 * do not have an individual recipient_user_id.
 */
export function isNotificationVisibleTo(
  notification: NotificationRecordLike,
  user: NotificationRecipient
): boolean {
  if (notification.recipient_user_id) {
    return notification.recipient_user_id === user.id;
  }
  return notification.recipient_role === 'all' ||
    notification.recipient_role === user.role;
}
