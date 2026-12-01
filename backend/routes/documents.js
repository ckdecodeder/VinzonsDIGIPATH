const { manilaDate, validDate, municipalTimestampRange } = require('../utils/municipalDate');
const express = require('express');
const router = express.Router();
const { Document, Transmission, Archive, DeviceEvent, Command, Notification, Office, DocumentType } = require('../models');
const { protect, allowRoles } = require('../middleware/auth');
const {
  asyncHandler,
  createHttpError,
  requireFields,
  createLogEntry,
  generateId,
  generateTrackingNumber,
  notifyApprovalUsers,
  createNotification,
  appendDocumentTimeline,
  createTimelineEvent,
  normalizeWorkflowStatus,
  normalizeText,
  isApprovalRole,
  getUserOfficeId,
} = require('../utils/helpers');
const { broadcastDataInvalidate } = require('../utils/realtime');
const { getScopedDocumentQueryWithTransmissions, getScopedDocumentReadQuery } = require('../utils/documentScope');
const { persistAttachments, getScannerPages, maxAttachmentsPerDocument } = require('../utils/attachments');
const { validateSmsPreferences, smsPreferenceFields } = require('../utils/sms');
const { parsePagination, contains, andFilters, readCollectionBatch, documentSummaryAttributes } = require('../utils/listing');
const {
  buildInitialOfficeRoute,
  destinationReceiptProblem,
  normalizePriorityLevel,
  effectiveMayorRequirement,
  localReceiptPending,
  resolveMayorRequirement,
  typeMayorRequirement,
  buildResubmissionUpdates,
} = require('../utils/documentRouting');
const { sendHandoffs } = require('../utils/documentHandoffs');
const { withModelTransaction } = require('../utils/transactionContext');
const { snapshotGuard, assertCurrentCustody } = require('../utils/workflowGuard');
const { workflowOperation } = require('../utils/workflowOperation');
const { verifyRetainedArchiveCopies } = require('../utils/archiveWorkflow');
const { findMayorsOfficeId: resolveMayorsOfficeId } = require('../utils/userRoles');

const adminOnly = allowRoles('Admin');
const allRoles = allowRoles('Admin', 'Mayor', 'Receptionist', 'Office');
const approvalRoles = allowRoles('Admin', 'Mayor');
const scannerRoles = allowRoles('Admin', 'Receptionist');
const documentCreateRoles = allowRoles('Admin', 'Receptionist', 'Office');
const sendRoles = allRoles;

const updateOptions = { new: true, runValidators: true };
const intakeStatuses = ['Pending Review', 'Approved', 'Rejected', 'Returned to Sender'];
const registrationStatuses = ['Received', 'For Signing', 'For Filing'];
const transmittableStatuses = ['Received', 'For Signing', 'For Filing', 'Signed', 'Acknowledged'];

const storedWorkflowStatuses = ['Received', 'In Transit', 'Processing', 'For Signature', 'For Signing', 'For Filing', 'Signed', 'Acknowledged', 'Completed', 'Archived', 'Returned to Sender'];

const runPostSaveSideEffects = async (label, fn) => {
  try {
    await fn();
  } catch (err) {
    console.error(`Post-save side effect failed (${label}):`, err.message);
  }
};

const findMayorsOfficeId = async (directory) => {
  const offices = directory || await Office.find({}).lean();
  return resolveMayorsOfficeId(offices);
};

const getOfficeLabel = async (officeId) => {
  const office = await Office.findOne({ id: officeId }).lean();
  return office?.name || officeId || 'Unknown office';
};

const mayorRequirementFor = doc => resolveMayorRequirement(doc, id => DocumentType.findOne({ id }).lean());

const mayorDecisionUpdates = async (doc, decision) => {
  const requirement = await mayorRequirementFor(doc);
  if (decision === 'signature' && requirement === 'direct' && !doc.mayorRequirement) return { status: 'Signed' };
  if (requirement !== decision) {
    throw createHttpError(requirement === 'signature' ? 'This document requires a Mayor signature.' : 'This document does not require this Mayor decision.', 409);
  }
  if (doc.currentOfficeId !== await findMayorsOfficeId()) throw createHttpError('Mayor office custody is required for this decision.', 409);
  if (localReceiptPending(doc)) throw createHttpError('Confirm receipt before recording the Mayor decision.', 409);
  if (doc.mayorApprovalCleared) throw createHttpError('The required Mayor decision is already recorded.', 409);
  return decision === 'signature' ? { status: 'Signed', mayorApprovalCleared: true } : { mayorApprovalCleared: true };
};

const startDocumentHandoff = async (req, doc, toOfficeIds, transmissionType = 'Internal', deferredEffects = null, officeId, { skipSms = false } = {}) => {
  const offices = await Office.find({}).lean();
  const knownOfficeIds = new Set((offices || []).map((office) => office.id));
  const invalidOfficeIds = toOfficeIds.filter((id) => !knownOfficeIds.has(id));
  if (invalidOfficeIds.length) {
    const err = new Error(`Unknown office id(s): ${invalidOfficeIds.join(', ')}`);
    err.status = 400;
    throw err;
  }
  const requiresMayorApproval = (await mayorRequirementFor(doc)) !== 'direct';
  const mayorsOfficeId = await findMayorsOfficeId(offices);
  const sentAt = new Date().toISOString();
  const fromOffice = await getOfficeLabel(doc.currentOfficeId || doc.originOfficeId);
  const officeLabels = new Map(offices.map((office) => [office.id, office.name]));
  const result = await sendHandoffs({
    documentId: doc.id,
    fromOfficeId: doc.currentOfficeId,
    officeId,
    toOfficeIds,
    sentBy: req.user.id,
    sentAt,
    transmissionType,
    requiresMayorApproval,
    mayorsOfficeId,
    skipSms,
    eventFor: (transmission) => createTimelineEvent(req, 'document_routed', 'Sent to office',
      `Sent from ${fromOffice} to ${officeLabels.get(transmission.toOfficeId) || transmission.toOfficeId}`,
      transmission.fromOfficeId, transmission.id),
  });
  const effects = async () => {
    for (const transmission of result.transmissions) {
      const toOffice = officeLabels.get(transmission.toOfficeId) || transmission.toOfficeId;
      await runPostSaveSideEffects('transmission_log', () =>
        createLogEntry(req, 'transmission_created', `Routed "${doc.subject}" from ${fromOffice} to ${toOffice}`, transmission.id));
      await runPostSaveSideEffects('transmission_notify', () => createNotification({
        officeId: transmission.toOfficeId,
        title: 'Incoming document route',
        message: `${doc.trackingNumber} was routed from ${fromOffice}.`,
        type: doc.priorityLevel === 'urgent' ? 'danger' : 'warning',
        referenceType: 'transmission',
        referenceId: transmission.id,
        page: 'transmissions',
      }));
    }
    broadcastDataInvalidate(['transmissions', 'documents', 'logs', 'notifications']);
  };
  if (deferredEffects) deferredEffects.push(effects); else await effects();
  return result;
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

const assertValidDocumentUpdate = (req, existingDoc, updates) => {
  if (updates.status && !storedWorkflowStatuses.includes(updates.status)) {
    const err = new Error(`Invalid document status: ${updates.status}`);
    err.status = 400;
    throw err;
  }

  if (updates.intakeStatus && !intakeStatuses.includes(updates.intakeStatus)) {
    const err = new Error(`Invalid intake status: ${updates.intakeStatus}`);
    err.status = 400;
    throw err;
  }

  if (existingDoc.status === 'Archived') {
    const err = new Error('Archived documents are final. Restore or create a correction record instead of editing the archived document.');
    err.status = 403;
    throw err;
  }

  if (req.user?.role !== 'Admin' && existingDoc.status === 'In Transit') {
    throw createHttpError('Documents in transit cannot be edited until receipt is confirmed', 403);
  }

  const comparable = (value) => value === undefined || value === null ? '' : value;

  if (updates.dateReceived !== undefined && comparable(updates.dateReceived) !== comparable(existingDoc.dateReceived)) {
    // Allow correcting date while the hardware scan is still being registered.
    if ((existingDoc.intakeStatus || 'Approved') !== 'Pending Review') {
      const err = new Error('Date received is locked after registration');
      err.status = 400;
      throw err;
    }
  }

  if (req.user?.role !== 'Admin' && existingDoc.currentOfficeId !== getUserOfficeId(req)) {
    const err = new Error('Only the current holding office or an Admin can edit this document');
    err.status = 403;
    throw err;
  }

  if (updates.intakeStatus && updates.intakeStatus !== existingDoc.intakeStatus) {
    throw createHttpError('Use the registration or review action to change intake status.', isApprovalRole(req) ? 400 : 403);
  }

  const changedVerificationField = ['verifiedBy', 'verifiedAt', 'rejectionReason'].some(field =>
    updates[field] !== undefined && comparable(updates[field]) !== comparable(existingDoc[field])
  );
  if (changedVerificationField) {
    const err = new Error('Use the approval/rejection action to change document verification details');
    err.status = isApprovalRole(req) ? 400 : 403;
    throw err;
  }

  if (
    updates.mayorApprovalCleared !== undefined
    && Boolean(updates.mayorApprovalCleared) !== Boolean(existingDoc.mayorApprovalCleared)
  ) {
    const err = new Error('Use the authorized Mayor signing action to update the Mayor approval gate');
    err.status = isApprovalRole(req) ? 400 : 403;
    throw err;
  }

  if (updates.status && updates.status !== existingDoc.status && !isApprovalRole(req)) {
    const err = new Error('Only approval users can change document workflow status');
    err.status = 403;
    throw err;
  }

  if (updates.status && updates.status !== existingDoc.status) {
    assertCurrentCustody(req, existingDoc);
    if (existingDoc.intakeStatus !== 'Approved') {
      const err = new Error('Document must be approved before its workflow status can change');
      err.status = 400;
      throw err;
    }

    const allowedTransitions = {
      'For Signing': ['Signed'],
      'For Signature': ['Signed'],
      'For Filing': ['Acknowledged'],
    };
    const nextStatuses = allowedTransitions[existingDoc.status] || [];
    if (!nextStatuses.includes(updates.status)) {
      const err = new Error(`Invalid workflow transition from ${existingDoc.status} to ${updates.status}. Use routing, receiving, signing, filing, and archiving actions in order.`);
      err.status = 400;
      throw err;
    }
  }
};

const normalizeDocumentPayload = async (req, body, { sourceOfficeId = getUserOfficeId(req) } = {}) => {
  validateSmsPreferences(body);
  const isOfficeUser = req.user?.role === 'Office';
  const offices = await Office.find({}).lean();
  const mayorsOfficeId = await findMayorsOfficeId(offices);
  const documentDirection = isOfficeUser
    ? 'Outgoing'
    : (!isApprovalRole(req)
      ? 'Incoming'
      : (body.documentDirection === 'Outgoing' ? 'Outgoing' : 'Incoming'));

  const originOfficeId = sourceOfficeId;
  const registeredDestination = normalizeText(body.destinationOfficeId);
  if (!offices.some(office => office.id === originOfficeId)) {
    throw createHttpError('Register this document from an assigned office.', 403);
  }
  if (typeof registeredDestination !== 'string' || !offices.some(office => office.id === registeredDestination)) {
    throw createHttpError('Select a valid destination office before registering.', 400);
  }
  const requestedMayorAction = isOfficeUser
    ? (body.requestedMayorAction ?? (registeredDestination === mayorsOfficeId ? '' : 'information'))
    : null;
  if (isOfficeUser && !['information', 'approval', 'signature'].includes(requestedMayorAction)) {
    throw createHttpError('Choose a valid Mayor requirement before sending.', 400);
  }
  const now = new Date().toISOString();

  // Document type is for outsiders only; internal office docs get a placeholder type.
  let documentTypeId = body.documentTypeId;
  if (isOfficeUser && !documentTypeId) {
    documentTypeId = 'DT-INTERNAL';
  }

  const docType = documentTypeId ? await DocumentType.findOne({ id: documentTypeId }).lean() : null;
  if (!docType && !(isOfficeUser && documentTypeId === 'DT-INTERNAL')) {
    throw createHttpError('Select a current document type before registering.', 400);
  }
  const mayorRequirement = effectiveMayorRequirement(typeMayorRequirement(docType), requestedMayorAction);
  if (!docType?.mayorRequirement && docType?.requiresMayorReception && mayorRequirement === 'direct' && registeredDestination !== mayorsOfficeId) {
    throw createHttpError('Ask an Admin to classify this document type as Direct, Approval required, or Signature required before registering it.', 409);
  }
  if (mayorRequirement !== 'direct' && !offices.some(office => office.id === mayorsOfficeId)) {
    throw createHttpError('The Mayor’s Office is unavailable for this required decision.', 409);
  }
  const sourceFiles = body.scannedFiles?.length ? body.scannedFiles : body.scannedImageUrl ? [{ name: 'scan', dataUrl: body.scannedImageUrl }] : [];
  const scannedFiles = await persistAttachments(req, sourceFiles);
  const initialRoute = buildInitialOfficeRoute({
    originOfficeId,
    destinationOfficeId: registeredDestination,
    mayorsOfficeId,
    mayorRequirement,
  });

  return {
    ...body,
    id: generateId('DOC'),
    requiredDestinationOfficeId: registeredDestination,
    destinationReceiptConfirmed: false,
    localReceiptRequired: initialRoute.localReceiptRequired,
    localReceiptConfirmed: false,
    mayorRequirement,
    requestedMayorAction,
    trackingNumber: body.trackingNumber || generateTrackingNumber(),
    documentDirection,
    status: initialRoute.status,
    intakeStatus: 'Approved',
    priorityLevel: normalizePriorityLevel(body.priorityLevel),
    dateReceived: body.dateReceived || manilaDate(now),
    createdAt: now,
    updatedAt: now,
    documentTypeId,
    documentTypeOther: normalizeText(body.documentTypeOther),
    originOfficeId,
    intakeOfficeId: documentDirection === 'Incoming' ? originOfficeId : '',
    originOfficeOther: normalizeText(body.originOfficeOther),
    currentOfficeId: originOfficeId,
    destinationOfficeId: initialRoute.localReceiptRequired ? originOfficeId : initialRoute.destinationOfficeId,
    destinationOfficeOther: normalizeText(body.destinationOfficeOther),
    rfidTag: '',
    lastDetectedOfficeId: '',
    lastDetectedAt: '',
    senderEmail: '',
    senderNotificationChannels: Array.isArray(body.senderNotificationChannels) ? body.senderNotificationChannels : [],
    notifySender: body.notifySender !== undefined ? Boolean(body.notifySender) : true,
    senderNotificationConsent: body.senderNotificationConsent !== undefined ? Boolean(body.senderNotificationConsent) : true,
    scannedFiles,
    scannedImageUrl: scannedFiles[0]?.url || scannedFiles[0]?.dataUrl || '',
    sendHistory: initialRoute.sendHistory,
    sendQueue: initialRoute.sendQueue,
    routePlan: initialRoute.routePlan,
    routeStep: initialRoute.routeStep,
    // Never trust client-provided approval state during registration.
    mayorApprovalCleared: false,
    verifiedBy: '', verifiedAt: '', rejectionReason: '', completedAt: '', archivedAt: '', timeline: [],
  };
};

router.use(protect);

// ================= SCANNER INTAKE =================
router.post('/scanner', scannerRoles, asyncHandler(async (req, res) => {
  const payload = req.body.document || req.body;
  requireFields(payload, ['subject', 'senderName']);

  const now = new Date().toISOString();

  const rawScannedFiles = payload.scannedFiles || (req.body.attachment ? [{
    id: req.body.attachment.id,
    name: req.body.attachment.name || 'scanner-capture',
    type: req.body.attachment.type,
    size: req.body.attachment.size,
    dataUrl: req.body.attachment.dataUrl,
    uploadedAt: req.body.attachment.uploadedAt || now,
    uploadedBy: req.user.id,
    source: req.body.attachment.source || 'scanner',
  }] : []);
  const documentPayload = await normalizeDocumentPayload(req, {
    ...payload,
    scannedFiles: rawScannedFiles,
  });

  const officeId = documentPayload.currentOfficeId;

  const doc = new Document({
    ...documentPayload,
    status: documentPayload.status,
    currentOfficeId: officeId,
    timeline: [
      {
        id: generateId('TL'),
        action: 'scanner_intake',
        label: 'Scanned and registered',
        details: `External document captured and registered at Reception: ${payload.subject}`,
        officeId,
        userId: req.user.id,
        referenceId: documentPayload.id,
        timestamp: now,
      },
    ],
  });
  const initialDestinations = (documentPayload.routePlan || []).slice(1, 2);
  let savedDoc = doc;
  let transmission = null;
  const deferred = [];
  await withModelTransaction(Document._Model, async () => {
    await doc.save();
    if (initialDestinations.length && !localReceiptPending(doc)) {
      const handoff = await startDocumentHandoff(req, doc, initialDestinations, 'External', deferred, undefined, { skipSms: true });
      savedDoc = handoff.document;
      transmission = handoff.transmission;
    }
  });
  for (const effect of deferred) await effect();

  let deviceEvent = null;
  if (req.body.deviceId) {
    try {
      deviceEvent = new DeviceEvent({
        id: generateId('EVT'),
        deviceId: req.body.deviceId,
        eventType: 'scan_completed',
        documentId: doc.id,
        officeId,
        details: `Dashboard capture saved ${doc.trackingNumber}`,
        recordedBy: req.user.id,
        timestamp: now,
      });
      await deviceEvent.save();
    } catch (err) {
      console.error('Device event save failed (non-fatal):', err.message);
    }
  }

  await runPostSaveSideEffects('scanner_log', () =>
    createLogEntry(req, 'document_scanned', `Scanned and registered at Reception: ${doc.subject}`, doc.id));
  broadcastDataInvalidate(['documents', 'logs', 'notifications', 'device']);
  res.status(201).json({ document: savedDoc, transmission, deviceEvent });
}));

// Finalize one already-captured physical intake and its first delivery together.
router.post('/:id/register-scan', scannerRoles, asyncHandler(async (req, res) => {
  const { scannerRegistration, ...fields } = req.body;
  requireFields(fields, ['subject', 'senderName', 'destinationOfficeId']);
  const { commandIds, originalPageIds, retake } = scannerRegistration || {};
  if (!Array.isArray(commandIds) || !commandIds.length || commandIds.length > maxAttachmentsPerDocument
      || !commandIds.every(id => typeof id === 'string' && id.length && id.length < 150)
      || new Set(commandIds).size !== commandIds.length || !Array.isArray(originalPageIds)
      || fields.scannedFiles?.length !== 1 || fields.scannedFiles[0].type !== 'application/pdf') {
    throw createHttpError('Complete and review the scan pages before registering.', 400);
  }
  const key = commandIds.at(-1);
  const deferred = [];
  let alreadyRegistered = false;
  let createdTransmission = false;
  const saved = await withModelTransaction(Document._Model, async () => {
    const doc = await Document.findOne({ id: req.params.id, ...(await getScopedDocumentQueryWithTransmissions(req)) }).forUpdate();
    if (!doc) throw createHttpError('Scan record not found.', 404);
    if ((doc.timeline || []).some(event => event.action === 'scanner_intake' && event.referenceId === key && event.userId === req.user.id)) {
      alreadyRegistered = true;
      return doc;
    }
    if (doc.intakeStatus !== 'Pending Review') throw createHttpError('This intake has already been registered.', 409);
    if (req.user.role !== 'Admin' && doc.currentOfficeId !== getUserOfficeId(req)) throw createHttpError('Only the intake office can register this scan.', 403);
    const originals = getScannerPages(doc.scannedFiles);
    if (originals.length !== originalPageIds.length || originals.some((page, index) => page.id !== originalPageIds[index])) {
      throw createHttpError('The saved pages changed. Reopen the intake before replacing them.', 409);
    }
    const commands = await Command.find({ id: { $in: commandIds }, command: 'SCAN', status: 'Executed', resultDocumentId: doc.id,
      requestedBy: req.user.id }).lean();
    if (commands.length !== commandIds.length || commands.some(command => !!command.payload?.retake !== !!retake)) {
      throw createHttpError('A capture in this batch has not been confirmed for this intake.', 409);
    }
    const byId = new Map(commands.map(command => [command.id, command]));
    const pages = retake ? commandIds.map(id => byId.get(id).payload.retakePage) : originals;
    if (pages.length !== commandIds.length || pages.some((page, i) => !page?.storagePath || page.id !== `SCANPAGE_${commandIds[i]}`)) throw createHttpError('The batch has an incomplete page.', 409);

    const registration = await normalizeDocumentPayload(req, fields, { sourceOfficeId: doc.currentOfficeId });
    const pdf = { ...registration.scannedFiles[0], pages };
    const otherFiles = (doc.scannedFiles || []).filter(file => !getScannerPages([file]).length);
    for (const field of ['subject', 'senderName', 'senderContact', 'senderEmail', 'documentTypeId', 'documentTypeOther',
      'documentDirection', 'originOfficeOther', 'destinationOfficeId', 'status', 'priorityLevel', 'dateReceived',
      'notifySender', 'senderNotificationConsent', 'senderNotificationChannels', 'remarks', 'scannedText', 'routePlan', 'routeStep',
      'requiredDestinationOfficeId', 'destinationReceiptConfirmed', 'mayorRequirement', 'localReceiptRequired', 'localReceiptConfirmed']) {
      if (registration[field] !== undefined) doc[field] = registration[field];
    }
    doc.scannedFiles = [pdf, ...otherFiles];
    doc.scannedImageUrl = pdf.url;
    doc.intakeStatus = 'Approved';
    doc.verifiedBy = req.user.id;
    doc.updatedAt = doc.verifiedAt = new Date().toISOString();
    doc.timeline = [...(doc.timeline || []), createTimelineEvent(req, 'scanner_intake', 'Registered',
      'Confirmed the scanned pages and intake details.', doc.currentOfficeId, key)];
    await doc.save();
    const firstDestination = doc.routePlan?.[1];
    if (firstDestination && !localReceiptPending(doc)) {
      createdTransmission = true;
      return (await startDocumentHandoff(req, doc, [firstDestination], 'External', deferred, undefined, { skipSms: true })).document;
    }
    return doc;
  });
  for (const effect of deferred) await effect();
  if (!alreadyRegistered) {
    await runPostSaveSideEffects('register_scan_log', () => createLogEntry(req, 'document_scanned', `Registered scanned document: ${saved.subject}`, saved.id));
    if (!createdTransmission) {
      await runPostSaveSideEffects('register_scan_notify', () => createNotification({
        officeId: saved.currentOfficeId,
        title: 'Document registered',
        message: `${saved.trackingNumber} was registered and is awaiting receipt at this office.`,
        type: 'info',
        referenceType: 'document',
        referenceId: saved.id,
        page: 'documents',
      }));
    }
  }
  broadcastDataInvalidate(['documents', 'transmissions', 'notifications', 'logs']);
  res.json(saved);
}));

// ================= DOCUMENTS =================
router.get('/', allRoles, asyncHandler(async (req, res) => {
  const { page, limit, offset } = parsePagination(req.query);
  const filters = {};
  for (const field of ['status', 'documentDirection', 'priorityLevel', 'documentTypeId', 'dateReceived']) {
    if (req.query[field] && req.query[field] !== 'All') filters[field] = String(req.query[field]);
  }
  if (validDate(req.query.dateReceived)) filters.dateReceived = municipalTimestampRange(req.query.dateReceived, req.query.dateReceived);
  if (req.query.search) filters.$or = ['subject', 'trackingNumber', 'senderName', 'originOfficeOther', 'destinationOfficeOther'].map((field) => ({ [field]: contains(req.query.search) }));
  const query = andFilters(getScopedDocumentReadQuery(req, Document._Model), filters);
  if (req.query.mode === 'complete') {
    const batch = await readCollectionBatch(Document, query, req.query, limit, documentSummaryAttributes);
    return res.json({ ...batch, items: batch.items.map(doc => ({ ...doc, _summary: true })) });
  }
  const [items, total] = await Promise.all([
    Document.find(query).withAttributes(documentSummaryAttributes).sort({ createdAt: 1, dateReceived: 1, id: 1 }).skip(offset).limit(limit).lean(),
    Document.countDocuments(query),
  ]);
  res.json({ items: items.map((doc) => ({ ...doc, _summary: true })), total, page, limit });
}));

router.get('/:id', allRoles, asyncHandler(async (req, res) => {
  const doc = await Document.findOne({ id: req.params.id, ...getScopedDocumentReadQuery(req, Document._Model) }).lean();
  if (!doc) return res.status(404).json({ message: 'Document not found' });
  res.json(doc);
}));

router.post('/', documentCreateRoles, asyncHandler(async (req, res) => {
  requireFields(req.body, ['subject', 'senderName']);
  const hasAttachment = Boolean(
    (Array.isArray(req.body.scannedFiles) && req.body.scannedFiles.length)
    || req.body.scannedImageUrl,
  );
  if (!hasAttachment) {
    return res.status(400).json({ message: 'A scanned file attachment is required' });
  }
  const documentPayload = await normalizeDocumentPayload(req, req.body);
  const doc = new Document({
    ...documentPayload,
    timeline: [
      createTimelineEvent(
        req,
        documentPayload.scannedFiles?.length ? 'document_scanned' : 'document_received',
        documentPayload.scannedFiles?.length ? 'Scanned and registered' : 'Registered',
        req.user?.role === 'Receptionist'
          ? `External document registered at Reception: ${documentPayload.subject}`
          : `Document registered: ${documentPayload.subject}`,
        req.user?.role === 'Office' ? documentPayload.originOfficeId : documentPayload.currentOfficeId,
        documentPayload.id,
      ),
    ],
  });
  let savedDoc = doc;
  let createdTransmission = null;
  const deferred = [];
  await withModelTransaction(Document._Model, async () => {
    await doc.save();
    const initialDestinations = documentPayload.routePlan.slice(1, 2);
    if (initialDestinations.length && !localReceiptPending(doc)) {
      const handoff = await startDocumentHandoff(req, doc, initialDestinations, 'Internal', deferred, undefined, { skipSms: true });
      savedDoc = handoff.document;
      createdTransmission = handoff.transmission;
    }
  });
  for (const effect of deferred) await effect();

  await runPostSaveSideEffects('create_log', () =>
    createLogEntry(req, 'document_received', `Registered document: ${doc.subject}`, doc.id));
  await runPostSaveSideEffects('create_notify', async () => {
    if (!createdTransmission) {
      await createNotification({
        officeId: doc.currentOfficeId,
        title: 'Document registered',
        message: `${doc.trackingNumber} was registered and is awaiting receipt at this office.`,
        type: 'info',
        referenceType: 'document',
        referenceId: doc.id,
        page: 'documents',
      });
    }
  });
  broadcastDataInvalidate(['documents', 'logs', 'notifications']);
  res.status(201).json(savedDoc);
}));

router.post('/:id/receive-local', allRoles, asyncHandler(async (req, res) => {
  if (req.body.confirmReceipt !== true) throw createHttpError('Confirm receipt before continuing.', 400);
  const scoped = await assertCanAccessDocument(req, req.params.id);
  let alreadyConfirmed = false;
  const received = await withModelTransaction(Document._Model, async () => {
    const doc = await Document.findOne({ id: scoped.id }).forUpdate();
    if (!doc) throw createHttpError('Document no longer exists.', 404);
    assertCurrentCustody(req, doc);
    if (doc.localReceiptRequired && doc.localReceiptConfirmed) {
      alreadyConfirmed = true;
      return doc;
    }
    if (!localReceiptPending(doc) || !registrationStatuses.includes(normalizeWorkflowStatus(doc.status))
        || !['Approved', 'Pending Review'].includes(doc.intakeStatus)) {
      throw createHttpError('This document is not awaiting receipt at its current office.', 409);
    }
    if (await Transmission.findOne({ documentId: doc.id, receivedBy: null }).lean()) {
      throw createHttpError('Confirm the pending delivery instead.', 409);
    }
    return appendDocumentTimeline(doc.id, createTimelineEvent(req, 'document_received_local', 'Received at office',
      'Confirmed receipt at the registering office.', doc.currentOfficeId, doc.id), {
      localReceiptConfirmed: true,
      ...(doc.currentOfficeId === doc.requiredDestinationOfficeId ? { destinationReceiptConfirmed: true } : {}),
    });
  });
  if (!alreadyConfirmed) {
    await runPostSaveSideEffects('receive_local_log', () => createLogEntry(req, 'document_received_local', `Received at office: ${received.subject}`, received.id));
    broadcastDataInvalidate(['documents', 'logs']);
  }
  res.json(received);
}));

router.put('/:id', allRoles, asyncHandler(async (req, res) => {
  const existingDoc = await assertCanAccessDocument(req, req.params.id);
  const existingPlain = existingDoc.toJSON();
  const smsChanged = smsPreferenceFields.some(key => (
    req.body[key] !== undefined && JSON.stringify(req.body[key] ?? null) !== JSON.stringify(existingPlain[key] ?? null)
  ));
  if (smsChanged) validateSmsPreferences({ ...existingPlain, ...req.body });
  if (req.body.documentTypeId !== undefined && req.body.documentTypeId !== existingDoc.documentTypeId) {
    const [currentType, nextType] = await Promise.all([
      existingDoc.documentTypeId
        ? DocumentType.findOne({ id: existingDoc.documentTypeId }).lean()
        : null,
      req.body.documentTypeId
        ? DocumentType.findOne({ id: req.body.documentTypeId }).lean()
        : null,
    ]);
    if (req.body.documentTypeId && !nextType) {
      return res.status(400).json({ message: 'Selected document type was not found.' });
    }
    if (!isApprovalRole(req) && [currentType, nextType].some(type => typeMayorRequirement(type) !== 'direct')) {
      return res.status(403).json({ message: 'Only an approval user can change a document type that affects Mayor approval' });
    }
  }
  const requestedUpdates = {
    ...req.body,
    ...(req.body.status ? { status: normalizeWorkflowStatus(req.body.status) } : {}),
  };
  assertValidDocumentUpdate(req, existingDoc, requestedUpdates);
  if (requestedUpdates.intakeStatus && !intakeStatuses.includes(requestedUpdates.intakeStatus)) {
    return res.status(400).json({ message: `Invalid intake status: ${requestedUpdates.intakeStatus}` });
  }

  const updates = { ...requestedUpdates };
  if (updates.id !== undefined && updates.id !== existingDoc.id) return res.status(400).json({ message: 'Document identity is immutable.' });
  if (updates.trackingNumber !== undefined && updates.trackingNumber !== existingDoc.trackingNumber) return res.status(400).json({ message: 'Tracking number is immutable.' });
  for (const field of ['id', 'trackingNumber', 'intakeOfficeId', 'createdAt', 'lastDetectedOfficeId', 'lastDetectedAt', 'rfidTag', 'scannedImageUrl', 'completedAt', 'archivedAt']) delete updates[field];
  delete updates._id;
  delete updates.__v;
  delete updates.timeline;
  for (const field of ['requestedMayorAction', 'requiredDestinationOfficeId', 'destinationReceiptConfirmed', 'mayorRequirement',
    'mayorApprovalCleared', 'localReceiptRequired', 'localReceiptConfirmed', 'sendHistory', 'sendQueue', 'routePlan',
    'routeStep', 'preTransitStatus', 'lastRoutedAt']) delete updates[field];
  if (updates.documentTypeId !== undefined && updates.documentTypeId !== existingDoc.documentTypeId
    && !existingDoc.mayorRequirement && (existingDoc.intakeStatus || 'Approved') !== 'Pending Review') {
    updates.mayorRequirement = await mayorRequirementFor(existingDoc);
  }
  // Only confirmed workflow receipts change the current office.
  delete updates.currentOfficeId;
  // While still in intake, allow From/To from the scanner form so the destined
  // office is stored (destination) without moving the physical current office.
  const canSetIntakeOffices = !existingDoc.mayorRequirement && (existingDoc.intakeStatus || 'Approved') === 'Pending Review';
  if (!canSetIntakeOffices) {
    delete updates.originOfficeId;
    delete updates.destinationOfficeId;
    delete updates.originOfficeOther;
    delete updates.destinationOfficeOther;
  }
  updates.updatedAt = new Date().toISOString();
  if (Array.isArray(updates.scannedFiles)) {
    if (updates.scannedFiles.length === 0) {
      return res.status(400).json({ message: 'A document must keep at least one scanned file attachment' });
    }
    updates.scannedFiles = await persistAttachments(req, updates.scannedFiles, { existingFiles: existingDoc.scannedFiles || [] });
    // Always derive cover URL from the remaining files (supports removals).
    updates.scannedImageUrl = updates.scannedFiles[0]?.url
      || updates.scannedFiles[0]?.dataUrl
      || '';
  }

  if (updates.status === 'Signed' && existingDoc.status !== 'Signed') {
    Object.assign(updates, await mayorDecisionUpdates(existingDoc, 'signature'));
  }
  if (updates.status === 'Acknowledged' && existingDoc.status !== 'Acknowledged'
      && (localReceiptPending(existingDoc) || (await mayorRequirementFor(existingDoc)) !== 'direct' && !existingDoc.mayorApprovalCleared)) {
    throw createHttpError('Confirm receipt and record any required Mayor decision before acknowledging.', 409);
  }
  const timelineEvents = [];
  if (updates.status && updates.status !== existingDoc.status) {
    const labels = {
      Received: 'Marked as received',
      'For Signing': 'Marked for signing',
      'For Signature': 'Marked for signing',
      'For Filing': 'Marked for filing',
      Signed: 'Signed',
      Acknowledged: 'Acknowledged',
      Archived: 'Archived',
    };
    timelineEvents.push(createTimelineEvent(
      req,
      `document_${updates.status.toLowerCase().replace(/\s+/g, '_')}`,
      labels[updates.status] || `Marked as ${updates.status}`,
      `${existingDoc.subject} is now ${updates.status}`,
      updates.currentOfficeId || existingDoc.currentOfficeId,
      existingDoc.id,
    ));
  }
  if (
    updates.intakeStatus === 'Approved'
    && existingDoc.intakeStatus === 'Pending Review'
  ) {
    const now = new Date().toISOString();
    updates.verifiedBy = req.user?.id || updates.verifiedBy;
    updates.verifiedAt = now;
    timelineEvents.push(createTimelineEvent(
      req,
      'document_approved',
      'Document registered',
      `${existingDoc.subject || updates.subject || 'Document'} confirmed and registered`,
      updates.currentOfficeId || existingDoc.currentOfficeId,
      existingDoc.id,
    ));
  }
  if (Array.isArray(updates.scannedFiles)) {
    const previousCount = (existingDoc.scannedFiles || []).length;
    const nextCount = updates.scannedFiles.length;
    if (nextCount > previousCount) {
      timelineEvents.push(createTimelineEvent(
        req,
        'document_attachment_added',
        'Scanned file attached',
        `Added scanned file to ${existingDoc.subject}`,
        updates.currentOfficeId || existingDoc.currentOfficeId,
        existingDoc.id,
      ));
    } else if (nextCount < previousCount) {
      timelineEvents.push(createTimelineEvent(
        req,
        'document_attachment_removed',
        'Scanned file removed',
        `Removed scanned file from ${existingDoc.subject}`,
        updates.currentOfficeId || existingDoc.currentOfficeId,
        existingDoc.id,
      ));
    }
  }

  const updateCommand = {
    $set: updates,
    ...(timelineEvents.length ? { $push: { timeline: { $each: timelineEvents } } } : {}),
  };
  // Recheck the state and permission under the same lock used by routing/receipt/archive.
  const doc = await Document.findOneAndUpdate({ id: req.params.id }, updateCommand, {
    ...updateOptions,
    validate: async current => {
      snapshotGuard(req, existingDoc)(current);
      assertValidDocumentUpdate(req, current, requestedUpdates);
      if (Array.isArray(updates.scannedFiles)) await verifyRetainedArchiveCopies(current, updates.scannedFiles);
    },
  });
  if (!doc) return res.status(404).json({ message: 'Document not found' });
  await runPostSaveSideEffects('update_log', () => createLogEntry(req, 'document_updated', `Updated document: ${doc.subject}`, doc.id));
  if (updates.status && updates.status !== existingDoc.status) {
    await runPostSaveSideEffects('update_office_notification', () => createNotification({
      officeId: doc.currentOfficeId,
      title: `Document ${doc.status.toLowerCase()}`,
      message: `${doc.trackingNumber} is now ${doc.status}.`,
      type: ['Signed', 'Acknowledged'].includes(doc.status) ? 'success' : 'info',
      referenceType: 'document',
      referenceId: doc.id,
      page: 'documents',
    }));
    if (['Signed', 'Acknowledged'].includes(doc.status)) {
      await runPostSaveSideEffects('update_approval_notification', () => notifyApprovalUsers({
        title: `Document ${doc.status.toLowerCase()}`,
        message: `${doc.trackingNumber} is ${doc.status.toLowerCase()} and is ready for the next workflow step.`,
        type: 'success',
        referenceType: 'document',
        referenceId: doc.id,
        page: 'documents',
      }));
    }
  }
  broadcastDataInvalidate(['documents', 'logs', 'notifications']);
  res.json(doc);
}));

router.post('/:id/verify', approvalRoles, asyncHandler(async (req, res) => {
  const { intakeStatus, rejectionReason } = req.body;
  if (!['Approved', 'Rejected'].includes(intakeStatus)) {
    return res.status(400).json({ message: 'intakeStatus must be Approved or Rejected' });
  }
  if (intakeStatus === 'Rejected' && !String(rejectionReason || '').trim()) {
    return res.status(400).json({ message: 'A rejection reason is required when rejecting a document' });
  }

  const doc = await assertCanAccessDocument(req, req.params.id);
  const operation = workflowOperation(req, doc, intakeStatus === 'Approved' ? 'document_approved' : 'document_rejected');
  if (operation.recorded) return res.json(doc);
  assertCurrentCustody(req, doc);
  if (doc.intakeStatus === 'Pending Review'
    && (doc.timeline || []).some(event => event.action === 'hardware_scan')
    && !(doc.timeline || []).some(event => event.action === 'scanner_intake')) {
    throw createHttpError('Register the captured document before recording a review decision.', 409);
  }
  if (doc.localReceiptRequired && !doc.localReceiptConfirmed) {
    throw createHttpError('Confirm receipt at this office before reviewing the document.', 409);
  }
  const currentStatus = normalizeWorkflowStatus(doc.status, doc.status);
  const rejecting = intakeStatus === 'Rejected';
  if (rejecting && doc.mayorRequirement
    && (doc.mayorRequirement === 'direct' || doc.mayorApprovalCleared || doc.currentOfficeId !== await findMayorsOfficeId())) {
    throw createHttpError('Only a document awaiting a Mayor decision can be rejected here.', 409);
  }
  const canReviewPending = doc.intakeStatus === 'Pending Review';
  const canRejectApproved = intakeStatus === 'Rejected'
    && doc.intakeStatus === 'Approved'
    && registrationStatuses.includes(currentStatus)
    && !['Signed', 'Acknowledged', 'Archived'].includes(currentStatus);

  if (!canReviewPending && !canRejectApproved) {
    return res.status(400).json({
      message: `Document cannot be ${intakeStatus.toLowerCase()} in its current state (${doc.intakeStatus} / ${doc.status}).`,
    });
  }
  if (!registrationStatuses.includes(currentStatus) && currentStatus !== 'Returned to Sender') {
    return res.status(400).json({ message: `Only Received, For Signing, or For Filing documents can be reviewed. Current status: ${doc.status}` });
  }

  const now = new Date().toISOString();
  const originOfficeId = doc.originOfficeId || doc.intakeOfficeId;
  if (rejecting && !originOfficeId) throw createHttpError('The originating office must be confirmed before this document can be returned.', 409);
  const nextOfficeId = rejecting ? originOfficeId : doc.currentOfficeId;

  const event = createTimelineEvent(
    req,
    intakeStatus === 'Approved' ? 'document_approved' : 'document_rejected',
    intakeStatus === 'Approved' ? 'Document approved' : 'Document rejected',
    intakeStatus === 'Approved'
      ? `${doc.subject} approved by Mayor`
      : String(rejectionReason).trim(),
    doc.currentOfficeId,
    doc.id,
  );

  const savedDoc = await withModelTransaction(Document._Model, async () => {
    const reviewed = await appendDocumentTimeline(doc.id, operation.event(event), {
      intakeStatus,
      verifiedBy: req.user.id,
      verifiedAt: now,
      rejectionReason: rejecting ? String(rejectionReason).trim() : '',
      ...(rejecting ? { mayorApprovalCleared: false, destinationReceiptConfirmed: false } : {}),
    }, { validate: operation.validate });
    if (!rejecting || nextOfficeId === reviewed.currentOfficeId) return reviewed;
    const result = await sendHandoffs({
      documentId: reviewed.id, fromOfficeId: reviewed.currentOfficeId, toOfficeIds: [nextOfficeId],
      officeId: getUserOfficeId(req), sentBy: req.user.id, sentAt: now, returnToOrigin: true,
      eventFor: item => createTimelineEvent(req, 'return_sent', 'Return sent to originating office',
        'Awaiting confirmation of the return.', item.fromOfficeId, item.id),
    });
    return result.document;
  });

  await runPostSaveSideEffects('verify_log', () => createLogEntry(
    req,
    intakeStatus === 'Approved' ? 'document_approved' : 'document_rejected',
    `${intakeStatus} document: ${doc.subject}`,
    doc.id,
  ));
  await runPostSaveSideEffects('verify_notify', () => createNotification({
    officeId: nextOfficeId,
    title: intakeStatus === 'Approved' ? 'Document approved' : 'Document rejected',
    message: intakeStatus === 'Approved'
      ? `${doc.trackingNumber} can continue Mayor document actions.`
      : `${doc.trackingNumber} was rejected. ${nextOfficeId === doc.currentOfficeId ? 'Record the correction before resubmitting.' : 'Confirm receipt from the originating office.'}`,
    type: intakeStatus === 'Approved' ? 'success' : 'danger',
    referenceType: 'document',
    referenceId: doc.id,
    page: 'documents',
  }));
  broadcastDataInvalidate(['documents', 'transmissions', 'logs', 'notifications']);
  res.json(savedDoc);
}));

router.post('/:id/resubmit', documentCreateRoles, asyncHandler(async (req, res) => {
  const doc = await assertCanAccessDocument(req, req.params.id);
  const correctionNote = typeof req.body?.correctionNote === 'string' ? req.body.correctionNote.trim() : '';
  if (!correctionNote) throw createHttpError('Describe what was corrected before resubmitting.', 400);
  const operation = workflowOperation(req, doc, 'document_resubmitted');
  if (operation.recorded) return res.json(doc);
  if (!['Rejected', 'Returned to Sender'].includes(doc.intakeStatus)) {
    return res.status(400).json({ message: 'Only rejected or returned documents can be resubmitted for review' });
  }
  const currentStatus = normalizeWorkflowStatus(doc.status, doc.status);
  if (!registrationStatuses.includes(currentStatus) && currentStatus !== 'Returned to Sender') {
    return res.status(400).json({ message: `Only Received, For Signing, or For Filing documents can be resubmitted for review. Current status: ${doc.status}` });
  }
  assertCurrentCustody(req, doc);
  if (doc.currentOfficeId !== (doc.originOfficeId || doc.intakeOfficeId)) {
    throw createHttpError('The originating office must confirm the return before resubmission.', 409);
  }
  if (doc.documentDirection === 'Incoming' && doc.intakeStatus !== 'Returned to Sender') {
    throw createHttpError('Record the return to the external sender before resubmission.', 409);
  }

  const reviewOffice = await findMayorsOfficeId();
  const deferred = [];
  const savedDoc = await withModelTransaction(Document._Model, async () => {
    const revised = await appendDocumentTimeline(
      doc.id,
      operation.event(createTimelineEvent(
        req,
        'document_resubmitted',
        'Resubmitted for review',
        correctionNote,
        doc.currentOfficeId,
        doc.id,
      )),
      {
        ...buildResubmissionUpdates(doc),
        ...(doc.currentOfficeId === reviewOffice ? { destinationOfficeId: doc.requiredDestinationOfficeId || reviewOffice } : {}),
        destinationReceiptConfirmed: false,
        localReceiptRequired: doc.currentOfficeId === reviewOffice,
        localReceiptConfirmed: false,
        completedAt: '',
      },
      { validate: operation.validate }
    );
    await createLogEntry(req, 'document_resubmitted', `Resubmitted document for review: ${doc.subject}`, doc.id);
    if (revised.currentOfficeId === reviewOffice) return revised;
    const handoff = await startDocumentHandoff(req, revised, [reviewOffice], 'Internal', deferred, undefined, { skipSms: true });
    return handoff.document;
  });
  for (const effect of deferred) await effect();

  await runPostSaveSideEffects('resubmit_notify', () => notifyApprovalUsers({
    title: 'Document resubmitted',
    message: `${doc.trackingNumber} was corrected and needs review again.`,
    type: 'warning',
    referenceType: 'document',
    referenceId: doc.id,
    page: 'documents',
  }));
  broadcastDataInvalidate(['documents', 'logs', 'notifications']);
  res.json(savedDoc);
}));

router.post('/:id/process-note', allRoles, asyncHandler(async (req, res) => {
  const rawAction = normalizeText(req.body.action || 'action_note');
  const actionAliases = {
    processing_note: 'action_note',
    signed: 'sign_document',
    document_signed: 'sign_document',
    mark_signed: 'sign_document',
    acknowledged: 'acknowledge_document',
    acknowledge: 'acknowledge_document',
    document_acknowledged: 'acknowledge_document',
  };
  const action = actionAliases[rawAction] || rawAction;
  const note = normalizeText(req.body.note || '');
  const labels = {
    action_note: 'Action note',
    approve_document: 'Approved by Mayor',
    sign_document: 'Signed',
    acknowledge_document: 'Acknowledged',
  };

  if (action === 'review_historical_receipt') {
    if (req.user.role !== 'Admin') throw createHttpError('Only an Admin can review historical receipts.', 403);
    if (!note) throw createHttpError('Describe the destination and receipt evidence.', 400);
    let alreadyRecorded = false;
    const saved = await withModelTransaction(Document._Model, async () => {
      const doc = await Document.findOne({ id: req.params.id }).forUpdate();
      if (!doc) throw createHttpError('Document not found.', 404);
      const operation = workflowOperation(req, doc, action);
      if (operation.recorded) {
        alreadyRecorded = true;
        return doc;
      }
      if (doc.requiredDestinationOfficeId || !doc.currentOfficeId
          || ![...transmittableStatuses, 'Completed'].includes(normalizeWorkflowStatus(doc.status))
          || (doc.intakeStatus || 'Approved') !== 'Approved') {
        throw createHttpError('This document is ineligible for historical receipt review.', 409);
      }
      const deliveries = await Transmission.find({ documentId: doc.id }).lean();
      const history = doc.sendHistory || [];
      const confirmed = deliveries.some(item => {
        const entry = history.find(event => event.id === item.id);
        return item.toOfficeId === doc.currentOfficeId && item.receivedBy && item.transmissionType !== 'Return'
          && (entry ? !entry.cancelledAt && (!entry.deliveryGroupId || entry.primary === true) : deliveries.length === 1);
      });
      const local = !deliveries.length && !history.length && (doc.routePlan || []).length <= 1
        && (!doc.routePlan?.length || doc.routePlan[0] === doc.currentOfficeId)
        && (!doc.destinationOfficeId || doc.destinationOfficeId === doc.currentOfficeId)
        && doc.currentOfficeId === doc.originOfficeId && doc.currentOfficeId === getUserOfficeId(req);
      if (deliveries.some(item => !item.receivedBy) || (!confirmed && !local)) {
        throw createHttpError('Confirm primary delivery at the intended receiving office before recording this review.', 409);
      }
      return appendDocumentTimeline(doc.id, operation.event(
        createTimelineEvent(req, action, 'Historical receipt reviewed', note, doc.currentOfficeId, doc.id),
      ), {
        requiredDestinationOfficeId: doc.currentOfficeId,
        destinationReceiptConfirmed: true,
        ...(local ? { localReceiptConfirmed: true } : {}),
      });
    });
    if (!alreadyRecorded) {
      await runPostSaveSideEffects('historical_review_log', () => createLogEntry(req, action, `Reviewed historical receipt: ${saved.subject}`, saved.id));
      broadcastDataInvalidate(['documents', 'logs']);
    }
    return res.json(saved);
  }

  if (action === 'complete_document') {
    const doc = await assertCanAccessDocument(req, req.params.id);
    const operation = workflowOperation(req, doc, action);
    if (operation.recorded) return res.json(doc);
    assertCurrentCustody(req, doc);
    const receiptProblem = destinationReceiptProblem(doc);
    if (receiptProblem) throw createHttpError(receiptProblem, 409);
    if (!transmittableStatuses.includes(normalizeWorkflowStatus(doc.status)) || (doc.intakeStatus || 'Approved') !== 'Approved'
      || (doc.sendQueue || []).some(Boolean) || (doc.sendHistory || []).some(event => event.active)
      || ((await mayorRequirementFor(doc)) !== 'direct' && !doc.mayorApprovalCleared)) {
      throw createHttpError('Finish required approvals and office handoffs before completing processing.', 409);
    }
    const deliveries = await Transmission.find({ documentId: doc.id }).lean();
    if (deliveries.some(item => !item.receivedBy)) throw createHttpError('An office receipt is still pending.', 409);
    const saved = await appendDocumentTimeline(
      doc.id,
      operation.event(createTimelineEvent(req, action, 'Processing completed',
        'Holding office confirmed no further routing is required.', doc.currentOfficeId, doc.id)),
      { status: 'Completed', completedAt: new Date().toISOString() },
      { validate: operation.validate },
    );
    await runPostSaveSideEffects('complete_log', () => createLogEntry(req, action, `Completed processing: ${saved.subject}`, saved.id));
    await runPostSaveSideEffects('complete_notify', () => notifyApprovalUsers({
      title: 'Document ready to archive',
      message: `${saved.trackingNumber} completed processing and is ready for digital archiving.`,
      type: 'success',
      referenceType: 'document',
      referenceId: saved.id,
      page: 'documents',
    }));
    broadcastDataInvalidate(['documents', 'logs', 'notifications']);
    return res.json(saved);
  }
  if (!isApprovalRole(req)) throw createHttpError('Approval role required for this action.', 403);
  if (!labels[action]) {
    return res.status(400).json({ message: 'Invalid document action' });
  }
  if (action === 'action_note' && !note) {
    return res.status(400).json({ message: 'A note is required for a document action note' });
  }

  const doc = await assertCanAccessDocument(req, req.params.id);
  const operation = workflowOperation(req, doc, action);
  if (operation.recorded) return res.json(doc);
  assertCurrentCustody(req, doc);
  const currentStatus = normalizeWorkflowStatus(doc.status, doc.status);
  if (currentStatus === 'Archived') {
    return res.status(400).json({ message: 'Archived documents can no longer be updated' });
  }
  if (currentStatus === 'In Transit') {
    return res.status(400).json({ message: 'Documents must be received by the destination office before actions can be recorded' });
  }
  if (doc.intakeStatus !== 'Approved') {
    return res.status(400).json({ message: 'Document must be approved before workflow actions can be applied' });
  }
  if (localReceiptPending(doc)) throw createHttpError('Confirm receipt before recording this action.', 409);
  if (!['Received', 'For Signing', 'For Signature', 'For Filing', 'Signed', 'Acknowledged'].includes(currentStatus)) {
    return res.status(400).json({ message: `Only received, for-signing, for-filing, signed, or acknowledged documents can be updated. Current status: ${doc.status}` });
  }

  const updates = {};
  if (action === 'sign_document') {
    if (!['Received', 'For Signing', 'For Signature'].includes(currentStatus)) {
      return res.status(400).json({ message: 'Only Received or For Signing documents can be marked Signed' });
    }
    Object.assign(updates, await mayorDecisionUpdates(doc, 'signature'));
  }
  if (action === 'approve_document') {
    Object.assign(updates, await mayorDecisionUpdates(doc, 'approval'));
  }
  if (action === 'acknowledge_document') {
    if ((await mayorRequirementFor(doc)) !== 'direct' && !doc.mayorApprovalCleared) throw createHttpError('Record the required Mayor decision first.', 409);
    if (!['Received', 'For Filing', 'For Signing', 'Signed'].includes(currentStatus)) {
      return res.status(400).json({ message: 'Only Received, For Filing, For Signing, or Signed documents can be acknowledged' });
    }
    updates.status = 'Acknowledged';
  }

  const savedDoc = await appendDocumentTimeline(
    doc.id,
    operation.event(createTimelineEvent(
      req,
      action,
      labels[action],
      note || `${doc.subject} ${labels[action].toLowerCase()}`,
      doc.currentOfficeId,
      doc.id,
    )),
    updates,
    { validate: operation.validate },
  );

  await runPostSaveSideEffects('process_log', () => createLogEntry(req, action, `${labels[action]}: ${doc.subject}`, doc.id));
  await runPostSaveSideEffects('process_notify', () => notifyApprovalUsers({
    title: labels[action],
    message: `${doc.trackingNumber}: ${note || labels[action]}`,
    type: ['sign_document', 'acknowledge_document'].includes(action) ? 'success' : 'info',
    referenceType: 'document',
    referenceId: doc.id,
    page: 'documents',
  }));

  if (['sign_document', 'acknowledge_document'].includes(action)) {
    await runPostSaveSideEffects('process_office_notify', () => createNotification({
      officeId: doc.currentOfficeId,
      title: action === 'sign_document' ? 'Document signed' : 'Document acknowledged',
      message: `${doc.trackingNumber} is ${updates.status.toLowerCase()} and ready for the next workflow step.`,
      type: 'success',
      referenceType: 'document',
      referenceId: doc.id,
      page: 'documents',
    }));
  }
  broadcastDataInvalidate(['documents', 'logs', 'notifications']);
  res.json(savedDoc);
}));

// Deliver to every selected office; first destination retains primary custody.
router.post('/:id/send', sendRoles, asyncHandler(async (req, res) => {
  const doc = await assertCanAccessDocument(req, req.params.id);
  assertCurrentCustody(req, doc);
  const toOfficeIds = [...new Set(
    (Array.isArray(req.body.toOfficeIds) ? req.body.toOfficeIds : [req.body.toOfficeId])
      .map((id) => normalizeText(id))
      .filter(Boolean),
  )];

  if (!toOfficeIds.length) {
    return res.status(400).json({ message: 'Select at least one destination office' });
  }
  if (doc.intakeStatus !== 'Approved') {
    return res.status(400).json({ message: 'Document must be approved before it can be sent' });
  }
  if (['Archived', 'Returned to Sender'].includes(doc.status) || doc.intakeStatus === 'Rejected') {
    return res.status(400).json({ message: 'This document can no longer be sent' });
  }
  if (toOfficeIds.includes(doc.currentOfficeId)) {
    return res.status(400).json({ message: 'Cannot send a document to its current office' });
  }

  const { document: savedDoc } = await startDocumentHandoff(req, doc, toOfficeIds, 'Internal', null, getUserOfficeId(req));
  res.json(savedDoc);
}));

// Receptionist returns a rejected external document to the citizen sender.
router.post('/:id/return-to-sender', allowRoles('Admin', 'Receptionist'), asyncHandler(async (req, res) => {
  const doc = await assertCanAccessDocument(req, req.params.id);
  if (doc.intakeStatus !== 'Rejected') {
    return res.status(400).json({ message: 'Only rejected documents can be returned to the sender' });
  }
  assertCurrentCustody(req, doc);
  if (doc.documentDirection !== 'Incoming' || doc.status === 'In Transit'
    || doc.currentOfficeId !== (doc.originOfficeId || doc.intakeOfficeId)) {
    throw createHttpError('Confirm the return at the originating office before releasing the document to the external sender.', 409);
  }

  const note = normalizeText(req.body.note) || 'Document returned to external sender';
  const savedDoc = await appendDocumentTimeline(
    doc.id,
    createTimelineEvent(
      req,
      'returned_to_sender',
      'Returned to sender',
      note,
      doc.currentOfficeId,
      doc.id,
    ),
    {
      intakeStatus: 'Returned to Sender',
      status: 'Returned to Sender',
      completedAt: '',
      destinationOfficeId: '',
      sendQueue: [],
    },
    { validate: snapshotGuard(req, doc, { custody: true }) },
  );

  await runPostSaveSideEffects('return_log', () =>
    createLogEntry(req, 'returned_to_sender', `Returned to sender: ${doc.subject}`, doc.id));
  broadcastDataInvalidate(['documents', 'logs', 'notifications']);
  res.json(savedDoc);
}));

router.delete('/:id', scannerRoles, asyncHandler(async (req, res) => {
  let doc;
  await withModelTransaction(Document._Model, async () => {
    doc = await Document.findOne({ id: req.params.id }).forUpdate();
    if (!doc) { const error = new Error('Document not found'); error.status = 404; throw error; }
    if (req.user.role === 'Receptionist') {
      const isOwnUnregisteredScan = doc.intakeStatus === 'Pending Review'
        && doc.currentOfficeId === getUserOfficeId(req)
        && (doc.timeline || []).some(event => event.action === 'hardware_scan')
        && !(doc.timeline || []).some(event => event.action === 'scanner_intake');
      if (!isOwnUnregisteredScan) {
        throw createHttpError('Receptionists can only discard unregistered scanner captures at their office.', 403);
      }
    }
    const [relatedTransmissions, relatedArchives, relatedEvents, relatedCommands] = await Promise.all([
      Transmission.find({ documentId: req.params.id }).select('id receivedBy').lean(),
      Archive.find({ documentId: req.params.id }).select('id').lean(),
      DeviceEvent.find({ documentId: req.params.id }).select('id').lean(),
      Command.find({ resultDocumentId: req.params.id }).select('id').lean(),
    ]);
    if (doc.status === 'Archived' || relatedArchives.length > 0) {
      throw createHttpError('Archived documents cannot be deleted.', 409);
    }
    if (normalizeWorkflowStatus(doc.status) === 'Completed'
      || Boolean(doc.localReceiptConfirmed)
      || Boolean(doc.destinationReceiptConfirmed)
      || relatedTransmissions.some((item) => Boolean(item.receivedBy))) {
      throw createHttpError('Documents with confirmed receipt or completed processing cannot be deleted.', 409);
    }
    const relatedReferenceIds = [
      req.params.id,
      ...relatedTransmissions.map((item) => item.id),
      ...relatedArchives.map((item) => item.id),
      ...relatedEvents.map((item) => item.id),
      ...relatedCommands.map((item) => item.id),
    ];

    await Document.findOneAndDelete({ id: req.params.id });
    await Promise.all([
      Transmission.deleteMany({ documentId: req.params.id }),
      Archive.deleteMany({ documentId: req.params.id }),
      DeviceEvent.deleteMany({ documentId: req.params.id }),
      Command.deleteMany({ resultDocumentId: req.params.id }),
      Notification.deleteMany({ referenceId: { $in: relatedReferenceIds } }),
    ]);
  });
  await runPostSaveSideEffects('delete_log', () => createLogEntry(req, 'document_deleted', `Deleted document and related workflow records: ${doc.subject}`, req.params.id));
  broadcastDataInvalidate(['documents', 'transmissions', 'archives', 'logs', 'notifications']);
  res.json({ success: true });
}));

module.exports = router;
