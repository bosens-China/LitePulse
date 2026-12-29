import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Play, Sparkles, Terminal } from 'lucide-react';
import type { Language } from 'prism-react-renderer';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { Project } from '../../shared/types';
import { sendRawIngest } from '../lib/api';
import {
  buildAgentIntegrationSnippets,
  buildIntegrationSnippets,
  buildSimulationPayload,
  type SimulationScenario,
} from '../lib/format';
import { AgentSkillGuide } from './AgentSkillGuide';
import { CodeBlock } from './CodeBlock';

interface IntegrationModalProps {
  open: boolean;
  project: Project;
  onClose: () => void;
  onSimulated: () => void;
}

type SnippetTab = 'agent' | 'vite' | 'script' | 'sdk' | 'saas_http';

const CODE_TABS: ReadonlyArray<{ value: Exclude<SnippetTab, 'agent'>; label: string }> = [
  { value: 'vite', label: '@litepulse/vite' },
  { value: 'script', label: '/t.js 网页脚本' },
  { value: 'sdk', label: '@litepulse/sdk' },
  { value: 'saas_http', label: 'SaaS / HTTP API' },
];

const SIM_CARDS: ReadonlyArray<{
  scenario: SimulationScenario;
  title: string;
  description: React.ReactNode;
}> = [
  {
    scenario: 'blog',
    title: '模拟博客访客阅读',
    description: (
      <>
        发送 <code className="font-mono">$pageview</code> +{' '}
        <code className="font-mono">article_share</code>，含 UTM 渠道、来源与停留时长
      </>
    ),
  },
  {
    scenario: 'saas',
    title: '模拟英语 SaaS 调用',
    description: (
      <>
        绑定 <code className="font-mono">user_id</code> 并上报{' '}
        <code className="font-mono">ai_chat</code> 与 UTM 投放归因
      </>
    ),
  },
  {
    scenario: 'desktop',
    title: '模拟 macOS 桌面端 v1.2.0',
    description: (
      <>
        上报 <code className="font-mono">$app_start</code> +{' '}
        <code className="font-mono">generate_weekly_report</code>，含 arm64 架构与版本号
      </>
    ),
  },
];

function defaultTabForProject(project: Project): SnippetTab {
  if (project.integration_mode === 'vite') return 'vite';
  if (project.integration_mode === 'sdk') return 'sdk';
  if (project.integration_mode === 'script') return 'script';
  if (project.integration_mode === 'http') return 'saas_http';
  return project.type === 'desktop' ? 'sdk' : project.type === 'saas' ? 'vite' : 'script';
}

interface SimLog {
  id: number;
  label: string;
  status: number;
  detail: string;
  time: string;
}

export function IntegrationModal({ open, project, onClose, onSimulated }: IntegrationModalProps) {
  const [activeTab, setActiveTab] = useState<SnippetTab>(() => defaultTabForProject(project));
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [simulating, setSimulating] = useState<string | null>(null);
  const [simLogs, setSimLogs] = useState<SimLog[]>([]);

  useEffect(() => {
    setActiveTab(defaultTabForProject(project));
    // Only reset the active tab when switching to a different project, not on stats/metadata refresh
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const snippets = useMemo(
    () => buildIntegrationSnippets(origin, project.app_key),
    [origin, project.app_key]
  );
  const agentSnippets = useMemo(
    () =>
      buildAgentIntegrationSnippets(origin, {
        name: project.name,
        type: project.type,
        app_key: project.app_key,
        repo: project.repo,
      }),
    [origin, project.name, project.type, project.app_key, project.repo]
  );

  const activeSnippet =
    activeTab === 'vite'
      ? snippets.vitePlugin
      : activeTab === 'script'
        ? `${snippets.webScript}\n\n${snippets.declarativeTrack}`
        : activeTab === 'sdk'
          ? snippets.sdkSnippet
          : `${snippets.saasJs}\n\n${snippets.rawHttp}`;

  const activeLanguage: Language =
    activeTab === 'script'
      ? 'markup'
      : activeTab === 'vite' || activeTab === 'sdk'
        ? 'typescript'
        : 'javascript';

  async function copyText(text: string, type: 'key' | 'code') {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'key') {
        setCopiedKey(true);
        setTimeout(() => setCopiedKey(false), 1800);
      } else {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1800);
      }
    } catch {
      // Clipboard blocked silently
    }
  }

  async function runSimulation(scenario: SimulationScenario) {
    setSimulating(scenario);
    const now = Date.now();
    const { label, payload } = buildSimulationPayload(scenario, project.app_key, now);

    try {
      const result = await sendRawIngest(payload);
      const time = new Date().toLocaleTimeString('zh-CN', { hour12: false });
      const acceptedCount = (result.body as { accepted?: number } | null)?.accepted ?? 0;
      const detail =
        result.status === 202
          ? `202 Accepted · 已入库 ${acceptedCount} 条事件`
          : result.status === 410
            ? '410 Gone · 项目已暂停接收（远程熔断生效）'
            : `HTTP ${result.status} · 上报未入库`;

      setSimLogs((prev) =>
        [{ id: now, label, status: result.status, detail, time }, ...prev].slice(0, 6)
      );
      if (result.status === 202 && acceptedCount > 0) {
        onSimulated();
      }
    } catch {
      const time = new Date().toLocaleTimeString('zh-CN', { hour12: false });
      setSimLogs((prev) =>
        [{ id: now, label, status: 0, detail: '请求发送失败', time }, ...prev].slice(0, 6)
      );
    } finally {
      setSimulating(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] flex flex-col p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-6 py-4 border-b shrink-0">
          <DialogTitle>接入指南与实时调试 — {project.name}</DialogTitle>
          <DialogDescription className="text-xs font-mono">
            上报端点：{origin}/api/v1/ingest · 脚本地址：{origin}/t.js
          </DialogDescription>
        </DialogHeader>

        <div className="p-6 overflow-y-auto flex flex-col gap-6">
          {/* App Key Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg bg-muted/50 border">
            <div className="flex flex-col gap-0.5">
              <div className="text-xs text-muted-foreground">对外只写标识 (app_key)</div>
              <div className="font-mono text-sm font-semibold text-foreground">
                {project.app_key}
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => copyText(project.app_key, 'key')}
              className="cursor-pointer shrink-0"
            >
              {copiedKey ? (
                <>
                  <Check className="text-emerald-600" />
                  <span>已复制 Key</span>
                </>
              ) : (
                <>
                  <Copy />
                  <span>复制 app_key</span>
                </>
              )}
            </Button>
          </div>

          {/* Integration Tabs */}
          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Tabs
                value={activeTab}
                onValueChange={(v) => setActiveTab(v as SnippetTab)}
                className="max-w-full min-w-0"
              >
                <TabsList
                  aria-label="接入方式选择"
                  className="max-w-full overflow-x-auto justify-start [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                  <TabsTrigger value="agent" className="text-xs px-2.5 shrink-0 cursor-pointer">
                    <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
                    <span>AI Agent (Skill)</span>
                  </TabsTrigger>
                  {CODE_TABS.map((tab) => (
                    <TabsTrigger
                      key={tab.value}
                      value={tab.value}
                      className="text-xs px-2.5 shrink-0 cursor-pointer"
                    >
                      {tab.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>

              {activeTab !== 'agent' && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => copyText(activeSnippet, 'code')}
                  className="cursor-pointer shrink-0"
                >
                  {copiedCode ? (
                    <>
                      <Check className="text-emerald-600" />
                      <span>已复制代码</span>
                    </>
                  ) : (
                    <>
                      <Copy />
                      <span>复制代码</span>
                    </>
                  )}
                </Button>
              )}
            </div>

            {activeTab === 'agent' ? (
              <AgentSkillGuide snippets={agentSnippets} />
            ) : (
              <CodeBlock code={activeSnippet} language={activeLanguage} showLineNumbers />
            )}
          </section>

          <Separator />

          {/* Built-in Live Simulator */}
          <section className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <Terminal className="size-4 text-primary" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-foreground">一键发送模拟数据测试台</h3>
              </div>
              <p className="text-xs text-muted-foreground">
                点击以下场景将真实调用 <code className="font-mono">POST /api/v1/ingest</code>{' '}
                并立即刷新主看板图表。
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {SIM_CARDS.map((card) => (
                <Button
                  key={card.scenario}
                  variant="outline"
                  disabled={simulating !== null}
                  onClick={() => runSimulation(card.scenario)}
                  className="h-auto w-full flex-col items-start justify-start gap-1.5 p-3.5 text-left whitespace-normal cursor-pointer hover:border-primary"
                >
                  <div className="flex w-full items-center justify-between gap-2 text-xs font-semibold text-foreground">
                    <span>{card.title}</span>
                    <Play className="size-3.5 text-primary shrink-0" />
                  </div>
                  <span className="text-[11px] font-normal text-muted-foreground leading-relaxed">
                    {card.description}
                  </span>
                </Button>
              ))}
            </div>

            {simLogs.length > 0 && (
              <div className="rounded-lg border divide-y text-xs overflow-hidden">
                {simLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 bg-muted/40"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-muted-foreground">{entry.time}</span>
                      <span className="font-medium text-foreground truncate">{entry.label}</span>
                    </div>
                    <span
                      className={`font-mono font-medium ${
                        entry.status === 202
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : entry.status === 410
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-destructive'
                      }`}
                    >
                      {entry.detail}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
