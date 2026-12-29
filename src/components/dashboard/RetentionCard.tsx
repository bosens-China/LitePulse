import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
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
import { ApiError, getClientTzOffsetMinutes, getProjectRetention } from '../../lib/api';
import { formatNumber, formatPercent, toPercentValue } from '../../lib/format';

interface RetentionCardProps {
  projectId: number;
}

function RetentionCell({ value }: { value: number | null }) {
  if (value === null) {
    return (
      <TableCell className="text-right font-mono tabular-nums text-xs text-muted-foreground">
        —
      </TableCell>
    );
  }
  const pct = toPercentValue(value);
  const bgOpacity = Math.max(0.06, Math.min(0.35, (pct / 100) * 0.35));
  return (
    <TableCell className="text-right font-mono tabular-nums text-xs font-medium">
      <span
        className="inline-block rounded px-2 py-0.5 text-foreground"
        style={{
          backgroundColor: `color-mix(in oklab, var(--primary) ${Math.round(bgOpacity * 100)}%, transparent)`,
        }}
      >
        {formatPercent(value)}
      </span>
    </TableCell>
  );
}

export function RetentionCard({ projectId }: RetentionCardProps) {
  const [days, setDays] = useState<7 | 14 | 30>(14);

  const retentionQuery = useQuery({
    queryKey: ['project-retention', projectId, days],
    queryFn: ({ signal }) =>
      getProjectRetention(projectId, days, getClientTzOffsetMinutes(), signal),
  });

  const data = retentionQuery.data;

  return (
    <section aria-label="留存与粘性分析">
      <Card>
        <CardHeader className="border-b">
          <div className="flex flex-col gap-1">
            <CardTitle className="text-sm font-semibold">留存与用户粘性</CardTitle>
            <CardDescription className="text-xs">
              DAU / WAU / MAU 活跃规模、粘性比与次日 / 7 日 / 30 日分群留存矩阵
            </CardDescription>
          </div>
          <CardAction>
            <Tabs value={String(days)} onValueChange={(v) => setDays(Number(v) as 7 | 14 | 30)}>
              <TabsList aria-label="留存分群天数窗口">
                <TabsTrigger value="7" className="text-xs px-2.5 cursor-pointer">
                  近 7 天
                </TabsTrigger>
                <TabsTrigger value="14" className="text-xs px-2.5 cursor-pointer">
                  近 14 天
                </TabsTrigger>
                <TabsTrigger value="30" className="text-xs px-2.5 cursor-pointer">
                  近 30 天
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </CardAction>
        </CardHeader>

        <CardContent className="pt-4 flex flex-col gap-5">
          {retentionQuery.isError ? (
            <Alert variant="destructive">
              <AlertDescription>
                {retentionQuery.error instanceof ApiError
                  ? retentionQuery.error.message
                  : '留存数据加载失败'}
              </AlertDescription>
            </Alert>
          ) : retentionQuery.isPending || !data ? (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
              <Skeleton className="h-44 w-full" />
            </div>
          ) : (
            <>
              {/* Metric strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                <div className="rounded-lg border bg-muted/25 px-3 py-2.5 flex flex-col gap-0.5">
                  <span className="text-[11px] text-muted-foreground">DAU (日活)</span>
                  <span className="text-lg font-semibold font-mono tabular-nums text-foreground">
                    {formatNumber(data.dau)}
                  </span>
                </div>
                <div className="rounded-lg border bg-muted/25 px-3 py-2.5 flex flex-col gap-0.5">
                  <span className="text-[11px] text-muted-foreground">WAU (周活)</span>
                  <span className="text-lg font-semibold font-mono tabular-nums text-foreground">
                    {formatNumber(data.wau)}
                  </span>
                </div>
                <div className="rounded-lg border bg-muted/25 px-3 py-2.5 flex flex-col gap-0.5">
                  <span className="text-[11px] text-muted-foreground">MAU (月活)</span>
                  <span className="text-lg font-semibold font-mono tabular-nums text-foreground">
                    {formatNumber(data.mau)}
                  </span>
                </div>
                <div className="rounded-lg border bg-muted/25 px-3 py-2.5 flex flex-col gap-0.5">
                  <span className="text-[11px] text-muted-foreground">DAU/MAU 粘性</span>
                  <span className="text-lg font-semibold font-mono tabular-nums text-primary">
                    {formatPercent(data.stickiness)}
                  </span>
                </div>
                <div className="rounded-lg border bg-muted/25 px-3 py-2.5 flex flex-col gap-0.5">
                  <span className="text-[11px] text-muted-foreground">次日留存 (D1)</span>
                  <span className="text-lg font-semibold font-mono tabular-nums text-foreground">
                    {formatPercent(data.summary.day1)}
                  </span>
                </div>
                <div className="rounded-lg border bg-muted/25 px-3 py-2.5 flex flex-col gap-0.5">
                  <span className="text-[11px] text-muted-foreground">7 日留存 (D7)</span>
                  <span className="text-lg font-semibold font-mono tabular-nums text-foreground">
                    {formatPercent(data.summary.day7)}
                  </span>
                </div>
                <div className="rounded-lg border bg-muted/25 px-3 py-2.5 flex flex-col gap-0.5">
                  <span className="text-[11px] text-muted-foreground">30 日留存 (D30)</span>
                  <span className="text-lg font-semibold font-mono tabular-nums text-foreground">
                    {formatPercent(data.summary.day30)}
                  </span>
                </div>
              </div>

              {/* Cohort matrix table */}
              {data.cohorts.length === 0 ? (
                <div className="py-8 text-center flex flex-col items-center gap-2">
                  <Users className="size-5 text-muted-foreground/50" aria-hidden="true" />
                  <p className="text-sm text-muted-foreground">
                    暂无留存分群数据，待持续采集多日访问或登录事件后自动生成。
                  </p>
                </div>
              ) : (
                <div className="rounded-lg border overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>首访日期 (Cohort)</TableHead>
                        <TableHead className="text-right">新增人数</TableHead>
                        <TableHead className="text-right">次日 (D1)</TableHead>
                        <TableHead className="text-right">7 日 (D7)</TableHead>
                        <TableHead className="text-right">30 日 (D30)</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.cohorts.map((row) => (
                        <TableRow key={row.cohort_date}>
                          <TableCell className="font-mono text-xs font-medium">
                            {row.cohort_date}
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums text-xs">
                            {formatNumber(row.cohort_size)}
                          </TableCell>
                          <RetentionCell value={row.day1} />
                          <RetentionCell value={row.day7} />
                          <RetentionCell value={row.day30} />
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
