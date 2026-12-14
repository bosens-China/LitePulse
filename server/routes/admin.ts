import { Router } from 'express';
import type { UserRole } from '../../shared/types.ts';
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
import { hashPassword } from '../utils/auth.ts';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);

adminRouter.get('/settings', (_req, res) => {
  res.json({
    allow_registration: getSetting('allow_registration') === 'true',
  });
});

adminRouter.patch('/settings', (req, res) => {
  if (typeof req.body?.allow_registration !== 'boolean') {
    res.status(400).json({ error: '无效的注册开关参数' });
    return;
  }
  setSetting('allow_registration', req.body.allow_registration ? 'true' : 'false');
  res.json({ allow_registration: req.body.allow_registration });
});

adminRouter.get('/users', (_req, res) => {
  res.json({ users: listUsers() });
});

adminRouter.post('/users', (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const role: UserRole = req.body?.role === 'admin' ? 'admin' : 'member';

  if (username.length < 2 || username.length > 32 || !/^[a-zA-Z0-9._-]+$/.test(username)) {
    res.status(400).json({ error: '用户名需为 2-32 位字母、数字、下划线、点号或短横线' });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: '密码长度需在 6 到 128 个字符之间' });
    return;
  }
  if (findUserByUsername(username)) {
    res.status(409).json({ error: '该用户名已存在' });
    return;
  }

  const user = createUser(username, hashPassword(password), role);
  res.status(201).json({ user });
});

adminRouter.delete('/users/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: '无效的用户 ID' });
    return;
  }
  if (id === req.authUser!.id) {
    res.status(400).json({ error: '无法删除当前正在登录的管理员账号' });
    return;
  }
  const target = findUserById(id);
  if (!target) {
    res.status(404).json({ error: '用户不存在' });
    return;
  }
  deleteUserById(id);
  res.json({ deleted: true });
});
