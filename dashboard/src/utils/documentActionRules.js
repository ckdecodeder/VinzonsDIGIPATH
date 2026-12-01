import { isOfficeDocumentSender } from './documentScope.js';

const completedStatuses = ['Signed', 'Acknowledged', 'Archived'];
const approvalRoles = ['Admin', 'Mayor'];

export function getMayorRequirement(doc, documentTypes = []) {
  if (doc.mayorRequirement) return doc.mayorRequirement;
  const type = documentTypes.find(item => item.id === doc.documentTypeId);
  const statuses = [statusOf(doc), statusOf({ status: doc.preTransitStatus })];
  if (doc.requestedMayorAction === 'signature' || type?.requiresMayorApproval || type?.mayorRequirement === 'signature'
    || statuses.includes('For Signing')) return 'signature';
  return type?.mayorRequirement === 'approval' || doc.requestedMayorAction === 'approval' ? 'approval' : 'direct';
}

export const localReceiptPending = doc => Boolean(doc.localReceiptRequired && !doc.localReceiptConfirmed);

export const mayorDecisionPending = (doc, documentTypes) => (
  ['approval', 'signature'].includes(getMayorRequirement(doc, documentTypes)) && !doc.mayorApprovalCleared
);

const statusOf = (doc) => {
  if (doc?.status === 'For Signature') return 'For Signing';
  if (doc?.status === 'Acknoweledged') return 'Acknowledged';
  return doc?.status || 'Received';
};

const hasApprovalCustody = (doc, user) => (
  approvalRoles.includes(user?.role)
  && Boolean(user?.officeId)
  && doc?.currentOfficeId === user.officeId
  && !localReceiptPending(doc)
  && (doc?.intakeStatus || 'Approved') === 'Approved'
);

export const isOfficeReadOnlyTracking = (doc, user, hasOutboundTransmission) => (
  isOfficeDocumentSender(doc, user, hasOutboundTransmission)
  && (doc.currentOfficeId !== user.officeId || statusOf(doc) === 'In Transit')
);

export const canTakeDocumentAction = (doc, user) => (
  hasApprovalCustody(doc, user)
  && ['Received', 'For Signing', 'For Filing', 'Signed', 'Acknowledged'].includes(statusOf(doc))
);

export const canSignDocument = (doc, user) => (
  canTakeDocumentAction(doc, user)
  && ['Received', 'For Signing'].includes(statusOf(doc))
);

export const canAcknowledgeDocument = (doc, user) => (
  canTakeDocumentAction(doc, user)
  && ['Received', 'For Filing', 'For Signing', 'Signed'].includes(statusOf(doc))
);

export const canRejectDocument = (doc, user) => (
  approvalRoles.includes(user?.role)
  && doc?.currentOfficeId === user?.officeId
  && !localReceiptPending(doc)
  && ['Approved', 'Pending Review'].includes(doc?.intakeStatus || 'Approved')
  && ['Received', 'For Signing', 'For Filing'].includes(statusOf(doc))
  && !completedStatuses.includes(statusOf(doc))
);

export const destinationReceiptPending = doc => !doc.requiredDestinationOfficeId || !doc.destinationReceiptConfirmed;

export const isUnregisteredHardwareScan = doc => Boolean(
  doc?.isUnregisteredHardwareScan
  || (doc?.intakeStatus === 'Pending Review'
    && (doc.timeline || []).some(event => event.action === 'hardware_scan')
    && !(doc.timeline || []).some(event => event.action === 'scanner_intake'))
);

export const canArchiveDocument = (doc, user, documentTypes = []) => (
  approvalRoles.includes(user?.role)
  && (doc?.intakeStatus || 'Approved') === 'Approved'
  && !destinationReceiptPending(doc)
  && !localReceiptPending(doc)
  && ((!doc.mayorRequirement && !documentTypes.length) || !mayorDecisionPending(doc, documentTypes))
  && doc.status === 'Completed' && Boolean(doc.completedAt) && Boolean(doc.attachmentCount || doc.scannedImageUrl || doc.scannedFiles?.some(file => file?.url || file?.dataUrl))
  && !(doc?.sendHistory || []).some((event) => event.active)
  && !(doc?.sendQueue || []).some(Boolean)
);

export const isInternalDocument = (doc, isOfficeUser = false) => Boolean(isOfficeUser || doc?.documentTypeId === 'DT-INTERNAL');

export const canManageDocumentAttachments = (doc, user) => {
  if (!doc || !user || statusOf(doc) === 'Archived') return false;
  if (user.role === 'Admin') return true;
  if (['Mayor', 'Receptionist', 'Office'].includes(user.role)) {
    return Boolean(user.officeId && doc.currentOfficeId === user.officeId && statusOf(doc) !== 'In Transit');
  }
  return false;
};

export const hasConfirmedReturn = (doc, user, transmissions = []) => Boolean(
  doc
  && user?.officeId
  && doc.currentOfficeId === (doc.originOfficeId || doc.intakeOfficeId)
  && doc.currentOfficeId === user.officeId
  && statusOf(doc) !== 'In Transit'
  && !(doc.sendHistory || []).some(event => event.active)
  && !transmissions.some(t => t.documentId === doc.id && !t.receivedBy)
);

export const canReturnToSender = (doc, user, transmissions = []) => Boolean(
  doc
  && doc.intakeStatus === 'Rejected'
  && doc.documentDirection === 'Incoming'
  && ['Admin', 'Receptionist'].includes(user?.role)
  && hasConfirmedReturn(doc, user, transmissions)
);

export const canDeleteDocument = (doc, user, transmissions = []) => Boolean(
  doc
  && (user?.role === 'Admin'
    || (user?.role === 'Receptionist' && isUnregisteredHardwareScan(doc) && Boolean(user.officeId) && doc.currentOfficeId === user.officeId))
  && !['Archived', 'Completed'].includes(statusOf(doc))
  && !doc.localReceiptConfirmed
  && !doc.destinationReceiptConfirmed
  && !transmissions.some(t => t.documentId === doc.id && Boolean(t.receivedBy))
  && !(doc.sendHistory || []).some(event => Boolean(event.receivedBy))
);
