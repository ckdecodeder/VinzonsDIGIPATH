const express = require('express');
const router = express.Router();
const { Transmission, Document, DocumentType, Office, Notification } = require('../models');
const { protect, allowRoles } = require('../middleware/auth');
const {
  asyncHandler,
  createHttpError,
  requireFields,
  createLogEntry,
  createNotification,
  notifyApprovalUsers,
  createTimelineEvent,
  getUserOfficeId,
  isApprovalRole,
} = require('../utils/helpers');
const { resolveMayorRequirement } = require('../utils/documentRouting');
const { findMayorsOfficeId } = require('../utils/userRoles');
const { assertCurrentCustody } = require('../utils/workflowGuard');
const { sendHandoffs, receiveHandoff, cancelHandoff } = require('../utils/documentHandoffs');
const { broadcastDataInvalidate } = require('../utils/realtime');
const {
  getScopedDocumentQueryWithTransmissions,
  getScopedTransmissionQuery,
} = require('../utils/documentScope');

const allRoles = allowRoles('Admin', 'Mayor', 'Receptionist', 'Office');
const approvalRoles = allowRoles('Admin', 'Mayor');
const updateOptions = { new: true, runValidators: true };
const runSideEffect = async (work) => {
  try { await work(); }
  catch (err) { console.error('Post-save transmission side effect failed:', err.message); }
};

const assertCanAccessDocument = async (req, documentId) => {
  const doc = await Document.findOne({ id: documentId, ...(await getScopedDocumentQueryWithTransmissions(req)) });
  if (!doc) {
    const err = new Error('Document not found or not visible to your office');
    err.status = 404;
    throw err;
  }
  return doc;
};

const getOfficeLabel = async (officeId) => {
  const { Office } = require('../models');
  const office = await Office.findOne({ id: officeId }).lean();
  return office?.name || officeId || 'Unknown office';
};

router.use(protect);

router.get('/', allRoles, asyncHandler(async (req, res) => {
  const trans = await Transmission.find(getScopedTransmissionQuery(req)).sort({ createdAt: -1, transmissionDate: -1, _id: -1 }).lean();
  res.json(trans);
}));

router.get('/:id', allRoles, asyncHandler(async (req, res) => {
  const delivery = await Transmission.findOne({ id: req.params.id, ...getScopedTransmissionQuery(req) }).lean();
  if (!delivery) return res.status(404).json({ message: 'This delivery is unavailable to your account.' });
  res.json(delivery);
}));

router.post('/', allRoles, asyncHandler(async (req, res) => {
  requireFields(req.body, ['documentId', 'fromOfficeId']);
  const toOfficeIds = [...new Set(
    (Array.isArray(req.body.toOfficeIds) ? req.body.toOfficeIds : [req.body.toOfficeId])
      .map((id) => String(id || '').trim())
      .filter(Boolean),
  )];
  if (!toOfficeIds.length) {
    return res.status(400).json({ message: 'Select at least one destination office' });
  }
  if (toOfficeIds.includes(req.body.fromOfficeId)) {
    return res.status(400).json({ message: 'A document cannot be routed to the same office' });
  }

  const doc = await assertCanAccessDocument(req, req.body.documentId);
  assertCurrentCustody(req, doc);
  if (req.body.fromOfficeId !== doc.currentOfficeId) {
    return res.status(400).json({ message: 'Route source must match the document current office' });
  }
  if (req.body.transmissionType === 'Return') {
    return res.status(400).json({ message: 'A return must be created by the rejection action.' });
  }
  const requiresMayorApproval = (await resolveMayorRequirement(doc, id => DocumentType.findOne({ id }).lean())) !== 'direct';
  const offices = await Office.find({}).lean();
  const mayorsOfficeId = findMayorsOfficeId(offices);
  const knownOfficeIds = new Set((offices || []).map((office) => office.id));
  const invalidOfficeIds = toOfficeIds.filter((id) => !knownOfficeIds.has(id));
  if (invalidOfficeIds.length) {
    return res.status(400).json({ message: `Unknown office id(s): ${invalidOfficeIds.join(', ')}` });
  }

  const fromOffice = await getOfficeLabel(doc.currentOfficeId);
  const officeLabels = new Map(offices.map((office) => [office.id, office.name]));
  const result = await sendHandoffs({
    documentId: doc.id,
    fromOfficeId: req.body.fromOfficeId,
    officeId: getUserOfficeId(req),
    toOfficeIds,
    sentBy: req.user.id,
    sentAt: new Date().toISOString(),
    transmissionType: req.body.transmissionType || 'Internal',
    transmissionDate: req.body.transmissionDate,
    acknowledgementRemarks: req.body.acknowledgementRemarks || '',
    requiresMayorApproval,
    mayorsOfficeId,
    eventFor: (trans) => createTimelineEvent(req, 'document_routed', 'Sent to office',
      `Sent from ${fromOffice} to ${officeLabels.get(trans.toOfficeId) || trans.toOfficeId}`, trans.fromOfficeId, trans.id),
  });
  for (const trans of result.transmissions) {
    const toOffice = officeLabels.get(trans.toOfficeId) || trans.toOfficeId;
    await runSideEffect(() => createLogEntry(req, 'transmission_created', `Routed "${doc.subject}" from ${fromOffice} to ${toOffice}`, trans.id));
    await runSideEffect(() => createNotification({
      officeId: trans.toOfficeId,
      title: 'Incoming document route',
      message: `${doc.trackingNumber} was routed from ${fromOffice}.`,
      type: doc.priorityLevel === 'urgent' ? 'danger' : 'warning',
      referenceType: 'transmission',
      referenceId: trans.id,
      page: 'transmissions',
    }));
  }
  broadcastDataInvalidate(['transmissions', 'documents', 'logs', 'notifications']);
  // Preserve the single-transmission response contract for existing callers.
  res.json(result.transmission);
}));

router.put('/:id', allRoles, asyncHandler(async (req, res) => {
  const existingTrans = await Transmission.findOne({ id: req.params.id, ...getScopedTransmissionQuery(req, { forUpdate: true }) });
  if (!existingTrans) return res.status(404).json({ message: 'Transmission not found' });

  if (req.body.confirmReceipt === false && !req.body.receivedBy) {
    return res.status(400).json({ message: 'Confirm receipt before receiving this document' });
  }
  const isReceiveAction = Boolean(req.body.receivedBy) || req.body.confirmReceipt === true;
  let trans;
  if (isReceiveAction) {
    const toOffice = await getOfficeLabel(existingTrans.toOfficeId);
    const result = await receiveHandoff({
      transmissionId: existingTrans.id,
      officeId: getUserOfficeId(req),
      receivedBy: req.user.id,
      confirmed: req.body.confirmReceipt,
      acknowledgementRemarks: req.body.acknowledgementRemarks,
      eventFor: (item) => createTimelineEvent(req, item.transmissionType === 'Return' ? 'return_received' : 'transmission_received',
        item.transmissionType === 'Return' ? 'Return received' : 'Received at office',
        `Received at ${toOffice}`, item.toOfficeId, item.id),
    });
    trans = result.transmission;
    const doc = result.document;
    await runSideEffect(() => createLogEntry(req, 'transmission_received', `Received transmission for "${doc.subject}" at ${toOffice}`, trans.id));
    await runSideEffect(() => createNotification({
      ...(doc.documentDirection === 'Outgoing' && trans.sentBy ? { userId: trans.sentBy } : { officeId: trans.fromOfficeId }),
      title: 'Route acknowledged',
      message: `${doc.trackingNumber} was received by ${toOffice}.`, type: 'success',
      referenceType: 'document', referenceId: doc.id, page: 'documents',
    }));
    await runSideEffect(() => notifyApprovalUsers({
      title: 'Transmission received', message: `${doc.trackingNumber} was acknowledged at ${toOffice}.`,
      type: 'success', referenceType: 'transmission', referenceId: trans.id, page: 'transmissions',
    }));
  } else {
    if (!isApprovalRole(req)) return res.status(403).json({ message: 'Only approval users can edit transmission records directly' });
    if (existingTrans.receivedBy) {
      return res.status(409).json({ message: 'A received delivery is part of the permanent receipt history.' });
    }
    const linkedDoc = await Document.findOne({ id: existingTrans.documentId }).select('status').lean();
    if (linkedDoc?.status === 'Archived') {
      return res.status(409).json({ message: 'Archived documents cannot be modified.' });
    }
    if (req.body.transmissionType !== undefined
      && (existingTrans.transmissionType === 'Return' || req.body.transmissionType === 'Return')) {
      throw createHttpError('Return delivery type is recorded by the document workflow.', 409);
    }
    // Receipt and route identity can only change through the workflow operations.
    const updates = { updatedAt: new Date().toISOString() };
    for (const field of ['transmissionDate', 'transmissionType', 'acknowledgementRemarks']) {
      if (req.body[field] !== undefined) updates[field] = req.body[field];
    }
    trans = await Transmission.findOneAndUpdate({ id: existingTrans.id }, updates, updateOptions);
    if (!trans) return res.status(404).json({ message: 'Transmission not found' });
    await runSideEffect(() => createLogEntry(req, 'transmission_updated', `Updated transmission ${trans.id}`, trans.id));
  }
  broadcastDataInvalidate(['transmissions', 'documents', 'logs', 'notifications']);
  res.json(trans);
}));

router.delete('/:id', allRoles, asyncHandler(async (req, res) => {
  const trans = await cancelHandoff({
    transmissionId: req.params.id,
    actorOfficeId: getUserOfficeId(req),
    isApproval: isApprovalRole(req),
    eventFor: (item) => createTimelineEvent(req, 'transmission_cancelled', 'Transmission cancelled',
      'Delivery to this office was cancelled; other office deliveries are retained', item.fromOfficeId, item.id),
  });
  await runSideEffect(() => Notification.deleteMany({ referenceId: trans.id }));
  await runSideEffect(() => createLogEntry(req, 'transmission_deleted', `Deleted transmission ${trans.id}`, trans.id));
  broadcastDataInvalidate(['transmissions', 'documents', 'logs', 'notifications']);
  res.json({ success: true });
}));

module.exports = router;
