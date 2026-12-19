import hashlib
import re
import uuid

from django.db import models


def compute_material_fingerprint(source_platform: str, source_url: str, raw_text: str) -> str:
    """Build a deterministic SHA-256 fingerprint for deduplicating ingested materials."""
    normalized_url = (source_url or "").strip().lower().split("?")[0].rstrip("/")
    normalized_text = re.sub(r"\s+", " ", (raw_text or "").strip().lower())
    payload = f"{source_platform.strip().lower()}|{normalized_url}|{normalized_text[:500]}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


class SourceConfig(models.Model):
    PLATFORM_CHOICES = [
        ("telegram", "Telegram"),
        ("xiaohongshu", "Xiaohongshu"),
        ("x", "X"),
        ("rss", "RSS"),
        ("manual", "Manual"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100)
    platform = models.CharField(max_length=32, choices=PLATFORM_CHOICES)
    source_type = models.CharField(max_length=40, default="channel")
    identifier = models.CharField(max_length=255)
    enabled = models.BooleanField(default=True)
    config_json = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "ghostops_source_configs"
        ordering = ["-created_at"]


class Material(models.Model):
    STATUS_CHOICES = [
        ("pending", "Pending"),
        ("remixed", "Remixed"),
        ("ignored", "Ignored"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    source_platform = models.CharField(max_length=32)
    source_url = models.CharField(max_length=1024, blank=True, default="")
    fingerprint = models.CharField(max_length=64, unique=True)
    raw_text = models.TextField()
    media_urls = models.JSONField(default=list, blank=True)
    heat_score = models.FloatField(default=0.0)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "ghostops_materials"
        ordering = ["-heat_score", "-created_at"]


class StyleProfile(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    slug = models.SlugField(max_length=64, unique=True)
    name = models.CharField(max_length=100)
    target_platform = models.CharField(max_length=32, default="x")
    system_prompt = models.TextField()
    forbidden_tags = models.BooleanField(default=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "ghostops_style_profiles"
        ordering = ["slug"]


class ChannelAccount(models.Model):
    RUN_MODE_CHOICES = [
        ("draft", "Draft Only"),
        ("approve", "Manual Approve"),
        ("auto", "Auto Schedule (Low Risk)"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100)
    platform = models.CharField(max_length=32, default="x")
    handle = models.CharField(max_length=120)
    run_mode = models.CharField(max_length=20, choices=RUN_MODE_CHOICES, default="approve")
    daily_quota = models.PositiveIntegerField(default=4)
    active_window_start = models.CharField(max_length=5, default="09:30")
    active_window_end = models.CharField(max_length=5, default="23:30")
    min_interval_minutes = models.PositiveIntegerField(default=90)
    jitter_minutes = models.PositiveIntegerField(default=25)
    enabled = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "ghostops_channel_accounts"
        ordering = ["-created_at"]


class PostDraft(models.Model):
    RISK_CHOICES = [
        ("low", "Low"),
        ("medium", "Medium"),
        ("high", "High"),
    ]
    STATUS_CHOICES = [
        ("draft", "Draft"),
        ("pending_review", "Pending Review"),
        ("approved", "Approved"),
        ("scheduled", "Scheduled"),
        ("published", "Published"),
        ("rejected", "Rejected"),
        ("failed", "Failed"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    material = models.ForeignKey(
        Material, on_delete=models.SET_NULL, null=True, blank=True, related_name="drafts"
    )
    channel = models.ForeignKey(
        ChannelAccount, on_delete=models.CASCADE, related_name="drafts"
    )
    style = models.ForeignKey(
        StyleProfile, on_delete=models.SET_NULL, null=True, blank=True, related_name="drafts"
    )
    main_text = models.TextField()
    first_comment_cta = models.TextField(blank=True, default="")
    media_strategy = models.CharField(max_length=40, default="text_only")
    media_paths = models.JSONField(default=list, blank=True)
    topic_tags = models.JSONField(default=list, blank=True)
    risk_level = models.CharField(max_length=16, choices=RISK_CHOICES, default="low")
    risk_reason = models.CharField(max_length=255, blank=True, default="")
    cli_provider = models.CharField(max_length=32, default="mock")
    status = models.CharField(max_length=24, choices=STATUS_CHOICES, default="pending_review")
    scheduled_at = models.DateTimeField(null=True, blank=True)
    published_at = models.DateTimeField(null=True, blank=True)
    external_post_id = models.CharField(max_length=128, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "ghostops_post_drafts"
        ordering = ["-created_at"]


class RunLog(models.Model):
    STATUS_CHOICES = [
        ("ok", "OK"),
        ("error", "Error"),
        ("skipped", "Skipped"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    action = models.CharField(max_length=48)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="ok")
    target_type = models.CharField(max_length=48, blank=True, default="")
    target_id = models.CharField(max_length=64, blank=True, default="")
    detail_json = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "ghostops_run_logs"
        ordering = ["-created_at"]
