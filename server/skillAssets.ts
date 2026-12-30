import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGE_JSON_PATH = path.join(ROOT_DIR, 'package.json');
const SKILL_MD_PATH = path.join(ROOT_DIR, 'agentweave', 'skills', 'litepulse', 'SKILL.md');
const PLUGIN_ARCHIVE_PATH = path.join(ROOT_DIR, 'dist', 'agentweave-dist.tar.gz');

let cachedVersion: string | null = null;

function readPackageVersion(): string {
  if (cachedVersion) {
    return cachedVersion;
  }
  try {
    const raw = fs.readFileSync(PACKAGE_JSON_PATH, 'utf8');
    const parsed = JSON.parse(raw) as { version?: unknown };
    if (typeof parsed.version === 'string' && parsed.version.trim()) {
      cachedVersion = parsed.version.trim();
      return cachedVersion;
    }
  } catch {
    // Fall back to default version when package.json cannot be read
  }
  return '0.2.0';
}

/**
 * Returns standalone TypeScript declarations for window.litepulse / window.tracker,
 * served at GET /t.d.ts so TypeScript apps get full autocomplete with zero npm SDKs.
 */
export function getTrackerTypeDefs(): string {
  return `export interface LitePulseTracker {
  /** Send a custom analytics event with optional structured properties. */
  track(eventName: string, props?: Record<string, unknown>): void;
  /** Send a $pageview event (defaults to current pathname, or pathname+hash when data-hash="true"). */
  pageview(customPath?: string): void;
  /** Bind an authenticated user ID for the current browser session (pass null/empty to clear). */
  identify(userId: string | null | undefined, traits?: Record<string, unknown>): void;
  /** Report an Error or error message as a $error event with optional extra properties. */
  trackError(error: unknown, extraProps?: Record<string, unknown>): void;
}

declare global {
  interface Window {
    litepulse?: LitePulseTracker;
    tracker?: LitePulseTracker;
    __litepulse_loaded?: boolean;
  }
}

export {};
`;
}

/**
 * Reads agentweave/skills/litepulse/SKILL.md and injects the live instance origin
 * and current LitePulse version. Never includes any project app_key.
 */
export function renderSkillMarkdown(origin: string): string {
  const cleanOrigin = origin.trim().replace(/\/+$/, '');
  const version = readPackageVersion();
  const template = fs.readFileSync(SKILL_MD_PATH, 'utf8');
  const hydrated = template.replaceAll('<ORIGIN>', cleanOrigin);

  const instanceBanner = [
    `> **LitePulse Instance**: \`${cleanOrigin}\` · **Version**: \`v${version}\``,
    '> Served directly by your LitePulse instance. Project `app_key` values are intentionally omitted—pass `<APP_KEY>` per project via prompt or environment variables.',
  ].join('\n');

  const frontmatterMatch = hydrated.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
  if (frontmatterMatch) {
    const frontmatter = frontmatterMatch[0];
    const rest = hydrated.slice(frontmatter.length).replace(/^\r?\n+/, '');
    return `${frontmatter}\n${instanceBanner}\n\n${rest}`;
  }

  return `${instanceBanner}\n\n${hydrated}`;
}

/**
 * Reads the prebuilt AgentWeave release archive (dist/agentweave-dist.tar.gz).
 * Returns null if the archive has not been built yet.
 */
export function readPluginArchive(): Buffer | null {
  const archivePath = process.env.LITEPULSE_PLUGIN_ARCHIVE_PATH?.trim() || PLUGIN_ARCHIVE_PATH;
  try {
    const stat = fs.statSync(archivePath);
    if (!stat.isFile()) {
      return null;
    }
    return fs.readFileSync(archivePath);
  } catch {
    return null;
  }
}
