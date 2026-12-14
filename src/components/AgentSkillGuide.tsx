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
  const [copiedTarget, setCopiedTarget] = useState<'install' | 'prompt' | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function copySnippet(text: string, target: 'install' | 'prompt') {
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
    <div className="space-y-4">
      <div className="space-y-2.5 rounded-lg border bg-muted/20 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-primary">
              Step 1
            </span>
            <h4 className="text-xs font-semibold text-foreground">
              首次安装一次，自动匹配当前服务端版本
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
          支持 Codex、Claude Code、Cursor、Antigravity、Pi 等主流 AI 工具；全局 Skill 不含{' '}
          <code className="font-mono">app_key</code>，多项目可复用。
        </p>
        <CodeBlock code={snippets.installCommand} language="plaintext" />
      </div>

      <div className="space-y-2.5 rounded-lg border bg-muted/20 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-primary">
              Step 2
            </span>
            <h4 className="text-xs font-semibold text-foreground">给当前项目的一句话 AI 指令</h4>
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
                <span>复制 AI 指令</span>
              </>
            )}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          直接粘贴给当前项目中的 AI 编程助手，已自动填入服务地址、场景类型与当前项目{' '}
          <code className="font-mono">app_key</code>。
        </p>
        <CodeBlock code={snippets.projectPrompt} language="markdown" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3.5 py-2.5 text-xs">
        <span className="text-muted-foreground">快捷静态资源（零 npm SDK 依赖）：</span>
        <div className="flex flex-wrap items-center gap-1.5">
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
