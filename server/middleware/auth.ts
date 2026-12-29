import { createMiddleware } from 'hono/factory';
import type { AgentTokenScope } from '../../shared/types.ts';
import { findAgentTokenBySecret, findUserById, touchAgentTokenUsage } from '../db.ts';
import type { AppEnv } from '../types.ts';
import { verifyToken } from '../utils/auth.ts';

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header('authorization');
  if (!header || !header.startsWith('Bearer ')) {
    return c.json({ error: '未授权访问，请先登录' }, 401);
  }

  const token = header.slice(7).trim();
  if (!token) {
    return c.json({ error: '未授权访问，请先登录' }, 401);
  }

  // Agent API Token (`lp_pat_...`)
  if (token.startsWith('lp_pat_')) {
    const tokenRecord = findAgentTokenBySecret(token);
    if (!tokenRecord) {
      return c.json({ error: 'Agent Token 无效' }, 401);
    }
    if (tokenRecord.revoked_at !== null) {
      return c.json({ error: 'Agent Token 已被吊销' }, 401);
    }
    const user = findUserById(tokenRecord.user_id);
    if (!user) {
      return c.json({ error: '账号不存在或已被移除' }, 401);
    }

    touchAgentTokenUsage(tokenRecord.id);
    c.set('authUser', user);
    c.set('authMethod', 'agent_token');
    c.set('authScopes', tokenRecord.scopes);
    await next();
    return;
  }

  // Standard user JWT
  const payload = verifyToken(token);
  if (!payload) {
    return c.json({ error: '登录凭证无效或已过期' }, 401);
  }

  const user = findUserById(payload.sub);
  if (!user) {
    return c.json({ error: '账号不存在或已被移除' }, 401);
  }

  c.set('authUser', user);
  c.set('authMethod', 'jwt');
  await next();
});

export const requireAdmin = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.get('authUser');
  if (!user) {
    return c.json({ error: '未授权访问' }, 401);
  }
  if (c.get('authMethod') === 'agent_token') {
    return c.json({ error: 'Agent Token 无权访问管理员控制台接口' }, 403);
  }
  if (user.role !== 'admin') {
    return c.json({ error: '需要管理员权限' }, 403);
  }
  await next();
});

export function requireScope(...allowedScopes: AgentTokenScope[]) {
  return createMiddleware<AppEnv>(async (c, next) => {
    if (c.get('authMethod') !== 'agent_token') {
      await next();
      return;
    }
    const scopes = c.get('authScopes') ?? [];
    const hasScope = allowedScopes.some((scope) => scopes.includes(scope));
    if (!hasScope) {
      return c.json(
        { error: `当前 Agent Token 缺少所需权限（需要: ${allowedScopes.join(' 或 ')}）` },
        403
      );
    }
    await next();
  });
}
