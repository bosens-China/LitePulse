import React, { useState } from 'react';
import { Activity, Moon, ShieldCheck, Sun } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import type { AuthStatusResponse, AuthUser } from '../../shared/types';
import { ApiError, login, register, setupAdmin } from '../lib/api';

interface AuthScreenProps {
  authStatus: AuthStatusResponse;
  isDark: boolean;
  onToggleTheme: () => void;
  onAuthenticated: (token: string, user: AuthUser) => void;
}

export function AuthScreen({
  authStatus,
  isDark,
  onToggleTheme,
  onAuthenticated,
}: AuthScreenProps) {
  const isSetupMode = !authStatus.initialized;
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveMode = isSetupMode ? 'setup' : mode;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      setError('请填写完整的用户名和密码');
      return;
    }

    if (
      (effectiveMode === 'setup' || effectiveMode === 'register') &&
      password !== confirmPassword
    ) {
      setError('两次输入的密码不一致');
      return;
    }

    setSubmitting(true);
    try {
      let result: { token: string; user: AuthUser };
      if (effectiveMode === 'setup') {
        result = await setupAdmin(trimmedUser, password);
      } else if (effectiveMode === 'register') {
        result = await register(trimmedUser, password);
      } else {
        result = await login(trimmedUser, password);
      }
      onAuthenticated(result.token, result.user);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('网络请求异常，请稍后重试');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="flex items-center justify-between px-6 py-3.5 border-b bg-card">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <span className="w-7 h-7 rounded-md bg-primary text-primary-foreground flex items-center justify-center">
            <Activity className="size-4" aria-hidden="true" />
          </span>
          <span className="font-semibold text-base tracking-tight">LitePulse</span>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={onToggleTheme}
          aria-label={isDark ? '切换到浅色模式' : '切换到深色模式'}
          className="cursor-pointer"
        >
          {isDark ? <Sun /> : <Moon />}
          <span>{isDark ? '浅色' : '深色'}</span>
        </Button>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <Card className="w-full max-w-[420px] py-6">
          <CardHeader className="px-6">
            {effectiveMode === 'setup' && (
              <div className="flex items-center gap-1.5 text-xs font-medium text-primary mb-1">
                <ShieldCheck className="size-4" aria-hidden="true" />
                <span>首次启动引导</span>
              </div>
            )}
            <CardTitle className="text-xl font-semibold tracking-tight">
              {effectiveMode === 'setup'
                ? '初始化超级管理员'
                : effectiveMode === 'login'
                  ? '登录 LitePulse'
                  : '注册成员账号'}
            </CardTitle>
            <CardDescription className="text-sm leading-relaxed">
              {effectiveMode === 'setup'
                ? '首个注册账号将自动成为系统管理员，并在完成后自动关闭公开注册大门，保障私有化部署安全。'
                : effectiveMode === 'login'
                  ? '面向开源作者与独立开发者的全场景自托管统计面板'
                  : '管理员已开放公开注册，创建成员账号开始使用'}
            </CardDescription>
          </CardHeader>

          <CardContent className="px-6 space-y-5">
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="auth-username">用户名</Label>
                <Input
                  id="auth-username"
                  type="text"
                  autoComplete="username"
                  required
                  minLength={2}
                  maxLength={32}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="例如 admin"
                  className="h-9"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="auth-password">密码</Label>
                <Input
                  id="auth-password"
                  type="password"
                  autoComplete={effectiveMode === 'login' ? 'current-password' : 'new-password'}
                  required
                  minLength={6}
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="至少 6 位字符"
                  className="h-9"
                />
              </div>

              {(effectiveMode === 'setup' || effectiveMode === 'register') && (
                <div className="space-y-1.5">
                  <Label htmlFor="auth-confirm-password">确认密码</Label>
                  <Input
                    id="auth-confirm-password"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={6}
                    maxLength={128}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="再次输入密码"
                    className="h-9"
                  />
                </div>
              )}

              <Button
                type="submit"
                size="lg"
                disabled={submitting}
                className="w-full cursor-pointer"
              >
                {submitting
                  ? '提交中...'
                  : effectiveMode === 'setup'
                    ? '创建超级管理员并进入控制台'
                    : effectiveMode === 'login'
                      ? '登录控制台'
                      : '创建账号'}
              </Button>
            </form>

            {!isSetupMode && (
              <>
                <Separator />
                {authStatus.allowRegistration ? (
                  <div className="text-center">
                    <Button
                      variant="link"
                      size="sm"
                      onClick={() => {
                        setError(null);
                        setMode(mode === 'login' ? 'register' : 'login');
                      }}
                      className="cursor-pointer"
                    >
                      {mode === 'login' ? '没有账号？注册新成员' : '已有账号？返回登录'}
                    </Button>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground text-center">
                    公开注册已关闭 · 如需成员账号请联系管理员
                  </p>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
