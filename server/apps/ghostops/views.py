import uuid

from rest_framework.exceptions import ValidationError
from rest_framework.permissions import (
    AllowAny,  # TODO: restore IsAuthenticated after UI verification
)
from rest_framework.views import APIView

from apps.core.responses import ok, page_result

from . import services
from .serializers import (
    ApproveDraftSerializer,
    ChannelAccountSerializer,
    CreateChannelAccountSerializer,
    CreateMaterialSerializer,
    CreateSourceConfigSerializer,
    CreateStyleProfileSerializer,
    MaterialSerializer,
    PageQuerySerializer,
    PostDraftSerializer,
    PublishDraftSerializer,
    RemixRequestSerializer,
    ReremixDraftSerializer,
    RunLogSerializer,
    SourceConfigSerializer,
    StyleProfileSerializer,
    UpdateChannelAccountSerializer,
    UpdateDraftSerializer,
    UpdateMaterialSerializer,
    UpdateSourceConfigSerializer,
    UpdateStyleProfileSerializer,
)


def _parse_id(raw: str) -> uuid.UUID:
    try:
        return uuid.UUID(raw)
    except ValueError as exc:
        raise ValidationError({"id": ["Must be a valid UUID."]}) from exc


def _validated(serializer_class, data) -> dict:
    serializer = serializer_class(data=data)
    serializer.is_valid(raise_exception=True)
    return serializer.validated_data


class OverviewView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return ok(services.get_overview())


class SourceListView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return ok(SourceConfigSerializer(services.list_sources(), many=True).data)

    def post(self, request):
        source = services.create_source(_validated(CreateSourceConfigSerializer, request.data))
        return ok(SourceConfigSerializer(source).data, status=201)


class SourceDetailView(APIView):
    permission_classes = [AllowAny]

    def patch(self, request, source_id: str):
        source = services.update_source(
            _parse_id(source_id), _validated(UpdateSourceConfigSerializer, request.data)
        )
        return ok(SourceConfigSerializer(source).data)


class MaterialListView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        query = _validated(PageQuerySerializer, request.query_params)
        items, total = services.list_materials(
            query["page"], query["limit"], query["status"], query["platform"]
        )
        return ok(
            page_result(
                MaterialSerializer(items, many=True).data, total, query["page"], query["limit"]
            )
        )

    def post(self, request):
        material = services.create_material(_validated(CreateMaterialSerializer, request.data))
        return ok(MaterialSerializer(material).data, status=201)


class MaterialDetailView(APIView):
    permission_classes = [AllowAny]

    def patch(self, request, material_id: str):
        material = services.update_material(
            _parse_id(material_id), _validated(UpdateMaterialSerializer, request.data)
        )
        return ok(MaterialSerializer(material).data)


class MaterialRemixView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, material_id: str):
        payload = _validated(RemixRequestSerializer, request.data)
        draft = services.remix_material_to_draft(
            material_id=_parse_id(material_id),
            channel_id=payload["channelId"],
            style_id=payload.get("styleId"),
            cli_provider=payload.get("cliProvider", "mock"),
        )
        return ok(PostDraftSerializer(draft).data, status=201)


class StyleListView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return ok(StyleProfileSerializer(services.list_styles(), many=True).data)

    def post(self, request):
        style = services.create_style(_validated(CreateStyleProfileSerializer, request.data))
        return ok(StyleProfileSerializer(style).data, status=201)


class StyleDetailView(APIView):
    permission_classes = [AllowAny]

    def patch(self, request, style_id: str):
        style = services.update_style(
            _parse_id(style_id), _validated(UpdateStyleProfileSerializer, request.data)
        )
        return ok(StyleProfileSerializer(style).data)


class ChannelListView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return ok(ChannelAccountSerializer(services.list_channels(), many=True).data)

    def post(self, request):
        channel = services.create_channel(_validated(CreateChannelAccountSerializer, request.data))
        return ok(ChannelAccountSerializer(channel).data, status=201)


class ChannelDetailView(APIView):
    permission_classes = [AllowAny]

    def patch(self, request, channel_id: str):
        channel = services.update_channel(
            _parse_id(channel_id), _validated(UpdateChannelAccountSerializer, request.data)
        )
        return ok(ChannelAccountSerializer(channel).data)


class DraftListView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        query = _validated(PageQuerySerializer, request.query_params)
        items, total = services.list_drafts(
            query["page"], query["limit"], query["status"], query.get("channelId")
        )
        return ok(
            page_result(
                PostDraftSerializer(items, many=True).data, total, query["page"], query["limit"]
            )
        )


class DraftDetailView(APIView):
    permission_classes = [AllowAny]

    def patch(self, request, draft_id: str):
        draft = services.update_draft(
            _parse_id(draft_id), _validated(UpdateDraftSerializer, request.data)
        )
        return ok(PostDraftSerializer(draft).data)


class DraftApproveView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, draft_id: str):
        payload = _validated(ApproveDraftSerializer, request.data or {})
        draft = services.approve_draft(_parse_id(draft_id), schedule=payload.get("schedule", True))
        return ok(PostDraftSerializer(draft).data)


class DraftRejectView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, draft_id: str):
        draft = services.reject_draft(_parse_id(draft_id))
        return ok(PostDraftSerializer(draft).data)


class DraftPublishView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, draft_id: str):
        payload = _validated(PublishDraftSerializer, request.data or {})
        draft = services.publish_single_draft(
            _parse_id(draft_id), mode=payload.get("mode", "dry_run")
        )
        return ok(PostDraftSerializer(draft).data)


class RunDueSchedulerView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        published = services.run_due_scheduled(mode="dry_run")
        return ok(
            {
                "publishedCount": len(published),
                "items": PostDraftSerializer(published, many=True).data,
            }
        )


class RunLogListView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        query = _validated(PageQuerySerializer, request.query_params)
        items, total = services.list_logs(query["page"], query["limit"])
        return ok(
            page_result(
                RunLogSerializer(items, many=True).data, total, query["page"], query["limit"]
            )
        )


class SourceCollectView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, source_id: str):
        return ok(services.collect_source_into_pool(_parse_id(source_id)))


class DraftReremixView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, draft_id: str):
        payload = _validated(ReremixDraftSerializer, request.data or {})
        draft = services.reremix_draft(_parse_id(draft_id), cli_provider=payload.get("cliProvider"))
        return ok(PostDraftSerializer(draft).data)
