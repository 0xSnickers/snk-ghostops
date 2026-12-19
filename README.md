# snk-ghostops

AI CLI 驱动的全平台社媒运营引擎（基于 `snk-fullstack-template` 的 **Python Django 5 + React** 双端架构）。

支持从 Telegram（频道 + 关键词定向检索）、小红书（RSSHub / 链接投喂）、RSS/Atom 搜集热点，经由本地 AI CLI（`claude` / `codex` / `gemini` / `mock`）按平台风格重组文案与首评 CTA，在 Web 控制台或 Telegram Bot 审阅编辑后进入防整点随机排期队列，并分发到目标社媒渠道。

## 文档索引

| 文档 | 说明 |
| --- | --- |
| [产品需求文档 (PRD)](docs/PRD.md) | 产品定位、业务流程、功能需求清单与验收口径 |
| [系统架构设计](docs/ARCHITECTURE.md) | 前后端目录结构、6 张核心数据表、模块职责与安全设计 |
| [API 接口规范](docs/API_SPEC.md) | `/api/v1/ghostops/*` 全量接口、请求/响应字段与错误码 |
| [代码 Review 与下一步开发计划](docs/ROADMAP_AND_REVIEW.md) | 全项目代码审查结论（P0/P1/P2）与分阶段迭代路线图 |

## 核心特性

- **多源热点采集**：支持 Telegram 频道 + 关键词 / 排除词 / 最低热度分定向检索（Telethon）、标准 RSS/Atom、小红书 RSSHub 与手动/Bot 转发投喂，基于 SHA-256 指纹自动去重。
- **AI CLI 风格化重组**：直接复用本机已登录的无头 AI CLI（`claude`、`codex`、`gemini`），内置离线 `mock` 引擎与高风险关键词风控扫描。
- **全列表行内编辑**：发布队列、素材池、渠道管理、采集源均支持直接行内编辑与动态表单提示，避免反复删除重建。
- **防检测随机排期**：按渠道独立配置活跃时间窗、每日配额、最小间隔与随机抖动，自动避开整分零秒，主帖发出后延迟 20–90 秒自动发首评 CTA。
- **现代化中文控制台**：统一简体中文界面，内置 4 套主题色与白天/黑夜模式切换、内置 4 步「使用说明」引导页与贴近实战的默认演示数据。

## 目录结构

```text
snk-ghostops/
├── package.json                    # 根目录 concurrently 一键初始化、开发启动与测试脚本
├── docs/                           # 产品需求、架构、API 规范、代码审查与路线图
├── server/                         # Django 5 + DRF 后端
│   ├── apps/ghostops/              # 采集、AI CLI 重组、媒体洗稿、排期、TG Bot、发布与 CLI
│   └── tests/test_ghostops.py      # 领域单测与全链路接口测试
└── web/                            # React + Vite + TypeScript 运营控制台
    ├── src/core/theme/             # 4 色主题与白天/黑夜模式切换
    ├── src/features/ghostops/      # API 封装与 TypeScript 类型定义
    └── src/pages/GhostOpsPage.tsx  # 浮雕侧边栏运营工作台 (/ 与 /ghostops)
```

## 快速初始化与运行

### 1. 环境准备

- **Node.js**（推荐 `>= 20`）
- **Python 3.11+** 与 **`uv`**
- 可选：`ffmpeg`（视频转码与关键帧提取）、`telethon`（Telegram 频道采集）、`pillow`（图片去 EXIF）

### 2. 一键初始化与启动（根目录）

```bash
# 安装根目录 concurrently
npm install

# 并行初始化后端（生成 server/.env、uv sync、迁移建表、写入示例数据）与前端依赖
npm run setup

# 并行启动后端 (:9000) + 前端 (:5173)
npm run dev

# 可选：同时启动后台守护进程（定时采集 -> 重组 -> TG 审批 -> 到点发布，默认 dry_run）
npm run dev:all
```

> 默认 `server/.env.example` 已注释 `DATABASE_URL`，后端会自动使用本地 SQLite（`server/db.sqlite3`），无需预先安装 PostgreSQL。若此前生成的本地 `server/.env` 中仍保留了 `DATABASE_URL`，请手动注释后重启 `npm run dev:server`。

打开浏览器访问 `http://localhost:5173` 即可进入 GhostOps 控制台（当前处于本地验证阶段，临时放开了页面登录守卫，正式部署前需恢复鉴权，详见 `docs/ROADMAP_AND_REVIEW.md`）。

### 3. CLI 常用命令（`server/` 目录下执行）

```bash
# 写入/补齐默认演示数据（幂等）
uv run python manage.py ghostops seed

# 查看运营概览
uv run python manage.py ghostops status

# 手动投喂素材（自动指纹去重）
uv run python manage.py ghostops add --platform xiaohongshu --url "https://example.com/note/1" --text "素材内容"

# 触发采集源拉取（支持 --all 或 --source <uuid>）
uv run python manage.py ghostops collect --all

# 调用 AI CLI 重组（支持 mock / claude / codex / gemini）
uv run python manage.py ghostops remix --material <material_id> --channel <channel_id> --cli mock

# Telegram Bot 推送待审卡片 / 轮询审批按钮与转发入池
uv run python manage.py ghostops notify-pending --limit 10
uv run python manage.py ghostops poll-bot

# 执行到期排期（默认 dry_run 安全演练模式）
uv run python manage.py ghostops run-due

# 启动常驻循环（加 --once 可配合 crontab 单次执行）
uv run python manage.py ghostops daemon --interval 300 --cli mock --mode dry_run
```

### 4. 可选环境变量（`server/.env`）

| 变量 | 用途 |
| --- | --- |
| `TELEGRAM_API_ID` / `TELEGRAM_API_HASH` | 启用 Telethon 采集 Telegram 频道（支持频道 + 关键词搜索） |
| `TELEGRAM_SESSION_PATH` | 可选，Telethon 本地登录 session 文件路径，默认 `ghostops_telegram` |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_BOT_CHAT_ID` | 启用 Telegram Bot 手机审批卡片与转发链接直接入池 |
| `X_OAUTH2_USER_TOKEN` | 启用 X API v2 真实发布（`mode=live`）与延迟首评跟评 |

### 5. 测试与构建

```bash
npm test           # 并行运行后端 pytest + ruff 检查与前端 vitest
npm run build:web  # 前端类型检查与生产构建
```

## 安全说明

- 默认 `run_mode` 为 `approve`，命中高风险关键词的草稿会自动标记为 `high` 并强制进入人工审批。
- 默认发布模式为 `dry_run`，避免开发调试阶段误发到真实社媒账号。
- 生产环境上线前必须恢复 `/api/v1/ghostops/*` 的 `IsAuthenticated` 权限与前端 `<RequireAuth />` 路由守卫。
