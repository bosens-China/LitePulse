import type { Project, ProjectType, StatsRange } from '../../shared/types';

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('zh-CN').format(value);
}

export function formatDateTime(ts: number): string {
  const date = new Date(ts);
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mi = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${mi}:${ss}`;
}

export function projectTypeLabel(type: ProjectType): string {
  switch (type) {
    case 'web':
      return 'Web';
    case 'saas':
      return 'SaaS';
    case 'desktop':
      return 'Desktop';
  }
}

export function projectTypeDescription(type: ProjectType): string {
  switch (type) {
    case 'web':
      return '个人博客 / 静态站点';
    case 'saas':
      return '商业付费 Web 应用';
    case 'desktop':
      return '开源桌面软件 / CLI';
  }
}

export function rangeLabel(range: StatsRange): string {
  switch (range) {
    case '24h':
      return '今日';
    case '7d':
      return '近 7 天';
    case '30d':
      return '近 30 天';
  }
}

export function platformLabel(platform: string): string {
  switch (platform) {
    case 'web':
      return 'Web 浏览器';
    case 'desktop':
      return 'Desktop 桌面端';
    case 'cli':
      return 'CLI 命令行';
    case 'server':
      return 'Server 服务端';
    default:
      return platform;
  }
}

export interface IntegrationSnippets {
  blogScript: string;
  declarativeTrack: string;
  saasJs: string;
  desktopHttp: string;
}

export function buildIntegrationSnippets(origin: string, appKey: string): IntegrationSnippets {
  const cleanOrigin = origin.replace(/\/$/, '');

  const blogScript = `<!-- 放入 <head> 即可自动采集首屏与 SPA 路由切换 -->
<script
  defer
  src="${cleanOrigin}/t.js"
  data-key="${appKey}"
></script>

<!-- 可选参数：关闭自动 PV（纯手动埋点）或开启 Hash 路由监听 -->
<script
  defer
  src="${cleanOrigin}/t.js"
  data-key="${appKey}"
  data-auto="false"
  data-hash="true"
></script>`;

  const declarativeTrack = `<!-- 无需写 JS，任意 HTML / React / Vue 元素加上 data-track 即可上报 -->
<button
  data-track="click_upgrade"
  data-track-plan="pro"
  data-track-source="pricing_hero"
>
  升级 Pro 会员
</button>

<a
  href="https://github.com/your-org/your-repo"
  data-track="outbound_github"
  data-track-section="navbar"
>
  GitHub 仓库
</a>`;

  const saasJs = `// 用户登录后绑定真实账号 ID（保存在当前会话，后续事件自动携带）
window.tracker?.identify('user_9527', {
  plan: 'pro',
  signup_channel: 'github'
});

// 触发业务自定义事件，携带任意 JSON 扩展属性
window.tracker?.track('ai_chat', {
  model: 'gpt-4o-mini',
  tokens: 1240,
  feature: 'grammar_check'
});

// 如配置了 data-auto="false"，可按需手动记录页面浏览
window.tracker?.pageview('/workspace/lesson-3');`;

  const desktopHttp = `// 桌面端 / CLI 异步非阻塞上报（建议提供设置项允许用户 Opt-out 关闭）
// 若服务端返回 HTTP 410 Gone，请在本会话停止继续上报
fetch('${cleanOrigin}/api/v1/ingest', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    app_key: '${appKey}',
    event: '$app_start',
    client_id: 'device_anonymous_uuid_v4',
    platform: 'desktop',
    app_version: '1.2.0',
    os: 'macOS',
    props: { arch: 'arm64', locale: 'zh-CN' }
  })
}).catch(() => { /* 静默忽略网络错误，绝不阻塞主程序 */ });`;

  return { blogScript, declarativeTrack, saasJs, desktopHttp };
}

export interface AgentIntegrationSnippets {
  installCommand: string;
  projectPrompt: string;
  skillDocUrl: string;
  typesUrl: string;
}

export function buildAgentIntegrationSnippets(
  origin: string,
  project: Pick<Project, 'name' | 'type' | 'app_key'>
): AgentIntegrationSnippets {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const skillDocUrl = `${cleanOrigin}/skill.md`;
  const typesUrl = `${cleanOrigin}/t.d.ts`;
  const installCommand = `npx @agentweave/install ${cleanOrigin}/agentweave-dist.tar.gz --all -y`;
  const typeLabel = projectTypeLabel(project.type);
  const typeDesc = projectTypeDescription(project.type);

  const projectPrompt = [
    '请使用 litepulse skill 为当前项目接入 LitePulse 数据埋点（零 npm SDK 依赖，无需安装统计包）：',
    `- 服务地址：${cleanOrigin}`,
    `- 项目名称：${project.name}`,
    `- 场景类型：${typeLabel}（${typeDesc}）`,
    `- app_key：${project.app_key}`,
    `- 备用接入文档：${skillDocUrl}`,
    `- TypeScript 类型：${typesUrl}`,
  ].join('\n');

  return { installCommand, projectPrompt, skillDocUrl, typesUrl };
}

export type SimulationScenario = 'blog' | 'saas' | 'desktop';

export function buildSimulationPayload(
  scenario: SimulationScenario,
  appKey: string,
  now = Date.now(),
  randSuffix = Math.floor(Math.random() * 900 + 100)
): { label: string; payload: Record<string, unknown> } {
  if (scenario === 'blog') {
    const paths = ['/posts/self-hosted-analytics', '/posts/sqlite-wal-tips', '/about', '/'];
    const referers = [
      'https://github.com/trending',
      'https://x.com/indiehackers',
      'https://news.ycombinator.com/',
    ];
    const chosenPath = paths[randSuffix % paths.length];
    const chosenRef = referers[randSuffix % referers.length];
    return {
      label: '模拟博客访客阅读文章',
      payload: {
        app_key: appKey,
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
      },
    };
  }

  if (scenario === 'saas') {
    const userId = `learner_${(randSuffix % 18) + 1}`;
    const tokens = 680 + (randSuffix % 900);
    return {
      label: '模拟英语 SaaS 用户调用 ai_chat',
      payload: {
        app_key: appKey,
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
      },
    };
  }

  const deviceId = `mac_device_${(randSuffix % 12) + 1}`;
  return {
    label: '模拟 macOS 桌面应用 v1.2.0 启动并生成周报',
    payload: {
      app_key: appKey,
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
    },
  };
}
