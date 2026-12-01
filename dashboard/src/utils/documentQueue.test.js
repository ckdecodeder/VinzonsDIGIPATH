import fs from 'node:fs';
import { countWorkflowStatuses } from './documentWorkflow.js';
import { formatPhilippinesDateParts, formatPhilippinesDateTime } from './philippinesDateTime.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { getDocumentNextAction, matchesQueue, matchesReceptionQueue } from './documentQueue.js';

const mayor = { role: 'Mayor', officeId: 'MAYOR' };
const receptionist = { role: 'Receptionist', officeId: 'RECEPTION' };
const office = { role: 'Office', officeId: 'OFFICE' };
const document = (status = 'Received', extra = {}) => ({
  id: 'DOC', status, currentOfficeId: 'MAYOR', intakeStatus: 'Approved',
  documentDirection: 'Incoming', priorityLevel: 'normal',
  requiredDestinationOfficeId: 'MAYOR', destinationReceiptConfirmed: true, ...extra,
});

test('Mayor approval work remains actionable through received, filing, signed and acknowledged states', () => {
  for (const status of ['Received', 'For Signing', 'For Signature', 'For Filing', 'Signed', 'Acknowledged', 'Acknoweledged']) {
    assert.equal(matchesQueue(document(status), 'Needs your action', mayor), true, status);
  }
});

test('ready-to-archive work is explicit and limited to the existing archive guard', () => {
  const completed = document('Completed', { completedAt: '2026-11-21T01:00:00Z', attachmentCount: 1 });
  assert.equal(matchesQueue(completed, 'Ready to archive', mayor), true);
  assert.equal(matchesQueue(completed, 'Needs your action', mayor), true);
  assert.equal(matchesQueue(completed, 'Ready to archive', receptionist), false);
  assert.equal(matchesQueue({ ...completed, sendHistory: [{ active: true }] }, 'Ready to archive', mayor), false);
  assert.equal(matchesQueue({ ...completed, attachmentCount: 0 }, 'Ready to archive', mayor), false);
});

test('dashboard action chips exclude other custody and terminal or rejected tracking', () => {
  for (const filter of ['Newly received', 'Pending review', 'Urgent active']) {
    assert.equal(matchesQueue(document('Received', { currentOfficeId: 'OTHER', intakeStatus: 'Pending Review', priorityLevel: 'urgent' }), filter, office), false, filter);
    assert.equal(matchesQueue(document('Archived', { intakeStatus: 'Pending Review', priorityLevel: 'urgent' }), filter, mayor), false, filter);
  }
  assert.equal(matchesQueue(document('Received', { intakeStatus: 'Rejected' }), 'Newly received', mayor), false);
  assert.equal(matchesQueue(document('Received', { priorityLevel: 'urgent' }), 'Urgent active', mayor), true);
});

test('staff queues exclude send and correction actions outside their office custody', () => {
  const otherOffice = document('Signed', { currentOfficeId: 'OTHER' });
  assert.equal(matchesQueue(otherOffice, 'Needs your action', mayor), false);
  assert.equal(matchesQueue({ ...otherOffice, sendHistory: [{ active: true }] }, 'Needs your action', mayor), false);
  assert.equal(matchesQueue(document('Received', { currentOfficeId: 'OTHER', intakeStatus: 'Rejected' }), 'Needs your action', { role: 'Admin', officeId: 'ADMIN' }), false);
  assert.equal(matchesQueue(document('Received', { currentOfficeId: 'OTHER', intakeStatus: 'Rejected' }), 'Needs your action', mayor), false);
});

test('same-office receipt, explicit Mayor decision and confirmed return appear as separate actions', () => {
  const approval = document('Received', { mayorRequirement: 'approval', localReceiptRequired: true });
  assert.equal(getDocumentNextAction(approval, mayor), 'Receive document');
  assert.equal(getDocumentNextAction({ ...approval, localReceiptConfirmed: true }, mayor), 'Approve document');
  assert.equal(getDocumentNextAction({ ...approval, localReceiptConfirmed: true, mayorRequirement: 'signature' }, mayor), 'Mark as signed');
  const returning = document('In Transit', { originOfficeId: 'RECEPTION', intakeStatus: 'Rejected' });
  assert.equal(getDocumentNextAction(returning, receptionist), '');
  assert.equal(getDocumentNextAction({ ...returning, currentOfficeId: 'RECEPTION', status: 'Received' }, receptionist), 'Return to sender');
});

test('incoming copy receipt is actionable while an office sender only tracks another office', () => {
  const transit = document('In Transit', { currentOfficeId: 'OTHER', destinationOfficeId: 'OTHER', originOfficeId: 'OFFICE' });
  assert.equal(matchesQueue(transit, 'Needs your action', office), false);
  const deliveries = [{ documentId: 'DOC', toOfficeId: 'OFFICE', receivedBy: null }];
  assert.equal(matchesQueue(transit, 'Needs your action', office, deliveries), true);
  assert.equal(matchesQueue(transit, 'Pending receipt', office, deliveries), true);
  assert.equal(matchesQueue(transit, 'Pending receipt', office, [{ ...deliveries[0], receivedBy: 'STAFF' }]), false);
});

test('Reception received-today drill-down uses Manila calendar dates, including UTC midnight boundaries', () => {
  const options = { now: new Date('2026-11-20T17:00:00Z'), mayorsOfficeId: 'MAYOR' };
  assert.equal(matchesReceptionQueue(document('Received', { dateReceived: '2026-11-21' }), 'Received Today', options), true);
  assert.equal(matchesReceptionQueue(document('Received', { dateReceived: '2026-11-20T16:01:00Z' }), 'Received Today', options), true);
  assert.equal(matchesReceptionQueue(document('Received', { dateReceived: '2026-11-20T15:59:00Z' }), 'Received Today', options), false);
  assert.equal(matchesReceptionQueue(document('Received', { documentDirection: 'Outgoing', dateReceived: '2026-11-21' }), 'Received Today', options), false);
  assert.equal(matchesReceptionQueue(document('Received'), 'Received Today', options), false);
  assert.equal(matchesReceptionQueue(document('Received', { dateReceived: 'invalid' }), 'Received Today', options), false);
});

test('Reception pending tracking excludes completed work and Mayor drill-down keeps only actual handoffs', () => {
  const options = { mayorsOfficeId: 'MAYOR', transmissions: [{ documentId: 'HISTORICAL', toOfficeId: 'MAYOR', receivedBy: 'STAFF' }] };
  assert.equal(matchesReceptionQueue(document('Completed'), 'Pending', options), false);
  assert.equal(matchesReceptionQueue(document('Received'), 'Pending', options), true);
  assert.equal(matchesReceptionQueue(document('Received'), 'Sent to Mayor', options), true);
  assert.equal(matchesReceptionQueue(document('Received', { currentOfficeId: 'RECEPTION', destinationOfficeId: 'OTHER' }), 'Sent to Mayor', options), false);
  assert.equal(matchesReceptionQueue(document('Received', { currentOfficeId: 'RECEPTION', destinationOfficeId: 'MAYOR' }), 'Sent to Mayor', options), false);
  assert.equal(matchesReceptionQueue(document('In Transit', { currentOfficeId: 'RECEPTION', destinationOfficeId: 'MAYOR' }), 'Sent to Mayor', options), true);
  assert.equal(matchesReceptionQueue(document('Received', { currentOfficeId: 'OTHER', id: 'HISTORICAL' }), 'Sent to Mayor', options), true);
});

test('Office and Reception queues offer only available custody work and respect outstanding approvals/handoffs', () => {
  const types = [{ id: 'TYPE', requiresMayorApproval: true }];
  const held = document('Signed', { currentOfficeId: 'OFFICE', documentTypeId: 'TYPE' });
  assert.equal(matchesQueue(held, 'Needs your action', office, [], types), false);
  assert.equal(matchesQueue({ ...held, mayorApprovalCleared: true }, 'Needs your action', office, [], types), true);
  assert.equal(matchesQueue({ ...held, mayorApprovalCleared: true, sendQueue: ['NEXT'] }, 'Needs your action', office, [], types), false);
  assert.equal(matchesQueue({ ...held, currentOfficeId: 'RECEPTION', mayorApprovalCleared: true }, 'Needs your action', receptionist, [], types), true);
  assert.equal(matchesQueue(document('Received', { currentOfficeId: 'RECEPTION', intakeStatus: 'Pending Review' }), 'Needs your action', receptionist), false);
  assert.equal(matchesQueue(document('Received', { currentOfficeId: 'RECEPTION', intakeStatus: 'Rejected' }), 'Needs your action', receptionist), true);
  assert.equal(matchesQueue(document('Received'), 'Needs your action', { role: 'Unknown', officeId: 'MAYOR' }), false);
});

test('each status count matches its document-list drill-down, including historical values', () => {
  const documents = ['Completed', 'For Signature', 'For Signing', 'Acknoweledged', 'Processing',
    'Returned to Sender', 'Legacy review', 'constructor', '__proto__', null].map(status => ({ status }));
  const counts = countWorkflowStatuses(documents);
  assert.equal(Object.values(counts).reduce((sum, count) => sum + count, 0), documents.length);
  for (const [status, count] of Object.entries(counts)) {
    assert.equal(documents.filter(doc => matchesQueue(doc, status)).length, count, status);
  }
  assert.equal(counts.Completed, 1);
  assert.equal(counts['For Signing'], 2);
});

test('historical calendar dates render without a fabricated time', () => {
  assert.deepEqual(formatPhilippinesDateParts('2026-11-22'), { date: '2026-11-22', time: '' });
  assert.equal(formatPhilippinesDateTime('2026-11-22'), '2026-11-22');
  const parts = formatPhilippinesDateParts('2026-11-21T16:30:00Z');
  assert.equal(parts.date, '2026-11-22');
  assert.match(parts.time, /12:30/);
});

test('resubmitted Figure 5 approval and signature docs route directly to the single Mayor decision', () => {
  const resubmittedApproval = document('Received', {
    intakeStatus: 'Approved', mayorApprovalCleared: false, mayorRequirement: 'approval',
  });
  const resubmittedSignature = document('For Signing', {
    intakeStatus: 'Approved', mayorApprovalCleared: false, mayorRequirement: 'signature',
  });
  assert.equal(getDocumentNextAction(resubmittedApproval, mayor), 'Approve document');
  assert.equal(getDocumentNextAction(resubmittedSignature, mayor), 'Mark as signed');
  assert.equal(matchesQueue(resubmittedApproval, 'Pending review', mayor), false);
  assert.equal(matchesQueue(resubmittedSignature, 'Pending review', mayor), false);
  assert.equal(matchesQueue(resubmittedSignature, 'Needs your action', mayor), true);
  const pendingOtherReturn = [{ documentId: 'DOC', toOfficeId: 'OTHER', receivedBy: null }];
  assert.equal(getDocumentNextAction(
    document('Received', { originOfficeId: 'RECEPTION', currentOfficeId: 'RECEPTION', intakeStatus: 'Rejected' }),
    receptionist,
    pendingOtherReturn,
  ), '');
});

test('inbound Outgoing document for Receptionist prompts receipt while in transit and completion or routing once received', () => {
  const inTransit = document('In Transit', {
    documentDirection: 'Outgoing',
    currentOfficeId: 'OFFICE',
    destinationOfficeId: 'RECEPTION',
    requiredDestinationOfficeId: 'RECEPTION',
    destinationReceiptConfirmed: false,
  });
  const delivery = [{ documentId: 'DOC', fromOfficeId: 'OFFICE', toOfficeId: 'RECEPTION', receivedBy: null }];
  assert.equal(getDocumentNextAction(inTransit, receptionist, delivery), 'Receive document');
  assert.equal(matchesQueue(inTransit, 'Pending receipt', receptionist, delivery), true);

  const localPending = document('Received', {
    documentDirection: 'Outgoing',
    currentOfficeId: 'RECEPTION',
    requiredDestinationOfficeId: 'RECEPTION',
    destinationReceiptConfirmed: false,
    localReceiptRequired: true,
    localReceiptConfirmed: false,
  });
  assert.equal(getDocumentNextAction(localPending, receptionist), 'Receive document');

  const receivedAtDestination = document('Received', {
    documentDirection: 'Outgoing',
    currentOfficeId: 'RECEPTION',
    destinationOfficeId: 'RECEPTION',
    requiredDestinationOfficeId: 'RECEPTION',
    destinationReceiptConfirmed: true,
  });
  assert.equal(getDocumentNextAction(receivedAtDestination, receptionist, [{ ...delivery[0], receivedBy: 'RECEP-1' }]), 'Complete processing');

  const receivedIntermediate = { ...receivedAtDestination, requiredDestinationOfficeId: 'OTHER', destinationReceiptConfirmed: false };
  assert.equal(getDocumentNextAction(receivedIntermediate, receptionist, [{ ...delivery[0], receivedBy: 'RECEP-1' }]), 'Send document');
});

test('Mayor next action prompts Send document when destination receipt is pending and Complete processing when cleared at destination', () => {
  const approvedForTreasury = document('Received', {
    mayorRequirement: 'approval',
    mayorApprovalCleared: true,
    requiredDestinationOfficeId: 'TREASURY',
    destinationReceiptConfirmed: false,
  });
  assert.equal(getDocumentNextAction(approvedForTreasury, mayor), 'Send document');

  const signedForTreasury = document('Signed', {
    mayorRequirement: 'signature',
    mayorApprovalCleared: true,
    requiredDestinationOfficeId: 'TREASURY',
    destinationReceiptConfirmed: false,
  });
  assert.equal(getDocumentNextAction(signedForTreasury, mayor), 'Send document');

  const directAtMayor = document('Received', {
    mayorRequirement: 'direct',
    requiredDestinationOfficeId: 'MAYOR',
    destinationReceiptConfirmed: true,
  });
  assert.equal(getDocumentNextAction(directAtMayor, mayor), 'Complete processing');

  const legacyNoDestination = document('Received', {
    requiredDestinationOfficeId: '',
    destinationReceiptConfirmed: false,
  });
  assert.equal(getDocumentNextAction(legacyNoDestination, { role: 'Admin', officeId: 'MAYOR' }), 'Review historical receipt');
  assert.equal(getDocumentNextAction(legacyNoDestination, mayor), 'Record an action');
});

test('ReceptionistDashboard guards Return to Sender, surfaces inbound Outgoing deliveries, and sets explicit button types', () => {
  const source = fs.readFileSync(new URL('../pages/ReceptionistDashboard.jsx', import.meta.url), 'utf8');
  assert.match(source, /import\s*\{[^}]*\bcanReturnToSender\b[^}]*\blocalReceiptPending\b[^}]*\}\s*from\s*'\.\.\/utils\/documentActionRules'/);
  assert.match(source, /canReturnToSender\(doc,\s*currentUser,\s*transmissions\)\s*&&\s*onReturnToSender/);
  assert.doesNotMatch(source, /doc\.intakeStatus\s*===\s*'Rejected'\s*&&\s*onReturnToSender/);
  assert.match(source, /const rejectedDocs = incomingDocuments\.filter\([\s\S]*?getWorkflowStatus\(d\)\s*!==\s*'In Transit'/);
  assert.match(source, /const officeDeliveries =[\s\S]*?d\.documentDirection === 'Outgoing'/);
  assert.match(source, /Office deliveries for your office \(\{officeDeliveries\.length\}\)/);
  const buttons = [...source.matchAll(/<button\b(?:[^>"'{]|"[^"]*"|'[^']*'|\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\})*>/g)].map(match => match[0]);
  assert.equal(buttons.length, (source.match(/<button\b/g) || []).length);
  assert.ok(buttons.length > 0);
  for (const tag of buttons) {
    assert.match(tag, /\btype="(?:button|submit|reset)"/, `Missing explicit button type on: ${tag}`);
  }
});

test('Batch 1 Figure 5 compliance: Signed stays pending for Receptionist, Office gets Complete processing, unregistered scan has no Review intake, and Mayor can archive on Archives page', () => {
  const signedIncoming = document('Signed', { documentDirection: 'Incoming', currentOfficeId: 'MAYOR' });
  assert.equal(matchesReceptionQueue(signedIncoming, 'Pending', { mayorsOfficeId: 'MAYOR' }), true);
  assert.equal(matchesReceptionQueue(document('Completed', { documentDirection: 'Incoming' }), 'Pending', { mayorsOfficeId: 'MAYOR' }), false);

  const receivedByOffice = document('Received', {
    documentDirection: 'Incoming',
    currentOfficeId: 'OFF-003',
    requiredDestinationOfficeId: 'OFF-003',
    destinationReceiptConfirmed: true,
    mayorRequirement: 'direct',
  });
  assert.equal(getDocumentNextAction(receivedByOffice, { role: 'Office', officeId: 'OFF-003' }), 'Complete processing');

  const unregisteredScan = document('Received', {
    intakeStatus: 'Pending Review',
    currentOfficeId: 'MAYOR',
    isUnregisteredHardwareScan: true,
  });
  assert.equal(getDocumentNextAction(unregisteredScan, mayor), '');

  const archiveSource = fs.readFileSync(new URL('../pages/ArchiveList.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(archiveSource, /currentRole\s*!==\s*["']mayor["']/);
  assert.match(archiveSource, /\['admin',\s*'mayor'\]\.includes\(currentRole\)/);

  const docListSource = fs.readFileSync(new URL('../pages/DocumentList.jsx', import.meta.url), 'utf8');
  assert.match(docListSource, /aria-label=\{`Cancel delivery to \$\{toOfficeName\}`\}/);
});
