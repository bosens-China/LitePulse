import React from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, XAxis, YAxis } from 'recharts';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import type { RankedItem } from '../../../shared/types';
import { formatNumber } from '../../lib/format';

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

interface HorizontalBreakdownChartProps {
  items: RankedItem[];
  emptyText: string;
  formatName?: (name: string) => string;
}

export function HorizontalBreakdownChart({
  items,
  emptyText,
  formatName,
}: HorizontalBreakdownChartProps) {
  if (items.length === 0) {
    return <div className="py-12 text-center text-sm text-muted-foreground">{emptyText}</div>;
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
