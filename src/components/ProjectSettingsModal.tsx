import React, { useEffect, useState } from 'react';
import { AlertTriangle, PauseCircle, PlayCircle, RefreshCw, Trash2 } from 'lucide-react';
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
import type { Project, ProjectType } from '../../shared/types';
import {
  ApiError,
  clearProjectEvents,
  deleteProject,
  resetProjectKey,
  updateProject,
} from '../lib/api';

interface ProjectSettingsModalProps {
  open: boolean;
  project: Project;
  onClose: () => void;
  onUpdated: (project: Project) => void;
  onClearedEvents: () => void;
  onDeleted: (projectId: number) => void;
}

const TYPE_LABELS: Record<ProjectType, string> = {
  web: 'Web 博客',
  saas: 'SaaS 应用',
  desktop: 'Desktop 桌面',
};

export function ProjectSettingsModal({
  open,
  project,
  onClose,
  onUpdated,
  onClearedEvents,
  onDeleted,
}: ProjectSettingsModalProps) {
  const [name, setName] = useState(project.name);
  const [type, setType] = useState<ProjectType>(project.type);
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    'reset-key' | 'clear-events' | 'delete' | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setName(project.name);
    setType(project.type);
  }, [project.id, project.name, project.type]);

  useEffect(() => {
    setConfirmAction(null);
    setError(null);
    setFeedback(null);
  }, [project.id, open]);

  async function handleSaveBasic(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setSaving(true);
    try {
      const { project: updated } = await updateProject(project.id, {
        name: name.trim(),
        type,
      });
      onUpdated(updated);
      setFeedback('项目基本信息已保存');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleStatus() {
    setError(null);
    setFeedback(null);
    setBusyAction('status');
    try {
      const nextStatus = project.status === 'active' ? 'suspended' : 'active';
      const { project: updated } = await updateProject(project.id, { status: nextStatus });
      onUpdated(updated);
      setFeedback(
        nextStatus === 'suspended'
          ? '已暂停接收数据：上报接口将返回 HTTP 410 Gone 通知客户端停止上报'
          : '已恢复正常接收数据'
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '更新状态失败');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleResetKey() {
    setError(null);
    setFeedback(null);
    setBusyAction('reset-key');
    try {
      const { project: updated } = await resetProjectKey(project.id);
      onUpdated(updated);
      setConfirmAction(null);
      setFeedback(`已生成新 app_key：${updated.app_key}（历史统计数据已完整保留）`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '重置 Key 失败');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleClearEvents() {
    setError(null);
    setFeedback(null);
    setBusyAction('clear-events');
    try {
      const { deleted } = await clearProjectEvents(project.id);
      onClearedEvents();
      setConfirmAction(null);
      setFeedback(`已清空 ${deleted} 条统计事件记录`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '清空数据失败');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDeleteProject() {
    setError(null);
    setBusyAction('delete');
    try {
      await deleteProject(project.id);
      onDeleted(project.id);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '删除项目失败');
      setBusyAction(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] flex flex-col p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-6 py-4 border-b shrink-0">
          <DialogTitle>项目设置</DialogTitle>
          <DialogDescription>管理项目基础配置、410 远程熔断开关与外部上报密钥。</DialogDescription>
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

          {/* Basic info */}
          <form onSubmit={handleSaveBasic} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1.5">
                <Label htmlFor="settings-project-name" className="text-xs text-muted-foreground">
                  项目名称
                </Label>
                <Input
                  id="settings-project-name"
                  type="text"
                  required
                  maxLength={64}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-9"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="settings-project-type" className="text-xs text-muted-foreground">
                  场景类型
                </Label>
                <Select value={type} onValueChange={(val) => val && setType(val as ProjectType)}>
                  <SelectTrigger id="settings-project-type" className="w-full h-9">
                    <SelectValue>{TYPE_LABELS[type]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="web">Web 博客</SelectItem>
                    <SelectItem value="saas">SaaS 应用</SelectItem>
                    <SelectItem value="desktop">Desktop 桌面</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="submit" disabled={saving} className="cursor-pointer">
                {saving ? '保存中...' : '保存修改'}
              </Button>
            </div>
          </form>

          <Separator />

          {/* Kill-switch */}
          <section className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                远程熔断开关（HTTP 410 Gone）
              </h3>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                当前状态：
                <strong
                  className={
                    project.status === 'active'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }
                >
                  {project.status === 'active' ? ' 正常接收中' : ' 已暂停（熔断中）'}
                </strong>
                。暂停后采集网关将返回 <code className="font-mono">410 Gone</code>
                ，指示前端脚本和桌面端停止继续发送请求。
              </p>
            </div>
            <Button
              variant="outline"
              disabled={busyAction !== null}
              onClick={handleToggleStatus}
              className={`cursor-pointer shrink-0 ${
                project.status === 'active'
                  ? 'border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10'
                  : 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10'
              }`}
            >
              {project.status === 'active' ? (
                <>
                  <PauseCircle />
                  <span>暂停接收</span>
                </>
              ) : (
                <>
                  <PlayCircle />
                  <span>恢复接收</span>
                </>
              )}
            </Button>
          </section>

          <Separator />

          {/* Reset app_key */}
          <section className="space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-foreground">重置上报 Key (app_key)</h3>
                <p className="text-xs text-muted-foreground mt-1">
                  当前 Key：<code className="font-mono text-foreground">{project.app_key}</code>
                  。重置仅替换外部标识，历史事件通过内部 ID 关联不会丢失。
                </p>
              </div>
              {confirmAction !== 'reset-key' && (
                <Button
                  variant="outline"
                  onClick={() => setConfirmAction('reset-key')}
                  className="cursor-pointer shrink-0"
                >
                  <RefreshCw />
                  <span>重置 Key</span>
                </Button>
              )}
            </div>
            {confirmAction === 'reset-key' && (
              <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    确认重置？旧 app_key 将立即失效，需同步更新客户端埋点配置，历史数据保持不变。
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmAction(null)}
                    className="cursor-pointer"
                  >
                    取消
                  </Button>
                  <Button
                    size="sm"
                    disabled={busyAction === 'reset-key'}
                    onClick={handleResetKey}
                    className="bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
                  >
                    {busyAction === 'reset-key' ? '重置中...' : '确认重置'}
                  </Button>
                </div>
              </div>
            )}
          </section>

          <Separator />

          {/* Danger Zone: Clear Events & Delete Project */}
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-foreground">清空统计数据</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  删除该项目下所有已采集的事件记录，适合清理联调测试数据。
                </p>
              </div>
              {confirmAction !== 'clear-events' ? (
                <Button
                  variant="destructive"
                  onClick={() => setConfirmAction('clear-events')}
                  className="cursor-pointer shrink-0"
                >
                  清空数据
                </Button>
              ) : (
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmAction(null)}
                    className="cursor-pointer"
                  >
                    取消
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={busyAction === 'clear-events'}
                    onClick={handleClearEvents}
                    className="cursor-pointer"
                  >
                    {busyAction === 'clear-events' ? '清空中...' : '确认清空'}
                  </Button>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-4 pt-3 border-t">
              <div>
                <h3 className="text-sm font-semibold text-destructive">删除项目</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  永久移除项目配置及其全部历史事件，操作不可撤销。
                </p>
              </div>
              {confirmAction !== 'delete' ? (
                <Button
                  variant="destructive"
                  onClick={() => setConfirmAction('delete')}
                  className="cursor-pointer shrink-0"
                >
                  <Trash2 />
                  <span>删除项目</span>
                </Button>
              ) : (
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmAction(null)}
                    className="cursor-pointer"
                  >
                    取消
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={busyAction === 'delete'}
                    onClick={handleDeleteProject}
                    className="cursor-pointer"
                  >
                    {busyAction === 'delete' ? '删除中...' : '确认永久删除'}
                  </Button>
                </div>
              )}
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
