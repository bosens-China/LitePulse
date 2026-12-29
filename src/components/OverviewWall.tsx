import React, { useMemo, useState } from 'react';
import { Area, AreaChart, ResponsiveContainer, Tooltip } from 'recharts';
import {
  Activity,
  ChevronRight,
  GitBranch,
  Globe,
  Layers,
  Monitor,
  Plus,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { ProjectOverviewItem, ProjectType } from '../../shared/types';
import {
  formatDeltaPct,
  formatNumber,
  formatRelativeTime,
  healthStatusMeta,
  integrationModeLabel,
  projectTypeLabel,
} from '../lib/format';

type OverviewFilter = 'all' | ProjectType;

interface OverviewWallProps {
  items: ProjectOverviewItem[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  onRefresh: () => void;
  onSelectProject: (projectId: number) => void;
  onOpenCreateProject: () => void;
}

const FILTER_TABS: ReadonlyArray<{ value: OverviewFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'web', label: '网站' },
  { value: 'saas', label: 'SaaS' },
  { value: 'desktop', label: '桌面与 CLI' },
];

function TypeIcon({ type }: { type: ProjectType }) {
  switch (type) {
    case 'web':
      return <Globe className="size-4 text-muted-foreground shrink-0" aria-hidden="true" />;
    case 'saas':
      return <Layers className="size-4 text-muted-foreground shrink-0" aria-hidden="true" />;
    case 'desktop':
      return <Monitor className="size-4 text-muted-foreground shrink-0" aria-hidden="true" />;
  }
}

function DeltaBadge({ delta }: { delta: number | null }) {
  if (delta === null) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-md bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
        <TrendingUp className="size-3" aria-hidden="true" />
        <span>新增</span>
      </span>
    );
  }
  const isUp = delta > 0.05;
  const isDown = delta < -0.05;
  const cls = isUp
    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
    : isDown
      ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
      : 'bg-muted text-muted-foreground';

  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums ${cls}`}
    >
      {isUp && <TrendingUp className="size-3" aria-hidden="true" />}
      {isDown && <TrendingDown className="size-3" aria-hidden="true" />}
      <span>{formatDeltaPct(delta)}</span>
    </span>
  );
}

export function OverviewWall({
  items,
  loading,
  refreshing,
  error,
  onRefresh,
  onSelectProject,
  onOpenCreateProject,
}: OverviewWallProps) {
  const [filter, setFilter] = useState<OverviewFilter>('all');

  const filteredItems = useMemo(
    () => (filter === 'all' ? items : items.filter((item) => item.project.type === filter)),
    [items, filter]
  );

  const aggregates = useMemo(() => {
    let todayUv = 0;
    let todayPv = 0;
    let onlineTotal = 0;
    let staleCount = 0;
    for (const item of filteredItems) {
      todayUv += item.today_uv;
      todayPv += item.today_pv;
      onlineTotal += item.online_5m;
      if (item.health === 'stale') staleCount += 1;
    }
    return { todayUv, todayPv, onlineTotal, staleCount };
  }, [filteredItems]);

  return (
    <div className="flex flex-col gap-6">
      {/* Header bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">全部项目总览</h1>
          <p className="text-xs text-muted-foreground">
            一屏巡检所有网站、SaaS 与桌面/CLI 项目的今日流量、在线人数与运行状态。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Tabs value={filter} onValueChange={(v) => setFilter(v as OverviewFilter)}>
            <TabsList aria-label="按项目类型筛选">
              {FILTER_TABS.map((tab) => (
                <TabsTrigger
                  key={tab.value}
                  value={tab.value}
                  className="text-xs px-3 cursor-pointer"
                >
                  {tab.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          <Button
            variant="outline"
            size="icon"
            onClick={onRefresh}
            aria-label="刷新项目总览"
            className="cursor-pointer"
          >
            <RefreshCw className={refreshing ? 'animate-spin' : ''} />
          </Button>

          <Button onClick={onOpenCreateProject} className="cursor-pointer">
            <Plus />
            <span>新建项目</span>
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Top aggregate strip */}
      <section aria-label="全局汇总" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="py-1 flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">当前视图项目</span>
            <span className="text-2xl font-semibold font-mono tabular-nums text-foreground">
              {formatNumber(filteredItems.length)}
            </span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-1 flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">今日独立访客 / DAU</span>
            <span className="text-2xl font-semibold font-mono tabular-nums text-foreground">
              {formatNumber(aggregates.todayUv)}
            </span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-1 flex flex-col gap-1">
            <span className="text-xs text-muted-foreground flex items-center gap-1.5">
              <span
                className={`inline-block size-2 rounded-full ${
                  aggregates.onlineTotal > 0
                    ? 'bg-emerald-500 animate-pulse'
                    : 'bg-muted-foreground/40'
                }`}
                aria-hidden="true"
              />
              <span>5 分钟实时在线</span>
            </span>
            <span className="text-2xl font-semibold font-mono tabular-nums text-foreground">
              {formatNumber(aggregates.onlineTotal)}
            </span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-1 flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">今日总事件 / PV</span>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-2xl font-semibold font-mono tabular-nums text-foreground">
                {formatNumber(aggregates.todayPv)}
              </span>
              {aggregates.staleCount > 0 && (
                <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  {aggregates.staleCount} 项断流
                </span>
              )}
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Cards grid */}
      {loading && items.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <Card key={i}>
              <CardHeader className="pb-2">
                <Skeleton className="h-4 w-36" />
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <Skeleton className="h-8 w-28" />
                <Skeleton className="h-14 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center flex flex-col items-center gap-3">
            <Activity className="size-6 text-muted-foreground/50" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">
              当前分类下暂无项目，可切换筛选或新建统计项目。
            </p>
            <Button variant="outline" onClick={onOpenCreateProject} className="cursor-pointer">
              <Plus />
              <span>新建项目</span>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <section
          aria-label="项目卡片列表"
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
        >
          {filteredItems.map((item) => {
            const { project } = item;
            const health = healthStatusMeta(item.health);
            const isDesktop = project.type === 'desktop';
            const gradientId = `spark-${project.id}`;

            return (
              <Card
                key={project.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectProject(project.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectProject(project.id);
                  }
                }}
                className="group cursor-pointer transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <CardContent className="flex flex-col gap-3.5 py-1">
                  {/* Top row: name + health */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex flex-col gap-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <TypeIcon type={project.type} />
                        <h2 className="text-sm font-semibold text-foreground truncate group-hover:text-primary transition-colors">
                          {project.name}
                        </h2>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span>{projectTypeLabel(project.type)}</span>
                        {project.repo && (
                          <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-foreground/80 max-w-44 truncate">
                            <GitBranch className="size-2.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">{project.repo}</span>
                          </span>
                        )}
                        {project.integration_mode && (
                          <span className="rounded bg-muted/70 px-1.5 py-0.5 font-mono text-[10px]">
                            {integrationModeLabel(project.integration_mode)}
                          </span>
                        )}
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium shrink-0 ${health.badgeClass}`}
                    >
                      <span className={`size-1.5 rounded-full ${health.dotClass}`} />
                      <span>{health.label}</span>
                    </span>
                  </div>

                  {/* Metrics row */}
                  <div className="flex items-end justify-between gap-3">
                    <div className="flex items-baseline gap-4">
                      <div className="flex flex-col">
                        <span className="text-[11px] text-muted-foreground">
                          {isDesktop ? '今日 DAU' : '今日 UV'}
                        </span>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="text-2xl font-semibold font-mono tabular-nums text-foreground">
                            {formatNumber(item.today_uv)}
                          </span>
                          <DeltaBadge delta={item.uv_delta_pct} />
                        </div>
                      </div>

                      <div className="flex flex-col">
                        <span className="text-[11px] text-muted-foreground">
                          {isDesktop ? '今日事件' : '今日 PV'}
                        </span>
                        <span className="text-base font-medium font-mono tabular-nums text-muted-foreground mt-0.5">
                          {formatNumber(item.today_pv)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 text-xs font-mono tabular-nums text-muted-foreground shrink-0">
                      <span
                        className={`size-2 rounded-full ${
                          item.online_5m > 0
                            ? 'bg-emerald-500 animate-pulse'
                            : 'bg-muted-foreground/30'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{item.online_5m} 在线</span>
                    </div>
                  </div>

                  {/* 7-day mini sparkline */}
                  <div className="h-12 w-full">
                    {item.sparkline_7d.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart
                          data={item.sparkline_7d}
                          margin={{ top: 2, right: 2, left: 2, bottom: 2 }}
                        >
                          <defs>
                            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.28} />
                              <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0.02} />
                            </linearGradient>
                          </defs>
                          <Tooltip
                            content={({ active, payload }) => {
                              if (!active || !payload || payload.length === 0) return null;
                              const pt = payload[0].payload as {
                                date: string;
                                uv: number;
                                pv: number;
                              };
                              return (
                                <div className="rounded-md border bg-popover px-2 py-1 text-[11px] font-mono text-popover-foreground shadow-sm">
                                  <div>{pt.date}</div>
                                  <div>
                                    UV {formatNumber(pt.uv)} · PV {formatNumber(pt.pv)}
                                  </div>
                                </div>
                              );
                            }}
                          />
                          <Area
                            type="monotone"
                            dataKey="uv"
                            stroke="var(--chart-1)"
                            strokeWidth={1.75}
                            fill={`url(#${gradientId})`}
                            isAnimationActive={false}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex items-center justify-center rounded border border-dashed text-[11px] text-muted-foreground">
                        近 7 天暂无趋势数据
                      </div>
                    )}
                  </div>

                  {/* Footer */}
                  <div className="pt-2 border-t flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>最近上报：{formatRelativeTime(item.last_event_at)}</span>
                    <span className="inline-flex items-center gap-0.5 text-primary/80 group-hover:text-primary font-medium">
                      <span>看板</span>
                      <ChevronRight className="size-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </section>
      )}
    </div>
  );
}
