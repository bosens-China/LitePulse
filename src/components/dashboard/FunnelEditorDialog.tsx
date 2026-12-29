import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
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
import type { ProjectFunnel } from '../../../shared/types';
import { ApiError, createFunnel, updateFunnel } from '../../lib/api';

interface FunnelEditorDialogProps {
  open: boolean;
  projectId: number;
  editingFunnel: ProjectFunnel | null;
  suggestedEvents: string[];
  onClose: () => void;
  onSaved: (funnel: ProjectFunnel) => void;
}

export function FunnelEditorDialog({
  open,
  projectId,
  editingFunnel,
  suggestedEvents,
  onClose,
  onSaved,
}: FunnelEditorDialogProps) {
  const [formName, setFormName] = useState('');
  const [formSteps, setFormSteps] = useState<string[]>(['$pageview', '', '']);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingFunnel) {
      setFormName(editingFunnel.name);
      setFormSteps([...editingFunnel.steps]);
    } else {
      setFormName('');
      setFormSteps(['$pageview', suggestedEvents[0] ?? 'signup', suggestedEvents[1] ?? 'purchase']);
    }
    setFormError(null);
  }, [open, editingFunnel, suggestedEvents]);

  function updateStep(index: number, value: string) {
    setFormSteps((prev) => prev.map((item, idx) => (idx === index ? value : item)));
  }

  function moveStep(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= formSteps.length) return;
    setFormSteps((prev) => {
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function addStep() {
    if (formSteps.length >= 6) return;
    setFormSteps((prev) => [...prev, '']);
  }

  function removeStep(index: number) {
    if (formSteps.length <= 3) return;
    setFormSteps((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleSaveFunnel(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const trimmedName = formName.trim();
    const cleanedSteps = formSteps.map((s) => s.trim()).filter(Boolean);
    if (!trimmedName) {
      setFormError('请输入漏斗名称');
      return;
    }
    if (cleanedSteps.length < 3 || cleanedSteps.length > 6) {
      setFormError('请填写 3 到 6 个有序事件名');
      return;
    }

    setSaving(true);
    try {
      const { funnel } = editingFunnel
        ? await updateFunnel(projectId, editingFunnel.id, {
            name: trimmedName,
            steps: cleanedSteps,
          })
        : await createFunnel(projectId, {
            name: trimmedName,
            steps: cleanedSteps,
          });
      onSaved(funnel);
      onClose();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : '保存漏斗失败');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-lg p-6">
        <DialogHeader>
          <DialogTitle>{editingFunnel ? '编辑转化漏斗' : '新建转化漏斗'}</DialogTitle>
          <DialogDescription>
            按发生顺序填写 3~6 个事件名称（例如 <code className="font-mono">$pageview</code>、
            <code className="font-mono">signup</code>、
            <code className="font-mono">payment_succeeded</code>）。
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSaveFunnel} className="flex flex-col gap-4">
          {formError && (
            <Alert variant="destructive">
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="funnel-name">漏斗名称</Label>
            <Input
              id="funnel-name"
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="例如：注册到付费转化"
              maxLength={64}
              required
              className="h-9"
            />
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <Label>有序事件步骤 ({formSteps.length}/6)</Label>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={formSteps.length >= 6}
                onClick={addStep}
                className="cursor-pointer"
              >
                <Plus />
                <span>添加步骤</span>
              </Button>
            </div>

            <div className="flex flex-col gap-2">
              {formSteps.map((step, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  <span className="w-6 text-center font-mono text-xs text-muted-foreground shrink-0">
                    {idx + 1}.
                  </span>
                  <Input
                    value={step}
                    onChange={(e) => updateStep(idx, e.target.value)}
                    placeholder={`第 ${idx + 1} 步事件名`}
                    maxLength={128}
                    required
                    className="h-8 font-mono text-xs"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    disabled={idx === 0}
                    onClick={() => moveStep(idx, -1)}
                    aria-label="上移步骤"
                    className="cursor-pointer"
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    disabled={idx === formSteps.length - 1}
                    onClick={() => moveStep(idx, 1)}
                    aria-label="下移步骤"
                    className="cursor-pointer"
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    disabled={formSteps.length <= 3}
                    onClick={() => removeStep(idx)}
                    aria-label="删除步骤"
                    className="text-muted-foreground hover:text-destructive cursor-pointer"
                  >
                    <X />
                  </Button>
                </div>
              ))}
            </div>

            {suggestedEvents.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] text-muted-foreground">快速填入：</span>
                {['$pageview', ...suggestedEvents].slice(0, 8).map((ev) => (
                  <Button
                    key={ev}
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => {
                      const emptyIdx = formSteps.findIndex((s) => s.trim() === '');
                      if (emptyIdx !== -1) {
                        updateStep(emptyIdx, ev);
                      } else if (formSteps.length < 6) {
                        setFormSteps((prev) => [...prev, ev]);
                      }
                    }}
                    className="font-mono text-[11px] h-6 px-2 cursor-pointer"
                  >
                    {ev}
                  </Button>
                ))}
              </div>
            )}
          </div>

          <DialogFooter className="-mx-6 -mb-6 mt-2">
            <Button type="button" variant="outline" onClick={onClose} className="cursor-pointer">
              取消
            </Button>
            <Button type="submit" disabled={saving} className="cursor-pointer">
              {saving ? '保存中...' : '保存漏斗'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
