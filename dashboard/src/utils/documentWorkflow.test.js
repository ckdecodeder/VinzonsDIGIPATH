import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAcknowledgeDocument,
  canArchiveDocument,
  canRejectDocument,
  canSignDocument,
  canTakeDocumentAction,
  isOfficeReadOnlyTracking,
} from './documentActionRules.js';

const approvalUser = { role: 'Mayor', officeId: 'OFF-001' };

test('Mayor actions require current custody', () => {
  const doc = { status: 'For Signing', intakeStatus: 'Approved', currentOfficeId: 'OFF-008' };
  assert.equal(canTakeDocumentAction(doc, approvalUser), false);
  assert.equal(canSignDocument(doc, approvalUser), false);
  assert.equal(canAcknowledgeDocument(doc, approvalUser), false);
});

test('completed documents cannot be signed, acknowledged, or rejected again', () => {
  const doc = { status: 'Acknowledged', intakeStatus: 'Approved', currentOfficeId: 'OFF-001' };
  assert.equal(canSignDocument(doc, approvalUser), false);
  assert.equal(canAcknowledgeDocument(doc, approvalUser), false);
  assert.equal(canRejectDocument(doc, approvalUser), false);
  assert.equal(canArchiveDocument(doc, approvalUser), false);
  Object.assign(doc, { status: 'Completed', completedAt: 'now', attachmentCount: 1 });
  assert.equal(canArchiveDocument(doc, approvalUser), false);
  Object.assign(doc, { requiredDestinationOfficeId: 'OFF-001', destinationReceiptConfirmed: true });
  assert.equal(canArchiveDocument(doc, approvalUser), true);
});

test('office-originated documents outside office custody are tracking-only', () => {
  assert.equal(isOfficeReadOnlyTracking(
    { originOfficeId: 'OFF-008', currentOfficeId: 'OFF-001' },
    { role: 'Office', officeId: 'OFF-008' },
  ), true);
});

test('archiving remains unavailable until all selected offices have confirmed receipt', () => {
  const doc = { status: 'Completed', completedAt: 'now', attachmentCount: 1, intakeStatus: 'Approved', currentOfficeId: 'OFF-001',
    requiredDestinationOfficeId: 'OFF-001', destinationReceiptConfirmed: true, sendHistory: [
    { active: false, receivedBy: 'FIRST' }, { active: true },
  ] };
  assert.equal(canArchiveDocument(doc, approvalUser), false);
  doc.sendHistory[1] = { active: false, receivedBy: 'SECOND' };
  assert.equal(canArchiveDocument(doc, approvalUser), true);
});
