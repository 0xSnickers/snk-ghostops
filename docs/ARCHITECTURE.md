# 系统架构设计

## 1. 总体架构

项目基于 `snk-fullstack-template` 的 **Django 5 + DRF（Python 3.11+）** 与 **React + Vite + TypeScript** 双端架构，根目录通过 `package.json` + `concurrently` 统一编排初始化、开发启动、测试与守护进程。所有业务接口遵循 `server/docs/API_CONTRACT.md` 的统一响应封装、错误码和 `camelCase` 字段约定。

```text
snk-ghostops/
├── package.json                    # concurrently 一键 setup / dev / dev:all / test
├── docs/
│   ├── PRD.md                      # 产品需求文档
│   ├── ARCHITECTURE.md             # 系统架构设计
│   ├── API_SPEC.md                 # REST API 接口规范
│   └── ROADMAP_AND_REVIEW.md       # 全项目代码 Review 与下一步开发计划
├── server/                         # Django 5 + DRF 后端（默认 SQLite，可切 PostgreSQL）
│   ├── apps/
│   │   ├── core/                   # 统一响应、中英文错误码、健康检查
│   │   ├── auth/                   # JWT 鉴权与刷新令牌
│   │   ├── users/                  # 用户管理
│   │   └── ghostops/               # 核心社媒自动化业务模块
│   │       ├── models.py           # 6 张领域数据表与 SHA-256 指纹函数
│   │       ├── serializers.py      # camelCase 读写序列化器与参数校验
│   │       ├── services.py         # 业务编排、全资源编辑、采集、审批、重写、发布、Seed
│   │       ├── scheduler.py        # 活跃时间窗、日配额、防整点抖动排期算法
│   │       ├── remix.py            # AI CLI 子进程封装 (claude/codex/gemini/mock) + 风控扫描
│   │       ├── collectors.py       # RSS/Atom、Telethon（频道+关键词）、小红书 RSSHub 采集器
│   │       ├── publishers.py       # dry_run 演练 + X API v2 真实发布与首评延迟跟评
│   │       ├── media.py            # Pillow 去 EXIF + FFmpeg 转码与关键帧提取
│   │       ├── tg_bot.py           # 零依赖 Telegram Bot 审批卡片与转发入池
│   │       ├── views.py            # DRF REST API 视图（含全列表 PATCH 编辑）
│   │       ├── urls.py             # /api/v1/ghostops/* 路由
│   │       └── management/commands/
│   │           └── ghostops.py     # 本地 CLI 与 daemon 常驻循环入口
│   └── tests/
│       └── test_ghostops.py        # 领域单测、编辑接口与全生命周期测试
└── web/                            # React + Vite + TypeScript 控制台
    └── src/
        ├── core/theme/             # 4 色主题预设与明暗模式状态管理
        ├── components/layout/      # ThemeSwitcher、MainLayout 等通用布局组件
        ├── features/ghostops/      # API 客户端 (ghostopsApi.ts) 与类型定义 (types.ts)
        ├── styles/globals.css      # CSS 变量主题 Token 与暗黑模式样式
        └── pages/GhostOpsPage.tsx  # 全宽悬浮卡片工作台（总览/队列/素材/渠道/采集源/日志/说明）
```

## 2. 数据模型

| 表名 | 关键字段 | 说明 |
| --- | --- | --- |
| `ghostops_source_configs` | `id`, `name`, `platform`, `source_type`, `identifier`, `enabled`, `config_json` | 热点采集源配置；`config_json` 支持 `keywords`、`excludeKeywords`、`minHeatScore`、`rssUrl`、`limit` |
| `ghostops_materials` | `id`, `source_platform`, `source_url`, `fingerprint` (UNIQUE), `raw_text`, `media_urls`, `heat_score`, `status` | 归一化素材池，`status`: `pending` / `remixed` / `ignored` |
| `ghostops_style_profiles` | `id`, `slug` (UNIQUE), `name`, `target_platform`, `system_prompt`, `forbidden_tags`, `is_active` | 多平台 AI 风格模板 |
| `ghostops_channel_accounts` | `id`, `name`, `platform`, `handle`, `run_mode`, `daily_quota`, `active_window_start`, `active_window_end`, `min_interval_minutes`, `jitter_minutes`, `enabled` | 目标运营账号与随机调度策略 |
| `ghostops_post_drafts` | `id`, `material_id`, `channel_id`, `style_id`, `main_text`, `first_comment_cta`, `media_strategy`, `media_paths`, `topic_tags`, `risk_level`, `risk_reason`, `cli_provider`, `status`, `scheduled_at`, `published_at`, `external_post_id` | 重组草稿与全生命周期状态（`draft` / `pending_review` / `approved` / `scheduled` / `published` / `rejected` / `failed`） |
| `ghostops_run_logs` | `id`, `action`, `status`, `target_type`, `target_id`, `detail_json`, `created_at` | 采集、编辑、重组、审批、排期、发布的审计日志 |

## 3. 核心模块设计

### 3.1 多源采集与关键词过滤 (`server/apps/ghostops/collectors.py`)

- **Telegram (`Telethon`)**：按 `keywords` 拆分为逐词配额在目标频道内执行 `iter_messages(search=term)` 检索，结合 `views/forwards/reactions` 计算热度分，按 `minHeatScore` 与 `excludeKeywords` 过滤后去重返回。
- **RSS / Atom**：纯标准库 `xml.etree.ElementTree` 解析，兼容 RSSHub，支持 `keywords` 与 `excludeKeywords` 过滤。
- **小红书**：默认走 `configJson.rssUrl`（RSSHub）或手动/Bot 投喂，禁止默认直连爬虫。

### 3.2 AI CLI 重组与风控 (`server/apps/ghostops/remix.py`)

- 通过 `subprocess.run` 调用无头 CLI：`claude -p`、`codex exec`、`gemini -p`，并内置离线 `mock`。
- 对返回结果执行 JSON 块提取、违禁 `#Hashtag` 清理与高风险关键词扫描（命中强制标记 `risk_level = "high"`）。

### 3.3 防检测随机排期 (`server/apps/ghostops/scheduler.py`)

1. 检查渠道当日已占用槽位数量，达到 `daily_quota` 则顺延次日。
2. 在活跃窗内计算候选起点：`max(window_start, now + jitter, last_slot + min_interval + jitter)`。
3. 超出当日 `active_window_end` 自动顺延次日。
4. 若秒数为 `:00`，额外叠加 7–53 秒偏移，避开机械化整点。

### 3.4 前端控制台与主题系统 (`web/src/`)

- **主题系统**：`web/src/core/theme/theme.ts` 与 `web/src/styles/globals.css` 通过 CSS 变量（`--ghostops-panel`、`--ghostops-row`、`--ghostops-ink`、`--primary` 等）实现 4 套主题色与明暗模式无缝切换。
- **动态表单与行内编辑**：`GhostOpsPage.tsx` 通过 `SOURCE_FORM_META` 与 `INGEST_FORM_META` 按下拉平台动态渲染字段标签、占位提示与说明，并在发布队列、素材池、渠道管理、采集源四个核心列表均提供行内编辑能力。
- **防御性 HTTP 客户端**：`web/src/core/http/createHttpClient.ts` 主动识别并拦截 Vite SPA HTML 回退响应，避免接口异常时页面静默解析失败。

## 4. 安全与运行约束

- 敏感凭据（`TELEGRAM_API_ID/HASH`、`TELEGRAM_BOT_TOKEN`、`X_OAUTH2_USER_TOKEN`）全部经 `server/.env` 注入，不入库、不提交仓库。
- 默认 `Publisher` 为 `dry_run`，默认 `run_mode` 为 `approve`。
- HTTP 请求链路不阻塞等待首评延迟；延迟 20–90 秒跟评仅在后台 `daemon` / CLI 调度中执行。
- **当前临时约束**：为方便本地 UI 验收，后端 `ghostops/views.py` 暂设为 `AllowAny`、前端 `/` 与 `/ghostops` 暂跳过 `<RequireAuth />`，上线前必须按 `docs/ROADMAP_AND_REVIEW.md` 中 P0 清单恢复。
