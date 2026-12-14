import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Play, Terminal } from 'lucide-react';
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
import { buildIntegrationSnippets } from '../lib/format';
import { CodeBlock } from './CodeBlock';

interface IntegrationModalProps {
  open: boolean;
  project: Project;
  onClose: () => void;
  onSimulated: () => void;
}

type SnippetTab = 'blog' | 'declarative' | 'saas' | 'desktop';

interface SimLog {
  id: number;
  label: string;
  status: number;
  detail: string;
  time: string;
}

export function IntegrationModal({ open, project, onClose, onSimulated }: IntegrationModalProps) {
  const defaultTab: SnippetTab =
    project.type === 'desktop' ? 'desktop' : project.type === 'saas' ? 'saas' : 'blog';
  const [activeTab, setActiveTab] = useState<SnippetTab>(defaultTab);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [simulating, setSimulating] = useState<string | null>(null);
  const [simLogs, setSimLogs] = useState<SimLog[]>([]);

  useEffect(() => {
    setActiveTab(project.type === 'desktop' ? 'desktop' : project.type === 'saas' ? 'saas' : 'blog');
  }, [project.id, project.type]);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const snippets = useMemo(
    () => buildIntegrationSnippets(origin, project.app_key),
    [origin, project.app_key]
  );

  const activeSnippet =
    activeTab === 'blog'
      ? snippets.blogScript
      : activeTab === 'declarative'
        ? snippets.declarativeTrack
        : activeTab === 'saas'
          ? snippets.saasJs
          : snippets.desktopHttp;

  const activeLanguage: Language =
    activeTab === 'blog' || activeTab === 'declarative'
      ? 'markup'
      : activeTab === 'saas'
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

  async function runSimulation(scenario: 'blog' | 'saas' | 'desktop') {
    setSimulating(scenario);
    const now = Date.now();
    const randSuffix = Math.floor(Math.random() * 900 + 100);

    let label = '';
    let payload: Record<string, unknown>;

    if (scenario === 'blog') {
      label = '模拟博客访客阅读文章';
      const paths = ['/posts/self-hosted-analytics', '/posts/sqlite-wal-tips', '/about', '/'];
      const referers = [
        'https://github.com/trending',
        'https://x.com/indiehackers',
        'https://news.ycombinator.com/',
      ];
      const chosenPath = paths[randSuffix % paths.length];
      const chosenRef = referers[randSuffix % referers.length];
      payload = {
        app_key: project.app_key,
        events: [
          {
            event: '$pageview',
            client_id: `blog_reader_${randSuffix}`,
            platform: 'web',
            os: 'macOS',
            browser: 'Safari',
            url: chosenPath,
            referer: chosenRef,
            created_at: now - 15000,
          },
          {
            event: 'article_share',
            client_id: `blog_reader_${randSuffix}`,
            platform: 'web',
            os: 'macOS',
            browser: 'Safari',
            url: chosenPath,
            referer: chosenRef,
            props: { channel: 'x.com', article_slug: chosenPath, reading_time_sec: 142 },
            created_at: now,
          },
        ],
      };
    } else if (scenario === 'saas') {
      label = '模拟英语 SaaS 用户调用 ai_chat';
      const userId = `learner_${(randSuffix % 18) + 1}`;
      const tokens = 680 + (randSuffix % 900);
      payload = {
        app_key: project.app_key,
        events: [
          {
            event: '$pageview',
            client_id: `saas_sess_${randSuffix}`,
            user_id: userId,
            platform: 'web',
            os: 'Windows',
            browser: 'Chrome',
            url: '/app/speaking-coach',
            referer: 'https://producthunt.com/posts/english-ai',
            created_at: now - 8000,
          },
          {
            event: 'ai_chat',
            client_id: `saas_sess_${randSuffix}`,
            user_id: userId,
            platform: 'web',
            os: 'Windows',
            browser: 'Chrome',
            url: '/app/speaking-coach',
            props: {
              plan: 'pro',
              model: 'english-tutor-v2',
              tokens_used: tokens,
              scenario: 'ielts_part2',
            },
            latency_ms: 420,
            created_at: now,
          },
        ],
      };
    } else {
      label = '模拟 macOS 桌面应用 v1.2.0 启动并生成周报';
      const deviceId = `mac_device_${(randSuffix % 12) + 1}`;
      payload = {
        app_key: project.app_key,
        platform: 'desktop',
        app_version: '1.2.0',
        os: 'macOS',
        browser: 'App',
        events: [
          {
            event: '$app_start',
            client_id: deviceId,
            props: { arch: 'arm64', os_version: '15.2', launch_ms: 310 },
            created_at: now - 5000,
          },
          {
            event: 'generate_weekly_report',
            client_id: deviceId,
            props: {
              commits_scanned: 34,
              export_format: 'markdown',
              duration_ms: 1280,
              repo_count: 3,
            },
            created_at: now,
          },
        ],
      };
    }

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

      setSimLogs((prev) => [{ id: now, label, status: result.status, detail, time }, ...prev].slice(0, 6));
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

        <div className="p-6 overflow-y-auto space-y-6">
          {/* App Key Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg bg-muted/50 border">
            <div>
              <div className="text-xs text-muted-foreground">对外只写标识 (app_key)</div>
              <div className="font-mono text-sm font-semibold text-foreground mt-0.5">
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

          {/* 4 Syntax-Highlighted Code Snippets */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as SnippetTab)}>
                <TabsList aria-label="接入方式选择">
                  <TabsTrigger value="blog" className="text-xs px-2.5 cursor-pointer">
                    1. 博客 / 静态站
                  </TabsTrigger>
                  <TabsTrigger value="declarative" className="text-xs px-2.5 cursor-pointer">
                    2. data-track 埋点
                  </TabsTrigger>
                  <TabsTrigger value="saas" className="text-xs px-2.5 cursor-pointer">
                    3. SaaS JS/TS
                  </TabsTrigger>
                  <TabsTrigger value="desktop" className="text-xs px-2.5 cursor-pointer">
                    4. 桌面端 / HTTP
                  </TabsTrigger>
                </TabsList>
              </Tabs>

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
            </div>

            <CodeBlock code={activeSnippet} language={activeLanguage} showLineNumbers />
          </section>

          <Separator />

          {/* Built-in Live Simulator */}
          <section className="space-y-4">
            <div>
              <div className="flex items-center gap-2">
                <Terminal className="size-4 text-primary" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-foreground">一键发送模拟数据测试台</h3>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                点击以下场景将真实调用 <code className="font-mono">POST /api/v1/ingest</code> 并立即刷新主看板图表。
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <Button
                variant="outline"
                disabled={simulating !== null}
                onClick={() => runSimulation('blog')}
                className="h-auto w-full flex-col items-start justify-start gap-1.5 p-3.5 text-left whitespace-normal cursor-pointer hover:border-primary"
              >
                <div className="flex w-full items-center justify-between gap-2 text-xs font-semibold text-foreground">
                  <span>模拟博客访客阅读</span>
                  <Play className="size-3.5 text-primary shrink-0" />
                </div>
                <span className="text-[11px] font-normal text-muted-foreground leading-relaxed">
                  发送 <code className="font-mono">$pageview</code> + <code className="font-mono">article_share</code>，含来源域名与文章路径
                </span>
              </Button>

              <Button
                variant="outline"
                disabled={simulating !== null}
                onClick={() => runSimulation('saas')}
                className="h-auto w-full flex-col items-start justify-start gap-1.5 p-3.5 text-left whitespace-normal cursor-pointer hover:border-primary"
              >
                <div className="flex w-full items-center justify-between gap-2 text-xs font-semibold text-foreground">
                  <span>模拟英语 SaaS 调用</span>
                  <Play className="size-3.5 text-primary shrink-0" />
                </div>
                <span className="text-[11px] font-normal text-muted-foreground leading-relaxed">
                  绑定 <code className="font-mono">user_id</code> 并上报 <code className="font-mono">ai_chat</code> 消耗 Token 与扩展字段
                </span>
              </Button>

              <Button
                variant="outline"
                disabled={simulating !== null}
                onClick={() => runSimulation('desktop')}
                className="h-auto w-full flex-col items-start justify-start gap-1.5 p-3.5 text-left whitespace-normal cursor-pointer hover:border-primary"
              >
                <div className="flex w-full items-center justify-between gap-2 text-xs font-semibold text-foreground">
                  <span>模拟 macOS 桌面端 v1.2.0</span>
                  <Play className="size-3.5 text-primary shrink-0" />
                </div>
                <span className="text-[11px] font-normal text-muted-foreground leading-relaxed">
                  上报 <code className="font-mono">$app_start</code> + <code className="font-mono">generate_weekly_report</code> 与版本号
                </span>
              </Button>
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
