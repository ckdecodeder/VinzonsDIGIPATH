const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { createToken } = require('../middleware/auth');
const { RealtimeHub } = require('../ws/realtimeHub');

const socket = (id, role = 'Office') => Object.assign(new EventEmitter(), {
  OPEN: 1, readyState: 1, subscriptions: new Set(), messages: [],
  auth: id ? { kind: 'user', userId: id, role, officeId: 'SOURCE', expiresAt: Date.now() + 60000 } : null,
  send(value) { this.messages.push(typeof value === 'string' ? JSON.parse(value) : value); },
  close(code) { this.closed = code; this.readyState = 3; this.emit('close'); },
});
test('command events reach only the requester and approval users and never contain full documents', () => {
  const hub = new RealtimeHub();
  const requester = socket('REQUESTER', 'Receptionist'), unrelated = socket('OTHER'), admin = socket('ADMIN', 'Admin');
  for (const ws of [requester, unrelated, admin]) { ws.subscriptions.add('command:PRIVATE'); hub.trackUserClient(ws); }
  hub.broadcastCommandUpdated({ id: 'PRIVATE', requestedBy: 'REQUESTER' }, { id: 'DOC', scannedText: 'private OCR' });
  assert.equal(unrelated.messages.length, 0);
  const formerRequester = socket('REQUESTER', 'Office'); hub.trackUserClient(formerRequester);
  hub.broadcastCommandUpdated({ id: 'PRIVATE', requestedBy: 'REQUESTER' });
  assert.equal(formerRequester.messages.length, 0);
  for (const ws of [requester, admin]) { assert.equal(ws.messages.length, 2); assert.equal(ws.messages[0].resultDocument, undefined); assert.equal(ws.messages[0].resultDocumentId, 'DOC'); }
});
test('Office sockets cannot subscribe to camera frames or send scanner signals', () => {
  const hub = new RealtimeHub(); const ws = socket('OFFICE'); hub.handleUserSocket(ws);
  ws.emit('message', Buffer.from(JSON.stringify({ type: 'subscribe', channel: 'scanner:DEV-001:stream' })), false);
  assert.equal(ws.subscriptions.size, 0);
  let relayed = false; hub.relayWebRtcToDevice = () => { relayed = true; };
  ws.emit('message', Buffer.from(JSON.stringify({ type: 'scanner:webrtc:offer', channel: 'scanner:DEV-001', sdp: 'synthetic' })), false);
  assert.equal(relayed, false);
});
test('WebSocket authentication rejects missing accounts and uses the current role with an expiry', async () => {
  const original = process.env.JWT_SECRET; process.env.JWT_SECRET = 'synthetic-security-test-secret-0123456789';
  try {
    let user = null; const hub = new RealtimeHub({ resolveUser: async () => user }); hub.pushDeviceSnapshotToClient = () => {};
    const token = createToken({ id: 'ACCOUNT', role: 'Admin' });
    const missing = socket(); await hub.authenticateUser(missing, token); assert.equal(missing.closed, 4401);
    user = { id: 'ACCOUNT', role: 'Office', officeId: 'SOURCE' };
    const active = socket(); await hub.authenticateUser(active, token);
    assert.equal(active.auth.role, 'Office'); assert(active.auth.expiresAt > Date.now());
    active.auth.expiresAt = Date.now() - 1;
    hub.broadcastDataInvalidate(['documents']); assert.equal(active.messages.filter(m => m.type === 'data:invalidate').length, 0);
    await hub.revalidateUsers(); assert.equal(active.closed, 4401); clearTimeout(active.sessionTimer);
  } finally { if (original === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = original; }
});
test('logout closes a WebSocket while its session lookup is pending', async () => {
  let finish;
  const hub = new RealtimeHub({ resolveUser: () => new Promise(resolve => { finish = resolve; }) });
  const ws = socket();
  const pending = hub.authenticateUser(ws, createToken({ id: 'PENDING' }));
  assert.equal(hub.isUserLive(ws), false);
  hub.revokeUser('PENDING', ws.auth.sessionId);
  finish({ role: 'Office', officeId: 'SOURCE' });
  await pending;
  assert.equal(ws.closed, 4401);
  assert.equal(ws.messages.length, 0);
});
test('deleted or reassigned accounts lose existing WebSocket sessions', async () => {
  const hub = new RealtimeHub({ resolveUser: async () => null }); const ws = socket('REMOVED'); hub.trackUserClient(ws);
  await hub.revalidateUsers(); assert.equal(ws.closed, 4401); assert.equal(hub.userClients.size, 0);
  const other = socket('REVOKED'); hub.trackUserClient(other); hub.revokeUser('REVOKED'); assert.equal(other.closed, 4401);
});
test('device authentication fails closed for defaults or absent configuration', () => {
  const { getDeviceApiKey, requireDeviceApiKey } = require('../utils/bridge'); const original = process.env.DEVICE_API_KEY;
  try {
    for (const key of ['', 'dev-device-key-change-me', 'short']) {
      process.env.DEVICE_API_KEY = key; assert.equal(getDeviceApiKey(), null);
      const res = { status(code) { this.code = code; return this; }, json() {} };
      requireDeviceApiKey({ get: () => key }, res, () => assert.fail('Weak configuration accepted')); assert.equal(res.code, 503);
    }
    process.env.DEVICE_API_KEY = 'synthetic-device-key-with-sufficient-length-1234';
    let accepted = false; requireDeviceApiKey({ get: () => process.env.DEVICE_API_KEY }, {}, () => { accepted = true; }); assert(accepted);
  } finally { if (original === undefined) delete process.env.DEVICE_API_KEY; else process.env.DEVICE_API_KEY = original; }
});
test('bridge calls require the registered numeric LAN address and reject arbitrary hosts and ports', () => {
  const { getBridgeBaseUrl, assertBridgeDestination } = require('../utils/bridge');
  const device = { ip: '192.168.1.45' };
  assert.equal(getBridgeBaseUrl({ query: {}, body: {} }, device), 'http://192.168.1.45:8080');
  for (const bridgeUrl of ['http://audit.invalid:8080', 'http://127.0.0.1:8080', 'http://192.168.1.45:5000', 'http://192.168.1.46:8080']) assert.throws(() => getBridgeBaseUrl({ query: { bridgeUrl } }, device), { status: 400 });
  assert.throws(() => assertBridgeDestination('http://scanner.attacker.invalid:8080'), { status: 400 });
});
test('bridge timeout covers a stalled body and redirects are rejected', async () => {
  const filename = path.resolve(__dirname, '../utils/bridge.js'), realRequire = createRequire(filename);
  let redirect;
  const context = { module: { exports: {} }, process: { env: { SCANNER_BRIDGE_TIMEOUT_MS: '20' } }, require: realRequire, URL, AbortController, Response, setTimeout, clearTimeout,
    fetch: async (url, options) => { redirect = options.redirect; return new Response(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array([1])); options.signal.addEventListener('abort', () => controller.error(new Error('deadline'))); } })); },
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), context);
  await assert.rejects(context.module.exports.fetchBridgeEndpoint('http://192.168.1.45:8080', '/status'), /deadline/);
  assert.equal(redirect, 'error');
});

test('malformed WebSocket frames do not crash and camera_light stays scoped to scanner roles', () => {
  const originalKey = process.env.DEVICE_API_KEY;
  process.env.DEVICE_API_KEY = 'synthetic-device-key-with-sufficient-length-1234';
  try {
    const hub = new RealtimeHub();
    const devWs = socket();
    hub.handleDeviceSocket(devWs, {});
    assert.doesNotThrow(() => {
      devWs.emit('message', Buffer.from(JSON.stringify({ type: 'auth', deviceId: 123, apiKey: 'x' })), false);
    });
    assert.equal(devWs.closed, 4401);

    const adminWs = socket('ADMIN', 'Admin');
    const officeWs = socket('OFFICE', 'Office');
    hub.handleUserSocket(adminWs);
    hub.handleUserSocket(officeWs);
    assert.doesNotThrow(() => {
      adminWs.emit('message', Buffer.from(JSON.stringify({ type: 'scanner:webrtc:offer', channel: 123, sdp: 'x' })), false);
    });

    const authedDev = socket();
    hub.handleDeviceSocket(authedDev, {});
    hub.recordDeviceConnected = () => {};
    hub.broadcastDevicePresence = () => {};
    hub.resendPendingCommands = () => {};
    authedDev.emit('message', Buffer.from(JSON.stringify({ type: 'auth', deviceId: 'DEV-001', apiKey: process.env.DEVICE_API_KEY })), false);
    authedDev.emit('message', Buffer.from(JSON.stringify({ type: 'camera_light', payload: { on: true } })), false);
    assert.equal(adminWs.messages.filter(m => m.type === 'camera_light').length, 1);
    assert.equal(officeWs.messages.filter(m => m.type === 'camera_light').length, 0);
  } finally {
    if (originalKey === undefined) delete process.env.DEVICE_API_KEY; else process.env.DEVICE_API_KEY = originalKey;
  }
});

test('ModelWrapper hashes passwords starting with $2 and supports findOneAndUpdate upsert', async () => {
  const bcrypt = require('bcryptjs');
  const { ModelWrapper } = require('../models/ModelWrapper');
  const rows = [];
  const fakeSeq = {
    sequelize: { transaction: async (fn) => fn({ LOCK: { UPDATE: 'UPDATE' } }) },
    findOne: async ({ where }) => {
      const hit = rows.find(r => r.id === where.id);
      if (!hit) return null;
      return { toJSON: () => ({ ...hit }), update: async (patch) => Object.assign(hit, patch) };
    },
    create: async (data) => {
      const stored = { ...data };
      rows.push(stored);
      return { toJSON: () => ({ ...stored }) };
    },
  };
  const wrapper = new ModelWrapper(fakeSeq);
  const upserted = await wrapper.findOneAndUpdate(
    { id: 'DEV-002' },
    { $set: { name: 'Scanner 2', password: '$2026Vinzons!' } },
    { upsert: true, new: true },
  );
  assert.equal(upserted.id, 'DEV-002');
  assert.notEqual(upserted.password, '$2026Vinzons!');
  assert.equal(await bcrypt.compare('$2026Vinzons!', upserted.password), true);

  const realHash = upserted.password;
  const untouched = await wrapper.findOneAndUpdate({ id: 'DEV-002' }, { $set: { password: realHash } }, { new: true });
  assert.equal(untouched.password, realHash);
});

test('userRoles blocks moving existing users into forbidden offices or duplicate Admin slots', () => {
  const { validateRoleAssignment } = require('../utils/userRoles');
  const offices = [
    { id: 'OFF-001', name: "Mayor's Office" },
    { id: 'OFF-002', name: 'Treasury' },
    { id: 'OFF-003', name: 'Engineering' },
  ];
  const users = [
    { id: 'U-MAYOR', role: 'Mayor', officeId: 'OFF-001' },
    { id: 'U-ADM-2', role: 'Admin', officeId: 'OFF-002' },
    { id: 'U-ADM-3', role: 'Admin', officeId: 'OFF-003' },
    { id: 'U-REC-2', role: 'Receptionist', officeId: 'OFF-002' },
  ];
  assert.notEqual(validateRoleAssignment({ role: 'Admin', officeId: 'OFF-003', offices, users, excludeUserId: 'U-ADM-2' }), '');
  assert.notEqual(validateRoleAssignment({ role: 'Mayor', officeId: 'OFF-003', offices, users, excludeUserId: 'U-MAYOR' }), '');
  assert.notEqual(validateRoleAssignment({ role: 'Receptionist', officeId: 'OFF-001', offices, users, excludeUserId: 'U-REC-2' }), '');
  assert.equal(validateRoleAssignment({ role: 'Admin', officeId: 'OFF-002', offices, users, excludeUserId: 'U-ADM-2' }), '');
});

test('rateLimit stops tracking enumeration and username spraying across distinct keys', () => {
  const { trackingLimiter, loginLimiter, _rateLimitBuckets } = require('../utils/rateLimit');
  _rateLimitBuckets.clear();
  const makeRes = () => ({ statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json() {} });
  for (let i = 0; i < 80; i++) {
    let passed = false;
    trackingLimiter({ ip: '10.0.0.5', params: { trackingNumber: `TRK-${i}` } }, makeRes(), () => { passed = true; });
    assert.equal(passed, true);
  }
  const blockedTrack = makeRes();
  trackingLimiter({ ip: '10.0.0.5', params: { trackingNumber: 'TRK-NEW' } }, blockedTrack, () => assert.fail('Should be rate-limited'));
  assert.equal(blockedTrack.statusCode, 429);

  for (let i = 0; i < 40; i++) {
    let passed = false;
    loginLimiter({ ip: '10.0.0.6', body: { username: `user-${i}` } }, makeRes(), () => { passed = true; });
    assert.equal(passed, true);
  }
  const blockedLogin = makeRes();
  loginLimiter({ ip: '10.0.0.6', body: { username: 'user-spray' } }, blockedLogin, () => assert.fail('Should hit IP login cap'));
  assert.equal(blockedLogin.statusCode, 429);
});

test('CORS rejects untrusted public origins and publicApiUrl ignores spoofed forwarded host by default', () => {
  const { isAllowedCorsOrigin } = require('../utils/cors');
  const { getPublicApiUrl } = require('../utils/publicApiUrl');
  const prevEnv = { NODE_ENV: process.env.NODE_ENV, CORS_ALLOW_ALL: process.env.CORS_ALLOW_ALL, PUBLIC_API_URL: process.env.PUBLIC_API_URL, TRUST_PROXY: process.env.TRUST_PROXY };
  try {
    process.env.NODE_ENV = 'development';
    delete process.env.CORS_ALLOW_ALL;
    delete process.env.PUBLIC_API_URL;
    delete process.env.TRUST_PROXY;

    assert.equal(isAllowedCorsOrigin('http://localhost:5173'), true);
    assert.equal(isAllowedCorsOrigin('http://192.168.1.50:5173'), true);
    assert.equal(isAllowedCorsOrigin('https://digipath-zeta.vercel.app'), true);
    assert.equal(isAllowedCorsOrigin('https://vinzons-digipath.vercel.app'), true);
    assert.equal(isAllowedCorsOrigin('https://attacker.vercel.app'), false);
    assert.equal(isAllowedCorsOrigin('http://203.0.113.10:5173'), false);
    assert.equal(isAllowedCorsOrigin('https://evil.example'), false);

    const fakeReq = { protocol: 'http', get: (h) => (h === 'x-forwarded-host' ? 'evil.example' : h === 'host' ? 'localhost:5000' : '') };
    assert.equal(getPublicApiUrl(fakeReq), 'http://localhost:5000');
  } finally {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
});

test('ModelWrapper keeps non-null $in values alongside null and guards non-array JSONB fields', () => {
  const { Op } = require('sequelize');
  const { ModelWrapper } = require('../models/ModelWrapper');
  const wrapper = new ModelWrapper({});
  const translatedIn = wrapper._buildWhere({ status: { $in: [null, '', 'Pending', 'Signed'] } });
  const branches = translatedIn.status[Op.or];
  assert.ok(branches.some(b => b[Op.is] === null));
  assert.ok(branches.some(b => b[Op.eq] === ''));
  assert.ok(branches.some(b => Array.isArray(b[Op.in]) && b[Op.in].includes('Pending') && b[Op.in].includes('Signed')));

  const translatedJsonb = wrapper._buildWhere({ 'timeline.userId': 'USR-001' });
  const sql = translatedJsonb[Op.and][0].val;
  assert.match(sql, /jsonb_typeof\("timeline"\) = 'array'/);

  // Sequelize.where / literal expressions inside $and must pass through untouched instead of turning into column names.
  const { Sequelize } = require('sequelize');
  const seq = new Sequelize('postgres://localhost/test', { dialect: 'postgres', logging: false });
  const Dummy = seq.define('Document', {
    id: { type: Sequelize.STRING, primaryKey: true },
    trackingNumber: { type: Sequelize.STRING },
  }, { tableName: 'documents', timestamps: false });
  const trackWhere = wrapper._buildWhere({
    $and: [Sequelize.where(Sequelize.fn('lower', Sequelize.col('trackingNumber')), 'trk-2026-test')],
  });
  const trackSql = seq.getQueryInterface().queryGenerator.selectQuery('documents', { attributes: ['id'], where: trackWhere }, Dummy);
  assert.match(trackSql, /lower\("trackingNumber"\) = 'trk-2026-test'/i);
  assert.equal(trackSql.includes('"attribute"'), false);

  const subWhere = wrapper._buildWhere({
    documentId: { $in: Sequelize.literal('(SELECT "id" FROM "documents")') },
  });
  const subSql = seq.getQueryInterface().queryGenerator.selectQuery('archives', { attributes: ['id'], where: subWhere });
  assert.match(subSql, /"documentId" IN \(SELECT "id" FROM "documents"\)/);
});

test('models index exposes setSmsNotify without circularly requiring utils/realtime', () => {
  const models = require('../models');
  assert.equal(typeof models.setSmsNotify, 'function');
  const source = fs.readFileSync(path.resolve(__dirname, '../models/index.js'), 'utf8');
  assert.equal(source.includes("require('../utils/realtime')"), false);
});
