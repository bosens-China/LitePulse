import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Filter, Pencil, Plus, Trash2 } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import type { ProjectFunnel, StatsRange } from '../../../shared/types';
import {
  ApiError,
  deleteFunnel,
  getClientTzOffsetMinutes,
  getFunnelReport,
  listFunnels,
} from '../../lib/api';
import { formatNumber, formatPercent, rangeLabel, toPercentValue } from '../../lib/format';
import { FunnelEditorDialog } from './FunnelEditorDialog';

interface FunnelCardProps {
  projectId: number;
  range: StatsRange;
  suggestedEvents: string[];
}

export function FunnelCard({ projectId, range, suggestedEvents }: FunnelCardProps) {
  const queryClient = useQueryClient();
  const [selectedFunnelId, setSelectedFunnelId] = useState<number | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingFunnel, setEditingFunnel] = useState<ProjectFunnel | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const funnelsQuery = useQuery({
    queryKey: ['project-funnels', projectId],
    queryFn: ({ signal }) => listFunnels(projectId, signal),
  });

  const funnels = funnelsQuery.data?.funnels ?? [];
  const activeFunnel =
    funnels.find((f) => f.id === selectedFunnelId) ?? (funnels.length > 0 ? funnels[0] : null);

  useEffect(() => {
    setConfirmDelete(false);
    setDeleteError(null);
  }, [projectId, activeFunnel?.id]);

  const reportQuery = useQuery({
    queryKey: ['project-funnel-report', projectId, activeFunnel?.id, range],
    queryFn: ({ signal }) =>
      getFunnelReport(projectId, activeFunnel!.id, range, getClientTzOffsetMinutes(), signal),
    enabled: Boolean(activeFunnel),
  });

  function openCreateDialog() {
    setEditingFunnel(null);
    setEditorOpen(true);
  }

  function openEditDialog(funnel: ProjectFunnel) {
    setEditingFunnel(funnel);
    setEditorOpen(true);
  }

  async function handleFunnelSaved(funnel: ProjectFunnel) {
    setSelectedFunnelId(funnel.id);
    await queryClient.invalidateQueries({ queryKey: ['project-funnels', projectId] });
    await queryClient.invalidateQueries({ queryKey: ['project-funnel-report', projectId] });
  }

  async function handleDeleteActiveFunnel() {
    if (!activeFunnel) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteFunnel(projectId, activeFunnel.id);
      setConfirmDelete(false);
      setSelectedFunnelId(null);
      await queryClient.invalidateQueries({ queryKey: ['project-funnels', projectId] });
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : '删除漏斗失败');
    } finally {
      setDeleting(false);
    }
  }

  const report = reportQuery.data;

  return (
    <section aria-label="转化漏斗">
      <Card>
        <CardHeader className="border-b">
          <div className="flex flex-col gap-1">
            <CardTitle className="text-sm font-semibold">转化漏斗</CardTitle>
            <CardDescription className="text-xs">
              配置 3~6 步有序关键事件，统计{rangeLabel(range)}逐步转化率与流失节点
            </CardDescription>
          </div>
          <CardAction>
            <div className="flex flex-wrap items-center gap-2">
              {funnels.length > 0 && activeFunnel && (
                <Select
                  value={String(activeFunnel.id)}
                  onValueChange={(val) => val && setSelectedFunnelId(Number(val))}
                >
                  <SelectTrigger className="h-8 min-w-36 text-xs" aria-label="选择漏斗">
                    <SelectValue>{activeFunnel.name}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {funnels.map((funnel) => (
                      <SelectItem key={funnel.id} value={String(funnel.id)}>
                        {funnel.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              {activeFunnel && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openEditDialog(activeFunnel)}
                  className="cursor-pointer"
                >
                  <Pencil />
                  <span>编辑</span>
                </Button>
              )}

              {activeFunnel &&
                (confirmDelete ? (
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={deleting}
                      onClick={() => setConfirmDelete(false)}
                      className="cursor-pointer"
                    >
                      取消
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={deleting}
                      onClick={handleDeleteActiveFunnel}
                      className="cursor-pointer"
                    >
                      {deleting ? '删除中...' : '确认删除'}
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setConfirmDelete(true)}
                    aria-label="删除当前漏斗"
                    className="text-muted-foreground hover:text-destructive cursor-pointer"
                  >
                    <Trash2 />
                  </Button>
                ))}

              <Button
                variant="outline"
                size="sm"
                onClick={openCreateDialog}
                className="cursor-pointer"
              >
                <Plus />
                <span>新建漏斗</span>
              </Button>
            </div>
          </CardAction>
        </CardHeader>

        <CardContent className="pt-4 flex flex-col gap-3">
          {deleteError && (
            <Alert variant="destructive">
              <AlertDescription>{deleteError}</AlertDescription>
            </Alert>
          )}

          {funnelsQuery.isPending ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-4/5" />
              <Skeleton className="h-10 w-3/5" />
            </div>
          ) : funnels.length === 0 ? (
            <div className="py-8 text-center flex flex-col items-center gap-2.5">
              <Filter className="size-5 text-muted-foreground/50" aria-hidden="true" />
              <p className="text-sm text-muted-foreground">
                尚未配置转化漏斗。例如：
                <code className="font-mono">$pageview → signup → payment_succeeded</code>
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={openCreateDialog}
                className="cursor-pointer"
              >
                <Plus />
                <span>创建第一个漏斗</span>
              </Button>
            </div>
          ) : reportQuery.isError ? (
            <Alert variant="destructive">
              <AlertDescription>
                {reportQuery.error instanceof ApiError
                  ? reportQuery.error.message
                  : '漏斗报表加载失败'}
              </AlertDescription>
            </Alert>
          ) : reportQuery.isPending || !report ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-4/5" />
              <Skeleton className="h-10 w-2/3" />
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>共 {report.steps.length} 个有序步骤 · 按访客/用户去重计算</span>
                <span className="font-mono tabular-nums text-foreground font-semibold">
                  整体转化率：{formatPercent(report.overall_conversion_rate)}
                </span>
              </div>

              <div className="flex flex-col gap-3">
                {report.steps.map((step, idx) => {
                  const widthPct = toPercentValue(step.conversion_rate);
                  return (
                    <div
                      key={`${step.step_index}-${step.event_name}`}
                      className="flex flex-col gap-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="inline-flex items-center justify-center size-5 rounded-full bg-primary/10 text-primary font-mono text-[11px] font-semibold shrink-0">
                            {idx + 1}
                          </span>
                          <span className="font-mono font-medium text-foreground truncate">
                            {step.event_name}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                          <span className="font-semibold text-foreground">
                            {formatNumber(step.count)} 人
                          </span>
                          <span className="text-primary font-medium">
                            总转化 {formatPercent(step.conversion_rate)}
                          </span>
                          {idx > 0 && (
                            <span className="text-muted-foreground">
                              上步转化 {formatPercent(step.step_conversion_rate)} · 流失{' '}
                              {formatNumber(step.drop_off_count)} (
                              {formatPercent(step.drop_off_rate)})
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${Math.max(step.count > 0 ? 2 : 0, widthPct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <FunnelEditorDialog
        open={editorOpen}
        projectId={projectId}
        editingFunnel={editingFunnel}
        suggestedEvents={suggestedEvents}
        onClose={() => setEditorOpen(false)}
        onSaved={handleFunnelSaved}
      />
    </section>
  );
}
