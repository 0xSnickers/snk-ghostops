"""Pluggable publisher adapters for social channels (safe dry-run default)."""

from dataclasses import dataclass
import uuid


@dataclass
class PublishResult:
    success: bool
    external_post_id: str = ""
    mode: str = "dry_run"
    detail: str = ""


def publish_draft(
    *,
    platform: str,
    handle: str,
    main_text: str,
    first_comment_cta: str = "",
    media_paths: list[str] | None = None,
    mode: str = "dry_run",
) -> PublishResult:
    """Publish a draft via the selected mode. Defaults to dry_run to protect real accounts."""
    if mode == "dry_run":
        fake_id = f"dry-{platform}-{uuid.uuid4().hex[:10]}"
        detail = f"[dry_run] Simulated publish to {platform} ({handle}), len={len(main_text)}"
        if first_comment_cta:
            detail += ", cta_queued=True"
        if media_paths:
            detail += f", media={len(media_paths)}"
        return PublishResult(success=True, external_post_id=fake_id, mode="dry_run", detail=detail)

    raise NotImplementedError(
        f"Live publisher for platform '{platform}' is not configured yet. Use mode='dry_run' in Phase 1."
    )
