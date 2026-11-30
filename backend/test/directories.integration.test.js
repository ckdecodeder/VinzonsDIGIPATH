const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');

const url = process.env.WORKFLOW_TEST_DATABASE_URL;
test('directory changes through the HTTP API', { skip: !url, timeout: 30000 }, async t => {
  assert.match(new URL(url).pathname, /_test(?:_|$)/);
  process.env.DATABASE_URL = url;
  const schema = 'directories_test_' + randomUUID().replaceAll('-', '');
  const { sequelize } = require('../config/db');
  sequelize.options.define.schema = schema;
  await sequelize.createSchema(schema);
  t.after(async () => {
    try { await sequelize.dropSchema(schema, { cascade: true }); }
    finally { await sequelize.close(); }
  });
  const { OfficeModel, DocumentModel, DocumentTypeModel, LogModel } = require('../models')._sequelizeModels;
  await sequelize.sync();

  const events = [];
  t.mock.method(require('../utils/realtime'), 'broadcastDataInvalidate', keys => events.push(keys));
  t.mock.method(require('../middleware/auth'), 'protect', (req, res, next) => {
    req.user = { id: 'DIRECTORY-ADMIN', role: 'Admin' };
    next();
  });
  const express = require('express');
  const app = express();
  app.use(express.json());
  app.use('/offices', require('../routes/offices'));
  app.use('/types', require('../routes/documentTypes'));
  app.use((err, req, res, next) => res.status(err.status || 500).json({ message: err.message }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const request = async (method, path, body) => {
    const result = await fetch('http://127.0.0.1:' + server.address().port + path, {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    return { status: result.status, body: await result.json() };
  };
  const document = (id, fields) => ({ id, trackingNumber: id, subject: 'Synthetic document', ...fields });

  await t.test('a failed activity log rolls back each directory mutation and suppresses its event', async () => {
    for (const [path, model, field, collection] of [
      ['/offices', OfficeModel, 'name', 'offices'], ['/types', DocumentTypeModel, 'category', 'document-types'],
    ]) {
      for (const method of ['POST', 'PUT', 'DELETE']) {
        const id = collection + '-' + method;
        if (method !== 'POST') await model.create({ id, [field]: 'Original' });
        const route = path + (method === 'POST' ? '' : '/' + id);
        const payload = method === 'DELETE' ? undefined : { ...(method === 'POST' ? { id } : {}), [field]: 'Updated' };
        const before = events.length;
        LogModel.afterCreate('test-rollback', () => { throw new Error('Injected log failure'); });
        try { assert.equal((await request(method, route, payload)).status, 500); }
        finally { LogModel.removeHook('afterCreate', 'test-rollback'); }
        assert.equal((await model.findByPk(id))?.get(field), method === 'POST' ? undefined : 'Original');
        assert.equal(await LogModel.count({ where: { referenceId: id } }), 0);
        assert.equal(events.length, before);
        assert.equal((await request(method, route, payload)).status, 200);
        assert.equal((await model.findByPk(id))?.get(field), method === 'DELETE' ? undefined : 'Updated');
        assert.equal(await LogModel.count({ where: { referenceId: id } }), 1);
        assert.deepEqual(events.slice(before), [[collection, 'logs']]);
      }
    }
  });

  await t.test('both approval flags require JSON booleans and support omission', async () => {
    const create = await request('POST', '/types', { id: 'FLAGS', category: 'Flags' });
    assert.equal(create.status, 200);
    for (const field of ['requiresMayorApproval', 'requiresMayorReception']) {
      assert.equal(create.body[field], false);
      for (const value of [true, false]) {
        const added = await request('POST', '/types', { category: 'Synthetic type', [field]: value });
        assert.equal(added.status, 200);
        assert.equal(added.body[field], value);
      }
      for (const value of ['false', 0, null]) {
        for (const method of ['POST', 'PUT']) {
          const response = await request(method, method === 'POST' ? '/types' : '/types/FLAGS', { category: 'Flags', [field]: value });
          assert.equal(response.status, 400);
          assert.match(response.body.message, new RegExp(field));
        }
      }
      assert.equal((await request('PUT', '/types/FLAGS', { [field]: true })).body[field], true);
      assert.equal((await request('PUT', '/types/FLAGS', { category: 'Edited' })).body[field], true);
      assert.equal((await request('PUT', '/types/FLAGS', { [field]: false })).body[field], false);
    }
  });

  await t.test('future route steps, queued offices and unconfirmed destinations protect an office', async () => {
    for (const id of ['RECEPTION', 'MAYOR', 'FINAL', 'PAST', 'QUEUED', 'REQUIRED', 'FREE']) await OfficeModel.create({ id, name: id });
    await DocumentModel.create(document('PLANNED', { originOfficeId: 'RECEPTION', currentOfficeId: 'MAYOR', destinationOfficeId: 'MAYOR',
      routePlan: ['RECEPTION', 'PAST', 'MAYOR', 'FINAL'], routeStep: 2 }));
    await DocumentModel.create(document('LEGACY', { requiredDestinationOfficeId: 'REQUIRED', destinationReceiptConfirmed: null, routePlan: null }));
    await DocumentModel.create(document('SENT', { sendQueue: ['QUEUED'] }));
    for (const id of ['FINAL', 'QUEUED', 'REQUIRED']) assert.equal((await request('DELETE', '/offices/' + id)).status, 409, id);
    for (const id of ['FREE', 'PAST']) assert.equal((await request('DELETE', '/offices/' + id)).status, 200, id);
    // A historical missing identifier does not prevent an unrelated metadata edit.
    const legacy = await DocumentModel.create(document('OLD', { currentOfficeId: 'REMOVED' }), { hooks: false });
    await legacy.update({ subject: 'Corrected subject' });
  });

  await t.test('assignment and deletion serialize in both acquisition orders', async () => {
    const { Document } = require('../models');
    for (const id of ['ASSIGN-FIRST', 'DELETE-FIRST']) await OfficeModel.create({ id, name: id });
    const assigned = await sequelize.transaction();
    try {
      await DocumentModel.create(document('RACE-A', { routePlan: ['SOURCE', 'ASSIGN-FIRST'], routeStep: 0 }), { transaction: assigned });
      const deletionStarted = Promise.withResolvers();
      OfficeModel.beforeFind('deleting-office', options => { if (options.lock) deletionStarted.resolve(); });
      const deleting = request('DELETE', '/offices/ASSIGN-FIRST');
      await deletionStarted.promise;
      await assigned.commit();
      assert.equal((await deleting).status, 409);
    } finally {
      OfficeModel.removeHook('beforeFind', 'deleting-office');
      if (!assigned.finished) await assigned.rollback();
    }
    const deleteHasLock = Promise.withResolvers();
    const resumeDelete = Promise.withResolvers();
    LogModel.afterCreate('hold-delete', async () => { deleteHasLock.resolve(); await resumeDelete.promise; });
    try {
      const deleting = request('DELETE', '/offices/DELETE-FIRST');
      await deleteHasLock.promise;
      const checkingReference = Promise.withResolvers();
      OfficeModel.beforeFind('assigning-office', options => { if (options.lock) checkingReference.resolve(); });
      const saving = assert.rejects(new Document(document('RACE-B', { routePlan: ['SOURCE', 'DELETE-FIRST'], routeStep: 0 })).save(),
        { status: 409 });
      await checkingReference.promise;
      resumeDelete.resolve();
      assert.equal((await deleting).status, 200);
      await saving;
      assert.equal(await DocumentModel.findByPk('RACE-B'), null);
    } finally {
      resumeDelete.resolve();
      OfficeModel.removeHook('beforeFind', 'assigning-office');
      LogModel.removeHook('afterCreate', 'hold-delete');
    }
  });

  await t.test('editing a document type freezes active legacy documents even with non-PH sender contacts', async () => {
    await DocumentTypeModel.create({ id: 'LEGACY-TYPE', category: 'Legacy Memo', mayorRequirement: 'signature', requiresMayorApproval: true });
    await DocumentModel.create(document('LEGACY-SMS-DOC', {
      documentTypeId: 'LEGACY-TYPE',
      status: 'For Signing',
      mayorRequirement: null,
      notifySender: true,
      senderNotificationConsent: true,
      senderNotificationChannels: ['sms'],
      senderContact: 'N/A',
    }), { hooks: false });

    const updated = await request('PUT', '/types/LEGACY-TYPE', { category: 'Legacy Memo', mayorRequirement: 'direct' });
    assert.equal(updated.status, 200, JSON.stringify(updated.body));
    assert.equal(updated.body.mayorRequirement, 'direct');

    const frozen = await DocumentModel.findByPk('LEGACY-SMS-DOC');
    assert.equal(frozen.get('mayorRequirement'), 'signature');
    await assert.rejects(frozen.update({ senderContact: 'invalid-phone' }), /Philippine mobile number/);
  });
});
