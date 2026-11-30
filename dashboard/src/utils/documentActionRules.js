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

export const destinationReceiptPending = doc => doc.requiredDestinationOfficeId == null
  ? doc.routePlan?.length > 1
  : Boolean(doc.requiredDestinationOfficeId && !doc.destinationReceiptConfirmed);

export const canArchiveDocument = (doc, user) => (
  approvalRoles.includes(user?.role)
  && (doc?.intakeStatus || 'Approved') === 'Approved'
  && !destinationReceiptPending(doc)
  && !localReceiptPending(doc)
  && (!doc.mayorRequirement || !mayorDecisionPending(doc))
  && doc.status === 'Completed' && Boolean(doc.completedAt) && Boolean(doc.attachmentCount || doc.scannedImageUrl || doc.scannedFiles?.some(file => file?.url || file?.dataUrl))
  && !(doc?.sendHistory || []).some((event) => event.active)
  && !(doc?.sendQueue || []).some(Boolean)
);
