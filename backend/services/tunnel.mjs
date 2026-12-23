import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.AJANSOS_DATA_DIR || path.resolve(__dirname, '../../storage');
const BIN_DIR = path.join(DATA_DIR, 'bin');
const LOCAL_BIN = path.join(BIN_DIR, process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
const DOWNLOAD_URL = process.platform === 'win32'
  ? 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe'
  : 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64';

const URL_RE = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;

let proc = null;
let state = { status: 'stopped', url: '', mcpUrl: '', error: '' };

export function getTunnelStatus() {
  return { ...state };
}

async function ensureBinary() {
  if (fs.existsSync(LOCAL_BIN) && fs.statSync(LOCAL_BIN).size > 1_000_000) return LOCAL_BIN;
  fs.mkdirSync(BIN_DIR, { recursive: true });
  const res = await fetch(DOWNLOAD_URL, { redirect: 'follow', signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error(`cloudflared indirilemedi (HTTP ${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(LOCAL_BIN, buf);
  if (process.platform !== 'win32') fs.chmodSync(LOCAL_BIN, 0o755);
  return LOCAL_BIN;
}

function launch(bin, port, allowAutoInstall) {
  const child = spawn(bin, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${Number(port) || 4190}`], {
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

  child.on('error', async (err) => {
    proc = null;
    if (err.code === 'ENOENT' && allowAutoInstall) {
      state = { status: 'starting', url: '', mcpUrl: '', error: 'cloudflared otomatik indiriliyor (ilk seferde ~5-10 sn)...' };
      try {
        const downloaded = await ensureBinary();
        state = { status: 'starting', url: '', mcpUrl: '', error: '' };
        launch(downloaded, port, false);
      } catch (e) {
        state = { status: 'error', url: '', mcpUrl: '', error: e.message };
      }
      return;
    }
    state = { status: 'error', url: '', mcpUrl: '', error: err.message };
  });

  child.on('exit', (code) => {
    if (proc === child) proc = null;
    if (state.status !== 'stopped' && state.status !== 'error') {
      state = { status: 'stopped', url: '', mcpUrl: '', error: code ? `Tünel kapandı (kod ${code})` : '' };
    }
  });
}

export function startTunnel(port) {
  if (proc && (state.status === 'running' || state.status === 'starting')) {
    return getTunnelStatus();
  }
  state = { status: 'starting', url: '', mcpUrl: '', error: '' };
  const bin = fs.existsSync(LOCAL_BIN) ? LOCAL_BIN : 'cloudflared';
  launch(bin, port, bin === 'cloudflared');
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
