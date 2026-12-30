<h1 align="center">
  <img src="./docs/assets/litepulse-hero.jpg" alt="LitePulse 轻量级自托管统计工具" width="100%" />
</h1>

[![CI](https://github.com/bosens-China/LitePulse/actions/workflows/ci.yml/badge.svg)](https://github.com/bosens-China/LitePulse/actions/workflows/ci.yml)
[![Docker Hub](https://img.shields.io/badge/Docker-boses%2Flitepulse-2496ED?logo=docker&logoColor=white)](https://hub.docker.com/r/boses/litepulse)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)

**LitePulse** 是面向个人开发者与商业化独立产品的轻量级自托管统计与增长分析平台。单个实例即可在一屏总览多个项目，覆盖网站流量、UTM 渠道归因、转化漏斗、留存矩阵、实时在线、页面停留时长以及桌面与 CLI 版本、架构分布，数据全部保存在本地 SQLite 中。

## 如何接入

所有接入件均为零第三方运行时依赖，按项目形态选择单一标准方案：

| 场景 | 标准接入方式 | 核心能力 |
| --- | --- | --- |
| Vite 网页（React、Vue、SPA、PWA） | `@litepulse/vite` | 构建期自动注入 `/t.js` 或虚拟模块摇树导入，默认跳过 dev，兼容 PWA 预缓存 |
| Astro（SSG 与 SSR） | `@litepulse/vite/astro` | 无需改动 Layout，静态与 SSR 页面自动注入 |
| Next.js、Nuxt、SvelteKit 与静态站点 | `@litepulse/sdk/ssr` 或 `<script defer src=".../t.js">` | 自动采集 PV、SPA 路由、UTM 归因、停留时长与可选错误事件 |
| 浏览器直连摇树导入 | `@litepulse/sdk/browser` | 纯浏览器 `createBrowserTracker`，零 Node 与 SSR 代码 |
| Node CLI、Electron、服务端与浏览器扩展 MV3 | `@litepulse/sdk/node` | 非阻塞退出（短超时与 `unref`）、自动跳过 CI 与 DNT、批量上报、可信商业事件 |
| Python、Go、Rust 等其他语言 | `POST /api/v1/ingest` | 直接上报单条或批量 JSON 事件 |

## 快速上手

### 1. 启动 LitePulse

运行 [Docker Hub 镜像](https://hub.docker.com/r/boses/litepulse)（`linux/amd64`）：

```bash
docker run -d --name litepulse \
  --platform linux/amd64 \
  -p 127.0.0.1:3000:3000 \
  -v litepulse_data:/app/data \
  boses/litepulse:latest
```

打开 [本地控制台](http://127.0.0.1:3000) 创建管理员账号。首次注册后系统会自动关闭公开注册，数据库持久化在 `litepulse_data` 卷中。环境变量见 [.env.example](./.env.example)，仅在受信任的反向代理后开启 `TRUST_PROXY=true`。

其他容器编排方式见 [docker-compose.yml](./docker-compose.yml) 与 [docker-compose.example.yml](./docker-compose.example.yml)（Caddy 自动 HTTPS）。

### 2. 接入你的项目

#### Vite 项目

```bash
pnpm add -D @litepulse/vite
```

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import litepulse from '@litepulse/vite';

export default defineConfig({
  plugins: [litepulse()], // 自动读取 LITEPULSE_URL 与 LITEPULSE_KEY
});
```

#### Node CLI、服务端、Electron 与 MV3 Service Worker

```bash
pnpm add @litepulse/sdk
```

```ts
import { reportPulse } from '@litepulse/sdk/node';

await reportPulse('cli.run', { appVersion: '1.0.0', props: { command: 'build' } });
```

#### 通用 HTML

```html
<script defer src="https://stats.example.com/t.js" data-key="YOUR_APP_KEY"></script>
```

严格 CSP 场景可使用 `pnpm exec litepulse-sdk pull-script --url https://stats.example.com --out public/t.js` 将脚本拉取至同源目录托管，或开启 `litepulse({ bundleScript: true })`、`litepulse({ inject: 'module' })`。

## 使用 AI 助手批量接入与分析

每个实例均内置跨平台 [AgentWeave](https://github.com/bosens-China/AgentWeave) 插件包（覆盖 Codex、Claude Code、Cursor、Antigravity、Pi）与实时同步版本的 `/skill.md`。在系统设置中签发 **Agent API Token** 后，AI 助手即可跨多仓库幂等建项（`POST /api/v1/projects/ensure`）、完成接入与入库校验（`GET /api/v1/projects/:id/verify`），并直接调用只读聚合接口（`POST /api/v1/projects/:id/query`）回答业务指标问题。

```bash
# 方式一：从你的 LitePulse 实例直接安装跨平台插件包
npx @agentweave/install https://stats.example.com/agentweave-dist.tar.gz --all -y

# 方式二：通过 AgentWeave 中央仓库导入并分发
agentweave github add bosens-China/LitePulse
```

也可直接运行 `npx skills add bosens-China/LitePulse`，或让助手读取实例上的 `/skill.md`。

## 数据与隐私

- 网页脚本零 Cookie；支持项目级来源域名白名单（`allowed_origins`），防止本地测试数据污染线上指标。
- 支持按事件条数限流、过期明细自动清理（可配置保留天数）以及项目暂停 `410 Gone` 熔断。
- 公开分享看板为只读视图，展示时自动对 `user_id` 脱敏。

## 协议

[MIT](https://opensource.org/licenses/MIT)
