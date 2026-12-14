type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const LEVEL_COLORS: Record<LogLevel, string> = {
  debug: '\x1b[36m',
  info: '\x1b[32m',
  warn: '\x1b[33m',
  error: '\x1b[31m',
};

const RESET = '\x1b[0m';

function isProdRuntime(): boolean {
  return process.env.NODE_ENV === 'production' || process.argv.includes('--prod');
}

function getMinLevel(): number {
  const raw = (
    process.env.LOG_LEVEL || (isProdRuntime() ? 'info' : 'debug')
  ).toLowerCase() as LogLevel;
  return LEVEL_PRIORITY[raw] ?? LEVEL_PRIORITY.info;
}

function emit(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
  if (LEVEL_PRIORITY[level] < getMinLevel()) {
    return;
  }

  const timestamp = new Date().toISOString();
  const isError = level === 'error' || level === 'warn';

  if (isProdRuntime()) {
    const line = JSON.stringify({
      timestamp,
      level,
      service: 'litepulse',
      message,
      ...(meta ?? {}),
    });
    if (isError) {
      process.stderr.write(`${line}\n`);
    } else {
      process.stdout.write(`${line}\n`);
    }
    return;
  }

  const color = LEVEL_COLORS[level];
  const suffix = meta && Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : '';
  const line = `${color}[LitePulse:${level.toUpperCase()}]${RESET} ${message}${suffix}\n`;
  if (isError) {
    process.stderr.write(line);
  } else {
    process.stdout.write(line);
  }
}

export const logger = {
  debug: (message: string, meta?: Record<string, unknown>) => emit('debug', message, meta),
  info: (message: string, meta?: Record<string, unknown>) => emit('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => emit('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>) => emit('error', message, meta),
};
