import type {
  AgentTokenScope,
  IntegrationMode,
  Project,
  ProjectHealthStatus,
  ProjectType,
  StatsRange,
} from '../../shared/types';

export const STATS_RANGE_OPTIONS: ReadonlyArray<{ value: StatsRange; label: string }> = [
  { value: 'today', label: '今天' },
  { value: 'yesterday', label: '昨天' },
  { value: '24h', label: '24h' },
  { value: '7d', label: '7d' },
  { value: '30d', label: '30d' },
  { value: '90d', label: '90d' },
];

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

export function formatRelativeTime(ts: number | null, now = Date.now()): string {
  if (!ts) return '从未上报';
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000));
  if (diffSec < 60) return '刚刚';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} 小时前`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays} 天前`;
  return formatDateTime(ts);
}

export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0s';
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) {
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hours}h ${String(remMins).padStart(2, '0')}m`;
}

/**
 * Formats a 0..100 percentage rate (e.g. 42.5 -> "42.5%", 0.5 -> "0.5%").
 */
export function formatPercent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value.toFixed(digits)}%`;
}

export function toPercentValue(value: number | null | undefined): number {
  if (value === null || value === undefined || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

export function calculateDeltaPct(current: number, previous: number): number | null {
  if (previous <= 0) {
    return current <= 0 ? 0 : null;
  }
  return ((current - previous) / previous) * 100;
}

export function formatDeltaPct(delta: number | null): string {
  if (delta === null) return '新增';
  if (Math.abs(delta) < 0.05) return '0.0%';
  const sign = delta > 0 ? '+' : '';
  return `${sign}${delta.toFixed(1)}%`;
}

export function projectTypeLabel(type: ProjectType): string {
  switch (type) {
    case 'web':
      return '网站';
    case 'saas':
      return 'SaaS';
    case 'desktop':
      return '桌面与 CLI';
  }
}

export function projectTypeDescription(type: ProjectType): string {
  switch (type) {
    case 'web':
      return '个人博客 / 静态站点 / 文档站';
    case 'saas':
      return '商业付费 Web 应用 / 账号体系产品';
    case 'desktop':
      return '桌面软件 / Node CLI / 浏览器扩展';
  }
}

export function rangeLabel(range: StatsRange): string {
  switch (range) {
    case 'today':
      return '今天';
    case 'yesterday':
      return '昨天';
    case '24h':
      return '近 24 小时';
    case '7d':
      return '近 7 天';
    case '30d':
      return '近 30 天';
    case '90d':
      return '近 90 天';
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

export function refererCategoryLabel(category: string): string {
  switch (category) {
    case 'search':
      return '搜索引擎';
    case 'social_community':
      return '社区与社媒';
    case 'ai':
      return 'AI 搜索';
    case 'direct':
      return '直接访问';
    case 'referral':
      return '外部链接';
    default:
      return category;
  }
}

export function deviceTypeLabel(deviceType: string): string {
  switch (deviceType) {
    case 'desktop':
      return '桌面端';
    case 'mobile':
      return '移动端';
    case 'tablet':
      return '平板';
    case 'other':
      return '其他';
    default:
      return deviceType;
  }
}

export function integrationModeLabel(mode: IntegrationMode | null): string {
  switch (mode) {
    case 'script':
      return '/t.js 脚本';
    case 'vite':
      return '@litepulse/vite';
    case 'sdk':
      return '@litepulse/sdk';
    case 'http':
      return 'HTTP API';
    default:
      return '未指定';
  }
}

export function scopeLabel(scope: AgentTokenScope): string {
  switch (scope) {
    case 'projects:read':
      return '读取项目';
    case 'projects:write':
      return '创建/更新项目';
    case 'stats:read':
      return '查询统计分析';
  }
}

export function healthStatusMeta(health: ProjectHealthStatus): {
  label: string;
  badgeClass: string;
  dotClass: string;
} {
  switch (health) {
    case 'active':
      return {
        label: '活跃',
        badgeClass:
          'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
        dotClass: 'bg-emerald-500',
      };
    case 'stale':
      return {
        label: '近期断流',
        badgeClass: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
        dotClass: 'bg-amber-500',
      };
    case 'suspended':
      return {
        label: '已暂停',
        badgeClass: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
        dotClass: 'bg-rose-500',
      };
    case 'never':
      return {
        label: '待接入',
        badgeClass: 'border-border bg-muted text-muted-foreground',
        dotClass: 'bg-muted-foreground/60',
      };
  }
}

export interface IntegrationSnippets {
  vitePlugin: string;
  webScript: string;
  declarativeTrack: string;
  sdkSnippet: string;
  saasJs: string;
  rawHttp: string;
}

export function buildIntegrationSnippets(origin: string, appKey: string): IntegrationSnippets {
  const cleanOrigin = origin.replace(/\/$/, '');

  const vitePlugin = `// 1. 安装零依赖构建期插件（devDependencies）
// pnpm add -D @litepulse/vite

// 2. 在部署环境变量或本地 .env.production 中配置（无需硬编码进源码）：
// LITEPULSE_URL=${cleanOrigin}
// LITEPULSE_KEY=${appKey}

// 3. 在 vite.config.ts 中启用（自动读取 LITEPULSE_URL / LITEPULSE_KEY，跳过 dev，兼容 vite-plugin-pwa）
import { defineConfig } from 'vite';
import { litepulse } from '@litepulse/vite';

export default defineConfig({
  plugins: [
    litepulse({
      // 可选：inject: 'module' 自动注入虚拟模块参与 Vite/Rollup Tree Shaking（零 <head> 脚本与零框架耦合）
      // 可选：bundleScript: true 构建期拉取 /t.js 打包进 dist 同源托管（3s 超时自动回退缓存/远程）
      // inject: 'module',
      // bundleScript: true,
      hash: false,
      trackErrors: true,
    }),
  ],
});

// Astro SSG / SSR 项目请使用专属集成：
// import { litepulseAstro } from '@litepulse/vite/astro';`;

  const webScript = `<!-- 放入 <head> 即可：自动采集 PV、SPA 路由、UTM 渠道参数与页面停留时长 -->
<script
  defer
  src="${cleanOrigin}/t.js"
  data-key="${appKey}"
></script>

<!--
  可选增强参数（如需启用，直接将属性加到上方 <script> 标签中，切勿重复引入）：
  data-track-errors="true"   自动上报未捕获前端异常
  data-hash="true"           开启 Hash 路由变化追踪
  data-auto="false"          关闭自动 PV，改为纯手动埋点
-->`;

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

  const sdkSnippet = `// 1. 安装零依赖 SDK（按需子路径导入，Tree-shaking 友好）
// pnpm add @litepulse/sdk
//
// 2. 通过运行环境变量注入配置（自动读取，无需硬编码）：
// LITEPULSE_URL=${cleanOrigin}
// LITEPULSE_KEY=${appKey}

// 场景 A：Node CLI / 桌面端 / 服务端（@litepulse/sdk/node，零浏览器代码）
import { createClient, reportPulse } from '@litepulse/sdk/node';

const cliPulse = createClient({ platform: 'cli', appVersion: '1.0.0' });
cliPulse.track('command_run', { command: 'build', ok: true });
await cliPulse.close(); // 退出前 flush，非阻塞短超时且静默吞错

// 商业关键转化事件由可信后端上报（切勿放在浏览器前端）
await reportPulse({
  platform: 'server',
  event: 'payment_succeeded',
  userId: 'user_9527',
  props: { plan: 'pro', amount: 99 },
});

// 场景 B：浏览器直接 import（@litepulse/sdk/browser，替代 <head> 注入）
// import { createBrowserTracker } from '@litepulse/sdk/browser';

// 场景 C：Next.js / Nuxt / SvelteKit SSR 1 行注入（@litepulse/sdk/ssr，支持 localScript: true）
// import { getScriptConfig, buildScriptTag } from '@litepulse/sdk/ssr';`;

  const saasJs = `// 前端：用户登录后绑定真实账号 ID（后续事件自动携带，可在控制台查看单用户轨迹）
window.tracker?.identify('user_9527', {
  plan: 'pro',
  signup_channel: 'github',
});

// 前端：触发业务自定义事件（可用于转化漏斗与留存分析）
window.tracker?.track('first_practice', {
  model: 'gpt-4o-mini',
  scenario: 'ielts_part2',
});

// 前端：主动记录业务错误或 404 页面
window.tracker?.trackError('not_found_page', { path: window.location.pathname });`;

  const rawHttp = `// Python / Go / Rust 等其他语言直接调用 POST /api/v1/ingest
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
    arch: 'arm64',
    props: { locale: 'zh-CN' }
  })
}).catch(() => { /* 静默忽略网络错误，绝不阻塞主程序 */ });`;

  return { vitePlugin, webScript, declarativeTrack, sdkSnippet, saasJs, rawHttp };
}

export interface AgentIntegrationSnippets {
  installCommand: string;
  projectPrompt: string;
  multiRepoPrompt: string;
  skillDocUrl: string;
  pluginArchiveUrl: string;
  typesUrl: string;
}

export function buildAgentIntegrationSnippets(
  origin: string,
  project: Pick<Project, 'name' | 'type' | 'app_key' | 'repo'>
): AgentIntegrationSnippets {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const skillDocUrl = `${cleanOrigin}/skill.md`;
  const pluginArchiveUrl = `${cleanOrigin}/agentweave-dist.tar.gz`;
  const typesUrl = `${cleanOrigin}/t.d.ts`;
  const installCommand = `npx @agentweave/install ${pluginArchiveUrl} --all -y`;
  const typeLabel = projectTypeLabel(project.type);
  const typeDesc = projectTypeDescription(project.type);

  const projectPrompt = [
    '请使用 litepulse skill 为当前项目接入 LitePulse V2 统计埋点：',
    `- 服务地址：${cleanOrigin}`,
    `- 项目名称：${project.name}`,
    ...(project.repo ? [`- 仓库标识：${project.repo}`] : []),
    `- 场景类型：${typeLabel}（${typeDesc}）`,
    `- app_key：${project.app_key}`,
    "- 接入选型：Vite SPA/PWA 用 @litepulse/vite（可选 inject: 'module' 虚拟模块 Tree Shaking 或 bundleScript: true 同源打包），Astro SSG/SSR 用 @litepulse/vite/astro，Next.js/Nuxt/SvelteKit SSR 用 @litepulse/sdk/ssr（getScriptConfig/buildScriptTag），前端直接 import 用 @litepulse/sdk/browser，纯 HTML/静态文档用 /t.js，Node CLI / Electron / 后端 / Chrome 扩展 MV3 SW 用 @litepulse/sdk/node",
    `- 备用接入文档：${skillDocUrl}`,
    `- TypeScript 类型：${typesUrl}`,
  ].join('\n');

  const multiRepoPrompt = [
    '请使用 litepulse skill，通过本机环境变量 LITEPULSE_URL 与 LITEPULSE_TOKEN 管理当前仓库统计接入：',
    '- 先在「系统设置 → Agent API Token」签发 Token，并在本机终端配置：',
    `  export LITEPULSE_URL="${cleanOrigin}"`,
    '  export LITEPULSE_TOKEN="lp_pat_你的Token"',
    "- 执行流程：POST /api/v1/projects/ensure 按 repo 幂等获取 app_key → 按技术栈自动接入 @litepulse/vite（含 @litepulse/vite/astro、inject: 'module' 与 bundleScript: true）/ @litepulse/sdk/browser|node|ssr / /t.js → 调用 GET /api/v1/projects/:id/verify 完成入库自检",
    '- 安全护栏：严禁将 LITEPULSE_TOKEN 写入任何业务代码仓库或前端产物',
  ].join('\n');

  return {
    installCommand,
    projectPrompt,
    multiRepoPrompt,
    skillDocUrl,
    pluginArchiveUrl,
    typesUrl,
  };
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
      'https://chatgpt.com/',
      'https://www.google.com/',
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
            device_type: 'desktop',
            url: chosenPath,
            referer: chosenRef,
            utm_source: 'github',
            utm_medium: 'referral',
            utm_campaign: 'v2_launch',
            duration_ms: 86_000,
            created_at: now - 15000,
          },
          {
            event: 'article_share',
            client_id: `blog_reader_${randSuffix}`,
            platform: 'web',
            os: 'macOS',
            browser: 'Safari',
            device_type: 'desktop',
            url: chosenPath,
            referer: chosenRef,
            utm_source: 'github',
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
            device_type: 'desktop',
            url: '/app/speaking-coach',
            referer: 'https://producthunt.com/posts/english-ai',
            utm_source: 'xiaohongshu',
            utm_medium: 'social',
            utm_campaign: 'spring_promo',
            duration_ms: 194_000,
            created_at: now - 8000,
          },
          {
            event: 'ai_chat',
            client_id: `saas_sess_${randSuffix}`,
            user_id: userId,
            platform: 'web',
            os: 'Windows',
            browser: 'Chrome',
            device_type: 'desktop',
            url: '/app/speaking-coach',
            utm_source: 'xiaohongshu',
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
      arch: 'arm64',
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
