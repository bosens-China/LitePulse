import React, { useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronRight, Code2, Sparkles } from 'lucide-react';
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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { ProjectStatsResponse, RankedItem } from '../../shared/types';
import { formatDateTime, formatNumber, platformLabel, rangeLabel } from '../lib/format';

interface DashboardContentProps {
  stats: ProjectStatsResponse | null;
  loading: boolean;
  readOnly?: boolean;
  onSelectCustomEvent: (eventName: string) => void;
  onOpenIntegration?: () => void;
}

type TrafficTab = 'pages' | 'referers';
type EnvTab = 'os' | 'version' | 'platform' | 'browser';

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

const breakdownChartConfig = {
  count: {
    label: '触发次数',
    color: 'var(--chart-1)',
  },
  uv: {
    label: '独立访客 (UV)',
    color: 'var(--chart-2)',
  },
} satisfies ChartConfig;

function HorizontalBreakdownChart({
  items,
  emptyText,
  formatName,
}: {
  items: RankedItem[];
  emptyText: string;
  formatName?: (name: string) => string;
}) {
  if (items.length === 0) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">{emptyText}</div>
    );
  }

  const chartData = items.map((item) => {
    const fullLabel = formatName ? formatName(item.name) : item.name;
    const shortLabel = fullLabel.length > 24 ? `${fullLabel.slice(0, 22)}…` : fullLabel;
    return {
      label: shortLabel,
      fullLabel,
      count: item.count,
      uv: item.uv,
      summary: `${formatNumber(item.count)} (${formatNumber(item.uv)} UV)`,
    };
  });

  const chartHeight = Math.max(180, chartData.length * 40 + 16);

  return (
    <ChartContainer
      config={breakdownChartConfig}
      className="w-full aspect-auto"
      style={{ height: `${chartHeight}px` }}
    >
      <BarChart
        accessibilityLayer
        data={chartData}
        layout="vertical"
        margin={{ top: 4, right: 92, left: 4, bottom: 4 }}
        barCategoryGap={8}
      >
        <CartesianGrid horizontal={false} strokeDasharray="3 3" />
        <XAxis type="number" hide allowDecimals={false} />
        <YAxis
          type="category"
          dataKey="label"
          width={150}
          tickLine={false}
          axisLine={false}
          tick={{ fontSize: 12, fontFamily: 'var(--font-mono)' }}
        />
        <ChartTooltip
          cursor={{ fill: 'var(--muted)', opacity: 0.45 }}
          content={
            <ChartTooltipContent
              labelFormatter={(_value, payload) => {
                const first = payload?.[0]?.payload as { fullLabel?: string } | undefined;
                return first?.fullLabel ?? '';
              }}
            />
          }
        />
        <Bar
          dataKey="count"
          fill="var(--color-count)"
          fillOpacity={0.85}
          radius={[0, 4, 4, 0]}
          barSize={22}
          isAnimationActive={false}
        >
          <LabelList
            dataKey="summary"
            position="right"
            offset={8}
            className="fill-foreground font-mono text-[11px] tabular-nums"
          />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}

export function DashboardContent({
  stats,
  loading,
  readOnly = false,
  onSelectCustomEvent,
  onOpenIntegration,
}: DashboardContentProps) {
  const [trafficTab, setTrafficTab] = useState<TrafficTab>('pages');
  const [envTab, setEnvTab] = useState<EnvTab>('os');

  if (loading && !stats) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="正在加载统计数据">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <Card key={i}>
              <CardHeader className="pb-2">
                <Skeleton className="h-3.5 w-28" />
              </CardHeader>
              <CardContent className="space-y-2">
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

  const envItems =
    envTab === 'os'
      ? stats.osBreakdown
      : envTab === 'version'
        ? stats.versionBreakdown
        : envTab === 'platform'
          ? stats.platformBreakdown
          : stats.browserBreakdown;

  const envEmptyText =
    envTab === 'version'
      ? '暂无软件版本上报数据（桌面端/CLI 可在 JSON 中携带 app_version）'
      : '当前时间范围内暂无终端分布数据';

  return (
    <div className="space-y-6">
      {isEmpty && !readOnly && onOpenIntegration && (
        <Card>
          <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-1">
            <div>
              <h2 className="text-sm font-semibold text-foreground">等待接收第一条上报事件</h2>
              <p className="text-xs text-muted-foreground mt-1">
                复制一段代码接入你的博客、SaaS 或桌面应用，或直接在「接入指南与调试」中发送模拟测试数据。
              </p>
            </div>
            <Button onClick={onOpenIntegration} size="lg" className="cursor-pointer shrink-0">
              <Code2 />
              <span>打开接入指南与模拟器</span>
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Row 1: 4 Core KPI Cards */}
      <section aria-label="核心指标" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-0">
            <CardDescription className="text-xs font-medium">
              真实访客 / 活跃设备 (UV)
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-foreground">
              {formatNumber(stats.summary.uv)}
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {rangeLabel(stats.range)} · 免 Cookie 去重统计
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-0">
            <CardDescription className="text-xs font-medium">
              总浏览 / 触发次数 (PV)
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-foreground">
              {formatNumber(stats.summary.pv)}
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {rangeLabel(stats.range)} · 含页面浏览与事件上报
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-0">
            <CardDescription className="text-xs font-medium">自定义业务事件数</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-foreground">
              {formatNumber(stats.summary.customEvents)}
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              非 $ 系统前缀的业务埋点总计
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-0">
            <CardDescription className="text-xs font-medium">已绑定登录用户数</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-foreground">
              {formatNumber(stats.summary.identifiedUsers)}
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              通过 identify() 关联的独立 user_id
            </p>
          </CardContent>
        </Card>
      </section>

      {/* Row 2: Wide UV & PV Area Trend Chart (shadcn ChartContainer + Recharts) */}
      <section aria-label="趋势图表">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold">访问与触发趋势</CardTitle>
            <CardDescription className="text-xs">
              {stats.range === '24h'
                ? '按小时聚合最近 24 小时数据'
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

      {/* Row 3: Two-Column Breakdown Grid (shadcn ChartContainer BarChart + Tabs) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader className="border-b">
            <CardTitle className="text-sm font-semibold">内容与来源</CardTitle>
            <CardAction>
              <Tabs
                value={trafficTab}
                onValueChange={(v) => setTrafficTab(v as TrafficTab)}
              >
                <TabsList aria-label="内容与来源维度切换">
                  <TabsTrigger value="pages" className="text-xs px-2.5 cursor-pointer">
                    热门页面
                  </TabsTrigger>
                  <TabsTrigger value="referers" className="text-xs px-2.5 cursor-pointer">
                    流量来源
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </CardAction>
          </CardHeader>
          <CardContent className="pt-2">
            {trafficTab === 'pages' ? (
              <HorizontalBreakdownChart
                items={stats.topPages}
                emptyText="暂无页面路径数据（上报事件包含 url 时自动汇总）"
              />
            ) : (
              <HorizontalBreakdownChart
                items={stats.topReferers}
                emptyText="暂无外部来源域名数据（已自动过滤站内自身跳转）"
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b">
            <CardTitle className="text-sm font-semibold">终端与版本</CardTitle>
            <CardAction>
              <Tabs value={envTab} onValueChange={(v) => setEnvTab(v as EnvTab)}>
                <TabsList aria-label="终端与版本维度切换">
                  <TabsTrigger value="os" className="text-xs px-2 cursor-pointer">
                    操作系统
                  </TabsTrigger>
                  <TabsTrigger value="version" className="text-xs px-2 cursor-pointer">
                    软件版本
                  </TabsTrigger>
                  <TabsTrigger value="platform" className="text-xs px-2 cursor-pointer">
                    平台
                  </TabsTrigger>
                  <TabsTrigger value="browser" className="text-xs px-2 cursor-pointer">
                    浏览器
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </CardAction>
          </CardHeader>
          <CardContent className="pt-2">
            <HorizontalBreakdownChart
              items={envItems}
              emptyText={envEmptyText}
              formatName={envTab === 'platform' ? platformLabel : undefined}
            />
          </CardContent>
        </Card>
      </section>

      {/* Row 4: Custom Events Table (shadcn Table) */}
      <section aria-label="自定义业务事件排行榜">
        <Card>
          <CardHeader className="border-b">
            <CardTitle className="text-sm font-semibold">自定义业务事件排行</CardTitle>
            <CardDescription className="text-xs">
              点击任意事件可查看最近 20 条上报的扩展属性 (props JSON) 明细
            </CardDescription>
            <CardAction>
              <span className="text-xs font-mono tabular-nums text-muted-foreground">
                共 {stats.customEvents.length} 类事件
              </span>
            </CardAction>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            {stats.customEvents.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <Sparkles className="w-5 h-5 text-muted-foreground/40 mx-auto mb-2" aria-hidden="true" />
                <p className="text-sm text-muted-foreground">
                  当前时间范围内暂无自定义业务事件（例如 ai_chat、subscribe、generate_weekly_report）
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
