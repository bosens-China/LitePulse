import { Router } from 'express';
import {
  createInitialAdmin,
  createUser,
  findUserByUsername,
  getSetting,
  getUserCount,
} from '../db.ts';
import { requireAuth } from '../middleware/auth.ts';
import { hashPassword, signToken, verifyPassword } from '../utils/auth.ts';

export const authRouter = Router();

function validateCredentials(usernameRaw: unknown, passwordRaw: unknown): { username: string; password: string } | { error: string } {
  const username = typeof usernameRaw === 'string' ? usernameRaw.trim() : '';
  const password = typeof passwordRaw === 'string' ? passwordRaw : '';

  if (username.length < 2 || username.length > 32) {
    return { error: '用户名长度需在 2 到 32 个字符之间' };
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(username)) {
    return { error: '用户名仅支持字母、数字、下划线、点号与短横线' };
  }
  if (password.length < 6 || password.length > 128) {
    return { error: '密码长度需在 6 到 128 个字符之间' };
  }
  return { username, password };
}

authRouter.get('/status', (_req, res) => {
  const initialized = getUserCount() > 0;
  const allowRegistration = getSetting('allow_registration') === 'true';
  res.json({ initialized, allowRegistration });
});

authRouter.post('/setup', (req, res) => {
  const validated = validateCredentials(req.body?.username, req.body?.password);
  if ('error' in validated) {
    res.status(400).json({ error: validated.error });
    return;
  }

  const passwordHash = hashPassword(validated.password);
  const admin = createInitialAdmin(validated.username, passwordHash);
  if (!admin) {
    res.status(409).json({ error: '系统已完成初始化，请直接登录' });
    return;
  }

  const token = signToken(admin);
  res.status(201).json({ token, user: admin });
});

authRouter.post('/register', (req, res) => {
  const initialized = getUserCount() > 0;
  if (!initialized) {
    // Allow first-user registration via /register as well for convenience, creating admin & locking registration
    const validated = validateCredentials(req.body?.username, req.body?.password);
    if ('error' in validated) {
      res.status(400).json({ error: validated.error });
      return;
    }
    const admin = createInitialAdmin(validated.username, hashPassword(validated.password));
    if (!admin) {
      res.status(409).json({ error: '系统已完成初始化，请直接登录' });
      return;
    }
    const token = signToken(admin);
    res.status(201).json({ token, user: admin });
    return;
  }

  if (getSetting('allow_registration') !== 'true') {
    res.status(403).json({ error: '管理员已关闭公开注册，请联系管理员添加账号' });
    return;
  }

  const validated = validateCredentials(req.body?.username, req.body?.password);
  if ('error' in validated) {
    res.status(400).json({ error: validated.error });
    return;
  }

  if (findUserByUsername(validated.username)) {
    res.status(409).json({ error: '该用户名已存在' });
    return;
  }

  const user = createUser(validated.username, hashPassword(validated.password), 'member');
  const token = signToken(user);
  res.status(201).json({ token, user });
});

authRouter.post('/login', (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!username || !password) {
    res.status(400).json({ error: '请输入用户名和密码' });
    return;
  }

  const dbUser = findUserByUsername(username);
  if (!dbUser || !verifyPassword(password, dbUser.password_hash)) {
    res.status(401).json({ error: '用户名或密码错误' });
    return;
  }

  const user = {
    id: dbUser.id,
    username: dbUser.username,
    role: dbUser.role,
    created_at: dbUser.created_at,
  };
  const token = signToken(user);
  res.json({ token, user });
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.authUser });
});
