# snk-ghostops 产品需求文档 (PRD)

## 1. 产品背景与定位

**snk-ghostops** 是一套面向个人创作者与独立开发者的 **AI CLI 驱动全平台社媒运营引擎**。它通过统一的数据流水线完成多平台热点采集、素材去重、AI CLI 风格化重组、图文/视频二次加工、人工审批或自动排期，并在随机时间窗内分发到 X、小红书、Telegram 等社交渠道。

核心设计原则：

- **CLI 优先，控制台辅助**：核心能力可完全通过命令行与后台守护进程运行，直接复用本机已登录的 AI CLI（如 `claude`、`codex`、`gemini`）；同时提供 React Web 控制台和 Telegram Bot 手机审批入口。
- **多平台插件化**：以 X 为首个 MVP 落地渠道，底层抽象 `Collector`、`RemixProvider`、`MediaProcessor`、`Publisher` 四类接口，后续可无缝扩展小红书、Telegram 频道、Reddit、Threads 等平台。
- **活人感优先，拒绝低质搬运**：不直接转发原文原图，强制经由个人风格配置重组、去 EXIF / 轻度裁剪 / 视频关键帧理解，并自动生成评论区互动钩子。
- **安全可控的三档模式**：默认 `approve`（人工审批后排期），高风险或未经证实的内容自动降级为待审状态，避免封号与 Community Notes 风险。

## 2. 目标与非目标

| 维度 | 说明 |
| --- | --- |
| MVP 目标 | 跑通 Telegram 热点采集与链接投喂 → AI CLI 结构化重组 → 审批队列 → 随机时间窗排期 → X 渠道发布与首评跟评的完整闭环 |
| 中期目标 | 接入小红书低频采集与多平台差异化改写、FFmpeg 视频洗稿流水线、Telegram Bot 卡片审批、多账号配额隔离 |
| 长期目标 | 拉取各平台互动数据（曝光、点赞、收藏、回复率）反哺选题打分与风格 Prompt，形成持续进化的运营飞轮 |
| 非目标 | 不做群控矩阵养号工具；不硬刚强反爬平台的高频爬虫；不提供绕过平台风控的违规功能 |

## 3. 核心业务流程

```mermaid
flowchart LR
  A["多源采集<br/>Telegram / 小红书 / 链接投喂"] --> B["素材池与去重<br/>指纹哈希 + 热度评分"]
  B --> C["AI CLI 重组引擎<br/>Claude / Codex / Gemini CLI"]
  B --> D["媒体洗稿管线<br/>FFmpeg / Pillow"]
  C --> E["草稿与风控分级<br/>low / medium / high"]
  D --> E
  E --> F{"运行模式"}
  F -->|"draft"| G["本地草稿箱"]
  F -->|"approve"| H["人工审核 / TG Bot 卡片"]
  F -->|"auto (low)"| I["随机排期队列"]
  H -->|"通过"| I
  I --> J["渠道发布器<br/>主帖 + 延迟首评 CTA"]
  J --> K["数据回流与风格进化"]
```

```mermaid
sequenceDiagram
  participant S as "采集器 (Collector)"
  participant DB as "素材与队列库"
  participant AI as "AI CLI 引擎"
  participant TG as "审批入口 (Web / TG Bot)"
  participant SCH as "随机调度器"
  participant PUB as "渠道发布器"

  S->>DB: 写入归一化素材并按指纹去重
  AI->>DB: 拉取高热度 pending 素材
  AI->>AI: 调用本地 CLI 生成结构化 JSON
  AI->>DB: 落盘 PostDraft 与风险等级
  alt "运行模式为 approve 或高风险"
    TG->>DB: 拉取待审草稿
    TG->>DB: 人工点击通过/换一版/丢弃
  end
  SCH->>DB: 为 approved 草稿分配带抖动的随机时间槽
  SCH->>PUB: 到点触发主帖发布
  PUB->>PUB: 延迟 20-90s 自动发出首评 CTA
  PUB->>DB: 记录 RunLog 与外部帖子 ID
```

## 4. 功能需求

### 4.1 多源采集（Collector）

- **Telegram 频道采集**：按配置监听指定公开/已加入频道，读取消息文本、媒体附件、转发数、浏览量与表情数，计算热度分 `heat_score`。
- **小红书采集与投喂**：支持通过 API / CLI / TG Bot 手动投喂笔记链接；预留 RSSHub 订阅与低频 Playwright 持久化 Cookie 抓取适配器，避免高频触发风控。
- **可扩展源**：统一输出 `NormalizedMaterial` 结构，后续可挂载 Hacker News、GitHub Trending、Reddit 等来源。
- **去重机制**：基于来源 URL 规范化 + 文本规范化 SHA-256 指纹（后续升级 SimHash / 向量相似度）去重，确保同一热点不重复入池。

### 4.2 AI CLI 重组引擎（RemixProvider）

- 支持配置多个本地无头 AI CLI 提供商：`claude`（`claude -p`）、`codex`（`codex exec`）、`gemini`（`gemini -p`），并内置 `mock` 提供商用于离线测试与演示。
- 支持 **多平台风格模板（StyleProfile）**：
  - X 互动模式：短句换行、口语化活人感、轻度港式幽默、禁用 `#Hashtag`、自动附带低门槛首评提问。
  - X 理性拆解模式：适合严肃议题，突出事实反差与开放讨论。
  - 小红书图文模式：标题钩子、分段要点、实用总结。
- 强制返回符合 Schema 校验的 JSON：`mainText`、`firstCommentCta`、`mediaStrategy`、`riskLevel`、`riskReason`、`topicTags`。
- 事实与风险校验：遇到未验证名人名言、时事敏感词、金融收益承诺时，自动将 `riskLevel` 标记为 `high` 并强制进入人工审批。

### 4.3 媒体洗稿管线（MediaProcessor）

- **图片处理（Pillow）**：剥离 EXIF 元数据、轻度裁剪与尺寸适配（如 X 16:9 / 1:1）、可选水印检测标记。
- **视频处理（FFmpeg）**：重编码以更新文件哈希、裁剪头尾静音片段、适配目标平台比例，并抽取 2-3 张关键帧供多模态 CLI 理解画面后再写文案。

### 4.4 三档运行模式与审批流

- `draft`：仅生成草稿，不进入自动排期。
- `approve`（默认）：在 Web 控制台或 Telegram Bot 展示图文/视频预览，支持「通过排期」「换一版重写」「编辑正文」「丢弃」。
- `auto`：仅对 `riskLevel == "low"` 且来源在白名单内的草稿自动分配随机时间槽；`medium` / `high` 一律拦截回 `approve`。

### 4.5 随机定时与分发调度（Scheduler & Publisher）

- 每个渠道账号独立配置：
  - `activeWindowStart` / `activeWindowEnd`（如 `09:30` - `23:30`）
  - `dailyQuota`（每日最大发布条数，如 `4`）
  - `minIntervalMinutes`（相邻两条最小间隔，如 `90` 分钟）
  - `jitterMinutes`（随机抖动幅度，避免整点发送）
- **延迟首评 CTA**：主帖发布成功后，随机延迟 `20-90` 秒自动在评论区发出 `firstCommentCta`，不污染主文案。
- **幂等与熔断**：每次发布写入 `RunLog`，连续失败达到阈值自动暂停该渠道并告警。

### 4.6 控制台（React + Vite）

基于模板前端提供统一运维控制台：

- 概览指标卡片：待处理素材数、待审批草稿数、已排期数、已发布数。
- **素材池**：支持手动投喂链接/文本素材、查看热度分与状态、一键触发 AI CLI 重组。
- **草稿审阅与排期**：预览重组后的主帖与首评 CTA、查看风险等级、一键通过并生成随机发布时间、驳回或立即触发模拟发布。
- **渠道与风格配置**：管理多平台账号（X、小红书、Telegram 等）、活跃时段、每日配额、最小间隔、运行模式及 AI 风格模板。
- **运行日志**：审计采集、重组、排期、发布的执行状态与错误信息。

## 5. 分阶段路线图

| 阶段 | 状态 | 交付内容 |
| --- | --- | --- |
| Phase 1：骨架与闭环 | 已完成 | `snk-ghostops` 模板工程、`docs/` 完整文档、6 张核心数据表、AI CLI 重组与风控扫描、随机排期算法、CLI 管理命令、根目录 `concurrently` 一键启动 |
| Phase 2：采集、媒体与遥控 | 已完成核心能力 | RSS/Atom 与 `Telethon` 采集器、小红书 RSSHub 适配、`ffmpeg` + `Pillow` 媒体管线、Telegram Bot 双向审批卡片（通过/换一版/驳回 + 转发链接入池）、X API v2 发布与延迟首评、`daemon` 常驻循环、全功能皇家蓝 React 控制台 |
| Phase 3：全平台与飞轮 | 规划中 | X/小红书 Playwright 持久化发布通道与图片/视频上传、一料多发、熔断告警、互动指标回流表与高表现样本反哺 `StyleProfile` |
