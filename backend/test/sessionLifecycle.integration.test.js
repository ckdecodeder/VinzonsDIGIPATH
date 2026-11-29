const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { WebSocket } = require('ws');
const databaseUrl = process.env.WORKFLOW_TEST_DATABASE_URL;

// Separate processes exercise a real API restart against the same disposable schema.
if (process.argv[2] === 'serve-session-test') {
  (async () => {
    assert.match(new URL(databaseUrl).pathname, /_test(?:_|$)/);
    const schema = process.argv[3];
    assert.match(schema, /^sessions_test_[a-f0-9]{32}$/);
    const { sequelize } = require('../config/db');
    sequelize.options.define.schema = schema;
    sequelize.addHook('afterConnect', client => client.query('SET search_path TO ' + schema));
    const { _sequelizeModels: raw, syncModels, User } = require('../models');
    if (process.argv[4] === 'setup') {
      await sequelize.createSchema(schema);
      for (const model of Object.values(raw)) if (model !== raw.LoginSessionModel) await model.sync();
      for (const [id, role] of [['staff', 'Office'], ['admin', 'Admin']]) {
        await new User({ id, username: id, fname: id, lname: 'Test', password: 'initial-test', role }).save();
      }
    }
    await syncModels();
    const express = require('express');
    const app = express();
    app.use(express.json());
    app.use('/auth', require('../routes/auth'));
    app.use('/users', require('../routes/users'));
    const server = app.listen(0, '127.0.0.1');
    const hub = require('../ws/realtimeHub').initRealtimeHub(server);
    await once(server, 'listening');
    process.send(server.address().port);
    process.on('message', async action => {
      if (action === 'fail-revocation') {
        raw.LoginSessionModel.addHook('beforeBulkDestroy', 'test-revocation-failure', () => {
          raw.LoginSessionModel.removeHook('beforeBulkDestroy', 'test-revocation-failure');
          throw Error('Synthetic revocation failure');
        });
        process.send('ready');
        return;
      }
      for (const ws of hub.wss.clients) ws.terminate();
      await new Promise(resolve => server.close(resolve));
      if (action === 'cleanup') await sequelize.dropSchema(schema, { cascade: true });
      await sequelize.close();
      process.disconnect();
    });
  })().catch(error => { console.error(error.message); process.exit(1); });
} else {
  test('populated upgrade, per-login logout, password revocation, WebSocket reconnect and API restart', { skip: !databaseUrl, timeout: 45000 }, async t => {
    assert.match(new URL(databaseUrl).pathname, /_test(?:_|$)/);
    const schema = 'sessions_test_' + randomUUID().replaceAll('-', '');
    let child, base;
    const start = async (setup = '') => {
      child = fork(__filename, ['serve-session-test', schema, setup], {
        execArgv: [], env: { ...process.env, DATABASE_URL: databaseUrl, JWT_SECRET: 'secret-' + schema },
        stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
      });
      const port = await new Promise((resolve, reject) => {
        child.once('message', resolve);
        child.once('exit', code => reject(new Error('Test API exited: ' + code)));
        child.once('error', reject);
      });
      base = 'http://127.0.0.1:' + port;
    };
    const stop = async action => {
      if (!child?.connected) return;
      const exited = once(child, 'exit');
      child.send(action);
      assert.equal((await exited)[0], 0);
    };
    t.after(() => stop('cleanup'));
    await start('setup');
    const request = (path, token, method = 'GET', body) => fetch(base + path, {
      method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const login = async (username, password = 'initial-test') => {
      const res = await request('/auth/login', null, 'POST', { username, password });
      assert.equal(res.status, 200);
      return (await res.json()).token;
    };
    const open = async token => {
      const ws = new WebSocket(base.replace('http:', 'ws:') + '/ws');
      await once(ws, 'open');
      const reply = once(ws, 'message');
      ws.send(JSON.stringify({ type: 'auth', token }));
      return { ws, reply: JSON.parse((await reply)[0]) };
    };
    const a = await login('staff'), b = await login('staff'), admin = await login('admin');
    assert.notEqual(a, b);
    const socketA = await open(a), socketB = await open(b);
    assert.equal(socketA.reply.type, 'auth:ok');
    assert.equal(socketB.reply.type, 'auth:ok');
    const closedA = once(socketA.ws, 'close');
    assert.equal((await request('/auth/logout', a, 'POST')).status, 200);
    assert.equal((await closedA)[0], 4401);
    assert.equal(socketB.ws.readyState, WebSocket.OPEN);
    assert.equal((await request('/auth/me', b)).status, 200);
    assert.equal((await open(a)).reply.type, 'auth:error');
    await stop('restart');
    await start();
    assert.equal((await request('/auth/me', a)).status, 401);
    assert.equal((await request('/auth/me', b)).status, 200);
    const active = await open(b);
    const closedB = once(active.ws, 'close');
    const c = await login('staff');
    assert.equal((await request('/users/me/profile', b, 'PUT', { username: 'staff', fname: 'staff', lname: 'Test', password: 'updated-test' })).status, 200);
    assert.equal((await closedB)[0], 4401);
    for (const old of [b, c]) assert.equal((await request('/auth/me', old)).status, 401);
    const d = await login('staff', 'updated-test');
    const injected = once(child, 'message');
    child.send('fail-revocation');
    await injected;
    assert.equal((await request('/users/staff', admin, 'PUT', { password: 'failed-update' })).status, 500);
    assert.equal((await request('/auth/me', d)).status, 200);
    assert.equal((await request('/auth/login', null, 'POST', { username: 'staff', password: 'failed-update' })).status, 401);
    assert.equal((await request('/users/staff', admin, 'PUT', { password: 'admin-reset-test' })).status, 200);
    assert.equal((await open(d)).reply.type, 'auth:error');
    assert.equal((await request('/auth/me', d)).status, 401);
    assert.equal((await request('/auth/me', admin)).status, 200);
    assert.equal((await request('/auth/me', await login('staff', 'admin-reset-test'))).status, 200);
  });
}
