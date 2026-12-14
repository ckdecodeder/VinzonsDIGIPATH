'use strict';

const { EventEmitter } = require('node:events');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');

const ANSI_REGEX = /\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g;
const MAX_LOGS = 500;

function formatTimestamp(date = new Date()) {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function stripAnsi(text) {
  return String(text).replace(ANSI_REGEX, '');
}

function isValidClassicDigiPathDir(dir) {
  if (!dir) return false;
  try {
    return (
      fs.existsSync(path.join(dir, 'backend', 'server.js')) &&
      fs.existsSync(path.join(dir, 'backend', 'package.json'))
    );
  } catch {
    return false;
  }
}

function loadDefaultConfig() {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, 'default-config.json'), 'utf8'));
  } catch {
    return {
      projectDir: path.resolve(__dirname, '..'),
      host: '127.0.0.1',
      port: 5000,
      dashboardPort: 5173,
      publicAppUrl: 'https://vinzons-digipath.vercel.app',
      tunnelMode: 'devtunnel',
      autoForwardPublic: true,
      startDashboard: false,
    };
  }
}

function resolveProjectDir(savedDir) {
  const defaults = loadDefaultConfig();
  const candidates = [
    process.env.DIGIPATH_CLASSIC_DIR,
    savedDir,
    path.resolve(__dirname, '..'),
    process.resourcesPath ? path.resolve(process.resourcesPath, '..', '..', '..') : null,
    defaults.projectDir,
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (isValidClassicDigiPathDir(candidate)) {
      return path.resolve(candidate);
    }
  }
  return path.resolve(defaults.projectDir || path.resolve(__dirname, '..'));
}

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1).trim();
    }
    out[key] = val;
  }
  return out;
}

function readNetworkHints(projectDir) {
  const netEnv = parseEnvFile(path.join(projectDir, 'network.env'));
  const backendEnv = parseEnvFile(path.join(projectDir, 'backend', '.env'));
  const configuredPublicUrl = (netEnv.DIGIPATH_PUBLIC_BACKEND_URL || backendEnv.PUBLIC_API_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const tunnelId = (netEnv.DIGIPATH_TUNNEL_ID || '').trim();
  return {
    configuredPublicUrl: /^https?:\/\//i.test(configuredPublicUrl) ? configuredPublicUrl : null,
    tunnelId: tunnelId || null,
  };
}

function resolveNodeExecutable() {
  if (process.platform === 'win32') {
    const candidates = [
      process.env.DIGIPATH_NODE_PATH,
      'C:\\Program Files\\nodejs\\node.exe',
      'C:\\Program Files (x86)\\nodejs\\node.exe',
    ].filter(Boolean);
    for (const p of candidates) {
      if (fs.existsSync(p)) return p;
    }
  }
  return 'node';
}

function resolveDevTunnelExecutable() {
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || '';
    const candidates = [
      process.env.DEVTUNNEL_PATH,
      path.join(localAppData, 'Microsoft', 'WinGet', 'Links', 'devtunnel.exe'),
    ].filter(Boolean);
    for (const p of candidates) {
      if (fs.existsSync(p)) return p;
    }
    const wingetPkgs = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
    try {
      for (const entry of fs.readdirSync(wingetPkgs)) {
        if (entry.toLowerCase().startsWith('microsoft.devtunnel')) {
          const exe = path.join(wingetPkgs, entry, 'devtunnel.exe');
          if (fs.existsSync(exe)) return exe;
        }
      }
    } catch {
      // Fall back to PATH
    }
  }
  return 'devtunnel';
}

function resolveCloudflaredExecutable() {
  if (process.platform === 'win32') {
    const candidates = [
      process.env.CLOUDFLARED_PATH,
      'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe',
      'C:\\Program Files\\cloudflared\\cloudflared.exe',
    ].filter(Boolean);
    for (const p of candidates) {
      if (fs.existsSync(p)) return p;
    }
  }
  return 'cloudflared';
}

function buildDevTunnelArgs(port, tunnelId = '') {
  const id = String(tunnelId || '').trim();
  return id
    ? ['host', id, '-p', String(port), '--allow-anonymous']
    : ['host', '-p', String(port), '--allow-anonymous'];
}

function buildCloudflaredArgs(host, port) {
  return ['tunnel', '--url', `http://${host}:${port}`, '--no-autoupdate'];
}

/** Extracts the live forwarded public HTTPS URL printed by devtunnel or cloudflared. */
function extractTunnelUrl(text) {
  const clean = stripAnsi(text);
  const devtunnelMatch = clean.match(/https:\/\/[a-z0-9-]+-\d+\.[a-z0-9.-]+\.devtunnels\.ms/i);
  if (devtunnelMatch) return devtunnelMatch[0].replace(/\/+$/, '');
  const cfMatch = clean.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
  if (cfMatch) return cfMatch[0].replace(/\/+$/, '');
  return null;
}

function checkPortInUse(host, port) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (inUse) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(inUse);
    };
    socket.setTimeout(900);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, host);
  });
}

function fetchBackendStatus(host, port, timeoutMs = 2500) {
  return new Promise((resolve) => {
    const req = http.get(
      { hostname: host, port, path: '/api/status', timeout: timeoutMs },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          try {
            const json = JSON.parse(body);
            if (json && typeof json === 'object' && 'database' in json) {
              resolve({ reachable: true, statusCode: res.statusCode || 0, report: json });
              return;
            }
          } catch {
            // Non-JSON response
          }
          resolve({ reachable: false, statusCode: res.statusCode || 0, report: null });
        });
      },
    );
    req.on('timeout', () => {
      req.destroy();
      resolve({ reachable: false, statusCode: 0, report: null });
    });
    req.on('error', () => resolve({ reachable: false, statusCode: 0, report: null }));
  });
}

function killProcessTree(proc) {
  return new Promise((resolve) => {
    if (!proc || proc.killed || proc.exitCode !== null) {
      resolve();
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    const timer = setTimeout(finish, 4500);
    proc.once('exit', () => {
      clearTimeout(timer);
      finish();
    });

    if (process.platform === 'win32' && proc.pid) {
      const fallback = () => {
        try {
          proc.kill('SIGKILL');
        } catch {
          // ignore
        }
      };
      try {
        const killer = spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore',
        });
        killer.on('error', fallback);
        killer.on('exit', (code) => {
          if (code !== 0) fallback();
        });
      } catch {
        fallback();
      }
    } else {
      try {
        proc.kill('SIGTERM');
      } catch {
        // ignore
      }
    }
  });
}

class ClassicServerManager extends EventEmitter {
  constructor(options = {}) {
    super();
    const defaults = loadDefaultConfig();
    this.host = options.host || defaults.host || '127.0.0.1';
    this.port = Number(options.port || defaults.port || 5000);
    this.dashboardPort = Number(options.dashboardPort || defaults.dashboardPort || 5173);
    this.publicAppUrl = options.publicAppUrl || defaults.publicAppUrl || 'https://vinzons-digipath.vercel.app';
    this.projectDir = resolveProjectDir(options.projectDir);

    this.autoForwardPublic = options.autoForwardPublic !== undefined
      ? Boolean(options.autoForwardPublic)
      : Boolean(defaults.autoForwardPublic !== false);
    this.tunnelMode = options.tunnelMode === 'cloudflared' ? 'cloudflared' : (defaults.tunnelMode || 'devtunnel');
    this.defaultTunnelId = String(defaults.defaultTunnelId || '').trim();
    this.customTunnelId =
      typeof options.customTunnelId === 'string' && options.customTunnelId.trim()
        ? options.customTunnelId.trim()
        : this.defaultTunnelId;
    this.startDashboard = options.startDashboard !== undefined
      ? Boolean(options.startDashboard)
      : Boolean(defaults.startDashboard);

    const hints = readNetworkHints(this.projectDir);
    this.configuredPublicUrl = hints.configuredPublicUrl;
    this.detectedTunnelId = hints.tunnelId;

    this.state = 'stopped'; // 'stopped' | 'starting' | 'running' | 'stopping' | 'error'
    this.external = false;
    this.errorMessage = null;
    this.health = null;
    this.startedAt = null;

    this.tunnelState = 'off'; // 'off' | 'connecting' | 'public' | 'auth-required' | 'error'
    this.tunnelUrl = null;
    this.tunnelError = null;

    this.dashboardRunning = false;

    this.backendChild = null;
    this.tunnelChild = null;
    this.dashboardChild = null;
    this.logs = [];

    this._startupPollTimer = null;
    this._healthInterval = null;
    this._stoppingPromise = null;
    this._buffers = {};
  }

  getActiveTunnelId() {
    return this.customTunnelId || this.detectedTunnelId || this.defaultTunnelId || '';
  }

  getStatus() {
    const localBackendUrl = `http://${this.host}:${this.port}`;
    const localDashboardUrl = `http://localhost:${this.dashboardPort}`;
    return {
      state: this.state,
      external: this.external,
      errorMessage: this.errorMessage,
      health: this.health,
      startedAt: this.startedAt,
      host: this.host,
      port: this.port,
      dashboardPort: this.dashboardPort,
      localBackendUrl,
      localDashboardUrl,
      publicAppUrl: this.publicAppUrl,
      configuredPublicUrl: this.configuredPublicUrl,
      openUrl: this.startDashboard && this.dashboardRunning ? localDashboardUrl : this.publicAppUrl,
      projectDir: this.projectDir,
      projectValid: isValidClassicDigiPathDir(this.projectDir),
      autoForwardPublic: this.autoForwardPublic,
      tunnelMode: this.tunnelMode,
      customTunnelId: this.customTunnelId,
      detectedTunnelId: this.detectedTunnelId,
      activeTunnelId: this.getActiveTunnelId(),
      tunnelState: this.tunnelState,
      tunnelUrl: this.tunnelUrl,
      tunnelError: this.tunnelError,
      startDashboard: this.startDashboard,
      dashboardRunning: this.dashboardRunning,
      pid: this.backendChild ? this.backendChild.pid : null,
    };
  }

  getLogs() {
    return this.logs.slice();
  }

  clearLogs() {
    this.logs = [];
    this.emit('logs-cleared');
  }

  updateConfig(partial = {}) {
    if (this.state === 'starting' || this.state === 'stopping') {
      throw new Error('Wait until the current transition finishes before changing settings.');
    }
    if (partial.autoForwardPublic !== undefined) {
      this.autoForwardPublic = Boolean(partial.autoForwardPublic);
    }
    if (partial.tunnelMode === 'devtunnel' || partial.tunnelMode === 'cloudflared') {
      this.tunnelMode = partial.tunnelMode;
    }
    if (typeof partial.customTunnelId === 'string') {
      this.customTunnelId = partial.customTunnelId.trim();
    }
    if (partial.startDashboard !== undefined) {
      this.startDashboard = Boolean(partial.startDashboard);
    }
    this._emitStatus();
    return this.getStatus();
  }

  setProjectDir(newDir) {
    if (this.state === 'running' || this.state === 'starting' || this.state === 'stopping') {
      throw new Error('Turn the switch OFF before changing the project folder.');
    }
    this.projectDir = path.resolve(newDir);
    const hints = readNetworkHints(this.projectDir);
    this.configuredPublicUrl = hints.configuredPublicUrl;
    this.detectedTunnelId = hints.tunnelId;
    this._log('info', `Project folder set to ${this.projectDir}`);
    this._emitStatus();
    return this.getStatus();
  }

  _log(level, message) {
    const cleaned = stripAnsi(message).replace(/\r/g, '').trimEnd();
    if (!cleaned) return;
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: formatTimestamp(),
      level,
      message: cleaned,
    };
    this.logs.push(entry);
    if (this.logs.length > MAX_LOGS) {
      this.logs.splice(0, this.logs.length - MAX_LOGS);
    }
    this.emit('log', entry);
  }

  _emitStatus() {
    this.emit('status', this.getStatus());
  }

  _clearTimers() {
    if (this._startupPollTimer) {
      clearTimeout(this._startupPollTimer);
      this._startupPollTimer = null;
    }
    if (this._healthInterval) {
      clearInterval(this._healthInterval);
      this._healthInterval = null;
    }
  }

  async probeExisting() {
    if (this.backendChild || this.state === 'starting' || this.state === 'stopping') {
      return this.getStatus();
    }
    const res = await fetchBackendStatus(this.host, this.port, 1200);
    if (res.reachable) {
      this.state = 'running';
      this.external = true;
      this.health = res.report;
      this.startedAt = this.startedAt || Date.now();
      this._log('ready', `Detected VinzonsDIGIPATH backend already running on ${this.host}:${this.port}`);
      this._startHealthPolling();
      this._emitStatus();
    }
    return this.getStatus();
  }

  async start() {
    if (this.state === 'running' || this.state === 'starting') {
      return this.getStatus();
    }
    if (this.state === 'stopping' && this._stoppingPromise) {
      await this._stoppingPromise;
    }

    const hints = readNetworkHints(this.projectDir);
    this.configuredPublicUrl = hints.configuredPublicUrl;
    this.detectedTunnelId = hints.tunnelId;
    this.errorMessage = null;
    this.health = null;
    this.external = false;
    this.tunnelError = null;
    this.tunnelUrl = null;
    this.tunnelState = 'off';

    if (!isValidClassicDigiPathDir(this.projectDir)) {
      this.state = 'error';
      this.errorMessage = `VinzonsDIGIPATH backend not found at ${this.projectDir}`;
      this._log('error', this.errorMessage);
      this._emitStatus();
      return this.getStatus();
    }

    this.state = 'starting';
    this._emitStatus();

    const portTaken = await checkPortInUse(this.host, this.port);
    if (portTaken) {
      const existing = await fetchBackendStatus(this.host, this.port, 1500);
      if (existing.reachable) {
        this.external = true;
        this.health = existing.report;
        this._log('ready', `Attached to running backend on ${this.host}:${this.port}`);
        this._markReady();
        return this.getStatus();
      }
      this.state = 'error';
      this.errorMessage = `Port ${this.port} is already in use by another program.`;
      this._log('error', this.errorMessage);
      this._emitStatus();
      return this.getStatus();
    }

    this._log('info', `Starting VinzonsDIGIPATH backend on port ${this.port}...`);
    const nodeExe = resolveNodeExecutable();
    try {
      this.backendChild = spawn(nodeExe, ['server.js'], {
        cwd: path.join(this.projectDir, 'backend'),
        windowsHide: true,
        env: { ...process.env, FORCE_COLOR: '0' },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      this.state = 'error';
      this.errorMessage = `Failed to launch backend: ${err.message}`;
      this._log('error', this.errorMessage);
      this._emitStatus();
      return this.getStatus();
    }

    const proc = this.backendChild;
    this._buffers.backendOut = '';
    this._buffers.backendErr = '';

    proc.stdout.on('data', (chunk) => this._consumeLines('backendOut', chunk, 'backend', 'stdout'));
    proc.stderr.on('data', (chunk) => this._consumeLines('backendErr', chunk, 'backend', 'stderr'));
    proc.on('error', (err) => {
      if (this.backendChild !== proc) return;
      this._clearTimers();
      this.backendChild = null;
      this.state = 'error';
      this.errorMessage = `Backend process error: ${err.message}`;
      this._log('error', this.errorMessage);
      this._emitStatus();
    });
    proc.on('exit', (code, signal) => {
      if (this.backendChild !== proc) return;
      this._clearTimers();
      this.backendChild = null;
      this.startedAt = null;
      this.health = null;
      if (this.state === 'stopping') {
        return;
      }
      this.state = 'error';
      this.errorMessage = `Backend exited unexpectedly (code ${code ?? 'null'}${signal ? `, signal ${signal}` : ''}).`;
      this._log('error', this.errorMessage);
      void this._stopTunnel();
      void this._stopDashboard();
      this._emitStatus();
    });

    this._pollBackendUntilReady(Date.now() + 30000);
    return this.getStatus();
  }

  _consumeLines(bufKey, chunk, tag, streamType) {
    const combined = (this._buffers[bufKey] || '') + chunk.toString('utf8');
    const lines = combined.split(/\r?\n/);
    this._buffers[bufKey] = lines.pop() || '';
    for (const raw of lines) {
      const cleaned = stripAnsi(raw).trim();
      if (!cleaned) continue;
      let level = streamType;
      const lower = cleaned.toLowerCase();
      if (lower.includes('digipath api running') || lower.includes('connected to postgresql')) {
        level = 'ready';
      } else if (lower.startsWith('warn') || cleaned.startsWith('⚠')) {
        level = 'warn';
      }
      this._log(level, `[${tag}] ${cleaned}`);

      if (tag === 'tunnel') {
        this._handleTunnelLine(cleaned);
      }
    }
  }

  _handleTunnelLine(line) {
    const lower = line.toLowerCase();
    const detectedUrl = extractTunnelUrl(line);
    if (detectedUrl) {
      this.tunnelUrl = detectedUrl;
      this.tunnelState = 'public';
      this.tunnelError = null;
      this._log('ready', `Public port ${this.port} LIVE: ${detectedUrl}`);
      this._emitStatus();
      return;
    }

    if (
      lower.includes('ready to accept connections') ||
      lower.includes('hosting port') ||
      lower.includes('registered tunnel connection')
    ) {
      if (this.tunnelState !== 'public') {
        this.tunnelState = 'public';
        if (!this.tunnelUrl && this.configuredPublicUrl && this.tunnelMode === 'devtunnel') {
          this.tunnelUrl = this.configuredPublicUrl;
        }
        this.tunnelError = null;
        this._emitStatus();
      }
      return;
    }

    if (lower.includes('login required') || lower.includes('not logged in')) {
      this.tunnelState = 'auth-required';
      this.tunnelError = 'DevTunnel requires a one-time Microsoft/GitHub sign-in. Click "Sign in to DevTunnel" below.';
      this._emitStatus();
      return;
    }

    if (lower.includes('host token') || lower.includes('not owned by the current user')) {
      this.tunnelState = 'error';
      this.tunnelError = 'Saved Tunnel ID belongs to VS Code. Clear Tunnel ID (auto-create) or switch to Cloudflare mode.';
      this._emitStatus();
    }
  }

  _pollBackendUntilReady(deadlineMs) {
    if (this.state !== 'starting') return;

    const attempt = async () => {
      if (this.state !== 'starting') return;
      const res = await fetchBackendStatus(this.host, this.port, 1500);
      if (this.state !== 'starting') return;

      if (res.reachable) {
        this.health = res.report;
        this._markReady();
        return;
      }

      if (Date.now() >= deadlineMs) {
        this.state = 'error';
        this.errorMessage = `Backend did not respond on port ${this.port} within 30 seconds.`;
        this._log('error', this.errorMessage);
        this._emitStatus();
        return;
      }

      this._startupPollTimer = setTimeout(attempt, 500);
    };

    this._startupPollTimer = setTimeout(attempt, 400);
  }

  _markReady() {
    if (this.state !== 'starting') return;
    if (this._startupPollTimer) {
      clearTimeout(this._startupPollTimer);
      this._startupPollTimer = null;
    }
    this.state = 'running';
    this.startedAt = Date.now();
    this.errorMessage = null;
    this._log('ready', `Backend online at http://${this.host}:${this.port}`);
    this._emitStatus();
    this._startHealthPolling();

    if (this.autoForwardPublic) {
      this._startTunnel();
    }
    if (this.startDashboard) {
      this._startDashboard();
    }
  }

  _startTunnel() {
    if (this.tunnelChild || this.state !== 'running') return;
    this.tunnelError = null;
    this.tunnelUrl = null;
    this.tunnelState = 'connecting';
    this._emitStatus();

    let exe;
    let args;
    if (this.tunnelMode === 'cloudflared') {
      exe = resolveCloudflaredExecutable();
      args = buildCloudflaredArgs(this.host, this.port);
      this._log('info', `Opening public Cloudflare tunnel for port ${this.port}...`);
    } else {
      exe = resolveDevTunnelExecutable();
      const tunnelId = this.getActiveTunnelId();
      args = buildDevTunnelArgs(this.port, tunnelId);
      this._log(
        'info',
        tunnelId
          ? `Forwarding port ${this.port} publicly via DevTunnel (${tunnelId}, --allow-anonymous)...`
          : `Forwarding port ${this.port} publicly via DevTunnel (--allow-anonymous)...`,
      );
    }

    try {
      this.tunnelChild = spawn(exe, args, {
        cwd: this.projectDir,
        windowsHide: true,
        env: { ...process.env, FORCE_COLOR: '0' },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      this.tunnelState = 'error';
      this.tunnelError = `Could not launch ${this.tunnelMode}: ${err.message}`;
      this._log('error', this.tunnelError);
      this._emitStatus();
      return;
    }

    const proc = this.tunnelChild;
    this._buffers.tunnelOut = '';
    this._buffers.tunnelErr = '';

    proc.stdout.on('data', (chunk) => this._consumeLines('tunnelOut', chunk, 'tunnel', 'stdout'));
    proc.stderr.on('data', (chunk) => this._consumeLines('tunnelErr', chunk, 'tunnel', 'stderr'));
    proc.on('error', (err) => {
      if (this.tunnelChild !== proc) return;
      this.tunnelChild = null;
      this.tunnelState = 'error';
      this.tunnelError = `${this.tunnelMode} failed to start: ${err.message}`;
      this._log('error', this.tunnelError);
      this._emitStatus();
    });
    proc.on('exit', (code) => {
      if (this.tunnelChild !== proc) return;
      this.tunnelChild = null;
      if (this.state === 'stopping' || this.state === 'stopped') {
        this.tunnelState = 'off';
        this.tunnelUrl = null;
        this._emitStatus();
        return;
      }
      if (this.tunnelState !== 'auth-required' && this.tunnelState !== 'error') {
        this.tunnelState = 'error';
        this.tunnelError = `Public tunnel exited (code ${code ?? 'null'}).`;
        this._log('warn', this.tunnelError);
      }
      this._emitStatus();
    });
  }

  async retryTunnel() {
    if (this.state !== 'running') return this.getStatus();
    await this._stopTunnel();
    this._startTunnel();
    return this.getStatus();
  }

  async _stopTunnel() {
    const proc = this.tunnelChild;
    this.tunnelChild = null;
    if (proc) {
      this._log('info', 'Closing public port-5000 tunnel...');
      await killProcessTree(proc);
    }
    this.tunnelState = 'off';
    this.tunnelUrl = null;
    this.tunnelError = null;
  }

  _startDashboard() {
    if (this.dashboardChild || this.state !== 'running') return;
    this._log('info', `Starting local dashboard on port ${this.dashboardPort}...`);
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    try {
      this.dashboardChild = spawn(npmCmd, ['--prefix', 'dashboard', 'run', 'dev'], {
        cwd: this.projectDir,
        windowsHide: true,
        shell: process.platform === 'win32',
        env: { ...process.env, FORCE_COLOR: '0' },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      this.dashboardRunning = true;
      this._emitStatus();
    } catch (err) {
      this._log('warn', `Could not start local dashboard: ${err.message}`);
      return;
    }

    const proc = this.dashboardChild;
    this._buffers.dashOut = '';
    this._buffers.dashErr = '';
    proc.stdout.on('data', (chunk) => this._consumeLines('dashOut', chunk, 'dashboard', 'stdout'));
    proc.stderr.on('data', (chunk) => this._consumeLines('dashErr', chunk, 'dashboard', 'stderr'));
    proc.on('exit', () => {
      if (this.dashboardChild === proc) {
        this.dashboardChild = null;
        this.dashboardRunning = false;
        this._emitStatus();
      }
    });
  }

  async _stopDashboard() {
    const proc = this.dashboardChild;
    this.dashboardChild = null;
    this.dashboardRunning = false;
    if (proc) {
      await killProcessTree(proc);
    }
  }

  _startHealthPolling() {
    if (this._healthInterval) clearInterval(this._healthInterval);
    this._healthInterval = setInterval(async () => {
      if (this.state !== 'running') return;
      const res = await fetchBackendStatus(this.host, this.port, 5000);
      if (this.state !== 'running') return;

      if (!res.reachable) {
        const stillUp = await checkPortInUse(this.host, this.port);
        if (!stillUp && this.external) {
          this._clearTimers();
          await this._stopTunnel();
          await this._stopDashboard();
          this.state = 'stopped';
          this.external = false;
          this.health = null;
          this.startedAt = null;
          this._log('info', 'External backend stopped.');
          this._emitStatus();
        }
        return;
      }

      const prevDb = this.health ? this.health.database : null;
      this.health = res.report;
      if (res.report && res.report.database !== prevDb) {
        this._emitStatus();
      }
    }, 10000);
  }

  async stop() {
    if (this.state === 'stopped') return this.getStatus();
    if (this.state === 'stopping' && this._stoppingPromise) {
      await this._stoppingPromise;
      return this.getStatus();
    }

    this._clearTimers();
    this.state = 'stopping';
    this.errorMessage = null;
    this._emitStatus();
    this._log('info', 'Turning DigiPath Classic Switch OFF...');

    this._stoppingPromise = (async () => {
      await this._stopTunnel();
      await this._stopDashboard();

      if (this.backendChild) {
        const proc = this.backendChild;
        this.backendChild = null;
        await killProcessTree(proc);
      } else if (this.external) {
        this._log('warn', 'Backend was started outside this app — close its original terminal to stop port 5000.');
      }

      this.state = 'stopped';
      this.external = false;
      this.health = null;
      this.startedAt = null;
      this._stoppingPromise = null;
      this._log('info', 'Offline. Public tunnel and managed services stopped.');
      this._emitStatus();
    })();

    await this._stoppingPromise;
    return this.getStatus();
  }

  launchDevTunnelLogin() {
    const exe = resolveDevTunnelExecutable();
    this._log('info', 'Opening DevTunnel sign-in window...');
    if (process.platform === 'win32') {
      spawn('cmd.exe', ['/c', 'start', '"DevTunnel Sign In"', 'powershell.exe', '-NoExit', '-Command', `& '${exe}' user login`], {
        detached: true,
        stdio: 'ignore',
      }).unref();
    }
  }
}

module.exports = {
  ClassicServerManager,
  isValidClassicDigiPathDir,
  buildDevTunnelArgs,
  buildCloudflaredArgs,
  extractTunnelUrl,
  readNetworkHints,
};
