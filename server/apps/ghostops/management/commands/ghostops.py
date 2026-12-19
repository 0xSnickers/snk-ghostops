"""GhostOps CLI management command.

Usage:
  python manage.py ghostops seed
  python manage.py ghostops status
  python manage.py ghostops add --platform xiaohongshu --url "https://..." --text "..."
  python manage.py ghostops remix --material <uuid> --channel <uuid> --cli mock
  python manage.py ghostops run-due
"""

import json
import uuid

from django.core.management.base import BaseCommand

from apps.ghostops import services


class Command(BaseCommand):
    help = "Operate snk-ghostops pipeline from the command line."

    def add_arguments(self, parser):
        subparsers = parser.add_subparsers(dest="subcommand", required=True)

        subparsers.add_parser("seed", help="Seed default style profiles and starter channel.")
        subparsers.add_parser("status", help="Show pipeline overview counts.")

        add_p = subparsers.add_parser("add", help="Ingest a material item manually.")
        add_p.add_argument("--platform", default="manual")
        add_p.add_argument("--url", default="")
        add_p.add_argument("--text", required=True)
        add_p.add_argument("--heat", type=float, default=0.0)

        remix_p = subparsers.add_parser("remix", help="Remix a material using an AI CLI provider.")
        remix_p.add_argument("--material", required=True)
        remix_p.add_argument("--channel", required=True)
        remix_p.add_argument("--style", default=None)
        remix_p.add_argument("--cli", choices=["mock", "claude", "codex", "gemini"], default="mock")

        collect_p = subparsers.add_parser("collect", help="Collect items from configured sources.")
        collect_p.add_argument("--source", default=None, help="SourceConfig UUID")
        collect_p.add_argument("--all", action="store_true", help="Collect all enabled sources")
        notify_p = subparsers.add_parser("notify-pending", help="Send pending drafts to Telegram Bot.")
        notify_p.add_argument("--limit", type=int, default=10)
        poll_p = subparsers.add_parser("poll-bot", help="Poll Telegram Bot approve/reject callbacks.")
        poll_p.add_argument("--offset", type=int, default=None)
        subparsers.add_parser("run-due", help="Execute due scheduled drafts in dry_run mode.")

    def handle(self, *args, **options):
        cmd = options["subcommand"]
        if cmd == "seed":
            result = services.seed_defaults()
            self.stdout.write(json.dumps(result, ensure_ascii=False, indent=2))
        elif cmd == "status":
            self.stdout.write(json.dumps(services.get_overview(), ensure_ascii=False, indent=2))
        elif cmd == "add":
            material = services.create_material(
                {
                    "sourcePlatform": options["platform"],
                    "sourceUrl": options["url"],
                    "rawText": options["text"],
                    "heatScore": options["heat"],
                }
            )
            self.stdout.write(json.dumps({"id": str(material.id), "status": material.status}, ensure_ascii=False))
        elif cmd == "remix":
            style_id = uuid.UUID(options["style"]) if options["style"] else None
            draft = services.remix_material_to_draft(
                material_id=uuid.UUID(options["material"]),
                channel_id=uuid.UUID(options["channel"]),
                style_id=style_id,
                cli_provider=options["cli"],
            )
            self.stdout.write(
                json.dumps(
                    {
                        "id": str(draft.id),
                        "status": draft.status,
                        "riskLevel": draft.risk_level,
                        "mainText": draft.main_text,
                        "firstCommentCta": draft.first_comment_cta,
                    },
                    ensure_ascii=False,
                    indent=2,
                )
            )
        elif cmd == "collect":
            if options["all"]:
                results = services.collect_all_enabled_sources()
            elif options["source"]:
                results = [services.collect_source_into_pool(uuid.UUID(options["source"]))]
            else:
                raise ValueError("Specify --source <uuid> or --all")
            self.stdout.write(json.dumps(results, ensure_ascii=False, indent=2))
        elif cmd == "notify-pending":
            res = services.notify_pending_drafts(limit=options["limit"])
            self.stdout.write(json.dumps(res, ensure_ascii=False))
        elif cmd == "poll-bot":
            res = services.process_telegram_bot_callbacks(offset=options["offset"])
            self.stdout.write(json.dumps(res, ensure_ascii=False))
        elif cmd == "run-due":
            published = services.run_due_scheduled(mode="dry_run")
            self.stdout.write(json.dumps({"publishedCount": len(published)}, ensure_ascii=False))
