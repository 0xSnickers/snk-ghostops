# 系统架构设计

## 1. 总体架构

项目基于 `snk-fullstack-template` 的 **Django 5 + DRF（Python 3.11+）** 与 **React + Vite + TypeScript** 双端模板构建，保持与模板 `server/docs/API_CONTRACT.md` 一致的统一响应格式、JWT 鉴权和错误处理规范。

```text
snk-ghostops/
├── docs/                           # 产品需求、架构、接口文档
├── server/                         # Django 5 + DRF 后端
│   ├── apps/
│   │   ├── core/                   # 统一响应、错误码、健康检查
│   │   ├── auth/                   # JWT 鉴权与刷新令牌
│   │   ├── users/                  # 用户管理
│   │   └── ghostops/               # 核心社媒自动化业务模块
│   │       ├── models.py           # 领域数据模型
│   │       ├── serializers.py      # camelCase API 序列化器
│   │       ├── services.py         # 核心业务逻辑编排
│   │       ├── scheduler.py        # 随机时间窗与抖动排期算法
│   │       ├── remix/              # AI CLI 调用封装 (claude/codex/gemini/mock)
│   │       ├── collectors/         # 多源采集适配器接口与实现
│   │       ├── publishers/         # 多平台发布适配器接口与实现
│   │       ├── media/              # Pillow / FFmpeg 媒体预处理管线
│   │       ├── views.py            # DRF REST API 视图
│   │       ├── urls.py             # /api/v1/ghostops/* 路由
│   │       └── management/commands/
│   │           └── ghostops.py     # 本地 CLI 入口 (status/add/remix/schedule/run)
│   └── tests/
│       └── test_ghostops.py        # 领域与接口单元测试
└── web/                            # React + Vite + TypeScript 控制台
    └── src/
        ├── features/ghostops/      # API 客户端、类型与业务组件
        └── pages/GhostOpsPage.tsx  # GhostOps 运营工作台页面
```

## 2. 数据模型

| 表名 | 关键字段 | 说明 |
| --- | --- | --- |
| `ghostops_source_configs` | `id`, `name`, `platform`, `source_type`, `identifier`, `enabled`, `config_json` | 热点采集源配置（Telegram 频道、小红书关键词、RSSHub 等） |
| `ghostops_materials` | `id`, `source_platform`, `source_url`, `fingerprint` (UNIQUE), `raw_text`, `media_urls`, `heat_score`, `status` | 归一化素材池，`status`: `pending` / `remixed` / `ignored` |
| `ghostops_style_profiles` | `id`, `slug` (UNIQUE), `name`, `target_platform`, `system_prompt`, `forbidden_tags`, `is_active` | 多平台 AI 风格模板 |
| `ghostops_channel_accounts` | `id`, `name`, `platform`, `handle`, `run_mode`, `daily_quota`, `active_window_start`, `active_window_end`, `min_interval_minutes`, `jitter_minutes`, `enabled` | 目标运营账号与随机调度策略 |
| `ghostops_post_drafts` | `id`, `material_id`, `channel_id`, `style_id`, `main_text`, `first_comment_cta`, `media_strategy`, `media_paths`, `risk_level`, `risk_reason`, `cli_provider`, `status`, `scheduled_at`, `published_at`, `external_post_id` | 重组草稿与全生命周期状态（`draft` / `pending_review` / `approved` / `scheduled` / `published` / `rejected` / `failed`） |
| `ghostops_run_logs` | `id`, `action`, `status`, `target_type`, `target_id`, `detail_json`, `created_at` | 采集、重组、排期、发布的审计与排障日志 |

## 3. 核心接口抽象

### 3.1 AI CLI 重组引擎 (`server/apps/ghostops/remix/`)

通过 `RemixProvider` 协议统一封装不同 CLI 的子进程调用：

- `ClaudeCliProvider`：调用 `claude -p <prompt> --output-format text`
- `CodexCliProvider`：调用 `codex exec <prompt>`
- `GeminiCliProvider`：调用 `gemini -p <prompt>`
- `MockRemixProvider`：无外部 CLI 环境或单元测试时生成确定性结构化草稿

所有提供商输出统一经过 JSON 提取与字段校验，并在落盘前运行本地风险关键词扫描器，确保高风险内容自动标为 `high` 并进入人工审阅。

### 3.2 随机排期算法 (`server/apps/ghostops/scheduler.py`)

为目标渠道计算下一个安全发布时间 `next_slot`：

1. 将当前时间转换到渠道配置的本地时区（默认 `UTC`，可扩展 `Asia/Shanghai`、`America/Los_Angeles`）。
2. 检查当日已占用的排期/已发布数量：若已达 `daily_quota`，则顺延至次日 `active_window_start`。
3. 在当前活跃时间窗内取起点：`max(now + jitter, last_slot + min_interval_minutes + random_jitter)`。
4. 若超过当日 `active_window_end`，自动顺延至次日 `active_window_start + random_jitter`。
5. 保证绝不在整点准时触发（避开整分零秒）。

### 3.3 多平台适配器

- **Collectors**：`TelegramChannelCollector`、`ManualLinkCollector`、`XiaohongshuCollector`（预留）
- **Publishers**：`DryRunPublisher`（默认安全演练模式）、`XApiPublisher`（X API v2 预留）、`PlaywrightPublisher`（低频浏览器持久化预留）

## 4. 安全与风控设计

- 敏感凭据（Telegram API Hash、X Token、Bot Token）全部通过 `.env` 注入，严禁入库或硬编码。
- 默认 `Publisher` 为 `dry_run` 模式，避免开发调试阶段误发到真实账号。
- 默认 `run_mode` 为 `approve`，确保人工审核通过后才会进入发布队列。
