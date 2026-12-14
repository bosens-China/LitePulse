import React from 'react';
import { Code2, RefreshCw, Settings, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { Project, StatsRange } from '../../shared/types';
import { projectTypeLabel } from '../lib/format';

const RANGES: { value: StatsRange; label: string }[] = [
  { value: '24h', label: '今日' },
  { value: '7d', label: '近 7 天' },
  { value: '30d', label: '近 30 天' },
];

interface ProjectActionBarProps {
  project: Project;
  range: StatsRange;
  refreshing: boolean;
  onSelectRange: (nextRange: StatsRange) => void;
  onRefresh: () => void;
  onOpenShare: () => void;
  onOpenIntegration: () => void;
  onOpenSettings: () => void;
}

export function ProjectActionBar({
  project,
  range,
  refreshing,
  onSelectRange,
  onRefresh,
  onOpenShare,
  onOpenIntegration,
  onOpenSettings,
}: ProjectActionBarProps) {
  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1 className="text-xl font-semibold tracking-tight text-foreground truncate">
            {project.name}
          </h1>
          {project.status === 'suspended' && (
            <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
              · 已暂停接收 (410 熔断)
            </span>
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span>{projectTypeLabel(project.type)} 项目</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono">{project.app_key}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={range} onValueChange={(v) => onSelectRange(v as StatsRange)}>
          <TabsList aria-label="统计时间范围">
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
          onClick={onRefresh}
          aria-label="刷新统计数据"
          className="cursor-pointer"
        >
          <RefreshCw className={refreshing ? 'animate-spin' : ''} />
        </Button>

        <Button variant="outline" size="default" onClick={onOpenShare} className="cursor-pointer">
          <Share2 />
          <span>公开分享链接</span>
        </Button>

        <Button
          variant="default"
          size="default"
          onClick={onOpenIntegration}
          className="cursor-pointer"
        >
          <Code2 />
          <span>接入指南与调试</span>
        </Button>

        <Button
          variant="outline"
          size="default"
          onClick={onOpenSettings}
          className="cursor-pointer"
        >
          <Settings />
          <span>项目设置</span>
        </Button>
      </div>
    </div>
  );
}
