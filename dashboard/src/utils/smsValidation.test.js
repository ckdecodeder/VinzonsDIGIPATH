import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateSmsContact,
  isDocumentSmsEnabled,
  getEditNotifySenderDefault,
} from './smsValidation.js';

const EXPECTED_ERROR = 'Enter a Philippine mobile number in 09XXXXXXXXX or +639XXXXXXXXX format.';

test('validateSmsContact accepts blank values and skips validation when notifySender is off', () => {
  assert.equal(validateSmsContact('', true), '');
  assert.equal(validateSmsContact('   ', true), '');
  assert.equal(validateSmsContact(null, true), '');
  assert.equal(validateSmsContact(undefined, true), '');
  assert.equal(validateSmsContact('not-a-number', false), '');
  assert.equal(validateSmsContact('12345', false), '');
});

test('validateSmsContact accepts Philippine mobile numbers in 09, +639, 639, and formatted variants', () => {
  for (const value of [
    '09171234567',
    '+639171234567',
    '639171234567',
    '0917-123-4567',
    '0917 123 4567',
    '+63 (917) 123-4567',
    ' +63.917.123.4567 ',
  ]) {
    assert.equal(validateSmsContact(value, true), '', `expected valid: ${value}`);
  }
});

test('validateSmsContact rejects non-Philippine or malformed numbers when notifySender is on', () => {
  for (const value of [
    '08171234567',
    '0917123456',
    '091712345678',
    '+638171234567',
    '+12025550123',
    '0917-123-456a',
    'abc',
  ]) {
    assert.equal(validateSmsContact(value, true), EXPECTED_ERROR, `expected invalid: ${value}`);
  }
});

test('isDocumentSmsEnabled matches backend wantsSms rules', () => {
  const base = {
    senderContact: '+639171234567',
    notifySender: true,
    senderNotificationConsent: true,
    senderNotificationChannels: ['sms'],
  };
  assert.equal(isDocumentSmsEnabled(base), true);
  assert.equal(isDocumentSmsEnabled({ ...base, senderContact: '  ' }), false);
  assert.equal(isDocumentSmsEnabled({ ...base, notifySender: false }), false);
  assert.equal(isDocumentSmsEnabled({ ...base, senderNotificationConsent: false }), false);
  assert.equal(isDocumentSmsEnabled({ ...base, senderNotificationChannels: [] }), false);
  assert.equal(isDocumentSmsEnabled({ ...base, senderNotificationChannels: ['email'] }), false);
  assert.equal(isDocumentSmsEnabled({ ...base, senderNotificationChannels: null }), false);
  assert.equal(isDocumentSmsEnabled(null), false);
});

test('getEditNotifySenderDefault matches Document Details when contact exists and falls back when blank', () => {
  assert.equal(getEditNotifySenderDefault({
    senderContact: '09171234567',
    notifySender: true,
    senderNotificationConsent: true,
    senderNotificationChannels: ['sms'],
  }), true);
  assert.equal(getEditNotifySenderDefault({
    senderContact: '09171234567',
    notifySender: true,
    senderNotificationConsent: true,
    senderNotificationChannels: [],
  }), false);
  assert.equal(getEditNotifySenderDefault({
    senderContact: '09171234567',
    notifySender: true,
    senderNotificationConsent: false,
    senderNotificationChannels: ['sms'],
  }), false);
  assert.equal(getEditNotifySenderDefault({ senderContact: '' }), true);
  assert.equal(getEditNotifySenderDefault({ senderContact: '', notifySender: false }), false);
  assert.equal(getEditNotifySenderDefault({ senderContact: '', senderNotificationConsent: false }), false);
});
