import React from 'react';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import type { StatsRange, StatsSummary } from '../../../shared/types';
import { formatNumber, rangeLabel } from '../../lib/format';

interface KpiCardsRowProps {
  summary: StatsSummary;
  range: StatsRange;
}

export function KpiCardsRow({ summary, range }: KpiCardsRowProps) {
  const label = rangeLabel(range);

  return (
    <section aria-label="核心指标" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      <Card>
        <CardHeader className="pb-0">
          <CardDescription className="text-xs font-medium">
            真实访客 / 活跃设备 (UV)
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-foreground">
            {formatNumber(summary.uv)}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">{label} · 免 Cookie 去重统计</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-0">
          <CardDescription className="text-xs font-medium">总浏览 / 触发次数 (PV)</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-foreground">
            {formatNumber(summary.pv)}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">{label} · 含页面浏览与事件上报</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-0">
          <CardDescription className="text-xs font-medium">自定义业务事件数</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-foreground">
            {formatNumber(summary.customEvents)}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">非 $ 系统前缀的业务埋点总计</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-0">
          <CardDescription className="text-xs font-medium">已绑定登录用户数</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-foreground">
            {formatNumber(summary.identifiedUsers)}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">通过 identify() 关联的独立 user_id</p>
        </CardContent>
      </Card>
    </section>
  );
}
