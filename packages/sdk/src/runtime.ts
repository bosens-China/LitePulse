import type { LitePulsePlatform, RuntimeMetadata } from './types.js';
import { SDK_VERSION } from './version.js';

export const MAX_BATCH_SIZE = 100;
export const DEFAULT_CLI_TIMEOUT_MS = 400;
export const DEFAULT_NON_CLI_TIMEOUT_MS = 3000;

interface NodeProcessLike {
  env?: Record<string, string | undefined>;
  versions?: Record<string, string | undefined>;
  platform?: string;
  arch?: string;
}

interface NavigatorLike {
  userAgent?: string;
  doNotTrack?: string | null;
  userAgentData?: {
    platform?: string;
  };
}

function getProcess(): NodeProcessLike | undefined {
  const proc = (globalThis as { process?: unknown }).process;
  if (proc && typeof proc === 'object') {
    return proc as NodeProcessLike;
  }
  return undefined;
}

function getNavigator(): NavigatorLike | undefined {
  const nav = (globalThis as { navigator?: unknown }).navigator;
  if (nav && typeof nav === 'object') {
    return nav as NavigatorLike;
  }
  return undefined;
}

export function isNodeRuntime(): boolean {
  const proc = getProcess();
  return Boolean(proc && proc.versions && typeof proc.versions.node === 'string');
}

export function readEnv(name: string): string | undefined {
  const proc = getProcess();
  const value = proc?.env?.[name];
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed || undefined;
}

export function pickEnv(...names: string[]): string | undefined {
  for (const name of names) {
    const val = readEnv(name);
    if (val) {
      return val;
    }
  }
  return undefined;
}

function isTruthyFlag(value: string | undefined): boolean {
  if (!value) {
    return false;
  }
  const lower = value.toLowerCase();
  return lower === '1' || lower === 'true' || lower === 'yes';
}

export function shouldSkipForDoNotTrack(): boolean {
  if (isTruthyFlag(readEnv('DO_NOT_TRACK'))) {
    return true;
  }
  if (isTruthyFlag(readEnv('CI'))) {
    return true;
  }
  if (isTruthyFlag(readEnv('LITEPULSE_DISABLED'))) {
    return true;
  }
  const nav = getNavigator();
  if (nav?.doNotTrack === '1') {
    return true;
  }
  return false;
}

export function normalizeOsName(raw: string | undefined): string | undefined {
  if (!raw) {
    return undefined;
  }
  const lower = raw.trim().toLowerCase();
  if (!lower) {
    return undefined;
  }
  if (lower === 'darwin' || lower.includes('mac')) {
    return 'macOS';
  }
  if (lower === 'win32' || lower.includes('win')) {
    return 'Windows';
  }
  if (lower === 'linux' || lower.includes('linux')) {
    return 'Linux';
  }
  if (lower.includes('cros') || lower.includes('chrome os')) {
    return 'ChromeOS';
  }
  if (lower.includes('android')) {
    return 'Android';
  }
  if (lower.includes('iphone') || lower.includes('ipad') || lower.includes('ios')) {
    return 'iOS';
  }
  return raw.trim();
}

export function getRuntimeMetadata(): RuntimeMetadata {
  if (!isNodeRuntime()) {
    const nav = getNavigator();
    const platformHint = nav?.userAgentData?.platform || nav?.userAgent;
    return {
      os: normalizeOsName(platformHint),
      sdkVersion: SDK_VERSION,
    };
  }

  const proc = getProcess();
  return {
    os: normalizeOsName(proc?.platform),
    arch: typeof proc?.arch === 'string' && proc.arch.trim() ? proc.arch.trim() : undefined,
    sdkVersion: SDK_VERSION,
  };
}

export function getSdkVersion(): string {
  return SDK_VERSION;
}

export function unrefTimer(timer: unknown): void {
  if (
    timer &&
    typeof timer === 'object' &&
    'unref' in timer &&
    typeof (timer as { unref?: unknown }).unref === 'function'
  ) {
    (timer as { unref: () => void }).unref();
  }
}

export function buildIngestUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl) {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const cleanBase = trimmed.replace(/\/+$/, '');
    return cleanBase.endsWith('/api/v1/ingest') ? cleanBase : `${cleanBase}/api/v1/ingest`;
  } catch {
    return null;
  }
}

export function safeJsonStringify(payload: unknown): string | null {
  try {
    return JSON.stringify(payload);
  } catch {
    return null;
  }
}

export function createTimeoutSignal(timeoutMs: number): {
  signal: AbortSignal | undefined;
  cleanup: () => void;
} {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    try {
      return {
        signal: AbortSignal.timeout(timeoutMs),
        cleanup: () => {},
      };
    } catch {
      // Fallback below
    }
  }

  if (typeof AbortController !== 'undefined') {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);
    unrefTimer(timer);
    return {
      signal: controller.signal,
      cleanup: () => clearTimeout(timer),
    };
  }

  return { signal: undefined, cleanup: () => {} };
}

export function normalizeTimeoutMs(raw: number | undefined, platform: LitePulsePlatform): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.floor(raw);
  }
  return platform === 'cli' ? DEFAULT_CLI_TIMEOUT_MS : DEFAULT_NON_CLI_TIMEOUT_MS;
}
