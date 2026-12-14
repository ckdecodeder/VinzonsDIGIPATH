'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { describe, it } = require('node:test');
const {
  ClassicServerManager,
  buildCloudflaredArgs,
  buildDevTunnelArgs,
  extractTunnelUrl,
  isValidClassicDigiPathDir,
} = require('../server-manager');

describe('DigiPath Classic Switch — server-manager helpers', () => {
  it('defaults to the locked persistent DevTunnel ID when none is saved', () => {
    const mgr = new ClassicServerManager({ customTunnelId: '' });
    assert.equal(mgr.getActiveTunnelId(), 'kind-hill-j7p7bp9.asse');
  });
  it('validates the VinzonsDIGIPATH root directory', () => {
    const repoRoot = path.resolve(__dirname, '..', '..');
    assert.equal(isValidClassicDigiPathDir(repoRoot), true);
    assert.equal(isValidClassicDigiPathDir(path.join(repoRoot, 'desktop')), false);
  });

  it('builds public (--allow-anonymous) devtunnel args with and without a tunnel ID', () => {
    assert.deepEqual(buildDevTunnelArgs(5000), ['host', '-p', '5000', '--allow-anonymous']);
    assert.deepEqual(buildDevTunnelArgs(5000, 'my-tunnel-123'), [
      'host',
      'my-tunnel-123',
      '-p',
      '5000',
      '--allow-anonymous',
    ]);
  });

  it('builds cloudflared quick tunnel args targeting local port 5000', () => {
    assert.deepEqual(buildCloudflaredArgs('127.0.0.1', 5000), [
      'tunnel',
      '--url',
      'http://127.0.0.1:5000',
      '--no-autoupdate',
    ]);
  });

  it('extracts live public URLs from devtunnel and cloudflared log lines', () => {
    assert.equal(
      extractTunnelUrl('Connect via browser: https://46hdfmgm-5000.asse.devtunnels.ms/'),
      'https://46hdfmgm-5000.asse.devtunnels.ms',
    );
    assert.equal(
      extractTunnelUrl('INF |  https://vinzons-demo-1234.trycloudflare.com  |'),
      'https://vinzons-demo-1234.trycloudflare.com',
    );
    assert.equal(extractTunnelUrl('Starting tunnel...'), null);
  });
});
