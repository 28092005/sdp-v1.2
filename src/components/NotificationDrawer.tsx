import React, { useState } from 'react';
import { NotificationItem, UserProfile } from '../types.ts';
import {
  Bell,
  CheckCircle2,
  AlertTriangle,
  Wrench,
  Megaphone,
  Clock,
  X,
  Star,
  CheckCheck,
  ChevronRight
} from 'lucide-react';

interface NotificationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: NotificationItem[];
  currentUser: UserProfile;
  onMarkAsRead: (id: string) => Promise<boolean> | boolean | void;
  onMarkAllAsRead: () => Promise<boolean> | boolean | void;
  onOpenVerificationForTicket: (ticketId: string) => void;
}

const isActionNotification = (n: NotificationItem) =>
  n.type === 'WORK_SUBMITTED' ||
  n.type === 'APPROVAL_REQUIRED' ||
  n.type === 'TICKET_DISPUTED' ||
  n.type === 'ASSIGNMENT';

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  isOpen,
  onClose,
  notifications,
  currentUser,
  onMarkAsRead,
  onMarkAllAsRead,
  onOpenVerificationForTicket
}) => {
  const [filter, setFilter] = useState<'all' | 'action' | 'unread'>('all');
  const [expandedNotificationId, setExpandedNotificationId] = useState<string | null>(null);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  if (!isOpen) return null;

  const unreadCount = notifications.filter(n => !n.isRead).length;
  const actionCount = notifications.filter(isActionNotification).length;

  const filteredNotifications = notifications.filter(n => {
    if (filter === 'action') return isActionNotification(n);
    if (filter === 'unread') return !n.isRead;
    return true;
  });

  const handleMarkOne = async (id: string) => {
    if (markingId === id || markingAll) return;
    setActionError(null);
    setMarkingId(id);
    try {
      const ok = await onMarkAsRead(id);
      if (ok === false) {
        setActionError('Could not mark notification as read. Please try again.');
      }
    } catch {
      setActionError('Could not mark notification as read. Please try again.');
    } finally {
      setMarkingId(null);
    }
  };

  const handleMarkAll = async () => {
    if (markingAll || unreadCount === 0) return;
    setActionError(null);
    setMarkingAll(true);
    try {
      const ok = await onMarkAllAsRead();
      if (ok === false) {
        setActionError('Could not mark all notifications as read. Please try again.');
      }
    } catch {
      setActionError('Could not mark all notifications as read. Please try again.');
    } finally {
      setMarkingAll(false);
    }
  };

  const getIconForType = (type: NotificationItem['type']) => {
    switch (type) {
      case 'WORK_SUBMITTED':
        return <Wrench className="w-4 h-4 text-amber-400" />;
      case 'TICKET_VERIFIED':
        return <Star className="w-4 h-4 text-emerald-400" />;
      case 'TICKET_DISPUTED':
        return <AlertTriangle className="w-4 h-4 text-rose-400" />;
      case 'ASSIGNMENT':
        return <CheckCircle2 className="w-4 h-4 text-sky-400" />;
      case 'ANNOUNCEMENT':
        return <Megaphone className="w-4 h-4 text-purple-400" />;
      default:
        return <Bell className="w-4 h-4 text-slate-400" />;
    }
  };

  const formatTimeAgo = (dateStr: string) => {
    const diff = Date.now() - new Date(dateStr).getTime();
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    return `${Math.floor(hours / 24)}d ago`;
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-slate-950/60 backdrop-blur-sm animate-fade-in flex justify-end">
      <div className="w-full max-w-md bg-slate-900 border-l border-slate-800 shadow-2xl flex flex-col h-full animate-slide-left">
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-900/95">
          <div className="flex items-center space-x-2.5">
            <div className="relative p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-rose-500 rounded-full ring-2 ring-slate-900" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-bold text-white flex items-center space-x-2">
                <span>Campus Notifications</span>
                {unreadCount > 0 && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 font-mono font-bold">
                    {unreadCount} new
                  </span>
                )}
              </h2>
              <p className="text-[11px] text-slate-400">
                Logged in as {currentUser.name} ({currentUser.role.toUpperCase()})
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void handleMarkAll()}
                disabled={markingAll}
                title="Mark all as read"
                className="p-1.5 rounded-lg text-slate-400 hover:text-amber-400 hover:bg-slate-800 transition-colors text-xs flex items-center space-x-1 cursor-pointer disabled:opacity-50"
              >
                <CheckCheck className="w-4 h-4" />
                <span className="text-[11px] font-semibold">
                  {markingAll ? 'Updating...' : 'Mark all'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="px-5 py-3 border-b border-slate-800/80 bg-slate-950/40 flex space-x-2 text-xs">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
              filter === 'all'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            All ({notifications.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('action')}
            className={`px-3 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
              filter === 'action'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            Action Required ({actionCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter('unread')}
            className={`px-3 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
              filter === 'unread'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            Unread ({unreadCount})
          </button>
        </div>

        {actionError && (
          <div role="alert" className="mx-4 mt-3 rounded-xl border border-rose-500/30 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
            {actionError}
          </div>
        )}

        {/* Notifications List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {filteredNotifications.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <CheckCircle2 className="w-10 h-10 text-slate-600 mx-auto" />
              <p className="text-xs text-slate-400">All caught up! No notifications in this tab.</p>
            </div>
          ) : (
            filteredNotifications.map((n) => (
              <div
                key={n.notification_id}
                onClick={() => {
                  if (n.type !== 'ANNOUNCEMENT') {
                    setExpandedNotificationId(current => current === n.notification_id ? null : n.notification_id);
                  }
                  if (!n.isRead) void handleMarkOne(n.notification_id);
                }}
                className={`p-3.5 rounded-2xl border transition-all text-xs space-y-2 relative cursor-pointer ${
                  !n.isRead
                    ? 'bg-slate-850 border-amber-500/30 shadow-md'
                    : 'bg-slate-950/70 border-slate-800 hover:bg-slate-850/80 text-slate-400'
                }`}
              >
                {!n.isRead && (
                  <span className="absolute top-3 right-3 w-2 h-2 rounded-full bg-amber-400 ring-2 ring-slate-900" />
                )}

                <div className="flex items-start space-x-2.5">
                  <div className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 shrink-0">
                    {getIconForType(n.type)}
                  </div>
                  <div className="flex-1 min-w-0 pr-4">
                    <h3 className={`font-bold leading-tight ${!n.isRead ? 'text-white' : 'text-slate-300'}`}>
                      {n.title}
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                      {n.message || 'No message content was included.'}
                    </p>
                    {n.type === 'ANNOUNCEMENT' && (
                      <button
                        type="button"
                        className="mt-2 inline-flex items-center gap-1 rounded-lg border border-purple-400/30 bg-purple-500/10 px-3 py-1.5 text-[11px] font-bold text-purple-200 hover:bg-purple-500/20 cursor-pointer"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedNotificationId(current => current === n.notification_id ? null : n.notification_id);
                          if (!n.isRead) void handleMarkOne(n.notification_id);
                        }}
                      >
                        {expandedNotificationId === n.notification_id ? 'Hide announcement' : 'Read full announcement'}
                      </button>
                    )}
                    {expandedNotificationId === n.notification_id && n.type === 'ANNOUNCEMENT' && (
                      <div className="mt-3 rounded-xl border border-purple-500/30 bg-purple-500/10 p-4" onClick={e => e.stopPropagation()}>
                        <p className="text-[10px] uppercase tracking-wider font-bold text-purple-300 mb-2">Full announcement</p>
                        <h4 className="text-sm font-bold text-white mb-2">{n.title}</h4>
                        <p className="text-sm text-slate-200 whitespace-pre-wrap break-words">{n.message || 'No message content was included.'}</p>
                        <p className="mt-3 text-[10px] text-slate-400">Sent {new Date(n.created_at).toLocaleString()}</p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-slate-800/60 text-[10px] text-slate-500">
                  <span className="flex items-center space-x-1">
                    <Clock className="w-3 h-3" />
                    <span>{formatTimeAgo(n.created_at)}</span>
                  </span>

                  <div className="flex items-center space-x-2">
                    {!n.isRead && (
                      <button
                        type="button"
                        disabled={markingId === n.notification_id || markingAll}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleMarkOne(n.notification_id);
                        }}
                        className="px-2 py-1 rounded-md border border-slate-700 text-slate-300 hover:text-amber-300 hover:border-amber-500/40 font-semibold text-[10px] cursor-pointer disabled:opacity-50"
                      >
                        {markingId === n.notification_id ? 'Saving...' : 'Mark read'}
                      </button>
                    )}

                    {/* Render Verify/Signoff controls ONLY when filter === 'action' */}
                    {filter === 'action' && n.type === 'WORK_SUBMITTED' && n.ticket_id && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenVerificationForTicket(n.ticket_id!);
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-600 text-slate-950 font-black uppercase text-[10px] flex items-center space-x-1 shadow transition-all cursor-pointer"
                      >
                        <span>Verify &amp; Close</span>
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/60 text-center text-[11px] text-slate-500">
          <span>Dr. M. S. Sheshgiri Campus Operations Engine • Real-Time Alert Dispatch</span>
        </div>
      </div>
    </div>
  );
};
