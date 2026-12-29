import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgPath = resolve(__dirname, '../package.json');
const outPath = resolve(__dirname, '../src/version.ts');

const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
const version = typeof pkg.version === 'string' && pkg.version.trim() ? pkg.version.trim() : '0.0.0';
const content = `// Auto-generated from package.json by scripts/gen-version.mjs — do not edit manually.\nexport const SDK_VERSION = '${version.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}';\n`;

let current = '';
try {
  current = readFileSync(outPath, 'utf8');
} catch {
  // File does not exist yet
}

if (current !== content) {
  writeFileSync(outPath, content, 'utf8');
}
