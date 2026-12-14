<h1 align="center">
  <img src="./docs/assets/litepulse-hero.jpg" alt="LitePulse 轻量级自托管统计工具" width="100%" />
</h1>

[![CI](https://github.com/bosens-China/LitePulse/actions/workflows/ci.yml/badge.svg)](https://github.com/bosens-China/LitePulse/actions/workflows/ci.yml)
[![Docker Hub](https://img.shields.io/badge/Docker-boses%2Flitepulse-2496ED?logo=docker&logoColor=white)](https://hub.docker.com/r/boses/litepulse)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)

**LitePulse** 让你在自己的服务器上统计博客访问量、SaaS 功能使用次数和桌面应用的版本分布。一个实例可以管理多个项目，数据保存在本地 SQLite 数据库里。

## 如何接入

网页、桌面应用和命令行工具（CLI）都能接入同一个实例，无需安装客户端 SDK。

| 场景 | 接入方式 | 可以统计什么 |
| --- | --- | --- |
| 博客和静态网站 | 在 `<head>` 中引入 `/t.js` | 文章浏览量、每日访客数、访问来源 |
| SaaS 和单页应用 | 给按钮加上 `data-track` 属性，或调用 `window.tracker?.track('upgrade_clicked')` | 升级按钮点击次数、功能使用次数 |
| 桌面应用和 CLI | 调用 `POST /api/v1/ingest` 上报单条或批量 JSON 事件 | 应用启动次数、版本分布、命令执行次数 |

## 快速上手

### 1. 启动 LitePulse

在本机运行 [Docker Hub 镜像](https://hub.docker.com/r/boses/litepulse)（`linux/amd64`），无需下载源码。

```bash
docker run -d --name litepulse \
  --platform linux/amd64 \
  -p 127.0.0.1:3000:3000 \
  -v litepulse_data:/app/data \
  boses/litepulse:latest
```

打开 [本地控制台](http://127.0.0.1:3000)，按提示创建管理员账号。首次注册完成后，系统会关闭公开注册。数据库保存在 `litepulse_data` 卷中，删除容器后仍可保留数据。

### 2. 在看板上查看测试数据

创建一个测试项目，打开“接入指南与调试”，点击“模拟博客访客阅读”。看到“已入库”提示后，回到看板查看浏览和分享事件。模拟数据会写入当前项目，建议和正式数据分开。

### 3. 接入自己的网站

在控制台创建正式项目，从“接入指南与调试”复制脚本，放进网页的 `<head>` 中。下面的示例需要替换为你的实例地址和项目的 `app_key`。

```html
<script defer src="https://stats.example.com/t.js" data-key="YOUR_APP_KEY"></script>
```

脚本会自动记录页面浏览和单页应用的路由切换。使用 Hash 路由时，在 `<script>` 上加上 `data-hash="true"`。要统计下载按钮的点击次数，给按钮加一个属性即可。

```html
<button data-track="download_clicked">下载</button>
```

上面的 Docker 命令只允许本机访问。接入线上网站前，请先为 LitePulse 配置访客能访问的 HTTPS 地址。

## 其他部署方式

- **从源码构建**时，在仓库根目录运行 `docker compose up -d --build`。[默认配置](./docker-compose.yml)将数据保存在仓库的 `./data` 目录。
- **通过 Caddy 部署**时，请先确认 Caddy 支持读取 Docker 标签，并已接入外部网络 `web_network`。设置环境变量 `LITEPULSE_DOMAIN` 后，运行 `docker compose -f docker-compose.example.yml up -d`。[示例配置](./docker-compose.example.yml)直接使用 Docker Hub 镜像。

环境变量见 [.env.example](./.env.example)。仅在受信任的反向代理后运行时才开启 `TRUST_PROXY=true`。

## 使用 AI 助手接入

每个实例都提供与自身版本匹配的 LitePulse Skill。以 Codex 为例，将示例域名替换为你的实例域名后运行以下命令。

```bash
npx --yes @agentweave/install https://stats.example.com/agentweave-dist.tar.gz --target codex
```

如果使用 Claude Code、Cursor、Antigravity 或 Pi，将 `codex` 换成对应的 `claude`、`cursor`、`antigravity` 或 `pi`。也可以直接让助手读取实例上的 `/skill.md`。

Skill 不包含项目的 `app_key`。打开项目的“接入指南与调试”，在“AI Agent (Skill)”标签页复制该项目的接入指令，发给助手即可。

## 数据与隐私

- 网页采集脚本不写入 Cookie。服务端按天计算独立访客数（UV），并过滤常见的网页爬虫。
- 项目可以重置 `app_key`，历史统计会保留。暂停采集后，上报接口会返回 `410 Gone`，客户端应在本次会话内停止上报。
- 公开看板只允许查看数据，展示时会对 `user_id` 脱敏。

## 文档与协议

- [产品需求与架构设计](./docs/PRD.md)
- [接口文档](http://127.0.0.1:3000/api/docs)和 [TypeScript 类型声明](http://127.0.0.1:3000/t.d.ts)（需先启动本地实例）
- 开源协议为 [MIT](https://opensource.org/licenses/MIT)
