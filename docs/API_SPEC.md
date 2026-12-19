# GhostOps API 接口规范

所有接口遵循模板 `server/docs/API_CONTRACT.md` 约定：

- 业务前缀：`/api/v1/ghostops`
- 鉴权方式：`Authorization: Bearer <accessToken>`
- 成功响应：`{ "code": 0, "message": "success", "data": ... }`
- 错误响应：`{ "code": "<ERROR_CODE>", "message": "...", "data": null }`
- 字段命名：统一 `camelCase`

## 1. 概览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/ghostops/overview` | 获取素材、待审、已排期、已发布及活跃渠道汇总计数 |

## 2. 采集源与素材池

| 方法 | 路径 | 请求体 / 查询参数 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/ghostops/sources` | 无 | 获取采集源列表 |
| POST | `/api/v1/ghostops/sources` | `{ name, platform, sourceType, identifier, enabled?, configJson? }` | 新增采集源 |
| POST | `/api/v1/ghostops/sources/:id/collect` | 无 | 触发指定采集源拉取并自动指纹去重入池 |
| GET | `/api/v1/ghostops/materials` | `?status=&platform=&page=1&limit=20` | 分页获取素材池 |
| POST | `/api/v1/ghostops/materials` | `{ sourcePlatform, sourceUrl?, rawText, mediaUrls?, heatScore? }` | 手动投喂素材（自动指纹去重） |
| POST | `/api/v1/ghostops/materials/:id/remix` | `{ channelId, styleId?, cliProvider? }` | 调用 AI CLI 将素材重组为草稿 |

## 3. 风格模板与目标渠道

| 方法 | 路径 | 请求体 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/ghostops/styles` | 无 | 获取风格模板列表 |
| POST | `/api/v1/ghostops/styles` | `{ slug, name, targetPlatform, systemPrompt, forbiddenTags? }` | 创建风格模板 |
| GET | `/api/v1/ghostops/channels` | 无 | 获取目标社媒渠道账号 |
| POST | `/api/v1/ghostops/channels` | `{ name, platform, handle, runMode?, dailyQuota?, activeWindowStart?, activeWindowEnd?, minIntervalMinutes?, jitterMinutes? }` | 创建渠道账号 |
| PATCH | `/api/v1/ghostops/channels/:id` | 上述可选字段 | 更新渠道调度策略与运行模式 |

## 4. 草稿审核、排期与日志

| 方法 | 路径 | 请求体 / 查询参数 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/ghostops/drafts` | `?status=&channelId=&page=1&limit=20` | 分页获取草稿与排期队列 |
| PATCH | `/api/v1/ghostops/drafts/:id` | `{ mainText?, firstCommentCta? }` | 编辑草稿正文或首评 |
| POST | `/api/v1/ghostops/drafts/:id/approve` | `{ schedule?: true }` | 审核通过并可选自动分配随机时间槽 |
| POST | `/api/v1/ghostops/drafts/:id/reject` | 无 | 驳回/丢弃草稿 |
| POST | `/api/v1/ghostops/drafts/:id/reremix` | `{ cliProvider? }` | 换一版重写草稿并重置为待审核 |
| POST | `/api/v1/ghostops/drafts/:id/publish` | `{ mode?: "dry_run" }` | 触发单条发布（默认 `dry_run`） |
| POST | `/api/v1/ghostops/scheduler/run-due` | 无 | 触发到期排期任务执行 |
| GET | `/api/v1/ghostops/logs` | `?page=1&limit=20` | 分页查看运行日志 |

## 5. 新增错误码

| HTTP | code | 中文文案 | 英文文案 |
| --- | --- | --- | --- |
| 404 | `GHOSTOPS_RESOURCE_NOT_FOUND` | 运营资源不存在 | GhostOps resource not found |
| 409 | `DUPLICATE_MATERIAL` | 该素材已存在 | Duplicate material already ingested |
| 400 | `INVALID_STATE_TRANSITION` | 当前状态不允许此操作 | Operation not allowed in current status |
| 502 | `AI_CLI_FAILED` | AI CLI 执行失败 | AI CLI execution failed |
| 502 | `COLLECTOR_FAILED` | 热点采集器执行失败 | Collector execution failed |
