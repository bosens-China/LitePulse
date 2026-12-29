import { z } from 'zod';
import type { AgentTokenScope, StatsRange } from './types.ts';

export const QUERY_PROP_KEY_REGEX = /^[a-zA-Z0-9_]+$/;

export const QUERY_BUILTIN_GROUP_BY_COLUMNS = [
  'event_name',
  'platform',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'country',
  'os',
  'browser',
  'arch',
  'device_type',
  'app_version',
  'url',
  'referer',
] as const;

export const ALL_AGENT_TOKEN_SCOPES: readonly AgentTokenScope[] = [
  'projects:read',
  'projects:write',
  'stats:read',
] as const;

export const userRoleSchema = z.enum(['admin', 'member'], {
  error: '无效的用户角色',
});
export const projectTypeSchema = z.enum(['web', 'saas', 'desktop'], {
  error: '无效的项目类型',
});
export const projectStatusSchema = z.enum(['active', 'suspended'], {
  error: '无效的项目状态',
});
export const integrationModeSchema = z.enum(['script', 'vite', 'sdk', 'http'], {
  error: '无效的接入模式',
});
export const statsRangeSchema = z.enum(['today', 'yesterday', '24h', '7d', '30d', '90d']);
export const agentTokenScopeSchema = z.enum(['projects:read', 'projects:write', 'stats:read'], {
  error: '无效的 Token 权限范围',
});

const usernameSchema = z
  .string({ error: '用户名长度需在 2 到 32 个字符之间' })
  .trim()
  .min(2, '用户名长度需在 2 到 32 个字符之间')
  .max(32, '用户名长度需在 2 到 32 个字符之间')
  .regex(/^[a-zA-Z0-9._-]+$/, '用户名仅支持字母、数字、下划线、点号与短横线');

const passwordSchema = z
  .string({ error: '密码长度需在 6 到 128 个字符之间' })
  .min(6, '密码长度需在 6 到 128 个字符之间')
  .max(128, '密码长度需在 6 到 128 个字符之间');

const optionalNullableTrimmedString = (maxLength: number, errorMsg: string) =>
  z
    .union([z.string().trim().max(maxLength, errorMsg), z.null()])
    .optional()
    .transform((val) => {
      if (val === undefined) return undefined;
      if (val === null || val === '') return null;
      return val;
    });

export const allowedOriginsSchema = z
  .array(z.string().trim().min(1).max(255))
  .max(50, '允许来源域名最多配置 50 项')
  .transform((origins) => Array.from(new Set(origins.map((o) => o.toLowerCase()))));

export const credentialsSchema = z.object({
  username: usernameSchema,
  password: passwordSchema,
});

export const loginSchema = z.object({
  username: z.string({ error: '请输入用户名和密码' }).trim().min(1, '请输入用户名和密码'),
  password: z.string({ error: '请输入用户名和密码' }).min(1, '请输入用户名和密码'),
});

export const createUserSchema = z.object({
  username: usernameSchema,
  password: passwordSchema,
  role: userRoleSchema.optional().default('member'),
});

export const updateSettingsSchema = z
  .object({
    allow_registration: z.boolean({ error: '无效的注册开关参数' }).optional(),
    retention_days: z
      .number({ error: '保留天数必须是整数' })
      .int('保留天数必须是整数')
      .min(0, '保留天数不能为负数')
      .max(3650, '保留天数最大为 3650 天')
      .optional(),
  })
  .refine((data) => data.allow_registration !== undefined || data.retention_days !== undefined, {
    message: '请至少提供一个可更新的配置项',
  });

export const createProjectSchema = z.object({
  name: z
    .string({ error: '项目名称长度需在 1 到 64 个字符之间' })
    .trim()
    .min(1, '项目名称长度需在 1 到 64 个字符之间')
    .max(64, '项目名称长度需在 1 到 64 个字符之间'),
  type: z.string().trim().toLowerCase().pipe(projectTypeSchema).catch('web'),
  repo: optionalNullableTrimmedString(255, '仓库标识不能超过 255 个字符'),
  homepage: optionalNullableTrimmedString(512, '主页地址不能超过 512 个字符'),
  allowed_origins: allowedOriginsSchema.optional(),
  integration_mode: z.union([integrationModeSchema, z.null()]).optional(),
  sdk_version: optionalNullableTrimmedString(64, 'SDK 版本号不能超过 64 个字符'),
});

export const updateProjectSchema = z.object({
  name: z
    .string({ error: '项目名称长度需在 1 到 64 个字符之间' })
    .trim()
    .min(1, '项目名称长度需在 1 到 64 个字符之间')
    .max(64, '项目名称长度需在 1 到 64 个字符之间')
    .optional(),
  type: z
    .string({ error: '无效的项目类型' })
    .trim()
    .toLowerCase()
    .pipe(projectTypeSchema)
    .optional(),
  status: z
    .string({ error: '无效的项目状态' })
    .trim()
    .toLowerCase()
    .pipe(projectStatusSchema)
    .optional(),
  repo: optionalNullableTrimmedString(255, '仓库标识不能超过 255 个字符'),
  homepage: optionalNullableTrimmedString(512, '主页地址不能超过 512 个字符'),
  allowed_origins: allowedOriginsSchema.optional(),
  integration_mode: z.union([integrationModeSchema, z.null()]).optional(),
  sdk_version: optionalNullableTrimmedString(64, 'SDK 版本号不能超过 64 个字符'),
});

export const ensureProjectSchema = z
  .object({
    name: z
      .string({ error: '项目名称长度需在 1 到 64 个字符之间' })
      .trim()
      .min(1, '项目名称长度需在 1 到 64 个字符之间')
      .max(64, '项目名称长度需在 1 到 64 个字符之间')
      .optional(),
    repo: optionalNullableTrimmedString(255, '仓库标识不能超过 255 个字符'),
    type: z
      .string({ error: '无效的项目类型，有效值为 web | saas | desktop' })
      .trim()
      .toLowerCase()
      .pipe(
        z.enum(['web', 'saas', 'desktop'], {
          error: '无效的项目类型，有效值为 web | saas | desktop',
        })
      )
      .optional()
      .default('web'),
    homepage: optionalNullableTrimmedString(512, '主页地址不能超过 512 个字符'),
    allowed_origins: allowedOriginsSchema.optional(),
    integration_mode: z.union([integrationModeSchema, z.null()]).optional(),
    sdk_version: optionalNullableTrimmedString(64, 'SDK 版本号不能超过 64 个字符'),
  })
  .refine((data) => Boolean(data.repo || data.name), {
    message: '请至少提供 repo 或 name',
  });

export const toggleShareSchema = z.object({
  enabled: z.boolean({ error: '无效的分享开关参数' }).optional().default(false),
});

export const createAgentTokenSchema = z.object({
  name: z
    .string({ error: 'Token 名称长度需在 1 到 64 个字符之间' })
    .trim()
    .min(1, 'Token 名称长度需在 1 到 64 个字符之间')
    .max(64, 'Token 名称长度需在 1 到 64 个字符之间'),
  scopes: z
    .array(agentTokenScopeSchema)
    .min(1, '请至少选择一个权限范围')
    .max(10)
    .optional()
    .default(['projects:read', 'projects:write', 'stats:read'])
    .transform((scopes) => Array.from(new Set(scopes))),
});

const funnelStepsSchema = z
  .array(
    z
      .string({ error: '步骤事件名不能为空' })
      .trim()
      .min(1, '步骤事件名不能为空')
      .max(128, '步骤事件名不能超过 128 个字符')
  )
  .min(3, '漏斗至少需要 3 个有序步骤')
  .max(6, '漏斗最多支持 6 个步骤');

export const createFunnelSchema = z.object({
  name: z
    .string({ error: '漏斗名称长度需在 1 到 64 个字符之间' })
    .trim()
    .min(1, '漏斗名称长度需在 1 到 64 个字符之间')
    .max(64, '漏斗名称长度需在 1 到 64 个字符之间'),
  steps: funnelStepsSchema,
});

export const updateFunnelSchema = z
  .object({
    name: z
      .string({ error: '漏斗名称长度需在 1 到 64 个字符之间' })
      .trim()
      .min(1, '漏斗名称长度需在 1 到 64 个字符之间')
      .max(64, '漏斗名称长度需在 1 到 64 个字符之间')
      .optional(),
    steps: funnelStepsSchema.optional(),
  })
  .refine((data) => data.name !== undefined || data.steps !== undefined, {
    message: '请至少提供 name 或 steps',
  });

const BUILTIN_GROUP_BY_SET = new Set<string>(QUERY_BUILTIN_GROUP_BY_COLUMNS);

export function isValidQueryGroupBy(value: string): boolean {
  if (BUILTIN_GROUP_BY_SET.has(value)) {
    return true;
  }
  if (value.startsWith('props.')) {
    const key = value.slice(6);
    return QUERY_PROP_KEY_REGEX.test(key);
  }
  return false;
}

export function isValidQueryMetric(value: string): boolean {
  if (value === 'count' || value === 'unique_users') {
    return true;
  }
  if (value.startsWith('sum:props.') || value.startsWith('avg:props.')) {
    const key = value.slice(10);
    return QUERY_PROP_KEY_REGEX.test(key);
  }
  return false;
}

export const projectQuerySchema = z.object({
  event_name: z.string().trim().min(1).max(128).optional(),
  range: statsRangeSchema.optional().default('7d'),
  tz: z.number().int().min(-720).max(840).optional().default(0),
  group_by: z
    .string()
    .trim()
    .refine(isValidQueryGroupBy, {
      message: '无效的 group_by 字段，仅支持内置维度列或 props.<alphanumeric_underscore>',
    })
    .optional(),
  metrics: z
    .array(
      z.string().trim().refine(isValidQueryMetric, {
        message:
          '无效的 metrics 项，仅支持 count、unique_users、sum:props.<key> 或 avg:props.<key>',
      })
    )
    .min(1, '请至少指定一个 metric')
    .max(10, '最多同时查询 10 个 metric')
    .optional()
    .default(['count', 'unique_users'])
    .transform((items) => Array.from(new Set(items))),
  limit: z.number().int().min(1).max(100).optional().default(50),
});

export function parseStatsRange(raw: string | undefined, fallback: StatsRange = '7d'): StatsRange {
  const parsed = statsRangeSchema.safeParse(raw);
  return parsed.success ? parsed.data : fallback;
}

export function parseRetentionDays(raw: string | undefined): 7 | 14 | 30 {
  if (raw === '7') return 7;
  if (raw === '30') return 30;
  return 14;
}

export function formatZodError(error: z.ZodError): string {
  return error.issues[0]?.message || '请求参数无效';
}
