import { Hono } from 'hono';
import { credentialsSchema, formatZodError, loginSchema } from '../../shared/schemas.ts';
import {
  createInitialAdmin,
  createUser,
  findUserByUsername,
  getSetting,
  getUserCount,
} from '../db.ts';
import { requireAuth } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { readJsonBody, type AppEnv } from '../types.ts';
import { hashPassword, signToken, verifyPassword } from '../utils/auth.ts';

export const authRouter = new Hono<AppEnv>();

const authRateLimit = createRateLimiter({
  bucket: 'auth',
  windowMs: 60_000,
  maxRequests: 20,
});

authRouter.get('/status', (c) => {
  const initialized = getUserCount() > 0;
  const allowRegistration = getSetting('allow_registration') === 'true';
  return c.json({ initialized, allowRegistration });
});

authRouter.post('/setup', authRateLimit, async (c) => {
  const body = await readJsonBody(c);
  const parsed = credentialsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: formatZodError(parsed.error) }, 400);
  }

  const admin = createInitialAdmin(parsed.data.username, hashPassword(parsed.data.password));
  if (!admin) {
    return c.json({ error: '系统已完成初始化，请直接登录' }, 409);
  }

  return c.json({ token: signToken(admin), user: admin }, 201);
});

authRouter.post('/register', authRateLimit, async (c) => {
  const body = await readJsonBody(c);
  const initialized = getUserCount() > 0;
  if (!initialized) {
    const parsed = credentialsSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: formatZodError(parsed.error) }, 400);
    }
    const admin = createInitialAdmin(parsed.data.username, hashPassword(parsed.data.password));
    if (!admin) {
      return c.json({ error: '系统已完成初始化，请直接登录' }, 409);
    }
    return c.json({ token: signToken(admin), user: admin }, 201);
  }

  if (getSetting('allow_registration') !== 'true') {
    return c.json({ error: '管理员已关闭公开注册，请联系管理员添加账号' }, 403);
  }

  const parsed = credentialsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: formatZodError(parsed.error) }, 400);
  }

  if (findUserByUsername(parsed.data.username)) {
    return c.json({ error: '该用户名已存在' }, 409);
  }

  const user = createUser(parsed.data.username, hashPassword(parsed.data.password), 'member');
  return c.json({ token: signToken(user), user }, 201);
});

authRouter.post('/login', authRateLimit, async (c) => {
  const body = await readJsonBody(c);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: formatZodError(parsed.error) }, 400);
  }

  const dbUser = findUserByUsername(parsed.data.username);
  if (!dbUser || !verifyPassword(parsed.data.password, dbUser.password_hash)) {
    return c.json({ error: '用户名或密码错误' }, 401);
  }

  const user = {
    id: dbUser.id,
    username: dbUser.username,
    role: dbUser.role,
    created_at: dbUser.created_at,
  };
  return c.json({ token: signToken(user), user });
});

authRouter.get('/me', requireAuth, (c) => {
  return c.json({ user: c.get('authUser') });
});
