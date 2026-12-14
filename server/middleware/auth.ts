import { createMiddleware } from 'hono/factory';
import { findUserById } from '../db.ts';
import type { AppEnv } from '../types.ts';
import { verifyToken } from '../utils/auth.ts';

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header('authorization');
  if (!header || !header.startsWith('Bearer ')) {
    return c.json({ error: '未授权访问，请先登录' }, 401);
  }

  const token = header.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    return c.json({ error: '登录凭证无效或已过期' }, 401);
  }

  const user = findUserById(payload.sub);
  if (!user) {
    return c.json({ error: '账号不存在或已被移除' }, 401);
  }

  c.set('authUser', user);
  await next();
});

export const requireAdmin = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.get('authUser');
  if (!user) {
    return c.json({ error: '未授权访问' }, 401);
  }
  if (user.role !== 'admin') {
    return c.json({ error: '需要管理员权限' }, 403);
  }
  await next();
});
