# 系统架构设计

## 1. 总体架构

项目基于 `snk-fullstack-template` 的 **Django 5 + DRF（Python 3.11+）** 与 **React + Vite + TypeScript** 双端模板构建，根目录通过 `package.json` + `concurrently` 统一编排前后端初始化、开发启动、测试与守护进程；所有业务接口遵循模板 `server/docs/API_CONTRACT.md` 的统一响应格式、JWT 鉴权和错误处理规范。

```text
snk-ghostops/
├── package.json                    # concurrently 一键 setup / dev / dev:all / test
├── docs/                           # 产品需求、架构、接口文档
├── server/                         # Django 5 + DRF 后端
│   ├── apps/
│   │   ├── core/                   # 统一响应、中英文错误码、健康检查
│   │   ├── auth/                   # JWT 鉴权与刷新令牌
│   │   ├── users/                  # 用户管理
│   │   └── ghostops/               # 核心社媒自动化业务模块
│   │       ├── models.py           # 6 张领域数据表与 SHA-256 指纹去重
│   │       ├── serializers.py      # camelCase API 序列化器
│   │       ├── services.py         # 核心业务编排、采集入池、审批、重写、发布
│   │       ├── scheduler.py        # 活跃时间窗、日配额、防整点抖动排期算法
│   │       ├── remix.py            # AI CLI 调用封装 (claude/codex/gemini/mock) + 风险扫描
│   │       ├── collectors.py       # RSS/Atom、Telethon、小红书 RSSHub 采集适配器
│   │       ├── publishers.py       # dry_run 安全演练 + X API v2 真实发布与首评延迟跟评
│   │       ├── media.py            # Pillow 去 EXIF + FFmpeg 转码与关键帧提取
│   │       ├── tg_bot.py           # 零依赖 Telegram Bot 审批卡片、换一版回调与转发入池
│   │       ├── views.py            # DRF REST API 视图
│   │       ├── urls.py             # /api/v1/ghostops/* 路由
│   │       └── management/commands/
│   │           └── ghostops.py     # 本地 CLI 与 daemon 常驻循环入口
│   └── tests/
│       └── test_ghostops.py        # 领域单测与完整 API 生命周期测试
└── web/                            # React + Vite + TypeScript 控制台
    └── src/
        ├── features/ghostops/      # API 客户端与 TypeScript 类型定义
        └── pages/GhostOpsPage.tsx  # 独立全宽皇家蓝侧边栏 + 悬浮卡片工作台 (/ghostops)
```

## 2. 数据模型

| 表名 | 关键字段 | 说明 |
| --- | --- | --- |
| `ghostops_source_configs` | `id`, `name`, `platform`, `source_type`, `identifier`, `enabled`, `config_json` | 热点采集源配置（RSS/RSSHub、Telegram 频道、小红书 RSSHub 等） |
| `ghostops_materials` | `id`, `source_platform`, `source_url`, `fingerprint` (UNIQUE), `raw_text`, `media_urls`, `heat_score`, `status` | 归一化素材池，`status`: `pending` / `remixed` / `ignored` |
| `ghostops_style_profiles` | `id`, `slug` (UNIQUE), `name`, `target_platform`, `system_prompt`, `forbidden_tags`, `is_active` | 多平台 AI 风格模板 |
| `ghostops_channel_accounts` | `id`, `name`, `platform`, `handle`, `run_mode`, `daily_quota`, `active_window_start`, `active_window_end`, `min_interval_minutes`, `jitter_minutes`, `enabled` | 目标运营账号与随机调度策略 |
| `ghostops_post_drafts` | `id`, `material_id`, `channel_id`, `style_id`, `main_text`, `first_comment_cta`, `media_strategy`, `media_paths`, `risk_level`, `risk_reason`, `cli_provider`, `status`, `scheduled_at`, `published_at`, `external_post_id` | 重组草稿与全生命周期状态（`draft` / `pending_review` / `approved` / `scheduled` / `published` / `rejected` / `failed`） |
| `ghostops_run_logs` | `id`, `action`, `status`, `target_type`, `target_id`, `detail_json`, `created_at` | 采集、重组、审批、排期、发布的审计与排障日志 |

## 3. 核心模块实现

### 3.1 AI CLI 重组引擎 (`server/apps/ghostops/remix.py`)

通过子进程调用本机已登录的无头 AI CLI，并支持离线 `mock` 调试：

- `claude`：`claude -p <prompt> --output-format text`
- `codex`：`codex exec <prompt>`
- `gemini`：`gemini -p <prompt>`
- `mock`：无外部 CLI 或单测时返回确定性结构化草稿

所有输出统一做 JSON 提取、禁用 `#Hashtag` 清理与高风险关键词扫描，命中高风险自动标为 `high` 并强制转入人工审阅。

### 3.2 随机排期算法 (`server/apps/ghostops/scheduler.py`)

为目标渠道计算下一个安全发布时间 `next_slot`：

1. 检查当日已占用的排期/已发布数量：达到 `daily_quota` 则顺延次日 `active_window_start`。
2. 在活跃时间窗内取起点：`max(window_start, now + jitter, last_slot + min_interval_minutes + jitter)`。
3. 若超出当日 `active_window_end`，顺延次日。
4. 避开整分零秒（`:00`），降低机械化特征。

### 3.3 采集、媒体、审批与发布

- **Collectors (`collectors.py`)**：内置标准库 RSS/Atom 解析器（兼容 RSSHub）、可选 `Telethon` Telegram 频道热度采集器；小红书默认走 `configJson.rssUrl` 或手动/Bot 投喂。
- **Media (`media.py`)**：可选 `Pillow` 去 EXIF 重压缩；`ffmpeg` 清除元数据重编码与关键帧提取。
- **Telegram Bot (`tg_bot.py`)**：纯标准库 HTTP 实现，支持 HTML 转义后的审批卡片（`通过并排期` / `换一版` / `驳回`）以及接收转发消息/链接直接入池。
- **Publishers (`publishers.py`)**：默认 `dry_run` 安全演练；`mode="live"` 支持 X API v2 发帖，并通过 `wait_for_cta` 区分 HTTP 非阻塞返回与后台 `daemon` 延迟 20–90 秒自动发首评 CTA。

## 4. 安全与风控设计

- 敏感凭据（Telegram API Hash、Bot Token、X OAuth2 Token）全部通过 `server/.env` 注入，不入库、不硬编码。
- 默认 `Publisher` 为 `dry_run` 模式，默认 `run_mode` 为 `approve`。
- HTTP 请求路径绝不阻塞等待首评延迟，延迟跟评仅在后台 `daemon` / CLI 调度中执行。
