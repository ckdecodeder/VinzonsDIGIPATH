const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const databaseUrl = process.env.WORKFLOW_TEST_DATABASE_URL;
const integration = (name, fn) => test(name, { skip: !databaseUrl }, fn);
let db, models, raw, base, server, tempRoot, failSave = false, failSend = false, failSaveTarget = 'FILES', failNotifications = false, invalidations = 0;
const schema = 'audit_repair_test_' + randomUUID().replaceAll('-', '');
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
const loadModule = async (filename, overrides) => {
  const realRequire = createRequire(filename);
  const context = { module: { exports: {} }, require: id => overrides[id] || realRequire(id), process, console, Buffer, structuredClone };
  vm.runInNewContext(await fs.readFile(filename, 'utf8'), context, { filename });
  return context.module.exports;
};
before(async () => {
  if (!databaseUrl) return;
  assert.match(new URL(databaseUrl).pathname, /_test(?:_|$)/);
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'digipath-audit-test-'));
  process.env.UPLOADS_ROOT = tempRoot;
  await fs.mkdir(path.join(tempRoot, 'scans'));
  const { Sequelize } = require('sequelize');
  db = new Sequelize(databaseUrl, { logging: false, define: { schema } });
  await db.createSchema(schema);
  models = await loadModule(path.resolve(__dirname, '../models/index.js'), { '../config/db': { sequelize: db } });
  raw = models._sequelizeModels;
  await db.sync();
  for (const id of ['SOURCE', 'OTHER', 'MAYOR']) await raw.OfficeModel.create({ id, name: id === 'MAYOR' ? 'Mayor Office' : id });
  await raw.DocumentTypeModel.create({ id: 'TYPE', category: 'Synthetic', requiresMayorApproval: false });
  raw.DocumentModel.addHook('beforeUpdate', row => { if (failSave && row.id === failSaveTarget) throw new Error('Synthetic database failure'); });
  const { createHandoffService } = require('../utils/documentHandoffs');
  const handoffs = createHandoffService({ ...raw, TransmissionModel: new Proxy(raw.TransmissionModel, { get(target, key) { if (key === 'bulkCreate') return (...args) => { if (failSend) throw new Error('Synthetic handoff failure'); return target.bulkCreate(...args); }; return Reflect.get(target, key); } }) });
  const archive = require('../utils/archiveWorkflow').createArchiveService(raw);
  const context = require('../utils/transactionContext');
  const helpers = await loadModule(path.resolve(__dirname, '../utils/helpers.js'), { '../models': models });
  const overrides = {
    '../models': models,
    '../middleware/auth': { ...require('../middleware/auth'), protect: (req, res, next) => req.user ? next() : res.sendStatus(401) },
    '../utils/helpers': { ...helpers,
      createNotification: async payload => { if (failNotifications) throw Error('Synthetic notification failure'); return helpers.createNotification(payload); },
      notifyApprovalUsers: async payload => { if (failNotifications) throw Error('Synthetic notification failure'); return helpers.notifyApprovalUsers(payload); } },
    '../utils/documentHandoffs': { sendHandoffs: handoffs.send, receiveHandoff: handoffs.receive, cancelHandoff: handoffs.cancel },
    '../utils/archiveWorkflow': { ...require('../utils/archiveWorkflow'), archiveDocument: archive.create, restoreArchive: archive.remove },
    '../utils/realtime': { broadcastDataInvalidate: () => { invalidations++; }, broadcastDeviceUpdated: () => {}, broadcastCommandUpdated: () => {}, pushCommandToDevice: () => false },
    '../services/devicePresence': { getDeviceSnapshot: async () => ({ connected: true }), hardwarePresenceEvents: [] },
    '../utils/bridge': { ...require('../utils/bridge'), requireDeviceApiKey: (req, res, next) => next() },
    '../utils/transactionContext': { ...context, withDeviceCommandLock: (id, fn) => context.withDeviceCommandLock(id, fn, raw.CommandModel) },
  };
  overrides['../utils/logScope'] = await loadModule(path.resolve(__dirname, '../utils/logScope.js'), { '../models': models });
  const express = require('express');
  const app = express(); app.use(express.json());
  app.use((req, res, next) => { if (req.headers['x-test-role']) req.user = { id: req.headers['x-test-user'] || 'TEST-USER', role: req.headers['x-test-role'], officeId: req.headers['x-test-office'] || 'SOURCE' }; next(); });
  for (const name of ['documents', 'transmissions', 'archives', 'logs', 'users', 'documentTypes']) app.use('/' + (name === 'documentTypes' ? 'document-types' : name), await loadModule(path.resolve(__dirname, '../routes', name + '.js'), overrides));
  app.use('/', await loadModule(path.resolve(__dirname, '../routes/devices.js'), overrides));
  app.use('/uploads', require('../routes/files').createFileRouter({ Document: models.Document, DocumentModel: raw.DocumentModel, root: path.join(tempRoot, 'scans'), authenticate: overrides['../middleware/auth'].protect }));
  app.use((error, req, res, next) => { if (!res.headersSent) res.status(error.status || (error.name === 'SequelizeUniqueConstraintError' ? 409 : 500)).json({ message: error.message }); });
  server = app.listen(0, '127.0.0.1'); await once(server, 'listening'); base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
  if (db) { try { await db.dropSchema(schema, { cascade: true }); } finally { await db.close(); } }
  if (tempRoot) await fs.rm(tempRoot, { recursive: true, force: true });
});
const request = async (url, method = 'GET', body, role = 'Admin', office = 'SOURCE', user = 'TEST-USER', extraHeaders = {}) => {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(role ? { 'x-test-role': role, 'x-test-office': office, 'x-test-user': user } : {}), ...extraHeaders }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const text = await res.text(); let json; try { json = JSON.parse(text); } catch {}
  return { status: res.status, body: json, text, headers: res.headers };
};
const fixture = (id, extra = {}) => raw.DocumentModel.create({ id, subject: 'Synthetic ' + id, trackingNumber: 'SYNTHETIC-' + id, status: 'Received', intakeStatus: 'Approved', documentDirection: 'Outgoing', currentOfficeId: 'SOURCE', originOfficeId: 'SOURCE', documentTypeId: 'TYPE', scannedFiles: [], timeline: [], createdAt: new Date().toISOString(), requiredDestinationOfficeId: extra.currentOfficeId || 'SOURCE', destinationReceiptConfirmed: true, ...extra });

integration('Figure 5: Office signature goes through Mayor before Reception can receive the outgoing document', async () => {
  const created = await request('/documents', 'POST', {
    subject: 'Office to Reception fixture', senderName: 'Fixture', destinationOfficeId: 'OTHER',
    requestedMayorAction: 'signature', scannedFiles: [{ name: 'fixture.png', dataUrl: png }],
  }, 'Office');
  assert.equal(created.status, 201, created.text);
  const id = created.body.id;
  const resource = '/documents/' + id;
  const mayorDelivery = await raw.TransmissionModel.findOne({ where: { documentId: id, toOfficeId: 'MAYOR' } });
  assert.ok(mayorDelivery);
  assert.equal((await request(resource, 'GET', null, 'Receptionist', 'OTHER')).status, 404);
  assert.equal((await request('/transmissions/' + mayorDelivery.id, 'PUT', { confirmReceipt: true }, 'Mayor', 'MAYOR')).status, 200);
  const send = () => request(resource + '/send', 'POST', { toOfficeIds: ['OTHER'] }, 'Mayor', 'MAYOR');
  assert.equal((await send()).status, 400);
  assert.equal((await request(resource + '/process-note', 'POST', { action: 'sign_document' }, 'Mayor', 'MAYOR')).status, 200);
  assert.equal((await send()).status, 200);
  assert.equal((await request(resource, 'GET', null, 'Receptionist', 'OTHER')).status, 200);
  assert.equal((await request(resource, 'GET', null, 'Receptionist', 'SOURCE')).status, 404);
  const receipt = await raw.TransmissionModel.findOne({ where: { documentId: id, toOfficeId: 'OTHER' } });
  assert.equal((await request('/transmissions/' + receipt.id, 'PUT', { confirmReceipt: true }, 'Receptionist', 'OTHER')).status, 200);
  assert.equal((await request(resource + '/process-note', 'POST', { action: 'complete_document' }, 'Receptionist', 'OTHER')).status, 200);
});

integration('Figure 5: historical closure requires documented receipt review and records it once', async () => {
  await fixture('HIST-RECEIPT-REVIEW', { requiredDestinationOfficeId: '', destinationReceiptConfirmed: false, routePlan: ['SOURCE'] });
  const url = '/documents/HIST-RECEIPT-REVIEW/process-note';
  const review = { action: 'review_historical_receipt', note: 'Verified the local paper receipt', operationId: 'historical-receipt-test' };
  assert.equal((await request(url, 'POST', { action: 'complete_document' })).status, 409);
  assert.equal((await request(url, 'POST', review, 'Office')).status, 403);
  assert.equal((await request(url, 'POST', review, 'Admin', 'OTHER')).status, 409);
  assert.equal((await request(url, 'POST', { ...review, note: '' })).status, 400);
  const results = await Promise.all([request(url, 'POST', review), request(url, 'POST', review)]);
  assert.deepEqual(results.map(result => result.status), [200, 200]);
  assert.equal(results[0].body.timeline.filter(event => event.action === review.action).length, 1);
  assert.equal(await raw.LogModel.count({ where: { action: review.action, referenceId: 'HIST-RECEIPT-REVIEW' } }), 1);
  assert.equal((await request(url, 'POST', { action: 'complete_document' })).status, 200);
});

integration('Figure 5: Admin can reconcile an older route from a confirmed primary delivery', async () => {
  const registered = await request('/documents', 'POST', {
    subject: 'Historical route fixture', senderName: 'Fixture', destinationOfficeId: 'OTHER',
    scannedFiles: [{ name: 'fixture.png', dataUrl: png }],
  }, 'Office');
  assert.equal(registered.status, 201, registered.text);
  const id = registered.body.id;
  const delivery = await raw.TransmissionModel.findOne({ where: { documentId: id, toOfficeId: 'OTHER' } });
  assert.equal((await request('/transmissions/' + delivery.id, 'PUT', { confirmReceipt: true }, 'Office', 'OTHER')).status, 200);
  await raw.DocumentModel.update({ requiredDestinationOfficeId: null, destinationReceiptConfirmed: false }, { where: { id } });
  const url = '/documents/' + id + '/process-note';
  assert.equal((await request(url, 'POST', { action: 'complete_document' }, 'Office', 'OTHER')).status, 409);
  const reviewed = await request(url, 'POST', { action: 'review_historical_receipt', note: 'Verified destination against the recorded primary handoff.' });
  assert.equal(reviewed.status, 200, reviewed.text);
  assert.equal(reviewed.body.requiredDestinationOfficeId, 'OTHER');
  assert.equal((await request(url, 'POST', { action: 'complete_document' }, 'Office', 'OTHER')).status, 200);
  assert.equal((await request('/archives', 'POST', { documentId: id, finalAttachmentId: registered.body.scannedFiles[0].id })).status, 200);
});

integration('Physical retakes preserve originals through abandonment and failed registration, then commit once in order', async () => {
  const deviceId = 'RETAKE-TEST';
  const capture = async (id, documentId, retake = false, failUpload = false) => {
    const payload = { officeId: 'SOURCE', documentId, retake };
    const queue = () => request('/commands', 'POST', { id, deviceId, command: 'SCAN', payload });
    const queued = await queue();
    assert.equal(queued.status, 201, queued.text);
    assert.equal((await queue()).body.id, id);
    const upload = () => request('/devices/scans', 'POST', { deviceId, commandId: id, documentId,
      attachment: { name: id + '.png', type: 'image/png', dataUrl: failUpload ? 'invalid' : png } });
    const response = await upload();
    if (failUpload) {
      assert.equal(response.status, 400, response.text);
      assert.equal((await request('/commands/cancel', 'POST', { deviceId, commandId: id })).status, 200);
      return;
    }
    assert.equal(response.status, 201, response.text);
    const replay = await upload();
    assert.equal(replay.status, 201, replay.text);
    assert.equal(replay.body.documentId, response.body.documentId);
    if (retake) {
      const status = await request('/commands/' + id + '/status');
      assert.equal(status.body.retakePage.dataUrl, png, status.text);
      assert.equal(status.body.retakePage.id, 'SCANPAGE_' + id);
    }
    return response.body.document;
  };
  for (const count of [1, 3]) {
    const original = await capture('ORIGINAL-' + count);
    const oldFiles = original.scannedFiles;
    const oldIds = oldFiles.map(page => page.id);
    const fresh = () => raw.DocumentModel.findByPk(original.id);
    await capture('ABANDON-' + count, original.id, true);
    await capture('FAIL-' + count, original.id, true, true);
    assert.deepEqual((await fresh()).scannedFiles, oldFiles);
    const commandIds = [];
    for (let page = 1; page <= count; page++) {
      const id = 'REPLACEMENT-' + count + '-' + page;
      commandIds.push(id);
      await capture(id, original.id, true);
      assert.deepEqual((await fresh()).scannedFiles, oldFiles);
    }
    const body = { subject: 'Reviewed paperwork', senderName: 'Synthetic', destinationOfficeId: 'OTHER',
      documentTypeId: 'TYPE', scannedFiles: [{ name: 'reviewed.pdf', type: 'application/pdf',
        dataUrl: 'data:application/pdf;base64,JVBERi0xLjQKJSVFT0YK' }],
      scannerRegistration: { originalPageIds: oldIds, commandIds, retake: true } };
    const register = () => request('/documents/' + original.id + '/register-scan', 'POST', body);
    failSend = true;
    try {
      const failed = await register();
      assert.equal(failed.status, 500, failed.text);
      assert.deepEqual((await fresh()).scannedFiles, oldFiles);
      assert.equal((await fresh()).intakeStatus, 'Pending Review');
    } finally { failSend = false; }
    const results = await Promise.all([register(), register()]);
    for (const response of results) {
      assert.equal(response.status, 200, response.text);
      assert.equal(response.body.id, original.id);
      assert.equal(response.body.trackingNumber, original.trackingNumber);
      assert.deepEqual(response.body.scannedFiles[0].pages.map(page => page.id), commandIds.map(id => 'SCANPAGE_' + id));
    }
    assert.equal(await raw.TransmissionModel.count({ where: { documentId: original.id } }), 1);
    assert.equal(await raw.DocumentModel.count({ where: { trackingNumber: original.trackingNumber } }), 1);
    assert.equal((await fresh()).timeline.filter(event => event.action === 'scanner_intake').length, 1);
  }
});

integration('Cancelling a pending scan leaves executing and unrelated commands intact', async () => {
  const deviceId = 'CANCEL-TEST';
  const issue = (id, command) => request('/commands', 'POST', { id, deviceId, command });
  const pending = await issue('ONLY-THIS-SCAN', 'SCAN');
  const light = await issue('SYNTHETIC-LIGHT', 'CAMERA_LIGHT');
  assert.equal(pending.status, 201, pending.text);
  assert.equal(light.status, 201, light.text);
  const cancel = commandId => request('/commands/cancel', 'POST', { deviceId, commandId });
  assert.equal((await cancel()).status, 400);
  assert.equal((await cancel(light.body.id)).status, 404);
  assert.equal((await request('/commands/cancel', 'POST', { deviceId: 'WRONG', commandId: pending.body.id })).status, 404);
  assert.equal((await request('/commands/cancel', 'POST', { deviceId, commandId: pending.body.id }, 'Receptionist', 'SOURCE', 'OTHER-USER')).status, 404);
  assert.equal((await cancel(pending.body.id)).body.status, 'Cancelled');
  assert.equal((await cancel(pending.body.id)).body.status, 'Cancelled');
  assert.equal((await raw.CommandModel.findByPk(light.body.id)).status, 'Pending');
  assert.equal((await request('/devices/scans', 'POST', { deviceId, commandId: pending.body.id,
    attachment: { name: 'late.png', type: 'image/png', dataUrl: png } })).status, 409);
  const active = await issue('EXECUTING-SCAN', 'SCAN');
  assert.equal((await request('/devices/commands/' + active.body.id, 'PUT', { status: 'Executing' })).status, 200);
  assert.equal((await cancel(active.body.id)).status, 409);
  assert.equal((await request('/commands/' + active.body.id + '/status')).body.status, 'Executing');
});

integration('Office handoff monitoring keeps completed sends visible and the sender cannot edit or receive in transit', async () => {
  const documentId = 'OFFICE-HANDOFF';
  await fixture(documentId);
  const sent = await request(`/documents/${documentId}/send`, 'POST', { toOfficeIds: ['OTHER'] }, 'Office', 'SOURCE');
  assert.equal(sent.status, 200, sent.text);
  const pending = (await request('/transmissions', 'GET', null, 'Office', 'SOURCE')).body.find(row => row.documentId === documentId);
  assert.ok(pending);
  assert.equal((await request(`/documents/${documentId}`, 'PUT', { subject: 'Changed' }, 'Office', 'SOURCE')).status, 403);

  const endpoint = `/transmissions/${pending.id}`;
  assert.equal((await request(endpoint, 'GET', null, 'Receptionist', 'OTHER')).body.id, pending.id);
  assert.equal((await request(endpoint, 'GET', null, 'Office', 'OUTSIDE')).status, 404);
  assert.equal((await request(endpoint, 'PUT', { confirmReceipt: true }, 'Office', 'SOURCE')).status, 403);
  const receipt = await request(endpoint, 'PUT', { confirmReceipt: true }, 'Office', 'OTHER', 'OTHER-USER');
  assert.equal(receipt.status, 200, receipt.text);
  const completed = (await request('/transmissions', 'GET', null, 'Office', 'SOURCE')).body.find(row => row.id === pending.id);
  assert.equal(completed.receivedBy, 'OTHER-USER');
  assert.equal((await request(endpoint, 'GET', null, 'Office', 'OTHER')).body.receivedBy, 'OTHER-USER');
  assert.ok(completed.receivedAt);
  assert.equal((await request(endpoint, 'PUT', { confirmReceipt: true }, 'Office', 'SOURCE')).status, 404);
  assert.equal((await request('/transmissions', 'GET', null, 'Office', 'OUTSIDE')).body.some(row => row.id === pending.id), false);
  assert.equal((await request('/transmissions', 'GET', null, 'Receptionist', 'SOURCE')).body.some(row => row.id === pending.id), false);
});

integration('repeated workflow operations append one event under the document lock', async () => {
  for (const action of ['action_note', 'sign_document', 'acknowledge_document', 'document_rejected']) {
    const id = 'WORKFLOW-' + action;
    await fixture(id);
    const rejection = action === 'document_rejected';
    const endpoint = `/documents/${id}/${rejection ? 'verify' : 'process-note'}`;
    const operationId = randomUUID();
    const payload = rejection ? { intakeStatus: 'Rejected', rejectionReason: 'Fixture reason', operationId }
      : { action, note: 'Fixture note', operationId };
    const replies = await Promise.all([request(endpoint, 'POST', payload), request(endpoint, 'POST', payload)]);
    assert.ok(replies.some(reply => reply.status === 200));
    assert.ok(replies.every(reply => [200, 409].includes(reply.status)));
    assert.equal((await request(endpoint, 'POST', payload)).status, 200);
    const saved = await request('/documents/' + id);
    assert.equal(saved.body.timeline.filter(entry => entry.action === action && entry.operationId === operationId).length, 1);
  }
});

integration('Office tracking reads legacy outbound documents and attachments without expanding mutation scope', async () => {
  const documentId = 'OFFICE-LEGACY-TRACKING';
  const filename = 'legacy-tracking.png';
  const attachment = `/uploads/scans/${filename}`;
  await fs.writeFile(path.join(tempRoot, 'scans', filename), Buffer.from(png.split(',')[1], 'base64'));
  await fixture(documentId, { currentOfficeId: 'MAYOR', destinationOfficeId: 'MAYOR', scannedFiles: [{ url: attachment }] });
  await raw.TransmissionModel.create({ id: 'LEGACY-OUTBOUND', documentId, fromOfficeId: 'OTHER', toOfficeId: 'MAYOR', receivedBy: 'MAYOR-USER' });

  const list = await request(`/documents?search=${documentId}`, 'GET', null, 'Office', 'OTHER');
  assert.equal(list.status, 200, list.text);
  assert.equal(list.body.items.some(doc => doc.id === documentId), true);
  assert.equal((await request(`/documents/${documentId}`, 'GET', null, 'Office', 'OTHER')).status, 200);
  assert.equal((await request(attachment, 'GET', null, 'Office', 'OTHER')).status, 200);
  assert.equal((await request(`/documents/${documentId}`, 'PUT', { subject: 'Changed' }, 'Office', 'OTHER')).status, 404);
  assert.equal((await request(`/documents/${documentId}`, 'GET', null, 'Office', 'OUTSIDE')).status, 404);
  assert.equal((await request(attachment, 'GET', null, 'Office', 'OUTSIDE')).status, 404);
});

integration('Audit repair: new saves reject duplicate identities and never overwrite an existing record', async () => {
  await fixture('EXISTING', { subject: 'Original', currentOfficeId: 'OTHER', originOfficeId: 'OTHER' });
  await assert.rejects(new models.Document({ id: 'EXISTING', subject: 'Replacement', trackingNumber: 'REPLACEMENT' }).save(), { name: 'SequelizeUniqueConstraintError' });
  assert.equal((await raw.DocumentModel.findByPk('EXISTING')).subject, 'Original');
  const created = await request('/documents', 'POST', { id: 'EXISTING', subject: 'New item', senderName: 'Synthetic', destinationOfficeId: 'OTHER', scannedFiles: [{ name: 'test.png', dataUrl: png }] }, 'Office');
  assert.equal(created.status, 201, created.text); assert.notEqual(created.body.id, 'EXISTING');
  assert.equal((await raw.DocumentModel.findByPk('EXISTING')).subject, 'Original');
});
integration('Audit repair: registration rolls back its document if initial deliveries fail', async () => {
  failSend = true;
  try {
    const res = await request('/documents', 'POST', { subject: 'Failure', senderName: 'Synthetic', trackingNumber: 'SYNTHETIC-ROLLBACK', destinationOfficeId: 'OTHER', scannedFiles: [{ name: 'test.png', dataUrl: png }] }, 'Office');
    assert.equal(res.status, 500, res.text);
    assert.equal(await raw.DocumentModel.count({ where: { trackingNumber: 'SYNTHETIC-ROLLBACK' } }), 0);
  } finally { failSend = false; }
});

integration('SMS HTTP registration records paused workflow SMS and opt-out cancels them atomically', async () => {
  const response = await request('/documents', 'POST', { subject: 'Synthetic SMS registration', senderName: 'Synthetic',
    trackingNumber: 'SYNTHETIC-SMS-HTTP', senderContact: '09180000000', notifySender: true,
    senderNotificationConsent: true, senderNotificationChannels: ['sms'], destinationOfficeId: 'OTHER',
    scannedFiles: [{ name: 'test.png', dataUrl: png }] }, 'Office');
  assert.equal(response.status, 201, response.text);
  const messages = await raw.SmsNotificationModel.findAll({ where: { documentId: response.body.id } });
  assert.ok(messages.length > 0); assert.ok(messages.every(message => message.status === 'Paused'));
  const update = await request('/documents/' + response.body.id, 'PUT', { senderNotificationConsent: false });
  assert.equal(update.status, 200, update.text);
  assert.ok((await raw.SmsNotificationModel.findAll({ where: { documentId: response.body.id } })).every(message => message.status === 'Cancelled'));
});

integration('SMS HTTP registration rolls back document and initial handoff when outbox storage fails', async () => {
  raw.SmsNotificationModel.addHook('beforeBulkCreate', 'smsHttpFault', () => { throw new Error('Synthetic outbox write failure'); });
  try {
    const response = await request('/documents', 'POST', { subject: 'Synthetic SMS failure', senderName: 'Synthetic',
      trackingNumber: 'SYNTHETIC-SMS-FAILURE', senderContact: '09180000000', notifySender: true,
      senderNotificationConsent: true, senderNotificationChannels: ['sms'], destinationOfficeId: 'OTHER',
      scannedFiles: [{ name: 'test.png', dataUrl: png }] }, 'Office');
    assert.equal(response.status, 500, response.text);
    assert.equal(await raw.DocumentModel.count({ where: { trackingNumber: 'SYNTHETIC-SMS-FAILURE' } }), 0);
  } finally { raw.SmsNotificationModel.removeHook('beforeBulkCreate', 'smsHttpFault'); }
});
integration('Audit repair: scan serving enforces role and ownership, including PDF pages and byte ranges', async () => {
  await fs.writeFile(path.join(tempRoot, 'scans', 'private.png'), Buffer.from('synthetic-image-data'));
  await fixture('PRIVATE', { currentOfficeId: 'OTHER', originOfficeId: 'OTHER', scannedFiles: [{ url: '/uploads/scans/private.pdf', pages: [{ url: '/uploads/scans/private.png' }] }] });
  assert.equal((await request('/uploads/scans/private.png', 'GET', null, null)).status, 401);
  assert.equal((await request('/uploads/scans/private.png', 'GET', null, 'Office', 'SOURCE')).status, 404);
  const authorized = await request('/uploads/scans/private.png', 'GET', null, 'Office', 'OTHER', 'OTHER-USER', { Range: 'bytes=0-3' });
  assert.equal(authorized.status, 206); assert.equal(authorized.text, 'synt'); assert.equal(authorized.headers.get('cache-control'), 'private, no-store');
  assert.equal((await request('/uploads/scans/..%2Fprivate.png')).status, 404);
});
integration('Audit repair: stored scans from another document cannot be attached to gain access', async () => {
  await fixture('OWN');
  const res = await request('/documents/OWN', 'PUT', { scannedFiles: [{ name: 'stolen.png', url: '/uploads/scans/private.png' }] });
  assert.equal(res.status, 400, res.text);
});
integration('Audit repair: failed attachment saves retain the old file and its references', async () => {
  await fs.writeFile(path.join(tempRoot, 'scans', 'old.png'), 'synthetic old scan');
  await fixture('FILES', { scannedFiles: [{ id: 'OLD', name: 'old.png', type: 'image/png', url: '/uploads/scans/old.png' }] });
  failSave = true;
  try { assert.equal((await request('/documents/FILES', 'PUT', { scannedFiles: [{ name: 'replacement.png', dataUrl: png }] })).status, 500); }
  finally { failSave = false; }
  assert.equal(await fs.readFile(path.join(tempRoot, 'scans', 'old.png'), 'utf8'), 'synthetic old scan');
  assert.equal((await raw.DocumentModel.findByPk('FILES')).scannedFiles[0].id, 'OLD');
});
integration('Audit repair: archive creation is atomic and simultaneous attempts produce one archive', async () => {
  await fixture('UNRELATED-ARCHIVE-CONTROL');
  await fixture('ARCHIVE', { status: 'Completed', completedAt: new Date().toISOString(), scannedImageUrl: png });
  const results = await Promise.all([request('/archives', 'POST', { documentId: 'ARCHIVE', finalAttachmentId: 'ARCHIVE-scan' }), request('/archives', 'POST', { documentId: 'ARCHIVE', finalAttachmentId: 'ARCHIVE-scan' })]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal(await raw.ArchiveModel.count({ where: { documentId: 'ARCHIVE' } }), 1);
  const arc = await raw.ArchiveModel.findOne({ where: { documentId: 'ARCHIVE' } });
  assert.equal((await request('/archives/' + arc.id, 'PUT', { documentId: 'UNRELATED-ARCHIVE-CONTROL', statusBeforeArchive: 'Signed' })).status, 400);
  assert.equal((await request('/archives/' + arc.id, 'DELETE')).status, 200);
  assert.equal((await raw.DocumentModel.findByPk('ARCHIVE')).status, 'Completed');
  assert.equal((await raw.DocumentModel.findByPk('UNRELATED-ARCHIVE-CONTROL')).status, 'Received');
});
integration('Audit repair: signing requires current custody in both action and generic update routes', async () => {
  await fixture('SIGN', { currentOfficeId: 'OTHER', status: 'For Signing' });
  assert.equal((await request('/documents/SIGN/process-note', 'POST', { action: 'sign_document' }, 'Mayor', 'MAYOR')).status, 403);
  assert.equal((await request('/documents/SIGN', 'PUT', { status: 'Signed' }, 'Mayor', 'MAYOR')).status, 403);
  assert.equal((await request('/documents/SIGN/process-note', 'POST', { action: 'sign_document' }, 'Admin', 'OTHER')).status, 409);
});
integration('Audit repair: scanner admission serializes concurrent requests and allows camera-light exception', async () => {
  const results = await Promise.all([request('/commands', 'POST', { deviceId: 'TEST-DEVICE', command: 'SCAN' }), request('/commands', 'POST', { deviceId: 'TEST-DEVICE', command: 'SORT' })]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409], JSON.stringify(results));
  assert.equal(await raw.CommandModel.count({ where: { deviceId: 'TEST-DEVICE' } }), 1);
  assert.equal((await request('/commands', 'POST', { deviceId: 'TEST-DEVICE', command: 'CAMERA_LIGHT' })).status, 201);
});
integration('Audit repair: Office log pages and totals exclude unrelated activity', async () => {
  await raw.LogModel.destroy({ where: {} });
  await raw.LogModel.bulkCreate([{ id: 'LOG-OWN', userId: 'TEST-USER', action: 'synthetic', referenceId: 'OWN' }, { id: 'LOG-PRIVATE', userId: 'OTHER-USER', action: 'synthetic', referenceId: 'PRIVATE' }]);
  const response = await request('/logs?limit=20', 'GET', null, 'Office', 'SOURCE');
  assert.equal(response.status, 200, response.text); assert.equal(response.body.total, 1); assert.equal(response.body.items[0].id, 'LOG-OWN');
});
integration('Audit repair: failed archive or restore saves roll back both linked records', async () => {
  await fixture('ARC-FAIL', { status: 'Completed', completedAt: new Date().toISOString(), scannedImageUrl: png });
  failSaveTarget = 'ARC-FAIL'; failSave = true;
  try {
    assert.equal((await request('/archives', 'POST', { documentId: 'ARC-FAIL', finalAttachmentId: 'ARC-FAIL-scan' })).status, 500);
    assert.equal(await raw.ArchiveModel.count({ where: { documentId: 'ARC-FAIL' } }), 0);
    assert.equal((await raw.DocumentModel.findByPk('ARC-FAIL')).status, 'Completed');
    failSave = false;
    const created = await request('/archives', 'POST', { documentId: 'ARC-FAIL', finalAttachmentId: 'ARC-FAIL-scan' });
    assert.equal(created.status, 200, created.text);
    failSave = true;
    assert.equal((await request('/archives/' + created.body.id, 'DELETE')).status, 500);
    assert.equal(await raw.ArchiveModel.count({ where: { documentId: 'ARC-FAIL' } }), 1);
    assert.equal((await raw.DocumentModel.findByPk('ARC-FAIL')).status, 'Archived');
  } finally { failSave = false; failSaveTarget = 'FILES', failNotifications = false, invalidations = 0; }
});
integration('Audit repair: concurrent metadata edits reject stale state under the document lock', async () => {
  await fixture('EDIT-RACE');
  let reads = 0, release; const barrier = new Promise(resolve => { release = resolve; });
  raw.DocumentModel.addHook('afterFind', 'editBarrier', async (row, opts) => {
    if (row?.id === 'EDIT-RACE' && !opts.transaction) { reads++; if (reads === 2) release(); await barrier; }
  });
  try {
    const result = await Promise.all([request('/documents/EDIT-RACE', 'PUT', { subject: 'First edit' }), request('/documents/EDIT-RACE', 'PUT', { subject: 'Second edit' })]);
    assert.deepEqual(result.map(r => r.status).sort(), [200, 409]);
  } finally { raw.DocumentModel.removeHook('afterFind', 'editBarrier'); }
});
integration('Audit repair: routing and archiving cannot leave an archived document with a pending delivery', async () => {
  await fixture('FLOW-RACE', { status: 'Completed', completedAt: new Date().toISOString(), scannedImageUrl: png });
  const result = await Promise.all([request('/archives', 'POST', { documentId: 'FLOW-RACE', finalAttachmentId: 'FLOW-RACE-scan' }), request('/documents/FLOW-RACE/send', 'POST', { toOfficeIds: ['OTHER'] })]);
  assert.equal(result.filter(r => r.status === 200).length, 1, JSON.stringify(result));
  assert(result.some(r => [400, 409].includes(r.status)));
  const doc = await raw.DocumentModel.findByPk('FLOW-RACE');
  const deliveries = await raw.TransmissionModel.count({ where: { documentId: 'FLOW-RACE' } });
  assert(!(doc.status === 'Archived' && deliveries > 0));
});
integration('Audit repair: deleting an account retains immutable receipt identity and time', async () => {
  await raw.UserModel.create({ id: 'REMOVED-USER', username: 'synthetic-removed', password: 'synthetic-unused', fname: 'Synthetic', lname: 'User', role: 'Office', officeId: 'OTHER' });
  await fixture('RECEIPT-HISTORY');
  const receivedAt = new Date().toISOString();
  await raw.TransmissionModel.create({ id: 'RECEIPT-KEEP', documentId: 'RECEIPT-HISTORY', receivedBy: 'REMOVED-USER', receivedAt });
  assert.equal((await request('/users/REMOVED-USER', 'DELETE')).status, 200);
  assert.equal(await raw.UserModel.findByPk('REMOVED-USER'), null);
  const transmission = await raw.TransmissionModel.findByPk('RECEIPT-KEEP');
  assert.equal(transmission.receivedBy, 'REMOVED-USER'); assert.equal(transmission.receivedAt, receivedAt);
});
integration('Audit repair: saving separately loaded instances preserves unrelated updates', async () => {
  await fixture('DIRTY');
  const first = await models.Document.findOne({ id: 'DIRTY' }), second = await models.Document.findOne({ id: 'DIRTY' });
  first.subject = 'New subject'; await first.save();
  second.remarks = 'Independent remarks'; await second.save();
  const doc = await raw.DocumentModel.findByPk('DIRTY'); assert.equal(doc.subject, 'New subject'); assert.equal(doc.remarks, 'Independent remarks');
});
integration('Audit repair: late hardware acknowledgements cannot reactivate terminal commands or rewrite outcome time', async () => {
  const executedAt = '2026-10-29T10:00:00.000Z';
  await raw.CommandModel.create({ id: 'TERMINAL', deviceId: 'TEST-TERMINAL', command: 'SCAN', status: 'Cancelled', executedAt });
  assert.equal((await request('/devices/commands/TERMINAL', 'PUT', { status: 'Executing' })).status, 409);
  assert.equal((await request('/devices/commands/TERMINAL', 'PUT', { status: 'Cancelled' })).status, 200);
  const command = await raw.CommandModel.findByPk('TERMINAL'); assert.equal(command.status, 'Cancelled'); assert.equal(command.executedAt, executedAt);
});
integration('Audit repair: deletion and archiving preserve cross-record integrity under concurrency', async () => {
  await fixture('DELETE-RACE', { status: 'Completed', completedAt: new Date().toISOString(), scannedImageUrl: png });
  const [deleted, archived] = await Promise.all([
    request('/documents/DELETE-RACE', 'DELETE'),
    request('/archives', 'POST', { documentId: 'DELETE-RACE', finalAttachmentId: 'DELETE-RACE-scan' }),
  ]);
  assert.equal(deleted.status, 409, deleted.text);
  assert.equal(archived.status, 200, archived.text);
  assert.equal(await raw.DocumentModel.count({ where: { id: 'DELETE-RACE' } }), 1);
  assert.equal(await raw.ArchiveModel.count({ where: { documentId: 'DELETE-RACE' } }), 1);
});


integration('Internal Mayor requests enforce the selected action after primary receipt', async () => {
  const payload = { subject: 'Synthetic Mayor request', senderName: 'Synthetic', destinationOfficeId: 'MAYOR',
    scannedFiles: [{ name: 'test.png', dataUrl: png }] };
  assert.equal((await request('/documents', 'POST', payload, 'Office')).status, 400);
  for (const requestedMayorAction of ['information', 'signature']) {
    const registration = await request('/documents', 'POST', { ...payload, requestedMayorAction }, 'Office');
    assert.equal(registration.status, 201, registration.text);
    const doc = registration.body;
    assert.equal(doc.requestedMayorAction, requestedMayorAction);
    const delivery = await raw.TransmissionModel.findOne({ where: { documentId: doc.id } });
    assert.equal((await request(`/transmissions/${delivery.id}`, 'PUT', { confirmReceipt: true }, 'Mayor', 'MAYOR')).status, 200);
    const act = action => request(`/documents/${doc.id}/process-note`, 'POST', { action }, 'Mayor', 'MAYOR');
    if (requestedMayorAction === 'signature') {
      assert.equal((await act('complete_document')).status, 409);
      assert.equal((await act('acknowledge_document')).status, 409);
      assert.equal((await act('sign_document')).status, 200);
    }
    assert.equal((await act('complete_document')).status, 200);
  }
});

integration('Figure 5: manual Reception registration validates the final office and creates the correct first delivery', async () => {
  const subject = 'Manual routing fixture';
  const register = (destinationOfficeId, documentTypeId = 'TYPE') => request('/documents', 'POST', {
    subject, senderName: 'Fictional sender', documentTypeId, destinationOfficeId,
    scannedFiles: [{ name: 'fixture.png', dataUrl: png }],
  }, 'Receptionist');
  for (const officeId of [undefined, '', 'REMOVED']) assert.equal((await register(officeId)).status, 400);
  assert.equal((await register('OTHER', '')).status, 400);
  assert.equal((await register('OTHER', 'REMOVED-TYPE')).status, 400);
  assert.equal(await raw.DocumentModel.count({ where: { subject } }), 0);
  await raw.DocumentTypeModel.create({ id: 'MANUAL-SIGN', category: 'Manual signature fixture', requiresMayorApproval: true });
  for (const [typeId, finalOffice, firstOffice] of [
    ['TYPE', 'OTHER', 'OTHER'], ['MANUAL-SIGN', 'OTHER', 'MAYOR'], ['MANUAL-SIGN', 'MAYOR', 'MAYOR'],
  ]) {
    const registered = await register(finalOffice, typeId);
    assert.equal(registered.status, 201, registered.text);
    assert.equal(registered.body.requiredDestinationOfficeId, finalOffice);
    const handoffs = await raw.TransmissionModel.findAll({ where: { documentId: registered.body.id } });
    assert.deepEqual(handoffs.map(row => row.toOfficeId), [firstOffice]);
  }
});

integration('Figure 5: revision is private, atomic, replay-safe and retains the intended final office', async () => {
  await raw.DocumentTypeModel.create({ id: 'REVISION-TYPE', category: 'Review fixture', requiresMayorApproval: true });
  const registered = await request('/documents', 'POST', { subject: 'Revision fixture', senderName: 'Fixture',
    destinationOfficeId: 'OTHER', documentTypeId: 'REVISION-TYPE', scannedFiles: [{ name: 'fixture.png', dataUrl: png }] }, 'Receptionist');
  assert.equal(registered.status, 201, registered.text);
  const original = registered.body;
  const resource = '/documents/' + original.id;
  const act = (path, body, role, office) => request(resource + path, 'POST', body, role, office);
  const receive = async (role, office) => {
    const delivery = await raw.TransmissionModel.findOne({ where: { documentId: original.id, toOfficeId: office, receivedBy: null } });
    assert.ok(delivery);
    const result = await request('/transmissions/' + delivery.id, 'PUT', { confirmReceipt: true }, role, office);
    assert.equal(result.status, 200, result.text);
  };
  await receive('Mayor', 'MAYOR');
  const rejected = await act('/verify', { intakeStatus: 'Rejected', rejectionReason: 'Private rejection fixture' }, 'Mayor', 'MAYOR');
  assert.equal(rejected.status, 200, rejected.text);
  assert.equal(rejected.body.currentOfficeId, 'MAYOR');
  assert.equal(rejected.body.status, 'In Transit');
  assert.notEqual((await act('/return-to-sender', {}, 'Receptionist', 'SOURCE')).status, 200);
  assert.notEqual((await act('/resubmit', { correctionNote: 'Too early' }, 'Admin', 'MAYOR')).status, 200);
  const returnDelivery = await raw.TransmissionModel.findOne({ where: { documentId: original.id, toOfficeId: 'SOURCE', transmissionType: 'Return' } });
  assert.ok(returnDelivery);
  assert.notEqual((await request('/transmissions/' + returnDelivery.id, 'PUT', { confirmReceipt: true }, 'Office', 'OTHER')).status, 200);
  await receive('Receptionist', 'SOURCE');
  assert.equal((await request('/transmissions/' + returnDelivery.id, 'DELETE', null, 'Admin', 'SOURCE')).status, 409);
  assert.equal((await act('/return-to-sender', {}, 'Receptionist', 'SOURCE')).status, 200);
  const payload = { correctionNote: '  Private correction fixture  ', operationId: randomUUID() };
  const resubmit = body => act('/resubmit', body, 'Receptionist', 'SOURCE');
  assert.equal((await resubmit({ correctionNote: '  ' })).status, 400);
  assert.ok([403, 404].includes((await act('/resubmit', payload, 'Office', 'OTHER')).status));
  failSend = true;
  try { assert.equal((await resubmit(payload)).status, 500); } finally { failSend = false; }
  const unchanged = await raw.DocumentModel.findByPk(original.id);
  assert.equal(unchanged.intakeStatus, 'Returned to Sender');
  assert.ok(!unchanged.timeline.some(event => event.action === 'document_resubmitted'));
  const results = await Promise.all([resubmit(payload), resubmit(payload)]);
  assert.ok(results.some(result => result.status === 200), results.map(r => r.text).join(' '));
  assert.ok(results.every(result => [200, 409].includes(result.status)));
  assert.equal((await resubmit(payload)).status, 200);
  const revised = await raw.DocumentModel.findByPk(original.id);
  assert.equal(revised.trackingNumber, original.trackingNumber);
  assert.equal(revised.intakeOfficeId, 'SOURCE');
  assert.equal(revised.requiredDestinationOfficeId, 'OTHER');
  assert.equal(revised.intakeStatus, 'Approved');
  assert.equal(revised.preTransitStatus, 'For Signing');
  const corrections = revised.timeline.filter(event => event.action === 'document_resubmitted');
  assert.equal(corrections.length, 1);
  assert.equal(corrections[0].userId, 'TEST-USER');
  assert.ok(corrections[0].timestamp);
  assert.match(corrections[0].details, /Private correction fixture/);
  assert.ok(revised.timeline.some(event => event.details?.includes('Private rejection fixture')));
  const { publicRecord } = require('../routes/tracking');
  assert.doesNotMatch(JSON.stringify(publicRecord(revised.toJSON(), [], [])), /Private (correction|rejection) fixture/);
  assert.equal(await raw.TransmissionModel.count({ where: { documentId: original.id, toOfficeId: 'MAYOR' } }), 2);
  await receive('Mayor', 'MAYOR');
  const atMayor = await raw.DocumentModel.findByPk(original.id);
  assert.equal(atMayor.status, 'For Signing');
  assert.equal(atMayor.intakeStatus, 'Approved');
  assert.equal(atMayor.mayorApprovalCleared, false);
  assert.equal((await act('/process-note', { action: 'sign_document' }, 'Mayor', 'MAYOR')).status, 200);
  assert.equal((await act('/process-note', { action: 'complete_document' }, 'Mayor', 'MAYOR')).status, 409);
  assert.equal((await act('/send', { toOfficeIds: ['OTHER'] }, 'Mayor', 'MAYOR')).status, 200);
  await receive('Office', 'OTHER');
  const onward = { documentId: original.id, fromOfficeId: 'OTHER', toOfficeIds: ['SOURCE'] };
  assert.ok([403, 404].includes((await request('/transmissions', 'POST', onward, 'Office', 'MAYOR')).status));
  const forwarded = await request('/transmissions', 'POST', onward, 'Office', 'OTHER');
  assert.equal(forwarded.status, 200, forwarded.text);
  assert.equal(forwarded.body.toOfficeId, 'SOURCE');
  assert.equal((await act('/process-note', { action: 'complete_document' }, 'Office', 'OTHER')).status, 409);
  await receive('Office', 'SOURCE');
  assert.equal((await act('/process-note', { action: 'complete_document' }, 'Office', 'SOURCE')).status, 200);
  assert.equal((await request('/archives', 'POST', { documentId: original.id, finalAttachmentId: original.scannedFiles[0].id })).status, 200);
});

integration('Figure 5: an information request cannot waive a document type signature', async () => {
  await raw.DocumentTypeModel.create({ id: 'INFORMATION-SIGN', category: 'Signature fixture', requiresMayorApproval: true });
  const saved = await request('/documents', 'POST', { subject: 'Signature fixture', senderName: 'Fixture',
    destinationOfficeId: 'MAYOR', documentTypeId: 'INFORMATION-SIGN', requestedMayorAction: 'information',
    scannedFiles: [{ name: 'test.png', dataUrl: png }] }, 'Office');
  assert.equal(saved.status, 201, saved.text);
  const delivery = await raw.TransmissionModel.findOne({ where: { documentId: saved.body.id } });
  assert.equal((await request('/transmissions/' + delivery.id, 'PUT', { confirmReceipt: true }, 'Mayor', 'MAYOR')).status, 200);
  assert.equal((await request('/documents/' + saved.body.id + '/process-note', 'POST', { action: 'complete_document' }, 'Mayor', 'MAYOR')).status, 409);
});

integration('Figure 5: Admin local intake requires receipt and a separate receiving office is handed off', async () => {
  const register = destinationOfficeId => request('/documents', 'POST', {
    subject: 'Admin intake', senderName: 'Fixture', documentTypeId: 'TYPE', destinationOfficeId,
    scannedFiles: [{ name: 'fixture.png', dataUrl: png }],
  });
  assert.equal((await register(undefined)).status, 400);
  const delivered = await register('OTHER');
  assert.equal(delivered.status, 201, delivered.text);
  assert.equal(await raw.TransmissionModel.count({ where: { documentId: delivered.body.id, toOfficeId: 'OTHER' } }), 1);
  const local = await register('SOURCE');
  assert.equal(local.status, 201, local.text);
  assert.equal(local.body.localReceiptRequired, true);
  const resource = '/documents/' + local.body.id;
  assert.equal((await request(resource + '/process-note', 'POST', { action: 'complete_document' })).status, 409);
  assert.equal((await request(resource + '/receive-local', 'POST', { confirmReceipt: true }, 'Mayor', 'MAYOR')).status, 403);
  const receipts = await Promise.all([1, 2].map(() => request(resource + '/receive-local', 'POST', { confirmReceipt: true })));
  assert.deepEqual(receipts.map(result => result.status), [200, 200]);
  const row = await raw.DocumentModel.findByPk(local.body.id);
  assert.equal(row.timeline.filter(event => event.action === 'document_received_local').length, 1);
  assert.equal(await raw.LogModel.count({ where: { action: 'document_received_local', referenceId: local.body.id } }), 1);
  assert.equal(await raw.TransmissionModel.count({ where: { documentId: row.id } }), 0);
  assert.equal((await request(resource + '/process-note', 'POST', { action: 'complete_document' })).status, 200);
});

integration('Figure 5: changing a type leaves active requirements intact and approval is distinct from signature', async () => {
  const register = id => request('/documents', 'POST', { subject: 'Decision intake', senderName: 'Fixture', documentTypeId: id,
    destinationOfficeId: 'OTHER', scannedFiles: [{ name: 'fixture.png', dataUrl: png }] }, 'Receptionist');
  for (const requirement of ['approval', 'signature']) {
    const id = 'MODE-' + requirement;
    assert.equal((await request('/document-types', 'POST', { id, category: id, mayorRequirement: requirement })).status, 200);
    const saved = await register(id);
    assert.equal(saved.status, 201, saved.text);
    assert.equal(saved.body.mayorRequirement, requirement);
    assert.equal((await request('/document-types/' + id, 'PUT', { mayorRequirement: 'direct' })).status, 200);
    const delivery = await raw.TransmissionModel.findOne({ where: { documentId: saved.body.id } });
    assert.equal((await request('/transmissions/' + delivery.id, 'PUT', { confirmReceipt: true }, 'Mayor', 'MAYOR')).status, 200);
    const resource = '/documents/' + saved.body.id;
    const decision = action => request(resource + '/process-note', 'POST', { action }, 'Mayor', 'MAYOR');
    assert.equal((await request(resource + '/send', 'POST', { toOfficeIds: ['OTHER'] }, 'Mayor', 'MAYOR')).status, 400);
    assert.equal((await request('/transmissions', 'POST', { documentId: saved.body.id, fromOfficeId: 'MAYOR', toOfficeId: 'OTHER' }, 'Mayor', 'MAYOR')).status, 400);
    assert.equal((await decision(requirement === 'signature' ? 'approve_document' : 'sign_document')).status, 409);
    assert.equal((await decision(requirement === 'signature' ? 'sign_document' : 'approve_document')).status, 200);
    assert.equal((await request('/transmissions', 'POST', { documentId: saved.body.id, fromOfficeId: 'MAYOR', toOfficeId: 'OTHER' }, 'Admin', 'SOURCE')).status, 403);
    assert.equal((await request(resource + '/send', 'POST', { toOfficeIds: ['SOURCE'] }, 'Mayor', 'MAYOR')).status, 409);
    assert.equal((await request(resource + '/send', 'POST', { toOfficeIds: ['OTHER'] }, 'Mayor', 'MAYOR')).status, 200);
    const future = await register(id);
    assert.equal(future.body.mayorRequirement, 'direct');
  }
});

integration('Figure 5: archive records the selected file and protects it after restore', async () => {
  const files = [{ id: 'ORIGINAL', name: 'original.png', dataUrl: png }, { id: 'FINAL', name: 'final.png', dataUrl: png }];
  await fixture('PINNED-COPY', { status: 'Completed', completedAt: new Date().toISOString(), scannedFiles: files });
  const archive = finalAttachmentId => request('/archives', 'POST', { documentId: 'PINNED-COPY', finalAttachmentId });
  assert.equal((await archive()).status, 400);
  assert.equal((await archive('WRONG')).status, 409);
  const saved = await archive('FINAL');
  assert.equal(saved.status, 200, saved.text);
  assert.equal(saved.body.finalAttachmentId, 'FINAL');
  assert.equal((await request('/archives/' + saved.body.id, 'DELETE')).status, 200);
  assert.equal((await request('/documents/PINNED-COPY', 'PUT', { scannedFiles: [files[0]] })).status, 409);
  assert.equal((await archive('FINAL')).status, 200);
});

integration('Figure 5: software scan registration returns the actual Mayor handoff and final destination', async () => {
  await raw.DocumentTypeModel.create({ id: 'SCAN-APPROVAL', category: 'Approval fixture for uploaded image', mayorRequirement: 'approval' });
  const saved = await request('/documents/scanner', 'POST', { document: { subject: 'Uploaded image fixture',
    senderName: 'Fixture', documentTypeId: 'SCAN-APPROVAL', destinationOfficeId: 'OTHER',
    scannedFiles: [{ name: 'fixture.png', dataUrl: png }] } }, 'Receptionist');
  assert.equal(saved.status, 201, saved.text);
  assert.equal(saved.body.document.mayorRequirement, 'approval');
  assert.equal(saved.body.document.status, 'In Transit');
  assert.equal(saved.body.document.destinationOfficeId, 'MAYOR');
  assert.equal(saved.body.document.requiredDestinationOfficeId, 'OTHER');
  assert.equal(saved.body.transmission.toOfficeId, 'MAYOR');
});

integration('Audit follow-up: registration visits Mayor before the requested final office', async () => {
  await raw.DocumentTypeModel.create({ id: 'REQUIRES-APPROVAL', category: 'Synthetic approval', requiresMayorApproval: true, requiresMayorReception: true });
  for (const [role, endpoint] of [['Office', '/documents'], ['Receptionist', '/documents'], ['Receptionist', '/documents/scanner']]) {
    const result = await request(endpoint, 'POST', { subject: 'Synthetic approval route', senderName: 'Synthetic',
      documentTypeId: 'REQUIRES-APPROVAL', destinationOfficeId: 'OTHER', scannedFiles: [{ name: 'test.png', dataUrl: png }] }, role);
    assert.equal(result.status, 201, result.text);
    const doc = endpoint.endsWith('scanner') ? result.body.document : result.body;
    assert.deepEqual(doc.routePlan, ['SOURCE', 'MAYOR', 'OTHER']);
    if (role === 'Receptionist') assert.equal(doc.intakeOfficeId, 'SOURCE');
    let deliveries = await raw.TransmissionModel.findAll({ where: { documentId: doc.id } });
    assert.deepEqual(deliveries.map(row => row.toOfficeId), ['MAYOR']);
    assert.equal((await request(`/transmissions/${deliveries[0].id}`, 'PUT', { confirmReceipt: true }, 'Mayor', 'MAYOR')).status, 200);
    assert.equal((await request(`/documents/${doc.id}/send`, 'POST', { toOfficeIds: ['OTHER'] }, 'Mayor', 'MAYOR')).status, 400);
    assert.equal((await request(`/documents/${doc.id}/process-note`, 'POST', { action: 'sign_document' }, 'Mayor', 'MAYOR')).status, 200);
    assert.equal((await request(`/documents/${doc.id}/process-note`, 'POST', { action: 'complete_document' }, 'Mayor', 'MAYOR')).status, 409);
    assert.equal((await request(`/documents/${doc.id}/send`, 'POST', { toOfficeIds: ['OTHER'] }, 'Mayor', 'MAYOR')).status, 200);
    deliveries = await raw.TransmissionModel.findAll({ where: { documentId: doc.id, toOfficeId: 'OTHER' } });
    assert.equal(deliveries.length, 1);
    assert.equal((await request(`/transmissions/${deliveries[0].id}`, 'PUT', { confirmReceipt: true }, 'Office', 'OTHER')).status, 200);
    assert.equal((await request(`/documents/${doc.id}/process-note`, 'POST', { action: 'complete_document' }, 'Office', 'OTHER')).status, 200);
  }
});

integration('Figure 5: a saved capture cannot skip required registration', async () => {
  const rawCapture = await fixture('CAPTURE-DRAFT', { documentDirection: 'Incoming', intakeStatus: 'Pending Review',
    intakeOfficeId: 'SOURCE', timeline: [{ action: 'hardware_scan' }] });
  const resource = `/documents/${rawCapture.id}`;
  assert.equal((await request(resource, 'PUT', { intakeStatus: 'Approved' }, 'Receptionist')).status, 403);
  assert.equal((await request(resource + '/verify', 'POST', { intakeStatus: 'Approved' }, 'Admin')).status, 409);
  assert.equal((await request(resource + '/send', 'POST', { toOfficeIds: ['OTHER'] }, 'Admin')).status, 400);
  assert.equal((await raw.DocumentModel.findByPk(rawCapture.id)).intakeStatus, 'Pending Review');
});

integration('Figure 5: a location observation does not transfer custody or record receipt', async () => {
  const doc = await fixture('LOCATION-OBSERVATION', { requiredDestinationOfficeId: 'OTHER', destinationReceiptConfirmed: false });
  const event = await request('/device-events', 'POST', {
    deviceId: 'FIXTURE-LOCATION-INPUT', eventType: 'rfid_detected', documentId: doc.id, officeId: 'OTHER',
  });
  assert.equal(event.status, 201, event.text);
  const snapshot = await raw.DocumentModel.findByPk(doc.id);
  assert.equal(snapshot.lastDetectedOfficeId, 'OTHER');
  assert.equal(snapshot.currentOfficeId, 'SOURCE');
  assert.equal(snapshot.destinationReceiptConfirmed, false);
});

integration('Audit follow-up: generic signing succeeds once and invalidates despite notification failure', async () => {
  for (const [before, after] of [['For Signing', 'Signed'], ['For Filing', 'Acknowledged']]) {
    const id = 'GENERIC-' + after;
    await fixture(id, { status: before, currentOfficeId: 'MAYOR' });
    for (const failure of [false, true]) {
      await raw.DocumentModel.update({ status: before, timeline: [], mayorApprovalCleared: false }, { where: { id } });
      const previousInvalidations = invalidations;
      failNotifications = failure;
      try {
        const result = await request(`/documents/${id}`, 'PUT', { status: after }, 'Mayor', 'MAYOR');
        assert.equal(result.status, 200, result.text);
        const saved = await raw.DocumentModel.findByPk(id);
        assert.equal(saved.status, after); assert.equal(saved.timeline.length, 1);
        assert.ok(invalidations > previousInvalidations);
      } finally { failNotifications = false; }
    }
  }
});

integration('Figure 5: outgoing approval resubmission supports repeated rejection and one-step Mayor approval', async () => {
  const created = await request('/documents', 'POST', {
    subject: 'Outgoing approval resubmission', senderName: 'Office Staff', destinationOfficeId: 'OTHER',
    requestedMayorAction: 'approval', scannedFiles: [{ name: 'fixture.png', dataUrl: png }],
  }, 'Office', 'SOURCE');
  assert.equal(created.status, 201, created.text);
  const id = created.body.id;
  const resource = '/documents/' + id;
  const receive = async (role, office) => {
    const delivery = await raw.TransmissionModel.findOne({ where: { documentId: id, toOfficeId: office, receivedBy: null } });
    assert.ok(delivery);
    assert.equal((await request('/transmissions/' + delivery.id, 'PUT', { confirmReceipt: true }, role, office)).status, 200);
  };

  for (const round of ['First', 'Second']) {
    await receive('Mayor', 'MAYOR');
    const atMayor = await raw.DocumentModel.findByPk(id);
    assert.equal(atMayor.status, 'Received');
    assert.equal(atMayor.intakeStatus, 'Approved');
    assert.equal(atMayor.mayorApprovalCleared, false);
    const rejected = await request(resource + '/verify', 'POST', { intakeStatus: 'Rejected', rejectionReason: `${round} missing annex` }, 'Mayor', 'MAYOR');
    assert.equal(rejected.status, 200, rejected.text);
    await receive('Office', 'SOURCE');
    const resubmitted = await request(resource + '/resubmit', 'POST', { correctionNote: `${round} correction attached` }, 'Office', 'SOURCE');
    assert.equal(resubmitted.status, 200, resubmitted.text);
    assert.equal(resubmitted.body.intakeStatus, 'Approved');
    assert.equal(resubmitted.body.preTransitStatus, 'Received');
  }

  await receive('Mayor', 'MAYOR');
  const approved = await request(resource + '/process-note', 'POST', { action: 'approve_document' }, 'Mayor', 'MAYOR');
  assert.equal(approved.status, 200, approved.text);
  assert.equal(approved.body.mayorApprovalCleared, true);
  assert.equal((await request(resource + '/send', 'POST', { toOfficeIds: ['OTHER'] }, 'Mayor', 'MAYOR')).status, 200);
});

integration('Figure 5: DELETE blocks archived records and confirmed receipts while allowing unreceived drafts', async () => {
  const register = subject => request('/documents', 'POST', {
    subject, senderName: 'Fixture', destinationOfficeId: 'OTHER', scannedFiles: [{ name: 'fixture.png', dataUrl: png }],
  }, 'Office', 'SOURCE');

  const draft = await register('Unreceived draft');
  assert.equal(draft.status, 201, draft.text);
  assert.equal((await request('/documents/' + draft.body.id, 'DELETE')).status, 200);
  assert.equal(await raw.DocumentModel.count({ where: { id: draft.body.id } }), 0);
  assert.equal(await raw.TransmissionModel.count({ where: { documentId: draft.body.id } }), 0);

  const received = await register('Received document');
  assert.equal(received.status, 201, received.text);
  const delivery = await raw.TransmissionModel.findOne({ where: { documentId: received.body.id, toOfficeId: 'OTHER' } });
  assert.equal((await request('/transmissions/' + delivery.id, 'PUT', { confirmReceipt: true }, 'Office', 'OTHER')).status, 200);
  assert.equal((await request('/documents/' + received.body.id, 'DELETE')).status, 409);
  assert.equal(await raw.DocumentModel.count({ where: { id: received.body.id } }), 1);

  await fixture('DELETE-LOCAL', { status: 'Received', localReceiptRequired: true, localReceiptConfirmed: true, destinationReceiptConfirmed: true });
  assert.equal((await request('/documents/DELETE-LOCAL', 'DELETE')).status, 409);
  assert.equal(await raw.DocumentModel.count({ where: { id: 'DELETE-LOCAL' } }), 1);

  await fixture('DELETE-ARCHIVED', { status: 'Completed', completedAt: new Date().toISOString(), scannedImageUrl: png });
  assert.equal((await request('/documents/DELETE-ARCHIVED', 'DELETE')).status, 409);
  assert.equal((await request('/archives', 'POST', { documentId: 'DELETE-ARCHIVED', finalAttachmentId: 'DELETE-ARCHIVED-scan' })).status, 200);
  assert.equal((await request('/documents/DELETE-ARCHIVED', 'DELETE')).status, 409);
  assert.equal(await raw.DocumentModel.count({ where: { id: 'DELETE-ARCHIVED' } }), 1);
  assert.equal(await raw.ArchiveModel.count({ where: { documentId: 'DELETE-ARCHIVED' } }), 1);
});

integration('Figure 5: PUT enforces holding custody and non-transit edits for Mayor and Receptionist', async () => {
  const created = await request('/documents', 'POST', {
    subject: 'Custody edit parity', senderName: 'Fixture', destinationOfficeId: 'OTHER',
    documentTypeId: 'TYPE', scannedFiles: [{ name: 'fixture.png', dataUrl: png }],
  }, 'Receptionist', 'SOURCE');
  assert.equal(created.status, 201, created.text);
  const id = created.body.id;

  // In Transit: neither sending Receptionist nor Mayor can edit; Admin still can.
  assert.equal((await request('/documents/' + id, 'PUT', { remarks: 'Early edit' }, 'Receptionist', 'SOURCE')).status, 403);
  assert.equal((await request('/documents/' + id, 'PUT', { remarks: 'Mayor transit edit' }, 'Mayor', 'MAYOR')).status, 403);

  // Held by OTHER: Mayor cannot edit another office's record.
  const delivery = await raw.TransmissionModel.findOne({ where: { documentId: id, toOfficeId: 'OTHER' } });
  assert.equal((await request('/transmissions/' + delivery.id, 'PUT', { confirmReceipt: true }, 'Office', 'OTHER')).status, 200);
  assert.equal((await request('/documents/' + id, 'PUT', { remarks: 'Mayor wrong office' }, 'Mayor', 'MAYOR')).status, 403);
  assert.equal((await request('/documents/' + id, 'PUT', { remarks: 'Admin edit allowed' }, 'Admin', 'MAYOR')).status, 200);

  // Held by MAYOR (not In Transit): Mayor can edit/attach signed copy.
  assert.equal((await request('/documents/' + id + '/send', 'POST', { toOfficeIds: ['MAYOR'] }, 'Office', 'OTHER')).status, 200);
  const toMayor = await raw.TransmissionModel.findOne({ where: { documentId: id, toOfficeId: 'MAYOR', receivedBy: null } });
  assert.equal((await request('/transmissions/' + toMayor.id, 'PUT', { confirmReceipt: true }, 'Mayor', 'MAYOR')).status, 200);
  assert.equal((await request('/documents/' + id, 'PUT', { remarks: 'Signed scan attached' }, 'Mayor', 'MAYOR')).status, 200);
});

integration('Figure 5: complete_document logs activity, notifies approval roles, and is idempotent on replay', async () => {
  await fixture('COMPLETE-IDEMPOTENT');
  const operationId = randomUUID();
  const complete = () => request('/documents/COMPLETE-IDEMPOTENT/process-note', 'POST', { action: 'complete_document', operationId });
  const concurrent = await Promise.all([complete(), complete()]);
  assert.ok(concurrent.some(r => r.status === 200), JSON.stringify(concurrent));
  assert.ok(concurrent.every(r => [200, 409].includes(r.status)), JSON.stringify(concurrent));
  const replay = await complete();
  assert.equal(replay.status, 200, replay.text);
  assert.equal(replay.body.status, 'Completed');

  const saved = await raw.DocumentModel.findByPk('COMPLETE-IDEMPOTENT');
  assert.equal(saved.timeline.filter(event => event.action === 'complete_document' && event.operationId === operationId).length, 1);

  const logs = await raw.LogModel.findAll({ where: { action: 'complete_document', referenceId: 'COMPLETE-IDEMPOTENT' } });
  assert.equal(logs.length, 1);
  assert.match(logs[0].details, /Completed processing:/);

  const notifications = await raw.NotificationModel.findAll({ where: { referenceId: 'COMPLETE-IDEMPOTENT', title: 'Document ready to archive' } });
  assert.deepEqual(notifications.map(n => n.role).sort(), ['Admin', 'Mayor']);
  assert.ok(notifications.every(n => n.type === 'success' && n.referenceType === 'document' && n.page === 'documents'));
});

integration('Late AI enrichment enriches Pending Review scans but skips already-registered documents', async () => {
  await fixture('AI-ENRICH-PENDING', { intakeStatus: 'Pending Review', subject: 'Scanned Document', senderName: 'Scanner Device', dateReceived: '2026-10-01', documentTypeId: 'TYPE' });
  const enriched = await request('/devices/scans/AI-ENRICH-PENDING', 'PUT', {
    extractedTitle: 'AI Enriched Title', extractedSender: 'Juan Dela Cruz', extractedDate: '2026-10-02', documentTypeId: 'TYPE',
  });
  assert.equal(enriched.status, 200, enriched.text);
  assert.equal(enriched.body.skipped, undefined);
  assert.equal(enriched.body.document.subject, 'AI Enriched Title');
  assert.equal(enriched.body.document.senderName, 'Juan Dela Cruz');
  assert.equal(enriched.body.document.dateReceived, '2026-10-02');
  assert.equal(await raw.LogModel.count({ where: { action: 'document_ai_enriched', referenceId: 'AI-ENRICH-PENDING' } }), 1);

  await fixture('AI-ENRICH-REGISTERED', { intakeStatus: 'Approved', subject: 'Staff Confirmed Subject', senderName: 'Staff Confirmed Sender', dateReceived: '2026-10-05', documentTypeId: 'TYPE' });
  await raw.DocumentTypeModel.create({ id: 'AI-OTHER-TYPE', category: 'AI Other Type', requiresMayorApproval: false });
  const prevInvalidations = invalidations;
  const skipped = await request('/devices/scans/AI-ENRICH-REGISTERED', 'PUT', {
    extractedTitle: 'Stale AI Title', extractedSender: 'Stale AI Sender', extractedDate: '2026-09-01', documentTypeId: 'AI-OTHER-TYPE',
  });
  assert.equal(skipped.status, 200, skipped.text);
  assert.equal(skipped.body.skipped, 'already-registered');
  const saved = await raw.DocumentModel.findByPk('AI-ENRICH-REGISTERED');
  assert.equal(saved.subject, 'Staff Confirmed Subject');
  assert.equal(saved.senderName, 'Staff Confirmed Sender');
  assert.equal(saved.dateReceived, '2026-10-05');
  assert.equal(saved.documentTypeId, 'TYPE');
  assert.equal(await raw.LogModel.count({ where: { action: 'document_ai_enriched', referenceId: 'AI-ENRICH-REGISTERED' } }), 0);
  assert.equal(invalidations, prevInvalidations);
});

integration('Shared Mayor-office reject, return-to-sender, and resubmit restores destinationOfficeId for public tracking', async () => {
  await raw.DocumentTypeModel.create({ id: 'SHARED-MAYOR-SIGN', category: 'Shared Mayor Sign', requiresMayorApproval: true });
  const created = await request('/documents', 'POST', {
    subject: 'Shared Mayor intake', senderName: 'External Citizen', destinationOfficeId: 'OTHER',
    documentTypeId: 'SHARED-MAYOR-SIGN', scannedFiles: [{ name: 'fixture.png', dataUrl: png }],
  }, 'Receptionist', 'MAYOR');
  assert.equal(created.status, 201, created.text);
  const id = created.body.id;
  assert.equal((await request(`/documents/${id}/receive-local`, 'POST', { confirmReceipt: true }, 'Mayor', 'MAYOR')).status, 200);
  assert.equal((await request(`/documents/${id}/verify`, 'POST', { intakeStatus: 'Rejected', rejectionReason: 'Missing signature annex' }, 'Mayor', 'MAYOR')).status, 200);
  const returned = await request(`/documents/${id}/return-to-sender`, 'POST', {}, 'Receptionist', 'MAYOR');
  assert.equal(returned.status, 200, returned.text);
  assert.equal(returned.body.destinationOfficeId, '');

  const resubmitted = await request(`/documents/${id}/resubmit`, 'POST', { correctionNote: 'Attached corrected annex' }, 'Receptionist', 'MAYOR');
  assert.equal(resubmitted.status, 200, resubmitted.text);
  assert.equal(resubmitted.body.destinationOfficeId, 'OTHER');

  const { publicRecord } = require('../routes/tracking');
  const offices = (await raw.OfficeModel.findAll()).map(row => row.toJSON());
  const tracked = publicRecord(resubmitted.body, offices, []);
  assert.equal(tracked.destinationOffice, 'OTHER');
  assert.notEqual(tracked.destinationOffice, 'Not recorded');
});

integration('register-scan logs staff document_scanned activity and notifies local receipt once on replay', async () => {
  const deviceId = 'REGSIDE-TEST';
  const pdf = [{ name: 'registered.pdf', type: 'application/pdf', dataUrl: 'data:application/pdf;base64,JVBERi0xLjQKJSVFT0YK' }];
  const captureScan = async (cmdId) => {
    assert.equal((await request('/commands', 'POST', { id: cmdId, deviceId, command: 'SCAN', payload: { officeId: 'SOURCE' } })).status, 201);
    const uploaded = await request('/devices/scans', 'POST', { deviceId, commandId: cmdId, attachment: { name: `${cmdId}.png`, type: 'image/png', dataUrl: png } });
    assert.equal(uploaded.status, 201, uploaded.text);
    return uploaded.body.document;
  };

  const localScan = await captureScan('REGSIDE-LOCAL');
  const localBody = {
    subject: 'Local scan registration', senderName: 'Walk-in Sender', destinationOfficeId: 'SOURCE', documentTypeId: 'TYPE',
    scannedFiles: pdf, scannerRegistration: { originalPageIds: localScan.scannedFiles.map(p => p.id), commandIds: ['REGSIDE-LOCAL'], retake: false },
  };
  assert.equal((await request(`/documents/${localScan.id}/register-scan`, 'POST', localBody)).status, 200);
  assert.equal((await request(`/documents/${localScan.id}/register-scan`, 'POST', localBody)).status, 200);
  const localLogs = await raw.LogModel.findAll({ where: { action: 'document_scanned', referenceId: localScan.id, userId: 'TEST-USER' } });
  assert.equal(localLogs.length, 1);
  assert.match(localLogs[0].details, /Registered scanned document: Local scan registration/);
  const localNotes = await raw.NotificationModel.findAll({ where: { referenceId: localScan.id, title: 'Document registered' } });
  assert.equal(localNotes.length, 1);
  assert.equal(localNotes[0].officeId, 'SOURCE');
  assert.equal(localNotes[0].referenceType, 'document');
  assert.equal(localNotes[0].page, 'documents');

  const routedScan = await captureScan('REGSIDE-ROUTED');
  const routedBody = {
    subject: 'Routed scan registration', senderName: 'Walk-in Sender', destinationOfficeId: 'OTHER', documentTypeId: 'TYPE',
    scannedFiles: pdf, scannerRegistration: { originalPageIds: routedScan.scannedFiles.map(p => p.id), commandIds: ['REGSIDE-ROUTED'], retake: false },
  };
  assert.equal((await request(`/documents/${routedScan.id}/register-scan`, 'POST', routedBody)).status, 200);
  assert.equal((await request(`/documents/${routedScan.id}/register-scan`, 'POST', routedBody)).status, 200);
  assert.equal(await raw.LogModel.count({ where: { action: 'document_scanned', referenceId: routedScan.id, userId: 'TEST-USER' } }), 1);
  assert.equal(await raw.NotificationModel.count({ where: { referenceId: routedScan.id, title: 'Document registered' } }), 0);
});

integration('PUT /documents/:id freezes mayorRequirement when changing documentTypeId on a legacy signature document', async () => {
  await raw.DocumentTypeModel.create({ id: 'LEGACY-SIGN-TYPE', category: 'Legacy Signature', requiresMayorApproval: true });
  await fixture('LEGACY-FREEZE-DOC', {
    currentOfficeId: 'MAYOR', originOfficeId: 'SOURCE', destinationOfficeId: 'MAYOR', requiredDestinationOfficeId: 'OTHER',
    destinationReceiptConfirmed: false, status: 'Received', documentTypeId: 'LEGACY-SIGN-TYPE', mayorRequirement: null, mayorApprovalCleared: false,
  });

  const edited = await request('/documents/LEGACY-FREEZE-DOC', 'PUT', { documentTypeId: 'TYPE' }, 'Mayor', 'MAYOR');
  assert.equal(edited.status, 200, edited.text);
  assert.equal(edited.body.documentTypeId, 'TYPE');
  assert.equal(edited.body.mayorRequirement, 'signature');

  const sendBlocked = await request('/documents/LEGACY-FREEZE-DOC/send', 'POST', { toOfficeIds: ['OTHER'] }, 'Mayor', 'MAYOR');
  assert.equal(sendBlocked.status, 400, sendBlocked.text);

  await fixture('LEGACY-CLEAR-TYPE', {
    currentOfficeId: 'MAYOR', originOfficeId: 'SOURCE', destinationOfficeId: 'MAYOR', requiredDestinationOfficeId: 'OTHER',
    destinationReceiptConfirmed: false, status: 'Received', documentTypeId: 'LEGACY-SIGN-TYPE', mayorRequirement: null, mayorApprovalCleared: false,
  });
  const cleared = await request('/documents/LEGACY-CLEAR-TYPE', 'PUT', { documentTypeId: '' }, 'Admin', 'MAYOR');
  assert.equal(cleared.status, 200, cleared.text);
  assert.equal(cleared.body.mayorRequirement, 'signature');

  await fixture('PENDING-SCAN-EDIT', {
    currentOfficeId: 'SOURCE', originOfficeId: 'SOURCE', status: 'Received', intakeStatus: 'Pending Review',
    documentTypeId: 'TYPE', mayorRequirement: null,
  });
  const pendingEdit = await request('/documents/PENDING-SCAN-EDIT', 'PUT', { documentTypeId: 'LEGACY-SIGN-TYPE' }, 'Admin', 'SOURCE');
  assert.equal(pendingEdit.status, 200, pendingEdit.text);
  assert.equal(pendingEdit.body.mayorRequirement, null);
});

integration('Receipt confirmation sends Route acknowledged notification pointing to the document', async () => {
  const created = await request('/documents', 'POST', {
    subject: 'Route ack notification fixture', senderName: 'Fixture', destinationOfficeId: 'OTHER',
    documentTypeId: 'TYPE', scannedFiles: [{ name: 'fixture.png', dataUrl: png }],
  }, 'Office', 'SOURCE');
  assert.equal(created.status, 201, created.text);
  const doc = created.body;
  const delivery = await raw.TransmissionModel.findOne({ where: { documentId: doc.id, toOfficeId: 'OTHER' } });
  assert.ok(delivery);

  const incomingNote = await raw.NotificationModel.findOne({ where: { officeId: 'OTHER', title: 'Incoming document route', referenceId: delivery.id } });
  assert.ok(incomingNote);
  assert.equal(incomingNote.referenceType, 'transmission');
  assert.equal(incomingNote.page, 'transmissions');

  const receipt = await request(`/transmissions/${delivery.id}`, 'PUT', { confirmReceipt: true }, 'Office', 'OTHER');
  assert.equal(receipt.status, 200, receipt.text);

  const ackNote = await raw.NotificationModel.findOne({ where: { userId: 'TEST-USER', title: 'Route acknowledged', referenceId: doc.id } });
  assert.ok(ackNote);
  assert.equal(ackNote.officeId, null);
  assert.equal(ackNote.referenceType, 'document');
  assert.equal(ackNote.referenceId, doc.id);
  assert.equal(ackNote.page, 'documents');
});
