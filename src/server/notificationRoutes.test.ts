import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { AddressInfo } from 'node:net';
import { db } from './db.js';
import { createNotificationRouter } from './notificationRoutes.js';

function createTestServer() {
  const app = express();
  app.use(express.json());

  const users = new Map([
    ['student-1', { id: 'student-1', role: 'student', name: 'Student One', email: 's1@kletech.ac.in' }],
    ['student-2', { id: 'student-2', role: 'student', name: 'Student Two', email: 's2@kletech.ac.in' }],
    ['admin-1', { id: 'admin-1', role: 'admin', name: 'Admin One', email: 'admin@kletech.ac.in' }]
  ]);

  const requireAuth: express.RequestHandler = (req, res, next) => {
    const userId = req.header('x-test-user') || '';
    const user = users.get(userId);
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    (req as express.Request & { authUser?: typeof user }).authUser = user;
    next();
  };

  const requireAdmin: express.RequestHandler = (req, res, next) => {
    const user = (req as express.Request & { authUser?: { role: string } }).authUser;
    if (user?.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    next();
  };

  const currentUser = (req: express.Request) =>
    (req as express.Request & { authUser?: { id: string; role: string; name?: string; email?: string } }).authUser!;

  app.use('/api/notifications', createNotificationRouter({ requireAuth, requireAdmin, currentUser }));
  return app;
}

test('PUT /api/notifications/:id/read and PUT /api/notifications/mark-all-read update per-user read_by safely', async () => {
  await db.waitForReady();
  db.insertOne('notifications', {
    notification_id: 'NOTIF-TEST-SHARED-1',
    recipient_role: 'student',
    title: 'Shared Student Alert',
    message: 'Check timetable updates.',
    type: 'ANNOUNCEMENT',
    isRead: false,
    read_by: [],
    created_at: new Date().toISOString()
  });
  db.insertOne('notifications', {
    notification_id: 'NOTIF-TEST-DIRECT-1',
    recipient_user_id: 'student-1',
    recipient_role: 'student',
    title: 'Repair submitted',
    message: 'Verify your projector ticket.',
    type: 'WORK_SUBMITTED',
    ticket_id: 'TCK-TEST-1',
    isRead: false,
    read_by: [],
    created_at: new Date().toISOString()
  });

  const app = createTestServer();
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', () => resolve());
    server.once('error', reject);
  });
  try {
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}/api/notifications`;

    // Student 1 marks the shared notification read via PUT
    const readRes = await fetch(`${base}/NOTIF-TEST-SHARED-1/read`, {
      method: 'PUT',
      headers: { 'x-test-user': 'student-1' }
    });
    assert.equal(readRes.status, 200);
    const readData = await readRes.json();
    assert.equal(readData.success, true);
    assert.equal(readData.notification.isRead, true);

    // Student 1 sees shared notification as read, direct notification as unread
    const listS1 = await fetch(base, { headers: { 'x-test-user': 'student-1' } }).then(r => r.json());
    const sharedForS1 = listS1.notifications.find((n: any) => n.notification_id === 'NOTIF-TEST-SHARED-1');
    const directForS1 = listS1.notifications.find((n: any) => n.notification_id === 'NOTIF-TEST-DIRECT-1');
    assert.equal(sharedForS1?.isRead, true);
    assert.equal(directForS1?.isRead, false);

    // Student 2 still sees shared notification as unread, and does not see Student 1's direct notification
    const listS2 = await fetch(base, { headers: { 'x-test-user': 'student-2' } }).then(r => r.json());
    const sharedForS2 = listS2.notifications.find((n: any) => n.notification_id === 'NOTIF-TEST-SHARED-1');
    const directForS2 = listS2.notifications.find((n: any) => n.notification_id === 'NOTIF-TEST-DIRECT-1');
    assert.equal(sharedForS2?.isRead, false);
    assert.equal(directForS2, undefined);

    // Student 2 cannot mark Student 1's direct notification as read
    const forbiddenRead = await fetch(`${base}/NOTIF-TEST-DIRECT-1/read`, {
      method: 'PUT',
      headers: { 'x-test-user': 'student-2' }
    });
    assert.equal(forbiddenRead.status, 404);

    // Student 1 marks all remaining visible notifications read via PUT
    const markAllRes = await fetch(`${base}/mark-all-read`, {
      method: 'PUT',
      headers: { 'x-test-user': 'student-1' }
    });
    assert.equal(markAllRes.status, 200);
    const markAllData = await markAllRes.json();
    assert.equal(markAllData.success, true);
    assert.equal(markAllData.updatedCount, 1);

    const listS1After = await fetch(base, { headers: { 'x-test-user': 'student-1' } }).then(r => r.json());
    assert.equal(listS1After.notifications.every((n: any) => n.isRead === true), true);

    // Student 2 still has shared notification unread
    const listS2After = await fetch(base, { headers: { 'x-test-user': 'student-2' } }).then(r => r.json());
    const sharedForS2After = listS2After.notifications.find((n: any) => n.notification_id === 'NOTIF-TEST-SHARED-1');
    assert.equal(sharedForS2After?.isRead, false);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
