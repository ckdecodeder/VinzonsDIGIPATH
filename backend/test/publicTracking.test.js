const test = require('node:test');
const assert = require('node:assert/strict');
const { publicRecord } = require('../routes/tracking');

test('public tracking publishes only official offices, controlled status and dated events', () => {
  const secret = 'staff-only-sentinel';
  const date = '2026-11-28';
  const doc = {
    trackingNumber: 'PUBLIC-REF', status: 'For Signature', intakeStatus: 'Rejected', dateReceived: date,
    subject: secret, senderName: secret, rejectionReason: secret, documentTypeOther: secret,
    currentOfficeId: 'M', originOfficeId: secret, originOfficeOther: secret, destinationOfficeOther: secret,
    timeline: [{ action: 'rfid_detected', label: secret, details: secret, officeId: secret, timestamp: date }],
  };
  const transmission = { id: secret, fromOfficeId: secret, toOfficeId: 'M', receivedBy: secret, transmissionDate: date };
  const output = publicRecord(doc, [{ id: 'M', name: 'Mayor' }], [transmission]);
  assert.deepEqual(output, {
    trackingNumber: 'PUBLIC-REF', status: 'For Signing', intakeStatus: 'Rejected', dateReceived: date,
    currentOffice: 'Mayor', originOffice: 'Not recorded', destinationOffice: 'Not recorded',
    timeline: [{ label: 'Document update', office: 'Not recorded', timestamp: date }],
    transmissions: [{ fromOffice: 'Not recorded', toOffice: 'Mayor', transmissionDate: date, receivedAt: null, status: 'Received' }],
    updatedAt: date,
  });
  assert.equal(JSON.stringify(publicRecord({ ...doc, status: secret, intakeStatus: secret, dateReceived: secret }, [], [] )).includes(secret), false);
});

test('public tracking maps Figure 5 workflow milestones while keeping private events redacted', () => {
  const secret = 'internal-note-sentinel';
  const date = '2026-11-30';
  const workflowExpected = [
    ['document_created', 'Document registered'],
    ['document_received', 'Document registered'],
    ['document_scanned', 'Scanned and registered'],
    ['scanner_intake', 'Scanned and registered'],
    ['document_routed', 'Forwarded to another office'],
    ['transmission_sent', 'Forwarded to another office'],
    ['transmission_cancelled', 'Forwarding cancelled'],
    ['transmission_received', 'Received at office'],
    ['document_received_local', 'Received at office'],
    ['document_rejected', 'Returned for revision'],
    ['mayor_rejected', 'Returned for revision'],
    ['return_sent', 'Return sent to originating office'],
    ['return_received', 'Return received'],
    ['returned_to_sender', 'Returned to sender'],
    ['document_resubmitted', 'Resubmitted for review'],
    ['document_approved', 'Approved by Mayor'],
    ['approve_document', 'Approved by Mayor'],
    ['mayor_approved', 'Approved by Mayor'],
    ['sign_document', 'Signed'],
    ['document_signed', 'Signed'],
    ['acknowledge_document', 'Acknowledged'],
    ['document_acknowledged', 'Acknowledged'],
    ['complete_document', 'Document processing complete'],
    ['document_completed', 'Document processing complete'],
    ['document_archived', 'Document archived'],
    ['archive_removed', 'Restored from archive'],
  ];
  const privateActions = [
    'action_note',
    'rfid_detected',
    'review_historical_receipt',
    'document_attachment_added',
  ];

  const doc = {
    trackingNumber: 'FIG5-LIFECYCLE',
    status: 'Archived',
    intakeStatus: 'Approved',
    dateReceived: date,
    currentOfficeId: 'REC',
    originOfficeId: 'REC',
    destinationOfficeId: 'M',
    timeline: [
      ...workflowExpected.map(([action]) => ({ action, label: secret, details: secret, officeId: 'M', timestamp: date })),
      ...privateActions.map(action => ({ action, label: secret, details: secret, officeId: 'REC', timestamp: date })),
    ],
  };

  const output = publicRecord(doc, [{ id: 'REC', name: 'Reception' }, { id: 'M', name: 'Mayor' }], []);
  const workflowLabels = output.timeline.slice(0, workflowExpected.length).map(item => item.label);
  const privateLabels = output.timeline.slice(workflowExpected.length).map(item => item.label);

  assert.deepEqual(workflowLabels, workflowExpected.map(([, label]) => label));
  assert.equal(workflowLabels.includes('Document update'), false);
  assert.deepEqual(privateLabels, privateActions.map(() => 'Document update'));
  assert.equal(JSON.stringify(output).includes(secret), false);
});
