import { Hono } from 'hono';
import { createUserSchema, formatZodError, updateSettingsSchema } from '../../shared/schemas.ts';
import {
  createUser,
  deleteUserById,
  findUserById,
  findUserByUsername,
  getSetting,
  listUsers,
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
  });
});

adminRouter.patch('/settings', async (c) => {
  const body = await readJsonBody(c);
  const parsed = updateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: formatZodError(parsed.error) }, 400);
  }
  setSetting('allow_registration', parsed.data.allow_registration ? 'true' : 'false');
  return c.json({ allow_registration: parsed.data.allow_registration });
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
