'use strict';

(function () {
  const api = window.classicSwitch;

  const themeToggleBtn = document.getElementById('theme-toggle');
  const powerFrame = document.getElementById('power-frame');
  const powerBtn = document.getElementById('power-btn');
  const powerBtnLabel = document.getElementById('power-btn-label');
  const statusPill = document.getElementById('status-pill');
  const statusPillText = document.getElementById('status-pill-text');
  const statusHeadline = document.getElementById('status-headline');
  const statusSubline = document.getElementById('status-subline');

  const optPublicForward = document.getElementById('opt-public-forward');
  const optLocalDashboard = document.getElementById('opt-local-dashboard');
  const optTunnelMode = document.getElementById('opt-tunnel-mode');
  const optTunnelId = document.getElementById('opt-tunnel-id');
  const tunnelSettingsRow = document.getElementById('tunnel-settings-row');
  const tunnelIdWrap = document.getElementById('tunnel-id-wrap');

  const tunnelBanner = document.getElementById('tunnel-banner');
  const tunnelBannerTitle = document.getElementById('tunnel-banner-title');
  const tunnelBannerText = document.getElementById('tunnel-banner-text');
  const devtunnelLoginBtn = document.getElementById('devtunnel-login-btn');
  const retryTunnelBtn = document.getElementById('retry-tunnel-btn');

  const errorBanner = document.getElementById('error-banner');
  const errorBannerText = document.getElementById('error-banner-text');

  const liveBar = document.getElementById('live-bar');
  const chipDb = document.getElementById('chip-db');
  const chipTunnel = document.getElementById('chip-tunnel');
  const chipUptime = document.getElementById('chip-uptime');
  const openSystemBtn = document.getElementById('open-system-btn');
  const publicUrlRow = document.getElementById('public-url-row');
  const publicUrlText = document.getElementById('public-url-text');
  const copyUrlBtn = document.getElementById('copy-url-btn');

  const terminalCard = document.getElementById('terminal-card');
  const terminalToggle = document.getElementById('terminal-toggle');
  const terminalOutput = document.getElementById('terminal-output');
  const terminalEmpty = document.getElementById('terminal-empty');
  const terminalCount = document.getElementById('terminal-count');
  const copyLogsBtn = document.getElementById('copy-logs-btn');
  const clearLogsBtn = document.getElementById('clear-logs-btn');

  const folderBtn = document.getElementById('folder-btn');
  const projectDirLabel = document.getElementById('project-dir-label');

  let currentStatus = null;
  let logEntries = [];
  let uptimeTimer = null;

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute('content', theme);
    try {
      localStorage.setItem('digipath-classic-switch-theme', theme);
    } catch {
      // ignore
    }
  }

  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem('digipath-classic-switch-theme');
    } catch {
      // ignore
    }
    if (saved === 'light' || saved === 'dark') {
      applyTheme(saved);
    } else {
      const dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      applyTheme(dark ? 'dark' : 'light');
    }
  }

  themeToggleBtn.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  });

  function setTerminalOpen(open) {
    terminalCard.setAttribute('data-open', open ? 'true' : 'false');
    terminalToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  terminalToggle.addEventListener('click', () => {
    setTerminalOpen(terminalCard.getAttribute('data-open') !== 'true');
  });

  function formatUptime(startedAt) {
    if (!startedAt) return '00:00:00';
    const sec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
    const h = String(Math.floor(sec / 3600)).padStart(2, '0');
    const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${h}:${m}:${s}`;
  }

  function syncUptimeTicker() {
    if (uptimeTimer) {
      clearInterval(uptimeTimer);
      uptimeTimer = null;
    }
    if (currentStatus && currentStatus.state === 'running' && currentStatus.startedAt) {
      chipUptime.textContent = formatUptime(currentStatus.startedAt);
      uptimeTimer = setInterval(() => {
        if (currentStatus && currentStatus.startedAt) {
          chipUptime.textContent = formatUptime(currentStatus.startedAt);
        }
      }, 1000);
    } else {
      chipUptime.textContent = '00:00:00';
    }
  }

  function renderStatus(status) {
    currentStatus = status;
    const state = status.state || 'stopped';
    const busy = state === 'starting' || state === 'stopping';
    const running = state === 'running';

    powerFrame.setAttribute('data-state', state);
    powerBtn.setAttribute('data-state', state);
    statusPill.setAttribute('data-state', state);
    powerBtn.disabled = busy;
    powerBtn.setAttribute('aria-pressed', running ? 'true' : 'false');

    projectDirLabel.textContent = status.projectDir || '';
    folderBtn.disabled = running || busy;

    // Sync config controls (lock while running/transitioning so state stays honest)
    optPublicForward.checked = Boolean(status.autoForwardPublic);
    optPublicForward.disabled = running || busy;
    optLocalDashboard.checked = Boolean(status.startDashboard);
    optLocalDashboard.disabled = running || busy;
    optTunnelMode.value = status.tunnelMode || 'devtunnel';
    optTunnelMode.disabled = running || busy || !status.autoForwardPublic;
    if (document.activeElement !== optTunnelId) {
      optTunnelId.value = status.customTunnelId || '';
    }
    optTunnelId.placeholder = status.detectedTunnelId
      ? `From network.env: ${status.detectedTunnelId}`
      : 'Auto-create public port';
    optTunnelId.disabled = running || busy || !status.autoForwardPublic;
    tunnelSettingsRow.hidden = !status.autoForwardPublic;
    tunnelIdWrap.hidden = status.tunnelMode === 'cloudflared';

    if (running) {
      powerBtnLabel.textContent = 'ON';
      powerBtn.setAttribute('aria-label', 'Turn DigiPath Classic Switch off');
      statusPillText.textContent = status.tunnelState === 'public' ? 'Online (Public)' : 'Online';
      statusHeadline.textContent =
        status.tunnelState === 'public'
          ? 'Backend online & port 5000 is Public'
          : status.tunnelState === 'connecting'
            ? 'Backend online — opening public port 5000...'
            : 'Backend online (local port 5000)';
      statusSubline.textContent = `Local API: ${status.localBackendUrl}`;
      liveBar.hidden = false;

      const dbOk = status.health && status.health.database === 'connected';
      chipDb.setAttribute('data-ok', status.health ? (dbOk ? 'true' : 'false') : 'unknown');
      chipDb.textContent = dbOk ? 'Database: Connected' : 'Database: Check';

      if (!status.autoForwardPublic) {
        chipTunnel.setAttribute('data-ok', 'unknown');
        chipTunnel.textContent = 'Port 5000: Local only';
      } else if (status.tunnelState === 'public') {
        chipTunnel.setAttribute('data-ok', 'true');
        chipTunnel.textContent = 'Port 5000: Public';
      } else if (status.tunnelState === 'connecting') {
        chipTunnel.setAttribute('data-ok', 'warn');
        chipTunnel.textContent = 'Port 5000: Forwarding...';
      } else {
        chipTunnel.setAttribute('data-ok', 'false');
        chipTunnel.textContent = status.tunnelState === 'auth-required' ? 'DevTunnel: Sign in' : 'Port 5000: Tunnel error';
      }

      if (status.tunnelUrl) {
        publicUrlText.textContent = status.tunnelUrl;
        publicUrlRow.hidden = false;
      } else {
        publicUrlRow.hidden = true;
      }
    } else if (state === 'starting') {
      powerBtnLabel.textContent = 'WAIT';
      statusPillText.textContent = 'Starting';
      statusHeadline.textContent = 'Starting backend...';
      statusSubline.textContent = `Booting Express API on port ${status.port}`;
      liveBar.hidden = true;
    } else if (state === 'stopping') {
      powerBtnLabel.textContent = 'WAIT';
      statusPillText.textContent = 'Stopping';
      statusHeadline.textContent = 'Stopping server & closing port...';
      statusSubline.textContent = 'Shutting down public tunnel and backend cleanly';
      liveBar.hidden = true;
    } else if (state === 'error') {
      powerBtnLabel.textContent = 'RETRY';
      statusPillText.textContent = 'Error';
      statusHeadline.textContent = 'Could not start backend';
      statusSubline.textContent = 'Check the terminal monitor below, then retry';
      liveBar.hidden = true;
      setTerminalOpen(true);
    } else {
      powerBtnLabel.textContent = 'OFF';
      statusPillText.textContent = 'Offline';
      statusHeadline.textContent = 'Server is stopped';
      statusSubline.textContent = status.autoForwardPublic
        ? 'Click ON to start backend and forward port 5000 publicly'
        : 'Click ON to start local backend on port 5000';
      liveBar.hidden = true;
    }

    if (running && (status.tunnelState === 'auth-required' || status.tunnelState === 'error')) {
      tunnelBannerTitle.textContent =
        status.tunnelState === 'auth-required'
          ? 'DevTunnel sign-in required (one-time)'
          : 'Public port forwarding interrupted';
      tunnelBannerText.textContent = status.tunnelError || 'Check terminal output for details.';
      devtunnelLoginBtn.hidden = status.tunnelState !== 'auth-required';
      tunnelBanner.hidden = false;
    } else {
      tunnelBanner.hidden = true;
    }

    if (status.errorMessage) {
      errorBannerText.textContent = status.errorMessage;
      errorBanner.hidden = false;
    } else {
      errorBanner.hidden = true;
    }

    syncUptimeTicker();
  }

  function updateLogCount() {
    terminalCount.textContent = logEntries.length === 1 ? '1 line' : `${logEntries.length} lines`;
  }

  function createLogRow(entry) {
    const row = document.createElement('div');
    row.className = 'log-line';
    row.setAttribute('data-level', entry.level || 'stdout');
    const ts = document.createElement('span');
    ts.className = 'log-ts';
    ts.textContent = entry.timestamp || '';
    const msg = document.createElement('span');
    msg.className = 'log-msg';
    msg.textContent = entry.message || '';
    row.appendChild(ts);
    row.appendChild(msg);
    return row;
  }

  function appendLog(entry) {
    const nearBottom = terminalOutput.scrollHeight - terminalOutput.scrollTop - terminalOutput.clientHeight < 36;
    logEntries.push(entry);
    if (logEntries.length > 500) {
      logEntries.shift();
      if (terminalOutput.firstChild && terminalOutput.firstChild !== terminalEmpty) {
        terminalOutput.removeChild(terminalOutput.firstChild);
      }
    }
    if (terminalEmpty) terminalEmpty.hidden = true;
    terminalOutput.appendChild(createLogRow(entry));
    updateLogCount();
    if (nearBottom) terminalOutput.scrollTop = terminalOutput.scrollHeight;
  }

  function replaceAllLogs(logs) {
    logEntries = [];
    terminalOutput.innerHTML = '';
    terminalOutput.appendChild(terminalEmpty);
    if (!logs || !logs.length) {
      terminalEmpty.hidden = false;
      updateLogCount();
      return;
    }
    terminalEmpty.hidden = true;
    const frag = document.createDocumentFragment();
    for (const entry of logs) {
      logEntries.push(entry);
      frag.appendChild(createLogRow(entry));
    }
    terminalOutput.appendChild(frag);
    updateLogCount();
    terminalOutput.scrollTop = terminalOutput.scrollHeight;
  }

  powerBtn.addEventListener('click', () => api.toggleServer());
  optPublicForward.addEventListener('change', () => api.updateConfig({ autoForwardPublic: optPublicForward.checked }));
  optLocalDashboard.addEventListener('change', () => api.updateConfig({ startDashboard: optLocalDashboard.checked }));
  optTunnelMode.addEventListener('change', () => api.updateConfig({ tunnelMode: optTunnelMode.value }));
  optTunnelId.addEventListener('change', () => api.updateConfig({ customTunnelId: optTunnelId.value }));

  devtunnelLoginBtn.addEventListener('click', () => api.devTunnelLogin());
  retryTunnelBtn.addEventListener('click', () => api.retryTunnel());
  openSystemBtn.addEventListener('click', () => api.openSystemUrl());
  clearLogsBtn.addEventListener('click', () => api.clearLogs());

  copyUrlBtn.addEventListener('click', async () => {
    if (!currentStatus || !currentStatus.tunnelUrl) return;
    try {
      await navigator.clipboard.writeText(currentStatus.tunnelUrl);
      copyUrlBtn.textContent = 'Copied';
      setTimeout(() => { copyUrlBtn.textContent = 'Copy URL'; }, 1300);
    } catch {
      // ignore
    }
  });

  copyLogsBtn.addEventListener('click', async () => {
    if (!logEntries.length) return;
    const text = logEntries.map((l) => `${l.timestamp}  ${l.message}`).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      copyLogsBtn.textContent = 'Copied';
      setTimeout(() => { copyLogsBtn.textContent = 'Copy'; }, 1300);
    } catch {
      // ignore
    }
  });

  folderBtn.addEventListener('click', async () => {
    const res = await api.chooseProjectDir();
    if (res && res.ok && res.status) renderStatus(res.status);
  });

  api.onStatus((status) => renderStatus(status));
  api.onLog((entry) => appendLog(entry));
  api.onLogsCleared(() => replaceAllLogs([]));

  initTheme();
  api.getState().then(({ status, logs }) => {
    renderStatus(status);
    replaceAllLogs(logs);
  });
})();
