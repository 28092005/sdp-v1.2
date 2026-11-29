import assert from 'node:assert/strict';
import test from 'node:test';
import { isNotificationReadBy, isNotificationVisibleTo, selectBroadcastRecipients } from './notificationUtils.js';

const users = [
  { id: 'student-1', role: 'student' },
  { id: 'student-2', role: 'student' },
  { id: 'faculty-1', role: 'faculty' },
  { id: 'tech-1', role: 'technician' },
  { id: 'admin-1', role: 'admin' },
  { id: 'pending-1', role: 'pending_staff' }
];

test('All Campus targets every active account and excludes pending staff', () => {
  assert.deepEqual(
    selectBroadcastRecipients(users, 'all').map(user => user.id),
    ['student-1', 'student-2', 'faculty-1', 'tech-1', 'admin-1']
  );
});

test('role-targeted broadcasts select only users with that real application role', () => {
  assert.deepEqual(
    selectBroadcastRecipients(users, 'student').map(user => user.id),
    ['student-1', 'student-2']
  );
  assert.deepEqual(
    selectBroadcastRecipients(users, 'faculty').map(user => user.id),
    ['faculty-1']
  );
  assert.deepEqual(
    selectBroadcastRecipients(users, 'technician').map(user => user.id),
    ['tech-1']
  );
});

test('user-specific notification is not exposed to every user with the same role', () => {
  const notification = { recipient_user_id: 'student-1', recipient_role: 'all' };
  assert.equal(isNotificationVisibleTo(notification, users[0]), true);
  assert.equal(isNotificationVisibleTo(notification, users[1]), false);
  assert.equal(isNotificationVisibleTo(notification, users[4]), false);
});

test('legacy role-targeted notifications remain visible to the matching audience', () => {
  assert.equal(isNotificationVisibleTo({ recipient_role: 'faculty' }, users[2]), true);
  assert.equal(isNotificationVisibleTo({ recipient_role: 'faculty' }, users[0]), false);
  assert.equal(isNotificationVisibleTo({ recipient_role: 'all' }, users[3]), true);
});

test('broadcast read state is private to each recipient', () => {
  const broadcast = { recipient_role: 'student', isRead: false, read_by: ['student-1'] };
  assert.equal(isNotificationReadBy(broadcast, 'student-1'), true);
  assert.equal(isNotificationReadBy(broadcast, 'student-2'), false);
});

test('a legacy group is not considered read by everyone from one global isRead flag', () => {
  const legacyBroadcast = { recipient_role: 'all', isRead: true };
  assert.equal(isNotificationReadBy(legacyBroadcast, 'student-1'), false);
  assert.equal(isNotificationReadBy(legacyBroadcast, 'admin-1'), false);
});
