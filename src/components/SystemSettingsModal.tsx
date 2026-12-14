import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Trash2, UserPlus } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { AuthUser, UserRole } from '../../shared/types';
import {
  ApiError,
  createUser,
  deleteUser,
  getAdminSettings,
  listUsers,
  updateAdminSettings,
} from '../lib/api';
import { formatDateTime } from '../lib/format';

interface SystemSettingsModalProps {
  open: boolean;
  currentUser: AuthUser;
  onClose: () => void;
}

const ROLE_LABELS: Record<UserRole, string> = {
  member: '成员',
  admin: '管理员',
};

export function SystemSettingsModal({ open, currentUser, onClose }: SystemSettingsModalProps) {
  const queryClient = useQueryClient();
  const [allowRegistration, setAllowRegistration] = useState(false);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingToggle, setSavingToggle] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('member');
  const [creatingUser, setCreatingUser] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingUserId, setDeletingUserId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true);
    setConfirmDeleteId(null);
    setError(null);
    setFeedback(null);

    Promise.all([getAdminSettings(controller.signal), listUsers(controller.signal)])
      .then(([settings, usersRes]) => {
        if (controller.signal.aborted) return;
        setAllowRegistration(settings.allow_registration);
        setUsers(usersRes.users);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof ApiError ? err.message : '加载系统配置失败');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [open]);

  async function handleToggleRegistration(nextValue: boolean) {
    setSavingToggle(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await updateAdminSettings(nextValue);
      setAllowRegistration(res.allow_registration);
      setFeedback(res.allow_registration ? '已开启公开注册' : '已关闭公开注册');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '更新注册开关失败');
    } finally {
      setSavingToggle(false);
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setCreatingUser(true);
    try {
      const { user } = await createUser(newUsername.trim(), newPassword, newRole);
      setUsers((prev) => [...prev, user]);
      setNewUsername('');
      setNewPassword('');
      setNewRole('member');
      setFeedback(`已添加账号 ${user.username}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '添加成员失败');
    } finally {
      setCreatingUser(false);
    }
  }

  async function handleDeleteUser(user: AuthUser) {
    setError(null);
    setFeedback(null);
    setDeletingUserId(user.id);
    try {
      await deleteUser(user.id);
      setUsers((prev) => prev.filter((item) => item.id !== user.id));
      setConfirmDeleteId(null);
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      setFeedback(`已移除账号 ${user.username} 及其名下项目`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '删除账号失败');
    } finally {
      setDeletingUserId(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[88vh] flex flex-col p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-6 py-4 border-b shrink-0">
          <DialogTitle>系统设置与成员管理</DialogTitle>
          <DialogDescription>控制实例公开注册策略及协作成员账号。</DialogDescription>
        </DialogHeader>

        <div className="p-6 overflow-y-auto space-y-6">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {feedback && (
            <Alert className="border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
              <AlertDescription>{feedback}</AlertDescription>
            </Alert>
          )}

          {/* Public registration toggle */}
          <section className="flex items-center justify-between gap-4">
            <div>
              <Label htmlFor="toggle-registration" className="text-sm font-semibold">
                允许公开注册
              </Label>
              <p className="text-xs text-muted-foreground mt-1">
                关闭后登录页不再开放自助注册入口，仅管理员可在此处手动添加成员。
              </p>
            </div>
            <Switch
              id="toggle-registration"
              checked={allowRegistration}
              disabled={loading || savingToggle}
              aria-label="切换公开注册开关"
              onCheckedChange={handleToggleRegistration}
              className="cursor-pointer"
            />
          </section>

          <Separator />

          {/* Add new member */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-foreground">添加新账号</h3>
            <form onSubmit={handleCreateUser} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-4">
                <Label htmlFor="member-username" className="sr-only">
                  用户名
                </Label>
                <Input
                  id="member-username"
                  type="text"
                  required
                  minLength={2}
                  maxLength={32}
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="用户名"
                  className="h-9"
                />
              </div>
              <div className="sm:col-span-4">
                <Label htmlFor="member-password" className="sr-only">
                  初始密码
                </Label>
                <Input
                  id="member-password"
                  type="password"
                  required
                  minLength={6}
                  maxLength={128}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="初始密码 (≥6位)"
                  className="h-9"
                />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="member-role" className="sr-only">
                  角色
                </Label>
                <Select value={newRole} onValueChange={(val) => val && setNewRole(val as UserRole)}>
                  <SelectTrigger id="member-role" className="w-full h-9">
                    <SelectValue>{ROLE_LABELS[newRole]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="member">成员</SelectItem>
                    <SelectItem value="admin">管理员</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="sm:col-span-2">
                <Button
                  type="submit"
                  size="lg"
                  disabled={creatingUser}
                  className="w-full cursor-pointer"
                >
                  <UserPlus />
                  <span>添加</span>
                </Button>
              </div>
            </form>
          </section>

          <Separator />

          {/* Members table */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-foreground">已有账号 ({users.length})</h3>
            {loading ? (
              <div className="py-6 text-center text-sm text-muted-foreground">加载中...</div>
            ) : (
              <div className="rounded-lg border overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>用户名</TableHead>
                      <TableHead>角色</TableHead>
                      <TableHead>创建时间</TableHead>
                      <TableHead className="text-right">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {users.map((user) => (
                      <TableRow key={user.id}>
                        <TableCell className="font-medium">
                          {user.username}
                          {user.id === currentUser.id && (
                            <span className="ml-2 text-xs text-muted-foreground font-normal">
                              (当前)
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {user.role === 'admin' ? '超级管理员' : '普通成员'}
                        </TableCell>
                        <TableCell className="font-mono tabular-nums text-xs text-muted-foreground">
                          {formatDateTime(user.created_at)}
                        </TableCell>
                        <TableCell className="text-right">
                          {user.id !== currentUser.id ? (
                            confirmDeleteId === user.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <span className="text-[11px] text-destructive hidden sm:inline">
                                  将连带删其项目
                                </span>
                                <Button
                                  variant="outline"
                                  size="xs"
                                  disabled={deletingUserId === user.id}
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="cursor-pointer"
                                >
                                  取消
                                </Button>
                                <Button
                                  variant="destructive"
                                  size="xs"
                                  disabled={deletingUserId === user.id}
                                  onClick={() => handleDeleteUser(user)}
                                  className="cursor-pointer"
                                >
                                  {deletingUserId === user.id ? '删除中...' : '确认删除'}
                                </Button>
                              </div>
                            ) : (
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => setConfirmDeleteId(user.id)}
                                aria-label={`删除账号 ${user.username}`}
                                className="text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                              >
                                <Trash2 />
                              </Button>
                            )
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
