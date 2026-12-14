import { z } from 'zod';
import type { StatsRange } from './types.ts';

export const userRoleSchema = z.enum(['admin', 'member'], {
  error: '无效的用户角色',
});
export const projectTypeSchema = z.enum(['web', 'saas', 'desktop'], {
  error: '无效的项目类型',
});
export const projectStatusSchema = z.enum(['active', 'suspended'], {
  error: '无效的项目状态',
});
export const statsRangeSchema = z.enum(['24h', '7d', '30d']);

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

export const updateSettingsSchema = z.object({
  allow_registration: z.boolean({ error: '无效的注册开关参数' }),
});

export const createProjectSchema = z.object({
  name: z
    .string({ error: '项目名称长度需在 1 到 64 个字符之间' })
    .trim()
    .min(1, '项目名称长度需在 1 到 64 个字符之间')
    .max(64, '项目名称长度需在 1 到 64 个字符之间'),
  type: z.string().trim().toLowerCase().pipe(projectTypeSchema).catch('web'),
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
});

export const toggleShareSchema = z.object({
  enabled: z.boolean({ error: '无效的分享开关参数' }).optional().default(false),
});

export function parseStatsRange(raw: string | undefined, fallback: StatsRange = '7d'): StatsRange {
  const parsed = statsRangeSchema.safeParse(raw);
  return parsed.success ? parsed.data : fallback;
}

export function formatZodError(error: z.ZodError): string {
  return error.issues[0]?.message || '请求参数无效';
}
