import test from 'node:test';
import assert from 'node:assert/strict';
import { dismissalKey, pendingOfficeReceipt, readDismissals, resolveNotificationTarget } from './notificationTarget.js';
import { getDocumentHandoff } from './documentHandoff.js';
import { saveWorkflowAction } from './workflowAction.js';
import { createSubmissionGate } from './submissionGate.js';
import {
  canDeleteDocument,
  canManageDocumentAttachments,
  canReturnToSender,
  hasConfirmedReturn,
  isInternalDocument,
} from './documentActionRules.js';
import { getProcessActionToastMessage } from './actionToastMessages.js';

const user = { id: 'clerk', role: 'Office', officeId: 'records' };
const delivery = { id: 'delivery', documentId: 'doc', fromOfficeId: 'reception', toOfficeId: 'records' };
const doc = { id: 'doc', status: 'In Transit', currentOfficeId: 'reception', destinationOfficeId: 'records' };
const alert = { referenceType: 'transmission', referenceId: 'delivery', page: 'transmissions' };

test('receipt alerts resolve the fresh, scoped delivery and document before navigation', async () => {
  for (const role of ['Office', 'Receptionist', 'Admin', 'Mayor']) {
    const calls = [];
    const target = await resolveNotificationTarget(alert, { ...user, role }, undefined,
      async id => { calls.push(id); return delivery; }, async id => { calls.push(id); return doc; });
    assert.deepEqual(calls, ['delivery', 'doc']);
    assert.deepEqual(target, { delivery, document: doc });
  }
  for (const [actor, readDelivery, readDocument] of [
    [user, async () => null, assert.fail],
    [{ ...user, officeId: 'elsewhere' }, async () => delivery, assert.fail],
    [user, async () => delivery, async () => ({ ...doc, destinationOfficeId: 'elsewhere' })],
    [user, async () => delivery, async () => { throw new Error('temporarily unavailable'); }],
  ]) await assert.rejects(resolveNotificationTarget(alert, actor, [], readDelivery, readDocument));
});

test('receiving never substitutes a different delivery when an alert is already received or targets another office', () => {
  const done = { ...delivery, receivedBy: 'other-clerk' };
  const copy = { ...delivery, id: 'copy' };
  assert.equal(pendingOfficeReceipt(doc, [done, copy], user.officeId, done), undefined);
  assert.equal(pendingOfficeReceipt(doc, [done, copy], user.officeId, copy), copy);
  assert.equal(pendingOfficeReceipt(doc, [done, copy], 'elsewhere', copy), undefined);
  assert.equal(pendingOfficeReceipt(doc, [done, copy], user.officeId), copy);
});

test('dismissals are private to the account and malformed or legacy storage is ignored', () => {
  const entries = new Map([['dp_dismissedNotifications', '["pending-shared"]'], [dismissalKey('a'), '["a1"]']]);
  const storage = { getItem: key => entries.get(key) };
  assert.deepEqual(readDismissals(storage, 'a'), ['a1']);
  assert.deepEqual(readDismissals(storage, 'b'), []);
  entries.set(dismissalKey('a'), '{');
  assert.deepEqual(readDismissals(storage, 'a'), []);
});

test('custody follows the recorded holder through direct, approval and partial-copy workflows', () => {
  const handoff = (document, transmissions = [], officeId = 'copy-a') => getDocumentHandoff(document, transmissions, officeId, id => id);
  assert.equal(handoff({ status: 'Received', currentOfficeId: 'records' }).heading, 'Held by records');
  assert.equal(handoff({ status: 'For Signing', currentOfficeId: 'mayor' }).holder, 'mayor');
  assert.equal(handoff({ status: 'Received' }).holder, 'Unrecorded');
  const history = [
    { recipientOfficeId: 'records', primary: true, active: true },
    { recipientOfficeId: 'copy-a', primary: false, receivedBy: 'clerk' },
    { recipientOfficeId: 'copy-b', primary: false, active: true },
  ];
  const result = handoff({ ...doc, sendHistory: history }, [delivery]);
  assert.deepEqual(result.waiting, ['records', 'copy-b']);
  assert.equal(result.holder, 'reception');
  assert.equal(result.custodyRecipient, 'records');
  assert.deepEqual(result.copies.map(entry => entry.recipientOfficeId), ['copy-a', 'copy-b']);
  assert.equal(result.note, 'Your office has received its copy.');
  assert.equal(handoff(doc, [delivery], 'records').ownReceipt, true);
});

const attempt = { operationId: 'abc1234567890123', documentId: doc.id, action: 'action_note', userId: user.id, note: '  Exact draft\n' };
const confirmed = { ...doc, timeline: [{ ...attempt }] };
test('a slow workflow action keeps one request in flight and completes only when the server responds', async () => {
  let finish, saves = 0;
  const busy = [];
  const gate = createSubmissionGate(value => busy.push(value));
  const submit = () => gate(() => saveWorkflowAction(attempt, {
    save: async draft => { saves++; assert.equal(draft.note, '  Exact draft\n'); return new Promise(resolve => { finish = resolve; }); },
    read: assert.fail,
  }));
  const pending = submit();
  await submit();
  assert.deepEqual(busy, [true]);
  assert.equal(saves, 1);
  finish(confirmed);
  assert.equal((await pending).document, confirmed);
  assert.deepEqual(busy, [true, false]);
});

test('each workflow form reconciles a lost reply against its exact actor, operation and action', async () => {
  for (const action of ['action_note', 'sign_document', 'acknowledge_document', 'document_rejected']) {
    const active = { ...attempt, action };
    const lost = async () => { throw new Error('lost acknowledgement'); };
    const response = await saveWorkflowAction(active, { save: lost, read: async () => ({ ...doc, timeline: [active] }) });
    assert.equal(response.state, 'saved');
    const unknown = await saveWorkflowAction(active, { save: lost, read: lost });
    assert.equal(unknown.state, 'check');
    const otherEvents = [{ ...active, action: 'another-action' }, { ...active, operationId: 'another-id' }, { ...active, userId: 'another-clerk' }];
    assert.equal((await saveWorkflowAction(active, { checkOnly: true, save: assert.fail,
      read: async () => ({ ...doc, timeline: otherEvents }) })).state, 'retry');
    await assert.rejects(saveWorkflowAction(active, { save: async () => { throw Object.assign(new Error('denied'), { status: 403 }); },
      read: assert.fail }), /denied/);
  }
});

test('attachment management allows holding Mayor and Admin while blocking archived or in-transit records', () => {
  const mayor = { id: 'm1', role: 'Mayor', officeId: 'OFF-001' };
  const admin = { id: 'a1', role: 'Admin', officeId: 'OFF-002' };
  const receptionist = { id: 'r1', role: 'Receptionist', officeId: 'OFF-002' };
  const office = { id: 'o1', role: 'Office', officeId: 'OFF-008' };

  assert.equal(canManageDocumentAttachments({ status: 'For Signing', currentOfficeId: 'OFF-001' }, mayor), true);
  assert.equal(canManageDocumentAttachments({ status: 'Signed', currentOfficeId: 'OFF-001' }, mayor), true);
  assert.equal(canManageDocumentAttachments({ status: 'Received', currentOfficeId: 'OFF-008' }, mayor), false);
  assert.equal(canManageDocumentAttachments({ status: 'In Transit', currentOfficeId: 'OFF-001' }, mayor), false);
  assert.equal(canManageDocumentAttachments({ status: 'Archived', currentOfficeId: 'OFF-001' }, mayor), false);

  assert.equal(canManageDocumentAttachments({ status: 'In Transit', currentOfficeId: 'OFF-008' }, admin), true);
  assert.equal(canManageDocumentAttachments({ status: 'Archived', currentOfficeId: 'OFF-002' }, admin), false);

  assert.equal(canManageDocumentAttachments({ status: 'Received', currentOfficeId: 'OFF-002' }, receptionist), true);
  assert.equal(canManageDocumentAttachments({ status: 'In Transit', currentOfficeId: 'OFF-002' }, receptionist), false);
  assert.equal(canManageDocumentAttachments({ status: 'Received', currentOfficeId: 'OFF-008' }, office), true);
  assert.equal(canManageDocumentAttachments({ status: 'In Transit', currentOfficeId: 'OFF-008' }, office), false);
  assert.equal(isInternalDocument({ documentTypeId: 'DT-INTERNAL' }, false), true);
  assert.equal(isInternalDocument({ documentTypeId: 'DT-001' }, false), false);
  assert.equal(isInternalDocument(null, true), true);
});

test('document deletion blocks archived and received records while allowing unreceived drafts for Admin', () => {
  const admin = { id: 'a1', role: 'Admin', officeId: 'OFF-001' };
  const mayor = { id: 'm1', role: 'Mayor', officeId: 'OFF-001' };
  const draft = { id: 'DOC-1', status: 'Received', sendHistory: [] };

  assert.equal(canDeleteDocument(draft, admin, []), true);
  assert.equal(canDeleteDocument(draft, mayor, []), false);
  assert.equal(canDeleteDocument({ ...draft, status: 'Archived' }, admin, []), false);
  assert.equal(canDeleteDocument({ ...draft, status: 'Completed' }, admin, []), false);
  assert.equal(canDeleteDocument({ ...draft, localReceiptConfirmed: true }, admin, []), false);
  assert.equal(canDeleteDocument({ ...draft, destinationReceiptConfirmed: true }, admin, []), false);
  assert.equal(canDeleteDocument(draft, admin, [{ documentId: 'DOC-1', receivedBy: null }]), true);
  assert.equal(canDeleteDocument(draft, admin, [{ documentId: 'DOC-1', receivedBy: 'U-2' }]), false);
  assert.equal(canDeleteDocument({ ...draft, sendHistory: [{ receivedBy: 'U-2' }] }, admin, []), false);

  const receptionist = { id: 'r1', role: 'Receptionist', officeId: 'OFF-002' };
  const ownUnregisteredScan = { ...draft, intakeStatus: 'Pending Review', currentOfficeId: 'OFF-002', isUnregisteredHardwareScan: true };
  assert.equal(canDeleteDocument(ownUnregisteredScan, receptionist, []), true);
  assert.equal(canDeleteDocument({ ...ownUnregisteredScan, currentOfficeId: 'OFF-003' }, receptionist, []), false);
  assert.equal(canDeleteDocument({ ...draft, currentOfficeId: 'OFF-002' }, receptionist, []), false);
});

test('return to sender requires confirmed return receipt at the originating office', () => {
  const receptionist = { id: 'r1', role: 'Receptionist', officeId: 'OFF-REC' };
  const office = { id: 'o1', role: 'Office', officeId: 'OFF-REC' };
  const rejectedIncoming = {
    id: 'DOC-2', intakeStatus: 'Rejected', documentDirection: 'Incoming',
    originOfficeId: 'OFF-REC', currentOfficeId: 'OFF-REC', status: 'Received', sendHistory: [],
  };

  assert.equal(hasConfirmedReturn(rejectedIncoming, receptionist, []), true);
  assert.equal(canReturnToSender(rejectedIncoming, receptionist, []), true);
  assert.equal(canReturnToSender(rejectedIncoming, office, []), false);
  assert.equal(canReturnToSender({ ...rejectedIncoming, status: 'In Transit' }, receptionist, []), false);
  assert.equal(canReturnToSender({ ...rejectedIncoming, currentOfficeId: 'OFF-MAYOR' }, receptionist, []), false);
  assert.equal(canReturnToSender({ ...rejectedIncoming, sendHistory: [{ active: true }] }, receptionist, []), false);
  assert.equal(canReturnToSender(rejectedIncoming, receptionist, [{ documentId: 'DOC-2', receivedBy: null }]), false);
  assert.equal(canReturnToSender({ ...rejectedIncoming, documentDirection: 'Outgoing' }, receptionist, []), false);
  assert.equal(getProcessActionToastMessage('complete_document'), 'Processing completed');
  assert.equal(getProcessActionToastMessage('review_historical_receipt'), 'Historical receipt recorded');
});
