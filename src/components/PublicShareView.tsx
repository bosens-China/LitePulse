import React, { useCallback, useEffect, useState } from 'react';
import { Activity, ArrowLeft, Moon, RefreshCw, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { EventDetailItem, PublicShareResponse, StatsRange } from '../../shared/types';
import { api, ApiError } from '../lib/api';
import { projectTypeLabel } from '../lib/format';
import { DashboardContent } from './DashboardContent';
import { EventDetailDrawer } from './EventDetailDrawer';

interface PublicShareViewProps {
  shareToken: string;
  isDark: boolean;
  onToggleTheme: () => void;
  onBackToConsole: () => void;
}

const RANGES: { value: StatsRange; label: string }[] = [
  { value: '24h', label: '今日' },
  { value: '7d', label: '近 7 天' },
  { value: '30d', label: '近 30 天' },
];

export function PublicShareView({
  shareToken,
  isDark,
  onToggleTheme,
  onBackToConsole,
}: PublicShareViewProps) {
  const [range, setRange] = useState<StatsRange>('7d');
  const [data, setData] = useState<PublicShareResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedEventName, setSelectedEventName] = useState<string | null>(null);
  const [eventDetails, setEventDetails] = useState<EventDetailItem[]>([]);
  const [eventLoading, setEventLoading] = useState(false);
  const [eventError, setEventError] = useState<string | null>(null);

  const loadShare = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getPublicShare(shareToken, range);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '公开报表加载失败');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [shareToken, range]);

  useEffect(() => {
    loadShare();
  }, [loadShare]);

  async function handleSelectCustomEvent(eventName: string) {
    setSelectedEventName(eventName);
    setEventLoading(true);
    setEventError(null);
    try {
      const res = await api.getPublicShareEventDetails(shareToken, eventName);
      setEventDetails(res.events);
    } catch (err) {
      setEventError(err instanceof ApiError ? err.message : '读取明细失败');
      setEventDetails([]);
    } finally {
      setEventLoading(false);
    }
  }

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

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {error ? (
          <Card>
            <CardContent className="py-10 text-center">
              <h1 className="text-base font-semibold text-foreground">无法访问该分享链接</h1>
              <p className="text-sm text-muted-foreground mt-1.5">{error}</p>
              <Button onClick={onBackToConsole} className="mt-5 cursor-pointer">
                返回 LitePulse 首页
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-lg font-semibold tracking-tight text-foreground">
                  {data?.project.name ?? '加载中...'}
                </h1>
                <p className="text-xs text-muted-foreground mt-0.5">
                  由 LitePulse 自托管统计系统提供实时只读数据
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Tabs value={range} onValueChange={(v) => setRange(v as StatsRange)}>
                  <TabsList aria-label="时间范围切换">
                    {RANGES.map((item) => (
                      <TabsTrigger
                        key={item.value}
                        value={item.value}
                        className="text-xs px-3 cursor-pointer"
                      >
                        {item.label}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={loadShare}
                  aria-label="刷新数据"
                  className="cursor-pointer"
                >
                  <RefreshCw className={loading ? 'animate-spin' : ''} />
                </Button>
              </div>
            </div>

            <DashboardContent
              stats={data?.stats ?? null}
              loading={loading}
              readOnly
              onSelectCustomEvent={handleSelectCustomEvent}
            />
          </>
        )}
      </main>

      <EventDetailDrawer
        eventName={selectedEventName}
        events={eventDetails}
        loading={eventLoading}
        error={eventError}
        onClose={() => setSelectedEventName(null)}
      />
    </div>
  );
}
