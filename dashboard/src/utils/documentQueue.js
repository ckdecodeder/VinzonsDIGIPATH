import { manilaDate } from './philippinesDateTime.js';
export { manilaDate } from './philippinesDateTime.js';
import { getWorkflowStatus } from './documentWorkflow.js';
import { canArchiveDocument, canTakeDocumentAction, destinationReceiptPending, getMayorRequirement, isUnregisteredHardwareScan, localReceiptPending, mayorDecisionPending } from './documentActionRules.js';

export const queueFilters = ['Needs your action', 'Newly received', 'Pending review', 'Urgent active', 'Pending receipt', 'Ready to archive'];

export function getDocumentNextAction(doc, user, transmissions = [], documentTypes = []) {
  const status = getWorkflowStatus(doc);
  if (!user?.officeId || !['Admin', 'Mayor', 'Receptionist', 'Office'].includes(user.role) || status === 'Archived') return '';
  if (transmissions.some(t => t.documentId === doc.id && t.toOfficeId === user.officeId && !t.receivedBy)) return 'Receive document';
  if (status === 'In Transit' || (doc.sendHistory || []).some(event => event.active)) return '';
  if (localReceiptPending(doc)) return doc.currentOfficeId === user.officeId ? 'Receive document' : '';
  if (canArchiveDocument(doc, user, documentTypes)) return 'Archive final copy';
  if (doc.currentOfficeId !== user.officeId) return '';
  if (['Rejected', 'Returned to Sender'].includes(doc.intakeStatus)) {
    if (transmissions.some(t => t.documentId === doc.id && !t.receivedBy)) return '';
    if (doc.currentOfficeId !== (doc.originOfficeId || doc.intakeOfficeId || doc.currentOfficeId)) return '';
    if (doc.intakeStatus === 'Rejected' && doc.documentDirection === 'Incoming') {
      return ['Admin', 'Receptionist'].includes(user.role) ? 'Return to sender' : '';
    }
    return ['Admin', 'Receptionist', 'Office'].includes(user.role) ? 'Correct and resubmit' : '';
  }
  if (status === 'Completed') return '';
  if (doc.intakeStatus === 'Pending Review') {
    if (isUnregisteredHardwareScan(doc)) return '';
    return doc.currentOfficeId === user.officeId && ['Admin', 'Mayor'].includes(user.role) && ['Received', 'For Signing', 'For Filing'].includes(status) ? 'Review intake' : '';
  }
  if (canTakeDocumentAction(doc, user)) {
    if (mayorDecisionPending(doc, documentTypes)) return getMayorRequirement(doc, documentTypes) === 'approval' ? 'Approve document' : 'Mark as signed';
    if (doc.requiredDestinationOfficeId && !doc.destinationReceiptConfirmed) return 'Send document';
    if (!doc.requiredDestinationOfficeId) return user.role === 'Admin' ? 'Review historical receipt' : 'Record an action';
    if (doc.mayorRequirement) return !(doc.sendQueue || []).some(Boolean) ? 'Complete processing' : 'Send document';
    if (['Received', 'For Signing'].includes(status)) return 'Sign or acknowledge';
    if (['For Filing', 'Signed'].includes(status)) return 'Acknowledge document';
    return 'Complete processing';
  }
  if ((doc.intakeStatus || 'Approved') !== 'Approved' || !['Received', 'For Signing', 'For Filing', 'Signed', 'Acknowledged'].includes(status)
    || transmissions.some(t => t.documentId === doc.id && !t.receivedBy) || (doc.sendHistory || []).some(event => event.active)) return '';
  if (mayorDecisionPending(doc, documentTypes)) return '';
  if (!destinationReceiptPending(doc) && !(doc.sendQueue || []).some(Boolean)) return 'Complete processing';
  if (user.role === 'Office' && !['Signed', 'Acknowledged'].includes(status)) return 'Send document';
  return user.role === 'Receptionist' && !(doc.sendQueue || []).some(Boolean) ? 'Send document' : '';
}

export function matchesQueue(doc, filter, user, transmissions = [], documentTypes = []) {
  const status = getWorkflowStatus(doc);
  if (filter === 'All') return true;
  if (!queueFilters.includes(filter)) return status === filter;
  const nextAction = getDocumentNextAction(doc, user, transmissions, documentTypes);
  if (filter === 'Ready to archive') return nextAction === 'Archive final copy';
  if (filter === 'Pending receipt') return nextAction === 'Receive document';
  if (filter === 'Newly received') return Boolean(nextAction) && status === 'Received' && (doc.intakeStatus || 'Approved') === 'Approved';
  if (filter === 'Pending review') return Boolean(nextAction) && doc.intakeStatus === 'Pending Review';
  if (filter === 'Urgent active') return Boolean(nextAction) && doc.priorityLevel === 'urgent' && status !== 'Completed';
  return Boolean(nextAction);
}

export function matchesReceptionQueue(doc, filter, { mayorsOfficeId, transmissions = [], now = new Date() } = {}) {
  if (doc.documentDirection !== 'Incoming') return false;
  const status = getWorkflowStatus(doc);
  if (filter === 'Received Today') return Boolean(doc.dateReceived || doc.createdAt) && manilaDate(doc.dateReceived || doc.createdAt) === manilaDate(now);
  if (filter === 'Sent to Mayor') return Boolean(mayorsOfficeId) && (
    doc.currentOfficeId === mayorsOfficeId || (status === 'In Transit' && doc.destinationOfficeId === mayorsOfficeId)
    || (doc.sendHistory || []).some(event => event.recipientOfficeId === mayorsOfficeId)
    || transmissions.some(item => item.documentId === doc.id && item.toOfficeId === mayorsOfficeId)
  );
  if (filter === 'Pending') return !['Completed', 'Archived', 'Returned to Sender'].includes(status)
    && doc.intakeStatus !== 'Returned to Sender';
  return true;
}
