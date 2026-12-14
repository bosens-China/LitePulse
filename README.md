# LitePulse

面向开源作者与独立开发者的轻量级自托管统计系统，一套服务同时覆盖个人博客（Web）、付费应用（SaaS）与桌面软件 / CLI 工具的访问与事件统计。

## 为什么做这个项目

独立开发者往往同时维护博客、Web SaaS 和桌面客户端，但传统统计工具要么只管网页，要么需要绑定第三方云服务和复杂数据库。LitePulse 采用单端口 All-in-One 架构（Hono + SQLite WAL + React），把采集脚本 `/t.js`、类型声明 `/t.d.ts`、AI Agent Skill、事件上报网关、管理后台和公开分享看板收进一个进程里，装完即可运行。

LitePulse 刻意不发布客户端 npm SDK：网页端直接引入服务端托管的 `/t.js`，零 `node_modules` 负担、无打包器解析成本，升级服务端即可让采集脚本即时生效；桌面端与 CLI 则通过语言无关的 HTTP POST 上报，不挑技术栈。

## 核心能力

- **全场景统一接入**：网页端一行 `<script>` 自动采集 PV 与 SPA / Hash 路由，支持 HTML `data-track` 声明式点击埋点与 `window.tracker` 编程 API，并由 `/t.d.ts` 提供 TypeScript 类型；桌面端与 CLI 直接向 `POST /api/v1/ingest` 发送单条或批量 JSON。
- **版本同步的 AI Agent Skill**：通过 AgentWeave 从单一源文件打包，由服务端直接分发，一条命令即可安装到主流 AI 编程工具，规范与当前实例版本保持一致。
- **隐私友好与宽进严出**：无需前端写入 Cookie，服务端按日哈希计算独立访客（UV）；自动过滤 Web 爬虫并放行桌面 / CLI 上报；未识别的顶层字段自动归入 `props` JSON。
- **运维安全机制**：首个注册用户自动成为管理员并关闭公开注册；支持一键重置 `app_key` 而不丢历史数据；支持远程熔断（返回 `410 Gone` 通知客户端停发）；内置公开只读分享链接（自动隐藏原始 `user_id`）。
- **开箱可测**：控制台“接入指南与调试”内置 AI Agent Skill 引导、4 种场景代码片段与一键模拟上报测试台，后端自带 `/api/docs`（Swagger UI）与 `/api/openapi.json`。

## AI Agent 接入（AgentWeave Skill）

无需安装任何客户端 npm 包。全局安装一次当前实例托管的 Skill，即可同时写入 Codex、Claude Code、Cursor、Antigravity 和 Pi：

```bash
npx @agentweave/install https://<你的域名>/agentweave-dist.tar.gz --all -y
```

全局 Skill 不包含任何项目的 `app_key`。需要给具体项目埋点时，在管理后台打开对应项目的“接入指南与调试”→“AI Agent (Skill)”标签，复制带当前 `app_key` 的项目指令发给 AI 即可。服务端也同时提供 `GET /skill.md`（自动注入当前实例地址与版本，不含 `app_key`）与 `GET /t.d.ts` 供直接查阅或下载。

## 快速启动

### Docker Compose（推荐生产部署）

```bash
docker compose up -d --build
```

服务默认监听 `3000` 端口，SQLite 数据持久化在宿主机 `./data/litepulse.db`。首次访问首页按提示创建超级管理员即可开始使用。

### 本地运行

```bash
pnpm install
pnpm dev
```

生产构建与启动（同时构建前端静态资源与 AgentWeave Skill 归档 `dist/agentweave-dist.tar.gz`）：

```bash
pnpm build && pnpm start
```

### 常用环境变量

所有变量均提供默认行为，开箱无需额外配置；如需覆盖可参考 [.env.example](./.env.example)：

- `PORT`：服务监听端口（默认 `3000`）
- `LITEPULSE_DB_PATH`：SQLite 文件路径（默认 `./data/litepulse.db`）
- `JWT_SECRET`：JWT 签名密钥（至少 16 位；留空时自动生成并持久化在 SQLite 中）
- `LITEPULSE_SALT`：每日免 Cookie UV 哈希盐值（留空时自动生成并持久化）

## 文档与协议

- 产品需求与架构设计见 [docs/PRD.md](./docs/PRD.md)
- 在线接口文档：启动后访问 `/api/docs`
- License: MIT
