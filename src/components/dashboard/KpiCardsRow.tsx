import React from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { Card, CardAction, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import type { StatsRange, StatsSummary } from '../../../shared/types';
import {
  calculateDeltaPct,
  formatDeltaPct,
  formatDurationMs,
  formatNumber,
  formatPercent,
  rangeLabel,
} from '../../lib/format';

interface KpiCardsRowProps {
  summary: StatsSummary;
  previousSummary?: StatsSummary;
  onlineNow?: number;
  bounceRate?: number;
  avgDurationMs?: number;
  range: StatsRange;
}

function PeriodDelta({ current, previous }: { current: number; previous?: number }) {
  if (previous === undefined) return null;
  const delta = calculateDeltaPct(current, previous);
  const isUp = delta === null ? current > 0 : delta > 0.05;
  const isDown = delta !== null && delta < -0.05;
  const colorClass = isUp
    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
    : isDown
      ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
      : 'bg-muted text-muted-foreground';

  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums ${colorClass}`}
      title={`上一周期：${formatNumber(previous)}`}
    >
      {isUp && <TrendingUp className="size-3" aria-hidden="true" />}
      {isDown && <TrendingDown className="size-3" aria-hidden="true" />}
      <span>{formatDeltaPct(delta)}</span>
    </span>
  );
}

export function KpiCardsRow({
  summary,
  previousSummary,
  onlineNow = 0,
  bounceRate = 0,
  avgDurationMs = 0,
  range,
}: KpiCardsRowProps) {
  const label = rangeLabel(range);

  return (
    <section aria-label="核心指标" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
      <Card>
        <CardHeader className="pb-0">
          <CardDescription className="text-xs font-medium">
            真实访客 / 活跃设备 (UV)
          </CardDescription>
          <CardAction>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              <span
                className={`size-1.5 rounded-full ${
                  onlineNow > 0 ? 'bg-emerald-500 animate-pulse' : 'bg-muted-foreground/50'
                }`}
                aria-hidden="true"
              />
              <span>{formatNumber(onlineNow)} 在线 (5m)</span>
            </span>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-1.5">
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <span className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-foreground">
              {formatNumber(summary.uv)}
            </span>
            <PeriodDelta current={summary.uv} previous={previousSummary?.uv} />
          </div>
          <p className="text-xs text-muted-foreground">{label} · 环比上一周期 · 免 Cookie 去重</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-0">
          <CardDescription className="text-xs font-medium">总浏览 / 触发次数 (PV)</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-1.5">
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <span className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-foreground">
              {formatNumber(summary.pv)}
            </span>
            <PeriodDelta current={summary.pv} previous={previousSummary?.pv} />
          </div>
          <p className="text-xs text-muted-foreground">{label} · 含页面浏览与事件上报</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-0">
          <CardDescription className="text-xs font-medium">跳出率 / 平均停留时长</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-1.5">
          <div className="flex items-baseline gap-3 flex-wrap">
            <span className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-foreground">
              {formatPercent(bounceRate)}
            </span>
            <span className="text-sm font-mono tabular-nums text-muted-foreground">
              / {formatDurationMs(avgDurationMs)}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">单页跳出占比与页面有效停留均值</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-0">
          <CardDescription className="text-xs font-medium">自定义业务事件数</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-1.5">
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <span className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-foreground">
              {formatNumber(summary.customEvents)}
            </span>
            <PeriodDelta current={summary.customEvents} previous={previousSummary?.customEvents} />
          </div>
          <p className="text-xs text-muted-foreground">非 $ 系统前缀的业务埋点总计</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-0">
          <CardDescription className="text-xs font-medium">已绑定登录用户数</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-1.5">
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <span className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-foreground">
              {formatNumber(summary.identifiedUsers)}
            </span>
            <PeriodDelta
              current={summary.identifiedUsers}
              previous={previousSummary?.identifiedUsers}
            />
          </div>
          <p className="text-xs text-muted-foreground">通过 identify() 关联的独立 user_id</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-0">
          <CardDescription className="text-xs font-medium">5 分钟实时在线人数</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2.5">
            <span
              className={`size-2.5 rounded-full ${
                onlineNow > 0 ? 'bg-emerald-500 animate-pulse' : 'bg-muted-foreground/40'
              }`}
              aria-hidden="true"
            />
            <span className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-foreground">
              {formatNumber(onlineNow)}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">最近 5 分钟内活跃的独立客户端数</p>
        </CardContent>
      </Card>
    </section>
  );
}
