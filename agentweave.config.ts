import { defineConfig } from '@agentweave/core';

export default defineConfig({
  outDir: 'dist/agentweave',
  targets: ['codex', 'claude', 'cursor', 'antigravity', 'pi'],
});
