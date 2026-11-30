const { manilaDate } = require('./municipalDate');
const { randomUUID } = require('node:crypto');

const normalizePriorityLevel = (value) => {
  const level = String(value || '').trim().toLowerCase();
  return ['urgent', 'high', 'normal', 'low'].includes(level) ? level : 'normal';
};

const getStatusAfterSend = (status) => (
  ['Signed', 'Acknowledged'].includes(status) ? status : 'Received'
);

const canSendDocument = ({ requiresMayorApproval, mayorApprovalCleared }) => (
  !requiresMayorApproval || Boolean(mayorApprovalCleared)
);

const mayorRequirements = ['direct', 'approval', 'signature'];
const typeMayorRequirement = (type) => type?.mayorRequirement || (type?.requiresMayorApproval ? 'signature' : 'direct');
const effectiveMayorRequirement = (typeRequirement, action) => {
  if (typeRequirement === 'signature' || action === 'signature') return 'signature';
  return typeRequirement === 'approval' || action === 'approval' ? 'approval' : 'direct';
};
const resolveMayorRequirement = async (doc, findType) => {
  if (doc.mayorRequirement) return doc.mayorRequirement;
  if (['For Signing', 'For Signature'].some(status => [doc.status, doc.preTransitStatus].includes(status))) return 'signature';
  return effectiveMayorRequirement(
    doc.documentTypeId ? typeMayorRequirement(await findType(doc.documentTypeId)) : 'direct',
    doc.requestedMayorAction,
  );
};
const localReceiptPending = doc => doc.localReceiptRequired && !doc.localReceiptConfirmed;

const destinationReceiptProblem = (doc) => {
  if (localReceiptPending(doc)) return 'Confirm receipt at this office before closing this document.';
  if (!doc.requiredDestinationOfficeId) {
    return 'Review the receiving office and receipt evidence for this historical document before closing it.';
  }
  if (doc.requiredDestinationOfficeId && !doc.destinationReceiptConfirmed) {
    return 'The registered receiving office must confirm primary receipt before closing this document.';
  }
  return '';
};

const canArchiveDocument = ({ status, completedAt, scannedFiles, scannedImageUrl, hasPendingTransmission, sendQueue }) => (
  status === 'Completed' && Boolean(completedAt)
  && Boolean(scannedImageUrl || scannedFiles?.some(file => file?.url || file?.dataUrl))
  && !hasPendingTransmission
  && !(Array.isArray(sendQueue) && sendQueue.some(Boolean))
);

const buildResubmissionUpdates = (doc = null) => {
  const currentStatus = doc?.status === 'For Signature' ? 'For Signing' : doc?.status;
  return {
    intakeStatus: doc?.mayorRequirement ? 'Approved' : 'Pending Review',
    verifiedBy: '',
    verifiedAt: '',
    rejectionReason: '',
    mayorApprovalCleared: false,
    ...(doc ? {
      status: doc.mayorRequirement === 'signature'
        ? 'For Signing'
        : (currentStatus === 'Returned to Sender' || !currentStatus ? 'Received' : currentStatus),
    } : {}),
  };
};

const buildInitialOfficeRoute = ({
  originOfficeId,
  destinationOfficeId,
  mayorsOfficeId,
  requiresMayorReception = false,
  requiresMayorApproval = false,
  mayorRequirement = requiresMayorApproval ? 'signature' : 'direct',
}) => {
  const hasDestination = Boolean(destinationOfficeId && destinationOfficeId !== originOfficeId);
  const needsDecision = mayorRequirement !== 'direct';
  const firstDestination = (requiresMayorReception || needsDecision) && mayorsOfficeId !== originOfficeId
    ? mayorsOfficeId
    : (hasDestination ? destinationOfficeId : '');
  const routeDestinations = [];
  if (firstDestination && firstDestination !== originOfficeId) routeDestinations.push(firstDestination);
  if (destinationOfficeId && firstDestination && destinationOfficeId !== firstDestination) routeDestinations.push(destinationOfficeId);
  const routePlan = [originOfficeId, ...routeDestinations];

  return {
    currentOfficeId: originOfficeId,
    destinationOfficeId: firstDestination || originOfficeId,
    status: mayorRequirement === 'signature' ? 'For Signing' : 'Received',
    localReceiptRequired: !firstDestination || (needsDecision && originOfficeId === mayorsOfficeId),
    routePlan,
    routeStep: 0,
    firstDestinationOfficeId: firstDestination,
    intakeOfficeId: originOfficeId,
    queuedOfficeIds: routeDestinations.slice(1),
    sendHistory: [],
    sendQueue: [],
  };
};

const buildSendTransition = ({
  document,
  toOfficeIds,
  sentBy,
  sentAt,
  transmissionType = 'Internal',
  transmissionDate,
  acknowledgementRemarks = '',
}) => {
  const fromOfficeId = document.currentOfficeId || document.originOfficeId || '';
  if (!fromOfficeId) {
    const err = new Error('The document has no recorded source office');
    err.status = 400;
    throw err;
  }
  const requestedOfficeIds = [...new Set((toOfficeIds || []).map((id) => String(id || '').trim()).filter((id) => id && id !== fromOfficeId))];
  const queuedOfficeIds = Array.isArray(document.sendQueue) ? document.sendQueue.filter((id) => id && id !== fromOfficeId) : [];
  const destinationOfficeIds = requestedOfficeIds.length ? requestedOfficeIds : [...new Set(queuedOfficeIds)];
  const firstOfficeId = destinationOfficeIds[0];
  if (!firstOfficeId) {
    const err = new Error('Select a destination office before sending');
    err.status = 400;
    throw err;
  }
  const existingRoutePlan = Array.isArray(document.routePlan) ? [...document.routePlan] : [];
  const sourceIndex = existingRoutePlan[document.routeStep] === fromOfficeId
    ? document.routeStep : existingRoutePlan.lastIndexOf(fromOfficeId);
  const routePlan = existingRoutePlan.length ? existingRoutePlan : [fromOfficeId];
  const currentRouteIndex = sourceIndex >= 0 ? sourceIndex : routePlan.length - 1;
  const plannedAfterSource = new Set(routePlan.slice(currentRouteIndex + 1));
  for (const officeId of destinationOfficeIds) {
    if (!plannedAfterSource.has(officeId)) routePlan.push(officeId);
  }

  const deliveryGroupId = randomUUID();
  const transmissions = destinationOfficeIds.map((toOfficeId) => ({
    id: `TRN-${randomUUID()}`,
    documentId: document.id,
    fromOfficeId,
    toOfficeId,
    sentBy,
    receivedBy: null,
    receivedAt: null,
    transmissionDate: transmissionDate || manilaDate(sentAt),
    transmissionType,
    acknowledgementRemarks,
    createdAt: sentAt,
    updatedAt: sentAt,
  }));
  const sendHistoryEntries = transmissions.map((transmission, index) => ({
    id: transmission.id,
    transmissionId: transmission.id,
    deliveryGroupId,
    primary: index === 0,
    recipientOfficeId: transmission.toOfficeId,
    fromOfficeId,
    toOfficeId: transmission.toOfficeId,
    sentBy,
    sentAt,
    order: (document.sendHistory || []).length + index + 1,
    active: true,
  }));

  return {
    transmissions,
    transmission: transmissions[0],
    documentUpdates: {
      status: 'In Transit',
      preTransitStatus: document.status || 'Received',
      currentOfficeId: fromOfficeId,
      destinationOfficeId: firstOfficeId,
      lastRoutedAt: sentAt,
      routePlan,
      routeStep: currentRouteIndex,
      // Only recipients of the latest delivery retain copy access. Older events remain auditable.
      sendHistory: [...(document.sendHistory || []).map((event) => ({ ...event, recipientOfficeId: '' })), ...sendHistoryEntries],
      sendQueue: [],
      updatedAt: sentAt,
    },
  };
};

const buildReceiveTransition = ({
  document,
  toOfficeId,
  transmissionId,
  receivedBy,
  receivedAt = new Date().toISOString(),
}) => {
  const routePlan = Array.isArray(document.routePlan) ? document.routePlan : [];
  const destinationIndex = routePlan.indexOf(toOfficeId, (Number(document.routeStep) || 0) + 1);
  const nextRouteStep = destinationIndex >= 0
    ? destinationIndex
    : Math.min((Number(document.routeStep) || 0) + 1, Math.max(routePlan.length - 1, 0));
  const sendHistory = (document.sendHistory || []).map((event) => (
    event.transmissionId === transmissionId || event.id === transmissionId
      ? { ...event, active: false, receivedBy, receivedAt }
      : event
  ));

  const receipt = sendHistory.find((event) => event.transmissionId === transmissionId || event.id === transmissionId);
  if (receipt?.deliveryGroupId && !receipt.primary) {
    // Copy recipients acknowledge independently; the primary destination owns custody.
    return { sendHistory, updatedAt: receivedAt };
  }

  return {
    status: document.preTransitStatus || 'Received',
    ...(toOfficeId === document.requiredDestinationOfficeId ? { destinationReceiptConfirmed: true } : {}),
    preTransitStatus: '',
    currentOfficeId: toOfficeId,
    destinationOfficeId: toOfficeId,
    routeStep: nextRouteStep,
    sendHistory,
    updatedAt: receivedAt,
  };
};

module.exports = {
  destinationReceiptProblem,
  mayorRequirements,
  typeMayorRequirement,
  effectiveMayorRequirement,
  resolveMayorRequirement,
  localReceiptPending,
  buildInitialOfficeRoute,
  normalizePriorityLevel,
  getStatusAfterSend,
  canSendDocument,
  canArchiveDocument,
  buildResubmissionUpdates,
  buildSendTransition,
  buildReceiveTransition,
};
