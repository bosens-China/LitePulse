#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTimeoutSignal, getSdkVersion, readEnv } from './runtime.js';

export interface CliDeps {
  fetch?: typeof globalThis.fetch;
  stdout?: (line: string) => void;
  stderr?: (line: string) => void;
  cwd?: string;
}

interface ParsedArgs {
  command?: string;
  flags: Record<string, string | boolean>;
}

function parseArgv(argv: string[]): ParsedArgs {
  const flags: Record<string, string | boolean> = {};
  let command: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? '';
    if (arg.startsWith('--')) {
      const eqIndex = arg.indexOf('=');
      if (eqIndex > 2) {
        flags[arg.slice(2, eqIndex)] = arg.slice(eqIndex + 1);
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith('-')) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else if (arg === '-v') {
      flags.version = true;
    } else if (arg === '-h') {
      flags.help = true;
    } else if (!command) {
      command = arg;
    }
  }

  return { command, flags };
}

function getStringFlag(flags: Record<string, string | boolean>, name: string): string | undefined {
  const val = flags[name];
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed || undefined;
  }
  return undefined;
}

function buildScriptDownloadUrl(origin: string, scriptPath: string): string | null {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const cleanBase = origin.replace(/\/+$/, '');
    const cleanPath = scriptPath.startsWith('/') ? scriptPath : `/${scriptPath}`;
    return `${cleanBase}${cleanPath}`;
  } catch {
    return null;
  }
}

const HELP_TEXT = `Usage:
  litepulse-sdk pull-script --url <origin> [--out <file>] [--script-path /t.js] [--timeout 5000] [--format json]

Options:
  --url <origin>         LitePulse server origin (fallback: LITEPULSE_URL)
  --out <file>           Output file path (default: public/t.js)
  --script-path <path>   Remote script path (default: /t.js)
  --timeout <ms>         Request timeout in ms (default: 5000)
  --format json          Output structured JSON
  -v, --version          Print SDK version
  -h, --help             Show this help message`;

export async function runCli(argv: string[], deps: CliDeps = {}): Promise<number> {
  const stdout = deps.stdout ?? ((line: string) => console.log(line));
  const stderr = deps.stderr ?? ((line: string) => console.error(line));
  const fetchFn = deps.fetch ?? globalThis.fetch;
  const cwd = deps.cwd ?? process.cwd();

  const { command, flags } = parseArgv(argv);
  const jsonOutput = getStringFlag(flags, 'format') === 'json';

  const emitError = (error: string, hint?: string): number => {
    if (jsonOutput) {
      stdout(JSON.stringify({ ok: false, error, ...(hint ? { hint } : {}) }));
    } else {
      stderr(`Error: ${error}`);
      if (hint) {
        stderr(`Hint: ${hint}`);
      }
    }
    return 1;
  };

  if (flags.version) {
    const version = getSdkVersion() || '0.0.0';
    if (jsonOutput) {
      stdout(JSON.stringify({ ok: true, version }));
    } else {
      stdout(version);
    }
    return 0;
  }

  if (flags.help || !command) {
    if (jsonOutput) {
      stdout(JSON.stringify({ ok: true, commands: ['pull-script'] }));
    } else {
      stdout(HELP_TEXT);
    }
    return 0;
  }

  if (command !== 'pull-script') {
    return emitError(
      `Unknown command "${command}".`,
      'Run `litepulse-sdk pull-script --url https://stats.example.com --out public/t.js`.'
    );
  }

  const origin = getStringFlag(flags, 'url') ?? readEnv('LITEPULSE_URL');
  if (!origin) {
    return emitError(
      'Missing required --url <origin> (or LITEPULSE_URL environment variable).',
      'Example: litepulse-sdk pull-script --url https://stats.example.com --out public/t.js'
    );
  }

  const scriptPath = getStringFlag(flags, 'script-path') ?? '/t.js';
  const scriptUrl = buildScriptDownloadUrl(origin, scriptPath);
  if (!scriptUrl) {
    return emitError(`Invalid --url "${origin}". Expected http:// or https:// origin.`);
  }

  const outRel = getStringFlag(flags, 'out') ?? 'public/t.js';
  const outPath = resolve(cwd, outRel);
  const rawTimeout = Number(getStringFlag(flags, 'timeout') ?? 5000);
  const timeoutMs = Number.isFinite(rawTimeout) && rawTimeout > 0 ? Math.floor(rawTimeout) : 5000;

  const { signal, cleanup } = createTimeoutSignal(timeoutMs);
  try {
    const res = await fetchFn(scriptUrl, {
      method: 'GET',
      headers: { Accept: 'application/javascript, text/javascript, */*' },
      signal,
    });

    if (!res.ok) {
      return emitError(`Failed to download ${scriptUrl}: HTTP ${res.status}.`);
    }

    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
    const content = await res.text();
    const trimmedStart = content.trimStart().toLowerCase();
    if (!content.trim()) {
      return emitError(`Downloaded empty script from ${scriptUrl}.`);
    }
    if (
      contentType.includes('text/html') ||
      trimmedStart.startsWith('<!doctype') ||
      trimmedStart.startsWith('<html')
    ) {
      return emitError(
        `Refusing to write HTML response from ${scriptUrl} (Content-Type: ${contentType || 'unknown'}).`,
        'Check that --url points to your LitePulse server origin (not an SPA fallback).'
      );
    }

    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, content, 'utf8');

    const bytes = Buffer.byteLength(content, 'utf8');
    const sha256 = createHash('sha256').update(content, 'utf8').digest('hex');

    if (jsonOutput) {
      stdout(
        JSON.stringify({
          ok: true,
          url: scriptUrl,
          out: outPath,
          bytes,
          sha256,
        })
      );
    } else {
      stdout(`Downloaded ${scriptUrl} -> ${outPath} (${bytes} bytes)`);
    }
    return 0;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return emitError(`Failed to pull script from ${scriptUrl}: ${message}`);
  } finally {
    cleanup();
  }
}

function isMainModule(): boolean {
  try {
    const argvPath = process.argv[1];
    if (!argvPath) return false;
    const currentPath = fileURLToPath(import.meta.url);
    try {
      return realpathSync(argvPath) === realpathSync(currentPath);
    } catch {
      return resolve(argvPath) === resolve(currentPath);
    }
  } catch {
    return false;
  }
}

if (isMainModule()) {
  runCli(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    });
}
