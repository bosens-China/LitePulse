import React, { useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { AgentToken, AgentTokenScope } from '../../shared/types';
import { ApiError, createAgentToken, listAgentTokens, revokeAgentToken } from '../lib/api';
import { formatRelativeTime, scopeLabel } from '../lib/format';

const ALL_SCOPES: readonly AgentTokenScope[] = ['projects:read', 'projects:write', 'stats:read'];

interface AgentTokenManagerProps {
  active: boolean;
}

export function AgentTokenManager({ active }: AgentTokenManagerProps) {
  const [tokens, setTokens] = useState<AgentToken[]>([]);
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<AgentTokenScope[]>([
    'projects:read',
    'projects:write',
    'stats:read',
  ]);
  const [creating, setCreating] = useState(false);
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [confirmRevokeId, setConfirmRevokeId] = useState<number | null>(null);
  const [revokingId, setRevokingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setConfirmRevokeId(null);

    listAgentTokens(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setTokens(res.tokens ?? []);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err instanceof ApiError ? err.message : '加载 Agent Token 列表失败');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [active]);

  function toggleScope(scope: AgentTokenScope, checked: boolean) {
    setScopes((prev) => {
      if (checked) {
        return prev.includes(scope) ? prev : [...prev, scope];
      }
      return prev.filter((item) => item !== scope);
    });
  }

  async function handleCreateToken(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setError('请输入 Token 名称');
      return;
    }
    if (scopes.length === 0) {
      setError('请至少开启一个权限范围');
      return;
    }

    setCreating(true);
    try {
      const res = await createAgentToken(trimmed, scopes);
      setTokens((prev) => [res.token, ...prev]);
      setCreatedSecret(res.secret);
      setCopiedSecret(false);
      setName('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '签发 Agent Token 失败');
    } finally {
      setCreating(false);
    }
  }

  async function handleCopySecret() {
    if (!createdSecret) return;
    try {
      await navigator.clipboard.writeText(createdSecret);
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 1800);
    } catch {
      // Clipboard blocked silently
    }
  }

  async function handleRevoke(id: number) {
    setError(null);
    setRevokingId(id);
    try {
      await revokeAgentToken(id);
      setTokens((prev) =>
        prev.map((item) => (item.id === id ? { ...item, revoked_at: Date.now() } : item))
      );
      setConfirmRevokeId(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '吊销 Token 失败');
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* One-time plaintext secret banner */}
      {createdSecret && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 flex flex-col gap-2.5">
          <div className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
            <ShieldAlert className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              请立即复制并保存此 Agent Token！出于安全考虑，关闭后将
              <strong>无法再次查看明文</strong>
              。请仅配置在本机环境变量 <code className="font-mono">LITEPULSE_TOKEN</code>
              ，严禁提交到任何业务仓库。
            </span>
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 rounded-md border bg-background px-3 py-2 font-mono text-xs text-foreground break-all select-all">
              {createdSecret}
            </code>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleCopySecret}
              className="cursor-pointer shrink-0"
            >
              {copiedSecret ? (
                <>
                  <Check className="text-emerald-600" />
                  <span>已复制</span>
                </>
              ) : (
                <>
                  <Copy />
                  <span>复制 Token</span>
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      {/* Create token form */}
      <form
        onSubmit={handleCreateToken}
        className="rounded-lg border bg-muted/20 p-4 flex flex-col gap-4"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="size-4 text-primary" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-foreground">签发新 Agent API Token</h3>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="flex-1">
            <Label htmlFor="agent-token-name" className="sr-only">
              Token 名称
            </Label>
            <Input
              id="agent-token-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：MacBook Codex / 多仓自动接入助手"
              maxLength={64}
              required
              className="h-9"
            />
          </div>
          <Button type="submit" disabled={creating} className="cursor-pointer shrink-0">
            <Plus />
            <span>{creating ? '签发中...' : '生成 Token'}</span>
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {ALL_SCOPES.map((scope) => {
            const checked = scopes.includes(scope);
            return (
              <div
                key={scope}
                className="flex items-center justify-between gap-2 rounded-md border bg-background px-3 py-2"
              >
                <div className="flex flex-col min-w-0">
                  <Label htmlFor={`scope-${scope}`} className="text-xs font-medium cursor-pointer">
                    {scopeLabel(scope)}
                  </Label>
                  <span className="font-mono text-[10px] text-muted-foreground">{scope}</span>
                </div>
                <Switch
                  id={`scope-${scope}`}
                  size="sm"
                  checked={checked}
                  onCheckedChange={(next) => toggleScope(scope, next)}
                  className="cursor-pointer"
                />
              </div>
            );
          })}
        </div>
      </form>

      {/* Existing tokens table */}
      <div className="flex flex-col gap-2.5">
        <h3 className="text-sm font-semibold text-foreground">已签发 Token ({tokens.length})</h3>
        {loading ? (
          <div className="py-6 text-center text-sm text-muted-foreground">加载中...</div>
        ) : tokens.length === 0 ? (
          <div className="rounded-lg border border-dashed py-8 text-center text-xs text-muted-foreground">
            尚未签发任何 Agent Token。签发后可配合新版 LitePulse Skill 一键接入并巡检多个代码仓库。
          </div>
        ) : (
          <div className="rounded-lg border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>名称与前缀</TableHead>
                  <TableHead>权限范围</TableHead>
                  <TableHead>最近使用</TableHead>
                  <TableHead className="text-right">状态 / 操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tokens.map((token) => {
                  const isRevoked = Boolean(token.revoked_at);
                  return (
                    <TableRow key={token.id} className={isRevoked ? 'opacity-55' : ''}>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <span className="font-medium text-xs text-foreground">{token.name}</span>
                          <code className="font-mono text-[11px] text-muted-foreground">
                            {token.prefix}…
                          </code>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {token.scopes.map((sc) => (
                            <span
                              key={sc}
                              className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
                            >
                              {sc}
                            </span>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {token.last_used_at ? formatRelativeTime(token.last_used_at) : '从未使用'}
                      </TableCell>
                      <TableCell className="text-right">
                        {isRevoked ? (
                          <span className="text-xs text-muted-foreground">已吊销</span>
                        ) : confirmRevokeId === token.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              variant="outline"
                              size="xs"
                              disabled={revokingId === token.id}
                              onClick={() => setConfirmRevokeId(null)}
                              className="cursor-pointer"
                            >
                              取消
                            </Button>
                            <Button
                              variant="destructive"
                              size="xs"
                              disabled={revokingId === token.id}
                              onClick={() => handleRevoke(token.id)}
                              className="cursor-pointer"
                            >
                              {revokingId === token.id ? '吊销中...' : '确认吊销'}
                            </Button>
                          </div>
                        ) : (
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => setConfirmRevokeId(token.id)}
                            className="text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                          >
                            <Trash2 />
                            <span>吊销</span>
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
}
