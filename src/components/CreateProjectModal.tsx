import React, { useState } from 'react';
import { Globe, Layers, Monitor } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { Project, ProjectType } from '../../shared/types';
import { ApiError, createProject } from '../lib/api';
import { projectTypeDescription, projectTypeLabel } from '../lib/format';

interface CreateProjectModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (project: Project) => void;
}

const PROJECT_TYPES: { value: ProjectType; icon: React.ReactNode }[] = [
  { value: 'web', icon: <Globe className="size-4" aria-hidden="true" /> },
  { value: 'saas', icon: <Layers className="size-4" aria-hidden="true" /> },
  { value: 'desktop', icon: <Monitor className="size-4" aria-hidden="true" /> },
];

export function CreateProjectModal({ open, onClose, onCreated }: CreateProjectModalProps) {
  const [name, setName] = useState('');
  const [type, setType] = useState<ProjectType>('web');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setError('请输入项目名称');
      return;
    }

    setSubmitting(true);
    try {
      const { project } = await createProject(trimmed, type);
      setName('');
      setType('web');
      onCreated(project);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '创建项目失败');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md p-6">
        <DialogHeader>
          <DialogTitle>新建统计项目</DialogTitle>
          <DialogDescription>
            为博客、SaaS 或桌面应用创建独立的统计项目与专属 app_key。
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="new-project-name">项目名称</Label>
            <Input
              id="new-project-name"
              type="text"
              required
              maxLength={64}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：个人博客、英语AI付费站、周报AI桌面端"
              className="h-9"
            />
          </div>

          <div className="space-y-2">
            <Label>应用场景类型</Label>
            <div className="grid grid-cols-1 gap-2">
              {PROJECT_TYPES.map((option) => {
                const active = type === option.value;
                return (
                  <Button
                    key={option.value}
                    type="button"
                    variant="outline"
                    onClick={() => setType(option.value)}
                    className={`h-auto w-full justify-start gap-3 px-3.5 py-3 text-left cursor-pointer ${
                      active ? 'border-primary bg-primary/5 ring-1 ring-primary/30' : ''
                    }`}
                  >
                    <span className={active ? 'text-primary' : 'text-muted-foreground'}>
                      {option.icon}
                    </span>
                    <span className="flex flex-col">
                      <span className="text-sm font-medium text-foreground">
                        {projectTypeLabel(option.value)}
                      </span>
                      <span className="text-xs font-normal text-muted-foreground">
                        {projectTypeDescription(option.value)}
                      </span>
                    </span>
                  </Button>
                );
              })}
            </div>
          </div>

          <DialogFooter className="-mx-6 -mb-6 mt-2">
            <Button type="button" variant="outline" onClick={onClose} className="cursor-pointer">
              取消
            </Button>
            <Button type="submit" disabled={submitting} className="cursor-pointer">
              {submitting ? '创建中...' : '创建项目'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
