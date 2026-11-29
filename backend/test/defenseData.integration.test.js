const { test, before, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { Sequelize } = require('sequelize');
const express = require('express');

const url = process.env.WORKFLOW_TEST_DATABASE_URL;
const integration = (name, work) => test(name, { skip: !url }, work);
const schema = 'defense_data_' + randomUUID().replaceAll('-', '');
let db, raw, server, base, word, selectedRows = 0;

before(async () => {
  if (!url) return;
  assert.match(new URL(url).pathname, /_test(?:_|$)/);
  db = new Sequelize(url, { logging: false, define: { schema } });
  await db.createSchema(schema);
  require('../config/db').sequelize = db;
  raw = require('../models')._sequelizeModels;
  await db.sync();
  for (const model of Object.values(raw)) {
    model.addHook('afterFind', rows => { selectedRows += Array.isArray(rows) ? rows.length : Number(Boolean(rows)); });
  }

  mock.method(require('../middleware/auth'), 'protect', (req, res, next) => {
    req.user = { role: req.get('role') || 'Office', officeId: 'SOURCE', id: req.get('user') || 'READER' };
    next();
  });
  mock.method(require('../utils/helpers'), 'createLogEntry', async () => {});
  const renderer = require('../utils/reportDocx');
  const render = renderer.buildOfficialReportDocx;
  mock.method(renderer, 'buildOfficialReportDocx', data => { word = data; return render(data); });
  const app = express();
  app.use(express.json());
  for (const name of ['documents', 'logs', 'reports']) app.use('/' + name, require('../routes/' + name));
  app.use(require('../routes/notifications'));
  app.use((err, req, res, next) => res.status(err.status || 500).json({ message: err.message }));
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
  await raw.OfficeModel.bulkCreate(['SOURCE', 'OTHER'].map(id => ({ id, name: id + ' office' })));
});

after(async () => {
  if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
  if (db) { try { await db.dropSchema(schema, { cascade: true }); } finally { await db.close(); } }
  mock.restoreAll();
});

const request = (path, method = 'GET', headers = {}) => fetch(base + path, { method, headers });
const json = async response => { const data = await response.json(); assert.equal(response.status, 200, JSON.stringify(data)); return data; };
const document = (id, dateReceived, office = 'SOURCE') => ({
  id, trackingNumber: 'REF-' + id, subject: 'Subject ' + id, currentOfficeId: office,
  documentDirection: 'Incoming', status: 'Received', dateReceived, createdAt: '2026-10-01',
});

integration('overlapping bulk and individual notification reads are scoped, atomic and idempotent', async () => {
  await raw.NotificationModel.bulkCreate([{ id: 'shared', officeId: 'SOURCE' }, { id: 'hidden', officeId: 'OTHER' }]);
  await Promise.all(Array.from({ length: 8 }, (_, i) =>
    request(i % 2 ? '/notifications/shared/read' : '/notifications/read-all', 'PUT', { user: 'R' + i }).then(json)));
  assert.deepEqual((await raw.NotificationModel.findByPk('shared')).readBy.sort(), Array.from({ length: 8 }, (_, i) => 'R' + i));
  assert.deepEqual((await raw.NotificationModel.findByPk('hidden')).readBy, []);
  assert.equal((await json(await request('/notifications/read-all', 'PUT', { user: 'R0' }))).modifiedCount, 0);
});

integration('document and log continuations survive boundary deletion and apply visibility to every batch', async () => {
  for (const path of ['documents', 'logs']) {
    const documents = path === 'documents';
    const model = documents ? raw.DocumentModel : raw.LogModel;
    const row = (id, visible = true) => documents ? document(id, '2025-01-01', visible ? 'SOURCE' : 'OTHER')
      : { id, userId: visible ? 'READER' : 'OTHER', timestamp: '2025-01-01', action: 'synthetic' };
    await model.bulkCreate(['A', 'B', 'C', 'D', 'E', 'F'].map(id => row(id, id !== 'E')));
    const target = '/' + path + '?mode=complete&limit=2';
    const first = await json(await request(target));
    assert.deepEqual(first.items.map(r => r.id), ['A', 'B']);
    assert.equal(first.through, 'F');
    await model.destroy({ where: { id: 'A' } });
    await model.create(row('G'));
    const continuation = after => target + '&through=F&after=' + after;
    const middle = await json(await request(continuation(first.nextAfter)));
    assert.deepEqual(middle.items.map(r => r.id), ['C', 'D']);
    assert.deepEqual((await json(await request(continuation(middle.nextAfter)))).items.map(r => r.id), ['F']);
    assert.equal((await request(target + '&after=B')).status, 400);
    assert.equal((await json(await request('/' + path + '?page=1&limit=2'))).total, 5);
    await model.destroy({ where: {} });
  }
});

integration('one-day Word exports keep municipal-day boundaries, older linked records and office scope', async t => {
  const day = '2026-11-29';
  await raw.DocumentModel.bulkCreate([
    ...Array.from({ length: 1000 }, (_, i) => document('OLD' + i, '2020-09-01')),
    document('FIRST', '2026-11-28T16:00:00.000Z'), document('CALENDAR', day),
    document('OFFSET', '2026-11-30T01:00:00+10:00'), document('PAST', '2026-11-28T15:59:59.999Z'),
    document('NEXT', '2026-11-29T16:00:00.000Z'), document('PRIVATE', day, 'OTHER'),
  ]);
  await raw.TransmissionModel.create({ id: 'T', documentId: 'OLD0', transmissionDate: day, fromOfficeId: 'SOURCE', toOfficeId: 'OTHER' });
  await raw.ArchiveModel.bulkCreate([{ id: 'A', documentId: 'OLD0', date: day }, { id: 'B', documentId: 'PRIVATE', date: day }]);
  await raw.LogModel.create({ id: 'L', timestamp: day, action: 'visible-action' });
  const exportReport = async (category, role, range = 'dateFrom=' + day + '&dateTo=' + day) => {
    const response = await request('/reports/export?category=' + category + '&' + range, 'GET', { role });
    if (!response.ok) assert.fail(await response.text());
    assert.equal(Buffer.from(await response.arrayBuffer()).subarray(0, 2).toString(), 'PK');
    return word;
  };
  for (const role of ['Office', 'Admin']) {
    for (const category of ['summary', 'documents', 'transmissions', 'offices', 'activity']) {
      if (role === 'Office' && category === 'activity') {
        assert.equal((await request('/reports/export?category=activity')).status, 403);
        continue;
      }
      selectedRows = 0;
      const start = performance.now();
      const report = await exportReport(category, role);
      assert.equal(report.summaryRows.find(row => row[1] === 'Total Documents')[2], role === 'Office' ? '3' : '4');
      assert.equal(report.summaryRows.find(row => row[1] === 'Archived Records')[2], role === 'Office' ? '1' : '2');
      if (category === 'documents') {
        const visible = ['REF-CALENDAR', 'REF-FIRST', 'REF-OFFSET'];
        if (role === 'Admin') visible.push('REF-PRIVATE');
        assert.deepEqual(report.rows.map(row => row[0]).sort(), visible);
      }
      if (category === 'transmissions') assert.match(report.rows[0][1], /REF-OLD0 - Subject OLD0/);
      if (category === 'offices') assert.equal(report.rows.length, 2);
      if (category === 'activity') assert.equal(report.rows[0][3], 'visible-action');
      if (category === 'summary' && role === 'Admin') {
        t.diagnostic('One-day Word summary: ' + selectedRows + ' application rows fetched, ' + (performance.now() - start).toFixed(1) + ' ms');
        assert.ok(selectedRows < 20);
      }
    }
  }
  assert.equal((await exportReport('documents', 'Office', 'dateFrom=' + day)).rows.length, 4);
  assert.equal((await exportReport('documents', 'Office', 'dateTo=2020-09-01')).rows.length, 1000);
});
