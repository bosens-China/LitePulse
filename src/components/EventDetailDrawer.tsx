import React from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import type { EventDetailItem } from '../../shared/types';
import { deviceTypeLabel, formatDateTime, formatDurationMs } from '../lib/format';
import { CodeBlock } from './CodeBlock';

interface EventDetailDrawerProps {
  eventName: string | null;
  events: EventDetailItem[];
  loading: boolean;
  error: string | null;
  onSelectUserId?: (userId: string) => void;
  onClose: () => void;
}

export function EventDetailDrawer({
  eventName,
  events,
  loading,
  error,
  onSelectUserId,
  onClose,
}: EventDetailDrawerProps) {
  return (
    <Sheet open={Boolean(eventName)} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-2xl p-0 gap-0 flex flex-col overflow-hidden"
      >
        <SheetHeader className="px-6 py-4 border-b shrink-0">
          <SheetDescription className="text-xs">自定义事件最近 20 条明细</SheetDescription>
          <SheetTitle className="font-mono text-base truncate">{eventName}</SheetTitle>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-4">
          {loading ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              正在读取最近上报记录...
            </div>
          ) : error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : events.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">暂无明细记录</div>
          ) : (
            events.map((item) => (
              <article key={item.id} className="rounded-lg border bg-muted/30 overflow-hidden">
                <div className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="font-mono tabular-nums text-foreground font-medium">
                    {formatDateTime(item.created_at)}
                  </span>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px]">
                    <span>{item.platform}</span>
                    {item.os && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{item.os}</span>
                      </>
                    )}
                    {item.arch && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{item.arch}</span>
                      </>
                    )}
                    {item.device_type && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{deviceTypeLabel(item.device_type)}</span>
                      </>
                    )}
                    {item.app_version && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>v{item.app_version}</span>
                      </>
                    )}
                    {typeof item.duration_ms === 'number' && item.duration_ms > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>停留 {formatDurationMs(item.duration_ms)}</span>
                      </>
                    )}
                    {item.user_id && (
                      <>
                        <span aria-hidden="true">·</span>
                        {onSelectUserId ? (
                          <Button
                            variant="link"
                            size="xs"
                            onClick={() => onSelectUserId(item.user_id!)}
                            className="h-auto p-0 font-mono text-[11px] text-primary cursor-pointer"
                            title="点击查看该用户的完整行为轨迹"
                          >
                            user: {item.user_id}
                          </Button>
                        ) : (
                          <span className="text-primary">user: {item.user_id}</span>
                        )}
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>client: {item.client_id.slice(0, 12)}</span>
                  </div>
                </div>
                <div className="p-4 flex flex-col gap-2.5">
                  {(item.url ||
                    item.referer ||
                    item.utm_source ||
                    item.utm_campaign ||
                    item.country) && (
                    <div className="text-xs font-mono text-muted-foreground flex flex-wrap gap-x-4 gap-y-1">
                      {item.url && <span>url: {item.url}</span>}
                      {item.referer && <span>referer: {item.referer}</span>}
                      {item.utm_source && <span>utm_source: {item.utm_source}</span>}
                      {item.utm_medium && <span>utm_medium: {item.utm_medium}</span>}
                      {item.utm_campaign && <span>utm_campaign: {item.utm_campaign}</span>}
                      {item.country && item.country !== 'Unknown' && (
                        <span>country: {item.country}</span>
                      )}
                    </div>
                  )}
                  <CodeBlock
                    code={JSON.stringify(item.props, null, 2)}
                    language="json"
                    className="p-3"
                  />
                </div>
              </article>
            ))
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
