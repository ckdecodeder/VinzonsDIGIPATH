const { createHash, randomUUID } = require('node:crypto');

const invalid = message => Object.assign(new Error(message), { status: 400 });
const normalizeSmsNumber = input => {
  let value = String(input || '').trim().replace(/[\s().-]/g, '');
  if (/^09\d{9}$/.test(value)) value = `+63${value.slice(1)}`;
  if (/^639\d{9}$/.test(value)) value = `+${value}`;
  if (!/^\+639\d{9}$/.test(value)) throw invalid('SMS requires a Philippine mobile number in 09 or +639 format.');
  return value;
};
const wantsSms = doc => doc.notifySender === true && doc.senderNotificationConsent === true
  && Array.isArray(doc.senderNotificationChannels) && doc.senderNotificationChannels.includes('sms');
const validateSmsPreferences = doc => {
  for (const key of ['notifySender', 'senderNotificationConsent']) {
    if (doc[key] !== undefined && doc[key] !== null && typeof doc[key] !== 'boolean') throw invalid(`${key} must be true or false.`);
  }
  if (doc.senderNotificationChannels !== undefined && (!Array.isArray(doc.senderNotificationChannels)
    || doc.senderNotificationChannels.some(value => !['sms', 'email'].includes(value)))) {
    throw invalid('Sender notification channels must be a list containing sms or email.');
  }
  if (wantsSms(doc) && String(doc.senderContact || '').trim()) doc.senderContact = normalizeSmsNumber(doc.senderContact);
  return doc;
};
const eligibleRecipient = doc => {
  if (!wantsSms(doc)) return null;
  try { return normalizeSmsNumber(doc.senderContact); } catch { return null; }
};
const labels = {
  document_received: 'Your document was registered.',
  document_scanned: 'Your document was scanned and registered.',
  document_approved: 'Your document was approved.',
  document_rejected: 'Your document was rejected. Please contact Reception.',
  document_resubmitted: 'Your document was resubmitted for review.',
  document_routed: 'Your document was sent to the selected offices.',
  transmission_received: 'An office confirmed receipt of your document.',
  document_for_signing: 'Your document was marked for signing.',
  document_for_signature: 'Your document was marked for signing.',
  document_for_filing: 'Your document was marked for filing.',
  document_signed: 'Your document was signed.',
  document_acknowledged: 'Your document was acknowledged.',
  complete_document: 'Your document processing is complete.',
  returned_to_sender: 'Your document was returned. Please contact Reception.',
  document_archived: 'Your document was completed and archived.',
};
const aliases = { document_sent: 'document_routed', sign_document: 'document_signed',
  approve_document: 'document_approved', acknowledge_document: 'document_acknowledged',
  document_received_local: 'transmission_received', ready_for_signing: 'document_for_signing',
  ready_for_signature: 'document_for_signing', ready_for_filing: 'document_for_filing',
  hardware_scan: 'document_scanned', scanner_intake: 'document_scanned',
  document_completed: 'complete_document', document_returned_to_sender: 'returned_to_sender' };
const buildSmsContent = (doc, eventType) => {
  // Fixed ASCII templates omit private subject/remarks/names/URLs and fit one SMS.
  const tracking = String(doc.trackingNumber || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60);
  return `DigiPath ${tracking || 'document'}: ${labels[eventType] || 'Your document has an update.'}`.slice(0, 160);
};
const documentSmsEvents = (row, created) => {
  const doc = row.get({ plain: true });
  if (created) {
    if (doc.intakeStatus === 'Pending Review' && doc.timeline?.[0]?.action === 'hardware_scan') return [];
    const first = doc.timeline?.[0];
    const mapped = first?.action ? (aliases[first.action] || first.action) : '';
    const action = labels[mapped] ? mapped : 'document_received';
    return [{ key: `registered:${doc.id}`, action, userId: first?.userId }];
  }
  const previousIds = new Set((row.previous('timeline') || []).map(event => event.id));
  const added = (doc.timeline || []).filter(event => event.id && !previousIds.has(event.id));
  const events = added.map(event => ({ key: event.id, action: aliases[event.action] || event.action, userId: event.userId }))
    .filter(event => labels[event.action]);
  // One routing SMS per committed delivery batch, regardless of office count.
  let routed = false;
  const result = events.filter(event => event.action !== 'document_routed' || (!routed && (routed = true)));
  if (!result.length && !added.length) {
    let action;
    if (row.changed('intakeStatus')) action = ({ Approved: 'document_approved', Rejected: 'document_rejected', 'Pending Review': 'document_resubmitted' })[doc.intakeStatus];
    if (!action && row.changed('status')) {
      const raw = `document_${String(doc.status).toLowerCase().replace(/ /g, '_')}`;
      action = aliases[raw] || raw;
    }
    if (labels[action]) result.push({ key: randomUUID(), action, userId: 'system' });
  }
  return result;
};
const smsPreferenceFields = ['senderContact', 'notifySender', 'senderNotificationConsent', 'senderNotificationChannels'];
const installSmsDocumentHooks = ({ DocumentModel, SmsNotificationModel, ready, onQueued = () => {} }) => {
  const record = async (row, options, created) => {
    const doc = row.get({ plain: true });
    const recipient = eligibleRecipient(doc);
    const events = recipient && !options.skipSms ? documentSmsEvents(row, created) : [];
    const previousDoc = !created ? Object.fromEntries(smsPreferenceFields.map(key => [key, row.changed(key) ? row.previous(key) : doc[key]])) : null;
    const recipientChanged = !created && smsPreferenceFields.some(key => row.changed(key)) && eligibleRecipient(previousDoc) !== recipient;
    if (!events.length && !recipientChanged) return;
    if (!options.transaction) throw new Error('Document SMS events require a database transaction.');
    if (recipientChanged) {
      const { Op } = require('sequelize');
      await SmsNotificationModel.update({ status: 'Cancelled', retryable: false, errorMessage: 'Contact or notification preferences changed.' }, {
        where: { documentId: doc.id, providerMessageId: null, status: { [Op.in]: ['Queued', 'Paused', 'Failed'] } }, transaction: options.transaction,
      });
    }
    if (events.length) {
      const now = new Date();
      await SmsNotificationModel.bulkCreate(events.map(event => ({
        id: `SMS-${randomUUID()}`,
        eventKey: createHash('sha256').update(`${doc.id}:${event.key}:${event.action}`).digest('hex'),
        documentId: doc.id, trackingNumber: doc.trackingNumber, eventType: event.action,
        recipient, message: buildSmsContent(doc, event.action), subject: labels[event.action],
        status: ready() ? 'Queued' : 'Paused', retryable: true, createdBy: event.userId || 'system',
        createdAt: now, expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
      })), { transaction: options.transaction, ignoreDuplicates: true });
    }
    options.transaction.afterCommit(() => {
      try { require('./realtime').broadcastDataInvalidate(['senderNotifications']); } catch { /* Reconnect/read refresh recovers missed invalidation. */ }
      if (events.length && ready()) {
        try { onQueued(); } catch { /* Worker fallback timer recovers missed wakeups. */ }
      }
    });
  };
  // Legacy records may carry non-PH contacts; only validate SMS fields on create or when those fields change.
  DocumentModel.addHook('beforeValidate', 'smsPreferences', row => {
    if (row.isNewRecord || smsPreferenceFields.some(key => row.changed(key))) validateSmsPreferences(row);
  });
  DocumentModel.addHook('afterCreate', 'smsOutbox', (row, options) => record(row, options, true));
  DocumentModel.addHook('afterUpdate', 'smsOutbox', (row, options) => record(row, options, false));
};
module.exports = { normalizeSmsNumber, wantsSms, validateSmsPreferences, eligibleRecipient, buildSmsContent, documentSmsEvents, installSmsDocumentHooks, smsPreferenceFields };
