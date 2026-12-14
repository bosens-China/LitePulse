import type { ProjectType, StatsRange } from '../../shared/types';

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
