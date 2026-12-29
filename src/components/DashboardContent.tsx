import React from 'react';
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { ChevronRight, Code2, Sparkles, UserSearch } from 'lucide-react';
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
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { ProjectStatsResponse } from '../../shared/types';
import { formatDateTime, formatNumber, rangeLabel } from '../lib/format';
import { FunnelCard } from './dashboard/FunnelCard';
import { KpiCardsRow } from './dashboard/KpiCardsRow';
import { RetentionCard } from './dashboard/RetentionCard';
import { TrafficBreakdownsSection } from './dashboard/TrafficBreakdownsSection';

interface DashboardContentProps {
  projectId?: number;
  stats: ProjectStatsResponse | null;
  loading: boolean;
  readOnly?: boolean;
  onSelectCustomEvent: (eventName: string) => void;
  onOpenUserTimeline?: () => void;
  onOpenIntegration?: () => void;
}

const trendChartConfig = {
  pv: {
    label: '总次数 (PV)',
    color: 'var(--chart-1)',
  },
  uv: {
    label: '独立访客 (UV)',
    color: 'var(--chart-2)',
  },
} satisfies ChartConfig;

export function DashboardContent({
  projectId,
  stats,
  loading,
  readOnly = false,
  onSelectCustomEvent,
  onOpenUserTimeline,
  onOpenIntegration,
}: DashboardContentProps) {
  if (loading && !stats) {
    return (
      <div className="flex flex-col gap-6" aria-busy="true" aria-label="正在加载统计数据">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Card key={i}>
              <CardHeader className="pb-2">
                <Skeleton className="h-3.5 w-28" />
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                <Skeleton className="h-8 w-24" />
                <Skeleton className="h-3 w-36" />
              </CardContent>
            </Card>
          ))}
        </div>
        <Card>
          <CardContent className="pt-6">
            <Skeleton className="h-72 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!stats) {
    return null;
  }

  const isEmpty = stats.summary.pv === 0;
  const isHourly = stats.range === '24h' || stats.range === 'today' || stats.range === 'yesterday';
  const suggestedEvents = (stats.customEvents ?? []).map((item) => item.event_name);

  return (
    <div className="flex flex-col gap-6">
      {isEmpty && !readOnly && onOpenIntegration && (
        <Card>
          <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-1">
            <div className="flex flex-col gap-1">
              <h2 className="text-sm font-semibold text-foreground">等待接收第一条上报事件</h2>
              <p className="text-xs text-muted-foreground">
                通过 @litepulse/vite、/t.js 或 @litepulse/sdk
                接入你的应用，或直接在「接入与调试」中发送模拟测试数据。
              </p>
            </div>
            <Button onClick={onOpenIntegration} size="lg" className="cursor-pointer shrink-0">
              <Code2 />
              <span>打开接入指南与模拟器</span>
            </Button>
          </CardContent>
        </Card>
      )}

      <KpiCardsRow
        summary={stats.summary}
        previousSummary={stats.previous_summary}
        onlineNow={stats.online_now}
        bounceRate={stats.bounce_rate}
        avgDurationMs={stats.avg_duration_ms}
        range={stats.range}
      />

      <section aria-label="趋势图表">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold">访问与触发趋势</CardTitle>
            <CardDescription className="text-xs">
              {isHourly
                ? `按小时聚合${rangeLabel(stats.range)}数据`
                : `按自然日聚合${rangeLabel(stats.range)}数据`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={trendChartConfig} className="h-72 w-full aspect-auto">
              <AreaChart
                accessibilityLayer
                data={stats.trend}
                margin={{ top: 8, right: 20, left: -8, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="fillPv" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-pv)" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="var(--color-pv)" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="fillUv" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-uv)" stopOpacity={0.24} />
                    <stop offset="95%" stopColor="var(--color-uv)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  minTickGap={24}
                  tick={{ fontSize: 11, fontFamily: 'var(--font-mono)' }}
                />
                <YAxis
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                  width={44}
                  tick={{ fontSize: 11, fontFamily: 'var(--font-mono)' }}
                />
                <ChartTooltip content={<ChartTooltipContent indicator="line" />} />
                <ChartLegend content={<ChartLegendContent />} />
                <Area
                  dataKey="pv"
                  type="monotone"
                  stroke="var(--color-pv)"
                  strokeWidth={2}
                  fill="url(#fillPv)"
                  isAnimationActive={false}
                />
                <Area
                  dataKey="uv"
                  type="monotone"
                  stroke="var(--color-uv)"
                  strokeWidth={2}
                  fill="url(#fillUv)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ChartContainer>
          </CardContent>
        </Card>
      </section>

      <TrafficBreakdownsSection stats={stats} />

      {!readOnly && projectId !== undefined && (
        <>
          <FunnelCard projectId={projectId} range={stats.range} suggestedEvents={suggestedEvents} />
          <RetentionCard projectId={projectId} />
        </>
      )}

      <section aria-label="自定义业务事件排行榜">
        <Card>
          <CardHeader className="border-b">
            <div className="flex flex-col gap-1">
              <CardTitle className="text-sm font-semibold">自定义业务事件排行</CardTitle>
              <CardDescription className="text-xs">
                点击任意事件可查看最近 20 条上报的扩展属性 (props JSON) 明细
              </CardDescription>
            </div>
            <CardAction>
              <div className="flex items-center gap-3">
                {!readOnly && onOpenUserTimeline && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={onOpenUserTimeline}
                    className="cursor-pointer"
                  >
                    <UserSearch />
                    <span>查询用户轨迹</span>
                  </Button>
                )}
                <span className="text-xs font-mono tabular-nums text-muted-foreground">
                  共 {stats.customEvents.length} 类事件
                </span>
              </div>
            </CardAction>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            {stats.customEvents.length === 0 ? (
              <div className="px-5 py-12 text-center flex flex-col items-center gap-2">
                <Sparkles className="w-5 h-5 text-muted-foreground/40" aria-hidden="true" />
                <p className="text-sm text-muted-foreground">
                  当前时间范围内暂无自定义业务事件（例如
                  ai_chat、subscribe、generate_weekly_report）
                </p>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">事件名称</TableHead>
                    <TableHead className="text-right">触发次数</TableHead>
                    <TableHead className="text-right">独立触发人数 (UV)</TableHead>
                    <TableHead className="text-right">最近上报</TableHead>
                    <TableHead className="text-right pr-5">明细</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stats.customEvents.map((row) => (
                    <TableRow key={row.event_name}>
                      <TableCell className="pl-5 font-mono text-[13px] font-medium">
                        {row.event_name}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums font-semibold">
                        {formatNumber(row.count)}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-muted-foreground">
                        {formatNumber(row.uv)}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-xs text-muted-foreground">
                        {formatDateTime(row.last_seen)}
                      </TableCell>
                      <TableCell className="text-right pr-5">
                        <Button
                          variant="link"
                          size="sm"
                          onClick={() => onSelectCustomEvent(row.event_name)}
                          className="h-auto p-0 text-xs cursor-pointer"
                        >
                          <span>查看 props</span>
                          <ChevronRight className="size-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
