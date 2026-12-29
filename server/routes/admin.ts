import { Hono } from 'hono';
import {
  createAgentTokenSchema,
  createUserSchema,
  formatZodError,
  updateSettingsSchema,
} from '../../shared/schemas.ts';
import {
  cleanupExpiredEvents,
  createAgentToken,
  createUser,
  deleteUserById,
  findUserById,
  findUserByUsername,
  getRetentionDays,
  getSetting,
  listAgentTokens,
  listUsers,
  revokeAgentToken,
  setSetting,
} from '../db.ts';
import { requireAdmin, requireAuth } from '../middleware/auth.ts';
import { readJsonBody, type AppEnv } from '../types.ts';
import { hashPassword } from '../utils/auth.ts';

export const adminRouter = new Hono<AppEnv>();

adminRouter.use('*', requireAuth, requireAdmin);

adminRouter.get('/settings', (c) => {
  return c.json({
    allow_registration: getSetting('allow_registration') === 'true',
    retention_days: getRetentionDays(),
  });
});

adminRouter.patch('/settings', async (c) => {
  const body = await readJsonBody(c);
  const parsed = updateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: formatZodError(parsed.error) }, 400);
  }

  if (parsed.data.allow_registration !== undefined) {
    setSetting('allow_registration', parsed.data.allow_registration ? 'true' : 'false');
  }
  if (parsed.data.retention_days !== undefined) {
    setSetting('retention_days', String(parsed.data.retention_days));
  }

  return c.json({
    allow_registration: getSetting('allow_registration') === 'true',
    retention_days: getRetentionDays(),
  });
});

adminRouter.post('/retention/cleanup', (c) => {
  const result = cleanupExpiredEvents();
  return c.json({
    deleted: result.deleted,
    retention_days: result.retentionDays,
    cutoff_ms: result.cutoffMs,
  });
});

adminRouter.get('/tokens', (c) => {
  return c.json({ tokens: listAgentTokens() });
});

adminRouter.post('/tokens', async (c) => {
  const body = await readJsonBody(c);
  const parsed = createAgentTokenSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: formatZodError(parsed.error) }, 400);
  }

  const created = createAgentToken({
    userId: c.get('authUser').id,
    name: parsed.data.name,
    scopes: parsed.data.scopes,
  });
  return c.json(created, 201);
});

adminRouter.delete('/tokens/:id', (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) {
    return c.json({ error: '无效的 Token ID' }, 400);
  }
  const revoked = revokeAgentToken(id);
  if (!revoked) {
    return c.json({ error: 'Token 不存在' }, 404);
  }
  return c.json({ revoked: true, token: revoked });
});

adminRouter.get('/users', (c) => {
  return c.json({ users: listUsers() });
});

adminRouter.post('/users', async (c) => {
  const body = await readJsonBody(c);
  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: formatZodError(parsed.error) }, 400);
  }
  if (findUserByUsername(parsed.data.username)) {
    return c.json({ error: '该用户名已存在' }, 409);
  }

  const user = createUser(
    parsed.data.username,
    hashPassword(parsed.data.password),
    parsed.data.role
  );
  return c.json({ user }, 201);
});

adminRouter.delete('/users/:id', (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) {
    return c.json({ error: '无效的用户 ID' }, 400);
  }
  if (id === c.get('authUser').id) {
    return c.json({ error: '无法删除当前正在登录的管理员账号' }, 400);
  }
  const target = findUserById(id);
  if (!target) {
    return c.json({ error: '用户不存在' }, 404);
  }
  deleteUserById(id);
  return c.json({ deleted: true });
});
