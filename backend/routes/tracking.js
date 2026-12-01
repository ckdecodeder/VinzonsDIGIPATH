const express = require('express');
const { Sequelize } = require('sequelize');
const router = express.Router();
const { Document, Office, Transmission } = require('../models');
const { asyncHandler, normalizeText, normalizeWorkflowStatus } = require('../utils/helpers');
const { trackingLimiter } = require('../utils/rateLimit');

const publicLabels = new Map(Object.entries({
  document_created: 'Document registered',
  document_received: 'Document registered',
  document_scanned: 'Scanned and registered',
  scanner_intake: 'Scanned and registered',
  document_updated: 'Document updated',
  document_routed: 'Forwarded to another office',
  transmission_sent: 'Forwarded to another office',
  transmission_cancelled: 'Forwarding cancelled',
  transmission_received: 'Received at office',
  document_received_local: 'Received at office',
  document_approved: 'Approved by Mayor',
  approve_document: 'Approved by Mayor',
  mayor_approved: 'Approved by Mayor',
  sign_document: 'Signed',
  document_signed: 'Signed',
  acknowledge_document: 'Acknowledged',
  document_acknowledged: 'Acknowledged',
  document_rejected: 'Returned for revision',
  mayor_rejected: 'Returned for revision',
  return_sent: 'Return sent to originating office',
  return_received: 'Return received',
  returned_to_sender: 'Returned to sender',
  document_resubmitted: 'Resubmitted for review',
  complete_document: 'Document processing complete',
  document_completed: 'Document processing complete',
  document_archived: 'Document archived',
  archive_removed: 'Restored from archive',
}));

function publicDate(value) {
  if (!value) return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function publicRecord(doc, offices, transmissions) {
  const names = new Map(offices.map(office => [office.id, office.name]));
  const officeName = id => names.get(id) || 'Not recorded';
  const timeline = (doc.timeline || []).filter(Boolean).map(event => ({
    label: publicLabels.get(event.action) || 'Document update',
    office: officeName(event.officeId),
    timestamp: publicDate(event.timestamp),
  }));
  return {
    trackingNumber: doc.trackingNumber,
    status: normalizeWorkflowStatus(doc.status, 'Status unavailable'),
    intakeStatus: ['Pending Review', 'Approved', 'Rejected', 'Returned to Sender'].includes(doc.intakeStatus)
      ? doc.intakeStatus : doc.intakeStatus ? 'Status unavailable' : 'Approved',
    dateReceived: publicDate(doc.dateReceived),
    currentOffice: officeName(doc.currentOfficeId),
    originOffice: officeName(doc.originOfficeId),
    destinationOffice: officeName(doc.destinationOfficeId),
    transmissions: transmissions.map(item => ({
      fromOffice: officeName(item.fromOfficeId),
      toOffice: officeName(item.toOfficeId),
      transmissionDate: publicDate(item.transmissionDate),
      receivedAt: publicDate(item.receivedAt),
      status: item.receivedBy ? 'Received' : 'Pending receipt',
    })),
    timeline,
    updatedAt: timeline.at(-1)?.timestamp || publicDate(doc.archivedAt || doc.completedAt || doc.lastRoutedAt || doc.dateReceived),
  };
}

router.get('/public/track/:trackingNumber', trackingLimiter, asyncHandler(async (req, res) => {
  const trackingNumber = normalizeText(req.params.trackingNumber);
  const doc = await Document.findOne({
    $and: [Sequelize.where(Sequelize.fn('lower', Sequelize.col('trackingNumber')), trackingNumber.toLowerCase())],
  })
    .select('id trackingNumber status intakeStatus dateReceived currentOfficeId originOfficeId destinationOfficeId timeline archivedAt completedAt lastRoutedAt')
    .lean();

  if (!doc) {
    return res.status(404).json({ message: 'Tracking number not found' });
  }

  const [offices, transmissions] = await Promise.all([
    Office.find().lean(),
    Transmission.find({ documentId: doc.id }).sort({ transmissionDate: 1, id: 1 }).lean(),
  ]);
  res.setHeader('Cache-Control', 'no-store');
  res.json(publicRecord(doc, offices, transmissions));
}));

module.exports = router;
module.exports.publicRecord = publicRecord;
