<p align="center">
  <img src="./docs/assets/poster.jpg" alt="LitePulse — 轻量级全场景自托管统计系统" width="100%" />
</p>

# LitePulse

[![CI](https://github.com/bosens-China/LitePulse/actions/workflows/ci.yml/badge.svg)](https://github.com/bosens-China/LitePulse/actions/workflows/ci.yml)
[![Docker](https://img.shields.io/badge/Docker-boses%2Flitepulse-2496ED?logo=docker&logoColor=white)](https://hub.docker.com/r/boses/litepulse)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)

面向开源作者与独立开发者的轻量级全场景自托管统计系统，一套单端口服务同时覆盖个人博客（Web）、付费应用（SaaS）与桌面软件 / CLI 工具。

## 为什么做这个项目

独立开发者往往同时维护个人博客、Web SaaS 和桌面客户端。传统统计工具要么只覆盖网页，要么依赖第三方云服务与重型数据库，维护一套数据后台的成本往往高于产品本身。

LitePulse 把整条统计链路收进单一进程（Hono + SQLite WAL + React），同时刻意**不发布客户端 npm SDK**：

```text
Web / SaaS（/t.js + data-track） ──┐
                                   ├──▶ LitePulse（单端口 3000 · SQLite WAL）──▶ 控制台 & 公开只读看板
Desktop / CLI（原生 HTTP POST）  ──┘         ├── /skill.md & /t.d.ts
                                             └── /agentweave-dist.tar.gz（同版本 AI Skill）
```

网页端直接引入服务端托管的 `/t.js`，避免业务仓库增加 `node_modules` 体积与构建解析成本，服务端升级后采集脚本即时生效。桌面端与 CLI 则通过原生 HTTP POST 上报 JSON，不绑定任何编程语言。

## 核心能力

- **全场景统一采集**：网页端一行 `<script>` 自动记录 PV 与 SPA / Hash 路由，支持 HTML `data-track` 声明式点击埋点、`window.tracker` 编程 API 与 `/t.d.ts` 类型声明；桌面端与 CLI 直接上报单条或批量事件。
- **隐私友好与宽进严出**：无需写入 Cookie，服务端按日哈希计算独立访客（UV）并过滤常见 Web 爬虫；未识别的顶层字段自动归入 `props` JSON，便于多版本平滑兼容。
- **同版本 AI Agent Skill 分发**：通过 AgentWeave 从单一源文件打包并由当前实例托管，避免“文档超前于已部署版本”的错位。
- **独立运维安全边界**：首个注册用户自动成为管理员并关闭公开注册；支持重置 `app_key` 而不丢历史数据、开启 `410 Gone` 远程熔断，以及生成自动脱敏 `user_id` 的公开只读看板。
- **开箱可测**：后台内置 4 类接入片段、AI Agent 接入引导与一键模拟上报测试台，后端自带 `/api/docs` 接口文档。

## 快速上手

### 1. 部署实例

使用预构建的 `linux/amd64` 镜像配合 [docker-compose.example.yml](./docker-compose.example.yml) 启动（默认适配 Caddy + `web_network` 反代），或在仓库目录直接本地编排：

```bash
docker compose up -d
```

服务默认监听 `3000` 端口，SQLite 数据持久化在容器 `/app/data/litepulse.db`。首次访问首页按提示创建超级管理员即可开始使用；所有环境变量均自带安全默认值（仅反代场景需开启 `TRUST_PROXY=true`，详见 [.env.example](./.env.example)）。

### 2. 用 AI Agent 一键接入业务项目（推荐）

从你部署的实例直接安装当前版本的全局 Skill，一次写入 Codex、Claude Code、Cursor、Antigravity 和 Pi：

```bash
npx @agentweave/install https://<你的域名>/agentweave-dist.tar.gz --all -y
```

全局 Skill 不含任何项目的 `app_key`。需要为某个项目埋点时，在控制台打开对应项目的“接入指南与调试”→“AI Agent (Skill)”标签，复制带 `app_key` 的一句话指令发给 AI 即可。

未安装 AgentWeave 时，也可直接让 AI 读取服务端实时生成的 `https://<你的域名>/skill.md`（自动填入当前实例地址与版本，不含 `app_key`），并按需拉取 `https://<你的域名>/t.d.ts`。

## 文档与协议

- 产品需求与架构决策：[docs/PRD.md](./docs/PRD.md)
- 在线接口文档（Swagger UI）：部署后访问 `/api/docs`
- 开源协议：MIT
