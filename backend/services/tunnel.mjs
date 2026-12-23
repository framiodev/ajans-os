import { spawn } from 'node:child_process';

const URL_RE = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;

let proc = null;
let state = { status: 'stopped', url: '', mcpUrl: '', error: '' };

export function getTunnelStatus() {
  return { ...state };
}

export function startTunnel(port) {
  if (proc && (state.status === 'running' || state.status === 'starting')) {
    return getTunnelStatus();
  }
  state = { status: 'starting', url: '', mcpUrl: '', error: '' };
  try {
    const child = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${Number(port) || 4190}`], {
      windowsHide: true
    });
    proc = child;

    const onData = (chunk) => {
      const m = String(chunk || '').match(URL_RE);
      if (m && state.status !== 'running') {
        state = { status: 'running', url: m[0], mcpUrl: `${m[0]}/mcp`, error: '' };
      }
    };

    child.stdout.on('data', onData);
    child.stderr.on('data', onData);

    child.on('error', (err) => {
      proc = null;
      const msg = err.code === 'ENOENT'
        ? "cloudflared kurulu değil. PowerShell'de bir kez çalıştırın: winget install --id Cloudflare.cloudflared"
        : err.message;
      state = { status: 'error', url: '', mcpUrl: '', error: msg };
    });

    child.on('exit', (code) => {
      if (proc === child) proc = null;
      if (state.status !== 'stopped' && state.status !== 'error') {
        state = { status: 'stopped', url: '', mcpUrl: '', error: code ? `Tünel kapandı (kod ${code})` : '' };
      }
    });
  } catch (err) {
    state = { status: 'error', url: '', mcpUrl: '', error: err.message };
  }
  return getTunnelStatus();
}

export function stopTunnel() {
  if (proc) {
    try { proc.kill(); } catch {}
    proc = null;
  }
  state = { status: 'stopped', url: '', mcpUrl: '', error: '' };
  return getTunnelStatus();
}
