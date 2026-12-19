"""Pluggable publisher adapters for social channels (safe dry-run default)."""

import json
import os
import random
import time
import urllib.request
import uuid
from dataclasses import dataclass


@dataclass
class PublishResult:
    success: bool
    external_post_id: str = ""
    mode: str = "dry_run"
    detail: str = ""


def _post_x_v2_tweet(text: str, user_token: str, reply_to_id: str | None = None) -> str:
    payload: dict = {"text": text}
    if reply_to_id:
        payload["reply"] = {"in_reply_to_tweet_id": reply_to_id}
    req = urllib.request.Request(
        "https://api.x.com/2/tweets",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {user_token}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    tweet_id = str(data.get("data", {}).get("id", "")).strip()
    if not tweet_id:
        raise RuntimeError(f"Unexpected X API v2 response: {data}")
    return tweet_id


def publish_draft(
    *,
    platform: str,
    handle: str,
    main_text: str,
    first_comment_cta: str = "",
    media_paths: list[str] | None = None,
    mode: str = "dry_run",
    cta_delay_range: tuple[int, int] = (20, 90),
    wait_for_cta: bool = True,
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

    if mode == "live" and platform == "x":
        user_token = os.getenv("X_OAUTH2_USER_TOKEN", "").strip()
        if not user_token:
            return PublishResult(
                success=False,
                mode="live",
                detail="X_OAUTH2_USER_TOKEN is missing in .env; refusing live publish.",
            )
        tweet_id = _post_x_v2_tweet(main_text, user_token)
        detail = f"[live] Published tweet {tweet_id} to {handle}"
        if first_comment_cta.strip():
            if wait_for_cta:
                lo, hi = cta_delay_range
                if hi > 0:
                    time.sleep(random.randint(max(0, lo), max(lo, hi)))
                reply_id = _post_x_v2_tweet(
                    first_comment_cta.strip(), user_token, reply_to_id=tweet_id
                )
                detail += f", first_comment_id={reply_id}"
            else:
                detail += ", first_comment_deferred=True"
        return PublishResult(success=True, external_post_id=tweet_id, mode="live", detail=detail)

    raise NotImplementedError(
        f"Live publisher for platform '{platform}' is not configured yet. "
        "Use mode='dry_run' for testing."
    )
