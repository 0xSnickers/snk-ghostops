# snk-ghostops

AI CLI 驱动的全平台社媒运营引擎（基于 `snk-fullstack-template` 的 **Python Django 5 + React** 双端架构）。

支持从 Telegram、小红书、RSS/RSSHub 搜集热点（或通过 Web / CLI / Telegram Bot 直接投喂链接），经由本地 AI CLI（`claude` / `codex` / `gemini`）按平台风格重组文案与首评 CTA，经人工审批或低风险自动模式进入随机抖动排期队列，并分发到目标社媒渠道。

## 文档索引

- [产品需求文档 (PRD)](docs/PRD.md)
- [系统架构设计](docs/ARCHITECTURE.md)
- [API 接口规范](docs/API_SPEC.md)

## 目录结构

```text
snk-ghostops/
├── package.json                    # 根目录 concurrently 一键初始化与并行启动脚本
├── docs/                           # 产品需求、架构、API 规范
├── server/                         # Django 5 + DRF 后端
│   ├── apps/ghostops/              # 采集、AI CLI 重组、媒体洗稿、排期、TG Bot、发布与 CLI
│   └── tests/test_ghostops.py      # 单元与全链路接口测试
└── web/                            # React + Vite + TypeScript 运营控制台
    ├── src/features/ghostops/      # API 封装与类型定义
    └── src/pages/GhostOpsPage.tsx  # 皇家蓝侧边栏 + 浮雕卡片运营工作台 (/ghostops)
```

## 快速初始化与运行

### 1. 环境准备

- **Node.js**（推荐 `>= 20`，模板默认 `.nvmrc`）
- **Python 3.11+** 与 **`uv`**
- 可选：`ffmpeg`（视频转码与关键帧提取）、`telethon`（Telegram 频道采集）、`pillow`（图片去 EXIF）

### 2. 一键初始化与启动（根目录）

```bash
# 安装根目录 concurrently
npm install

# 并行初始化后端（生成 server/.env、uv sync、迁移建表、写入默认风格/渠道）与前端依赖
npm run setup

# 并行启动后端 (:9000) + 前端 (:5173)
npm run dev

# 可选：同时启动后台守护进程（定时采集 -> 重组 -> TG 审批 -> 到点发布，默认 dry_run）
npm run dev:all
```

> 若本地未启动 PostgreSQL，请先在 `server/.env` 中注释掉 `DATABASE_URL`，后端会自动回退到本地 SQLite（`server/db.sqlite3`）。

打开浏览器访问 `http://localhost:5173`，使用默认演示账号 `demo@example.com` / `password123` 登录后进入 **`/ghostops`** 运营控制台。

### 3. CLI 常用命令（`server/` 目录下执行）

```bash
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
| `TELEGRAM_API_ID` / `TELEGRAM_API_HASH` | 启用 Telethon 采集 Telegram 频道 |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_BOT_CHAT_ID` | 启用 Telegram Bot 手机审批卡片与转发链接直接入池 |
| `X_OAUTH2_USER_TOKEN` | 启用 X API v2 真实发布（`mode=live`）与延迟首评跟评 |

### 5. 测试与构建

```bash
npm test           # 并行运行后端 pytest 与前端 vitest
npm run build:web  # 前端类型检查与生产构建
```

## 安全说明

- 默认 `run_mode` 为 `approve`，命中高风险关键词的草稿会自动标记为 `high` 并强制进入人工审批。
- 默认发布模式为 `dry_run`，避免开发调试阶段误发到真实社媒账号。
