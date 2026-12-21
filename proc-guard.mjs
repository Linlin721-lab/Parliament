import { spawn } from "node:child_process";
import path from "node:path";

const ansiPattern = /\x1b\[[0-9;?]*[a-zA-Z]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const ownPidResolvers = new Set();

export function registerOwnPidResolver(fn) {
  if (typeof fn === "function") ownPidResolvers.add(fn);
  return () => ownPidResolvers.delete(fn);
}

export function collectProtectedPids(extra = []) {
  const pids = new Set([process.pid, process.ppid].filter((n) => Number.isInteger(n) && n > 0));
  for (const n of extra) if (Number.isInteger(n) && n > 0) pids.add(n);
  for (const fn of ownPidResolvers) {
    try {
      for (const n of fn() || []) if (Number.isInteger(n) && n > 0) pids.add(n);
    } catch {}
  }
  return pids;
}

export function killProcessTree(child, opts = {}) {
  if (!child) return false;
  const pid = child.pid;
  const platform = opts.platform ?? process.platform;
  const spawnImpl = opts.spawnImpl ?? spawn;
  const directKill = () => {
    try {
      if (child.exitCode === null && !child.killed) child.kill("SIGKILL");
    } catch {}
  };
  if (child.exitCode !== null || child.signalCode !== null) return false;
  if (platform === "win32" && Number.isInteger(pid) && pid > 0) {
    const protectedPids = collectProtectedPids(opts.protectedPids);
    if (protectedPids.has(pid)) {
      directKill();
      return false;
    }
    try {
      const sysRoot = process.env.SystemRoot || "C:\\Windows";
      const taskkill = path.join(sysRoot, "System32", "taskkill.exe");
      const killer = spawnImpl(taskkill, ["/pid", String(pid), "/t", "/f"], {
        stdio: "ignore",
        windowsHide: true,
      });
      let fellBack = false;
      const fallback = () => {
        if (fellBack) return;
        fellBack = true;
        directKill();
      };
      killer.on("error", fallback);
      killer.on("exit", (code) => {
        if (code !== 0) fallback();
      });
      killer.unref?.();
      return true;
    } catch {
      directKill();
      return false;
    }
  }
  directKill();
  return true;
}

export function createStderrTail(stream, maxChars = 4096) {
  let buf = "";
  if (stream) {
    stream.setEncoding?.("utf8");
    stream.on("data", (chunk) => {
      buf += String(chunk || "");
      if (buf.length > maxChars * 2) buf = buf.slice(-maxChars);
    });
    stream.on("error", () => {});
  }
  return {
    raw() {
      return buf.slice(-maxChars);
    },
    summary(limit = 260) {
      const clean = buf
        .slice(-maxChars)
        .replace(ansiPattern, "")
        .replace(/\r/g, "")
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(-4)
        .join(" | ");
      return clean.length > limit ? clean.slice(-limit) : clean;
    },
  };
}

export function createDeltaCoalescer(onDelta, opts = {}) {
  const maxChars = opts.maxChars ?? 8192;
  const flushMs = opts.flushMs ?? 35;
  let parts = [];
  let chars = 0;
  let timer = null;
  const flush = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (!parts.length) return;
    const merged = parts.join("");
    parts = [];
    chars = 0;
    onDelta?.(merged);
  };
  return {
    push(text) {
      if (!text) return;
      const s = String(text);
      parts.push(s);
      chars += s.length;
      if (chars >= maxChars) flush();
      else if (!timer) {
        timer = setTimeout(flush, flushMs);
        timer.unref?.();
      }
    },
    flush,
    cancel() {
      if (timer) clearTimeout(timer);
      timer = null;
      parts = [];
      chars = 0;
    },
  };
}
