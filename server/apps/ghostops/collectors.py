"""Pluggable collector adapters for Telegram, Xiaohongshu, and RSS sources."""

from dataclasses import dataclass, field


@dataclass
class NormalizedMaterial:
    source_platform: str
    source_url: str
    raw_text: str
    media_urls: list[str] = field(default_factory=list)
    heat_score: float = 0.0


def compute_telegram_heat_score(views: int, forwards: int, reactions: int) -> float:
    """Simple transparent heat formula for Telegram channel posts."""
    return round(views * 0.05 + forwards * 2.0 + reactions * 1.2, 2)


def collect_from_source(source_platform: str, identifier: str, config: dict | None = None) -> list[NormalizedMaterial]:
    """Dispatch collection to the appropriate platform adapter.

    Phase 1 exposes adapter interfaces and manual ingestion; Phase 2 plugs in
    Telethon (MTProto) and low-frequency Xiaohongshu Playwright / RSSHub adapters.
    """
    platform = (source_platform or "").strip().lower()
    if platform == "manual":
        return []
    raise NotImplementedError(
        f"Automated collector for '{platform}' ({identifier}) is scheduled for Phase 2. "
        "Use POST /api/v1/ghostops/materials or CLI `ghostops add` to ingest items now."
    )
