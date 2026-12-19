"""Pluggable collector adapters for Telegram, RSS/Atom, and Xiaohongshu sources."""

import asyncio
import html
import os
import re
import urllib.request
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field

DEFAULT_USER_AGENT = "Mozilla/5.0 (compatible; snk-ghostops/0.1)"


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


def _strip_html(raw: str) -> str:
    cleaned = re.sub(r"<[^>]+>", " ", raw or "")
    cleaned = html.unescape(cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


def parse_rss_xml(
    xml_text: str, *, limit: int = 20, source_platform: str = "rss"
) -> list[NormalizedMaterial]:
    """Parse standard RSS 2.0 or Atom XML feeds into NormalizedMaterial items."""
    root = ET.fromstring(xml_text)
    items: list[NormalizedMaterial] = []

    # RSS 2.0 <item>
    rss_items = root.findall(".//item")
    if rss_items:
        for node in rss_items[: max(1, limit)]:
            title = _strip_html(node.findtext("title") or "")
            link = (node.findtext("link") or "").strip()
            desc = _strip_html(node.findtext("description") or "")
            combined = f"{title}\n\n{desc}".strip() if desc and desc != title else title
            if not combined:
                continue
            media_urls: list[str] = []
            enclosure = node.find("enclosure")
            if enclosure is not None and enclosure.attrib.get("url"):
                media_urls.append(enclosure.attrib["url"].strip())
            items.append(
                NormalizedMaterial(
                    source_platform=source_platform,
                    source_url=link,
                    raw_text=combined[:2000],
                    media_urls=media_urls,
                    heat_score=50.0,
                )
            )
        return items

    # Atom <entry>
    ns = {"atom": "http://www.w3.org/2005/Atom"}
    atom_entries = root.findall("atom:entry", ns) or root.findall("entry")
    for node in atom_entries[: max(1, limit)]:
        title = _strip_html(
            node.findtext("atom:title", default="", namespaces=ns) or node.findtext("title") or ""
        )
        summary = _strip_html(
            node.findtext("atom:summary", default="", namespaces=ns)
            or node.findtext("atom:content", default="", namespaces=ns)
            or node.findtext("summary")
            or node.findtext("content")
            or ""
        )
        link = ""
        link_node = node.find("atom:link", ns)
        if link_node is None:
            link_node = node.find("link")
        if link_node is not None:
            link = (link_node.attrib.get("href") or link_node.text or "").strip()
        combined = f"{title}\n\n{summary}".strip() if summary and summary != title else title
        if not combined:
            continue
        items.append(
            NormalizedMaterial(
                source_platform=source_platform,
                source_url=link,
                raw_text=combined[:2000],
                heat_score=50.0,
            )
        )
    return items


def collect_rss_feed(
    feed_url: str, *, limit: int = 20, timeout: int = 15
) -> list[NormalizedMaterial]:
    """Fetch and parse an RSS/Atom feed (including RSSHub URLs)."""
    req = urllib.request.Request(feed_url, headers={"User-Agent": DEFAULT_USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        xml_bytes = resp.read()
    return parse_rss_xml(
        xml_bytes.decode("utf-8", errors="replace"), limit=limit, source_platform="rss"
    )


def normalize_keywords(raw: object) -> list[str]:
    """Normalize a list or comma/newline-delimited string into clean keywords."""
    if not raw:
        return []
    if isinstance(raw, str):
        parts = re.split(r"[,，\n]+", raw)
    elif isinstance(raw, (list, tuple, set)):
        parts = [str(item) for item in raw]
    else:
        return []
    seen: list[str] = []
    for part in parts:
        kw = part.strip()
        if kw and kw.lower() not in {s.lower() for s in seen}:
            seen.append(kw)
    return seen


def filter_materials_by_keywords(
    items: list[NormalizedMaterial],
    keywords: list[str] | None = None,
    exclude_keywords: list[str] | None = None,
) -> list[NormalizedMaterial]:
    """Keep items matching any include keyword (if set) and none of exclude keywords."""
    inc = [k.lower() for k in (keywords or []) if k.strip()]
    exc = [k.lower() for k in (exclude_keywords or []) if k.strip()]
    if not inc and not exc:
        return items
    filtered: list[NormalizedMaterial] = []
    for item in items:
        haystack = f"{item.raw_text} {item.source_url}".lower()
        if inc and not any(k in haystack for k in inc):
            continue
        if exc and any(k in haystack for k in exc):
            continue
        filtered.append(item)
    return filtered


def _count_reactions(message) -> int:
    reactions = getattr(message, "reactions", None)
    results = getattr(reactions, "results", None) if reactions else None
    if not results:
        return 0
    return sum(int(getattr(r, "count", 0) or 0) for r in results)


async def _fetch_telegram_messages(
    identifier: str,
    *,
    limit: int = 20,
    min_heat_score: float = 0.0,
    keywords: list[str] | None = None,
    exclude_keywords: list[str] | None = None,
) -> list[NormalizedMaterial]:
    try:
        from telethon import TelegramClient  # type: ignore
    except ImportError as exc:
        raise RuntimeError(
            "Telethon is not installed. Run `uv add telethon` "
            "(or `pip install telethon`) to enable Telegram collection."
        ) from exc

    api_id_raw = os.getenv("TELEGRAM_API_ID", "").strip()
    api_hash = os.getenv("TELEGRAM_API_HASH", "").strip()
    session_path = os.getenv("TELEGRAM_SESSION_PATH", "ghostops_telegram").strip()
    if not api_id_raw or not api_hash:
        raise RuntimeError(
            "TELEGRAM_API_ID and TELEGRAM_API_HASH are required in .env for Telegram collection."
        )

    collected: list[NormalizedMaterial] = []
    seen_ids: set[int | str] = set()
    clean_id = re.sub(r"^https?://t\.me/", "", identifier.strip()).strip("/")
    channel_slug = clean_id.lstrip("@")
    search_terms = keywords if keywords else [None]
    max_total = max(1, limit)
    per_term_quota = max(1, (max_total + len(search_terms) - 1) // len(search_terms))
    async with TelegramClient(session_path, int(api_id_raw), api_hash) as client:
        for term in search_terms:
            term_hits = 0
            iter_kwargs: dict = {"limit": max_total}
            if term:
                iter_kwargs["search"] = term
            async for message in client.iter_messages(clean_id, **iter_kwargs):
                msg_id = getattr(message, "id", "")
                if msg_id and msg_id in seen_ids:
                    continue
                text = (getattr(message, "message", None) or "").strip()
                if not text:
                    continue
                views = int(getattr(message, "views", 0) or 0)
                forwards = int(getattr(message, "forwards", 0) or 0)
                reactions = _count_reactions(message)
                heat = compute_telegram_heat_score(views, forwards, reactions)
                if heat < min_heat_score:
                    continue
                if msg_id:
                    seen_ids.add(msg_id)
                url = f"https://t.me/{channel_slug}/{msg_id}" if channel_slug and msg_id else ""
                collected.append(
                    NormalizedMaterial(
                        source_platform="telegram",
                        source_url=url,
                        raw_text=text[:2000],
                        heat_score=heat,
                    )
                )
                term_hits += 1
                if term_hits >= per_term_quota or len(collected) >= max_total:
                    break
            if len(collected) >= max_total:
                break

    return filter_materials_by_keywords(
        collected, keywords=keywords, exclude_keywords=exclude_keywords
    )


def collect_telegram_channel(
    identifier: str,
    *,
    limit: int = 20,
    min_heat_score: float = 0.0,
    keywords: list[str] | None = None,
    exclude_keywords: list[str] | None = None,
) -> list[NormalizedMaterial]:
    """Collect trending or keyword-matched posts from a Telegram channel via Telethon MTProto."""
    return asyncio.run(
        _fetch_telegram_messages(
            identifier,
            limit=limit,
            min_heat_score=min_heat_score,
            keywords=keywords,
            exclude_keywords=exclude_keywords,
        )
    )


def collect_from_source(
    source_platform: str, identifier: str, config: dict | None = None
) -> list[NormalizedMaterial]:
    """Dispatch collection to the appropriate platform adapter."""
    cfg = config or {}
    limit = int(cfg.get("limit", 20))
    keywords = normalize_keywords(cfg.get("keywords"))
    exclude_keywords = normalize_keywords(cfg.get("excludeKeywords"))
    platform = (source_platform or "").strip().lower()

    if platform == "manual":
        return []
    if platform == "rss":
        return filter_materials_by_keywords(
            collect_rss_feed(identifier, limit=limit),
            keywords=keywords,
            exclude_keywords=exclude_keywords,
        )
    if platform == "telegram":
        min_heat = float(cfg.get("minHeatScore", 0.0))
        return collect_telegram_channel(
            identifier,
            limit=limit,
            min_heat_score=min_heat,
            keywords=keywords,
            exclude_keywords=exclude_keywords,
        )
    if platform == "xiaohongshu":
        rss_url = str(cfg.get("rssUrl", "")).strip()
        if rss_url:
            items = collect_rss_feed(rss_url, limit=limit)
            for item in items:
                item.source_platform = "xiaohongshu"
            return filter_materials_by_keywords(
                items, keywords=keywords, exclude_keywords=exclude_keywords
            )
        raise NotImplementedError(
            f"Xiaohongshu direct scraping for '{identifier}' is disabled by default "
            "to avoid account bans. "
            "Configure `configJson.rssUrl` (RSSHub) or ingest links via `ghostops add`."
        )
    raise NotImplementedError(f"Unsupported collector platform: '{platform}'")
