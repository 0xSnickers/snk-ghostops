from django.urls import path

from .views import (
    ChannelDetailView,
    ChannelListView,
    DraftApproveView,
    DraftDetailView,
    DraftListView,
    DraftPublishView,
    DraftRejectView,
    DraftReremixView,
    MaterialListView,
    MaterialRemixView,
    OverviewView,
    RunDueSchedulerView,
    RunLogListView,
    SourceCollectView,
    SourceListView,
    StyleListView,
)

urlpatterns = [
    path("/overview", OverviewView.as_view()),
    path("/sources", SourceListView.as_view()),
    path("/sources/<str:source_id>/collect", SourceCollectView.as_view()),
    path("/materials", MaterialListView.as_view()),
    path("/materials/<str:material_id>/remix", MaterialRemixView.as_view()),
    path("/styles", StyleListView.as_view()),
    path("/channels", ChannelListView.as_view()),
    path("/channels/<str:channel_id>", ChannelDetailView.as_view()),
    path("/drafts", DraftListView.as_view()),
    path("/drafts/<str:draft_id>", DraftDetailView.as_view()),
    path("/drafts/<str:draft_id>/approve", DraftApproveView.as_view()),
    path("/drafts/<str:draft_id>/reject", DraftRejectView.as_view()),
    path("/drafts/<str:draft_id>/reremix", DraftReremixView.as_view()),
    path("/drafts/<str:draft_id>/publish", DraftPublishView.as_view()),
    path("/scheduler/run-due", RunDueSchedulerView.as_view()),
    path("/logs", RunLogListView.as_view()),
]
