const { spawn } = require('child_process');
const path = require('path');
const readline = require('readline');

/**
 * Persistent PowerShell + WinRT/COM worker client.
 * Compiles C# interop once at startup in psWorker.ps1 and serves JSON-line requests in ~15-50ms.
 */
class PowerShellWorker {
  constructor() {
    this.proc = null;
    this.readyPromise = null;
    this.pending = new Map();
    this.seq = 0;
  }

  ensureStarted() {
    if (process.platform !== 'win32') {
      return Promise.reject(new Error('Windows only'));
    }
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = new Promise((resolve, reject) => {
      const rawScriptPath = path.join(__dirname, 'psWorker.ps1');
      const scriptPath = rawScriptPath.replace(/app\.asar(?=[\\/])/i, 'app.asar.unpacked');
      const proc = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
        { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }
      );
      this.proc = proc;

      let settled = false;
      const readyTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('PowerShell worker startup timeout'));
        }
      }, 15000);

      const rl = readline.createInterface({ input: proc.stdout });
      rl.on('line', (line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        let msg;
        try {
          msg = JSON.parse(trimmed);
        } catch {
          return;
        }
        if (msg.ready) {
          if (!settled) {
            settled = true;
            clearTimeout(readyTimer);
            resolve();
          }
          return;
        }
        const entry = this.pending.get(msg.id);
        if (entry) {
          this.pending.delete(msg.id);
          clearTimeout(entry.timer);
          if (msg.ok) entry.resolve(msg.data);
          else entry.reject(new Error(msg.error || 'Worker error'));
        }
      });

      let stderrBuf = '';
      proc.stderr.on('data', (chunk) => {
        stderrBuf += chunk.toString();
      });

      proc.on('exit', (code) => {
        if (!settled) {
          settled = true;
          clearTimeout(readyTimer);
          reject(new Error(`PowerShell worker exited (${code}): ${stderrBuf.trim()}`));
        }
        for (const [, entry] of this.pending) {
          clearTimeout(entry.timer);
          entry.reject(new Error('PowerShell worker exited'));
        }
        this.pending.clear();
        this.proc = null;
        this.readyPromise = null;
      });

      proc.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(readyTimer);
          reject(err);
        }
      });
    });

    return this.readyPromise;
  }

  async call(cmd, params = {}, timeoutMs = 5000) {
    await this.ensureStarted();
    return new Promise((resolve, reject) => {
      if (!this.proc || !this.proc.stdin.writable) {
        return reject(new Error('Worker stdin unavailable'));
      }
      const id = String(++this.seq);
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Worker command timeout: ${cmd}`));
      }, timeoutMs);

      this.pending.set(id, { resolve, reject, timer });
      const payload = JSON.stringify({ id, cmd, ...params });
      this.proc.stdin.write(payload + '\n');
    });
  }

  dispose() {
    if (this.proc) {
      try {
        this.proc.kill();
      } catch {
        // ignore
      }
      this.proc = null;
      this.readyPromise = null;
    }
  }
}

module.exports = new PowerShellWorker();
