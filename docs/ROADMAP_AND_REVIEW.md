# 全项目代码 Review 报告与下一步开发计划

## 1. 整体评估

当前 `snk-ghostops` 已完成从采集、AI CLI 重组、风险分级、防检测排期、Telegram Bot 遥控到中文可视化控制台的端到端 MVP 闭环，后端代码结构清晰（`models / serializers / services / collectors / remix / scheduler / publishers / tg_bot / media` 职责分离明确），并通过 `ruff` 规范检查。

但在全量代码 Review 中，发现了若干需要在下一阶段优先解决的安全、逻辑与可维护性问题，以及部分尚未闭环的功能点。

## 2. 本轮 Review 已顺手修复的问题

| 问题 | 位置 | 修复方式 |
| --- | --- | --- |
| 采集源/素材/风格模板缺少编辑接口 | `server/apps/ghostops/{serializers,services,views,urls}.py` | 补齐 `PATCH /sources/:id`、`PATCH /materials/:id`、`PATCH /styles/:id`，并扩展 `channels/:id` 支持修改 `platform` |
| 前端仅草稿支持行内编辑 | `web/src/pages/GhostOpsPage.tsx`、`ghostopsApi.ts` | 为素材池、渠道管理、采集源全部补齐行内编辑卡片与动态提示词 |
| Telegram 多关键词搜索配额截断 Bug | `server/apps/ghostops/collectors.py` | 原先按总条数 `len(collected) >= limit` 提前跳出导致后续关键词被跳过，已改为逐词均衡配额 |
| `DraftReremixView` 未校验 `cliProvider` | `server/apps/ghostops/views.py` | 新增 `ReremixDraftSerializer` 严格校验引擎枚举 |
| `daemon` 单个采集源失败导致整轮循环中断 | `server/apps/ghostops/management/commands/ghostops.py` | 改为逐采集源 `try/except` 隔离，单源报错不影响其他源与后续发布 |
| 前端函数名混用中文 (`handle驳回`) | `web/src/pages/GhostOpsPage.tsx` | 统一重命名为 `handleReject` |

## 3. 待修复问题清单（按优先级）

### P0（上线前必须解决）

| 编号 | 模块 | 位置 | 问题描述与建议 |
| --- | --- | --- | --- |
| P0-1 | 鉴权安全 | `server/apps/ghostops/views.py`、`web/src/app/router.tsx` | 当前全部 GhostOps API 临时设为 `AllowAny`，前端 `/` 与 `/ghostops` 跳过了 `<RequireAuth />`。上线前必须恢复 `IsAuthenticated` 与登录守卫 |
| P0-2 | TG Bot 重复推送 | `server/apps/ghostops/models.py`、`services.py` | `PostDraft` 缺少 `notified_at` 字段，`daemon` 每轮循环都会把同一批 `pending_review` 草稿重复推送到 Telegram。需新增字段与迁移，仅推送 `notified_at__isnull=True` 的草稿，并在 `reremix` 时重置为 `None` |

### P1（显著影响可用性与数据准确性）

| 编号 | 模块 | 位置 | 问题描述与建议 |
| --- | --- | --- | --- |
| P1-1 | 草稿筛选与分页错位 | `web/src/pages/GhostOpsPage.tsx` | `draftTab` 目前仅对当前页 12 条数据做前端过滤，未向后端传 `status` 参数，超过 1 页时总数和分页器会不准确。应改为切换 Tab 时重置 `draftsPage=1` 并调用 `listDrafts(page, limit, draftTab)` |
| P1-2 | 日期区间筛选未生效 | `web/src/pages/GhostOpsPage.tsx` | 顶部 `dateFrom` / `dateTo` 状态仅展示未参与任何过滤。建议在后端 `/drafts`、`/materials`、`/logs` 支持 `dateFrom` / `dateTo` 查询参数，或先在前端按日期范围生效 |
| P1-3 | 排期时区日期边界 | `server/apps/ghostops/scheduler.py` | `window_start_dt.date() == slot.date()` 未先将 `slot` 转换到 `now.tzinfo`，跨时区部署时每日配额统计可能跨天偏移。应统一执行 `slot.astimezone(now.tzinfo).date()` |
| P1-4 | 缺少删除与自定义新增渠道 | `server/apps/ghostops/views.py`、`GhostOpsPage.tsx` | 渠道管理在非空状态下无法新增第二个自定义渠道；各列表目前不支持删除/归档（`DELETE` 接口）。需补齐自定义「新增渠道」抽屉及二次确认删除 |
| P1-5 | 风格模板无前端管理界面 | `web/src/pages/GhostOpsPage.tsx` | 后端已有 `GET/POST/PATCH /styles`，但控制台侧边栏尚无「风格模板」入口，用户无法在页面定制 Prompt 与禁用标签规则 |

### P2（架构可维护性与长期演进）

| 编号 | 模块 | 位置 | 问题描述与建议 |
| --- | --- | --- | --- |
| P2-1 | 前端单文件过大 | `web/src/pages/GhostOpsPage.tsx`（约 2100 行） | 7 个视图、全部表单与状态集中在单个文件，维护成本高。建议拆分为 `features/ghostops/components/`（`DraftsPanel`、`MaterialsPanel`、`ChannelsPanel`、`SourcesPanel`、`LogsPanel`、`GuidePanel`、`OverviewPanel`）与自定义 Hook `useGhostOpsData` |
| P2-2 | 媒体管线未串联主流程 | `server/apps/ghostops/media.py`、`services.py` | `Pillow` 去 EXIF 与 `FFmpeg` 转码/抽帧函数已实现但尚未接入 `remix_material_to_draft`（多模态关键帧）与 `publish_single_draft`（洗稿后上传） |
| P2-3 | 前端与契约测试覆盖不足 | `web/tests/`、`server/tests/test_ghostops.py` | 缺少前端组件单测及 `collect_source_into_pool`、`reremix_draft`、`run_due_scheduled` 的异常路径覆盖 |
| P2-4 | 真实发布熔断与告警 | `server/apps/ghostops/publishers.py`、`services.py` | 缺少渠道连续失败计数与自动熔断暂停机制；`RunDueSchedulerView` 若未来开放 `live` 模式需确保不在 HTTP 线程中 `time.sleep` |

## 4. 下一步开发计划

```mermaid
flowchart LR
  M1["Milestone 1<br/>安全与体验闭环 (P0 + P1)"] --> M2["Milestone 2<br/>前端模块化与风格模板管理"]
  M2 --> M3["Milestone 3<br/>媒体洗稿串联与多平台发布"]
  M3 --> M4["Milestone 4<br/>数据回流与运营飞轮"]
```

### Milestone 1：安全加固与核心体验闭环（优先执行）

1. **恢复生产鉴权**：按环境变量或正式开关恢复后端 `IsAuthenticated` 与前端 `<RequireAuth />` 登录守卫。
2. **修复 TG 重复推送**：为 `PostDraft` 增加 `notified_at` 字段与数据库迁移，避免 `daemon` 重复发审批卡片。
3. **打通筛选与分页**：草稿 Tab 改为服务端 `status` 查询；让顶部日期区间选择器真实生效；修复 `scheduler.py` 跨时区日期判断。
4. **补齐完整 CRUD**：新增「添加渠道」表单，为采集源、素材、渠道、草稿补齐安全删除（带确认提示）能力。

### Milestone 2：前端拆分与风格模板可视化

1. 将 `GhostOpsPage.tsx` 拆分为按功能模块划分的子组件与数据 Hook，降低单文件复杂度。
2. 新增侧边栏「风格模板」页面，支持可视化查看、创建与编辑 `StyleProfile`（系统 Prompt、目标平台、是否禁用 `#Hashtag`），并在重组时支持自选风格模板。
3. 补齐前后端核心路径单元测试（覆盖编辑、删除、筛选、异常回退）。

### Milestone 3：媒体洗稿串联与多平台扩展

1. 将 `media.py` 串联进素材重组与发布管线：图片自动去 EXIF 轻裁剪、视频提取关键帧喂给多模态 CLI 并完成去元数据重编码。
2. 扩展 X API 媒体上传与小红书 / Telegram 频道真实发布适配器，支持「一料多发」（同一高热素材一键生成多平台差异化草稿）。
3. 实现渠道连续失败熔断机制，并在触发熔断时通过 Telegram Bot 推送告警。

### Milestone 4：互动数据回流与风格进化

1. 定时拉取已发布帖子的曝光、点赞、转发、收藏与评论数，沉淀到独立指标表。
2. 在「数据总览」展示高表现内容排行，并将高互动样本自动沉淀为 `StyleProfile` 的 Few-Shot 示例，持续提升后续生成质量。
