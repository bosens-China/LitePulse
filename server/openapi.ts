export const openApiSpec = {
  openapi: '3.1.0',
  info: {
    title: 'LitePulse Analytics API',
    version: '0.1.0',
    description:
      'Self-hosted lightweight analytics & telemetry API for Web blogs, SaaS apps, and Desktop/CLI tools.',
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
  },
  paths: {
    '/api/health': {
      get: {
        tags: ['System'],
        summary: 'Health check',
        responses: { '200': { description: 'Service is healthy' } },
      },
    },
    '/t.js': {
      get: {
        tags: ['Ingestion'],
        summary: 'Zero-dependency browser tracker script (IIFE)',
        responses: { '200': { description: 'JavaScript tracker bundle' } },
      },
    },
    '/t.d.ts': {
      get: {
        tags: ['Ingestion'],
        summary: 'TypeScript declarations for window.litepulse / window.tracker',
        responses: { '200': { description: 'TypeScript .d.ts declaration file' } },
      },
    },
    '/skill.md': {
      get: {
        tags: ['Agent Integration'],
        summary:
          'Instance-hydrated AI Agent integration skill guide (injects origin and version, omits app_key)',
        responses: { '200': { description: 'Markdown skill documentation' } },
      },
    },
    '/agentweave-dist.tar.gz': {
      get: {
        tags: ['Agent Integration'],
        summary: 'Prebuilt AgentWeave multi-platform plugin archive for `npx @agentweave/install`',
        responses: {
          '200': { description: 'Gzipped AgentWeave release archive' },
          '404': { description: 'Plugin archive not built yet (`pnpm run build:plugin`)' },
        },
      },
    },
    '/api/v1/ingest': {
      post: {
        tags: ['Ingestion'],
        summary: 'Ingest single or batch telemetry events (Postel-compliant)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['app_key'],
                properties: {
                  app_key: { type: 'string', example: 'lp_0123456789abcdef' },
                  event: { type: 'string', example: '$pageview' },
                  events: { type: 'array', items: { type: 'object' } },
                },
              },
            },
          },
        },
        responses: {
          '202': { description: 'Accepted' },
          '400': { description: 'Missing app_key or invalid JSON' },
          '404': { description: 'Unknown app_key' },
          '410': { description: 'Project telemetry suspended (Kill-Switch)' },
          '413': { description: 'Payload exceeds 1MB' },
          '429': { description: 'Rate limit exceeded' },
        },
      },
    },
    '/api/auth/status': {
      get: {
        tags: ['Auth'],
        summary: 'Check initialization state and public registration toggle',
        responses: { '200': { description: 'Auth status' } },
      },
    },
    '/api/auth/setup': {
      post: {
        tags: ['Auth'],
        summary: 'Initialize first super-admin account (closes public registration)',
        responses: {
          '201': { description: 'Admin created' },
          '409': { description: 'Already initialized' },
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Sign in with username and password',
        responses: {
          '200': { description: 'JWT token and user info' },
          '401': { description: 'Invalid credentials' },
        },
      },
    },
    '/api/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register a member account when public registration is enabled',
        responses: {
          '201': { description: 'Member created' },
          '403': { description: 'Registration disabled' },
        },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Auth'],
        security: [{ bearerAuth: [] }],
        summary: 'Get currently authenticated user',
        responses: {
          '200': { description: 'Current user' },
          '401': { description: 'Unauthorized' },
        },
      },
    },
    '/api/projects': {
      get: {
        tags: ['Projects'],
        security: [{ bearerAuth: [] }],
        summary: 'List projects visible to current user',
        responses: { '200': { description: 'Project list' } },
      },
      post: {
        tags: ['Projects'],
        security: [{ bearerAuth: [] }],
        summary: 'Create a new project',
        responses: { '201': { description: 'Project created' } },
      },
    },
    '/api/projects/{id}': {
      patch: {
        tags: ['Projects'],
        security: [{ bearerAuth: [] }],
        summary: 'Update project name, type, or active/suspended status',
        responses: { '200': { description: 'Project updated' } },
      },
      delete: {
        tags: ['Projects'],
        security: [{ bearerAuth: [] }],
        summary: 'Delete project and its events',
        responses: { '200': { description: 'Project deleted' } },
      },
    },
    '/api/projects/{id}/reset-key': {
      post: {
        tags: ['Projects'],
        security: [{ bearerAuth: [] }],
        summary: 'Rotate app_key without losing historical events',
        responses: { '200': { description: 'Updated project with new app_key' } },
      },
    },
    '/api/projects/{id}/share': {
      post: {
        tags: ['Projects'],
        security: [{ bearerAuth: [] }],
        summary: 'Enable or disable public read-only share link',
        responses: { '200': { description: 'Updated project share token' } },
      },
    },
    '/api/projects/{id}/clear-events': {
      post: {
        tags: ['Projects'],
        security: [{ bearerAuth: [] }],
        summary: 'Delete all recorded events for a project',
        responses: { '200': { description: 'Deleted event count' } },
      },
    },
    '/api/projects/{id}/stats': {
      get: {
        tags: ['Projects'],
        security: [{ bearerAuth: [] }],
        summary: 'Query aggregated project analytics (range=24h|7d|30d, tz=minutes)',
        responses: { '200': { description: 'Aggregated dashboard statistics' } },
      },
    },
    '/api/projects/{id}/events/{eventName}': {
      get: {
        tags: ['Projects'],
        security: [{ bearerAuth: [] }],
        summary: 'Inspect latest 20 records for a custom event',
        responses: { '200': { description: 'Recent event details with props JSON' } },
      },
    },
    '/api/public/share/{shareToken}': {
      get: {
        tags: ['Public Share'],
        summary: 'Read-only shared dashboard statistics (no auth required)',
        responses: {
          '200': { description: 'Shared project stats' },
          '404': { description: 'Share disabled or invalid' },
        },
      },
    },
    '/api/public/share/{shareToken}/events/{eventName}': {
      get: {
        tags: ['Public Share'],
        summary: 'Masked recent custom event details for public share view',
        responses: {
          '200': { description: 'Masked event details' },
          '404': { description: 'Not found' },
        },
      },
    },
    '/api/admin/settings': {
      get: {
        tags: ['Admin'],
        security: [{ bearerAuth: [] }],
        summary: 'Read instance registration settings',
        responses: { '200': { description: 'Settings' } },
      },
      patch: {
        tags: ['Admin'],
        security: [{ bearerAuth: [] }],
        summary: 'Toggle public registration',
        responses: { '200': { description: 'Updated settings' } },
      },
    },
    '/api/admin/users': {
      get: {
        tags: ['Admin'],
        security: [{ bearerAuth: [] }],
        summary: 'List all accounts',
        responses: { '200': { description: 'Users list' } },
      },
      post: {
        tags: ['Admin'],
        security: [{ bearerAuth: [] }],
        summary: 'Create a member or admin account',
        responses: { '201': { description: 'User created' } },
      },
    },
    '/api/admin/users/{id}': {
      delete: {
        tags: ['Admin'],
        security: [{ bearerAuth: [] }],
        summary: 'Delete a user account',
        responses: { '200': { description: 'User deleted' } },
      },
    },
  },
} as const;
