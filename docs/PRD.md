# LitePulse 产品需求文档（PRD）

## 1. 产品定位

LitePulse 是面向独立开发者与个人站长的 **AI-Agent-First** 轻量级全场景自托管统计与增长分析平台，覆盖个人博客/静态站（Web）、商业化 C 端应用（SaaS，如「极简说」）与开源桌面软件 / CLI / 浏览器扩展（Desktop / CLI）。所有数据自主采集并保存在本地 SQLite 中，提供高频固定的零配置 Web 看板，同时通过 Agent Token、管理与通用只读查询 API 以及 AgentWeave Skill 支持 AI 助手批量管控多仓库与按需深度分析。

## 2. 技术栈与架构约束

- **零云厂商绑定**：不依赖外部托管数据库、外部认证或外部统计服务，100% 独立私有化部署。
- **全场景单一规范接入（零第三方运行时依赖）**：
  - **非 Vite 网页（纯 HTML / VuePress / 通用 SSR）**：直接加载服务端托管的 `/t.js`（配合 `/t.d.ts`）。
  - **Vite 生态（SPA / PWA / Astro 静态与 SSR）**：使用零依赖独立子包 `@litepulse/vite`（`packages/vite-plugin`，`devDependencies`），支持默认 `<head>` 注入 `/t.js`、`localScript: true`、`bundleScript: true`（构建期 3 秒超时拉取并缓存打包至 `dist/`）以及 `inject: 'module'`（通过 Vite 虚拟模块自动 `import` 并参与 Rollup Tree Shaking，按配置裁切未启用功能、零跨框架耦合且免改业务入口）；默认跳过 `dev` 防脏数据、兼容 `vite-plugin-pwa` 哈希、智能识别框架，并额外导出 `@litepulse/vite/astro` 覆盖 Astro SSG/SSR 自动注入。
  - **非网页与通用底层（Node CLI / Electron 主进程 / Node 服务端 / Chrome 扩展 MV3 / Next.js 等非 Vite SSR / 浏览器直连摇树导入）**：使用零依赖独立子包 `@litepulse/sdk`（`packages/sdk`，`dependencies`，标记 `"sideEffects": false`），按运行环境拆分干净子路径（`@litepulse/sdk/browser`、`@litepulse/sdk/node`、`@litepulse/sdk/ssr` 及完整根入口），提供 `createClient`、`reportPulse`、`sendEvent`/`sendBatch`、`getScriptConfig`/`buildScriptTag`（支持 `localScript: true`）、`createBrowserTracker` 与 `pull-script` 本地脚本拉取 CLI；内置非阻塞退出（`.unref()` + 短超时）、静默吞错、自动跳过 `CI=true` / `DO_NOT_TRACK=1` 与构建期注入 `SDK_VERSION`。
  - **其他语言（Python / Go / Rust 等）**：直接调用向后兼容的 `POST /api/v1/ingest`。
- **pnpm Workspace Monorepo 与自动化发版**：
  - 主应用（单端口 `3000`，Node.js + TypeScript + Hono + SQLite `WAL` + React 19 + Tailwind CSS v4 + shadcn/ui + Recharts + TanStack Router / Query）与 `packages/sdk`、`packages/vite-plugin` 同仓管理。
  - 配置 `release-please` 与 `.github/workflows/release.yml`（npm OIDC Trusted Publishing，拓扑顺序 `@litepulse/sdk` → `@litepulse/vite`，动态读取自身 `package.json` 版本号）。
- **单一数据源的 AgentWeave 跨平台插件分发**：AI 接入与多仓分析规范统一维护在标准插件目录 `agentweave/`（`agentweave/plugin.json` + `agentweave/skills/litepulse/SKILL.md` + `agentweave.config.ts`），构建期由 `@agentweave/core` 编译打包为覆盖 Codex、Claude Code、Cursor、Antigravity、Pi 的 `dist/agentweave-dist.tar.gz`；服务端直接托管 `GET /agentweave-dist.tar.gz`、动态注入实例域名与版本号的 `GET /skill.md` 及 TypeScript 类型声明 `GET /t.d.ts`，同时支持 `npx @agentweave/install`、`agentweave github add bosens-China/LitePulse` 与 `npx skills add bosens-China/LitePulse` 安装。

## 3. 数据库表结构（SQLite）

启动时幂等执行建表与 `ALTER TABLE` 增量迁移（保证 V1 老库无损升级）：

1. `system_settings`：`key` (PRIMARY KEY)、`value`。存储 `allow_registration`、`uv_salt`、`jwt_secret`、`retention_days`（默认 `180`，`0` 表示不清理）。
2. `users`：`id`、`username` (UNIQUE)、`password_hash`、`role` (`'admin' | 'member'`)、`created_at`。
3. `agent_tokens`：`id`、`user_id`、`name`、`token_prefix`、`token_hash` (SHA-256 唯一索引，绝不存明文)、`scopes` (JSON)、`created_at`、`last_used_at`、`revoked_at`。
4. `projects`：`id`、`user_id`、`name`、`type` (`'web' | 'saas' | 'desktop'`)、`app_key` (UNIQUE，`lp_` + 16 位十六进制)、`status` (`'active' | 'suspended'`)、`share_token` (UNIQUE，可空)、`repo`、`homepage`、`allowed_origins` (JSON)、`integration_mode` (`'script' | 'vite' | 'sdk' | 'http'`)、`sdk_version`、`last_event_at`、`created_at`。
5. `project_funnels`：`id`、`project_id`、`name`、`steps` (JSON，3~6 个有序事件名)、`created_at`、`updated_at`。
6. `events`：`id`、`project_id`、`event_name`、`client_id`、`user_id`、`platform` (`'web' | 'desktop' | 'cli' | 'server'`)、`app_version`、`os`、`browser`、`country`、`url`、`referer`、`utm_source`、`utm_medium`、`utm_campaign`、`arch`、`device_type`、`duration_ms`、`session_id`、`props` (JSON)、`created_at`。

## 4. 核心后端接口与规则

- **认证与 Agent Token**：
  - 首个注册用户为 `admin` 并关闭公开注册；支持常规登录 JWT 与 `Authorization: Bearer lp_pat_*` Agent Token 双通道鉴权。
  - Agent Token 支持细粒度权限（`projects:read`、`projects:write`、`stats:read`）、隔离管理员接口与随时吊销；管理路由位于 `/api/admin/tokens`。
- **数据采集网关 `POST /api/v1/ingest`**（100% 向后兼容 V1）：
  - 宽松 CORS，单请求上限 1 MB、单批最多 100 条；未知 `app_key` 返回 `404`，`suspended` 返回 `410 Gone`，正常返回 `202 Accepted`。
  - **轻量防刷护栏**：按事件条数限流（单 IP 500 条/分）+ 单项目分钟写入保护上限（5000 条/分）；网页项目配置 `allowed_origins` 后校验 `Origin`/`Referer`，未命中静默丢弃（顺带屏蔽本地 `localhost` 误报）；关键商业事件推荐由服务端通过 `@litepulse/sdk` 上报。
  - Web 端自动过滤常见爬虫 UA，`$pageleave` 仅计入停留时长不计入 PV；自动解析 UTM、设备类型、系统/架构、国家与免 Cookie 每日 UV，同步刷新项目 `last_event_at` 与 `sdk_version`。
- **增强采集脚本 `GET /t.js` 与 `/t.d.ts`**：
  - 自动提取 `utm_source` / `utm_medium` / `utm_campaign`，生成免 Cookie 会话标识，监听 `visibilitychange`/`pagehide` 增量上报停留时长（切回标签页自动重置累计避免双计）；支持 `data-hash`、`data-auto`、`data-track`、`data-track-errors="true"` 及 `window.tracker.trackError(...)`。
- **Agent 多仓管控与商业化分析接口**（`/api/projects/*` 同步挂载 `/api/v1/projects/*` 别名）：
  - `GET /api/v1/projects/overview`：返回全项目今日/昨日 UV/PV、涨跌 %、7 天迷你曲线、5 分钟在线人数与健康状态（`active`/`stale`/`never`/`suspended`）。
  - `POST /api/v1/projects/ensure`：按 `repo`（或 `name`）幂等查询或建项并返回 `app_key`。
  - `GET /api/v1/projects/:id/verify`：校验近期是否收到上报事件，供 Agent 接入后自检闭环。
  - `POST /api/v1/projects/:id/query`：通用只读聚合查询（按 `event_name`、时间范围与内置列或 `props.<key>` 做 `count`/`unique_users`/`sum`/`avg` 聚合），对 `props` 键名执行 `^[a-zA-Z0-9_]+$` 严格正则与 `Object.hasOwn` 白名单防注入。
  - `GET /api/projects/:id/stats`：支持 `today | yesterday | 24h | 7d | 30d | 90d` 与时区偏移，输出实时在线、上周期环比、跳出率、平均停留时长、来源智能归类（搜索/社区/AI/直接/外链）、UTM、设备类型、地域、芯片架构、404/错误页与自定义事件排行。
  - 漏斗 CRUD 与报告（`/funnels`）、DAU/WAU/MAU 与次日/7日/30日留存矩阵（`/retention`）、单用户行为轨迹（`/users/:userId/timeline`）、定时及手动过期数据清理（`POST /api/admin/retention/cleanup`）。
  - 公开只读分享 `GET /api/public/share/:shareToken` 保持脱敏；提供 `/api/openapi.json` 与 `/api/docs`。

## 5. 管理后台与克制原则

- **多项目一屏总览墙**：未选中特定项目时默认展示全部项目卡片墙（类型筛选、今日活跃与涨跌、7 天迷你图、实时在线、最近上报与断流提示）。
- **零配置固定单项目看板**：展示核心 KPI、趋势图、多维流量/UTM/终端/架构/404 分布、转化漏斗、留存矩阵、自定义事件抽屉及点击 `user_id` 弹出的行为轨迹抽屉；不做拖拽式 DIY BI 编辑器，个性化切片由 Agent 调用 `/query` 完成。
- **项目/系统设置与接入指南**：项目设置支持 `repo`、`homepage`、`integration_mode`、`allowed_origins`；系统设置支持 Agent Token 一次性签发/吊销与 `retention_days` 配置；接入指南覆盖 `@litepulse/vite`（含 Astro）、`/t.js`、`@litepulse/sdk` 与 Agent 多仓批量工作流。

## 6. 边界与非目标

- 不构建服务端 GitHub App PR 机器人或自动修改业务仓库源码的黑盒引擎。
- 不构建 MCP Server，不接入外部平台二手报表，不做跨外部业务库 BI、录屏回放、点击热力图与 A/B 分流。
