"""Core business logic orchestration for GhostOps."""

import uuid
from datetime import timedelta

from django.utils import timezone

from apps.core.exceptions import AppError

from . import tg_bot
from .collectors import collect_from_source
from .models import (
    ChannelAccount,
    Material,
    PostDraft,
    RunLog,
    SourceConfig,
    StyleProfile,
    compute_material_fingerprint,
)
from .publishers import publish_draft as run_publisher
from .remix import remix_material as run_remix
from .scheduler import compute_next_slot


def _log(
    action: str,
    status: str = "ok",
    target_type: str = "",
    target_id: str = "",
    detail: dict | None = None,
):
    return RunLog.objects.create(
        action=action,
        status=status,
        target_type=target_type,
        target_id=str(target_id) if target_id else "",
        detail_json=detail or {},
    )


def get_overview() -> dict:
    return {
        "materialsPending": Material.objects.filter(status="pending").count(),
        "draftsPendingReview": PostDraft.objects.filter(status="pending_review").count(),
        "draftsScheduled": PostDraft.objects.filter(status="scheduled").count(),
        "draftsPublished": PostDraft.objects.filter(status="published").count(),
        "channelsActive": ChannelAccount.objects.filter(enabled=True).count(),
        "sourcesActive": SourceConfig.objects.filter(enabled=True).count(),
    }


def list_sources() -> list[SourceConfig]:
    return list(SourceConfig.objects.all())


def create_source(data: dict) -> SourceConfig:
    source = SourceConfig.objects.create(
        name=data["name"],
        platform=data["platform"],
        source_type=data.get("sourceType", "channel"),
        identifier=data["identifier"],
        enabled=data.get("enabled", True),
        config_json=data.get("configJson", {}),
    )
    _log(
        "source.create",
        target_type="source",
        target_id=source.id,
        detail={"platform": source.platform},
    )
    return source


def update_source(source_id: uuid.UUID, changes: dict) -> SourceConfig:
    source = SourceConfig.objects.filter(id=source_id).first()
    if source is None:
        raise AppError.not_found("GHOSTOPS_RESOURCE_NOT_FOUND", "Source config not found")
    field_map = {
        "name": "name",
        "platform": "platform",
        "sourceType": "source_type",
        "identifier": "identifier",
        "enabled": "enabled",
        "configJson": "config_json",
    }
    for api_key, model_key in field_map.items():
        if api_key in changes:
            setattr(source, model_key, changes[api_key])
    source.save()
    _log(
        "source.update",
        target_type="source",
        target_id=source.id,
        detail={"platform": source.platform, "enabled": source.enabled},
    )
    return source


def list_materials(
    page: int, limit: int, status: str = "", platform: str = ""
) -> tuple[list[Material], int]:
    qs = Material.objects.all()
    if status:
        qs = qs.filter(status=status)
    if platform:
        qs = qs.filter(source_platform=platform)
    total = qs.count()
    offset = (page - 1) * limit
    return list(qs[offset : offset + limit]), total


def create_material(data: dict) -> Material:
    platform = data["sourcePlatform"]
    url = data.get("sourceUrl", "")
    raw_text = data["rawText"]
    fingerprint = compute_material_fingerprint(platform, url, raw_text)
    if Material.objects.filter(fingerprint=fingerprint).exists():
        raise AppError.conflict("DUPLICATE_MATERIAL", "Duplicate material already ingested")
    material = Material.objects.create(
        source_platform=platform,
        source_url=url,
        fingerprint=fingerprint,
        raw_text=raw_text,
        media_urls=data.get("mediaUrls", []),
        heat_score=data.get("heatScore", 0.0),
    )
    _log(
        "material.ingest",
        target_type="material",
        target_id=material.id,
        detail={"platform": platform},
    )
    return material


def update_material(material_id: uuid.UUID, changes: dict) -> Material:
    material = Material.objects.filter(id=material_id).first()
    if material is None:
        raise AppError.not_found("GHOSTOPS_RESOURCE_NOT_FOUND", "Material not found")
    next_platform = changes.get("sourcePlatform", material.source_platform)
    next_url = changes.get("sourceUrl", material.source_url)
    next_text = changes.get("rawText", material.raw_text)
    next_fp = compute_material_fingerprint(next_platform, next_url, next_text)
    if next_fp != material.fingerprint:
        if Material.objects.filter(fingerprint=next_fp).exclude(id=material.id).exists():
            raise AppError.conflict("DUPLICATE_MATERIAL", "Duplicate material already ingested")
        material.fingerprint = next_fp
    field_map = {
        "sourcePlatform": "source_platform",
        "sourceUrl": "source_url",
        "rawText": "raw_text",
        "mediaUrls": "media_urls",
        "heatScore": "heat_score",
        "status": "status",
    }
    for api_key, model_key in field_map.items():
        if api_key in changes:
            setattr(material, model_key, changes[api_key])
    material.save()
    _log(
        "material.update",
        target_type="material",
        target_id=material.id,
        detail={"platform": material.source_platform, "status": material.status},
    )
    return material


def list_styles() -> list[StyleProfile]:
    return list(StyleProfile.objects.all())


def create_style(data: dict) -> StyleProfile:
    style = StyleProfile.objects.create(
        slug=data["slug"],
        name=data["name"],
        target_platform=data.get("targetPlatform", "x"),
        system_prompt=data["systemPrompt"],
        forbidden_tags=data.get("forbiddenTags", True),
        is_active=data.get("isActive", True),
    )
    return style


def update_style(style_id: uuid.UUID, changes: dict) -> StyleProfile:
    style = StyleProfile.objects.filter(id=style_id).first()
    if style is None:
        raise AppError.not_found("GHOSTOPS_RESOURCE_NOT_FOUND", "Style profile not found")
    field_map = {
        "name": "name",
        "targetPlatform": "target_platform",
        "systemPrompt": "system_prompt",
        "forbiddenTags": "forbidden_tags",
        "isActive": "is_active",
    }
    for api_key, model_key in field_map.items():
        if api_key in changes:
            setattr(style, model_key, changes[api_key])
    style.save()
    return style


def list_channels() -> list[ChannelAccount]:
    return list(ChannelAccount.objects.all())


def create_channel(data: dict) -> ChannelAccount:
    channel = ChannelAccount.objects.create(
        name=data["name"],
        platform=data.get("platform", "x"),
        handle=data["handle"],
        run_mode=data.get("runMode", "approve"),
        daily_quota=data.get("dailyQuota", 4),
        active_window_start=data.get("activeWindowStart", "09:30"),
        active_window_end=data.get("activeWindowEnd", "23:30"),
        min_interval_minutes=data.get("minIntervalMinutes", 90),
        jitter_minutes=data.get("jitterMinutes", 25),
        enabled=data.get("enabled", True),
    )
    return channel


def update_channel(channel_id: uuid.UUID, changes: dict) -> ChannelAccount:
    channel = ChannelAccount.objects.filter(id=channel_id).first()
    if channel is None:
        raise AppError.not_found("GHOSTOPS_RESOURCE_NOT_FOUND", "Channel not found")
    field_map = {
        "name": "name",
        "platform": "platform",
        "handle": "handle",
        "runMode": "run_mode",
        "dailyQuota": "daily_quota",
        "activeWindowStart": "active_window_start",
        "activeWindowEnd": "active_window_end",
        "minIntervalMinutes": "min_interval_minutes",
        "jitterMinutes": "jitter_minutes",
        "enabled": "enabled",
    }
    for api_key, model_key in field_map.items():
        if api_key in changes:
            setattr(channel, model_key, changes[api_key])
    channel.save()
    return channel


def remix_material_to_draft(
    material_id: uuid.UUID,
    channel_id: uuid.UUID,
    style_id: uuid.UUID | None = None,
    cli_provider: str = "mock",
) -> PostDraft:
    material = Material.objects.filter(id=material_id).first()
    if material is None:
        raise AppError.not_found("GHOSTOPS_RESOURCE_NOT_FOUND", "Material not found")
    channel = ChannelAccount.objects.filter(id=channel_id).first()
    if channel is None:
        raise AppError.not_found("GHOSTOPS_RESOURCE_NOT_FOUND", "Channel not found")

    style = None
    if style_id:
        style = StyleProfile.objects.filter(id=style_id).first()
        if style is None:
            raise AppError.not_found("GHOSTOPS_RESOURCE_NOT_FOUND", "Style profile not found")
    else:
        style = StyleProfile.objects.filter(
            target_platform=channel.platform, is_active=True
        ).first()

    try:
        result = run_remix(
            raw_text=material.raw_text,
            platform=channel.platform,
            style_prompt=(
                style.system_prompt
                if style
                else "短句换行、自然活人感、有观点反差、结尾留轻量互动钩子。"
            ),
            forbidden_tags=style.forbidden_tags if style else (channel.platform == "x"),
            provider=cli_provider,
            has_media=bool(material.media_urls),
        )
    except Exception as exc:
        _log(
            "draft.remix",
            status="error",
            target_type="material",
            target_id=material.id,
            detail={"error": str(exc)},
        )
        raise AppError("AI_CLI_FAILED", f"AI CLI failed: {exc}", status=502) from exc

    status = "pending_review"
    scheduled_at = None
    if channel.run_mode == "draft":
        status = "draft"
    elif channel.run_mode == "auto" and result.risk_level == "low":
        scheduled_at = _allocate_slot(channel)
        status = "scheduled"

    draft = PostDraft.objects.create(
        material=material,
        channel=channel,
        style=style,
        main_text=result.main_text,
        first_comment_cta=result.first_comment_cta,
        media_strategy=result.media_strategy,
        media_paths=list(material.media_urls),
        topic_tags=result.topic_tags,
        risk_level=result.risk_level,
        risk_reason=result.risk_reason,
        cli_provider=result.provider,
        status=status,
        scheduled_at=scheduled_at,
    )
    material.status = "remixed"
    material.save(update_fields=["status", "updated_at"])
    _log(
        "draft.remix",
        target_type="draft",
        target_id=draft.id,
        detail={"provider": result.provider, "riskLevel": result.risk_level, "status": status},
    )
    return draft


def _allocate_slot(channel: ChannelAccount):
    existing = list(
        PostDraft.objects.filter(
            channel=channel,
            status__in=["scheduled", "published"],
            scheduled_at__isnull=False,
        ).values_list("scheduled_at", flat=True)
    )
    return compute_next_slot(
        now=timezone.now(),
        active_window_start=channel.active_window_start,
        active_window_end=channel.active_window_end,
        daily_quota=channel.daily_quota,
        min_interval_minutes=channel.min_interval_minutes,
        jitter_minutes=channel.jitter_minutes,
        existing_slots=existing,
    )


def list_drafts(
    page: int, limit: int, status: str = "", channel_id=None
) -> tuple[list[PostDraft], int]:
    qs = PostDraft.objects.select_related("channel")
    if status:
        qs = qs.filter(status=status)
    if channel_id:
        qs = qs.filter(channel_id=channel_id)
    total = qs.count()
    offset = (page - 1) * limit
    return list(qs[offset : offset + limit]), total


def update_draft(draft_id: uuid.UUID, changes: dict) -> PostDraft:
    draft = PostDraft.objects.select_related("channel").filter(id=draft_id).first()
    if draft is None:
        raise AppError.not_found("GHOSTOPS_RESOURCE_NOT_FOUND", "Draft not found")
    if draft.status in {"published", "rejected"}:
        raise AppError("INVALID_STATE_TRANSITION", "Cannot edit a published or rejected draft", 400)
    if "mainText" in changes:
        draft.main_text = changes["mainText"]
    if "firstCommentCta" in changes:
        draft.first_comment_cta = changes["firstCommentCta"]
    draft.save()
    return draft


def approve_draft(draft_id: uuid.UUID, schedule: bool = True) -> PostDraft:
    draft = PostDraft.objects.select_related("channel").filter(id=draft_id).first()
    if draft is None:
        raise AppError.not_found("GHOSTOPS_RESOURCE_NOT_FOUND", "Draft not found")
    if draft.status not in {"draft", "pending_review", "rejected", "approved"}:
        raise AppError("INVALID_STATE_TRANSITION", "Draft cannot be approved in current state", 400)

    if schedule:
        draft.scheduled_at = _allocate_slot(draft.channel)
        draft.status = "scheduled"
    else:
        draft.status = "approved"
    draft.save()
    _log(
        "draft.approve",
        target_type="draft",
        target_id=draft.id,
        detail={
            "status": draft.status,
            "scheduledAt": draft.scheduled_at.isoformat() if draft.scheduled_at else None,
        },
    )
    return draft


def reject_draft(draft_id: uuid.UUID) -> PostDraft:
    draft = PostDraft.objects.select_related("channel").filter(id=draft_id).first()
    if draft is None:
        raise AppError.not_found("GHOSTOPS_RESOURCE_NOT_FOUND", "Draft not found")
    if draft.status == "published":
        raise AppError("INVALID_STATE_TRANSITION", "Cannot reject a published draft", 400)
    draft.status = "rejected"
    draft.scheduled_at = None
    draft.save()
    _log("draft.reject", target_type="draft", target_id=draft.id)
    return draft


def publish_single_draft(
    draft_id: uuid.UUID, mode: str = "dry_run", wait_for_cta: bool = False
) -> PostDraft:
    draft = PostDraft.objects.select_related("channel").filter(id=draft_id).first()
    if draft is None:
        raise AppError.not_found("GHOSTOPS_RESOURCE_NOT_FOUND", "Draft not found")
    if draft.status == "published":
        raise AppError("INVALID_STATE_TRANSITION", "Draft is already published", 400)

    result = run_publisher(
        platform=draft.channel.platform,
        handle=draft.channel.handle,
        main_text=draft.main_text,
        first_comment_cta=draft.first_comment_cta,
        media_paths=draft.media_paths,
        mode=mode,
        wait_for_cta=wait_for_cta,
    )
    if result.success:
        draft.status = "published"
        draft.published_at = timezone.now()
        draft.external_post_id = result.external_post_id
        draft.save()
        _log(
            "draft.publish",
            target_type="draft",
            target_id=draft.id,
            detail={
                "mode": result.mode,
                "externalPostId": result.external_post_id,
                "detail": result.detail,
            },
        )
    else:
        draft.status = "failed"
        draft.save()
        _log(
            "draft.publish",
            status="error",
            target_type="draft",
            target_id=draft.id,
            detail={"detail": result.detail},
        )
    return draft


def run_due_scheduled(mode: str = "dry_run") -> list[PostDraft]:
    due = list(
        PostDraft.objects.select_related("channel").filter(
            status="scheduled",
            scheduled_at__lte=timezone.now(),
        )
    )
    published: list[PostDraft] = []
    for draft in due:
        published.append(publish_single_draft(draft.id, mode=mode, wait_for_cta=True))
    return published


def list_logs(page: int, limit: int) -> tuple[list[RunLog], int]:
    qs = RunLog.objects.all()
    total = qs.count()
    offset = (page - 1) * limit
    return list(qs[offset : offset + limit]), total


def seed_defaults() -> dict:
    """Create starter channels, styles, and source configs idempotently for local onboarding."""
    x_style, _ = StyleProfile.objects.get_or_create(
        slug="x-sharp-hk",
        defaults={
            "name": "X 互动活人感（默认）",
            "target_platform": "x",
            "system_prompt": (
                "短句换行、自然口语、带轻度港式幽默与反差观点，"
                "禁用 #Hashtag，结尾留低门槛首评提问。"
            ),
            "forbidden_tags": True,
        },
    )
    StyleProfile.objects.get_or_create(
        slug="x-rational",
        defaults={
            "name": "X 理性拆解",
            "target_platform": "x",
            "system_prompt": (
                "面向严肃或深度议题，用事实反差和结构化拆解推进，不煽情，结尾抛出开放式讨论问题。"
            ),
            "forbidden_tags": True,
        },
    )
    x_channel, _ = ChannelAccount.objects.get_or_create(
        platform="x",
        handle="@snk_ai_ops",
        defaults={
            "name": "X 主账号 · AI 热点观察",
            "run_mode": "approve",
            "daily_quota": 4,
            "active_window_start": "09:30",
            "active_window_end": "23:30",
            "min_interval_minutes": 90,
            "jitter_minutes": 25,
        },
    )
    x_secondary, _ = ChannelAccount.objects.get_or_create(
        platform="x",
        handle="@snk_dev_notes",
        defaults={
            "name": "X 副号 · 开源效率笔记",
            "run_mode": "draft",
            "daily_quota": 3,
            "active_window_start": "10:00",
            "active_window_end": "22:30",
            "min_interval_minutes": 120,
            "jitter_minutes": 20,
        },
    )

    tg_source, _ = SourceConfig.objects.get_or_create(
        platform="telegram",
        identifier="@ai_news_channel",
        defaults={
            "name": "Telegram · AI 热点快讯",
            "source_type": "channel",
            "enabled": True,
            "config_json": {
                "keywords": ["AI", "Agent", "开源"],
                "excludeKeywords": ["广告", "抽奖"],
                "minHeatScore": 50,
            },
        },
    )
    SourceConfig.objects.get_or_create(
        platform="rss",
        identifier="https://hnrss.org/frontpage",
        defaults={
            "name": "RSS · Hacker News 精选",
            "source_type": "feed",
            "enabled": True,
            "config_json": {
                "keywords": ["LLM", "Python", "CLI"],
                "excludeKeywords": ["Hiring"],
            },
        },
    )
    SourceConfig.objects.get_or_create(
        platform="xiaohongshu",
        identifier="https://rsshub.app/xiaohongshu/user/demo",
        defaults={
            "name": "小红书 · 效率工具观察",
            "source_type": "channel",
            "enabled": False,
            "config_json": {
                "rssUrl": "https://rsshub.app/xiaohongshu/user/demo",
                "keywords": ["AI工具", "工作流"],
                "excludeKeywords": ["团购", "广告"],
            },
        },
    )

    seeded_materials: list[Material] = []
    if Material.objects.count() == 0:
        demo_materials = [
            {
                "source_platform": "telegram",
                "source_url": "https://t.me/ai_news_channel/1042",
                "raw_text": (
                    "越来越多独立开发者改用本地 AI CLI（Claude Code / Codex / Gemini CLI）"
                    "串联日常内容运营，省掉高昂 API 账单的同时还能复用本地脚本和提示词库。"
                ),
                "heat_score": 92.5,
                "status": "remixed",
            },
            {
                "source_platform": "xiaohongshu",
                "source_url": "https://www.xiaohongshu.com/explore/demo001",
                "raw_text": (
                    "实测把每天刷到的 20 条行业资讯压缩成 3 条高互动短帖：去掉堆砌标签，"
                    "把结论放在第一行，评论区顺手抛一个低门槛选择题，互动率直接翻倍。"
                ),
                "heat_score": 86.0,
                "status": "remixed",
            },
            {
                "source_platform": "rss",
                "source_url": "https://news.ycombinator.com/item?id=demo9001",
                "raw_text": (
                    "开源项目发布轻量级定时调度器：支持活跃时间窗、随机分钟抖动和"
                    "防整点发布策略，避免自动化账号被平台识别为机械脚本。"
                ),
                "heat_score": 78.0,
                "status": "pending",
            },
            {
                "source_platform": "telegram",
                "source_url": "https://t.me/ai_news_channel/1058",
                "raw_text": (
                    "2026 年做内容矩阵的核心早就不是日更 50 条搬运，而是「筛选高热原素材"
                    " + 活人感口语重组 + 手机 Telegram 一键审稿把关」。"
                ),
                "heat_score": 81.5,
                "status": "pending",
            },
        ]
        for item in demo_materials:
            fp = compute_material_fingerprint(
                item["source_platform"], item["source_url"], item["raw_text"]
            )
            mat, _ = Material.objects.get_or_create(
                fingerprint=fp,
                defaults={
                    "source_platform": item["source_platform"],
                    "source_url": item["source_url"],
                    "raw_text": item["raw_text"],
                    "heat_score": item["heat_score"],
                    "status": item["status"],
                },
            )
            seeded_materials.append(mat)

    if PostDraft.objects.count() == 0:
        now = timezone.now()
        m0 = seeded_materials[0] if len(seeded_materials) > 0 else None
        m1 = seeded_materials[1] if len(seeded_materials) > 1 else None
        demo_drafts = [
            {
                "material": m0,
                "channel": x_channel,
                "main_text": (
                    "讲真，最近发现一个很省钱的玩法：\n\n"
                    "别再每个环节都堆高价 API 了，直接用本地 AI CLI 串采集、去重和重组，"
                    "把人留在最后一步点个通过就行。\n\n"
                    "自动化最怕的不是慢，是发出来一股机器味。"
                ),
                "first_comment_cta": "你们现在主力在用 Claude、Codex 还是 Gemini CLI？",
                "risk_level": "low",
                "status": "pending_review",
                "scheduled_at": None,
                "published_at": None,
                "external_post_id": "",
            },
            {
                "material": m1,
                "channel": x_channel,
                "main_text": (
                    "做 X 互动号最容易踩的坑，就是把小红书那套 #标签 整排搬过来。\n\n"
                    "把结论放第一句，正文不超过 3 段，首评留一个 3 秒能答的问题，"
                    "互动率反而比硬蹭热点稳得多。"
                ),
                "first_comment_cta": "你发帖习惯带标签还是干脆不带？",
                "risk_level": "low",
                "status": "scheduled",
                "scheduled_at": now + timedelta(hours=2, minutes=17),
                "published_at": None,
                "external_post_id": "",
            },
            {
                "material": m0,
                "channel": x_secondary,
                "main_text": (
                    "把定时发布避开整点、加上 15~25 分钟随机抖动，"
                    "看起来是小细节，但长期跑下来账号健康度差一大截。"
                ),
                "first_comment_cta": "有兴趣的话我把这套调度参数整理一份出来？",
                "risk_level": "low",
                "status": "published",
                "scheduled_at": now - timedelta(hours=3, minutes=12),
                "published_at": now - timedelta(hours=3, minutes=11),
                "external_post_id": "dry_run_demo_001",
            },
            {
                "material": m1,
                "channel": x_secondary,
                "main_text": (
                    "挑素材其实比写文案更重要：\n\n"
                    "Telegram 频道按关键词筛一遍，再排除广告和抽奖，每天值得聊的也就 3~5 条。"
                ),
                "first_comment_cta": "你平时都在哪几个频道蹲热点？",
                "risk_level": "medium",
                "status": "draft",
                "scheduled_at": None,
                "published_at": None,
                "external_post_id": "",
            },
        ]
        for d in demo_drafts:
            PostDraft.objects.create(
                material=d["material"],
                channel=d["channel"],
                style=x_style,
                main_text=d["main_text"],
                first_comment_cta=d["first_comment_cta"],
                media_strategy="text_only",
                topic_tags=[],
                risk_level=d["risk_level"],
                risk_reason="示例演示数据" if d["risk_level"] == "medium" else "",
                cli_provider="mock",
                status=d["status"],
                scheduled_at=d["scheduled_at"],
                published_at=d["published_at"],
                external_post_id=d["external_post_id"],
            )

    if RunLog.objects.count() == 0:
        _log(
            "source.collect",
            target_type="source",
            target_id=tg_source.id,
            detail={"platform": "telegram", "keywords": ["AI", "Agent", "开源"], "created": 2},
        )
        _log(
            "draft.remix",
            target_type="channel",
            target_id=x_channel.id,
            detail={"provider": "mock", "riskLevel": "low"},
        )
        _log(
            "draft.publish",
            target_type="channel",
            target_id=x_secondary.id,
            detail={"mode": "dry_run", "externalPostId": "dry_run_demo_001"},
        )

    return {
        "style": x_style.slug,
        "channels": [x_channel.handle, x_secondary.handle],
        "materialsCount": Material.objects.count(),
        "draftsCount": PostDraft.objects.count(),
    }


def collect_source_into_pool(source_id: uuid.UUID) -> dict:
    """Run collector for one SourceConfig and insert non-duplicate materials."""
    source = SourceConfig.objects.filter(id=source_id).first()
    if source is None:
        raise AppError.not_found("GHOSTOPS_RESOURCE_NOT_FOUND", "Source config not found")
    try:
        items = collect_from_source(source.platform, source.identifier, source.config_json)
    except Exception as exc:
        _log(
            "source.collect",
            status="error",
            target_type="source",
            target_id=source.id,
            detail={"platform": source.platform, "error": str(exc)},
        )
        raise AppError("COLLECTOR_FAILED", f"Collector failed: {exc}", status=502) from exc

    created = 0
    skipped = 0
    for item in items:
        fingerprint = compute_material_fingerprint(
            item.source_platform, item.source_url, item.raw_text
        )
        if Material.objects.filter(fingerprint=fingerprint).exists():
            skipped += 1
            continue
        Material.objects.create(
            source_platform=item.source_platform,
            source_url=item.source_url,
            fingerprint=fingerprint,
            raw_text=item.raw_text,
            media_urls=item.media_urls,
            heat_score=item.heat_score,
        )
        created += 1

    _log(
        "source.collect",
        target_type="source",
        target_id=source.id,
        detail={
            "platform": source.platform,
            "fetched": len(items),
            "created": created,
            "skipped": skipped,
        },
    )
    return {
        "sourceId": str(source.id),
        "fetched": len(items),
        "created": created,
        "skipped": skipped,
    }


def collect_all_enabled_sources() -> list[dict]:
    results = []
    for source in SourceConfig.objects.filter(enabled=True):
        results.append(collect_source_into_pool(source.id))
    return results


def notify_pending_drafts(limit: int = 10) -> dict:
    """Push pending_review drafts to Telegram Bot as interactive approval cards."""
    drafts = list(
        PostDraft.objects.select_related("channel").filter(status="pending_review")[: max(1, limit)]
    )
    sent = 0
    for draft in drafts:
        tg_bot.send_approval_card(
            draft_id=str(draft.id),
            platform=draft.channel.platform,
            handle=draft.channel.handle,
            main_text=draft.main_text,
            first_comment_cta=draft.first_comment_cta,
            risk_level=draft.risk_level,
        )
        sent += 1
    _log("tg_bot.notify_pending", detail={"sent": sent})
    return {"sent": sent}


def process_telegram_bot_callbacks(offset: int | None = None) -> dict:
    """Poll Telegram Bot callbacks (approve/reremix/reject) and incoming link messages."""
    updates = tg_bot.fetch_updates(offset=offset)
    processed = 0
    ingested = 0
    last_update_id = offset
    for update in updates:
        update_id = update.get("update_id")
        if isinstance(update_id, int):
            last_update_id = update_id + 1

        cb = update.get("callback_query")
        if cb:
            parsed = tg_bot.parse_callback_action(cb.get("data", ""))
            if parsed:
                action, raw_id = parsed
                try:
                    draft_uuid = uuid.UUID(raw_id)
                    if action == "approve":
                        draft = approve_draft(draft_uuid, schedule=True)
                        slot = draft.scheduled_at.isoformat() if draft.scheduled_at else "ok"
                        msg = f"已通过并排期: {slot}"
                    elif action == "reremix":
                        draft = reremix_draft(draft_uuid)
                        tg_bot.send_approval_card(
                            draft_id=str(draft.id),
                            platform=draft.channel.platform,
                            handle=draft.channel.handle,
                            main_text=draft.main_text,
                            first_comment_cta=draft.first_comment_cta,
                            risk_level=draft.risk_level,
                        )
                        msg = "已重新生成一版并推送新卡片"
                    else:
                        reject_draft(draft_uuid)
                        msg = "已驳回该草稿"
                    tg_bot.answer_callback_query(str(cb["id"]), msg)
                    processed += 1
                except Exception as exc:
                    _log(
                        "tg_bot.callback",
                        status="error",
                        detail={"error": str(exc), "draftId": raw_id},
                    )
            continue

        msg_obj = update.get("message")
        if msg_obj:
            parsed_msg = tg_bot.parse_incoming_message(msg_obj)
            if not parsed_msg:
                continue
            try:
                material = create_material(
                    {
                        "sourcePlatform": parsed_msg["sourcePlatform"],
                        "sourceUrl": parsed_msg["sourceUrl"],
                        "rawText": parsed_msg["rawText"],
                        "heatScore": 65.0,
                    }
                )
                ingested += 1
                if parsed_msg["chatId"]:
                    tg_bot.send_text_message(
                        parsed_msg["chatId"],
                        f"已入素材池 ({material.source_platform})，ID: {str(material.id)[:8]}",
                    )
            except AppError as exc:
                if parsed_msg["chatId"]:
                    tg_bot.send_text_message(parsed_msg["chatId"], f"未入池：{exc.message}")
            except Exception as exc:
                _log("tg_bot.ingest", status="error", detail={"error": str(exc)})

    return {"processed": processed, "ingested": ingested, "nextOffset": last_update_id}


def reremix_draft(draft_id: uuid.UUID, cli_provider: str | None = None) -> PostDraft:
    """Regenerate a draft using its original material (or current main_text) for a fresh angle."""
    draft = (
        PostDraft.objects.select_related("channel", "material", "style").filter(id=draft_id).first()
    )
    if draft is None:
        raise AppError.not_found("GHOSTOPS_RESOURCE_NOT_FOUND", "Draft not found")
    if draft.status == "published":
        raise AppError("INVALID_STATE_TRANSITION", "Cannot re-remix a published draft", 400)

    source_text = draft.material.raw_text if draft.material else draft.main_text
    provider = cli_provider or draft.cli_provider or "mock"
    style = draft.style
    try:
        result = run_remix(
            raw_text=source_text,
            platform=draft.channel.platform,
            style_prompt=(
                (style.system_prompt if style else "短句换行、自然活人感、有观点反差。")
                + " 请换一个完全不同的切入角度重新改写。"
            ),
            forbidden_tags=style.forbidden_tags if style else (draft.channel.platform == "x"),
            provider=provider,
            has_media=bool(draft.media_paths),
        )
    except Exception as exc:
        _log(
            "draft.reremix",
            status="error",
            target_type="draft",
            target_id=draft.id,
            detail={"error": str(exc)},
        )
        raise AppError("AI_CLI_FAILED", f"AI CLI failed: {exc}", status=502) from exc

    draft.main_text = result.main_text
    draft.first_comment_cta = result.first_comment_cta
    draft.risk_level = result.risk_level
    draft.risk_reason = result.risk_reason
    draft.cli_provider = result.provider
    draft.status = "pending_review"
    draft.scheduled_at = None
    draft.save()
    _log(
        "draft.reremix",
        target_type="draft",
        target_id=draft.id,
        detail={"provider": result.provider},
    )
    return draft
