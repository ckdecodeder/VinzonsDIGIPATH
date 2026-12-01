const PH_MOBILE_RE = /^(?:09|\+?639)\d{9}$/;
const SMS_CONTACT_ERROR = 'Enter a Philippine mobile number in 09XXXXXXXXX or +639XXXXXXXXX format.';

export const validateSmsContact = (contact, notifySender) => {
  const raw = String(contact || '').trim();
  if (!notifySender || !raw) return '';
  return PH_MOBILE_RE.test(raw.replace(/[\s().-]/g, '')) ? '' : SMS_CONTACT_ERROR;
};

export const isDocumentSmsEnabled = (doc) => Boolean(
  doc
  && String(doc.senderContact || '').trim()
  && doc.notifySender === true
  && doc.senderNotificationConsent === true
  && Array.isArray(doc.senderNotificationChannels)
  && doc.senderNotificationChannels.includes('sms'),
);

export const getEditNotifySenderDefault = (doc) => {
  if (String(doc?.senderContact || '').trim()) return isDocumentSmsEnabled(doc);
  return doc?.notifySender !== false && doc?.senderNotificationConsent !== false;
};
