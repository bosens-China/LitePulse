export const openApiSpec = {
  openapi: '3.1.0',
  info: {
    title: 'LitePulse Analytics API',
    version: '0.2.0',
    description:
      'AI-Agent-First self-hosted analytics & growth telemetry API for Web blogs, commercial SaaS apps, and Desktop/CLI tools. Supports both user JWT and scoped Agent API Tokens (lp_pat_*).',
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT or lp_pat_<token>',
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
        summary:
          'Zero-dependency browser tracker script (IIFE) with UTM extraction, session_id, stay duration, and optional error tracking',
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
        summary:
          'Prebuilt AgentWeave cross-platform plugin archive for Codex, Claude Code, Cursor, Antigravity, and Pi',
        responses: {
          '200': { description: 'Gzipped tar archive (agentweave-dist.tar.gz)' },
          '404': { description: 'Plugin archive not built yet' },
        },
      },
    },
    '/api/v1/ingest': {
      post: {
        tags: ['Ingestion'],
        summary:
          'Ingest single or batch telemetry events (event-count rate-limited, optional web allowed_origins filtering, UTM/arch/duration_ms extraction)',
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
                  utm_source: { type: 'string' },
                  utm_medium: { type: 'string' },
                  utm_campaign: { type: 'string' },
                  arch: { type: 'string', example: 'arm64' },
                  device_type: { type: 'string', enum: ['desktop', 'mobile', 'tablet', 'other'] },
                  duration_ms: { type: 'integer' },
                  session_id: { type: 'string' },
                  sdk_version: { type: 'string' },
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
          '429': { description: 'Event-count or per-project burst rate limit exceeded' },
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
        summary: 'Create a new project with optional V2 metadata',
        responses: { '201': { description: 'Project created' } },
      },
    },
    '/api/projects/overview': {
      get: {
        tags: ['Projects', 'Agent API'],
        security: [{ bearerAuth: [] }],
        summary:
          'Multi-project overview wall (today/yesterday UV & PV, delta %, 7d sparkline, 5m online, health status)',
        responses: { '200': { description: 'Overview wall payload' } },
      },
    },
    '/api/v1/projects/overview': {
      get: {
        tags: ['Agent API'],
        security: [{ bearerAuth: [] }],
        summary: 'Alias for GET /api/projects/overview',
        responses: { '200': { description: 'Overview wall payload' } },
      },
    },
    '/api/v1/projects/ensure': {
      post: {
        tags: ['Agent API'],
        security: [{ bearerAuth: [] }],
        summary: 'Idempotently find-or-create a project by repo (or name)',
        responses: {
          '200': { description: 'Existing project returned (created: false)' },
          '201': { description: 'New project created (created: true)' },
        },
      },
    },
    '/api/v1/projects/{id}/verify': {
      get: {
        tags: ['Agent API'],
        security: [{ bearerAuth: [] }],
        summary: 'Verify recent event ingestion within window_minutes for Agent self-check',
        responses: { '200': { description: 'Verification report' } },
      },
    },
    '/api/v1/projects/{id}/query': {
      post: {
        tags: ['Agent API'],
        security: [{ bearerAuth: [] }],
        summary:
          'Generic read-only aggregation query by event_name, range, group_by (built-in column or props.<key>), and metrics',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['metrics'],
                properties: {
                  event_name: {
                    type: 'string',
                    description: 'Optional event name filter (e.g. payment_succeeded, cmd_run)',
                    example: 'payment_succeeded',
                  },
                  range: {
                    type: 'string',
                    enum: ['today', 'yesterday', '24h', '7d', '30d', '90d'],
                    default: '7d',
                  },
                  tz: {
                    type: 'integer',
                    description: 'Client timezone offset in minutes (e.g. 480 for UTC+8)',
                    default: 0,
                  },
                  group_by: {
                    type: 'string',
                    description:
                      'Optional built-in column (event_name, platform, utm_source, utm_medium, utm_campaign, country, os, browser, arch, device_type, app_version, url, referer) or props.<key> matching ^[a-zA-Z0-9_]+$',
                    example: 'props.plan',
                  },
                  metrics: {
                    type: 'array',
                    minItems: 1,
                    maxItems: 6,
                    items: {
                      type: 'string',
                      description: 'count | unique_users | sum:props.<key> | avg:props.<key>',
                    },
                    example: ['count', 'unique_users', 'sum:props.amount', 'avg:props.amount'],
                  },
                  limit: {
                    type: 'integer',
                    minimum: 1,
                    maximum: 100,
                    default: 20,
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Aggregated query rows' },
          '400': { description: 'Invalid query parameter or disallowed prop key' },
        },
      },
    },
    '/api/projects/{id}': {
      get: {
        tags: ['Projects'],
        security: [{ bearerAuth: [] }],
        summary: 'Get a single project by ID',
        responses: { '200': { description: 'Project details' } },
      },
      patch: {
        tags: ['Projects'],
        security: [{ bearerAuth: [] }],
        summary:
          'Update project name, type, status, repo, homepage, allowed_origins, integration_mode, or sdk_version',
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
        summary:
          'Query aggregated project analytics (range=today|yesterday|24h|7d|30d|90d, tz=minutes) including V2 breakdowns',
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
    '/api/projects/{id}/funnels': {
      get: {
        tags: ['Funnels'],
        security: [{ bearerAuth: [] }],
        summary: 'List configured conversion funnels for a project',
        responses: { '200': { description: 'Funnel list' } },
      },
      post: {
        tags: ['Funnels'],
        security: [{ bearerAuth: [] }],
        summary: 'Create a 3-6 step ordered conversion funnel',
        responses: { '201': { description: 'Funnel created' } },
      },
    },
    '/api/projects/{id}/funnels/{funnelId}': {
      put: {
        tags: ['Funnels'],
        security: [{ bearerAuth: [] }],
        summary: 'Update a conversion funnel',
        responses: { '200': { description: 'Funnel updated' } },
      },
      delete: {
        tags: ['Funnels'],
        security: [{ bearerAuth: [] }],
        summary: 'Delete a conversion funnel',
        responses: { '200': { description: 'Funnel deleted' } },
      },
    },
    '/api/projects/{id}/funnels/{funnelId}/report': {
      get: {
        tags: ['Funnels'],
        security: [{ bearerAuth: [] }],
        summary: 'Compute ordered step conversion and drop-off report for a funnel',
        responses: { '200': { description: 'Funnel report' } },
      },
    },
    '/api/projects/{id}/retention': {
      get: {
        tags: ['Retention'],
        security: [{ bearerAuth: [] }],
        summary:
          'Query DAU/WAU/MAU, stickiness, and Day 1/7/30 cohort retention matrix (days=7|14|30)',
        responses: { '200': { description: 'Retention report' } },
      },
    },
    '/api/projects/{id}/users/{userId}/timeline': {
      get: {
        tags: ['Users'],
        security: [{ bearerAuth: [] }],
        summary: 'Get chronological event timeline for a specific user_id',
        responses: { '200': { description: 'User timeline' } },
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
        summary: 'Read instance registration and data retention settings',
        responses: { '200': { description: 'Settings' } },
      },
      patch: {
        tags: ['Admin'],
        security: [{ bearerAuth: [] }],
        summary: 'Update public registration toggle and/or event retention_days',
        responses: { '200': { description: 'Updated settings' } },
      },
    },
    '/api/admin/retention/cleanup': {
      post: {
        tags: ['Admin'],
        security: [{ bearerAuth: [] }],
        summary: 'Trigger immediate cleanup of expired events beyond retention_days',
        responses: { '200': { description: 'Cleanup result' } },
      },
    },
    '/api/admin/tokens': {
      get: {
        tags: ['Admin', 'Agent API'],
        security: [{ bearerAuth: [] }],
        summary: 'List all Agent API tokens (never exposes plaintext secrets)',
        responses: { '200': { description: 'Agent tokens list' } },
      },
      post: {
        tags: ['Admin', 'Agent API'],
        security: [{ bearerAuth: [] }],
        summary: 'Create a scoped Agent API token (plaintext secret returned once)',
        responses: { '201': { description: 'Created token and one-time secret' } },
      },
    },
    '/api/admin/tokens/{id}': {
      delete: {
        tags: ['Admin', 'Agent API'],
        security: [{ bearerAuth: [] }],
        summary: 'Revoke an Agent API token',
        responses: { '200': { description: 'Token revoked' } },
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
