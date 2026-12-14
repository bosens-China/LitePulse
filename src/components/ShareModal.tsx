import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Globe } from 'lucide-react';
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
import { Switch } from '@/components/ui/switch';
import type { Project } from '../../shared/types';
import { ApiError, toggleProjectShare } from '../lib/api';

interface ShareModalProps {
  open: boolean;
  project: Project;
  onClose: () => void;
  onUpdated: (project: Project) => void;
  onPreviewShare: (shareToken: string) => void;
}

export function ShareModal({ open, project, onClose, onUpdated, onPreviewShare }: ShareModalProps) {
  const [toggling, setToggling] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEnabled = Boolean(project.share_token);
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const shareUrl = project.share_token ? `${origin}/share/${project.share_token}` : '';

  async function handleToggle(nextEnabled: boolean) {
    setError(null);
    setToggling(true);
    try {
      const { project: updated } = await toggleProjectShare(project.id, nextEnabled);
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '更新分享状态失败');
    } finally {
      setToggling(false);
    }
  }

  async function handleCopy() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked silently
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-lg p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Globe className="size-4 text-primary" aria-hidden="true" />
            <span>公开只读分享链接</span>
          </DialogTitle>
          <DialogDescription>
            适合开源作者挂在 GitHub README 中透明展示访问趋势与活跃数据。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="flex items-start justify-between gap-4">
            <div>
              <Label htmlFor="toggle-public-share" className="text-sm font-semibold">
                开启公开数据看板
              </Label>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                访客仅可只读查看统计图表，不会暴露 <code className="font-mono">app_key</code>{' '}
                或管理权限。
              </p>
            </div>
            <Switch
              id="toggle-public-share"
              checked={isEnabled}
              disabled={toggling}
              aria-label="切换公开只读分享链接"
              onCheckedChange={handleToggle}
              className="mt-0.5 cursor-pointer"
            />
          </div>

          {isEnabled && project.share_token && (
            <div className="space-y-3 pt-1">
              <Label htmlFor="public-share-url" className="text-xs text-muted-foreground">
                只读分享地址
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  id="public-share-url"
                  type="text"
                  readOnly
                  value={shareUrl}
                  className="font-mono text-xs h-9"
                />
                <Button
                  variant="outline"
                  size="lg"
                  onClick={handleCopy}
                  className="cursor-pointer shrink-0"
                >
                  {copied ? (
                    <>
                      <Check className="text-emerald-600" />
                      <span>已复制</span>
                    </>
                  ) : (
                    <>
                      <Copy />
                      <span>复制</span>
                    </>
                  )}
                </Button>
              </div>
              <div className="flex justify-end pt-1">
                <Button
                  onClick={() => {
                    onClose();
                    onPreviewShare(project.share_token!);
                  }}
                  className="cursor-pointer"
                >
                  <ExternalLink />
                  <span>预览公开只读看板</span>
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
