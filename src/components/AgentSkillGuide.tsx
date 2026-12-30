import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, ExternalLink, FileCode2 } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { AgentIntegrationSnippets } from '../lib/format';
import { CodeBlock } from './CodeBlock';

interface AgentSkillGuideProps {
  snippets: AgentIntegrationSnippets;
}

export function AgentSkillGuide({ snippets }: AgentSkillGuideProps) {
  const [copiedTarget, setCopiedTarget] = useState<'install' | 'prompt' | 'multi' | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function copySnippet(text: string, target: 'install' | 'prompt' | 'multi') {
    try {
      await navigator.clipboard.writeText(text);
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      setCopiedTarget(target);
      timerRef.current = setTimeout(() => setCopiedTarget(null), 1800);
    } catch {
      // Clipboard blocked silently
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2.5 rounded-lg border bg-muted/20 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-primary">
              Step 1
            </span>
            <h4 className="text-xs font-semibold text-foreground">
              首次安装一次 LitePulse AgentWeave 插件
            </h4>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => copySnippet(snippets.installCommand, 'install')}
            className="cursor-pointer shrink-0"
          >
            {copiedTarget === 'install' ? (
              <>
                <Check className="text-emerald-600" />
                <span>已复制命令</span>
              </>
            ) : (
              <>
                <Copy />
                <span>复制安装命令</span>
              </>
            )}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          支持 Codex、Claude Code、Cursor、Antigravity 与 Pi（已启用 AgentWeave 中央仓库可用{' '}
          <code className="font-mono">agentweave github add bosens-China/LitePulse</code>，亦支持{' '}
          <code className="font-mono">npx skills add bosens-China/LitePulse</code> 或直接读取{' '}
          <code className="font-mono">/skill.md</code>）；内置{' '}
          <code className="font-mono">@litepulse/vite</code>（含{' '}
          <code className="font-mono">@litepulse/vite/astro</code> 与{' '}
          <code className="font-mono">bundleScript</code>）、
          <code className="font-mono">@litepulse/sdk/browser|node|ssr</code>、
          <code className="font-mono">/t.js</code> 与 Agent Token 多仓批量管理规范。
        </p>
        <CodeBlock code={snippets.installCommand} language="plaintext" />
      </div>

      <div className="flex flex-col gap-2.5 rounded-lg border bg-muted/20 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-primary">
              Step 2A
            </span>
            <h4 className="text-xs font-semibold text-foreground">
              单项目快捷指令（直接带 app_key）
            </h4>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => copySnippet(snippets.projectPrompt, 'prompt')}
            className="cursor-pointer shrink-0"
          >
            {copiedTarget === 'prompt' ? (
              <>
                <Check className="text-emerald-600" />
                <span>已复制指令</span>
              </>
            ) : (
              <>
                <Copy />
                <span>复制单仓指令</span>
              </>
            )}
          </Button>
        </div>
        <CodeBlock code={snippets.projectPrompt} language="markdown" />
      </div>

      <div className="flex flex-col gap-2.5 rounded-lg border bg-muted/20 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-md bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              Step 2B
            </span>
            <h4 className="text-xs font-semibold text-foreground">
              多仓自动化工作流（Agent Token 免手抄 Key）
            </h4>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => copySnippet(snippets.multiRepoPrompt, 'multi')}
            className="cursor-pointer shrink-0"
          >
            {copiedTarget === 'multi' ? (
              <>
                <Check className="text-emerald-600" />
                <span>已复制工作流</span>
              </>
            ) : (
              <>
                <Copy />
                <span>复制多仓指令</span>
              </>
            )}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          在「系统设置 → Agent API Token」签发令牌后，Agent 可自动调用{' '}
          <code className="font-mono">ensure</code> 建项、<code className="font-mono">verify</code>{' '}
          自检并用 <code className="font-mono">query</code> 回答自定义业务分析问题。
        </p>
        <CodeBlock code={snippets.multiRepoPrompt} language="markdown" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3.5 py-2.5 text-xs">
        <span className="text-muted-foreground">快捷静态资源：</span>
        <div className="flex flex-wrap items-center gap-1.5">
          <a
            href={snippets.pluginArchiveUrl}
            download="agentweave-dist.tar.gz"
            className={cn(buttonVariants({ variant: 'outline', size: 'xs' }), 'font-mono')}
          >
            <Download className="size-3" />
            <span>agentweave-dist.tar.gz</span>
          </a>
          <a
            href={snippets.skillDocUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants({ variant: 'outline', size: 'xs' }), 'font-mono')}
          >
            <ExternalLink className="size-3" />
            <span>打开 skill.md</span>
          </a>
          <a
            href={snippets.typesUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants({ variant: 'outline', size: 'xs' }), 'font-mono')}
          >
            <FileCode2 className="size-3" />
            <span>打开 t.d.ts</span>
          </a>
          <a
            href={snippets.typesUrl}
            download="litepulse.d.ts"
            className={cn(
              buttonVariants({ variant: 'ghost', size: 'xs' }),
              'text-muted-foreground'
            )}
          >
            <Download className="size-3" />
            <span>下载 t.d.ts</span>
          </a>
        </div>
      </div>
    </div>
  );
}
