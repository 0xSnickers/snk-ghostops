# snk-ghostops

AI CLI 驱动的全平台社媒运营引擎（基于 `snk-fullstack-template` 的 **Python Django 5 + React** 双端架构）。

支持从 Telegram、小红书等第三方平台搜集热点（或手动投喂链接），经由本地 AI CLI（`claude` / `codex` / `gemini`）按平台风格重组文案与媒体策略，通过人工审批或低风险自动模式进入随机抖动排期队列，并安全分发到目标社媒渠道。

## 文档索引

- [产品需求文档 (PRD)](docs/PRD.md)
- [系统架构设计](docs/ARCHITECTURE.md)
- [API 接口规范](docs/API_SPEC.md)

## 目录结构

```text
snk-ghostops/
├── docs/                           # 产品需求、架构、API 规范
├── server/                         # Django 5 + DRF 后端
│   ├── apps/ghostops/              # 核心运营模块（采集、AI CLI 重组、排期、发布、CLI）
│   └── tests/test_ghostops.py      # 单元与全链路接口测试
└── web/                            # React + Vite + TypeScript 运营控制台
    ├── src/features/ghostops/      # API 封装与类型定义
    └── src/pages/GhostOpsPage.tsx  # 控制台页面 (/ghostops)
```

## 快速启动

### 一键初始化与并行启动（推荐）

在仓库根目录执行：

```bash
# 1. 安装根目录 concurrently
npm install

# 2. 并行初始化后端（.env / uv sync / migrate / seed）与前端依赖
npm run setup

# 3. 并行启动后端 (:9000) + 前端 (:5173)
npm run dev

# 可选：同时启动后台自动采集/排期守护进程（默认 dry_run 模式）
npm run dev:all
```

> 若本地未启动 PostgreSQL，可在 `server/.env` 中注释掉 `DATABASE_URL`，系统会自动回退到本地 SQLite（`server/db.sqlite3`）。


### 后端（`server/`）

```bash
cd server
cp .env.example .env
# 在 .env 中填入 DJANGO_DEBUG=true 和 >=32 位的 JWT_SECRET
uv sync
uv run python manage.py makemigrations ghostops
uv run python manage.py migrate
uv run python manage.py ghostops seed
uv run python manage.py runserver 0.0.0.0:9000
```

### CLI 常用命令

```bash
# 查看运营概览
uv run python manage.py ghostops status

# 手动投喂一条素材（自动去重）
uv run python manage.py ghostops add --platform xiaohongshu --url "https://example.com/note/1" --text "素材内容"

# 调用 AI CLI 重组（支持 mock / claude / codex / gemini）
uv run python manage.py ghostops remix --material <material_id> --channel <channel_id> --cli mock

# 执行到期排期（默认 dry_run 安全演练模式）
uv run python manage.py ghostops run-due
```

### 前端（`web/`）

```bash
cd web
npm install
npm run dev
```

登录后访问 `/ghostops` 即可使用素材池、AI CLI 重组、人工审核排期与演练发布功能。

## 安全说明

- 默认 `run_mode` 为 `approve`，高风险关键词会自动标记为 `high` 并强制进入人工审批。
- 默认发布模式为 `dry_run`，避免调试阶段误发到真实社媒账号。
