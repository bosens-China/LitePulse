import type { NextFunction, Request, Response } from 'express';
import type { AuthUser } from '../../shared/types.ts';
import { findUserById } from '../db.ts';
import { verifyToken } from '../utils/auth.ts';

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: '未授权访问，请先登录' });
    return;
  }

  const token = header.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: '登录凭证无效或已过期' });
    return;
  }

  const user = findUserById(payload.sub);
  if (!user) {
    res.status(401).json({ error: '账号不存在或已被移除' });
    return;
  }

  req.authUser = user;
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: '未授权访问' });
    return;
  }
  if (req.authUser.role !== 'admin') {
    res.status(403).json({ error: '需要管理员权限' });
    return;
  }
  next();
}
