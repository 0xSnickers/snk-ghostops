from rest_framework import serializers

from .models import ChannelAccount, Material, PostDraft, RunLog, SourceConfig, StyleProfile


class PageQuerySerializer(serializers.Serializer):
    page = serializers.IntegerField(required=False, min_value=1, default=1)
    limit = serializers.IntegerField(required=False, min_value=1, max_value=100, default=20)
    status = serializers.CharField(required=False, allow_blank=True, default="")
    platform = serializers.CharField(required=False, allow_blank=True, default="")
    channelId = serializers.UUIDField(required=False, allow_null=True, default=None)


class SourceConfigSerializer(serializers.ModelSerializer):
    sourceType = serializers.CharField(source="source_type")
    configJson = serializers.JSONField(source="config_json")
    createdAt = serializers.DateTimeField(source="created_at")
    updatedAt = serializers.DateTimeField(source="updated_at")

    class Meta:
        model = SourceConfig
        fields = [
            "id",
            "name",
            "platform",
            "sourceType",
            "identifier",
            "enabled",
            "configJson",
            "createdAt",
            "updatedAt",
        ]


class CreateSourceConfigSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=100)
    platform = serializers.ChoiceField(choices=["telegram", "xiaohongshu", "x", "rss", "manual"])
    sourceType = serializers.CharField(max_length=40, required=False, default="channel")
    identifier = serializers.CharField(max_length=255)
    enabled = serializers.BooleanField(required=False, default=True)
    configJson = serializers.JSONField(required=False, default=dict)


class UpdateSourceConfigSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=100, required=False)
    platform = serializers.ChoiceField(
        choices=["telegram", "xiaohongshu", "x", "rss", "manual"], required=False
    )
    sourceType = serializers.CharField(max_length=40, required=False)
    identifier = serializers.CharField(max_length=255, required=False)
    enabled = serializers.BooleanField(required=False)
    configJson = serializers.JSONField(required=False)


class MaterialSerializer(serializers.ModelSerializer):
    sourcePlatform = serializers.CharField(source="source_platform")
    sourceUrl = serializers.CharField(source="source_url")
    mediaUrls = serializers.JSONField(source="media_urls")
    heatScore = serializers.FloatField(source="heat_score")
    createdAt = serializers.DateTimeField(source="created_at")
    updatedAt = serializers.DateTimeField(source="updated_at")

    class Meta:
        model = Material
        fields = [
            "id",
            "sourcePlatform",
            "sourceUrl",
            "fingerprint",
            "rawText",
            "mediaUrls",
            "heatScore",
            "status",
            "createdAt",
            "updatedAt",
        ]

    rawText = serializers.CharField(source="raw_text")


class CreateMaterialSerializer(serializers.Serializer):
    sourcePlatform = serializers.CharField(max_length=32, default="manual")
    sourceUrl = serializers.CharField(max_length=1024, required=False, allow_blank=True, default="")
    rawText = serializers.CharField()
    mediaUrls = serializers.ListField(
        child=serializers.CharField(max_length=1024), required=False, default=list
    )
    heatScore = serializers.FloatField(required=False, default=0.0, min_value=0.0)


class UpdateMaterialSerializer(serializers.Serializer):
    sourcePlatform = serializers.CharField(max_length=32, required=False)
    sourceUrl = serializers.CharField(max_length=1024, required=False, allow_blank=True)
    rawText = serializers.CharField(required=False)
    mediaUrls = serializers.ListField(child=serializers.CharField(max_length=1024), required=False)
    heatScore = serializers.FloatField(required=False, min_value=0.0)
    status = serializers.ChoiceField(choices=["pending", "remixed", "ignored"], required=False)


class RemixRequestSerializer(serializers.Serializer):
    channelId = serializers.UUIDField()
    styleId = serializers.UUIDField(required=False, allow_null=True, default=None)
    cliProvider = serializers.ChoiceField(
        choices=["mock", "claude", "codex", "gemini"], required=False, default="mock"
    )


class StyleProfileSerializer(serializers.ModelSerializer):
    targetPlatform = serializers.CharField(source="target_platform")
    systemPrompt = serializers.CharField(source="system_prompt")
    forbiddenTags = serializers.BooleanField(source="forbidden_tags")
    isActive = serializers.BooleanField(source="is_active")
    createdAt = serializers.DateTimeField(source="created_at")
    updatedAt = serializers.DateTimeField(source="updated_at")

    class Meta:
        model = StyleProfile
        fields = [
            "id",
            "slug",
            "name",
            "targetPlatform",
            "systemPrompt",
            "forbiddenTags",
            "isActive",
            "createdAt",
            "updatedAt",
        ]


class CreateStyleProfileSerializer(serializers.Serializer):
    slug = serializers.SlugField(max_length=64)
    name = serializers.CharField(max_length=100)
    targetPlatform = serializers.CharField(max_length=32, default="x")
    systemPrompt = serializers.CharField()
    forbiddenTags = serializers.BooleanField(required=False, default=True)
    isActive = serializers.BooleanField(required=False, default=True)


class UpdateStyleProfileSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=100, required=False)
    targetPlatform = serializers.CharField(max_length=32, required=False)
    systemPrompt = serializers.CharField(required=False)
    forbiddenTags = serializers.BooleanField(required=False)
    isActive = serializers.BooleanField(required=False)


class ChannelAccountSerializer(serializers.ModelSerializer):
    runMode = serializers.CharField(source="run_mode")
    dailyQuota = serializers.IntegerField(source="daily_quota")
    activeWindowStart = serializers.CharField(source="active_window_start")
    activeWindowEnd = serializers.CharField(source="active_window_end")
    minIntervalMinutes = serializers.IntegerField(source="min_interval_minutes")
    jitterMinutes = serializers.IntegerField(source="jitter_minutes")
    createdAt = serializers.DateTimeField(source="created_at")
    updatedAt = serializers.DateTimeField(source="updated_at")

    class Meta:
        model = ChannelAccount
        fields = [
            "id",
            "name",
            "platform",
            "handle",
            "runMode",
            "dailyQuota",
            "activeWindowStart",
            "activeWindowEnd",
            "minIntervalMinutes",
            "jitterMinutes",
            "enabled",
            "createdAt",
            "updatedAt",
        ]


class CreateChannelAccountSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=100)
    platform = serializers.CharField(max_length=32, default="x")
    handle = serializers.CharField(max_length=120)
    runMode = serializers.ChoiceField(
        choices=["draft", "approve", "auto"], required=False, default="approve"
    )
    dailyQuota = serializers.IntegerField(min_value=1, max_value=50, required=False, default=4)
    activeWindowStart = serializers.RegexField(r"^\d{2}:\d{2}$", required=False, default="09:30")
    activeWindowEnd = serializers.RegexField(r"^\d{2}:\d{2}$", required=False, default="23:30")
    minIntervalMinutes = serializers.IntegerField(
        min_value=5, max_value=1440, required=False, default=90
    )
    jitterMinutes = serializers.IntegerField(min_value=0, max_value=180, required=False, default=25)
    enabled = serializers.BooleanField(required=False, default=True)


class UpdateChannelAccountSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=100, required=False)
    platform = serializers.CharField(max_length=32, required=False)
    handle = serializers.CharField(max_length=120, required=False)
    runMode = serializers.ChoiceField(choices=["draft", "approve", "auto"], required=False)
    dailyQuota = serializers.IntegerField(min_value=1, max_value=50, required=False)
    activeWindowStart = serializers.RegexField(r"^\d{2}:\d{2}$", required=False)
    activeWindowEnd = serializers.RegexField(r"^\d{2}:\d{2}$", required=False)
    minIntervalMinutes = serializers.IntegerField(min_value=5, max_value=1440, required=False)
    jitterMinutes = serializers.IntegerField(min_value=0, max_value=180, required=False)
    enabled = serializers.BooleanField(required=False)


class PostDraftSerializer(serializers.ModelSerializer):
    materialId = serializers.UUIDField(source="material_id", allow_null=True)
    channelId = serializers.UUIDField(source="channel_id")
    channelName = serializers.CharField(source="channel.name", read_only=True)
    channelPlatform = serializers.CharField(source="channel.platform", read_only=True)
    styleId = serializers.UUIDField(source="style_id", allow_null=True)
    mainText = serializers.CharField(source="main_text")
    firstCommentCta = serializers.CharField(source="first_comment_cta")
    mediaStrategy = serializers.CharField(source="media_strategy")
    mediaPaths = serializers.JSONField(source="media_paths")
    topicTags = serializers.JSONField(source="topic_tags")
    riskLevel = serializers.CharField(source="risk_level")
    riskReason = serializers.CharField(source="risk_reason")
    cliProvider = serializers.CharField(source="cli_provider")
    scheduledAt = serializers.DateTimeField(source="scheduled_at", allow_null=True)
    publishedAt = serializers.DateTimeField(source="published_at", allow_null=True)
    externalPostId = serializers.CharField(source="external_post_id")
    createdAt = serializers.DateTimeField(source="created_at")
    updatedAt = serializers.DateTimeField(source="updated_at")

    class Meta:
        model = PostDraft
        fields = [
            "id",
            "materialId",
            "channelId",
            "channelName",
            "channelPlatform",
            "styleId",
            "mainText",
            "firstCommentCta",
            "mediaStrategy",
            "mediaPaths",
            "topicTags",
            "riskLevel",
            "riskReason",
            "cliProvider",
            "status",
            "scheduledAt",
            "publishedAt",
            "externalPostId",
            "createdAt",
            "updatedAt",
        ]


class UpdateDraftSerializer(serializers.Serializer):
    mainText = serializers.CharField(required=False)
    firstCommentCta = serializers.CharField(required=False, allow_blank=True)


class ApproveDraftSerializer(serializers.Serializer):
    schedule = serializers.BooleanField(required=False, default=True)


class ReremixDraftSerializer(serializers.Serializer):
    cliProvider = serializers.ChoiceField(
        choices=["mock", "claude", "codex", "gemini"], required=False, allow_null=True, default=None
    )


class PublishDraftSerializer(serializers.Serializer):
    mode = serializers.ChoiceField(choices=["dry_run"], required=False, default="dry_run")


class RunLogSerializer(serializers.ModelSerializer):
    targetType = serializers.CharField(source="target_type")
    targetId = serializers.CharField(source="target_id")
    detailJson = serializers.JSONField(source="detail_json")
    createdAt = serializers.DateTimeField(source="created_at")

    class Meta:
        model = RunLog
        fields = ["id", "action", "status", "targetType", "targetId", "detailJson", "createdAt"]
