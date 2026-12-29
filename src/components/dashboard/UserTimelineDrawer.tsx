import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, User } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { ApiError, getUserTimeline } from '../../lib/api';
import { formatDateTime, formatDurationMs } from '../../lib/format';
import { CodeBlock } from '../CodeBlock';

interface UserTimelineDrawerProps {
  projectId: number | null;
  userId: string | null;
  onSelectUserId: (userId: string) => void;
  onClose: () => void;
}

export function UserTimelineDrawer({
  projectId,
  userId,
  onSelectUserId,
  onClose,
}: UserTimelineDrawerProps) {
  const [inputValue, setInputValue] = useState(userId ?? '');

  useEffect(() => {
    setInputValue(userId ?? '');
  }, [userId]);

  const trimmedActive = (userId ?? '').trim();

  const timelineQuery = useQuery({
    queryKey: ['user-timeline', projectId, trimmedActive],
    queryFn: ({ signal }) => getUserTimeline(projectId!, trimmedActive, 50, signal),
    enabled: Boolean(projectId && trimmedActive),
  });

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const next = inputValue.trim();
    if (next) {
      onSelectUserId(next);
    }
  }

  const events = timelineQuery.data?.events ?? [];
  const error = timelineQuery.error
    ? timelineQuery.error instanceof ApiError
      ? timelineQuery.error.message
      : '读取用户轨迹失败'
    : null;

  return (
    <Sheet open={userId !== null} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-2xl p-0 gap-0 flex flex-col overflow-hidden"
      >
        <SheetHeader className="px-6 py-4 border-b shrink-0 flex flex-col gap-3">
          <div className="flex flex-col gap-0.5">
            <SheetDescription className="text-xs">单用户行为时间线（最近 50 条）</SheetDescription>
            <SheetTitle className="font-mono text-base flex items-center gap-2 truncate">
              <User className="size-4 text-primary shrink-0" aria-hidden="true" />
              <span className="truncate">{trimmedActive || '按 user_id 查询轨迹'}</span>
            </SheetTitle>
          </div>

          <form onSubmit={handleSearch} className="flex items-center gap-2">
            <Input
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="输入 user_id 回车查询..."
              className="h-8 font-mono text-xs"
              aria-label="输入 user_id"
            />
            <Button type="submit" size="sm" variant="outline" className="cursor-pointer shrink-0">
              <Search />
              <span>查询</span>
            </Button>
          </form>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-4">
          {!trimmedActive ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              在上方输入通过 <code className="font-mono">identify()</code> 绑定的{' '}
              <code className="font-mono">user_id</code>，即可查看该用户的完整行为轨迹。
            </div>
          ) : timelineQuery.isPending ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              正在读取用户行为时间线...
            </div>
          ) : error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : events.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              未找到 <code className="font-mono">{trimmedActive}</code> 的事件记录
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="text-xs text-muted-foreground">
                共记录 {timelineQuery.data?.total ?? events.length} 条事件（展示最近 {events.length}{' '}
                条）
              </div>
              {events.map((item) => (
                <article key={item.id} className="rounded-lg border bg-muted/30 overflow-hidden">
                  <div className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono font-semibold text-foreground">
                        {item.event_name}
                      </span>
                      <span className="font-mono tabular-nums text-[11px]">
                        {formatDateTime(item.created_at)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px]">
                      <span>{item.platform}</span>
                      {item.os && <span>· {item.os}</span>}
                      {item.arch && <span>· {item.arch}</span>}
                      {item.app_version && <span>· v{item.app_version}</span>}
                      {typeof item.duration_ms === 'number' && item.duration_ms > 0 && (
                        <span>· 停留 {formatDurationMs(item.duration_ms)}</span>
                      )}
                    </div>
                  </div>
                  <div className="p-4 flex flex-col gap-2">
                    {(item.url || item.referer || item.utm_source) && (
                      <div className="text-xs font-mono text-muted-foreground flex flex-wrap gap-x-4 gap-y-1">
                        {item.url && <span>url: {item.url}</span>}
                        {item.referer && <span>referer: {item.referer}</span>}
                        {item.utm_source && <span>utm_source: {item.utm_source}</span>}
                        {item.utm_campaign && <span>utm_campaign: {item.utm_campaign}</span>}
                      </div>
                    )}
                    {item.props && Object.keys(item.props).length > 0 && (
                      <CodeBlock
                        code={JSON.stringify(item.props, null, 2)}
                        language="json"
                        className="p-3"
                      />
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
