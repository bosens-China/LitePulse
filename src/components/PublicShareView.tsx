import React, { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Activity, ArrowLeft, Moon, RefreshCw, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { StatsRange } from '../../shared/types';
import { ApiError, getPublicShare, getPublicShareEventDetails } from '../lib/api';
import { projectTypeLabel, STATS_RANGE_OPTIONS } from '../lib/format';
import { DashboardContent } from './DashboardContent';
import { EventDetailDrawer } from './EventDetailDrawer';

interface PublicShareViewProps {
  shareToken: string;
  range: StatsRange;
  onRangeChange: (nextRange: StatsRange) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onBackToConsole: () => void;
}

export function PublicShareView({
  shareToken,
  range,
  onRangeChange,
  isDark,
  onToggleTheme,
  onBackToConsole,
}: PublicShareViewProps) {
  const [selectedEventName, setSelectedEventName] = useState<string | null>(null);

  const shareQuery = useQuery({
    queryKey: ['public-share', shareToken, range],
    queryFn: ({ signal }) => getPublicShare(shareToken, range, signal),
    placeholderData: keepPreviousData,
    retry: false,
  });

  const eventDetailsQuery = useQuery({
    queryKey: ['public-share-events', shareToken, selectedEventName],
    queryFn: ({ signal }) => getPublicShareEventDetails(shareToken, selectedEventName!, signal),
    enabled: Boolean(selectedEventName),
  });

  const data = shareQuery.data ?? null;
  const error = shareQuery.error
    ? shareQuery.error instanceof ApiError
      ? shareQuery.error.message
      : '公开报表加载失败'
    : null;
  const eventError = eventDetailsQuery.error
    ? eventDetailsQuery.error instanceof ApiError
      ? eventDetailsQuery.error.message
      : '读取明细失败'
    : null;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 border-b bg-card/95 backdrop-blur-xs flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-7 h-7 rounded-md bg-primary text-primary-foreground flex items-center justify-center shrink-0">
            <Activity className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate">
              {data ? data.project.name : 'LitePulse 公开统计看板'}
            </div>
            <div className="text-[11px] text-muted-foreground">
              {data ? `${projectTypeLabel(data.project.type)} · 公开只读报表` : '只读分享视图'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="icon"
            onClick={onToggleTheme}
            aria-label={isDark ? '切换到浅色模式' : '切换到深色模式'}
            className="cursor-pointer"
          >
            {isDark ? <Sun /> : <Moon />}
          </Button>
          <Button
            variant="outline"
            size="default"
            onClick={onBackToConsole}
            className="cursor-pointer"
          >
            <ArrowLeft />
            <span>返回控制台</span>
          </Button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col gap-6">
        {error ? (
          <Card>
            <CardContent className="py-10 text-center flex flex-col items-center gap-3">
              <h1 className="text-base font-semibold text-foreground">无法访问该分享链接</h1>
              <p className="text-sm text-muted-foreground">{error}</p>
              <Button onClick={onBackToConsole} className="mt-2 cursor-pointer">
                返回 LitePulse 首页
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <h1 className="text-lg font-semibold tracking-tight text-foreground">
                  {data?.project.name ?? '加载中...'}
                </h1>
                <p className="text-xs text-muted-foreground">
                  由 LitePulse 自托管统计系统提供实时只读数据
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Tabs value={range} onValueChange={(v) => onRangeChange(v as StatsRange)}>
                  <TabsList aria-label="时间范围切换">
                    {STATS_RANGE_OPTIONS.map((item) => (
                      <TabsTrigger
                        key={item.value}
                        value={item.value}
                        className="text-xs px-2.5 cursor-pointer"
                      >
                        {item.label}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => shareQuery.refetch()}
                  aria-label="刷新数据"
                  className="cursor-pointer"
                >
                  <RefreshCw className={shareQuery.isFetching ? 'animate-spin' : ''} />
                </Button>
              </div>
            </div>

            <DashboardContent
              stats={data?.stats ?? null}
              loading={shareQuery.isPending}
              readOnly
              onSelectCustomEvent={(eventName) => setSelectedEventName(eventName)}
            />
          </>
        )}
      </main>

      <EventDetailDrawer
        eventName={selectedEventName}
        events={eventDetailsQuery.data?.events ?? []}
        loading={eventDetailsQuery.isPending}
        error={eventError}
        onClose={() => setSelectedEventName(null)}
      />
    </div>
  );
}
