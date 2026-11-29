import express from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { db } from './db.js';
import {
  isNotificationReadBy,
  isNotificationVisibleTo,
  selectBroadcastRecipients,
  type BroadcastTargetRole,
  type NotificationRecordLike
} from './notificationUtils.js';

export interface NotificationRouteUser {
  id: string;
  role: string;
  name?: string;
  email?: string;
}

export interface StoredNotification extends NotificationRecordLike {
  notification_id: string;
  title: string;
  message: string;
  type: string;
  ticket_id?: string;
  created_at: string;
  author_name?: string;
  provenance?: string;
  [key: string]: unknown;
}

export interface NotificationRouterDeps {
  requireAuth: express.RequestHandler;
  requireAdmin: express.RequestHandler;
  currentUser: (req: express.Request) => NotificationRouteUser;
}

export function createNotificationRouter({
  requireAuth,
  requireAdmin,
  currentUser
}: NotificationRouterDeps): express.Router {
  const router = express.Router();

  router.get('/', requireAuth, async (req, res) => {
    await db.refreshCollection('notifications');
    const user = currentUser(req);
    const notifications = db.getCollection<StoredNotification>('notifications')
      .filter(item => isNotificationVisibleTo(item, user))
      .map(item => ({
        ...item,
        // User-specific read state for both direct alerts and role-wide broadcasts.
        isRead: isNotificationReadBy(item, user.id)
      }))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    res.setHeader('Cache-Control', 'no-store');
    res.json({ notifications });
  });

  const markAllReadHandler: express.RequestHandler = async (req, res) => {
    try {
      await db.refreshCollection('notifications');
      const user = currentUser(req);
      const visibleUnread = db.getCollection<StoredNotification>('notifications')
        .filter(item => isNotificationVisibleTo(item, user) && !isNotificationReadBy(item, user.id));

      let updatedCount = 0;
      for (const item of visibleUnread) {
        const existingReadBy = Array.isArray(item.read_by) ? item.read_by : [];
        const nextReadBy = existingReadBy.includes(user.id) ? existingReadBy : [...existingReadBy, user.id];
        const updates: Partial<StoredNotification> = {
          read_by: nextReadBy,
          ...(item.recipient_user_id === user.id ? { isRead: true } : {})
        };
        const updated = db.updateOne<StoredNotification>('notifications', 'notification_id', item.notification_id, updates);
        if (updated) updatedCount += 1;
      }

      if (updatedCount > 0) {
        await db.flushCollection('notifications');
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true, updatedCount });
    } catch (error) {
      console.error('[Notifications] Failed to mark all notifications read:', error);
      res.status(503).json({ error: 'Could not update notifications right now.' });
    }
  };

  router.put('/mark-all-read', requireAuth, markAllReadHandler);
  router.post('/mark-all-read', requireAuth, markAllReadHandler);

  const markOneReadHandler: express.RequestHandler = async (req, res) => {
    const idParsed = z.string().trim().min(1).max(200).safeParse(req.params.id);
    if (!idParsed.success) {
      res.status(400).json({ error: 'A valid notification ID is required.' });
      return;
    }

    try {
      await db.refreshCollection('notifications');
      const user = currentUser(req);
      const notification = db.getCollection<StoredNotification>('notifications')
        .find(item => item.notification_id === idParsed.data);

      if (!notification || !isNotificationVisibleTo(notification, user)) {
        res.status(404).json({ error: 'Notification not found.' });
        return;
      }

      let resultRecord = notification;
      if (!isNotificationReadBy(notification, user.id)) {
        const existingReadBy = Array.isArray(notification.read_by) ? notification.read_by : [];
        const nextReadBy = existingReadBy.includes(user.id) ? existingReadBy : [...existingReadBy, user.id];
        const updates: Partial<StoredNotification> = {
          read_by: nextReadBy,
          ...(notification.recipient_user_id === user.id ? { isRead: true } : {})
        };
        const updated = db.updateOne<StoredNotification>(
          'notifications',
          'notification_id',
          notification.notification_id,
          updates
        );
        if (updated) resultRecord = updated;
        await db.flushCollection('notifications');
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        success: true,
        notification: {
          ...resultRecord,
          isRead: true
        }
      });
    } catch (error) {
      console.error('[Notifications] Failed to mark notification read:', error);
      res.status(503).json({ error: 'Could not update notification read state.' });
    }
  };

  router.put('/:id/read', requireAuth, markOneReadHandler);
  router.post('/:id/read', requireAuth, markOneReadHandler);

  router.post('/broadcast', requireAuth, requireAdmin, async (req, res) => {
    const parsed = z.object({
      title: z.string().trim().min(1).max(200),
      message: z.string().trim().min(1).max(4000),
      targetRole: z.enum(['all', 'student', 'faculty', 'technician']).default('all'),
      authorName: z.string().trim().max(120).optional()
    }).safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a broadcast title, message, and valid target audience.' });
      return;
    }

    try {
      await db.refreshCollection('users');
      const actor = currentUser(req);
      const users = db.getCollection<{ id: string; role: string; email?: string }>('users');
      const recipients = selectBroadcastRecipients(users, parsed.data.targetRole as BroadcastTargetRole);
      const createdAt = new Date().toISOString();

      for (const recipient of recipients) {
        const notification: StoredNotification = {
          notification_id: `NOTIF-${Date.now()}-${randomUUID().slice(0, 8)}`,
          recipient_user_id: recipient.id,
          recipient_role: recipient.role,
          recipient_email: recipient.email,
          title: parsed.data.title,
          message: parsed.data.message,
          type: 'ANNOUNCEMENT',
          author_name: parsed.data.authorName || actor.name || 'Campus Administrator',
          isRead: false,
          read_by: [],
          created_at: createdAt,
          provenance: 'SYNTHETIC_DEMO'
        };
        db.insertOne('notifications', notification);
      }

      db.logAudit(
        'BROADCAST_NOTIFICATION',
        'Notification',
        parsed.data.targetRole,
        actor.id,
        `Broadcast "${parsed.data.title}" to ${recipients.length} account(s) (${parsed.data.targetRole}).`
      );

      await db.flushCollection('notifications');
      await db.flushCollection('audit_logs');

      res.status(201).json({ success: true, recipientCount: recipients.length });
    } catch (error) {
      console.error('[Notifications] Broadcast failed:', error);
      res.status(503).json({ error: 'Could not publish campus broadcast.' });
    }
  });

  return router;
}
