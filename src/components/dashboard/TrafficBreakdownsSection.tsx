import React, { useState } from 'react';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { ProjectStatsResponse, RankedItem } from '../../../shared/types';
import { deviceTypeLabel, platformLabel, refererCategoryLabel } from '../../lib/format';
import { HorizontalBreakdownChart } from './HorizontalBreakdownChart';

type AcquisitionTab = 'pages' | 'ref_cat' | 'referers' | 'utm_source' | 'utm_campaign' | 'errors';
type EnvironmentTab = 'os' | 'device' | 'country' | 'arch' | 'version' | 'platform' | 'browser';

interface TrafficBreakdownsSectionProps {
  stats: ProjectStatsResponse;
}

export function TrafficBreakdownsSection({ stats }: TrafficBreakdownsSectionProps) {
  const [acqTab, setAcqTab] = useState<AcquisitionTab>('pages');
  const [envTab, setEnvTab] = useState<EnvironmentTab>('os');

  let acqItems: RankedItem[] = stats.topPages ?? [];
  let acqEmptyText = '暂无页面路径数据（上报事件包含 url 时自动汇总）';
  let acqFormatter: ((name: string) => string) | undefined;

  if (acqTab === 'ref_cat') {
    acqItems = stats.referer_categories ?? [];
    acqEmptyText = '暂无来源分类数据（自动归类搜索引擎 / 社区 / AI 搜索 / 直接访问 / 外链）';
    acqFormatter = refererCategoryLabel;
  } else if (acqTab === 'referers') {
    acqItems = stats.topReferers ?? [];
    acqEmptyText = '暂无外部来源域名数据（已自动过滤站内自身跳转）';
  } else if (acqTab === 'utm_source') {
    acqItems = stats.utm_sources ?? [];
    acqEmptyText = '暂无 UTM 来源数据（访问 URL 带有 ?utm_source=... 时自动提取）';
  } else if (acqTab === 'utm_campaign') {
    acqItems = stats.utm_campaigns ?? [];
    acqEmptyText = '暂无 UTM 活动数据（访问 URL 带有 ?utm_campaign=... 时自动提取）';
  } else if (acqTab === 'errors') {
    acqItems = stats.error_pages ?? [];
    acqEmptyText = '当前时间范围内暂无 404 或前端异常上报记录';
  }

  let envItems: RankedItem[] = stats.osBreakdown ?? [];
  let envEmptyText = '当前时间范围内暂无终端分布数据';
  let envFormatter: ((name: string) => string) | undefined;

  if (envTab === 'device') {
    envItems = stats.device_types ?? [];
    envEmptyText = '暂无设备类型数据（desktop / mobile / tablet）';
    envFormatter = deviceTypeLabel;
  } else if (envTab === 'country') {
    envItems = stats.countries ?? [];
    envEmptyText = '暂无国家/地区分布数据';
  } else if (envTab === 'arch') {
    envItems = stats.architectures ?? [];
    envEmptyText = '暂无芯片架构数据（@litepulse/sdk 自动上报 arm64 / x64）';
  } else if (envTab === 'version') {
    envItems = stats.versionBreakdown ?? [];
    envEmptyText = '暂无软件版本上报数据（桌面端/CLI 可在 SDK 中配置 appVersion）';
  } else if (envTab === 'platform') {
    envItems = stats.platformBreakdown ?? [];
    envFormatter = platformLabel;
  } else if (envTab === 'browser') {
    envItems = stats.browserBreakdown ?? [];
  }

  return (
    <section aria-label="流量归因与终端分布" className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Card>
        <CardHeader className="border-b flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-sm font-semibold">内容、渠道与异常</CardTitle>
          </div>
          <CardAction className="col-span-full justify-self-start w-full">
            <Tabs value={acqTab} onValueChange={(v) => setAcqTab(v as AcquisitionTab)}>
              <TabsList
                aria-label="内容与渠道维度切换"
                className="max-w-full overflow-x-auto justify-start [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <TabsTrigger value="pages" className="text-xs px-2.5 shrink-0 cursor-pointer">
                  热门页面
                </TabsTrigger>
                <TabsTrigger value="ref_cat" className="text-xs px-2.5 shrink-0 cursor-pointer">
                  来源分类
                </TabsTrigger>
                <TabsTrigger value="referers" className="text-xs px-2.5 shrink-0 cursor-pointer">
                  来源域名
                </TabsTrigger>
                <TabsTrigger value="utm_source" className="text-xs px-2.5 shrink-0 cursor-pointer">
                  UTM 来源
                </TabsTrigger>
                <TabsTrigger
                  value="utm_campaign"
                  className="text-xs px-2.5 shrink-0 cursor-pointer"
                >
                  UTM 活动
                </TabsTrigger>
                <TabsTrigger value="errors" className="text-xs px-2.5 shrink-0 cursor-pointer">
                  404 / 异常
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </CardAction>
        </CardHeader>
        <CardContent className="pt-2">
          <HorizontalBreakdownChart
            items={acqItems}
            emptyText={acqEmptyText}
            formatName={acqFormatter}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-sm font-semibold">终端、地域与架构</CardTitle>
          </div>
          <CardAction className="col-span-full justify-self-start w-full">
            <Tabs value={envTab} onValueChange={(v) => setEnvTab(v as EnvironmentTab)}>
              <TabsList
                aria-label="终端与地域维度切换"
                className="max-w-full overflow-x-auto justify-start [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <TabsTrigger value="os" className="text-xs px-2 shrink-0 cursor-pointer">
                  系统
                </TabsTrigger>
                <TabsTrigger value="device" className="text-xs px-2 shrink-0 cursor-pointer">
                  设备
                </TabsTrigger>
                <TabsTrigger value="country" className="text-xs px-2 shrink-0 cursor-pointer">
                  国家/地区
                </TabsTrigger>
                <TabsTrigger value="arch" className="text-xs px-2 shrink-0 cursor-pointer">
                  架构
                </TabsTrigger>
                <TabsTrigger value="version" className="text-xs px-2 shrink-0 cursor-pointer">
                  版本
                </TabsTrigger>
                <TabsTrigger value="platform" className="text-xs px-2 shrink-0 cursor-pointer">
                  平台
                </TabsTrigger>
                <TabsTrigger value="browser" className="text-xs px-2 shrink-0 cursor-pointer">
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
            formatName={envFormatter}
          />
        </CardContent>
      </Card>
    </section>
  );
}
