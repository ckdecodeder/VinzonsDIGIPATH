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
