# LitePulse 产品需求文档（PRD）

## 1. 产品定位

LitePulse 是面向开源作者与独立开发者的轻量级全场景自托管统计分析系统，包含后端 API、前端零依赖采集脚本 `/t.js`、服务端托管的 AI Agent Skill 与 TypeScript 类型声明，以及 React 可视化管理后台，同时兼容个人博客（Web）、商业付费应用（SaaS）与开源桌面软件 / CLI 工具（Desktop）。

## 2. 技术栈与架构约束

- **零云厂商绑定**：不依赖 Firebase、Firestore、Supabase、外部认证服务或外部 AI API，100% 独立私有化部署。
- **零客户端 npm SDK**：刻意不发布客户端 npm 包，避免业务仓库引入 `node_modules` 体积与打包器解析成本。Web 端直接加载服务端托管的 `/t.js`（配合 `/t.d.ts` 获得类型提示），升级服务端即可让采集脚本即时生效；桌面端、CLI 与后端服务直接调用语言无关的 `POST /api/v1/ingest` 上报 JSON。
- **单一数据源的 AgentWeave Skill 分发**：AI 接入规范统一维护在 `agentweave/plugin.json` 与 `agentweave/skills/litepulse/SKILL.md`，构建阶段由 `@agentweave/core` 打包为 `dist/agentweave-dist.tar.gz`，同步适配 Codex、Claude Code、Cursor、Antigravity 和 Pi。归档包与动态 Markdown 由当前实例直接托管，确保 AI 拿到的接入规范与服务端版本严格一致。
- **All-in-One 单端口架构**：
  - 后端：Node.js + TypeScript + Hono（`@hono/node-server`），单端口 `3000` 同时提供 `/api/*` 接口、`/t.js` 采集脚本、`/t.d.ts` 类型声明、`/skill.md`、`/agentweave-dist.tar.gz` 归档以及前端静态页面（开发模式集成 Vite 中间件，生产模式托管 `dist/` 并支持 SPA 回退）。
  - 数据存储：本地 SQLite（`better-sqlite3`），启用 `WAL` 模式，默认路径 `./data/litepulse.db`，按领域模块封装 SQL 以便未来扩展 PostgreSQL。
  - 认证与安全：Node 原生 `crypto.scrypt` 密码哈希 + JWT；登录与公开上报接口配备固定窗口限流；`JWT_SECRET` 与 `uv_salt` 支持环境变量覆盖并在未配置时自动持久化到数据库。
  - 前端后台：React + TypeScript + Tailwind CSS + shadcn/ui + `lucide-react` + `recharts` + TanStack Router + TanStack Query，支持浅色 / 深色主题与 URL 状态同步。

## 3. 数据库表结构（SQLite）

系统启动时自动执行 `CREATE TABLE IF NOT EXISTS` 初始化：

1. `system_settings`：`key` (PRIMARY KEY)、`value`。存储 `allow_registration`、`uv_salt`、`jwt_secret`。
2. `users`：`id`、`username` (UNIQUE)、`password_hash`、`role` (`'admin' | 'member'`)、`created_at`。
3. `projects`：`id`、`user_id`（外键级联）、`name`、`type` (`'web' | 'saas' | 'desktop'`)、`app_key` (UNIQUE，`lp_` + 16 位十六进制)、`status` (`'active' | 'suspended'`)、`share_token` (UNIQUE，可空)、`created_at`。
4. `events`：`id`、`project_id`（外键级联）、`event_name`、`client_id`、`user_id`、`platform` (`'web' | 'desktop' | 'cli' | 'server'`)、`app_version`、`os`、`browser`、`country`、`url`、`referer`、`props` (JSON)、`created_at`。
   - 复合索引：`(project_id, created_at)`、`(project_id, event_name)`、`(project_id, client_id)`。

## 4. 核心后端接口与规则

- **首个用户即管理员**：
  - `GET /api/auth/status` 返回 `{ initialized, allowRegistration }`。
  - 首个账号注册自动设为 `admin`，并在事务内将 `allow_registration` 置为 `'false'`。管理员可在系统设置中开关公开注册或手动增删成员。
- **数据采集网关 `POST /api/v1/ingest`**：
  - 宽松 CORS（`Access-Control-Allow-Origin: *`），支持 `OPTIONS` 预检及 `application/json` / `text/plain` 载荷，单请求体上限 1 MB。
  - 支持单条事件与批量事件数组（单批最多 100 条）。
  - 未知 `app_key` 返回 `404`；项目 `suspended` 返回 `410 Gone`（远程熔断）；正常入库返回 `202 Accepted`。
  - Web 平台自动静默过滤常见爬虫 UA，桌面 / CLI / Server 平台放行。
  - 未传 `client_id` 时使用 `SHA256(YYYY-MM-DD | project_id | ip | ua | salt)` 前 16 位实现免 Cookie 每日 UV 去重。
  - 自动解析 UA 补全 `os` / `browser`，从代理头提取 `country`，清洗站内 `referer`，保留合法 Hash 路由，并遵循宽进严出原则将未知顶层字段并入 `props`。
- **零依赖采集脚本 `GET /t.js`**：
  - 读取 `data-key`、`data-api`、`data-auto`、`data-hash`。
  - 支持自动 `$pageview`、拦截 `history.pushState` / `popstate` / `hashchange` 去重上报。
  - 全局捕获阶段委托 `[data-track]` 点击事件，自动提取 `data-track-*` 属性为驼峰 `props`。
  - 挂载 `window.litepulse` 与 `window.tracker`（`track`、`pageview`、`identify`），收到 `410` 后在当前会话关闭后续上报。
- **AI Agent Skill 与类型分发接口**（均支持宽松 CORS）：
  - `GET /agentweave-dist.tar.gz`：提供构建产物 `dist/agentweave-dist.tar.gz`，开发者执行 `npx @agentweave/install <origin>/agentweave-dist.tar.gz --all -y` 即可一次性全局安装至 Codex、Claude Code、Cursor、Antigravity 和 Pi。
  - `GET /skill.md`：基于 `agentweave/skills/litepulse/SKILL.md` 动态注入当前服务端 origin 与版本号，供不支持归档安装的 Agent 或开发者直接读取；响应中不包含任何项目的 `app_key`。
  - `GET /t.d.ts`：输出 `window.tracker` 与 `window.litepulse` 的 TypeScript 类型声明，供前端项目直接引用，无需额外 npm 类型包。
- **管理、统计与文档接口**：
  - 项目 CRUD、重置 `app_key`（不改内部 `id`）、熔断开关、清空事件、公开只读分享开关。
  - 统计接口支持 `range=24h|7d|30d` 与客户端时区偏移 `tz`，输出核心 KPI、趋势序列、热门页面、流量来源、OS / 浏览器 / 平台 / 软件版本分布、自定义事件排行及最近 20 条 `props` 明细。
  - 公开只读接口 `GET /api/public/share/:shareToken` 免登录查看统计，明细接口隐藏原始 `user_id` 并截断 `client_id`。
  - 提供 `/api/openapi.json` 与 `/api/docs`（Swagger UI），覆盖业务 API 与上述公共分发路由。

## 5. 管理后台页面结构

- **初始化与登录页**：首次启动引导创建管理员；初始化后提供登录及受控自助注册。
- **主控制台（`/`）**：左侧项目切换栏（含 Web / SaaS / Desktop 标识与新建项目）；顶部工具栏（深浅色切换、系统设置、带二次确认的退出登录）；URL 同步当前项目 ID 与时间范围。
- **项目看板**：4 张核心指标卡片、UV / PV 趋势面积图、内容与来源 / 终端与版本双栏分布图、自定义业务事件排行榜与侧滑明细抽屉。
- **接入指南与调试**：
  - 提供“AI Agent (Skill)”标签与 4 种手动接入场景（博客、声明式、SaaS、桌面端）。
  - “AI Agent (Skill)”标签拆分为两步：第一步复制一次性的全局 Skill 安装命令，第二步复制包含当前项目名称、场景类型、服务地址、`app_key` 以及 `/skill.md`、`/t.d.ts` 备选地址的专属 AI 指令，实现全局 Skill 与项目密钥解耦。
  - 内置 3 个真实调用 `/api/v1/ingest` 的仿真上报按钮并即时刷新看板。
- **项目设置与系统设置**：支持改名、二次确认重置 `app_key`、410 熔断开关、清空测试数据、删项目、公开注册开关与带二次确认的成员管理。
