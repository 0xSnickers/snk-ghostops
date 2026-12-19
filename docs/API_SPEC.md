# GhostOps API 接口规范

所有接口遵循模板 `server/docs/API_CONTRACT.md` 约定：

- 业务前缀：`/api/v1/ghostops`
- 鉴权方式：生产环境使用 `Authorization: Bearer <accessToken>`（本地 UI 验证阶段暂为 `AllowAny`）
- 成功响应：`{ "code": 0, "message": "success", "data": ... }`
- 错误响应：`{ "code": "<ERROR_CODE>", "message": "...", "data": null }`
- 字段命名：统一 `camelCase`

## 1. 概览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/ghostops/overview` | 获取待处理素材、待审草稿、已排期、已发布、启用渠道与采集源汇总计数 |

## 2. 采集源管理

| 方法 | 路径 | 请求体 / 查询参数 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/ghostops/sources` | 无 | 获取采集源列表 |
| POST | `/api/v1/ghostops/sources` | `{ name, platform, sourceType?, identifier, enabled?, configJson? }` | 新增采集源（`configJson` 支持 `keywords`、`excludeKeywords`、`minHeatScore`、`rssUrl`） |
| PATCH | `/api/v1/ghostops/sources/:id` | `{ name?, platform?, sourceType?, identifier?, enabled?, configJson? }` | 编辑采集源配置或切换启停状态 |
| POST | `/api/v1/ghostops/sources/:id/collect` | 无 | 触发指定采集源拉取并按 SHA-256 指纹去重入池 |

## 3. 素材池管理

| 方法 | 路径 | 请求体 / 查询参数 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/ghostops/materials` | `?status=&platform=&page=1&limit=20` | 分页获取素材池（按热度与创建时间倒序） |
| POST | `/api/v1/ghostops/materials` | `{ sourcePlatform, sourceUrl?, rawText, mediaUrls?, heatScore? }` | 手动投喂素材（自动指纹去重，重复返回 `409`） |
| PATCH | `/api/v1/ghostops/materials/:id` | `{ sourcePlatform?, sourceUrl?, rawText?, mediaUrls?, heatScore?, status? }` | 编辑素材内容、热度或状态（关键字段变更时自动重算指纹并防重） |
| POST | `/api/v1/ghostops/materials/:id/remix` | `{ channelId, styleId?, cliProvider? }` | 调用 AI CLI 将素材重组为草稿 |

## 4. 风格模板与目标渠道

| 方法 | 路径 | 请求体 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/ghostops/styles` | 无 | 获取风格模板列表 |
| POST | `/api/v1/ghostops/styles` | `{ slug, name, targetPlatform?, systemPrompt, forbiddenTags?, isActive? }` | 创建风格模板 |
| PATCH | `/api/v1/ghostops/styles/:id` | `{ name?, targetPlatform?, systemPrompt?, forbiddenTags?, isActive? }` | 编辑风格模板 |
| GET | `/api/v1/ghostops/channels` | 无 | 获取目标社媒渠道账号 |
| POST | `/api/v1/ghostops/channels` | `{ name, platform?, handle, runMode?, dailyQuota?, activeWindowStart?, activeWindowEnd?, minIntervalMinutes?, jitterMinutes?, enabled? }` | 创建渠道账号 |
| PATCH | `/api/v1/ghostops/channels/:id` | `{ name?, platform?, handle?, runMode?, dailyQuota?, activeWindowStart?, activeWindowEnd?, minIntervalMinutes?, jitterMinutes?, enabled? }` | 编辑渠道账号与调度策略 |

## 5. 草稿审核、排期与运行日志

| 方法 | 路径 | 请求体 / 查询参数 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/ghostops/drafts` | `?status=&channelId=&page=1&limit=20` | 分页获取草稿与排期队列 |
| PATCH | `/api/v1/ghostops/drafts/:id` | `{ mainText?, firstCommentCta? }` | 编辑草稿正文或首评（已发布/已驳回不可编辑） |
| POST | `/api/v1/ghostops/drafts/:id/approve` | `{ schedule?: true }` | 审核通过并可选自动分配随机时间槽 |
| POST | `/api/v1/ghostops/drafts/:id/reject` | 无 | 驳回/丢弃草稿 |
| POST | `/api/v1/ghostops/drafts/:id/reremix` | `{ cliProvider?: "mock" \| "claude" \| "codex" \| "gemini" }` | 换一版重写草稿并重置为待审核 |
| POST | `/api/v1/ghostops/drafts/:id/publish` | `{ mode?: "dry_run" }` | 触发单条发布（Web API 默认限制 `dry_run`） |
| POST | `/api/v1/ghostops/scheduler/run-due` | 无 | 触发到期排期任务执行（`dry_run`） |
| GET | `/api/v1/ghostops/logs` | `?page=1&limit=20` | 分页查看运行日志 |

## 6. 业务错误码

| HTTP | code | 中文文案 | 英文文案 |
| --- | --- | --- | --- |
| 404 | `GHOSTOPS_RESOURCE_NOT_FOUND` | 运营资源不存在 | GhostOps resource not found |
| 409 | `DUPLICATE_MATERIAL` | 该素材已存在 | Duplicate material already ingested |
| 400 | `INVALID_STATE_TRANSITION` | 当前状态不允许此操作 | Operation not allowed in current status |
| 502 | `AI_CLI_FAILED` | AI CLI 执行失败 | AI CLI execution failed |
| 502 | `COLLECTOR_FAILED` | 热点采集器执行失败 | Collector execution failed |
