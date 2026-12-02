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
const cleanOffice = name => String(name || '')
  .replace(/https?:\/\/\S+/gi, '')
  .replace(/[^\x20-\x7E]/g, '')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, 60);
const formatToOffices = names => {
  const unique = [...new Set((names || []).map(cleanOffice).filter(Boolean))];
  if (!unique.length) return '';
  if (unique.length === 1) return unique[0];
  if (unique.length === 2) return `${unique[0]} and ${unique[1]}`;
  return `${unique[0]} and ${unique.length - 1} other offices`;
};
const fitSms = text => (text.length <= 160 ? text : `${text.slice(0, 157).trimEnd()}...`);
const officeTemplates = {
  document_received: o => `Your document was registered at ${o}.`,
  document_scanned: o => `Your document was scanned and registered at ${o}.`,
  document_approved: o => `Your document was approved by ${o}.`,
  document_rejected: o => `Your document was rejected by ${o}. Please contact Reception.`,
  document_resubmitted: o => `Your document was resubmitted for review by ${o}.`,
  transmission_received: o => `${o} confirmed receipt of your document.`,
  document_for_signing: o => `Your document was marked for signing at ${o}.`,
  document_for_signature: o => `Your document was marked for signing at ${o}.`,
  document_for_filing: o => `Your document was marked for filing at ${o}.`,
  document_signed: o => `Your document was signed by ${o}.`,
  document_acknowledged: o => `Your document was acknowledged by ${o}.`,
  complete_document: o => `Your document processing is complete at ${o}.`,
  returned_to_sender: o => `Your document was returned by ${o}. Please contact Reception.`,
  document_archived: o => `Your document was completed and archived by ${o}.`,
};
const buildSmsContent = (doc, eventType, context = {}) => {
  // Fixed ASCII templates omit private subject/remarks/names/URLs and fit one SMS.
  const tracking = String(doc.trackingNumber || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60);
  const prefix = `DigiPath ${tracking || 'document'}: `;
  const office = cleanOffice(context.officeName);
  if (eventType === 'document_routed') {
    const from = cleanOffice(context.fromOfficeName || context.officeName);
    const to = formatToOffices(context.toOfficeNames);
    if (to) {
      if (from && from !== to) {
        const withFrom = `${prefix}Your document was sent from ${from} to ${to}.`;
        if (withFrom.length <= 160) return withFrom;
      }
      return fitSms(`${prefix}Your document was sent to ${to}.`);
    }
    if (from) return fitSms(`${prefix}Your document was sent from ${from} to the selected offices.`);
  }
  const body = (office && officeTemplates[eventType]) ? officeTemplates[eventType](office) : (labels[eventType] || 'Your document has an update.');
  return fitSms(`${prefix}${body}`);
};
const documentSmsEvents = (row, created) => {
  const doc = row.get({ plain: true });
  if (created) {
    if (doc.intakeStatus === 'Pending Review' && doc.timeline?.[0]?.action === 'hardware_scan') return [];
    const first = doc.timeline?.[0];
    const mapped = first?.action ? (aliases[first.action] || first.action) : '';
    const action = labels[mapped] ? mapped : 'document_received';
    const officeId = first?.officeId || doc.intakeOfficeId || doc.originOfficeId || doc.currentOfficeId;
    return [{ key: `registered:${doc.id}`, action, userId: first?.userId, ...(officeId ? { officeId } : {}) }];
  }
  const previousIds = new Set((row.previous('timeline') || []).map(event => event.id));
  const added = (doc.timeline || []).filter(event => event.id && !previousIds.has(event.id));
  const historyByTransId = new Map((doc.sendHistory || []).map(item => [item.transmissionId || item.id, item]));
  const events = added.map(event => ({
    key: event.id, action: aliases[event.action] || event.action, userId: event.userId,
    officeId: event.officeId || doc.currentOfficeId, referenceId: event.referenceId,
  })).filter(event => labels[event.action]);
  // One routing SMS per committed delivery batch, regardless of office count.
  const routedTargets = [...new Set(events
    .filter(event => event.action === 'document_routed')
    .map(event => historyByTransId.get(event.referenceId))
    .map(item => item?.toOfficeId || item?.recipientOfficeId)
    .filter(Boolean))];
  if (!routedTargets.length && doc.destinationOfficeId && events.some(event => event.action === 'document_routed')) {
    routedTargets.push(doc.destinationOfficeId);
  }
  let routed = false;
  const result = [];
  for (const event of events) {
    if (event.action === 'document_routed') {
      if (routed) continue;
      routed = true;
      result.push({
        key: event.key, action: event.action, userId: event.userId,
        ...(event.officeId ? { officeId: event.officeId } : {}),
        ...(routedTargets.length ? { toOfficeIds: routedTargets } : {}),
      });
    } else {
      result.push({
        key: event.key, action: event.action, userId: event.userId,
        ...(event.officeId ? { officeId: event.officeId } : {}),
      });
    }
  }
  if (!result.length && !added.length) {
    let action;
    if (row.changed('intakeStatus')) action = ({ Approved: 'document_approved', Rejected: 'document_rejected', 'Pending Review': 'document_resubmitted' })[doc.intakeStatus];
    if (!action && row.changed('status')) {
      const raw = `document_${String(doc.status).toLowerCase().replace(/ /g, '_')}`;
      action = aliases[raw] || raw;
    }
    if (labels[action]) {
      result.push({ key: randomUUID(), action, userId: 'system', ...(doc.currentOfficeId ? { officeId: doc.currentOfficeId } : {}) });
    }
  }
  return result;
};
const smsPreferenceFields = ['senderContact', 'notifySender', 'senderNotificationConsent', 'senderNotificationChannels'];
const installSmsDocumentHooks = ({ DocumentModel, SmsNotificationModel, OfficeModel, ready, onQueued = () => {} }) => {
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
      const officeNames = new Map();
      if (OfficeModel) {
        const officeIds = [...new Set(events.flatMap(event => [event.officeId, ...(event.toOfficeIds || [])]).filter(Boolean))];
        if (officeIds.length) {
          const { Op } = require('sequelize');
          const offices = await OfficeModel.findAll({
            where: { id: { [Op.in]: officeIds } },
            attributes: ['id', 'name'],
            transaction: options.transaction,
          });
          for (const item of offices) {
            const plainOffice = item.get ? item.get({ plain: true }) : item;
            if (plainOffice?.id && plainOffice?.name) officeNames.set(plainOffice.id, plainOffice.name);
          }
        }
      }
      const now = new Date();
      await SmsNotificationModel.bulkCreate(events.map(event => ({
        id: `SMS-${randomUUID()}`,
        eventKey: createHash('sha256').update(`${doc.id}:${event.key}:${event.action}`).digest('hex'),
        documentId: doc.id, trackingNumber: doc.trackingNumber, eventType: event.action,
        recipient,
        message: buildSmsContent(doc, event.action, {
          officeName: officeNames.get(event.officeId),
          fromOfficeName: officeNames.get(event.officeId),
          toOfficeNames: (event.toOfficeIds || []).map(id => officeNames.get(id)).filter(Boolean),
        }),
        subject: labels[event.action],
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
